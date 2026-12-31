/**
 * BeanTelligence — "At a Coffee Shop" Screen (`shop`) — Full Specialty Café Logger (BT-039)
 * Lossless 26-column café drink logger & searchable Café Ledger (`brew-and-cup-shops-v1`).
 *  - Auto-prefills user's saved home city/region/country dynamically whenever `vm.shopHomePlace`
 *    or `extractHomePlace(vm.shopDrinks)` loads (including post-import!), unless user typed manually.
 *  - Core 10-second log: Shop Name (with visited datalist), Home City/State/Country, Menu Name,
 *    Optional Bean/Coffee Name, 18 Specialty Drink Types, Hot/Iced track, Size & Price.
 *  - 1-Tap Expandable "Milk, shots, flavors & balance" drawer:
 *    Milk, Extra Shots stepper (0..+3), Selectable Flavors/Modifiers + Custom text,
 *    Strength track, Sweetness track, How Ordered track.
 *  - Verdict tracks (Overall, Order Again, Worth the Price, Favorite, Notes) -> Save to Café Ledger.
 */

import {
  extractHomePlace,
  filterShopDrinks,
  getShopDrinkId,
  isShopDrinkFavorite,
  isShopHomeRow,
  listVisitedShops,
  SHOP_ORDER_AGAIN_OPTIONS,
  SHOP_OVERALL_OPTIONS,
  SHOP_WORTH_OPTIONS,
  type ShopDrinkRecord,
} from '../../core/index.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import type { ScreenController, ShopDrinkInput, UiActions, UiViewModel } from '../types.ts';
import { escapeHtml } from '../utils/formatters.ts';

type ShopMode = 'log' | 'ledger';
type LedgerTab = 'drinks' | 'shops' | 'favorites';

const SPECIALTY_DRINK_GROUPS: ReadonlyArray<{
  cat: 'espresso' | 'filter' | 'cold';
  label: string;
  drinks: readonly string[];
}> = [
  {
    cat: 'espresso',
    label: 'Espresso & Milk',
    drinks: [
      'Espresso',
      'Cortado',
      'Gibraltar',
      'Macchiato',
      'Flat White',
      'Cappuccino',
      'Latte',
      'Mocha',
    ],
  },
  {
    cat: 'filter',
    label: 'Filter & Brewed',
    drinks: ['Americano', 'Pour-Over', 'Drip'],
  },
  {
    cat: 'cold',
    label: 'Cold & Specialty',
    drinks: [
      'Cold Brew',
      'Nitro',
      'Shaken Espresso',
      'Affogato',
      'Matcha',
      'Chai',
      'Seasonal Signature',
    ],
  },
];

const SPECIALTY_SIZES: readonly string[] = [
  '8 oz',
  '12 oz',
  '16 oz',
  '20 oz',
  'Single',
  'Double',
];

const SPECIALTY_MILKS: readonly string[] = [
  'Black / None',
  'Whole',
  '2%',
  'Skim',
  'Oat',
  'Almond',
  'Soy',
  'Coconut',
  'Breve',
  'Heavy Cream',
];

const SPECIALTY_FLAVORS: readonly string[] = [
  'Vanilla',
  'Caramel',
  'Hazelnut',
  'Lavender',
  'Honey',
  'Brown Sugar',
  'Cardamom',
  'Mocha',
  'Maple',
  'Cinnamon',
  'Pistachio',
  'Whipped Cream',
  'Cold Foam',
];

const STRENGTH_OPTIONS: readonly string[] = ['Too weak', 'Just right', 'Too strong'];
const SWEETNESS_OPTIONS: readonly string[] = ['Not sweet enough', 'Just right', 'Too sweet'];
const HOW_ORDERED_OPTIONS: readonly string[] = ['In the shop', 'Drive-through', 'Mobile', 'Delivery'];

export function createCoffeeShopScreen(actions: UiActions): ScreenController {
  const root = document.createElement('section');
  root.className = 'bt-container';
  root.dataset.screen = 'shop';
  root.setAttribute('aria-label', 'At a Coffee Shop — Specialty Café Drink Logger and Ledger');

  let mode: ShopMode = 'log';
  let ledgerTab: LedgerTab = 'drinks';
  let ledgerQuery = '';
  let selectedDrink = 'Latte';
  let hotOrIced: 'Hot' | 'Iced' = 'Hot';
  let selectedSize = '12 oz';
  let selectedMilk = 'Black / None';
  let selectedFlavors: string[] = [];
  let extraShots = 0;
  let strength = 'Just right';
  let sweetness = 'Just right';
  let howOrdered = 'In the shop';
  let overall = 'Good';
  let orderAgain = 'Yes';
  let worthThePrice = 'Yes';
  let isFavorite = false;
  let extrasOpen = false;
  let locationOpen = false;
  let editingRowId: string | null = null;
  let cityDirty = false;
  let regionDirty = false;
  let countryDirty = false;
  let latestVm: UiViewModel | null = null;
  let localDrinksFallback: ShopDrinkRecord[] = [];

  root.innerHTML = `
    <div class="bt-screen-head">
      <div class="bt-screen-head__copy">
        <h1>At a Coffee Shop</h1>
        <p class="kp-hint">Log a café drink in 10 seconds or look back at places you loved.</p>
      </div>
      <div class="bt-sliding-track" role="group" aria-label="Coffee shop view mode">
        <button type="button" class="bt-sliding-track__opt" data-shop-mode="log" aria-pressed="true">Log a Drink</button>
        <button type="button" class="bt-sliding-track__opt" data-shop-mode="ledger" aria-pressed="false" data-ledger-tab-label="1">Café Ledger</button>
      </div>
    </div>

    <form class="kp-panel bt-stack" data-shop-form="1" novalidate>
      <div class="bt-cafe-ticket" data-cafe-ticket="1" data-ticket-temp="Hot" aria-live="polite">
        <div class="bt-cafe-ticket__band">
          <span data-ticket-band-label="1">CAFÉ ORDER TICKET &middot; HOT</span>
          <span class="bt-tnum" data-ticket-price="1">12 oz</span>
        </div>
        <div class="bt-cafe-ticket__body">
          <div class="bt-cafe-ticket__main">
            <div class="bt-cafe-ticket__title" data-ticket-title="1">Latte</div>
            <div class="bt-cafe-ticket__sub" data-ticket-shop="1">Tap your shop &amp; drink below to stamp this order</div>
            <div class="bt-cafe-ticket__tags" data-ticket-tags="1"></div>
          </div>
          <img src="./art/beanjamin/mug.png" class="bt-bean-companion" alt="Beanjamin" width="48" height="48" decoding="async" />
        </div>
      </div>

      <div class="bt-form-grid">
        <div class="kp-field">
          <label class="kp-label" for="bt-shop-name">Coffee Shop *</label>
          <input id="bt-shop-name" class="kp-input" type="text" required list="bt-visited-shops-list" placeholder="e.g. Metric Coffee, Sey, Dayglow" autocomplete="off" />
          <datalist id="bt-visited-shops-list" data-shop-datalist="1"></datalist>
        </div>
        <div class="kp-field">
          <label class="kp-label" for="bt-shop-menu">Menu / Signature Drink Name (optional)</label>
          <input id="bt-shop-menu" class="kp-input" type="text" placeholder="e.g. Honey Cardamom Cortado" />
        </div>
      </div>

      <button type="button" class="bt-location-ribbon" data-shop-loc-toggle="1" aria-expanded="false">
        <span>Location: <span class="bt-location-ribbon__val" data-shop-loc-summary="1">Add city or region</span></span>
        <span class="bt-location-ribbon__cta" data-shop-loc-cta="1">Change</span>
      </button>

      <div class="bt-form-grid kp-hidden" data-shop-loc-fields="1">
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
        <div class="kp-field">
          <label class="kp-label" for="bt-shop-beans">Coffee / Bean &amp; Roaster (optional)</label>
          <input id="bt-shop-beans" class="kp-input" type="text" placeholder="e.g. Ethiopia Guji or House Espresso" />
        </div>
      </div>

      <div class="kp-field">
        <span class="kp-label">Drink Type</span>
        <div class="bt-stack bt-stack--sm" data-shop-drink-groups="1">
          ${SPECIALTY_DRINK_GROUPS.map(
            (grp) => `
              <div class="bt-shop-drink-group" data-drink-cat="${grp.cat}">
                <span class="bt-shop-drink-group__title">${escapeHtml(grp.label)}</span>
                <div class="bt-shop-drink-grid">
                  ${grp.drinks
                    .map(
                      (drink) => `
                        <button type="button" class="bt-shop-drink-btn" data-shop-drink="${escapeHtml(drink)}" aria-pressed="${drink === selectedDrink ? 'true' : 'false'}">${escapeHtml(drink)}</button>
                      `,
                    )
                    .join('')}
                </div>
              </div>
            `,
          ).join('')}
        </div>
      </div>

      <div class="bt-form-grid">
        <div class="kp-field">
          <span class="kp-label">Temperature</span>
          <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Hot or iced">
            <button type="button" class="bt-sliding-track__opt" data-shop-temp="Hot" aria-pressed="true">Hot</button>
            <button type="button" class="bt-sliding-track__opt" data-shop-temp="Iced" aria-pressed="false">Iced</button>
          </div>
        </div>
        <div class="kp-field">
          <label class="kp-label" for="bt-shop-price">Price ($)</label>
          <input id="bt-shop-price" class="kp-input bt-tnum" type="number" min="0" step="0.05" placeholder="6.50" />
        </div>
      </div>

      <div class="kp-field">
        <span class="kp-label">Size</span>
        <div class="bt-shop-drink-grid" role="group" aria-label="Cup size">
          ${SPECIALTY_SIZES.map(
            (sz) =>
              `<button type="button" class="bt-shop-drink-btn bt-tnum" data-shop-size="${escapeHtml(sz)}" aria-pressed="${sz === selectedSize ? 'true' : 'false'}">${escapeHtml(sz)}</button>`,
          ).join('')}
        </div>
      </div>

      <button type="button" class="bt-drawer-toggle" data-shop-extras-toggle="1" aria-expanded="false">
        <span>Milk, shots, flavors &amp; balance (optional)</span>
        ${renderUiIcon('chevronDown', { size: 18 })}
      </button>

      <div class="bt-stack kp-hidden" data-shop-extras-body="1">
        <div class="kp-field">
          <span class="kp-label">Milk</span>
          <div class="bt-shop-drink-grid" role="group" aria-label="Milk choice">
            ${SPECIALTY_MILKS.map(
              (m) =>
                `<button type="button" class="bt-shop-drink-btn" data-shop-milk="${escapeHtml(m)}" aria-pressed="${m === selectedMilk ? 'true' : 'false'}">${escapeHtml(m)}</button>`,
            ).join('')}
          </div>
        </div>

        <div class="bt-form-grid">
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
          <div class="kp-field">
            <label class="kp-label" for="bt-shop-date">Visit Date</label>
            <input id="bt-shop-date" class="kp-input bt-tnum" type="date" value="${new Date().toISOString().slice(0, 10)}" />
          </div>
        </div>

        <div class="kp-field">
          <span class="kp-label">Flavors, Syrups &amp; Modifiers</span>
          <div class="bt-shop-drink-grid" role="group" aria-label="Flavors and modifiers">
            ${SPECIALTY_FLAVORS.map(
              (f) =>
                `<button type="button" class="bt-shop-drink-btn" data-shop-flavor="${escapeHtml(f)}" aria-pressed="false">${escapeHtml(f)}</button>`,
            ).join('')}
          </div>
          <input id="bt-shop-flavor-custom" class="kp-input" style="margin-top:6px;" type="text" placeholder="Custom syrup (e.g. Orange Peel)" />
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
            <span class="kp-label">Sweetness</span>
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

      <div class="bt-form-grid">
        <div class="kp-field">
          <span class="kp-label">How was it?</span>
          <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Overall verdict">
            ${SHOP_OVERALL_OPTIONS.map(
              (opt) =>
                `<button type="button" class="bt-sliding-track__opt" data-shop-overall="${escapeHtml(opt)}" aria-pressed="${opt === overall ? 'true' : 'false'}">${escapeHtml(opt)}</button>`,
            ).join('')}
          </div>
        </div>
        <div class="kp-field">
          <span class="kp-label">Order again?</span>
          <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Order again">
            ${SHOP_ORDER_AGAIN_OPTIONS.map(
              (opt) =>
                `<button type="button" class="bt-sliding-track__opt" data-shop-again="${escapeHtml(opt)}" aria-pressed="${opt === orderAgain ? 'true' : 'false'}">${escapeHtml(opt)}</button>`,
            ).join('')}
          </div>
        </div>
      </div>

      <div class="bt-form-grid">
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
          <span class="kp-label">Highlight</span>
          <button type="button" class="bt-btn" data-shop-fav-toggle="1" aria-pressed="false" style="justify-content:flex-start;">
            <span data-shop-fav-icon="1">${renderUiIcon('starEmpty', { size: 18 })}</span>
            <span>Mark as a favorite drink</span>
          </button>
        </div>
      </div>

      <div class="kp-field">
        <label class="kp-label" for="bt-shop-notes">Notes (optional)</label>
        <textarea id="bt-shop-notes" class="kp-textarea" style="min-height:80px;" placeholder="Texture, sweetness, vibe, barista tip, or what to ask for next time..."></textarea>
      </div>

      <p class="kp-ticket kp-ticket--berry kp-hidden" data-shop-error="1" role="alert"></p>

      <div class="bt-row">
        <button type="submit" class="bt-btn bt-btn--terracotta kp-btn--lg">
          ${renderUiIcon('cafeShop', { size: 20 })}
          <span data-shop-submit-label="1">Save to Café Ledger</span>
        </button>
        <button type="button" class="bt-btn bt-btn--text kp-hidden" data-shop-cancel-edit="1">Cancel Edit</button>
        <button type="button" class="bt-btn bt-btn--text" data-shop-reset="1">Reset</button>
      </div>
    </form>

    <div class="kp-panel bt-stack kp-hidden" data-shop-ledger-pane="1">
      <div class="bt-search-bar">
        <span class="bt-search-bar__icon">${renderUiIcon('search', { size: 18 })}</span>
        <label class="kp-sr-only" for="bt-shop-search">Search logged café drinks and shops</label>
        <input id="bt-shop-search" class="kp-input" type="search" placeholder="Search shops, drinks, cities, or tasting notes..." autocomplete="off" />
      </div>

      <div class="bt-underline-index" role="group" aria-label="Ledger sections">
        <button type="button" class="bt-underline-index__tab" data-ledger-tab="drinks" aria-pressed="true" data-ltab-drinks="1">Drinks</button>
        <button type="button" class="bt-underline-index__tab" data-ledger-tab="shops" aria-pressed="false" data-ltab-shops="1">Shops</button>
        <button type="button" class="bt-underline-index__tab" data-ledger-tab="favorites" aria-pressed="false" data-ltab-favs="1">Favorites</button>
      </div>

      <div class="bt-shop-ledger-list" data-shop-ledger-list="1"></div>
    </div>
  `;

  const formEl = root.querySelector('[data-shop-form]') as HTMLFormElement;
  const ledgerPaneEl = root.querySelector('[data-shop-ledger-pane]') as HTMLElement;
  const ledgerTabLabelEl = root.querySelector('[data-ledger-tab-label]') as HTMLElement;
  const datalistEl = root.querySelector('[data-shop-datalist]') as HTMLDataListElement;

  const shopNameEl = root.querySelector('#bt-shop-name') as HTMLInputElement;
  const menuNameEl = root.querySelector('#bt-shop-menu') as HTMLInputElement;
  const beansEl = root.querySelector('#bt-shop-beans') as HTMLInputElement;
  const cityEl = root.querySelector('#bt-shop-city') as HTMLInputElement;
  const regionEl = root.querySelector('#bt-shop-region') as HTMLInputElement;
  const countryEl = root.querySelector('#bt-shop-country') as HTMLInputElement;
  const priceEl = root.querySelector('#bt-shop-price') as HTMLInputElement;
  const flavorCustomEl = root.querySelector('#bt-shop-flavor-custom') as HTMLInputElement;
  const dateEl = root.querySelector('#bt-shop-date') as HTMLInputElement;
  const notesEl = root.querySelector('#bt-shop-notes') as HTMLTextAreaElement;
  const errorEl = root.querySelector('[data-shop-error]') as HTMLElement;

  const extrasToggleBtn = root.querySelector('[data-shop-extras-toggle]') as HTMLButtonElement;
  const extrasBodyEl = root.querySelector('[data-shop-extras-body]') as HTMLElement;
  const locToggleBtn = root.querySelector('[data-shop-loc-toggle]') as HTMLButtonElement;
  const locSummaryEl = root.querySelector('[data-shop-loc-summary]') as HTMLElement;
  const locCtaEl = root.querySelector('[data-shop-loc-cta]') as HTMLElement;
  const locFieldsEl = root.querySelector('[data-shop-loc-fields]') as HTMLElement;
  const ticketEl = root.querySelector('[data-cafe-ticket]') as HTMLElement;
  const ticketBandLabelEl = root.querySelector('[data-ticket-band-label]') as HTMLElement;
  const ticketPriceEl = root.querySelector('[data-ticket-price]') as HTMLElement;
  const ticketTitleEl = root.querySelector('[data-ticket-title]') as HTMLElement;
  const ticketShopEl = root.querySelector('[data-ticket-shop]') as HTMLElement;
  const ticketTagsEl = root.querySelector('[data-ticket-tags]') as HTMLElement;
  const favToggleBtn = root.querySelector('[data-shop-fav-toggle]') as HTMLButtonElement;
  const favIconEl = root.querySelector('[data-shop-fav-icon]') as HTMLElement;
  const submitLabelEl = root.querySelector('[data-shop-submit-label]') as HTMLElement;
  const cancelEditBtn = root.querySelector('[data-shop-cancel-edit]') as HTMLButtonElement;
  const resetShopBtn = root.querySelector('[data-shop-reset]') as HTMLButtonElement;

  const syncLocationRibbon = (): void => {
    const placeParts = [cityEl.value.trim(), regionEl.value.trim(), countryEl.value.trim()].filter(
      Boolean,
    );
    locSummaryEl.textContent = placeParts.length > 0 ? placeParts.join(', ') : 'Not set (optional)';
    locCtaEl.textContent = locationOpen ? 'Done' : placeParts.length > 0 ? 'Change' : 'Set';
  };

  const syncTicketPreview = (): void => {
    ticketEl.dataset.ticketTemp = hotOrIced;
    ticketBandLabelEl.textContent = `CAFÉ ORDER TICKET · ${hotOrIced.toUpperCase()}`;
    const priceRaw = priceEl.value.trim();
    const priceNum = priceRaw ? Number(priceRaw) : NaN;
    const sym = latestVm?.shopHomePlace?.currency || '$';
    const pricePart = Number.isFinite(priceNum) && priceNum >= 0 ? `${sym}${priceNum.toFixed(2)}` : '';
    ticketPriceEl.textContent = [selectedSize, pricePart].filter(Boolean).join(' · ');

    const menu = menuNameEl.value.trim();
    ticketTitleEl.textContent = menu ? `${menu} (${selectedDrink})` : selectedDrink;

    const shop = shopNameEl.value.trim();
    const loc = [cityEl.value.trim(), regionEl.value.trim()].filter(Boolean).join(', ');
    ticketShopEl.textContent = shop
      ? [shop, loc].filter(Boolean).join(' · ')
      : loc
        ? `At a café in ${loc}`
        : 'Type your shop & tap drink options to build your slip';

    const tags: string[] = [];
    if (selectedMilk !== 'Black / None') {
      tags.push(`<span class="kp-ticket">${escapeHtml(selectedMilk)} Milk</span>`);
    }
    if (extraShots > 0) {
      tags.push(`<span class="kp-ticket kp-ticket--cherry bt-tnum">+${extraShots} Shot${extraShots > 1 ? 's' : ''}</span>`);
    }
    const customF = flavorCustomEl.value.trim();
    for (const fl of [...selectedFlavors, ...(customF ? [customF] : [])].slice(0, 4)) {
      tags.push(`<span class="kp-ticket kp-ticket--cobalt">${escapeHtml(fl)}</span>`);
    }
    const overallCls =
      overall.toLowerCase() === 'good'
        ? 'kp-ticket--matcha'
        : overall.toLowerCase() === 'not good'
          ? 'kp-ticket--berry'
          : 'kp-ticket--yuzu';
    tags.push(`<span class="kp-ticket ${overallCls}">${escapeHtml(overall)}</span>`);
    if (isFavorite) {
      tags.push(`<span class="kp-ticket kp-ticket--yuzu">${renderUiIcon('starFilled', { size: 13 })} Favorite</span>`);
    }
    ticketTagsEl.innerHTML = tags.join('');
    syncLocationRibbon();
  };

  const searchInput = root.querySelector('#bt-shop-search') as HTMLInputElement;
  const ltabDrinksEl = root.querySelector('[data-ltab-drinks]') as HTMLElement;
  const ltabShopsEl = root.querySelector('[data-ltab-shops]') as HTMLElement;
  const ltabFavsEl = root.querySelector('[data-ltab-favs]') as HTMLElement;
  const ledgerListEl = root.querySelector('[data-shop-ledger-list]') as HTMLElement;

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

    if (!cityDirty && !cityEl.value.trim() && city) {
      cityEl.value = city;
    }
    if (!regionDirty && !regionEl.value.trim() && region) {
      regionEl.value = region;
    }
    if (!countryDirty && !countryEl.value.trim() && country) {
      countryEl.value = country;
    }
    syncTicketPreview();
  };

  const renderLedger = (): void => {
    const all = getAllDrinks();
    const realDrinks = all.filter((d) => !isShopHomeRow(d));
    const shops = listVisitedShops(all);
    const favCount = realDrinks.filter(isShopDrinkFavorite).length;

    ledgerTabLabelEl.textContent =
      realDrinks.length > 0 ? `Café Ledger (${realDrinks.length})` : 'Café Ledger';
    ltabDrinksEl.textContent = `Drinks (${realDrinks.length})`;
    ltabShopsEl.textContent = `Shops (${shops.length})`;
    ltabFavsEl.textContent = `Favorites (${favCount})`;

    datalistEl.innerHTML = shops
      .map((s) => `<option value="${escapeHtml(s.shop)}"></option>`)
      .join('');

    if (ledgerTab === 'shops') {
      const q = ledgerQuery.trim().toLowerCase();
      const filteredShops = q
        ? shops.filter((s) =>
            `${s.shop} ${s.locationLabel} ${s.topDrinks.join(' ')}`.toLowerCase().includes(q),
          )
        : shops;

      if (filteredShops.length === 0) {
        ledgerListEl.innerHTML =
          '<p class="kp-hint" style="padding:16px 4px;">No visited coffee shops logged yet.</p>';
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
          ? '<p class="kp-hint" style="padding:16px 4px;">No favorite café drinks starred yet.</p>'
          : '<p class="kp-hint" style="padding:16px 4px;">No café drinks logged yet — switch to Log a Drink to record your first stop.</p>';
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
        const mods = [
          d.beans ? `Beans: ${d.beans}` : '',
          d.milk && d.milk !== 'Black / None' && d.milk !== 'None / Black' ? d.milk : '',
          d.flavor && d.flavor !== 'None' ? d.flavor : '',
          d.extraShots ? `+${d.extraShots} shot` : '',
          d.howOrdered ? d.howOrdered : '',
        ]
          .filter(Boolean)
          .join(' · ');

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
            <div class="bt-row">
              ${fav ? `<span class="kp-ticket kp-ticket--yuzu">${renderUiIcon('starFilled', { size: 13 })} Favorite</span>` : ''}
              ${d.overall ? `<span class="kp-ticket ${d.overall.toLowerCase() === 'good' ? 'kp-ticket--matcha' : d.overall.toLowerCase() === 'not good' ? 'kp-ticket--berry' : 'kp-ticket--yuzu'}">${escapeHtml(d.overall)}</span>` : ''}
              ${d.hotOrIced ? `<span class="kp-ticket ${d.hotOrIced === 'Iced' ? 'kp-ticket--cobalt' : 'kp-ticket--cherry'}">${escapeHtml(d.hotOrIced)}</span>` : ''}
              ${d.orderAgain ? `<span class="kp-ticket">Order again: ${escapeHtml(d.orderAgain)}</span>` : ''}
              ${mods ? `<span class="kp-hint">${escapeHtml(mods)}</span>` : ''}
            </div>
            ${d.notes ? `<p class="bt-shop-entry__notes">${escapeHtml(d.notes)}</p>` : ''}
          </article>
        `;
      })
      .join('');
  };

  const syncEditChrome = (): void => {
    const editing = editingRowId !== null;
    submitLabelEl.textContent = editing ? 'Update Café Entry' : 'Save to Café Ledger';
    cancelEditBtn.classList.toggle('kp-hidden', !editing);
    resetShopBtn.classList.toggle('kp-hidden', editing);
  };

  const syncAllOptionButtons = (): void => {
    root.querySelectorAll<HTMLElement>('[data-shop-drink]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopDrink === selectedDrink ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shop-temp]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopTemp === hotOrIced ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shop-size]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopSize === selectedSize ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shop-milk]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopMilk === selectedMilk ? 'true' : 'false');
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
    root.querySelectorAll<HTMLElement>('[data-shop-overall]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopOverall === overall ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shop-again]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopAgain === orderAgain ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-shop-worth]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.shopWorth === worthThePrice ? 'true' : 'false');
    });
    syncFavoriteButton();
    syncEditChrome();
    syncTicketPreview();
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
    dateEl.value = record.date ? record.date.slice(0, 10) : new Date().toISOString().slice(0, 10);
    notesEl.value = record.notes || '';

    selectedDrink = record.drink || 'Latte';
    hotOrIced = /iced/i.test(record.hotOrIced || '') ? 'Iced' : 'Hot';
    selectedSize = record.size || '12 oz';
    selectedMilk = record.milk ? record.milk : 'Black / None';

    const rawFlavors = (record.flavor || '')
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter((s) => s && s.toLowerCase() !== 'none');
    selectedFlavors = rawFlavors.filter((f) => SPECIALTY_FLAVORS.includes(f));
    const customOnly = rawFlavors.filter((f) => !SPECIALTY_FLAVORS.includes(f));
    flavorCustomEl.value = customOnly.join(', ');

    const parsedShots = Number.parseInt(record.extraShots || '0', 10);
    extraShots = Number.isFinite(parsedShots) ? Math.max(0, Math.min(3, parsedShots)) : 0;
    strength = STRENGTH_OPTIONS.includes(record.strength || '') ? (record.strength as string) : 'Just right';
    sweetness = SWEETNESS_OPTIONS.includes(record.sweetness || '') ? (record.sweetness as string) : 'Just right';
    howOrdered = HOW_ORDERED_OPTIONS.includes(record.howOrdered || '') ? (record.howOrdered as string) : 'In the shop';
    overall = record.overall || 'Good';
    orderAgain = record.orderAgain || 'Yes';
    worthThePrice = record.worthThePrice || 'Yes';
    isFavorite = isShopDrinkFavorite(record);
    errorEl.classList.add('kp-hidden');

    if (selectedMilk !== 'Black / None' || extraShots > 0 || rawFlavors.length > 0 || record.strength || record.sweetness || record.howOrdered) {
      extrasOpen = true;
      extrasToggleBtn.setAttribute('aria-expanded', 'true');
      extrasBodyEl.classList.remove('kp-hidden');
    }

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
    selectedDrink = 'Latte';
    selectedSize = '12 oz';
    selectedMilk = 'Black / None';
    selectedFlavors = [];
    extraShots = 0;
    strength = 'Just right';
    sweetness = 'Just right';
    howOrdered = 'In the shop';
    isFavorite = false;
    overall = 'Good';
    orderAgain = 'Yes';
    worthThePrice = 'Yes';
    hotOrIced = 'Hot';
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
    errorEl.classList.add('kp-hidden');

    const customFlavor = flavorCustomEl.value.trim();
    const combinedFlavors = [...selectedFlavors, ...(customFlavor ? [customFlavor] : [])].join(', ');

    const payload: ShopDrinkInput = {
      date: dateEl.value.trim() || new Date().toISOString().slice(0, 10),
      shop,
      city: cityEl.value.trim(),
      region: regionEl.value.trim(),
      country: countryEl.value.trim(),
      drink: selectedDrink,
      menuName: menuNameEl.value.trim(),
      beans: beansEl.value.trim(),
      hotOrIced,
      size: selectedSize,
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
      strength: extrasOpen ? strength : '',
      sweetness: extrasOpen ? sweetness : '',
      howOrdered: extrasOpen ? howOrdered : '',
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
            }
          : d,
      );
    } else if (actions.onSaveShopDrink) {
      actions.onSaveShopDrink(payload);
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
          rawExtra: {},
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

    const drinkBtn = target.closest<HTMLElement>('[data-shop-drink]');
    if (drinkBtn && drinkBtn.dataset.shopDrink) {
      selectedDrink = drinkBtn.dataset.shopDrink;
      root.querySelectorAll<HTMLElement>('[data-shop-drink]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopDrink === selectedDrink ? 'true' : 'false');
      });
      if (/iced|cold|nitro|shaken/i.test(selectedDrink)) {
        hotOrIced = 'Iced';
        root.querySelectorAll<HTMLElement>('[data-shop-temp]').forEach((b) => {
          b.setAttribute('aria-pressed', b.dataset.shopTemp === 'Iced' ? 'true' : 'false');
        });
      }
      syncTicketPreview();
      return;
    }

    const tempBtn = target.closest<HTMLElement>('[data-shop-temp]');
    if (tempBtn && (tempBtn.dataset.shopTemp === 'Hot' || tempBtn.dataset.shopTemp === 'Iced')) {
      hotOrIced = tempBtn.dataset.shopTemp;
      root.querySelectorAll<HTMLElement>('[data-shop-temp]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopTemp === hotOrIced ? 'true' : 'false');
      });
      syncTicketPreview();
      return;
    }

    const sizeBtn = target.closest<HTMLElement>('[data-shop-size]');
    if (sizeBtn && sizeBtn.dataset.shopSize) {
      selectedSize = sizeBtn.dataset.shopSize;
      root.querySelectorAll<HTMLElement>('[data-shop-size]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopSize === selectedSize ? 'true' : 'false');
      });
      syncTicketPreview();
      return;
    }

    if (target.closest('[data-shop-extras-toggle]')) {
      extrasOpen = !extrasOpen;
      extrasToggleBtn.setAttribute('aria-expanded', extrasOpen ? 'true' : 'false');
      extrasBodyEl.classList.toggle('kp-hidden', !extrasOpen);
      return;
    }

    const milkBtn = target.closest<HTMLElement>('[data-shop-milk]');
    if (milkBtn && milkBtn.dataset.shopMilk) {
      selectedMilk = milkBtn.dataset.shopMilk;
      root.querySelectorAll<HTMLElement>('[data-shop-milk]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopMilk === selectedMilk ? 'true' : 'false');
      });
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
      root.querySelectorAll<HTMLElement>('[data-shop-strength]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopStrength === strength ? 'true' : 'false');
      });
      return;
    }

    const swtBtn = target.closest<HTMLElement>('[data-shop-sweetness]');
    if (swtBtn && swtBtn.dataset.shopSweetness) {
      sweetness = swtBtn.dataset.shopSweetness;
      root.querySelectorAll<HTMLElement>('[data-shop-sweetness]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopSweetness === sweetness ? 'true' : 'false');
      });
      return;
    }

    const ordBtn = target.closest<HTMLElement>('[data-shop-ordered]');
    if (ordBtn && ordBtn.dataset.shopOrdered) {
      howOrdered = ordBtn.dataset.shopOrdered;
      root.querySelectorAll<HTMLElement>('[data-shop-ordered]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopOrdered === howOrdered ? 'true' : 'false');
      });
      return;
    }

    const overallBtn = target.closest<HTMLElement>('[data-shop-overall]');
    if (overallBtn && overallBtn.dataset.shopOverall) {
      overall = overallBtn.dataset.shopOverall;
      root.querySelectorAll<HTMLElement>('[data-shop-overall]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.shopOverall === overall ? 'true' : 'false');
      });
      syncTicketPreview();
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

    const ltabBtn = target.closest<HTMLElement>('[data-ledger-tab]');
    if (
      ltabBtn &&
      (ltabBtn.dataset.ledgerTab === 'drinks' ||
        ltabBtn.dataset.ledgerTab === 'shops' ||
        ltabBtn.dataset.ledgerTab === 'favorites')
    ) {
      ledgerTab = ltabBtn.dataset.ledgerTab;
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
      menuNameEl.focus();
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
  shopNameEl.addEventListener('input', onTicketTextInput);
  menuNameEl.addEventListener('input', onTicketTextInput);
  priceEl.addEventListener('input', onTicketTextInput);
  flavorCustomEl.addEventListener('input', onTicketTextInput);
  cityEl.addEventListener('input', onCityInput);
  regionEl.addEventListener('input', onRegionInput);
  countryEl.addEventListener('input', onCountryInput);
  root.addEventListener('click', onClick);
  syncTicketPreview();

  const update = (vm: UiViewModel): void => {
    latestVm = vm;
    syncHomePlacePrefill(vm);
    renderLedger();
  };

  return {
    element: root,
    update,
    dispose(): void {
      formEl.removeEventListener('submit', onSubmit);
      searchInput.removeEventListener('input', onSearch);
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
