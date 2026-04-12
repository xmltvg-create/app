# PathPilot — Product Requirements Document

## Problem Statement
Route optimizer delivery app for logistics. Drivers import stop lists (XLS/manual), optimize routes (VROOM/OSRM/OR-Tools), and navigate turn-by-turn on a MapLibre-powered map.

## Architecture
- **Frontend**: React Native / Expo (file-based routing via expo-router)
- **Backend**: FastAPI + Motor (async MongoDB)
- **Map (Web)**: `react-map-gl` v8.1 + `maplibre-gl` v5.22 (`DeliveryMap.tsx`) — WebGL-only rendering
- **Map (Android/iOS)**: `DeliveryMap.native.tsx` — WebView + MapLibre GL JS v4.7.1 (CDN), canvas icons, 3D driving mode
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
- [x] DeliveryMap component (react-map-gl) — WebGL-only layers (2026-04-10)
- [x] Driving mode enhancements (web) — 3D buildings, smooth flyTo, HUD, pulse (2026-04-10)
- [x] OpenAI TTS voice navigation — Backend `/api/tts` with Emergent LLM Key (2026-04-10)
- [x] Deployment build fixes — eslint, native stub, OSRM .gitignore (2026-04-11)
- [x] Android native map — canvas icons, style-load gating, debug circles, HW accel (2026-04-12)
- [x] **3D Driving Mode (native)** (2026-04-12):
  - Navigation Camera POV: pitch 60, look-ahead offset (LOOK_AHEAD=0.0004) placing driver in bottom third
  - Dynamic Bearing: smooth `map.easeTo()` with 400ms ease-out-quad, user interaction pauses auto-follow for 3s
  - 3D Buildings: fill-extrusion layer at zoom 15+, opacity 0.55, toggled via `setDrivingMode` message
  - Custom Navigation Puck: canvas-drawn directional chevron arrow with glow ring, rotates via `icon-rotate` bound to heading
  - Animated route pulse overlay (line-dasharray cycling at ~12fps)
  - `maxPitch: 70` enabled on the MapLibre instance

## Key Files
| File | Purpose |
|------|---------|
| `/app/frontend/src/components/DeliveryMap.tsx` | react-map-gl map (web) |
| `/app/frontend/src/components/DeliveryMap.native.tsx` | WebView + MapLibre GL JS map (Android/iOS) |
| `/app/frontend/plugins/withHardwareAcceleration.js` | Expo config plugin for Android WebGL |
| `/app/frontend/app/(tabs)/index.tsx` | Main app (~3600 lines) |
| `/app/backend/server.py` | Backend API (~6300 lines) |

## Upcoming Tasks (Prioritized)
- P1: Customer ETA Link
- P2: Refactor `server.py` (~6300 lines) and `index.tsx` (~3600 lines)
- P3: Delivery Proof Photos, Offline Mode, Route Line Mode Toggle, Night mode

## Architecture Guidelines (User-specified)
1. **WebGL-only layers** — No HTML `<Marker>` components.
2. **Uncontrolled camera** — MapLibre owns viewport state.
3. **Fixed stop IDs** — `feature.id === stop.id` (string).
4. **Decoupled UI multiplier** — x5 grouping only in sidebar stop cards.
5. **Single route LineString** — One stable Source/Layer. Updates swap data, never remount.
