#!/bin/bash
# Production boot script — ensures all runtime dependencies are present
# Run this on container start: bash /app/boot.sh

set -e

echo "[boot] Installing OSRM runtime dependencies..."
apt-get update -qq
apt-get install -y --no-install-recommends \
  libboost-program-options1.74.0 \
  libboost-filesystem1.74.0 \
  libboost-iostreams1.74.0 \
  libboost-thread1.74.0 \
  libboost-regex1.74.0 \
  libtbb12 \
  > /dev/null 2>&1

echo "[boot] Verifying OSRM binary..."
if [ ! -f /app/osrm-backend/build/osrm-routed ]; then
  echo "[boot] ERROR: OSRM binary not found at /app/osrm-backend/build/osrm-routed"
  exit 1
fi

echo "[boot] Verifying LKH-3 binary..."
if [ ! -f /usr/local/bin/LKH ]; then
  echo "[boot] WARNING: LKH-3 binary not found at /usr/local/bin/LKH — LKH post-processing will be disabled"
fi

echo "[boot] Verifying OSRM data..."
if [ ! -f /app/queensland.osrm.ebg ]; then
  echo "[boot] ERROR: OSRM processed data not found at /app/queensland.osrm.*"
  echo "[boot] Run: osrm-extract, osrm-partition, osrm-customize on queensland.osm.pbf"
  exit 1
fi

echo "[boot] Starting OSRM via supervisor..."
supervisorctl reread > /dev/null 2>&1
supervisorctl update > /dev/null 2>&1
supervisorctl start osrm 2>/dev/null || supervisorctl restart osrm

# Wait for OSRM to be ready
for i in $(seq 1 10); do
  if curl -s http://localhost:5000/table/v1/driving/153.1,-26.75 > /dev/null 2>&1; then
    echo "[boot] OSRM is ready on port 5000"
    break
  fi
  sleep 1
done

echo "[boot] Done. All production services initialized."
