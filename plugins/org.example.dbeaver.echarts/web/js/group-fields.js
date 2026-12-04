(() => {
  'use strict';

  const AGGREGATES = [['none', 'Chart default'], ['sum', 'Sum'], ['average', 'Average'], ['count', 'Count rows'], ['min', 'Minimum'], ['max', 'Maximum']];
  const SORTS = [['none', 'Query order'], ['desc', 'Largest first'], ['asc', 'Smallest first'], ['label', 'Name (A–Z)']];

  /**
   * Shared "Group and sort" controls for the result chart, dashboard widgets and reports.
   * The controls edit config.grouping / config.ranking in place and call changed() afterwards.
   */
  function render(root, config, columns, changed) {
    const analytics = window.DBeaverEChartsAnalytics;
    root.replaceChildren();
    root.hidden = !analytics.canGroup(config.chartType);
    if (root.hidden) return;

    const commit = () => { delete config.viewport; changed(); };
    renderGrouping(root, config, columns, commit);
    const xColumn = columns.find(column => column.name === config.xColumn);
    if (analytics.canRank(config.chartType, xColumn)) renderRanking(root, config, commit);
    hint(root, 'Grouping and Top N use the loaded rows. To aggregate every database row, use GROUP BY in SQL; a partial result only includes fetched rows.');
  }

  function renderGrouping(root, config, columns, commit) {
    const analytics = window.DBeaverEChartsAnalytics;
    const group = analytics.normalizeGrouping(config.grouping);
    const split = analytics.canSplitGroup(config.chartType);
    if (group.seriesColumn && !split) { group.mode = 'category'; config.grouping = group; }
    const apply = update => { update(); config.grouping = group; commit(); };

    select(root, 'Aggregate repeated categories', AGGREGATES, group.aggregate, value => apply(() => {
      group.aggregate = value;
      if (value === 'none') group.seriesColumn = '';
    }));
    const secondCategories = columns
      .filter(column => column.name !== config.xColumn && !config.yColumns.includes(column.name))
      .map(column => [column.name, column.name]);
    select(root, 'Second category', [['', 'None'], ...secondCategories], group.seriesColumn, value => apply(() => {
      group.seriesColumn = value;
      if (value && group.aggregate === 'none') group.aggregate = 'sum';
      if (!split) group.mode = 'category';
    }));
    if (group.seriesColumn && split) {
      select(root, 'Show categories as', [['series', 'Separate series'], ['category', 'Combined labels']], group.mode, value => apply(() => {
        group.mode = value;
      }));
    }
  }

  function renderRanking(root, config, commit) {
    const analytics = window.DBeaverEChartsAnalytics;
    const ranking = analytics.normalizeRanking(config.ranking);
    const apply = update => {
      update();
      // Inactive ranking is omitted so saved files stay unchanged for unsorted charts.
      if (analytics.isRankingActive(ranking)) config.ranking = { ...ranking };
      else delete config.ranking;
      commit();
    };
    const limits = analytics.RANKING_LIMITS.map(limit => [String(limit), limit ? `Top ${limit}` : 'All categories']);
    if (!limits.some(([value]) => Number(value) === ranking.limit)) limits.push([String(ranking.limit), `Top ${ranking.limit}`]);

    select(root, 'Sort categories', SORTS, ranking.sort, value => apply(() => { ranking.sort = value; }));
    select(root, 'Show', limits, String(ranking.limit), value => apply(() => { ranking.limit = Number(value); }));
    if (ranking.limit) {
      const label = document.createElement('label');
      label.className = 'group-fields-check';
      const others = document.createElement('input');
      others.type = 'checkbox';
      others.checked = ranking.others;
      others.addEventListener('change', () => apply(() => { ranking.others = others.checked; }));
      label.append(others, document.createTextNode(' Combine the rest as “Others”'));
      root.append(label);
      hint(root, `Top ${ranking.limit} keeps the largest categories by the first value.`);
    }
  }

  function select(root, label, choices, value, onChange) {
    const field = document.createElement('label');
    const input = document.createElement('select');
    field.append(document.createTextNode(label), input);
    input.setAttribute('aria-label', label);
    choices.forEach(([optionValue, optionLabel]) => input.append(new Option(optionLabel, optionValue)));
    input.value = value;
    input.addEventListener('change', () => onChange(input.value));
    root.append(field);
    return input;
  }

  function hint(root, text) {
    const paragraph = document.createElement('p');
    paragraph.className = 'widget-editor-hint';
    paragraph.textContent = text;
    root.append(paragraph);
  }

  window.DBeaverGroupFields = Object.freeze({ render });
})();
