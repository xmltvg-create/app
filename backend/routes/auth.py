"""Emergent Google-Auth session endpoints.

Owns `/api/auth/session`, `/api/auth/me`, `/api/auth/logout`. Exchanges an
`X-Session-ID` with `demobackend.emergentagent.com`, persists the user record
+ session in MongoDB, and hangs an HttpOnly cookie on the response.

Split out of `server.py` per the ROUTES.md pattern. The whitelist/signup flags
live here (only auth logic references them) while `db` + user helpers stay
importable from `server` so the dependency graph keeps a single source of
truth for Mongo + dependency-injected auth.
"""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import List, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel

logger = logging.getLogger("server")
router = APIRouter()

# ── Access policy ────────────────────────────────────────────────────────
# Public Google Play launch: signups are now OPEN. Anyone with a Google
# account can sign in, no allowlist gating. Backend env vars still let
# us re-close the gate quickly if abuse appears post-launch:
#   ALLOWED_USERS_CSV   — comma-separated emails. If set, only these
#                         emails can sign in (overrides open mode).
#   SIGNUPS_DISABLED    — if "true", existing users can sign in but
#                         no new accounts are created.
#
# Default = open. Reviewer emails are auto-Pro via routes/billing.py
# (REVIEWER_EMAILS env var) — they don't need a separate gate here.
import os as _auth_os

_allowed_csv = _auth_os.environ.get("ALLOWED_USERS_CSV", "").strip()
ALLOWED_USERS: List[str] = (
    [e.strip().lower() for e in _allowed_csv.split(",") if e.strip()]
    if _allowed_csv
    else []  # empty = allow all
)
SIGNUPS_DISABLED = _auth_os.environ.get("SIGNUPS_DISABLED", "false").lower() == "true"


class SessionDataResponse(BaseModel):
    id: str
    email: str
    name: str
    picture: Optional[str] = None
    session_token: str


@router.post("/auth/session")
async def exchange_session(request: Request, response: Response):
    """Exchange `X-Session-ID` for user data + persistent session cookie."""
    # Imported lazily to avoid a circular import at module load time.
    from server import db, User  # noqa: F401  (User kept for type clarity)

    session_id = request.headers.get("X-Session-ID")
    if not session_id:
        raise HTTPException(status_code=400, detail="Missing X-Session-ID header")

    async with httpx.AsyncClient() as client:
        try:
            auth_response = await client.get(
                "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
                headers={"X-Session-ID": session_id},
            )
            if auth_response.status_code != 200:
                # Surface the upstream status code so we can distinguish
                # "session_id already consumed by a duplicate handler"
                # (demobackend → 404) from "Emergent auth service down"
                # (502/503) from a generic 401. Without this we can't tell
                # whether to fix the dedupe guard or wait for upstream to
                # recover. Body is intentionally NOT echoed to avoid
                # leaking provider internals to the client.
                upstream_status = auth_response.status_code
                logger.warning(
                    "[auth] demobackend returned %s for session-id exchange "
                    "(session_id_len=%d)",
                    upstream_status, len(session_id or ""),
                )
                raise HTTPException(
                    status_code=401,
                    detail=f"Invalid session (upstream {upstream_status})",
                )
            user_data = auth_response.json()
        except HTTPException:
            raise
        except Exception as e:
            # Network / TLS / timeout failures to demobackend. Keep the
            # message short so it fits in the mobile Alert dialog, but
            # specific enough that we can grep for it.
            err_class = type(e).__name__
            logger.error("[auth] exchange exception (%s): %s", err_class, e)
            raise HTTPException(
                status_code=401,
                detail=f"Authentication failed ({err_class})",
            )

    session_data = SessionDataResponse(**user_data)

    existing_user = await db.users.find_one({"email": session_data.email}, {"_id": 0})

    if SIGNUPS_DISABLED and not existing_user:
        logger.warning(f"Blocked signup attempt from: {session_data.email}")
        raise HTTPException(
            status_code=403,
            detail="Signups are currently disabled. Please contact the administrator.",
        )

    if ALLOWED_USERS and session_data.email not in ALLOWED_USERS:
        if not existing_user:
            logger.warning(f"Blocked non-whitelisted user: {session_data.email}")
            raise HTTPException(
                status_code=403,
                detail="Access denied. Your email is not authorized to use this application.",
            )

    if existing_user:
        user_id = existing_user["user_id"]
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": user_id,
            "email": session_data.email,
            "name": session_data.name,
            "picture": session_data.picture,
            "created_at": datetime.now(timezone.utc),
        })

    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    await db.user_sessions.insert_one({
        "user_id": user_id,
        "session_token": session_data.session_token,
        "expires_at": expires_at,
        "created_at": datetime.now(timezone.utc),
    })

    response.set_cookie(
        key="session_token",
        value=session_data.session_token,
        httponly=True,
        secure=True,
        samesite="none",
        path="/",
        max_age=7 * 24 * 60 * 60,
    )

    return {
        "user_id": user_id,
        "email": session_data.email,
        "name": session_data.name,
        "picture": session_data.picture,
        "session_token": session_data.session_token,
    }


@router.get("/auth/me")
async def get_me(request: Request):
    from server import get_current_user
    current_user = await get_current_user(request)
    return current_user


@router.post("/auth/logout")
async def logout(request: Request, response: Response):
    from server import db, get_session_from_request
    session = await get_session_from_request(request)
    if session:
        await db.user_sessions.delete_one({"session_token": session.session_token})
    response.delete_cookie(key="session_token", path="/")
    return {"message": "Logged out successfully"}
