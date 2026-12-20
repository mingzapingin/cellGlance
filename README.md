# cellGlance

Open an `.h5ad` file in your browser and explore it: embeddings, metadata, gene expression. Nothing is uploaded;
the file never leaves your computer.

Site: https://mingzapingin.github.io/cellGlance/ (from v0.0.1). Code: https://github.com/mingzapingin/cellGlance

Status: M2. It opens a file and plots its embedding (UMAP, t-SNE, spatial…) coloured by any `obs` column or by a
gene from X, raw or a layer. It also shows a summary (shape, matrices, embeddings, columns), sortable `obs` and
`var` tables, and the raw HDF5 structure. The plot needs WebGL 2. Files written by anndata 0.6 to 0.14 are supported, up to about 1 GB. See `PLAN.md` for the roadmap, `STATE.md` for progress and `CHANGELOG.md` for releases.

## Privacy

The file is read inside your browser by a Web Worker, which reads only the parts it needs from disk. No file
contents, file names, gene names or cell names are sent anywhere, and the site has no analytics.

## Development

Requires Node `>=22.12` (the version used in CI is in `.nvmrc`).

```bash
npm ci
npm run dev      # dev server
npm test         # unit tests (Vitest)
npm run lint     # oxlint + prettier --check
npm run build    # production build into dist/
npm run e2e      # browser smoke tests (Playwright; run `npx playwright install` first)
```

On the BU SCC: `source env/activate.sh` first (Node from the project's `.conda/` env, caches inside the repo), and
run `npm run e2e` through `jobs/playwright.qsub`, not on a login node.

## Test files

`fixtures/synthetic/` holds tiny synthetic files written by five anndata versions (0.6.22.post1 to 0.14.0), each
with a JSON manifest of what that anndata version reads back. Regenerate them on SCC with
`qsub jobs/make_fixtures.qsub` (one Python env per version, pinned in `env/fixtures/`). Real public files used for
manual and size testing are listed with checksums and licences in `fixtures/real.csv` and are not committed.

## Acknowledgements

HDF5 reading uses [h5wasm](https://github.com/usnistgov/h5wasm), developed at the National Institute of Standards
and Technology (NIST). Category colours are [scanpy](https://github.com/scverse/scanpy)'s `default_20` palette
(BSD-3-Clause), itself derived from matplotlib's tab20, so plots match scanpy's.

## Licence

MIT, see `LICENSE`.
