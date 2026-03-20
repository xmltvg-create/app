# PathPilot Route Planner - PRD

## Problem Statement
A map-based delivery route planner and turn-by-turn navigation app built with React Native/Expo (frontend) and FastAPI (backend). Users import delivery stops, plan optimized routes, and navigate with real-time GPS tracking.

## Tech Stack
- **Frontend**: React Native / Expo (SDK 54), Mapbox GL JS via WebView
- **Backend**: FastAPI, MongoDB
- **State**: Zustand

## Architecture
```
/app
├── backend/server.py              # Backend: import, stops, directions, dev mode
├── frontend/
│   ├── app/(tabs)/index.tsx       # Main component (~3530 lines)
│   ├── src/
│   │   ├── hooks/
│   │   │   ├── useNavigationMapHtml.ts  # Navigation map: GeoJSON vector layers, velocity camera
│   │   │   └── usePlanningMapHtml.ts    # Planning map: GeoJSON with clustering
│   │   ├── utils/
│   │   │   ├── route.ts                 # Route utility functions (calculateDistance, etc.)
│   │   │   └── RouteProgressObserver.ts # Waypoint arrival + route reset manager
│   │   ├── types/route.ts          # Route type definitions
│   │   └── components/
│   │       ├── route/               # Route UI components (Sidebar, RefinePanel, etc.)
│   │       └── MapView.tsx          # WebView wrapper
│   └── .env
```

## What's Been Implemented

### Completed (Mar 17, 2026)
- **Android Auto foundation added (Dev Build mode)**
  - Added Expo config plugin `plugins/withAndroidAuto.js` to inject Android Auto manifest entries and create `automotive_app_desc.xml` during prebuild.
  - Added Android Auto setup screen (`/android-auto`) and Profile entrypoint to view in-car capability + build steps.
  - Added Android Auto scaffolding files under `src/car/androidAuto/` with Android-only registration split (`registerAndroidAuto.android.ts`) to avoid web regressions.
- **In-car action backend APIs added**
  - Added stop action endpoint: `POST /api/car/stop-action` (`delivered | skip | failed`).
  - Added optimized feed endpoint: `GET /api/car/next-stops`.
  - Extended stop schema with `delivery_status` and `failure_reason` for in-car workflows.
- **Stability verified**
  - Verified web app remains operational after Android Auto integration changes.
  - Verified new car APIs with live curl tests.

### Completed (Mar 17, 2026 - Deployment fix)
- **Fixed EAS export blocker from deployment logs**
  - Removed Android Auto runtime bootstrap from `app/_layout.tsx` so EAS export no longer walks into Android Auto runtime modules.
  - Converted `registerAndroidAuto.android.ts` to an explicit no-op in current branch to avoid accidental import-chain traversal during export.
  - Sanitized malformed `.gitignore` tail entries and removed `frontend/package-lock.json` to reduce yarn/npm lock conflicts in build pipelines.
  - Reproduced deployment-export flow locally with `expo export --platform ios --platform android --no-bytecode`; export completed successfully (no `android-auto.global` resolution error).

### Completed (Mar 17, 2026 - Deployment fix round 2)
- **Fixed EAS APK build tar upload failure (`ENOENT lstat .../frontend/��@@��9@8`)**
  - Removed corrupted/surrogate filenames from `frontend/` root (including stray `=` and non-UTF artifact filename).
  - Removed generated build/cache folders from source (`dist*`, `.expo`, `.metro-cache`, `.ruff_cache`) and expanded `frontend/.gitignore` to prevent re-inclusion.
- **Fixed Expo config schema issues shown by expo-doctor in deployment logs**
  - Moved `androidStatusBar` to valid top-level Expo config location.
  - Corrected non-square app assets by regenerating square `icon.png`, `adaptive-icon.png`, and `favicon.png` (512x512).
- **Reduced dependency/build friction for production build**
  - Removed `react-native-android-auto` dependency from frontend package (runtime disabled in this branch).
  - Moved `@types/react` to dependencies to avoid `expo install` check failures in production install contexts.
  - Verified: `npx expo-doctor` passes checks and `npx expo export --platform ios --platform android --no-bytecode` succeeds.

### Completed (Mar 19, 2026)
- **Navigation route rendering refactor: single active segment**
  - Updated live route behavior to render only one segment at a time: `current position -> active waypoint`.
  - Removed logic that appended the full remaining polyline in live updates.
  - Updated next-leg transition logic (`moveToNextStop`) to provide only the next waypoint to map route refresh.
  - Updated reroute logic to rebuild only the active segment (not all remaining stops).
- **Live origin tethering improvements**
  - `fetchNavigationData` now accepts an origin override and prioritizes live location refs over stale state.
  - Start navigation now seeds origin from freshly read GPS location to avoid stale/hardcoded origin at session start.
- **Wake lock utility (app session, platform-safe)**
  - Added `expo-keep-awake` dependency and implemented root-level keep-awake activation for native runtimes.
  - Added web runtime guards to avoid wake-lock permission failures in browser preview environments.

### Completed (Mar 19, 2026 - Route overview)
- **Added `showRouteOverview()` in navigation map WebView**
  - Computes route bounds from available route coordinates and calls `map.fitBounds()`.
  - Uses `padding: 50` so the full route is visible without touching edges.
  - Temporarily pauses follow-mode camera behavior for 8 seconds to prevent immediate snap-back.
- **Added navigation UI trigger**
  - Added Overview quick-action button in `NavigationPanel` with `testID="navigation-overview-button"`.
  - Wired `index.tsx` handler (`handleShowRouteOverview`) to inject JS and call `window.showRouteOverview()`.
- **Validation status**
  - Frontend testing agent report (`/app/test_reports/iteration_6.json`) confirms implementation and wiring are correct.
  - Full end-to-end button interaction in web preview is limited by browser location-permission constraints; mobile verification still recommended.

### Completed (Mar 19, 2026 - Import address preservation fix)
- **Fixed XLS/XLSX/CSV import dropping address details**
  - Root cause: import flow stored geocoded `place_name` as `stop.address`, which removed important source details (e.g., unit/resort text).
  - Updated import processing to persist the exact source address text from the file in `stop.address`.
  - Added metadata split for clarity:
    - `geocode_metadata.import_original_address` (raw imported address)
    - `geocode_metadata.geocoded_formatted_address` (Mapbox formatted address)
- **Validation status**
  - Verified with live API tests and backend testing agent: imported address now persists exactly as provided.

### Completed (Mar 19, 2026 - Stop address correction flow)
- **Added single-stop address correction UX in Stop Details modal**
  - Added editable address input in stop modal.
  - Added two-step flow per user choice:
    - `Save Address` (updates text only, does not auto-geocode)
    - `Re-geocode` (separate action to refresh coordinates)
- **Added problematic geocode badge**
  - Stops now show `Needs geocode fix` badge when `geocode_metadata.geocode_needs_fix = true`.
  - Badge appears in stop modal and sidebar stop list.
- **Backend support for safe re-geocoding**
  - Added endpoint: `POST /api/stops/{stop_id}/regeocode`.
  - On success: updates lat/lng/suburb + clears needs-fix flag.
  - On geocode failure: keeps previous coordinates and returns warning (no coordinate loss).
- **Validation status**
  - Testing agent report: `/app/test_reports/iteration_7.json` (backend 9/9 pass, frontend pass).
  - Frontend automation agent also verified modal controls and badge behavior.

### Completed (Mar 19, 2026 - Expo remote update crash fix)
- **Fixed recurring Expo runtime crash:** `java.io.IOException: Failed to download remote update`
  - Root cause: Expo service was forced into `--tunnel` mode and repeatedly failed ngrok connection, causing startup flapping and update-download failures on device.
  - Updated supervisor Expo command from `--tunnel` to `--host lan` and reloaded supervisor.
  - Added explicit `EXPO_PACKAGER_PROXY_URL` in `frontend/.env` so manifests resolve to the current preview host instead of `0.0.0.0`.
- **Validation status**
  - `expo` supervisor process now stays RUNNING (stable uptime instead of restart loop).
  - External checks now return 200 for app root, `/index.exp`, and Metro bundle URL.

### Completed (Mar 19, 2026 - Deployment Mongo timeout hardening)
- **Hardened backend startup/readiness for Atlas transient network timeouts**
  - Updated Mongo client connection behavior in `backend/server.py` to avoid eager socket creation and tolerate slower Atlas handshakes:
    - `minPoolSize` reduced to `0`
    - `serverSelectionTimeoutMS/connectTimeoutMS/socketTimeoutMS` increased to `30000`
    - Added `waitQueueTimeoutMS=30000`
    - Added `connect=False` for lazy connection boot
  - Increased startup ping retries and improved degraded-mode logging so app startup does not crash-loop when Atlas is temporarily unavailable.
  - Added readiness grace window (`DB_READY_GRACE_SECONDS`, default 300s): during warm-up, `/ready` returns 200 with `status: warming_up` instead of immediate 503 flapping.
- **Validation status**
  - Local backend probe checks on `127.0.0.1:8001` passed:
    - `/ready` => `200` with `{"ready": true, "database": "connected"}`
    - `/health` => `{"status": "ok"}`
    - `/live` => `{"alive": true}`

### Completed (Mar 19, 2026 - Stop delete button)
- **Added single-stop Delete action in Stop Details modal** (user choices: modal-only, immediate delete, single stop)
  - New red `Delete` button added to stop modal with `testID="stop-delete-button"`.
  - Delete executes immediately (no confirmation dialog).
- **Auto reindex/reorder after deletion**
  - Backend `DELETE /api/stops/{stop_id}` now reindexes remaining stops with bulk write to keep contiguous order.
  - Frontend also refreshes/reorders list and refetches stops after delete.
- **Delete during navigation supported**
  - If a stop is deleted while navigating, route data is rebuilt from current location and leg index resets safely.
  - If last stop is deleted, navigation exits cleanly.
- **Validation status**
  - Backend + frontend testing agent report: `/app/test_reports/iteration_8.json` (all checks passed).
  - Frontend automation agent confirmed button visibility, immediate delete behavior, list count decrement, and UI stability.

### Completed (Mar 19, 2026 - OR-Tools integration)
- **Added OR-Tools as a new optimization algorithm option** (user choices: add option, single vehicle, basic sequencing, time-first + distance tie-break, fallback enabled)
  - Backend now supports `algorithm: "ortools"` in `/api/optimize`.
  - Implemented OR-Tools optimizer with blended objective prioritizing travel-time estimate, then distance.
  - Added fallback to existing 2-Opt path if OR-Tools fails.
  - Added OR-Tools support inside segmented optimization helper (`optimize_segment`) and algorithm listing endpoint.
- **Dependency integration**
  - Added `ortools==9.10.4067` with protobuf-compatible versioning in backend dependencies.
- **Frontend integration**
  - Added `OR-Tools` to algorithm picker list and selected algorithm type union.
  - Added `testID="algorithm-picker-dropdown"` to algorithm selector chevron for reliable automated testing.
- **Validation status**
  - Testing agent report: `/app/test_reports/iteration_9.json` confirms OR-Tools backend integration works and fallback path is present.
  - Frontend automation agent verified dropdown testID, OR-Tools option visibility, and selection flow stability.

### Completed (Mar 19, 2026 - Deployment probe 404 fix)
- **Fixed deployment health-probe restart loop**
  - Root cause from logs: platform health checks were hitting `GET /` and receiving `404`, causing repeated restart cycles despite backend startup success.
  - Added lightweight root endpoint `GET /` that always returns 200 JSON and does not depend on MongoDB.
- **Why this resolves deployment failures**
  - Kubernetes/platform probes can now succeed immediately on `/` even during transient Atlas delays.
  - Existing `/health`, `/ready`, `/live` behavior remains intact.
- **Validation status**
  - Backend deployment-focused validation passed (deep testing): root probe returns 200, health/readiness schemas valid, repeated root requests stable.

### Completed (Mar 19, 2026 - Deployment readiness re-check)
- **Ran deployment agent + live health checks for production readiness**
  - Updated supervisor Expo command to production-safe mode: `yarn expo start --tunnel --port 3000`.
  - Re-ran deployment agent scan: status **PASS / READY FOR PRODUCTION** (no blockers remaining).
- **Readiness endpoint validation after fix**
  - `GET /` -> 200
  - `GET /health` -> 200
  - `GET /ready` -> 200
  - `GET /live` -> 200

### Completed (Mar 20, 2026 - Driving-mode waypoint address mismatch fix)
- **Fixed wrong address shown after clicking waypoint in driving mode**
  - Root cause: marker click handler could fall back to array index mapping, which drifted from displayed waypoint order.
  - Updated navigation map marker GeoJSON to include `stopId` for every waypoint (`useNavigationMapHtml.ts`).
  - Updated `MARKER_CLICKED` handling to resolve selected stop strictly by `message.stopId` (`index.tsx`).
  - Removed index-based fallback from this path to prevent ID/address mismatches.
- **Validation status**
  - Frontend automation/code validation confirms marker click now maps by waypoint ID and preserves click interaction flow.

### Completed (Mar 16, 2026)
- **Geocode response contract verified and aligned**
  - Verified `/api/geocode` live response via curl in preview environment.
  - Added compatibility fields in backend geocode response: `formatted_address`, `osm_tags`, and `admin_areas` while preserving existing fields (`place_name`, `category`, etc.).
  - Confirmed response now includes required metadata keys: `formatted_address`, `place_id`, `location_type`, `osm_tags`, `admin_areas`.
- **Geocode metadata surfaced in navigation + sidebar stop details**
  - Added `geocode_metadata` persistence on stops (manual add + import flow + stop update payload support).
  - Navigation bottom panel now renders full geocoding metadata for the active stop.
  - Sidebar stop details modal now renders full geocoding metadata with key/value rows.

### Completed (Feb 27, 2026)
- **Waypoint Reset System (RouteProgressObserver)** — Mirrors Mapbox Android Navigation SDK v3:
  - `RouteProgressObserver.onRouteProgressChanged()` monitors GPS distance to current stop
  - Arrival detection at 50m radius with 3s cooldown
  - `moveToNextStop()` rebuilds route from GPS → remaining waypoints via `fetchResetRoute()`
  - `window.resetNavigationForNextLeg()` updates stops/route/live-route GeoJSON sources + resets camera
  - Observer syncs with navigation data, undo handler, and leg index changes
- **Removed auto-advance; manual confirmation required** — Auto-arrival detection no longer advances the route. At 50m proximity the bottom panel expands ("bloons") with haptic + voice notification so driver sees stop notes and must manually tap Delivered/Skip/Failed to advance.
- **Monolith Refactoring (P0) COMPLETE** — Extracted MapContainer, NavigationPanel, and Sidebar into standalone components under `src/components/route/`. `index.tsx` reduced from 3612 to 3158 lines (-454 lines).
- **Camera snap-back bug fix** — Removed `flyTo()` from `resetNavigationForNextLeg` and `forcePanTo`; velocity loop's own interpolation now handles all camera transitions (flyTo fought with jumpTo causing snap-back)
- **Map Performance Refactor COMPLETE** — Both maps use GPU-accelerated GeoJSON vector layers (zero DOM markers)
- **Legacy Cleanup** — Removed orphaned `NavigationMap.tsx` and `StopMarker.ts`
- **Expo tunnel fix** — Fixed stale `EXPO_PACKAGER_PROXY_URL` pointing to old ngrok subdomain; removed it from `.env` so `--tunnel` mode auto-detects the correct URL. Also cleared `.expo` cache that held stale route manifest referencing deleted component files.
- **Backend Performance Refactoring** — Major backend optimization pass:
  - Shared `httpx.AsyncClient` with connection pooling (eliminates per-request TCP churn)
  - MongoDB indexes on startup (`stops.user_id+order`, `stops.id`, `geocode_cache`, `user_sessions`, `optimization_hubs`, `map_alerts`)
  - Bulk writes for reorder/optimize stop orders (N+1 → 1 DB round-trip)
  - In-memory TTL cache for `/directions` responses (30s, 200 entries, GPS-jitter-resistant key rounding)
  - Deduplicated step extraction logic (60 lines → shared `_extract_steps` helper)
  - Cache-Control headers on static endpoints (`/algorithms`, `/mapbox-token`)
  - Proper shutdown of shared HTTP client

### Previously Completed
- P0 FIX: Navigation camera follows GPS (jumpTo in velocity loop)
- Expo tunnel restored (built-in `--tunnel` mode)
- Geocoding fix (bbox, normalization, retry logic)
- Planning map GeoJSON migration with native clustering
- File import replaces stops, "New Route" clears route

## Pending Verification (by user)
- Navigation stops at destination and waits for manual confirmation (no auto-advance)
- Bottom panel expands within ~50m of stop
- Driver marker stays locked to route (no side-road jumping)
- `Overview` button zooms out to full route with padding and camera does not instantly snap back
- Live rerouting remains tethered to current GPS location
- Single active-leg polyline behavior is correct during navigation
- Screen stays awake during active navigation
- Import replaces current stops/route
- "New Route" button clears current route reliably

## Upcoming Tasks
- **P2**: Delivery proof photos
- **P2**: Customer ETA link
- **P2**: Route history & stats
- **P3**: Offline mode

## Key API Endpoints
- `GET /api/` — Health check
- `GET /api/stops` — List stops
- `POST /api/stops` — Create stop
- `DELETE /api/stops/{id}` — Delete stop
- `POST /api/stops/clear` — Clear all stops
- `POST /api/import/process` — Import and replace stops
- `GET /api/directions` — Get route directions
- `GET /api/mapbox-token` — Mapbox access token
- `GET /api/navigation` — Get navigation data
- `POST /api/optimize` — Optimize route
- `GET /api/car/next-stops` — Android Auto stop feed
- `POST /api/car/stop-action` — Android Auto stop action (delivered/skip/failed)

## Key Technical Notes
- Map rendered in WebView; GPS updates via `injectJavaScript`
- Velocity loop uses `requestAnimationFrame` for smooth camera chase
- `jumpTo` (not `easeTo`/`flyTo`) must be used in the velocity loop — async flyTo fights with per-frame jumpTo
- All map markers are GPU-rendered via GeoJSON sources (no DOM markers)
- Planning map uses native Mapbox clustering
- `forcePanTo` and `resetNavigationForNextLeg` must only snap velocity state, never call `flyTo`
