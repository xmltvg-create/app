# PathPilot Route Planner - PRD

## Problem Statement
A map-based delivery route planner and turn-by-turn navigation app built with React Native/Expo (frontend) and FastAPI (backend). Users import delivery stops, plan optimized routes, and navigate with real-time GPS tracking.

## Core Requirements
1. Turn-by-turn navigation with live GPS camera following
2. File import creates/replaces routes (not appends)
3. "New Route" button clears current route
4. Stable, deployable application

## Tech Stack
- **Frontend**: React Native / Expo (SDK 54), Mapbox GL JS via WebView
- **Backend**: FastAPI, MongoDB
- **Tunnel**: Expo built-in tunnel (`--tunnel` mode with @expo/ngrok)
- **State**: Zustand

## Architecture
```
/app
├── api/server.py              # Backend: import, stops, directions, dev mode
├── frontend/
│   ├── app/(tabs)/index.tsx   # Main component: map, GPS tracking, navigation UI
│   ├── src/
│   │   ├── hooks/
│   │   │   ├── useNavigationMapHtml.ts  # Navigation map HTML/JS (velocity loop, camera)
│   │   │   └── usePlanningMapHtml.ts    # Planning map HTML/JS
│   │   └── components/MapView.tsx       # WebView wrapper for maps
│   └── .env                   # EXPO_TUNNEL_SUBDOMAIN, EXPO_PACKAGER_PROXY_URL, etc.
```

## What's Been Implemented

### Completed (Feb 24, 2026)
- **P0 FIX: Navigation camera now follows GPS** — Root cause: `map.easeTo()` in velocity loop fired async events that falsely triggered `isUserInteracting=true`, permanently locking camera. Fix: changed to `map.jumpTo()` (synchronous events respect `isProgrammaticMove` guard).
- **Expo tunnel restored** — Switched to Expo built-in `--tunnel` mode with `@expo/ngrok`. URL: `navigation-cam-test.ngrok.io`
- **EXEC_JS message listener** added to navigation map HTML for web/iframe injection support
- **MAP_READY postMessage** added for web/iframe mode
- **expo-updates disabled** (`checkAutomatically: "NEVER"`)

### Previously Completed
- Backend fix: Import now replaces stops (not appends) — `POST /api/import/process`
- Frontend fix: "New Route" button calls `POST /api/stops/clear` correctly
- Touch/gesture fixes for map interaction
- Metro cache clearing workflow established

## Pending Verification (by user)
- P1: Import replaces stops (backend fix done, curl verified)
- P2: "New Route" button clears route (frontend fix done, curl verified)
- P3: Drawing artifacts fix from earlier session

## Upcoming Tasks
- **P1**: Refactor `index.tsx` monolith (~3500 lines) — extract Sidebar, RefinePanel, etc.
- **P2**: Map performance optimization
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

## Key Technical Notes
- Map rendered in WebView using HTML string source; all GPS updates via `injectJavaScript`
- Velocity loop in navigation map uses `requestAnimationFrame` for smooth camera chase
- `jumpTo` (not `easeTo`) must be used for programmatic camera moves in the velocity loop
- Metro bundler cache at `/tmp/metro-cache` can serve stale code — clear after changes
- Device must force-kill Expo Go to pick up code changes reliably
