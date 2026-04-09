# Route Delivery Optimizer - Product Requirements

## Problem Statement
Build a delivery route optimization app (React Native/Expo + FastAPI) that produces efficient, non-overlapping routes comparable to commercial tools like Circuit.

## Architecture
- **Frontend**: React Native Expo (TypeScript) with MapLibre GL JS via WebView (OpenFreeMap tiles)
- **Backend**: FastAPI + Motor (async MongoDB)
- **Primary Solver**: VROOM (pyvroom v1.15.0) + LKH-3 post-processing + Or-opt polish
- **Duration Matrix**: Self-hosted OSRM (MLD, Queensland OSM, port 5000)
- **Distance Matrix**: OSRM Table API with annotations=distance
- **Route Geometry**: OSRM Route API (local, zero-cost)
- **Reverse Geocoding**: Nominatim (OpenStreetMap, free)
- **Map Tiles**: OpenFreeMap Liberty (streets), ESRI World Imagery (satellite)

## Optimization Pipeline
1. OSRM Table API -> full NxN duration + distance matrices
2. (Optional) Traffic multiplier applied to duration matrix
3. VROOM solve (exploration_level=5)
4. LKH-3 refinement (fallback: 3-opt)
5. Or-opt polish (relocate 1-3 stop sequences)
6. OSRM Route API for total road distance

## Completed Features
- [x] VROOM VRP solver + LKH-3 + Or-opt post-processing
- [x] Self-hosted OSRM (duration + distance matrices, route geometry)
- [x] MapLibre GL JS (replaced Mapbox GL JS entirely)
- [x] OpenFreeMap tiles (streets) + ESRI satellite tiles
- [x] Nominatim reverse geocoding (replaced Mapbox Geocoding)
- [x] OSRM Matrix Cache (TTL 10min, 50 entries, order-independent key)
- [x] OSRM Distance Cache (TTL 10min, 50 entries)
- [x] Directions Cache (TTL 30s, 200 entries)
- [x] **Traffic-aware routing** — time-of-day multipliers (AM peak 1.35x, PM peak 1.40x, etc.)
- [x] **Route Line Mode Toggle** — full/leg/remaining display modes in navigation WebView
- [x] **Offline Mode** — stops + route geometry cached in AsyncStorage with fallback loading
- [x] **Auto-collapsed navigation bar** — bottom panel starts minimized in driving mode
- [x] `GET /api/traffic/info` endpoint with schedule
- [x] `GET /api/cache/stats` endpoint (3 caches: osrm_matrix, osrm_distance, directions)
- [x] XLS Import, geocoding, stop editing, deletion
- [x] Route overview, Kubernetes health probes
- [x] OR-Tools fallback solver, 3-opt, 2-opt chain
- [x] **Route History & Stats** — auto-archive on New Route, history list/detail/delete, aggregate lifetime stats, **resume route from history**
- [x] **Auto-collapsed navigation bar** — bottom panel starts minimized in driving mode
- [x] **Grouped stop cards** — sidebar consolidates same-building stops into single cards with multiplier badge and sub-stop list

## Mapbox Dependency Status
**FULLY ELIMINATED** — Zero Mapbox API calls in entire pipeline.

## Key API Endpoints
- `POST /api/optimize` — Main optimization (supports `traffic_aware`, `departure_hour`)
- `GET /api/directions` — Route geometry (OSRM primary, Mapbox fallback)
- `GET /api/traffic/info` — Current traffic multiplier and schedule
- `GET /api/cache/stats` — Cache hit/miss stats (3 caches)
- `POST /api/stops/{id}/regeocode` — Re-geocode a stop
- `DELETE /api/stops/{id}` — Delete a stop
- `POST /api/routes/archive` — Snapshot current stops to route history
- `GET /api/routes/history` — List all archived routes (summary only)
- `GET /api/routes/history/{id}` — Full detail of a specific archived route
- `DELETE /api/routes/history/{id}` — Delete a route from history
- `GET /api/routes/stats` — Aggregate lifetime delivery stats

## Traffic Multiplier Schedule
| Period | Hours | Multiplier |
|--------|-------|------------|
| Night (free flow) | 20:00-05:00 | 1.00x |
| Early morning | 05:00-07:00 | 1.10x |
| AM peak | 07:00-09:00 | 1.35x |
| Post-AM peak | 09:00-10:00 | 1.15x |
| Midday | 10:00-15:00 | 1.05x |
| School run | 15:00-16:00 | 1.20x |
| PM peak | 16:00-18:00 | 1.40x |
| Post-PM peak | 18:00-20:00 | 1.15x |

## P2 - Future Features
- Customer ETA Link
- Route History & Stats

## Refactoring Backlog
- server.py (~6,100 lines) decomposition
- index.tsx (~3,800 lines) component extraction
