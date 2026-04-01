# Route Delivery App - PRD

## Original Problem Statement
A route delivery management app built with React Native/Expo frontend and FastAPI backend. Features include route planning, Mapbox-powered navigation, XLS import, stop management, route optimization (including Google OR-Tools and ALNS Hybrid Metaheuristic), and a full driving mode HUD.

## Architecture
- **Frontend**: React Native Expo with Mapbox GL JS via WebView
- **Backend**: FastAPI + Motor (async MongoDB)
- **Database**: MongoDB
- **Optimization**: ALNS Hybrid Metaheuristic (default for 10+ stops), Google OR-Tools (v9.10.4067), and legacy heuristics
- **Deployment**: Kubernetes with health probes
- **Tunnel**: Cloudflare (replaced ngrok due to session limits)

## What's Been Implemented
- Route Overview (`showRouteOverview()`)
- XLS Import address preservation
- Stop Details Modal (Address Correction & Re-geocode)
- Stop Delete with auto-reindexing
- Google OR-Tools route optimization
- Kubernetes health probes hardening
- Waypoint click ID mismatch fix (driving mode)
- Expo tunnel configuration (Cloudflare tunnel)
- Completed stops persistence fix
- 60 FPS+ Map Performance Overhaul
- ALNS Hybrid Metaheuristic Solver
- Property Parcel Boundary Layers
- Stop ID Mutation Bug Fix (P0) — 17/17 tests
- **Benchmarking & Shadow-Testing** (2026-04-01) — 14/14 tests
  - `POST /api/benchmark`: Runs 7 algorithms, returns distance/time/quality comparison
  - Shadow testing on `POST /api/optimize`: Auto-runs alternative algorithm
  - BenchmarkModal component with bar chart + metrics table
  - Shadow notification in optimize alert
- **Best Algorithm Recommendation** (2026-04-01) — 19/19 tests
  - `GET /api/optimize/recommend`: Analyzes stop count, spread, cluster density/ratio
  - Decision tree: two_opt (<8), ortools (9-60), alns (60+/clustered)
  - "BEST FIT" badge + reasoning in algorithm picker modal
  - `fetchRecommendation()` auto-fetches when picker opens

## Key API Endpoints
- `GET /`: Root health probe
- `GET /api/stops`: Returns ALL stops
- `POST /api/stops`: Create stop
- `PUT /api/stops/{stop_id}`: Update stop
- `DELETE /api/stops/{stop_id}`: Delete stop
- `POST /api/stops/{stop_id}/complete`: Mark delivered
- `POST /api/stops/{stop_id}/uncomplete`: Revert
- `POST /api/stops/{stop_id}/regeocode`: Re-geocode
- `POST /api/stops/reorder`: Reorder stops
- `POST /api/optimize`: Optimize route (+ shadow result)
- `POST /api/benchmark`: Algorithm benchmark comparison
- `GET /api/optimize/recommend`: Best algorithm recommendation

## Backlog
- P2: Delivery Proof Photos
- P2: Customer ETA Link
- P2: Route History & Stats
- P3: Offline Mode
- P3: Route Line Mode Toggle

## Refactoring Needed
- `backend/server.py` (~4000 lines) — split into modular route files
- `frontend/app/(tabs)/index.tsx` (~3700 lines) — extract components

## Critical Notes
- OR-Tools pinned to 9.10.4067 (protobuf conflicts)
- Stop.id is REQUIRED (no default_factory)
- Backend `GET /` decoupled from MongoDB (K8s liveness)
- Recommendation takes ~1s for 155 stops (O(n^2) distance matrix)
