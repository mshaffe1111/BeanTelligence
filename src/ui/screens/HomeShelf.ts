/**
 * BeanTelligence — Screen 1: Calm 2-Door Zero-Scroll Front Door (`home`)
 *  - Zero coffee-list wall, zero creepy bean mascot, zero box clutter.
 *  - Seamless #F9F7F3 (oklch(0.978 0.007 78)) live 3D studio stage (`getHomeStageMount()`).
 *  - Clear Primary/Secondary visual hierarchy:
 *      1. Make Coffee      (Terracotta Hero CTA #C24D2C -> #/gear)
 *      2. At a Coffee Shop (Elevated White Card #FFFFFF + quiet Sage icon -> #/shop)
 *  - Hovering/focusing either door subtly cues the 3D scene (`onBarIntentFocus`).
 *  - One quiet footer line linking to Cup a recent brew + collection counts (or backup restore).
 */

import { renderUiIcon } from '../icons/customIcons.ts';
import type { ScreenController, UiActions, UiViewModel } from '../types.ts';

export interface HomeShelfController extends ScreenController {
  getHomeStageMount(): HTMLElement;
}

function buildTimeSubline(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning — choose where your cup starts.';
  if (hour < 17) return 'Good afternoon — choose where your cup starts.';
  return 'Good evening — choose where your cup starts.';
}

export function createHomeShelfScreen(
  actions: UiActions,
  onTriggerRestoreFile: () => void,
): HomeShelfController {
  const root = document.createElement('section');
  root.className = 'bt-home-welcome';
  root.dataset.screen = 'home';
  root.setAttribute('aria-label', 'BeanTelligence Front Door');

  // ---- 1. Seamless Live 3D Craft Studio Stage (0px Seam into #F4F8F8) ----
  const stageWrap = document.createElement('div');
  stageWrap.className = 'bt-home-stage';

  const stageCanvasHost = document.createElement('div');
  stageCanvasHost.className = 'bt-home-stage__canvas';
  stageCanvasHost.dataset.stageMount = 'home';
  stageCanvasHost.setAttribute('aria-label', 'Live 3D pour-over kettle, dripper, and café mug studio');

  stageWrap.appendChild(stageCanvasHost);

  // ---- 2. Calm Question + 2 Unmistakable Doors ----
  const choicesCol = document.createElement('div');
  choicesCol.className = 'bt-home-choices';
  choicesCol.innerHTML = `
    <div class="bt-home-greeting">
      <h1 class="bt-home-greeting__line">Where are you having <span class="bt-home-greeting__accent">coffee?</span></h1>
      <p class="bt-home-greeting__sub" data-home-subline="1">${buildTimeSubline()}</p>
    </div>

    <div class="bt-intent-stack" role="navigation" aria-label="Choose your coffee experience">
      <button type="button" class="bt-intent-btn bt-intent-btn--brew" data-home-go="gear" data-intent-focus="make">
        <span class="bt-intent-btn__badge">${renderUiIcon('brewer', { size: 24 })}</span>
        <span class="bt-intent-btn__copy">
          <span class="bt-intent-btn__title">Make Coffee</span>
          <span class="bt-intent-btn__sub">Pick from your saved beans or add a new bag</span>
        </span>
        ${renderUiIcon('chevronRight', { size: 20 })}
      </button>

      <button type="button" class="bt-intent-btn bt-intent-btn--shop" data-home-go="shop" data-intent-focus="shop">
        <span class="bt-intent-btn__badge">${renderUiIcon('cafeShop', { size: 24 })}</span>
        <span class="bt-intent-btn__copy">
          <span class="bt-intent-btn__title">At a Coffee Shop</span>
          <span class="bt-intent-btn__sub">Log a café drink or browse places you loved</span>
        </span>
        ${renderUiIcon('chevronRight', { size: 20 })}
      </button>
    </div>

    <div class="bt-home-foot" data-home-foot="1"></div>
  `;

  root.append(stageWrap, choicesCol);

  const sublineEl = choicesCol.querySelector('[data-home-subline]') as HTMLElement;
  const footEl = choicesCol.querySelector('[data-home-foot]') as HTMLElement;

  let lastFootKey = '';

  const update = (vm: UiViewModel): void => {
    const rawSub = vm.homeGreetingLine?.trim() ?? '';
    const safeSub =
      rawSub.length > 0 && !/beanjamin/i.test(rawSub) ? rawSub : buildTimeSubline();
    if (sublineEl.textContent !== safeSub) {
      sublineEl.textContent = safeSub;
    }

    const coffeeCount = vm.coffees.length;
    const cafeCount = vm.counts.cafeCount ?? 0;
    const footKey = `${coffeeCount}|${cafeCount}`;
    if (footKey !== lastFootKey) {
      lastFootKey = footKey;
      if (coffeeCount === 0 && cafeCount === 0) {
        footEl.innerHTML =
          '<button type="button" class="bt-quiet-link" data-home-restore="1">Have a BeanTelligence save file? Restore backup</button>';
      } else {
        const parts: string[] = [];
        if (coffeeCount > 0) {
          parts.push(`${coffeeCount} ${coffeeCount === 1 ? 'coffee' : 'coffees'}`);
        }
        if (cafeCount > 0) {
          parts.push(`${cafeCount} ${cafeCount === 1 ? 'café drink' : 'café drinks'}`);
        }
        footEl.innerHTML = `
          <button type="button" class="bt-quiet-link" data-home-go="cupping">Cup a recent brew</button>
          <span aria-hidden="true">&middot;</span>
          <span class="bt-tnum">${parts.join(' · ')}</span>
        `;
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
