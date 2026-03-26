# Route Delivery App - PRD

## Original Problem Statement
A route delivery management app built with React Native/Expo frontend and FastAPI backend. Features include route planning, Mapbox-powered navigation, XLS import, stop management, route optimization (including Google OR-Tools), and a full driving mode HUD.

## Architecture
- **Frontend**: React Native Expo with Mapbox GL JS via WebView
- **Backend**: FastAPI + Motor (async MongoDB)
- **Database**: MongoDB
- **Optimization**: Google OR-Tools (v9.10.4067)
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
- Map overview zoom/center persistence fix (persistent `isOverviewMode` flag)
- **60 FPS+ Map Performance Overhaul** (2026-03-27):
  - Critically-damped spring physics for driver marker & camera interpolation (replaces linear lerp)
  - Separate spring constants for driver (faster: stiffness 16) vs camera (smoother: stiffness 12)
  - Spring velocity state with proper jitter elimination at rest
  - Velocity bleed-off when paused for smooth resume
  - rAF-aligned 16ms throttle with coalescing (replaced 100ms setTimeout)
  - GPU CSS hints (will-change, translateZ, backface-visibility)
  - Removed console.log spam from hot loop
  - Spring velocity reset on leg transitions and recenter
  - Init useEffect guarded with ref (fires once, not every 800ms)
  - useMemo deps stabilized (removed stops/currentLeg/currentLegIndex)

## Key API Endpoints
- `GET /`: Root health probe
- `GET /api/stops`: Returns ALL stops including completed
- `POST /api/stops/{id}/complete`: Mark stop as delivered
- `POST /api/stops/{id}/uncomplete`: Revert to pending
- `POST /api/stops/{id}/regeocode`: Re-geocode address
- `DELETE /api/stops/{id}`: Delete stop
- `POST /api/optimize`: Route optimization (returns completed stops appended)
- `GET /api/navigation`: Navigation data (includes completed stops)

## Backlog
- P2: Delivery Proof Photos
- P2: Customer ETA Link
- P2: Route History & Stats
- P3: Offline Mode
- P3: Route Line Mode Toggle

## Refactoring Needed
- `backend/server.py` (~3600 lines) — split into modular route files
- `frontend/app/(tabs)/index.tsx` (~3600 lines) — extract modal & picker components

## Critical Notes
- OR-Tools pinned to 9.10.4067 (protobuf conflicts)
- Expo runs via Cloudflare tunnel (ngrok at session capacity)
- Backend `GET /` must remain decoupled from MongoDB
- Cloudflare tunnel URL changes on restart — update .env accordingly
