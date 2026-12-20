# Plan: a browser h5ad viewer (working name `viewer`)

Written 2026-12-20. Decisions and open questions live in `STATE.md`; this file is the roadmap.

## Goal

A static website where someone drops an `.h5ad` file and explores it at once: no account, no install, no upload.
Everything runs in the visitor's browser, so hosting costs nothing and no data reaches a server.

The second goal matters as much as the first: **practise hosting and maintaining a public tool.** Releases, CI,
dependency updates, bug reports from strangers' files, and backwards compatibility. Every milestone below ends with
something deployed.

Out of scope until users ask for it: accounts, server-side compute, editing or saving h5ad files, and loading files
too big for browser memory.

## Positioning

Vitessce, CELLxGENE and SpatialVista already exist and do more. This one aims to be the fastest way to look at a
file: drag, drop, see. It stays small and privacy-first, and it is honest about its limits (file size, supported
encodings). It specialises later (spatial, z-stacked sections, Perturb-seq) around our own research.

## Stack (start simple; add pieces only when a measured need appears)

| Part | Choice | Note |
|---|---|---|
| Language / build | TypeScript + Vite | `package-lock.json` committed; versions chosen at M0 |
| UI | React | Plain state first; add a store only if prop-drilling hurts |
| Plotting | deck.gl `ScatterplotLayer` | WebGL, handles 10^6 points |
| HDF5 reading | h5wasm in a Web Worker | Mount the dropped `File` lazily (WORKERFS) instead of copying it into memory |
| Unit tests | Vitest | Runs on the SCC login node (small) |
| Browser tests | Playwright | In GitHub Actions; may not run on SCC (system libraries): check at M0 |
| Hosting | GitHub Pages via GitHub Actions | Open decision D3 in STATE.md |

Deferred until profiling shows a need: Rust/WASM, Zarr, a state library, a service worker.

## Technical risks to settle early

1. **Memory ceiling.** wasm32 caps at about 4 GB and browsers often give less. Read lazily and never materialise
   dense `X`. Publish a supported size (target: 1 GB, about 100k cells, as the first promise) and show a clear
   message above it, not a crash.
2. **CSR vs CSC.** Colouring by a gene needs one column of `X`. CSC: one cheap slice. CSR (the common case): a full
   scan of `data`/`indices`. Options: scan once in the worker and build a CSC copy if it fits; or scan per gene with
   a cache. Measure both on a real 50k-cell file before choosing.
3. **Encoding zoo.** The anndata on-disk spec changed across versions. Handle and test:
   - `X` dense, CSR, CSC; `layers`; `raw/X`
   - `obs`/`var` dataframes: `_index` attribute, column order attribute
   - pre-0.7 layout (anndata <= 0.6): `obs`/`var`/`obsm`/`varm` as compound datasets, `raw.X`/`raw.var`, no
     `encoding-type` attributes (found in the widely used pbmc3k example, 2026-12-20)
   - categoricals: `encoding-type: categorical` (codes + categories) and the pre-0.8 `__categories` form
   - nullable integer / boolean, string arrays (fixed and variable length)
   - `obsm` arrays (`X_umap`, `X_tsne`, `X_pca`, `spatial`) and dataframes
   - compression: none, gzip, lzf. lzf may need h5wasm's plugin package: check at M1.
4. **Hosting headers.** GitHub Pages cannot set COOP/COEP headers, so avoid `SharedArrayBuffer` (threaded WASM).
   If it ever becomes necessary, that is the trigger to move to Cloudflare Pages.

## Test data

- **Synthetic fixtures (committed, < 1 MB each).** A Python script, `fixtures/make_fixtures.py`, writes tiny h5ad
  files covering every encoding in risk 3, using **several pinned anndata versions** (one venv each, in `env/`).
  Synthetic means no licence questions and no lab data in a public repo.
- **Real public files (not committed).** For manual and performance testing, for example scanpy's pbmc3k and a
  ~50k-cell CELLxGENE download. Record source URL, size, sha256 and licence in `fixtures/real.csv` before use, and
  check the licence allows the use.
- **Never lab data.** Nothing from `t-cell/dataset-acquire` or any unpublished project goes into this repo, its CI or
  the hosted demo.

## Milestones

Each one ends with a tagged release, a CHANGELOG entry and a deployed site.

**M0. Skeleton deployed (week 1)**
- Choose Node toolchain (STATE.md D1), `npm create vite` (React + TS), ESLint + Prettier, Vitest.
- GitHub repo, Actions workflow: lint, test, build, deploy to Pages on push to `main`.
- Page that says "drop an h5ad file" and prints the HDF5 group tree.
- Exit: public URL loads; CI green; `v0.0.1` tagged.

**M1. Read the file (weeks 2–3)**
- Worker-side reader: shape, `obs`/`var` columns with types, `obsm` keys, `X` encoding.
- Fixture generator + a Vitest suite that reads every fixture.
- Summary panel plus a sortable `obs` table (virtualised).
- Exit: all fixtures pass; a 1 GB real file opens without a crash on a laptop browser.

**M2. First useful view (weeks 3–4) → announce `v0.1.0`**
- Embedding scatter for any 2-column `obsm` key; colour by any `obs` column (categorical legend, continuous colour
  bar); pan, zoom, hover.
- Gene search on `var` names; colour by expression (decide CSR strategy, risk 2).
- Playwright smoke test in CI: load fixture, pick embedding, colour by gene, screenshot.
- Exit: `v0.1.0`; show it to 3–5 people outside the lab and collect their files' failures as issues.

**M3. Maintenance machinery (alongside M2, finished by week 6)**
- SemVer + `CHANGELOG.md` (Keep a Changelog); release tags trigger deploys.
- Dependabot (npm + Actions), weekly; issue templates for bug / file-won't-open / feature.
- "Copy diagnostics" button: browser, app version, file structure summary (keys, dtypes, shapes). Never values,
  never gene or cell names unless the user ticks a box.
- Version string and commit hash shown in the footer.
- Exit: a stranger can file a useful bug report without sending their data.

**M4. Selection and comparison**
- Lasso / box selection on the scatter; linked highlight in the table.
- Compare selection vs rest: mean expression and fraction expressing, top genes (computed in the worker). Label it
  clearly as descriptive, not a statistical test.

**M5. Spatial 2D**
- Plot `obsm['spatial']` in physical units, with scale bar and distance measurement.
- Optional histology image from `uns['spatial']` (Visium layout), with the coordinate scale factors.

**M6. Z-stacked sections (the 3D idea, as a mode)**
- Input: an `obs` column giving section/z, or an `obsm` with 3 columns. Registration is the user's job (Giotto,
  PASTE, etc.); the viewer shows it, it does not fix it.
- 3D point cloud, section slider, exploded view, one clipping plane.
- Show the gaps between sections as gaps; draw no interpolated tissue.

**M7. Specialise for our work**
- Perturb-seq view: per-perturbation embeddings, effect sizes against control, perturbation × cell-type grids.
- Export a session as one self-contained HTML report (fits the lab's report convention).

## SCC working notes

- The dev server needs a browser. Options in STATE.md D2. Code is the same either way; git is the sync.
- `npm install`, `vite build` and Vitest on small fixtures are light enough for the login node (SCC-B1). Time the
  first install and record it; anything in minutes goes through `qsub`.
- npm, Playwright and pip caches go under the repo's git-ignored `.cache/` (source `env/activate.sh`), never `$HOME`.
- `node_modules` is a few hundred MB: fine on `/projectnb`, but git-ignored.
