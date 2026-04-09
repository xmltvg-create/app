# Route Delivery Optimizer - Product Requirements

## Problem Statement
Build a delivery route optimization app (React Native/Expo + FastAPI) that produces efficient, non-overlapping routes comparable to commercial tools like Circuit.

## Architecture
- **Frontend**: React Native Expo (TypeScript) with Mapbox GL JS via WebView
- **Backend**: FastAPI + Motor (async MongoDB)
- **Primary Solver**: VROOM (pyvroom v1.15.0) + LKH-3 post-processing
- **Duration Matrix**: Self-hosted OSRM (MLD, Queensland OSM, port 5000)
- **Fallback Solver**: OR-Tools -> 2-Opt chain
- **Mapping**: Mapbox Directions API for route rendering

## Optimization Pipeline
1. OSRM Table API -> full NxN duration matrix (0.2s for 123 stops)
2. VROOM solve (exploration_level=5, ~1s)
3. LKH-3 refinement (ATSP, 5 runs, 10s limit) -- only keeps result if better
4. Fallback: 3-opt if LKH binary missing, OR-Tools if VROOM fails, 2-Opt last resort

## Key Files
- `/app/backend/server.py` - Backend (~5,700 lines)
- `/app/frontend/app/(tabs)/index.tsx` - Core UI (~3,700 lines)
- `/app/boot.sh` - Production boot script
- `/etc/supervisor/conf.d/osrm.conf` - OSRM supervisor config
- `/usr/local/bin/LKH` - LKH-3 binary

## Completed Features
- [x] VROOM VRP solver with LKH-3 post-processing
- [x] Self-hosted OSRM (Queensland OSM, MLD, single-call 123x123 matrix)
- [x] 3-opt local search (fallback when LKH unavailable)
- [x] OR-Tools backup solver
- [x] Global optimization (no forced cluster_first for VROOM/OR-Tools)
- [x] Auto-algorithm selection (defaults to VROOM)
- [x] DEV_MODE via env var (production-ready auth toggle)
- [x] Production boot script (/app/boot.sh)
- [x] XLS Import, geocoding, stop editing, deletion
- [x] Route overview, Kubernetes health probes
- [x] **OSRM Matrix Cache** (TTL 10min, max 50 entries, order-independent key)
- [x] **Cache Stats Endpoint** (`GET /api/cache/stats`)

## Key API Endpoints
- `POST /api/optimize` - Main optimization (algorithm: auto/vroom/ortools/...)
- `GET /api/optimize/algorithms` - Available algorithms list
- `POST /api/stops/{id}/regeocode` - Re-geocode a stop
- `DELETE /api/stops/{id}` - Delete a stop
- `GET /api/cache/stats` - Cache hit/miss stats for OSRM matrix and directions

## Performance (123 stops)
- Distance: 69.36 km
- Total response: ~13s (OSRM 0.3s + VROOM+LKH 1.5s + Mapbox directions 10s)
- **With cache**: OSRM matrix step drops to 0ms on repeat optimizations

## Caching Architecture
- `_osrm_matrix_cache`: In-memory TTLCache (TTL=600s, max 50 entries)
  - Key: SHA-256 hash of sorted (lat,lng) pairs (order-independent)
  - Stores full NxN duration matrix
  - Avoids redundant OSRM calls when re-optimizing same stops
- `_directions_cache`: In-memory TTLCache (TTL=30s, max 200 entries)
  - Caches Mapbox directions for repeated GPS ticks

## P2 - Future Features
- Or-opt moves (relocate 1-3 stop sequences)
- Time windows support (VROOM native)
- Multi-vehicle splitting (VROOM native)
- Delivery Proof Photos
- Customer ETA Link
- Route History & Stats

## P3 - Nice to Have
- Offline Mode
- Traffic-aware routing (deferred - OSRM uses static OSM, no live traffic)
- Route Line Mode Toggle

## Refactoring Backlog
- server.py (~5,700 lines) decomposition
- index.tsx (~3,700 lines) component extraction
