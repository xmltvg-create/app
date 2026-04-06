"""
Route Diagnostic: Matrix API vs Directions API Distance Discrepancy Finder

Compares what the solver THINKS the distances are (Matrix API)
against actual driving distances (Directions API) for every consecutive
stop pair in the optimized route. Flags large underestimates that could
cause the solver to produce visually inefficient routes.
"""
import asyncio
import os
import httpx
import json
from motor.motor_asyncio import AsyncIOMotorClient
from haversine import haversine, Unit

MAPBOX_TOKEN = os.environ.get("MAPBOX_TOKEN", "")
MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "test_database")


async def get_ordered_stops():
    client = AsyncIOMotorClient(MONGO_URL)
    db = client[DB_NAME]
    stops = await db.stops.find(
        {"user_id": "dev-user-123", "completed": {"$ne": True}},
        {"_id": 0, "order": 1, "address": 1, "latitude": 1, "longitude": 1, "id": 1},
    ).sort("order", 1).to_list(500)
    client.close()
    return stops


async def directions_leg_distances(stops, token):
    """Get actual driving distance for each consecutive pair via Directions API.
    Batches into chunks of 25 waypoints (Mapbox limit)."""
    CHUNK = 25
    leg_distances = []

    async with httpx.AsyncClient(timeout=30) as client:
        i = 0
        while i < len(stops) - 1:
            end = min(i + CHUNK, len(stops))
            chunk = stops[i:end]
            coords = ";".join(f"{s['longitude']},{s['latitude']}" for s in chunk)
            url = f"https://api.mapbox.com/directions/v5/mapbox/driving/{coords}"
            params = {"access_token": token, "overview": "false"}
            resp = await client.get(url, params=params)
            data = resp.json()
            if data.get("code") == "Ok" and data.get("routes"):
                legs = data["routes"][0]["legs"]
                for leg in legs:
                    leg_distances.append(leg["distance"])  # meters
            else:
                # Fill with None for failed chunks
                for _ in range(len(chunk) - 1):
                    leg_distances.append(None)
            # Overlap by 1 so legs are continuous
            i = end - 1

    return leg_distances


async def matrix_pair_distances(stops, token):
    """Get Matrix API distances for consecutive pairs.
    Batches into chunks of 25."""
    CHUNK = 25
    pair_distances = []

    async with httpx.AsyncClient(timeout=30) as client:
        i = 0
        while i < len(stops) - 1:
            end = min(i + CHUNK, len(stops))
            chunk = stops[i:end]
            coords = ";".join(f"{s['longitude']},{s['latitude']}" for s in chunk)
            url = f"https://api.mapbox.com/directions-matrix/v1/mapbox/driving/{coords}"
            params = {"access_token": token, "annotations": "distance"}
            resp = await client.get(url, params=params)
            data = resp.json()
            if data.get("code") == "Ok" and data.get("distances"):
                dists = data["distances"]
                for j in range(len(chunk) - 1):
                    pair_distances.append(dists[j][j + 1])  # meters
            else:
                for _ in range(len(chunk) - 1):
                    pair_distances.append(None)
            i = end - 1

    return pair_distances


async def main():
    stops = await get_ordered_stops()
    print(f"Loaded {len(stops)} uncompleted stops in route order\n")

    if not MAPBOX_TOKEN:
        print("ERROR: MAPBOX_TOKEN not set")
        return

    print("Fetching Directions API distances (actual driving)...")
    dir_dists = await directions_leg_distances(stops, MAPBOX_TOKEN)

    print("Fetching Matrix API distances (solver input)...")
    mat_dists = await matrix_pair_distances(stops, MAPBOX_TOKEN)

    print(f"\nGot {len(dir_dists)} direction legs, {len(mat_dists)} matrix pairs\n")

    # Analyze discrepancies
    results = []
    total_dir = 0
    total_mat = 0
    total_haversine = 0

    for i in range(min(len(dir_dists), len(mat_dists))):
        d = dir_dists[i]
        m = mat_dists[i]
        if d is None or m is None:
            continue

        s1 = stops[i]
        s2 = stops[i + 1]
        hav = haversine(
            (s1["latitude"], s1["longitude"]),
            (s2["latitude"], s2["longitude"]),
            unit=Unit.METERS,
        )

        total_dir += d
        total_mat += m
        total_haversine += hav

        if m > 0:
            ratio = d / m
            error_m = d - m
        else:
            ratio = 0
            error_m = d

        results.append({
            "leg": i,
            "from_order": s1.get("order"),
            "to_order": s2.get("order"),
            "from_addr": s1.get("address", "")[:45],
            "to_addr": s2.get("address", "")[:45],
            "directions_m": round(d),
            "matrix_m": round(m),
            "haversine_m": round(hav),
            "error_m": round(error_m),
            "ratio": round(ratio, 2),
            "road_detour_factor": round(d / hav, 2) if hav > 10 else 0,
        })

    # Sort by absolute error (largest underestimates first)
    results.sort(key=lambda r: r["error_m"], reverse=True)

    # Print top 20 discrepancies
    print("=" * 120)
    print("TOP 20 MATRIX API UNDERESTIMATES (Directions distance > Matrix distance)")
    print("=" * 120)
    print(f"{'Leg':>4} {'From→To':>10} {'Directions':>12} {'Matrix':>10} {'Error':>8} {'Ratio':>7} {'Detour':>8}  From Address")
    print("-" * 120)

    shown = 0
    for r in results:
        if r["error_m"] <= 0:
            continue
        if shown >= 20:
            break
        print(
            f"{r['leg']:4d} "
            f"{r['from_order']:>3d}→{r['to_order']:<3d}  "
            f"{r['directions_m']:>10d}m "
            f"{r['matrix_m']:>8d}m "
            f"{r['error_m']:>+7d}m "
            f"{r['ratio']:>6.2f}x "
            f"{r['road_detour_factor']:>6.1f}x  "
            f"{r['from_addr']}"
        )
        shown += 1

    # Summary stats
    underestimates = [r for r in results if r["error_m"] > 50]
    overestimates = [r for r in results if r["error_m"] < -50]
    accurate = [r for r in results if abs(r["error_m"]) <= 50]

    print()
    print("=" * 80)
    print("SUMMARY")
    print("=" * 80)
    print(f"Total legs analyzed:       {len(results)}")
    print(f"Total Directions distance: {total_dir/1000:.2f} km")
    print(f"Total Matrix distance:     {total_mat/1000:.2f} km")
    print(f"Total Haversine distance:  {total_haversine/1000:.2f} km")
    print(f"Overall Matrix error:      {(total_dir-total_mat)/1000:.2f} km ({(total_dir-total_mat)/total_dir*100:.1f}%)")
    print()
    print(f"Underestimates (>50m):     {len(underestimates)} legs")
    print(f"Overestimates (>50m):      {len(overestimates)} legs")
    print(f"Accurate (±50m):           {len(accurate)} legs")

    if underestimates:
        total_under = sum(r["error_m"] for r in underestimates)
        avg_under = total_under / len(underestimates)
        max_under = max(r["error_m"] for r in underestimates)
        print(f"Total underestimate gap:   {total_under/1000:.2f} km")
        print(f"Average underestimate:     {avg_under:.0f}m")
        print(f"Max single underestimate:  {max_under}m")

    # Identify "cul-de-sac pattern" legs: high road detour factor AND large error
    print()
    print("=" * 80)
    print("CUL-DE-SAC / CIRCUIT PATTERNS (detour factor > 3x AND error > 100m)")
    print("=" * 80)
    cds = [r for r in results if r["road_detour_factor"] > 3.0 and r["error_m"] > 100]
    cds.sort(key=lambda r: r["error_m"], reverse=True)
    if cds:
        for r in cds:
            print(
                f"  Stop {r['from_order']}→{r['to_order']}: "
                f"Matrix={r['matrix_m']}m, Actual={r['directions_m']}m, "
                f"Error={r['error_m']:+d}m, Detour={r['road_detour_factor']}x haversine  "
                f"({r['from_addr']})"
            )
    else:
        print("  None found.")

    # Save full results to JSON
    output = {
        "summary": {
            "total_legs": len(results),
            "total_directions_km": round(total_dir / 1000, 2),
            "total_matrix_km": round(total_mat / 1000, 2),
            "total_haversine_km": round(total_haversine / 1000, 2),
            "overall_error_km": round((total_dir - total_mat) / 1000, 2),
            "overall_error_pct": round((total_dir - total_mat) / total_dir * 100, 1),
            "underestimate_count": len(underestimates),
            "overestimate_count": len(overestimates),
            "accurate_count": len(accurate),
        },
        "top_discrepancies": results[:30],
        "culdesac_patterns": cds,
    }
    with open("/app/test_reports/route_discrepancy_report.json", "w") as f:
        json.dump(output, f, indent=2)
    print(f"\nFull report saved to /app/test_reports/route_discrepancy_report.json")


if __name__ == "__main__":
    asyncio.run(main())
