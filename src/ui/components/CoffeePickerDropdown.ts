/**
 * BeanTelligence — Reusable 190-Coffee-Proof Searchable Coffee Dropdown & Overflow Action Sheet
 * Powered by canonical `rankCoffeesForPicker` from `src/core/coffeePicker.ts`.
 *  - Zero inline bag CRUD clutter in the primary Make Coffee flow (`⋯` Action Sheet — BT-079)
 *  - Zero row-overlap even on 60+ char single-origin coffee names (2-line clamp when closed)
 *  - Surfaces saved price & household status (`$27 · On Counter`) when present (BT-187/192)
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
  formatCoffeeSubtitleMeta,
  normalizeBagNotes,
  renderBotanicalFlavorMark,
  renderRoastToneBar,
} from '../utils/formatters.ts';
import { setModalOverlayState } from '../utils/sprint16PalateHelpers.ts';

export interface CoffeePickerDropdownController {
  readonly element: HTMLElement;
  update(
    coffees: readonly CoffeeBag[],
    tastings: readonly TastingRecord[],
    activeCoffeeId: string | null,
  ): void;
  open(): void;
  close(): void;
  dispose(): void;
}

const OVERFLOW_DOTS_SVG =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><circle cx="5.5" cy="12" r="1.85"/><circle cx="12" cy="12" r="1.85"/><circle cx="18.5" cy="12" r="1.85"/></svg>';

function formatPickerHint(hintLabel: string): string {
  return hintLabel.replace(/\u2605/g, ' / 5');
}

function getBagStatusLabel(coffee: CoffeeBag): string {
  if (coffee.finished) return 'All Out';
  if (coffee.isFrozen) return 'Freezer';
  const ext = coffee as CoffeeBag & { storageStatus?: string; shelfStatus?: string };
  if (ext.storageStatus === 'low' || ext.shelfStatus === 'low') return 'Running Low';
  return 'On Counter';
}

function formatBagInventoryMeta(coffee: CoffeeBag): string {
  const parts: string[] = [];
  if (typeof coffee.price === 'number' && Number.isFinite(coffee.price) && coffee.price > 0) {
    const sym = coffee.currency && coffee.currency !== 'USD' ? `${coffee.currency} ` : '$';
    parts.push(`${sym}${coffee.price % 1 === 0 ? coffee.price.toFixed(0) : coffee.price.toFixed(2)}`);
  }
  parts.push(getBagStatusLabel(coffee));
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
  let actionSheetOpen = false;
  let query = '';
  let filter: CoffeePickerFilter = 'all';
  let confirmDeleteId: string | null = null;
  let latestCoffees: readonly CoffeeBag[] = [];
  let latestTastings: readonly TastingRecord[] = [];
  let latestActiveId: string | null = null;

  const searchId = `bt-cp-search-${Math.random().toString(36).slice(2, 7)}`;

  root.innerHTML = `
    ${options.label ? `<span class="kp-label">${escapeHtml(options.label)}</span>` : ''}
    <div class="bt-coffee-picker__card" data-cp-card="1">
      <button type="button" class="bt-coffee-picker__trigger" data-cp-toggle="1" aria-expanded="false" aria-haspopup="listbox">
        <span class="bt-coffee-picker__top">
          <span data-cp-mark="1"></span>
          <span class="bt-coffee-picker__roaster bt-tnum" data-cp-roaster="1"></span>
        </span>
        <span class="bt-coffee-picker__name" data-cp-name="1"></span>
        <span class="bt-coffee-picker__foot">
          <span class="bt-coffee-picker__notes" data-cp-notes="1"></span>
          <span class="bt-coffee-picker__switch">
            <span data-cp-switch-text="1">Switch / + New Bag</span>
            ${renderUiIcon('chevronDown', { size: 17 })}
          </span>
        </span>
      </button>
      <button type="button" class="bt-coffee-picker__more-btn kp-hidden" data-cp-more="1" aria-label="Coffee bag actions" aria-haspopup="menu" aria-expanded="false" title="Edit, finish, or delete coffee">
        ${OVERFLOW_DOTS_SVG}
      </button>
    </div>

    <div class="bt-cp-backdrop kp-hidden" data-cp-backdrop="1" aria-hidden="true"></div>

    <div class="bt-action-sheet kp-hidden" data-cp-action-sheet="1" role="menu" aria-label="Coffee bag actions"></div>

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
        <input id="${searchId}" class="kp-input" type="search" placeholder="Search coffee, roaster, origin..." autocomplete="off" />
      </div>

      <div class="bt-underline-index bt-cp-filter-strip" role="group" aria-label="Filter saved coffees">
        <button type="button" class="bt-underline-index__tab" data-cp-filter="all" aria-pressed="true">All</button>
        <button type="button" class="bt-underline-index__tab" data-cp-filter="active" aria-pressed="false">Active</button>
        <button type="button" class="bt-underline-index__tab" data-cp-filter="gold" aria-pressed="false">Gold</button>
        <button type="button" class="bt-underline-index__tab" data-cp-filter="light" aria-pressed="false">Light</button>
        <button type="button" class="bt-underline-index__tab" data-cp-filter="medium" aria-pressed="false">Med</button>
        <button type="button" class="bt-underline-index__tab" data-cp-filter="dark" aria-pressed="false">Dark</button>
      </div>

      <div class="bt-coffee-picker__list" role="listbox" aria-label="Saved coffees" data-cp-list="1"></div>

      <div class="bt-coffee-picker__footer">
        <span class="kp-hint bt-tnum" data-cp-count="1"></span>
        <div class="bt-row" style="gap:6px;flex-wrap:nowrap;">
          <button type="button" class="bt-btn bt-btn--terracotta bt-btn--compact" data-cp-add="1">
            <span>+ Add Coffee</span>
          </button>
          <button type="button" class="bt-btn bt-btn--forest bt-btn--compact" data-cp-close="1">
            <span>Done</span>
          </button>
        </div>
      </div>
    </div>
  `;

  const cardEl = root.querySelector('[data-cp-card]') as HTMLElement;
  const toggleBtn = root.querySelector('[data-cp-toggle]') as HTMLButtonElement;
  const moreBtn = root.querySelector('[data-cp-more]') as HTMLButtonElement;
  const markEl = root.querySelector('[data-cp-mark]') as HTMLElement;
  const roasterEl = root.querySelector('[data-cp-roaster]') as HTMLElement;
  const nameEl = root.querySelector('[data-cp-name]') as HTMLElement;
  const notesEl = root.querySelector('[data-cp-notes]') as HTMLElement;
  const switchTextEl = root.querySelector('[data-cp-switch-text]') as HTMLElement;
  const backdropEl = root.querySelector('[data-cp-backdrop]') as HTMLElement;
  const actionSheetEl = root.querySelector('[data-cp-action-sheet]') as HTMLElement;
  const panelEl = root.querySelector('[data-cp-panel]') as HTMLElement;
  const searchInput = root.querySelector(`#${searchId}`) as HTMLInputElement;
  const listEl = root.querySelector('[data-cp-list]') as HTMLElement;
  const countEl = root.querySelector('[data-cp-count]') as HTMLElement;

  const modalOwnerId = `coffee-picker-${searchId}`;

  const syncBackdrop = (): void => {
    const anyOpen = open || actionSheetOpen;
    backdropEl.classList.toggle('kp-hidden', !anyOpen);
    setModalOverlayState(modalOwnerId, anyOpen, () => {
      open = false;
      actionSheetOpen = false;
      confirmDeleteId = null;
      toggleBtn.setAttribute('aria-expanded', 'false');
      moreBtn.setAttribute('aria-expanded', 'false');
      panelEl.classList.add('kp-hidden');
      actionSheetEl.classList.add('kp-hidden');
      backdropEl.classList.add('kp-hidden');
    });
  };

  const setActionSheetOpen = (next: boolean): void => {
    actionSheetOpen = next;
    confirmDeleteId = null;
    if (next && open) {
      open = false;
      toggleBtn.setAttribute('aria-expanded', 'false');
      panelEl.classList.add('kp-hidden');
    }
    moreBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
    actionSheetEl.classList.toggle('kp-hidden', !next);
    syncBackdrop();
    if (next) {
      render();
      actionSheetEl.querySelector<HTMLElement>('button')?.focus();
    }
  };

  const setOpen = (next: boolean): void => {
    open = next;
    confirmDeleteId = null;
    if (next && actionSheetOpen) {
      actionSheetOpen = false;
      moreBtn.setAttribute('aria-expanded', 'false');
      actionSheetEl.classList.add('kp-hidden');
    }
    toggleBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
    panelEl.classList.toggle('kp-hidden', !next);
    syncBackdrop();
    // BT-206: Never auto-focus search on mobile phones so virtual keyboard doesn't crush the picker list
    if (next && typeof window !== 'undefined' && window.innerWidth > 820) {
      searchInput.focus();
    }
  };

  const closeAll = (): void => {
    open = false;
    actionSheetOpen = false;
    confirmDeleteId = null;
    toggleBtn.setAttribute('aria-expanded', 'false');
    moreBtn.setAttribute('aria-expanded', 'false');
    panelEl.classList.add('kp-hidden');
    actionSheetEl.classList.add('kp-hidden');
    syncBackdrop();
  };

  const renderPickerRow = (item: CoffeePickerItem): string => {
    const coffee = item.coffee;
    const idSet = new Set<string>([coffee.id, coffee.coffeeId, ...(coffee.legacyCoffeeIds ?? [])]);
    const tastingCount = latestTastings.filter((t) => idSet.has(t.coffeeId)).length;
    const tastingLabel =
      tastingCount > 0 ? `${tastingCount} ${tastingCount === 1 ? 'tasting' : 'tastings'}` : '';
    // BT-150 & BT-205: Rich disambiguating metadata + tasting count (`N tastings`)
    const subtitleMeta = formatCoffeeSubtitleMeta(coffee);
    const statusLabel = getBagStatusLabel(coffee);
    const cleanHint = coffee.finished ? 'All Out' : formatPickerHint(item.hintLabel);
    const isConfirmDel = confirmDeleteId === coffee.id;
    const canManage = Boolean(
      options.onEditCoffee || options.onToggleBagFinished || options.onDeleteCoffee,
    );

    return `
      <div class="bt-cp-item-row ${item.isSelected ? 'is-selected' : ''}">
        <button type="button" class="bt-coffee-option" role="option" aria-selected="${item.isSelected ? 'true' : 'false'}" data-cp-select="${escapeHtml(coffee.id)}">
          ${renderBotanicalFlavorMark(coffee)}
          <span class="bt-coffee-picker__summary">
            <span class="bt-coffee-picker__name" style="font-size:1rem;line-height:1.28;">${escapeHtml(coffee.name || 'Untitled coffee')}</span>
            <span class="bt-coffee-picker__specs bt-tnum">${coffee.roastLevel !== 'unknown' ? renderRoastToneBar(coffee.roastLevel) : ''}<span>${escapeHtml([subtitleMeta || 'Saved coffee bag', statusLabel, tastingLabel].filter(Boolean).join(' · '))}</span></span>
          </span>
          <span class="bt-coffee-option__meta bt-tnum">
            <span style="${coffee.finished ? 'color:var(--ink-muted);font-weight:600;' : item.isGold ? 'color:var(--accent-support-ink);' : ''}">${escapeHtml(cleanHint)}</span>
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

  const renderActionSheet = (activeCoffee: CoffeeBag | null): void => {
    if (!activeCoffee) {
      actionSheetEl.innerHTML = '';
      return;
    }
    const isConfirmDel = confirmDeleteId === activeCoffee.id;
    actionSheetEl.innerHTML = `
      <div class="bt-row bt-row--between" style="padding-bottom:6px;border-bottom:1px solid var(--hairline);">
        <div style="min-width:0;">
          <strong style="font-family:var(--font-display);font-size:1.05rem;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(activeCoffee.name || 'Selected coffee')}</strong>
          <span class="kp-hint" style="font-size:0.8125rem;">${activeCoffee.finished ? 'Archived bag' : 'Active on your counter'}</span>
        </div>
        <button type="button" class="bt-icon-action" data-cp-close="1" aria-label="Close bag actions">
          ${renderUiIcon('close', { size: 18 })}
        </button>
      </div>
      ${
        options.onEditCoffee
          ? `<button type="button" class="bt-action-sheet__btn" role="menuitem" data-cp-edit="${escapeHtml(activeCoffee.id)}">${renderUiIcon('edit', { size: 18 })}<span>Edit coffee details</span></button>`
          : ''
      }
      ${
        options.onToggleBagFinished
          ? `<button type="button" class="bt-action-sheet__btn" role="menuitem" data-cp-finish="${escapeHtml(activeCoffee.id)}">${renderUiIcon('check', { size: 18 })}<span>${activeCoffee.finished ? 'Mark bag active' : 'Mark bag finished'}</span></button>`
          : ''
      }
      <button type="button" class="bt-action-sheet__btn" role="menuitem" data-cp-add="1">
        ${renderUiIcon('addBag', { size: 18 })}
        <span>Add a new coffee</span>
      </button>
      ${
        options.onDeleteCoffee
          ? `<button type="button" class="bt-action-sheet__btn ${isConfirmDel ? 'bt-action-sheet__btn--confirm' : 'bt-action-sheet__btn--danger'}" role="menuitem" data-cp-delete="${escapeHtml(activeCoffee.id)}">${renderUiIcon('trash', { size: 18 })}<span>${isConfirmDel ? 'Tap again to delete bag' : 'Delete bag'}</span></button>`
          : ''
      }
    `;
  };

  const render = (): void => {
    const activeCoffee =
      latestCoffees.find((c) => c.id === latestActiveId || c.coffeeId === latestActiveId) ??
      latestCoffees[0] ??
      null;

    const canManage = Boolean(
      activeCoffee &&
        (options.onEditCoffee || options.onToggleBagFinished || options.onDeleteCoffee),
    );
    moreBtn.classList.toggle('kp-hidden', !canManage);
    cardEl.classList.toggle('bt-coffee-picker__card--has-more', canManage);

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

      roasterEl.textContent = headerLine;
      nameEl.textContent = activeCoffee.name || 'Untitled coffee';
      notesEl.textContent = !options.compact && notes ? notes : '';
      switchTextEl.textContent =
        latestCoffees.length > 1
          ? `Switch (${latestCoffees.length}) · + New`
          : 'Switch / + New';
      if (actionSheetOpen) {
        renderActionSheet(activeCoffee);
      }
    } else {
      markEl.innerHTML = renderUiIcon('addBag', { size: 26 });
      roasterEl.textContent = 'No saved coffees yet';
      nameEl.textContent = 'Add your first coffee';
      notesEl.textContent = '';
      switchTextEl.textContent = 'Add coffee';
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
        '<p class="kp-hint" style="padding:12px 4px;">No coffees saved yet. Add your first bag below or restore a backup from Settings.</p>';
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

    if (target.closest('[data-cp-more]')) {
      setActionSheetOpen(!actionSheetOpen);
      return;
    }

    if (target.closest('[data-cp-close], [data-cp-backdrop]')) {
      const returnFocus = actionSheetOpen ? moreBtn : toggleBtn;
      closeAll();
      returnFocus.focus();
      return;
    }

    const filterBtn = target.closest<HTMLElement>('[data-cp-filter]');
    if (filterBtn && filterBtn.dataset.cpFilter) {
      ev.stopPropagation();
      ev.preventDefault();
      filter = filterBtn.dataset.cpFilter as CoffeePickerFilter;
      panelEl.querySelectorAll<HTMLElement>('[data-cp-filter]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.cpFilter === filter ? 'true' : 'false');
      });
      render();
      return;
    }

    const editBtn = target.closest<HTMLElement>('[data-cp-edit]');
    if (editBtn && editBtn.dataset.cpEdit && options.onEditCoffee) {
      ev.stopPropagation();
      ev.preventDefault();
      const id = editBtn.dataset.cpEdit;
      const bag = latestCoffees.find((c) => c.id === id || c.coffeeId === id);
      if (bag) {
        closeAll();
        options.onEditCoffee(bag);
      }
      return;
    }

    const finishBtn = target.closest<HTMLElement>('[data-cp-finish]');
    if (finishBtn && finishBtn.dataset.cpFinish && options.onToggleBagFinished) {
      ev.stopPropagation();
      ev.preventDefault();
      confirmDeleteId = null;
      if (actionSheetOpen) closeAll();
      options.onToggleBagFinished(finishBtn.dataset.cpFinish);
      return;
    }

    const deleteBtn = target.closest<HTMLElement>('[data-cp-delete]');
    if (deleteBtn && deleteBtn.dataset.cpDelete && options.onDeleteCoffee) {
      ev.stopPropagation();
      ev.preventDefault();
      const id = deleteBtn.dataset.cpDelete;
      if (confirmDeleteId === id) {
        confirmDeleteId = null;
        if (actionSheetOpen) closeAll();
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
      closeAll();
      return;
    }

    if (target.closest('[data-cp-add]')) {
      closeAll();
      options.onAddNewCoffee();
    }
  };

  const onDocClick = (ev: Event): void => {
    if (!open && !actionSheetOpen) return;
    const target = ev.target as Node | null;
    if (target && target.isConnected && !root.contains(target)) {
      closeAll();
    }
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape' && (open || actionSheetOpen)) {
      const returnFocus = actionSheetOpen ? moreBtn : toggleBtn;
      closeAll();
      returnFocus.focus();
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
    open(): void {
      if (latestCoffees.length === 0) {
        options.onAddNewCoffee();
        return;
      }
      setOpen(true);
    },
    close: closeAll,
    dispose(): void {
      setModalOverlayState(modalOwnerId, false);
      searchInput.removeEventListener('input', onSearch);
      root.removeEventListener('click', onClick);
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    },
  };
}
