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
# Node toolchain (STATE.md D1, 2026-12-20): project-local conda env in .conda/ with Node 26 LTS.
# Recreate with:  env/make_node_env.sh
if [ -x "$_VIEWER_ROOT/.conda/bin/node" ]; then
  export PATH="$_VIEWER_ROOT/.conda/bin:$PATH"
else
  echo "viewer env: no Node in .conda/ — run env/make_node_env.sh" >&2
fi
echo "viewer env: caches -> $_VIEWER_ROOT/.cache; node $(command -v node >/dev/null && node --version)"
