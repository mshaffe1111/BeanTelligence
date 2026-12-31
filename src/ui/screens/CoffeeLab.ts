/**
 * BeanTelligence — Screen 8: Coffee Lab (`#/lab`) — Area 1: Interactive Taste & Extraction Charts
 *
 * 5 Rotary-Dial-grade custom SVG analytical instruments powered 100% live by `vm.tasteAnalytics`:
 *  1. 7-Axis Sensory Radar + Palate-vs-Bag Affinity Gauge (`#183628` Matte Forest bezel)
 *  2. 9-Family Specialty Flavor Calipers & Liked/Disliked Note Ledger
 *  3. Dual-Mode Analytical Scope: 2D Taste Balance Map & SCA/Liang Extraction Control Chart
 *     with inline Tap-to-Inspect cup readout (zero clipped floating tooltips!)
 *  4. Roast-Age Peak Enjoyment Curve (`Days Off Roast`) & Try #1 -> #N Dial-In Sparklines
 *  5. Bayesian Win-Rate Leaderboards (`Origins | Processes | Brewers`) & Café Passport Analytics
 */

import type {
  BrewMethodId,
  ProcessMethod,
  TasteAnalyticsFilter,
  WorkspaceTasteAnalytics,
} from '../../core/contracts.ts';
import {
  buildSensoryRadarAndFamilies,
  buildWorkspaceTasteAnalytics,
  canonicalizeOriginCountry,
  splitCombinedOriginAndRegion,
} from '../../core/index.ts';
import {
  createTactileSelectDropdown,
  type TactileSelectGroup,
} from '../components/TactileSelectDropdown.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import type { ScreenController, UiActions, UiViewModel } from '../types.ts';
import { escapeHtml, formatProcessLabel, formatRatio } from '../utils/formatters.ts';
import {
  buildBagFitRadarVertices,
  buildCvaRadarVertices,
  renderDialInMiniSparklineSvg,
  renderExtractionControlChartSvg,
  renderFlavorFamilyCalipersHtml,
  renderHotIcedCaliperSvg,
  renderPalateAffinityArcSvg,
  renderRoastAgeCurveSvg,
  renderSensoryRadarSvg,
  renderTasteBalanceScatterSvg,
} from '../utils/labCharts.ts';
import { createLabBaristaToolsPanel } from './LabBaristaToolsPanel.ts';
import { createLabCalculatorsPanel } from './LabCalculatorsPanel.ts';
import { computeJoyPerDollarHallOfFame } from '../utils/sprint15Instruments.ts';

type LabSubArea = 'charts' | 'calculators' | 'tools';
type RadarViewMode = 'cva7' | 'bagFit9';
type ScopeChartMode = 'balance' | 'control';
type LeaderboardTab = 'origins' | 'processes' | 'brewers';

function hasActiveFilter(filter: TasteAnalyticsFilter): boolean {
  return Boolean(
    filter.coffeeId ||
      filter.origin ||
      (filter.process && filter.process !== 'all') ||
      (filter.methodId && filter.methodId !== 'all') ||
      filter.onlyGold,
  );
}

function formatMethodLabel(methodId: string, vm: UiViewModel): string {
  const found = vm.brewMethods.find((m) => m.id === methodId);
  if (found) return found.name;
  if (methodId === 'cupping') return 'Cupping Bowl';
  if (methodId === 'philips5500') return 'Philips 5500';
  return methodId.toUpperCase();
}

function formatZoneLabel(zone: string): string {
  switch (zone) {
    case 'sca_ideal':
      return 'SCA Ideal';
    case 'immersion_ideal':
      return 'Liang Immersion Ideal';
    case 'espresso_ideal':
      return 'Espresso Ideal';
    case 'concentrate_ideal':
      return 'Concentrate Ideal';
    case 'under_extracted':
      return 'Under-Extracted';
    case 'over_extracted':
      return 'Over-Extracted';
    case 'weak':
      return 'Light Strength';
    case 'strong':
      return 'High Strength';
    default:
      return zone;
  }
}

export function createCoffeeLabScreen(actions: UiActions): ScreenController {
  const root = document.createElement('section');
  root.className = 'bt-container';
  root.dataset.screen = 'lab';
  root.setAttribute('aria-label', 'Coffee Lab Charts, Calculators and Barista Tools');

  let activeSubArea: LabSubArea = 'charts';
  let latestChartsTally = '0 Tastings · 0 Coffees';
  let localFilter: TasteAnalyticsFilter = {};
  let radarMode: RadarViewMode = 'cva7';
  let scopeMode: ScopeChartMode = 'balance';
  let leaderboardTab: LeaderboardTab = 'origins';
  let selectedAxisId: string | null = null;
  let selectedTastingId: string | null = null;
  let latestVm: UiViewModel | null = null;
  let latestAnalytics: WorkspaceTasteAnalytics | null = null;

  let lastCoffeeOptionsKey = '';
  let lastOriginOptionsKey = '';
  let lastProcessOptionsKey = '';
  let lastBrewerOptionsKey = '';

  const coffeeFilterMap = new Map<string, string>(); // label -> coffeeId
  const processFilterMap = new Map<string, ProcessMethod>(); // label -> ProcessMethod
  const brewerFilterMap = new Map<string, BrewMethodId>(); // label -> BrewMethodId

  root.innerHTML = `
    <div class="bt-screen-head bt-lab-head">
      <div class="bt-screen-head__copy">
        <h1>Coffee Lab</h1>
      </div>
      <div class="bt-lab-scope-tally bt-tnum" data-lab-tally="1">0 Tastings &middot; 0 Coffees</div>
    </div>

    <div class="bt-lab-subarea-track" role="tablist" aria-label="Coffee Lab areas">
      <button type="button" class="bt-lab-subarea-btn" role="tab" data-lab-subarea="charts" aria-selected="true">Charts &amp; Graphs</button>
      <button type="button" class="bt-lab-subarea-btn" role="tab" data-lab-subarea="calculators" aria-selected="false">Calculators</button>
      <button type="button" class="bt-lab-subarea-btn" role="tab" data-lab-subarea="tools" aria-selected="false">Barista Tools</button>
    </div>

    <div class="bt-lab-area" data-lab-area="charts">
    <section id="bt-lab-dna-hero" class="bt-lab-dna-hero" data-lab-dna-hero="1" aria-label="Your Coffee DNA and Sweet Spot"></section>
    <section id="bt-lab-spend-strip" class="bt-spend-ledger-strip bt-tnum" data-lab-spend-strip="1" aria-label="Coffee spend summary"></section>
    <section id="bt-lab-hall-of-fame" class="bt-lab-hof kp-hidden" data-lab-hof="1" aria-label="Worth Re-Buying Joy-per-Dollar Hall of Fame"></section>

    <section class="bt-lab-filter-bar" aria-label="Filter analytics">
      <div class="bt-lab-filter-grid">
        <div class="bt-lab-filter-slot" data-lab-filter-coffee="1"></div>
        <div class="bt-lab-filter-slot" data-lab-filter-origin="1"></div>
        <div class="bt-lab-filter-slot" data-lab-filter-process="1"></div>
        <div class="bt-lab-filter-slot" data-lab-filter-brewer="1"></div>
      </div>
      <div class="bt-lab-filter-actions">
        <button type="button" class="bt-lab-gold-toggle" data-lab-gold-only="1" aria-pressed="false">
          ${renderUiIcon('starFilled', { size: 15 })}
          <span>Gold Only</span>
        </button>
        <button type="button" class="bt-btn bt-btn--compact bt-btn--mist kp-hidden" data-lab-reset-filters="1">
          ${renderUiIcon('reset', { size: 15 })}
          <span>Reset Filters</span>
        </button>
      </div>
    </section>

    <div class="bt-lab-empty-banner kp-hidden" data-lab-empty-banner="1" role="status">
      <img src="./art/beanjamin/wave.png" class="bt-bean-companion" data-lab-empty-bean="1" alt="Beanjamin" width="60" height="60" decoding="async" />
      <div class="bt-lab-empty-banner__copy">
        <strong data-lab-empty-title="1">Log your first cup to plot your personal palate</strong>
        <p class="kp-hint" data-lab-empty-sub="1">Your shelf bag notes are charted below. Rate a brew to plot your radar, balance map, and roast-age curve.</p>
      </div>
      <div class="bt-lab-empty-banner__cta">
        <button type="button" class="bt-btn bt-btn--terracotta bt-btn--compact" data-lab-empty-action="cup">
          <span>Cup &amp; Rate a Brew</span>
          ${renderUiIcon('chevronRight', { size: 16 })}
        </button>
      </div>
    </div>

    <div class="bt-lab-grid bt-lab-grid--primary">
      <div class="bt-lab-primary-left">
        <article class="bt-lab-bezel" aria-label="Sensory taste profile radar">
          <div class="bt-lab-bezel__head">
            <div class="bt-lab-bezel__titles">
              <span class="bt-lab-kicker">YOUR PALATE &middot; FLAVOR RADAR</span>
              <h2 class="bt-lab-bezel__title">What Your Palate Loves</h2>
            </div>
            <div class="bt-lab-mode-switch" role="group" aria-label="Radar perspective">
              <button type="button" class="bt-lab-mode-btn" data-lab-radar-mode="cva7" aria-pressed="true">7-Axis Cup</button>
              <button type="button" class="bt-lab-mode-btn" data-lab-radar-mode="bagFit9" aria-pressed="false">Palate vs Bag</button>
            </div>
          </div>

          <div class="bt-lab-radar-stage">
            <div class="bt-lab-radar-wrap" data-lab-radar-svg="1"></div>
            <div class="bt-lab-affinity-pane">
              <div data-lab-affinity-svg="1"></div>
              <div class="bt-lab-affinity-copy">
                <strong class="bt-lab-affinity-bag" data-lab-affinity-bag="1">Active Coffee</strong>
                <p class="bt-lab-affinity-summary" data-lab-affinity-summary="1"></p>
                <div class="bt-lab-bezel-legend bt-tnum" data-lab-radar-legend="1"></div>
              </div>
            </div>
          </div>

          <div class="bt-lab-axis-readout bt-tnum" data-lab-axis-readout="1" aria-live="polite"></div>
        </article>

        <section class="bt-lab-insights kp-hidden" data-lab-insights="1" aria-label="Quantitative palate insights">
          <div class="bt-lab-insights__head">
            <span class="bt-lab-kicker bt-lab-kicker--ink">KEY PALATE FINDINGS</span>
            <span class="kp-hint bt-tnum" data-lab-insights-count="1"></span>
          </div>
          <div class="bt-lab-insights__list" data-lab-insights-list="1"></div>
        </section>
      </div>

      <article class="bt-lab-card" aria-label="Nine-family flavor calipers">
        <div class="bt-lab-card__head">
          <span class="bt-lab-kicker bt-lab-kicker--ink">FLAVOR FAMILIES</span>
          <h2>Notes You Love vs. On the Bag</h2>
        </div>
        <div data-lab-calipers-body="1"></div>
      </article>
    </div>

    <article class="bt-lab-bezel bt-lab-bezel--wide" aria-label="Balance scatter and extraction control chart">
      <div class="bt-lab-bezel__head">
        <div class="bt-lab-bezel__titles">
          <span class="bt-lab-kicker">TASTE &amp; EXTRACTION MAP</span>
          <h2 class="bt-lab-bezel__title" data-lab-scope-title="1">Your Sweet-Spot Balance &amp; Extraction</h2>
        </div>
        <div class="bt-lab-mode-switch" role="group" aria-label="Analytical plot mode">
          <button type="button" class="bt-lab-mode-btn" data-lab-scope-mode="balance" aria-pressed="true">Taste Balance</button>
          <button type="button" class="bt-lab-mode-btn" data-lab-scope-mode="control" aria-pressed="false">SCA Control Chart</button>
        </div>
      </div>

      <div class="bt-lab-scope-layout">
        <div class="bt-lab-scope-svg" data-lab-scope-svg="1"></div>
        <div class="bt-lab-scope-side">
          <div class="bt-lab-scope-stats bt-tnum" data-lab-scope-stats="1"></div>
          <div class="bt-lab-inspect-strip" data-lab-inspect-strip="1" aria-live="polite"></div>
        </div>
      </div>
    </article>

    <div class="bt-lab-grid bt-lab-grid--secondary">
      <article class="bt-lab-bezel" aria-label="Roast-age peak enjoyment curve">
        <div class="bt-lab-bezel__head">
          <div class="bt-lab-bezel__titles">
            <span class="bt-lab-kicker">FRESHNESS WINDOW</span>
            <h2 class="bt-lab-bezel__title">How Rest Days Shape Your Cup</h2>
          </div>
          <span class="bt-lab-peak-readout bt-tnum" data-lab-peak-badge="1">Peak pending</span>
        </div>
        <div data-lab-roast-svg="1"></div>
        <p class="bt-lab-bezel-foot" data-lab-roast-foot="1"></p>
      </article>

      <article class="bt-lab-card" aria-label="Per-coffee dial-in convergence sparklines">
        <div class="bt-lab-card__head">
          <span class="bt-lab-kicker bt-lab-kicker--ink">DIAL-IN PROGRESS</span>
          <h2>Try #1 &rarr; #N Cup Improvements</h2>
        </div>
        <div class="bt-lab-spark-list" data-lab-spark-list="1"></div>
      </article>
    </div>

    <div class="bt-lab-grid bt-lab-grid--secondary">
      <article class="bt-lab-card" aria-label="Bayesian win-rate leaderboards">
        <div class="bt-lab-card__head bt-lab-card__head--split">
          <div>
            <span class="bt-lab-kicker bt-lab-kicker--ink">YOUR TOP WINNERS</span>
            <h2>Favorite Origins &amp; Brewers</h2>
          </div>
          <div class="bt-sliding-track" role="group" aria-label="Leaderboard dimension">
            <button type="button" class="bt-sliding-track__opt" data-lab-lb-tab="origins" aria-pressed="true">Origins</button>
            <button type="button" class="bt-sliding-track__opt" data-lab-lb-tab="processes" aria-pressed="false">Processes</button>
            <button type="button" class="bt-sliding-track__opt" data-lab-lb-tab="brewers" aria-pressed="false">Brewers</button>
          </div>
        </div>
        <div class="bt-lab-lb-list" data-lab-lb-list="1"></div>
      </article>

      <article class="bt-lab-card" aria-label="Café passport analytics">
        <div class="bt-lab-card__head bt-lab-card__head--split">
          <div>
            <span class="bt-lab-kicker bt-lab-kicker--ink">COFFEE SHOP PASSPORT</span>
            <h2>Your Caf&eacute; Visits</h2>
          </div>
          <button type="button" class="bt-quiet-link" data-lab-open-shop="1">Open Shop &rarr;</button>
        </div>
        <div data-lab-passport-body="1"></div>
      </article>
    </div>
    </div>

    <div class="bt-lab-area kp-hidden" data-lab-area="calculators" data-lab-calc-host="1"></div>
    <div class="bt-lab-area kp-hidden" data-lab-area="tools" data-lab-tools-host="1"></div>
  `;

  const calculatorsPanel = createLabCalculatorsPanel(actions);
  const toolsPanel = createLabBaristaToolsPanel(actions);
  (root.querySelector('[data-lab-calc-host]') as HTMLElement).appendChild(calculatorsPanel.element);
  (root.querySelector('[data-lab-tools-host]') as HTMLElement).appendChild(toolsPanel.element);

  const syncSubAreaUi = (): void => {
    root.querySelectorAll<HTMLElement>('[data-lab-subarea]').forEach((btn) => {
      btn.setAttribute('aria-selected', btn.dataset.labSubarea === activeSubArea ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-lab-area]').forEach((panel) => {
      panel.classList.toggle('kp-hidden', panel.dataset.labArea !== activeSubArea);
    });
    if (activeSubArea === 'charts') {
      tallyEl.textContent = latestChartsTally;
    } else if (activeSubArea === 'calculators') {
      tallyEl.textContent = '6 Scientific Calculators';
    } else {
      tallyEl.textContent = '4 Tactile Barista Tools';
    }
  };

  const tallyEl = root.querySelector('[data-lab-tally]') as HTMLElement;
  const dnaHeroEl = root.querySelector('[data-lab-dna-hero]') as HTMLElement;
  const coffeeSlot = root.querySelector('[data-lab-filter-coffee]') as HTMLElement;
  const originSlot = root.querySelector('[data-lab-filter-origin]') as HTMLElement;
  const processSlot = root.querySelector('[data-lab-filter-process]') as HTMLElement;
  const brewerSlot = root.querySelector('[data-lab-filter-brewer]') as HTMLElement;
  const goldOnlyBtn = root.querySelector('[data-lab-gold-only]') as HTMLButtonElement;
  const resetFiltersBtn = root.querySelector('[data-lab-reset-filters]') as HTMLButtonElement;

  const emptyBannerEl = root.querySelector('[data-lab-empty-banner]') as HTMLElement;
  const emptyBeanEl = root.querySelector('[data-lab-empty-bean]') as HTMLImageElement;
  const emptyTitleEl = root.querySelector('[data-lab-empty-title]') as HTMLElement;
  const emptySubEl = root.querySelector('[data-lab-empty-sub]') as HTMLElement;
  const emptyActionBtn = root.querySelector('[data-lab-empty-action]') as HTMLButtonElement;
  const insightsSectionEl = root.querySelector('[data-lab-insights]') as HTMLElement;
  const insightsCountEl = root.querySelector('[data-lab-insights-count]') as HTMLElement;
  const insightsListEl = root.querySelector('[data-lab-insights-list]') as HTMLElement;

  const radarSvgHost = root.querySelector('[data-lab-radar-svg]') as HTMLElement;
  const affinitySvgHost = root.querySelector('[data-lab-affinity-svg]') as HTMLElement;
  const affinityBagEl = root.querySelector('[data-lab-affinity-bag]') as HTMLElement;
  const affinitySummaryEl = root.querySelector('[data-lab-affinity-summary]') as HTMLElement;
  const radarLegendEl = root.querySelector('[data-lab-radar-legend]') as HTMLElement;
  const axisReadoutEl = root.querySelector('[data-lab-axis-readout]') as HTMLElement;

  const calipersBodyEl = root.querySelector('[data-lab-calipers-body]') as HTMLElement;

  const scopeTitleEl = root.querySelector('[data-lab-scope-title]') as HTMLElement;
  const scopeSvgHost = root.querySelector('[data-lab-scope-svg]') as HTMLElement;
  const scopeStatsEl = root.querySelector('[data-lab-scope-stats]') as HTMLElement;
  const inspectStripEl = root.querySelector('[data-lab-inspect-strip]') as HTMLElement;

  const peakBadgeEl = root.querySelector('[data-lab-peak-badge]') as HTMLElement;
  const roastSvgHost = root.querySelector('[data-lab-roast-svg]') as HTMLElement;
  const roastFootEl = root.querySelector('[data-lab-roast-foot]') as HTMLElement;
  const sparkListEl = root.querySelector('[data-lab-spark-list]') as HTMLElement;

  const lbListEl = root.querySelector('[data-lab-lb-list]') as HTMLElement;
  const passportBodyEl = root.querySelector('[data-lab-passport-body]') as HTMLElement;

  const commitFilter = (next: TasteAnalyticsFilter): void => {
    localFilter = { ...next };
    selectedTastingId = null;
    if (actions.onSetTasteAnalyticsFilter) {
      actions.onSetTasteAnalyticsFilter(localFilter);
    } else if (latestVm) {
      renderAll(latestVm, true);
    }
  };

  const coffeeDropdown = createTactileSelectDropdown({
    id: 'bt-lab-coffee-filter',
    label: 'Filter by Coffee',
    placeholder: 'All Coffees',
    searchPlaceholder: 'Search shelf coffees...',
    allowCustom: false,
    groups: [{ heading: 'Scope', options: [{ value: 'All Coffees' }] }],
    onChange: (vals) => {
      const picked = vals[0] ?? '';
      const cid = picked && picked !== 'All Coffees' ? coffeeFilterMap.get(picked) : undefined;
      commitFilter({ ...localFilter, coffeeId: cid });
    },
  });

  const originDropdown = createTactileSelectDropdown({
    id: 'bt-lab-origin-filter',
    label: 'Filter by Origin',
    placeholder: 'All Origins',
    searchPlaceholder: 'Search origins...',
    allowCustom: false,
    groups: [{ heading: 'Scope', options: [{ value: 'All Origins' }] }],
    onChange: (vals) => {
      const picked = vals[0] ?? '';
      commitFilter({
        ...localFilter,
        origin: picked && picked !== 'All Origins' ? picked : undefined,
      });
    },
  });

  const processDropdown = createTactileSelectDropdown({
    id: 'bt-lab-process-filter',
    label: 'Filter by Process',
    placeholder: 'All Processes',
    searchPlaceholder: 'Search processes...',
    allowCustom: false,
    groups: [{ heading: 'Scope', options: [{ value: 'All Processes' }] }],
    onChange: (vals) => {
      const picked = vals[0] ?? '';
      const proc =
        picked && picked !== 'All Processes' ? processFilterMap.get(picked) : undefined;
      commitFilter({ ...localFilter, process: proc ?? 'all' });
    },
  });

  const brewerDropdown = createTactileSelectDropdown({
    id: 'bt-lab-brewer-filter',
    label: 'Filter by Brewer',
    placeholder: 'All Brewers',
    searchPlaceholder: 'Search brewers...',
    allowCustom: false,
    groups: [{ heading: 'Scope', options: [{ value: 'All Brewers' }] }],
    onChange: (vals) => {
      const picked = vals[0] ?? '';
      const methodId =
        picked && picked !== 'All Brewers' ? brewerFilterMap.get(picked) : undefined;
      commitFilter({ ...localFilter, methodId: methodId ?? 'all' });
    },
  });

  coffeeSlot.appendChild(coffeeDropdown.element);
  originSlot.appendChild(originDropdown.element);
  processSlot.appendChild(processDropdown.element);
  brewerSlot.appendChild(brewerDropdown.element);

  const syncFilterDropdowns = (vm: UiViewModel, filter: TasteAnalyticsFilter): void => {
    // 1. Coffee list
    const coffeePairs = vm.coffees.map((c) => {
      const label = c.roaster ? `${c.name} (${c.roaster})` : c.name;
      return { id: c.id, label, hint: c.origin && c.origin !== 'unknown' ? c.origin : undefined };
    });
    const coffeeKey = coffeePairs.map((p) => `${p.id}:${p.label}`).join('|');
    if (coffeeKey !== lastCoffeeOptionsKey) {
      lastCoffeeOptionsKey = coffeeKey;
      coffeeFilterMap.clear();
      for (const p of coffeePairs) coffeeFilterMap.set(p.label, p.id);
      const groups: TactileSelectGroup[] = [
        { heading: 'Workspace Scope', options: [{ value: 'All Coffees', hint: `${vm.coffees.length} on shelf` }] },
      ];
      if (coffeePairs.length > 0) {
        groups.push({
          heading: 'Your Coffee Shelf',
          options: coffeePairs.map((p) => ({ value: p.label, hint: p.hint })),
        });
      }
      coffeeDropdown.setGroups(groups);
    }
    const activeCoffeePair = filter.coffeeId
      ? coffeePairs.find((p) => p.id === filter.coffeeId)
      : null;
    coffeeDropdown.setSelected(activeCoffeePair ? [activeCoffeePair.label] : []);

    // 2. Origin list
    const originSet = new Map<string, string>();
    for (const c of vm.coffees) {
      const raw = (c.origin || '').trim();
      if (!raw || raw.toLowerCase() === 'unknown') continue;
      const split = splitCombinedOriginAndRegion(raw);
      const clean = split ? split.country : canonicalizeOriginCountry(raw);
      if (clean) originSet.set(clean.toLowerCase(), clean);
    }
    const origins = [...originSet.values()].sort((a, b) => a.localeCompare(b));
    const originKey = origins.join('|');
    if (originKey !== lastOriginOptionsKey) {
      lastOriginOptionsKey = originKey;
      originDropdown.setGroups([
        { heading: 'Workspace Scope', options: [{ value: 'All Origins' }] },
        ...(origins.length > 0
          ? [{ heading: 'Shelf Origins', options: origins.map((o) => ({ value: o })) }]
          : []),
      ]);
    }
    originDropdown.setSelected(filter.origin ? [filter.origin] : []);

    // 3. Process list
    const procIds = new Set<ProcessMethod>();
    for (const c of vm.coffees) {
      if (c.process && c.process !== 'unknown') procIds.add(c.process);
    }
    for (const t of vm.tastings) {
      if (t.coffee.process && t.coffee.process !== 'unknown') procIds.add(t.coffee.process);
    }
    const procList = [...procIds]
      .map((id) => ({ id, label: formatProcessLabel(id) || id }))
      .sort((a, b) => a.label.localeCompare(b.label));
    const procKey = procList.map((p) => p.id).join('|');
    if (procKey !== lastProcessOptionsKey) {
      lastProcessOptionsKey = procKey;
      processFilterMap.clear();
      for (const p of procList) processFilterMap.set(p.label, p.id);
      processDropdown.setGroups([
        { heading: 'Workspace Scope', options: [{ value: 'All Processes' }] },
        ...(procList.length > 0
          ? [{ heading: 'Processes', options: procList.map((p) => ({ value: p.label })) }]
          : []),
      ]);
    }
    const activeProc =
      filter.process && filter.process !== 'all'
        ? procList.find((p) => p.id === filter.process)
        : null;
    processDropdown.setSelected(activeProc ? [activeProc.label] : []);

    // 4. Brewer list
    const brewerIds = new Set<BrewMethodId>();
    for (const t of vm.tastings) {
      const m = vm.brewMethods.find((bm) => bm.id === t.brew.methodId);
      if (m) brewerIds.add(m.id);
    }
    for (const bm of vm.brewMethods) {
      brewerIds.add(bm.id);
    }
    const brewerList = [...brewerIds]
      .map((id) => ({ id, label: formatMethodLabel(id, vm) }))
      .sort((a, b) => a.label.localeCompare(b.label));
    const brewerKey = brewerList.map((b) => b.id).join('|');
    if (brewerKey !== lastBrewerOptionsKey) {
      lastBrewerOptionsKey = brewerKey;
      brewerFilterMap.clear();
      for (const b of brewerList) brewerFilterMap.set(b.label, b.id);
      brewerDropdown.setGroups([
        { heading: 'Workspace Scope', options: [{ value: 'All Brewers' }] },
        { heading: 'Brew Methods', options: brewerList.map((b) => ({ value: b.label })) },
      ]);
    }
    const activeBrewer =
      filter.methodId && filter.methodId !== 'all'
        ? brewerList.find((b) => b.id === filter.methodId)
        : null;
    brewerDropdown.setSelected(activeBrewer ? [activeBrewer.label] : []);

    goldOnlyBtn.setAttribute('aria-pressed', filter.onlyGold ? 'true' : 'false');
    resetFiltersBtn.classList.toggle('kp-hidden', !hasActiveFilter(filter));
  };

  const renderRadarInstrument = (vm: UiViewModel, analytics: WorkspaceTasteAnalytics): void => {
    const { sensory } = analytics;
    const hasTastings = analytics.filteredTastingCount > 0;
    const overlay = sensory.currentBagOverlay;

    root.querySelectorAll<HTMLElement>('[data-lab-radar-mode]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.labRadarMode === radarMode ? 'true' : 'false');
    });

    // Optional single-bag 7-axis overlay when viewing all coffees and active coffee has tastings
    let bagCvaOverlayMap: Map<string, number> | undefined;
    if (radarMode === 'cva7' && overlay && !localFilter.coffeeId && vm.tastings.length > 0) {
      const bagOnly = buildSensoryRadarAndFamilies(vm.coffees, vm.tastings, {
        coffeeId: overlay.coffeeId,
      });
      if (bagOnly.totalTastings > 0) {
        bagCvaOverlayMap = new Map(bagOnly.cvaAxes.map((ax) => [ax.id, ax.score0to100]));
      }
    }

    const vertices =
      radarMode === 'bagFit9' && overlay
        ? buildBagFitRadarVertices(overlay)
        : buildCvaRadarVertices(sensory.cvaAxes, bagCvaOverlayMap);

    if (!selectedAxisId || !vertices.some((v) => v.id === selectedAxisId)) {
      selectedAxisId = vertices[0]?.id ?? null;
    }

    const hasPrimary =
      radarMode === 'bagFit9' ? vm.tastings.length > 0 : hasTastings && vertices.some((v) => v.sampleCount > 0);
    const hasOverlay =
      radarMode === 'bagFit9'
        ? Boolean(overlay)
        : Boolean(bagCvaOverlayMap && bagCvaOverlayMap.size > 0);

    radarSvgHost.innerHTML = renderSensoryRadarSvg({
      vertices,
      hasPrimaryData: hasPrimary,
      hasOverlayData: hasOverlay,
      selectedAxisId,
      ariaLabel:
        radarMode === 'bagFit9'
          ? `Palate versus bag flavor family radar for ${overlay?.coffeeName ?? 'active coffee'}`
          : `7-axis sensory taste profile radar across ${analytics.filteredTastingCount} tastings`,
    });

    affinitySvgHost.innerHTML = renderPalateAffinityArcSvg({
      alignmentPct: overlay ? overlay.alignmentScorePct : null,
      hasTastings: vm.tastings.length > 0 && Boolean(overlay),
      bagLabel: overlay ? overlay.coffeeName : 'Active Coffee',
    });

    affinityBagEl.textContent = overlay
      ? `${overlay.coffeeName}${overlay.roaster ? ` · ${overlay.roaster}` : ''}`
      : 'Add a Coffee Bag';
    affinitySummaryEl.textContent = overlay
      ? overlay.summary
      : 'Add a coffee bag to measure palate affinity against your tasting history.';

    radarLegendEl.innerHTML = `
      <span><i class="bt-lab-dot-key bt-lab-dot-key--palate"></i>Your Palate</span>
      ${
        hasOverlay
          ? `<span><i class="bt-lab-dot-key bt-lab-dot-key--bag"></i>${escapeHtml(overlay?.coffeeName ?? 'Active Bag')}</span>`
          : ''
      }
    `;

    const activeVertex = vertices.find((v) => v.id === selectedAxisId) ?? vertices[0];
    if (activeVertex) {
      const primaryTxt = hasPrimary ? `${Math.round(activeVertex.primaryScore)} / 100` : 'No cups yet';
      const overlayTxt =
        hasOverlay && activeVertex.overlayScore !== null
          ? ` · Bag: ${Math.round(activeVertex.overlayScore)} / 100`
          : '';
      const countTxt =
        radarMode === 'cva7' && activeVertex.sampleCount > 0
          ? ` (${activeVertex.sampleCount} ${activeVertex.sampleCount === 1 ? 'cup' : 'cups'})`
          : '';
      axisReadoutEl.innerHTML = `
        <span class="bt-lab-axis-readout__label">${escapeHtml(activeVertex.fullLabel)}</span>
        <span class="bt-lab-axis-readout__val">${escapeHtml(primaryTxt)}${escapeHtml(overlayTxt)}${escapeHtml(countTxt)}</span>
      `;
    } else {
      axisReadoutEl.innerHTML = '';
    }
  };

  const renderScopeInstrument = (vm: UiViewModel, analytics: WorkspaceTasteAnalytics): void => {
    const { balanceAndControl } = analytics;
    const isBalance = scopeMode === 'balance';

    root.querySelectorAll<HTMLElement>('[data-lab-scope-mode]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.labScopeMode === scopeMode ? 'true' : 'false');
    });

    scopeTitleEl.textContent = isBalance
      ? 'Your Sweet-Spot Balance'
      : 'Strength & Extraction Map';

    const availableIds = isBalance
      ? balanceAndControl.balancePoints.map((p) => p.tastingId)
      : balanceAndControl.controlPoints.map((p) => p.tastingId);

    if (selectedTastingId && !availableIds.includes(selectedTastingId)) {
      selectedTastingId = null;
    }
    if (!selectedTastingId && availableIds.length > 0) {
      const goldPt = balanceAndControl.balancePoints.find((p) => p.locked);
      selectedTastingId = goldPt?.tastingId ?? availableIds[availableIds.length - 1] ?? null;
    }

    scopeSvgHost.innerHTML = isBalance
      ? renderTasteBalanceScatterSvg({
          points: balanceAndControl.balancePoints,
          centroid: balanceAndControl.sweetSpotCentroid,
          selectedTastingId,
        })
      : renderExtractionControlChartSvg({
          points: balanceAndControl.controlPoints,
          selectedTastingId,
        });

    if (isBalance) {
      const q = balanceAndControl.quadrantCounts;
      const c = balanceAndControl.sweetSpotCentroid;
      const biasTxt =
        c.sampleCount > 0
          ? `Centroid (${c.extractionX >= 0 ? '+' : ''}${c.extractionX.toFixed(2)}, ${c.strengthY >= 0 ? '+' : ''}${c.strengthY.toFixed(2)})`
          : 'Sweet-spot centroid awaits first cup';
      scopeStatsEl.innerHTML = `
        <div class="bt-lab-stat-cell"><span>Sweet Spot</span><strong>${q.sweetSpot}</strong></div>
        <div class="bt-lab-stat-cell"><span>Sour / Light</span><strong>${q.sourWeak}</strong></div>
        <div class="bt-lab-stat-cell"><span>Sour / Heavy</span><strong>${q.sourStrong}</strong></div>
        <div class="bt-lab-stat-cell"><span>Bitter / Light</span><strong>${q.bitterWeak}</strong></div>
        <div class="bt-lab-stat-cell"><span>Bitter / Heavy</span><strong>${q.bitterStrong}</strong></div>
        <div class="bt-lab-stat-cell bt-lab-stat-cell--wide"><span>Personal Target</span><strong>${escapeHtml(biasTxt)}</strong></div>
      `;
    } else {
      const sum = balanceAndControl.idealZoneSummary;
      scopeStatsEl.innerHTML = `
        <div class="bt-lab-stat-cell"><span>Ideal Hit Rate</span><strong>${sum.totalCount > 0 ? `${Math.round(sum.hitRatePct)}%` : '--'}</strong></div>
        <div class="bt-lab-stat-cell"><span>In Ideal Zone</span><strong>${sum.inIdealCount} / ${sum.totalCount}</strong></div>
        <div class="bt-lab-stat-cell"><span>Measured TDS</span><strong>${sum.measuredCount}</strong></div>
        <div class="bt-lab-stat-cell"><span>Modeled Physics</span><strong>${sum.modeledCount}</strong></div>
      `;
    }

    const balPt = balanceAndControl.balancePoints.find((p) => p.tastingId === selectedTastingId);
    const ctrlPt = balanceAndControl.controlPoints.find((p) => p.tastingId === selectedTastingId);

    if (balPt && ctrlPt) {
      const methodLabel = formatMethodLabel(balPt.methodId, vm);
      const telemetryLine = isBalance
        ? `Balance X ${balPt.extractionX >= 0 ? '+' : ''}${balPt.extractionX.toFixed(2)} · Body Y ${balPt.strengthY >= 0 ? '+' : ''}${balPt.strengthY.toFixed(2)}${balPt.symptom ? ` · ${balPt.symptom}` : ''}`
        : `${ctrlPt.eyPct.toFixed(1)}% EY · ${ctrlPt.tdsPct.toFixed(2)}% TDS · ${formatRatio(ctrlPt.ratio)} · ${ctrlPt.isMeasured ? 'Measured' : 'Modeled'} (${formatZoneLabel(ctrlPt.zoneClass)})`;

      const metaPrefix = [balPt.roaster, methodLabel].filter(Boolean).join(' · ');
      const metaSubHtml = balPt.cuppingDate
        ? `${metaPrefix ? `${escapeHtml(metaPrefix)} · ` : ''}<span class="bt-nowrap">${escapeHtml(balPt.cuppingDate)}</span>`
        : escapeHtml(metaPrefix);

      inspectStripEl.innerHTML = `
        <div class="bt-lab-inspect-strip__head">
          <div style="min-width:0;">
            <strong class="bt-lab-inspect-strip__name">${escapeHtml(balPt.coffeeName)}</strong>
            <span class="bt-lab-inspect-strip__sub">${metaSubHtml}</span>
          </div>
          <span class="bt-lab-inspect-score bt-tnum ${balPt.locked ? 'is-gold' : ''}">
            ${balPt.locked ? '&#9733; ' : ''}${Math.round(balPt.enjoyment0to100)} / 100
          </span>
        </div>
        <p class="bt-lab-inspect-strip__telemetry bt-tnum">${escapeHtml(telemetryLine)}</p>
        <button type="button" class="bt-btn bt-btn--compact bt-btn--clay" data-lab-open-dialin="${escapeHtml(balPt.coffeeId)}">
          <span>Open in Dial-In</span>
          ${renderUiIcon('chevronRight', { size: 15 })}
        </button>
      `;
    } else {
      inspectStripEl.innerHTML = `
        <p class="bt-lab-inspect-strip__empty">Tap any plotted brew point on the scope above to inspect exact score, balance coordinates, and extraction telemetry.</p>
      `;
    }
  };

  const renderProgressionAndPassport = (analytics: WorkspaceTasteAnalytics): void => {
    const { progression } = analytics;

    // 4A. Roast-Age Peak Curve
    const peak = progression.empiricalPeakWindow;
    peakBadgeEl.textContent = peak
      ? `Peak ${peak.label} · ${Math.round(peak.peakScore0to100)} pts`
      : 'Add roast dates';
    roastSvgHost.innerHTML = renderRoastAgeCurveSvg({
      buckets: progression.roastAgeCurve,
      peakBucketId: peak?.bucketId ?? null,
    });
    roastFootEl.textContent = peak
      ? `Empirical sweet spot across your dated brews (${peak.confidence} confidence). Log roast dates on Coffee Entry to sharpen this curve.`
      : 'Include a roast date when adding a bag so BeanTelligence maps how CO2 degassing affects cup sweetness.';

    // 4B. Dial-In Convergence Sparklines
    if (progression.dialInSeries.length === 0) {
      sparkListEl.innerHTML =
        '<p class="kp-hint">Cup multiple attempts of a coffee to watch score climb and grind convergence from Try #1 to Gold.</p>';
    } else {
      sparkListEl.innerHTML = progression.dialInSeries
        .slice(0, 5)
        .map((s) => {
          const deltaTxt =
            s.attemptCount >= 2
              ? `${s.scoreDeltaFirstToBest >= 0 ? '+' : ''}${s.scoreDeltaFirstToBest.toFixed(1)} pts`
              : `${Math.round(s.attempts[0]?.enjoyment0to100 ?? 0)} pts`;
          const grindTxt =
            s.grindConvergenceSpanUm !== null && s.grindConvergenceSpanUm > 0
              ? ` · ${s.grindConvergenceSpanUm} µm span`
              : '';
          return `
            <div class="bt-lab-spark-row">
              <div class="bt-lab-spark-row__copy">
                <strong>${escapeHtml(s.coffeeName)}</strong>
                <span class="kp-hint bt-tnum">${escapeHtml(s.roaster || 'Single Bag')} · ${s.attemptCount} ${s.attemptCount === 1 ? 'try' : 'tries'} · ${deltaTxt}${escapeHtml(grindTxt)}</span>
              </div>
              <div class="bt-lab-spark-row__chart">
                ${renderDialInMiniSparklineSvg(s)}
                ${s.locked ? '<span class="bt-lab-gold-mark" aria-label="Gold locked">&#9733; Gold</span>' : ''}
              </div>
            </div>
          `;
        })
        .join('');
    }

    // 5A. Bayesian Win-Rate Leaderboards
    root.querySelectorAll<HTMLElement>('[data-lab-lb-tab]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.labLbTab === leaderboardTab ? 'true' : 'false');
    });
    const rawRows =
      leaderboardTab === 'origins'
        ? progression.originLeaderboard
        : leaderboardTab === 'processes'
          ? progression.processLeaderboard
          : progression.brewerLeaderboard;
    const namedRows = rawRows.filter((r) => r.label.trim().toLowerCase() !== 'unknown');
    const rows =
      namedRows.length > 0
        ? namedRows
        : rawRows.map((r) =>
            r.label.trim().toLowerCase() === 'unknown'
              ? { ...r, label: 'Origin Unspecified' }
              : r,
          );

    if (rows.length === 0) {
      lbListEl.innerHTML =
        '<p class="kp-hint">Log tastings across different origins, processes, or brewers to compute Bayesian win-rate rankings.</p>';
    } else {
      lbListEl.innerHTML = rows
        .slice(0, 6)
        .map((entry, idx) => {
          const fillW = Math.max(8, Math.min(100, entry.bayesianScore0to100));
          return `
            <div class="bt-lab-lb-row">
              <div class="bt-lab-lb-row__head">
                <span class="bt-lab-lb-row__name bt-tnum"><em>#${idx + 1}</em> ${escapeHtml(entry.label)}</span>
                <span class="bt-lab-lb-row__score bt-tnum"><strong>${entry.bayesianScore0to100.toFixed(1)}</strong> · ${entry.brewCount} ${entry.brewCount === 1 ? 'brew' : 'brews'}${entry.goldCount > 0 ? ` · ${Math.round(entry.goldRatePct)}% gold` : ''}</span>
              </div>
              <div class="bt-lab-lb-track" aria-hidden="true">
                <span class="bt-lab-lb-fill ${idx === 0 ? 'is-top' : ''}" style="width:${fillW.toFixed(1)}%;"></span>
              </div>
            </div>
          `;
        })
        .join('');
    }

    // 5B. Café Passport Visual Analytics
    const pass = progression.cafePassport;
    if (pass.totalDrinks === 0) {
      passportBodyEl.innerHTML = `
        <div class="bt-lab-passport-empty">
          <strong class="bt-lab-passport-empty__title">No caf&eacute; drinks logged yet</strong>
          <p class="kp-hint">Record café visits on the Shop tab to track your Hot vs. Iced ratio, Order Again %, spend, and favorite coffee shops.</p>
          <button type="button" class="bt-btn bt-btn--compact bt-btn--clay" data-lab-open-shop="1">
            <span>Log a Caf&eacute; Drink</span>
            ${renderUiIcon('chevronRight', { size: 15 })}
          </button>
        </div>
      `;
    } else {
      const spendStr =
        pass.totalSpend > 0
          ? `$${pass.totalSpend.toFixed(2)}${pass.meanPrice !== null ? ` ($${pass.meanPrice.toFixed(2)} avg)` : ''}`
          : 'No prices logged';
      const topShopsHtml =
        pass.topShops.length > 0
          ? pass.topShops
              .slice(0, 4)
              .map(
                (s) =>
                  `<div class="bt-lab-mini-row"><span>${escapeHtml(s.shop)}${s.city ? ` · ${escapeHtml(s.city)}` : ''}</span><strong class="bt-tnum">${s.visits}x</strong></div>`,
              )
              .join('')
          : '<p class="kp-hint">No shop names recorded yet.</p>';
      const topDrinksHtml =
        pass.topDrinks.length > 0
          ? pass.topDrinks
              .slice(0, 4)
              .map(
                (d) =>
                  `<div class="bt-lab-mini-row"><span>${escapeHtml(d.drink)}</span><strong class="bt-tnum">${d.count}x</strong></div>`,
              )
              .join('')
          : '<p class="kp-hint">No drink names recorded yet.</p>';

      passportBodyEl.innerHTML = `
        ${renderHotIcedCaliperSvg(pass)}
        <div class="bt-lab-passport-kpis bt-tnum">
          <div class="bt-lab-kpi"><span>Drinks</span><strong>${pass.totalDrinks}</strong></div>
          <div class="bt-lab-kpi"><span>Caf&eacute;s</span><strong>${pass.uniqueShops}</strong></div>
          <div class="bt-lab-kpi"><span>Order Again</span><strong>${Math.round(pass.orderAgainRatePct)}%</strong></div>
          <div class="bt-lab-kpi"><span>Worth It</span><strong>${Math.round(pass.worthThePriceRatePct)}%</strong></div>
        </div>
        <div class="bt-lab-passport-spend bt-tnum">Total Caf&eacute; Spend: <strong>${escapeHtml(spendStr)}</strong></div>
        <div class="bt-lab-passport-cols">
          <div>
            <span class="bt-lab-subhead">Top Caf&eacute;s</span>
            <div class="bt-lab-mini-list">${topShopsHtml}</div>
          </div>
          <div>
            <span class="bt-lab-subhead">Favorite Orders</span>
            <div class="bt-lab-mini-list">${topDrinksHtml}</div>
          </div>
        </div>
      `;
    }
  };

  const renderAll = (vm: UiViewModel, forceLocalCompute = false): void => {
    latestVm = vm;
    const effectiveFilter =
      !forceLocalCompute && vm.tasteAnalyticsFilter ? vm.tasteAnalyticsFilter : localFilter;
    localFilter = { ...effectiveFilter };

    const analytics =
      !forceLocalCompute && vm.tasteAnalytics
        ? vm.tasteAnalytics
        : buildWorkspaceTasteAnalytics(
            {
              coffees: vm.coffees,
              tastings: vm.tastings,
              shopDrinks: vm.shopDrinks ?? [],
            },
            effectiveFilter,
          );
    latestAnalytics = analytics;

    syncFilterDropdowns(vm, effectiveFilter);

    const goldCount = analytics.balanceAndControl.balancePoints.filter((p) => p.locked).length;
    const tLabel = analytics.filteredTastingCount === 1 ? 'Tasting' : 'Tastings';
    const cLabel = analytics.filteredBagCount === 1 ? 'Coffee' : 'Coffees';
    latestChartsTally = `${analytics.filteredTastingCount} ${tLabel} · ${analytics.filteredBagCount} ${cLabel}${goldCount > 0 ? ` · ${goldCount} Gold` : ''}`;
    if (activeSubArea === 'charts') {
      tallyEl.textContent = latestChartsTally;
    }

    const renderDnaHero = (): void => {
      const topOrigin = analytics.progression.originLeaderboard.find(
        (r) => r.label.trim() && r.label.trim().toLowerCase() !== 'unknown',
      );
      const topProc = analytics.progression.processLeaderboard.find(
        (r) => r.label.trim() && r.label.trim().toLowerCase() !== 'unknown',
      );
      const topBrewer = analytics.progression.brewerLeaderboard.find(
        (r) => r.label.trim() && r.label.trim().toLowerCase() !== 'unknown',
      );
      const likedNotes = (analytics.sensory.topLikedNotes ?? []).slice(0, 4).map((n) => n.note);
      const shelfFallbackNotes =
        likedNotes.length > 0
          ? likedNotes
          : [
              ...new Set(
                vm.coffees.flatMap((c) => (c.bagNotes ?? []).slice(0, 2)).filter(Boolean),
              ),
            ].slice(0, 4);

      const originProcText =
        topOrigin || topProc
          ? [
              topOrigin ? `${topOrigin.label} (${Math.round(topOrigin.bayesianScore0to100)} pts)` : '',
              topProc ? `${topProc.label} (${Math.round(topProc.bayesianScore0to100)} pts)` : '',
            ]
              .filter(Boolean)
              .join(' · ')
          : 'Log 2+ tastings to rank your winning origins & processes';

      const sweetHit = analytics.balanceAndControl.idealZoneSummary;
      const brewerSweetText = topBrewer
        ? `${formatMethodLabel(topBrewer.label, vm)} (${Math.round(topBrewer.bayesianScore0to100)} pts)${
            sweetHit.totalCount > 0 ? ` · ${Math.round(sweetHit.hitRatePct)}% in ideal zone` : ''
          }`
        : `${formatMethodLabel(vm.activeMethodId, vm)} active · rate a cup to map your sweet spot`;

      const flavorsText =
        shelfFallbackNotes.length > 0
          ? shelfFallbackNotes.join(' · ')
          : 'Tap flavors on Quick Taste to build your palate fingerprint';

      const bagRows = (vm.shelfBags ?? [])
        .map((s) => ({
          name: s.bag.name || 'Untitled Coffee',
          roaster: s.bag.roaster || s.bag.origin || 'Roaster',
          bestStars: s.bestStars ?? 0,
          gold: s.hasGoldLock,
          cost:
            s.costPerCupLabel ??
            (typeof s.bag.price === 'number' && s.bag.price > 0 && s.initialWeightG >= 18
              ? `$${(s.bag.price / Math.max(1, s.initialWeightG / 18)).toFixed(2)}/cup`
              : ''),
        }))
        .sort((a, b) => Number(b.gold) - Number(a.gold) || b.bestStars - a.bestStars)
        .slice(0, 4);

      const scoreboardHtml =
        bagRows.length > 0
          ? `
            <div class="bt-lab-dna-scoreboard">
              <span class="bt-lab-dna-scoreboard__k">Top-Rated Bags &amp; Gold Winners</span>
              <div class="bt-lab-dna-scoreboard__rows bt-tnum">
                ${bagRows
                  .map(
                    (b) => `
                      <div class="bt-lab-dna-score-row">
                        <span class="bt-lab-dna-score-row__bag"><strong>${escapeHtml(b.name)}</strong> <span class="kp-hint">&middot; ${escapeHtml(b.roaster)}</span></span>
                        <span class="bt-lab-dna-score-row__meta">
                          ${b.bestStars > 0 ? `<span class="bt-lab-dna-star">&#9733; ${b.bestStars.toFixed(1)}</span>` : '<span class="kp-hint">Unrated</span>'}
                          ${b.gold ? '<span class="bt-lab-gold-mark">GOLD</span>' : ''}
                          ${b.cost ? `<span class="bt-lab-dna-cost">${escapeHtml(b.cost)}</span>` : ''}
                        </span>
                      </div>
                    `,
                  )
                  .join('')}
              </div>
            </div>
          `
          : '';

      dnaHeroEl.innerHTML = `
        <div class="bt-lab-dna-hero__head">
          <div>
            <span class="bt-lab-kicker bt-lab-kicker--ink">PLAIN-ENGLISH BRIEFING</span>
            <h2>Your Coffee DNA &amp; Sweet Spot</h2>
          </div>
          <span class="bt-lab-dna-hero__count bt-tnum">${analytics.filteredTastingCount} ${tLabel} &middot; ${goldCount} Gold</span>
        </div>
        <div class="bt-lab-dna-pillars">
          <div class="bt-lab-dna-pillar">
            <span class="bt-lab-dna-pillar__k">Winning Origins &amp; Processes</span>
            <strong class="bt-lab-dna-pillar__v">${escapeHtml(originProcText)}</strong>
          </div>
          <div class="bt-lab-dna-pillar">
            <span class="bt-lab-dna-pillar__k">Best-Scoring Brewer &amp; Sweet Spot</span>
            <strong class="bt-lab-dna-pillar__v">${escapeHtml(brewerSweetText)}</strong>
          </div>
          <div class="bt-lab-dna-pillar">
            <span class="bt-lab-dna-pillar__k">Signature Loved Flavors</span>
            <strong class="bt-lab-dna-pillar__v">${escapeHtml(flavorsText)}</strong>
          </div>
        </div>
        ${scoreboardHtml}
      `;
    };
    renderDnaHero();

    const labSpendEl = root.querySelector('#bt-lab-spend-strip') as HTMLElement | null;
    if (labSpendEl) {
      const sp = vm.coffeeSpend ?? (() => {
        const ym = new Date().toISOString().slice(0, 7);
        let mBeans = 0;
        let aBeans = 0;
        let bags = 0;
        let cupSum = 0;
        for (const b of vm.coffees) {
          const p = typeof b.price === 'number' && Number.isFinite(b.price) && b.price > 0 ? b.price : 0;
          if (p > 0) {
            bags += 1;
            aBeans += p;
            if ((b.roastDate || b.createdAt || '').slice(0, 7) === ym) mBeans += p;
            cupSum += (p * 18) / (typeof b.bagWeightG === 'number' && b.bagWeightG >= 18 ? b.bagWeightG : 340);
          }
        }
        let mCafe = 0;
        let aCafe = 0;
        let visits = 0;
        for (const d of vm.shopDrinks ?? []) {
          visits += 1;
          const p = typeof d.price === 'number' && Number.isFinite(d.price) && d.price > 0 ? d.price : 0;
          if (p > 0) {
            aCafe += p;
            if ((d.date || '').slice(0, 7) === ym) mCafe += p;
          }
        }
        return {
          currencySymbol: '$',
          thisMonthBeansSpend: mBeans,
          thisMonthCafeSpend: mCafe,
          thisMonthTotalSpend: mBeans + mCafe,
          allTimeBeansSpend: aBeans,
          allTimeCafeSpend: aCafe,
          allTimeTotalSpend: aBeans + aCafe,
          pricedBagCount: bags,
          cafeVisitCount: visits,
          avgHomeCostPerCup: bags > 0 ? cupSum / bags : null,
          avgCafeDrinkCost: visits > 0 && aCafe > 0 ? aCafe / visits : null,
        };
      })();
      const sym = sp.currencySymbol || '$';
      const homeCupTxt =
        sp.avgHomeCostPerCup !== null && Number.isFinite(sp.avgHomeCostPerCup)
          ? `~${sym}${sp.avgHomeCostPerCup.toFixed(2)} / cup`
          : 'Add bag price';
      labSpendEl.innerHTML = `
        <div class="bt-spend-cell">
          <span class="bt-spend-cell__k">This Month Spend</span>
          <strong class="bt-spend-cell__v">${escapeHtml(sym)}${sp.thisMonthTotalSpend.toFixed(2)}</strong>
          <span class="bt-spend-cell__sub">${escapeHtml(sym)}${Math.round(sp.thisMonthBeansSpend)} Beans + ${escapeHtml(sym)}${Math.round(sp.thisMonthCafeSpend)} Caf&eacute;</span>
        </div>
        <div class="bt-spend-cell">
          <span class="bt-spend-cell__k">All Tracked Spend</span>
          <strong class="bt-spend-cell__v">${escapeHtml(sym)}${sp.allTimeTotalSpend.toFixed(2)}</strong>
          <span class="bt-spend-cell__sub">${sp.pricedBagCount} ${sp.pricedBagCount === 1 ? 'bag' : 'bags'} &middot; ${sp.cafeVisitCount} caf&eacute;</span>
        </div>
        <div class="bt-spend-cell">
          <span class="bt-spend-cell__k">True Home Cup</span>
          <strong class="bt-spend-cell__v">${escapeHtml(homeCupTxt)}</strong>
          <span class="bt-spend-cell__sub">Price &times; 18g &divide; bag size</span>
        </div>
      `;
    }

    const labHofEl = root.querySelector('[data-lab-hof]') as HTMLElement | null;
    if (labHofEl) {
      const hof = computeJoyPerDollarHallOfFame(vm.coffees, vm.tastings);
      if (hof.length > 0) {
        labHofEl.classList.remove('kp-hidden');
        labHofEl.innerHTML = `
          <div class="bt-lab-hof__head">
            <div>
              <span class="bt-lab-kicker bt-lab-kicker--ink">WORTH RE-BUYING?</span>
              <h2>Joy-per-Dollar Hall of Fame</h2>
            </div>
            <span class="kp-hint bt-tnum">Enjoyment &divide; $/Cup</span>
          </div>
          <div class="bt-hof-list">
            ${hof
              .slice(0, 4)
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
                        : `<span class="bt-hof-score bt-tnum">${Math.round(row.joyPerDollar)} pts/$</span>`
                    }
                  </div>
                `,
              )
              .join('')}
          </div>
        `;
      } else {
        labHofEl.classList.add('kp-hidden');
        labHofEl.innerHTML = '';
      }
    }

    // Jump straight into Barista Tools -> 1:1 Grind Comparator when triggered from #/gear
    try {
      if (sessionStorage.getItem('bt_lab_target_tool') === 'comparator') {
        sessionStorage.removeItem('bt_lab_target_tool');
        activeSubArea = 'tools';
        syncSubAreaUi();
        toolsPanel.element.querySelector<HTMLElement>('[data-tool-tab="comparator"]')?.click();
      }
    } catch {
      // ignore storage restrictions
    }

    // Empty-state banner logic (zero fake data ever!)
    if (analytics.filteredTastingCount === 0) {
      emptyBannerEl.classList.remove('kp-hidden');
      if (hasActiveFilter(effectiveFilter)) {
        emptyBeanEl.src = './art/beanjamin/think.png';
        emptyTitleEl.textContent = 'No tastings match your active filters';
        emptySubEl.textContent =
          'Clear one or more filters above to see your full palate spectrum and extraction charts.';
        emptyActionBtn.dataset.labEmptyAction = 'reset';
        emptyActionBtn.innerHTML = `${renderUiIcon('reset', { size: 15 })}<span>Reset Filters</span>`;
      } else {
        emptyBeanEl.src = './art/beanjamin/wave.png';
        emptyTitleEl.textContent = 'Log your first cup to plot your personal palate';
        emptySubEl.textContent =
          analytics.filteredBagCount > 0
            ? 'Your shelf bag notes are already plotted in Flavor Calipers below. Cup a brew to populate your 7-axis radar and extraction map.'
            : 'Add a coffee bag and cup your first brew to plot your live sensory radar and extraction control chart.';
        emptyActionBtn.dataset.labEmptyAction = 'cup';
        emptyActionBtn.innerHTML = `<span>Cup &amp; Rate a Brew</span>${renderUiIcon('chevronRight', { size: 16 })}`;
      }
    } else {
      emptyBannerEl.classList.add('kp-hidden');
    }

    renderRadarInstrument(vm, analytics);

    const insights = analytics.insights ?? [];
    if (insights.length > 0) {
      insightsSectionEl.classList.remove('kp-hidden');
      insightsCountEl.textContent = `${insights.length} ${insights.length === 1 ? 'finding' : 'findings'}`;
      insightsListEl.innerHTML = insights
        .slice(0, 5)
        .map(
          (item) => `
            <div class="bt-lab-insight-item">
              <div class="bt-lab-insight-item__top">
                <strong>${escapeHtml(item.headline)}</strong>
                <span class="bt-lab-insight-metric bt-tnum">${escapeHtml(item.metricBadge)}</span>
              </div>
              <p class="bt-lab-insight-item__detail">${escapeHtml(item.detail)}</p>
            </div>
          `,
        )
        .join('');
    } else {
      insightsSectionEl.classList.add('kp-hidden');
      insightsListEl.innerHTML = '';
    }

    calipersBodyEl.innerHTML = renderFlavorFamilyCalipersHtml({
      families: analytics.sensory.flavorFamilies,
      topLiked: analytics.sensory.topLikedNotes,
      topDisliked: analytics.sensory.topDislikedNotes,
      hasTastings: analytics.filteredTastingCount > 0,
    });

    renderScopeInstrument(vm, analytics);
    renderProgressionAndPassport(analytics);
  };

  const handleInteractiveSelection = (target: HTMLElement): boolean => {
    const axisNode = target.closest<HTMLElement>('[data-radar-axis]');
    if (axisNode && axisNode.dataset.radarAxis && latestVm && latestAnalytics) {
      selectedAxisId = axisNode.dataset.radarAxis;
      renderRadarInstrument(latestVm, latestAnalytics);
      return true;
    }

    const ptNode = target.closest<HTMLElement>('[data-lab-point]');
    if (ptNode && ptNode.dataset.labPoint && latestVm && latestAnalytics) {
      selectedTastingId = ptNode.dataset.labPoint;
      renderScopeInstrument(latestVm, latestAnalytics);
      return true;
    }
    return false;
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    const subAreaBtn = target.closest<HTMLElement>('[data-lab-subarea]');
    if (
      subAreaBtn &&
      (subAreaBtn.dataset.labSubarea === 'charts' ||
        subAreaBtn.dataset.labSubarea === 'calculators' ||
        subAreaBtn.dataset.labSubarea === 'tools')
    ) {
      activeSubArea = subAreaBtn.dataset.labSubarea;
      syncSubAreaUi();
      return;
    }

    if (handleInteractiveSelection(target)) return;

    if (target.closest('[data-lab-gold-only]')) {
      commitFilter({ ...localFilter, onlyGold: !localFilter.onlyGold });
      return;
    }

    if (target.closest('[data-lab-reset-filters]')) {
      commitFilter({});
      return;
    }

    const emptyAction = target.closest<HTMLElement>('[data-lab-empty-action]');
    if (emptyAction) {
      if (emptyAction.dataset.labEmptyAction === 'reset') {
        commitFilter({});
      } else {
        actions.onNavigate('cupping');
      }
      return;
    }

    const radarBtn = target.closest<HTMLElement>('[data-lab-radar-mode]');
    if (
      radarBtn &&
      (radarBtn.dataset.labRadarMode === 'cva7' || radarBtn.dataset.labRadarMode === 'bagFit9') &&
      latestVm &&
      latestAnalytics
    ) {
      radarMode = radarBtn.dataset.labRadarMode;
      selectedAxisId = null;
      renderRadarInstrument(latestVm, latestAnalytics);
      return;
    }

    const scopeBtn = target.closest<HTMLElement>('[data-lab-scope-mode]');
    if (
      scopeBtn &&
      (scopeBtn.dataset.labScopeMode === 'balance' || scopeBtn.dataset.labScopeMode === 'control') &&
      latestVm &&
      latestAnalytics
    ) {
      scopeMode = scopeBtn.dataset.labScopeMode;
      renderScopeInstrument(latestVm, latestAnalytics);
      return;
    }

    const lbBtn = target.closest<HTMLElement>('[data-lab-lb-tab]');
    if (
      lbBtn &&
      (lbBtn.dataset.labLbTab === 'origins' ||
        lbBtn.dataset.labLbTab === 'processes' ||
        lbBtn.dataset.labLbTab === 'brewers') &&
      latestAnalytics
    ) {
      leaderboardTab = lbBtn.dataset.labLbTab;
      renderProgressionAndPassport(latestAnalytics);
      return;
    }

    const dialInBtn = target.closest<HTMLElement>('[data-lab-open-dialin]');
    if (dialInBtn && dialInBtn.dataset.labOpenDialin) {
      actions.onSelectCoffee(dialInBtn.dataset.labOpenDialin, 'dial-in');
      return;
    }

    if (target.closest('[data-lab-open-shop]')) {
      actions.onNavigate('shop');
    }
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    if (target.closest('[data-radar-axis], [data-lab-point]')) {
      ev.preventDefault();
      handleInteractiveSelection(target);
    }
  };

  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKeyDown);

  return {
    element: root,
    update(vm: UiViewModel): void {
      renderAll(vm, false);
      calculatorsPanel.update(vm);
      toolsPanel.update(vm);
    },
    dispose(): void {
      calculatorsPanel.dispose();
      toolsPanel.dispose();
      coffeeDropdown.dispose();
      originDropdown.dispose();
      processDropdown.dispose();
      brewerDropdown.dispose();
      root.removeEventListener('click', onClick);
      root.removeEventListener('keydown', onKeyDown);
    },
  };
}
