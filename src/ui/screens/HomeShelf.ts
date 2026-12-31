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
import type { ConciergeMood, ScreenController, UiActions, UiViewModel } from '../types.ts';
import { escapeHtml, formatTemp } from '../utils/formatters.ts';
import { recommendMorningConciergePicks } from '../utils/sprint15Instruments.ts';
import { setModalOverlayState } from '../utils/sprint16PalateHelpers.ts';

export interface HomeShelfController extends ScreenController {
  getHomeStageMount(): HTMLElement;
}

function buildStageTagline(): string {
  return 'Extraction physics · Live 3D pour coaching · Sensory tasting';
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
      <div id="bt-home-brand-crest" class="bt-home-crest" aria-label="BeanTelligence Specialty Coffee Studio">
        <img
          id="bt-home-logo-img"
          class="bt-home-brand-logo"
          src="./art/beantelligence_logo.png"
          alt="BeanTelligence Specialty Coffee Studio"
          width="360"
          height="134"
          decoding="async"
        />
      </div>
      <h1 class="bt-home-greeting__line">Dial In Every Bag <span class="bt-home-greeting__accent">&middot; Real Coffee Science</span></h1>
      <p class="bt-home-greeting__sub" data-home-subline="1">${buildStageTagline()}</p>
    </div>

    <div class="bt-home-hero-blade" data-home-hero-blade="1" data-intent-focus="make">
      <div class="bt-home-hero-blade__spine" aria-hidden="true"></div>
      <div class="bt-home-hero-blade__inner">
        <div class="bt-home-hero-blade__top">
          <img src="./art/brewers/v60.png" class="bt-home-hero-blade__art" data-home-hero-art="1" alt="" width="40" height="40" decoding="async" />
          <div class="bt-home-hero-blade__meta">
            <div class="bt-home-hero-blade__kicker-row">
              <span class="bt-home-hero-blade__kicker" data-home-hero-kicker="1">ON BAR NOW</span>
              <span id="bt-home-device-badge" class="bt-home-device-pill" data-home-device-name="1">Hario V60</span>
            </div>
            <strong class="bt-home-hero-blade__name" data-home-hero-name="1">Add your first specialty bag</strong>
            <span class="bt-home-hero-blade__spec bt-tnum" data-home-brew-spec="1">Type a name or snap a bag photo to begin</span>
          </div>
        </div>
        <div class="bt-home-hero-blade__actions" data-home-hero-actions="1">
          <button type="button" id="bt-home-brew-now" class="bt-btn bt-btn--terracotta bt-home-brew-now-btn" data-home-brew-now="1">
            <span data-home-brew-now-label="1">Brew Coffee Again &rarr;</span>
          </button>
          <button type="button" id="bt-home-change-gear" class="bt-btn bt-btn--compact bt-home-change-gear-btn" data-home-go="gear">
            <span>Switch Brewer</span>
          </button>
        </div>
        <div class="bt-home-hero-blade__subactions" aria-label="Choose or start a coffee">
          <button type="button" id="bt-home-pick-saved" class="bt-home-subdoor-btn" data-home-pick-saved="1">
            <span>Pick Saved Coffee</span>
          </button>
          <button type="button" id="bt-home-quick-brew" class="bt-home-subdoor-btn bt-home-subdoor-btn--accent" data-home-quick-brew="1">
            <span>Quick 1-Cup</span>
          </button>
        </div>
      </div>
    </div>

    <div class="bt-home-doors" role="navigation" aria-label="Main coffee actions">
      <button type="button" id="bt-home-add-bag" class="bt-home-door bt-home-door--add" data-home-start-new="1" data-intent-focus="make">
        <span class="bt-home-door__icon">${renderUiIcon('brewer', { size: 22 })}</span>
        <span class="bt-home-door__copy">
          <span class="bt-home-door__title">Brew a New Cup &middot; Enter Bean Info</span>
          <span class="bt-home-door__sub">Use AI / label photo or enter bean details manually</span>
        </span>
        <span class="bt-home-door__chev" aria-hidden="true">${renderUiIcon('chevronRight', { size: 18 })}</span>
      </button>

      <div class="bt-home-doors__pair">
        <button type="button" id="bt-home-open-shelf" class="bt-home-door bt-home-door--shelf bt-home-door--tile" data-home-go="shelf" data-intent-focus="make">
          <span class="bt-home-door__head-row">
            <span class="bt-home-door__icon">${renderUiIcon('shelf', { size: 20 })}</span>
            <span class="bt-home-door__title" data-home-shelf-title="1">My Coffees + Spend</span>
          </span>
          <span class="bt-home-door__sub bt-tnum" data-home-shelf-sub="1">On Counter &middot; $ Spend</span>
        </button>

        <button type="button" id="bt-home-open-shop" class="bt-home-door bt-home-door--shop bt-home-door--tile" data-home-go="shop" data-intent-focus="shop">
          <span class="bt-home-door__head-row">
            <span class="bt-home-door__icon">${renderUiIcon('cafeShop', { size: 20 })}</span>
            <span class="bt-home-door__title">Caf&eacute; Tasting Passport</span>
          </span>
          <span class="bt-home-door__sub bt-tnum" data-home-shop-sub="1">Bought a drink? 1-tap usuals</span>
        </button>
      </div>
    </div>

    <div class="bt-home-foot" data-home-foot="1"></div>
    <div id="bt-home-concierge-host" class="bt-concierge-host kp-hidden" data-home-concierge-host="1"></div>
  `;

  root.append(stageWrap, choicesCol);

  const deviceNameEl = choicesCol.querySelector('[data-home-device-name]') as HTMLElement;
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
  const shelfSubEl = choicesCol.querySelector('[data-home-shelf-sub]') as HTMLElement;
  const shopSubEl = choicesCol.querySelector('[data-home-shop-sub]') as HTMLElement;
  const footEl = choicesCol.querySelector('[data-home-foot]') as HTMLElement;
  const conciergeHostEl = choicesCol.querySelector('[data-home-concierge-host]') as HTMLElement;

  let lastFootKey = '';
  let lastHeroKey = '';
  let latestActiveCoffeeId: string | null = null;
  let latestHasCoffees = false;
  let latestHomeVm: UiViewModel | null = null;
  let conciergeOpen = false;
  let conciergeMood: ConciergeMood = 'bright_juicy';
  let conciergeEveningDecafOnly = false;

  const renderConciergeSheet = (): void => {
    const vm = latestHomeVm;
    if (!conciergeOpen || !vm) {
      conciergeHostEl.classList.add('kp-hidden');
      conciergeHostEl.innerHTML = '';
      setModalOverlayState('home-concierge-sheet', false);
      return;
    }
    setModalOverlayState('home-concierge-sheet', true, () => {
      if (conciergeOpen) {
        conciergeOpen = false;
        renderConciergeSheet();
      }
    });
    const localHour =
      typeof vm.localHourOverride === 'number' ? vm.localHourOverride : new Date().getHours();
    const isEvening = localHour >= 16 || localHour < 5;
    const picks = recommendMorningConciergePicks(
      vm.coffees,
      vm.shelfBags,
      vm.tastings,
      localHour,
      conciergeMood,
      conciergeEveningDecafOnly,
    );
    conciergeHostEl.classList.remove('kp-hidden');
    conciergeHostEl.innerHTML = `
      <div class="bt-concierge-backdrop" data-home-concierge-close="1"></div>
      <div class="bt-concierge-sheet" role="dialog" aria-modal="true" aria-label="Pick My Cup For Me Barista Concierge">
        <div class="bt-concierge-sheet__head">
          <div>
            <span class="bt-concierge-sheet__kicker">${isEvening ? 'EVENING BARISTA CONCIERGE' : 'MORNING BARISTA CONCIERGE'}</span>
            <h3>Pick My Cup For Me</h3>
          </div>
          <button type="button" class="bt-icon-action bt-concierge-sheet__close" data-home-concierge-close="1" aria-label="Close Pick My Cup concierge">
            ${renderUiIcon('close', { size: 20 })}
          </button>
        </div>
        <div class="bt-concierge-sheet__body">
          <div class="bt-concierge-moods" role="group" aria-label="Choose your cup mood">
            <button type="button" class="bt-concierge-mood-btn" data-concierge-mood="bright_juicy" aria-pressed="${conciergeMood === 'bright_juicy' ? 'true' : 'false'}">Bright &amp; Juicy</button>
            <button type="button" class="bt-concierge-mood-btn" data-concierge-mood="sweet_chocolate" aria-pressed="${conciergeMood === 'sweet_chocolate' ? 'true' : 'false'}">Sweet &amp; Cocoa</button>
            <button type="button" class="bt-concierge-mood-btn" data-concierge-mood="fast_espresso" aria-pressed="${conciergeMood === 'fast_espresso' ? 'true' : 'false'}">Fast 60s Shot</button>
            <button type="button" class="bt-concierge-mood-btn" data-concierge-mood="surprise" aria-pressed="${conciergeMood === 'surprise' ? 'true' : 'false'}">Surprise Me</button>
          </div>
          ${
            isEvening
              ? `<button type="button" class="bt-concierge-decaf-btn" data-concierge-decaf-toggle="1" aria-pressed="${conciergeEveningDecafOnly ? 'true' : 'false'}">Evening Sleep-Safe Decaf Only (${conciergeEveningDecafOnly ? 'On' : 'Off'})</button>`
              : ''
          }
          <div class="bt-concierge-picks">
            ${
              picks.length === 0
                ? `<p class="kp-hint">No open coffees on your shelf yet. Start a Quick 1-Cup or add your first bag!</p>`
                : picks
                    .map(
                      (p, idx) => `
                        <article class="bt-concierge-pick ${idx === 0 ? 'is-top' : ''}">
                          <div class="bt-concierge-pick__top">
                            <div>
                              <span class="bt-concierge-pick__rank">${idx === 0 ? 'TOP PICK FOR NOW' : `OPTION #${idx + 1}`}</span>
                              <strong>${escapeHtml(p.bag.name || 'Coffee Bag')}</strong>
                              ${p.bag.roaster ? `<span class="bt-concierge-pick__roaster">${escapeHtml(p.bag.roaster)}</span>` : ''}
                            </div>
                            <button type="button" class="bt-btn bt-btn--compact bt-btn--terracotta" data-concierge-brew="${escapeHtml(p.bag.id)}" data-concierge-method="${escapeHtml(p.suggestedMethodId ?? '')}">
                              <span>Brew &rarr;</span>
                            </button>
                          </div>
                          <p class="bt-concierge-pick__reason">${escapeHtml(p.headlineReason)}</p>
                          ${
                            p.badges.length > 0
                              ? `<div class="bt-concierge-pick__badges">${p.badges.map((b) => `<span>${escapeHtml(b)}</span>`).join('')}</div>`
                              : ''
                          }
                        </article>
                      `,
                    )
                    .join('')
            }
          </div>
        </div>
        <div class="bt-concierge-sheet__foot">
          <button type="button" class="bt-btn bt-btn--forest bt-concierge-sheet__done" data-home-concierge-close="1">
            <span>Close</span>
          </button>
        </div>
      </div>
    `;
  };

  const update = (vm: UiViewModel): void => {
    latestHomeVm = vm;
    if (conciergeOpen && vm.route !== 'home') {
      conciergeOpen = false;
      renderConciergeSheet();
    }
    const rawSub = (vm.homeGreetingLine?.trim() ?? '').replace(/\s*\u2014\s*/g, ' · ');
    const safeSub =
      rawSub.length > 0 && !/beanjamin|good morning|good afternoon|good evening/i.test(rawSub)
        ? rawSub
        : buildStageTagline();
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

    const activeDeviceLabel = activeMethod?.shortName ?? activeMethod?.name ?? vm.activeMethodId;
    if (deviceNameEl.textContent !== activeDeviceLabel) {
      deviceNameEl.textContent = activeDeviceLabel;
    }

    const quickBrew = vm.quickBrew;
    const isQuickMode = Boolean(quickBrew?.active);
    const artSrc = activeBag || isQuickMode ? `./art/brewers/${vm.activeMethodId}.png` : './art/roastery_bag.png';
    const heroKey = `${isQuickMode ? `qb:${quickBrew?.roastLevel}:${quickBrew?.process}:${quickBrew?.decaf}` : (activeBag?.id ?? 'none')}|${activeBag?.name ?? ''}|${vm.activeMethodId}|${recipe?.doseG ?? ''}|${recipe?.waterG ?? ''}|${recipe?.tempF ?? ''}|${vm.tempUnit}|${palette.spineAccentHex}|${shelfMatch?.storageStatus ?? ''}`;
    if (heroKey !== lastHeroKey) {
      lastHeroKey = heroKey;
      heroBladeEl.style.setProperty('--home-bag-surface', palette.cardSurfaceHex);
      heroBladeEl.style.setProperty('--home-bag-spine', palette.spineAccentHex);
      heroBladeEl.style.setProperty('--home-bag-ink', palette.inkHex);
      heroBladeEl.style.setProperty('--home-bag-foil', palette.foilBadgeHex);
      heroArtEl.src = artSrc;

      if (isQuickMode && quickBrew) {
        heroKickerEl.textContent = 'ON BAR · QUICK SINGLE-DOSE';
        heroNameEl.textContent = quickBrew.label || 'Quick 1-Cup (No Bag)';
        const specParts: string[] = [];
        if (recipe) {
          specParts.push(`${recipe.doseG.toFixed(1)}g`);
          specParts.push(`${Math.round(recipe.waterG)}g`);
          specParts.push(formatTemp(recipe.tempF, recipe.tempC, vm.tempUnit));
        }
        specParts.push(quickBrew.decaf ? 'Decaf' : 'No bag saved');
        brewSpecEl.textContent = specParts.join(' · ');
        brewNowLabelEl.textContent = 'Brew Quick 1-Cup Now\u00A0→';
        brewNowBtn.dataset.homeEmptyAdd = '0';
        changeGearBtn.classList.remove('kp-hidden');
      } else if (activeBag) {
        heroKickerEl.textContent = activeBag.roaster?.trim()
          ? `ON BAR · ${activeBag.roaster.trim()}`
          : `ON BAR · ${activeMethod?.shortName ?? 'READY'}`;
        heroNameEl.textContent = activeBag.name || 'Your Active Coffee';
        const specParts: string[] = [];
        if (recipe) {
          specParts.push(`${recipe.doseG.toFixed(1)}g`);
          specParts.push(`${Math.round(recipe.waterG)}g`);
          specParts.push(formatTemp(recipe.tempF, recipe.tempC, vm.tempUnit));
        }
        if (shelfMatch?.storageStatus === 'low') {
          specParts.push('Running Low');
        } else if (shelfMatch?.storageStatus === 'finished') {
          specParts.push('All Out');
        }
        brewSpecEl.textContent =
          specParts.length > 0 ? specParts.join(' · ') : '1-tap into your live guided timer';
        brewNowLabelEl.textContent = `Brew ${compactBagTitle(activeBag.name, 13)} Again\u00A0→`;
        brewNowBtn.dataset.homeEmptyAdd = '0';
        changeGearBtn.classList.remove('kp-hidden');
      } else {
        heroKickerEl.textContent = 'WELCOME TO YOUR COFFEE BAR';
        heroNameEl.textContent = 'Brew 1 cup now or enter bean info';
        brewSpecEl.textContent = 'No bag required · start a 1-cup brew or use AI / photo';
        brewNowLabelEl.textContent = 'Brew Quick 1-Cup Now\u00A0→';
        brewNowBtn.dataset.homeEmptyAdd = '1';
        changeGearBtn.classList.remove('kp-hidden');
      }
    }

    const coffeeCount = vm.coffees.length;
    const onCounterCount = vm.coffees.filter((c) => !c.finished && !c.isFrozen).length;
    const trackedSpend =
      vm.coffeeSpend?.allTimeTotalSpend ??
      vm.coffees.reduce((s, c) => s + (typeof c.price === 'number' && c.price > 0 ? c.price : 0), 0);
    const cafeCount = vm.counts.cafeCount ?? 0;
    const shelfLabel = 'My Coffees + Spend';
    if (shelfTitleEl.textContent !== shelfLabel) {
      shelfTitleEl.textContent = shelfLabel;
    }
    const shelfSub =
      coffeeCount > 0
        ? trackedSpend > 0
          ? `${onCounterCount} On Counter · $${Math.round(trackedSpend)} spend`
          : `${onCounterCount} On Counter · ${coffeeCount} total`
        : 'On Counter · $ Spend';
    if (shelfSubEl.textContent !== shelfSub) {
      shelfSubEl.textContent = shelfSub;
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
          '<button type="button" class="bt-quiet-link bt-home-foot__link" data-home-restore="1">Have a save file? Restore backup</button>';
      } else {
        footEl.innerHTML = `
          <button type="button" id="bt-home-pick-for-me" class="bt-quiet-link bt-home-foot__link" data-home-concierge-open="1">Pick My Cup</button>
          <span class="bt-home-foot__dot" aria-hidden="true">&middot;</span>
          <button type="button" class="bt-quiet-link bt-home-foot__link" data-home-go="cupping">Taste + Tune</button>
          <span class="bt-home-foot__dot" aria-hidden="true">&middot;</span>
          <button type="button" class="bt-quiet-link bt-home-foot__link" data-home-go="lab">Lab</button>
        `;
      }
    }
    if (conciergeOpen) renderConciergeSheet();
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-home-brew-now]')) {
      actions.onBarIntentFocus?.('neutral');
      if (!latestHasCoffees || brewNowBtn.dataset.homeEmptyAdd === '1') {
        actions.onToggleQuickBrewMode?.(true);
        actions.onNavigate('gear');
        return;
      }
      if (actions.onQuickRepeatBrewFromHome) {
        actions.onQuickRepeatBrewFromHome(latestActiveCoffeeId ?? undefined);
      } else {
        actions.onNavigate('brew');
      }
      return;
    }

    if (target.closest('[data-home-quick-brew]')) {
      actions.onBarIntentFocus?.('neutral');
      actions.onToggleQuickBrewMode?.(true);
      actions.onNavigate('gear');
      return;
    }

    if (target.closest('[data-home-pick-saved]')) {
      actions.onBarIntentFocus?.('neutral');
      actions.onToggleQuickBrewMode?.(false);
      actions.onNavigate(latestHasCoffees ? 'shelf' : 'entry');
      return;
    }

    if (target.closest('[data-home-start-new]') || target.closest('[data-home-add-bag]')) {
      actions.onBarIntentFocus?.('neutral');
      if (actions.onStartNewCoffeeFlow) {
        actions.onStartNewCoffeeFlow();
      } else {
        actions.onClearEntryDraft?.();
        if (actions.onStartEditCoffee) {
          actions.onStartEditCoffee(null);
        } else {
          actions.onNavigate('entry');
        }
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

    if (target.closest('[data-home-concierge-open]')) {
      conciergeOpen = true;
      actions.onPlayDialDetentTick?.();
      renderConciergeSheet();
      return;
    }

    if (target.closest('[data-home-concierge-close]')) {
      conciergeOpen = false;
      renderConciergeSheet();
      return;
    }

    const moodBtn = target.closest<HTMLElement>('[data-concierge-mood]');
    if (moodBtn?.dataset.conciergeMood) {
      conciergeMood = moodBtn.dataset.conciergeMood as ConciergeMood;
      actions.onPlayDialDetentTick?.();
      renderConciergeSheet();
      return;
    }

    if (target.closest('[data-concierge-decaf-toggle]')) {
      conciergeEveningDecafOnly = !conciergeEveningDecafOnly;
      renderConciergeSheet();
      return;
    }

    const conciergeBrewBtn = target.closest<HTMLElement>('[data-concierge-brew]');
    if (conciergeBrewBtn?.dataset.conciergeBrew) {
      const id = conciergeBrewBtn.dataset.conciergeBrew;
      const mId = conciergeBrewBtn.dataset.conciergeMethod;
      conciergeOpen = false;
      renderConciergeSheet();
      actions.onToggleQuickBrewMode?.(false);
      if (mId) actions.onSelectMethod(mId as Parameters<UiActions['onSelectMethod']>[0]);
      if (actions.onQuickRepeatBrewFromHome) {
        actions.onQuickRepeatBrewFromHome(id);
      } else {
        actions.onSelectCoffee(id, 'brew');
      }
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

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape' && conciergeOpen) {
      ev.preventDefault();
      conciergeOpen = false;
      renderConciergeSheet();
    }
  };

  const onCloseTopModal = (): void => {
    if (conciergeOpen) {
      conciergeOpen = false;
      renderConciergeSheet();
    }
  };

  const onRouteHashChange = (): void => {
    if (conciergeOpen) {
      conciergeOpen = false;
      renderConciergeSheet();
    }
  };

  root.addEventListener('click', onClick);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('bt:close-top-modal', onCloseTopModal);
  window.addEventListener('hashchange', onRouteHashChange);
  choicesCol.addEventListener('pointerover', onFocusEnter);
  choicesCol.addEventListener('pointerout', onFocusLeave);
  choicesCol.addEventListener('focusin', onFocusEnter);
  choicesCol.addEventListener('focusout', onFocusLeave);

  return {
    element: root,
    update,
    getHomeStageMount: () => stageCanvasHost,
    dispose(): void {
      conciergeOpen = false;
      setModalOverlayState('home-concierge-sheet', false);
      root.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('bt:close-top-modal', onCloseTopModal);
      window.removeEventListener('hashchange', onRouteHashChange);
      choicesCol.removeEventListener('pointerover', onFocusEnter);
      choicesCol.removeEventListener('pointerout', onFocusLeave);
      choicesCol.removeEventListener('focusin', onFocusEnter);
      choicesCol.removeEventListener('focusout', onFocusLeave);
    },
  };
}
