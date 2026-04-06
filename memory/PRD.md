# Route Delivery App — PRD

## Original Problem Statement
Route optimizer delivery app with React Native/Expo frontend, FastAPI backend, and Mapbox integration. Core features: XLS import, route optimization (multiple algorithms), map rendering, driving navigation, stop management.

## Architecture
- **Frontend**: React Native Expo (WebView with Mapbox GL JS)
- **Backend**: FastAPI + Motor (Async MongoDB)
- **Optimization**: Google OR-Tools, ALNS, 2-Opt, NN, Simulated Annealing, Genetic, Clarke-Wright
- **Maps**: Mapbox Directions API for road routing + Mapbox Matrix API for distance matrices

## What's Been Implemented

### Core Features (Complete)
- XLS import with address preservation
- Stop CRUD (add, edit, delete, complete/uncomplete)
- Route optimization with 7 algorithms
- Benchmarking & shadow-testing framework
- Algorithm recommendation engine
- Optimistic UI updates for delivery actions
- Route overview (fit-all-stops on map)
- Driving mode with turn-by-turn navigation
- Address re-geocoding for failed stops

### VRP Solver Audit Fixes (2026-04-06)
1. **OR-Tools int truncation fix**: Distance callback now uses meters (x1000) before int cast.
2. **Road distance reporting**: `total_distance_km` now uses Mapbox Directions API for actual road distance.
3. **Stop count consistency**: `stop_count` now matches the `stops` array length.

### XLS Auto-Mapping Migration (2026-04-07)
- Moved column auto-detection logic from frontend (`import.tsx`) to backend (`server.py` `preview_import` endpoint)
- Backend returns `suggested_mapping` dict; frontend consumes it directly
- Fixes "POD selected instead of Note" bug by server-side pattern priority: notes > note > ... > pod
- Bypasses Expo Metro Bundler JS cache issues on mobile devices

### Mapbox Road Distance Matrix Integration (2026-04-07)
- Replaced haversine straight-line distances with Mapbox Matrix API road-network distances in VRP solver
- `calculate_road_distance_matrix()` chunks stops into geographic clusters of ≤25 for API limits
- Falls back gracefully to haversine if Mapbox API fails or token is missing
- All 8 optimization algorithms verified working with road distances (ortools, alns, two_opt, nearest_neighbor, simulated_annealing, genetic, clarke_wright, auto)
- Fixes cul-de-sac / spatial inefficiency bugs where haversine underestimated actual road travel

### Matrix vs Directions Distance Analysis (2026-04-07)
- Diagnostic run: Matrix API underestimates total route distance by ~1.7% (20km/1188km)
- 28 cul-de-sac pattern legs identified (detour >3x haversine AND error >100m)
- Worst offender: Stop 41→42 (High Park Crescent) — Matrix=13m, Actual=466m (36x ratio)
- Attempted additive and multiplicative correction approaches — both distorted the NxN matrix too aggressively, producing worse routes
- **Conclusion**: Matrix API is good enough for the solver. The 1.7% systematic underestimate doesn't change optimal stop sequences. Per-stop correction can't accurately decompose pair-specific discrepancies.
- Discrepancy report saved at `/app/test_reports/route_discrepancy_report.json`
- **Data finding**: Stop "186/96 VillageWay Little Mountain" is mis-geocoded to Mittagong NSW (850km away) — needs re-geocode via the app's stop editing feature

### Infrastructure
- Kubernetes health probes (/, /health, /ready, /live)
- Expo tunnel mode for mobile device connectivity
- MongoDB connection hardening with timeouts

## Key API Endpoints
- `POST /api/optimize` — Route optimization (returns road distance + distance_source)
- `POST /api/benchmark` — Compare all algorithms
- `GET /api/optimize/recommend` — Algorithm recommendation
- `POST /api/stops/{id}/complete` / `uncomplete` — Optimistic delivery tracking
- `DELETE /api/stops/{id}` — Delete with auto-reindex
- `POST /api/stops/{id}/regeocode` — Re-geocode edited address
- `POST /api/import/preview` — Returns columns, sample rows, and `suggested_mapping`
- `POST /api/import/process` — Process XLS import with field mapping

## Backlog
- P2: Delivery Proof Photos
- P2: Customer ETA Link
- P2: Route History & Stats
- P3: Offline Mode
- P3: Route Line Mode Toggle

## Refactoring Needed
- `server.py` (~4100 lines) — Split into modular route files
- `index.tsx` (~3700 lines) — Extract modals into components

## Technical Notes
- OR-Tools pinned to 9.10.4067 (protobuf conflicts)
- Expo supervisor uses `--tunnel` for mobile connectivity
- Strict UUID `.id` usage — no MongoDB `_id` in frontend
- Optimistic updates for stop completion — do not revert to sequential await
- XLS column detection lives in backend `_find_col()` — do not add frontend findColumn logic
- Mapbox Matrix API limit: 25 coordinates per request; `calculate_road_distance_matrix` handles batching via geographic clustering
- OR-Tools distances are in km from Mapbox (meters / 1000); scaled ×1000 and cast to int for solver
- `optimize_segment` (hub-based) still uses haversine locally — only the main optimization path uses road distances
