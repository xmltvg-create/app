# PathPilot — Product Requirements Document

## Problem Statement
Route optimizer delivery app for logistics. Drivers import stop lists (XLS/manual), optimize routes (VROOM/OSRM/OR-Tools), and navigate turn-by-turn on a MapLibre-powered map.

## Architecture
- **Frontend**: React Native / Expo (file-based routing via expo-router)
- **Backend**: FastAPI + Motor (async MongoDB)
- **Map**: MapLibre GL JS — two implementations:
  - Legacy: WebView-injected raw JS (`useNavigationMapHtml.ts`, `MapView.tsx`)
  - **New (recommended)**: `react-map-gl` v8.1 + `maplibre-gl` v5.22 (`DeliveryMap.tsx`)
- **Routing**: OSRM (local), VROOM (local), OR-Tools, Mapbox Directions (fallback)
- **DB**: MongoDB (`stops`, `route_history`)

## Completed Features
- [x] Stop management (CRUD, XLS import, address preservation)
- [x] Route optimization (VROOM, OSRM, OR-Tools, LKH-3)
- [x] Navigation mode with turn-by-turn directions
- [x] Route History & Stats (archive/resume)
- [x] Grouped stop cards with multiplier badges (x5)
- [x] GPS puck animation with pulsing ring
- [x] Route overview / fit bounds
- [x] Stop details modal (edit address, re-geocode, delete)
- [x] Deployment health probes (/ready, /live)
- [x] **DeliveryMap component (react-map-gl)** — WebGL-only layers, uncontrolled camera, fixed stop IDs, single route LineString (2026-04-10)

## Key Files
| File | Purpose |
|------|---------|
| `/app/frontend/src/components/DeliveryMap.tsx` | **NEW** react-map-gl map component |
| `/app/frontend/app/map-demo.tsx` | Demo page for DeliveryMap with GPS sim |
| `/app/frontend/app/(tabs)/index.tsx` | Main app (monolithic, ~3800 lines) |
| `/app/frontend/src/hooks/useNavigationMapHtml.ts` | Legacy WebView map HTML |
| `/app/backend/server.py` | Backend API (~6300 lines) |

## In Progress
- Camera follow bug in legacy navigation WebView (P0) — DeliveryMap component is the architectural fix

## Upcoming Tasks (Prioritized)
- P1: Wire DeliveryMap into main app navigation mode (replace WebView approach)
- P2: Customer ETA Link
- P2: Refactor `server.py` (~6300 lines) and `index.tsx` (~3800 lines)
- P3: Delivery Proof Photos
- P3: Offline Mode
- P3: Route Line Mode Toggle

## API Endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | /api/stops | List all stops |
| POST | /api/stops | Create stop |
| DELETE | /api/stops/{id} | Delete stop |
| POST | /api/stops/{id}/regeocode | Re-geocode address |
| GET | /api/directions | Get route geometry |
| POST | /api/optimize | Optimize route |
| POST | /api/routes/history | Archive route |
| POST | /api/routes/history/{id}/resume | Resume route |
| GET | /api/map-test | Standalone MapLibre test page |
| GET | /api/ready, /api/live | Health probes |

## Tech Stack Notes
- `ortools` pinned to `9.10.4067` (protobuf conflicts)
- DEV_MODE=true uses `dev-user-123` (no auth required)
- Expo tunnel mode (`--tunnel`) for mobile testing
