# PathPilot Route Planner - PRD

## Problem Statement
A map-based delivery route planner and turn-by-turn navigation app built with React Native/Expo (frontend) and FastAPI (backend). Users import delivery stops, plan optimized routes, and navigate with real-time GPS tracking.

## Tech Stack
- **Frontend**: React Native / Expo (SDK 54), Mapbox GL JS via WebView
- **Backend**: FastAPI, MongoDB
- **State**: Zustand

## Architecture
```
/app
├── backend/server.py              # Backend: import, stops, directions, dev mode
├── frontend/
│   ├── app/(tabs)/index.tsx       # Main component (~3530 lines)
│   ├── src/
│   │   ├── hooks/
│   │   │   ├── useNavigationMapHtml.ts  # Navigation map: GeoJSON vector layers
│   │   │   └── usePlanningMapHtml.ts    # Planning map: GeoJSON with clustering
│   │   ├── navigation/
│   │   │   └── RouteProgressObserver.ts # Waypoint arrival + route reset manager
│   │   ├── types/route.ts          # Route type definitions
│   │   ├── utils/route.ts          # Route utility functions (calculateDistance, etc.)
│   │   └── components/
│   │       ├── route/               # Route UI components (Sidebar, RefinePanel, etc.)
│   │       └── MapView.tsx          # WebView wrapper
│   └── .env
```

## What's Been Implemented

### Completed (Feb 27, 2026)
- **Waypoint Reset System (RouteProgressObserver)** — Mirrors Mapbox Android Navigation SDK v3 pattern:
  - `RouteProgressObserver.onRouteProgressChanged()` monitors GPS distance to current stop
  - Arrival detection at 50m radius with 3s cooldown
  - `moveToNextStop()` now calls `fetchResetRoute()` to rebuild route from GPS → remaining waypoints
  - `window.resetNavigationForNextLeg()` updates stops/route/live-route GeoJSON sources + resets camera via flyTo (pitch 65, zoom 17)
  - Observer syncs with navigation data, undo handler, and leg index changes
- **Map Performance Refactor COMPLETE** — Both maps use GPU-accelerated GeoJSON vector layers
- **Legacy Cleanup** — Removed orphaned `NavigationMap.tsx` and `StopMarker.ts`

### Previously Completed
- P0 FIX: Navigation camera follows GPS (jumpTo in velocity loop)
- Expo tunnel restored (built-in `--tunnel` mode)
- Geocoding fix (bbox, normalization, retry logic)
- Planning map GeoJSON migration with native clustering
- File import replaces stops, "New Route" clears route

## Pending Verification (by user)
- Import replaces stops
- "New Route" button clears route
- Drawing artifacts fix

## Upcoming Tasks
- **P1**: Refactor `index.tsx` monolith (~3530 lines) into components
- **P2**: Delivery proof photos
- **P2**: Customer ETA link
- **P2**: Route history & stats
- **P3**: Offline mode

## Key API Endpoints
- `GET /api/` — Health check
- `GET /api/stops` — List stops
- `POST /api/stops` — Create stop
- `DELETE /api/stops/{id}` — Delete stop
- `POST /api/stops/clear` — Clear all stops
- `POST /api/import/process` — Import and replace stops
- `GET /api/directions` — Get route directions
- `GET /api/mapbox-token` — Mapbox access token
- `GET /api/navigation` — Get navigation data
- `POST /api/optimize` — Optimize route
