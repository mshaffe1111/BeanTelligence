/**
 * BeanTelligence — Screen 1: Horribly Lazy Human Front Door (`#/`)
 *  - Sunlit #F6F3EC live 3D studio stage with living Beanjamin (`getHomeStageMount()`).
 *  - Hero 1-Tap Morning Brew Blade (`BT-132`): dynamic DAK/Onyx `BagFlavorPalette` spine accent,
 *    active brewer studio art, plain-English recipe summary, 1-Tap `Brew [Bag] Now ->`
 *    (`#bt-home-brew-now`) + `Switch Brewer / Tune` (`#bt-home-change-gear`) right beside it.
 *  - 3 Unmistakable Spelled-Out Action Doors (`BT-136`):
 *    1. `+ Add a New Coffee Bag` (`#bt-home-add-bag`)
 *    2. `My Coffee Shelf ({N} Bags)` (`#bt-home-open-shelf`)
 *    3. `Bought a Café Drink` (`#bt-home-open-shop`)
 *  - Zero scavenger hunts, zero scroll on 360x780 / 390x844 / 844x390 / 1280x800.
 */

import { classifyBagFlavorPalette } from '../../core/index.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import type { ScreenController, UiActions, UiViewModel } from '../types.ts';
import { formatTemp } from '../utils/formatters.ts';

export interface HomeShelfController extends ScreenController {
  getHomeStageMount(): HTMLElement;
}

function buildTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning. Ready to brew?';
  if (hour < 17) return 'Good afternoon. Ready for a cup?';
  return 'Good evening. Ready for a pour?';
}

function compactBagTitle(rawName: string, maxLen = 22): string {
  const clean = rawName.replace(/\s+/g, ' ').trim();
  if (!clean) return 'Coffee';
  if (clean.length <= maxLen) return clean;
  const words = clean.split(' ');
  let out = '';
  for (const w of words) {
    const candidate = out ? `${out} ${w}` : w;
    if (candidate.length > maxLen) break;
    out = candidate;
  }
  return out || clean.slice(0, maxLen).trim();
}

export function createHomeShelfScreen(
  actions: UiActions,
  onTriggerRestoreFile: () => void,
): HomeShelfController {
  const root = document.createElement('section');
  root.className = 'bt-home-welcome';
  root.dataset.screen = 'home';
  root.setAttribute('aria-label', 'BeanTelligence Front Door');

  // ---- 1. Seamless Live 3D Craft Studio Stage (0px Seam into #F6F3EC) ----
  const stageWrap = document.createElement('div');
  stageWrap.className = 'bt-home-stage';

  const stageCanvasHost = document.createElement('div');
  stageCanvasHost.className = 'bt-home-stage__canvas';
  stageCanvasHost.dataset.stageMount = 'home';
  stageCanvasHost.setAttribute('aria-label', 'Live 3D pour-over kettle, dripper, and café mug studio');

  stageWrap.appendChild(stageCanvasHost);

  // ---- 2. Warm Greeting + 1-Tap Morning Brew Blade + 3 Unmistakable Doors ----
  const choicesCol = document.createElement('div');
  choicesCol.className = 'bt-home-choices';
  choicesCol.innerHTML = `
    <div class="bt-home-greeting">
      <h1 class="bt-home-greeting__line">What are we <span class="bt-home-greeting__accent">drinking?</span></h1>
      <p class="bt-home-greeting__sub" data-home-subline="1">${buildTimeGreeting()}</p>
    </div>

    <div class="bt-home-hero-blade" data-home-hero-blade="1" data-intent-focus="make">
      <div class="bt-home-hero-blade__spine" aria-hidden="true"></div>
      <div class="bt-home-hero-blade__inner">
        <div class="bt-home-hero-blade__top">
          <img src="./art/brewers/v60.png" class="bt-home-hero-blade__art" data-home-hero-art="1" alt="" width="38" height="38" decoding="async" />
          <div class="bt-home-hero-blade__meta">
            <span class="bt-home-hero-blade__kicker" data-home-hero-kicker="1">READY ON YOUR BAR</span>
            <strong class="bt-home-hero-blade__name" data-home-hero-name="1">Add your first specialty bag</strong>
            <span class="bt-home-hero-blade__spec bt-tnum" data-home-brew-spec="1">Type a name or snap a bag photo to begin</span>
          </div>
        </div>
        <div class="bt-home-hero-blade__actions" data-home-hero-actions="1">
          <button type="button" id="bt-home-brew-now" class="bt-btn bt-btn--terracotta bt-home-brew-now-btn" data-home-brew-now="1">
            <span data-home-brew-now-label="1">Brew Coffee Now &rarr;</span>
          </button>
          <button type="button" id="bt-home-change-gear" class="bt-btn bt-btn--clay bt-btn--compact bt-home-change-gear-btn" data-home-go="gear">
            <span>Switch Brewer</span>
          </button>
        </div>
      </div>
    </div>

    <div class="bt-home-doors" role="navigation" aria-label="Main coffee actions">
      <button type="button" id="bt-home-add-bag" class="bt-home-door bt-home-door--add" data-home-add-bag="1" data-intent-focus="make">
        <span class="bt-home-door__icon">${renderUiIcon('addBag', { size: 22 })}</span>
        <span class="bt-home-door__copy">
          <span class="bt-home-door__title">+ Add a New Coffee Bag</span>
          <span class="bt-home-door__sub">Type name, snap photo, or tap NFC</span>
        </span>
        <span class="bt-home-door__chev" aria-hidden="true">${renderUiIcon('chevronRight', { size: 18 })}</span>
      </button>

      <div class="bt-home-doors__pair">
        <button type="button" id="bt-home-open-shelf" class="bt-home-door bt-home-door--shelf" data-home-go="shelf" data-intent-focus="make">
          <span class="bt-home-door__icon">${renderUiIcon('shelf', { size: 22 })}</span>
          <span class="bt-home-door__copy">
            <span class="bt-home-door__title bt-tnum" data-home-shelf-title="1">My Coffee Shelf</span>
            <span class="bt-home-door__sub">Bags, grams &amp; tries</span>
          </span>
        </button>

        <button type="button" id="bt-home-open-shop" class="bt-home-door bt-home-door--shop" data-home-go="shop" data-intent-focus="shop">
          <span class="bt-home-door__icon">${renderUiIcon('cafeShop', { size: 22 })}</span>
          <span class="bt-home-door__copy">
            <span class="bt-home-door__title">Bought a Caf&eacute; Drink</span>
            <span class="bt-home-door__sub bt-tnum" data-home-shop-sub="1">1-tap usuals &amp; ledger</span>
          </span>
        </button>
      </div>
    </div>

    <div class="bt-home-foot" data-home-foot="1"></div>
  `;

  root.append(stageWrap, choicesCol);

  const sublineEl = choicesCol.querySelector('[data-home-subline]') as HTMLElement;
  const heroBladeEl = choicesCol.querySelector('[data-home-hero-blade]') as HTMLElement;
  const heroArtEl = choicesCol.querySelector('[data-home-hero-art]') as HTMLImageElement;
  const heroKickerEl = choicesCol.querySelector('[data-home-hero-kicker]') as HTMLElement;
  const heroNameEl = choicesCol.querySelector('[data-home-hero-name]') as HTMLElement;
  const brewSpecEl = choicesCol.querySelector('[data-home-brew-spec]') as HTMLElement;
  const brewNowBtn = choicesCol.querySelector('#bt-home-brew-now') as HTMLButtonElement;
  const brewNowLabelEl = choicesCol.querySelector('[data-home-brew-now-label]') as HTMLElement;
  const changeGearBtn = choicesCol.querySelector('#bt-home-change-gear') as HTMLButtonElement;
  const shelfTitleEl = choicesCol.querySelector('[data-home-shelf-title]') as HTMLElement;
  const shopSubEl = choicesCol.querySelector('[data-home-shop-sub]') as HTMLElement;
  const footEl = choicesCol.querySelector('[data-home-foot]') as HTMLElement;

  let lastFootKey = '';
  let lastHeroKey = '';
  let latestActiveCoffeeId: string | null = null;
  let latestHasCoffees = false;

  const update = (vm: UiViewModel): void => {
    const rawSub = (vm.homeGreetingLine?.trim() ?? '').replace(/\s*\u2014\s*/g, ' · ');
    const safeSub =
      rawSub.length > 0 && !/beanjamin/i.test(rawSub) ? rawSub : buildTimeGreeting();
    if (sublineEl.textContent !== safeSub) {
      sublineEl.textContent = safeSub;
    }

    const activeBag =
      vm.coffees.find((c) => c.id === vm.activeCoffeeId || c.coffeeId === vm.activeCoffeeId) ??
      vm.coffees[0] ??
      null;
    latestActiveCoffeeId = activeBag?.id ?? null;
    latestHasCoffees = vm.coffees.length > 0;

    const palette = vm.activeBagPalette ?? classifyBagFlavorPalette(activeBag);
    const activeMethod = vm.brewMethods.find((m) => m.id === vm.activeMethodId);
    const recipe = vm.activeRecipe;
    const shelfMatch = vm.shelfBags?.find(
      (s) => activeBag && (s.bag.id === activeBag.id || s.bag.coffeeId === activeBag.coffeeId),
    );

    const artSrc = activeBag ? `./art/brewers/${vm.activeMethodId}.png` : './art/roastery_bag.png';
    const heroKey = `${activeBag?.id ?? 'none'}|${activeBag?.name ?? ''}|${vm.activeMethodId}|${recipe?.doseG ?? ''}|${recipe?.waterG ?? ''}|${recipe?.tempF ?? ''}|${vm.tempUnit}|${palette.spineAccentHex}|${shelfMatch?.freshnessBadge ?? ''}`;
    if (heroKey !== lastHeroKey) {
      lastHeroKey = heroKey;
      heroBladeEl.style.setProperty('--home-bag-surface', palette.cardSurfaceHex);
      heroBladeEl.style.setProperty('--home-bag-spine', palette.spineAccentHex);
      heroBladeEl.style.setProperty('--home-bag-ink', palette.inkHex);
      heroBladeEl.style.setProperty('--home-bag-foil', palette.foilBadgeHex);
      heroArtEl.src = artSrc;

      if (activeBag) {
        heroKickerEl.textContent = activeBag.roaster?.trim()
          ? `${activeBag.roaster.trim()} · ${activeMethod?.shortName ?? vm.activeMethodId}`
          : activeMethod?.name ?? 'Ready on your bar';
        heroNameEl.textContent = activeBag.name || 'Your Active Coffee';
        const specParts: string[] = [];
        if (recipe) {
          specParts.push(`${recipe.doseG.toFixed(1)}g`);
          specParts.push(`${Math.round(recipe.waterG)}g`);
          specParts.push(formatTemp(recipe.tempF, recipe.tempC, vm.tempUnit));
        }
        if (shelfMatch?.freshnessBadge) {
          specParts.push(shelfMatch.freshnessBadge);
        }
        brewSpecEl.textContent =
          specParts.length > 0 ? specParts.join(' · ') : '1-tap into your live guided timer';
        brewNowLabelEl.textContent = `Brew ${compactBagTitle(activeBag.name)} Now →`;
        brewNowBtn.dataset.homeEmptyAdd = '0';
        changeGearBtn.classList.remove('kp-hidden');
      } else {
        heroKickerEl.textContent = 'WELCOME TO YOUR COFFEE BAR';
        heroNameEl.textContent = 'Ready for your first specialty bag?';
        brewSpecEl.textContent = 'Type just the coffee name or snap a bag photo in 5 seconds';
        brewNowLabelEl.textContent = '+ Add Your First Coffee Bag →';
        brewNowBtn.dataset.homeEmptyAdd = '1';
        changeGearBtn.classList.add('kp-hidden');
      }
    }

    const coffeeCount = vm.coffees.length;
    const cafeCount = vm.counts.cafeCount ?? 0;
    const shelfLabel =
      coffeeCount > 0
        ? `My Coffee Shelf (${coffeeCount})`
        : 'My Coffee Shelf';
    if (shelfTitleEl.textContent !== shelfLabel) {
      shelfTitleEl.textContent = shelfLabel;
    }
    const shopSub =
      cafeCount > 0
        ? `${cafeCount} ${cafeCount === 1 ? 'stamp' : 'stamps'} · 1-tap usuals`
        : '1-tap usuals & café ledger';
    if (shopSubEl.textContent !== shopSub) {
      shopSubEl.textContent = shopSub;
    }

    const footKey = `${coffeeCount}|${cafeCount}`;
    if (footKey !== lastFootKey) {
      lastFootKey = footKey;
      if (coffeeCount === 0 && cafeCount === 0) {
        footEl.innerHTML =
          '<button type="button" class="bt-quiet-link" data-home-restore="1">Have a BeanTelligence save file? Restore backup</button>';
      } else {
        footEl.innerHTML = `
          <button type="button" class="bt-quiet-link" data-home-go="cupping">Taste &amp; Fix a recent brew</button>
          <span aria-hidden="true">&middot;</span>
          <button type="button" class="bt-quiet-link" data-home-go="lab">Open Coffee Lab</button>
        `;
      }
    }
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-home-brew-now]')) {
      actions.onBarIntentFocus?.('neutral');
      if (!latestHasCoffees || brewNowBtn.dataset.homeEmptyAdd === '1') {
        if (actions.onStartEditCoffee) {
          actions.onStartEditCoffee(null);
        } else {
          actions.onNavigate('entry');
        }
        return;
      }
      if (actions.onQuickRepeatBrewFromHome) {
        actions.onQuickRepeatBrewFromHome(latestActiveCoffeeId ?? undefined);
      } else {
        actions.onNavigate('brew');
      }
      return;
    }

    if (target.closest('[data-home-add-bag]')) {
      actions.onBarIntentFocus?.('neutral');
      if (actions.onStartEditCoffee) {
        actions.onStartEditCoffee(null);
      } else {
        actions.onNavigate('entry');
      }
      return;
    }

    const navBtn = target.closest<HTMLElement>('[data-home-go]');
    if (navBtn && navBtn.dataset.homeGo) {
      const dest = navBtn.dataset.homeGo as 'shelf' | 'gear' | 'shop' | 'cupping' | 'lab';
      actions.onBarIntentFocus?.('neutral');
      actions.onNavigate(dest);
      return;
    }

    if (target.closest('[data-home-restore]')) {
      onTriggerRestoreFile();
    }
  };

  const onFocusEnter = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    const btn = target?.closest<HTMLElement>('[data-intent-focus]');
    const focus = btn?.dataset.intentFocus;
    if (focus === 'make' || focus === 'shop') {
      actions.onBarIntentFocus?.(focus);
    }
  };

  const onFocusLeave = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (target?.closest('[data-intent-focus]')) {
      actions.onBarIntentFocus?.('neutral');
    }
  };

  root.addEventListener('click', onClick);
  choicesCol.addEventListener('pointerover', onFocusEnter);
  choicesCol.addEventListener('pointerout', onFocusLeave);
  choicesCol.addEventListener('focusin', onFocusEnter);
  choicesCol.addEventListener('focusout', onFocusLeave);

  return {
    element: root,
    update,
    getHomeStageMount: () => stageCanvasHost,
    dispose(): void {
      root.removeEventListener('click', onClick);
      choicesCol.removeEventListener('pointerover', onFocusEnter);
      choicesCol.removeEventListener('pointerout', onFocusLeave);
      choicesCol.removeEventListener('focusin', onFocusEnter);
      choicesCol.removeEventListener('focusout', onFocusLeave);
    },
  };
}
