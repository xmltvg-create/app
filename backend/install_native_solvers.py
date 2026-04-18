"""
install_native_solvers.py — Runtime installer for LKH + Java-17 in the prod container.

Why this exists:
  The Emergent production Docker image doesn't ship the LKH binary or a Java
  runtime. Since we can't modify the Dockerfile, we install these at server
  startup in a background thread so the FastAPI health check isn't blocked.

  Two solvers benefit:
    • LKH-3     (C binary compiled from source, ~1.8 MB, ~20s compile)
    • Timefold  (JVM-based — needs openjdk-17-jre-headless, ~60 MB apt install)

  When each install succeeds, the caller-supplied callbacks flip the module
  flags `LKH_AVAILABLE` / `TIMEFOLD_AVAILABLE` in server.py, and the next
  /api/benchmark call includes those solvers.

Design notes:
  - Idempotent: each installer short-circuits if already present
  - Silent failure: if any step fails (no network, apt lock, gcc missing),
    we log and degrade gracefully — benchmark just skips the affected solver
  - Java: apt-get download depends on container having outbound HTTP to
    Debian mirrors; it works in Emergent's cloud image
"""

import importlib
import logging
import os
import subprocess
import threading
import urllib.request

logger = logging.getLogger(__name__)

# --- LKH ---------------------------------------------------------------------
LKH_BIN_PATH = "/usr/local/bin/LKH"
LKH_VERSION = "3.0.11"
LKH_SOURCE_URL = f"http://webhotel4.ruc.dk/~keld/research/LKH-3/LKH-{LKH_VERSION}.tgz"
LKH_WORK_DIR = "/tmp/lkh-install"

# --- Java 17 -----------------------------------------------------------------
# Debian-bookworm on arm64 ships openjdk-17 at this path
JAVA_HOME_CANDIDATES = [
    "/usr/lib/jvm/java-17-openjdk-arm64",
    "/usr/lib/jvm/java-17-openjdk-amd64",
    "/usr/lib/jvm/default-java",
]


def _run(cmd: list[str], cwd: str | None = None, timeout: int = 120) -> None:
    subprocess.run(
        cmd, cwd=cwd, timeout=timeout, check=True,
        stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
    )


# =============================================================================
# LKH
# =============================================================================
def _lkh_is_installed() -> bool:
    return os.path.isfile(LKH_BIN_PATH) and os.access(LKH_BIN_PATH, os.X_OK)


def _install_lkh_sync() -> bool:
    if _lkh_is_installed():
        logger.info("[lkh-installer] already present at %s — skipping", LKH_BIN_PATH)
        return True

    for tool in ("gcc", "make"):
        if subprocess.call(["which", tool], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) != 0:
            logger.warning("[lkh-installer] %s not available — cannot compile LKH", tool)
            return False

    os.makedirs(LKH_WORK_DIR, exist_ok=True)
    tarball = os.path.join(LKH_WORK_DIR, f"LKH-{LKH_VERSION}.tgz")
    src_dir = os.path.join(LKH_WORK_DIR, f"LKH-{LKH_VERSION}")

    try:
        logger.info("[lkh-installer] downloading LKH %s source...", LKH_VERSION)
        urllib.request.urlretrieve(LKH_SOURCE_URL, tarball)
        logger.info("[lkh-installer] extracting...")
        _run(["tar", "xzf", tarball, "-C", LKH_WORK_DIR], timeout=30)
        logger.info("[lkh-installer] compiling with `make` (~20s)...")
        _run(["make"], cwd=src_dir, timeout=180)

        compiled = os.path.join(src_dir, "LKH")
        if not os.path.isfile(compiled):
            logger.warning("[lkh-installer] compile finished but %s missing", compiled)
            return False
        _run(["install", "-m", "755", compiled, LKH_BIN_PATH], timeout=10)
        logger.info("[lkh-installer] OK — LKH installed at %s", LKH_BIN_PATH)
        return True
    except subprocess.TimeoutExpired as e:
        logger.warning("[lkh-installer] step timed out: %s", e)
        return False
    except subprocess.CalledProcessError as e:
        stderr = (e.stderr or b"").decode("utf-8", errors="replace")[:500]
        logger.warning("[lkh-installer] command failed (%s): %s", e.cmd, stderr)
        return False
    except Exception as e:
        logger.warning("[lkh-installer] unexpected failure: %s", e)
        return False


# =============================================================================
# Java 17 + Timefold
# =============================================================================
def _detect_java_home() -> str | None:
    for candidate in JAVA_HOME_CANDIDATES:
        if os.path.isfile(os.path.join(candidate, "bin", "java")):
            return candidate
    return None


def _install_java_sync() -> str | None:
    """Install openjdk-17-jre-headless via apt and return the JAVA_HOME path."""
    detected = _detect_java_home()
    if detected:
        logger.info("[jdk-installer] Java already present at %s — skipping", detected)
        return detected

    if subprocess.call(["which", "apt-get"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) != 0:
        logger.warning("[jdk-installer] apt-get not available — cannot install JDK")
        return None

    try:
        logger.info("[jdk-installer] running apt-get install openjdk-17-jre-headless (~60s)...")
        env = {**os.environ, "DEBIAN_FRONTEND": "noninteractive"}
        # Separate update + install so we surface the real error
        subprocess.run(
            ["apt-get", "install", "-y", "--no-install-recommends", "openjdk-17-jre-headless"],
            timeout=300, check=True,
            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, env=env,
        )
        detected = _detect_java_home()
        if detected:
            logger.info("[jdk-installer] OK — JAVA_HOME=%s", detected)
            return detected
        logger.warning("[jdk-installer] apt-get succeeded but JAVA_HOME not detectable")
        return None
    except subprocess.TimeoutExpired:
        logger.warning("[jdk-installer] apt-get timed out after 5 min")
        return None
    except subprocess.CalledProcessError as e:
        stderr = (e.stderr or b"").decode("utf-8", errors="replace")[:500]
        logger.warning("[jdk-installer] apt-get failed: %s", stderr)
        return None
    except Exception as e:
        logger.warning("[jdk-installer] unexpected failure: %s", e)
        return None


def _load_timefold_sync() -> bool:
    """Install Java if needed, then import timefold_solver. Returns True on success."""
    java_home = _install_java_sync()
    if not java_home:
        return False
    os.environ["JAVA_HOME"] = java_home
    try:
        # Force fresh import so JPype picks up the new JAVA_HOME
        import timefold_solver  # noqa: F401
        importlib.reload(timefold_solver)
        logger.info("[timefold-installer] OK — timefold_solver importable with JDK %s", java_home)
        return True
    except Exception as e:
        logger.warning("[timefold-installer] timefold_solver import failed after JDK install: %s", e)
        return False


# =============================================================================
# Public API — background thread launchers
# =============================================================================
def ensure_lkh_installed_background(on_complete=None) -> None:
    if _lkh_is_installed():
        if on_complete:
            on_complete(True)
        return

    def _worker():
        ok = _install_lkh_sync()
        if on_complete:
            try:
                on_complete(ok)
            except Exception as e:
                logger.warning("[lkh-installer] on_complete callback failed: %s", e)

    threading.Thread(target=_worker, name="lkh-installer", daemon=True).start()


def ensure_timefold_installed_background(on_complete=None) -> None:
    def _worker():
        ok = _load_timefold_sync()
        if on_complete:
            try:
                on_complete(ok)
            except Exception as e:
                logger.warning("[timefold-installer] on_complete callback failed: %s", e)

    threading.Thread(target=_worker, name="timefold-installer", daemon=True).start()
