#!/usr/bin/env python
"""Write tiny synthetic .h5ad fixtures with whichever anndata version is installed.

Next to each fixture it writes a JSON manifest of what that same anndata version reads back from the file: the
ground truth the viewer's tests compare against. Values are synthetic and seeded; no real data.

    python -I fixtures/make_fixtures.py --out fixtures/synthetic

Must run on Python 3.7 to 3.13 and anndata 0.6 to 0.14, so it sticks to old, stable APIs. A variant that this
anndata version cannot write is recorded as skipped (with the error) instead of failing the run.
"""
import argparse
import hashlib
import json
import math
import os
import platform
import sys
import traceback

import anndata
import h5py
import numpy as np
import pandas as pd
import scipy
import scipy.sparse as sp

N_OBS = 40
N_VARS = 12
SEED = 0
VARIANTS = ["csr", "dense", "csc", "gzip", "lzf", "nullable"]


# ---------------------------------------------------------------- building


def build(variant):
    rng = np.random.RandomState(SEED)  # legacy RandomState: same stream on every numpy version
    obs_names = ["cell_%03d" % i for i in range(N_OBS)]
    var_names = ["gene_%02d" % j for j in range(N_VARS)]

    counts = rng.poisson(0.6, size=(N_OBS, N_VARS)).astype(np.int32)
    X = (counts * 1.5).astype(np.float32)

    cell_type_codes = rng.randint(0, 3, size=N_OBS)
    batch_codes = rng.randint(0, 2, size=N_OBS)
    batch_codes[[3, 7]] = -1  # missing values in a categorical
    score = rng.normal(size=N_OBS)
    score[5] = np.nan
    obs = pd.DataFrame(
        {
            # 'unused' is a category with no cells; categories are not in code order
            "cell_type": pd.Categorical.from_codes(cell_type_codes, ["B cell", "NK cell", "T cell", "unused"]),
            "batch": pd.Categorical.from_codes(batch_codes, ["b1", "b2"]),
            "n_genes": (counts > 0).sum(axis=1).astype(np.int64),
            "score": score,
            "is_doublet": rng.rand(N_OBS) < 0.2,
            "note": ["note_%d" % (i % 5) for i in range(N_OBS)],
        },
        index=obs_names,
    )
    var = pd.DataFrame(
        {
            "highly_variable": rng.rand(N_VARS) < 0.5,
            "means": X.mean(axis=0).astype(np.float32),
        },
        index=var_names,
    )

    if variant == "nullable":
        ints = [i if i % 7 else None for i in range(N_OBS)]
        obs["n_counts_nullable"] = pd.array(ints, dtype="Int64")
        bools = [None if i % 9 == 0 else bool(i % 2) for i in range(N_OBS)]
        obs["flag_nullable"] = pd.array(bools, dtype="boolean")  # pandas >= 1.0

    if variant == "dense":
        Xm = X
    elif variant == "csc":
        Xm = sp.csc_matrix(X)
    else:
        Xm = sp.csr_matrix(X)

    obsm = {
        "X_umap": rng.normal(size=(N_OBS, 2)).astype(np.float32),
        "X_pca": rng.normal(size=(N_OBS, 5)),
        "spatial": rng.uniform(0, 1000, size=(N_OBS, 2)),
    }
    uns = {
        "title": "synthetic fixture",
        "cell_type_colors": np.array(["#1f77b4", "#ff7f0e", "#2ca02c", "#d62728"]),
        "params": {"n_neighbors": 15},
    }
    adata = anndata.AnnData(X=Xm, obs=obs, var=var, obsm=obsm, uns=uns)
    adata.varm["PCs"] = rng.normal(size=(N_VARS, 5))
    if variant == "nullable":
        adata.obsm["meta"] = pd.DataFrame(
            {"x": rng.normal(size=N_OBS), "label": pd.Categorical.from_codes(rng.randint(0, 2, N_OBS), ["p", "q"])},
            index=obs_names,
        )
    if variant in ("csr", "gzip", "lzf"):
        adata.layers["counts"] = sp.csr_matrix(counts)
        adata.raw = adata
    return adata


# ---------------------------------------------------------------- describing what anndata reads back


def to_json_value(v):
    if v is None:
        return None
    try:
        if v is pd.NA:
            return None
    except AttributeError:  # pandas < 1.0 has no pd.NA
        pass
    if isinstance(v, (np.bool_, bool)):
        return bool(v)
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (np.floating, float)):
        f = float(v)
        return None if math.isnan(f) else round(f, 6)
    if isinstance(v, bytes):
        return v.decode("utf-8")
    return v if isinstance(v, (int, str)) else str(v)


def column_kind(s):
    dt = s.dtype
    name = str(dt)
    if isinstance(dt, pd.CategoricalDtype):
        return "categorical"
    if name.startswith("Int") or name.startswith("UInt"):
        return "nullable-int"
    if name == "boolean":
        return "nullable-bool"
    if dt == np.bool_:
        return "bool"
    if np.issubdtype(dt, np.integer):
        return "int"
    if np.issubdtype(dt, np.floating):
        return "float"
    return "string"


def describe_frame(df):
    cols = []
    for name in df.columns:
        s = df[name]
        kind = column_kind(s)
        entry = {"name": str(name), "kind": kind, "dtype": str(s.dtype)}
        if kind == "categorical":
            entry["categories"] = [to_json_value(c) for c in s.cat.categories]
            entry["values"] = [None if pd.isnull(v) else to_json_value(v) for v in s.astype(object)]
        else:
            entry["values"] = [to_json_value(v) for v in s.astype(object)]
        cols.append(entry)
    return cols


def describe_matrix(m):
    if sp.issparse(m):
        fmt = m.getformat()
        dense = m.toarray()
        info = {"type": fmt, "dtype": str(m.dtype), "nnz": int(m.nnz)}
    else:
        dense = np.asarray(m)
        info = {"type": "dense", "dtype": str(dense.dtype), "nnz": int(np.count_nonzero(dense))}
    info["shape"] = [int(x) for x in dense.shape]
    info["row_sums"] = [round(float(x), 4) for x in dense.sum(axis=1)]
    info["col_sums"] = [round(float(x), 4) for x in dense.sum(axis=0)]
    return info


def describe(adata):
    obsm = []
    for key in adata.obsm.keys():
        v = adata.obsm[key]
        if isinstance(v, pd.DataFrame):
            obsm.append({"key": key, "kind": "dataframe", "columns": [str(c) for c in v.columns]})
        else:
            a = np.asarray(v)
            obsm.append({"key": key, "kind": "array", "shape": [int(x) for x in a.shape], "dtype": str(a.dtype)})
    umap = np.asarray(adata.obsm["X_umap"]) if "X_umap" in adata.obsm.keys() else None
    return {
        # embedding coordinates, so the viewer's embedding reader can be checked value by value
        "obsm_X_umap": None if umap is None else [[round(float(a), 5), round(float(b), 5)] for a, b in umap[:, :2]],
        "n_obs": int(adata.n_obs),
        "n_vars": int(adata.n_vars),
        "obs_names": [str(x) for x in adata.obs_names],
        "var_names": [str(x) for x in adata.var_names],
        "X": describe_matrix(adata.X),
        "obs": describe_frame(adata.obs),
        "var": describe_frame(adata.var),
        "obsm": obsm,
        "varm": sorted(str(k) for k in adata.varm.keys()),
        # anndata >= 0.14 lists X itself as layers[None]; only named layers are stored under /layers
        "layers": sorted(str(k) for k in adata.layers.keys() if k is not None),
        "raw": None if adata.raw is None else {"n_vars": int(adata.raw.n_vars)},
        "uns_keys": sorted(str(k) for k in adata.uns.keys()),
    }


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# ---------------------------------------------------------------- main


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)

    av = anndata.__version__
    versions = {
        "anndata": av,
        "python": platform.python_version(),
        "numpy": np.__version__,
        "pandas": pd.__version__,
        "scipy": scipy.__version__,
        "h5py": h5py.__version__,
        "hdf5": h5py.version.hdf5_version,
    }
    print("versions:", json.dumps(versions), flush=True)
    index = {"generator": "fixtures/make_fixtures.py", "seed": SEED, "versions": versions, "files": [], "skipped": []}

    for variant in VARIANTS:
        stem = "ad%s_%s" % (av, variant)
        path = os.path.join(args.out, stem + ".h5ad")
        try:
            adata = build(variant)
            compression = variant if variant in ("gzip", "lzf") else None
            adata.write_h5ad(path, compression=compression) if compression else adata.write_h5ad(path)
            back = anndata.read_h5ad(path)
            manifest = {"file": stem + ".h5ad", "variant": variant, "compression": compression, "versions": versions}
            manifest.update(describe(back))
            with open(os.path.join(args.out, stem + ".json"), "w") as f:
                json.dump(manifest, f, indent=1, sort_keys=True)
                f.write("\n")
            size = os.path.getsize(path)
            index["files"].append({"file": stem + ".h5ad", "variant": variant, "bytes": size, "sha256": sha256(path)})
            print("wrote %s (%d bytes)" % (path, size), flush=True)
        except Exception as e:  # record and continue: not every version supports every variant
            if os.path.exists(path):
                os.remove(path)
            msg = "%s: %s" % (type(e).__name__, str(e).splitlines()[0] if str(e) else "")
            index["skipped"].append({"variant": variant, "error": msg})
            print("skipped %s: %s" % (stem, msg), flush=True)
            traceback.print_exc(limit=2)

    with open(os.path.join(args.out, "index-anndata-%s.json" % av), "w") as f:
        json.dump(index, f, indent=1, sort_keys=True)
        f.write("\n")
    print("done: %d written, %d skipped" % (len(index["files"]), len(index["skipped"])), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
