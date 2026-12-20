// Open a tiny synthetic h5ad through the file input and check that the worker prints its HDF5 tree.
import { expect, test } from '@playwright/test'
import { writeTinyH5ad } from '../tests/tinyFile.ts'

test('opens an h5ad file and shows its group tree', async ({ page }, testInfo) => {
  const file = testInfo.outputPath('tiny.h5ad')
  await writeTinyH5ad(file)

  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))

  await page.goto('/')
  await expect(page.getByText('Drop an h5ad file here')).toBeVisible()
  await page.locator('input[type=file]').setInputFiles(file)

  const tree = page.getByRole('list', { name: 'HDF5 structure' })
  await expect(tree).toBeVisible()
  await expect(tree.getByText('csr_matrix')).toBeVisible()
  await expect(tree.getByText('X_umap')).toBeAttached()
  await expect(page.getByRole('heading', { level: 2 })).toContainText('tiny.h5ad')

  // Privacy: every request stays on the page's own origin (no file contents or names go anywhere else).
  const origin = new URL(page.url()).origin
  expect(
    requests.filter((u) => !u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')),
  ).toEqual([])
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
