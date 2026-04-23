"""Shared SQLite-backed disk cache used by the map-tile routes.

Turns the per-instance in-memory dicts in `tiles.py` / `housenumbers.py` into
a durable, fork-surviving store. Keyed by a free-form string (e.g.
`"parcels:18/239312/154821"`, `"housenumbers:bbox=153.12,-26.82,153.13,-26.81"`,
`"map/sprites/ofm.json"`) mapping to gzipped-or-raw bytes + a fetched-at
timestamp. A single writer + single connection, async-friendly (all DB work
is wrapped in `run_in_executor` to avoid blocking the event loop).

Design notes
------------
* SQLite with `journal_mode=WAL` + `synchronous=NORMAL` is fine for our
  workload (~thousands of writes/hour, single process, no cross-host sync).
* Size-capped via a cheap `ORDER BY fetched_at LIMIT` purge when row count
  > `MAX_ROWS`. Cadence: every 500 writes.
* TTL is enforced at READ time (not via a background job) to keep the
  scheduler simple. Callers pass `max_age_s`; `None` means "never stale".
* The cache is safe to delete at any time — `ensure_schema()` re-creates it
  on next boot and the existing in-memory dicts keep serving warm requests
  while SQLite rebuilds.
"""
from __future__ import annotations

import asyncio
import gzip
import logging
import os
import sqlite3
import time
from pathlib import Path
from typing import Optional

logger = logging.getLogger("server")

_DB_PATH = os.environ.get("TILE_CACHE_DB", "/app/tiles/qld_cache.db")
_MAX_ROWS = 200_000  # ~200 MB at avg 1 KB per tile — plenty for QLD.
_WRITES_BETWEEN_PURGES = 500
# gzip magic: rows written by the gzip-aware `put()` start with b"\x1f\x8b".
# Older rows (if any) start with `{` or a PNG/PBF magic — so the discriminator
# is zero-ambiguity and we can layer gzip in without a DB migration.
_GZIP_MAGIC = b"\x1f\x8b"
_GZIP_MIN_BYTES = 512  # Below this size, gzip overhead is a net loss.

_conn: Optional[sqlite3.Connection] = None
_writes_since_purge = 0
_lock = asyncio.Lock()


def _ensure_schema() -> sqlite3.Connection:
    """Open (or reopen) the SQLite file. Idempotent — re-running after a
    `rm` of the DB rebuilds schema on the next call."""
    global _conn
    Path(_DB_PATH).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(_DB_PATH, check_same_thread=False, timeout=5.0)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.execute(
        """CREATE TABLE IF NOT EXISTS tile_cache (
            key TEXT PRIMARY KEY,
            data BLOB NOT NULL,
            content_type TEXT NOT NULL,
            fetched_at REAL NOT NULL
        )"""
    )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_fetched_at ON tile_cache(fetched_at)")
    conn.commit()
    _conn = conn
    return conn


def _get_conn() -> sqlite3.Connection:
    return _conn if _conn is not None else _ensure_schema()


def _purge_if_oversized(conn: sqlite3.Connection) -> None:
    global _writes_since_purge
    _writes_since_purge += 1
    if _writes_since_purge < _WRITES_BETWEEN_PURGES:
        return
    _writes_since_purge = 0
    row = conn.execute("SELECT COUNT(*) FROM tile_cache").fetchone()
    count = row[0] if row else 0
    if count > _MAX_ROWS:
        # Evict the oldest 10 % in one pass so we don't thrash.
        to_delete = max(1, count // 10)
        conn.execute(
            "DELETE FROM tile_cache WHERE key IN ("
            "  SELECT key FROM tile_cache ORDER BY fetched_at ASC LIMIT ?"
            ")",
            (to_delete,),
        )
        conn.commit()
        logger.info("tile_cache: evicted %d LRU rows (was %d)", to_delete, count)


def _get_sync(key: str, max_age_s: Optional[float]) -> Optional[tuple[bytes, str]]:
    conn = _get_conn()
    row = conn.execute(
        "SELECT data, content_type, fetched_at FROM tile_cache WHERE key = ?",
        (key,),
    ).fetchone()
    if not row:
        return None
    data, ct, fetched_at = row
    if max_age_s is not None and (time.time() - fetched_at) > max_age_s:
        return None  # stale — caller refetches
    raw = bytes(data)
    # Transparent gunzip: rows written after the gzip-on-write change start
    # with 0x1f 0x8b, older rows don't. The discriminator is safe because
    # neither JSON (`{`) nor PNG (`\x89PNG`) nor PBF (`\x08` varints) share
    # this magic.
    if raw[:2] == _GZIP_MAGIC:
        try:
            raw = gzip.decompress(raw)
        except Exception as e:
            # Extremely unlikely — corrupted row. Treat as miss so the
            # caller re-fetches upstream and overwrites the bad entry.
            logger.warning("tile_cache.get(%s): gzip decompress failed: %s", key, e)
            return None
    return raw, ct


def _put_sync(key: str, data: bytes, content_type: str) -> None:
    conn = _get_conn()
    # Gzip only when the payload is big enough to outweigh the header +
    # write cost. PBF fonts and PNG sprites are already compressed, so
    # double-compression wastes CPU — skip them.
    body = data
    if (len(data) >= _GZIP_MIN_BYTES
            and not content_type.startswith("image/")
            and "protobuf" not in content_type):
        compressed = gzip.compress(data, compresslevel=6)
        if len(compressed) < len(data):
            body = compressed
    conn.execute(
        "INSERT OR REPLACE INTO tile_cache (key, data, content_type, fetched_at) "
        "VALUES (?, ?, ?, ?)",
        (key, body, content_type, time.time()),
    )
    conn.commit()
    _purge_if_oversized(conn)


async def get(key: str, max_age_s: Optional[float] = None) -> Optional[tuple[bytes, str]]:
    """Return `(data, content_type)` if fresh, else None."""
    try:
        return await asyncio.get_running_loop().run_in_executor(
            None, _get_sync, key, max_age_s,
        )
    except Exception as e:
        logger.warning("tile_cache.get(%s) failed: %s", key, e)
        return None


async def put(key: str, data: bytes, content_type: str = "application/json") -> None:
    """Store or overwrite an entry. Best-effort — a write failure is logged
    but never propagates to the caller, because a degraded cache should not
    break the live request path."""
    async with _lock:
        try:
            await asyncio.get_running_loop().run_in_executor(
                None, _put_sync, key, data, content_type,
            )
        except Exception as e:
            logger.warning("tile_cache.put(%s) failed: %s", key, e)


def stats_sync() -> dict:
    """Synchronous introspection — safe to call from the CLI / health probe."""
    try:
        conn = _get_conn()
        count = conn.execute("SELECT COUNT(*) FROM tile_cache").fetchone()[0]
        size = Path(_DB_PATH).stat().st_size if Path(_DB_PATH).exists() else 0
        return {"rows": count, "bytes_on_disk": size, "path": _DB_PATH}
    except Exception as e:
        return {"error": str(e), "path": _DB_PATH}
