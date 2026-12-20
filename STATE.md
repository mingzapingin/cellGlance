# State

## Current step
M0 not started. Repo created 2026-12-20 with plan and project files only (no app code, nothing installed).
Next: answer D1–D3 below, then do M0 from `PLAN.md`.

## Decisions
- 2026-12-20: Build the general drag-and-drop h5ad viewer first; the 3D serial-section viewer becomes a later mode
  (M6), not a separate project. Goal includes practising hosting and maintenance. (Researcher, in the t-cell
  session.)
- 2026-12-20: Test data is synthetic fixtures plus public files with recorded licences; never lab data.

## Open decisions (recommendation first)
- **D1. Node toolchain on SCC.** The newest SCC module is `nodejs/20.12.2`, which is likely below what current Vite
  needs (check Vite's stated minimum at M0).
  1. Project-local conda env with Node 22 LTS in `.conda/` (recommended: matches lab env rules, no `$HOME` use)
  2. `module load nodejs/20.12.2` and pin an older Vite that supports it
  3. Develop on the laptop only; SCC copy just for agent sessions
- **D2. Where the dev server runs.**
  1. Laptop clone for interactive work, SCC for agent sessions; GitHub as the sync point (recommended: a web app
     wants a local browser)
  2. SCC dev server viewed through an OnDemand desktop session
- **D3. Hosting.**
  1. GitHub Pages + GitHub Actions (recommended: one account, simplest)
  2. Cloudflare Pages (PR preview URLs and custom headers; more setup)
- **D4. Licence for the code.** 1. MIT (recommended: permissive, usual for viewers) 2. BSD-3-Clause 3. GPL-3.0.
  No LICENSE file until decided.
- **D5. Name.** `viewer` is a placeholder; pick a name before M2 (`v0.1.0` announcement). Check that it is free on
  GitHub and npm.
- **D6. MCP row (SCC-A3).** This repo needs a row in `scc-controls/mcp/repos.yaml`, written by the scc-controls
  owner. Recommended: `paperclip: "no", literature: allowed` (a software project; web docs are enough).

## Jobs
None.
