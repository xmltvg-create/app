# PathPilot — Product Requirements Document

## Problem Statement
Route optimizer delivery app for logistics. Drivers import stop lists (XLS/manual), optimize routes (VROOM/OSRM/OR-Tools), and navigate turn-by-turn on a MapLibre-powered map.

## Architecture
- **Frontend**: React Native / Expo (file-based routing via expo-router)
- **Backend**: FastAPI + Motor (async MongoDB)
- **Map (Web)**: `react-map-gl` v8.1 + `maplibre-gl` v5.22 (`DeliveryMap.tsx`)
- **Map (Android/iOS)**: `DeliveryMap.native.tsx` — WebView + MapLibre GL JS v4.7.1
- **Self-Hosted Tiles**: `/api/tiles/buildings/{z}/{x}/{y}.json` — 564K buildings from Queensland OSM
- **Routing**: OSRM (local), VROOM (local), OR-Tools, Mapbox Directions (fallback)
- **DB**: MongoDB (`stops`, `route_history`)

## Completed Features
- [x] Stop management, Route optimization, Navigation, Route History
- [x] DeliveryMap (web + native), Driver marker, Driving mode, HUD
- [x] OpenAI TTS voice navigation
- [x] Deployment build fixes
- [x] Android native map — canvas icons, style-load gating, HW accel
- [x] 3D Driving Mode — pitch 60, look-ahead, smooth easeTo, nav puck
- [x] On-demand stop icon generation (no 30-stop cap)
- [x] Enhanced 3D buildings — height-based color gradient, progressive extrusion
- [x] **Self-hosted building tiles** (2026-04-12):
  - Extracted 564,624 buildings from `queensland.osm.pbf` via pyosmium
  - Rich metadata: `render_height`, `render_min_height`, `building` type, `levels`, `roof_shape`, `material`, `colour`, `name`
  - Type-aware height estimation (apartments=15m, house=6m, garage=3m, etc.)
  - 12,808 tile bins (z13-z14), gzipped GeoJSON in SQLite
  - Backend endpoint: `GET /api/tiles/buildings/{z}/{x}/{y}.json` with 24h cache headers
  - Metadata endpoint: `GET /api/tiles/buildings/metadata`

## Key Files
| File | Purpose |
|------|---------|
| `/app/frontend/src/components/DeliveryMap.tsx` | react-map-gl map (web) |
| `/app/frontend/src/components/DeliveryMap.native.tsx` | WebView map (Android/iOS) |
| `/app/tiles/generate_building_tiles.py` | OSM PBF → SQLite tile generator |
| `/app/tiles/buildings.db` | 64MB SQLite tile cache (564K buildings) |
| `/app/tiles/process.lua` | Tilemaker Lua profile (for future use) |
| `/app/backend/server.py` | Backend API (~6400 lines, includes tile endpoint) |

## Upcoming Tasks
- Wire self-hosted tiles into both map components as a GeoJSON source overlay
- P1: Customer ETA Link
- P2: Refactor `server.py` + `index.tsx`
- P3: Night mode, Route Line Toggle, Delivery Proof Photos, Offline Mode
