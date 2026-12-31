/**
 * BeanTelligence — Screen 1: Two Physical Roastery Objects on the Bar (`home`)
 *  - Seamless #F6F3EC live 3D studio stage (`getHomeStageMount()`).
 *  - Object 1: Barista Brew Clipboard (`Make Coffee` — Persimmon-Terracotta 3D lip)
 *    showing live loaded bag + ready spec (`<Coffee> · <Method> · <Temp>`).
 *  - Object 2: Stamped Café Tasting Passport (`At a Coffee Shop` — Midnight Slate-Teal 3D lip)
 *    with a `-2deg` rotated Marigold rubber ink stamp showing live café stamp count.
 *  - Zero coffee-list wall, zero export clutter, zero vertical scroll.
 */

import { renderUiIcon } from '../icons/customIcons.ts';
import type { ScreenController, UiActions, UiViewModel } from '../types.ts';
import { formatTemp } from '../utils/formatters.ts';

export interface HomeShelfController extends ScreenController {
  getHomeStageMount(): HTMLElement;
}

function buildTimeSubline(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning. Pick up your kettle or stamp your café passport.';
  if (hour < 17) return 'Good afternoon. Pick up your kettle or stamp your café passport.';
  return 'Good evening. Pick up your kettle or stamp your café passport.';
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

  // ---- 2. Calm Question + Two Tactile Roastery Bar Objects ----
  const choicesCol = document.createElement('div');
  choicesCol.className = 'bt-home-choices';
  choicesCol.innerHTML = `
    <div class="bt-home-greeting">
      <h1 class="bt-home-greeting__line">Where are you having <span class="bt-home-greeting__accent">coffee?</span></h1>
      <p class="bt-home-greeting__sub" data-home-subline="1">${buildTimeSubline()}</p>
    </div>

    <div class="bt-intent-stack" role="navigation" aria-label="Choose your coffee experience">
      <button type="button" class="bt-intent-btn bt-intent-btn--brew" data-home-go="gear" data-intent-focus="make">
        <span class="bt-intent-btn__glyph">${renderUiIcon('brewer', { size: 28 })}</span>
        <span class="bt-intent-btn__copy">
          <span class="bt-intent-btn__title">Make Coffee</span>
          <span class="bt-intent-btn__sub bt-tnum" data-home-brew-spec="1">Load your first specialty bag</span>
        </span>
        <span class="bt-intent-btn__arrow" aria-hidden="true">${renderUiIcon('chevronRight', { size: 22 })}</span>
      </button>

      <button type="button" class="bt-intent-btn bt-intent-btn--shop" data-home-go="shop" data-intent-focus="shop">
        <span class="bt-intent-btn__glyph">${renderUiIcon('cafeShop', { size: 28 })}</span>
        <span class="bt-intent-btn__copy">
          <span class="bt-intent-btn__title">At a Coffee Shop</span>
          <span class="bt-intent-btn__sub">Log a café drink or flip your tasting passport</span>
        </span>
        <span class="bt-intent-btn__tail">
          <span class="bt-passport-stamp bt-tnum" data-home-shop-stamp="1">STAMP #1</span>
        </span>
      </button>
    </div>

    <div class="bt-home-foot" data-home-foot="1"></div>
  `;

  root.append(stageWrap, choicesCol);

  const sublineEl = choicesCol.querySelector('[data-home-subline]') as HTMLElement;
  const brewSpecEl = choicesCol.querySelector('[data-home-brew-spec]') as HTMLElement;
  const shopStampEl = choicesCol.querySelector('[data-home-shop-stamp]') as HTMLElement;
  const footEl = choicesCol.querySelector('[data-home-foot]') as HTMLElement;

  let lastFootKey = '';
  let lastSpecText = '';
  let lastStampText = '';

  const update = (vm: UiViewModel): void => {
    const rawSub = (vm.homeGreetingLine?.trim() ?? '').replace(/\s*\u2014\s*/g, ' · ');
    const safeSub =
      rawSub.length > 0 && !/beanjamin/i.test(rawSub) ? rawSub : buildTimeSubline();
    if (sublineEl.textContent !== safeSub) {
      sublineEl.textContent = safeSub;
    }

    const activeBag =
      vm.coffees.find((c) => c.id === vm.activeCoffeeId || c.coffeeId === vm.activeCoffeeId) ??
      vm.coffees[0] ??
      null;
    const activeMethod = vm.brewMethods.find((m) => m.id === vm.activeMethodId);
    const recipe = vm.activeRecipe;
    const nextSpec = activeBag
      ? [
          activeBag.name,
          activeMethod?.shortName ?? vm.activeMethodId,
          recipe ? formatTemp(recipe.tempF, recipe.tempC, vm.tempUnit) : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : 'Load your first specialty bag';
    if (nextSpec !== lastSpecText) {
      lastSpecText = nextSpec;
      brewSpecEl.textContent = nextSpec;
    }

    const cafeCount = vm.counts.cafeCount ?? 0;
    const nextStamp =
      cafeCount <= 0
        ? 'STAMP #1'
        : cafeCount === 1
          ? '1 STAMP'
          : `${cafeCount} STAMPS`;
    if (nextStamp !== lastStampText) {
      lastStampText = nextStamp;
      shopStampEl.textContent = nextStamp;
    }

    const coffeeCount = vm.coffees.length;
    const footKey = `${coffeeCount}|${cafeCount}`;
    if (footKey !== lastFootKey) {
      lastFootKey = footKey;
      if (coffeeCount === 0 && cafeCount === 0) {
        footEl.innerHTML =
          '<button type="button" class="bt-quiet-link" data-home-restore="1">Have a BeanTelligence save file? Restore backup</button>';
      } else {
        const links: string[] = [
          '<button type="button" class="bt-quiet-link" data-home-go="cupping">Cup a recent brew</button>',
        ];
        if (coffeeCount > 0) {
          links.push(
            `<button type="button" class="bt-quiet-link bt-tnum" data-home-go="gear">${coffeeCount} ${coffeeCount === 1 ? 'coffee' : 'coffees'}</button>`,
          );
        }
        if (cafeCount > 0) {
          links.push(
            `<button type="button" class="bt-quiet-link bt-tnum" data-home-go="shop">${cafeCount} ${cafeCount === 1 ? 'café drink' : 'café drinks'}</button>`,
          );
        }
        footEl.innerHTML = links.join('<span aria-hidden="true">&middot;</span>');
      }
    }
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    const navBtn = target.closest<HTMLElement>('[data-home-go]');
    if (navBtn && navBtn.dataset.homeGo) {
      const dest = navBtn.dataset.homeGo as 'gear' | 'shop' | 'cupping';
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
