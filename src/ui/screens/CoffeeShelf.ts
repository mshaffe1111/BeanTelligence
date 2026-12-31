/**
 * BeanTelligence — Dedicated Visual Roastery Coffee Shelf & Freezer Vault (`#/shelf`)
 *  - DAK × Onyx matte flavor-colored roastery bags (`BagFlavorPalette`)
 *  - Storage tabs (`Active Shelf` | `Freezer Vault` | `Finished`), Flavor-Mood filter, & live search
 *  - Custom SVG Remaining-Gram Bag Fill Gauge + 1-tap inline gram adjustment (`onSetBagRemainingGrams`)
 *  - Expandable Per-Bag `Try #1 -> #2 -> #3` Side-by-Side Brew & Taste Diff Sheet (`BT-130`)
 *  - 100% lossless fallback derivation from `vm.coffees` & `vm.tastings` if `vm.shelfBags` is absent
 */

import type { BagFlavorPaletteId, BrewMethodId, CoffeeBag } from '../../core/contracts.ts';
import { classifyBagFlavorPalette } from '../../core/index.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import type {
  CoffeeSpendViewModel,
  ConciergeMood,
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
import {
  buildGoldRecipeSharePayload,
  computeJoyPerDollarHallOfFame,
  decodeGoldRecipeShareCode,
  encodeGoldRecipeShareCode,
  recommendMorningConciergePicks,
  renderGoldRecipeTradingCardPng,
} from '../utils/sprint15Instruments.ts';
import {
  EDIT_TASTING_SESSION_KEY,
  getTastingCvaScore,
  getTastingEffectiveEyPct,
  getTastingMeasuredTdsPct,
  setModalOverlayState,
  sortTastingsChronologicallyAsc,
  summarizeBagReviews,
  type BagReviewSummary,
} from '../utils/sprint16PalateHelpers.ts';

type FlavorFilterId = 'all' | BagFlavorPaletteId;
type ShelfSortId =
  | 'best_rated'
  | 'easy_stars'
  | 'sca_score'
  | 'palate_match'
  | 'elevation'
  | 'best_value'
  | 'newest'
  | 'name_az';

const SHELF_SORT_OPTIONS: ReadonlyArray<{ readonly id: ShelfSortId; readonly label: string }> = [
  { id: 'best_rated', label: 'Best Rated' },
  { id: 'easy_stars', label: 'Easy Stars' },
  { id: 'sca_score', label: 'SCA Score' },
  { id: 'palate_match', label: 'Palate Match' },
  { id: 'elevation', label: 'Elevation' },
  { id: 'best_value', label: 'Best Value' },
  { id: 'newest', label: 'Newest' },
  { id: 'name_az', label: 'A–Z' },
];

const FLAVOR_FILTER_OPTIONS: ReadonlyArray<{ readonly id: FlavorFilterId; readonly label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'berry_rose', label: 'Berry' },
  { id: 'citrus_apricot', label: 'Citrus' },
  { id: 'floral_sage', label: 'Floral' },
  { id: 'cacao_hazelnut', label: 'Cacao' },
  { id: 'spiced_terracotta', label: 'Spiced' },
  { id: 'tropical_coral', label: 'Tropical' },
];

type ShelfFilterTab = 'active' | 'freezer' | 'finished' | 'all';

function deriveCoffeeSpendFallback(vm: UiViewModel): CoffeeSpendViewModel {
  if (vm.coffeeSpend) return vm.coffeeSpend;
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  let thisMonthBeansSpend = 0;
  let allTimeBeansSpend = 0;
  let pricedBagCount = 0;
  let homeCupSum = 0;
  let homeCupN = 0;
  for (const bag of vm.coffees) {
    const p = typeof bag.price === 'number' && Number.isFinite(bag.price) && bag.price > 0 ? bag.price : 0;
    if (p > 0) {
      pricedBagCount += 1;
      allTimeBeansSpend += p;
      const dStr = (bag.roastDate || bag.createdAt || '').slice(0, 7);
      if (dStr === ym) thisMonthBeansSpend += p;
      const wG = typeof bag.bagWeightG === 'number' && bag.bagWeightG >= 18 ? bag.bagWeightG : 340;
      homeCupSum += (p * 18) / wG;
      homeCupN += 1;
    }
  }
  let thisMonthCafeSpend = 0;
  let allTimeCafeSpend = 0;
  let cafeVisitCount = 0;
  for (const d of vm.shopDrinks ?? []) {
    const p = typeof d.price === 'number' && Number.isFinite(d.price) && d.price > 0 ? d.price : 0;
    cafeVisitCount += 1;
    if (p > 0) {
      allTimeCafeSpend += p;
      const dStr = (d.date || '').slice(0, 7);
      if (dStr === ym) thisMonthCafeSpend += p;
    }
  }
  return {
    currencySymbol: '$',
    thisMonthBeansSpend,
    thisMonthCafeSpend,
    thisMonthTotalSpend: thisMonthBeansSpend + thisMonthCafeSpend,
    allTimeBeansSpend,
    allTimeCafeSpend,
    allTimeTotalSpend: allTimeBeansSpend + allTimeCafeSpend,
    pricedBagCount,
    cafeVisitCount,
    avgHomeCostPerCup: homeCupN > 0 ? homeCupSum / homeCupN : null,
    avgCafeDrinkCost: cafeVisitCount > 0 && allTimeCafeSpend > 0 ? allTimeCafeSpend / cafeVisitCount : null,
  };
}

function statusBadgeLabel(status: ShelfStorageStatus): string {
  switch (status) {
    case 'low':
      return 'Running Low';
    case 'freezer':
      return 'In Freezer';
    case 'finished':
      return 'All Out';
    default:
      return 'On Counter';
  }
}

function recommendBrewerForBag(bag: CoffeeBag): {
  methodId: BrewMethodId;
  methodName: string;
  reason: string;
} {
  const roast = bag.roastLevel ?? 'medium_light';
  const proc = bag.process ?? 'washed';
  if ((roast === 'light' || roast === 'medium_light') && (proc === 'washed' || proc === 'honey')) {
    return {
      methodId: 'v60',
      methodName: 'Hario V60',
      reason: 'Fast conical flow highlights delicate florals and bright fruit clarity.',
    };
  }
  if (proc === 'natural' || proc === 'anaerobic' || proc === 'co_ferment' || proc === 'thermal_shock') {
    return {
      methodId: 'kalita',
      methodName: 'Kalita Wave',
      reason: 'Flat-bottom percolation delivers syrupy berry sweetness without choking on fines.',
    };
  }
  if (roast === 'dark' || roast === 'medium_dark') {
    return {
      methodId: 'switch',
      methodName: 'Hario Switch',
      reason: 'Hybrid immersion rounds out dark cocoa notes with a clean, sweet finish.',
    };
  }
  return {
    methodId: 'orea_v4',
    methodName: 'Orea V4',
    reason: 'Low-bypass flat bed maximizes balanced sweetness and everyday clarity.',
  };
}

function renderPouchWaxSealSvg(foilHex: string, spineHex: string): string {
  return `
    <svg class="bt-pouch-seal" viewBox="0 0 28 28" width="22" height="22" aria-hidden="true">
      <path d="M14 1.5l2.7 1.9 3.2-.5 1.4 2.9 2.9 1.4-.5 3.2L26 14l-2 2.8.5 3.2-2.9 1.4-1.4 2.9-3.2-.5L14 26.5l-2.7-1.9-3.2.5-1.4-2.9-2.9-1.4.5-3.2L2 14l2-2.8-.5-3.2 2.9-1.4 1.4-2.9 3.2.5z" fill="${escapeHtml(foilHex)}" stroke="${escapeHtml(spineHex)}" stroke-width="1.2"/>
      <ellipse cx="14" cy="14" rx="3.2" ry="4.6" fill="${escapeHtml(spineHex)}" transform="rotate(-18 14 14)"/>
      <path d="M12.9 10.2c1.4 2.2 1.4 5.4 0 7.6" fill="none" stroke="${escapeHtml(foilHex)}" stroke-width="1.1" stroke-linecap="round" transform="rotate(-18 14 14)"/>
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
    const matching = sortTastingsChronologicallyAsc(
      vm.tastings.filter((t) => idSet.has(t.coffeeId)),
    );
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
      const measuredTds = getTastingMeasuredTdsPct(t);
      const effectiveEy = getTastingEffectiveEyPct(t);
      const cvaScore = getTastingCvaScore(t);
      return {
        tryNumber: idx + 1,
        tastingId: t.id,
        dateLabel: t.cuppingDate || t.savedAt.slice(0, 10),
        methodName: t.brew.methodRaw || t.brew.methodId,
        grindLabel: t.brew.grindSetting || (t.brew.grindTargetUm ? `${Math.round(t.brew.grindTargetUm)} µm` : ''),
        tempLabel,
        ratioLabel: typeof t.brew.ratio === 'number' ? formatRatio(t.brew.ratio) : '',
        ratingStars: stars,
        cvaScore: cvaScore ?? undefined,
        tdsPct: measuredTds ?? undefined,
        eyPct: effectiveEy ?? undefined,
        tdsMeasured: measuredTds !== null,
        symptom: t.dialIn.symptom ?? '',
        summaryNotes: (t.generalNotes ?? '').trim(),
        deltaFromPrevLabel: deltas.length > 0 ? deltas.join(' · ') : undefined,
      };
    });

    const costPerCupLabel =
      typeof bag.price === 'number' &&
      Number.isFinite(bag.price) &&
      bag.price > 0 &&
      initialWeightG >= 18
        ? `$${(bag.price / Math.max(1, initialWeightG / 18)).toFixed(2)}/cup`
        : undefined;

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
      costPerCupLabel,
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

  let storageTab: ShelfFilterTab = 'active';
  let goldOnly = false;
  let flavorFilter: FlavorFilterId = 'all';
  let sortMode: ShelfSortId = 'best_rated';
  let searchQuery = '';
  let confirmDeleteId: string | null = null;
  let managingBagId: string | null = null;
  const expandedTriesIds = new Set<string>();
  const localStatusOverrides = new Map<string, ShelfStorageStatus>();
  let latestVm: UiViewModel | null = null;
  let latestCards: readonly ShelfBagCardViewModel[] = [];

  root.innerHTML = `
    <div class="bt-screen-head bt-shelf-head">
      <div class="bt-screen-head__copy">
        <h1>My Coffee Shelf + Spend</h1>
      </div>
      <button type="button" id="bt-shelf-add-bag" class="bt-btn bt-btn--terracotta bt-btn--compact" data-shelf-add-bag="1">
        ${renderUiIcon('addBag', { size: 18 })}
        <span>+ Add Coffee</span>
      </button>
    </div>

    <section id="bt-shelf-spend-strip" class="bt-spend-ledger-strip bt-tnum" data-shelf-spend-strip="1" aria-label="Coffee spend ledger"></section>

    <div class="bt-shelf-discovery-bar" aria-label="Barista concierge, value hall of fame, and recipe code tools">
      <button type="button" id="bt-shelf-pick-for-me" class="bt-btn bt-btn--compact bt-btn--forest" data-shelf-panel-toggle="concierge" aria-expanded="false">
        <span>Pick My Cup For Me</span>
      </button>
      <button type="button" id="bt-shelf-worth-rebuy" class="bt-btn bt-btn--compact bt-btn--clay" data-shelf-panel-toggle="hof" aria-expanded="false">
        <span>Worth Re-Buying?</span>
      </button>
      <button type="button" id="bt-shelf-btgold-toggle" class="bt-btn bt-btn--compact bt-btn--mist bt-shelf-discovery-bar__wide" data-shelf-panel-toggle="btgold" aria-expanded="false">
        <span>Import Recipe Code</span>
      </button>
    </div>
    <section id="bt-shelf-discovery-panel" class="bt-shelf-discovery-panel kp-hidden" data-shelf-discovery-panel="1"></section>

    <div class="bt-shelf-toolbar">
      <div class="bt-shelf-tab-strip">
        <div class="bt-sliding-track bt-sliding-track--full" role="tablist" aria-label="Household coffee status">
          <button type="button" class="bt-sliding-track__opt" role="tab" data-shelf-tab="active" aria-selected="true" aria-pressed="true" data-shelf-tab-active="1">Counter (0)</button>
          <button type="button" class="bt-sliding-track__opt" role="tab" data-shelf-tab="freezer" aria-selected="false" aria-pressed="false" data-shelf-tab-freezer="1">Freezer (0)</button>
          <button type="button" class="bt-sliding-track__opt" role="tab" data-shelf-tab="finished" aria-selected="false" aria-pressed="false" data-shelf-tab-finished="1">Out (0)</button>
          <button type="button" class="bt-sliding-track__opt" role="tab" data-shelf-tab="all" aria-selected="false" aria-pressed="false" data-shelf-tab-all="1">All (0)</button>
        </div>
        <button type="button" id="bt-shelf-gold-filter" class="bt-btn bt-btn--compact bt-btn--clay bt-shelf-gold-filter-btn bt-tnum" data-shelf-gold-only="1" aria-pressed="false">
          ${renderUiIcon('starFilled', { size: 15 })}
          <span data-shelf-gold-label="1">Gold (0)</span>
        </button>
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
        <div class="bt-shelf-sort-bar" role="group" aria-label="Sort saved coffees">
          <span class="bt-reviews-sort-label">Sort:</span>
          ${SHELF_SORT_OPTIONS.map(
            (opt) =>
              `<button type="button" class="bt-rev-sort-btn" data-shelf-sort="${opt.id}" aria-pressed="${opt.id === 'best_rated' ? 'true' : 'false'}">${escapeHtml(opt.label)}</button>`,
          ).join('')}
        </div>
      </div>
    </div>

    <div class="bt-shelf-grid" data-shelf-grid="1"></div>
    <div class="bt-shelf-manage-host kp-hidden" data-shelf-manage-host="1"></div>
  `;

  const spendStripEl = root.querySelector('#bt-shelf-spend-strip') as HTMLElement;
  const discoveryPanelEl = root.querySelector('[data-shelf-discovery-panel]') as HTMLElement;
  let activeDiscoveryPanel: '' | 'concierge' | 'hof' | 'btgold' = '';
  let shelfConciergeMood: ConciergeMood = 'bright_juicy';
  let shelfEveningDecafOnly = false;
  let shelfBtGoldStatus = '';

  const renderDiscoveryPanel = (): void => {
    root.querySelectorAll<HTMLElement>('[data-shelf-panel-toggle]').forEach((b) => {
      b.setAttribute('aria-expanded', b.dataset.shelfPanelToggle === activeDiscoveryPanel ? 'true' : 'false');
    });
    if (!activeDiscoveryPanel || !latestVm) {
      discoveryPanelEl.classList.add('kp-hidden');
      discoveryPanelEl.innerHTML = '';
      return;
    }
    discoveryPanelEl.classList.remove('kp-hidden');

    if (activeDiscoveryPanel === 'concierge') {
      const localHour =
        typeof latestVm.localHourOverride === 'number'
          ? latestVm.localHourOverride
          : new Date().getHours();
      const isEvening = localHour >= 16 || localHour < 5;
      const picks = recommendMorningConciergePicks(
        latestVm.coffees,
        latestVm.shelfBags,
        latestVm.tastings,
        localHour,
        shelfConciergeMood,
        shelfEveningDecafOnly,
      );
      discoveryPanelEl.innerHTML = `
        <div class="bt-discovery-head">
          <strong>${isEvening ? 'Evening Barista Concierge' : 'Morning Barista Concierge'}</strong>
          ${
            isEvening
              ? `<button type="button" class="bt-concierge-decaf-btn" data-shelf-decaf-toggle="1" aria-pressed="${shelfEveningDecafOnly ? 'true' : 'false'}">Evening Decaf (${shelfEveningDecafOnly ? 'On' : 'Off'})</button>`
              : ''
          }
        </div>
        <div class="bt-concierge-moods">
          <button type="button" class="bt-concierge-mood-btn" data-shelf-mood="bright_juicy" aria-pressed="${shelfConciergeMood === 'bright_juicy' ? 'true' : 'false'}">Bright &amp; Juicy</button>
          <button type="button" class="bt-concierge-mood-btn" data-shelf-mood="sweet_chocolate" aria-pressed="${shelfConciergeMood === 'sweet_chocolate' ? 'true' : 'false'}">Sweet &amp; Cocoa</button>
          <button type="button" class="bt-concierge-mood-btn" data-shelf-mood="fast_espresso" aria-pressed="${shelfConciergeMood === 'fast_espresso' ? 'true' : 'false'}">Fast 60s Shot</button>
          <button type="button" class="bt-concierge-mood-btn" data-shelf-mood="surprise" aria-pressed="${shelfConciergeMood === 'surprise' ? 'true' : 'false'}">Surprise Me</button>
        </div>
        <div class="bt-concierge-picks">
          ${
            picks.length === 0
              ? '<p class="kp-hint">Add an open bag to get tailored barista picks.</p>'
              : picks
                  .map(
                    (p, idx) => `
                      <div class="bt-concierge-pick ${idx === 0 ? 'is-top' : ''}">
                        <div class="bt-concierge-pick__top">
                          <div>
                            <span class="bt-concierge-pick__rank">${idx === 0 ? 'TOP PICK' : `#${idx + 1}`}</span>
                            <strong>${escapeHtml(p.bag.name || 'Coffee')}</strong>
                          </div>
                          <button type="button" class="bt-btn bt-btn--compact bt-btn--terracotta" data-shelf-brew-now="${escapeHtml(p.bag.id)}">Brew &rarr;</button>
                        </div>
                        <p class="bt-concierge-pick__reason">${escapeHtml(p.headlineReason)}</p>
                      </div>
                    `,
                  )
                  .join('')
          }
        </div>
      `;
      return;
    }

    if (activeDiscoveryPanel === 'hof') {
      const hof = computeJoyPerDollarHallOfFame(latestVm.coffees, latestVm.tastings);
      discoveryPanelEl.innerHTML = `
        <div class="bt-discovery-head">
          <strong>Worth Re-Buying? · Joy-per-Dollar Hall of Fame</strong>
          <span class="kp-hint bt-tnum">Enjoyment &divide; Cost/Cup</span>
        </div>
        ${
          hof.length === 0
            ? '<p class="kp-hint">Add a bag price (e.g. $22) when entering beans to build your Joy-per-Dollar Hall of Fame.</p>'
            : `<div class="bt-hof-list">
                ${hof
                  .map(
                    (row, idx) => `
                      <div class="bt-hof-row">
                        <span class="bt-hof-row__rank bt-tnum">#${idx + 1}</span>
                        <div class="bt-hof-row__copy">
                          <strong>${escapeHtml(row.bag.name || 'Coffee')}</strong>
                          <span class="bt-tnum">${escapeHtml(row.bag.roaster || 'Specialty')} &middot; $${row.costPerCup.toFixed(2)}/cup &middot; ${escapeHtml(row.ratingLabel)} &middot; <em>${escapeHtml(row.verdictLabel)}</em></span>
                        </div>
                        ${
                          row.safeRoasterUrl
                            ? `<a href="${escapeHtml(row.safeRoasterUrl)}" target="_blank" rel="noopener noreferrer" class="bt-btn bt-btn--compact bt-btn--mist">Roaster &rarr;</a>`
                            : `<button type="button" class="bt-btn bt-btn--compact bt-btn--mist" data-shelf-brew-now="${escapeHtml(row.bag.id)}">Brew</button>`
                        }
                      </div>
                    `,
                  )
                  .join('')}
              </div>`
        }
      `;
      return;
    }

    discoveryPanelEl.innerHTML = `
      <div class="bt-discovery-head">
        <strong>Import Friend&rsquo;s Recipe Code</strong>
      </div>
      <div class="bt-gold-share-panel__import">
        <label class="kp-sr-only" for="bt-shelf-btgold-input">Paste a friend's recipe code</label>
        <input id="bt-shelf-btgold-input" class="kp-input bt-tnum" type="text" placeholder="Paste friend's recipe code to match your grinder" />
        <button type="button" class="bt-btn bt-btn--compact bt-btn--terracotta" data-shelf-import-btgold="1">Translate &rarr;</button>
      </div>
      ${shelfBtGoldStatus ? `<p class="kp-hint bt-tnum" style="margin-top:6px;">${escapeHtml(shelfBtGoldStatus)}</p>` : ''}
    `;
  };
  const tabActiveEl = root.querySelector('[data-shelf-tab-active]') as HTMLButtonElement;
  const tabFreezerEl = root.querySelector('[data-shelf-tab-freezer]') as HTMLButtonElement;
  const tabFinishedEl = root.querySelector('[data-shelf-tab-finished]') as HTMLButtonElement;
  const tabAllEl = root.querySelector('[data-shelf-tab-all]') as HTMLButtonElement;
  const goldFilterBtn = root.querySelector('#bt-shelf-gold-filter') as HTMLButtonElement;
  const goldFilterLabelEl = root.querySelector('[data-shelf-gold-label]') as HTMLElement;
  const searchInput = root.querySelector('#bt-shelf-search') as HTMLInputElement;
  const gridEl = root.querySelector('[data-shelf-grid]') as HTMLElement;
  const manageHostEl = root.querySelector('[data-shelf-manage-host]') as HTMLElement;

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
        const rawTasting = latestVm?.tastings.find((t) => t.id === entry.tastingId);
        const tdsVal =
          entry.tdsMeasured && typeof entry.tdsPct === 'number' && entry.tdsPct > 0
            ? entry.tdsPct
            : getTastingMeasuredTdsPct(rawTasting);
        const eyVal =
          typeof entry.eyPct === 'number' && entry.eyPct > 0
            ? entry.eyPct
            : getTastingEffectiveEyPct(rawTasting);
        const cvaVal = entry.cvaScore ?? getTastingCvaScore(rawTasting);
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
              ${
                cvaVal !== null && cvaVal !== undefined
                  ? `<span class="bt-rev-badge bt-rev-badge--sca">SCA ${cvaVal.toFixed(1)}</span>`
                  : ''
              }
            </div>
            ${specs ? `<div class="bt-shelf-try-row__specs bt-tnum">${escapeHtml(specs)}</div>` : ''}
            ${
              tdsVal !== null && tdsVal !== undefined
                ? `<div class="bt-shelf-try-tds bt-tnum">&#9670; ${tdsVal.toFixed(2)}% TDS${eyVal !== null && eyVal !== undefined ? ` &middot; ${eyVal.toFixed(1)}% EY` : ''}</div>`
                : ''
            }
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
            <div class="bt-shelf-try-row__foot bt-shelf-try-row__foot--split">
              <button type="button" class="bt-shelf-load-try-btn" data-shelf-load-try="${escapeHtml(entry.tastingId)}" data-shelf-load-coffee="${escapeHtml(item.bag.id)}">
                <span>Load Try &rarr;</span>
              </button>
              <button type="button" class="bt-shelf-edit-try-btn" data-shelf-edit-try="${escapeHtml(entry.tastingId)}">
                <span>Edit / Add TDS</span>
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    return `${sparkHtml}<div class="bt-shelf-try-list">${rows}</div>`;
  };

  const renderManageSheet = (): void => {
    const item = managingBagId
      ? latestCards.find((c) => c.bag.id === managingBagId || c.bag.coffeeId === managingBagId)
      : null;
    if (!item) {
      managingBagId = null;
      manageHostEl.classList.add('kp-hidden');
      manageHostEl.innerHTML = '';
      setModalOverlayState('shelf-manage-sheet', false);
      return;
    }
    setModalOverlayState('shelf-manage-sheet', true, () => {
      managingBagId = null;
      confirmDeleteId = null;
      manageHostEl.classList.add('kp-hidden');
      manageHostEl.innerHTML = '';
    });
    const { bag, palette } = item;
    const effectiveStatus: ShelfStorageStatus =
      localStatusOverrides.get(bag.id) ?? item.storageStatus;
    const notes = normalizeBagNotes(bag.bagNotes, bag.bagNotesRaw, 6);
    const subtitle = formatCoffeeSubtitleMeta(bag);
    const triesExpanded = expandedTriesIds.has(bag.id);
    const freezeNextStatus: ShelfStorageStatus =
      effectiveStatus === 'freezer' ? 'active' : 'freezer';
    const freezeLabel = effectiveStatus === 'freezer' ? 'Thaw to Counter' : 'Move to Freezer';
    const costLabel =
      item.costPerCupLabel ??
      (typeof bag.price === 'number' && bag.price > 0 && item.initialWeightG >= 18
        ? `$${((bag.price * 18) / item.initialWeightG).toFixed(2)}/cup`
        : '');

    manageHostEl.classList.remove('kp-hidden');
    manageHostEl.innerHTML = `
      <div class="bt-shelf-manage-backdrop" data-shelf-manage-close="1"></div>
      <div
        class="bt-shelf-manage-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Manage ${escapeHtml(bag.name || 'Coffee Bag')}"
        style="--bag-surface:${escapeHtml(palette.cardSurfaceHex)};--bag-spine:${escapeHtml(palette.spineAccentHex)};--bag-ink:${escapeHtml(palette.inkHex)};--bag-foil:${escapeHtml(palette.foilBadgeHex)};"
      >
        <div class="bt-pouch-crimp" aria-hidden="true"></div>
        <div class="bt-shelf-manage-sheet__head">
          <div class="bt-shelf-manage-sheet__title-wrap">
            <div class="bt-row" style="gap:6px;align-items:center;">
              ${renderPouchWaxSealSvg(palette.foilBadgeHex, palette.spineAccentHex)}
              <span class="bt-shelf-foil-stamp">${escapeHtml(palette.label)}</span>
              ${item.isActive ? '<span class="bt-shelf-status-tag bt-shelf-status-tag--active">ON BAR</span>' : ''}
              ${item.hasGoldLock ? `<span class="bt-shelf-status-tag bt-shelf-status-tag--gold">${renderUiIcon('starFilled', { size: 11 })} GOLD</span>` : ''}
            </div>
            <h2 class="bt-shelf-manage-sheet__title">${escapeHtml(bag.name || 'Untitled Coffee')}</h2>
            ${subtitle ? `<p class="bt-shelf-bag-card__meta bt-tnum">${escapeHtml(subtitle)}</p>` : ''}
          </div>
          <button type="button" class="bt-icon-action" data-shelf-manage-close="1" aria-label="Close bag manager">
            ${renderUiIcon('close', { size: 20 })}
          </button>
        </div>

        <div class="bt-shelf-manage-sheet__body">
          <p class="bt-shelf-bag-card__notes">${escapeHtml(notes.length > 0 ? notes.join(' · ') : palette.tastingMoodLine)}</p>
          ${(() => {
            const bestDev = recommendBrewerForBag(bag);
            return `
              <div class="bt-best-brewer-card bt-best-brewer-card--compact">
                <div class="bt-best-brewer-card__top">
                  <strong class="bt-best-brewer-card__headline">&#9733; Best Device: ${escapeHtml(bestDev.methodName)}</strong>
                  <button type="button" class="bt-btn bt-btn--compact bt-btn--clay" data-shelf-brew-method="${escapeHtml(bestDev.methodId)}" data-shelf-brew-bag="${escapeHtml(bag.id)}">
                    <span>Use &rarr;</span>
                  </button>
                </div>
                <p class="bt-best-brewer-card__reason">${escapeHtml(bestDev.reason)}</p>
              </div>
            `;
          })()}

          <div class="bt-shelf-bag-card__freshness bt-tnum">
            <span>${escapeHtml(item.freshnessBadge)}</span>
            <div class="bt-shelf-bag-card__freshness-right">
              ${costLabel ? `<span class="bt-shelf-cost-tag">${escapeHtml(costLabel)}</span>` : ''}
              ${
                item.bestStars !== null && item.bestStars > 0
                  ? `<span class="bt-shelf-bag-card__best">${renderUiIcon('starFilled', { size: 13 })} Best ${item.bestStars.toFixed(1)}</span>`
                  : ''
              }
            </div>
          </div>

          <div class="bt-shelf-status-picker">
            <span class="kp-label">Household Status (1-Tap Update)</span>
            <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Household bag status">
              <button type="button" class="bt-sliding-track__opt" data-shelf-status="${escapeHtml(bag.id)}" data-next-status="active" aria-pressed="${effectiveStatus === 'active' ? 'true' : 'false'}">On Counter</button>
              <button type="button" class="bt-sliding-track__opt" data-shelf-status="${escapeHtml(bag.id)}" data-next-status="low" aria-pressed="${effectiveStatus === 'low' ? 'true' : 'false'}">Running Low</button>
              <button type="button" class="bt-sliding-track__opt" data-shelf-status="${escapeHtml(bag.id)}" data-next-status="finished" aria-pressed="${effectiveStatus === 'finished' ? 'true' : 'false'}">All Out</button>
            </div>
            <p class="kp-hint" style="font-size:0.76rem;margin-top:4px;">Marking All Out archives this coffee cleanly while keeping its Gold recipe, tasting notes, and spend record.</p>
          </div>

          <div class="bt-shelf-manage-actions">
            <button type="button" class="bt-btn bt-btn--terracotta bt-btn--compact" data-shelf-brew-now="${escapeHtml(bag.id)}">
              ${renderUiIcon('brewer', { size: 16 })}
              <span>Brew Now &rarr;</span>
            </button>
            <button type="button" class="bt-btn bt-btn--clay bt-btn--compact" data-shelf-setup="${escapeHtml(bag.id)}">Brewer Setup</button>
            <button type="button" class="bt-btn bt-btn--mist bt-btn--compact" data-shelf-edit="${escapeHtml(bag.id)}">Edit Coffee</button>
            <button type="button" class="bt-btn bt-btn--forest bt-btn--compact" data-shelf-share-card="${escapeHtml(bag.id)}">
              ${renderUiIcon('downloadSave', { size: 15 })}
              <span>Gold Card PNG</span>
            </button>
            <button type="button" class="bt-btn bt-btn--mist bt-btn--compact" data-shelf-copy-btgold="${escapeHtml(bag.id)}">
              ${renderUiIcon('copy', { size: 15 })}
              <span>Copy Recipe Code</span>
            </button>
            <button type="button" class="bt-btn bt-btn--mist bt-btn--compact" data-shelf-status="${escapeHtml(bag.id)}" data-next-status="${freezeNextStatus}">
              ${renderUiIcon('freezerSnow', { size: 15 })}
              <span>${freezeLabel}</span>
            </button>
            ${
              actions.onDeleteCoffee
                ? `<button type="button" class="bt-btn bt-btn--compact ${confirmDeleteId === bag.id ? 'bt-btn--danger-confirm' : 'bt-btn--mist'}" data-shelf-delete="${escapeHtml(bag.id)}">${renderUiIcon('trash', { size: 15 })}<span>${confirmDeleteId === bag.id ? 'Confirm Delete?' : 'Delete Coffee'}</span></button>`
                : ''
            }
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
        <div class="bt-shelf-manage-sheet__foot">
          <button type="button" class="bt-btn bt-btn--forest" style="width:100%;" data-shelf-manage-close="1">
            <span>Done</span>
          </button>
        </div>
      </div>
    `;
  };

  const renderSpendStrip = (vm: UiViewModel): void => {
    const sp = deriveCoffeeSpendFallback(vm);
    const sym = sp.currencySymbol || '$';
    const homeCupText =
      sp.avgHomeCostPerCup !== null && Number.isFinite(sp.avgHomeCostPerCup)
        ? `~${sym}${sp.avgHomeCostPerCup.toFixed(2)} / cup`
        : 'Add bag price';
    spendStripEl.innerHTML = `
      <div class="bt-spend-cell">
        <span class="bt-spend-cell__k">This Month</span>
        <strong class="bt-spend-cell__v">${escapeHtml(sym)}${sp.thisMonthTotalSpend.toFixed(2)}</strong>
        <span class="bt-spend-cell__sub">${escapeHtml(sym)}${Math.round(sp.thisMonthBeansSpend)} Beans + ${escapeHtml(sym)}${Math.round(sp.thisMonthCafeSpend)} Caf&eacute;</span>
      </div>
      <div class="bt-spend-cell">
        <span class="bt-spend-cell__k">All Tracked Spend</span>
        <strong class="bt-spend-cell__v">${escapeHtml(sym)}${sp.allTimeTotalSpend.toFixed(2)}</strong>
        <span class="bt-spend-cell__sub">${sp.pricedBagCount} ${sp.pricedBagCount === 1 ? 'bag' : 'bags'} &middot; ${sp.cafeVisitCount} caf&eacute; ${sp.cafeVisitCount === 1 ? 'drink' : 'drinks'}</span>
      </div>
      <div class="bt-spend-cell">
        <span class="bt-spend-cell__k">True Home Cup</span>
        <strong class="bt-spend-cell__v">${escapeHtml(homeCupText)}</strong>
        <span class="bt-spend-cell__sub">Price &times; 18g &divide; bag size</span>
      </div>
    `;
  };

  const getEffectiveStatus = (item: ShelfBagCardViewModel): ShelfStorageStatus =>
    localStatusOverrides.get(item.bag.id) ?? item.storageStatus;

  const renderGrid = (): void => {
    const onCounterCount = latestCards.filter((c) => {
      const st = getEffectiveStatus(c);
      return st === 'active' || st === 'low';
    }).length;
    const freezerCount = latestCards.filter((c) => getEffectiveStatus(c) === 'freezer').length;
    const finishedCount = latestCards.filter((c) => getEffectiveStatus(c) === 'finished').length;
    const goldCount = latestCards.filter((c) => c.hasGoldLock).length;

    tabActiveEl.textContent = `Counter (${onCounterCount})`;
    tabFreezerEl.textContent = `Freezer (${freezerCount})`;
    tabFinishedEl.textContent = `Out (${finishedCount})`;
    tabAllEl.textContent = `All (${latestCards.length})`;
    goldFilterLabelEl.textContent = `Gold (${goldCount})`;
    goldFilterBtn.setAttribute('aria-pressed', goldOnly ? 'true' : 'false');
    goldFilterBtn.classList.toggle('is-active', goldOnly);

    root.querySelectorAll<HTMLElement>('[data-shelf-tab]').forEach((b) => {
      const sel = b.dataset.shelfTab === storageTab;
      b.setAttribute('aria-selected', sel ? 'true' : 'false');
      b.setAttribute('aria-pressed', sel ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shelf-flavor]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shelfFlavor === flavorFilter ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shelf-sort]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shelfSort === sortMode ? 'true' : 'false');
    });

    if (latestCards.length === 0) {
      gridEl.innerHTML = `
        <div class="bt-shelf-empty">
          <img src="./art/roastery_bag.png" class="bt-shelf-empty__bag" alt="Specialty coffee roastery bag" width="120" height="120" decoding="async" />
          <div class="bt-shelf-empty__copy">
            <h2>Your Coffee Shelf is Ready</h2>
            <p class="kp-hint">Save bags you want to track for flavor notes and coffee spend, or use Quick 1-Cup on Brew anytime without saving a bag.</p>
            <button type="button" class="bt-btn bt-btn--terracotta" data-shelf-add-bag="1">
              ${renderUiIcon('addBag', { size: 18 })}
              <span>+ Add Coffee</span>
            </button>
          </div>
        </div>
      `;
      renderManageSheet();
      return;
    }

    const q = searchQuery.trim().toLowerCase();
    const visible = latestCards.filter((item) => {
      const effStatus = getEffectiveStatus(item);
      if (goldOnly) {
        if (!item.hasGoldLock) return false;
      } else if (storageTab === 'active') {
        if (effStatus !== 'active' && effStatus !== 'low') return false;
      } else if (storageTab !== 'all' && effStatus !== storageTab) {
        return false;
      }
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
            ? 'No All Out past coffees archived yet.'
            : 'No coffees match that filter.';
      gridEl.innerHTML = `
        <div class="bt-shelf-empty bt-shelf-empty--compact">
          <img src="./art/beanjamin/mug.png" class="bt-bean-companion" alt="Beanjamin" width="68" height="68" decoding="async" />
          <div class="bt-shelf-empty__copy">
            <strong>${escapeHtml(emptyLabel)}</strong>
            <p class="kp-hint">${
              storageTab === 'freezer'
                ? 'Freeze peak-day bags right from any bag menu to pause aging.'
                : 'Clear search or tap All to see every saved coffee.'
            }</p>
            ${
              flavorFilter !== 'all' || q || goldOnly
                ? '<button type="button" class="bt-btn bt-btn--compact bt-btn--mist" data-shelf-clear-filters="1">Show All Coffees</button>'
                : ''
            }
          </div>
        </div>
      `;
      renderManageSheet();
      return;
    }

    const reviewSummaryById = new Map<string, BagReviewSummary>();
    if (latestVm) {
      for (const item of visible) {
        reviewSummaryById.set(
          item.bag.id,
          summarizeBagReviews(item.bag, latestVm.coffees, latestVm.tastings),
        );
      }
    }

    const sortedVisible = [...visible].sort((a, b) => {
      const sa = reviewSummaryById.get(a.bag.id);
      const sb = reviewSummaryById.get(b.bag.id);
      const costA =
        typeof a.bag.price === 'number' && a.bag.price > 0 && a.initialWeightG >= 18
          ? (a.bag.price * 18) / a.initialWeightG
          : Infinity;
      const costB =
        typeof b.bag.price === 'number' && b.bag.price > 0 && b.initialWeightG >= 18
          ? (b.bag.price * 18) / b.initialWeightG
          : Infinity;
      switch (sortMode) {
        case 'easy_stars':
          return (sb?.bestStars ?? b.bestStars ?? 0) - (sa?.bestStars ?? a.bestStars ?? 0) || (sb?.bestScore0to100 ?? 0) - (sa?.bestScore0to100 ?? 0);
        case 'sca_score':
          return (sb?.bestCva ?? -1) - (sa?.bestCva ?? -1) || (sb?.bestScore0to100 ?? 0) - (sa?.bestScore0to100 ?? 0);
        case 'palate_match':
          return (sb?.palateMatchPct ?? -1) - (sa?.palateMatchPct ?? -1) || (sb?.bestScore0to100 ?? 0) - (sa?.bestScore0to100 ?? 0);
        case 'elevation':
          return (sb?.elevationM ?? -1) - (sa?.elevationM ?? -1);
        case 'best_value':
          return costA - costB;
        case 'newest':
          return (b.bag.roastDate || b.bag.createdAt || '').localeCompare(a.bag.roastDate || a.bag.createdAt || '');
        case 'name_az':
          return (a.bag.name || '').localeCompare(b.bag.name || '');
        default: // best_rated
          return (
            Number(b.hasGoldLock) - Number(a.hasGoldLock) ||
            (sb?.bestScore0to100 ?? 0) - (sa?.bestScore0to100 ?? 0) ||
            (sb?.bestStars ?? b.bestStars ?? 0) - (sa?.bestStars ?? a.bestStars ?? 0) ||
            Number(b.isActive) - Number(a.isActive)
          );
      }
    });

    gridEl.innerHTML = sortedVisible
      .map((item) => {
        const { bag, palette } = item;
        const summary = reviewSummaryById.get(bag.id);
        const effStatus = getEffectiveStatus(item);
        const roasterLine = bag.roaster?.trim() || bag.origin?.trim() || palette.label;
        const costLabel =
          item.costPerCupLabel ??
          (typeof bag.price === 'number' && bag.price > 0 && item.initialWeightG >= 18
            ? `$${((bag.price * 18) / item.initialWeightG).toFixed(2)}/cup`
            : '');
        const bestStarsVal = summary && summary.bestStars > 0 ? summary.bestStars : item.bestStars;
        const tastingCount = summary ? summary.tastingCount : item.brewCount;
        const subMeta = [
          bestStarsVal !== null && bestStarsVal > 0 ? `★ ${bestStarsVal.toFixed(1)}` : '',
          summary?.bestCva !== null && summary?.bestCva !== undefined ? `SCA ${summary.bestCva.toFixed(1)}` : '',
          tastingCount > 0 ? `${tastingCount} ${tastingCount === 1 ? 'tasting' : 'tastings'}` : '',
          summary?.latestMeasuredTdsPct !== null && summary?.latestMeasuredTdsPct !== undefined
            ? `${summary.latestMeasuredTdsPct.toFixed(2)}% TDS`
            : '',
          summary?.palateMatchPct !== null && summary?.palateMatchPct !== undefined
            ? `${summary.palateMatchPct}% Match`
            : '',
          costLabel || (typeof bag.price === 'number' && bag.price > 0 ? `$${bag.price.toFixed(0)}` : ''),
        ]
          .filter(Boolean)
          .join(' · ');

        return `
          <article
            class="bt-shelf-bag-card bt-pouch ${item.isActive ? 'is-active-bag' : ''}"
            data-shelf-bag-id="${escapeHtml(bag.id)}"
            data-palette-id="${escapeHtml(palette.familyId)}"
            style="--bag-surface:${escapeHtml(palette.cardSurfaceHex)};--bag-spine:${escapeHtml(palette.spineAccentHex)};--bag-ink:${escapeHtml(palette.inkHex)};--bag-foil:${escapeHtml(palette.foilBadgeHex)};"
          >
            <div class="bt-pouch-crimp" aria-hidden="true"></div>
            <span class="bt-pouch-notch bt-pouch-notch--l" aria-hidden="true"></span>
            <span class="bt-pouch-notch bt-pouch-notch--r" aria-hidden="true"></span>

            <div class="bt-pouch-label-band">
              <span class="bt-pouch-roaster">${escapeHtml(roasterLine)}</span>
              <div class="bt-shelf-bag-card__flags bt-tnum">
                ${effStatus === 'low' ? '<span class="bt-shelf-status-tag bt-shelf-status-tag--low">LOW</span>' : ''}
                ${item.isActive ? '<span class="bt-shelf-status-tag bt-shelf-status-tag--active">BAR</span>' : ''}
                ${item.hasGoldLock ? `<span class="bt-shelf-status-tag bt-shelf-status-tag--gold">${renderUiIcon('starFilled', { size: 10 })}</span>` : ''}
                ${renderPouchWaxSealSvg(palette.foilBadgeHex, palette.spineAccentHex)}
              </div>
            </div>

            <div class="bt-shelf-bag-card__body">
              <div class="bt-shelf-bag-card__title-block">
                <h2 class="bt-shelf-bag-card__name">${escapeHtml(bag.name || 'Untitled Coffee')}</h2>
                <div class="bt-shelf-bag-card__meta bt-tnum">${escapeHtml(subMeta || statusBadgeLabel(effStatus))}</div>
              </div>

              <div class="bt-pouch-status-row" role="group" aria-label="Household stock status for ${escapeHtml(bag.name || 'coffee')}">
                <button type="button" class="bt-pouch-status-btn" data-shelf-status="${escapeHtml(bag.id)}" data-next-status="active" aria-pressed="${effStatus === 'active' ? 'true' : 'false'}">Open</button>
                <button type="button" class="bt-pouch-status-btn" data-shelf-status="${escapeHtml(bag.id)}" data-next-status="low" aria-pressed="${effStatus === 'low' ? 'true' : 'false'}">Low</button>
                <button type="button" class="bt-pouch-status-btn" data-shelf-status="${escapeHtml(bag.id)}" data-next-status="finished" aria-pressed="${effStatus === 'finished' ? 'true' : 'false'}">Out</button>
              </div>

              <div class="bt-shelf-bag-card__actions">
                <button type="button" class="bt-btn bt-btn--terracotta bt-btn--compact bt-shelf-brew-btn" data-shelf-brew-now="${escapeHtml(bag.id)}">
                  <span>Brew &rarr;</span>
                </button>
                <button type="button" class="bt-btn bt-btn--clay bt-btn--compact bt-shelf-manage-btn" data-shelf-manage="${escapeHtml(bag.id)}" aria-label="Manage ${escapeHtml(bag.name || 'coffee')}: status, tries, edit, freeze, or delete" title="Manage coffee">
                  <span aria-hidden="true">&bull;&bull;&bull;</span>
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    renderManageSheet();
  };

  const onSearchInput = (): void => {
    searchQuery = searchInput.value;
    renderGrid();
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') {
      if (managingBagId !== null) {
        ev.preventDefault();
        managingBagId = null;
        confirmDeleteId = null;
        renderManageSheet();
        return;
      }
      if (activeDiscoveryPanel !== '') {
        ev.preventDefault();
        activeDiscoveryPanel = '';
        renderDiscoveryPanel();
      }
    }
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-shelf-manage-close]')) {
      managingBagId = null;
      confirmDeleteId = null;
      renderManageSheet();
      return;
    }

    const panelToggle = target.closest<HTMLElement>('[data-shelf-panel-toggle]');
    if (panelToggle?.dataset.shelfPanelToggle) {
      const next = panelToggle.dataset.shelfPanelToggle as 'concierge' | 'hof' | 'btgold';
      activeDiscoveryPanel = activeDiscoveryPanel === next ? '' : next;
      actions.onPlayDialDetentTick?.();
      renderDiscoveryPanel();
      return;
    }

    const shelfMoodBtn = target.closest<HTMLElement>('[data-shelf-mood]');
    if (shelfMoodBtn?.dataset.shelfMood) {
      shelfConciergeMood = shelfMoodBtn.dataset.shelfMood as ConciergeMood;
      actions.onPlayDialDetentTick?.();
      renderDiscoveryPanel();
      return;
    }

    if (target.closest('[data-shelf-decaf-toggle]')) {
      shelfEveningDecafOnly = !shelfEveningDecafOnly;
      renderDiscoveryPanel();
      return;
    }

    if (target.closest('[data-shelf-import-btgold]') && latestVm) {
      const inp = discoveryPanelEl.querySelector<HTMLInputElement>('#bt-shelf-btgold-input');
      const raw = inp?.value.trim() ?? '';
      const decoded = decodeGoldRecipeShareCode(raw, latestVm.activeGrinderId);
      if (!decoded) {
        shelfBtGoldStatus = 'Paste a valid BTGOLD1:... code first.';
      } else {
        actions.onImportGoldRecipeCode?.(raw);
        actions.onSelectMethod(decoded.payload.methodId);
        actions.onSetTargetWater(decoded.payload.waterG);
        actions.onPlayPassportStampThud?.();
        shelfBtGoldStatus = `Loaded "${decoded.payload.coffeeName}" (${decoded.payload.targetGrindUm} µm) → ${decoded.translatedGrinderName}: ${decoded.translatedSettingLabel}!`;
      }
      renderDiscoveryPanel();
      return;
    }

    const shareCardBtn = target.closest<HTMLElement>('[data-shelf-share-card]');
    if (shareCardBtn?.dataset.shelfShareCard && latestVm) {
      const id = shareCardBtn.dataset.shelfShareCard;
      const item = latestCards.find((c) => c.bag.id === id || c.bag.coffeeId === id);
      if (item) {
        const mObj = latestVm.brewMethods.find((m) => m.id === latestVm?.activeMethodId);
        const payload = buildGoldRecipeSharePayload(
          item.bag,
          latestVm.activeRecipe,
          mObj?.name ?? latestVm.activeMethodId,
          item.bestStars ? `${item.bestStars.toFixed(1)} / 5` : 'Gold Cup',
        );
        const { dataUrl, filename } = renderGoldRecipeTradingCardPng(payload, item.bag, latestVm.tempUnit);
        if (dataUrl) {
          const a = document.createElement('a');
          a.href = dataUrl;
          a.download = filename;
          a.click();
          actions.onPlayPassportStampThud?.();
        }
      }
      return;
    }

    const copyGoldBtn = target.closest<HTMLElement>('[data-shelf-copy-btgold]');
    if (copyGoldBtn?.dataset.shelfCopyBtgold && latestVm) {
      const id = copyGoldBtn.dataset.shelfCopyBtgold;
      const item = latestCards.find((c) => c.bag.id === id || c.bag.coffeeId === id);
      if (item) {
        const mObj = latestVm.brewMethods.find((m) => m.id === latestVm?.activeMethodId);
        const payload = buildGoldRecipeSharePayload(
          item.bag,
          latestVm.activeRecipe,
          mObj?.name ?? latestVm.activeMethodId,
          item.bestStars ? `${item.bestStars.toFixed(1)} / 5` : 'Gold Cup',
        );
        const code = encodeGoldRecipeShareCode(payload);
        void navigator.clipboard?.writeText?.(code).catch(() => undefined);
        const labelSpan = copyGoldBtn.querySelector('span');
        if (labelSpan) labelSpan.textContent = 'Copied Recipe Code!';
        else copyGoldBtn.textContent = 'Copied Recipe Code!';
        window.setTimeout(() => {
          if (labelSpan) labelSpan.textContent = 'Copy Recipe Code';
        }, 1800);
      }
      return;
    }

    const manageBtn = target.closest<HTMLElement>('[data-shelf-manage]');
    if (manageBtn?.dataset.shelfManage) {
      const id = manageBtn.dataset.shelfManage;
      managingBagId = id;
      confirmDeleteId = null;
      const item = latestCards.find((c) => c.bag.id === id || c.bag.coffeeId === id);
      if (item && item.brewCount > 0) {
        expandedTriesIds.add(id);
      }
      renderManageSheet();
      return;
    }

    if (target.closest('[data-shelf-add-bag]')) {
      if (actions.onStartEditCoffee) {
        actions.onStartEditCoffee(null);
      } else {
        actions.onNavigate('entry');
      }
      return;
    }

    if (target.closest('[data-shelf-clear-filters]')) {
      goldOnly = false;
      flavorFilter = 'all';
      searchQuery = '';
      searchInput.value = '';
      renderGrid();
      return;
    }

    if (target.closest('[data-shelf-gold-only]')) {
      goldOnly = !goldOnly;
      renderGrid();
      return;
    }

    const tabBtn = target.closest<HTMLElement>('[data-shelf-tab]');
    if (tabBtn?.dataset.shelfTab) {
      goldOnly = false;
      storageTab = tabBtn.dataset.shelfTab as ShelfFilterTab;
      renderGrid();
      return;
    }

    const loadTryBtn = target.closest<HTMLElement>('[data-shelf-load-try]');
    if (loadTryBtn?.dataset.shelfLoadTry) {
      const tastingId = loadTryBtn.dataset.shelfLoadTry;
      managingBagId = null;
      renderManageSheet();
      if (actions.onLoadHistoricalTryToBrew) {
        actions.onLoadHistoricalTryToBrew(tastingId);
      } else if (loadTryBtn.dataset.shelfLoadCoffee) {
        actions.onSelectCoffee(loadTryBtn.dataset.shelfLoadCoffee, 'brew');
      }
      return;
    }

    const editTryBtn = target.closest<HTMLElement>('[data-shelf-edit-try]');
    if (editTryBtn?.dataset.shelfEditTry) {
      const tastingId = editTryBtn.dataset.shelfEditTry;
      managingBagId = null;
      renderManageSheet();
      try {
        sessionStorage.setItem(EDIT_TASTING_SESSION_KEY, tastingId);
      } catch {
        // ignore storage errors
      }
      actions.onNavigate('cupping');
      return;
    }

    const sortBtn = target.closest<HTMLElement>('[data-shelf-sort]');
    if (sortBtn?.dataset.shelfSort) {
      sortMode = sortBtn.dataset.shelfSort as ShelfSortId;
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
      managingBagId = null;
      renderManageSheet();
      if (actions.onQuickRepeatBrewFromHome) {
        actions.onQuickRepeatBrewFromHome(id);
      } else {
        actions.onSelectCoffee(id, 'brew');
      }
      return;
    }

    const bestMethodBtn = target.closest<HTMLElement>('[data-shelf-brew-method]');
    if (bestMethodBtn?.dataset.shelfBrewMethod && bestMethodBtn.dataset.shelfBrewBag) {
      const mId = bestMethodBtn.dataset.shelfBrewMethod as BrewMethodId;
      const bId = bestMethodBtn.dataset.shelfBrewBag;
      managingBagId = null;
      renderManageSheet();
      actions.onSelectMethod(mId);
      actions.onSelectCoffee(bId, 'gear');
      return;
    }

    const setupBtn = target.closest<HTMLElement>('[data-shelf-setup]');
    if (setupBtn?.dataset.shelfSetup) {
      managingBagId = null;
      renderManageSheet();
      actions.onSelectCoffee(setupBtn.dataset.shelfSetup, 'gear');
      return;
    }

    const editBtn = target.closest<HTMLElement>('[data-shelf-edit]');
    if (editBtn?.dataset.shelfEdit && latestVm) {
      const id = editBtn.dataset.shelfEdit;
      managingBagId = null;
      renderManageSheet();
      const bag = latestVm.coffees.find((c) => c.id === id || c.coffeeId === id);
      if (bag) onEditCoffee(bag);
      return;
    }

    const statusBtn = target.closest<HTMLElement>('[data-shelf-status]');
    if (statusBtn?.dataset.shelfStatus && statusBtn.dataset.nextStatus) {
      const id = statusBtn.dataset.shelfStatus;
      const next = statusBtn.dataset.nextStatus as ShelfStorageStatus;
      localStatusOverrides.set(id, next);
      if (actions.onSetBagStorageStatus) {
        actions.onSetBagStorageStatus(id, next);
      } else if (next === 'finished' || storageTab === 'finished') {
        actions.onToggleBagFinished?.(id);
      }
      renderGrid();
      return;
    }

    const deleteBtn = target.closest<HTMLElement>('[data-shelf-delete]');
    if (deleteBtn?.dataset.shelfDelete) {
      const id = deleteBtn.dataset.shelfDelete;
      if (confirmDeleteId === id) {
        confirmDeleteId = null;
        managingBagId = null;
        renderManageSheet();
        actions.onDeleteCoffee?.(id);
      } else {
        confirmDeleteId = id;
        renderManageSheet();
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
      renderManageSheet();
    }
  };

  searchInput.addEventListener('input', onSearchInput);
  root.addEventListener('click', onClick);
  window.addEventListener('keydown', onKeyDown);

  const update = (vm: UiViewModel): void => {
    latestVm = vm;
    // BT-206: Never leave .bt-shelf-manage-backdrop stuck open if route changed away from #/shelf
    if (vm.route !== 'shelf' && managingBagId !== null) {
      managingBagId = null;
      confirmDeleteId = null;
      renderManageSheet();
    }
    latestCards =
      vm.shelfBags && vm.shelfBags.length > 0 ? vm.shelfBags : buildFallbackShelfCards(vm);
    for (const card of latestCards) {
      if (localStatusOverrides.get(card.bag.id) === card.storageStatus) {
        localStatusOverrides.delete(card.bag.id);
      }
    }
    renderSpendStrip(vm);
    renderGrid();
    if (activeDiscoveryPanel) renderDiscoveryPanel();
  };

  return {
    element: root,
    update,
    dispose(): void {
      setModalOverlayState('shelf-manage-sheet', false);
      searchInput.removeEventListener('input', onSearchInput);
      root.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKeyDown);
    },
  };
}
