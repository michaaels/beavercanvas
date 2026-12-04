'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = { window: {} };
vm.createContext(context);
for (const file of ['geo-data.js', 'analytics.js', 'dashboard-layout.js', 'dashboard.js']) {
  vm.runInContext(fs.readFileSync('plugins/org.example.dbeaver.echarts/web/js/' + file, 'utf8'), context);
}

const dashboards = context.window.DBeaverEChartsDashboard;
const dashboard = dashboards.createDashboard();
const widget = dashboards.createWidget({
  chartType: 'line',
  xColumn: 'date',
  yColumns: ['traffic', 'quality'],
  yAxes: { quality: 'right' },
  marks: { markLine: true }
}, {
  source: { kind: 'activeResultSet', name: 'Query', connection: 'local', sql: 'select 1' }
});
dashboard.widgets.push(widget);
dashboard.filters.site = 'A';

const normalized = dashboards.normalizeDashboard(JSON.parse(JSON.stringify(dashboard)));
assert.equal(normalized.schemaVersion, 1);
assert.equal(normalized.widgets.length, 1);
assert.deepEqual(Array.from(normalized.widgets[0].chart.yColumns), ['traffic', 'quality']);
assert.equal(normalized.widgets[0].source.sql, 'select 1');
assert.equal(normalized.filters.site, 'A');
assert.throws(() => dashboards.normalizeDashboard({ schemaVersion: 99, widgets: [] }));

console.log('Dashboard schema tests OK');

// A portable file retains exact SQL and all chart/map settings, without transient sources.
const unicodeSql = "-- Ventas diarias: región\nSELECT fecha, 'niño; café' AS etiqueta, ventas, costos\nFROM echarts_test_sales;";
widget.source.sql = unicodeSql;
Object.assign(widget.source, { connectionId: 'mariadb-local-id', project: 'General', password: 'must-not-export', url: 'must-not-export' });
const map = dashboards.createWidget({ chartType: 'map', xColumn: 'longitud', yColumns: ['latitud', 'ventas'] }, {
  source: { kind: 'activeResultSet', sql: 'SELECT ciudad, longitud, latitud, ventas FROM ciudades', connection: 'mapas', connectionId: 'geo-id', project: 'General' }
});
map.refreshPolicy = { mode: 'interval', intervalSeconds: 60 };
dashboard.widgets.push(map);
const serialized = JSON.stringify(dashboards.portableDashboard(dashboard, 'svg'));
const reopened = dashboards.normalizeDashboard(JSON.parse(serialized));
assert.equal(reopened.format, 'dbeaver-echarts-dashboard');
assert.equal(reopened.renderer, 'svg');
assert.equal(reopened.widgets[0].source.kind, 'savedQuery');
assert.equal(reopened.widgets[0].source.sql, unicodeSql);
assert.equal(reopened.widgets[0].source.connectionId, 'mariadb-local-id');
assert.equal(reopened.widgets[0].source.project, 'General');
assert.equal(reopened.widgets[0].refreshPolicy.mode, 'manual');
assert.equal(reopened.widgets[1].chart.chartType, 'map');
assert.equal(reopened.widgets[1].refreshPolicy.intervalSeconds, 60);
assert.equal(reopened.widgets[0].chart.yAxes.quality, 'right');
assert.ok(!serialized.includes('must-not-export'));
assert.equal(widget.source.kind, 'activeResultSet', 'Saving must not mutate the active dashboard');
const missingSql = JSON.parse(serialized);
missingSql.widgets[1].source.sql = '   ';
assert.throws(() => dashboards.portableDashboard(missingSql), /has no SQL/);
assert.throws(() => dashboards.normalizeDashboard({ ...JSON.parse(serialized), format: 'native-dashboard' }));
const duplicates = JSON.parse(serialized);
duplicates.widgets[1].id = duplicates.widgets[0].id;
assert.throws(() => dashboards.normalizeDashboard(duplicates), /unique/);
assert.throws(() => dashboards.normalizeDashboard({ schemaVersion: 1, widgets: Array(25).fill(map) }), /24/);
console.log('Portable dashboard tests OK: independent SQL, connection references, maps, legacy schema, bounds');
const example = JSON.parse(fs.readFileSync('dev/dashboards/control-ventas.echarts-dashboard.json', 'utf8'));
const restoredExample = dashboards.portableDashboard(example);
assert.equal(restoredExample.widgets.length, 3);
assert.equal(restoredExample.widgets[2].chart.chartType, 'map');
assert.ok(restoredExample.widgets.every(item => item.source.sql.includes('echarts_test_sales')));

// Ranking survives save/reopen; duplicates are independent widgets placed near the original.
{
  const ranked = dashboards.createWidget({ chartType: 'bar', xColumn: 'city', yColumns: ['sales'], ranking: { sort: 'desc', limit: 10, others: false } },
    { source: { kind: 'savedQuery', connection: 'local', sql: 'select city, sales from t' } });
  assert.deepEqual(JSON.parse(JSON.stringify(ranked.chart.ranking)), { sort: 'desc', limit: 10, others: false });
  const reopened = dashboards.normalizeDashboard(JSON.parse(JSON.stringify({ schemaVersion: 1, widgets: [ranked] })));
  assert.deepEqual(JSON.parse(JSON.stringify(reopened.widgets[0].chart.ranking)), { sort: 'desc', limit: 10, others: false });
  const unranked = dashboards.normalizeDashboard({ schemaVersion: 1, widgets: [{ ...ranked, chart: { ...ranked.chart, ranking: undefined } }] });
  assert.equal('ranking' in unranked.widgets[0].chart, false, 'Existing files without ranking are unchanged');

  ranked.title = 'Sales by city';
  ranked.titleMode = 'custom';
  ranked.layout = { x: 0, y: 4, width: 6, height: 8 };
  const copy = dashboards.duplicateWidget(ranked);
  assert.notEqual(copy.id, ranked.id);
  assert.equal(copy.title, 'Sales by city (copy)');
  assert.equal(copy.source.sql, ranked.source.sql);
  assert.deepEqual(JSON.parse(JSON.stringify(copy.chart.ranking)), JSON.parse(JSON.stringify(ranked.chart.ranking)));
  copy.chart.yColumns.push('other');
  assert.deepEqual(Array.from(ranked.chart.yColumns), ['sales'], 'The copy does not share chart settings with the original');
  const placed = dashboards.normalizeDashboard({ schemaVersion: 1, widgets: [ranked, copy] }).widgets;
  assert.deepEqual([placed[1].layout.y, placed[1].layout.x], [4, 6], 'The copy lands beside the original');
  const auto = dashboards.duplicateWidget({ ...ranked, titleMode: 'auto', title: 'sales by city' });
  assert.equal(auto.title, 'sales by city', 'Generated titles stay generated');

  // The synthetic Others bucket is not a value in the data, so it never becomes a drill-down filter.
  const snapshot = { columns: [{ name: 'city', kind: 'STRING' }, { name: 'sales', kind: 'NUMERIC' }],
    rows: [['Quito', 10], ['Cuenca', 40], ['Loja', 5]] };
  const topOne = dashboards.createWidget({ chartType: 'bar', xColumn: 'city', yColumns: ['sales'], ranking: { limit: 1 } },
    { source: { kind: 'activeResultSet', connection: 'local', sql: 'select city, sales from t' } });
  const drill = dashboards.buildContext(topOne, dashboards.createDashboard(), snapshot, {});
  assert.equal(dashboards.isOthersBucket(drill, 'Others (2)'), true);
  assert.equal(dashboards.isOthersBucket(drill, 'Cuenca'), false);
  topOne.chart.ranking = undefined;
  assert.equal(dashboards.isOthersBucket(dashboards.buildContext(topOne, dashboards.createDashboard(), snapshot, {}), 'Others (2)'), false,
    'Without Top N every category drills down');
}
console.log('Dashboard ranking and duplicate tests OK');
