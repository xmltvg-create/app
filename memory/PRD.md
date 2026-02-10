# Route Optimization App - PRD

## Original Problem Statement
React Native (Expo SDK 54) route optimization mobile app for delivery drivers. Users can add stops, optimize routes using various algorithms, and navigate with turn-by-turn directions. The map uses Mapbox via WebView.

## Core Requirements
1. **Route Refinement (P0)** - Lasso draw on map to group stops, reoptimize by sections. COMPLETED.
2. **Map Alerts (P1)** - See/report alerts (Police, Speed Camera, Traffic) on map with audio warnings. NOT STARTED.
3. **Smooth Camera Tracking** - Camera follows user during navigation. COMPLETED.
4. **Stops List Gestures (P2)** - Swipe-to-complete/delete on stops list. DISABLED (crash risk).

## Architecture
- Frontend: React Native + Expo SDK 54 + React 19
- Backend: FastAPI + MongoDB
- Map: Mapbox GL JS via WebView
- Auth: Google OAuth via Emergent
- Route Optimization: Mapbox, Generoute, local algorithms (NN, 2-opt, SA, GA, Clarke-Wright)

## Key Files
- `/app/frontend/app/(tabs)/index.tsx` - Main screen (map, navigation, refine mode UI)
- `/app/frontend/src/components/DrawingOverlay.tsx` - Native SVG lasso drawing
- `/app/frontend/src/components/MapView.tsx` - WebView-based map
- `/app/frontend/src/store/stopsStore.ts` - Stops state management
- `/app/backend/server.py` - All API endpoints

## What's Been Implemented
- **Route Refinement (P0)**: Full draw → group → reoptimize pipeline
  - DrawingOverlay: Native SVG filled polygon (purple, semi-transparent)
  - Coordinate conversion: Screen → map coords via WebView injection
  - Section management: Undo, Draw next group, Reoptimize UI
  - Backend: Section-based optimization with 2-opt within sections
  - Map: Sections rendered as Mapbox fill+line layers
- Route generation with >25 stop batching
- "New Route" clears all stops
- Smooth camera tracking during navigation
- Algorithm selection (auto, generoute, mapbox, NN, 2-opt, SA, GA, CW)
- XLS/CSV import with geocoding + caching
- Navigation with voice instructions
- Optimization hubs (long-press to add waypoints)

## P0/P1/P2 Backlog
- P1: Map Alerts Feature (backend ready, frontend UI needed)
- P2: Restore swipe gestures on Stops tab
- P3: Sidebar Hub Management UI
- P3: ESLint error cleanup

## Known Constraints
- Do NOT use react-native-draggable-flatlist (caused native crash)
- Do NOT use `gap` CSS property (Android incompatible)
- Do NOT use deprecated WebView props
- Expo Go cache must be cleared if "Packager not running" errors appear
