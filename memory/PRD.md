# Route Delivery App — Product Requirements Document

## Original Problem Statement
A route optimizer delivery app built with React Native/Expo frontend and FastAPI backend. The core functionality includes importing delivery stops from XLS files, geocoding addresses via Mapbox, and optimizing delivery routes using multiple algorithms (OR-Tools, ALNS, 2-Opt, etc.). The app supports driving mode with turn-by-turn navigation via Mapbox WebView.

## Architecture
- **Frontend**: React Native Expo (Ngrok `--tunnel`)
- **Backend**: FastAPI + Motor (Async MongoDB)
- **VRP Solver**: Google OR-Tools + ALNS + custom heuristics
- **Maps**: Mapbox GL JS (WebView), Mapbox Matrix API, Mapbox Directions API
- **Deployment**: Kubernetes with health probes

## Key DB Schema
- `stops`: {user_id, id, address, name, geocode_metadata, completed, order, notes}
- `user_sessions`: {session_token}

## Key API Endpoints
- `POST /api/optimize`: Main optimization endpoint (supports: auto, cluster_first, ortools, alns, two_opt, etc.)
- `GET /api/optimize/algorithms`: Lists available algorithms
- `POST /api/stops/{id}/regeocode`: Re-geocode a manually edited address
- `DELETE /api/stops/{id}`: Delete a stop
- `GET /`: Root health probe (Kubernetes liveness)

## What's Been Implemented

### Core Features (Complete)
- XLS import with address preservation and auto-column-detection
- Mapbox geocoding with rooftop/interpolated accuracy
- Route overview (fit whole route on map)
- Stop details modal (edit address, re-geocode, delete)
- OR-Tools VRP solver
- Mapbox Matrix API for road-network-aware distances
- 8 optimization algorithms
- Driving mode with Mapbox WebView navigation
- Hub-based segmented optimization
- Section-based (lasso) route refinement

### Cluster-First Route-Second Algorithm (April 2026)
- DBSCAN geographic clustering to identify natural neighborhoods
- Adaptive eps parameter based on stop density (k-NN heuristic)
- Post-processing: noise assignment, cluster splitting (>23 stops), tiny cluster merging
- Inter-cluster ordering via centroid TSP with 2-opt improvement
- Intra-cluster optimization with per-cluster Mapbox road distance matrix + OR-Tools
- Smart entry/exit stitching between adjacent clusters
- Auto-selected when >25 stops

### Full Cross-Batch Mapbox Matrix (April 2026)
- Computes full NxN road-distance matrix using Mapbox Matrix API sources/destinations params
- Batches of 12 stops, cross-batch queries for all pairs
- 196 API calls for 165 stops (asyncio.gather with semaphore=10)
- Used by ALNS and OR-Tools for large routes (>25 stops)
- Replaces hybrid haversine/road matrix that caused spaghetti routing

### Results
- **Before**: Spaghetti routing, stops 84 and 141 were 300m apart but 57 stops apart in sequence
- **After cluster_first**: 95% consecutive stops < 1km, median jump 158m, max 2.17 km
- **After ALNS + full matrix**: 97% consecutive stops < 1km, 71 km total

## Critical Notes for Development
- **OR-Tools**: Pinned to v9.10.4067 (protobuf conflicts with GenAI packages)
- **DEV_MODE=True**: Forces all requests to dev-user-123. Contains 165 test stops in Caloundra QLD.
- **Mapbox API Limits**: 25 coords per Matrix API call. Chunking logic handles this.
- **Expo Tunneling**: Supervisor hardcoded to --tunnel. Users must use exps:// scheme.
- **Health Probes**: GET / must remain decoupled from MongoDB.

## Prioritized Backlog

### P2 — Future Features
- Delivery Proof Photos
- Customer ETA Link
- Route History & Stats

### P3 — Nice to Have
- Offline Mode
- Route Line Mode Toggle

### Refactoring
- server.py (~4,800 lines) needs decomposition
- index.tsx (~3,700 lines) needs component extraction
