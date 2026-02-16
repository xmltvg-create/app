# Route Optimization App - PRD

## Original Problem Statement
React Native (Expo SDK 54) route optimization mobile app for delivery drivers. Users can add stops, optimize routes using various algorithms, and navigate with turn-by-turn directions. The map uses Mapbox via WebView.

## Core Requirements
1. **Route Refinement (P0)** - Lasso draw on map to group stops, reoptimize by sections. COMPLETED.
2. **Floating Refine Panel (P0)** - Refine controls in floating panel over map, sidebar collapses for better map view. COMPLETED.
3. **Smooth Navigation Camera (P0)** - Camera follows user during navigation without lag. COMPLETED (velocity-based system).
4. **Map Alerts (P1)** - See/report alerts (Police, Speed Camera, Traffic) on map with audio warnings. NOT STARTED.
5. **Stops List Gestures (P2)** - Swipe-to-complete/delete on stops list. DISABLED (crash risk).

## Architecture
- Frontend: React Native + Expo SDK 54 + React 19
- Backend: FastAPI + MongoDB
- Map: Mapbox GL JS via WebView
- Auth: Google OAuth via Emergent
- Route Optimization: Mapbox, Generoute, local algorithms (NN, 2-opt, SA, GA, Clarke-Wright)

## Key Files
- `/app/frontend/app/(tabs)/index.tsx` - Main screen (map, navigation, refine mode UI, floating panel)
- `/app/frontend/src/components/DrawingOverlay.tsx` - Native SVG lasso drawing
- `/app/frontend/src/components/MapView.tsx` - WebView-based map
- `/app/frontend/src/store/stopsStore.ts` - Stops state management
- `/app/backend/server.py` - All API endpoints

### Refactored Route Components (Feb 2026)
- `/app/frontend/src/components/route/Sidebar.tsx` - Collapsible sidebar with stops list, stats, actions
- `/app/frontend/src/components/route/RefinePanel.tsx` - Floating refine mode controls
- `/app/frontend/src/components/route/NavigationPanel.tsx` - Navigation UI (turn instructions, speed, stop actions)
- `/app/frontend/src/components/route/MapContainer.tsx` - WebView map wrapper with drawing overlay
- `/app/frontend/src/components/route/StopMarker.ts` - Reusable marker CSS and JS generation
- `/app/frontend/src/components/route/types.ts` - Shared TypeScript types and utilities

## What's Been Implemented (Feb 2026)
- **Floating Refine Panel**: Entry button moved to floating purple pill, sidebar fully hides in refine mode
- **Drawing Coordinate Fix**: Fraction-based mapping for native overlay → WebView coordinate conversion
- **Navigation Camera Improvements** (COMPLETED):
  - GPS update interval: 2500ms → 800ms, distance interval: 8m → 3m
  - Replaced time-based Interpolator/SmoothPanTo with velocity-based chase system
  - Formula: `velocity = (target - current) * speedFactor; current += velocity * dt`
  - Camera and marker run on independent rAF loops, no competing easeTo animations
  - User interaction pauses camera tracking, resumes after 1.5s idle
  - NavigationMap.tsx also upgraded to same velocity system
- **Red Teardrop Pin Markers** (COMPLETED - Feb 2026):
  - Stop markers restyled to red teardrop pins with white circular labels
  - Applied to planning map (index.tsx), navigation map (index.tsx), and NavigationMap.tsx component
  - Uses clip-path for teardrop shape, drop-shadow for depth
  - Current stop marker is larger with pulse animation

## P0/P1/P2 Backlog
- P0: User verification of red teardrop pin markers on device (code implemented Feb 2026)
- P0: User verification of velocity-based camera smoothness on device (implemented Feb 2026)
- P1: Verify drawn polygon cleanup on refine mode exit (fix implemented, awaiting user test)
- P1: Map Alerts Feature
- P2: Restore swipe gestures on Stops tab
- **P3: Component Extraction - COMPLETED (Feb 2026)**:
  - Created 5 reusable components at `/app/frontend/src/components/route/`
  - `Sidebar.tsx`, `RefinePanel.tsx`, `NavigationPanel.tsx`, `MapContainer.tsx`, `StopMarker.ts`
  - Components ready for gradual adoption in new features
  - Original `index.tsx` preserved for stability (~4800 lines)

## Known Constraints
- Do NOT use react-native-draggable-flatlist (caused native crash)
- Do NOT use `gap` CSS property (Android incompatible)
- EXPO_PACKAGER_PROXY_URL must match active ngrok tunnel
- Metro runs in CI mode - no hot reload, must restart expo for changes
