# Route Delivery Optimizer - Product Requirements

## Problem Statement
Build a delivery route optimization app (React Native/Expo + FastAPI) that produces efficient, non-overlapping routes comparable to commercial tools like Circuit. The primary solver is VROOM with OSRM duration matrices.

## Architecture
- **Frontend**: React Native Expo (TypeScript) with Mapbox GL JS via WebView
- **Backend**: FastAPI + Motor (async MongoDB)
- **Primary Solver**: VROOM (pyvroom v1.15.0) with exploration_level=5
- **Duration Matrix**: OSRM Table API (batched, serialized for rate limits)
- **Fallback Solver**: Google OR-Tools (v9.10.4067) TSP with PATH_CHEAPEST_ARC + GUIDED_LOCAL_SEARCH
- **Mapping**: Mapbox Directions API, OSRM Table API

## Key Files
- `/app/backend/server.py` - Monolithic backend (~5,500 lines)
- `/app/frontend/app/(tabs)/index.tsx` - Core UI (~3,700 lines)
- `/app/frontend/src/hooks/useNavigationMapHtml.ts` - Mapbox WebView logic
- `/app/frontend/src/store/stopsStore.ts` - State management

## Completed Features
- [x] XLS Import with address preservation
- [x] Geocoding with rooftop/routable point resolution
- [x] Stop details modal (edit address, re-geocode, delete)
- [x] Route overview (showRouteOverview)
- [x] **VROOM VRP Solver** (primary, exploration_level=5)
- [x] **OSRM Duration Matrix** (batched, serialized, with retry for rate limits)
- [x] OR-Tools fallback solver (PATH_CHEAPEST_ARC + GUIDED_LOCAL_SEARCH)
- [x] Open-path TSP (no return to depot)
- [x] Global optimization for all route sizes (no cluster_first for VROOM/OR-Tools)
- [x] Auto-algorithm selection (defaults to VROOM)
- [x] Frontend algorithm picker with VROOM option
- [x] Kubernetes health probes (/, /health, /ready, /live)
- [x] Waypoint click ID mapping fix in driving mode

## Routing Engine Stack
1. **VROOM** (default via `auto`): pyvroom + OSRM duration matrix
2. **OR-Tools**: PATH_CHEAPEST_ARC + GUIDED_LOCAL_SEARCH + OSRM/Mapbox duration matrix
3. **cluster_first**: For non-VROOM/non-OR-Tools algorithms with >40 stops
4. **Fallback chain**: VROOM → OR-Tools → 2-Opt

## OSRM Configuration
- URL: Configurable via `OSRM_URL` env var (default: `https://router.project-osrm.org`)
- Table API limit: ~100 coords per call on demo server
- Batching: Serialized with Semaphore(1), 3 retries with backoff for 429s
- For production: Self-host OSRM with local OSM data (unlimited table size)

## Key API Endpoints
- `POST /api/optimize` - Main optimization endpoint (algorithm: auto/vroom/ortools/...)
- `GET /api/optimize/recommend` - Algorithm recommendation
- `GET /api/optimize/algorithms` - Available algorithms list
- `POST /api/stops/{id}/regeocode` - Re-geocode a stop
- `DELETE /api/stops/{id}` - Delete a stop
- `GET /` - Kubernetes liveness probe

## DB Schema
- `stops`: {user_id, id, address, name, geocode_metadata, completed, order, notes}
- `user_sessions`: {session_token}

## P2 - Future Features
- Delivery Proof Photos
- Customer ETA Link
- Route History & Stats

## P3 - Nice to Have
- Offline Mode
- Route Line Mode Toggle
- Self-hosted OSRM instance (for unlimited table size and zero rate limits)

## Refactoring Backlog
- server.py (~5,500 lines) needs decomposition into routes/services
- index.tsx (~3,700 lines) needs component extraction
