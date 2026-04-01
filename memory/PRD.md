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
- **ALNS Hybrid Metaheuristic Solver** (2026-04-01):
  - Backend: Full 3-phase solver (NN → ALNS/SA → Local Search) in `/app/backend/solvers/__init__.py`
  - Backend: Integrated into `/api/optimize` (standard + hub-based + segment-based)
  - Backend: Auto-selection uses ALNS for 10+ stops
  - Frontend: Added to algorithm picker UI as "Hybrid Metaheuristic"
  - 34/34 backend tests passing
- **ALNS Frontend Picker Cache Fix** (2026-04-01):
  - Cleared stale Metro cache that prevented the new option from rendering
  - Verified via screenshot: ALNS option now visible in algorithm picker modal
- **Property Parcel Boundary Layers** (2026-04-01):
  - Planning map: Indigo fill + purple outline on all building footprints (Mapbox composite/building)
  - Highlight layer (GeoJSON) for hover/click interaction
  - Click popup with reverse-geocoded address via Mapbox Geocoding API
  - Hover cursor change + highlight on desktop
  - `toggleParcelBoundaries()` injectable function for React Native control
  - Navigation map: Same layers added in `style.load` handler
  - Files: `usePlanningMapHtml.ts`, `useNavigationMapHtml.ts`

## Key API Endpoints
- `GET /`: Root health probe
- `GET /api/stops`: Returns ALL stops including completed
- `POST /api/stops/{id}/complete`: Mark stop as delivered
- `POST /api/stops/{id}/uncomplete`: Revert to pending
- `POST /api/stops/{id}/regeocode`: Re-geocode address
- `DELETE /api/stops/{id}`: Delete stop
- `POST /api/optimize`: Route optimization (supports: auto, alns, ortools, two_opt, simulated_annealing, genetic, clarke_wright, mapbox, generoute)
- `GET /api/navigation`: Navigation data (includes completed stops)

## Backlog
- P1: Benchmarking & Shadow-testing framework (ALNS vs OR-Tools comparison)
- P2: Delivery Proof Photos
- P2: Customer ETA Link
- P2: Route History & Stats
- P3: Offline Mode
- P3: Route Line Mode Toggle

## Refactoring Needed
- `backend/server.py` (~3700 lines) - split into modular route files
- `frontend/app/(tabs)/index.tsx` (~3600 lines) - extract modal & picker components

## Critical Notes
- OR-Tools pinned to 9.10.4067 (protobuf conflicts)
- Expo runs via Cloudflare tunnel (ngrok at session capacity)
- Backend `GET /` must remain decoupled from MongoDB
- Cloudflare tunnel URL changes on restart - update .env accordingly
- Map HTML in useNavigationMapHtml.ts generates ONCE; data updates via injectJS only
