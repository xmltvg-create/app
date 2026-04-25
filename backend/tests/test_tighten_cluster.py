"""Tests for `POST /api/optimize/tighten-cluster`.

Uses TestClient + DEV_MODE=true. Seed via sync pymongo to avoid pytest-asyncio's
event-loop tangles with motor.
"""
from __future__ import annotations

import os
import sys
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pymongo import MongoClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

os.environ["DEV_MODE"] = "true"  # must be set BEFORE server import
from dotenv import load_dotenv
load_dotenv(Path(__file__).resolve().parent.parent / ".env")

from server import app  # noqa: E402


_sync_db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]


@pytest.fixture(scope="module")
def client():
    # Module-scoped so the FastAPI lifespan (which owns the motor event loop)
    # runs once. Function-scoped TestClients close the loop after the first
    # test, which then breaks every subsequent request → "Event loop is closed".
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def seeded_spike():
    """Seed A, SPIKE(5km north), C, D, E with SPIKE in position 1."""
    _sync_db.stops.delete_many({"user_id": "dev-user-123"})
    coords = [
        ("A", -26.65, 153.09),
        ("SPIKE", -26.60, 153.095),
        ("C", -26.65, 153.10),
        ("D", -26.65, 153.11),
        ("E", -26.65, 153.12),
    ]
    docs = []
    for i, (name, lat, lon) in enumerate(coords):
        sid = "spike-id" if name == "SPIKE" else str(uuid.uuid4())
        docs.append({
            "id": sid,
            "user_id": "dev-user-123",
            "address": name,
            "name": name,
            "latitude": lat,
            "longitude": lon,
            "completed": False,
            "order": i,
        })
    _sync_db.stops.insert_many(docs)
    yield "spike-id"
    _sync_db.stops.delete_many({"user_id": "dev-user-123"})


@pytest.fixture()
def two_pending_only():
    _sync_db.stops.delete_many({"user_id": "dev-user-123"})
    _sync_db.stops.insert_many([
        {"id": "x1", "user_id": "dev-user-123", "address": "X1", "name": "X1",
         "latitude": -26.65, "longitude": 153.09, "completed": False, "order": 0},
        {"id": "x2", "user_id": "dev-user-123", "address": "X2", "name": "X2",
         "latitude": -26.65, "longitude": 153.10, "completed": False, "order": 1},
    ])
    yield
    _sync_db.stops.delete_many({"user_id": "dev-user-123"})


def test_tighten_relocates_spike_and_reduces_distance(client, seeded_spike):
    r = client.post(
        "/api/optimize/tighten-cluster",
        json={"suspect_id": seeded_spike},
    )
    assert r.status_code == 200, r.text
    body = r.json()

    assert body["from_position"] == 1
    assert body["to_position"] != 1
    assert body["moved_stop_id"] == "spike-id"
    assert body["haversine_km_after"] < body["haversine_km_before"]
    assert body["saved_km"] > 0

    ids = [s["id"] for s in body["stops"]]
    assert len(ids) == 5 and len(set(ids)) == 5
    assert "spike-id" in ids
    assert body["optimized_sequence"] == ids
    assert isinstance(body["cluster_warnings"], list)


def test_tighten_persists_new_order_to_mongo(client, seeded_spike):
    r = client.post(
        "/api/optimize/tighten-cluster",
        json={"suspect_id": seeded_spike},
    )
    assert r.status_code == 200
    response_order = [s["id"] for s in r.json()["stops"]]
    db_order = [
        s["id"]
        for s in _sync_db.stops.find(
            {"user_id": "dev-user-123"}, {"_id": 0}
        ).sort("order", 1)
    ]
    assert db_order == response_order


def test_tighten_returns_404_for_unknown_suspect(client, seeded_spike):
    r = client.post(
        "/api/optimize/tighten-cluster",
        json={"suspect_id": "does-not-exist"},
    )
    assert r.status_code == 404
    assert "not found" in r.json()["detail"].lower()


def test_tighten_rejects_when_fewer_than_3_pending(client, two_pending_only):
    r = client.post(
        "/api/optimize/tighten-cluster",
        json={"suspect_id": "x1"},
    )
    assert r.status_code == 400
    assert "at least 3" in r.json()["detail"].lower()
