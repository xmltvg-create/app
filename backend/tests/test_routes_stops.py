"""Regression tests for `routes/stops.py` after extraction from `server.py`.

Verifies GET/POST/PUT/DELETE /api/stops, /api/stops/{id} complete/uncomplete,
/api/stops/reorder, /api/stops/clear, /api/debug/stops-coords all work from
the new module. Runs in-process via FastAPI TestClient and overrides the
`_current_user` dep so we don't need a real session.

Isolation: every test runs for a dedicated `pytest-user-<uuid>` so real
user data is never touched, and the fixture wipes that user's stops at teardown.

Usage:
    cd /app/backend && pytest tests/test_routes_stops.py -q
"""
from __future__ import annotations

import os
import sys
import uuid
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

# Make sure /app/backend is importable regardless of pytest cwd.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


@pytest.fixture(scope="module")
def client():
    import server  # noqa: WPS433 — imported after sys.path rewrite.
    from routes.stops import _current_user

    test_user = server.User(
        user_id=f"pytest-user-{uuid.uuid4().hex[:8]}",
        email="pytest@example.com",
        name="Pytest User",
        picture=None,
        created_at=datetime.now(timezone.utc),
    )

    # Override the dep used by routes/stops.py. We set it on the FastAPI app
    # (not the APIRouter) so TestClient sees the override.
    server.app.dependency_overrides[_current_user] = lambda: test_user

    with TestClient(server.app) as tc:
        tc._test_user_id = test_user.user_id  # stash for cleanup
        yield tc

    # Teardown: wipe anything this user inserted so the test DB stays tidy.
    # `asyncio.run` spins up a fresh event loop — TestClient's context
    # manager already closed the one it was using.
    import asyncio

    async def _cleanup():
        await server.db.stops.delete_many({"user_id": test_user.user_id})

    try:
        asyncio.run(_cleanup())
    except RuntimeError:
        # If motor clung to the old loop we can't cleanly await — accept the
        # tiny residue (scoped to the pytest-user-<uuid> anyway).
        pass
    server.app.dependency_overrides.pop(_current_user, None)


@pytest.fixture(autouse=True)
def _reset(client):
    """Wipe stops between tests — each test expects an empty list to start."""
    client.delete("/api/stops")
    yield


# ── Tests ─────────────────────────────────────────────────────────────────


def test_list_empty(client):
    resp = client.get("/api/stops")
    assert resp.status_code == 200
    assert resp.json() == []


def test_create_and_list(client):
    payload = {
        "address": "1 Test St, Brisbane QLD",
        "name": "stop-a",
        "latitude": -27.4698,
        "longitude": 153.0251,
    }
    resp = client.post("/api/stops", json=payload)
    assert resp.status_code == 200, resp.text
    stop = resp.json()
    assert stop["address"] == payload["address"]
    assert stop["order"] == 0
    assert stop["completed"] is False

    resp = client.get("/api/stops")
    assert resp.status_code == 200
    assert len(resp.json()) == 1


def test_create_is_idempotent_by_coords(client):
    payload = {
        "address": "1 Idem St",
        "name": "dup",
        "latitude": -27.0,
        "longitude": 153.0,
    }
    a = client.post("/api/stops", json=payload).json()
    b = client.post("/api/stops", json=payload).json()
    assert a["id"] == b["id"], "same coords+address should return the same stop"


def test_update_partial_and_delivery_sync(client):
    created = client.post("/api/stops", json={
        "address": "2 Update St", "name": "upd",
        "latitude": -27.1, "longitude": 153.1,
    }).json()

    # Mark completed via PUT — delivery_status should flip to 'delivered'.
    resp = client.put(f"/api/stops/{created['id']}", json={"completed": True})
    assert resp.status_code == 200
    assert resp.json()["delivery_status"] == "delivered"

    # Un-complete → delivery_status flips back to 'pending'.
    resp = client.put(f"/api/stops/{created['id']}",
                      json={"completed": False, "delivery_status": "delivered"})
    assert resp.json()["delivery_status"] == "pending"


def test_complete_uncomplete_endpoints(client):
    s = client.post("/api/stops", json={
        "address": "3 Complete St", "name": "c",
        "latitude": -27.2, "longitude": 153.2,
    }).json()

    resp = client.post(f"/api/stops/{s['id']}/complete")
    assert resp.status_code == 200
    assert resp.json()["completed"] is True
    assert resp.json()["delivery_status"] == "delivered"

    resp = client.post(f"/api/stops/{s['id']}/uncomplete")
    assert resp.status_code == 200
    assert resp.json()["completed"] is False
    assert resp.json()["delivery_status"] == "pending"


def test_delete_reindexes_remaining_stops(client):
    created = [
        client.post("/api/stops", json={
            "address": f"{i} Order St", "name": f"o{i}",
            "latitude": -27.0 - i * 0.01, "longitude": 153.0 + i * 0.01,
        }).json()
        for i in range(3)
    ]
    assert [s["order"] for s in created] == [0, 1, 2]

    # Delete the middle one — remaining two must re-index to 0, 1.
    resp = client.delete(f"/api/stops/{created[1]['id']}")
    assert resp.status_code == 200
    assert resp.json()["remaining_count"] == 2

    listing = sorted(client.get("/api/stops").json(), key=lambda s: s["order"])
    assert [s["order"] for s in listing] == [0, 1]
    assert {s["id"] for s in listing} == {created[0]["id"], created[2]["id"]}


def test_reorder(client):
    stops = [
        client.post("/api/stops", json={
            "address": f"{i} Reorder St", "name": f"r{i}",
            "latitude": -27.3 - i * 0.01, "longitude": 153.3 + i * 0.01,
        }).json()
        for i in range(3)
    ]
    # Reverse the order.
    reversed_ids = [s["id"] for s in reversed(stops)]
    resp = client.post("/api/stops/reorder", json={"stop_ids": reversed_ids})
    assert resp.status_code == 200

    listing = sorted(client.get("/api/stops").json(), key=lambda s: s["order"])
    assert [s["id"] for s in listing] == reversed_ids


def test_clear_all(client):
    for i in range(2):
        client.post("/api/stops", json={
            "address": f"{i} Clr St", "name": f"x{i}",
            "latitude": -27.4 - i * 0.01, "longitude": 153.4 + i * 0.01,
        })

    resp = client.post("/api/stops/clear")
    assert resp.status_code == 200
    assert resp.json()["deleted_count"] == 2
    assert client.get("/api/stops").json() == []


def test_debug_stops_coords(client):
    client.post("/api/stops", json={
        "address": "Debug Address 12345", "name": "d",
        "latitude": -27.5, "longitude": 153.5,
    })
    resp = client.get("/api/debug/stops-coords")
    assert resp.status_code == 200
    rows = resp.json()
    assert len(rows) == 1
    assert rows[0]["lat"] == -27.5 and rows[0]["lng"] == 153.5
