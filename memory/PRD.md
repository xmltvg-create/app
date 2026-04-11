# PathPilot — Product Requirements Document

## Problem Statement
Route optimizer delivery app for logistics. Drivers import stop lists (XLS/manual), optimize routes (VROOM/OSRM/OR-Tools), and navigate turn-by-turn on a MapLibre-powered map.

## Architecture
- **Frontend**: React Native / Expo (file-based routing via expo-router)
- **Backend**: FastAPI + Motor (async MongoDB)
- **Map**: `react-map-gl` v8.1 + `maplibre-gl` v5.22 (`DeliveryMap.tsx`) — WebGL-only rendering
- **Native Map**: `DeliveryMap.native.tsx` — WebView + MapLibre GL JS (CDN) for Android/iOS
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
- [x] **DeliveryMap integrated into main app** — Replaces legacy WebView/iframe MapContainer. All data flows via props (stops, routeCoordinates, driverLocation, traveledPath). Camera controlled via mapRef imperative API (2026-04-10)
- [x] **Driver triangle marker** — Changed from circle dot to triangle symbol layer with heading rotation (2026-04-10)
- [x] **Driving mode enhancements** — 3D extruded buildings at zoom 14+, smooth flyTo camera, speed/ETA/distance HUD, next-turn instruction HUD, animated route pulse (2026-04-10)
- [x] **HUD wired to live data** — Speed/ETA/distance/turn instructions now sourced from real `liveRoute` and `currentStep` navigation API data during active driving (2026-04-10)
- [x] **OpenAI TTS voice navigation** — Turn-by-turn voice announcements using OpenAI TTS (tts-1, nova voice). Backend `/api/tts` with server+client caching. Controlled by existing voiceEnabled toggle (2026-04-10)
- [x] **Deployment build fixes** — Removed eslint devDeps blocking `expo install`, created `DeliveryMap.native.tsx` for Android/iOS WebView map, added OSRM files to .gitignore, cleaned up package.json (2026-04-11)

## Key Files
| File | Purpose |
|------|---------|
| `/app/frontend/src/components/DeliveryMap.tsx` | react-map-gl map component (WebGL layers, web) |
| `/app/frontend/src/components/DeliveryMap.native.tsx` | WebView-based map for Android/iOS |
| `/app/frontend/app/map-demo.tsx` | Demo page for DeliveryMap with GPS sim |
| `/app/frontend/app/(tabs)/index.tsx` | Main app (~3600 lines, uses DeliveryMap directly) |
| `/app/backend/server.py` | Backend API (~6300 lines) |

## Legacy Files (DELETED 2026-04-10)
- `useNavigationMapHtml.ts`, `usePlanningMapHtml.ts`, `MapView.tsx`, `MapContainer.tsx` — all removed

## Upcoming Tasks (Prioritized)
- P1: Customer ETA Link
- P2: Refactor `server.py` (~6300 lines) and `index.tsx` (~3600 lines)
- P3: Delivery Proof Photos
- P3: Offline Mode
- P3: Route Line Mode Toggle (full/leg/remaining)
- P3: Night mode / satellite map style toggle for DeliveryMap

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
| POST | /api/tts | OpenAI TTS voice generation |
| GET | /api/map-test | Standalone MapLibre test page |
| GET | /api/ready, /api/live | Health probes |

## Tech Stack Notes
- `ortools` pinned to `9.10.4067` (protobuf conflicts)
- DEV_MODE=true uses `dev-user-123` (no auth required)
- Expo tunnel mode (`--tunnel`) for mobile testing
- `react-map-gl` v8.1.0 + `maplibre-gl` v5.22.0
- OpenFreeMap tiles (`tiles.openfreemap.org/styles/liberty`)

## Architecture Guidelines (User-specified)
1. **WebGL-only layers** — No HTML `<Marker>` components. All stops/routes rendered via GeoJSON `<Source>` + `<Layer>`.
2. **Uncontrolled camera** — MapLibre owns viewport state. Moves via `mapRef.flyTo()/jumpTo()`, not React state.
3. **Fixed stop IDs** — `feature.id === stop.id` (string), never mutated.
4. **Decoupled UI multiplier** — x5 grouping lives only in sidebar stop cards, never on the map.
5. **Single route LineString** — One stable `<Source>/<Layer type="line">`. Updates swap data, never remount.

## Deployment Notes (2026-04-11)
- Removed `eslint` + `eslint-config-expo` from devDependencies (was blocking `expo install` during build)
- Deleted `eslint.config.js` and `package-lock.json` (npm/yarn lock file conflict)
- Created `DeliveryMap.native.tsx` — Metro uses this for Android builds instead of web-only `DeliveryMap.tsx`
- Added `queensland.osrm*` and `osrm-backend/` to `.gitignore` to exclude ~700MB from deployment zip
- `@react-native-async-storage/async-storage` kept at `^2.2.0` (build system auto-downgrades to 1.x during deploy)
