(() => {
  'use strict';

  /*
   * Key figures for the primary measure of the result chart. The figures describe the
   * loaded rows only; the summary says so explicitly when DBeaver returned a partial result.
   */
  function compute({ rows, columns, xIndex, yIndex, truncated = false, totalRows = rows.length }) {
    const measure = columns?.[yIndex];
    if (!measure || measure.kind !== 'NUMERIC' || !rows?.length) return null;
    const toNumber = window.DBeaverEChartsAnalytics.toNumber;
    let count = 0, sum = 0, min = Infinity, max = -Infinity;
    for (const row of rows) {
      const value = toNumber(row[yIndex]);
      if (!Number.isFinite(value)) continue;
      count++; sum += value; min = Math.min(min, value); max = Math.max(max, value);
    }
    if (!count) return null;
    return {
      measure: measure.name,
      total: sum,
      average: sum / count,
      min,
      max,
      rows: rows.length,
      missing: rows.length - count,
      truncated: truncated === true,
      totalRows,
      latest: columns[xIndex]?.kind === 'DATETIME' ? latestPeriod(rows, xIndex, yIndex, toNumber) : null
    };
  }

  /** Compares the last date in the result with the one before it, summing repeated dates. */
  function latestPeriod(rows, xIndex, yIndex, toNumber) {
    const periods = new Map();
    for (const row of rows) {
      const raw = row[xIndex];
      // Date-only values are calendar days, not instants in the local time zone.
      const time = typeof raw === 'number' ? raw : Date.parse(typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00Z` : raw);
      const value = toNumber(row[yIndex]);
      if (!Number.isFinite(time) || !Number.isFinite(value)) continue;
      const period = periods.get(time) || { raw, value: 0 };
      period.value += value;
      periods.set(time, period);
    }
    const ordered = [...periods.entries()].sort((left, right) => left[0] - right[0]);
    if (!ordered.length) return null;
    const last = ordered.at(-1)[1];
    const previous = ordered.at(-2)?.[1];
    const change = previous && previous.value !== 0 ? (last.value - previous.value) / Math.abs(previous.value) : null;
    return { raw: last.raw, value: last.value, change };
  }

  const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });

  function render(root, summary) {
    root.replaceChildren();
    root.hidden = !summary;
    if (!summary) return;
    const { formatNumber, formatCompactNumber, formatDate } = window.DBeaverEChartsAnalytics;
    const heading = document.createElement('span');
    heading.className = 'summary-measure';
    heading.textContent = summary.measure;
    heading.title = `Figures for ${summary.measure} across the loaded rows`;
    root.append(heading);

    card(root, 'Total', formatCompactNumber(summary.total), formatNumber(summary.total));
    card(root, 'Average', formatCompactNumber(summary.average), formatNumber(summary.average));
    card(root, 'Min', formatCompactNumber(summary.min), formatNumber(summary.min));
    card(root, 'Max', formatCompactNumber(summary.max), formatNumber(summary.max));
    if (summary.latest) {
      const latest = card(root, `Latest · ${formatDate(summary.latest.raw)}`, formatCompactNumber(summary.latest.value), formatNumber(summary.latest.value));
      if (summary.latest.change !== null) {
        const delta = document.createElement('span');
        const direction = summary.latest.change > 0 ? 'up' : summary.latest.change < 0 ? 'down' : 'flat';
        delta.className = `summary-delta summary-delta-${direction}`;
        delta.textContent = `${direction === 'up' ? '▲' : direction === 'down' ? '▼' : '■'} ${percent.format(summary.latest.change)}`;
        delta.title = 'Change from the previous date in the result';
        latest.append(delta);
      }
    }
    const rows = card(root, 'Rows', summary.rows.toLocaleString(), summary.missing
      ? `${summary.missing.toLocaleString()} rows have no ${summary.measure} value`
      : `${summary.rows.toLocaleString()} loaded rows`);
    if (summary.truncated) {
      const badge = document.createElement('span');
      badge.className = 'summary-partial';
      badge.textContent = 'Partial';
      const total = typeof summary.totalRows === 'number' ? summary.totalRows.toLocaleString() : String(summary.totalRows);
      badge.title = `Figures cover ${summary.rows.toLocaleString()} of ${total} rows. Fetch the remaining rows or aggregate in SQL for complete totals.`;
      rows.append(badge);
    }
  }

  function card(root, label, value, title) {
    const element = document.createElement('div');
    element.className = 'summary-card';
    element.title = title;
    const caption = document.createElement('span');
    caption.className = 'summary-label';
    caption.textContent = label;
    const figure = document.createElement('strong');
    figure.className = 'summary-value';
    figure.textContent = value;
    element.append(caption, figure);
    root.append(element);
    return element;
  }

  window.DBeaverResultSummary = Object.freeze({ compute, render });
})();
