// Browser smoke tests: open files through the file input and check summary, tables and structure.
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { writeTinyH5ad } from '../tests/tinyFile.ts'

const FIXTURES = fileURLToPath(new URL('../fixtures/synthetic/', import.meta.url))

/** Record every request, to check nothing leaves the page's own origin. */
function watchRequests(page: Page): string[] {
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  return requests
}

function expectSameOrigin(page: Page, requests: string[]) {
  const origin = new URL(page.url()).origin
  const foreign = requests.filter(
    (u) => !u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:'),
  )
  expect(foreign).toEqual([])
}

test('opens an h5ad file: summary, obs table and HDF5 structure', async ({ page }, testInfo) => {
  const file = testInfo.outputPath('tiny.h5ad')
  await writeTinyH5ad(file)
  const requests = watchRequests(page)

  await page.goto('/')
  await expect(page.getByText('Drop an h5ad file here')).toBeVisible()
  await page.locator('input[type=file]').setInputFiles(file)

  await expect(page.getByRole('heading', { level: 2 })).toContainText('tiny.h5ad')
  await page.getByRole('tab', { name: 'summary' }).click()
  const summary = page.getByRole('region', { name: 'Summary' })
  await expect(summary).toContainText('3 cells × 2 genes')
  await expect(summary).toContainText('CSR')

  await page.getByRole('tab', { name: 'obs' }).click()
  await expect(page.getByRole('table', { name: 'obs' }).getByText('c2')).toBeVisible()

  await page.getByRole('tab', { name: 'HDF5 structure' }).click()
  const tree = page.getByRole('list', { name: 'HDF5 structure' })
  await expect(tree.getByText('csr_matrix')).toBeVisible()
  await expect(tree.getByText('X_umap')).toBeAttached()

  expectSameOrigin(page, requests)
})

test('reads an LZF-compressed file from the latest anndata (plugin loads in the browser)', async ({
  page,
}) => {
  const requests = watchRequests(page)
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(FIXTURES + 'ad0.14.0_lzf.h5ad')
  await page.getByRole('tab', { name: 'summary' }).click()
  const summary = page.getByRole('region', { name: 'Summary' })
  await expect(summary).toContainText('40 cells × 12 genes')
  await expect(summary).toContainText('lzf')

  await page.getByRole('tab', { name: 'obs' }).click()
  const table = page.getByRole('table', { name: 'obs' })
  await expect(table.getByText('cell_000')).toBeVisible()
  await expect(table.getByRole('columnheader', { name: 'cell_type' })).toBeVisible()
  await expect(page.getByText('could not be read')).toHaveCount(0)
  expectSameOrigin(page, requests)
})

test('reads the legacy pre-0.7 layout and sorts a column', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(FIXTURES + 'ad0.6.22.post1_csr.h5ad')
  await page.getByRole('tab', { name: 'summary' }).click()
  await expect(page.getByRole('region', { name: 'Summary' })).toContainText('anndata < 0.7')

  await page.getByRole('tab', { name: 'obs' }).click()
  const table = page.getByRole('table', { name: 'obs' })
  const header = table.getByRole('columnheader', { name: 'index' })
  await header.getByRole('button').click() // ascending
  await header.getByRole('button').click() // descending
  await expect(header).toHaveAttribute('aria-sort', 'descending')
  await expect(table.getByRole('row').nth(1)).toContainText('cell_039')
})

test('shows an error for a file that is not HDF5', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles({
    name: 'not-hdf5.h5ad',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('this is not an HDF5 file'),
  })
  await expect(page.getByRole('alert')).toContainText('Could not read the file')
})
