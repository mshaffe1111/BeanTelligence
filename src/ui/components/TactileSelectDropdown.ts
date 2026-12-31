/**
 * BeanTelligence — Reusable Custom Tactile Searchable Dropdown (`TactileSelectDropdown`)
 * ZERO native `<select>` elements (BT-078 compliant)!
 *
 * Supports:
 *  - Single-choice (`Roaster`, `Origin / Country`, `Region`) AND Multi-choice (`Varietal`, `Tasting Notes`)
 *  - Grouped option headers (`Your Saved Options`, `Regions in Ethiopia`, `All Specialty Options`)
 *  - Instant type-to-filter search + inline `+ Use "<custom>"` custom entry fallback
 *  - Full keyboard accessibility (`ArrowDown` / `ArrowUp` / `Enter` / `Escape`) & `>= 44px` touch rows
 *  - Clean `dispose()` teardown with zero leaked document listeners
 */

import { renderUiIcon } from '../icons/customIcons.ts';
import { escapeHtml } from '../utils/formatters.ts';
import { setModalOverlayState } from '../utils/sprint16PalateHelpers.ts';

function foldDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0111/g, 'd')
    .replace(/\u0110/g, 'D')
    .trim()
    .toLowerCase();
}

export interface TactileSelectOption {
  readonly value: string;
  readonly label?: string;
  readonly hint?: string;
}

export interface TactileSelectGroup {
  readonly heading: string;
  readonly options: readonly TactileSelectOption[];
}

export interface TactileSelectDropdownOptions {
  readonly id?: string;
  readonly label: string;
  readonly placeholder: string;
  readonly searchPlaceholder?: string;
  readonly multi?: boolean;
  readonly allowCustom?: boolean;
  readonly compactTrigger?: boolean;
  readonly triggerLabelOverride?: string;
  readonly groups: readonly TactileSelectGroup[];
  readonly onChange: (values: string[]) => void;
}

export interface TactileSelectDropdownController {
  readonly element: HTMLElement;
  setGroups(groups: readonly TactileSelectGroup[]): void;
  setSelected(values: readonly string[]): void;
  getSelected(): string[];
  open(): void;
  close(): void;
  dispose(): void;
}

export function createTactileSelectDropdown(
  opts: TactileSelectDropdownOptions,
): TactileSelectDropdownController {
  const root = document.createElement('div');
  root.className = opts.compactTrigger
    ? 'bt-tactile-select bt-tactile-select--compact'
    : 'bt-tactile-select';
  root.dataset.tactileSelect = opts.id || '1';

  const uid = `bt-tsel-${Math.random().toString(36).slice(2, 7)}`;
  const searchId = `${uid}-search`;
  const listId = `${uid}-list`;

  let isOpen = false;
  let groups: readonly TactileSelectGroup[] = opts.groups;
  let selected: string[] = [];
  let query = '';
  let highlightedIdx = -1;

  root.innerHTML = `
    <button
      type="button"
      class="${opts.compactTrigger ? 'bt-tactile-select__pill-trigger' : 'bt-tactile-select__trigger'}"
      role="combobox"
      aria-haspopup="listbox"
      aria-expanded="false"
      aria-controls="${listId}"
      aria-label="${escapeHtml(opts.label)}"
      ${opts.id ? `id="${escapeHtml(opts.id)}"` : ''}
      data-tsel-trigger="1"
    >
      <span class="bt-tactile-select__value" data-tsel-value="1">${escapeHtml(opts.triggerLabelOverride || opts.placeholder)}</span>
      <span class="bt-tactile-select__chev" aria-hidden="true">${renderUiIcon('chevronDown', { size: 15 })}</span>
    </button>
  `;

  // BT-113: Mount backdrop & dialog inside a portal attached directly to document.body while open
  // so 3D-transformed ancestors (e.g. .bt-bag-flip-card preserve-3d) never trap position:fixed!
  const portalHost = document.createElement('div');
  portalHost.className = 'bt-tactile-select__portal';
  portalHost.dataset.tselPortal = opts.id || '1';
  portalHost.innerHTML = `
    <div class="bt-tactile-select__backdrop kp-hidden" data-tsel-backdrop="1" aria-hidden="true"></div>

    <div class="bt-tactile-select__popover kp-hidden" role="dialog" aria-modal="true" aria-label="${escapeHtml(opts.label)}" data-tsel-panel="1">
      <div class="bt-tactile-select__head">
        <strong class="bt-tactile-select__title">${escapeHtml(opts.label)}</strong>
        <div class="bt-tactile-select__head-actions">
          <button type="button" class="bt-quiet-link kp-hidden" data-tsel-clear="1">Clear</button>
          <button type="button" class="bt-icon-action" data-tsel-close="1" aria-label="Close ${escapeHtml(opts.label)}">
            ${renderUiIcon('close', { size: 18 })}
          </button>
        </div>
      </div>

      <div class="bt-search-bar">
        <span class="bt-search-bar__icon">${renderUiIcon('search', { size: 17 })}</span>
        <label class="kp-sr-only" for="${searchId}">Search ${escapeHtml(opts.label)}</label>
        <input id="${searchId}" class="kp-input" type="search" placeholder="${escapeHtml(opts.searchPlaceholder || 'Filter or type custom...')}" autocomplete="off" />
      </div>

      <div id="${listId}" class="bt-tactile-select__list" role="listbox" ${opts.multi ? 'aria-multiselectable="true"' : ''} aria-label="${escapeHtml(opts.label)}" data-tsel-list="1"></div>

      <div class="bt-tactile-select__foot">
        <button type="button" class="bt-btn bt-btn--forest bt-btn--compact" style="width:100%;" data-tsel-close="1">
          <span>Done</span>
        </button>
      </div>
    </div>
  `;

  const triggerBtn = root.querySelector('[data-tsel-trigger]') as HTMLButtonElement;
  const valueEl = root.querySelector('[data-tsel-value]') as HTMLElement;
  const backdropEl = portalHost.querySelector('[data-tsel-backdrop]') as HTMLElement;
  const panelEl = portalHost.querySelector('[data-tsel-panel]') as HTMLElement;
  const clearBtn = portalHost.querySelector('[data-tsel-clear]') as HTMLButtonElement;
  const searchInput = portalHost.querySelector(`#${searchId}`) as HTMLInputElement;
  const listEl = portalHost.querySelector('[data-tsel-list]') as HTMLElement;

  const isSelectedVal = (val: string): boolean => {
    const low = foldDiacritics(val);
    return selected.some((s) => foldDiacritics(s) === low);
  };

  const labelForValue = (val: string): string => {
    const low = foldDiacritics(val);
    for (const grp of groups) {
      for (const opt of grp.options) {
        if (foldDiacritics(opt.value) === low) {
          return opt.label || opt.value;
        }
      }
    }
    return val;
  };

  const renderTrigger = (): void => {
    clearBtn.classList.toggle('kp-hidden', selected.length === 0);
    if (opts.compactTrigger && opts.triggerLabelOverride) {
      valueEl.textContent = opts.triggerLabelOverride;
      triggerBtn.classList.toggle('has-value', selected.length > 0);
      return;
    }
    if (selected.length === 0) {
      valueEl.textContent = opts.placeholder;
      triggerBtn.classList.remove('has-value');
    } else {
      const displayLabels = selected.map(labelForValue);
      if (opts.multi && displayLabels.length > 2) {
        valueEl.textContent = `${displayLabels.slice(0, 2).join(', ')} (+${displayLabels.length - 2})`;
      } else {
        valueEl.textContent = displayLabels.join(', ');
      }
      triggerBtn.classList.add('has-value');
    }
  };

  const renderList = (): void => {
    const q = query.trim();
    const qNorm = foldDiacritics(q);
    const seen = new Set<string>();
    const renderedSections: string[] = [];
    let exactMatch = false;

    for (const grp of groups) {
      const matched: TactileSelectOption[] = [];
      for (const opt of grp.options) {
        const key = foldDiacritics(opt.value);
        if (!key || seen.has(key)) continue;
        const hay = foldDiacritics(`${opt.label || opt.value} ${opt.value} ${opt.hint || ''}`);
        if (qNorm && !hay.includes(qNorm)) continue;
        if (key === qNorm) exactMatch = true;
        seen.add(key);
        matched.push(opt);
      }
      if (matched.length === 0) continue;
      renderedSections.push(`
        <div class="bt-cp-tier-head">${escapeHtml(grp.heading)} (${matched.length})</div>
        ${matched
          .map((opt) => {
            const picked = isSelectedVal(opt.value);
            return `
              <button type="button" class="bt-tactile-select__opt ${picked ? 'is-selected' : ''}" role="option" aria-selected="${picked ? 'true' : 'false'}" data-tsel-pick="${escapeHtml(opt.value)}">
                <span class="bt-tactile-select__opt-main">
                  <span class="bt-tactile-select__opt-label">${escapeHtml(opt.label || opt.value)}</span>
                  ${opt.hint ? `<span class="bt-tactile-select__opt-hint">${escapeHtml(opt.hint)}</span>` : ''}
                </span>
                ${picked ? `<span class="bt-tactile-select__check" aria-hidden="true">${renderUiIcon('check', { size: 15 })}</span>` : ''}
              </button>
            `;
          })
          .join('')}
      `);
    }

    if (opts.allowCustom !== false && q.length > 0 && !exactMatch) {
      renderedSections.unshift(`
        <button type="button" class="bt-tactile-select__opt bt-tactile-select__opt--custom" role="option" aria-selected="false" data-tsel-pick="${escapeHtml(q)}">
          <span class="bt-tactile-select__opt-main">
            <span class="bt-tactile-select__opt-label">+ Use &ldquo;${escapeHtml(q)}&rdquo;</span>
            <span class="bt-tactile-select__opt-hint">Custom entry</span>
          </span>
        </button>
      `);
    }

    if (renderedSections.length === 0) {
      listEl.innerHTML =
        '<p class="kp-hint" style="padding:12px 6px;">No matching options. Type any custom value above to use it.</p>';
    } else {
      listEl.innerHTML = renderedSections.join('');
    }
    highlightedIdx = -1;
  };

  const mountPortal = (): void => {
    const body = root.ownerDocument?.body ?? document.body;
    if (body && portalHost.parentElement !== body) {
      body.appendChild(portalHost);
    }
  };

  const unmountPortal = (): void => {
    if (portalHost.parentElement) {
      portalHost.remove();
    }
  };

  const modalOwnerId = `tactile-select-${uid}`;

  const setOpenState = (next: boolean, restoreFocus = false): void => {
    isOpen = next;
    triggerBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
    panelEl.classList.toggle('kp-hidden', !next);
    backdropEl.classList.toggle('kp-hidden', !next);
    setModalOverlayState(modalOwnerId, next, () => {
      isOpen = false;
      triggerBtn.setAttribute('aria-expanded', 'false');
      panelEl.classList.add('kp-hidden');
      backdropEl.classList.add('kp-hidden');
      unmountPortal();
    });
    if (next) {
      mountPortal();
      query = '';
      searchInput.value = '';
      renderList();
      // BT-206: Never auto-focus search on mobile phones so Gboard doesn't crush the dialog
      if (typeof window !== 'undefined' && window.innerWidth > 820) {
        searchInput.focus();
      }
    } else {
      unmountPortal();
      if (restoreFocus && triggerBtn.isConnected) {
        triggerBtn.focus();
      }
    }
  };

  const pickValue = (val: string): void => {
    const clean = val.trim();
    if (!clean) return;
    if (opts.multi) {
      const low = foldDiacritics(clean);
      if (selected.some((s) => foldDiacritics(s) === low)) {
        selected = selected.filter((s) => foldDiacritics(s) !== low);
      } else {
        selected = [...selected, clean];
      }
      renderTrigger();
      renderList();
      opts.onChange([...selected]);
    } else {
      selected = [clean];
      renderTrigger();
      setOpenState(false, true);
      opts.onChange([...selected]);
    }
  };

  const onSearch = (): void => {
    query = searchInput.value;
    renderList();
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-tsel-trigger]')) {
      setOpenState(!isOpen);
      return;
    }

    if (target.closest('[data-tsel-close], [data-tsel-backdrop]')) {
      setOpenState(false, true);
      return;
    }

    if (target.closest('[data-tsel-clear]')) {
      selected = [];
      renderTrigger();
      renderList();
      opts.onChange([]);
      if (!opts.multi) setOpenState(false, true);
      return;
    }

    const optBtn = target.closest<HTMLElement>('[data-tsel-pick]');
    if (optBtn && optBtn.dataset.tselPick) {
      pickValue(optBtn.dataset.tselPick);
    }
  };

  const onDocClick = (ev: Event): void => {
    if (!isOpen) return;
    const target = ev.target as Node | null;
    if (target && !root.contains(target) && !portalHost.contains(target)) {
      setOpenState(false, false);
    }
  };

  const onRouteChange = (): void => {
    if (isOpen) {
      setOpenState(false, false);
    }
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (!isOpen) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      setOpenState(false, true);
      return;
    }
    const items = [...listEl.querySelectorAll<HTMLButtonElement>('[data-tsel-pick]')];
    if (items.length === 0) return;

    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      highlightedIdx = (highlightedIdx + 1) % items.length;
      items[highlightedIdx].focus();
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      highlightedIdx = (highlightedIdx - 1 + items.length) % items.length;
      items[highlightedIdx].focus();
    } else if (ev.key === 'Enter' && document.activeElement === searchInput) {
      ev.preventDefault();
      items[0].click();
    }
  };

  searchInput.addEventListener('input', onSearch);
  root.addEventListener('click', onClick);
  portalHost.addEventListener('click', onClick);
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onKeyDown);
  window.addEventListener('hashchange', onRouteChange);
  renderTrigger();

  return {
    element: root,
    setGroups(nextGroups: readonly TactileSelectGroup[]): void {
      groups = nextGroups;
      renderTrigger();
      if (isOpen) renderList();
    },
    setSelected(values: readonly string[]): void {
      selected = values.map((v) => v.trim()).filter(Boolean);
      renderTrigger();
      if (isOpen) renderList();
    },
    getSelected(): string[] {
      return [...selected];
    },
    open(): void {
      setOpenState(true);
    },
    close(): void {
      setOpenState(false);
    },
    dispose(): void {
      setOpenState(false, false);
      searchInput.removeEventListener('input', onSearch);
      root.removeEventListener('click', onClick);
      portalHost.removeEventListener('click', onClick);
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('hashchange', onRouteChange);
    },
  };
}
