'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = { window: {} };
vm.createContext(context);
vm.runInContext(fs.readFileSync('plugins/org.example.dbeaver.echarts/web/js/geo-data.js', 'utf8'), context);
vm.runInContext(
  fs.readFileSync('plugins/org.example.dbeaver.echarts/web/js/analytics.js', 'utf8'),
  context
);

const analytics = context.window.DBeaverEChartsAnalytics;
const rows = [
  ['A', '2026-01-01T00:00:00Z', 10, 100, -79.9, -2.2],
  ['B', '2026-01-02T00:00:00Z', 20, 80, -78.5, -0.2],
  ['C', '2026-01-03T00:00:00Z', 30, 60, -79.0, -1.4],
  ['A', '2026-01-04T00:00:00Z', 40, 40, -80.0, -3.2]
];
const columns = [
  { name: 'category', kind: 'STRING' },
  { name: 'date', kind: 'DATETIME' },
  { name: 'traffic', kind: 'NUMERIC' },
  { name: 'quality', kind: 'NUMERIC' },
  { name: 'longitude', kind: 'NUMERIC' },
  { name: 'latitude', kind: 'NUMERIC' }
];
const theme = {
  background: '#fff', foreground: '#222', muted: '#666', border: '#ccc', grid: '#ddd', controlBackground: '#f5f5f5'
};

for (const chartType of ['line', 'area', 'bar', 'scatter', 'pie', 'gauge', 'radar', 'heatmap', 'boxplot', 'treemap', 'funnel', 'map']) {
  const map = chartType === 'map';
  const option = analytics.buildOption({
    rows,
    columns,
    rowCount: rows.length,
    xIndex: map ? 4 : chartType === 'line' ? 1 : 0,
    yIndices: map ? [5, 2] : [2, 3],
    yAxes: map ? { 5: 'left', 2: 'right' } : { 2: 'left', 3: 'right' },
    chartType,
    marks: { markLine: true, markArea: true, visualMap: true },
    theme
  });
  assert.equal(analytics.hasRenderableData(option), true, `${chartType} must produce data`);
}

const dualAxis = analytics.buildOption({
  rows,
  columns,
  rowCount: rows.length,
  xIndex: 1,
  yIndices: [2, 3],
  yAxes: { 2: 'left', 3: 'right' },
  chartType: 'line',
  marks: { markLine: true, markArea: true, visualMap: true },
  theme
});
assert.equal(dualAxis.yAxis.length, 2);
assert.equal(dualAxis.series.length, 2);
assert.equal(dualAxis.series[1].yAxisIndex, 1);
assert.ok(dualAxis.series[0].markLine);
assert.ok(dualAxis.series[0].markArea);
assert.ok(dualAxis.visualMap);

console.log('Analytical chart option tests OK');

const newContext = { rows: [['A', 10, 3], ['A', 5, 2], ['B', 8, 4]],
  columns: [{ name: 'category', kind: 'STRING' }, { name: 'sales', kind: 'NUMERIC' }, { name: 'costs', kind: 'NUMERIC' }],
  rowCount: 3, xIndex: 0, yIndices: [1, 2], yAxes: {}, marks: {}, theme };
const groupedInput = { ...newContext, chartType: 'line',
  columns: [{name:'date',kind:'DATETIME'},{name:'site',kind:'STRING'},{name:'traffic',kind:'NUMERIC'}],
  rows: [['2026-10-19','Quito',10],['2026-10-19','Quito',20],['2026-10-19','Tena',5],['2026-10-20','Quito',null]],
  xIndex:0,yIndices:[2], yAxes:{2:'right'}, grouping:{aggregate:'sum',seriesColumn:'site',mode:'series'} };
const plain = value => JSON.parse(JSON.stringify(value));
const grouped = analytics.groupedContext(groupedInput);
assert.deepEqual(plain(grouped.rows), [['2026-10-19',30,5],['2026-10-20',null,null]]);
assert.deepEqual(plain(grouped.yAxes), {1:'right',2:'right'});
const groupedOption = analytics.buildOption(groupedInput);
assert.equal(groupedOption.series.length,2); assert.equal(groupedOption.xAxis.type,'time');
assert.equal(groupedOption.yAxis[1].name,'traffic','The axis names the measure, not every site');
for (const [method,value] of [['average',15],['count',2],['min',10],['max',20]]) {
  assert.equal(analytics.groupedContext({...groupedInput,grouping:{...groupedInput.grouping,aggregate:method}}).rows[0][1],value,method);
}
const combined = analytics.groupedContext({...groupedInput,grouping:{...groupedInput.grouping,mode:'category'}});
assert.deepEqual(plain(combined.rows.slice(0,2)),[['2026-10-19 · Quito',30],['2026-10-19 · Tena',5]]);
assert.throws(()=>analytics.groupedContext({...groupedInput,rows:Array.from({length:49},(_,i)=>['2026-10-19',String(i),1])}),/48 series/);
assert.deepEqual(groupedInput.rows[0],['2026-10-19','Quito',10],'Grouping does not mutate the query result');
const horizontal = analytics.buildOption({ ...newContext, chartType: 'horizontalBar' });
assert.equal(horizontal.yAxis.type, 'category');
assert.equal(horizontal.xAxis[0].type, 'value');
assert.deepEqual(Array.from(horizontal.series[0].data, item => item[0]), [15, 8], 'Repeated categories are aggregated without overlapping bars');
for (const chartType of ['stackedBar', 'stackedArea']) {
  const stacked = analytics.buildOption({ ...newContext, chartType });
  assert.equal(stacked.series[0].stack, stacked.series[1].stack);
  assert.deepEqual(Array.from(stacked.series[0].data, item => item[1]), [15, 8]);
  assert.equal(stacked.yAxis.length, 1, 'Stacked values share one axis');
}
for (const chartType of ['bar', 'horizontalBar', 'stackedBar', 'stackedArea']) {
  assert.equal(analytics.hasRenderableData(analytics.buildOption({ ...newContext, chartType, rows: [['A', null, null]] })), false, `${chartType}: null-only data is empty`);
  assert.equal(analytics.hasRenderableData(analytics.buildOption({ ...newContext, chartType, rows: [['A', 0, 0]] })), true, `${chartType}: zero is valid data`);
  assert.equal(analytics.hasRenderableData(analytics.buildOption({ ...newContext, chartType, rows: [] })), false, `${chartType}: empty result`);
}

// Ranking: order categories, keep the top N and fold the rest into one Others bucket.
{
  const columns = [{ name: 'city', kind: 'STRING' }, { name: 'sales', kind: 'NUMERIC' }];
  const rows = [['Quito', 10], ['Cuenca', 40], ['Loja', 5], ['Quito', 25], ['Tena', 15], ['Ambato', 30]];
  const base = { rows, columns, rowCount: rows.length, xIndex: 0, yIndices: [1], yAxes: {}, chartType: 'bar', marks: {}, theme };
  assert.deepEqual(plain(analytics.normalizeRanking(undefined)), { sort: 'none', limit: 0, others: true });
  assert.deepEqual(plain(analytics.normalizeRanking({ sort: 'sideways', limit: 1e6, others: false })), { sort: 'none', limit: 100, others: false });
  assert.equal(analytics.normalizeRanking({ limit: -3 }).limit, 0);
  assert.equal(analytics.rankedContext(base), base, 'Inactive ranking leaves the context untouched');

  const categories = ranking => analytics.buildOption({ ...base, ranking }).xAxis.data;
  assert.deepEqual(plain(categories({ sort: 'desc' })), ['Cuenca', 'Quito', 'Ambato', 'Tena', 'Loja'], 'Repeated categories are ranked by their total');
  assert.deepEqual(plain(categories({ sort: 'asc' })), ['Loja', 'Tena', 'Ambato', 'Quito', 'Cuenca']);
  assert.deepEqual(plain(categories({ sort: 'label' })), ['Ambato', 'Cuenca', 'Loja', 'Quito', 'Tena']);
  assert.deepEqual(plain(categories({ limit: 2 })), ['Quito', 'Cuenca', 'Others (3)'], 'Top N without a sort keeps query order');
  assert.deepEqual(plain(categories({ limit: 2, others: false })), ['Quito', 'Cuenca']);
  const top = analytics.buildOption({ ...base, ranking: { sort: 'desc', limit: 2 } });
  assert.deepEqual(plain(top.series[0].data), [['Cuenca', 40], ['Quito', 35], ['Others (3)', 50]], 'Others sums the original rows');
  assert.match(top.title.text, /top 2$/);
  assert.deepEqual(rows[0], ['Quito', 10], 'Ranking does not mutate the query result');

  const averaged = analytics.buildOption({ ...base, grouping: { aggregate: 'average' }, ranking: { sort: 'desc', limit: 1 } });
  assert.deepEqual(plain(averaged.series[0].data), [['Cuenca', 40], ['Others (4)', 17]], 'Top N follows the grouping aggregate');

  const line = analytics.buildOption({ ...base, chartType: 'line', ranking: { limit: 2 } });
  assert.deepEqual(plain(line.series[0].data), [['Quito', 10], ['Quito', 25], ['Cuenca', 40], ['Others (3)', 50]],
    'Ungrouped lines keep raw rows but draw Others as one summed point');
  const empty = analytics.rankedContext({ ...base, chartType: 'line', rows: [['A', 9], ['B', null], ['C', 'n/a']], ranking: { limit: 1 } });
  assert.deepEqual(plain(empty.rows), [['A', 9], ['Others (2)', null]], 'Others without numbers stays empty');

  const pie = analytics.buildOption({ ...base, chartType: 'pie', ranking: { limit: 2 } });
  assert.deepEqual(plain(pie.series[0].data.map(item => item.name)), ['Cuenca', 'Quito', 'Others (3)'], 'Pie slices sort by value with Others last');
  const pieByName = analytics.buildOption({ ...base, chartType: 'pie', ranking: { sort: 'label' } });
  assert.deepEqual(plain(pieByName.series[0].data.map(item => item.name)), ['Ambato', 'Cuenca', 'Loja', 'Quito', 'Tena']);
  assert.equal(analytics.buildOption({ ...base, chartType: 'funnel', ranking: { sort: 'asc' } }).series[0].sort, 'none');

  assert.equal(analytics.canRank('line', { kind: 'DATETIME' }), false, 'Time axes keep chronological order');
  assert.equal(analytics.canRank('line', { kind: 'STRING' }), true);
  assert.equal(analytics.canRank('bar', { kind: 'DATETIME' }), true);
  assert.equal(analytics.canRank('scatter', { kind: 'STRING' }), false);
  const timeline = analytics.buildOption({ ...base, chartType: 'line', columns: [{ name: 'day', kind: 'DATETIME' }, columns[1]],
    rows: [['2026-01-02', 1], ['2026-01-01', 2]], ranking: { sort: 'desc', limit: 1 } });
  assert.equal(timeline.series[0].data.length, 2, 'Ranking is ignored on a time axis');
}

// Unordered SQL results still draw lines in axis order.
{
  const columns = [{ name: 'day', kind: 'DATETIME' }, { name: 'sales', kind: 'NUMERIC' }];
  const rows = [['2026-01-03', 3], ['2026-01-01', 1], [null, 9], ['2026-01-02', 2]];
  const line = analytics.buildOption({ rows, columns, rowCount: rows.length, xIndex: 0, yIndices: [1], yAxes: {}, chartType: 'line', marks: {}, theme });
  assert.deepEqual(plain(line.series[0].data.map(pair => pair[1])), [1, 2, 3]);
  const numeric = analytics.buildOption({ rows: [[3, 30], [1, 10], [2, 20]], columns: [{ name: 'x', kind: 'NUMERIC' }, columns[1]],
    rowCount: 3, xIndex: 0, yIndices: [1], yAxes: {}, chartType: 'area', marks: {}, theme });
  assert.deepEqual(plain(numeric.series[0].data), [[1, 10], [2, 20], [3, 30]]);
  const scatter = analytics.buildOption({ rows: [[3, 30], [1, 10]], columns: [{ name: 'x', kind: 'NUMERIC' }, columns[1]],
    rowCount: 2, xIndex: 0, yIndices: [1], yAxes: {}, chartType: 'scatter', marks: {}, theme });
  assert.deepEqual(plain(scatter.series[0].data), [[3, 30], [1, 10]], 'Scatter points keep their query order');
}

// Repeated categories suggest an aggregate, split by the text column that explains them.
{
  const columns = [{ name: 'day', kind: 'DATETIME' }, { name: 'site', kind: 'STRING' }, { name: 'note', kind: 'STRING' }, { name: 'sales', kind: 'NUMERIC' }];
  const rows = [];
  for (let day = 1; day <= 10; day++) for (const site of ['Quito', 'Tena', 'Loja']) rows.push([`2026-01-${String(day).padStart(2, '0')}`, site, `n${rows.length}`, day]);
  const suggest = overrides => analytics.suggestGrouping({ rows, columns, xIndex: 0, chartType: 'line', ...overrides });
  assert.deepEqual(plain(suggest()), { aggregate: 'sum', seriesColumn: 'site', mode: 'series' }, 'Unique notes are too many to become series');
  assert.equal(suggest({ rows: rows.filter(row => row[1] === 'Quito') }), null, 'Unique categories need no grouping');
  assert.equal(suggest({ chartType: 'scatter' }), null);
  assert.equal(suggest({ chartType: 'pie' }), null);
  assert.equal(analytics.suggestGrouping({ rows, columns, xIndex: 3, chartType: 'line' }), null, 'Numeric axes keep every point');
  const noSplit = rows.map(row => [row[0], 'same', row[2], row[3]]);
  assert.deepEqual(plain(analytics.suggestGrouping({ rows: noSplit, columns: [columns[0], columns[1], { name: 'note', kind: 'NUMERIC' }, columns[3]], xIndex: 0, chartType: 'bar' })),
    { aggregate: 'sum', seriesColumn: '', mode: 'series' }, 'Without an explaining column, repeated values are summed');
}

// Readable numbers and dates; data values themselves stay raw.
{
  assert.equal(analytics.formatNumber(1234.5678), new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(1234.57));
  assert.equal(analytics.formatNumber('n/a'), 'n/a');
  assert.equal(analytics.formatCompactNumber(950), '950');
  assert.equal(analytics.formatCompactNumber(125000), new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(125000));
  assert.equal(analytics.formatDate('2026-03-01'), new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' }).format(Date.UTC(2026, 2, 1)),
    'SQL DATE values are calendar days, not instants');
  assert.equal(analytics.formatDate('Others (3)'), 'Others (3)');
  assert.equal(analytics.formatDate(null), '(null)');
  const columns = [{ name: 'day', kind: 'DATETIME' }, { name: 'sales', kind: 'NUMERIC' }];
  const rows = [['2026-03-01', 4], ['2026-03-02', 5]];
  const bars = analytics.buildOption({ rows, columns, rowCount: 2, xIndex: 0, yIndices: [1], yAxes: {}, chartType: 'bar', marks: {}, theme });
  assert.deepEqual(plain(bars.xAxis.data), ['2026-03-01', '2026-03-02'], 'Drill-down compares raw category values');
  assert.equal(bars.xAxis.axisLabel.formatter('2026-03-01'), analytics.formatDate('2026-03-01'));
  assert.equal(typeof bars.yAxis[0].axisLabel.formatter, 'function');
  assert.equal(typeof bars.tooltip.valueFormatter, 'function');
  const pie = analytics.buildOption({ rows, columns, rowCount: 2, xIndex: 0, yIndices: [1], yAxes: {}, chartType: 'pie', marks: {}, theme });
  assert.equal(pie.series[0].data[0].name, '2026-03-02');
  assert.equal(pie.legend.formatter('2026-03-02'), analytics.formatDate('2026-03-02'));
  assert.equal(pie.tooltip.formatter({ name: '<b>', value: 1, percent: 5 }).includes('<b>'), false, 'Tooltip labels from data are escaped');
  assert.equal(typeof bars.toolbox.feature.dataView.optionToContent, 'function', 'Category charts offer a data table');

  // The table lists every plotted point, including categories that repeat in raw line rows.
  const element = tag => ({ tag, children: [], style: {}, textContent: '', append(...nodes) { this.children.push(...nodes); } });
  context.document = { createElement: element };
  const tableText = option => option.toolbox.feature.dataView.optionToContent(option)
    .children[0].children.map(line => line.children.map(cell => cell.textContent));
  const repeated = analytics.buildOption({ rows: [['A', 10], ['A', 20], ['B', 5]], columns: [{ name: 'site', kind: 'STRING' }, columns[1]],
    rowCount: 3, xIndex: 0, yIndices: [1], yAxes: {}, chartType: 'line', marks: {}, theme });
  assert.deepEqual(tableText(repeated), [['Category', 'sales'], ['A', '10'], ['A', '20'], ['B', '5']]);
  assert.deepEqual(tableText(bars).slice(1), [[analytics.formatDate('2026-03-01'), '4'], [analytics.formatDate('2026-03-02'), '5']]);
  delete context.document;
  const scatter = analytics.buildOption({ rows: [[1, 2]], columns: [{ name: 'x', kind: 'NUMERIC' }, columns[1]], rowCount: 1, xIndex: 0, yIndices: [1], yAxes: {}, chartType: 'scatter', marks: {}, theme });
  assert.equal(scatter.toolbox.feature.dataView, undefined);
}

// Key figures summarise the primary measure and flag partial results.
{
  vm.runInContext(fs.readFileSync('plugins/org.example.dbeaver.echarts/web/js/result-summary.js', 'utf8'), context);
  const summaries = context.window.DBeaverResultSummary;
  const columns = [{ name: 'day', kind: 'DATETIME' }, { name: 'site', kind: 'STRING' }, { name: 'sales', kind: 'NUMERIC' }];
  const rows = [['2026-01-02', 'A', 30], ['2026-01-01', 'A', 10], ['2026-01-02', 'B', 20], ['2026-01-01', 'B', null]];
  const summary = summaries.compute({ rows, columns, xIndex: 0, yIndex: 2, truncated: true, totalRows: 900 });
  assert.equal(summary.total, 60);
  assert.equal(summary.average, 20);
  assert.equal(summary.min, 10);
  assert.equal(summary.max, 30);
  assert.equal(summary.missing, 1);
  assert.equal(summary.truncated, true);
  assert.deepEqual(plain(summary.latest), { raw: '2026-01-02', value: 50, change: 4 }, 'The latest date is compared with the previous one');
  assert.equal(summaries.compute({ rows, columns, xIndex: 1, yIndex: 2 }).latest, null, 'Only dated categories have a latest period');
  assert.equal(summaries.compute({ rows, columns, xIndex: 0, yIndex: 1 }), null, 'Text columns have no key figures');
  assert.equal(summaries.compute({ rows: [['2026-01-01', 'A', null]], columns, xIndex: 0, yIndex: 2 }), null);
}
console.log('Ranking, smart grouping, axis order, formatting and key figure tests OK');
