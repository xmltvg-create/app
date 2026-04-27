"""Stop CRUD + reorder + complete/uncomplete endpoints.

Owns the lightweight, dependency-minimal half of the `/api/stops/*` surface:

    GET    /stops                     → list in order
    POST   /stops                     → idempotent create (suburb auto-resolved)
    PUT    /stops/{id}                → partial update with delivery-status sync
    DELETE /stops                     → wipe all (New Route)
    POST   /stops/clear               → POST equivalent for proxies that block DELETE
    DELETE /stops/{id}                → single delete + contiguous reindex
    POST   /stops/{id}/complete       → mark delivered
    POST   /stops/{id}/uncomplete     → un-mark delivered
    POST   /stops/reorder             → bulk reorder
    GET    /debug/stops-coords        → diagnostic (kept here because it's tiny)

Heavy siblings that touch Mapbox, ArcGIS or iterative geocoding — `regeocode`,
`refresh-suburbs`, `stops/export/xlsx`, `/car/*` — stay in `server.py` until
they earn their own domain module (geocoding.py / car.py / exports.py).

Shared helpers (`Stop`, `StopCreate`, `StopUpdate`, `ReorderRequest`, suburb
helpers, metadata builder, `db`, `get_current_user`) are lazy-imported from
`server` inside a thin dependency wrapper — same pattern as `routes/auth.py`
— so this module loads cleanly before `server.py` has finished initialising.
"""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, Request

logger = logging.getLogger("server")
router = APIRouter()


async def _current_user(request: Request):
    """Dep wrapper — defers the `server` import until the first request so the
    module can load before `server.py` finishes defining its symbols."""
    from server import get_current_user  # noqa: WPS433
    return await get_current_user(request)


@router.get("/debug/stops-coords")
async def debug_stops_coords(current_user=Depends(_current_user)):
    from server import db  # noqa: WPS433
    stops = await db.stops.find(
        {"user_id": current_user.user_id}, {"_id": 0}
    ).sort("order", 1).to_list(1000)
    return [{
        "order": s.get("order"),
        "address": s.get("address", "")[:50],
        "lat": s.get("latitude"),
        "lng": s.get("longitude"),
    } for s in stops]


@router.get("/stops")
async def get_stops(current_user=Depends(_current_user)):
    from server import db, Stop  # noqa: WPS433
    stops = await db.stops.find(
        {"user_id": current_user.user_id}, {"_id": 0}
    ).sort("order", 1).to_list(1000)
    return [Stop(**s) for s in stops]


@router.post("/stops")
async def create_stop(request: Request, current_user=Depends(_current_user)):
    from server import (  # noqa: WPS433
        db, Stop, StopCreate,
        extract_suburb_from_address, reverse_geocode_suburb,
        _build_stop_geocode_metadata,
    )

    body = await request.json()
    stop_data = StopCreate(**body)

    # Idempotency: dedupe by (coords, address) to survive client retries.
    existing = await db.stops.find_one({
        "user_id": current_user.user_id,
        "latitude": stop_data.latitude,
        "longitude": stop_data.longitude,
        "address": stop_data.address,
    }, {"_id": 0})
    if existing:
        return Stop(**existing)

    max_order_doc = await db.stops.find(
        {"user_id": current_user.user_id}, {"order": 1, "_id": 0}
    ).sort("order", -1).limit(1).to_list(1)
    max_order = max_order_doc[0]["order"] if max_order_doc else -1

    suburb = stop_data.suburb
    if not suburb:
        suburb = extract_suburb_from_address(stop_data.address)
    if not suburb:
        suburb = await reverse_geocode_suburb(stop_data.latitude, stop_data.longitude)

    stop = Stop(
        id=str(uuid.uuid4()),
        user_id=current_user.user_id,
        address=stop_data.address,
        name=stop_data.name,
        suburb=suburb,
        latitude=stop_data.latitude,
        longitude=stop_data.longitude,
        priority=stop_data.priority,
        time_window=stop_data.time_window,
        notes=stop_data.notes,
        weight=stop_data.weight,
        quantity=stop_data.quantity,
        geocode_metadata=_build_stop_geocode_metadata(stop_data.geocode_metadata),
        delivery_status=stop_data.delivery_status or "pending",
        failure_reason=stop_data.failure_reason,
        order=max_order + 1,
    )
    await db.stops.insert_one(stop.dict())
    return stop


@router.put("/stops/{stop_id}")
async def update_stop(stop_id: str, request: Request, current_user=Depends(_current_user)):
    from server import (  # noqa: WPS433
        db, Stop, StopUpdate, _build_stop_geocode_metadata,
    )

    body = await request.json()
    stop_data = StopUpdate(**body)

    existing = await db.stops.find_one(
        {"id": stop_id, "user_id": current_user.user_id}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Stop not found")

    update_dict = {k: v for k, v in stop_data.dict().items() if v is not None}
    if "time_window" in update_dict and update_dict["time_window"]:
        update_dict["time_window"] = (
            update_dict["time_window"].dict()
            if hasattr(update_dict["time_window"], "dict")
            else update_dict["time_window"]
        )
    if "geocode_metadata" in update_dict:
        update_dict["geocode_metadata"] = _build_stop_geocode_metadata(
            update_dict.get("geocode_metadata")
        )
    if update_dict.get("completed") is True and "delivery_status" not in update_dict:
        update_dict["delivery_status"] = "delivered"
    if update_dict.get("completed") is False and update_dict.get("delivery_status") == "delivered":
        update_dict["delivery_status"] = "pending"

    if update_dict:
        await db.stops.update_one({"id": stop_id}, {"$set": update_dict})

    updated = await db.stops.find_one({"id": stop_id}, {"_id": 0})
    return Stop(**updated)


@router.delete("/stops")
async def delete_all_stops(current_user=Depends(_current_user)):
    from server import db  # noqa: WPS433
    result = await db.stops.delete_many({"user_id": current_user.user_id})
    return {"message": f"Deleted {result.deleted_count} stops", "deleted_count": result.deleted_count}


@router.post("/stops/clear")
async def clear_all_stops(current_user=Depends(_current_user)):
    """POST alternative for proxies that block DELETE."""
    from server import db  # noqa: WPS433
    result = await db.stops.delete_many({"user_id": current_user.user_id})
    return {"message": f"Deleted {result.deleted_count} stops", "deleted_count": result.deleted_count}


@router.delete("/stops/{stop_id}")
async def delete_stop(stop_id: str, current_user=Depends(_current_user)):
    from server import db  # noqa: WPS433
    from pymongo import UpdateOne  # noqa: WPS433

    result = await db.stops.delete_one({"id": stop_id, "user_id": current_user.user_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Stop not found")

    # Re-index so `order` stays contiguous — drivers rely on it for next-stop
    # lookup even after deletions mid-route.
    remaining_stops = await db.stops.find(
        {"user_id": current_user.user_id}, {"id": 1, "order": 1, "_id": 0}
    ).sort("order", 1).to_list(2000)

    if remaining_stops:
        reorder_ops = [
            UpdateOne(
                {"id": stop["id"], "user_id": current_user.user_id},
                {"$set": {"order": index}},
            )
            for index, stop in enumerate(remaining_stops)
        ]
        await db.stops.bulk_write(reorder_ops, ordered=False)

    return {
        "message": "Stop deleted",
        "deleted_stop_id": stop_id,
        "remaining_count": len(remaining_stops),
    }


@router.post("/stops/{stop_id}/arrived")
async def mark_arrived(stop_id: str, request: Request, current_user=Depends(_current_user)):
    """Records the moment the driver crossed the geofence around a stop.

    Combined with `/complete`, gives us `service_time = completed_at -
    arrived_at` per stop — the dataset Phase-1 service-time learning
    needs. The optional GPS payload is stamped here too because the fix
    captured at *arrival* (still moving, still on the road) is the cleanest
    signal for "what's the actual access edge?" — completion fixes are
    often taken at the front door, several metres off the road network.

    Body (all optional): {lat, lng, accuracy_m}.
    Idempotent: a re-fire on the same stop is a no-op (we keep the first
    arrival timestamp; geofence jitter shouldn't reset the clock).
    """
    from server import db, Stop  # noqa: WPS433
    existing = await db.stops.find_one(
        {"id": stop_id, "user_id": current_user.user_id}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Stop not found")

    # Idempotent: keep the earliest arrival time so geofence jitter or
    # offline-replay re-fires can't reset the clock.
    if existing.get("arrived_at"):
        return Stop(**existing)

    body: dict = {}
    try:
        body = await request.json()
    except Exception:
        body = {}  # accept empty body — GPS is best-effort

    update: dict = {"arrived_at": datetime.now(timezone.utc)}
    lat = body.get("lat")
    lng = body.get("lng")
    if isinstance(lat, (int, float)) and isinstance(lng, (int, float)):
        update["arrival_lat"] = float(lat)
        update["arrival_lng"] = float(lng)
    acc = body.get("accuracy_m")
    if isinstance(acc, (int, float)):
        update["arrival_accuracy_m"] = float(acc)

    await db.stops.update_one({"id": stop_id}, {"$set": update})
    updated = await db.stops.find_one({"id": stop_id}, {"_id": 0})
    return Stop(**updated)


@router.post("/stops/{stop_id}/complete")
async def complete_stop(stop_id: str, request: Request, current_user=Depends(_current_user)):
    """Mark a stop delivered.

    Now accepts an optional GPS payload `{lat, lng, accuracy_m}` from the
    "Mark Delivered" tap so we can later learn (a) the actual driveway/door
    side from the offset between geocoded centroid and observed delivery
    fix, (b) realistic service times from `completed_at - arrived_at`. GPS
    is best-effort: if the body is empty or fields are missing the stop is
    still marked delivered the same way it always was — no behavioural
    regression for drivers with revoked location permissions or weak GPS.
    """
    from server import db, Stop  # noqa: WPS433
    existing = await db.stops.find_one(
        {"id": stop_id, "user_id": current_user.user_id}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Stop not found")

    update: dict = {
        "completed": True,
        "completed_at": datetime.now(timezone.utc),
        "delivery_status": "delivered",
        "failure_reason": None,
    }

    body: dict = {}
    try:
        body = await request.json()
    except Exception:
        body = {}

    lat = body.get("lat")
    lng = body.get("lng")
    if isinstance(lat, (int, float)) and isinstance(lng, (int, float)):
        update["completion_lat"] = float(lat)
        update["completion_lng"] = float(lng)
    acc = body.get("accuracy_m")
    if isinstance(acc, (int, float)):
        update["completion_accuracy_m"] = float(acc)

    await db.stops.update_one({"id": stop_id}, {"$set": update})
    updated = await db.stops.find_one({"id": stop_id}, {"_id": 0})
    return Stop(**updated)


@router.post("/stops/{stop_id}/uncomplete")
async def uncomplete_stop(stop_id: str, current_user=Depends(_current_user)):
    from server import db, Stop  # noqa: WPS433
    existing = await db.stops.find_one(
        {"id": stop_id, "user_id": current_user.user_id}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Stop not found")

    await db.stops.update_one(
        {"id": stop_id},
        {"$set": {
            "completed": False,
            "completed_at": None,
            "delivery_status": "pending",
        }},
    )
    updated = await db.stops.find_one({"id": stop_id}, {"_id": 0})
    return Stop(**updated)


@router.post("/stops/reorder")
async def reorder_stops(request: Request, current_user=Depends(_current_user)):
    """Bulk reorder — single `bulk_write` beats N individual updates on 100+ stops."""
    from server import db, ReorderRequest  # noqa: WPS433
    from pymongo import UpdateOne  # noqa: WPS433

    body = await request.json()
    reorder = ReorderRequest(**body)

    ops = [
        UpdateOne(
            {"id": stop_id, "user_id": current_user.user_id},
            {"$set": {"order": index}},
        )
        for index, stop_id in enumerate(reorder.stop_ids)
    ]
    if ops:
        await db.stops.bulk_write(ops, ordered=False)
    return {"message": "Stops reordered"}
