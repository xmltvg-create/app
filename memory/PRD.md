# Route Delivery App - PRD

## Original Problem Statement
A route delivery management app built with React Native/Expo frontend and FastAPI backend. Features include route planning, Mapbox-powered navigation, XLS import, stop management, route optimization (including Google OR-Tools), and a full driving mode HUD.

## Core Requirements
- Route planning with Mapbox GL JS in WebView
- XLS import with address preservation
- Stop management (add, edit, delete, re-geocode)
- Route optimization (multiple algorithms including OR-Tools)
- Full-screen driving mode with turn-by-turn navigation
- Route overview mode with persistent viewport
- Delivery tracking (delivered, failed, skipped)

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
- **Max Driving Mode waypoint visibility fix** (2026-03-26): ETA/distance stats and destination address now persist as overlay in immersive mode
- **Completed stops persistence fix** (2026-03-26): Fixed 4 bugs causing completed waypoints to disappear from map after refresh/state change
- **Map overview zoom/center persistence fix** (2026-03-27): Fixed 3 root causes of map resetting every ~10 seconds:
  1. Replaced time-based follow pause (8s) with persistent `isOverviewMode` flag
  2. Stabilized `useMemo` deps (removed `stops`, `currentLeg`, `currentLegIndex`) to prevent WebView HTML regeneration
  3. Guarded init useEffect with ref to fire only once instead of every 800ms GPS update
  4. Added `exitOverviewMode()` and wired `recenterCamera` to clear overview mode

## Key API Endpoints
- `GET /`: Root health probe
- `GET /api/stops`: Returns ALL stops including completed
- `POST /api/stops/{id}/complete`: Mark stop as delivered
- `POST /api/stops/{id}/uncomplete`: Revert to pending
- `POST /api/stops/{id}/regeocode`: Re-geocode address
- `DELETE /api/stops/{id}`: Delete stop
- `POST /api/optimize`: Route optimization (returns completed stops appended)
- `GET /api/navigation`: Navigation data (includes completed stops + accurate completed_count)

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
