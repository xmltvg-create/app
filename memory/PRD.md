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
- Max Driving Mode waypoint visibility fix
- Completed stops persistence fix (4 bugs across backend & frontend)
- Map overview zoom/center persistence fix
- 60 FPS+ Map Performance Overhaul (Spring physics, rAF debouncing, GPU hints)
- ALNS Hybrid Metaheuristic Solver
- Property Parcel Boundary Layers (Mapbox composite building)
- Stop ID Mutation Bug Fix (P0) — 17/17 regression tests passing
- **Benchmarking & Shadow-Testing Framework** (2026-04-01):
  - `POST /api/benchmark` endpoint: Runs all 7 local algorithms, returns comparison with distance, time, quality metrics
  - Quality metrics: backtrack_count, backtrack_ratio, longest_leg_km, shortest_leg_km, leg_variance, cluster_score
  - Shadow testing: Every `POST /api/optimize` call also runs the best alternative algorithm and returns savings comparison
  - BenchmarkModal component: Full UI panel with bar chart + detailed metrics table
  - Benchmark button added to Sidebar
  - Shadow notification in optimize alert (shows savings/loss vs alternative)
  - 14/14 backend tests passing

## Key API Endpoints
- `GET /`: Root health probe
- `GET /api/stops`: Returns ALL stops including completed
- `POST /api/stops`: Create stop (generates UUID)
- `PUT /api/stops/{stop_id}`: Update stop
- `DELETE /api/stops/{stop_id}`: Delete stop
- `POST /api/stops/{stop_id}/complete`: Mark stop as delivered
- `POST /api/stops/{stop_id}/uncomplete`: Revert to pending
- `POST /api/stops/{stop_id}/regeocode`: Re-geocode address
- `POST /api/stops/reorder`: Reorder stops
- `POST /api/optimize`: Route optimization (supports: auto, alns, ortools, two_opt, simulated_annealing, genetic, clarke_wright, mapbox, generoute) — now includes shadow result
- `POST /api/benchmark`: Run all/selected algorithms and return comparison metrics
- `GET /api/navigation`: Navigation data (includes completed stops)
- `GET /api/car/next-stops`: Optimized stop feed for Android Auto
- `POST /api/car/stop-action`: In-car stop actions (delivered, skip, failed)

## Backlog
- P2: Delivery Proof Photos
- P2: Customer ETA Link
- P2: Route History & Stats
- P3: Offline Mode
- P3: Route Line Mode Toggle

## Refactoring Needed
- `backend/server.py` (~3900 lines) - split into modular route files
- `frontend/app/(tabs)/index.tsx` (~3650 lines) - extract modal & picker components

## Critical Notes
- OR-Tools pinned to 9.10.4067 (protobuf conflicts)
- Expo runs via Cloudflare tunnel (ngrok at session capacity)
- Backend `GET /` must remain decoupled from MongoDB
- Stop.id is now REQUIRED (no default_factory) — never silently regenerates
- Benchmark with all 7 algorithms takes ~55s for 155 stops
- Shadow candidates: alns > ortools > two_opt (first different from chosen algorithm)
