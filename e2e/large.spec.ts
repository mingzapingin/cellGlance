// Opens a large real file and records how long the plot, summary, obs table and gene colouring take. Skipped unless
// LARGE_H5AD is set (see jobs/large_file.qsub); writes large_open.<browser>.json and large_gene.<browser>.json to
// LARGE_RESULTS_DIR when it is set.
import { mkdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { expect, test } from '@playwright/test'

const LARGE = process.env.LARGE_H5AD
const RESULTS_DIR = process.env.LARGE_RESULTS_DIR

test.skip(!LARGE, 'set LARGE_H5AD to a large .h5ad file to run')

test('opens a large file: summary and obs table', async ({ page, browserName, browser }) => {
  test.setTimeout(600_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))

  await page.goto('/')
  const t0 = Date.now()
  await page.locator('input[type=file]').setInputFiles(LARGE!)
  await page.getByRole('tab', { name: 'summary' }).click({ timeout: 300_000 })
  const summary = page.getByRole('region', { name: 'Summary' })
  await expect(summary).toBeVisible({ timeout: 300_000 })
  const summaryMs = Date.now() - t0
  const headline = (await summary.locator('.headline').textContent()) ?? ''

  const t1 = Date.now()
  await page.getByRole('tab', { name: 'obs' }).click()
  const table = page.getByRole('table', { name: 'obs' })
  await expect(table).toBeVisible({ timeout: 300_000 })
  const obsMs = Date.now() - t1

  // sort by the index once, to check sorting stays usable at this size
  const t2 = Date.now()
  await table.getByRole('columnheader', { name: 'index' }).getByRole('button').click()
  await expect(table.getByRole('columnheader', { name: 'index' })).toHaveAttribute('aria-sort', 'ascending')
  const sortMs = Date.now() - t2
  const unreadable = await page.getByText('could not be read').count()

  const result = {
    command: 'LARGE_H5AD=... npx playwright test e2e/large.spec.ts (jobs/large_file.qsub)',
    git_commit: process.env.GIT_COMMIT ?? null,
    input: { file: basename(LARGE!), sha256: process.env.LARGE_SHA256 ?? null },
    browser: `${browserName} ${browser.version()}`,
    headline: headline.replace(/\s+/g, ' ').trim(),
    summary_ms: summaryMs,
    obs_table_ms: obsMs,
    sort_index_ms: sortMs,
    unreadable_columns: unreadable,
    page_errors: errors,
  }
  console.log('RESULT ' + JSON.stringify(result))
  if (RESULTS_DIR) {
    mkdirSync(RESULTS_DIR, { recursive: true })
    writeFileSync(join(RESULTS_DIR, `large_open.${browserName}.json`), JSON.stringify(result, null, 1) + '\n')
  }
  expect(errors).toEqual([])
  expect(unreadable).toBe(0)
})

/** Milliseconds the app reports for the last gene read ("Read in 812 ms" / "Read in 6.3 s"). */
function reportedMs(text: string | null): number | null {
  const m = /Read in ([\d.]+) (ms|s)/.exec(text ?? '')
  return m ? Math.round(Number(m[1]) * (m[2] === 's' ? 1000 : 1)) : null
}

test('colours a large file: embedding, a categorical column, genes before and after the copy', async ({
  page,
  browserName,
  browser,
}) => {
  test.setTimeout(900_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')

  const t0 = Date.now()
  await page.locator('input[type=file]').setInputFiles(LARGE!)
  await expect(page.getByRole('tab', { name: 'embedding' })).toBeVisible({ timeout: 300_000 })
  const webgl = (await page.evaluate("!!document.createElement('canvas').getContext('webgl2')")) as boolean
  let plotLabel: string | null = null
  let embeddingMs: number | null = null
  if (webgl) {
    const plot = page.getByRole('img', { name: /scatter plot of/ })
    await expect(plot.locator('canvas')).toBeAttached({ timeout: 300_000 })
    plotLabel = await plot.getAttribute('aria-label')
    embeddingMs = Date.now() - t0
  } else {
    await expect(page.getByRole('alert')).toContainText('WebGL 2')
  }

  // first categorical column offered
  const t1 = Date.now()
  const colourBy = page.getByLabel('Colour by obs column')
  await expect(colourBy.locator('option').nth(1)).toBeAttached({ timeout: 300_000 })
  const column = await colourBy.locator('option').nth(1).getAttribute('value')
  await colourBy.selectOption(column!)
  await expect(page.getByLabel('Legend').or(page.getByLabel('Colour scale'))).toBeVisible({
    timeout: 120_000,
  })
  const obsColourMs = Date.now() - t1

  // first gene: read from the file (a full scan for CSR), while the copy starts in the background
  const search = page.getByLabel('Search a gene')
  const suggestions = page.getByRole('listbox', { name: 'Matching genes' }).getByRole('option')
  const status = page.getByRole('status').filter({ hasText: 'from ' })
  const t2 = Date.now()
  await search.fill('ENSG')
  await suggestions.first().click({ timeout: 300_000 })
  await expect(status).toContainText('Read in', { timeout: 300_000 })
  const firstGeneMs = Date.now() - t2
  const firstGeneReported = reportedMs(await status.textContent())

  // wait for the copy, unless the app reports it is not needed or skipped
  const t3 = Date.now()
  const ready = status.getByText(/Fast gene access ready|would need|failed/)
  const copyText = await ready
    .textContent({ timeout: 600_000 })
    .catch(() => status.textContent() as Promise<string | null>)
  const copyMs = /ready/.test(copyText ?? '') ? Date.now() - t2 : null
  const copyWaitMs = Date.now() - t3

  // second gene, from the copy if it was built
  await search.fill('ENSG')
  await suggestions.nth(1).click()
  await expect(status).toContainText('Read in', { timeout: 300_000 })
  const secondGeneReported = reportedMs(await status.textContent())

  const result = {
    command: 'LARGE_H5AD=... npx playwright test e2e/large.spec.ts (jobs/large_file.qsub)',
    git_commit: process.env.GIT_COMMIT ?? null,
    input: { file: basename(LARGE!), sha256: process.env.LARGE_SHA256 ?? null },
    browser: `${browserName} ${browser.version()}`,
    webgl2: webgl,
    plot: plotLabel,
    embedding_ms: embeddingMs,
    obs_colour_column: column,
    obs_colour_ms: obsColourMs,
    first_gene_ms: firstGeneMs,
    first_gene_reported_ms: firstGeneReported,
    copy_status: (copyText ?? '').replace(/\s+/g, ' ').trim(),
    copy_ready_ms_from_first_gene: copyMs,
    copy_wait_after_first_gene_ms: copyWaitMs,
    second_gene_reported_ms: secondGeneReported,
    page_errors: errors,
  }
  console.log('RESULT ' + JSON.stringify(result))
  if (RESULTS_DIR) {
    mkdirSync(RESULTS_DIR, { recursive: true })
    writeFileSync(join(RESULTS_DIR, `large_gene.${browserName}.json`), JSON.stringify(result, null, 1) + '\n')
  }
  expect(errors).toEqual([])
})
