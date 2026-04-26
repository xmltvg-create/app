# PathPilot OSRM service for Fly.io
#
# Two-stage build:
#   • build stage downloads the OSM extract for Queensland and runs the
#     three OSRM preprocessing steps (extract → partition → customize)
#     using the MLD pipeline so the resulting data is fast at query time.
#   • runtime stage copies only the preprocessed `.osrm.*` files onto a
#     slim image and starts `osrm-routed` on port 5000.
#
# Build is slow the first time (~10-20 min for QLD on a Fly builder) but
# happens entirely on Fly's machines, not your laptop. After the first
# build the resulting image is cached, so redeploys take seconds.
#
# To use a smaller extract (faster build, less RAM): replace the
# OSM_REGION argument when building, e.g.
#   flyctl deploy --build-arg OSM_REGION=australia/queensland \
#                 --build-arg OSM_FILE=queensland-latest.osm.pbf
# Geofabrik index: https://download.geofabrik.de/

# ── Build stage ──────────────────────────────────────────────────────────
FROM osrm/osrm-backend:v5.27.1 AS builder

ARG OSM_REGION=australia/queensland
ARG OSM_FILE=queensland-latest.osm.pbf

WORKDIR /data

# `wget` already lives in the osrm/osrm-backend image (apt-based debian).
# Use `--tries=3` so a flaky Fly builder doesn't kill the whole build on a
# single network blip.
RUN wget --tries=3 --timeout=120 \
    "https://download.geofabrik.de/${OSM_REGION}-latest.osm.pbf" \
    -O "${OSM_FILE}"

# OSRM MLD pipeline. Produces queensland-latest.osrm.* files used at
# query time. The car profile is included in the osrm-backend image.
RUN osrm-extract -p /opt/car.lua "${OSM_FILE}"
RUN osrm-partition "${OSM_FILE%.osm.pbf}.osrm"
RUN osrm-customize  "${OSM_FILE%.osm.pbf}.osrm"

# ── Runtime stage ────────────────────────────────────────────────────────
FROM osrm/osrm-backend:v5.27.1

ARG OSM_FILE=queensland-latest.osm.pbf
ENV OSRM_DATA=/data/${OSM_FILE%.osm.pbf}.osrm

WORKDIR /data
COPY --from=builder /data/${OSM_FILE%.osm.pbf}.osrm* /data/

# `--max-table-size=500` mirrors the sandbox config so PathPilot's 200+
# stop matrix calls succeed in a single OSRM Table query.
EXPOSE 5000
CMD ["sh", "-c", "osrm-routed --algorithm=MLD --port=5000 --max-table-size=500 --max-matching-size=200 ${OSRM_DATA}"]
