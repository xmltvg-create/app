# PathPilot Route Planner - PRD

## Problem Statement
A map-based delivery route planner and turn-by-turn navigation app built with React Native/Expo (frontend) and FastAPI (backend). Users import delivery stops, plan optimized routes, and navigate with real-time GPS tracking.

## Core Requirements
1. Turn-by-turn navigation with live GPS camera following
2. File import creates/replaces routes (not appends)
3. "New Route" button clears current route
4. Stable, deployable application
5. High-performance map rendering using GPU-accelerated vector layers

## Tech Stack
- **Frontend**: React Native / Expo (SDK 54), Mapbox GL JS via WebView
- **Backend**: FastAPI, MongoDB
- **Tunnel**: Expo built-in tunnel (`--tunnel` mode with @expo/ngrok)
- **State**: Zustand

## Architecture
```
/app
├── backend/server.py              # Backend: import, stops, directions, dev mode
├── frontend/
│   ├── app/(tabs)/index.tsx       # Main component: map, GPS tracking, navigation UI (~3500 lines)
│   ├── src/
│   │   ├── hooks/
│   │   │   ├── useNavigationMapHtml.ts  # Navigation map: GeoJSON vector layers, velocity camera
│   │   │   └── usePlanningMapHtml.ts    # Planning map: GeoJSON with clustering, lasso drawing
│   │   ├── types/route.ts          # Route type definitions
│   │   ├── utils/route.ts          # Route utility functions
│   │   └── components/
│   │       ├── route/               # Route UI components (Sidebar, RefinePanel, etc.)
│   │       └── MapView.tsx          # WebView wrapper
│   └── .env                        # EXPO_TUNNEL_SUBDOMAIN, etc.
```

## What's Been Implemented

### Completed (Feb 25, 2026)
- **P0: Map Performance Refactor COMPLETE** — Both planning and navigation maps migrated from DOM-based `mapboxgl.Marker` to GPU-accelerated GeoJSON sources with Symbol/Circle layers. All 13 backend API tests pass. Zero DOM marker references remain.
  - Navigation map: `driver`, `nav-stops`, `traveled-path`, `full-route`, `live-route` GeoJSON sources
  - Planning map: `stops` (with native clustering), `hubs`, `current-location`, `route` GeoJSON sources
- **Legacy Cleanup**: Removed orphaned `NavigationMap.tsx` and `StopMarker.ts` files

### Completed (Feb 24, 2026)
- **P0 FIX: Navigation camera follows GPS** — Changed `map.easeTo()` to `map.jumpTo()` in velocity loop
- **Expo tunnel restored** — Switched to Expo built-in `--tunnel` mode
- **Geocoding fix** — Added bbox, normalization, and retry logic
- **EXEC_JS message listener** and **MAP_READY postMessage** added

### Previously Completed
- Backend: Import replaces stops (`POST /api/import/process`)
- Frontend: "New Route" button calls `POST /api/stops/clear`
- Touch/gesture fixes for map interaction
- Floating Refine Mode panel with lasso drawing
- Metro cache clearing workflow

## Pending Verification (by user)
- P1: Import replaces stops (backend fix done, curl verified)
- P2: "New Route" button clears route (frontend fix done, curl verified)
- P3: Drawing artifacts fix from earlier session

## Upcoming Tasks
- **P1**: Refactor `index.tsx` monolith (~3500 lines) — extract Sidebar, RefinePanel, etc. into separate component files
- **P2**: Delivery proof photos
- **P2**: Customer ETA link
- **P2**: Route history & stats
- **P3**: Offline mode

## Key API Endpoints
- `POST /api/import/process` — Import and replace stops
- `POST /api/stops/clear` — Clear all stops
- `GET /api/directions` — Get route directions from Mapbox
- `GET /api/mapbox-token` — Get Mapbox access token
- `GET /api/stops` — List all stops
- `POST /api/stops` — Create a stop
- `DELETE /api/stops/{id}` — Delete a stop
- `POST /api/optimize` — Optimize route

## Key Technical Notes
- Map rendered in WebView using HTML string source; all GPS updates via `injectJavaScript`
- Velocity loop in navigation map uses `requestAnimationFrame` for smooth camera chase
- `jumpTo` (not `easeTo`) must be used for programmatic camera moves in the velocity loop
- All map markers are now GPU-rendered via GeoJSON sources (no DOM markers)
- Planning map uses native Mapbox clustering (`cluster: true`) for stop grouping
- Metro bundler cache at `/tmp/metro-cache` can serve stale code — clear after changes
