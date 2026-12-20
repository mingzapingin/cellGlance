# viewer (cellGlance): browser h5ad viewer

A static website that opens `.h5ad` files entirely in the browser. Roadmap: `PLAN.md`. Where things stand,
decisions and open questions: `STATE.md` (read it first, update it after every step).

## Project rules
- **No lab data, ever.** Nothing from `t-cell/dataset-acquire` or any unpublished project goes into this repo, its
  fixtures, CI or the hosted demo. Tests use synthetic fixtures; real public files are recorded in
  `fixtures/real.csv` (URL, size, sha256, licence) and are not committed.
- **Privacy is a feature.** The app never sends file contents, file names, gene or cell names anywhere. No analytics
  that could. Diagnostics shared by users contain structure only (keys, dtypes, shapes).
- **Every milestone ends deployed:** tag, CHANGELOG entry, green CI, public site updated.
- Add a dependency only with a stated reason (in the commit message). Prefer fewer toolchains.
- SemVer. Breaking changes to supported file encodings are a major-version event.
- Commit after each step with explicit paths (SCC-F1). Never push unless the researcher asks; once a GitHub remote
  exists, pushing to `main` deploys, so treat a push as a release.

## SCC
The lab's SCC rules are in `/projectnb/siggers/kimhun/shared/scc-controls/RULES.md` (rule IDs SCC-*), loaded
globally. This repo adds only:
- Start sessions in: `/projectnb/siggers/kimhun/viewer` (SCC-A1).
- MCP (SCC-A3): row pending in `scc-controls/mcp/repos.yaml` (STATE.md D6; recommended Paperclip no, literature
  allowed).
- Before any npm, npx or pip command: `source env/activate.sh` (keeps caches in the repo's `.cache/`, not `$HOME`).
- Light enough for the login node (SCC-B1): `npm install`, `npm run build`, Vitest on fixtures. Time the first run of
  each and record it in STATE.md. Playwright and any test over real files larger than ~100 MB run in CI or through
  `qsub` (`jobs/`, from `scc-controls/templates/job.qsub`; logs in git-ignored `logs/`; job ids in STATE.md).
- New SCC incident: write it up with `scc-controls/incidents/TEMPLATE.md` and put it in `scc-controls/proposals/`.
