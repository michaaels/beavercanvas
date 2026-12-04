'use strict';
const assert = require('node:assert/strict'), path = require('node:path');
const { pathToFileURL } = require('node:url');
const { launchBrowser } = require('./browser-test-runtime');
const web = path.resolve(__dirname, '../plugins/org.example.dbeaver.echarts/web');

/* The Report Designer "/" menu: ranked type-ahead, Spanish keywords, chart presets and inserting after a paragraph. */
async function main() {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } }), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => { window.dbeaverBrowserReady = () => true; window.dbeaverDashboardChanged = () => true; });
    await page.goto(pathToFileURL(path.join(web, 'report.html')).href);
    await page.evaluate(() => {
      const M = window.DBeaverReportModel, report = M.create('Comandos'); report.page.width = 960;
      window.DBeaverECharts.loadReport(report, true, {});
    });
    const doc = () => page.evaluate(() => window.DBeaverECharts.reportDocument());
    const palette = page.getByRole('combobox', { name: 'Insert a component' });
    const options = () => page.locator('.report-command-menu [role=option] .report-command-label').allTextContents();
    const grid = page.locator('#reportCanvas > .report-grid');
    const clickSheet = async row => { const box = await grid.boundingBox(); await page.mouse.click(box.x + 40, box.y + row * 32 + 10); };

    // Ranking: the best match comes first, accents and case are ignored, Spanish words find components.
    await clickSheet(1); await page.keyboard.type('/');
    assert.equal(await palette.evaluate(node => node === document.activeElement), true, '"/" focuses the search');
    assert.equal((await options()).length, 12, 'Browsing shows the components without chart presets');
    for (const [query, first] of [['ta', 'SQL table'], ['tabla', 'SQL table'], ['GRÁFICO', 'Chart'], ['pie', 'Pie / ring chart'],
      ['barras', 'Bar chart'], ['fecha', 'Generated date'], ['sqtb', 'SQL table'], ['kp', 'KPI']]) {
      await palette.fill(query);
      assert.equal((await options())[0], first, `"${query}" ranks ${first} first`);
    }
    await palette.fill('fecha'); assert.deepEqual(await options(), ['Generated date'], 'Loose letter matches only appear when nothing matches directly');
    await palette.fill('ta');
    assert.equal(await page.locator('.report-command-menu [aria-selected=true] mark').first().textContent(), 'ta', 'The matched letters are highlighted');
    await palette.fill('zzz'); assert.match(await page.locator('.report-command-empty').textContent(), /Nothing matches/);

    // Backspace on an empty search removes the "/" and keeps the sheet caret.
    await palette.fill(''); await page.keyboard.press('Backspace');
    assert.equal(await page.locator('.report-command-menu').count(), 0);
    assert.equal(await page.locator('.report-text-caret').count(), 1, 'The insertion point survives');

    // Chart presets insert a chart with that type; Tab confirms like Enter.
    await page.keyboard.type('/pie'); await page.keyboard.press('Tab');
    let widgets = (await doc()).widgets;
    assert.equal(widgets.length, 1); assert.equal(widgets[0].type, 'chart'); assert.equal(widgets[0].config.chart.chartType, 'pie');
    assert.match(await page.locator('#reportStatus').textContent(), /Inserted Pie \/ ring chart/);

    // "/" on an empty line of a paragraph inserts the component right below it and drops that blank line.
    await clickSheet(12); await page.keyboard.type('Resumen del mes'); await page.keyboard.press('Enter'); await page.keyboard.type('/');
    assert.equal(await palette.count(), 1, '"/" on an empty line opens the menu');
    await page.keyboard.type('tabla'); await page.keyboard.press('Enter');
    widgets = (await doc()).widgets;
    const paragraph = widgets.find(widget => widget.type === 'text'), table = widgets.find(widget => widget.type === 'table');
    assert.equal(paragraph.config.text, 'Resumen del mes');
    assert.equal(table.layout.y, paragraph.layout.y + paragraph.layout.height, 'The table goes right below the paragraph');
    assert.equal(table.parentId, paragraph.parentId);

    // Inside text, "/" is ordinary text; Escape puts the caret back where it was.
    const text = page.getByRole('textbox', { name: /Edit Paragraph on the sheet/ });
    await text.click(); await page.keyboard.press('End'); await page.keyboard.type(' y/o');
    assert.equal(await palette.count(), 0, 'A slash inside a sentence is just text');
    await page.keyboard.press('Enter'); await page.keyboard.type('/'); await page.keyboard.press('Escape');
    assert.equal(await page.locator('.report-command-menu').count(), 0);
    assert.equal(await text.evaluate(node => node === document.activeElement), true, 'Escape returns to the paragraph');
    await page.keyboard.type('fin');
    assert.match((await doc()).widgets.find(widget => widget.type === 'text').config.text, /y\/o\nfin$/, 'Typing continues at the caret');
    assert.deepEqual(errors, []);
    console.log('Report commands OK: ranked type-ahead, highlights, Spanish keywords, chart presets, Tab/Backspace/Escape and insert after a paragraph');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
