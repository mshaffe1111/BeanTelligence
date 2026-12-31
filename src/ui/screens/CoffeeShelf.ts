/**
 * BeanTelligence — Dedicated Visual Roastery Coffee Shelf & Freezer Vault (`#/shelf`)
 *  - DAK × Onyx matte flavor-colored roastery bags (`BagFlavorPalette`)
 *  - Storage tabs (`Active Shelf` | `Freezer Vault` | `Finished`), Flavor-Mood filter, & live search
 *  - Custom SVG Remaining-Gram Bag Fill Gauge + 1-tap inline gram adjustment (`onSetBagRemainingGrams`)
 *  - Expandable Per-Bag `Try #1 -> #2 -> #3` Side-by-Side Brew & Taste Diff Sheet (`BT-130`)
 *  - 100% lossless fallback derivation from `vm.coffees` & `vm.tastings` if `vm.shelfBags` is absent
 */

import type { BagFlavorPaletteId, CoffeeBag } from '../../core/contracts.ts';
import { classifyBagFlavorPalette } from '../../core/index.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import type {
  ScreenController,
  ShelfBagCardViewModel,
  ShelfBagTryDiffEntry,
  ShelfStorageStatus,
  UiActions,
  UiViewModel,
} from '../types.ts';
import {
  escapeHtml,
  formatCoffeeSubtitleMeta,
  formatRatio,
  formatTemp,
  normalizeBagNotes,
} from '../utils/formatters.ts';
import { renderDialInSparklineSvg } from '../utils/tactileInstruments.ts';

type FlavorFilterId = 'all' | BagFlavorPaletteId;

const FLAVOR_FILTER_OPTIONS: ReadonlyArray<{ readonly id: FlavorFilterId; readonly label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'berry_rose', label: 'Berry' },
  { id: 'citrus_apricot', label: 'Citrus' },
  { id: 'floral_sage', label: 'Floral' },
  { id: 'cacao_hazelnut', label: 'Cacao' },
  { id: 'spiced_terracotta', label: 'Spiced' },
  { id: 'tropical_coral', label: 'Tropical' },
];

function renderBagFillGaugeSvg(params: {
  remainingG: number;
  initialG: number;
  pct: number;
  spineHex: string;
  inkHex: string;
  isFrozen: boolean;
}): string {
  const safePct = Math.max(0, Math.min(100, Math.round(params.pct)));
  const fillW = Math.round((safePct / 100) * 130);
  const barColor = params.isFrozen ? '#2C657D' : params.spineHex;
  return `
    <svg class="bt-shelf-fill-svg" viewBox="0 0 180 28" width="180" height="28" role="img" aria-label="${Math.round(params.remainingG)} of ${Math.round(params.initialG)} grams remaining (${safePct}%)" xmlns="http://www.w3.org/2000/svg">
      <rect x="2" y="8" width="134" height="12" rx="3" fill="rgba(22,40,31,0.10)"/>
      ${fillW > 0 ? `<rect x="4" y="10" width="${fillW}" height="8" rx="2" fill="${barColor}"/>` : ''}
      <line x1="36" y1="7" x2="36" y2="21" stroke="rgba(255,255,255,0.55)" stroke-width="1"/>
      <line x1="69" y1="7" x2="69" y2="21" stroke="rgba(255,255,255,0.55)" stroke-width="1"/>
      <line x1="102" y1="7" x2="102" y2="21" stroke="rgba(255,255,255,0.55)" stroke-width="1"/>
      <text x="178" y="18" text-anchor="end" fill="${escapeHtml(params.inkHex)}" font-size="11" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${safePct}%</text>
    </svg>
  `;
}

function buildFallbackShelfCards(vm: UiViewModel): ShelfBagCardViewModel[] {
  const nowMs = Date.now();
  return vm.coffees.map((bag) => {
    const palette = classifyBagFlavorPalette(bag);
    const storageStatus: ShelfStorageStatus = bag.finished
      ? 'finished'
      : bag.isFrozen
        ? 'freezer'
        : 'active';
    const initialWeightG =
      typeof bag.bagWeightG === 'number' && Number.isFinite(bag.bagWeightG) && bag.bagWeightG > 0
        ? Math.round(bag.bagWeightG)
        : 340;
    const remainingWeightG = bag.finished
      ? 0
      : typeof bag.remainingG === 'number' && Number.isFinite(bag.remainingG)
        ? Math.max(0, Math.round(bag.remainingG))
        : initialWeightG;
    const remainingPct =
      initialWeightG > 0 ? Math.max(0, Math.min(100, Math.round((remainingWeightG / initialWeightG) * 100))) : 0;
    const estimatedCupsLeft = Math.max(0, Math.round(remainingWeightG / 18));

    let roastAgeDays: number | null = null;
    if (bag.roastDate) {
      const parsed = Date.parse(`${bag.roastDate.slice(0, 10)}T00:00:00Z`);
      if (Number.isFinite(parsed)) {
        roastAgeDays = Math.max(0, Math.floor((nowMs - parsed) / 86_400_000));
      }
    }

    const freshnessBadge =
      storageStatus === 'freezer'
        ? 'Frozen in Vault'
        : storageStatus === 'finished'
          ? 'Finished Bag'
          : roastAgeDays === null
            ? 'Counter Ready'
            : roastAgeDays < 6
              ? `Day ${roastAgeDays} · Resting`
              : roastAgeDays <= 35
                ? `Day ${roastAgeDays} · Peak Window`
                : `Day ${roastAgeDays} · Mature`;

    const idSet = new Set<string>([bag.id, bag.coffeeId, ...(bag.legacyCoffeeIds ?? [])]);
    const matching = vm.tastings.filter((t) => idSet.has(t.coffeeId));
    let bestStars: number | null = null;
    let hasGoldLock = false;
    const tryHistory: ShelfBagTryDiffEntry[] = matching.map((t, idx) => {
      const stars = typeof t.quick.ratingStars === 'number' ? t.quick.ratingStars : 0;
      if (stars > 0 && (bestStars === null || stars > bestStars)) bestStars = stars;
      if (t.dialIn.locked) hasGoldLock = true;
      const prev = idx > 0 ? matching[idx - 1] : null;
      const deltas: string[] = [];
      if (prev) {
        if (
          typeof t.brew.grindTargetUm === 'number' &&
          typeof prev.brew.grindTargetUm === 'number' &&
          Math.abs(t.brew.grindTargetUm - prev.brew.grindTargetUm) >= 15
        ) {
          const diff = Math.round(t.brew.grindTargetUm - prev.brew.grindTargetUm);
          deltas.push(diff < 0 ? `${Math.abs(diff)} µm finer` : `+${diff} µm coarser`);
        }
        if (
          typeof t.brew.tempF === 'number' &&
          typeof prev.brew.tempF === 'number' &&
          Math.abs(t.brew.tempF - prev.brew.tempF) >= 1
        ) {
          const td = Math.round(t.brew.tempF - prev.brew.tempF);
          deltas.push(`${td > 0 ? '+' : ''}${td}°F`);
        }
        const prevStars = typeof prev.quick.ratingStars === 'number' ? prev.quick.ratingStars : 0;
        if (stars > 0 && prevStars > 0 && Math.abs(stars - prevStars) >= 0.5) {
          const sd = stars - prevStars;
          deltas.push(`${sd > 0 ? '+' : ''}${sd.toFixed(1)}★`);
        }
      }
      const tempLabel =
        typeof t.brew.tempF === 'number'
          ? formatTemp(t.brew.tempF, t.brew.tempC ?? ((t.brew.tempF - 32) * 5) / 9, vm.tempUnit)
          : '';
      return {
        tryNumber: idx + 1,
        tastingId: t.id,
        dateLabel: t.cuppingDate || t.savedAt.slice(0, 10),
        methodName: t.brew.methodRaw || t.brew.methodId,
        grindLabel: t.brew.grindSetting || (t.brew.grindTargetUm ? `${Math.round(t.brew.grindTargetUm)} µm` : ''),
        tempLabel,
        ratioLabel: typeof t.brew.ratio === 'number' ? formatRatio(t.brew.ratio) : '',
        ratingStars: stars,
        symptom: t.dialIn.symptom ?? '',
        summaryNotes: (t.generalNotes ?? '').trim(),
        deltaFromPrevLabel: deltas.length > 0 ? deltas.join(' · ') : undefined,
      };
    });

    return {
      bag,
      isActive: bag.id === vm.activeCoffeeId || bag.coffeeId === vm.activeCoffeeId,
      palette,
      storageStatus,
      initialWeightG,
      remainingWeightG,
      remainingPct,
      estimatedCupsLeft,
      roastAgeDays,
      freshnessBadge,
      brewCount: matching.length,
      bestStars,
      hasGoldLock,
      tryHistory,
    };
  });
}

export function createCoffeeShelfScreen(
  actions: UiActions,
  onEditCoffee: (bag: CoffeeBag) => void,
): ScreenController {
  const root = document.createElement('section');
  root.className = 'bt-container bt-shelf-screen';
  root.dataset.screen = 'shelf';
  root.setAttribute('aria-label', 'My Coffee Shelf and Freezer Vault');

  let storageTab: ShelfStorageStatus = 'active';
  let flavorFilter: FlavorFilterId = 'all';
  let searchQuery = '';
  const expandedTriesIds = new Set<string>();
  const editingGramsIds = new Set<string>();
  let latestVm: UiViewModel | null = null;
  let latestCards: readonly ShelfBagCardViewModel[] = [];

  root.innerHTML = `
    <div class="bt-screen-head bt-shelf-head">
      <div class="bt-screen-head__copy">
        <h1>My Coffee Shelf</h1>
      </div>
      <button type="button" id="bt-shelf-add-bag" class="bt-btn bt-btn--terracotta bt-btn--compact" data-shelf-add-bag="1">
        ${renderUiIcon('addBag', { size: 18 })}
        <span>+ Add a New Coffee Bag</span>
      </button>
    </div>

    <div class="bt-shelf-toolbar">
      <div class="bt-sliding-track bt-sliding-track--full" role="tablist" aria-label="Coffee storage location">
        <button type="button" class="bt-sliding-track__opt" role="tab" data-shelf-tab="active" aria-selected="true" aria-pressed="true" data-shelf-tab-active="1">Active Shelf (0)</button>
        <button type="button" class="bt-sliding-track__opt" role="tab" data-shelf-tab="freezer" aria-selected="false" aria-pressed="false" data-shelf-tab-freezer="1">Freezer Vault (0)</button>
        <button type="button" class="bt-sliding-track__opt" role="tab" data-shelf-tab="finished" aria-selected="false" aria-pressed="false" data-shelf-tab-finished="1">Finished (0)</button>
      </div>

      <div class="bt-shelf-controls-row">
        <div class="bt-search-bar bt-shelf-search">
          <span class="bt-search-bar__icon">${renderUiIcon('search', { size: 17 })}</span>
          <label class="kp-sr-only" for="bt-shelf-search">Search your coffee shelf</label>
          <input id="bt-shelf-search" class="kp-input" type="search" placeholder="Search coffee, roaster, origin, notes..." autocomplete="off" />
        </div>
        <div class="kp-rocker kp-rocker--wrap bt-shelf-flavor-bar" role="group" aria-label="Filter by flavor mood">
          ${FLAVOR_FILTER_OPTIONS.map(
            (opt) =>
              `<button type="button" class="kp-rocker__key" data-shelf-flavor="${opt.id}" aria-pressed="${opt.id === 'all' ? 'true' : 'false'}">${escapeHtml(opt.label)}</button>`,
          ).join('')}
        </div>
      </div>
    </div>

    <div class="bt-shelf-grid" data-shelf-grid="1"></div>
  `;

  const tabActiveEl = root.querySelector('[data-shelf-tab-active]') as HTMLButtonElement;
  const tabFreezerEl = root.querySelector('[data-shelf-tab-freezer]') as HTMLButtonElement;
  const tabFinishedEl = root.querySelector('[data-shelf-tab-finished]') as HTMLButtonElement;
  const searchInput = root.querySelector('#bt-shelf-search') as HTMLInputElement;
  const gridEl = root.querySelector('[data-shelf-grid]') as HTMLElement;

  const renderTryDiffSheet = (item: ShelfBagCardViewModel): string => {
    if (item.tryHistory.length === 0) {
      return `<p class="kp-hint" style="font-size:0.8125rem;padding:6px 0;">No logged tastings for this bag yet. Brew a cup and tap Taste to start your Try #1 progression.</p>`;
    }
    const sparkPoints = item.tryHistory
      .filter((e) => e.ratingStars > 0)
      .map((e) => ({ attempt: e.tryNumber, stars: e.ratingStars }));
    const sparkHtml =
      sparkPoints.length >= 2
        ? `<div class="bt-shelf-tries__spark">${renderDialInSparklineSvg(sparkPoints)}</div>`
        : '';

    const rows = [...item.tryHistory]
      .reverse()
      .slice(0, 8)
      .map((entry) => {
        const specs = [entry.methodName, entry.grindLabel, entry.tempLabel, entry.ratioLabel]
          .filter(Boolean)
          .join(' · ');
        return `
          <div class="bt-shelf-try-row">
            <div class="bt-shelf-try-row__top bt-tnum">
              <strong>Try #${entry.tryNumber}</strong>
              <span class="kp-hint">${escapeHtml(entry.dateLabel)}</span>
              ${
                entry.ratingStars > 0
                  ? `<span class="bt-shelf-try-stars">${renderUiIcon('starFilled', { size: 12 })} ${entry.ratingStars.toFixed(1)}</span>`
                  : ''
              }
            </div>
            ${specs ? `<div class="bt-shelf-try-row__specs bt-tnum">${escapeHtml(specs)}</div>` : ''}
            ${
              entry.deltaFromPrevLabel
                ? `<div class="bt-shelf-try-delta bt-tnum">${escapeHtml(entry.deltaFromPrevLabel)}</div>`
                : ''
            }
            ${
              entry.symptom
                ? `<div class="kp-hint" style="font-size:0.78rem;">Taste read: ${escapeHtml(entry.symptom)}</div>`
                : ''
            }
            ${
              entry.summaryNotes
                ? `<p class="bt-shelf-try-notes">${escapeHtml(entry.summaryNotes)}</p>`
                : ''
            }
          </div>
        `;
      })
      .join('');

    return `${sparkHtml}<div class="bt-shelf-try-list">${rows}</div>`;
  };

  const renderGrid = (): void => {
    const activeCount = latestCards.filter((c) => c.storageStatus === 'active').length;
    const freezerCount = latestCards.filter((c) => c.storageStatus === 'freezer').length;
    const finishedCount = latestCards.filter((c) => c.storageStatus === 'finished').length;

    tabActiveEl.textContent = `Active Shelf (${activeCount})`;
    tabFreezerEl.textContent = `Freezer Vault (${freezerCount})`;
    tabFinishedEl.textContent = `Finished (${finishedCount})`;

    root.querySelectorAll<HTMLElement>('[data-shelf-tab]').forEach((b) => {
      const sel = b.dataset.shelfTab === storageTab;
      b.setAttribute('aria-selected', sel ? 'true' : 'false');
      b.setAttribute('aria-pressed', sel ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shelf-flavor]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shelfFlavor === flavorFilter ? 'true' : 'false');
    });

    if (latestCards.length === 0) {
      gridEl.innerHTML = `
        <div class="bt-shelf-empty">
          <img src="./art/roastery_bag.png" class="bt-shelf-empty__bag" alt="Specialty coffee roastery bag" width="120" height="120" decoding="async" />
          <div class="bt-shelf-empty__copy">
            <h2>Your Coffee Shelf is Ready</h2>
            <p class="kp-hint">Add your first bag in 5 seconds. Type just the coffee name, snap a bag photo, or import your backup from Settings.</p>
            <button type="button" class="bt-btn bt-btn--terracotta" data-shelf-add-bag="1">
              ${renderUiIcon('addBag', { size: 18 })}
              <span>+ Add Your First Coffee Bag</span>
            </button>
          </div>
        </div>
      `;
      return;
    }

    const q = searchQuery.trim().toLowerCase();
    const visible = latestCards.filter((item) => {
      if (item.storageStatus !== storageTab) return false;
      if (flavorFilter !== 'all' && item.palette.familyId !== flavorFilter) return false;
      if (!q) return true;
      const hay = [
        item.bag.name,
        item.bag.roaster,
        item.bag.origin,
        item.bag.region,
        item.bag.varietal,
        item.bag.bagNotesRaw,
        ...(item.bag.bagNotes ?? []),
        item.palette.label,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    if (visible.length === 0) {
      const emptyLabel =
        storageTab === 'freezer'
          ? 'No frozen dose tubes in your Freezer Vault yet.'
          : storageTab === 'finished'
            ? 'No finished bags archived yet.'
            : 'No coffee bags match that filter.';
      gridEl.innerHTML = `
        <div class="bt-shelf-empty bt-shelf-empty--compact">
          <img src="./art/beanjamin/mug.png" class="bt-bean-companion" alt="Beanjamin" width="68" height="68" decoding="async" />
          <div class="bt-shelf-empty__copy">
            <strong>${escapeHtml(emptyLabel)}</strong>
            <p class="kp-hint">${
              storageTab === 'freezer'
                ? 'Freeze peak-day bags right from any Active Shelf card to pause aging.'
                : 'Clear search or switch storage tabs to see all saved bags.'
            }</p>
            ${
              flavorFilter !== 'all' || q
                ? '<button type="button" class="bt-btn bt-btn--compact bt-btn--mist" data-shelf-clear-filters="1">Show All Bags</button>'
                : ''
            }
          </div>
        </div>
      `;
      return;
    }

    gridEl.innerHTML = visible
      .map((item) => {
        const { bag, palette } = item;
        const notes = normalizeBagNotes(bag.bagNotes, bag.bagNotesRaw, 4);
        const subtitle = formatCoffeeSubtitleMeta(bag);
        const triesExpanded = expandedTriesIds.has(bag.id);
        const gramsEditing = editingGramsIds.has(bag.id);
        const freezeNextStatus: ShelfStorageStatus =
          item.storageStatus === 'freezer' ? 'active' : 'freezer';
        const freezeLabel = item.storageStatus === 'freezer' ? 'Thaw' : 'Freeze';
        const finishNextStatus: ShelfStorageStatus =
          item.storageStatus === 'finished' ? 'active' : 'finished';
        const finishLabel = item.storageStatus === 'finished' ? 'Re-Open' : 'Finish';

        return `
          <article
            class="bt-shelf-bag-card ${item.isActive ? 'is-active-bag' : ''}"
            data-shelf-bag-id="${escapeHtml(bag.id)}"
            data-palette-id="${escapeHtml(palette.familyId)}"
            style="--bag-surface:${escapeHtml(palette.cardSurfaceHex)};--bag-spine:${escapeHtml(palette.spineAccentHex)};--bag-ink:${escapeHtml(palette.inkHex)};--bag-foil:${escapeHtml(palette.foilBadgeHex)};"
          >
            <div class="bt-shelf-bag-card__spine" aria-hidden="true"></div>
            <div class="bt-shelf-bag-card__body">
              <div class="bt-shelf-bag-card__head">
                <span class="bt-shelf-foil-stamp">${escapeHtml(palette.label)}</span>
                <div class="bt-shelf-bag-card__flags bt-tnum">
                  ${item.isActive ? '<span class="bt-shelf-status-tag bt-shelf-status-tag--active">ON BAR</span>' : ''}
                  ${item.hasGoldLock ? `<span class="bt-shelf-status-tag bt-shelf-status-tag--gold">${renderUiIcon('starFilled', { size: 11 })} GOLD</span>` : ''}
                </div>
              </div>

              <div class="bt-shelf-bag-card__title-block">
                <h2 class="bt-shelf-bag-card__name">${escapeHtml(bag.name || 'Untitled Coffee')}</h2>
                ${subtitle ? `<div class="bt-shelf-bag-card__meta bt-tnum">${escapeHtml(subtitle)}</div>` : ''}
              </div>

              <p class="bt-shelf-bag-card__notes">
                ${escapeHtml(notes.length > 0 ? notes.join(' · ') : palette.tastingMoodLine)}
              </p>

              <div class="bt-shelf-bag-card__freshness bt-tnum">
                <span>${escapeHtml(item.freshnessBadge)}</span>
                ${
                  item.bestStars !== null && item.bestStars > 0
                    ? `<span class="bt-shelf-bag-card__best">${renderUiIcon('starFilled', { size: 13 })} Best ${item.bestStars.toFixed(1)}</span>`
                    : ''
                }
              </div>

              <div class="bt-shelf-bag-card__gauge-row">
                <div class="bt-shelf-bag-card__gauge-copy bt-tnum">
                  <strong>${Math.round(item.remainingWeightG)}g / ${Math.round(item.initialWeightG)}g left</strong>
                  <span>&middot; ~${item.estimatedCupsLeft} ${item.estimatedCupsLeft === 1 ? 'cup' : 'cups'}</span>
                </div>
                ${renderBagFillGaugeSvg({
                  remainingG: item.remainingWeightG,
                  initialG: item.initialWeightG,
                  pct: item.remainingPct,
                  spineHex: palette.spineAccentHex,
                  inkHex: palette.inkHex,
                  isFrozen: item.storageStatus === 'freezer',
                })}
                <div class="bt-shelf-gram-controls">
                  ${
                    item.storageStatus !== 'finished'
                      ? `<button type="button" class="bt-shelf-micro-btn bt-tnum" data-shelf-deduct-g="${escapeHtml(bag.id)}" data-cur-g="${Math.round(item.remainingWeightG)}" title="Subtract one 18g dose">-18g</button>`
                      : ''
                  }
                  <button type="button" class="bt-shelf-micro-btn" data-shelf-edit-g-toggle="${escapeHtml(bag.id)}" aria-expanded="${gramsEditing ? 'true' : 'false'}">${gramsEditing ? 'Done' : 'Set g'}</button>
                  ${
                    gramsEditing
                      ? `<input type="number" class="kp-input bt-shelf-gram-input bt-tnum" min="0" max="5000" step="1" value="${Math.round(item.remainingWeightG)}" aria-label="Remaining grams for ${escapeHtml(bag.name)}" data-shelf-gram-input="${escapeHtml(bag.id)}" />`
                      : ''
                  }
                </div>
              </div>

              <div class="bt-shelf-bag-card__actions">
                <button type="button" class="bt-btn bt-btn--terracotta bt-btn--compact bt-shelf-brew-btn" data-shelf-brew-now="${escapeHtml(bag.id)}">
                  ${renderUiIcon('brewer', { size: 16 })}
                  <span>Brew Now</span>
                </button>
                <button type="button" class="bt-btn bt-btn--clay bt-btn--compact" data-shelf-setup="${escapeHtml(bag.id)}">Setup</button>
                <button type="button" class="bt-btn bt-btn--mist bt-btn--compact" data-shelf-edit="${escapeHtml(bag.id)}">Edit</button>
                <button type="button" class="bt-btn bt-btn--mist bt-btn--compact" data-shelf-status="${escapeHtml(bag.id)}" data-next-status="${freezeNextStatus}">
                  ${renderUiIcon('freezerSnow', { size: 15 })}
                  <span>${freezeLabel}</span>
                </button>
                <button type="button" class="bt-btn bt-btn--mist bt-btn--compact" data-shelf-status="${escapeHtml(bag.id)}" data-next-status="${finishNextStatus}">${finishLabel}</button>
              </div>

              <div class="bt-shelf-tries-wrap">
                <button type="button" class="bt-shelf-tries-toggle" data-shelf-tries-toggle="${escapeHtml(bag.id)}" aria-expanded="${triesExpanded ? 'true' : 'false'}">
                  <span class="bt-tnum">Tries &amp; Brew Diff (${item.brewCount})</span>
                  ${renderUiIcon('chevronDown', { size: 15 })}
                </button>
                <div class="bt-shelf-tries-body ${triesExpanded ? '' : 'kp-hidden'}" data-shelf-tries-body="${escapeHtml(bag.id)}">
                  ${triesExpanded ? renderTryDiffSheet(item) : ''}
                </div>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  };

  const onSearchInput = (): void => {
    searchQuery = searchInput.value;
    renderGrid();
  };

  const onGramCommit = (ev: Event): void => {
    const target = ev.target as HTMLInputElement | null;
    if (!target || !target.dataset.shelfGramInput) return;
    const coffeeId = target.dataset.shelfGramInput;
    const parsed = Number(target.value);
    if (Number.isFinite(parsed) && parsed >= 0) {
      actions.onSetBagRemainingGrams?.(coffeeId, Math.round(parsed));
    }
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-shelf-add-bag]')) {
      if (actions.onStartEditCoffee) {
        actions.onStartEditCoffee(null);
      } else {
        actions.onNavigate('entry');
      }
      return;
    }

    if (target.closest('[data-shelf-clear-filters]')) {
      flavorFilter = 'all';
      searchQuery = '';
      searchInput.value = '';
      renderGrid();
      return;
    }

    const tabBtn = target.closest<HTMLElement>('[data-shelf-tab]');
    if (tabBtn?.dataset.shelfTab) {
      storageTab = tabBtn.dataset.shelfTab as ShelfStorageStatus;
      renderGrid();
      return;
    }

    const flavorBtn = target.closest<HTMLElement>('[data-shelf-flavor]');
    if (flavorBtn?.dataset.shelfFlavor) {
      flavorFilter = flavorBtn.dataset.shelfFlavor as FlavorFilterId;
      renderGrid();
      return;
    }

    const brewBtn = target.closest<HTMLElement>('[data-shelf-brew-now]');
    if (brewBtn?.dataset.shelfBrewNow) {
      const id = brewBtn.dataset.shelfBrewNow;
      if (actions.onQuickRepeatBrewFromHome) {
        actions.onQuickRepeatBrewFromHome(id);
      } else {
        actions.onSelectCoffee(id, 'brew');
      }
      return;
    }

    const setupBtn = target.closest<HTMLElement>('[data-shelf-setup]');
    if (setupBtn?.dataset.shelfSetup) {
      actions.onSelectCoffee(setupBtn.dataset.shelfSetup, 'gear');
      return;
    }

    const editBtn = target.closest<HTMLElement>('[data-shelf-edit]');
    if (editBtn?.dataset.shelfEdit && latestVm) {
      const id = editBtn.dataset.shelfEdit;
      const bag = latestVm.coffees.find((c) => c.id === id || c.coffeeId === id);
      if (bag) onEditCoffee(bag);
      return;
    }

    const statusBtn = target.closest<HTMLElement>('[data-shelf-status]');
    if (statusBtn?.dataset.shelfStatus && statusBtn.dataset.nextStatus) {
      const id = statusBtn.dataset.shelfStatus;
      const next = statusBtn.dataset.nextStatus as ShelfStorageStatus;
      if (actions.onSetBagStorageStatus) {
        actions.onSetBagStorageStatus(id, next);
      } else if (next === 'finished' || storageTab === 'finished') {
        actions.onToggleBagFinished?.(id);
      }
      return;
    }

    const deductBtn = target.closest<HTMLElement>('[data-shelf-deduct-g]');
    if (deductBtn?.dataset.shelfDeductG) {
      const id = deductBtn.dataset.shelfDeductG;
      const cur = Number(deductBtn.dataset.curG ?? '0');
      const nextG = Math.max(0, Math.round(cur - 18));
      actions.onSetBagRemainingGrams?.(id, nextG);
      return;
    }

    const editGToggle = target.closest<HTMLElement>('[data-shelf-edit-g-toggle]');
    if (editGToggle?.dataset.shelfEditGToggle) {
      const id = editGToggle.dataset.shelfEditGToggle;
      if (editingGramsIds.has(id)) {
        editingGramsIds.delete(id);
      } else {
        editingGramsIds.add(id);
      }
      renderGrid();
      if (editingGramsIds.has(id)) {
        root.querySelector<HTMLInputElement>(`[data-shelf-gram-input="${CSS.escape(id)}"]`)?.focus();
      }
      return;
    }

    const triesBtn = target.closest<HTMLElement>('[data-shelf-tries-toggle]');
    if (triesBtn?.dataset.shelfTriesToggle) {
      const id = triesBtn.dataset.shelfTriesToggle;
      if (expandedTriesIds.has(id)) {
        expandedTriesIds.delete(id);
      } else {
        expandedTriesIds.add(id);
      }
      renderGrid();
    }
  };

  searchInput.addEventListener('input', onSearchInput);
  root.addEventListener('change', onGramCommit);
  root.addEventListener('click', onClick);

  const update = (vm: UiViewModel): void => {
    latestVm = vm;
    latestCards =
      vm.shelfBags && vm.shelfBags.length > 0 ? vm.shelfBags : buildFallbackShelfCards(vm);
    renderGrid();
  };

  return {
    element: root,
    update,
    dispose(): void {
      searchInput.removeEventListener('input', onSearchInput);
      root.removeEventListener('change', onGramCommit);
      root.removeEventListener('click', onClick);
    },
  };
}
