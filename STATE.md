# State

## Current step
**M0 done 2026-12-20: `v0.0.1` released.** Site live at https://mingzapingin.github.io/cellGlance/ (page, CSS and
worker served, HTTP 200). Pushes by the researcher. CI runs, all green:
- 50655211219 (push `main`, dd3bdd9): check, e2e, deploy success (first deploy).
- 50655562596 (push `main`, bd7a7b1 "Release 0.0.1"): success (redeploy).
- 50655754167 (push tag `v0.0.1`, bd7a7b1): check, e2e success; deploy skipped (tags do not deploy, by design).

**M1 (read the file) done 2026-12-20: `v0.0.2` released** (researcher pushed `main` and tag 6c17766; CI runs
50659768694 (main, deploy) and 50659770998 (tag) green; live site serves version 0.0.2 and the LZF plugin). Scope A1 B1 C1 D1 (Decisions, 2026-12-20). **M2 (first useful view) in progress** from 2026-12-20, scope A1 B1 C1 D1 E1 (Decisions). Ends as `v0.1.0`.

M2 progress (2026-12-20):
- Done: worker reads embeddings and single genes (dense column, CSC slice, CSR scan through the int32 view), LRU of
  32 genes, background gene-by-gene copy of CSR matrices within a memory budget (15% of `navigator.deviceMemory`,
  else 1 GiB; int32 rows + float32 values) with progress. Embedding tab (deck.gl, lazy chunk 213 kB gzip; first
  page 87 kB gzip) opens by default when obsm has a 2-D array: colour by obs column (legend, file colours from
  `uns/<col>_colors`, click to highlight) or gene (search over var index + symbol columns; colour bar; zeros grey;
  high values on top); values from X / raw / layers; hover tooltip; `spatial` drawn with y flipped.
- Done (D1, M3 essentials): Copy diagnostics (structure only; unit test checks no cell/gene/category names or file
  name leak), commit hash in footer, issue templates, Dependabot (weekly, npm + actions). Byte sizes now SI units;
  the 1 GB warning threshold stays at 1024^3 bytes so the tested 1.0 GB file sits below it.
- Palette (changed at the checkpoint, see Decisions): categories use scanpy's `default_20` in category order, as
  scanpy assigns it; > 20 categories: the 20 largest keep colours, the rest grey "other". The 20 hex values were
  checked against scanpy 1.10.x `plotting/palettes.py` applied to matplotlib's `_tab20_data` (2026-12-20: match).
  Not colour-blind safe as a set (the dataviz validator passes 3 slots at once for scatter); mitigations: file
  colours win, legend click highlights one category, hover names it, the obs table is the table view. Legend
  lists categories by cell count, largest first. Numbers: blue ramp from the dataviz reference palette.
- Unit tests: 237 pass, 10 skipped (CSC copy on non-CSR files), ~1.2 s. Gene reads checked against manifest column
  sums for all 28 fixtures; copy equals direct reads; X_umap coordinates checked (manifests regenerated, job 9340182).
- 1 GB file, gene colouring (job 9340280, `results/m2/large_gene.{chromium,firefox}.json`; Chromium / Firefox):
  X_umap of 115,548 cells drawn 8.1 / 1.4 s after choosing the file (Firefox drew nothing: no WebGL, see Jobs);
  colour by `Sample` 2.3 / 1.2 s; **first gene 21.3 / 21.0 s** (CSR scan in the browser, vs 6.3 s in Node in
  M1); fast gene access (0.91 GB copy) ready 77 / 73 s after the first gene was asked for; **second gene 1 / 0 ms**
  from the copy. Open timings unchanged (results/m2/large_open.*.json).
- Open question for the checkpoint: the first gene on a big CSR file takes ~21 s in the browser (3x Node). Options
  for later: read the scan in parallel workers, fold the first gene into the copy's first pass, or tell users the
  first gene is slow (the status line already says "full scan").
- Researcher's laptop check (2026-12-20, Mac, Chrome 154, local preview of 2c6a9ed over SSH tunnel), 1 GB file:
  "works as intended"; Copy diagnostics output pasted back holds structure only (no gene, cell or category names,
  no file name). Exit criterion met. **Released as `v0.1.0`** (tag local; researcher pushes `main` and the tag).
- 2026-12-20 13:35: at the v0.1.0 checkpoint. Lint clean, 238 unit tests pass, 16/16 browser tests (job
  9340395), build OK, CHANGELOG under [Unreleased]. Waiting for the researcher's laptop check, then version bump,
  tag `v0.1.0`, researcher pushes. Open at the checkpoint: announcement (whether/how), first-gene speed (above).

M1 progress (2026-12-20):
- Done: reader `src/anndata/read.ts` (layouts < 0.7, 0.7, >= 0.8); 28 synthetic fixtures from anndata 0.6.22.post1,
  0.7.8, 0.8.0, 0.10.9, 0.14.0 with read-back manifests (`fixtures/make_fixtures.py`); 126 unit tests pass
  (fixtures + real files + table helpers); summary panel, sortable virtualised obs/var tables; LZF via
  h5wasm-plugins; clean error for unsupported filters; boolean dtype fix. Browser tests 8/8 on SCC (job 9340094).
- Fixture variants not writable by old versions (recorded as skipped in `fixtures/synthetic/index-*.json`):
  0.6 and 0.7 cannot write the nullable variant.
- Generator note: anndata 0.14 lists X as `layers[None]`; manifests skip it.
- 1 GB check (decision D1), file cxg_heart_endothelial (1.0 GB, 115,548 cells x 32,383 genes, CSR, int64
  indices, gzip in 4,598-value chunks): opens in Chromium and Firefox on SCC (job 9340099,
  `results/m1/large_open.*.json`): summary 0.9 / 1.0 s, obs table 1.4 / 1.7 s, index sort 0.1 / 0.2 s, no
  unreadable columns, no page errors.
- CSR single-gene read (input to M2 risk 2; job 9340122, `results/m1/csr_gene_scan.json`, Node + h5wasm, not a
  browser): full scan of 113,949,222 non-zeros takes a median 6.3 s per gene when int64 indices are read through an
  Int32Array view, 41.4 s when each BigInt is converted to a number (the slow path the first script used). A full
  CSC copy would need 1.37 GB. Conclusion for M2: per-gene scans are too slow to feel interactive at this size, so
  M2 must choose between a one-time CSC build (memory), a background pass that caches gene columns, or both; and any
  int64 reads must use the int32 view, never per-element BigInt conversion.
- Researcher's laptop check (2026-12-20, Mac, local preview over SSH tunnel): the 1 GB file opened and the summary
  showed 115,548 cells x 32,383 genes; in the researcher's words it "runs like instantly". Exit criterion met.
- Small UI note for later: file sizes use 1024-based units labelled "MB" (the 1,000,994,896-byte file shows as
  954.6 MB); consider MiB labels or 1000-based units. (Fixed in M2: SI units.)

M0 contents (commit a2feaff and after):
- Node toolchain: Node 26.15.1 LTS in `.conda/` (D1 option 1). `env/make_node_env.sh` recreates it; `.nvmrc` pins
  the same version for CI. `source env/activate.sh` puts it on PATH.
- Vite 8 + React 19 + TypeScript app (create-vite 9.4.1, react-ts). Page: drop or pick a file → Web Worker mounts it
  with h5wasm WORKERFS → HDF5 tree (groups, datasets, shape, dtype, attribute names, anndata `encoding-type`).
- Unit tests (Vitest, `src/h5/tree.test.ts`) on a tiny synthetic file written by h5wasm's Node build
  (`tests/tinyFile.ts`). Browser smoke tests (Playwright, `e2e/smoke.spec.ts`): open file, tree shown, no
  cross-origin requests; non-HDF5 file gives an error.
- CI workflow `.github/workflows/ci.yml`: lint, unit tests, build, Playwright (chromium + firefox); deploy `dist/` to
  GitHub Pages on push to `main`. Release tags run check + e2e only.
- README (privacy, dev commands, h5wasm/NIST acknowledgement), CHANGELOG (0.0.1), MIT LICENSE.

Login-node timings (first runs, 2026-12-20, scc1): conda env create < 1 min; `npm install` 4.8 s wall (28
packages, then +h5wasm 1.1 s, +vitest/prettier 2.3 s; node_modules 69 MB); `npm test` 2.2 s wall; `npm run build`
1.3 s wall. All light (SCC-B1).

Playwright on SCC: works through `qsub` (jobs 9339421, 9339429). Playwright warns AlmaLinux 8 is unsupported and
uses its Ubuntu 24.04 builds; Chromium runs as is, Firefox needs the conda env's newer libstdc++ (the job sets it).
Browsers live in `.cache/ms-playwright` (~600 MB, git-ignored).

Real public files (git-ignored, recorded in `fixtures/real.csv`; walker run on both in Node, 2026-12-20):
- `pbmc3k` (24.7 MB): **legacy pre-0.7 layout** (obs/var/obsm as compound datasets, `raw.X`, no `encoding-type`).
  Not in PLAN.md risk 3's list: add it there and support it in M1. Licence of the underlying 10x data not yet
  confirmed (not_reviewed): local manual testing only, never a committed fixture or the hosted demo.
- `cxg_ad_sfg_microglia` (9.2 MB, CC BY 4.0): modern layout; tree lists fine (114 objects).
- Bug for M1: boolean columns (HDF5 enum, e.g. `obs/is_primary_data`) show dtype "unknown" in the tree;
  `formatDtype` should read the enum metadata.

Build size: main JS 221 kB (69 kB gzip); worker 4.8 MB (h5wasm embeds its wasm as one JS file). Revisit at M1 if
first load feels slow (lazy-load the worker on first drop).

## Repo and release workflow
- Remote `origin` = git@github.com:mingzapingin/cellGlance.git (SSH from SCC authenticates as mingzapingin).
  GitHub Pages source: GitHub Actions.
- **The researcher does every push** (decision 2026-12-20); the agent stages, commits and tags only.
- Release = CHANGELOG section + annotated tag `vX.Y.Z` on `main`; researcher pushes `main` (deploys) and the tag.

## Decisions
- 2026-12-20: Build the general drag-and-drop h5ad viewer first; the 3D serial-section viewer becomes a later mode
  (M6), not a separate project. Goal includes practising hosting and maintenance. (Researcher, in the t-cell
  session.)
- 2026-12-20: Test data is synthetic fixtures plus public files with recorded licences; never lab data.
- 2026-12-20 (D1, recommended option taken per "don't stop to ask what a rule answers"; reversible): Node 26.15.1
  LTS in a project-local conda env. Checked: Vite 8.4.4 needs Node `^20.19 || >=22.12`, Vitest 5.1.2 needs
  `^22.12 || ^24 || >=26`; SCC's newest module is 20.12.2, too old.
- 2026-12-20: Linter is oxlint (the create-vite 9 template default) instead of ESLint as PLAN.md said: one tool
  fewer, same role. Prettier kept for formatting (Markdown excluded: docs are hand-wrapped).
- 2026-12-20: Playwright added at M0 rather than M2, to test the worker/WORKERFS path in real browsers and to
  answer the plan's "does Playwright run on SCC" check.
- 2026-12-20 (D4, researcher): code licence MIT. `LICENSE` added (copyright line "Kimhun", from git user.name).
- 2026-12-20 (D5, researcher): name **cellGlance** (repo `mingzapingin/cellGlance`, npm package `cellglance`, free
  on npm 2026-12-20; replaces the interim `h5ad-viewer`). Site URL https://mingzapingin.github.io/cellGlance/.
  The local folder stays `/projectnb/siggers/kimhun/viewer` (SCC-A1 start path unchanged).
- 2026-12-20 (researcher): run the app locally first (done: both sample files open in the researcher's browser via
  SSH tunnel), then the researcher creates the GitHub repo. Agent stages, commits and sets the remote; **the
  researcher does every push** (push to `main` = deploy).
- 2026-12-20 (D3, researcher): hosting on GitHub Pages via GitHub Actions. Move to Cloudflare Pages only if
  threaded WASM (COOP/COEP headers) or PR preview URLs become necessary.
- 2026-12-20 (researcher, explicit one-time exception to "never rewrite history", before anything was pushed): the
  8 unpushed commits were rewritten so author and committer use the GitHub noreply address
  (`81660117+mingzapingin@users.noreply.github.com`) instead of the personal email; contents unchanged (same tree).
  Repo-local `git config user.email` is set to the noreply address for future commits. Commit ids changed (M0
  skeleton is now a2feaff; job logs 9339421/9339429 show the old id 20d8961).
- 2026-12-20 (researcher: "go with your recommendations"), M1 scope:
  - A1: full M1 as planned (reader, fixtures, summary panel, sortable virtualised `obs` table, 1 GB check), plus
    the pre-0.7 layout, the boolean-dtype fix and a first CSR single-gene read measurement (input to M2 risk 2).
  - B1: fixtures from anndata 0.6.22.post1 (pre-0.7 layout), 0.7.8, 0.8.0, 0.10.9 and 0.14.0 (latest on PyPI
    2026-12-20), one env each under `env/`.
  - C1: `obs` table virtualised with @tanstack/react-virtual.
  - D1: ~1 GB CELLxGENE Discover file (CC BY 4.0), recorded in `fixtures/real.csv`; Playwright job on SCC plus one
    manual check by the researcher on a laptop browser.
- 2026-12-20 (researcher: "go with your recommendations"), M2 scope:
  - A1: gene colouring is hybrid: immediate per-gene read (int32 view for int64 indices) with an LRU cache, plus a
    background pass that builds a gene-by-gene (CSC) copy when it fits a memory budget, with progress shown.
  - B1: expression from X by default, with a menu for raw/X and layers.
  - C1: deck.gl for plotting (also what M5 images and M6 3D need).
  - D1: M3 essentials before announcing v0.1.0: Copy-diagnostics button (structure only), issue templates,
    version + commit in footer, Dependabot (npm + Actions, weekly).
  - E1: keep the name cellGlance (closes D5).
  - Defaults taken without asking: palette from `uns['<col>_colors']` when present, else a standard categorical
    palette; viridis for numbers; scrollable legend beyond ~30 categories; fix the "MB" unit label.
- Open (researcher, at the v0.1.0 checkpoint): announce v0.1.0 to 3-5 people outside the lab (PLAN.md), post more
  widely, or not yet. Not required for the release; it is how the "maintain a public tool" goal gets exercised.
- 2026-12-20: Vite `base: './'` (relative asset paths) so the build works under any Pages sub-path, whatever the
  repo is called.

- **M2 checkpoint decisions (2026-12-20, researcher: "it works", no picks given, so the recommendations):**
  (1) first gene on large CSR files (~21 s) ships as is; speeding it up is a later milestone (parallel scan in
  workers, or folding the first gene into the copy's first pass). (2) Categorical colours: first recorded as 8 slots + grey
  "other"; the researcher then asked what that meant and chose **scanpy style, up to 20 colours**, with the
  legend sorted largest first (2026-12-20). The earlier 8-slot choice should have been asked, not defaulted.
  (3) No public announcement at v0.1.0: share with the lab and a few users first; revisit at M3 with feedback.

## Open decisions (recommendation first)
- **D2. Where the dev server runs.**
  1. Laptop clone for interactive work, SCC for agent sessions; GitHub as the sync point (recommended: a web app
     wants a local browser)
  2. SCC dev server viewed through an OnDemand desktop session
- **D6. MCP row (SCC-A3).** This repo needs a row in `scc-controls/mcp/repos.yaml`, written by the scc-controls
  owner. Recommended: `paperclip: "no", literature: allowed` (a software project; web docs are enough).

## Jobs
- 9340182 (2026-12-20 13:05, `jobs/make_fixtures.qsub`): regenerate manifests with X_umap coordinates; 81 s wall,
  exit 0.
- 9340203 (13:13, `jobs/playwright.qsub`): 8 passed, 6 plot tests failed on a test bug (origin computed before
  navigation, so the page's own URL counted as foreign). Fixed.
- 9340224 (13:17, same): **14/14 passed (chromium + firefox)**, 21 s wall. Screenshots reviewed: legend highlight
  and gene colour bar render; ramp start moved off the zero grey afterwards.
- 9340217 (13:15, `jobs/large_file.qsub` STAGES=browser, commit 608fc80): open tests passed (results/m2/
  large_open.*.json); gene test timed out on a test bug (its locator matched a <select> option). Fixed.
- 9340280 (13:23, same, after the fix, commit 83331d1): scc-pi1, exit 1. Chromium: all passed. Firefox: timings
  written but the test failed on a page error: headless Firefox on a GPU-less node refuses WebGL 2, and the plot
  stayed blank with no message. Fixed (message shown; tests enable Firefox's software WebGL).
- 9340389 (13:28, `jobs/playwright.qsub`): Firefox plot tests failed: `webgl.force-enabled` does not give
  headless Firefox WebGL 2 on SCC nodes; the new message showed correctly. Tests now branch on WebGL 2.
- 9340395 (13:32, same): **16/16 passed (chromium + firefox)**, 19 s wall, exit 0.
- 9340899 (14:00, same, after the scanpy palette change): 16/16 passed, exit 0. Local tag `v0.1.0` (never pushed)
  moved from 8a3ec87 to the commit after this one.
- 9340060 (2026-12-20 12:26, `jobs/make_fixtures.qsub`): built 5 envs and fixtures, scc-pi1, ~5 min, exit 0.
  conda create 24-59 s and pip 22-37 s per env.
- 9340087 (12:34, same, after the layers[None] manifest fix): envs reused, ~1.5 min, exit 0. 28 fixtures, 1.8 MB.
- 9340094 (12:37, `jobs/playwright.qsub`): new smoke tests, 8/8 passed (chromium + firefox), exit 0.
- 9340096 (12:37, `jobs/fetch_real.qsub`): downloaded cxg_heart_endothelial (1,000,994,896 bytes) in ~26 s;
  sha256 recorded in fixtures/real.csv. exit 0.
- 9340099 (12:39, `jobs/large_file.qsub`, commit 708a3e7): scc-wg2. Browser stage passed (results above). CSR
  stage ran 6 BigInt-conversion scans (~35 s each, 217 s, 1.1 GB peak) then crashed writing results (read dataset
  filters after closing the file; fixed). exit 1.
- 9340122 (12:45, same job with STAGES=csr, commit f7f641a): scc-pi2, 132 s wall, 1.06 GB peak, exit 0.
- 9339421 (2026-12-20 10:08, `jobs/playwright.qsub`): install Playwright browsers into `.cache/` and run the smoke
  tests on a compute node. Ran 10:09:14 on scc-pi1, 44 s wall, exit 1. Chromium: 2/2 passed. Firefox: failed to
  launch, `/lib64/libstdc++.so.6: GLIBCXX_3.4.26 not found` (AlmaLinux 8 system lib stops at 3.4.25).
- 9339429 (2026-12-20 10:11, same job, with `.conda/lib` on `LD_LIBRARY_PATH` for the test step): ran 10:12:13 on
  scc-pi4, exit 0. **4/4 passed (chromium + firefox), 19 s wall.**
