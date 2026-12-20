# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-12-20

M2, "first useful view". Tested on files written by anndata 0.6 to 0.14 and on a 1 GB, 115,548-cell file.

### Added

- Embedding tab, shown first when the file has a 2-D embedding in obsm (UMAP, t-SNE, spatial, PCA…): a WebGL
  scatter plot (deck.gl) that pans, zooms and names the cell under the pointer.
- Colour by any obs column: categories get the colours stored in the file (`uns/<column>_colors`) when present,
  otherwise scanpy's 20-colour palette in the same order scanpy uses, so plots match scanpy's; beyond 20
  categories the smaller ones are grey. The legend lists the largest categories first; click an entry to highlight
  that category. Numeric columns get a colour bar.
- Colour by a gene: search by var name or gene symbol (e.g. `feature_name`), values from X, raw or any layer.
  Zero values are grey and high values are drawn on top.
- Fast gene switching on large files stored cell by cell (CSR): after the first gene, the app builds a
  gene-by-gene copy in the background when it fits in memory, with progress shown.
- "Copy diagnostics" button: puts the file's structure (keys, dtypes, shapes; no values, names or file name) on the
  clipboard for bug reports.
- Issue templates on GitHub, and the build's commit in the footer.
- A clear message when the browser has WebGL 2 turned off (the plot needs it; the other tabs do not).

### Changed

- File sizes use decimal units (MB = 1,000,000 bytes); the old labels said MB for 1,048,576 bytes.

## [0.0.2] - 2026-12-20

M1, "read the file". Tested on files written by anndata 0.6 to 0.14 and on a 1 GB, 115,548-cell file.

### Added

- Summary panel: cells × genes, which anndata version wrote the file, X / raw / layers (encoding, dtype, sparsity,
  compression), obsm / varm embeddings, obs and var columns with their types, obsp / varp and uns keys.
- `obs` and `var` tables: virtualised (only visible rows are drawn), sortable by any column, missing values shown
  as "—".
- Reads files written by anndata 0.6 (legacy layout) through 0.14: categoricals in all three on-disk forms,
  nullable integers / booleans / strings, string arrays, dense / CSR / CSC matrices.
- LZF-compressed files (via h5wasm-plugins, served from this site).
- A warning for files above 1 GB, the size this version is tested with.

### Fixed

- Boolean columns were shown with dtype "unknown" in the HDF5 structure view.
- A file using compression the app cannot decode now gives a clear message instead of crashing the reader.

### Changed

- The HDF5 tree moved to its own "HDF5 structure" tab.

## [0.0.1] - 2026-12-20

First deployed version (M0 skeleton): https://mingzapingin.github.io/cellGlance/

### Added

- Drop zone and file picker for `.h5ad` files.
- Web Worker that mounts the chosen file lazily (h5wasm, WORKERFS) and lists its HDF5 structure: groups, datasets,
  shapes, dtypes, attribute names and anndata `encoding-type`.
- Clear error message for files that are not HDF5.
- CI: lint, unit tests and build on every push and pull request; deploy to GitHub Pages from `main`.

[Unreleased]: https://github.com/mingzapingin/cellGlance/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/mingzapingin/cellGlance/compare/v0.0.2...v0.1.0
[0.0.2]: https://github.com/mingzapingin/cellGlance/compare/v0.0.1...v0.0.2
[0.0.1]: https://github.com/mingzapingin/cellGlance/releases/tag/v0.0.1
