# PathPilot Route Planner - PRD

## Problem Statement
A React Native/Expo map-based delivery route planning application. Drivers can import stops from spreadsheets, optimize routes, and navigate with turn-by-turn directions.

## Architecture
- **Frontend**: React Native (Expo), Mapbox GL JS in WebView, Zustand state management
- **Backend**: Python FastAPI, MongoDB
- **Key Files**:
  - `/app/frontend/app/(tabs)/index.tsx` - Main monolithic route screen (~4800 lines)
  - `/app/backend/server.py` - Backend API (~2700 lines)
  - `/app/frontend/src/store/stopsStore.ts` - Zustand store for stops
  - `/app/frontend/src/components/MapView.tsx` - WebView map wrapper

## What's Been Implemented

### Feb 17, 2026
- **Pin marker fix**: Changed markers from CSS pseudo-elements with clip-path to inline SVG pins for reliable rendering
- **Geocoding improvements**: Added proximity bias (centroid of existing stops) and country detection to both address search and batch import geocoding
- **Updated ngrok URL**: Fixed stale EXPO_PACKAGER_PROXY_URL

### Previous Sessions
- Smart Route Planning with multiple optimization algorithms
- XLS/CSV import with field mapping
- Route optimization (nearest neighbor, genetic algorithm, Mapbox, Generoute)
- Turn-by-turn navigation with live location tracking
- Refine mode with lasso selection for section-based optimization
- Freehand Bezier curve lasso drawing
- Detailed `streets-v12` map style
- Red pin-style markers with numbered labels
- Velocity-based smooth navigation camera
- Optimization hubs for multi-depot routing

## Prioritized Backlog

### P0 (Critical)
- None currently

### P1 (High)
- Integrate refactored components from `/app/frontend/src/components/refactored/` into `index.tsx` to reduce monolith
- Verify lasso drawing artifact fix (drawing clears on exit refine mode)

### P2 (Medium)
- Delivery Proof Photos
- Customer ETA Link
- Route History & Stats

### P3 (Low)
- Offline Mode (cache route data for poor connectivity)
