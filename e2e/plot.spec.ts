// Embedding tab: opens by default when the file has a 2-D embedding; colour by a categorical column (legend with
// the file's colours) and by a gene (colour bar). Screenshots are attached to the report for a visual check.
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const FIXTURES = fileURLToPath(new URL('../fixtures/synthetic/', import.meta.url))

for (const file of ['ad0.14.0_csr.h5ad', 'ad0.6.22.post1_csr.h5ad', 'ad0.10.9_csc.h5ad']) {
  test(`embedding: colour by cell_type and by a gene (${file})`, async ({ page }, testInfo) => {
    const requests: string[] = []
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => requests.push(r.url()))
    await page.goto('/')
    await page.locator('input[type=file]').setInputFiles(FIXTURES + file)

    await expect(page.getByRole('tab', { name: 'embedding' })).toHaveAttribute('aria-selected', 'true')
    // headless Firefox on a GPU-less machine has no WebGL 2: then the plot must say so, and the rest still works
    const webgl = await page.evaluate("!!document.createElement('canvas').getContext('webgl2')")
    testInfo.annotations.push({ type: 'webgl2', description: String(webgl) })
    if (webgl) {
      const plot = page.getByRole('img', { name: /X_umap scatter plot of 40 cells/ })
      await expect(plot).toBeVisible()
      await expect(plot.locator('canvas')).toBeAttached()
    } else {
      await expect(page.getByRole('alert')).toContainText('WebGL 2')
    }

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
    if (webgl) await expect(page.getByRole('img', { name: /spatial scatter plot/ })).toBeVisible()
    expect(errors).toEqual([])
    // nothing leaves the page's own origin (deck.gl included: no CDN workers or fonts)
    const origin = new URL(page.url()).origin
    expect(requests.filter((u) => !u.startsWith(origin) && !/^(data|blob):/.test(u))).toEqual([])
  })
}

test('without WebGL 2 the plot says so and the other tabs still work', async ({ page }) => {
  // runs in the page before the app: canvases refuse WebGL 2, as on a browser with it turned off
  await page.addInitScript({
    content: `{
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return type === 'webgl2' ? null : original.call(this, type, ...rest)
      }
    }`,
  })
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(FIXTURES + 'ad0.14.0_csr.h5ad')
  await expect(page.getByRole('alert')).toContainText('WebGL 2')
  await page.getByRole('tab', { name: 'summary' }).click()
  await expect(page.getByRole('region', { name: 'Summary' })).toContainText('40 cells × 12 genes')
})
