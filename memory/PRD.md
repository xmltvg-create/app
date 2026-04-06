# Route Delivery App — PRD

## Original Problem Statement
Route optimizer delivery app with React Native/Expo frontend, FastAPI backend, and Mapbox integration. Core features: XLS import, route optimization (multiple algorithms), map rendering, driving navigation, stop management.

## Architecture
- **Frontend**: React Native Expo (WebView with Mapbox GL JS)
- **Backend**: FastAPI + Motor (Async MongoDB)
- **Optimization**: Google OR-Tools, ALNS, 2-Opt, NN, Simulated Annealing, Genetic, Clarke-Wright
- **Maps**: Mapbox Directions API for road routing + distance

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
1. **OR-Tools int truncation fix**: Distance callback now uses meters (×1000) before int cast. Fixed 62.6% of stop-pair distances truncating to 0. OR-Tools improved from 44.08→42.93 km.
2. **Road distance reporting**: `total_distance_km` now uses Mapbox Directions API for actual road distance instead of haversine straight-line. Includes `distance_source` field. Falls back to haversine if Mapbox unavailable.
3. **Stop count consistency**: `stop_count` now matches the `stops` array length (includes completed stops).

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
