#!/bin/bash
# Ensure EAS build deps are installed. The ARM64 container ships without
# `qemu-user-static`, but `eas update` needs it to run the x86_64 `hermesc`
# binary when compiling the JS bundle to bytecode. Without this, every OTA
# push fails with an ELF architecture error until we reinstall manually.
#
# We install qemu-user-static if missing and then patch the hermesc shim
# so the binary becomes runnable on aarch64.
#
# Idempotent — running it when everything is already in place is a no-op.
set -e

if ! command -v qemu-x86_64-static >/dev/null 2>&1; then
    echo "[ensure_eas_deps] installing qemu-user-static…"
    apt-get install -y qemu-user-static > /dev/null 2>&1
fi

HERMESC_DIR=/app/frontend/node_modules/react-native/sdks/hermesc/linux64-bin
if [ -x "$HERMESC_DIR/hermesc" ]; then
    # Check if the hermesc binary is already wrapped — the shim starts with
    # '#!/bin/sh', while the raw ELF binary starts with '\x7fELF'.
    if ! head -c 4 "$HERMESC_DIR/hermesc" | grep -q '#!'; then
        echo "[ensure_eas_deps] wrapping hermesc with qemu shim…"
        node /app/frontend/scripts/patch-hermesc-arm64.js > /dev/null 2>&1 || true
    fi
fi

echo "[ensure_eas_deps] OK"
