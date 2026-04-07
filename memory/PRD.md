# Route Delivery Optimizer - Product Requirements

## Problem Statement
Build a delivery route optimization app (React Native/Expo + FastAPI) that produces efficient, non-overlapping routes comparable to commercial tools like Circuit. The core requirement is replacing legacy multi-algorithm heuristics with a single, industry-standard Google OR-Tools VRP solver using real Mapbox driving durations.

## Architecture
- **Frontend**: React Native Expo (TypeScript) with Mapbox GL JS via WebView
- **Backend**: FastAPI + Motor (async MongoDB)
- **Optimization**: Google OR-Tools (v9.10.4067) TSP solver
- **Mapping**: Mapbox Matrix API (duration), Mapbox Directions API

## Key Files
- `/app/backend/server.py` - Monolithic backend (~5,300 lines)
- `/app/frontend/app/(tabs)/index.tsx` - Core UI (~3,700 lines)
- `/app/frontend/src/hooks/useNavigationMapHtml.ts` - Mapbox WebView logic
- `/app/frontend/src/hooks/usePlanningMapHtml.ts` - Planning map logic
- `/app/frontend/src/store/stopsStore.ts` - State management

## Completed Features
- [x] XLS Import with address preservation
- [x] Geocoding with rooftop/routable point resolution
- [x] Stop details modal (edit address, re-geocode, delete)
- [x] Route overview (showRouteOverview)
- [x] OR-Tools VRP Solver (PATH_CHEAPEST_ARC + GUIDED_LOCAL_SEARCH)
- [x] Mapbox Duration Matrix integration (driving time optimization)
- [x] Open-path TSP with dummy end node
- [x] Cluster-first backbone for large routes (>40 stops) with OR-Tools per-cluster
- [x] Auto-algorithm selection (OR-Tools default)
- [x] Kubernetes health probes (/, /health, /ready, /live)
- [x] Waypoint click ID mapping fix in driving mode

## OR-Tools Configuration (Current)
- First solution strategy: `PATH_CHEAPEST_ARC`
- Metaheuristic: `GUIDED_LOCAL_SEARCH`
- Time limit: ~2000ms (small), up to 5000ms (large)
- Cost metric: Mapbox driving duration (seconds)
- Route type: Open-path TSP (dummy end node)
- Large routes (>40 stops): cluster_first with OR-Tools inner

## Key API Endpoints
- `POST /api/optimize` - Main optimization endpoint
- `GET /api/optimize/recommend` - Algorithm recommendation
- `GET /api/optimize/algorithms` - Available algorithms list
- `POST /api/stops/{id}/regeocode` - Re-geocode a stop
- `DELETE /api/stops/{id}` - Delete a stop
- `GET /` - Kubernetes liveness probe (no DB dependency)

## DB Schema
- `stops`: {user_id, id, address, name, geocode_metadata, completed, order, notes, ...}
- `user_sessions`: {session_token}

## P2 - Future Features
- Delivery Proof Photos
- Customer ETA Link
- Route History & Stats

## P3 - Nice to Have
- Offline Mode
- Route Line Mode Toggle

## Refactoring Backlog
- server.py (~5,300 lines) needs decomposition into routes/services
- index.tsx (~3,700 lines) needs component extraction
