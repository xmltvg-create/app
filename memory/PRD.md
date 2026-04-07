# Route Delivery Optimizer - Product Requirements

## Problem Statement
Build a delivery route optimization app (React Native/Expo + FastAPI) that produces efficient, non-overlapping routes comparable to commercial tools like Circuit. Uses VROOM solver with self-hosted OSRM for industry-grade routing.

## Architecture
- **Frontend**: React Native Expo (TypeScript) with Mapbox GL JS via WebView
- **Backend**: FastAPI + Motor (async MongoDB)
- **Primary Solver**: VROOM (pyvroom v1.15.0) with exploration_level=5
- **Duration Matrix**: Self-hosted OSRM (MLD algorithm, Queensland OSM data, port 5000)
- **Fallback Solver**: Google OR-Tools (v9.10.4067)
- **Mapping**: Mapbox Directions API for route rendering

## Key Files
- `/app/backend/server.py` - Monolithic backend (~5,500 lines)
- `/app/frontend/app/(tabs)/index.tsx` - Core UI (~3,700 lines)
- `/app/frontend/src/hooks/useNavigationMapHtml.ts` - Mapbox WebView logic
- `/app/frontend/src/store/stopsStore.ts` - State management
- `/etc/supervisor/conf.d/osrm.conf` - OSRM supervisor config

## Completed Features
- [x] XLS Import with address preservation
- [x] Geocoding with rooftop/routable point resolution
- [x] Stop details modal (edit address, re-geocode, delete)
- [x] Route overview (showRouteOverview)
- [x] **VROOM VRP Solver** (primary, exploration_level=5)
- [x] **Self-hosted OSRM** (Queensland OSM, MLD, max-table-size=500)
- [x] Full NxN duration matrix in single OSRM call (123x123 in 0.2s)
- [x] OR-Tools fallback solver
- [x] Global optimization for all route sizes (no cluster_first for VROOM/OR-Tools)
- [x] Auto-algorithm selection (defaults to VROOM)
- [x] Frontend algorithm picker with VROOM option
- [x] Kubernetes health probes
- [x] OSRM supervisor auto-restart config

## Routing Performance
- 123 stops: 69.86 km, ~12s total response
- Matrix: 123x123 single OSRM call in 0.2s
- Zero rate limits, zero null cells

## OSRM Setup
- Binary: `/app/osrm-backend/build/osrm-routed`
- Data: `/app/queensland.osrm` (processed from queensland.osm.pbf)
- Config: `--algorithm=MLD --port=5000 --max-table-size=500`
- URL env var: `OSRM_URL=http://localhost:5000`

## Key API Endpoints
- `POST /api/optimize` - Main optimization (algorithm: auto/vroom/ortools/...)
- `GET /api/optimize/recommend` - Algorithm recommendation
- `POST /api/stops/{id}/regeocode` - Re-geocode a stop
- `DELETE /api/stops/{id}` - Delete a stop
- `GET /` - Kubernetes liveness probe

## DB Schema
- `stops`: {user_id, id, address, name, geocode_metadata, completed, order, notes}

## P2 - Future Features
- Delivery Proof Photos
- Customer ETA Link
- Route History & Stats

## P3 - Nice to Have
- Offline Mode
- Route Line Mode Toggle

## Refactoring Backlog
- server.py (~5,500 lines) needs decomposition
- index.tsx (~3,700 lines) needs component extraction
