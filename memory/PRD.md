# Route Delivery App - PRD

## Original Problem Statement
A route delivery management app built with React Native/Expo frontend and FastAPI backend. Features include route planning, Mapbox-powered navigation, XLS import, stop management, route optimization (including Google OR-Tools), and a full driving mode HUD.

## Core Requirements
- Route planning with Mapbox GL JS in WebView
- XLS import with address preservation
- Stop management (add, edit, delete, re-geocode)
- Route optimization (multiple algorithms including OR-Tools)
- Full-screen driving mode with turn-by-turn navigation
- Route overview mode
- Delivery tracking (delivered, failed, skipped)

## Architecture
- **Frontend**: React Native Expo with Mapbox GL JS via WebView
- **Backend**: FastAPI + Motor (async MongoDB)
- **Database**: MongoDB
- **Optimization**: Google OR-Tools (v9.10.4067)
- **Deployment**: Kubernetes with health probes

## What's Been Implemented
- Route Overview (`showRouteOverview()`)
- XLS Import address preservation
- Stop Details Modal (Address Correction & Re-geocode)
- Stop Delete with auto-reindexing
- Google OR-Tools route optimization
- Kubernetes health probes hardening
- Waypoint click ID mismatch fix (driving mode)
- Expo tunnel configuration
- **Max Driving Mode waypoint visibility fix** (2026-03-26): ETA/distance stats and destination address now persist as overlay in immersive mode

## Key API Endpoints
- `GET /`: Root health probe
- `POST /api/stops/{id}/regeocode`: Re-geocode address
- `DELETE /api/stops/{id}`: Delete stop
- `POST /api/optimize`: Route optimization (supports `algorithm: "ortools"`)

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
- Expo runs with `--tunnel` mode
- Backend `GET /` must remain decoupled from MongoDB
