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
- [x] **DeliveryMap integrated into main app** — Replaces legacy WebView/iframe MapContainer (2026-04-10)
- [x] **Driver triangle marker** — Triangle symbol layer with heading rotation (2026-04-10)
- [x] **Driving mode enhancements** — 3D buildings, smooth flyTo, speed/ETA HUD, animated route pulse (2026-04-10)
- [x] **HUD wired to live data** — Speed/ETA/distance/turn from navigation API (2026-04-10)
- [x] **OpenAI TTS voice navigation** — Backend `/api/tts` with Emergent LLM Key (2026-04-10)
- [x] **Deployment build fixes** — Removed eslint devDeps, created DeliveryMap.native.tsx, added OSRM to .gitignore (2026-04-11)
- [x] **Android native map marker fix** — Fixed sendMsg string escaping (double-JSON-stringify), explicit completed boolean check, auto-fitBounds, text-field to-string, error logging (2026-04-12)

## Key Files
| File | Purpose |
|------|---------|
| `/app/frontend/src/components/DeliveryMap.tsx` | react-map-gl map component (WebGL layers, web) |
| `/app/frontend/src/components/DeliveryMap.native.tsx` | WebView-based map for Android/iOS |
| `/app/frontend/app/map-demo.tsx` | Demo page for DeliveryMap with GPS sim |
| `/app/frontend/app/(tabs)/index.tsx` | Main app (~3600 lines, uses DeliveryMap directly) |
| `/app/backend/server.py` | Backend API (~6300 lines) |

## Upcoming Tasks (Prioritized)
- P1: Customer ETA Link
- P2: Refactor `server.py` (~6300 lines) and `index.tsx` (~3600 lines)
- P3: Delivery Proof Photos
- P3: Offline Mode
- P3: Route Line Mode Toggle
- P3: Night mode / satellite map style toggle

## Architecture Guidelines (User-specified)
1. **WebGL-only layers** — No HTML `<Marker>` components.
2. **Uncontrolled camera** — MapLibre owns viewport state. Moves via `mapRef.flyTo()/jumpTo()`.
3. **Fixed stop IDs** — `feature.id === stop.id` (string).
4. **Decoupled UI multiplier** — x5 grouping only in sidebar stop cards.
5. **Single route LineString** — One stable `<Source>/<Layer type="line">`.
