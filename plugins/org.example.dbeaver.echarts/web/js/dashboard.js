(() => {
  'use strict';

  const SCHEMA_VERSION = 1;
  const chartInstances = new Map();
  const resizeObservers = new Map();
  const layoutEngine = window.DBeaverDashboardLayout;
  let activeGesture = null;
  let pendingRender = null;
  let sequence = 0;

  function nextId() {
    sequence += 1;
    return `widget-${Date.now().toString(36)}-${sequence.toString(36)}`;
  }

  function createDashboard() {
    return {
      format: 'dbeaver-echarts-dashboard',
      schemaVersion: SCHEMA_VERSION,
      title: 'Result dashboard',
      renderer: 'canvas',
      variables: {},
      filters: {},
      widgets: []
    };
  }

  function createWidget(chartConfiguration, snapshot) {
    const yColumns = Array.isArray(chartConfiguration.yColumns)
      ? chartConfiguration.yColumns
      : chartConfiguration.yColumn ? [chartConfiguration.yColumn] : [];
    return {
      id: nextId(),
      title: window.DBeaverEChartsAnalytics.chartTitle({ ...chartConfiguration, yColumns }),
      titleMode: 'auto',
      source: normalizeSource(snapshot?.source),
      chart: {
        chartType: chartConfiguration.chartType || 'line',
        xColumn: chartConfiguration.xColumn || null,
        yColumns,
        ...(chartConfiguration.map ? { map: window.DBeaverGeoData.normalize(chartConfiguration.map) } : {}),
        ...(chartConfiguration.viewport ? { viewport: window.DBeaverEChartsAnalytics.normalizeViewport(chartConfiguration.viewport) } : {}),
        ...(chartConfiguration.grouping ? { grouping: window.DBeaverEChartsAnalytics.normalizeGrouping(chartConfiguration.grouping) } : {}),
        ...(chartConfiguration.ranking ? { ranking: window.DBeaverEChartsAnalytics.normalizeRanking(chartConfiguration.ranking) } : {}),
        yAxes: chartConfiguration.yAxes || {},
        marks: chartConfiguration.marks || {}
      },
      refreshPolicy: { mode: 'onResult', intervalSeconds: 0 },
      drillDown: { enabled: true },
      layout: layoutEngine.normalizeLayout(null)
    };
  }

  /** A copy keeps SQL, connection and chart settings; the layout engine places it near the original. */
  function duplicateWidget(widget) {
    const copy = normalizeWidget(JSON.parse(JSON.stringify(widget)));
    copy.id = nextId();
    if (copy.titleMode === 'custom') copy.title = `${widget.title} (copy)`.slice(0, 200);
    copy.layout = layoutEngine.normalizeLayout({ width: widget.layout.width, height: widget.layout.height, x: null, y: widget.layout.y });
    return copy;
  }

  function normalizeSource(source) {
    return {
      schemaVersion: 1,
      kind: source?.kind === 'activeResultSet' ? 'activeResultSet' : 'savedQuery',
      name: typeof source?.name === 'string' ? source.name : 'Active result set',
      connection: typeof source?.connection === 'string' ? source.connection : null,
      connectionId: typeof source?.connectionId === 'string' ? source.connectionId : null,
      project: typeof source?.project === 'string' ? source.project : null,
      executionMode: source?.executionMode === 'editor' ? 'editor' : 'isolated',
      ...(typeof source?.sessionId === 'string' ? { sessionId: source.sessionId.slice(0, 200) } : {}),
      sql: typeof source?.sql === 'string' ? source.sql : ''
    };
  }

  function normalizeDashboard(value) {
    if (!value || value.schemaVersion !== SCHEMA_VERSION || !Array.isArray(value.widgets)
        || (value.format && value.format !== 'dbeaver-echarts-dashboard')) {
      throw new Error('Unsupported dashboard JSON schema.');
    }
    const dashboard = createDashboard();
    dashboard.title = typeof value.title === 'string' ? value.title.slice(0, 200) : dashboard.title;
    dashboard.renderer = value.renderer === 'svg' ? 'svg' : 'canvas';
    dashboard.variables = normalizeDictionary(value.variables);
    dashboard.filters = normalizeDictionary(value.filters);
    if (value.widgets.length > 24) throw new Error('A dashboard supports up to 24 widgets.');
    dashboard.widgets = value.widgets.map(normalizeWidget);
    if (new Set(dashboard.widgets.map(widget => widget.id)).size !== dashboard.widgets.length) {
      throw new Error('Dashboard widget IDs must be unique.');
    }
    layoutEngine.placeWidgets(dashboard.widgets);
    return dashboard;
  }

  // Files contain independent queries, never a reference to a transient result tab.
  function portableDashboard(value, renderer) {
    const dashboard = normalizeDashboard(value);
    if (renderer) dashboard.renderer = renderer === 'svg' ? 'svg' : 'canvas';
    for (const widget of dashboard.widgets) {
      if (!widget.source.sql.trim()) {
        throw new Error(`"${widget.title}" has no SQL. Open Edit and assign its query before saving.`);
      }
      widget.source.kind = 'savedQuery';
      delete widget.source.sessionId;
      if (widget.refreshPolicy.mode === 'onResult') widget.refreshPolicy.mode = 'manual';
    }
    return dashboard;
  }

  function normalizeDictionary(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([key]) => typeof key === 'string').slice(0, 50));
  }
  function withoutSessions(value) {
    const copy = JSON.parse(JSON.stringify(value)); for (const widget of copy.widgets) delete widget.source.sessionId; return copy;
  }

  function normalizeWidget(value) {
    const chart = value?.chart || {};
    const refreshPolicy = value?.refreshPolicy || {};
    return {
      id: typeof value?.id === 'string' && value.id ? value.id : nextId(),
      title: typeof value?.title === 'string' ? value.title.slice(0, 200) : 'Chart',
      titleMode: value?.titleMode === 'auto' ? 'auto' : 'custom',
      source: normalizeSource(value?.source),
      chart: {
        chartType: typeof chart.chartType === 'string' ? chart.chartType : 'line',
        xColumn: typeof chart.xColumn === 'string' ? chart.xColumn : null,
        yColumns: Array.isArray(chart.yColumns) ? chart.yColumns.filter(name => typeof name === 'string').slice(0, 12) : [],
        ...(chart.map ? { map: window.DBeaverGeoData.normalize(chart.map) } : {}),
        ...(chart.viewport ? { viewport: window.DBeaverEChartsAnalytics.normalizeViewport(chart.viewport) } : {}),
        ...(chart.grouping ? { grouping: window.DBeaverEChartsAnalytics.normalizeGrouping(chart.grouping) } : {}),
        ...(chart.ranking ? { ranking: window.DBeaverEChartsAnalytics.normalizeRanking(chart.ranking) } : {}),
        colors: (Array.isArray(chart.colors) ? chart.colors : []).filter(value => /^#[\da-f]{6}$/i.test(value)).slice(0, 12), legend: chart.legend !== false,
        yAxes: normalizeDictionary(chart.yAxes),
        marks: normalizeDictionary(chart.marks)
      },
      refreshPolicy: {
        mode: ['manual', 'onResult', 'interval'].includes(refreshPolicy.mode) ? refreshPolicy.mode : 'onResult',
        intervalSeconds: Math.max(0, Math.min(86400, Number(refreshPolicy.intervalSeconds) || 0))
      },
      drillDown: { enabled: value?.drillDown?.enabled !== false },
      layout: layoutEngine.normalizeLayout(value?.layout)
    };
  }

  function render(options) {
    if (activeGesture) { pendingRender = options; return; }
    const {
    root, filterRoot, empty, dashboard, snapshot, widgetSnapshots, widgetErrors, widgetRequests,
    theme, renderer, onChange, onRefresh
    } = options;
    dispose();
    root.replaceChildren();
    renderFilters(filterRoot, dashboard, onChange);
    if (!dashboard.widgets.length) {
      renderEmptyState(empty, options.emptyState);
      return;
    }
    empty.hidden = true;
    empty.replaceChildren();
    layoutEngine.placeWidgets(dashboard.widgets);

    for (const widget of dashboard.widgets) {
      const element = document.createElement('article');
      element.className = 'dashboard-widget';
      element.dataset.widgetId = widget.id;
      applyLayout(element, widget.layout);

      const loading = widgetRequests?.has(widget.id);
      const widgetSnapshot = widget.source.kind === 'savedQuery' ? widgetSnapshots?.get(widget.id) : snapshot;
      const header = buildHeader(widget, dashboard, onChange, options.onEdit, options.onDuplicate);
      const chartElement = document.createElement('div');
      chartElement.className = 'widget-chart';
      const footer = buildFooter(widget, onChange, onRefresh, loading, options.onCancel,
        loading ? null : widgetSnapshot, options.loadedAt);
      element.append(header, chartElement, footer);
      addLayoutControls(root, element, header, widget, dashboard, onChange);
      root.appendChild(element);
      renderWidgetChart(chartElement, widget, {
        dashboard, activeSnapshot: snapshot, widgetSnapshot: widgetSnapshots?.get(widget.id),
        widgetError: widgetErrors?.get(widget.id), widgetLoading: loading, theme, renderer, onChange,
        onRefresh, onEdit: options.onEdit
      });
    }
  }

  function renderEmptyState(element, emptyState) {
    element.hidden = false;
    element.replaceChildren();
    const panel = document.createElement('div');
    panel.className = 'empty-state';
    const title = document.createElement('h2');
    title.textContent = emptyState?.title || 'Your dashboard is empty';
    const text = document.createElement('p');
    text.textContent = emptyState?.text || 'Choose Add widget to create a chart with its own query.';
    panel.append(title, text);
    const actions = document.createElement('div');
    actions.className = 'empty-state-actions';
    for (const action of emptyState?.actions || []) actions.append(actionButton(action.label, action.run, action.primary));
    if (actions.childElementCount) panel.append(actions);
    element.append(panel);
  }

  function actionButton(label, run, primary = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    if (primary) button.className = 'primary-action';
    button.addEventListener('click', run);
    return button;
  }

  /** Loading, error and empty widget states explain what happened and offer the next step. */
  function widgetMessage(element, text, actions = [], tone = 'info') {
    element.classList.add('message', `widget-message-${tone}`);
    const body = document.createElement('div');
    body.className = 'widget-message';
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    body.append(paragraph);
    if (actions.length) {
      const buttons = document.createElement('div');
      buttons.className = 'widget-message-actions';
      for (const action of actions) buttons.append(actionButton(action.label, action.run, action.primary));
      body.append(buttons);
    }
    element.replaceChildren(body);
  }

  function applyLayout(element, layout) {
    element.style.gridColumn = `${layout.x + 1} / span ${layout.width}`;
    element.style.gridRow = `${layout.y + 1} / span ${layout.height}`;
  }

  function addLayoutControls(root, element, header, widget, dashboard, onChange) {
    const move = header.querySelector('.widget-drag-handle');
    const edges = { se: 'bottom right corner', e: 'right edge', s: 'bottom edge', w: 'left edge', n: 'top edge', ne: 'top right corner', sw: 'bottom left corner', nw: 'top left corner' };
    const controls = [[move, 'move', '']];
    for (const [edge, label] of Object.entries(edges)) {
      const resize = document.createElement('button');
      resize.type = 'button';
      resize.className = `widget-resize-handle resize-${edge}`;
      resize.dataset.resizeEdge = edge;
      resize.tabIndex = edge === 'se' ? 0 : -1;
      resize.title = `Drag ${label} to resize; Escape cancels`;
      resize.setAttribute('aria-label', `Resize ${widget.title} from ${label}`);
      if (edge === 'se') resize.setAttribute('aria-description', 'Use arrow keys to resize. Drag any edge or corner with the mouse.');
      resize.addEventListener('pointerdown', event => {
        startLayoutGesture(event, 'resize', root, element, resize, widget, dashboard, onChange, edge);
      });
      element.appendChild(resize);
      controls.push([resize, 'resize', edge]);
    }
    header.addEventListener('pointerdown', event => {
      if (event.target.closest('.widget-title, button:not(.widget-drag-handle)')) return;
      startLayoutGesture(event, 'move', root, element, header, widget, dashboard, onChange);
    });
    for (const [handle, mode, edge] of controls) {
      handle.addEventListener('keydown', event => {
        const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (!delta || activeGesture) return;
        event.preventDefault();
        const layout = proposedLayout(widget.layout, mode, delta[0], delta[1], edge);
        if (mode === 'move') layoutEngine.moveInFlow(dashboard.widgets, widget.id, layout);
        else layoutEngine.changeLayout(dashboard.widgets, widget.id, layout);
        onChange();
        const updated = [...root.children].find(child => child.dataset.widgetId === widget.id);
        updated?.querySelector(mode === 'move' ? '.widget-drag-handle' : `[data-resize-edge="${edge}"]`)?.focus();
      });
    }
  }

  function proposedLayout(initial, mode, dx, dy, edge = 'se') {
    return mode === 'move'
      ? layoutEngine.normalizeLayout({ ...initial, x: initial.x + dx, y: initial.y + dy })
      : layoutEngine.resizeLayout(initial, edge, dx, dy);
  }

  function startLayoutGesture(event, mode, root, element, handle, widget, dashboard, onChange, edge = 'se') {
    if (activeGesture || (event.button ?? 0) !== 0 || event.isPrimary === false) return;
    event.preventDefault();
    handle.focus();
    const initial = { ...widget.layout };
    const baseline = dashboard.widgets.map(widget => ({ ...widget, layout: { ...widget.layout } }));
    function planned() {
      const widgets = baseline.map(widget => ({ ...widget, layout: { ...widget.layout } }));
      if (mode === 'move') layoutEngine.moveInFlow(widgets, widget.id, candidate);
      else layoutEngine.changeLayout(widgets, widget.id, candidate);
      return widgets;
    }
    function applyPlan(widgets) {
      for (const item of widgets) {
        const frame = [...root.children].find(child => child.dataset.widgetId === item.id);
        if (frame) applyLayout(frame, item.layout);
      }
    }
    const origin = root.getBoundingClientRect();
    const styles = window.getComputedStyle?.(root);
    const gap = parseFloat(styles?.columnGap) || layoutEngine.GAP;
    const padding = (parseFloat(styles?.paddingLeft) || layoutEngine.GAP)
      + (parseFloat(styles?.paddingRight) || layoutEngine.GAP);
    const pitchX = ((root.clientWidth || origin.width) - padding + gap) / layoutEngine.COLUMNS;
    const pitchY = layoutEngine.ROW_HEIGHT + (parseFloat(styles?.rowGap) || layoutEngine.GAP);
    if (!(pitchX > 0)) return;
    const startX = event.clientX, startY = event.clientY, pointerId = event.pointerId ?? 0;
    const preview = document.createElement('div');
    preview.className = 'widget-layout-preview';
    preview.setAttribute('aria-hidden', 'true');
    applyLayout(preview, initial);
    root.appendChild(preview);
    element.classList.add('widget-layout-active');
    root.classList.add('dashboard-layout-active');
    const previousCursor = root.style.cursor || '';
    root.style.cursor = mode === 'move' ? 'grabbing' : ({ n: 'ns', s: 'ns', e: 'ew', w: 'ew', ne: 'nesw', sw: 'nesw', nw: 'nwse', se: 'nwse' }[edge] + '-resize');
    let candidate = initial, lastPointer = event, dragging = false;
    const scroll = root.closest('.dashboard-workspace');
    const matches = pointer => (pointer.pointerId ?? 0) === pointerId;

    function update(pointer) {
      lastPointer = pointer;
      const current = root.getBoundingClientRect();
      const dx = Math.round((pointer.clientX - startX - current.left + origin.left) / pitchX);
      const dy = Math.round((pointer.clientY - startY - current.top + origin.top) / pitchY);
      const previous = candidate;
      candidate = proposedLayout(initial, mode, dx, dy, edge);
      const widgets = planned(); applyPlan(widgets);
      applyLayout(preview, widgets.find(item => item.id === widget.id).layout);
      if (mode === 'resize') {
        if (candidate.width !== previous.width || candidate.height !== previous.height) {
          chartInstances.get(widget.id)?.resize();
        }
      }
    }

    function finish(commit) {
      if (!activeGesture) return;
      const deferred = pendingRender;
      activeGesture = null;
      pendingRender = null;
      window.clearInterval(scrollTimer);
      document.removeEventListener('pointermove', pointerMove, true);
      document.removeEventListener('pointerup', pointerUp, true);
      document.removeEventListener('pointercancel', pointerCancel, true);
      document.removeEventListener('keydown', keyDown, true);
      window.removeEventListener('blur', windowBlur);
      handle.removeEventListener('lostpointercapture', pointerCancel);
      try { if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId); } catch (error) { /* Disposed native handle. */ }
      preview.remove();
      element.style.transform = '';
      applyLayout(element, initial);
      applyPlan(baseline);
      element.classList.remove('widget-layout-active');
      root.classList.remove('dashboard-layout-active');
      root.style.cursor = previousCursor;
      chartInstances.get(widget.id)?.resize();
      const changed = ['x', 'y', 'width', 'height'].some(key => candidate[key] !== initial[key]);
      if (commit && changed) {
        if (mode === 'move') layoutEngine.moveInFlow(dashboard.widgets, widget.id, candidate);
        else layoutEngine.changeLayout(dashboard.widgets, widget.id, candidate);
        onChange();
      } else if (deferred) { render(deferred); }
    }

    function pointerMove(pointer) {
      if (matches(pointer)) {
        dragging ||= Math.hypot(pointer.clientX - startX, pointer.clientY - startY) >= 3;
        pointer.preventDefault();
        update(pointer);
      }
    }
    function pointerUp(pointer) { if (matches(pointer)) { update(pointer); finish(true); } }
    function pointerCancel(pointer) { if (matches(pointer)) finish(false); }
    function keyDown(key) { if (key.key === 'Escape') { key.preventDefault(); key.stopPropagation(); finish(false); } }
    function windowBlur() { finish(false); }
    const scrollTimer = window.setInterval(() => {
      if (!scroll || !dragging) return;
      const bounds = scroll.getBoundingClientRect();
      const step = (position, start, end) => position < start + 32 ? -16 : position > end - 32 ? 16 : 0;
      const x = scroll.scrollLeft, y = scroll.scrollTop;
      scroll.scrollLeft += step(lastPointer.clientX, bounds.left, bounds.right);
      scroll.scrollTop += step(lastPointer.clientY, bounds.top, bounds.bottom);
      if (x !== scroll.scrollLeft || y !== scroll.scrollTop) update(lastPointer);
    }, 30);
    activeGesture = { cancel: () => finish(false) };
    document.addEventListener('pointermove', pointerMove, true);
    document.addEventListener('pointerup', pointerUp, true);
    document.addEventListener('pointercancel', pointerCancel, true);
    document.addEventListener('keydown', keyDown, true);
    window.addEventListener('blur', windowBlur);
    handle.addEventListener('lostpointercapture', pointerCancel);
    try { handle.setPointerCapture?.(pointerId); } catch (error) { /* Document listeners also cover older SWT browsers. */ }
  }

  function buildHeader(widget, dashboard, onChange, onEdit, onDuplicate) {
    const header = document.createElement('header');
    header.className = 'widget-header';
    const move = document.createElement('button');
    move.type = 'button';
    move.className = 'widget-drag-handle';
    move.textContent = '⠿';
    move.title = 'Drag to move; arrow keys move the widget';
    move.setAttribute('aria-label', `Move ${widget.title}`);
    const title = document.createElement('h3');
    title.className = 'widget-title';
    title.contentEditable = 'true';
    title.spellcheck = false;
    title.textContent = widget.title;
    title.title = 'Click to rename';
    title.addEventListener('blur', () => {
      widget.title = title.textContent.trim().slice(0, 200) || 'Chart';
      widget.titleMode = 'custom';
      onChange();
    });

    const source = document.createElement('span');
    source.className = 'widget-source';
    source.textContent = widget.source.connection || widget.source.name;
    source.title = `Connection: ${widget.source.connection || widget.source.name}`;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.className = 'widget-remove';
    remove.setAttribute('aria-label', `Remove ${widget.title}`);
    remove.title = 'Remove widget';
    remove.addEventListener('click', () => {
      dashboard.widgets = dashboard.widgets.filter(item => item.id !== widget.id);
      onChange();
    });
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'widget-edit';
    edit.textContent = 'Edit';
    edit.setAttribute('aria-label', `Edit ${widget.title}`);
    edit.title = 'Edit SQL, connection and chart';
    edit.addEventListener('click', () => onEdit?.(widget));
    const duplicate = document.createElement('button');
    duplicate.type = 'button';
    duplicate.className = 'widget-duplicate';
    duplicate.textContent = '⧉';
    duplicate.title = 'Duplicate widget';
    duplicate.setAttribute('aria-label', `Duplicate ${widget.title}`);
    duplicate.addEventListener('click', () => onDuplicate?.(widget));
    header.append(move, title, source, edit, ...(onDuplicate ? [duplicate] : []), remove);
    return header;
  }

  function buildFooter(widget, onChange, onRefresh, loading, onCancel, snapshot, loadedAt) {
    const footer = document.createElement('footer');
    footer.className = 'widget-footer';
    const policy = document.createElement('select');
    policy.title = 'Refresh policy';
    policy.setAttribute('aria-label', `Refresh policy for ${widget.title}`);
    policy.append(
      new Option('On result', 'onResult:0'),
      new Option('Manual', 'manual:0'),
      new Option('Every 30 s', 'interval:30'),
      new Option('Every minute', 'interval:60'),
      new Option('Every 5 min', 'interval:300')
    );
    policy.value = `${widget.refreshPolicy.mode}:${widget.refreshPolicy.intervalSeconds}`;
    policy.addEventListener('change', () => {
      const [mode, seconds] = policy.value.split(':');
      widget.refreshPolicy = { mode, intervalSeconds: Number(seconds) };
      onChange();
    });

    const refresh = document.createElement('button');
    refresh.type = 'button';
    refresh.textContent = loading ? 'Stop' : 'Refresh';
    refresh.addEventListener('click', () => loading ? onCancel?.(widget) : onRefresh(widget));

    footer.append(policy, refresh);
    const meta = freshness(snapshot, loadedAt?.(snapshot));
    if (meta) footer.append(meta);
    return footer;
  }

  /** "Updated 14:32 · 1,204 rows", flagged when the widget shows a partial result. */
  function freshness(snapshot, loadedAt) {
    if (!snapshot?.rows) return null;
    const meta = document.createElement('span');
    meta.className = 'widget-meta';
    const parts = [];
    if (loadedAt) parts.push(`Updated ${new Date(loadedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
    parts.push(`${snapshot.rows.length.toLocaleString()} ${snapshot.rows.length === 1 ? 'row' : 'rows'}`);
    meta.textContent = parts.join(' · ');
    if (loadedAt) meta.title = `Data loaded ${new Date(loadedAt).toLocaleString()}`;
    if (snapshot.truncated || snapshot.hasMoreData) {
      const partial = document.createElement('span');
      partial.className = 'widget-partial';
      partial.textContent = 'Partial';
      partial.title = 'The query returned more rows than the chart limit. Aggregate with GROUP BY for complete totals.';
      meta.append(' ', partial);
    }
    return meta;
  }

  function renderWidgetChart(element, widget, state) {
    const { dashboard, activeSnapshot, widgetSnapshot, widgetError, widgetLoading, theme, renderer, onChange } = state;
    const retry = { label: 'Retry', primary: true, run: () => state.onRefresh?.(widget) };
    const edit = { label: 'Edit query', run: () => state.onEdit?.(widget) };
    if (widgetLoading) {
      widgetMessage(element, 'Running query…', [], 'loading');
      return;
    }
    if (widgetError) {
      widgetMessage(element, widgetError, [retry, edit], 'error');
      return;
    }
    const snapshot = widget.source.kind === 'savedQuery' ? widgetSnapshot : activeSnapshot;
    if (snapshot?.rows?.length === 0) {
      widgetMessage(element, 'The query returned no rows.', [edit]);
      return;
    }
    const context = buildContext(widget, dashboard, snapshot, theme);
    if (!context) {
      const waiting = widget.source.kind === 'savedQuery' && !widgetSnapshot;
      widgetMessage(element, waiting
        ? 'Review the SQL, then run this widget to load its data.'
        : 'The returned columns no longer match this chart. Edit the widget to choose them again.',
      waiting ? [{ ...retry, label: 'Review and run' }, edit] : [edit]);
      return;
    }
    let option;
    try { option = window.DBeaverEChartsAnalytics.buildOption(context); }
    catch (error) { widgetMessage(element, error.message, [edit], 'error'); return; }
    const chart = window.echarts.init(element, null, { renderer });
    chartInstances.set(widget.id, chart);
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(() => chart.resize());
      observer.observe(element);
      resizeObservers.set(widget.id, observer);
    }
    chart.setOption(option, { notMerge: true, lazyUpdate: false });
    window.DBeaverEChartsAnalytics.watchViewport(chart, view => {
      widget.chart.viewport = view;
      onChange({ viewport: true });
    });
    if (widget.drillDown.enabled) {
      chart.on('click', event => {
        const map = widget.chart.chartType === 'map' ? window.DBeaverGeoData.infer(widget.chart, snapshot.columns) : null;
        const field = map ? map.label : widget.chart.xColumn;
        const value = map ? event.data?.filterValue : categoryFromEvent(event);
        if (!field || value === undefined) return;
        if (value === null || !map && isOthersBucket(context, value)) return;
        dashboard.filters[field] = value;
        dashboard.variables[field] = value;
        onChange();
      });
    }
  }

  function buildContext(widget, dashboard, snapshot, theme) {
    if (!snapshot?.columns?.length || !snapshot?.rows?.length) return null;
    const xIndex = snapshot.columns.findIndex(column => column.name === widget.chart.xColumn);
    const yIndices = widget.chart.yColumns
      .map(name => snapshot.columns.findIndex(column => column.name === name && column.kind === 'NUMERIC'))
      .filter(index => index >= 0);
    if (widget.chart.chartType !== 'map' && (xIndex < 0 || !yIndices.length)) return null;
    const rows = filterRows(snapshot.rows, snapshot.columns, dashboard.filters);
    const yAxes = Object.fromEntries(yIndices.map(index => [
      index,
      widget.chart.yAxes[snapshot.columns[index].name] === 'right' ? 'right' : 'left'
    ]));
    return {
      rows,
      columns: snapshot.columns,
      rowCount: rows.length,
      xIndex,
      yIndices,
      yAxes,
      chartType: widget.chart.chartType,
      map: widget.chart.map, grouping: widget.chart.grouping, ranking: widget.chart.ranking,
      viewport: widget.chart.viewport, colors: widget.chart.colors, legend: widget.chart.legend,
      dashboard: true,
      marks: widget.chart.marks,
      theme
    };
  }

  function filterRows(rows, columns, filters) {
    const active = Object.entries(filters).map(([name, value]) => ({
      index: columns.findIndex(column => column.name === name),
      value: String(value)
    })).filter(filter => filter.index >= 0);
    if (!active.length) return rows;
    return rows.filter(row => active.every(filter => String(row[filter.index]) === filter.value));
  }

  /*
   * "Others (n)" is a label made up by Top N, not a value in the data, so filtering on it
   * would empty every widget that shares the field. Clicking it does not drill down.
   */
  function isOthersBucket(context, value) {
    const analytics = window.DBeaverEChartsAnalytics;
    if (!analytics.isRankingActive(analytics.normalizeRanking(context.ranking))) return false;
    return analytics.rankedContext(context).othersLabel === value;
  }

  function categoryFromEvent(event) {
    if (Array.isArray(event?.value)) return event.value[0] === undefined ? null : String(event.value[0]);
    if (event?.data && typeof event.data === 'object' && event.data.name !== undefined) return String(event.data.name);
    return event?.name === undefined ? null : String(event.name);
  }

  function renderFilters(root, dashboard, onChange) {
    root.replaceChildren();
    const filters = Object.entries(dashboard.filters);
    root.hidden = !filters.length;
    for (const [name, value] of filters) {
      const token = document.createElement('span');
      token.className = 'filter-token';
      token.append(document.createTextNode(`${name}: ${value}`));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = `Remove ${name} filter`;
      remove.addEventListener('click', () => {
        delete dashboard.filters[name];
        delete dashboard.variables[name];
        onChange();
      });
      token.appendChild(remove);
      root.appendChild(token);
    }
  }

  function dispose() {
    pendingRender = null;
    activeGesture?.cancel();
    for (const observer of resizeObservers.values()) observer.disconnect();
    resizeObservers.clear();
    for (const chart of chartInstances.values()) chart.dispose();
    chartInstances.clear();
  }

  window.DBeaverEChartsDashboard = Object.freeze({
    withoutSessions,
    duplicateWidget,
    isOthersBucket,
    SCHEMA_VERSION,
    createDashboard,
    createWidget,
    buildContext,
    filterRows,
    dispose,
    normalizeDashboard,
    portableDashboard,
    render
  });
})();
