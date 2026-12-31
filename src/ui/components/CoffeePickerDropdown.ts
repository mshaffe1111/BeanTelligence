/**
 * BeanTelligence — Reusable 190-Coffee-Proof Searchable Coffee Dropdown / Bottom Sheet
 * Powered by canonical `rankCoffeesForPicker` from `src/core/coffeePicker.ts`.
 *  - Zero row-overlap even on 60+ char single-origin coffee names (`height: auto`, `align-items: flex-start`)
 *  - Surfaces saved price & remaining grams (`$27 · 280g left`) when present (BT-026)
 *  - Inline Edit, Mark Finished / Active, and 2-tap Delete actions (BT-023)
 */

import {
  rankCoffeesForPicker,
  type CoffeeBag,
  type CoffeePickerFilter,
  type CoffeePickerItem,
  type TastingRecord,
} from '../../core/index.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import {
  escapeHtml,
  formatProcessLabel,
  formatRoastLabel,
  normalizeBagNotes,
  renderBotanicalFlavorMark,
  renderRoastToneBar,
} from '../utils/formatters.ts';

export interface CoffeePickerDropdownController {
  readonly element: HTMLElement;
  update(
    coffees: readonly CoffeeBag[],
    tastings: readonly TastingRecord[],
    activeCoffeeId: string | null,
  ): void;
  close(): void;
  dispose(): void;
}

function formatPickerHint(hintLabel: string): string {
  return hintLabel.replace(/\u2605/g, ' / 5');
}

function formatBagInventoryMeta(coffee: CoffeeBag): string {
  const parts: string[] = [];
  if (typeof coffee.price === 'number' && Number.isFinite(coffee.price) && coffee.price > 0) {
    const sym = coffee.currency && coffee.currency !== 'USD' ? `${coffee.currency} ` : '$';
    parts.push(`${sym}${coffee.price % 1 === 0 ? coffee.price.toFixed(0) : coffee.price.toFixed(2)}`);
  }
  if (
    !coffee.finished &&
    typeof coffee.remainingG === 'number' &&
    Number.isFinite(coffee.remainingG) &&
    coffee.remainingG > 0
  ) {
    parts.push(`${Math.round(coffee.remainingG)}g left`);
  } else if (
    typeof coffee.bagWeightG === 'number' &&
    Number.isFinite(coffee.bagWeightG) &&
    coffee.bagWeightG > 0
  ) {
    parts.push(`${Math.round(coffee.bagWeightG)}g bag`);
  }
  return parts.join(' · ');
}

export function createCoffeePickerDropdown(options: {
  label: string;
  compact?: boolean;
  onSelectCoffee: (coffeeId: string) => void;
  onAddNewCoffee: () => void;
  onEditCoffee?: (bag: CoffeeBag) => void;
  onToggleBagFinished?: (coffeeId: string) => void;
  onDeleteCoffee?: (coffeeId: string) => void;
}): CoffeePickerDropdownController {
  const root = document.createElement('div');
  root.className = options.compact ? 'bt-coffee-picker bt-coffee-picker--compact' : 'bt-coffee-picker';
  root.dataset.coffeePicker = '1';

  let open = false;
  let query = '';
  let filter: CoffeePickerFilter = 'all';
  let confirmDeleteId: string | null = null;
  let latestCoffees: readonly CoffeeBag[] = [];
  let latestTastings: readonly TastingRecord[] = [];
  let latestActiveId: string | null = null;

  const searchId = `bt-cp-search-${Math.random().toString(36).slice(2, 7)}`;

  root.innerHTML = `
    <span class="kp-label">${escapeHtml(options.label)}</span>
    <button type="button" class="bt-coffee-picker__trigger" data-cp-toggle="1" aria-expanded="false" aria-haspopup="listbox">
      <span data-cp-mark="1"></span>
      <span class="bt-coffee-picker__summary" data-cp-summary="1"></span>
      <span class="bt-coffee-picker__switch">
        <span data-cp-switch-text="1">Switch</span>
        ${renderUiIcon('chevronDown', { size: 18 })}
      </span>
    </button>

    <div class="bt-selected-bag-bar kp-hidden" data-cp-selected-bar="1"></div>

    <div class="bt-cp-backdrop kp-hidden" data-cp-backdrop="1"></div>
    <div class="bt-coffee-picker__dropdown kp-hidden" data-cp-panel="1" role="dialog" aria-label="Choose a saved coffee">
      <div class="bt-row bt-row--between">
        <strong style="font-family:var(--font-display);font-size:1.05rem;">Your coffees</strong>
        <button type="button" class="bt-icon-action" data-cp-close="1" aria-label="Close coffee selector">
          ${renderUiIcon('close', { size: 18 })}
        </button>
      </div>

      <div class="bt-search-bar">
        <span class="bt-search-bar__icon">${renderUiIcon('search', { size: 18 })}</span>
        <label class="kp-sr-only" for="${searchId}">Search your saved coffees</label>
        <input id="${searchId}" class="kp-input" type="search" placeholder="Search by coffee, roaster, origin, or note..." autocomplete="off" />
      </div>

      <div class="bt-underline-index" role="group" aria-label="Filter saved coffees">
        <button type="button" class="bt-underline-index__tab" data-cp-filter="all" aria-pressed="true">All</button>
        <button type="button" class="bt-underline-index__tab" data-cp-filter="active" aria-pressed="false">Active</button>
        <button type="button" class="bt-underline-index__tab" data-cp-filter="gold" aria-pressed="false">Gold</button>
        <button type="button" class="bt-underline-index__tab" data-cp-filter="light" aria-pressed="false">Light</button>
        <button type="button" class="bt-underline-index__tab" data-cp-filter="medium" aria-pressed="false">Medium</button>
        <button type="button" class="bt-underline-index__tab" data-cp-filter="dark" aria-pressed="false">Dark</button>
        <button type="button" class="bt-underline-index__tab" data-cp-filter="unknown" aria-pressed="false">Unset</button>
      </div>

      <div class="bt-coffee-picker__list" role="listbox" aria-label="Saved coffees" data-cp-list="1"></div>

      <div class="bt-coffee-picker__footer">
        <span class="kp-hint bt-tnum" data-cp-count="1"></span>
        <button type="button" class="bt-btn bt-btn--jade bt-btn--compact" data-cp-add="1">
          <span>+ Add a new coffee</span>
        </button>
      </div>
    </div>
  `;

  const toggleBtn = root.querySelector('[data-cp-toggle]') as HTMLButtonElement;
  const markEl = root.querySelector('[data-cp-mark]') as HTMLElement;
  const summaryEl = root.querySelector('[data-cp-summary]') as HTMLElement;
  const switchTextEl = root.querySelector('[data-cp-switch-text]') as HTMLElement;
  const selectedBarEl = root.querySelector('[data-cp-selected-bar]') as HTMLElement;
  const backdropEl = root.querySelector('[data-cp-backdrop]') as HTMLElement;
  const panelEl = root.querySelector('[data-cp-panel]') as HTMLElement;
  const searchInput = root.querySelector(`#${searchId}`) as HTMLInputElement;
  const listEl = root.querySelector('[data-cp-list]') as HTMLElement;
  const countEl = root.querySelector('[data-cp-count]') as HTMLElement;

  const setOpen = (next: boolean): void => {
    open = next;
    confirmDeleteId = null;
    toggleBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
    panelEl.classList.toggle('kp-hidden', !next);
    backdropEl.classList.toggle('kp-hidden', !next);
    if (next) {
      searchInput.focus();
    }
  };

  const renderPickerRow = (item: CoffeePickerItem): string => {
    const coffee = item.coffee;
    // BT-065: Always keep Roast & Process on their own guaranteed line so inventory meta never hides them!
    const roastProcessSpecs = [
      coffee.roastLevel !== 'unknown' ? formatRoastLabel(coffee.roastLevel) : 'Roast unset',
      formatProcessLabel(coffee.process) || '',
    ]
      .filter(Boolean)
      .join(' · ');
    const invMeta = formatBagInventoryMeta(coffee);
    // BT-075: When a bag is finished, show a single clean muted "Finished" status instead of "Ready to brew"
    const cleanHint = coffee.finished ? 'Finished' : formatPickerHint(item.hintLabel);
    const isConfirmDel = confirmDeleteId === coffee.id;
    const canManage = Boolean(
      options.onEditCoffee || options.onToggleBagFinished || options.onDeleteCoffee,
    );

    return `
      <div class="bt-cp-item-row ${item.isSelected ? 'is-selected' : ''}">
        <button type="button" class="bt-coffee-option" role="option" aria-selected="${item.isSelected ? 'true' : 'false'}" data-cp-select="${escapeHtml(coffee.id)}">
          ${renderBotanicalFlavorMark(coffee)}
          <span class="bt-coffee-picker__summary">
            <span class="bt-coffee-picker__roaster">${escapeHtml(coffee.roaster || 'Independent roaster')}</span>
            <span class="bt-coffee-picker__name" style="font-size:1rem;line-height:1.28;">${escapeHtml(coffee.name || 'Untitled coffee')}</span>
            <span class="bt-coffee-picker__specs">${coffee.roastLevel !== 'unknown' ? renderRoastToneBar(coffee.roastLevel) : ''}<span>${escapeHtml(roastProcessSpecs)}</span></span>
            ${invMeta ? `<span class="bt-coffee-picker__roaster bt-tnum">${escapeHtml(invMeta)}</span>` : ''}
          </span>
          <span class="bt-coffee-option__meta bt-tnum">
            <span style="${coffee.finished ? 'color:var(--ink-muted);font-weight:600;' : item.isGold ? 'color:var(--accent-brass-ink);' : ''}">${escapeHtml(cleanHint)}</span>
          </span>
        </button>
        ${
          canManage
            ? `
              <div class="bt-cp-item-actions">
                ${
                  options.onEditCoffee
                    ? `<button type="button" class="bt-cp-action-btn" data-cp-edit="${escapeHtml(coffee.id)}">${renderUiIcon('edit', { size: 13 })}<span>Edit</span></button>`
                    : ''
                }
                ${
                  options.onToggleBagFinished
                    ? `<button type="button" class="bt-cp-action-btn" data-cp-finish="${escapeHtml(coffee.id)}">${coffee.finished ? 'Mark active' : 'Mark finished'}</button>`
                    : ''
                }
                ${
                  options.onDeleteCoffee
                    ? `<button type="button" class="bt-cp-action-btn ${isConfirmDel ? 'bt-cp-action-btn--confirm' : 'bt-cp-action-btn--danger'}" data-cp-delete="${escapeHtml(coffee.id)}">${renderUiIcon('trash', { size: 13 })}<span>${isConfirmDel ? 'Confirm delete?' : 'Delete'}</span></button>`
                    : ''
                }
              </div>
            `
            : ''
        }
      </div>
    `;
  };

  const render = (): void => {
    const activeCoffee =
      latestCoffees.find((c) => c.id === latestActiveId || c.coffeeId === latestActiveId) ??
      latestCoffees[0] ??
      null;

    if (activeCoffee) {
      markEl.innerHTML = renderBotanicalFlavorMark(activeCoffee);
      const roaster = activeCoffee.roaster?.trim() || 'Independent roaster';
      const hasOrigin =
        activeCoffee.origin && activeCoffee.origin.trim().toLowerCase() !== 'unknown';
      const notes = normalizeBagNotes(activeCoffee.bagNotes, activeCoffee.bagNotesRaw, 3).join(', ');
      const invMeta = formatBagInventoryMeta(activeCoffee);
      const headerLine = [
        hasOrigin ? `${roaster} · ${activeCoffee.origin.trim()}` : roaster,
        invMeta,
      ]
        .filter(Boolean)
        .join(' · ');

      summaryEl.innerHTML = `
        <span class="bt-coffee-picker__roaster bt-tnum">${escapeHtml(headerLine)}</span>
        <span class="bt-coffee-picker__name">${escapeHtml(activeCoffee.name || 'Untitled coffee')}</span>
        ${!options.compact && notes ? `<span class="bt-coffee-picker__notes">${escapeHtml(notes)}</span>` : ''}
      `;
      switchTextEl.textContent = `Switch (${latestCoffees.length})`;

      if (
        !options.compact &&
        (options.onEditCoffee || options.onToggleBagFinished || options.onDeleteCoffee)
      ) {
        const isConfirmDel = confirmDeleteId === activeCoffee.id;
        selectedBarEl.classList.remove('kp-hidden');
        selectedBarEl.innerHTML = `
          <span class="kp-hint bt-tnum" style="font-size:0.8125rem;">${activeCoffee.finished ? 'Archived bag' : 'Active bag'}</span>
          <div class="bt-row" style="gap:6px;">
            ${
              options.onEditCoffee
                ? `<button type="button" class="bt-cp-action-btn" data-cp-edit="${escapeHtml(activeCoffee.id)}">${renderUiIcon('edit', { size: 13 })}<span>Edit bag</span></button>`
                : ''
            }
            ${
              options.onToggleBagFinished
                ? `<button type="button" class="bt-cp-action-btn" data-cp-finish="${escapeHtml(activeCoffee.id)}">${activeCoffee.finished ? 'Mark active' : 'Mark finished'}</button>`
                : ''
            }
            ${
              options.onDeleteCoffee
                ? `<button type="button" class="bt-cp-action-btn ${isConfirmDel ? 'bt-cp-action-btn--confirm' : 'bt-cp-action-btn--danger'}" data-cp-delete="${escapeHtml(activeCoffee.id)}">${renderUiIcon('trash', { size: 13 })}<span>${isConfirmDel ? 'Confirm delete?' : 'Delete'}</span></button>`
                : ''
            }
          </div>
        `;
      } else {
        selectedBarEl.classList.add('kp-hidden');
      }
    } else {
      markEl.innerHTML = renderUiIcon('addBag', { size: 28 });
      summaryEl.innerHTML = `
        <span class="bt-coffee-picker__roaster">No saved coffees yet</span>
        <span class="bt-coffee-picker__name">Add a bag or brew with a baseline profile</span>
      `;
      switchTextEl.textContent = 'Add coffee';
      selectedBarEl.classList.add('kp-hidden');
    }

    const ranked = rankCoffeesForPicker(latestCoffees, latestTastings, {
      query,
      filter,
      activeCoffeeId: activeCoffee?.id ?? null,
    });

    countEl.textContent =
      latestCoffees.length === 0
        ? '0 saved coffees'
        : `Showing ${ranked.matchedCount} of ${ranked.totalCount}`;

    if (latestCoffees.length === 0) {
      listEl.innerHTML =
        '<p class="kp-hint" style="padding:12px 4px;">No coffees saved yet — add your first bag below or restore a backup from Settings.</p>';
      return;
    }

    if (ranked.matchedCount === 0) {
      listEl.innerHTML =
        '<p class="kp-hint" style="padding:12px 4px;">No coffees match that search.</p>';
      return;
    }

    if (ranked.isSearching) {
      listEl.innerHTML = ranked.all.map(renderPickerRow).join('');
      return;
    }

    const sections: Array<{ label: string; items: readonly CoffeePickerItem[] }> = [
      { label: 'On your counter', items: ranked.counter },
      { label: 'Gold cups & favorites', items: ranked.favorites },
      { label: 'Past coffees archive', items: ranked.archive },
    ].filter((s) => s.items.length > 0);

    listEl.innerHTML = sections
      .map(
        (sec) => `
          <div class="bt-cp-tier-head">${escapeHtml(sec.label)} (${sec.items.length})</div>
          ${sec.items.map(renderPickerRow).join('')}
        `,
      )
      .join('');
  };

  const onSearch = (): void => {
    query = searchInput.value;
    render();
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-cp-toggle]')) {
      if (latestCoffees.length === 0) {
        options.onAddNewCoffee();
        return;
      }
      setOpen(!open);
      return;
    }

    if (target.closest('[data-cp-close], [data-cp-backdrop]')) {
      setOpen(false);
      toggleBtn.focus();
      return;
    }

    const filterBtn = target.closest<HTMLElement>('[data-cp-filter]');
    if (filterBtn && filterBtn.dataset.cpFilter) {
      filter = filterBtn.dataset.cpFilter as CoffeePickerFilter;
      panelEl.querySelectorAll<HTMLElement>('[data-cp-filter]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.cpFilter === filter ? 'true' : 'false');
      });
      render();
      return;
    }

    const editBtn = target.closest<HTMLElement>('[data-cp-edit]');
    if (editBtn && editBtn.dataset.cpEdit && options.onEditCoffee) {
      const id = editBtn.dataset.cpEdit;
      const bag = latestCoffees.find((c) => c.id === id || c.coffeeId === id);
      if (bag) {
        setOpen(false);
        options.onEditCoffee(bag);
      }
      return;
    }

    const finishBtn = target.closest<HTMLElement>('[data-cp-finish]');
    if (finishBtn && finishBtn.dataset.cpFinish && options.onToggleBagFinished) {
      confirmDeleteId = null;
      options.onToggleBagFinished(finishBtn.dataset.cpFinish);
      return;
    }

    const deleteBtn = target.closest<HTMLElement>('[data-cp-delete]');
    if (deleteBtn && deleteBtn.dataset.cpDelete && options.onDeleteCoffee) {
      const id = deleteBtn.dataset.cpDelete;
      if (confirmDeleteId === id) {
        confirmDeleteId = null;
        options.onDeleteCoffee(id);
      } else {
        confirmDeleteId = id;
        render();
      }
      return;
    }

    const pickBtn = target.closest<HTMLElement>('[data-cp-select]');
    if (pickBtn && pickBtn.dataset.cpSelect) {
      confirmDeleteId = null;
      options.onSelectCoffee(pickBtn.dataset.cpSelect);
      setOpen(false);
      return;
    }

    if (target.closest('[data-cp-add]')) {
      setOpen(false);
      options.onAddNewCoffee();
    }
  };

  const onDocClick = (ev: Event): void => {
    if (!open) return;
    const target = ev.target as Node | null;
    if (target && !root.contains(target)) {
      setOpen(false);
    }
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape' && open) {
      setOpen(false);
      toggleBtn.focus();
    }
  };

  searchInput.addEventListener('input', onSearch);
  root.addEventListener('click', onClick);
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onKeyDown);

  return {
    element: root,
    update(
      coffees: readonly CoffeeBag[],
      tastings: readonly TastingRecord[],
      activeCoffeeId: string | null,
    ): void {
      latestCoffees = coffees;
      latestTastings = tastings;
      latestActiveId = activeCoffeeId;
      render();
    },
    close: () => setOpen(false),
    dispose(): void {
      searchInput.removeEventListener('input', onSearch);
      root.removeEventListener('click', onClick);
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    },
  };
}
