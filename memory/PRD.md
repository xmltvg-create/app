# Route Delivery Optimizer - Product Requirements

## Problem Statement
Build a delivery route optimization app (React Native/Expo + FastAPI) that produces efficient, non-overlapping routes comparable to commercial tools like Circuit.

## Architecture
- **Frontend**: React Native Expo (TypeScript) with Mapbox GL JS via WebView
- **Backend**: FastAPI + Motor (async MongoDB)
- **Primary Solver**: VROOM (pyvroom v1.15.0) + LKH-3 post-processing
- **Duration Matrix**: Self-hosted OSRM (MLD, Queensland OSM, port 5000)
- **Fallback Solver**: OR-Tools → 2-Opt chain
- **Mapping**: Mapbox Directions API for route rendering

## Optimization Pipeline
1. OSRM Table API → full NxN duration matrix (0.2s for 123 stops)
2. VROOM solve (exploration_level=5, ~1s)
3. LKH-3 refinement (ATSP, 5 runs, 10s limit) — only keeps result if better
4. Fallback: 3-opt if LKH binary missing, OR-Tools if VROOM fails, 2-Opt last resort

## Key Files
- `/app/backend/server.py` - Backend (~5,600 lines)
- `/app/frontend/app/(tabs)/index.tsx` - Core UI (~3,700 lines)
- `/app/boot.sh` - Production boot script
- `/etc/supervisor/conf.d/osrm.conf` - OSRM supervisor config
- `/usr/local/bin/LKH` - LKH-3 binary

## Completed Features
- [x] VROOM VRP solver with LKH-3 post-processing
- [x] Self-hosted OSRM (Queensland OSM, MLD, single-call 123x123 matrix)
- [x] 3-opt local search (fallback when LKH unavailable)
- [x] OR-Tools backup solver
- [x] Global optimization (no forced cluster_first for VROOM/OR-Tools)
- [x] Auto-algorithm selection (defaults to VROOM)
- [x] DEV_MODE via env var (production-ready auth toggle)
- [x] Production boot script (/app/boot.sh)
- [x] XLS Import, geocoding, stop editing, deletion
- [x] Route overview, Kubernetes health probes

## Key API Endpoints
- `POST /api/optimize` - Main optimization (algorithm: auto/vroom/ortools/...)
- `GET /api/optimize/algorithms` - Available algorithms list
- `POST /api/stops/{id}/regeocode` - Re-geocode a stop
- `DELETE /api/stops/{id}` - Delete a stop

## Performance (123 stops)
- Distance: 69.36 km
- Total response: ~13s (OSRM 0.3s + VROOM+LKH 1.5s + Mapbox directions 10s)

## P2 - Future Features
- Delivery Proof Photos
- Customer ETA Link
- Route History & Stats
- Or-opt moves (relocate 1-3 stop sequences)
- Time windows support
- Multi-vehicle splitting

## P3 - Nice to Have
- Offline Mode
- Traffic-aware routing
- Route caching

## Refactoring Backlog
- server.py (~5,600 lines) decomposition
- index.tsx (~3,700 lines) component extraction
