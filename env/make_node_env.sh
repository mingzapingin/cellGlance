#!/usr/bin/env bash
# Create the project-local Node toolchain in .conda/ (STATE.md D1). Light enough for the login node.
# Node version must match .nvmrc (used by CI's actions/setup-node).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NODE_VERSION="$(cat "$ROOT/.nvmrc")"
export CONDA_PKGS_DIRS="$ROOT/.cache/conda-pkgs"
export CONDARC=/dev/null
/share/pkg.8/miniconda/25.3.1/install/bin/conda create -y -p "$ROOT/.conda" \
  --override-channels -c conda-forge "nodejs=$NODE_VERSION"
"$ROOT/.conda/bin/node" --version
