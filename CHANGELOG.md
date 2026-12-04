# Changelog

## Unreleased

- Show key figures above the result chart (total, average, min, max, rows and
  the latest date compared with the previous one) with a **Partial** badge when
  the figures do not cover every row. **Display → Show key figures** hides them.
- Detect results that DBeaver has not fetched completely and offer
  **Fetch all rows** (DBeaver's own confirmation applies) instead of charting
  the first segment silently.
- Suggest an aggregate when the category repeats: a date with three sites now
  draws one line per site instead of a zigzag. The notice explains the change
  and **Show raw rows** reverts it; saved charts are never regrouped.
- Add **Group & sort**: order categories by value or name and keep the Top
  5/10/20/50 with the rest folded into **Others**. Available in result charts,
  dashboard widgets and report charts, persisted in dashboard and report files.
- Draw line and area series in axis order when SQL returns unordered rows.
- Format numbers (grouped digits, compact axes such as 12.5 k) and SQL dates
  in axes, legends and tooltips; data values stay raw for filters and drill-down.
- Add **View data** to chart toolbars: a table of the plotted, grouped values.
- Add **Add to dashboard** in the result chart, an actionable empty dashboard,
  widget **Duplicate**, "Updated hh:mm · n rows" freshness with partial-result
  flags, and **Retry** / **Edit query** on widget errors. Duplicates reuse the
  loaded data but still need their own SQL review before running.
- Make the Report Designer **/** menu a type-ahead palette: best matches first
  with the matched letters highlighted, descriptions, English and Spanish search
  words (`/tabla`, `/gráfico`, `/fecha`), chart presets (`/pie`, `/barras`),
  **Tab** to insert and **Backspace** on an empty search to cancel. Typing **/**
  on an empty line of a paragraph inserts the component right below it.
- Hide result-chart controls in dashboard view and fit the dashboard toolbar in
  two rows; fix "1 queries" wording and the stale dashboard status in chart view.
- Keep the query-controls test compatible with DBeaver 26.2.5, which removed
  `DBPApplicationWorkbench`.

## 0.6.8 — 2026-10-29

- Zoom Report Designer with Ctrl+wheel while retaining ordinary scrolling and
  the chart's own zoom range; preserve the pointer anchor within scroll bounds.
- Type at the horizontal blank-sheet caret, open a searchable component menu
  with `/`, and navigate/find components without replacing native text shortcuts.
- Pull connected charts upward when moving an inserted component into blank space.
- Replace the primary Y measure from its selector; keep multi-measure selection
  in Series. Group loaded rows by date/category and optionally split by site,
  with sum/average/count/min/max and matching report/export options.
- Allow explicit use of an open editor execution context for temporary tables,
  with runtime-only bindings, approval invalidation, serialized refresh and
  ownership of the editor connection/transaction preserved.
- Document CLI generation and mail delivery feasibility; no CLI or automatic mail
  transport is shipped by this change.

## 0.6.7 beta — 2026-10-16

- Replace global Eclipse key-filter suppression with browser-scoped editing
  commands and tracked focus. Native editor shortcuts remain under DBeaver control.
- Add a BeaverCanvas launcher to the right workbench trim with new/open dashboard
  and Report Designer actions. New dashboards no longer need an initial SQL result.
- Put chart configuration and query refresh on each report component; reuse saved
  queries and keep legend/colors inside the Query / Data / Chart editor.
- Edit paragraphs/headings directly and click blank sheet space then type to add
  a paragraph, with document undo/redo and plain-text persistence/export.
- Keep adjacent resize handles from intercepting the selected component's move
  handle, and retain the active drag gesture while crossing other charts.
- Persist date/category zoom and map zoom/center through edits, save/reopen,
  dashboard conversion, preview and HTML/email rendering.
- Give pie charts one explicit value, hide meaningless axes and format numeric
  tooltips without floating-point display artifacts.
- Add version-tag release automation, Windows/Linux gates, verified artifact
  publication and a manual dry-run mode without overwriting published releases.

## 0.6.6 beta — 2026-10-15

- Route focused SWT browser shortcuts to BeaverCanvas and restore the workbench
  key filter on blur/disposal; preserve native text editing in Query.
- Generate widget titles from selected fields until the user chooses a custom title.
- Transfer displayed dashboard results and filters into Report Designer without
  executing SQL or persisting runtime rows/approval in templates.
- Add bounded dashboard undo/redo and both Ctrl+Y/Ctrl+Shift+Z; reuse matching
  preview data when undoing query changes in dashboards and reports.
- Update numeric page/component properties on input while retaining field focus.
- Reorder crossed rows during chart dragging with identical preview/drop plans;
  fill the vacated row, retain section boundaries, and cancel with Escape.
- Configure maps with separate latitude/longitude, paired coordinates or
  GeoJSON/WKT points; choose point names, measures and tooltip fields explicitly.
- Retain the previous query result and its SQL in Data while editing/running a
  replacement query; failed/cancelled previews do not discard the reference data.

- Fit new SQL tables to their height, with a fixed maximum option for existing
  layouts; keep pagination complete and independent of designer zoom.
- Preserve the exact designer table page, formatting and totals in preview,
  interactive HTML, static HTML and EML instead of recalculating fewer rows.
- Allow empty recipients for unsent drafts, expose validation errors above the
  preview, and defer native export/save dialogs until the browser callback returns.
  Keep the composition form on cancellation/error and acknowledge saved files.
- Prepare the 0.6.4 preview installer with browser and native EML regressions.
- Fix native SWT/Edge startup when opening Report Designer from a chart or
  dashboard: defer workbench view/editor creation until BrowserFunction returns.
  Apply the same protection to New report and opening report/dashboard files.
- Add a native SWT browser regression for callback-driven creation of a second
  Report Designer and ignoring queued actions after the source is disposed.
- Prepare a 0.6.3 preview installer, preserving the previous 0.6.2 archive.
- Simplify Report Designer actions into File, Layout, Data and Export groups;
  keep Save, Refresh data and Preview layout visible with explicit SQL behavior.
- Guide chart setup through Query, Data and Chart, with keyboard navigation,
  preserved drafts, inferred columns and cancellation available in every step.
- Add actionable empty reports, show content/data properties before collapsible
  appearance/layout controls, and improve label readability and narrow layouts.
- Refine the 16–32px BeaverCanvas icons to retain the analyst's tail, suit, blue
  tie and tooth alongside pie/bar charts; regenerate the 150%/200% UI variants.

## 0.6.1 beta — 2026-10-10

- Rename the public product to **BeaverCanvas Plugin for DBeaver Desktop**, focused
  on SQL dashboards and a visual report designer. Update installer, preferences,
  result tab, dialogs, About page, documentation and public packaging names.
- Add an editable vector beaver/dashboard illustration, a simplified small-size
  mark and transparent PNGs, including Eclipse high-DPI variants.
- Preserve bundle/feature/extension IDs, preferences, JSON markers, schema versions,
  file extensions, SQL companion headers and existing workspace folders.
- Add a checksum-pinned upgrade test from the actual published 0.6.0 beta alongside
  the existing 0.5.0 baseline. Historical releases remain unchanged.
- Publish under `michaaels/beavercanvas`; update project links and public description.

## 0.6.0 beta — 2026-10-10

- Diseñador visual con gráficos, KPIs, tablas, imágenes y secciones; plantillas
  JSON/SQL, fuentes compartidas o independientes y parámetros JDBC.
- Arrastre con vista previa del desplazamiento de los demás componentes,
  recuperación de espacios, zoom y deshacer/rehacer.
- HTML offline y borradores EML con imágenes CID; vista previa debajo del formulario
  y tablas limitadas a su página y altura configuradas.
- Dashboard con SQL y conexión por gráfico, editor de widgets y tamaño desde todos
  los bordes y esquinas; toolbar simplificada y correcciones de etiquetas.
- Más variantes de gráficos: barras horizontales, barras apiladas y áreas apiladas.
- Puente SWT asíncrono compatible con WebKit; pruebas de navegador e instalación Linux.
- Persistencia compartida, validación de plantillas organizada por responsabilidad
  y pruebas de colisiones SQL, escritura fallida y configuración de tablas.
- README con capturas y guía de instalación del release.

Entrega beta: paquete sin firma. Se probaron DBeaver Community 26.2.2 Windows/Linux
x86_64 y consultas SQLite/MariaDB en escenarios de prueba. macOS, aceptación en
clientes Outlook y certificación completa de drivers quedan pendientes. Consulta
[compatibilidad](docs/COMPATIBILITY.md) y [producción](docs/PRODUCTION-READINESS.md).
