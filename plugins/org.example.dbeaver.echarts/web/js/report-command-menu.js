(() => {
  'use strict';

  /*
   * Type-ahead command palette for the Report Designer ("/" on the sheet, Ctrl+K style search).
   * Entries are { id, label, icon?, description?, keywords?, group?, searchOnly? }.
   * Typing ranks the best matches first: exact name, name prefix, word prefix, keyword prefix,
   * substring and finally letters in order ("sqtb" → "SQL table"). Accents and case are ignored.
   */
  const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();

  const FUZZY = 6;
  /** Score one query token against an entry; lower is better, Infinity means no match. */
  function tokenScore(token, label, words, keywords) {
    if (label === token) return 0;
    if (label.startsWith(token)) return 1;
    if (words.some(word => word.startsWith(token))) return 2;
    if (keywords.some(word => word.startsWith(token))) return 3;
    if (label.includes(token)) return 4;
    if (keywords.some(word => word.includes(token))) return 5;
    return token.length > 1 && subsequence(token, label) ? FUZZY : Infinity;
  }
  function subsequence(token, text) {
    let position = 0;
    for (const character of token) {
      position = text.indexOf(character, position);
      if (position < 0) return false;
      position++;
    }
    return true;
  }

  /** Entries that match every word of the query, best first; an empty query keeps the catalog order. */
  function rank(entries, query) {
    const tokens = fold(query).split(/\s+/).filter(Boolean);
    if (!tokens.length) return entries.filter(entry => !entry.searchOnly);
    const scored = entries.map((entry, order) => {
      const label = fold(entry.label), words = label.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      const keywords = fold(entry.keywords).split(/\s+/).filter(Boolean);
      const score = tokens.reduce((total, token) => total + tokenScore(token, label, words, keywords), 0);
      return { entry, order, score };
    }).filter(item => Number.isFinite(item.score));
    // Letters-in-order matches are a fallback: they only show when nothing matches more directly.
    const direct = scored.filter(item => item.score < FUZZY * tokens.length);
    return (direct.length ? direct : scored)
      .sort((left, right) => left.score - right.score || left.order - right.order)
      .map(item => item.entry);
  }

  /** Character ranges of the label to highlight for the query (contiguous match, else letters in order). */
  function highlights(label, query) {
    const text = [...label].map(fold).join(''), marked = new Set();
    for (const token of fold(query).split(/\s+/).filter(Boolean)) {
      const wordStart = text.search(new RegExp(`(?<![\\p{L}\\p{N}])${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u'));
      const start = wordStart >= 0 ? wordStart : text.indexOf(token);
      if (start >= 0) { for (let i = start; i < start + token.length; i++) marked.add(i); continue; }
      // Keyword-only matches ("barras" → Bar chart) highlight nothing rather than stray letters.
      const letters = [];
      let position = 0;
      for (const character of token) {
        position = text.indexOf(character, position);
        if (position < 0) break;
        letters.push(position++);
      }
      if (letters.length === token.length) letters.forEach(index => marked.add(index));
    }
    return marked;
  }
  function markedLabel(label, query) {
    const marked = highlights(label, query), fragment = document.createDocumentFragment();
    let run = '', runMarked = false;
    const flush = () => {
      if (!run) return;
      if (runMarked) { const mark = document.createElement('mark'); mark.textContent = run; fragment.append(mark); }
      else fragment.append(document.createTextNode(run));
      run = '';
    };
    [...label].forEach((character, index) => {
      if (marked.has(index) !== runMarked) { flush(); runMarked = marked.has(index); }
      run += character;
    });
    flush();
    return fragment;
  }

  let active = null;
  function close(restore = false) {
    const previous = active; active = null;
    if (!previous) return;
    previous.panel.remove(); document.removeEventListener('pointerdown', previous.outside, true);
    if (!restore) return;
    if (previous.onCancel) previous.onCancel();
    else if (previous.origin?.isConnected) previous.origin.focus();
  }

  function open({ title, entries, anchor, choose, action = 'Insert', prefix = '', placeholder = '', onCancel = null }) {
    close();
    const origin = document.activeElement, panel = document.createElement('div');
    panel.className = 'report-command-menu'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', title);
    const field = document.createElement('div'), search = document.createElement('input');
    const list = document.createElement('div'), hint = document.createElement('div');
    field.className = 'report-command-field';
    if (prefix) {
      const mark = document.createElement('span');
      mark.className = 'report-command-prefix'; mark.textContent = prefix; mark.setAttribute('aria-hidden', 'true');
      field.append(mark);
    }
    search.type = 'search'; search.placeholder = placeholder || title; search.setAttribute('aria-label', title);
    search.autocomplete = 'off'; search.spellcheck = false;
    search.setAttribute('role', 'combobox'); search.setAttribute('aria-expanded', 'true'); search.setAttribute('aria-autocomplete', 'list');
    list.id = 'reportCommandOptions'; list.setAttribute('role', 'listbox'); search.setAttribute('aria-controls', list.id);
    hint.className = 'report-command-hint';
    hint.textContent = `↑↓ Choose · Enter/Tab ${action} · Esc Close`;
    field.append(search);
    panel.append(field, list, hint); document.body.append(panel);

    let matching = [], options = [], index = 0;
    function pick(entry) { close(); choose(entry.id); }
    function setActive(next) {
      if (!options.length) return;
      index = (next + options.length) % options.length;
      options.forEach((option, i) => option.setAttribute('aria-selected', String(i === index)));
      search.setAttribute('aria-activedescendant', options[index].id);
      options[index].scrollIntoView({ block: 'nearest' });
    }
    function render() {
      const query = search.value.trim();
      matching = rank(entries, query); options = []; index = 0; list.replaceChildren();
      let group = null;
      matching.forEach((entry, i) => {
        // Group headings help browsing; a typed query shows one ranked list.
        if (!query && entry.group && entry.group !== group) {
          group = entry.group;
          const heading = document.createElement('div');
          heading.className = 'report-command-group'; heading.setAttribute('role', 'presentation'); heading.textContent = group;
          list.append(heading);
        }
        const option = document.createElement('button'); option.type = 'button'; option.tabIndex = -1;
        option.id = `reportCommandOption-${i}`; option.setAttribute('role', 'option');
        const icon = document.createElement('span'); icon.className = 'report-command-icon'; icon.setAttribute('aria-hidden', 'true'); icon.textContent = entry.icon || '';
        const text = document.createElement('span'); text.className = 'report-command-text';
        const name = document.createElement('span'); name.className = 'report-command-label'; name.append(markedLabel(entry.label, query));
        text.append(name);
        if (entry.description) {
          const description = document.createElement('span');
          description.className = 'report-command-description'; description.textContent = entry.description;
          text.append(description);
        }
        option.append(icon, text);
        option.addEventListener('click', () => pick(entry));
        option.addEventListener('pointermove', () => { if (index !== i) setActive(i); });
        options.push(option); list.append(option);
      });
      if (!options.length) {
        const empty = document.createElement('p'); empty.className = 'report-command-empty';
        empty.textContent = `Nothing matches “${query}”. Try another word or press Esc.`;
        list.append(empty);
        search.setAttribute('aria-activedescendant', '');
      } else setActive(0);
    }
    search.addEventListener('input', render);
    panel.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); return; }
      if (event.target !== search) return;
      const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 5, PageUp: -5 }[event.key];
      if (step) {
        // Arrows wrap around; Page keys stop at the first or last match.
        event.preventDefault(); event.stopPropagation();
        setActive(Math.abs(step) > 1 ? Math.max(0, Math.min(options.length - 1, index + step)) : index + step);
      }
      else if (event.key === 'Enter' || event.key === 'Tab' && !event.shiftKey) {
        event.preventDefault(); event.stopPropagation(); if (matching[index]) pick(matching[index]);
      } else if (event.key === 'Backspace' && prefix && !search.value) {
        // Deleting past the empty query removes the "/", as in chat composers.
        event.preventDefault(); event.stopPropagation(); close(true);
      }
    });
    const outside = event => { if (!panel.contains(event.target)) close(); };
    panel.addEventListener('focusout', () => queueMicrotask(() => { if (active?.panel === panel && !panel.contains(document.activeElement)) close(); }));
    active = { panel, origin, outside, onCancel }; document.addEventListener('pointerdown', outside, true);
    render();
    const bounds = anchor || origin?.getBoundingClientRect() || { left: 24, bottom: 120, top: 120 };
    panel.style.left = `${Math.max(8, Math.min(bounds.left, innerWidth - panel.offsetWidth - 8))}px`;
    // Open above the anchor when there is no room below it.
    const below = bounds.bottom + 4, above = bounds.top - panel.offsetHeight - 4;
    panel.style.top = `${below + panel.offsetHeight > innerHeight - 8 && above >= 8 ? above : Math.max(8, Math.min(below, innerHeight - panel.offsetHeight - 8))}px`;
    search.focus();
  }
  window.DBeaverReportCommandMenu = Object.freeze({ open, close, rank, isOpen: () => Boolean(active) });
})();
