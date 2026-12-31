/**
 * BeanTelligence — "At a Coffee Shop" Screen (`shop`) — Full Specialty Café Logger (BT-089)
 * Lossless 26-column + `rawExtra` café drink logger & searchable Café Ledger (`brew-and-cup-shops-v1`).
 *  - Auto-prefills saved home city/region/country dynamically (`vm.shopHomePlace` / `home` row).
 *  - 35 real-world café drinks across 3 category tabs + compact live quick-filter search.
 *  - Smart auto-snap defaults (Latte -> Whole / 12 oz, Espresso -> Double / Black + collapsed milk/syrups,
 *    Cortado/Gibraltar -> 4 oz / Whole, Cappuccino/Flat White -> 6 oz / Whole, cold drinks -> Iced)
 *    while respecting explicit manual overrides (`sizeDirty`, `milkDirty`).
 *  - Dynamic Hot <-> Iced controls (Ice Level when Iced; Serve Temp & Foam when Hot),
 *    Caffeine/Pull modifiers, 14 milks, 20 flavors/syrups + custom text, Sugar-Free ARIA switch,
 *    Sweetness/Syrup level, Sweeteners, optional 0.5-step 1–5★ rating, and logical top Visit Date
 *    & Drink Details Bean/Roaster placement.
 *  - Café Ledger cards surface every saved verdict, rating, worth, strength, sweetness, and modifier.
 */

import {
  extractHomePlace,
  filterShopDrinks,
  getShopDrinkId,
  isShopDrinkFavorite,
  isShopHomeRow,
  listVisitedShops,
  SHOP_ORDER_AGAIN_OPTIONS,
  SHOP_WORTH_OPTIONS,
  type ShopDrinkRecord,
} from '../../core/index.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import type {
  ScreenController,
  ShopDrinkInput,
  UiActions,
  UiViewModel,
  UsualCafeOrderPreset,
} from '../types.ts';
import { escapeHtml } from '../utils/formatters.ts';
import {
  renderCafeDrinkCutawaySvg,
  renderPassportEmblemSvg,
} from '../utils/tactileInstruments.ts';
import {
  buildPassportStamps,
  renderPostmarkStampSvg,
  resolveKnownCoffeeOrigin,
} from '../utils/sprint15Instruments.ts';

type ShopMode = 'log' | 'ledger';
type LedgerTab = 'drinks' | 'shops' | 'favorites' | 'stamps';
type StampBookFilter = 'all' | 'origin' | 'cafe';
type DrinkCategory = 'espresso' | 'filter' | 'cold';

const SPECIALTY_DRINK_GROUPS: ReadonlyArray<{
  cat: DrinkCategory;
  label: string;
  drinks: readonly string[];
}> = [
  {
    cat: 'espresso',
    label: 'Espresso & Milk',
    drinks: [
      'Espresso',
      'Ristretto',
      'Lungo',
      'Cortado',
      'Piccolo',
      'Gibraltar',
      'Macchiato',
      'Flat White',
      'Cappuccino',
      'Latte',
      'Spanish Latte',
      'Einspänner / Cream Top',
      'Breve',
      'Mocha',
      'White Mocha',
      'Red Eye / Black Eye',
    ],
  },
  {
    cat: 'filter',
    label: 'Filter & Brewed',
    drinks: [
      'Americano',
      'Long Black',
      'Pour-Over',
      'Iced Pour-Over',
      'Drip',
      'Batch Brew',
      'Café au Lait / Misto',
      'Turkish / Cezve',
    ],
  },
  {
    cat: 'cold',
    label: 'Cold & Specialty',
    drinks: [
      'Cold Brew',
      'Nitro',
      'Shaken Espresso',
      'Espresso Tonic',
      'Vietnamese Iced Coffee',
      'Affogato',
      'Frappé / Blended',
      'Matcha',
      'Hojicha',
      'Chai',
      'Dirty Chai',
      'Hot Chocolate',
      'Seasonal Signature',
    ],
  },
];

const ALL_SPECIALTY_DRINKS: readonly string[] = SPECIALTY_DRINK_GROUPS.flatMap((g) => g.drinks);

const TOP_10_POPULAR_DRINKS: ReadonlyArray<{
  readonly name: string;
  readonly subtitle: string;
  readonly defaultHotOrIced: 'Hot' | 'Iced';
  readonly defaultMilk: string;
  readonly defaultFoam: string;
}> = [
  { name: 'Latte', subtitle: 'Silky milk & espresso', defaultHotOrIced: 'Hot', defaultMilk: 'Whole', defaultFoam: 'Regular' },
  { name: 'Cappuccino', subtitle: 'Velvet foam dome', defaultHotOrIced: 'Hot', defaultMilk: 'Whole', defaultFoam: 'Extra Dry' },
  { name: 'Cortado', subtitle: '1:1 espresso & milk', defaultHotOrIced: 'Hot', defaultMilk: 'Whole', defaultFoam: 'Light Foam' },
  { name: 'Flat White', subtitle: 'Glossy microfoam', defaultHotOrIced: 'Hot', defaultMilk: 'Whole', defaultFoam: 'Light Foam' },
  { name: 'Cold Brew', subtitle: 'Slow-steeped on ice', defaultHotOrIced: 'Iced', defaultMilk: 'Black / None', defaultFoam: 'No Foam' },
  { name: 'Shaken Espresso', subtitle: 'Frothed over ice', defaultHotOrIced: 'Iced', defaultMilk: 'Oat', defaultFoam: 'Regular' },
  { name: 'Pour-Over', subtitle: 'Clean filter carafe', defaultHotOrIced: 'Hot', defaultMilk: 'Black / None', defaultFoam: 'No Foam' },
  { name: 'Americano', subtitle: 'Rich shot + hot water', defaultHotOrIced: 'Hot', defaultMilk: 'Black / None', defaultFoam: 'No Foam' },
  { name: 'Espresso', subtitle: 'Double shot + crema', defaultHotOrIced: 'Hot', defaultMilk: 'Black / None', defaultFoam: 'No Foam' },
  { name: 'Dirty Chai', subtitle: 'Spiced chai + shot', defaultHotOrIced: 'Hot', defaultMilk: 'Oat', defaultFoam: 'Regular' },
];

const TOP_10_DRINK_NAMES = new Set<string>(TOP_10_POPULAR_DRINKS.map((d) => d.name));

const BLACK_DRINKS = new Set<string>([
  'Espresso',
  'Ristretto',
  'Lungo',
  'Pour-Over',
  'Iced Pour-Over',
  'Drip',
  'Batch Brew',
  'Americano',
  'Long Black',
  'Cold Brew',
  'Nitro',
  'Espresso Tonic',
  'Turkish / Cezve',
]);

const COLD_DEFAULT_DRINKS = new Set<string>([
  'Cold Brew',
  'Nitro',
  'Espresso Tonic',
  'Iced Pour-Over',
  'Vietnamese Iced Coffee',
  'Shaken Espresso',
  'Frappé / Blended',
]);

const SPECIALTY_SIZES: readonly string[] = [
  'Single',
  'Double',
  'Triple',
  'Quad',
  '4 oz',
  '6 oz',
  '8 oz',
  '12 oz',
  '16 oz',
  '20 oz',
  '24 oz',
  'Custom',
];

const FRAME1_QUICK_MILKS: readonly string[] = [
  'Oat',
  'Whole',
  'Almond',
  'Breve',
  'Skim',
  'Black / None',
];

const NON_ESPRESSO_SHOT_DRINKS = new Set<string>([
  'Pour-Over',
  'Iced Pour-Over',
  'Drip',
  'Batch Brew',
  'Turkish / Cezve',
  'Matcha',
  'Hojicha',
  'Chai',
  'Hot Chocolate',
]);

function checkDrinkSupportsMilkAndShots(drinkName: string): {
  showMilk: boolean;
  showShots: boolean;
} {
  const showMilk = !BLACK_DRINKS.has(drinkName) || /Cold Brew|Nitro|Americano/i.test(drinkName);
  const showShots = !NON_ESPRESSO_SHOT_DRINKS.has(drinkName);
  return { showMilk, showShots };
}

function deriveFallbackUsualOrders(drinks: readonly ShopDrinkRecord[]): UsualCafeOrderPreset[] {
  const real = drinks.filter((d) => !isShopHomeRow(d) && d.shop?.trim() && d.drink?.trim());
  if (real.length === 0) return [];
  const counts = new Map<string, { rec: ShopDrinkRecord; count: number; fav: boolean }>();
  for (const d of real) {
    const key = `${d.shop.trim().toLowerCase()}|${d.drink.trim().toLowerCase()}|${(d.milk || '').trim().toLowerCase()}|${(d.hotOrIced || '').trim().toLowerCase()}`;
    const existing = counts.get(key);
    const fav = isShopDrinkFavorite(d);
    if (existing) {
      existing.count += 1;
      existing.fav = existing.fav || fav;
    } else {
      counts.set(key, { rec: d, count: 1, fav });
    }
  }
  return [...counts.entries()]
    .sort((a, b) => Number(b[1].fav) - Number(a[1].fav) || b[1].count - a[1].count)
    .slice(0, 5)
    .map(([key, item], idx) => {
      const r = item.rec;
      const milkShort =
        r.milk && r.milk !== 'Black / None' && r.milk !== 'None / Black' ? `${r.milk} ` : '';
      const tempPrefix = r.hotOrIced === 'Iced' ? 'Iced ' : '';
      const priceBit =
        typeof r.price === 'number' && Number.isFinite(r.price)
          ? `${r.currency || '$'}${r.price.toFixed(2)}`
          : '';
      return {
        id: `usual-${idx}-${key.slice(0, 18)}`,
        label: `${tempPrefix}${milkShort}${r.drink}`.trim(),
        sublabel: [r.shop, r.size, priceBit].filter(Boolean).join(' · '),
        shop: r.shop,
        drink: r.drink,
        hotOrIced: r.hotOrIced || 'Hot',
        milk: r.milk || '',
        price: r.price,
        currency: r.currency,
        count: item.count,
        favorite: item.fav,
        template: r,
      };
    });
}

const SPECIALTY_MILKS: readonly string[] = [
  'Black / None',
  'Whole',
  '2%',
  'Skim',
  'Oat',
  'Almond',
  'Soy',
  'Coconut',
  'Macadamia',
  'Pistachio Milk',
  'Lactose-Free',
  'Breve',
  'Heavy Cream',
  'Condensed Milk',
];

const CAFFEINE_OPTIONS: readonly string[] = [
  'Regular',
  'Decaf',
  'Half-Caf',
  'Single-Origin (SOE)',
  'Blonde',
  'Ristretto Pull',
  'Lungo Pull',
];

const ICE_LEVEL_OPTIONS: readonly string[] = [
  'No Ice',
  'Light Ice',
  'Regular Ice',
  'Extra Ice',
];

const SERVE_TEMP_OPTIONS: readonly string[] = ['Warm', 'Hot', 'Extra Hot'];
const FOAM_OPTIONS: readonly string[] = ['No Foam', 'Light Foam', 'Regular', 'Extra Dry'];

const SPECIALTY_FLAVORS: readonly string[] = [
  'Vanilla',
  'Caramel',
  'Salted Caramel',
  'Hazelnut',
  'White Mocha',
  'Mocha',
  'Brown Sugar',
  'Honey',
  'Maple',
  'Lavender',
  'Cardamom',
  'Cinnamon',
  'Pistachio',
  'Peppermint',
  'Pumpkin Spice',
  'Rose',
  'Toffee Nut',
  'Ube',
  'Whipped Cream',
  'Cold Foam',
];

const SWEETNESS_LEVEL_OPTIONS: readonly string[] = [
  'Unsweetened',
  'Half-Sweet',
  'Regular',
  'Extra Sweet',
];

const SWEETENER_OPTIONS: readonly string[] = [
  'Raw Sugar',
  'Simple Syrup',
  'Stevia',
  'Agave',
];

const STRENGTH_OPTIONS: readonly string[] = ['Too weak', 'Just right', 'Too strong'];
const SWEETNESS_OPTIONS: readonly string[] = ['Not sweet enough', 'Just right', 'Too sweet'];
const HOW_ORDERED_OPTIONS: readonly string[] = [
  'In the shop',
  'Drive-through',
  'Mobile',
  'Delivery',
];

function renderDrinkCupSvg(drink: string): string {
  if (/^(Matcha|Hojicha)/i.test(drink)) {
    const fill = /Matcha/i.test(drink) ? '#4F8A5B' : '#9B6B3F';
    return `<span class="bt-size-chip-icon" aria-hidden="true"><svg viewBox="0 0 18 18" width="16" height="16" fill="none"><path d="M3.5 5h11l-1.2 9.5a2 2 0 0 1-2 1.7H6.7a2 2 0 0 1-2-1.7L3.5 5z" fill="#F5EFE4" stroke="#183628" stroke-width="1.3"/><path d="M4.2 8.2h9.6l-.7 5.8a1.4 1.4 0 0 1-1.4 1.2H6.3a1.4 1.4 0 0 1-1.4-1.2l-.7-5.8z" fill="${fill}"/><path d="M4.5 6.8h9" stroke="#D49B38" stroke-width="1.3" stroke-linecap="round"/></svg></span>`;
  }
  if (/^(Espresso|Ristretto|Lungo|Macchiato|Turkish|Affogato)/i.test(drink)) {
    return '<span class="bt-size-chip-icon" aria-hidden="true"><svg viewBox="0 0 18 18" width="16" height="16" fill="none"><path d="M3 6h8.5v4.8a3.7 3.7 0 0 1-3.7 3.7H6.7A3.7 3.7 0 0 1 3 10.8V6z" fill="#F5EFE4" stroke="#183628" stroke-width="1.3"/><path d="M3.8 8.4h6.9v2.3a2.9 2.9 0 0 1-2.9 2.9H6.7a2.9 2.9 0 0 1-2.9-2.9V8.4z" fill="#6E3519"/><path d="M3.8 8.2h6.9" stroke="#E5A93B" stroke-width="1.4"/><path d="M11.5 7.4h2a1.6 1.6 0 0 1 0 3.2h-2" stroke="#183628" stroke-width="1.3" stroke-linecap="round"/></svg></span>';
  }
  if (/^(Cortado|Piccolo|Gibraltar|Flat White|Cappuccino|Einsp)/i.test(drink)) {
    return '<span class="bt-size-chip-icon" aria-hidden="true"><svg viewBox="0 0 18 18" width="16" height="16" fill="none"><path d="M4 4.2h10l-1.4 10.6a1.4 1.4 0 0 1-1.4 1.2H6.8a1.4 1.4 0 0 1-1.4-1.2L4 4.2z" fill="#FFF8EC" stroke="#183628" stroke-width="1.3"/><path d="M5 10.2h8l-.6 4.4a1 1 0 0 1-1 .8H6.6a1 1 0 0 1-1-.8L5 10.2z" fill="#7D4122"/><path d="M4.5 7.2h9l-.4 3h-8.2l-.4-3z" fill="#DFC39F"/><path d="M4.4 5.2h9.2" stroke="#C84620" stroke-width="1.2" stroke-linecap="round"/></svg></span>';
  }
  if (/^(Pour-Over|Iced Pour-Over|Drip|Batch Brew|Americano|Long Black)/i.test(drink)) {
    return '<span class="bt-size-chip-icon" aria-hidden="true"><svg viewBox="0 0 18 18" width="16" height="16" fill="none"><path d="M3.5 3.2h11L10.8 8.8H7.2L3.5 3.2z" fill="#F5EFE4" stroke="#183628" stroke-width="1.3" stroke-linejoin="round"/><path d="M6.6 8.8h4.8l1.4 5.8a1.2 1.2 0 0 1-1.2 1.4H6.4a1.2 1.2 0 0 1-1.2-1.4l1.4-5.8z" fill="#7B3E1F" stroke="#183628" stroke-width="1.3"/><path d="M6.5 11.4h5" stroke="#E5A93B" stroke-width="1.2" stroke-linecap="round"/></svg></span>';
  }
  if (/^(Cold Brew|Nitro|Shaken Espresso|Espresso Tonic|Vietnamese|Frapp)/i.test(drink)) {
    return '<span class="bt-size-chip-icon" aria-hidden="true"><svg viewBox="0 0 18 18" width="16" height="16" fill="none"><path d="M4.8 4.4h8.4l-1 10.8a1.2 1.2 0 0 1-1.2 1.1H7a1.2 1.2 0 0 1-1.2-1.1l-1-10.8z" fill="#D5EAF2" stroke="#183628" stroke-width="1.3"/><path d="M5.4 9.2h7.2l-.6 6a.8.8 0 0 1-.8.7H6.8a.8.8 0 0 1-.8-.7l-.6-6z" fill="#6E3519"/><rect x="6.5" y="6" width="2.5" height="2.4" rx="0.5" fill="#FFFFFF" stroke="#1E3F54" stroke-width="0.9"/><rect x="9.6" y="6.8" width="2.2" height="2.2" rx="0.5" fill="#FFFFFF" stroke="#1E3F54" stroke-width="0.9"/><path d="M9.6 1.5l-1 3.2" stroke="#C84620" stroke-width="1.4" stroke-linecap="round"/></svg></span>';
  }
  return '<span class="bt-size-chip-icon" aria-hidden="true"><svg viewBox="0 0 18 18" width="16" height="16" fill="none"><path d="M3 5h9v6.6a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V5z" fill="#F5EFE4" stroke="#183628" stroke-width="1.3"/><path d="M3.7 8.4h7.6v3.1a2.3 2.3 0 0 1-2.3 2.3H6a2.3 2.3 0 0 1-2.3-2.3V8.4z" fill="#A66B43"/><path d="M3.7 6.8h7.6" stroke="#E5A93B" stroke-width="1.4"/><path d="M12 6.8h1.8a1.7 1.7 0 0 1 0 3.4H12" stroke="#183628" stroke-width="1.3" stroke-linecap="round"/></svg></span>';
}

function overallFromStars(stars: number): string {
  if (stars >= 4) return 'Good';
  if (stars >= 2.5) return 'Okay';
  return 'Not good';
}

function renderCupSizeSvg(sizeLabel: string): string {
  if (/^(Single|Double|Triple|Quad)$/i.test(sizeLabel)) {
    return '<span class="bt-size-chip-icon" aria-hidden="true"><svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 5h8v5a3.5 3.5 0 0 1-3.5 3.5h-1A3.5 3.5 0 0 1 3 10V5z"/><path d="M11 6.5h1.8a1.5 1.5 0 0 1 0 3H11"/></svg></span>';
  }
  if (/^(4 oz|6 oz)$/i.test(sizeLabel)) {
    return '<span class="bt-size-chip-icon" aria-hidden="true"><svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3.5 3.5h9l-1.2 9.5H4.7L3.5 3.5z"/></svg></span>';
  }
  if (/^(20 oz|24 oz)$/i.test(sizeLabel)) {
    return '<span class="bt-size-chip-icon" aria-hidden="true"><svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4.5 4h7l-.9 10H5.4L4.5 4z"/><path d="M8 1.5v2.5"/></svg></span>';
  }
  return '<span class="bt-size-chip-icon" aria-hidden="true"><svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 4.5h8.2v6.5a2.8 2.8 0 0 1-2.8 2.8H5.8A2.8 2.8 0 0 1 3 11V4.5z"/><path d="M11.2 6h1.6a1.6 1.6 0 0 1 0 3.2h-1.6"/></svg></span>';
}

const TICKET_TEETH_SVG =
  '<svg class="bt-cafe-ticket__teeth" viewBox="0 0 360 12" preserveAspectRatio="none" aria-hidden="true"><path fill="currentColor" d="M0,0 H360 V4 L350,12 L340,4 L330,12 L320,4 L310,12 L300,4 L290,12 L280,4 L270,12 L260,4 L250,12 L240,4 L230,12 L220,4 L210,12 L200,4 L190,12 L180,4 L170,12 L160,4 L150,12 L140,4 L130,12 L120,4 L110,12 L100,4 L90,12 L80,4 L70,12 L60,4 L50,12 L40,4 L30,12 L20,4 L10,12 L0,4 Z"/></svg>';

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function readExtra(record: ShopDrinkRecord, ...keys: string[]): string {
  for (const key of keys) {
    const val = record.rawExtra?.[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return '';
}

function formatStarScore(val: number): string {
  return Number.isInteger(val) ? `${val} / 5` : `${val.toFixed(1)} / 5`;
}

function buildLocalRawExtra(
  base: Record<string, string> | undefined,
  payload: ShopDrinkInput,
): Record<string, string> {
  const next: Record<string, string> = { ...base };
  const setOrDel = (k: string, v: string | undefined): void => {
    if (v === undefined) return;
    const t = v.trim();
    if (t) next[k] = t;
    else delete next[k];
  };
  setOrDel('caffeine', payload.caffeine);
  setOrDel('ice_level', payload.iceLevel);
  setOrDel('serve_temp', payload.serveTemp);
  setOrDel('foam', payload.foam);
  setOrDel('sweetness_level', payload.sweetnessLevel);
  setOrDel('sweetener', payload.sweetener);
  if (payload.sugarFree) next['sugar_free'] = 'yes';
  else delete next['sugar_free'];
  if (typeof payload.rating === 'number' && Number.isFinite(payload.rating) && payload.rating >= 0.5) {
    const snapped = Math.round(payload.rating * 2) / 2;
    next['rating'] = Number.isInteger(snapped) ? String(snapped) : snapped.toFixed(1);
  } else {
    delete next['rating'];
  }
  return next;
}

export function createCoffeeShopScreen(actions: UiActions): ScreenController {
  const root = document.createElement('section');
  root.className = 'bt-container';
  root.dataset.screen = 'shop';
  root.setAttribute('aria-label', 'At a Coffee Shop: Specialty Café Drink Logger and Ledger');

  let mode: ShopMode = 'log';
  let ledgerTab: LedgerTab = 'drinks';
  let stampFilter: StampBookFilter = 'all';
  let selectedStampId: string | null = null;
  let ledgerQuery = '';
  let activeDrinkCat: DrinkCategory = 'espresso';
  let drinkFilterQuery = '';
  let selectedDrink = 'Latte';
  let hotOrIced: 'Hot' | 'Iced' = 'Hot';
  let selectedSize = '12 oz';
  let customSizeOz = '';
  let selectedMilk = 'Whole';
  let selectedCaffeine = 'Regular';
  let selectedIceLevel = 'Regular Ice';
  let selectedServeTemp = 'Hot';
  let selectedFoam = 'Regular';
  let sugarFree = false;
  let selectedSweetnessLevel = 'Regular';
  let syrupPumps = 0;
  let selectedSweeteners: string[] = [];
  let selectedFlavors: string[] = [];
  let extraShots = 0;
  let strength = 'Just right';
  let sweetness = 'Just right';
  let howOrdered = 'In the shop';
  let overall = 'Good';
  let orderAgain = 'Yes';
  let worthThePrice = 'Yes';
  let ratingStars: number | null = 4;
  let isFavorite = false;

  let extrasOpen = false;
  let browseAllDrinksOpen = false;
  let showAllCategoryDrinks = false;
  let showAllSizes = false;
  let blackExtrasExpanded = false;
  let locationOpen = false;
  let editingRowId: string | null = null;
  let cityDirty = false;
  let regionDirty = false;
  let countryDirty = false;
  let sizeDirty = false;
  let milkDirty = false;
  let caffeineTouched = false;
  let iceTouched = false;
  let serveTempTouched = false;
  let foamTouched = false;
  let syrupLevelTouched = false;
  let balanceTouched = false;

  let latestVm: UiViewModel | null = null;
  let localDrinksFallback: ShopDrinkRecord[] = [];

  root.innerHTML = `
    <div class="bt-screen-head">
      <div class="bt-screen-head__copy">
        <h1>At a Coffee Shop</h1>
      </div>
      <div class="bt-sliding-track" role="group" aria-label="Coffee shop view mode">
        <button type="button" class="bt-sliding-track__opt" data-shop-mode="log" aria-pressed="true">Log a Drink</button>
        <button type="button" class="bt-sliding-track__opt" data-shop-mode="ledger" aria-pressed="false" data-ledger-tab-label="1">Café Ledger</button>
      </div>
    </div>

    <form class="bt-stack" data-shop-form="1" novalidate>
      <section class="bt-shop-usuals kp-hidden" data-shop-usuals-wrap="1" aria-label="1-Tap Repeat Usual Café Orders">
        <div class="bt-row bt-row--between" style="flex-wrap:nowrap;">
          <span class="kp-label">1-Tap Repeat Usual Orders</span>
          <span class="kp-hint" style="font-size:0.78rem;">Tap once to log</span>
        </div>
        <div class="bt-shop-usuals__row" data-shop-usuals-list="1"></div>
      </section>

      <div class="bt-cafe-ticket" data-cafe-ticket="1" data-ticket-temp="Hot" aria-live="polite">
        <div class="bt-cafe-ticket__band">
          <span data-ticket-band-label="1">CAFÉ ORDER SLIP &middot; HOT</span>
          <span class="bt-tnum" data-ticket-price="1">12 oz</span>
        </div>
        <div class="bt-cafe-ticket__body">
          <div class="bt-cafe-cutaway-host" data-ticket-cutaway="1"></div>
          <div class="bt-cafe-ticket__main">
            <div class="bt-cafe-ticket__title" data-ticket-title="1">Latte</div>
            <div class="bt-cafe-ticket__sub" data-ticket-shop="1">Tap your shop &amp; drink below to stamp this order</div>
            <div class="bt-cafe-ticket__tags" data-ticket-tags="1"></div>
          </div>
          <img src="./art/beanjamin/mug.png" class="bt-bean-companion bt-shop-beanjamin" data-shop-beanjamin="1" alt="Beanjamin" width="76" height="76" decoding="async" />
        </div>

        <div class="bt-cafe-slip-form">
          <div class="kp-field">
            <button type="button" id="bt-shop-meta-chip" class="bt-location-ribbon bt-shop-meta-chip" data-shop-loc-toggle="1" aria-expanded="false">
              <span class="bt-location-ribbon__val bt-tnum" data-shop-loc-summary="1">Today &middot; Location optional</span>
              <span class="bt-location-ribbon__cta" data-shop-loc-cta="1">Change &#9662;</span>
            </button>
          </div>

          <div class="bt-form-grid kp-hidden" data-shop-loc-fields="1">
            <div class="kp-field">
              <label class="kp-label" for="bt-shop-date">Visit Date</label>
              <input id="bt-shop-date" class="kp-input bt-tnum" type="date" value="${todayIsoDate()}" />
            </div>
            <div class="kp-field">
              <label class="kp-label" for="bt-shop-city">City</label>
              <input id="bt-shop-city" class="kp-input" type="text" placeholder="City" />
            </div>
            <div class="kp-field">
              <label class="kp-label" for="bt-shop-region">State / Region</label>
              <input id="bt-shop-region" class="kp-input" type="text" placeholder="State / Region" />
            </div>
            <div class="kp-field">
              <label class="kp-label" for="bt-shop-country">Country</label>
              <input id="bt-shop-country" class="kp-input" type="text" placeholder="Country" />
            </div>
          </div>

          <div class="kp-field">
            <label class="kp-label" for="bt-shop-name">Coffee Shop *</label>
            <input id="bt-shop-name" class="kp-input" type="text" required list="bt-visited-shops-list" placeholder="e.g. Metric Coffee, Sey, Dayglow" autocomplete="off" />
            <datalist id="bt-visited-shops-list" data-shop-datalist="1"></datalist>
            <div id="bt-shop-memory-strip" class="bt-shop-memory-strip kp-hidden" data-shop-memory-strip="1" aria-live="polite"></div>
          </div>

          <div class="kp-field">
            <span class="kp-label">Drink Type</span>
            <div class="bt-shop-drink-group" data-shop-drink-groups="1">
              <div class="bt-shop-top10-grid" role="group" aria-label="Top 10 popular café drinks" data-shop-top10-grid="1">
                ${TOP_10_POPULAR_DRINKS.map(
                  (d, idx) => `
                    <button type="button" class="bt-shop-drink-card" data-shop-drink="${escapeHtml(d.name)}" aria-pressed="${d.name === selectedDrink ? 'true' : 'false'}">
                      <span class="bt-shop-drink-card__art" aria-hidden="true">${renderCafeDrinkCutawaySvg({
                        drink: d.name,
                        milk: d.defaultMilk,
                        hotOrIced: d.defaultHotOrIced,
                        foam: d.defaultFoam,
                        extraShots: 0,
                        size: 38,
                        clipIdSuffix: `top10-${idx}`,
                      })}</span>
                      <span class="bt-shop-drink-card__copy">
                        <strong class="bt-shop-drink-card__name">${escapeHtml(d.name)}</strong>
                        <span class="bt-shop-drink-card__sub">${escapeHtml(d.subtitle)}</span>
                      </span>
                    </button>
                  `,
                ).join('')}
              </div>

              <button type="button" id="bt-shop-browse-all" class="bt-drawer-toggle bt-shop-browse-all-btn" data-shop-browse-all="1" aria-expanded="false">
                <span>+ Browse All ${ALL_SPECIALTY_DRINKS.length} Drinks &amp; Search</span>
                ${renderUiIcon('chevronDown', { size: 16 })}
              </button>

              <div class="bt-shop-all-drinks-drawer kp-hidden" data-shop-all-drinks-drawer="1">
                <div class="bt-search-wrap">
                  <span class="bt-search-wrap__icon">${renderUiIcon('search', { size: 17 })}</span>
                  <label class="kp-sr-only" for="bt-shop-drink-filter">Filter drink types</label>
                  <input id="bt-shop-drink-filter" class="kp-input" type="search" placeholder="Filter all ${ALL_SPECIALTY_DRINKS.length} drinks..." autocomplete="off" />
                </div>
                <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Drink category" data-drink-cat-track="1">
                  <button type="button" class="bt-sliding-track__opt" data-shop-drink-cat="espresso" aria-pressed="true">Espresso &amp; Milk</button>
                  <button type="button" class="bt-sliding-track__opt" data-shop-drink-cat="filter" aria-pressed="false">Filter &amp; Brewed</button>
                  <button type="button" class="bt-sliding-track__opt" data-shop-drink-cat="cold" aria-pressed="false">Cold &amp; Specialty</button>
                </div>
                <div class="bt-shop-drink-grid" data-drink-cat-list="1"></div>
                <div class="bt-shop-drink-grid kp-hidden" data-drink-filter-results="1"></div>
              </div>
            </div>
          </div>

          <div class="bt-shop-compact-2col">
            <div class="kp-field">
              <span class="kp-label">Iced or Hot</span>
              <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Iced or hot">
                <button type="button" class="bt-sliding-track__opt" data-shop-temp="Hot" aria-pressed="true">Hot</button>
                <button type="button" class="bt-sliding-track__opt" data-shop-temp="Iced" aria-pressed="false">Iced</button>
              </div>
            </div>
            <div class="kp-field">
              <label class="kp-label" for="bt-shop-price">Price ($)</label>
              <input id="bt-shop-price" class="kp-input bt-tnum" type="number" min="0" step="0.05" placeholder="6.50" />
            </div>
          </div>

          <div class="kp-field kp-hidden" data-shop-ice-wrap="1">
            <span class="kp-label">Ice Level</span>
            <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Ice level">
              ${ICE_LEVEL_OPTIONS.map(
                (opt) =>
                  `<button type="button" class="bt-sliding-track__opt" data-shop-ice="${escapeHtml(opt)}" aria-pressed="${opt === selectedIceLevel ? 'true' : 'false'}">${escapeHtml(opt.replace(/\s+Ice$/i, ''))}</button>`,
              ).join('')}
            </div>
          </div>

          <div class="kp-field" data-shop-servetemp-wrap="1">
            <span class="kp-label">Drink Warmth</span>
            <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Drink warmth">
              ${SERVE_TEMP_OPTIONS.map(
                (opt) =>
                  `<button type="button" class="bt-sliding-track__opt" data-shop-servetemp="${escapeHtml(opt)}" aria-pressed="${opt === selectedServeTemp ? 'true' : 'false'}">${escapeHtml(opt)}</button>`,
              ).join('')}
            </div>
          </div>

          <div class="kp-field">
            <div class="bt-row bt-row--between">
              <span class="kp-label">Size</span>
              <button type="button" class="bt-quiet-link" data-shop-all-sizes="1" aria-expanded="false">All 12 sizes</button>
            </div>
            <div class="bt-shop-drink-grid" role="group" aria-label="Cup size" data-shop-size-grid="1"></div>
            <div class="bt-shop-custom-size kp-hidden" data-shop-custom-size-wrap="1">
              <label class="kp-sr-only" for="bt-shop-custom-oz">Custom cup size in ounces</label>
              <input id="bt-shop-custom-oz" class="kp-input bt-tnum" type="number" min="1" max="64" step="0.5" placeholder="Enter custom size (oz), e.g. 14" />
            </div>
          </div>

          <div class="kp-field" data-shop-frame1-milk-wrap="1">
            <div class="bt-row bt-row--between">
              <span class="kp-label">Milk</span>
              <button type="button" class="bt-quiet-link" data-shop-more-milks="1">All 14 milks</button>
            </div>
            <div class="bt-shop-drink-grid" role="group" aria-label="Quick milk choice">
              ${FRAME1_QUICK_MILKS.map(
                (m) =>
                  `<button type="button" class="bt-shop-drink-btn" data-shop-milk="${escapeHtml(m)}" aria-pressed="${m === selectedMilk ? 'true' : 'false'}">${escapeHtml(m === 'Black / None' ? 'Black' : m)}</button>`,
              ).join('')}
            </div>
          </div>

          <div class="kp-field" data-shop-frame1-shots-wrap="1">
            <span class="kp-label">Espresso Shots</span>
            <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Espresso shots">
              <button type="button" class="bt-sliding-track__opt" data-shop-frame-shot="single" aria-pressed="false">Single</button>
              <button type="button" class="bt-sliding-track__opt" data-shop-frame-shot="double" aria-pressed="true">Double</button>
              <button type="button" class="bt-sliding-track__opt" data-shop-frame-shot="extra1" aria-pressed="false">+1 Extra</button>
              <button type="button" class="bt-sliding-track__opt" data-shop-frame-shot="extra2" aria-pressed="false">+2 Extra</button>
            </div>
          </div>

          <div class="bt-form-grid">
            <div class="kp-field">
              <div class="bt-row bt-row--between">
                <span class="kp-label">Cup Rating (tap again for &half;)</span>
                <span class="kp-hint bt-tnum" style="font-weight:700;" data-shop-rating-label="1">4 / 5 · Good</span>
              </div>
              <div class="bt-star-track" role="group" aria-label="Drink rating from 0.5 to 5 stars">
                ${[1, 2, 3, 4, 5]
                  .map(
                    (n) => `
                      <button type="button" class="bt-star-btn bt-tnum" data-shop-star="${n}" aria-label="${n} ${n === 1 ? 'star' : 'stars'}" aria-pressed="${n <= 4 ? 'true' : 'false'}">
                        <span data-shop-star-icon="${n}">${renderUiIcon(n <= 4 ? 'starFilled' : 'starEmpty', { size: 18 })}</span>
                        <span>${n}</span>
                      </button>
                    `,
                  )
                  .join('')}
              </div>
            </div>
            <div class="kp-field">
              <div class="bt-row bt-row--between">
                <span class="kp-label">Order again?</span>
                <button type="button" class="bt-quiet-link" data-shop-fav-toggle="1" aria-pressed="false" style="display:inline-flex;align-items:center;gap:4px;">
                  <span data-shop-fav-icon="1">${renderUiIcon('starEmpty', { size: 15 })}</span>
                  <span>Favorite</span>
                </button>
              </div>
              <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Order again">
                ${SHOP_ORDER_AGAIN_OPTIONS.map(
                  (opt) =>
                    `<button type="button" class="bt-sliding-track__opt" data-shop-again="${escapeHtml(opt)}" aria-pressed="${opt === orderAgain ? 'true' : 'false'}">${escapeHtml(opt)}</button>`,
                ).join('')}
              </div>
            </div>
          </div>

          <button type="button" class="bt-drawer-toggle" data-shop-extras-toggle="1" aria-expanded="false">
            <span>Milk, shots, syrups, beans, worth &amp; location (optional)</span>
            ${renderUiIcon('chevronDown', { size: 18 })}
          </button>

      <div class="bt-stack kp-hidden" data-shop-extras-body="1">
        <div class="bt-form-grid">
          <div class="kp-field">
            <label class="kp-label" for="bt-shop-menu">Menu / Signature Drink Name (optional)</label>
            <input id="bt-shop-menu" class="kp-input" type="text" placeholder="e.g. Honey Cardamom Cortado" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-shop-beans">Coffee / Bean &amp; Roaster (optional)</label>
            <input id="bt-shop-beans" class="kp-input" type="text" list="bt-shop-known-beans" placeholder="e.g. Ethiopia Guji or House Espresso" autocomplete="off" />
            <datalist id="bt-shop-known-beans" data-shop-beans-datalist="1"></datalist>
          </div>
        </div>

        <div class="kp-field">
          <span class="kp-label">Worth the price?</span>
          <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Worth the price">
            ${SHOP_WORTH_OPTIONS.map(
              (opt) =>
                `<button type="button" class="bt-sliding-track__opt" data-shop-worth="${escapeHtml(opt)}" aria-pressed="${opt === worthThePrice ? 'true' : 'false'}">${escapeHtml(opt)}</button>`,
            ).join('')}
          </div>
        </div>

        <div class="kp-field">
          <span class="kp-label">Caffeine &amp; Pull</span>
          <div class="bt-shop-drink-grid" role="group" aria-label="Caffeine and pull style">
            ${CAFFEINE_OPTIONS.map(
              (c) =>
                `<button type="button" class="bt-shop-drink-btn" data-shop-caffeine="${escapeHtml(c)}" aria-pressed="${c === selectedCaffeine ? 'true' : 'false'}">${escapeHtml(c)}</button>`,
            ).join('')}
          </div>
        </div>

        <div class="kp-field">
          <span class="kp-label">Extra Espresso Shots</span>
          <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Extra shots">
            ${[0, 1, 2, 3]
              .map(
                (n) =>
                  `<button type="button" class="bt-sliding-track__opt bt-tnum" data-shop-shots="${n}" aria-pressed="${n === 0 ? 'true' : 'false'}">${n === 0 ? '0' : `+${n}`}</button>`,
              )
              .join('')}
          </div>
        </div>

        <div class="bt-shop-black-collapse kp-hidden" data-shop-black-collapse="1">
          <span class="kp-hint">Served black by default.</span>
          <button type="button" class="bt-btn bt-btn--clay bt-btn--compact" data-shop-black-expand="1">
            <span>Add milk or flavor</span>
          </button>
        </div>

        <div class="kp-field" data-shop-milk-wrap="1">
          <span class="kp-label">Milk</span>
          <div class="bt-shop-drink-grid" role="group" aria-label="Milk choice">
            ${SPECIALTY_MILKS.map(
              (m) =>
                `<button type="button" class="bt-shop-drink-btn" data-shop-milk="${escapeHtml(m)}" aria-pressed="${m === selectedMilk ? 'true' : 'false'}">${escapeHtml(m)}</button>`,
            ).join('')}
          </div>
        </div>

        <div class="kp-field" data-shop-foam-wrap="1">
          <span class="kp-label">Foam</span>
          <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Foam level">
            ${FOAM_OPTIONS.map(
              (opt) =>
                `<button type="button" class="bt-sliding-track__opt" data-shop-foam="${escapeHtml(opt)}" aria-pressed="${opt === selectedFoam ? 'true' : 'false'}">${escapeHtml(opt)}</button>`,
            ).join('')}
          </div>
        </div>

        <div class="kp-field" data-shop-flavor-wrap="1">
          <div class="bt-row bt-row--between" style="gap:8px;align-items:center;">
            <span class="kp-label">Flavors, Syrups &amp; Modifiers</span>
            <div class="bt-shop-pump-stepper" role="group" aria-label="Syrup pumps (0 to 6)">
              <button type="button" id="bt-shop-pumps-dec" class="bt-shop-pump-btn" data-shop-pump-delta="-1" aria-label="Decrease syrup pumps">&minus;</button>
              <span class="bt-shop-pump-val bt-tnum" data-shop-pumps-val="1">0 pumps</span>
              <button type="button" id="bt-shop-pumps-inc" class="bt-shop-pump-btn" data-shop-pump-delta="1" aria-label="Increase syrup pumps">+</button>
            </div>
          </div>
          <div class="bt-shop-drink-grid" role="group" aria-label="Flavors and modifiers">
            ${SPECIALTY_FLAVORS.map(
              (f) =>
                `<button type="button" class="bt-shop-drink-btn" data-shop-flavor="${escapeHtml(f)}" aria-pressed="false">${escapeHtml(f)}</button>`,
            ).join('')}
          </div>
          <label class="kp-sr-only" for="bt-shop-flavor-custom">Custom syrup or modifier</label>
          <input id="bt-shop-flavor-custom" class="kp-input" style="margin-top:6px;" type="text" placeholder="Custom syrup or modifier (e.g. Orange Peel)" />
        </div>

        <div class="bt-stack bt-stack--sm">
          <button type="button" class="bt-switch-row" role="switch" aria-checked="false" data-shop-sugar-free="1">
            <span class="bt-switch-row__copy">
              <span class="bt-switch-row__title">Sugar-Free</span>
              <span class="bt-switch-row__sub">Sugar-free syrup or zero-sugar sweetener</span>
            </span>
            <span class="bt-switch-track" aria-hidden="true"><span class="bt-switch-thumb"></span></span>
          </button>

          <div class="bt-form-grid">
            <div class="kp-field">
              <span class="kp-label">Sweetness / Syrup</span>
              <div class="bt-shop-drink-grid" role="group" aria-label="Syrup sweetness level">
                ${SWEETNESS_LEVEL_OPTIONS.map(
                  (opt) =>
                    `<button type="button" class="bt-shop-drink-btn" data-shop-syrup-level="${escapeHtml(opt)}" aria-pressed="${opt === selectedSweetnessLevel ? 'true' : 'false'}">${escapeHtml(opt)}</button>`,
                ).join('')}
              </div>
            </div>
            <div class="kp-field">
              <span class="kp-label">Sweeteners</span>
              <div class="bt-shop-drink-grid" role="group" aria-label="Sweeteners">
                ${SWEETENER_OPTIONS.map(
                  (opt) =>
                    `<button type="button" class="bt-shop-drink-btn" data-shop-sweetener="${escapeHtml(opt)}" aria-pressed="false">${escapeHtml(opt)}</button>`,
                ).join('')}
              </div>
            </div>
          </div>
        </div>

        <div class="bt-form-grid">
          <div class="kp-field">
            <span class="kp-label">Strength</span>
            <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Drink strength">
              ${STRENGTH_OPTIONS.map(
                (opt) =>
                  `<button type="button" class="bt-sliding-track__opt" data-shop-strength="${escapeHtml(opt)}" aria-pressed="${opt === strength ? 'true' : 'false'}">${escapeHtml(opt)}</button>`,
              ).join('')}
            </div>
          </div>
          <div class="kp-field">
            <span class="kp-label">Sweetness Balance</span>
            <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Drink sweetness">
              ${SWEETNESS_OPTIONS.map(
                (opt) =>
                  `<button type="button" class="bt-sliding-track__opt" data-shop-sweetness="${escapeHtml(opt)}" aria-pressed="${opt === sweetness ? 'true' : 'false'}">${escapeHtml(opt)}</button>`,
              ).join('')}
            </div>
          </div>
        </div>

        <div class="kp-field">
          <span class="kp-label">How Ordered</span>
          <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="How ordered">
            ${HOW_ORDERED_OPTIONS.map(
              (opt) =>
                `<button type="button" class="bt-sliding-track__opt" data-shop-ordered="${escapeHtml(opt)}" aria-pressed="${opt === howOrdered ? 'true' : 'false'}">${escapeHtml(opt)}</button>`,
            ).join('')}
          </div>
        </div>
      </div>

          <div class="kp-field">
            <label class="kp-label" for="bt-shop-notes">Notes (optional)</label>
            <textarea id="bt-shop-notes" class="kp-textarea" style="min-height:52px;" placeholder="Texture, sweetness, vibe, or what to ask for next time..."></textarea>
          </div>
        </div>
        ${TICKET_TEETH_SVG}
      </div>

      <p class="kp-ticket kp-ticket--berry kp-hidden" data-shop-error="1" role="alert"></p>

      <div class="bt-row" style="padding-top:6px;">
        <button type="submit" class="bt-btn bt-btn--terracotta kp-btn--lg">
          ${renderUiIcon('cafeShop', { size: 20 })}
          <span data-shop-submit-label="1">Stamp Café Ledger</span>
        </button>
        <button type="button" class="bt-btn bt-btn--text kp-hidden" data-shop-cancel-edit="1">Cancel Edit</button>
        <button type="button" class="bt-btn bt-btn--text" data-shop-reset="1">Reset</button>
      </div>

      <section id="bt-shop-recent-visits" class="bt-shop-recent-visits kp-hidden" data-shop-recent-visits="1" aria-label="Recent Café Visits"></section>
    </form>

    <div class="kp-panel bt-stack kp-hidden" data-shop-ledger-pane="1">
      <div class="bt-passport-ribbon" data-passport-ribbon="1"></div>
      <div class="bt-search-bar">
        <span class="bt-search-bar__icon">${renderUiIcon('search', { size: 18 })}</span>
        <label class="kp-sr-only" for="bt-shop-search">Search logged café drinks and shops</label>
        <input id="bt-shop-search" class="kp-input" type="search" placeholder="Search shops, drinks, notes..." autocomplete="off" />
      </div>

      <div class="bt-underline-index bt-shop-ledger-tabs" role="group" aria-label="Ledger sections">
        <button type="button" class="bt-underline-index__tab" data-ledger-tab="drinks" aria-pressed="true" data-ltab-drinks="1">Drinks</button>
        <button type="button" class="bt-underline-index__tab" data-ledger-tab="shops" aria-pressed="false" data-ltab-shops="1">Shops</button>
        <button type="button" class="bt-underline-index__tab" data-ledger-tab="favorites" aria-pressed="false" data-ltab-favs="1">Saved</button>
        <button type="button" class="bt-underline-index__tab" data-ledger-tab="stamps" aria-pressed="false" data-ltab-stamps="1">Stamps</button>
      </div>

      <div class="bt-shop-ledger-list" data-shop-ledger-list="1"></div>
    </div>
  `;

  const formEl = root.querySelector('[data-shop-form]') as HTMLFormElement;
  const ledgerPaneEl = root.querySelector('[data-shop-ledger-pane]') as HTMLElement;
  const ledgerTabLabelEl = root.querySelector('[data-ledger-tab-label]') as HTMLElement;
  const datalistEl = root.querySelector('[data-shop-datalist]') as HTMLDataListElement;
  const beansDatalistEl = root.querySelector('[data-shop-beans-datalist]') as HTMLDataListElement;

  const shopNameEl = root.querySelector('#bt-shop-name') as HTMLInputElement;
  const shopMemoryStripEl = root.querySelector('[data-shop-memory-strip]') as HTMLElement;
  const recentVisitsEl = root.querySelector('[data-shop-recent-visits]') as HTMLElement;
  const menuNameEl = root.querySelector('#bt-shop-menu') as HTMLInputElement;
  const beansEl = root.querySelector('#bt-shop-beans') as HTMLInputElement;
  const cityEl = root.querySelector('#bt-shop-city') as HTMLInputElement;
  const regionEl = root.querySelector('#bt-shop-region') as HTMLInputElement;
  const countryEl = root.querySelector('#bt-shop-country') as HTMLInputElement;
  const priceEl = root.querySelector('#bt-shop-price') as HTMLInputElement;
  const drinkFilterEl = root.querySelector('#bt-shop-drink-filter') as HTMLInputElement;
  const browseAllDrinksBtn = root.querySelector('#bt-shop-browse-all') as HTMLButtonElement;
  const allDrinksDrawerEl = root.querySelector('[data-shop-all-drinks-drawer]') as HTMLElement;
  const drinkCatTrackEl = root.querySelector('[data-drink-cat-track]') as HTMLElement;
  const drinkCatListEl = root.querySelector('[data-drink-cat-list]') as HTMLElement;
  const drinkFilterResultsEl = root.querySelector('[data-drink-filter-results]') as HTMLElement;
  const sizeGridEl = root.querySelector('[data-shop-size-grid]') as HTMLElement;
  const allSizesBtn = root.querySelector('[data-shop-all-sizes]') as HTMLButtonElement;
  const customSizeWrapEl = root.querySelector('[data-shop-custom-size-wrap]') as HTMLElement;
  const customSizeInputEl = root.querySelector('#bt-shop-custom-oz') as HTMLInputElement;
  const flavorCustomEl = root.querySelector('#bt-shop-flavor-custom') as HTMLInputElement;
  const dateEl = root.querySelector('#bt-shop-date') as HTMLInputElement;
  const notesEl = root.querySelector('#bt-shop-notes') as HTMLTextAreaElement;
  const errorEl = root.querySelector('[data-shop-error]') as HTMLElement;

  const extrasToggleBtn = root.querySelector('[data-shop-extras-toggle]') as HTMLButtonElement;
  const extrasBodyEl = root.querySelector('[data-shop-extras-body]') as HTMLElement;
  const usualsWrapEl = root.querySelector('[data-shop-usuals-wrap]') as HTMLElement;
  const usualsListEl = root.querySelector('[data-shop-usuals-list]') as HTMLElement;
  const frame1MilkWrapEl = root.querySelector('[data-shop-frame1-milk-wrap]') as HTMLElement;
  const frame1ShotsWrapEl = root.querySelector('[data-shop-frame1-shots-wrap]') as HTMLElement;
  const iceWrapEl = root.querySelector('[data-shop-ice-wrap]') as HTMLElement;
  const serveTempWrapEl = root.querySelector('[data-shop-servetemp-wrap]') as HTMLElement;
  const blackCollapseEl = root.querySelector('[data-shop-black-collapse]') as HTMLElement;
  const milkWrapEl = root.querySelector('[data-shop-milk-wrap]') as HTMLElement;
  const foamWrapEl = root.querySelector('[data-shop-foam-wrap]') as HTMLElement;
  const flavorWrapEl = root.querySelector('[data-shop-flavor-wrap]') as HTMLElement;
  const sugarFreeBtn = root.querySelector('[data-shop-sugar-free]') as HTMLButtonElement;
  const ratingLabelEl = root.querySelector('[data-shop-rating-label]') as HTMLElement;

  const locToggleBtn = root.querySelector('[data-shop-loc-toggle]') as HTMLButtonElement;
  const locSummaryEl = root.querySelector('[data-shop-loc-summary]') as HTMLElement;
  const locCtaEl = root.querySelector('[data-shop-loc-cta]') as HTMLElement;
  const locFieldsEl = root.querySelector('[data-shop-loc-fields]') as HTMLElement;
  const pumpsValEl = root.querySelector('[data-shop-pumps-val]') as HTMLElement;
  const ticketEl = root.querySelector('[data-cafe-ticket]') as HTMLElement;
  const ticketBandLabelEl = root.querySelector('[data-ticket-band-label]') as HTMLElement;
  const ticketPriceEl = root.querySelector('[data-ticket-price]') as HTMLElement;
  const ticketTitleEl = root.querySelector('[data-ticket-title]') as HTMLElement;
  const ticketShopEl = root.querySelector('[data-ticket-shop]') as HTMLElement;
  const ticketTagsEl = root.querySelector('[data-ticket-tags]') as HTMLElement;
  const ticketCutawayEl = root.querySelector('[data-ticket-cutaway]') as HTMLElement;
  const shopBeanjaminEl = root.querySelector('[data-shop-beanjamin]') as HTMLImageElement;
  const passportRibbonEl = root.querySelector('[data-passport-ribbon]') as HTMLElement;
  const favToggleBtn = root.querySelector('[data-shop-fav-toggle]') as HTMLButtonElement;
  const favIconEl = root.querySelector('[data-shop-fav-icon]') as HTMLElement;
  const submitLabelEl = root.querySelector('[data-shop-submit-label]') as HTMLElement;
  const cancelEditBtn = root.querySelector('[data-shop-cancel-edit]') as HTMLButtonElement;
  const resetShopBtn = root.querySelector('[data-shop-reset]') as HTMLButtonElement;

  const searchInput = root.querySelector('#bt-shop-search') as HTMLInputElement;
  const ltabDrinksEl = root.querySelector('[data-ltab-drinks]') as HTMLElement;
  const ltabShopsEl = root.querySelector('[data-ltab-shops]') as HTMLElement;
  const ltabFavsEl = root.querySelector('[data-ltab-favs]') as HTMLElement;
  const ledgerListEl = root.querySelector('[data-shop-ledger-list]') as HTMLElement;

  const isBlackCollapsed = (): boolean =>
    BLACK_DRINKS.has(selectedDrink) && !blackExtrasExpanded;

  const resolvedSizeDisplay = (): string => {
    if (selectedSize === 'Custom') {
      const n = Number(customSizeOz.trim());
      if (Number.isFinite(n) && n > 0) {
        return `${Number.isInteger(n) ? String(n) : n.toFixed(1)} oz`;
      }
      return 'Custom';
    }
    return selectedSize;
  };

  const syncLocationRibbon = (): void => {
    const placeParts = [cityEl.value.trim(), regionEl.value.trim()].filter(Boolean);
    const countryPart = placeParts.length === 0 ? countryEl.value.trim() : '';
    const placeLabel = placeParts.length > 0 ? placeParts.join(', ') : countryPart || 'Set location';
    const rawDate = dateEl.value.trim();
    const dateLabel = !rawDate || rawDate === todayIsoDate() ? 'Today' : rawDate;
    locSummaryEl.textContent = `${dateLabel} · ${placeLabel}`;
    locCtaEl.textContent = locationOpen ? 'Done ▴' : 'Change ▾';
  };

  const syncSyrupPumpsUi = (): void => {
    pumpsValEl.textContent = syrupPumps === 1 ? '1 pump' : `${syrupPumps} pumps`;
  };

  const syncDynamicModifiersUi = (): void => {
    const isIced = hotOrIced === 'Iced';
    const blackCollapsed = isBlackCollapsed();
    const support = checkDrinkSupportsMilkAndShots(selectedDrink);
    frame1MilkWrapEl.classList.toggle('kp-hidden', !support.showMilk);
    frame1ShotsWrapEl.classList.toggle('kp-hidden', !support.showShots);
    const activeShotKey =
      extraShots >= 2
        ? 'extra2'
        : extraShots === 1
          ? 'extra1'
          : selectedSize === 'Single'
            ? 'single'
            : 'double';
    root.querySelectorAll<HTMLElement>('[data-shop-frame-shot]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopFrameShot === activeShotKey ? 'true' : 'false');
    });
    iceWrapEl.classList.toggle('kp-hidden', !isIced);
    serveTempWrapEl.classList.toggle('kp-hidden', isIced || COLD_DEFAULT_DRINKS.has(selectedDrink));
    blackCollapseEl.classList.toggle('kp-hidden', !blackCollapsed);
    milkWrapEl.classList.toggle('kp-hidden', blackCollapsed);
    flavorWrapEl.classList.toggle('kp-hidden', blackCollapsed);
    foamWrapEl.classList.toggle('kp-hidden', isIced || blackCollapsed);
    customSizeWrapEl.classList.toggle('kp-hidden', selectedSize !== 'Custom');
  };

  const syncRatingUi = (): void => {
    const val = ratingStars ?? 4;
    overall = overallFromStars(val);
    ratingLabelEl.textContent = `${formatStarScore(val)} · ${overall}`;
    for (let n = 1; n <= 5; n++) {
      const btn = root.querySelector<HTMLButtonElement>(`[data-shop-star="${n}"]`);
      const iconHost = root.querySelector<HTMLElement>(`[data-shop-star-icon="${n}"]`);
      if (!btn || !iconHost) continue;
      const isFull = val >= n;
      const isHalf = !isFull && val >= n - 0.5;
      btn.classList.toggle('is-lit', isFull || isHalf);
      btn.setAttribute('aria-pressed', isFull || isHalf ? 'true' : 'false');
      iconHost.innerHTML = renderUiIcon(
        isFull ? 'starFilled' : isHalf ? 'starHalf' : 'starEmpty',
        { size: 18 },
      );
    }
  };

  const syncTicketPreview = (): void => {
    ticketEl.dataset.ticketTemp = hotOrIced;
    ticketBandLabelEl.textContent = `CAFÉ ORDER SLIP · ${hotOrIced.toUpperCase()}`;
    const priceRaw = priceEl.value.trim();
    const priceNum = priceRaw ? Number(priceRaw) : NaN;
    const sym = latestVm?.shopHomePlace?.currency || '$';
    const pricePart = Number.isFinite(priceNum) && priceNum >= 0 ? `${sym}${priceNum.toFixed(2)}` : '';
    ticketPriceEl.textContent = [resolvedSizeDisplay(), pricePart].filter(Boolean).join(' · ');

    const menu = menuNameEl.value.trim();
    ticketTitleEl.textContent = menu ? `${menu} (${selectedDrink})` : selectedDrink;

    const shop = shopNameEl.value.trim();
    const loc = [cityEl.value.trim(), regionEl.value.trim()].filter(Boolean).join(', ');
    ticketShopEl.textContent = shop
      ? [shop, loc].filter(Boolean).join(' · ')
      : loc
        ? `At a café in ${loc}`
        : 'Type your shop & tap drink options to build your slip';

    const specs: string[] = [];
    if (selectedCaffeine !== 'Regular') specs.push(selectedCaffeine);
    if (selectedMilk !== 'Black / None') {
      specs.push(/milk|breve|cream/i.test(selectedMilk) ? selectedMilk : `${selectedMilk} Milk`);
    }
    if (hotOrIced === 'Iced' && selectedIceLevel !== 'Regular Ice') specs.push(selectedIceLevel);
    if (hotOrIced === 'Hot' && selectedServeTemp !== 'Hot') specs.push(selectedServeTemp);
    if (hotOrIced === 'Hot' && !isBlackCollapsed() && selectedFoam !== 'Regular') specs.push(selectedFoam);
    if (extraShots > 0) specs.push(`+${extraShots} Shot${extraShots > 1 ? 's' : ''}`);
    if (sugarFree) specs.push('Sugar-Free');
    if (selectedSweetnessLevel !== 'Regular') specs.push(selectedSweetnessLevel);
    if (syrupPumps > 0) specs.push(syrupPumps === 1 ? '1 pump' : `${syrupPumps} pumps`);
    const customF = flavorCustomEl.value.trim();
    for (const fl of [...selectedFlavors, ...(customF ? [customF] : [])].slice(0, 3)) {
      specs.push(fl);
    }

    const tags: string[] = [];
    if (specs.length > 0) {
      tags.push(`<span class="bt-cafe-spec-line bt-tnum">${escapeHtml(specs.join(' · '))}</span>`);
    }
    const stampCls =
      overall.toLowerCase() === 'good'
        ? 'bt-rubber-stamp--good'
        : overall.toLowerCase() === 'not good'
          ? 'bt-rubber-stamp--alert'
          : '';
    const stampCopy =
      ratingStars !== null
        ? `${renderUiIcon('starFilled', { size: 13 })} ${escapeHtml(formatStarScore(ratingStars))} · ${escapeHtml(overall.toUpperCase())}`
        : escapeHtml(overall.toUpperCase());
    tags.push(`<span class="bt-rubber-stamp ${stampCls} bt-tnum">${stampCopy}</span>`);
    if (isFavorite) {
      tags.push(`<span class="kp-ticket kp-ticket--yuzu">${renderUiIcon('starFilled', { size: 13 })} Favorite</span>`);
    }
    ticketTagsEl.innerHTML = tags.join('');
    ticketCutawayEl.innerHTML = renderCafeDrinkCutawaySvg({
      drink: selectedDrink,
      milk: selectedMilk,
      hotOrIced,
      foam: selectedFoam,
      extraShots,
      size: 62,
      clipIdSuffix: 'cafe-slip-hero',
    });
    shopBeanjaminEl.src =
      isFavorite || (ratingStars !== null && ratingStars >= 4.5)
        ? './art/beanjamin/celebrate.png'
        : ratingStars !== null && ratingStars <= 2
          ? './art/beanjamin/think.png'
          : './art/beanjamin/mug.png';
    syncLocationRibbon();
    renderShopMemoryStrip();
  };

  const getAllDrinks = (): readonly ShopDrinkRecord[] =>
    latestVm?.shopDrinks ?? localDrinksFallback;

  const syncModeUi = (): void => {
    root.querySelectorAll<HTMLElement>('[data-shop-mode]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopMode === mode ? 'true' : 'false');
    });
    formEl.classList.toggle('kp-hidden', mode !== 'log');
    ledgerPaneEl.classList.toggle('kp-hidden', mode !== 'ledger');
  };

  const syncFavoriteButton = (): void => {
    favToggleBtn.setAttribute('aria-pressed', isFavorite ? 'true' : 'false');
    favToggleBtn.classList.toggle('bt-btn--gold', isFavorite);
    favIconEl.innerHTML = renderUiIcon(isFavorite ? 'starFilled' : 'starEmpty', { size: 18 });
  };

  const syncHomePlacePrefill = (vm: UiViewModel): void => {
    const fallbackPlace = extractHomePlace(vm.shopDrinks ?? []);
    const city = vm.shopHomePlace?.city?.trim() || fallbackPlace.city;
    const region = vm.shopHomePlace?.region?.trim() || fallbackPlace.region;
    const country = vm.shopHomePlace?.country?.trim() || fallbackPlace.country;

    if (!cityDirty && !cityEl.value.trim() && city) cityEl.value = city;
    if (!regionDirty && !regionEl.value.trim() && region) regionEl.value = region;
    if (!countryDirty && !countryEl.value.trim() && country) countryEl.value = country;
    syncTicketPreview();
  };

  const renderSizeChoices = (): void => {
    const isPureShot =
      selectedDrink === 'Espresso' || selectedDrink === 'Ristretto' || selectedDrink === 'Lungo';
    const compactSet = isPureShot
      ? ['Single', 'Double', 'Triple', 'Quad', '4 oz', 'Custom']
      : ['6 oz', '8 oz', '12 oz', '16 oz', '20 oz', 'Custom'];
    const sizesToShow = showAllSizes
      ? SPECIALTY_SIZES
      : compactSet.includes(selectedSize)
        ? compactSet
        : [...compactSet.slice(0, 5), selectedSize, 'Custom'];

    allSizesBtn.setAttribute('aria-expanded', showAllSizes ? 'true' : 'false');
    allSizesBtn.textContent = showAllSizes ? 'Common sizes' : 'All 12 sizes';

    sizeGridEl.innerHTML = sizesToShow
      .map(
        (sz) =>
          `<button type="button" class="bt-shop-drink-btn bt-tnum" data-shop-size="${escapeHtml(sz)}" aria-pressed="${sz === selectedSize ? 'true' : 'false'}">${sz === 'Custom' ? 'Custom oz' : `${renderCupSizeSvg(sz)}${escapeHtml(sz)}`}</button>`,
      )
      .join('');
  };

  const renderDrinkFilterView = (): void => {
    const q = drinkFilterQuery.trim().toLowerCase();
    if (!q) {
      drinkCatTrackEl.classList.remove('kp-hidden');
      drinkCatListEl.classList.remove('kp-hidden');
      drinkFilterResultsEl.classList.add('kp-hidden');

      const grp =
        SPECIALTY_DRINK_GROUPS.find((g) => g.cat === activeDrinkCat) ?? SPECIALTY_DRINK_GROUPS[0];
      const maxCompact = 8;
      const canCollapse = grp.drinks.length > maxCompact;
      const drinksToShow =
        canCollapse && !showAllCategoryDrinks
          ? grp.drinks.filter((d, i) => i < maxCompact || d === selectedDrink)
          : grp.drinks;
      const moreBtn = canCollapse
        ? `<button type="button" class="bt-shop-drink-btn" data-shop-more-drinks="1" aria-expanded="${showAllCategoryDrinks ? 'true' : 'false'}">${showAllCategoryDrinks ? 'Fewer' : `+ ${grp.drinks.length - drinksToShow.length} more`}</button>`
        : '';

      drinkCatListEl.innerHTML =
        drinksToShow
          .map(
            (drink) =>
              `<button type="button" class="bt-shop-drink-btn" data-shop-drink="${escapeHtml(drink)}" aria-pressed="${drink === selectedDrink ? 'true' : 'false'}">${renderDrinkCupSvg(drink)}<span>${escapeHtml(drink)}</span></button>`,
          )
          .join('') + moreBtn;
      return;
    }

    drinkCatTrackEl.classList.add('kp-hidden');
    drinkCatListEl.classList.add('kp-hidden');
    drinkFilterResultsEl.classList.remove('kp-hidden');

    const matches = ALL_SPECIALTY_DRINKS.filter((drink) => drink.toLowerCase().includes(q));
    if (matches.length === 0) {
      drinkFilterResultsEl.innerHTML =
        '<p class="kp-hint" style="padding:6px 2px;">No drink matches that filter. Clear search to browse all 35 drinks.</p>';
      return;
    }

    drinkFilterResultsEl.innerHTML = matches
      .map(
        (drink) =>
          `<button type="button" class="bt-shop-drink-btn" data-shop-drink="${escapeHtml(drink)}" aria-pressed="${drink === selectedDrink ? 'true' : 'false'}">${renderDrinkCupSvg(drink)}<span>${escapeHtml(drink)}</span></button>`,
      )
      .join('');
  };

  const renderShopMemoryStrip = (): void => {
    const typed = shopNameEl.value.trim();
    if (typed.length < 2) {
      shopMemoryStripEl.classList.add('kp-hidden');
      shopMemoryStripEl.innerHTML = '';
      return;
    }
    const low = typed.toLowerCase();
    const real = getAllDrinks().filter((d) => !isShopHomeRow(d) && d.shop?.trim());
    const matches = real.filter((d) => {
      const s = d.shop.trim().toLowerCase();
      return s === low || s.includes(low) || low.includes(s);
    });
    if (matches.length === 0) {
      shopMemoryStripEl.classList.add('kp-hidden');
      shopMemoryStripEl.innerHTML = '';
      return;
    }
    const canonicalShop = matches[0].shop.trim();
    const latestFirst = [...matches].reverse().slice(0, 4);
    shopMemoryStripEl.classList.remove('kp-hidden');
    shopMemoryStripEl.innerHTML = `
      <div class="bt-shop-memory-strip__head">
        <strong>Your Past Visits at ${escapeHtml(canonicalShop)}</strong>
        <span class="kp-hint bt-tnum">${matches.length} ${matches.length === 1 ? 'drink' : 'drinks'}</span>
      </div>
      <div class="bt-shop-memory-strip__list">
        ${latestFirst
          .map((d, i) => {
            const ratingStr = readExtra(d, 'rating');
            const ratingNum = ratingStr ? Number(ratingStr) : d.overall?.toLowerCase() === 'not good' ? 2 : 4;
            const isSkip = (Number.isFinite(ratingNum) && ratingNum <= 2.5) || d.orderAgain?.toLowerCase() === 'no';
            const milkBit =
              d.milk && d.milk !== 'Black / None' && d.milk !== 'None / Black' ? `${d.milk} ` : '';
            const priceBit =
              typeof d.price === 'number' && Number.isFinite(d.price)
                ? ` (${d.currency || '$'}${d.price.toFixed(2)})`
                : '';
            const label = `${d.hotOrIced === 'Iced' ? 'Iced ' : ''}${milkBit}${d.drink || 'Drink'}${priceBit}`;
            const rowKey = getShopDrinkId(d, i);
            return `
              <div class="bt-shop-memory-row">
                <span class="bt-shop-memory-row__info bt-tnum">
                  <span class="bt-shop-memory-star">${ratingStr ? `&#9733; ${escapeHtml(ratingStr)}` : escapeHtml(d.overall || 'Logged')}</span>
                  <span>${escapeHtml(label)}</span>
                </span>
                ${
                  isSkip
                    ? '<span class="bt-shop-memory-skip">Skip</span>'
                    : `<button type="button" class="bt-shop-memory-prefill" data-shop-prefill-id="${escapeHtml(rowKey)}">Log Again</button>`
                }
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  };

  const renderRecentVisitsPreview = (): void => {
    const real = getAllDrinks().filter((d) => !isShopHomeRow(d) && d.shop?.trim());
    if (real.length === 0) {
      recentVisitsEl.classList.add('kp-hidden');
      recentVisitsEl.innerHTML = '';
      return;
    }
    const recent = [...real].reverse().slice(0, 4);
    recentVisitsEl.classList.remove('kp-hidden');
    recentVisitsEl.innerHTML = `
      <div class="bt-row bt-row--between" style="align-items:center;">
        <strong>Recent Caf&eacute; Visits</strong>
        <button type="button" class="bt-quiet-link" data-shop-mode="ledger">View All (${real.length}) &rarr;</button>
      </div>
      <div class="bt-shop-recent-list">
        ${recent
          .map((d, idx) => {
            const ratingStr = readExtra(d, 'rating');
            const priceBit =
              typeof d.price === 'number' && Number.isFinite(d.price)
                ? `${d.currency || '$'}${d.price.toFixed(2)}`
                : '';
            const rowKey = getShopDrinkId(d, idx);
            return `
              <div class="bt-shop-recent-row">
                <div class="bt-shop-recent-row__copy">
                  <strong>${escapeHtml(d.drink || 'Drink')}</strong>
                  <span class="kp-hint bt-tnum">${escapeHtml([d.shop, priceBit, ratingStr ? `★ ${ratingStr}` : d.overall].filter(Boolean).join(' · '))}</span>
                </div>
                <button type="button" class="bt-btn bt-btn--compact bt-btn--clay" data-shop-prefill-id="${escapeHtml(rowKey)}">Log Again</button>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  };

  const renderLedger = (): void => {
    renderShopMemoryStrip();
    renderRecentVisitsPreview();
    const all = getAllDrinks();
    const realDrinks = all.filter((d) => !isShopHomeRow(d));
    const shops = listVisitedShops(all);
    const favCount = realDrinks.filter(isShopDrinkFavorite).length;

    ledgerTabLabelEl.textContent =
      realDrinks.length > 0 ? `Café Ledger (${realDrinks.length})` : 'Café Ledger';
    ltabDrinksEl.textContent = `Drinks (${realDrinks.length})`;
    ltabShopsEl.textContent = `Shops (${shops.length})`;
    ltabFavsEl.textContent = `Saved (${favCount})`;

    passportRibbonEl.innerHTML = `
      <div class="bt-passport-ribbon__meta bt-tnum">
        <span class="bt-passport-ribbon__kicker">CAFÉ TASTING PASSPORT</span>
        <span class="bt-passport-ribbon__stats">${realDrinks.length} ${realDrinks.length === 1 ? 'stamp' : 'stamps'} &middot; ${shops.length} ${shops.length === 1 ? 'shop' : 'shops'} &middot; ${favCount} ${favCount === 1 ? 'favorite' : 'favorites'}</span>
      </div>
      <span class="bt-rubber-stamp ${realDrinks.length > 0 ? 'bt-rubber-stamp--good' : ''} bt-tnum">${realDrinks.length > 0 ? `STAMP #${realDrinks.length}` : 'READY'}</span>
    `;

    datalistEl.innerHTML = shops
      .map((s) => `<option value="${escapeHtml(s.shop)}"></option>`)
      .join('');

    if (ledgerTab === 'stamps') {
      const allStamps = buildPassportStamps(latestVm?.coffees ?? [], realDrinks);
      const originCount = allStamps.filter((s) => s.kind === 'origin').length;
      const cafeCount = allStamps.filter((s) => s.kind === 'cafe').length;
      const q = ledgerQuery.trim().toLowerCase();
      const visibleStamps = allStamps.filter((s) => {
        if (stampFilter !== 'all' && s.kind !== stampFilter) return false;
        if (q && !`${s.title} ${s.subtitle}`.toLowerCase().includes(q)) return false;
        return true;
      });

      const selectedStamp = visibleStamps.find((s) => s.id === selectedStampId) ?? null;
      let detailHtml = '';
      if (selectedStamp) {
        if (selectedStamp.kind === 'origin') {
          const matchingBags = (latestVm?.coffees ?? []).filter(
            (b) => resolveKnownCoffeeOrigin(b).toLowerCase() === selectedStamp.title.toLowerCase(),
          );
          detailHtml = `
            <div id="bt-shop-stamp-detail" class="bt-stamp-detail" role="region" aria-live="polite">
              <div class="bt-stamp-detail__head">
                <strong>${escapeHtml(selectedStamp.title)} Origin Coffees (${matchingBags.length})</strong>
                <button type="button" class="bt-quiet-link" data-stamp-detail-close="1">Close</button>
              </div>
              <div class="bt-stamp-detail__list">
                ${matchingBags
                  .map(
                    (b) => `
                      <div class="bt-stamp-detail__row">
                        <div class="bt-stamp-detail__copy">
                          <strong>${escapeHtml(b.name || 'Coffee')}</strong>
                          <span class="bt-tnum">${escapeHtml([b.roaster, b.region, b.process && b.process !== 'unknown' ? b.process : ''].filter(Boolean).join(' · '))}</span>
                        </div>
                        <button type="button" class="bt-btn bt-btn--compact bt-btn--terracotta" data-stamp-brew-bag="${escapeHtml(b.id)}">Brew &rarr;</button>
                      </div>
                    `,
                  )
                  .join('')}
              </div>
            </div>
          `;
        } else {
          const matchingDrinks = realDrinks.filter(
            (d) => (d.shop ?? '').trim().toLowerCase() === selectedStamp.title.toLowerCase(),
          );
          detailHtml = `
            <div id="bt-shop-stamp-detail" class="bt-stamp-detail" role="region" aria-live="polite">
              <div class="bt-stamp-detail__head">
                <strong>${escapeHtml(selectedStamp.title)} Visits (${matchingDrinks.length})</strong>
                <button type="button" class="bt-quiet-link" data-stamp-detail-close="1">Close</button>
              </div>
              <div class="bt-stamp-detail__list">
                ${matchingDrinks
                  .slice(0, 8)
                  .map(
                    (d) => `
                      <div class="bt-stamp-detail__row">
                        <div class="bt-stamp-detail__copy">
                          <strong>${escapeHtml(d.drink || 'Drink')}${d.hotOrIced ? ` · ${escapeHtml(d.hotOrIced)}` : ''}</strong>
                          <span class="bt-tnum">${escapeHtml([d.date, typeof d.price === 'number' ? `$${d.price.toFixed(2)}` : '', d.overall].filter(Boolean).join(' · '))}</span>
                        </div>
                        <button type="button" class="bt-btn bt-btn--compact bt-btn--mist" data-log-again-shop="${escapeHtml(d.shop)}" data-log-again-city="${escapeHtml(d.city)}" data-log-again-region="${escapeHtml(d.region)}" data-log-again-country="${escapeHtml(d.country)}">Log Again</button>
                      </div>
                    `,
                  )
                  .join('')}
              </div>
            </div>
          `;
        }
      }

      ledgerListEl.innerHTML = `
        <section id="bt-shop-stamp-book" class="bt-stamp-book" aria-label="Visual Origin and Café Postmark Stamp Book">
          <div class="bt-stamp-book__head">
            <strong class="bt-tnum">${originCount} ${originCount === 1 ? 'Origin' : 'Origins'} &middot; ${cafeCount} ${cafeCount === 1 ? 'Café' : 'Cafés'} Stamped</strong>
            <div class="bt-sliding-track" role="group" aria-label="Filter stamps">
              <button type="button" class="bt-sliding-track__opt" data-stamp-filter="all" aria-pressed="${stampFilter === 'all' ? 'true' : 'false'}">All</button>
              <button type="button" class="bt-sliding-track__opt" data-stamp-filter="origin" aria-pressed="${stampFilter === 'origin' ? 'true' : 'false'}">Origins</button>
              <button type="button" class="bt-sliding-track__opt" data-stamp-filter="cafe" aria-pressed="${stampFilter === 'cafe' ? 'true' : 'false'}">Cafés</button>
            </div>
          </div>
          ${
            visibleStamps.length === 0
              ? `<div class="bt-passport-empty">
                   ${renderPassportEmblemSvg()}
                   <strong>Collect Vintage Coffee Postmarks</strong>
                   <p class="kp-hint">Every origin country you brew and every independent café you visit automatically stamps your passport book here.</p>
                 </div>`
              : `<div class="bt-stamp-book__grid">
                   ${visibleStamps
                     .map((stamp, idx) => {
                       const tiltDeg = (((idx * 7) % 5) - 2) * 1.05;
                       const isSel = stamp.id === selectedStampId;
                       return `
                         <button type="button" class="bt-stamp-cell bt-stamp-cell--${stamp.kind}" data-stamp-select="${escapeHtml(stamp.id)}" data-stamp-kind="${stamp.kind}" aria-pressed="${isSel ? 'true' : 'false'}" style="--stamp-tilt:${tiltDeg.toFixed(2)}deg;">
                           ${renderPostmarkStampSvg(stamp, idx)}
                         </button>
                       `;
                     })
                     .join('')}
                 </div>
                 ${detailHtml || '<p class="kp-hint" style="font-size:0.8rem;text-align:center;">Tap any Origin or Café postmark stamp to inspect its coffees and visits.</p>'}`
          }
        </section>
      `;
      return;
    }

    if (ledgerTab === 'shops') {
      const q = ledgerQuery.trim().toLowerCase();
      const filteredShops = q
        ? shops.filter((s) =>
            `${s.shop} ${s.locationLabel} ${s.topDrinks.join(' ')}`.toLowerCase().includes(q),
          )
        : shops;

      if (filteredShops.length === 0) {
        ledgerListEl.innerHTML = `
          <div class="bt-passport-empty">
            ${renderPassportEmblemSvg()}
            <strong>Your Café Passport is Fresh</strong>
            <p class="kp-hint">Log your first espresso bar or specialty shop drink to stamp your passport.</p>
          </div>
        `;
        return;
      }

      ledgerListEl.innerHTML = filteredShops
        .map(
          (s) => `
            <article class="bt-shop-entry">
              <div class="bt-shop-entry__head">
                <div style="min-width:0;">
                  <div class="bt-shop-entry__title">${escapeHtml(s.shop)}</div>
                  <div class="bt-shop-entry__sub bt-tnum">
                    ${escapeHtml([s.locationLabel, `${s.visitCount} ${s.visitCount === 1 ? 'visit' : 'visits'}`, s.lastVisitDate ? `Last ${s.lastVisitDate}` : ''].filter(Boolean).join(' · '))}
                  </div>
                </div>
                <button type="button" class="bt-btn bt-btn--compact bt-btn--mist" data-log-again-shop="${escapeHtml(s.shop)}" data-log-again-city="${escapeHtml(s.city)}" data-log-again-region="${escapeHtml(s.region)}" data-log-again-country="${escapeHtml(s.country)}">
                  <span>Log another</span>
                </button>
              </div>
              ${s.topDrinks.length > 0 ? `<div class="bt-shop-entry__notes">Usual orders: ${escapeHtml(s.topDrinks.join(', '))}</div>` : ''}
            </article>
          `,
        )
        .join('');
      return;
    }

    const filtered = filterShopDrinks(
      all,
      ledgerQuery,
      ledgerTab === 'favorites' ? 'favorites' : 'drinks',
    );

    if (filtered.length === 0) {
      ledgerListEl.innerHTML =
        ledgerTab === 'favorites'
          ? `<div class="bt-passport-empty">
               ${renderPassportEmblemSvg()}
               <strong>No Starred Drinks Yet</strong>
               <p class="kp-hint">Tap the star on any café drink to pin your go-to orders here.</p>
             </div>`
          : `<div class="bt-passport-empty">
               ${renderPassportEmblemSvg()}
               <strong>Stamp Your First Café Stop</strong>
               <p class="kp-hint">Switch to Log a Drink to record your first specialty shop order.</p>
             </div>`;
      return;
    }

    ledgerListEl.innerHTML = filtered
      .map((d, idx) => {
        const rowId = getShopDrinkId(d, idx);
        const fav = isShopDrinkFavorite(d);
        const title = d.menuName ? `${d.menuName} (${d.drink || 'Drink'})` : d.drink || 'Café drink';
        const loc = [d.city, d.region].filter(Boolean).join(', ');
        const priceStr =
          typeof d.price === 'number' && Number.isFinite(d.price)
            ? `${d.currency || '$'}${d.price.toFixed(2)}`
            : '';
        const meta = [d.shop, loc, d.date, d.hotOrIced, d.size, priceStr]
          .filter(Boolean)
          .join(' · ');

        const caffeineVal = readExtra(d, 'caffeine');
        const iceVal = readExtra(d, 'ice_level', 'iceLevel');
        const serveTempVal = readExtra(d, 'serve_temp', 'serveTemp');
        const foamVal = readExtra(d, 'foam');
        const sugarFreeVal = readExtra(d, 'sugar_free', 'sugarFree').toLowerCase() === 'yes';
        const syrupLevelVal = readExtra(d, 'sweetness_level', 'sweetnessLevel');
        const sweetenerVal = readExtra(d, 'sweetener');
        const ratingVal = readExtra(d, 'rating');

        const mods = [
          d.beans ? `Beans: ${d.beans}` : '',
          caffeineVal ? caffeineVal : '',
          d.milk && d.milk !== 'Black / None' && d.milk !== 'None / Black'
            ? /milk|breve|cream/i.test(d.milk)
              ? d.milk
              : `${d.milk} milk`
            : '',
          iceVal ? iceVal : '',
          serveTempVal ? serveTempVal : '',
          foamVal ? (/foam/i.test(foamVal) ? foamVal : `${foamVal} foam`) : '',
          d.flavor && d.flavor !== 'None' ? d.flavor : '',
          syrupLevelVal ? `Syrup: ${syrupLevelVal}` : '',
          sweetenerVal ? `Sweetener: ${sweetenerVal}` : '',
          d.extraShots ? `+${d.extraShots} ${Number(d.extraShots) === 1 ? 'shot' : 'shots'}` : '',
          d.strength ? `Strength: ${d.strength}` : '',
          d.sweetness ? `Sweetness: ${d.sweetness}` : '',
          d.howOrdered ? d.howOrdered : '',
        ]
          .filter(Boolean)
          .join(' · ');

        const stampHtml = ratingVal
          ? `<span class="bt-rubber-stamp bt-tnum">${renderUiIcon('starFilled', { size: 13 })} ${escapeHtml(ratingVal)} / 5${fav ? ' · FAV' : ''}</span>`
          : fav
            ? `<span class="bt-rubber-stamp">${renderUiIcon('starFilled', { size: 13 })} FAVORITE</span>`
            : d.overall
              ? `<span class="bt-rubber-stamp ${d.overall.toLowerCase() === 'good' ? 'bt-rubber-stamp--good' : d.overall.toLowerCase() === 'not good' ? 'bt-rubber-stamp--alert' : ''}">${escapeHtml(d.overall.toUpperCase())}</span>`
              : '';

        const slipLines: string[] = [];
        if (d.overall && (ratingVal || fav)) {
          slipLines.push(
            `<span class="kp-ticket ${d.overall.toLowerCase() === 'good' ? 'kp-ticket--matcha' : d.overall.toLowerCase() === 'not good' ? 'kp-ticket--alert-text' : ''}">${escapeHtml(d.overall)}</span>`,
          );
        }
        if (d.hotOrIced) {
          slipLines.push(
            `<span class="kp-ticket ${d.hotOrIced === 'Iced' ? 'kp-ticket--iced' : ''}">${escapeHtml(d.hotOrIced)}</span>`,
          );
        }
        if (d.orderAgain) {
          slipLines.push(`<span class="kp-ticket">Order again: ${escapeHtml(d.orderAgain)}</span>`);
        }
        if (d.worthThePrice) {
          slipLines.push(
            `<span class="kp-ticket ${d.worthThePrice.toLowerCase() === 'overpriced' ? 'kp-ticket--alert-text' : ''}">Worth: ${escapeHtml(d.worthThePrice)}</span>`,
          );
        }
        if (sugarFreeVal) {
          slipLines.push('<span class="kp-ticket">Sugar-Free</span>');
        }

        return `
          <article class="bt-shop-entry" data-entry-temp="${escapeHtml(d.hotOrIced || 'Hot')}" data-entry-fav="${fav ? 'true' : 'false'}">
            <div class="bt-shop-entry__head">
              <div style="min-width:0;">
                <div class="bt-shop-entry__title">${escapeHtml(title)}</div>
                <div class="bt-shop-entry__sub bt-tnum">${escapeHtml(meta)}</div>
              </div>
              <div class="bt-row" style="flex-wrap:nowrap;">
                <button type="button" class="bt-icon-action" data-shop-row-edit="${escapeHtml(rowId)}" aria-label="Edit café entry" title="Edit café entry">
                  ${renderUiIcon('edit', { size: 17 })}
                </button>
                <button type="button" class="bt-icon-action ${fav ? 'is-active' : ''}" data-shop-row-fav="${escapeHtml(rowId)}" aria-label="${fav ? 'Remove favorite' : 'Mark favorite'}" aria-pressed="${fav ? 'true' : 'false'}">
                  ${renderUiIcon(fav ? 'starFilled' : 'starEmpty', { size: 18 })}
                </button>
                <button type="button" class="bt-icon-action" data-shop-row-del="${escapeHtml(rowId)}" aria-label="Delete café entry">
                  ${renderUiIcon('trash', { size: 16 })}
                </button>
              </div>
            </div>
            <div class="bt-ledger-meta-bar">
              ${stampHtml}
              ${slipLines.join('<span class="kp-hint" aria-hidden="true">&middot;</span>')}
            </div>
            ${mods ? `<div class="kp-hint" style="font-size:0.8125rem;">${escapeHtml(mods)}</div>` : ''}
            ${d.notes ? `<p class="bt-shop-entry__notes">${escapeHtml(d.notes)}</p>` : ''}
          </article>
        `;
      })
      .join('');
  };

  const syncEditChrome = (): void => {
    const editing = editingRowId !== null;
    submitLabelEl.textContent = editing ? 'Update Café Entry' : 'Stamp Café Ledger';
    cancelEditBtn.classList.toggle('kp-hidden', !editing);
    resetShopBtn.classList.toggle('kp-hidden', editing);
  };

  const syncDrinkCategoryUi = (): void => {
    root.querySelectorAll<HTMLElement>('[data-shop-drink-cat]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopDrinkCat === activeDrinkCat ? 'true' : 'false');
    });
    renderDrinkFilterView();
  };

  const syncBrowseAllDrinksUi = (): void => {
    browseAllDrinksBtn.setAttribute('aria-expanded', browseAllDrinksOpen ? 'true' : 'false');
    allDrinksDrawerEl.classList.toggle('kp-hidden', !browseAllDrinksOpen);
  };

  const syncAllOptionButtons = (): void => {
    const matchedGroup = SPECIALTY_DRINK_GROUPS.find((g) => g.drinks.includes(selectedDrink));
    if (matchedGroup) activeDrinkCat = matchedGroup.cat;
    if (!TOP_10_DRINK_NAMES.has(selectedDrink)) {
      browseAllDrinksOpen = true;
    }
    syncBrowseAllDrinksUi();
    syncDrinkCategoryUi();
    root.querySelectorAll<HTMLElement>('[data-shop-drink]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopDrink === selectedDrink ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shop-temp]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopTemp === hotOrIced ? 'true' : 'false');
    });
    renderSizeChoices();
    root.querySelectorAll<HTMLElement>('[data-shop-milk]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopMilk === selectedMilk ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shop-caffeine]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopCaffeine === selectedCaffeine ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shop-ice]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopIce === selectedIceLevel ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shop-servetemp]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopServetemp === selectedServeTemp ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shop-foam]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopFoam === selectedFoam ? 'true' : 'false');
    });
    sugarFreeBtn.setAttribute('aria-checked', sugarFree ? 'true' : 'false');
    root.querySelectorAll<HTMLElement>('[data-shop-syrup-level]').forEach((b) => {
      b.setAttribute(
        'aria-pressed',
        b.dataset.shopSyrupLevel === selectedSweetnessLevel ? 'true' : 'false',
      );
    });
    root.querySelectorAll<HTMLElement>('[data-shop-sweetener]').forEach((b) => {
      const s = b.dataset.shopSweetener ?? '';
      b.setAttribute('aria-pressed', selectedSweeteners.includes(s) ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shop-flavor]').forEach((b) => {
      const f = b.dataset.shopFlavor ?? '';
      b.setAttribute('aria-pressed', selectedFlavors.includes(f) ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shop-shots]').forEach((b) => {
      b.setAttribute('aria-pressed', Number(b.dataset.shopShots) === extraShots ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shop-strength]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopStrength === strength ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shop-sweetness]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopSweetness === sweetness ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shop-ordered]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopOrdered === howOrdered ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shop-again]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopAgain === orderAgain ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shop-worth]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopWorth === worthThePrice ? 'true' : 'false');
    });
    syncDynamicModifiersUi();
    syncRatingUi();
    syncFavoriteButton();
    syncEditChrome();
    syncTicketPreview();
  };

  const applySmartDefaultsForDrink = (drink: string): void => {
    if (COLD_DEFAULT_DRINKS.has(drink)) {
      hotOrIced = 'Iced';
    } else if (drink === 'Hot Chocolate' || drink === 'Turkish / Cezve') {
      hotOrIced = 'Hot';
    }

    if (!sizeDirty) {
      if (drink === 'Espresso' || drink === 'Ristretto' || drink === 'Lungo') {
        selectedSize = 'Double';
      } else if (
        drink === 'Cortado' ||
        drink === 'Gibraltar' ||
        drink === 'Macchiato' ||
        drink === 'Turkish / Cezve'
      ) {
        selectedSize = '4 oz';
      } else if (drink === 'Cappuccino' || drink === 'Flat White') {
        selectedSize = '6 oz';
      } else {
        selectedSize = '12 oz';
      }
      customSizeOz = '';
      customSizeInputEl.value = '';
    }

    if (!milkDirty) {
      if (BLACK_DRINKS.has(drink)) {
        selectedMilk = 'Black / None';
      } else if (drink === 'Breve') {
        selectedMilk = 'Breve';
      } else if (drink === 'Vietnamese Iced Coffee' || drink === 'Spanish Latte') {
        selectedMilk = 'Condensed Milk';
      } else {
        selectedMilk = 'Whole';
      }
    }

    if (BLACK_DRINKS.has(drink)) {
      if (!milkDirty && selectedFlavors.length === 0 && !flavorCustomEl.value.trim()) {
        blackExtrasExpanded = false;
      }
    } else {
      blackExtrasExpanded = false;
    }
  };

  const startEditingDrink = (record: ShopDrinkRecord, rowId: string): void => {
    editingRowId = rowId;
    shopNameEl.value = record.shop || '';
    menuNameEl.value = record.menuName || '';
    beansEl.value = record.beans || '';
    cityEl.value = record.city || '';
    regionEl.value = record.region || '';
    countryEl.value = record.country || '';
    cityDirty = true;
    regionDirty = true;
    countryDirty = true;
    priceEl.value =
      typeof record.price === 'number' && Number.isFinite(record.price)
        ? String(record.price)
        : '';
    dateEl.value = record.date ? record.date.slice(0, 10) : todayIsoDate();
    notesEl.value = record.notes || '';
    drinkFilterQuery = '';
    drinkFilterEl.value = '';

    selectedDrink = record.drink || 'Latte';
    hotOrIced = /iced/i.test(record.hotOrIced || '') ? 'Iced' : 'Hot';

    const recSize = (record.size || '12 oz').trim();
    if (SPECIALTY_SIZES.includes(recSize) && recSize !== 'Custom') {
      selectedSize = recSize;
      customSizeOz = '';
      customSizeInputEl.value = '';
    } else {
      const m = recSize.match(/(\d+(?:\.\d+)?)/);
      if (m) {
        selectedSize = 'Custom';
        customSizeOz = m[1];
        customSizeInputEl.value = m[1];
      } else {
        selectedSize = '12 oz';
        customSizeOz = '';
        customSizeInputEl.value = '';
      }
    }
    sizeDirty = true;

    selectedMilk = record.milk ? record.milk : 'Black / None';
    milkDirty = true;

    const rawCaff = readExtra(record, 'caffeine');
    selectedCaffeine = CAFFEINE_OPTIONS.includes(rawCaff) ? rawCaff : 'Regular';
    caffeineTouched = Boolean(rawCaff);

    const rawIce = readExtra(record, 'ice_level', 'iceLevel');
    selectedIceLevel = ICE_LEVEL_OPTIONS.includes(rawIce) ? rawIce : 'Regular Ice';
    iceTouched = Boolean(rawIce);

    const rawServe = readExtra(record, 'serve_temp', 'serveTemp');
    selectedServeTemp = SERVE_TEMP_OPTIONS.includes(rawServe) ? rawServe : 'Hot';
    serveTempTouched = Boolean(rawServe);

    const rawFoam = readExtra(record, 'foam');
    selectedFoam = FOAM_OPTIONS.includes(rawFoam) ? rawFoam : 'Regular';
    foamTouched = Boolean(rawFoam);

    sugarFree = readExtra(record, 'sugar_free', 'sugarFree').toLowerCase() === 'yes';

    const rawSyrup = readExtra(record, 'sweetness_level', 'sweetnessLevel');
    selectedSweetnessLevel = SWEETNESS_LEVEL_OPTIONS.includes(rawSyrup) ? rawSyrup : 'Regular';
    syrupLevelTouched = Boolean(rawSyrup);

    const rawSweeteners = readExtra(record, 'sweetener')
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter((s) => SWEETENER_OPTIONS.includes(s));
    selectedSweeteners = rawSweeteners;

    const rawRating = Number(readExtra(record, 'rating'));
    ratingStars =
      Number.isFinite(rawRating) && rawRating >= 0.5 && rawRating <= 5
        ? Math.round(rawRating * 2) / 2
        : record.overall?.toLowerCase() === 'not good'
          ? 2
          : record.overall?.toLowerCase() === 'okay'
            ? 3
            : 4;

    const rawFlavorText = record.flavor || '';
    const pumpMatch = rawFlavorText.match(/\((\d+)\s*pumps?\)/i) ?? rawFlavorText.match(/^(\d+)\s*pumps?$/i);
    syrupPumps = pumpMatch ? Math.max(0, Math.min(6, Number(pumpMatch[1]))) : 0;
    syncSyrupPumpsUi();
    const cleanedFlavorText = rawFlavorText
      .replace(/\(\d+\s*pumps?\)/gi, '')
      .replace(/^\d+\s*pumps?$/gi, '')
      .trim();
    const rawFlavors = cleanedFlavorText
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter((s) => s && s.toLowerCase() !== 'none');
    selectedFlavors = rawFlavors.filter((f) => SPECIALTY_FLAVORS.includes(f));
    const customOnly = rawFlavors.filter((f) => !SPECIALTY_FLAVORS.includes(f));
    flavorCustomEl.value = customOnly.join(', ');

    const parsedShots = Number.parseInt(record.extraShots || '0', 10);
    extraShots = Number.isFinite(parsedShots) ? Math.max(0, Math.min(3, parsedShots)) : 0;
    strength = STRENGTH_OPTIONS.includes(record.strength || '')
      ? (record.strength as string)
      : 'Just right';
    sweetness = SWEETNESS_OPTIONS.includes(record.sweetness || '')
      ? (record.sweetness as string)
      : 'Just right';
    howOrdered = HOW_ORDERED_OPTIONS.includes(record.howOrdered || '')
      ? (record.howOrdered as string)
      : 'In the shop';
    balanceTouched = Boolean(record.strength || record.sweetness || record.howOrdered);
    overall = record.overall || 'Good';
    orderAgain = record.orderAgain || 'Yes';
    worthThePrice = record.worthThePrice || 'Yes';
    isFavorite = isShopDrinkFavorite(record);
    errorEl.classList.add('kp-hidden');

    blackExtrasExpanded =
      BLACK_DRINKS.has(selectedDrink) &&
      (selectedMilk !== 'Black / None' || rawFlavors.length > 0 || Boolean(rawFoam));

    const hasExtras =
      selectedMilk !== 'Black / None' ||
      extraShots > 0 ||
      rawFlavors.length > 0 ||
      Boolean(rawCaff || rawIce || rawServe || rawFoam || rawSyrup || rawSweeteners.length > 0) ||
      sugarFree ||
      balanceTouched;

    extrasOpen = hasExtras;
    extrasToggleBtn.setAttribute('aria-expanded', hasExtras ? 'true' : 'false');
    extrasBodyEl.classList.toggle('kp-hidden', !hasExtras);

    mode = 'log';
    syncModeUi();
    syncAllOptionButtons();
    shopNameEl.focus();
  };

  const resetFormKeepingPlace = (): void => {
    editingRowId = null;
    shopNameEl.value = '';
    menuNameEl.value = '';
    beansEl.value = '';
    priceEl.value = '';
    flavorCustomEl.value = '';
    notesEl.value = '';
    dateEl.value = todayIsoDate();
    drinkFilterQuery = '';
    drinkFilterEl.value = '';
    customSizeOz = '';
    customSizeInputEl.value = '';

    selectedDrink = 'Latte';
    hotOrIced = 'Hot';
    selectedSize = '12 oz';
    selectedMilk = 'Whole';
    selectedCaffeine = 'Regular';
    selectedIceLevel = 'Regular Ice';
    selectedServeTemp = 'Hot';
    selectedFoam = 'Regular';
    sugarFree = false;
    selectedSweetnessLevel = 'Regular';
    syrupPumps = 0;
    syncSyrupPumpsUi();
    selectedSweeteners = [];
    selectedFlavors = [];
    extraShots = 0;
    strength = 'Just right';
    sweetness = 'Just right';
    howOrdered = 'In the shop';
    ratingStars = 4;
    isFavorite = false;
    overall = 'Good';
    orderAgain = 'Yes';
    worthThePrice = 'Yes';

    sizeDirty = false;
    milkDirty = false;
    caffeineTouched = false;
    iceTouched = false;
    serveTempTouched = false;
    foamTouched = false;
    syrupLevelTouched = false;
    balanceTouched = false;
    blackExtrasExpanded = false;
    extrasOpen = false;
    extrasToggleBtn.setAttribute('aria-expanded', 'false');
    extrasBodyEl.classList.add('kp-hidden');
    errorEl.classList.add('kp-hidden');
    syncAllOptionButtons();
  };

  const onSubmit = (ev: Event): void => {
    ev.preventDefault();
    const shop = shopNameEl.value.trim();
    if (!shop) {
      errorEl.textContent = 'Enter the coffee shop name before saving.';
      errorEl.classList.remove('kp-hidden');
      shopNameEl.focus();
      return;
    }
    const priceRaw = priceEl.value.trim();
    const priceNum = priceRaw ? Number(priceRaw) : undefined;
    if (priceNum !== undefined && (!Number.isFinite(priceNum) || priceNum < 0)) {
      errorEl.textContent = 'Price cannot be negative.';
      errorEl.classList.remove('kp-hidden');
      priceEl.focus();
      return;
    }
    if (selectedSize === 'Custom' && customSizeOz.trim()) {
      const customNum = Number(customSizeOz.trim());
      if (!Number.isFinite(customNum) || customNum <= 0 || customNum > 64) {
        errorEl.textContent = 'Custom cup size must be between 1 and 64 oz.';
        errorEl.classList.remove('kp-hidden');
        customSizeInputEl.focus();
        return;
      }
    }
    errorEl.classList.add('kp-hidden');

    const customFlavor = flavorCustomEl.value.trim();
    const pumpSuffix = syrupPumps > 0 ? `${syrupPumps} ${syrupPumps === 1 ? 'pump' : 'pumps'}` : '';
    const baseFlavorTokens = [...selectedFlavors, ...(customFlavor ? [customFlavor] : [])];
    const combinedFlavors =
      baseFlavorTokens.length > 0 && pumpSuffix
        ? `${baseFlavorTokens.join(', ')} (${pumpSuffix})`
        : baseFlavorTokens.length > 0
          ? baseFlavorTokens.join(', ')
          : pumpSuffix;
    const finalSize = resolvedSizeDisplay();
    const shouldSaveBalance = extrasOpen || balanceTouched;

    const payload: ShopDrinkInput = {
      date: dateEl.value.trim() || todayIsoDate(),
      shop,
      city: cityEl.value.trim(),
      region: regionEl.value.trim(),
      country: countryEl.value.trim(),
      drink: selectedDrink,
      menuName: menuNameEl.value.trim(),
      beans: beansEl.value.trim(),
      hotOrIced,
      size: finalSize,
      currency: latestVm?.shopHomePlace?.currency || '$',
      price: priceNum,
      overall,
      orderAgain,
      worthThePrice,
      favorite: isFavorite,
      notes: notesEl.value.trim(),
      milk: selectedMilk === 'Black / None' ? '' : selectedMilk,
      extraShots: extraShots > 0 ? String(extraShots) : '',
      flavor: combinedFlavors,
      strength: shouldSaveBalance ? strength : '',
      sweetness: shouldSaveBalance ? sweetness : '',
      howOrdered: shouldSaveBalance ? howOrdered : '',
      caffeine: selectedCaffeine !== 'Regular' || caffeineTouched ? selectedCaffeine : '',
      iceLevel:
        hotOrIced === 'Iced' && (selectedIceLevel !== 'Regular Ice' || iceTouched)
          ? selectedIceLevel
          : '',
      serveTemp:
        hotOrIced === 'Hot' && (selectedServeTemp !== 'Hot' || serveTempTouched)
          ? selectedServeTemp
          : '',
      foam:
        hotOrIced === 'Hot' &&
        !isBlackCollapsed() &&
        (selectedFoam !== 'Regular' || foamTouched)
          ? selectedFoam
          : '',
      sugarFree,
      sweetnessLevel:
        selectedSweetnessLevel !== 'Regular' || syrupLevelTouched
          ? selectedSweetnessLevel
          : '',
      sweetener: selectedSweeteners.join(', '),
      rating: ratingStars ?? undefined,
    };

    if (editingRowId && actions.onUpdateShopDrink) {
      actions.onUpdateShopDrink(editingRowId, payload);
    } else if (editingRowId) {
      localDrinksFallback = localDrinksFallback.map((d, idx) =>
        getShopDrinkId(d, idx) === editingRowId
          ? {
              ...d,
              date: payload.date ?? d.date,
              shop: payload.shop,
              city: payload.city ?? '',
              region: payload.region ?? '',
              country: payload.country ?? '',
              drink: payload.drink,
              menuName: payload.menuName ?? '',
              hotOrIced: payload.hotOrIced ?? 'Hot',
              size: payload.size ?? '',
              price: payload.price,
              overall: payload.overall ?? '',
              beans: payload.beans ?? '',
              orderAgain: payload.orderAgain ?? '',
              worthThePrice: payload.worthThePrice ?? '',
              favorite: payload.favorite ? 'yes' : '',
              notes: payload.notes ?? '',
              milk: payload.milk ?? '',
              extraShots: payload.extraShots ?? '',
              flavor: payload.flavor ?? '',
              howOrdered: payload.howOrdered ?? '',
              strength: payload.strength ?? '',
              sweetness: payload.sweetness ?? '',
              rawExtra: buildLocalRawExtra(d.rawExtra, payload),
            }
          : d,
      );
    } else if (actions.onSaveShopDrink) {
      actions.onSaveShopDrink(payload);
      actions.onPlayPassportStampThud?.();
    } else {
      localDrinksFallback = [
        ...localDrinksFallback,
        {
          row: `drink-${Date.now()}`,
          date: payload.date ?? '',
          shop: payload.shop,
          city: payload.city ?? '',
          region: payload.region ?? '',
          country: payload.country ?? '',
          drink: payload.drink,
          menuName: payload.menuName ?? '',
          hotOrIced: payload.hotOrIced ?? 'Hot',
          size: payload.size ?? '',
          amount: '',
          unit: 'oz',
          currency: payload.currency ?? '$',
          price: payload.price,
          overall: payload.overall ?? '',
          beans: payload.beans ?? '',
          orderAgain: payload.orderAgain ?? '',
          worthThePrice: payload.worthThePrice ?? '',
          favorite: payload.favorite ? 'yes' : '',
          notes: payload.notes ?? '',
          milk: payload.milk ?? '',
          extraShots: payload.extraShots ?? '',
          flavor: payload.flavor ?? '',
          howOrdered: payload.howOrdered ?? '',
          strength: payload.strength ?? '',
          sweetness: payload.sweetness ?? '',
          rawExtra: buildLocalRawExtra(undefined, payload),
        },
      ];
    }

    resetFormKeepingPlace();
    mode = 'ledger';
    ledgerTab = 'drinks';
    syncModeUi();
    renderLedger();
  };

  const onSearch = (): void => {
    ledgerQuery = searchInput.value;
    renderLedger();
  };

  const onDrinkFilterInput = (): void => {
    drinkFilterQuery = drinkFilterEl.value;
    renderDrinkFilterView();
  };

  const onCustomSizeInput = (): void => {
    customSizeOz = customSizeInputEl.value;
    sizeDirty = true;
    syncTicketPreview();
  };

  const onCityInput = (): void => {
    cityDirty = true;
    syncTicketPreview();
  };
  const onRegionInput = (): void => {
    regionDirty = true;
    syncTicketPreview();
  };
  const onCountryInput = (): void => {
    countryDirty = true;
    syncTicketPreview();
  };
  const onTicketTextInput = (): void => {
    syncTicketPreview();
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    const modeBtn = target.closest<HTMLElement>('[data-shop-mode]');
    if (modeBtn && (modeBtn.dataset.shopMode === 'log' || modeBtn.dataset.shopMode === 'ledger')) {
      mode = modeBtn.dataset.shopMode;
      syncModeUi();
      if (mode === 'ledger') renderLedger();
      return;
    }

    if (target.closest('[data-shop-loc-toggle]')) {
      locationOpen = !locationOpen;
      locToggleBtn.setAttribute('aria-expanded', locationOpen ? 'true' : 'false');
      locFieldsEl.classList.toggle('kp-hidden', !locationOpen);
      syncLocationRibbon();
      if (locationOpen) cityEl.focus();
      return;
    }

    const prefillBtn = target.closest<HTMLElement>('[data-shop-prefill-id]');
    if (prefillBtn?.dataset.shopPrefillId) {
      const targetId = prefillBtn.dataset.shopPrefillId;
      const all = getAllDrinks().filter((d) => !isShopHomeRow(d));
      const match =
        all.find((d, i) => getShopDrinkId(d, i) === targetId) ??
        [...all].reverse().find((d, i) => getShopDrinkId(d, i) === targetId);
      if (match) {
        shopNameEl.value = match.shop || '';
        selectedDrink = match.drink || 'Latte';
        hotOrIced = /iced/i.test(match.hotOrIced || '') ? 'Iced' : 'Hot';
        if (match.milk) {
          selectedMilk = match.milk;
          milkDirty = true;
        }
        if (match.size && SPECIALTY_SIZES.includes(match.size)) {
          selectedSize = match.size;
          sizeDirty = true;
        }
        if (typeof match.price === 'number' && Number.isFinite(match.price)) {
          priceEl.value = String(match.price);
        }
        syncAllOptionButtons();
        formEl.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      }
      return;
    }

    if (target.closest('[data-shop-browse-all]')) {
      browseAllDrinksOpen = !browseAllDrinksOpen;
      syncBrowseAllDrinksUi();
      if (browseAllDrinksOpen) drinkFilterEl.focus();
      return;
    }

    if (target.closest('[data-shop-more-drinks]')) {
      showAllCategoryDrinks = !showAllCategoryDrinks;
      renderDrinkFilterView();
      return;
    }

    if (target.closest('[data-shop-all-sizes]')) {
      showAllSizes = !showAllSizes;
      renderSizeChoices();
      return;
    }

    const drinkCatBtn = target.closest<HTMLElement>('[data-shop-drink-cat]');
    if (
      drinkCatBtn &&
      (drinkCatBtn.dataset.shopDrinkCat === 'espresso' ||
        drinkCatBtn.dataset.shopDrinkCat === 'filter' ||
        drinkCatBtn.dataset.shopDrinkCat === 'cold')
    ) {
      activeDrinkCat = drinkCatBtn.dataset.shopDrinkCat;
      showAllCategoryDrinks = false;
      syncDrinkCategoryUi();
      return;
    }

    const drinkBtn = target.closest<HTMLElement>('[data-shop-drink]');
    if (drinkBtn && drinkBtn.dataset.shopDrink) {
      selectedDrink = drinkBtn.dataset.shopDrink;
      applySmartDefaultsForDrink(selectedDrink);
      syncAllOptionButtons();
      return;
    }

    const tempBtn = target.closest<HTMLElement>('[data-shop-temp]');
    if (tempBtn && (tempBtn.dataset.shopTemp === 'Hot' || tempBtn.dataset.shopTemp === 'Iced')) {
      hotOrIced = tempBtn.dataset.shopTemp;
      root.querySelectorAll<HTMLElement>('[data-shop-temp]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopTemp === hotOrIced ? 'true' : 'false');
      });
      syncDynamicModifiersUi();
      syncTicketPreview();
      return;
    }

    const sizeBtn = target.closest<HTMLElement>('[data-shop-size]');
    if (sizeBtn && sizeBtn.dataset.shopSize) {
      selectedSize = sizeBtn.dataset.shopSize;
      sizeDirty = true;
      root.querySelectorAll<HTMLElement>('[data-shop-size]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopSize === selectedSize ? 'true' : 'false');
      });
      syncDynamicModifiersUi();
      if (selectedSize === 'Custom') customSizeInputEl.focus();
      syncTicketPreview();
      return;
    }

    if (target.closest('[data-shop-extras-toggle]')) {
      extrasOpen = !extrasOpen;
      extrasToggleBtn.setAttribute('aria-expanded', extrasOpen ? 'true' : 'false');
      extrasBodyEl.classList.toggle('kp-hidden', !extrasOpen);
      return;
    }

    if (target.closest('[data-shop-black-expand]')) {
      blackExtrasExpanded = true;
      syncDynamicModifiersUi();
      return;
    }

    const caffBtn = target.closest<HTMLElement>('[data-shop-caffeine]');
    if (caffBtn && caffBtn.dataset.shopCaffeine) {
      selectedCaffeine = caffBtn.dataset.shopCaffeine;
      caffeineTouched = true;
      root.querySelectorAll<HTMLElement>('[data-shop-caffeine]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopCaffeine === selectedCaffeine ? 'true' : 'false');
      });
      syncTicketPreview();
      return;
    }

    const iceBtn = target.closest<HTMLElement>('[data-shop-ice]');
    if (iceBtn && iceBtn.dataset.shopIce) {
      selectedIceLevel = iceBtn.dataset.shopIce;
      iceTouched = true;
      root.querySelectorAll<HTMLElement>('[data-shop-ice]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopIce === selectedIceLevel ? 'true' : 'false');
      });
      syncTicketPreview();
      return;
    }

    const serveTempBtn = target.closest<HTMLElement>('[data-shop-servetemp]');
    if (serveTempBtn && serveTempBtn.dataset.shopServetemp) {
      selectedServeTemp = serveTempBtn.dataset.shopServetemp;
      serveTempTouched = true;
      root.querySelectorAll<HTMLElement>('[data-shop-servetemp]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopServetemp === selectedServeTemp ? 'true' : 'false');
      });
      syncTicketPreview();
      return;
    }

    const foamBtn = target.closest<HTMLElement>('[data-shop-foam]');
    if (foamBtn && foamBtn.dataset.shopFoam) {
      selectedFoam = foamBtn.dataset.shopFoam;
      foamTouched = true;
      root.querySelectorAll<HTMLElement>('[data-shop-foam]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopFoam === selectedFoam ? 'true' : 'false');
      });
      syncTicketPreview();
      return;
    }

    const milkBtn = target.closest<HTMLElement>('[data-shop-milk]');
    if (milkBtn && milkBtn.dataset.shopMilk) {
      selectedMilk = milkBtn.dataset.shopMilk;
      milkDirty = true;
      root.querySelectorAll<HTMLElement>('[data-shop-milk]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopMilk === selectedMilk ? 'true' : 'false');
      });
      syncTicketPreview();
      return;
    }

    const pumpBtn = target.closest<HTMLElement>('[data-shop-pump-delta]');
    if (pumpBtn?.dataset.shopPumpDelta) {
      const delta = Number(pumpBtn.dataset.shopPumpDelta);
      syrupPumps = Math.max(0, Math.min(6, syrupPumps + delta));
      syncSyrupPumpsUi();
      syncTicketPreview();
      return;
    }

    const flavorBtn = target.closest<HTMLElement>('[data-shop-flavor]');
    if (flavorBtn && flavorBtn.dataset.shopFlavor) {
      const f = flavorBtn.dataset.shopFlavor;
      if (selectedFlavors.includes(f)) {
        selectedFlavors = selectedFlavors.filter((item) => item !== f);
      } else {
        selectedFlavors = [...selectedFlavors, f];
      }
      flavorBtn.setAttribute('aria-pressed', selectedFlavors.includes(f) ? 'true' : 'false');
      syncTicketPreview();
      return;
    }

    if (target.closest('[data-shop-sugar-free]')) {
      sugarFree = !sugarFree;
      sugarFreeBtn.setAttribute('aria-checked', sugarFree ? 'true' : 'false');
      syncTicketPreview();
      return;
    }

    const syrupBtn = target.closest<HTMLElement>('[data-shop-syrup-level]');
    if (syrupBtn && syrupBtn.dataset.shopSyrupLevel) {
      selectedSweetnessLevel = syrupBtn.dataset.shopSyrupLevel;
      syrupLevelTouched = true;
      root.querySelectorAll<HTMLElement>('[data-shop-syrup-level]').forEach((b) => {
        b.setAttribute(
          'aria-pressed',
          b.dataset.shopSyrupLevel === selectedSweetnessLevel ? 'true' : 'false',
        );
      });
      syncTicketPreview();
      return;
    }

    const sweetenerBtn = target.closest<HTMLElement>('[data-shop-sweetener]');
    if (sweetenerBtn && sweetenerBtn.dataset.shopSweetener) {
      const s = sweetenerBtn.dataset.shopSweetener;
      if (selectedSweeteners.includes(s)) {
        selectedSweeteners = selectedSweeteners.filter((item) => item !== s);
      } else {
        selectedSweeteners = [...selectedSweeteners, s];
      }
      sweetenerBtn.setAttribute('aria-pressed', selectedSweeteners.includes(s) ? 'true' : 'false');
      syncTicketPreview();
      return;
    }

    const shotBtn = target.closest<HTMLElement>('[data-shop-shots]');
    if (shotBtn && shotBtn.dataset.shopShots !== undefined) {
      extraShots = Number(shotBtn.dataset.shopShots);
      root.querySelectorAll<HTMLElement>('[data-shop-shots]').forEach((b) => {
        b.setAttribute('aria-pressed', Number(b.dataset.shopShots) === extraShots ? 'true' : 'false');
      });
      syncTicketPreview();
      return;
    }

    const strBtn = target.closest<HTMLElement>('[data-shop-strength]');
    if (strBtn && strBtn.dataset.shopStrength) {
      strength = strBtn.dataset.shopStrength;
      balanceTouched = true;
      root.querySelectorAll<HTMLElement>('[data-shop-strength]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopStrength === strength ? 'true' : 'false');
      });
      return;
    }

    const swtBtn = target.closest<HTMLElement>('[data-shop-sweetness]');
    if (swtBtn && swtBtn.dataset.shopSweetness) {
      sweetness = swtBtn.dataset.shopSweetness;
      balanceTouched = true;
      root.querySelectorAll<HTMLElement>('[data-shop-sweetness]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopSweetness === sweetness ? 'true' : 'false');
      });
      return;
    }

    const ordBtn = target.closest<HTMLElement>('[data-shop-ordered]');
    if (ordBtn && ordBtn.dataset.shopOrdered) {
      howOrdered = ordBtn.dataset.shopOrdered;
      balanceTouched = true;
      root.querySelectorAll<HTMLElement>('[data-shop-ordered]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopOrdered === howOrdered ? 'true' : 'false');
      });
      return;
    }

    const starBtn = target.closest<HTMLElement>('[data-shop-star]');
    if (starBtn && starBtn.dataset.shopStar) {
      const n = Number(starBtn.dataset.shopStar);
      if (Number.isFinite(n) && n >= 1 && n <= 5) {
        ratingStars = ratingStars === n ? Math.max(0.5, n - 0.5) : n;
        syncRatingUi();
        syncTicketPreview();
      }
      return;
    }

    const againBtn = target.closest<HTMLElement>('[data-shop-again]');
    if (againBtn && againBtn.dataset.shopAgain) {
      orderAgain = againBtn.dataset.shopAgain;
      root.querySelectorAll<HTMLElement>('[data-shop-again]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopAgain === orderAgain ? 'true' : 'false');
      });
      return;
    }

    const worthBtn = target.closest<HTMLElement>('[data-shop-worth]');
    if (worthBtn && worthBtn.dataset.shopWorth) {
      worthThePrice = worthBtn.dataset.shopWorth;
      root.querySelectorAll<HTMLElement>('[data-shop-worth]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopWorth === worthThePrice ? 'true' : 'false');
      });
      return;
    }

    if (target.closest('[data-shop-fav-toggle]')) {
      isFavorite = !isFavorite;
      syncFavoriteButton();
      syncTicketPreview();
      return;
    }

    if (target.closest('[data-shop-cancel-edit]')) {
      resetFormKeepingPlace();
      mode = 'ledger';
      syncModeUi();
      renderLedger();
      return;
    }

    if (target.closest('[data-shop-reset]')) {
      resetFormKeepingPlace();
      return;
    }

    const stampSelectBtn = target.closest<HTMLElement>('[data-stamp-select]');
    if (stampSelectBtn?.dataset.stampSelect) {
      const sid = stampSelectBtn.dataset.stampSelect;
      selectedStampId = selectedStampId === sid ? null : sid;
      actions.onPlayPassportStampThud?.();
      renderLedger();
      return;
    }

    if (target.closest('[data-stamp-detail-close]')) {
      selectedStampId = null;
      renderLedger();
      return;
    }

    const stampBrewBagBtn = target.closest<HTMLElement>('[data-stamp-brew-bag]');
    if (stampBrewBagBtn?.dataset.stampBrewBag) {
      actions.onSelectCoffee(stampBrewBagBtn.dataset.stampBrewBag, 'gear');
      return;
    }

    const stampFilterBtn = target.closest<HTMLElement>('[data-stamp-filter]');
    if (
      stampFilterBtn &&
      (stampFilterBtn.dataset.stampFilter === 'all' ||
        stampFilterBtn.dataset.stampFilter === 'origin' ||
        stampFilterBtn.dataset.stampFilter === 'cafe')
    ) {
      stampFilter = stampFilterBtn.dataset.stampFilter;
      renderLedger();
      return;
    }

    const ltabBtn = target.closest<HTMLElement>('[data-ledger-tab]');
    if (
      ltabBtn &&
      (ltabBtn.dataset.ledgerTab === 'drinks' ||
        ltabBtn.dataset.ledgerTab === 'shops' ||
        ltabBtn.dataset.ledgerTab === 'favorites' ||
        ltabBtn.dataset.ledgerTab === 'stamps')
    ) {
      ledgerTab = ltabBtn.dataset.ledgerTab;
      if (ledgerTab === 'stamps') {
        actions.onPlayPassportStampThud?.();
      }
      root.querySelectorAll<HTMLElement>('[data-ledger-tab]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.ledgerTab === ledgerTab ? 'true' : 'false');
      });
      renderLedger();
      return;
    }

    const logAgainBtn = target.closest<HTMLElement>('[data-log-again-shop]');
    if (logAgainBtn) {
      shopNameEl.value = logAgainBtn.dataset.logAgainShop ?? '';
      if (logAgainBtn.dataset.logAgainCity) {
        cityEl.value = logAgainBtn.dataset.logAgainCity;
        cityDirty = true;
      }
      if (logAgainBtn.dataset.logAgainRegion) {
        regionEl.value = logAgainBtn.dataset.logAgainRegion;
        regionDirty = true;
      }
      if (logAgainBtn.dataset.logAgainCountry) {
        countryEl.value = logAgainBtn.dataset.logAgainCountry;
        countryDirty = true;
      }
      mode = 'log';
      syncModeUi();
      syncTicketPreview();
      drinkFilterEl.focus();
      return;
    }

    const moreMilksBtn = target.closest('[data-shop-more-milks]');
    if (moreMilksBtn) {
      extrasOpen = true;
      blackExtrasExpanded = true;
      extrasToggleBtn.setAttribute('aria-expanded', 'true');
      extrasBodyEl.classList.remove('kp-hidden');
      syncDynamicModifiersUi();
      milkWrapEl.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      return;
    }

    const usualBtn = target.closest<HTMLElement>('[data-shop-usual-id]');
    if (usualBtn?.dataset.shopUsualId) {
      const uid = usualBtn.dataset.shopUsualId;
      if (actions.onLogUsualCafeOrder) {
        actions.onLogUsualCafeOrder(uid);
      } else {
        const list =
          latestVm?.usualCafeOrders && latestVm.usualCafeOrders.length > 0
            ? latestVm.usualCafeOrders
            : deriveFallbackUsualOrders(getAllDrinks());
        const hit = list.find((u) => u.id === uid);
        if (hit && actions.onSaveShopDrink) {
          actions.onSaveShopDrink({
            date: todayIsoDate(),
            shop: hit.shop,
            drink: hit.drink,
            hotOrIced: hit.hotOrIced,
            milk: hit.milk,
            price: hit.price,
            currency: hit.currency,
            size: hit.template.size,
            city: hit.template.city,
            region: hit.template.region,
            country: hit.template.country,
            overall: hit.template.overall || 'Good',
            orderAgain: hit.template.orderAgain || 'Yes',
            favorite: hit.favorite,
          });
        }
      }
      return;
    }

    const frameShotBtn = target.closest<HTMLElement>('[data-shop-frame-shot]');
    if (frameShotBtn?.dataset.shopFrameShot) {
      const shotVal = frameShotBtn.dataset.shopFrameShot;
      if (shotVal === 'single') {
        extraShots = 0;
        if (/^(Espresso|Ristretto|Lungo)$/i.test(selectedDrink)) {
          selectedSize = 'Single';
          sizeDirty = true;
          renderSizeChoices();
        }
      } else if (shotVal === 'double') {
        extraShots = 0;
        if (/^(Espresso|Ristretto|Lungo)$/i.test(selectedDrink)) {
          selectedSize = 'Double';
          sizeDirty = true;
          renderSizeChoices();
        }
      } else if (shotVal === 'extra1') {
        extraShots = 1;
      } else if (shotVal === 'extra2') {
        extraShots = 2;
      }
      root.querySelectorAll<HTMLElement>('[data-shop-shots]').forEach((b) => {
        b.setAttribute('aria-pressed', Number(b.dataset.shopShots) === extraShots ? 'true' : 'false');
      });
      syncDynamicModifiersUi();
      syncTicketPreview();
      return;
    }

    const editRowBtn = target.closest<HTMLElement>('[data-shop-row-edit]');
    if (editRowBtn && editRowBtn.dataset.shopRowEdit) {
      const targetRowId = editRowBtn.dataset.shopRowEdit;
      const all = getAllDrinks();
      const match = all.find((d, idx) => getShopDrinkId(d, idx) === targetRowId);
      if (match) {
        startEditingDrink(match, targetRowId);
      }
      return;
    }

    const favRowBtn = target.closest<HTMLElement>('[data-shop-row-fav]');
    if (favRowBtn && favRowBtn.dataset.shopRowFav) {
      actions.onToggleShopFavorite?.(favRowBtn.dataset.shopRowFav);
      return;
    }

    const delRowBtn = target.closest<HTMLElement>('[data-shop-row-del]');
    if (delRowBtn && delRowBtn.dataset.shopRowDel) {
      actions.onDeleteShopDrink?.(delRowBtn.dataset.shopRowDel);
    }
  };

  formEl.addEventListener('submit', onSubmit);
  searchInput.addEventListener('input', onSearch);
  drinkFilterEl.addEventListener('input', onDrinkFilterInput);
  customSizeInputEl.addEventListener('input', onCustomSizeInput);
  shopNameEl.addEventListener('input', onTicketTextInput);
  menuNameEl.addEventListener('input', onTicketTextInput);
  priceEl.addEventListener('input', onTicketTextInput);
  flavorCustomEl.addEventListener('input', onTicketTextInput);
  cityEl.addEventListener('input', onCityInput);
  regionEl.addEventListener('input', onRegionInput);
  countryEl.addEventListener('input', onCountryInput);
  dateEl.addEventListener('change', onTicketTextInput);
  root.addEventListener('click', onClick);
  syncAllOptionButtons();

  let lastBeansDatalistKey = '';
  let lastUsualsKey = '';

  const renderUsualsStrip = (vm: UiViewModel): void => {
    const usuals =
      vm.usualCafeOrders && vm.usualCafeOrders.length > 0
        ? vm.usualCafeOrders
        : deriveFallbackUsualOrders(getAllDrinks());
    usualsWrapEl.classList.toggle('kp-hidden', usuals.length === 0 || editingRowId !== null);
    const uKey = usuals.map((u) => `${u.id}:${u.label}:${u.sublabel}:${u.count}`).join('|');
    if (uKey === lastUsualsKey) return;
    lastUsualsKey = uKey;
    usualsListEl.innerHTML = usuals
      .map(
        (u) => `
          <button type="button" class="bt-shop-usual-btn" data-shop-usual-id="${escapeHtml(u.id)}">
            <span class="bt-shop-usual-btn__title">${u.favorite ? `${renderUiIcon('starFilled', { size: 12 })} ` : ''}${escapeHtml(u.label)}</span>
            <span class="bt-shop-usual-btn__sub bt-tnum">${escapeHtml(u.sublabel)}</span>
          </button>
        `,
      )
      .join('');
  };

  const update = (vm: UiViewModel): void => {
    latestVm = vm;
    const savedBeans = [
      ...new Set(
        vm.coffees
          .map((c) => `${c.roaster?.trim() ? `${c.roaster.trim()} · ` : ''}${c.name.trim()}`)
          .filter(Boolean),
      ),
    ].sort((a, b) => a.localeCompare(b));
    const beansKey = savedBeans.join('|');
    if (beansKey !== lastBeansDatalistKey) {
      lastBeansDatalistKey = beansKey;
      beansDatalistEl.innerHTML = savedBeans
        .map((label) => `<option value="${escapeHtml(label)}"></option>`)
        .join('');
    }
    syncHomePlacePrefill(vm);
    renderUsualsStrip(vm);
    renderLedger();
  };

  return {
    element: root,
    update,
    dispose(): void {
      formEl.removeEventListener('submit', onSubmit);
      searchInput.removeEventListener('input', onSearch);
      drinkFilterEl.removeEventListener('input', onDrinkFilterInput);
      customSizeInputEl.removeEventListener('input', onCustomSizeInput);
      shopNameEl.removeEventListener('input', onTicketTextInput);
      menuNameEl.removeEventListener('input', onTicketTextInput);
      priceEl.removeEventListener('input', onTicketTextInput);
      flavorCustomEl.removeEventListener('input', onTicketTextInput);
      cityEl.removeEventListener('input', onCityInput);
      regionEl.removeEventListener('input', onRegionInput);
      countryEl.removeEventListener('input', onCountryInput);
      root.removeEventListener('click', onClick);
    },
  };
}
