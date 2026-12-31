/**
 * BeanTelligence — Sprint 12 (BT-137) "What's this?" Friendly Coffee Learning Micro-Cards
 *
 * Low-floor, warm human coffee hospitality paired with optional 1-tap 20-year master notes.
 * Consumes `vm.learningCards` when supplied by core, with warm built-in fallbacks so beginners
 * can always understand every specialty term right where they brew.
 */

import type { CoffeeLearningCard } from '../../core/contracts.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import { escapeHtml } from '../utils/formatters.ts';

export interface CoffeeLearningDrawerController {
  readonly element: HTMLElement;
  update(cards?: readonly CoffeeLearningCard[]): void;
  dispose(): void;
}

const FALLBACK_LEARNING_CARDS: readonly CoffeeLearningCard[] = [
  {
    id: 'processes',
    term: 'Washed / Natural / Honey',
    plainTitle: 'How the coffee cherry was dried (and no, Honey has zero bee honey!)',
    warmExplanation:
      'Washed beans have the fruit rinsed off before drying for crisp, tea-like clarity. Natural beans dry inside the whole cherry for bold berry jamminess, and Honey beans keep a sticky fruit layer (mucilage) on the seed for silky sweetness.',
    masterNote:
      'Mucilage sugars do not soak into the endosperm; microbial fermentation during drying generates volatile esters and increases cell porosity, raising extraction rate and requiring slightly gentler water temps on naturals/anaerobics.',
  },
  {
    id: 'bloom',
    term: 'Why We Bloom',
    plainTitle: 'Wetting fresh grounds first lets trapped roast gas escape',
    warmExplanation:
      'Freshly roasted coffee holds trapped CO2 gas that pushes brewing water away. Pouring 2 to 3 times the coffee weight and pausing 35 to 45 seconds lets bubbles escape so the rest of your pour extracts evenly and tastes sweeter.',
    masterNote:
      'Fresh light roasts (<7 days) benefit from 45-60s blooms or a gentle swirl (Hoffmann/Hedrick 1-2-1) to collapse dry pockets and prevent channeling once percolation begins.',
  },
  {
    id: 'ratio',
    term: '1:16 Brew Ratio',
    plainTitle: '16 grams of water for every 1 gram of ground coffee',
    warmExplanation:
      'Ratio controls how rich or light your cup feels. Lower numbers like 1:14 taste syrupy and bold; higher numbers like 1:17 taste bright, delicate, and tea-like. BeanTelligence handles all the gram math automatically.',
    masterNote:
      'Pour ratio differs from Beverage Yield ratio because wet coffee grounds retain ~2.0 g water per gram of dry dose (L_ret), making a 1:16 pour yield ~1:14 liquid in the carafe.',
  },
  {
    id: 'paper_shape',
    term: 'Cone vs. Flat Paper',
    plainTitle: 'How paper shape shifts brightness vs. sweetness',
    warmExplanation:
      'Pointed Cone papers focus water through a deeper center bed for sparkling florals and bright fruit acidity. Flat Wave papers hold a level coffee bed for rounded chocolate sweetness and forgiving consistency.',
    masterNote:
      'Drippers like Origami and Orea V4 accept both geometries: conical filters cut drawdown time and boost clarity, while flat wave filters equalize hydraulic residence time across the bed.',
  },
  {
    id: 'zero_bypass',
    term: 'Zero-Bypass Brewing',
    plainTitle: 'Every single drop of water flows straight through the coffee',
    warmExplanation:
      'In normal cones, some water sneaks out the paper sidewalls without touching the grounds. Zero-bypass brewers like Pulsar and Ceado Hoop seal the sides so water extracts thoroughly at a noticeably coarser, sweeter grind.',
    masterNote:
      'Eliminating sidewall bypass raises beverage concentration at a given EY%, letting brewers run 1:17 ratios at ~780-820 µm with minimal channeling and high sweetness.',
  },
  {
    id: 'sour_bitter',
    term: 'Sour vs. Bitter',
    plainTitle: 'The 10-second secret to fixing your very next cup',
    warmExplanation:
      'If a cup tastes sharp, lemony, or watery, it under-extracted: grind a couple clicks finer next time. If it tastes dry, hollow, or roasty-bitter, it over-extracted: grind a couple clicks coarser.',
    masterNote:
      'Acids extract earliest, sugars and aromatics peak in the 18-22% EY sweet spot, and dry bitter polyphenols rise sharply past 22% EY or when local fines channeling occurs.',
  },
];

export function createCoffeeLearningDrawer(options: {
  idPrefix: string;
  compact?: boolean;
}): CoffeeLearningDrawerController {
  const root = document.createElement('section');
  root.className = options.compact
    ? 'bt-learn-drawer bt-learn-drawer--compact'
    : 'bt-learn-drawer';
  root.dataset.learningDrawer = options.idPrefix;
  root.setAttribute('aria-label', 'Friendly Coffee Term Guide');

  let cards: readonly CoffeeLearningCard[] = FALLBACK_LEARNING_CARDS;
  let open = false;
  let activeId = cards[0]?.id ?? 'processes';
  let showGeekNote = false;

  root.innerHTML = `
    <button type="button" id="${options.idPrefix}-learn-toggle" class="bt-learn-toggle" data-learn-toggle="1" aria-expanded="false">
      <img src="./art/beanjamin/wave.png" class="bt-learn-toggle__avatar" alt="" width="34" height="34" loading="lazy" decoding="async" />
      <span class="bt-learn-toggle__copy">
        <span class="bt-learn-toggle__title">New to a coffee term? Tap &ldquo;What&rsquo;s this?&rdquo;</span>
        <span class="bt-learn-toggle__sub">Plain-English guides from Beanjamin + optional 20-year geek notes</span>
      </span>
      <span class="bt-learn-toggle__cta">What&rsquo;s this?</span>
      ${renderUiIcon('chevronDown', { size: 17 })}
    </button>

    <div class="bt-learn-body kp-hidden" data-learn-body="1">
      <div class="bt-learn-terms" role="tablist" aria-label="Coffee terms" data-learn-terms="1"></div>
      <article class="bt-learn-card" data-learn-card="1" aria-live="polite"></article>
    </div>
  `;

  const toggleBtn = root.querySelector('[data-learn-toggle]') as HTMLButtonElement;
  const bodyEl = root.querySelector('[data-learn-body]') as HTMLElement;
  const termsEl = root.querySelector('[data-learn-terms]') as HTMLElement;
  const cardEl = root.querySelector('[data-learn-card]') as HTMLElement;

  const renderBody = (): void => {
    toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    bodyEl.classList.toggle('kp-hidden', !open);
    if (!open) return;

    const current = cards.find((c) => c.id === activeId) ?? cards[0];
    if (!current) return;
    activeId = current.id;

    termsEl.innerHTML = cards
      .map(
        (c) => `
          <button type="button" class="bt-learn-term-btn" role="tab" data-learn-term="${escapeHtml(c.id)}" aria-selected="${c.id === activeId ? 'true' : 'false'}">
            ${escapeHtml(c.term)}
          </button>
        `,
      )
      .join('');

    cardEl.innerHTML = `
      <div class="bt-learn-card__head">
        <h3 class="bt-learn-card__title">${escapeHtml(current.plainTitle)}</h3>
      </div>
      <p class="bt-learn-card__text">${escapeHtml(current.warmExplanation)}</p>
      <div class="bt-learn-geek-wrap">
        <button type="button" class="bt-learn-geek-btn" data-learn-geek-toggle="1" aria-expanded="${showGeekNote ? 'true' : 'false'}">
          ${renderUiIcon('labCompass', { size: 16 })}
          <span>${showGeekNote ? 'Hide 20-Year Geek Note' : '20-Year Geek Note'}</span>
        </button>
        <p class="bt-learn-geek-note${showGeekNote ? '' : ' kp-hidden'}">${escapeHtml(current.masterNote)}</p>
      </div>
    `;
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-learn-toggle]')) {
      open = !open;
      renderBody();
      return;
    }

    const termBtn = target.closest<HTMLElement>('[data-learn-term]');
    if (termBtn?.dataset.learnTerm) {
      activeId = termBtn.dataset.learnTerm;
      showGeekNote = false;
      renderBody();
      return;
    }

    if (target.closest('[data-learn-geek-toggle]')) {
      showGeekNote = !showGeekNote;
      renderBody();
    }
  };

  root.addEventListener('click', onClick);

  return {
    element: root,
    update(nextCards?: readonly CoffeeLearningCard[]): void {
      if (nextCards && nextCards.length > 0) {
        cards = nextCards;
        if (!cards.some((c) => c.id === activeId)) {
          activeId = cards[0]!.id;
        }
        if (open) renderBody();
      }
    },
    dispose(): void {
      root.removeEventListener('click', onClick);
    },
  };
}
