// Embedding tab: opens by default when the file has a 2-D embedding; colour by a categorical column (legend with
// the file's colours) and by a gene (colour bar). Screenshots are attached to the report for a visual check.
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const FIXTURES = fileURLToPath(new URL('../fixtures/synthetic/', import.meta.url))

for (const file of ['ad0.14.0_csr.h5ad', 'ad0.6.22.post1_csr.h5ad', 'ad0.10.9_csc.h5ad']) {
  test(`embedding: colour by cell_type and by a gene (${file})`, async ({ page }, testInfo) => {
    const requests: string[] = []
    page.on('request', (r) => requests.push(r.url()))
    await page.goto('/')
    await page.locator('input[type=file]').setInputFiles(FIXTURES + file)

    await expect(page.getByRole('tab', { name: 'embedding' })).toHaveAttribute('aria-selected', 'true')
    const plot = page.getByRole('img', { name: /X_umap scatter plot of 40 cells/ })
    await expect(plot).toBeVisible()
    await expect(plot.locator('canvas')).toBeAttached()

    await page.getByLabel('Colour by obs column').selectOption('cell_type')
    const legend = page.getByLabel('Legend')
    await expect(legend.getByRole('button', { name: /T cell/ })).toBeVisible()
    await expect(legend).toContainText('Colours from the file')
    await legend.getByRole('button', { name: /B cell/ }).click()
    await expect(legend.getByRole('button', { name: /B cell/ })).toHaveAttribute('aria-pressed', 'true')
    await testInfo.attach('cell_type', {
      body: await page.screenshot({ path: testInfo.outputPath('cell_type.png') }),
      contentType: 'image/png',
    })

    await page.getByLabel('Search a gene').fill('gene_0')
    await page.getByRole('option', { name: 'gene_03' }).click()
    await expect(page.getByLabel('Colour scale')).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'gene_03' })).toContainText(/Read in/)
    await testInfo.attach('gene_03', {
      body: await page.screenshot({ path: testInfo.outputPath('gene_03.png') }),
      contentType: 'image/png',
    })

    await page.getByRole('combobox', { name: 'Embedding' }).selectOption('spatial')
    await expect(page.getByRole('img', { name: /spatial scatter plot/ })).toBeVisible()
    // nothing leaves the page's own origin (deck.gl included: no CDN workers or fonts)
    const origin = new URL(page.url()).origin
    expect(requests.filter((u) => !u.startsWith(origin) && !/^(data|blob):/.test(u))).toEqual([])
  })
}
