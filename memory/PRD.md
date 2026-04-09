# Route Delivery Optimizer - Product Requirements

## Problem Statement
Build a delivery route optimization app (React Native/Expo + FastAPI) that produces efficient, non-overlapping routes comparable to commercial tools like Circuit.

## Architecture
- **Frontend**: React Native Expo (TypeScript) with MapLibre GL JS via WebView (OpenFreeMap tiles)
- **Backend**: FastAPI + Motor (async MongoDB)
- **Primary Solver**: VROOM (pyvroom v1.15.0) + LKH-3 post-processing
- **Duration Matrix**: Self-hosted OSRM (MLD, Queensland OSM, port 5000)
- **Route Geometry**: OSRM Route API (local, zero-cost)
- **Reverse Geocoding**: Nominatim (OpenStreetMap, free)
- **Fallback Solver**: OR-Tools -> 2-Opt chain
- **Fallback Directions**: Mapbox Directions API (only if OSRM down)
- **Map Tiles**: OpenFreeMap Liberty (streets), ESRI World Imagery (satellite)

## Optimization Pipeline
1. OSRM Table API -> full NxN duration matrix (0.2s for 123 stops)
2. VROOM solve (exploration_level=5, ~1s)
3. LKH-3 refinement (ATSP, 5 runs, 10s limit) -- only keeps result if better
4. **Or-opt polish** — relocates 1-3 consecutive stop sequences to better positions
5. Fallback: 3-opt if LKH binary missing, OR-Tools if VROOM fails, 2-Opt last resort

## Key Files
- `/app/backend/server.py` - Backend (~5,800 lines)
- `/app/frontend/app/(tabs)/index.tsx` - Core UI (~3,700 lines)
- `/app/frontend/src/hooks/useNavigationMapHtml.ts` - Navigation map (MapLibre GL JS)
- `/app/frontend/src/hooks/usePlanningMapHtml.ts` - Planning map (MapLibre GL JS)
- `/app/boot.sh` - Production boot script (OSRM Boost libs)
- `/etc/supervisor/conf.d/osrm.conf` - OSRM supervisor config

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
- [x] OSRM Matrix Cache (TTL 10min, max 50 entries, order-independent key)
- [x] Cache Stats Endpoint (`GET /api/cache/stats`)
- [x] **MapLibre GL JS** migration (replaced Mapbox GL JS entirely)
- [x] **OSRM Route API** for directions (replaced Mapbox Directions API)
- [x] **Nominatim** reverse geocoding (replaced Mapbox Geocoding)
- [x] **OpenFreeMap** tiles (streets) + **ESRI** satellite tiles
- [x] Human-readable navigation instructions via `_maneuver_instruction()`

## Mapbox Dependency Status
**FULLY ELIMINATED** — Zero Mapbox API calls in entire pipeline:
- Map rendering: MapLibre GL JS + OpenFreeMap/ESRI tiles
- Route geometry & directions: OSRM Route API (local)
- Duration matrix: OSRM Table API (local)
- Distance matrix: OSRM Table API with annotations=distance (local)
- Total road distance: OSRM Route API (local)
- Reverse geocoding: Nominatim (OSM)
- Mapbox token kept in .env only as emergency fallback

## Key API Endpoints
- `POST /api/optimize` - Main optimization (OSRM→VROOM→LKH pipeline)
- `GET /api/directions` - Route geometry (OSRM primary, Mapbox fallback)
- `GET /api/cache/stats` - Cache hit/miss stats
- `POST /api/stops/{id}/regeocode` - Re-geocode a stop
- `DELETE /api/stops/{id}` - Delete a stop

## Caching Architecture
- `_osrm_matrix_cache`: TTLCache (TTL=600s, max 50) — OSRM duration matrices
- `_directions_cache`: TTLCache (TTL=30s, max 200) — Route directions

## P2 - Future Features
- Or-opt moves (relocate 1-3 stop sequences)
- Time windows support (VROOM native)
- Multi-vehicle splitting (VROOM native)
- Delivery Proof Photos
- Customer ETA Link
- Route History & Stats

## P3 - Nice to Have
- Offline Mode
- Traffic-aware routing (OSRM uses static OSM, no live traffic)
- Route Line Mode Toggle

## Refactoring Backlog
- server.py (~5,800 lines) decomposition
- index.tsx (~3,700 lines) component extraction
