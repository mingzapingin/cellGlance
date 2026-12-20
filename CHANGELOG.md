# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.0.1] - 2026-12-20

First deployed version (M0 skeleton): https://mingzapingin.github.io/cellGlance/

### Added

- Drop zone and file picker for `.h5ad` files.
- Web Worker that mounts the chosen file lazily (h5wasm, WORKERFS) and lists its HDF5 structure: groups, datasets,
  shapes, dtypes, attribute names and anndata `encoding-type`.
- Clear error message for files that are not HDF5.
- CI: lint, unit tests and build on every push and pull request; deploy to GitHub Pages from `main`.

[Unreleased]: https://github.com/mingzapingin/cellGlance/compare/v0.0.1...HEAD
[0.0.1]: https://github.com/mingzapingin/cellGlance/releases/tag/v0.0.1
