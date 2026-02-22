# PathPilot Route Planner - PRD

## Problem Statement
A React Native/Expo map-based delivery route planning application. Drivers can import stops from spreadsheets, optimize routes, and navigate with turn-by-turn directions.

## Architecture
- **Frontend**: React Native (Expo), Mapbox GL JS in WebView, Zustand state management
- **Backend**: Python FastAPI, MongoDB

### File Structure
```
/app/frontend/
  app/(tabs)/index.tsx          # Main route screen (~3500 lines, orchestration layer)
  src/
    hooks/
      usePlanningMapHtml.ts     # Planning map HTML generation (688 lines)
      useNavigationMapHtml.ts   # Navigation map HTML generation (569 lines)
    types/
      route.ts                  # Shared types (ViewMode, NavigationData, etc.)
    utils/
      route.ts                  # Utility functions (formatDistance, getSuburbColor, etc.)
    store/
      stopsStore.ts             # Zustand store for stops
    components/
      MapView.tsx               # WebView map wrapper (React.memo, GPU-accelerated)
      DrawingOverlay.tsx        # Freehand lasso drawing
      NavigationMap.tsx          # Native navigation map
      route/                    # Pre-extracted components (NOT integrated yet)
        Sidebar.tsx
        NavigationPanel.tsx
        RefinePanel.tsx
        MapContainer.tsx

/app/backend/
  server.py                     # FastAPI backend (~2700 lines)
```

## What's Been Implemented

### Feb 17, 2026 (Session 3) - Performance Optimization
- **GeoJSON Symbol Layers**: Replaced 100+ DOM-based markers with GPU-accelerated GeoJSON source + symbol layers in both planning and navigation maps
  - Planning map: Single pin SVG icon loaded as map image, text labels via `text-field`
  - Navigation map: Two pin icons (regular + current stop), data-driven styling for completed/current states
  - Click handling via `map.on('click', layer)` instead of individual DOM onclick handlers
  - Eliminates layout thrashing during pan/zoom (DOM reflow per marker per frame → zero)
- **Summary of all performance optimizations now in place**:
  - GPU hardware acceleration (`will-change: transform`, `transform: translateZ(0)`)
  - `React.memo` on `MapViewComponent` (skip re-renders when html unchanged)
  - iframe `srcdoc` diffing (prevent iframe remount on data change)
  - WebView `cacheEnabled={true}` (tile caching)
  - Navigation map: increased `maxTileCacheSize: 300`, disabled `trackResize`, `refreshExpiredTiles`
  - Smooth `fitBounds` with `duration: 1000` and easeOut easing
  - Velocity-based camera system (navigation mode) with `requestAnimationFrame` loop

### Feb 17, 2026 (Session 2)
- **Pin marker fix**: Changed markers from CSS pseudo-elements with clip-path to inline SVG pins
- **Geocoding improvements**: Added proximity bias and country detection to geocoding
- **Refactoring Phase 1**: Extracted 1283 lines from index.tsx (4783 → 3500 lines)
  - Created `usePlanningMapHtml` hook
  - Created `useNavigationMapHtml` hook
  - Created shared `types/route.ts` and `utils/route.ts`
- **Updated ngrok URL**: Fixed stale EXPO_PACKAGER_PROXY_URL

### Previous Sessions
- Smart Route Planning with multiple optimization algorithms
- XLS/CSV import with field mapping
- Route optimization (nearest neighbor, genetic algorithm, Mapbox, Generoute)
- Turn-by-turn navigation with live location tracking
- Refine mode with lasso selection for section-based optimization
- Freehand Bezier curve lasso drawing
- Detailed `streets-v12` map style
- Red pin-style SVG markers with numbered labels
- Velocity-based smooth navigation camera
- Optimization hubs for multi-depot routing

### Feb 22, 2026 (Session 5b) - Import as New Route
- **Feature**: Added `clear_existing` param to `/api/import/process` — clears existing stops before import when "Replace existing route" toggle is checked
- **Feature**: Added "Replace existing route" UI toggle (default: on) in import mapping screen  
- **Backend**: Added `POST /api/stops/clear` endpoint for standalone stop clearing
- **Bug Fix**: Added "New Route" button to collapsed sidebar, rewrote handler with confirmation dialog
- **Improvement**: Migrated all store fetch calls to use `authFetch` with `credentials: 'include'`
- **Known Issue**: Standalone "New Route" button gets 401 auth error on device (token stale). Import-based clearing works because it's in the same authenticated multipart request.

### Feb 22, 2026 (Session 5c) - P0/P1 Bug Fixes
- **P0 Fix (Import)**: Backend `/api/import/process` hardcoded to ALWAYS clear existing stops before import (line 834) — confirmed working via curl test (2 new stops, old stop removed)
- **P1 Fix (New Route button)**: Restored API call — now calls `deleteAllStops()` (DELETE /api/stops) + shows confirmation dialog before clearing. Fixes regression where button only cleared local UI state.
- **Dev Mode**: Confirmed active — all API calls bypass auth (DEV_MODE=True in backend)

## Prioritized Backlog

### P1 (High)
- **Refactoring Phase 2**: Extract navigation logic, refine mode logic, and sidebar JSX from index.tsx (~3500 → ~1200 lines target)
- Verify lasso drawing artifact fix (drawing clears on exit refine mode)

### P2 (Medium)
- Delivery Proof Photos
- Customer ETA Link
- Route History & Stats

### P3 (Low)
- Offline Mode (cache route data for poor connectivity)
