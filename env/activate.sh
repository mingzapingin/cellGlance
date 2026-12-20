# Source before npm, npx or pip commands on SCC:  source env/activate.sh
# Keeps every cache inside this repo's git-ignored .cache/ instead of $HOME (SCC-E2).
_VIEWER_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export npm_config_cache="$_VIEWER_ROOT/.cache/npm"
export PLAYWRIGHT_BROWSERS_PATH="$_VIEWER_ROOT/.cache/ms-playwright"
export PIP_CACHE_DIR="$_VIEWER_ROOT/.cache/pip"
export CONDA_PKGS_DIRS="$_VIEWER_ROOT/.cache/conda-pkgs"
export XDG_CACHE_HOME="$_VIEWER_ROOT/.cache/xdg"
export XDG_CONFIG_HOME="$_VIEWER_ROOT/.cache/xdg-config"
export MPLCONFIGDIR="$_VIEWER_ROOT/.cache/matplotlib"
export NUMBA_CACHE_DIR="$_VIEWER_ROOT/.cache/numba"
mkdir -p "$npm_config_cache" "$PIP_CACHE_DIR" "$XDG_CACHE_HOME" "$XDG_CONFIG_HOME"
# Node toolchain: see STATE.md D1. Once decided, activate it here (conda env in .conda/ or module load).
echo "viewer env: caches -> $_VIEWER_ROOT/.cache"
