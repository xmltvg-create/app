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
- Intra-cluster optimization with per-cluster Mapbox road distance matrix + user's preferred algorithm
- Smart entry/exit stitching between adjacent clusters
- Auto-selected when >25 stops

### Cluster-First Auto-Upgrade (April 7, 2026)
- **CRITICAL FIX**: Routes >40 stops now ALWAYS use cluster_first as backbone, regardless of user-selected algorithm
- User's chosen algorithm (ortools, alns, etc.) is preserved and used WITHIN each cluster (~20 stops)
- Prevents spaghetti routing caused by flat OR-Tools/ALNS on large datasets (>100 stops)
- Added `_run_inner_algorithm()` helper to dispatch per-cluster optimization
- Added `_global_two_opt_pass()` to fix cross-cluster boundary inefficiencies (saves ~15+ km per optimization)
- CLUSTER_THRESHOLD = 40 stops

### Full Cross-Batch Mapbox Matrix (April 2026)
- Computes full NxN road-distance matrix using Mapbox Matrix API sources/destinations params
- Batches of 12 stops, cross-batch queries for all pairs
- Used by ALNS and OR-Tools for small-medium routes (<=40 stops)

### Results
- **Before fix**: Spaghetti routing on 166 stops — route zigzagged across neighborhoods
- **After cluster_first auto-upgrade**: 15 clean clusters, global 2-opt saves 40%+ distance (44→26 km haversine)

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
- server.py (~5,000 lines) needs decomposition
- index.tsx (~3,700 lines) needs component extraction
