/**
 * BeanTelligence — Screen 8: Coffee Lab (`#/lab`) — Sprint 16 Living 3D Extraction & Palate Observatory
 *
 * Interactive 60-FPS 3D TDS × EY × Enjoyment Observatory + Terroir Elevation Mountain +
 * Universal 1-Tap Coffee & Tasting Drill-Downs across Origins, Regions, Elevations,
 * Processes, Roasts, Brewers, Flavors, Roast-Age Peaks, and Dial-In Sparklines.
 *
 * Strict Laws:
 *  - Plain-English meaning on EVERY chart so beginners and 20-year brewers immediately know
 *    what every axis, mesa, mountain stratum, and dot represents.
 *  - ZERO anonymous dots, ZERO multi-cup cluster lockouts, ZERO state/camera/scroll reset on `update(vm)`.
 *  - 60-30-10 Matte Forest (#183628), Sunlit Cream (#F6F3EC), Spun Brass (#F5BE4F), Terracotta (#C84620).
 */

import type {
  BrewMethodId,
  CategoryWinRateEntry,
  CoffeeBag,
  ProcessMethod,
  RoastLevel,
  TasteAnalyticsFilter,
  TastingRecord,
  WorkspaceTasteAnalytics,
} from '../../core/contracts.ts';
import {
  buildSensoryRadarAndFamilies,
  buildWorkspaceTasteAnalytics,
  canonicalizeOriginCountry,
  classifyBagFlavorPalette,
} from '../../core/index.ts';
import {
  createLabExtraction3DCanvas,
  type Lab3DBrewBeacon,
  type LabExtraction3DController,
} from '../../scene3d/index.ts';
import {
  createTactileSelectDropdown,
  type TactileSelectGroup,
} from '../components/TactileSelectDropdown.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import type { ScreenController, UiActions, UiViewModel } from '../types.ts';
import {
  escapeHtml,
  formatProcessLabel,
  formatRatio,
  formatRoastLabel,
  formatTemp,
  normalizeBagNotes,
} from '../utils/formatters.ts';
import {
  buildBagFitRadarVertices,
  buildCvaRadarVertices,
  renderDialInMiniSparklineSvg,
  renderElevationMountainSvg,
  renderExtractionControlChartSvg,
  renderFlavorFamilyCalipersHtml,
  renderHotIcedCaliperSvg,
  renderPalateAffinityArcSvg,
  renderRoastAgeCurveSvg,
  renderSensoryRadarSvg,
  renderTasteBalanceScatterSvg,
} from '../utils/labCharts.ts';
import { computeJoyPerDollarHallOfFame } from '../utils/sprint15Instruments.ts';
import {
  buildChronologicalTryNumberMap,
  buildCountryRegionLabel,
  buildElevationMountainStats,
  classifyElevationBand,
  clusterBalancePoints,
  clusterControlPoints,
  computePalateDriverComparison,
  describeTdsEyZone,
  EDIT_TASTING_SESSION_KEY,
  getTastingCvaScore,
  getTastingEffectiveEyPct,
  getTastingFlavors,
  getTastingMeasuredTdsPct,
  getTastingStarRating,
  getTastingUnifiedScore0to100,
  INSPECT_LAB_TASTING_SESSION_KEY,
  parseElevationMeters,
  resolveBagOriginClean,
  resolveBagRegionClean,
  summarizeBagReviews,
} from '../utils/sprint16PalateHelpers.ts';
import { createLabBaristaToolsPanel } from './LabBaristaToolsPanel.ts';
import { createLabCalculatorsPanel } from './LabCalculatorsPanel.ts';

type LabSubArea = 'charts' | 'calculators' | 'tools';
type RadarViewMode = 'cva7' | 'bagFit9';
type ScopeChartMode = '3d' | 'control' | 'balance';
type LeaderboardTab = 'origins' | 'regions' | 'processes' | 'roasts' | 'brewers';
type DrillKind =
  | 'origin'
  | 'region'
  | 'elevation'
  | 'process'
  | 'roast'
  | 'brewer'
  | 'flavor_family'
  | 'flavor_note'
  | 'roast_age'
  | 'coffee';

interface ActiveDrillDown {
  readonly kind: DrillKind;
  readonly key: string;
  readonly label: string;
}

const FLAVOR_FAMILY_MATCH_WORDS: Record<string, readonly string[]> = {
  fruity: ['fruit', 'berry', 'blueberry', 'strawberry', 'blackberry', 'raspberry', 'cherry', 'peach', 'plum', 'apricot', 'citrus', 'lemon', 'orange', 'lime', 'grapefruit', 'bergamot', 'tropical', 'mango', 'pineapple', 'passion', 'apple', 'pear', 'grape', 'melon', 'stone fruit'],
  floral: ['floral', 'jasmine', 'rose', 'blossom', 'hibiscus', 'lavender', 'honeysuckle', 'chamomile', 'tea', 'elderflower'],
  sweet: ['sweet', 'caramel', 'honey', 'maple', 'toffee', 'vanilla', 'brown sugar', 'cane', 'butterscotch', 'molasses', 'marshmallow', 'nougat', 'sugar'],
  nutty_cocoa: ['cocoa', 'chocolate', 'cacao', 'fudge', 'brownie', 'mocha', 'nut', 'almond', 'hazelnut', 'pecan', 'walnut', 'peanut', 'praline', 'pistachio'],
  spices: ['spice', 'spiced', 'cinnamon', 'clove', 'cardamom', 'ginger', 'pepper', 'anise', 'nutmeg'],
  roasted: ['roast', 'toast', 'smoky', 'cedar', 'oak', 'tobacco', 'malt', 'grain', 'biscuit', 'graham'],
  green_vegetative: ['green', 'herbal', 'mint', 'sage', 'grass', 'olive', 'vegetal', 'hay'],
  sour_fermented: ['wine', 'winey', 'ferment', 'boozy', 'rum', 'whiskey', 'brandy', 'funky', 'cider', 'yogurt'],
  other: ['earth', 'mineral', 'clean', 'crisp', 'silky', 'juicy', 'creamy'],
};

function hasActiveFilter(filter: TasteAnalyticsFilter): boolean {
  return Boolean(
    filter.coffeeId ||
      filter.origin ||
      (filter.process && filter.process !== 'all') ||
      (filter.roastLevel && filter.roastLevel !== 'all') ||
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
      return 'SCA Sweet Spot';
    case 'immersion_ideal':
      return 'Liang Immersion Ideal';
    case 'espresso_ideal':
      return 'Espresso Sweet Spot';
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

function buildFallbackLeaderboard(
  coffees: readonly CoffeeBag[],
  tastings: readonly TastingRecord[],
  dim: 'regions' | 'roasts',
): CategoryWinRateEntry[] {
  const bagById = new Map<string, CoffeeBag>();
  for (const c of coffees) {
    bagById.set(c.id, c);
    bagById.set(c.coffeeId, c);
    for (const leg of c.legacyCoffeeIds ?? []) bagById.set(leg, c);
  }
  const groups = new Map<
    string,
    {
      label: string;
      scores: number[];
      stars: number[];
      tds: number[];
      goldCount: number;
      coffeeIds: Set<string>;
      tastingIds: string[];
    }
  >();

  if (dim === 'roasts') {
    for (const bag of coffees) {
      const rawKey = bag.roastLevel && bag.roastLevel !== 'unknown' ? bag.roastLevel : '';
      if (!rawKey) continue;
      const key = rawKey.toLowerCase();
      const label = formatRoastLabel(bag.roastLevel) || rawKey;
      const entry = groups.get(key) ?? {
        label,
        scores: [],
        stars: [],
        tds: [],
        goldCount: 0,
        coffeeIds: new Set<string>(),
        tastingIds: [],
      };
      entry.coffeeIds.add(bag.id);
      groups.set(key, entry);
    }
  }

  for (const t of tastings) {
    const bag = bagById.get(t.coffeeId);
    let rawKey = '';
    if (dim === 'regions') {
      // BT-217: Regions tab ONLY includes entries with a true sub-region (`Country · Sub-Region`) and brewCount >= 1
      const subReg = (resolveBagRegionClean(bag) || (t.coffee.region ?? '').trim());
      if (!subReg || /^(unknown|n\/a|none|-+)$/i.test(subReg)) continue;
      const combined = buildCountryRegionLabel(bag, t.coffee.origin, t.coffee.region);
      if (!combined || !combined.includes(' · ')) continue;
      rawKey = combined;
    } else {
      rawKey = (bag?.roastLevel && bag.roastLevel !== 'unknown' ? bag.roastLevel : t.coffee.roastLevel) || '';
    }
    if (!rawKey || rawKey === 'unknown') continue;
    const key = rawKey.toLowerCase();
    const label = dim === 'roasts' ? formatRoastLabel(rawKey as RoastLevel) || rawKey : rawKey;
    const entry = groups.get(key) ?? {
      label,
      scores: [],
      stars: [],
      tds: [],
      goldCount: 0,
      coffeeIds: new Set<string>(),
      tastingIds: [],
    };
    if (bag) entry.coffeeIds.add(bag.id);
    entry.tastingIds.push(t.id);
    const sc = getTastingUnifiedScore0to100(t);
    if (sc > 0) entry.scores.push(sc);
    const st = getTastingStarRating(t);
    if (st > 0) entry.stars.push(st);
    const tds = getTastingMeasuredTdsPct(t);
    if (tds !== null) entry.tds.push(tds);
    if (t.dialIn.locked) entry.goldCount += 1;
    groups.set(key, entry);
  }

  const priorMean = 72;
  const priorWeight = 2.5;
  const out: CategoryWinRateEntry[] = [];
  for (const [key, g] of groups.entries()) {
    if (dim === 'regions' && g.tastingIds.length === 0) continue;
    const n = g.scores.length;
    const rawMean = n > 0 ? g.scores.reduce((a, b) => a + b, 0) / n : 0;
    const bayes =
      n > 0 ? (n * rawMean + priorWeight * priorMean) / (n + priorWeight) : 0;
    out.push({
      key,
      label: g.label,
      brewCount: g.tastingIds.length,
      goldCount: g.goldCount,
      goldRatePct: g.tastingIds.length > 0 ? (g.goldCount / g.tastingIds.length) * 100 : 0,
      rawMean0to100: rawMean,
      bayesianScore0to100: bayes,
      coffeeIds: [...g.coffeeIds],
      tastingIds: g.tastingIds,
      bagCount: g.coffeeIds.size,
      meanStars: g.stars.length > 0 ? g.stars.reduce((a, b) => a + b, 0) / g.stars.length : null,
      meanMeasuredTdsPct: g.tds.length > 0 ? g.tds.reduce((a, b) => a + b, 0) / g.tds.length : null,
    });
  }
  return out.sort(
    (a, b) =>
      b.bayesianScore0to100 - a.bayesianScore0to100 ||
      (b.bagCount ?? 0) - (a.bagCount ?? 0) ||
      a.label.localeCompare(b.label),
  );
}

export function createCoffeeLabScreen(actions: UiActions): ScreenController {
  const root = document.createElement('section');
  root.className = 'bt-container';
  root.dataset.screen = 'lab';
  root.setAttribute('aria-label', 'Coffee Lab 3D Observatory, Calculators and Barista Tools');

  // All persistent UI state preserved cleanly across `update(vm)` calls!
  let activeSubArea: LabSubArea = 'charts';
  let latestChartsTally = '0 Tastings · 0 Coffees';
  let localFilter: TasteAnalyticsFilter = {};
  let radarMode: RadarViewMode = 'cva7';
  let scopeMode: ScopeChartMode = '3d';
  let leaderboardTab: LeaderboardTab = 'origins';
  let selectedAxisId: string | null = null;
  let selectedTastingId: string | null = null;
  let selectedClusterIds: string[] = [];
  let activeDrillDown: ActiveDrillDown | null = null;
  let svgZoom = 1;
  let svgPanX = 0;
  let svgPanY = 0;
  let svgDragActive = false;
  let svgDragStartX = 0;
  let svgDragStartY = 0;
  let svgPanOriginX = 0;
  let svgPanOriginY = 0;
  let svgDragMoved = false;

  let latestVm: UiViewModel | null = null;
  let latestAnalytics: WorkspaceTasteAnalytics | null = null;
  let observatory3D: LabExtraction3DController | null = null;

  let lastCoffeeOptionsKey = '';
  let lastOriginOptionsKey = '';
  let lastProcessOptionsKey = '';
  let lastBrewerOptionsKey = '';

  const coffeeFilterMap = new Map<string, string>();
  const processFilterMap = new Map<string, ProcessMethod>();
  const brewerFilterMap = new Map<string, BrewMethodId>();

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
          <p class="kp-hint" data-lab-empty-sub="1">Your shelf bag notes and elevations are mapped below. Rate a brew to launch the 3D Extraction Observatory.</p>
        </div>
        <div class="bt-lab-empty-banner__cta">
          <button type="button" class="bt-btn bt-btn--terracotta bt-btn--compact" data-lab-empty-action="cup">
            <span>Cup &amp; Rate a Brew</span>
            ${renderUiIcon('chevronRight', { size: 16 })}
          </button>
        </div>
      </div>

      <!-- INSTRUMENT 1 (FLAGSHIP): Interactive 3D TDS x EY x Rating Observatory + 2D Control & Balance Scopes -->
      <article id="bt-lab-observatory" class="bt-lab-bezel bt-lab-bezel--wide bt-lab-observatory" aria-label="3D TDS Extraction and Palate Observatory">
        <div class="bt-lab-bezel__head">
          <div class="bt-lab-bezel__titles">
            <span class="bt-lab-kicker">EXTRACTION &amp; PALATE OBSERVATORY</span>
            <h2 class="bt-lab-bezel__title" data-lab-scope-title="1">3D TDS Zones &times; Enjoyment</h2>
          </div>
          <div class="bt-lab-mode-switch bt-lab-mode-switch--3" role="group" aria-label="Observatory view mode">
            <button type="button" class="bt-lab-mode-btn" data-lab-scope-mode="3d" aria-pressed="true">3D TDS Zones</button>
            <button type="button" class="bt-lab-mode-btn" data-lab-scope-mode="control" aria-pressed="false">2D Control</button>
            <button type="button" class="bt-lab-mode-btn" data-lab-scope-mode="balance" aria-pressed="false">2D Balance</button>
          </div>
        </div>

        <p class="bt-lab-plain-guide" data-lab-scope-guide="1">
          Pillar height = how much you loved the cup. The green mesa marks the 18–22% Extraction &times; 1.15–1.45% TDS sweet spot where cups taste sweet instead of sour or bitter. Drag to orbit, pinch or tap zoom, and tap any pillar to inspect.
        </p>

        <div class="bt-lab-camera-bar" role="group" aria-label="Chart zoom and orbit controls">
          <span class="bt-lab-camera-bar__label bt-tnum" data-lab-zoom-readout="1">Zoom 1.0&times;</span>
          <button type="button" class="bt-lab-cam-btn" data-lab-zoom="1" aria-pressed="true">1&times;</button>
          <button type="button" class="bt-lab-cam-btn" data-lab-zoom="2" aria-pressed="false">2&times;</button>
          <button type="button" class="bt-lab-cam-btn" data-lab-zoom="3.5" aria-pressed="false">3.5&times;</button>
          <button type="button" class="bt-lab-cam-btn" data-lab-orbit="1" title="Orbit 3D stage 30 degrees">Orbit &#8634;</button>
          <button type="button" class="bt-lab-cam-btn" data-lab-reset-cam="1">Reset View</button>
          <div class="bt-lab-domain-toggle kp-hidden" data-lab-domain-toggle="1" role="group" aria-label="3D TDS strength scale">
            <button type="button" class="bt-lab-cam-btn" data-lab-domain-mode="filter_focus" aria-pressed="true">Pour-Over (1.0–1.85%)</button>
            <button type="button" class="bt-lab-cam-btn" data-lab-domain-mode="full_range" aria-pressed="false">Full + Espresso</button>
          </div>
        </div>

        <div class="bt-lab-scope-layout">
          <div class="bt-lab-scope-stage">
            <div class="bt-lab-3d-host" data-lab-3d-host="1"></div>
            <div class="bt-lab-scope-svg kp-hidden" data-lab-scope-svg="1"></div>
          </div>
          <div class="bt-lab-scope-side">
            <div class="bt-lab-scope-stats bt-tnum" data-lab-scope-stats="1"></div>
            <div class="bt-lab-inspect-strip" data-lab-inspect-strip="1" aria-live="polite"></div>
          </div>
        </div>
      </article>

      <!-- INSTRUMENT 2 (NEW): Terroir & Elevation Mountain Cross-Section -->
      <article id="bt-lab-elevation-section" class="bt-lab-bezel bt-lab-bezel--wide" aria-label="Coffee Elevation Mountain Cross-Section">
        <div class="bt-lab-bezel__head">
          <div class="bt-lab-bezel__titles">
            <span class="bt-lab-kicker">TERROIR &amp; ALTITUDE CROSS-SECTION</span>
            <h2 class="bt-lab-bezel__title">Where Your Favorite Coffees Grow</h2>
          </div>
          <span class="bt-lab-peak-readout bt-tnum" data-lab-elev-badge="1">Tap any altitude band</span>
        </div>
        <p class="bt-lab-plain-guide">
          Higher elevations cool the cherry and slow ripening, building denser beans with brighter florals and fruit. Lower valleys favor soft cocoa and nutty body. Tap any band below to see every coffee you have from that altitude.
        </p>
        <div class="bt-lab-elevation-layout">
          <div class="bt-lab-elevation-svg" data-lab-elev-svg="1"></div>
          <div class="bt-lab-elevation-bands" data-lab-elev-cards="1"></div>
        </div>
      </article>

      <!-- INSTRUMENT 2B (BT-207): "Why You Love It" Top-Rated vs. Lowest-Rated Palate Driver Comparison -->
      <section id="bt-lab-why-love-it" class="bt-lab-why-love" data-lab-why-love="1" aria-label="Why You Love It Palate Driver Comparison"></section>

      <!-- UNIVERSAL LIVE COFFEE & TASTING DRILL-DOWN DRAWER -->
      <section id="bt-lab-drilldown-drawer" class="bt-lab-drilldown kp-hidden" data-lab-drilldown="1" aria-live="polite" aria-label="Selected category coffee drill-down"></section>

      <!-- INSTRUMENT 3: Win-Rate Explorer (5 Dimensions) + Café Passport -->
      <div class="bt-lab-grid bt-lab-grid--secondary">
        <article class="bt-lab-card" aria-label="Interactive coffee winner leaderboards">
          <div class="bt-lab-card__head bt-lab-card__head--stack">
            <div>
              <span class="bt-lab-kicker bt-lab-kicker--ink">INTERACTIVE EXPLORER &middot; TAP ANY ROW TO DRILL DOWN</span>
              <h2>Your Top Origins, Regions &amp; Brewers</h2>
              <p class="kp-hint bt-lab-card-sub">Bayesian scoring rewards repeat favorites over 1-cup flukes. Tap any row to open every matching coffee bag, score, and TDS%.</p>
            </div>
            <div class="bt-lab-lb-tabs" role="group" aria-label="Leaderboard dimension">
              <button type="button" class="bt-sliding-track__opt" data-lab-lb-tab="origins" aria-pressed="true">Origins</button>
              <button type="button" class="bt-sliding-track__opt" data-lab-lb-tab="regions" aria-pressed="false">Regions</button>
              <button type="button" class="bt-sliding-track__opt" data-lab-lb-tab="processes" aria-pressed="false">Processes</button>
              <button type="button" class="bt-sliding-track__opt" data-lab-lb-tab="roasts" aria-pressed="false">Roasts</button>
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

      <!-- INSTRUMENT 4: Sensory Radar + Interactive 9-Family Flavor Calipers -->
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
            <p class="bt-lab-plain-guide">
              Spun-brass web = what your palate scores highest across logged cups; dashed terracotta line = how your current bag compares.
            </p>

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

        <article class="bt-lab-card" aria-label="Interactive nine-family flavor calipers">
          <div class="bt-lab-card__head">
            <span class="bt-lab-kicker bt-lab-kicker--ink">FLAVOR FAMILIES &middot; TAP ANY FLAVOR TO DRILL DOWN</span>
            <h2>Notes You Love vs. On the Bag</h2>
          </div>
          <div data-lab-calipers-body="1"></div>
        </article>
      </div>

      <!-- INSTRUMENT 5: Roast-Age Peak Curve + Clickable Dial-In Sparklines -->
      <div class="bt-lab-grid bt-lab-grid--secondary">
        <article class="bt-lab-bezel" aria-label="Roast-age peak enjoyment curve">
          <div class="bt-lab-bezel__head">
            <div class="bt-lab-bezel__titles">
              <span class="bt-lab-kicker">FRESHNESS WINDOW &middot; TAP ANY PEAK</span>
              <h2 class="bt-lab-bezel__title">How Rest Days Shape Your Cup</h2>
            </div>
            <span class="bt-lab-peak-readout bt-tnum" data-lab-peak-badge="1">Peak pending</span>
          </div>
          <p class="bt-lab-plain-guide">
            Fresh-roasted beans degas CO2 across days 4–21. Tap any populated rest-day column to inspect the coffees you brewed at that age.
          </p>
          <div data-lab-roast-svg="1"></div>
          <p class="bt-lab-bezel-foot" data-lab-roast-foot="1"></p>
        </article>

        <article class="bt-lab-card" aria-label="Per-coffee dial-in convergence sparklines">
          <div class="bt-lab-card__head">
            <span class="bt-lab-kicker bt-lab-kicker--ink">DIAL-IN PROGRESS &middot; TAP ANY BAG</span>
            <h2>Try #1 &rarr; #N Cup Improvements</h2>
          </div>
          <div class="bt-lab-spark-list" data-lab-spark-list="1"></div>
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

  const observatoryEl = root.querySelector('#bt-lab-observatory') as HTMLElement;
  const scopeTitleEl = root.querySelector('[data-lab-scope-title]') as HTMLElement;
  const scopeGuideEl = root.querySelector('[data-lab-scope-guide]') as HTMLElement;
  const zoomReadoutEl = root.querySelector('[data-lab-zoom-readout]') as HTMLElement;
  const orbitBtn = root.querySelector('[data-lab-orbit]') as HTMLButtonElement;
  const domainToggleEl = root.querySelector('[data-lab-domain-toggle]') as HTMLElement;
  let domainMode3D: 'filter_focus' | 'full_range' = 'filter_focus';
  const host3DEl = root.querySelector('[data-lab-3d-host]') as HTMLElement;
  const scopeSvgHost = root.querySelector('[data-lab-scope-svg]') as HTMLElement;
  const scopeStatsEl = root.querySelector('[data-lab-scope-stats]') as HTMLElement;
  const inspectStripEl = root.querySelector('[data-lab-inspect-strip]') as HTMLElement;

  const elevBadgeEl = root.querySelector('[data-lab-elev-badge]') as HTMLElement;
  const elevSvgHost = root.querySelector('[data-lab-elev-svg]') as HTMLElement;
  const elevCardsHost = root.querySelector('[data-lab-elev-cards]') as HTMLElement;
  const whyLoveEl = root.querySelector('[data-lab-why-love]') as HTMLElement;
  const drillDownEl = root.querySelector('[data-lab-drilldown]') as HTMLElement;

  const peakBadgeEl = root.querySelector('[data-lab-peak-badge]') as HTMLElement;
  const roastSvgHost = root.querySelector('[data-lab-roast-svg]') as HTMLElement;
  const roastFootEl = root.querySelector('[data-lab-roast-foot]') as HTMLElement;
  const sparkListEl = root.querySelector('[data-lab-spark-list]') as HTMLElement;

  const lbListEl = root.querySelector('[data-lab-lb-list]') as HTMLElement;
  const passportBodyEl = root.querySelector('[data-lab-passport-body]') as HTMLElement;

  // Mount Agent 2's 60fps 3D Extraction Observatory ONCE and keep camera/zoom/cluster state alive!
  const ensureObservatory3D = (): LabExtraction3DController | null => {
    if (observatory3D) return observatory3D;
    try {
      observatory3D = createLabExtraction3DCanvas({
        onSelectCluster: (tastingIds, primaryTastingId) => {
          selectedClusterIds = tastingIds.length > 0 ? [...tastingIds] : [primaryTastingId];
          selectedTastingId = primaryTastingId;
          actions.onPlayDialDetentTick?.();
          if (latestVm && latestAnalytics) {
            renderScopeInspectorAndStats(latestVm, latestAnalytics);
            syncObservatory3DData(latestVm, latestAnalytics);
          }
        },
      });
      host3DEl.innerHTML = '';
      host3DEl.appendChild(observatory3D.canvas);
    } catch {
      observatory3D = null;
    }
    return observatory3D;
  };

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

  const commitFilter = (next: TasteAnalyticsFilter): void => {
    localFilter = { ...next };
    selectedTastingId = null;
    selectedClusterIds = [];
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
      if (cid) {
        activeDrillDown = { kind: 'coffee', key: cid, label: picked };
      } else if (activeDrillDown?.kind === 'coffee') {
        activeDrillDown = null;
      }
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
      if (picked && picked !== 'All Origins') {
        activeDrillDown = { kind: 'origin', key: picked, label: picked };
      } else if (activeDrillDown?.kind === 'origin') {
        activeDrillDown = null;
      }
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
      if (proc) {
        activeDrillDown = { kind: 'process', key: proc, label: picked };
      } else if (activeDrillDown?.kind === 'process') {
        activeDrillDown = null;
      }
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
      if (methodId) {
        activeDrillDown = { kind: 'brewer', key: methodId, label: picked };
      } else if (activeDrillDown?.kind === 'brewer') {
        activeDrillDown = null;
      }
      commitFilter({ ...localFilter, methodId: methodId ?? 'all' });
    },
  });

  coffeeSlot.appendChild(coffeeDropdown.element);
  originSlot.appendChild(originDropdown.element);
  processSlot.appendChild(processDropdown.element);
  brewerSlot.appendChild(brewerDropdown.element);

  const syncFilterDropdowns = (vm: UiViewModel, filter: TasteAnalyticsFilter): void => {
    const coffeePairs = vm.coffees.map((c) => {
      const label = c.roaster ? `${c.name} (${c.roaster})` : c.name;
      const orig = resolveBagOriginClean(c);
      return { id: c.id, label, hint: orig || undefined };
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

    const originSet = new Map<string, string>();
    for (const c of vm.coffees) {
      const clean = resolveBagOriginClean(c);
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

  const syncZoomToolbarUi = (): void => {
    const activeZ = scopeMode === '3d' ? observatory3D?.getZoom() ?? 1 : svgZoom;
    zoomReadoutEl.textContent = `Zoom ${activeZ.toFixed(1)}×`;
    orbitBtn.classList.toggle('kp-hidden', scopeMode !== '3d');
    const hasHighTds = Boolean(
      latestAnalytics?.balanceAndControl.controlPoints.some((p) => p.tdsPct > 1.85),
    );
    domainToggleEl.classList.toggle('kp-hidden', scopeMode !== '3d' || !hasHighTds);
    root.querySelectorAll<HTMLElement>('[data-lab-domain-mode]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.labDomainMode === domainMode3D ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-lab-zoom]').forEach((btn) => {
      const zVal = Number(btn.dataset.labZoom);
      btn.setAttribute('aria-pressed', Math.abs(activeZ - zVal) < 0.25 ? 'true' : 'false');
    });
  };

  const syncObservatory3DData = (vm: UiViewModel, analytics: WorkspaceTasteAnalytics): void => {
    const ctrl = ensureObservatory3D();
    if (!ctrl) return;
    const bagById = new Map<string, CoffeeBag>();
    for (const c of vm.coffees) {
      bagById.set(c.id, c);
      bagById.set(c.coffeeId, c);
    }
    const tastingById = new Map<string, TastingRecord>();
    const tryNumById = buildChronologicalTryNumberMap(vm.tastings);
    for (const t of vm.tastings) {
      tastingById.set(t.id, t);
    }

    const pts = analytics.balanceAndControl.controlPoints;
    const isEspressoDomain = pts.length > 0 && pts.every((p) => p.methodId === 'espresso');

    const beacons: Lab3DBrewBeacon[] = pts.map((pt) => {
      const rawT = tastingById.get(pt.tastingId);
      const bag = bagById.get(pt.coffeeId) ?? null;
      const palette = classifyBagFlavorPalette(bag);
      const stars = rawT ? getTastingStarRating(rawT) : 0;
      const cva = rawT ? getTastingCvaScore(rawT) : null;
      return {
        tastingId: pt.tastingId,
        coffeeId: pt.coffeeId,
        coffeeName: pt.coffeeName,
        roaster: pt.roaster,
        tryNumber: tryNumById.get(pt.tastingId) ?? 1,
        methodLabel: formatMethodLabel(pt.methodId, vm),
        dateLabel: pt.cuppingDate,
        tdsPct: pt.tdsPct,
        eyPct: pt.eyPct,
        isMeasured: pt.isMeasured,
        enjoyment0to100: pt.enjoyment0to100,
        ratingStars: stars > 0 ? stars : null,
        cvaScore: cva,
        isGold: pt.locked,
        accentHex: palette.spineAccentHex || '#C84620',
        zoneLabel: formatZoneLabel(pt.zoneClass),
      };
    });

    const sweetSpot = analytics.progression.personalTdsSweetSpot;
    (ctrl as { setDomainMode?: (m: 'filter_focus' | 'full_range') => void }).setDomainMode?.(domainMode3D);
    ctrl.setData({
      beacons,
      selectedTastingId,
      isEspressoDomain,
      personalSweetSpot: sweetSpot
        ? {
            minTdsPct: sweetSpot.minTdsPct,
            maxTdsPct: sweetSpot.maxTdsPct,
            minEyPct: sweetSpot.minEyPct,
            maxEyPct: sweetSpot.maxEyPct,
          }
        : null,
    });
  };

  const renderScopeInspectorAndStats = (
    vm: UiViewModel,
    analytics: WorkspaceTasteAnalytics,
  ): void => {
    const { balanceAndControl } = analytics;
    const isBalance = scopeMode === 'balance';
    const is3D = scopeMode === '3d';

    const bagById = new Map<string, CoffeeBag>();
    for (const c of vm.coffees) {
      bagById.set(c.id, c);
      bagById.set(c.coffeeId, c);
    }
    const tastingById = new Map<string, TastingRecord>();
    const tryNumById = buildChronologicalTryNumberMap(vm.tastings);
    for (const t of vm.tastings) {
      tastingById.set(t.id, t);
    }

    if (isBalance) {
      const q = balanceAndControl.quadrantCounts;
      const c = balanceAndControl.sweetSpotCentroid;
      const biasTxt =
        c.sampleCount > 0
          ? `Centroid (${c.extractionX >= 0 ? '+' : ''}${c.extractionX.toFixed(2)}, ${c.strengthY >= 0 ? '+' : ''}${c.strengthY.toFixed(2)})`
          : 'Awaiting first cup';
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
      const personalSpot = analytics.progression.personalTdsSweetSpot;
      scopeStatsEl.innerHTML = `
        <div class="bt-lab-stat-cell"><span>Ideal Hit Rate</span><strong>${sum.totalCount > 0 ? `${Math.round(sum.hitRatePct)}%` : '--'}</strong></div>
        <div class="bt-lab-stat-cell"><span>In Sweet Spot</span><strong>${sum.inIdealCount} / ${sum.totalCount}</strong></div>
        <div class="bt-lab-stat-cell"><span>Measured TDS</span><strong>${sum.measuredCount}</strong></div>
        <div class="bt-lab-stat-cell"><span>Modeled Physics</span><strong>${sum.modeledCount}</strong></div>
        ${
          personalSpot
            ? `<div class="bt-lab-stat-cell bt-lab-stat-cell--wide"><span>Your Personal Sweet Spot</span><strong>${personalSpot.minTdsPct.toFixed(2)}–${personalSpot.maxTdsPct.toFixed(2)}% TDS · ${personalSpot.minEyPct.toFixed(1)}–${personalSpot.maxEyPct.toFixed(1)}% EY</strong></div>`
            : ''
        }
      `;
    }

    const balPt = balanceAndControl.balancePoints.find((p) => p.tastingId === selectedTastingId);
    const ctrlPt = balanceAndControl.controlPoints.find((p) => p.tastingId === selectedTastingId);
    const rawTasting = selectedTastingId ? tastingById.get(selectedTastingId) : undefined;

    if (balPt && ctrlPt) {
      const bag = bagById.get(balPt.coffeeId) ?? null;
      const originClean = resolveBagOriginClean(bag);
      const regionClean = resolveBagRegionClean(bag);
      const elevM = parseElevationMeters(bag);
      const tryN = tryNumById.get(balPt.tastingId) ?? 1;
      const methodLabel = formatMethodLabel(balPt.methodId, vm);
      const stars = rawTasting ? getTastingStarRating(rawTasting) : 0;
      const cva = rawTasting ? getTastingCvaScore(rawTasting) : null;
      const terroir = [originClean, regionClean, elevM ? `${elevM.toLocaleString()}m` : '']
        .filter(Boolean)
        .join(' · ');

      const validClusterIds = selectedClusterIds.filter((id) =>
        balanceAndControl.controlPoints.some((p) => p.tastingId === id),
      );
      const clusterIndex = Math.max(0, validClusterIds.indexOf(balPt.tastingId));

      const clusterSwitcherHtml =
        validClusterIds.length > 1
          ? `
            <div class="bt-lab-cluster-bar" data-lab-cluster-bar="1" role="region" aria-label="${validClusterIds.length} overlapping cups at this spot">
              <div class="bt-lab-cluster-bar__head bt-tnum">
                <strong>${validClusterIds.length} Cups at This Spot (${clusterIndex + 1} of ${validClusterIds.length})</strong>
                <div class="bt-lab-cluster-arrows">
                  <button type="button" class="bt-lab-cluster-arrow" data-lab-cluster-step="${(clusterIndex - 1 + validClusterIds.length) % validClusterIds.length}" aria-label="Previous cup in cluster">&lsaquo;</button>
                  <button type="button" class="bt-lab-cluster-arrow" data-lab-cluster-step="${(clusterIndex + 1) % validClusterIds.length}" aria-label="Next cup in cluster">&rsaquo;</button>
                </div>
              </div>
              <div class="bt-lab-cluster-chips">
                ${validClusterIds
                  .map((cid, ci) => {
                    const cp = balanceAndControl.controlPoints.find((p) => p.tastingId === cid);
                    const rt = tastingById.get(cid);
                    const st = rt ? getTastingStarRating(rt) : 0;
                    const tn = tryNumById.get(cid) ?? 1;
                    const tdsPart = cp?.isMeasured ? ` · ${cp.tdsPct.toFixed(2)}%` : '';
                    const starPart = st > 0 ? ` · ${st.toFixed(1)}★` : '';
                    const isActive = cid === balPt.tastingId;
                    return `<button type="button" class="bt-lab-cluster-chip bt-tnum ${isActive ? 'is-active' : ''}" data-lab-cluster-pick="${escapeHtml(cid)}" aria-pressed="${isActive ? 'true' : 'false'}">${ci + 1}. ${escapeHtml((cp?.coffeeName ?? 'Cup').slice(0, 18))} #${tn}${escapeHtml(starPart)}${escapeHtml(tdsPart)}</button>`;
                  })
                  .join('')}
              </div>
            </div>
          `
          : '';

      const telemetryLine = isBalance
        ? `Balance X ${balPt.extractionX >= 0 ? '+' : ''}${balPt.extractionX.toFixed(2)} · Body Y ${balPt.strengthY >= 0 ? '+' : ''}${balPt.strengthY.toFixed(2)}${balPt.symptom ? ` · ${balPt.symptom}` : ''}`
        : `${ctrlPt.eyPct.toFixed(1)}% EY · ${ctrlPt.tdsPct.toFixed(2)}% TDS · ${formatRatio(ctrlPt.ratio)} · ${ctrlPt.isMeasured ? 'Measured R2' : 'Modeled'} (${formatZoneLabel(ctrlPt.zoneClass)})`;

      const metaPrefix = [balPt.roaster, `Try #${tryN}`, methodLabel].filter(Boolean).join(' · ');
      const metaSubHtml = balPt.cuppingDate
        ? `${escapeHtml(metaPrefix)} · <span class="bt-nowrap">${escapeHtml(balPt.cuppingDate)}</span>`
        : escapeHtml(metaPrefix);

      inspectStripEl.innerHTML = `
        ${clusterSwitcherHtml}
        <div class="bt-lab-inspect-strip__head">
          <div style="min-width:0;">
            <strong class="bt-lab-inspect-strip__name">${escapeHtml(balPt.coffeeName)}</strong>
            <span class="bt-lab-inspect-strip__sub">${metaSubHtml}</span>
            ${terroir ? `<span class="bt-lab-inspect-strip__terroir bt-tnum">${escapeHtml(terroir)}</span>` : ''}
          </div>
          <span class="bt-lab-inspect-score bt-tnum ${balPt.locked ? 'is-gold' : ''}">
            ${balPt.locked ? '&#9733; ' : ''}${stars > 0 ? `${stars.toFixed(1)}★` : `${Math.round(balPt.enjoyment0to100)}/100`}${cva !== null ? ` · SCA ${cva.toFixed(1)}` : ''}
          </span>
        </div>
        <p class="bt-lab-inspect-strip__telemetry bt-tnum">${escapeHtml(telemetryLine)}</p>
        <div class="bt-lab-inspect-actions">
          <button type="button" class="bt-btn bt-btn--compact bt-btn--terracotta" data-lab-edit-tasting="${escapeHtml(balPt.tastingId)}">
            <span>Edit Cup / Add TDS</span>
          </button>
          <button type="button" class="bt-btn bt-btn--compact bt-btn--clay" data-lab-filter-to-coffee="${escapeHtml(balPt.coffeeId)}">
            <span>Filter Lab</span>
          </button>
          <button type="button" class="bt-btn bt-btn--compact bt-btn--mist" data-lab-brew-tasting="${escapeHtml(balPt.tastingId)}" data-lab-brew-coffee="${escapeHtml(balPt.coffeeId)}">
            <span>Brew Again &rarr;</span>
          </button>
        </div>
      `;
    } else {
      inspectStripEl.innerHTML = `
        <p class="bt-lab-inspect-strip__empty">Tap any ${is3D ? '3D coffee pillar' : 'plotted brew point'} to see the exact coffee, Try #N, score, and measured TDS%, or switch overlapping cups cleanly without resetting zoom.</p>
      `;
    }
  };

  const renderScopeInstrument = (vm: UiViewModel, analytics: WorkspaceTasteAnalytics): void => {
    const { balanceAndControl } = analytics;
    const is3D = scopeMode === '3d';
    const isBalance = scopeMode === 'balance';

    root.querySelectorAll<HTMLElement>('[data-lab-scope-mode]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.labScopeMode === scopeMode ? 'true' : 'false');
    });

    scopeTitleEl.textContent = is3D
      ? '3D TDS Zones × Enjoyment'
      : isBalance
        ? '2D Taste Balance Map'
        : '2D SCA Extraction Control Chart';
    scopeGuideEl.textContent = is3D
      ? 'Pillar height = how much you loved the cup. The glowing green mesa marks the 18–22% Extraction × 1.15–1.45% TDS sweet spot. Drag to orbit, zoom in, and tap overlapping pillars to fan them out.'
      : isBalance
        ? 'Left = Sour (under-extracted), Right = Bitter (over-extracted), Top = Heavy body, Bottom = Tea-like. Overlapping cups automatically fan into a ring so every cup stays reachable.'
        : 'Horizontal = Extraction Yield (EY%), Vertical = Strength (TDS%). Solid diamonds (◆) are real DiFluid R2 readings; open rings are modeled physics. Zoom & drag without losing your selected cup.';

    const availableIds = isBalance
      ? balanceAndControl.balancePoints.map((p) => p.tastingId)
      : balanceAndControl.controlPoints.map((p) => p.tastingId);

    if (selectedTastingId && !availableIds.includes(selectedTastingId)) {
      selectedTastingId = null;
      selectedClusterIds = [];
    }
    if (!selectedTastingId && availableIds.length > 0) {
      const goldPt = balanceAndControl.balancePoints.find((p) => p.locked);
      selectedTastingId = goldPt?.tastingId ?? availableIds[availableIds.length - 1] ?? null;
      if (selectedTastingId) {
        const isEsp =
          balanceAndControl.controlPoints.length > 0 &&
          balanceAndControl.controlPoints.every((p) => p.methodId === 'espresso');
        const cmap = isBalance
          ? clusterBalancePoints(balanceAndControl.balancePoints)
          : clusterControlPoints(balanceAndControl.controlPoints, isEsp);
        selectedClusterIds = cmap.get(selectedTastingId) ?? [selectedTastingId];
      }
    }

    host3DEl.classList.toggle('kp-hidden', !is3D);
    scopeSvgHost.classList.toggle('kp-hidden', is3D);

    if (is3D) {
      syncObservatory3DData(vm, analytics);
    } else {
      scopeSvgHost.innerHTML = isBalance
        ? renderTasteBalanceScatterSvg({
            points: balanceAndControl.balancePoints,
            centroid: balanceAndControl.sweetSpotCentroid,
            selectedTastingId,
            zoom: svgZoom,
            panX: svgPanX,
            panY: svgPanY,
          })
        : renderExtractionControlChartSvg({
            points: balanceAndControl.controlPoints,
            selectedTastingId,
            zoom: svgZoom,
            panX: svgPanX,
            panY: svgPanY,
          });
    }

    syncZoomToolbarUi();
    renderScopeInspectorAndStats(vm, analytics);
  };

  const renderElevationInstrument = (vm: UiViewModel): void => {
    const strata = buildElevationMountainStats(vm.coffees, vm.tastings);
    const activeBandId = activeDrillDown?.kind === 'elevation' ? activeDrillDown.key : null;
    // BT-215: Rank winning altitude band strictly among tasted bands by Bayesian-weighted avgStars
    const tastedBands = strata.filter((s) => s.tastingCount > 0 && s.avgStars !== null);
    const elevBayes = (s: (typeof strata)[number]): number =>
      s.avgStars !== null
        ? (s.tastingCount * s.avgStars + 1.5 * 3.6) / (s.tastingCount + 1.5)
        : 0;
    const topBand =
      tastedBands.length > 0
        ? [...tastedBands].sort((a, b) => elevBayes(b) - elevBayes(a) || b.tastingCount - a.tastingCount)[0]
        : [...strata]
            .filter((s) => s.coffeeCount > 0)
            .sort((a, b) => b.coffeeCount - a.coffeeCount)[0];

    elevBadgeEl.textContent = topBand
      ? `Top: ${topBand.band.rangeLabel} · ${topBand.band.label}${topBand.avgStars !== null ? ` · ★ ${topBand.avgStars.toFixed(1)}` : ''}`
      : 'Add elevation on Coffee Entry';

    elevSvgHost.innerHTML = renderElevationMountainSvg({
      strata,
      activeBandId,
      topBandId: topBand?.band.id ?? null,
    });

    // Show top-to-bottom (highest altitude peak first -> valley floor) matching mountain visual order!
    elevCardsHost.innerHTML = [...strata]
      .reverse()
      .map((st) => {
        const isSel = activeBandId === st.band.id;
        const isTop = topBand?.band.id === st.band.id;
        const flavorsStr =
          st.topFlavors.length > 0 ? st.topFlavors.join(' · ') : st.band.typicalFlavorHint;
        const statsBits = [
          `${st.coffeeCount} ${st.coffeeCount === 1 ? 'coffee' : 'coffees'}`,
          st.avgStars !== null ? `★ ${st.avgStars.toFixed(1)}` : '',
          st.avgMeasuredTds !== null ? `${st.avgMeasuredTds.toFixed(2)}% TDS` : '',
        ]
          .filter(Boolean)
          .join(' · ');
        const cleanRangeAria = st.band.rangeLabel
          .replace(/^<\s*/, 'Under ')
          .replace(/–/g, ' to ')
          .replace(/\+$/, ' and above');

        return `
          <button type="button" class="bt-elev-band-btn ${isSel ? 'is-selected' : ''} ${isTop ? 'is-top-winner' : ''} ${st.coffeeCount === 0 ? 'is-empty' : ''}" data-lab-drill="elevation" data-lab-drill-key="${escapeHtml(st.band.id)}" data-lab-drill-label="${escapeHtml(st.band.label)} (${escapeHtml(st.band.rangeLabel)})" aria-label="${escapeHtml(`${cleanRangeAria} ${st.band.label}: ${statsBits}`)}" aria-expanded="${isSel ? 'true' : 'false'}">
            <div class="bt-elev-band-btn__top bt-tnum">
              <strong>${escapeHtml(st.band.rangeLabel)} &middot; ${escapeHtml(st.band.label)}</strong>
              <span>${escapeHtml(statsBits)} &rarr;</span>
            </div>
            <span class="bt-elev-band-btn__flavors">${escapeHtml(flavorsStr)}</span>
          </button>
        `;
      })
      .join('');
  };

  const renderDrillDownDrawer = (
    vm: UiViewModel,
    analytics: WorkspaceTasteAnalytics,
    scrollIntoView = false,
  ): void => {
    if (!activeDrillDown) {
      drillDownEl.classList.add('kp-hidden');
      drillDownEl.innerHTML = '';
      return;
    }

    const { kind, key, label } = activeDrillDown;
    const keyLow = key.trim().toLowerCase();

    const bagById = new Map<string, CoffeeBag>();
    for (const c of vm.coffees) {
      bagById.set(c.id, c);
      bagById.set(c.coffeeId, c);
      for (const leg of c.legacyCoffeeIds ?? []) bagById.set(leg, c);
    }

    const matchedBags = new Map<string, CoffeeBag>();
    const matchedTastings: TastingRecord[] = [];

    const addBag = (b: CoffeeBag | null | undefined): void => {
      if (b) matchedBags.set(b.id, b);
    };
    const addTasting = (t: TastingRecord): void => {
      if (!matchedTastings.some((x) => x.id === t.id)) {
        matchedTastings.push(t);
      }
      addBag(bagById.get(t.coffeeId));
    };

    const noteMatchesFamily = (note: string, famId: string): boolean => {
      const words = FLAVOR_FAMILY_MATCH_WORDS[famId] ?? [famId];
      const low = note.toLowerCase();
      return words.some((w) => low.includes(w));
    };

    if (kind === 'origin') {
      for (const b of vm.coffees) {
        if (resolveBagOriginClean(b).toLowerCase() === keyLow) addBag(b);
      }
      for (const t of vm.tastings) {
        const b = bagById.get(t.coffeeId);
        const orig = (resolveBagOriginClean(b) || canonicalizeOriginCountry(t.coffee.origin || '')).toLowerCase();
        if (orig === keyLow) addTasting(t);
      }
    } else if (kind === 'region') {
      for (const b of vm.coffees) {
        const reg = resolveBagRegionClean(b).toLowerCase();
        const combined = buildCountryRegionLabel(b).toLowerCase();
        if (reg === keyLow || combined === keyLow) addBag(b);
      }
      for (const t of vm.tastings) {
        const b = bagById.get(t.coffeeId);
        const reg = (resolveBagRegionClean(b) || t.coffee.region || '').trim().toLowerCase();
        const combined = buildCountryRegionLabel(b, t.coffee.origin, t.coffee.region).toLowerCase();
        if (reg === keyLow || combined === keyLow) addTasting(t);
      }
    } else if (kind === 'elevation') {
      for (const b of vm.coffees) {
        const band = classifyElevationBand(parseElevationMeters(b));
        if (band?.id === key) addBag(b);
      }
      for (const t of vm.tastings) {
        const b = bagById.get(t.coffeeId);
        const elev = parseElevationMeters(b) ?? (typeof t.coffee.elevationM === 'number' ? t.coffee.elevationM : null);
        if (classifyElevationBand(elev)?.id === key) addTasting(t);
      }
    } else if (kind === 'process') {
      for (const b of vm.coffees) {
        if ((b.process ?? '').toLowerCase() === keyLow || (formatProcessLabel(b.process) ?? '').toLowerCase() === keyLow) {
          addBag(b);
        }
      }
      for (const t of vm.tastings) {
        const b = bagById.get(t.coffeeId);
        const p = (b?.process || t.coffee.process || '').toLowerCase();
        if (p === keyLow || (formatProcessLabel(p as ProcessMethod) ?? '').toLowerCase() === keyLow) {
          addTasting(t);
        }
      }
    } else if (kind === 'roast') {
      for (const b of vm.coffees) {
        if ((b.roastLevel ?? '').toLowerCase() === keyLow || (formatRoastLabel(b.roastLevel) ?? '').toLowerCase() === keyLow) {
          addBag(b);
        }
      }
      for (const t of vm.tastings) {
        const b = bagById.get(t.coffeeId);
        const r = (b?.roastLevel || t.coffee.roastLevel || '').toLowerCase();
        if (r === keyLow || (formatRoastLabel(r as RoastLevel) ?? '').toLowerCase() === keyLow) {
          addTasting(t);
        }
      }
    } else if (kind === 'brewer') {
      for (const t of vm.tastings) {
        const mId = (t.brew.methodId || '').toLowerCase();
        const mLbl = formatMethodLabel(t.brew.methodId, vm).toLowerCase();
        if (mId === keyLow || mLbl === keyLow) addTasting(t);
      }
    } else if (kind === 'flavor_family') {
      for (const b of vm.coffees) {
        const notes = normalizeBagNotes(b.bagNotes, b.bagNotesRaw, 8);
        if (notes.some((n) => noteMatchesFamily(n, keyLow))) addBag(b);
      }
      for (const t of vm.tastings) {
        const fl = getTastingFlavors(t);
        if (fl.some((n) => noteMatchesFamily(n, keyLow))) addTasting(t);
      }
    } else if (kind === 'flavor_note') {
      for (const b of vm.coffees) {
        const notes = normalizeBagNotes(b.bagNotes, b.bagNotesRaw, 8);
        if (notes.some((n) => n.toLowerCase().includes(keyLow))) addBag(b);
      }
      for (const t of vm.tastings) {
        const fl = getTastingFlavors(t);
        if (fl.some((n) => n.toLowerCase().includes(keyLow))) addTasting(t);
      }
    } else if (kind === 'roast_age') {
      const bucket = analytics.progression.roastAgeCurve.find((b) => b.bucketId === key);
      const idList = new Set<string>(bucket?.tastingIds ?? []);
      for (const t of vm.tastings) {
        if (idList.has(t.id)) {
          addTasting(t);
          continue;
        }
        if (bucket && typeof t.coffee.daysSinceRoast === 'number') {
          const d = t.coffee.daysSinceRoast;
          if (d >= bucket.minDays && (bucket.maxDays === null || d <= bucket.maxDays)) {
            addTasting(t);
          }
        }
      }
    } else if (kind === 'coffee') {
      const b = bagById.get(key);
      if (b) addBag(b);
      for (const t of vm.tastings) {
        if (t.coffeeId === key || (b && (t.coffeeId === b.coffeeId || (b.legacyCoffeeIds ?? []).includes(t.coffeeId)))) {
          addTasting(t);
        }
      }
    }

    // Ensure every matched bag's tastings are counted when drilling by bag-level dimension
    if (kind === 'origin' || kind === 'region' || kind === 'elevation' || kind === 'process' || kind === 'roast' || kind === 'coffee') {
      for (const b of matchedBags.values()) {
        const idSet = new Set<string>([b.id, b.coffeeId, ...(b.legacyCoffeeIds ?? [])]);
        for (const t of vm.tastings) {
          if (idSet.has(t.coffeeId)) addTasting(t);
        }
      }
    }

    const bagsList = [...matchedBags.values()];
    const starVals = matchedTastings.map(getTastingStarRating).filter((s) => s > 0);
    const avgStars = starVals.length > 0 ? starVals.reduce((a, b) => a + b, 0) / starVals.length : null;
    const tdsVals = matchedTastings.map(getTastingMeasuredTdsPct).filter((v): v is number => v !== null);
    const avgTds = tdsVals.length > 0 ? tdsVals.reduce((a, b) => a + b, 0) / tdsVals.length : null;

    const summaryStats = [
      `${bagsList.length} ${bagsList.length === 1 ? 'Saved Coffee' : 'Saved Coffees'}`,
      `${matchedTastings.length} ${matchedTastings.length === 1 ? 'Tasting' : 'Tastings'}`,
      avgStars !== null ? `Avg ★ ${avgStars.toFixed(1)}` : '',
      avgTds !== null ? `Avg TDS ${avgTds.toFixed(2)}%` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    const canFilterAllCharts =
      kind === 'origin' || kind === 'process' || kind === 'brewer' || kind === 'coffee';

    const cardsHtml =
      bagsList.length === 0 && matchedTastings.length === 0
        ? `<p class="kp-hint">No saved coffees or tastings logged in ${escapeHtml(label)} yet. Add elevation, region, or origin details when saving bags to populate this showcase.</p>`
        : bagsList
            .map((bag) => {
              const summary = summarizeBagReviews(bag, vm.coffees, vm.tastings);
              const bagTastings = matchedTastings.filter(
                (t) =>
                  t.coffeeId === bag.id ||
                  t.coffeeId === bag.coffeeId ||
                  (bag.legacyCoffeeIds ?? []).includes(t.coffeeId),
              );
              const bestTasting =
                [...bagTastings].sort(
                  (a, b) => getTastingUnifiedScore0to100(b) - getTastingUnifiedScore0to100(a),
                )[0] ?? summary.tastings[summary.tastings.length - 1] ?? null;

              const terroir = [
                summary.originClean,
                summary.regionClean,
                summary.elevationM ? `${summary.elevationM.toLocaleString()}m` : '',
                bag.process && bag.process !== 'unknown' ? formatProcessLabel(bag.process) : '',
                bag.roastLevel && bag.roastLevel !== 'unknown' ? formatRoastLabel(bag.roastLevel) : '',
              ]
                .filter(Boolean)
                .join(' · ');

              const flavors = bestTasting
                ? getTastingFlavors(bestTasting)
                : normalizeBagNotes(bag.bagNotes, bag.bagNotesRaw, 5);
              const tds = bestTasting ? getTastingMeasuredTdsPct(bestTasting) : summary.latestMeasuredTdsPct;
              const ey = bestTasting ? getTastingEffectiveEyPct(bestTasting) : summary.latestMeasuredEyPct;
              const zone =
                tds !== null && ey !== null
                  ? describeTdsEyZone(tds, ey, bestTasting?.brew.methodId === 'espresso')
                  : '';
              const brewSpecs = bestTasting
                ? [
                    formatMethodLabel(bestTasting.brew.methodId, vm),
                    bestTasting.brew.grindSetting || (bestTasting.brew.grindTargetUm ? `${Math.round(bestTasting.brew.grindTargetUm)} µm` : ''),
                    typeof bestTasting.brew.tempF === 'number'
                      ? formatTemp(bestTasting.brew.tempF, bestTasting.brew.tempC ?? ((bestTasting.brew.tempF - 32) * 5) / 9, vm.tempUnit)
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : '';

              return `
                <article class="bt-drill-card" data-drill-bag-id="${escapeHtml(bag.id)}">
                  <div class="bt-drill-card__head">
                    <div class="bt-drill-card__titles">
                      <span class="bt-drill-card__roaster">${escapeHtml(bag.roaster || 'Specialty Roaster')}</span>
                      <h4>${escapeHtml(bag.name || 'Untitled Coffee')}</h4>
                      ${terroir ? `<span class="bt-drill-card__terroir bt-tnum">${escapeHtml(terroir)}</span>` : ''}
                    </div>
                    <div class="bt-drill-card__scores bt-tnum">
                      ${summary.bestStars > 0 ? `<span class="bt-rev-badge bt-rev-badge--star">${renderUiIcon('starFilled', { size: 12 })} ${summary.bestStars.toFixed(1)}</span>` : ''}
                      ${summary.bestCva !== null ? `<span class="bt-rev-badge bt-rev-badge--sca">SCA ${summary.bestCva.toFixed(1)}</span>` : ''}
                      ${summary.hasGold ? '<span class="bt-rev-badge bt-rev-badge--gold">GOLD</span>' : ''}
                    </div>
                  </div>
                  ${
                    tds !== null
                      ? `<div class="bt-drill-card__tds bt-tnum">&#9670; ${tds.toFixed(2)}% TDS${ey !== null ? ` &middot; ${ey.toFixed(1)}% EY` : ''}${zone ? ` &middot; ${escapeHtml(zone)}` : ''}</div>`
                      : ''
                  }
                  ${brewSpecs ? `<div class="bt-drill-card__specs bt-tnum">${escapeHtml(brewSpecs)} &middot; ${bagTastings.length || summary.tastingCount} ${(bagTastings.length || summary.tastingCount) === 1 ? 'cup' : 'cups'}</div>` : ''}
                  ${flavors.length > 0 ? `<div class="bt-drill-card__flavors">Flavors: ${escapeHtml(flavors.join(' · '))}</div>` : ''}
                  <div class="bt-drill-card__actions">
                    ${
                      bestTasting
                        ? `<button type="button" class="bt-btn bt-btn--compact bt-btn--clay" data-lab-edit-tasting="${escapeHtml(bestTasting.id)}">Edit Cup / Add TDS</button>
                           <button type="button" class="bt-btn bt-btn--compact bt-btn--forest" data-lab-focus-3d="${escapeHtml(bestTasting.id)}">Inspect on 3D Map</button>`
                        : ''
                    }
                    <button type="button" class="bt-btn bt-btn--compact bt-btn--terracotta" data-lab-brew-coffee="${escapeHtml(bag.id)}">Brew This Coffee &rarr;</button>
                  </div>
                </article>
              `;
            })
            .join('');

    drillDownEl.classList.remove('kp-hidden');
    drillDownEl.innerHTML = `
      <div class="bt-lab-drilldown__head">
        <div>
          <span class="bt-lab-kicker bt-lab-kicker--ink">LIVE COFFEE DRILL-DOWN</span>
          <h3>${escapeHtml(label)}</h3>
          <p class="bt-lab-drilldown__stats bt-tnum">${escapeHtml(summaryStats)}</p>
        </div>
        <div class="bt-lab-drilldown__head-actions">
          ${
            canFilterAllCharts
              ? `<button type="button" class="bt-btn bt-btn--compact bt-btn--forest" data-lab-drill-apply-filter="1">Filter All Charts to ${escapeHtml(label)}</button>`
              : ''
          }
          <button type="button" class="bt-btn bt-btn--compact bt-btn--mist" data-lab-drill-close="1">Close</button>
        </div>
      </div>
      <div class="bt-lab-drilldown__grid">${cardsHtml}</div>
      <div class="bt-lab-drilldown__foot">
        <button type="button" class="bt-btn bt-btn--forest" style="width:100%;" data-lab-drill-close="1">
          <span>Close Drill-Down</span>
        </button>
      </div>
    `;

    if (scrollIntoView) {
      drillDownEl.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const renderRadarInstrument = (vm: UiViewModel, analytics: WorkspaceTasteAnalytics): void => {
    const { sensory } = analytics;
    const hasTastings = analytics.filteredTastingCount > 0;
    const overlay = sensory.currentBagOverlay;

    root.querySelectorAll<HTMLElement>('[data-lab-radar-mode]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.labRadarMode === radarMode ? 'true' : 'false');
    });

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

    // BT-209: Never duplicate "Bag · Bag" when roaster matches or is already inside coffeeName
    const roasterTrim = (overlay?.roaster ?? '').trim();
    const nameTrim = (overlay?.coffeeName ?? '').trim();
    const showRoasterSuffix =
      Boolean(roasterTrim) &&
      roasterTrim.toLowerCase() !== nameTrim.toLowerCase() &&
      !nameTrim.toLowerCase().includes(roasterTrim.toLowerCase());
    affinityBagEl.textContent = overlay
      ? showRoasterSuffix
        ? `${nameTrim} · ${roasterTrim}`
        : nameTrim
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

  const renderProgressionAndPassport = (
    vm: UiViewModel,
    analytics: WorkspaceTasteAnalytics,
  ): void => {
    const { progression } = analytics;

    // Roast-Age Peak Curve (BT-209 & BT-217: Crown actual highest populated 0-45d bucket + honest preliminary sample note!)
    const freshPopulatedBuckets = progression.roastAgeCurve.filter(
      (b) => b.bucketId !== '46_plus' && b.sampleCount > 0 && b.meanEnjoyment0to100 !== null,
    );
    const totalDatedCups = progression.roastAgeCurve.reduce((sum, b) => sum + b.sampleCount, 0);
    const bestFreshBucket =
      [...freshPopulatedBuckets].sort(
        (a, b) =>
          (b.meanEnjoyment0to100 ?? 0) - (a.meanEnjoyment0to100 ?? 0) ||
          b.sampleCount - a.sampleCount,
      )[0] ?? null;
    const isOldRestOnly = !bestFreshBucket && totalDatedCups > 0;
    const isPreliminaryPeak =
      Boolean(bestFreshBucket) && (bestFreshBucket!.sampleCount < 5 || totalDatedCups < 10);

    peakBadgeEl.textContent =
      totalDatedCups === 0
        ? 'Add roast dates'
        : isOldRestOnly
          ? 'Most brews at 45d+ (rested / freezer)'
          : `Peak ${bestFreshBucket!.label} · ${Math.round(bestFreshBucket!.meanEnjoyment0to100 ?? 0)} pts`;
    roastSvgHost.innerHTML = renderRoastAgeCurveSvg({
      buckets: progression.roastAgeCurve,
      peakBucketId: bestFreshBucket?.bucketId ?? null,
    });
    roastFootEl.textContent =
      totalDatedCups === 0
        ? 'Include a roast date when adding a bag so BeanTelligence maps how CO2 degassing affects cup sweetness.'
        : isOldRestOnly
          ? 'Most of your dated brews were logged 45+ days post-roast (rested or thawed from freezer). Tap any column to inspect those coffees.'
          : isPreliminaryPeak
            ? `Empirical sweet spot across your dated brews (preliminary · ${totalDatedCups} dated ${totalDatedCups === 1 ? 'cup' : 'cups'}). Tap any dot above to see which bags shone in that rest window.`
            : `Empirical sweet spot across your dated brews (${progression.empiricalPeakWindow?.confidence ?? 'moderate'} confidence · ${totalDatedCups} dated cups). Tap any dot above to see which bags shone in that rest window.`;

    // Dial-In Convergence Sparklines (BT-217: Human star delta `4.5★ → 3.0★ (-1.5★)` + matched end-dot color!)
    if (progression.dialInSeries.length === 0) {
      sparkListEl.innerHTML =
        '<p class="kp-hint">Cup multiple attempts of a coffee to watch score climb and grind convergence from Try #1 to Gold.</p>';
    } else {
      const tastingLookup = new Map<string, TastingRecord>();
      for (const t of vm.tastings) tastingLookup.set(t.id, t);

      sparkListEl.innerHTML = progression.dialInSeries
        .slice(0, 5)
        .map((s) => {
          const sliceAttempts = s.attempts.slice(-8);
          const attemptStarVals = sliceAttempts.map((a) => {
            const rawT = tastingLookup.get(a.tastingId);
            return rawT ? getTastingStarRating(rawT) : 0;
          });
          const normScores = sliceAttempts.map((a, i) => {
            const st = attemptStarVals[i] ?? 0;
            return st > 0 ? st * 20 : a.enjoyment0to100;
          });
          const firstStar = attemptStarVals[0] ?? 0;
          const lastStar = attemptStarVals[attemptStarVals.length - 1] ?? 0;
          const rawDelta = (s as { scoreDeltaFirstToLast?: number }).scoreDeltaFirstToLast;
          const deltaLastMinusFirst =
            normScores.length >= 2
              ? Number((normScores[normScores.length - 1] - normScores[0]).toFixed(1))
              : typeof rawDelta === 'number' && Number.isFinite(rawDelta)
                ? rawDelta
                : 0;

          let deltaTxt = '';
          if (s.attemptCount >= 2 && firstStar > 0 && lastStar > 0) {
            const starDelta = Number((lastStar - firstStar).toFixed(1));
            const suffix =
              Math.abs(starDelta) < 0.05
                ? '(Steady)'
                : `(${starDelta > 0 ? '+' : ''}${starDelta.toFixed(1)}★)`;
            deltaTxt = `${firstStar.toFixed(1)}★ → ${lastStar.toFixed(1)}★ ${suffix}`;
          } else if (s.attemptCount >= 2) {
            const fSc = normScores[0] ?? 0;
            const lSc = normScores[normScores.length - 1] ?? 0;
            const suffix =
              Math.abs(deltaLastMinusFirst) < 0.2
                ? '(Steady)'
                : `(${deltaLastMinusFirst > 0 ? '+' : ''}${deltaLastMinusFirst.toFixed(1)} SCA)`;
            deltaTxt = `SCA ${fSc.toFixed(1)} → ${lSc.toFixed(1)} ${suffix}`;
          } else if (firstStar > 0) {
            deltaTxt = `${firstStar.toFixed(1)}★`;
          } else {
            deltaTxt = `SCA ${(normScores[0] ?? s.attempts[0]?.enjoyment0to100 ?? 0).toFixed(1)}`;
          }

          const grindTxt =
            s.grindConvergenceSpanUm !== null && s.grindConvergenceSpanUm > 0
              ? ` · ${s.grindConvergenceSpanUm} µm span`
              : '';
          const isExp = activeDrillDown?.kind === 'coffee' && activeDrillDown.key === s.coffeeId;
          return `
            <button type="button" class="bt-lab-spark-row bt-lab-spark-row--btn ${isExp ? 'is-selected' : ''}" data-lab-drill="coffee" data-lab-drill-key="${escapeHtml(s.coffeeId)}" data-lab-drill-label="${escapeHtml(s.coffeeName)}" aria-expanded="${isExp ? 'true' : 'false'}">
              <div class="bt-lab-spark-row__copy">
                <strong>${escapeHtml(s.coffeeName)}</strong>
                <span class="kp-hint bt-tnum">${escapeHtml(s.roaster || 'Single Bag')} · ${s.attemptCount} ${s.attemptCount === 1 ? 'try' : 'tries'} · ${deltaTxt}${escapeHtml(grindTxt)}</span>
              </div>
              <div class="bt-lab-spark-row__chart">
                ${renderDialInMiniSparklineSvg(s, normScores, deltaLastMinusFirst)}
                ${s.locked ? '<span class="bt-lab-gold-mark" aria-label="Gold locked">&#9733; Gold</span>' : ''}
              </div>
            </button>
          `;
        })
        .join('');
    }

    // Interactive 5-Tab Win-Rate Leaderboards
    root.querySelectorAll<HTMLElement>('[data-lab-lb-tab]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.labLbTab === leaderboardTab ? 'true' : 'false');
    });

    let rawRows: readonly CategoryWinRateEntry[] = [];
    let drillKind: DrillKind = 'origin';
    if (leaderboardTab === 'origins') {
      rawRows = progression.originLeaderboard;
      drillKind = 'origin';
    } else if (leaderboardTab === 'regions') {
      // BT-207: Always format Regions with Country · Sub-Region clarity!
      rawRows = buildFallbackLeaderboard(vm.coffees, vm.tastings, 'regions');
      drillKind = 'region';
    } else if (leaderboardTab === 'processes') {
      rawRows = progression.processLeaderboard;
      drillKind = 'process';
    } else if (leaderboardTab === 'roasts') {
      rawRows =
        progression.roastLevelLeaderboard && progression.roastLevelLeaderboard.length > 0
          ? progression.roastLevelLeaderboard
          : buildFallbackLeaderboard(vm.coffees, vm.tastings, 'roasts');
      drillKind = 'roast';
    } else {
      // BT-209: Exclude 'cupping' (SCA Cupping bowl protocol) from daily Brewers winner rankings
      rawRows = progression.brewerLeaderboard.filter(
        (r) =>
          r.key.toLowerCase() !== 'cupping' &&
          !/cupping/i.test(r.label),
      );
      drillKind = 'brewer';
    }

    const namedRows = rawRows.filter((r) => r.label.trim().toLowerCase() !== 'unknown');
    const unsortRows =
      namedRows.length > 0
        ? namedRows
        : rawRows.map((r) =>
            r.label.trim().toLowerCase() === 'unknown'
              ? { ...r, label: 'Unspecified' }
              : r,
          );
    // BT-217: Rank leaderboard rows by Bayesian-weighted stars `(n * meanStars + 2.5 * 3.6) / (n + 2.5)`
    // so Ethiopia (8 cups · ★ 3.9) cleanly outranks 1-cup Tanzania (★ 4.0)
    const rowBayesStars = (r: CategoryWinRateEntry): number => {
      const n = Math.max(0, r.brewCount);
      const st =
        typeof r.meanStars === 'number' && r.meanStars > 0
          ? r.meanStars
          : r.rawMean0to100 > 0
            ? r.rawMean0to100 / 20
            : r.bayesianScore0to100 > 0
              ? r.bayesianScore0to100 / 20
              : 0;
      if (n === 0 || st <= 0) return 0;
      return (n * st + 2.5 * 3.6) / (n + 2.5);
    };
    const rows = [...unsortRows].sort(
      (a, b) => rowBayesStars(b) - rowBayesStars(a) || b.brewCount - a.brewCount || a.label.localeCompare(b.label),
    );

    if (rows.length === 0) {
      lbListEl.innerHTML =
        '<p class="kp-hint">Log tastings across different origins, regions, processes, roasts, or brewers to unlock interactive rankings.</p>';
    } else {
      lbListEl.innerHTML = rows
        .slice(0, 30)
        .map((entry, idx) => {
          // BT-217: Scale bar fill across [2.3★ .. 5.0★] for crisp visual hierarchy between #1 and #6
          const starsVal =
            typeof entry.meanStars === 'number' && entry.meanStars > 0
              ? entry.meanStars
              : entry.bayesianScore0to100 > 0
                ? entry.bayesianScore0to100 / 20
                : 3.0;
          const fillW = Math.max(14, Math.min(100, ((starsVal - 2.3) / 2.7) * 100));
          const drillKey =
            drillKind === 'origin' || drillKind === 'region' ? entry.label : entry.key;
          const displayLabel =
            drillKind === 'brewer' ? formatMethodLabel(entry.key || entry.label, vm) : entry.label;
          const isExp =
            activeDrillDown?.kind === drillKind &&
            activeDrillDown.key.toLowerCase() === drillKey.toLowerCase();
          const metaParts: string[] = [];
          if (typeof entry.bagCount === 'number' && entry.bagCount > 0) {
            metaParts.push(`${entry.bagCount} ${entry.bagCount === 1 ? 'coffee' : 'coffees'}`);
          }
          if (entry.brewCount > 0) {
            metaParts.push(`${entry.brewCount} ${entry.brewCount === 1 ? 'cup' : 'cups'}`);
          }
          if (typeof entry.meanStars === 'number' && entry.meanStars > 0) {
            metaParts.push(`★ ${entry.meanStars.toFixed(1)}`);
          } else if (entry.bayesianScore0to100 > 0) {
            metaParts.push(`${entry.bayesianScore0to100.toFixed(1)} pts`);
          }
          if (typeof entry.meanMeasuredTdsPct === 'number' && entry.meanMeasuredTdsPct > 0) {
            metaParts.push(`${entry.meanMeasuredTdsPct.toFixed(2)}% TDS`);
          }
          return `
            <button type="button" class="bt-lab-lb-row bt-lab-lb-row--btn ${isExp ? 'is-selected' : ''}" data-lab-drill="${drillKind}" data-lab-drill-key="${escapeHtml(drillKey)}" data-lab-drill-label="${escapeHtml(displayLabel)}" aria-expanded="${isExp ? 'true' : 'false'}">
              <div class="bt-lab-lb-row__head">
                <span class="bt-lab-lb-row__name bt-tnum"><em>#${idx + 1}</em> ${escapeHtml(displayLabel)}</span>
                <span class="bt-lab-lb-row__score bt-tnum"><strong>${escapeHtml(metaParts.join(' · '))}</strong> <span class="bt-lab-drill-arrow" aria-hidden="true">&rarr;</span></span>
              </div>
              <div class="bt-lab-lb-track" aria-hidden="true">
                <span class="bt-lab-lb-fill ${idx === 0 ? 'is-top' : ''}" style="width:${fillW.toFixed(1)}%;"></span>
              </div>
            </button>
          `;
        })
        .join('');
    }

    // Café Passport Visual Analytics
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

    // Cross-screen deep link: inspect a specific tasting on 3D TDS Map
    try {
      const targetInspect = sessionStorage.getItem(INSPECT_LAB_TASTING_SESSION_KEY);
      if (targetInspect) {
        sessionStorage.removeItem(INSPECT_LAB_TASTING_SESSION_KEY);
        activeSubArea = 'charts';
        scopeMode = '3d';
        selectedTastingId = targetInspect;
        selectedClusterIds = [targetInspect];
        syncSubAreaUi();
      }
      if (sessionStorage.getItem('bt_lab_target_tool') === 'comparator') {
        sessionStorage.removeItem('bt_lab_target_tool');
        activeSubArea = 'tools';
        syncSubAreaUi();
        toolsPanel.element.querySelector<HTMLElement>('[data-tool-tab="comparator"]')?.click();
      }
    } catch {
      // ignore storage errors
    }

    syncFilterDropdowns(vm, effectiveFilter);

    const goldCount = analytics.balanceAndControl.balancePoints.filter((p) => p.locked).length;
    const tLabel = analytics.filteredTastingCount === 1 ? 'Tasting' : 'Tastings';
    const cLabel = analytics.filteredBagCount === 1 ? 'Coffee' : 'Coffees';
    latestChartsTally = `${analytics.filteredTastingCount} ${tLabel} · ${analytics.filteredBagCount} ${cLabel}${goldCount > 0 ? ` · ${goldCount} Gold` : ''}`;
    if (activeSubArea === 'charts') {
      tallyEl.textContent = latestChartsTally;
    }

    // Plain-English Coffee DNA Hero
    const topOrigin = analytics.progression.originLeaderboard.find(
      (r) => r.label.trim() && r.label.trim().toLowerCase() !== 'unknown',
    );
    const topProc = analytics.progression.processLeaderboard.find(
      (r) => r.label.trim() && r.label.trim().toLowerCase() !== 'unknown',
    );
    // BT-209: Exclude SCA Cupping protocol from Best-Scoring Brewer
    const topBrewer = analytics.progression.brewerLeaderboard.find(
      (r) =>
        r.label.trim() &&
        r.label.trim().toLowerCase() !== 'unknown' &&
        r.key.toLowerCase() !== 'cupping' &&
        !/cupping/i.test(r.label),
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

    const bagRows = vm.coffees
      .map((bag) => summarizeBagReviews(bag, vm.coffees, vm.tastings))
      .sort(
        (a, b) =>
          Number(b.hasGold) - Number(a.hasGold) ||
          b.bestScore0to100 - a.bestScore0to100 ||
          b.bestStars - a.bestStars,
      )
      .slice(0, 4);

    const scoreboardHtml =
      bagRows.length > 0
        ? `
          <div class="bt-lab-dna-scoreboard">
            <span class="bt-lab-dna-scoreboard__k">Top-Rated Bags &amp; Gold Winners (Tap to Inspect)</span>
            <div class="bt-lab-dna-scoreboard__rows bt-tnum">
              ${bagRows
                .map((b) => {
                  // BT-217: Match #/shelf costPerCupLabel to the exact penny first!
                  const shelfMatch = vm.shelfBags?.find(
                    (sb) => sb.bag.id === b.bag.id || sb.bag.coffeeId === b.bag.coffeeId,
                  );
                  const weightG =
                    typeof b.bag.bagWeightG === 'number' && Number.isFinite(b.bag.bagWeightG) && b.bag.bagWeightG >= 18
                      ? b.bag.bagWeightG
                      : 340;
                  const cupCost =
                    shelfMatch?.costPerCupLabel ||
                    (typeof b.bag.price === 'number' && Number.isFinite(b.bag.price) && b.bag.price > 0
                      ? `$${((b.bag.price * 18) / weightG).toFixed(2)}/cup`
                      : '');
                  return `
                    <button type="button" class="bt-lab-dna-score-row bt-lab-dna-score-row--btn" data-lab-drill="coffee" data-lab-drill-key="${escapeHtml(b.bag.id)}" data-lab-drill-label="${escapeHtml(b.bag.name || 'Coffee')}">
                      <span class="bt-lab-dna-score-row__bag"><strong>${escapeHtml(b.bag.name || 'Untitled Coffee')}</strong> <span class="kp-hint">&middot; ${escapeHtml(b.bag.roaster || b.originClean || 'Roaster')}</span></span>
                      <span class="bt-lab-dna-score-row__meta">
                        ${b.bestStars > 0 ? `<span class="bt-lab-dna-star">&#9733; ${b.bestStars.toFixed(1)}</span>` : '<span class="kp-hint">Unrated</span>'}
                        ${b.bestCva !== null ? `<span class="bt-lab-dna-cost">SCA ${b.bestCva.toFixed(1)}</span>` : ''}
                        ${b.latestMeasuredTdsPct !== null ? `<span class="bt-lab-dna-cost">${b.latestMeasuredTdsPct.toFixed(2)}% TDS</span>` : ''}
                        ${cupCost ? `<span class="bt-lab-dna-cost">${escapeHtml(cupCost)}</span>` : ''}
                        ${b.hasGold ? '<span class="bt-lab-gold-mark">GOLD</span>' : ''}
                      </span>
                    </button>
                  `;
                })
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

    // Spend summary strip
    const labSpendEl = root.querySelector('#bt-lab-spend-strip') as HTMLElement | null;
    if (labSpendEl) {
      const sp =
        vm.coffeeSpend ??
        (() => {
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

    // Hall of Fame (BT-217: pass vm.shelfBags so costPerCup matches #/shelf to the exact penny!)
    const labHofEl = root.querySelector('[data-lab-hof]') as HTMLElement | null;
    if (labHofEl) {
      const hof = computeJoyPerDollarHallOfFame(vm.coffees, vm.tastings, vm.shelfBags);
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

    // Empty-state banner
    if (analytics.filteredTastingCount === 0) {
      emptyBannerEl.classList.remove('kp-hidden');
      if (hasActiveFilter(effectiveFilter)) {
        emptyBeanEl.src = './art/beanjamin/think.png';
        emptyTitleEl.textContent = 'No tastings match your active filters';
        emptySubEl.textContent =
          'Clear one or more filters above to see your full 3D Observatory and flavor spectrum.';
        emptyActionBtn.dataset.labEmptyAction = 'reset';
        emptyActionBtn.innerHTML = `${renderUiIcon('reset', { size: 15 })}<span>Reset Filters</span>`;
      } else {
        emptyBeanEl.src = './art/beanjamin/wave.png';
        emptyTitleEl.textContent = 'Log your first cup to plot your personal palate';
        emptySubEl.textContent =
          analytics.filteredBagCount > 0
            ? 'Your shelf bag notes and elevations are mapped below. Cup a brew to raise pillars inside the 3D Extraction Observatory.'
            : 'Add a coffee bag and cup your first brew to explore your live 3D extraction sweet spot.';
        emptyActionBtn.dataset.labEmptyAction = 'cup';
        emptyActionBtn.innerHTML = `<span>Cup &amp; Rate a Brew</span>${renderUiIcon('chevronRight', { size: 16 })}`;
      }
    } else {
      emptyBannerEl.classList.add('kp-hidden');
    }

    renderScopeInstrument(vm, analytics);
    renderElevationInstrument(vm);

    // BT-207 & BT-214: Discriminative "Why You Love Your Top Cups" with 4 Visual Horizontal Lift Bars
    const drv = computePalateDriverComparison(vm.coffees, vm.tastings);
    const fmtDialStr = (tempF: number | null, grindUm: number | null): string => {
      const parts: string[] = [];
      if (tempF) parts.push(formatTemp(tempF, ((tempF - 32) * 5) / 9, vm.tempUnit));
      if (grindUm) parts.push(`${grindUm} µm`);
      return parts.length > 0 ? parts.join(' · ') : '--';
    };

    whyLoveEl.innerHTML = `
      <div class="bt-lab-why-love__head">
        <div>
          <span class="bt-lab-kicker bt-lab-kicker--ink">PALATE DRIVER BREAKDOWN</span>
          <h2>Why You Love Your Top Cups</h2>
        </div>
        <span class="kp-hint bt-tnum">${drv.ready ? `Top ${drv.top.cupCount} (★ ${drv.top.avgStars?.toFixed(1) ?? '--'}) vs Lowest ${drv.low.cupCount} (★ ${drv.low.avgStars?.toFixed(1) ?? '--'})` : 'Needs 2+ rated cups'}</span>
      </div>
      <p class="bt-lab-card-sub">${escapeHtml(drv.takeaway)}</p>
      ${
        drv.ready
          ? `<div class="bt-driver-bars bt-tnum">
               ${drv.rows
                 .map((row) => {
                   const topTxt = row.id === 'dial' ? fmtDialStr(drv.top.avgTempF, drv.top.avgGrindUm) : row.topValue;
                   const lowTxt = row.id === 'dial' ? fmtDialStr(drv.low.avgTempF, drv.low.avgGrindUm) : row.lowValue;
                   return `
                     <div class="bt-driver-bar-row">
                       <div class="bt-driver-bar-row__head">
                         <strong>${escapeHtml(row.label)}</strong>
                         <span class="bt-driver-delta-tag">${escapeHtml(row.deltaBadge)}</span>
                       </div>
                       <div class="bt-driver-bar-pair">
                         <div class="bt-driver-bar-lane">
                           <div class="bt-driver-bar-lane__meta">
                             <span class="bt-driver-lane-k bt-driver-lane-k--top">Top Cups</span>
                             <span class="bt-driver-lane-v">${escapeHtml(topTxt)}</span>
                           </div>
                           ${row.topBarPct > 0 ? `<div class="bt-driver-track" aria-hidden="true"><span class="bt-driver-fill bt-driver-fill--top" style="width:${row.topBarPct.toFixed(0)}%;"></span></div>` : ''}
                         </div>
                         <div class="bt-driver-bar-lane">
                           <div class="bt-driver-bar-lane__meta">
                             <span class="bt-driver-lane-k bt-driver-lane-k--low">Lowest Cups</span>
                             <span class="bt-driver-lane-v">${escapeHtml(lowTxt)}</span>
                           </div>
                           ${row.lowBarPct > 0 ? `<div class="bt-driver-track" aria-hidden="true"><span class="bt-driver-fill bt-driver-fill--low" style="width:${row.lowBarPct.toFixed(0)}%;"></span></div>` : ''}
                         </div>
                       </div>
                     </div>
                   `;
                 })
                 .join('')}
             </div>`
          : ''
      }
    `;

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
      activeDrillKey: activeDrillDown ? `${activeDrillDown.kind}:${activeDrillDown.key}` : null,
    });

    renderProgressionAndPassport(vm, analytics);
    renderDrillDownDrawer(vm, analytics, false);
  };

  const handleInteractiveSelection = (target: HTMLElement): boolean => {
    const axisNode = target.closest<HTMLElement>('[data-radar-axis]');
    if (axisNode?.dataset.radarAxis && latestVm && latestAnalytics) {
      selectedAxisId = axisNode.dataset.radarAxis;
      renderRadarInstrument(latestVm, latestAnalytics);
      return true;
    }

    const ptNode = target.closest<HTMLElement>('[data-lab-point]');
    if (ptNode?.dataset.labPoint && latestVm && latestAnalytics) {
      if (svgDragMoved) return true;
      selectedTastingId = ptNode.dataset.labPoint;
      const rawCluster = ptNode.dataset.labCluster?.split(',').filter(Boolean) ?? [];
      selectedClusterIds = rawCluster.length > 0 ? rawCluster : [selectedTastingId];
      actions.onPlayDialDetentTick?.();
      renderScopeInstrument(latestVm, latestAnalytics);
      return true;
    }

    const drillNode = target.closest<HTMLElement>('[data-lab-drill]');
    if (drillNode?.dataset.labDrill && drillNode.dataset.labDrillKey && latestVm && latestAnalytics) {
      const nextKind = drillNode.dataset.labDrill as DrillKind;
      const nextKey = drillNode.dataset.labDrillKey;
      const nextLabel = drillNode.dataset.labDrillLabel || nextKey;
      if (
        activeDrillDown &&
        activeDrillDown.kind === nextKind &&
        activeDrillDown.key.toLowerCase() === nextKey.toLowerCase()
      ) {
        activeDrillDown = null;
      } else {
        activeDrillDown = { kind: nextKind, key: nextKey, label: nextLabel };
      }
      actions.onPlayDialDetentTick?.();
      renderElevationInstrument(latestVm);
      calipersBodyEl.innerHTML = renderFlavorFamilyCalipersHtml({
        families: latestAnalytics.sensory.flavorFamilies,
        topLiked: latestAnalytics.sensory.topLikedNotes,
        topDisliked: latestAnalytics.sensory.topDislikedNotes,
        hasTastings: latestAnalytics.filteredTastingCount > 0,
        activeDrillKey: activeDrillDown ? `${activeDrillDown.kind}:${activeDrillDown.key}` : null,
      });
      renderProgressionAndPassport(latestVm, latestAnalytics);
      renderDrillDownDrawer(latestVm, latestAnalytics, Boolean(activeDrillDown));
      return true;
    }

    return false;
  };

  // Pointer drag pan for zoomed 2D SVG scopes (ZERO camera reset on selection!)
  const onScopePointerDown = (ev: PointerEvent): void => {
    if (scopeMode === '3d' || svgZoom <= 1.01) return;
    if ((ev.target as HTMLElement | null)?.closest('[data-lab-point]')) return;
    svgDragActive = true;
    svgDragMoved = false;
    svgDragStartX = ev.clientX;
    svgDragStartY = ev.clientY;
    svgPanOriginX = svgPanX;
    svgPanOriginY = svgPanY;
    scopeSvgHost.setPointerCapture?.(ev.pointerId);
  };

  const onScopePointerMove = (ev: PointerEvent): void => {
    if (!svgDragActive || !latestVm || !latestAnalytics) return;
    const dx = ev.clientX - svgDragStartX;
    const dy = ev.clientY - svgDragStartY;
    if (Math.hypot(dx, dy) > 4) svgDragMoved = true;
    const rect = scopeSvgHost.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const scaleX = (340 / svgZoom) / rect.width;
    const scaleY = (294 / svgZoom) / rect.height;
    svgPanX = svgPanOriginX - dx * scaleX;
    svgPanY = svgPanOriginY - dy * scaleY;
    renderScopeInstrument(latestVm, latestAnalytics);
  };

  const onScopePointerUp = (): void => {
    svgDragActive = false;
    setTimeout(() => {
      svgDragMoved = false;
    }, 0);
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

    // Zoom & Camera Controls (never resets active tasting or cluster!)
    const zoomBtn = target.closest<HTMLElement>('[data-lab-zoom]');
    if (zoomBtn?.dataset.labZoom && latestVm && latestAnalytics) {
      const nextZ = Number(zoomBtn.dataset.labZoom);
      if (Number.isFinite(nextZ)) {
        if (scopeMode === '3d') {
          ensureObservatory3D()?.setZoom(nextZ);
          syncZoomToolbarUi();
        } else {
          svgZoom = nextZ;
          if (nextZ <= 1.01) {
            svgPanX = 0;
            svgPanY = 0;
          }
          renderScopeInstrument(latestVm, latestAnalytics);
        }
      }
      return;
    }

    if (target.closest('[data-lab-orbit]')) {
      ensureObservatory3D()?.orbitBy(32, 0);
      return;
    }

    const domainBtn = target.closest<HTMLElement>('[data-lab-domain-mode]');
    if (
      domainBtn &&
      (domainBtn.dataset.labDomainMode === 'filter_focus' || domainBtn.dataset.labDomainMode === 'full_range') &&
      latestVm &&
      latestAnalytics
    ) {
      domainMode3D = domainBtn.dataset.labDomainMode;
      actions.onPlayDialDetentTick?.();
      const ctrl = ensureObservatory3D();
      (ctrl as { setDomainMode?: (m: 'filter_focus' | 'full_range') => void } | null)?.setDomainMode?.(domainMode3D);
      syncZoomToolbarUi();
      return;
    }

    if (target.closest('[data-lab-reset-cam]') && latestVm && latestAnalytics) {
      if (scopeMode === '3d') {
        ensureObservatory3D()?.resetCamera();
        syncZoomToolbarUi();
      } else {
        svgZoom = 1;
        svgPanX = 0;
        svgPanY = 0;
        renderScopeInstrument(latestVm, latestAnalytics);
      }
      return;
    }

    // Multi-Cup Cluster Stepper / Chip Picker (ZERO reset!)
    const clusterStepBtn = target.closest<HTMLElement>('[data-lab-cluster-step]');
    if (clusterStepBtn?.dataset.labClusterStep && latestVm && latestAnalytics) {
      const nextIdx = Number(clusterStepBtn.dataset.labClusterStep);
      const nextId = selectedClusterIds[nextIdx];
      if (nextId) {
        selectedTastingId = nextId;
        actions.onPlayDialDetentTick?.();
        if (scopeMode === '3d') {
          syncObservatory3DData(latestVm, latestAnalytics);
          renderScopeInspectorAndStats(latestVm, latestAnalytics);
        } else {
          renderScopeInstrument(latestVm, latestAnalytics);
        }
      }
      return;
    }

    const clusterPickBtn = target.closest<HTMLElement>('[data-lab-cluster-pick]');
    if (clusterPickBtn?.dataset.labClusterPick && latestVm && latestAnalytics) {
      selectedTastingId = clusterPickBtn.dataset.labClusterPick;
      actions.onPlayDialDetentTick?.();
      if (scopeMode === '3d') {
        syncObservatory3DData(latestVm, latestAnalytics);
        renderScopeInspectorAndStats(latestVm, latestAnalytics);
      } else {
        renderScopeInstrument(latestVm, latestAnalytics);
      }
      return;
    }

    // Edit Cup / Add TDS cross-screen jump -> #/cupping In-Place Edit Mode
    const editTastingBtn = target.closest<HTMLElement>('[data-lab-edit-tasting]');
    if (editTastingBtn?.dataset.labEditTasting) {
      try {
        sessionStorage.setItem(EDIT_TASTING_SESSION_KEY, editTastingBtn.dataset.labEditTasting);
      } catch {
        // ignore
      }
      actions.onNavigate('cupping');
      return;
    }

    // Focus Tasting on 3D Observatory
    const focus3dBtn = target.closest<HTMLElement>('[data-lab-focus-3d]');
    if (focus3dBtn?.dataset.labFocus3d && latestVm && latestAnalytics) {
      const tid = focus3dBtn.dataset.labFocus3d;
      scopeMode = '3d';
      selectedTastingId = tid;
      selectedClusterIds = [tid];
      renderScopeInstrument(latestVm, latestAnalytics);
      ensureObservatory3D()?.focusTasting(tid);
      syncZoomToolbarUi();
      observatoryEl.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      return;
    }

    // Filter Lab to Coffee
    const filterCoffeeBtn = target.closest<HTMLElement>('[data-lab-filter-to-coffee]');
    if (filterCoffeeBtn?.dataset.labFilterToCoffee) {
      commitFilter({ ...localFilter, coffeeId: filterCoffeeBtn.dataset.labFilterToCoffee });
      return;
    }

    // Brew Again from Inspector or Drill-Down
    const brewTastingBtn = target.closest<HTMLElement>('[data-lab-brew-tasting]');
    if (brewTastingBtn?.dataset.labBrewTasting) {
      if (actions.onLoadHistoricalTryToBrew) {
        actions.onLoadHistoricalTryToBrew(brewTastingBtn.dataset.labBrewTasting);
      } else if (brewTastingBtn.dataset.labBrewCoffee) {
        actions.onSelectCoffee(brewTastingBtn.dataset.labBrewCoffee, 'brew');
      }
      return;
    }

    const brewCoffeeBtn = target.closest<HTMLElement>('[data-lab-brew-coffee]');
    if (brewCoffeeBtn?.dataset.labBrewCoffee) {
      actions.onSelectCoffee(brewCoffeeBtn.dataset.labBrewCoffee, 'brew');
      return;
    }

    if (target.closest('[data-lab-drill-close]') && latestVm && latestAnalytics) {
      activeDrillDown = null;
      renderElevationInstrument(latestVm);
      renderProgressionAndPassport(latestVm, latestAnalytics);
      renderDrillDownDrawer(latestVm, latestAnalytics, false);
      return;
    }

    if (target.closest('[data-lab-drill-apply-filter]') && activeDrillDown) {
      const d = activeDrillDown;
      if (d.kind === 'origin') commitFilter({ ...localFilter, origin: d.label });
      else if (d.kind === 'process') commitFilter({ ...localFilter, process: d.key as ProcessMethod });
      else if (d.kind === 'brewer') commitFilter({ ...localFilter, methodId: d.key as BrewMethodId });
      else if (d.kind === 'coffee') commitFilter({ ...localFilter, coffeeId: d.key });
      return;
    }

    if (handleInteractiveSelection(target)) return;

    if (target.closest('[data-lab-gold-only]')) {
      commitFilter({ ...localFilter, onlyGold: !localFilter.onlyGold });
      return;
    }

    if (target.closest('[data-lab-reset-filters]')) {
      activeDrillDown = null;
      commitFilter({});
      return;
    }

    const emptyAction = target.closest<HTMLElement>('[data-lab-empty-action]');
    if (emptyAction) {
      if (emptyAction.dataset.labEmptyAction === 'reset') {
        activeDrillDown = null;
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
      (scopeBtn.dataset.labScopeMode === '3d' ||
        scopeBtn.dataset.labScopeMode === 'balance' ||
        scopeBtn.dataset.labScopeMode === 'control') &&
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
        lbBtn.dataset.labLbTab === 'regions' ||
        lbBtn.dataset.labLbTab === 'processes' ||
        lbBtn.dataset.labLbTab === 'roasts' ||
        lbBtn.dataset.labLbTab === 'brewers') &&
      latestVm &&
      latestAnalytics
    ) {
      leaderboardTab = lbBtn.dataset.labLbTab;
      renderProgressionAndPassport(latestVm, latestAnalytics);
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
    if (target.closest('[data-radar-axis], [data-lab-point], [data-lab-drill]')) {
      ev.preventDefault();
      handleInteractiveSelection(target);
    }
  };

  scopeSvgHost.addEventListener('pointerdown', onScopePointerDown);
  scopeSvgHost.addEventListener('pointermove', onScopePointerMove);
  scopeSvgHost.addEventListener('pointerup', onScopePointerUp);
  scopeSvgHost.addEventListener('pointercancel', onScopePointerUp);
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
      observatory3D?.dispose();
      observatory3D = null;
      calculatorsPanel.dispose();
      toolsPanel.dispose();
      coffeeDropdown.dispose();
      originDropdown.dispose();
      processDropdown.dispose();
      brewerDropdown.dispose();
      scopeSvgHost.removeEventListener('pointerdown', onScopePointerDown);
      scopeSvgHost.removeEventListener('pointermove', onScopePointerMove);
      scopeSvgHost.removeEventListener('pointerup', onScopePointerUp);
      scopeSvgHost.removeEventListener('pointercancel', onScopePointerUp);
      root.removeEventListener('click', onClick);
      root.removeEventListener('keydown', onKeyDown);
    },
  };
}
