// Opens a large real file and records how long the summary and obs table take. Skipped unless LARGE_H5AD is set
// (see jobs/large_file.qsub); writes results/m1/large_open.<browser>.json when LARGE_RESULTS_DIR is set.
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
