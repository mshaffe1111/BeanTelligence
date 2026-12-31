/**
 * BeanTelligence — Screen 6: Perfect Your Next Cup / Closed-Loop Dial-In (`dial-in`)
 *  - ALL 16/16 canonical dial-in sensory cards rendered with cohesive, custom-matted
 *    52x52 studio miniature PNGs (`public/art/sensory/*.png` — BT-004!)
 *  - `This Cup -> Next Cup` Calibration Slip (`formatBrewDuration`)
 *  - Unique chronological `Try #N` Dial-In Trail with full written tasting notes (BT-045)
 */

import type { CoffeeBag, DialInSymptomId } from '../../core/contracts.ts';
import { createCoffeePickerDropdown } from '../components/CoffeePickerDropdown.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import type { ScreenController, UiActions, UiViewModel } from '../types.ts';
import {
  escapeHtml,
  evidenceBadgeMeta,
  formatRatio,
  formatTemp,
} from '../utils/formatters.ts';
import { formatBrewDuration } from '../utils/uiCraftHelpers.ts';
import {
  renderDialInSparklineSvg,
  renderGrindShiftArcSvg,
  renderRatioShiftCaliperSvg,
  renderThermalShiftBarSvg,
  renderTimeShiftMeterSvg,
} from '../utils/tactileInstruments.ts';
import {
  CUPPING_TARGET_TAB_SESSION_KEY,
  sortTastingsChronologicallyAsc,
} from '../utils/sprint16PalateHelpers.ts';

interface SensoryPlateMeta {
  readonly id: DialInSymptomId;
  readonly label: string;
  readonly hint: string;
  readonly artImg: string;
  readonly tone: 'gold' | 'marigold' | 'hibiscus' | 'sky' | 'jade' | 'coral';
  readonly starter: boolean;
}

/** All 16 canonical dial-in diagnostics backed by cohesive studio miniature PNGs. */
const SENSORY_PLATES: readonly SensoryPlateMeta[] = [
  {
    id: 'great',
    label: 'Tasted Great',
    hint: 'Sweet, balanced. Lock as Gold',
    tone: 'gold',
    starter: true,
    artImg: './art/sensory/great.png',
  },
  {
    id: 'sour',
    label: 'Too Sour / Sharp',
    hint: 'Tart citrus bite, under-extracted',
    tone: 'marigold',
    starter: true,
    artImg: './art/sensory/sour.png',
  },
  {
    id: 'bitter',
    label: 'Too Bitter / Harsh',
    hint: 'Heavy finish, over-extracted',
    tone: 'hibiscus',
    starter: true,
    artImg: './art/sensory/bitter.png',
  },
  {
    id: 'thin',
    label: 'Watery / Thin',
    hint: 'Pale body, light strength',
    tone: 'sky',
    starter: true,
    artImg: './art/sensory/thin.png',
  },
  {
    id: 'strong',
    label: 'Too Strong / Heavy',
    hint: 'Dense, syrupy concentration',
    tone: 'jade',
    starter: true,
    artImg: './art/sensory/strong.png',
  },
  {
    id: 'astringent',
    label: 'Dry / Astringent',
    hint: 'Chalky, mouth-drying channeling',
    tone: 'coral',
    starter: true,
    artImg: './art/sensory/astringent.png',
  },
  {
    id: 'muted',
    label: 'Flat / Muted',
    hint: 'Flavors hide under dull haze',
    tone: 'sky',
    starter: false,
    artImg: './art/sensory/muted.png',
  },
  {
    id: 'hollow',
    label: 'Hollow Middle',
    hint: 'Bright start, empty mid-palate',
    tone: 'marigold',
    starter: false,
    artImg: './art/sensory/hollow.png',
  },
  {
    id: 'muddy',
    label: 'Muddy / Silty',
    hint: 'Cloudy cup, excess fines sediment',
    tone: 'coral',
    starter: false,
    artImg: './art/sensory/muddy.png',
  },
  {
    id: 'burnt',
    label: 'Roasty / Burnt',
    hint: 'Ashy or smoky heat bite',
    tone: 'hibiscus',
    starter: false,
    artImg: './art/sensory/burnt.png',
  },
  {
    id: 'uneven',
    label: 'Sour + Bitter',
    hint: 'Uneven extraction / channeling',
    tone: 'marigold',
    starter: false,
    artImg: './art/sensory/uneven.png',
  },
  {
    id: 'choked',
    label: 'Stalled / Choked',
    hint: 'Drawdown clogged or ran long',
    tone: 'coral',
    starter: false,
    artImg: './art/sensory/choked.png',
  },
  {
    id: 'gassy',
    label: 'Gassy / Fresh CO2',
    hint: 'Bubbly bloom dome from ultra-fresh beans',
    tone: 'jade',
    starter: false,
    artImg: './art/sensory/gassy.png',
  },
  {
    id: 'papery',
    label: 'Papery / Filter',
    hint: 'Unrinsed paper filter taste',
    tone: 'sky',
    starter: false,
    artImg: './art/sensory/papery.png',
  },
  {
    id: 'stale',
    label: 'Stale / Aged',
    hint: 'Woody, flat older roast',
    tone: 'hibiscus',
    starter: false,
    artImg: './art/sensory/stale.png',
  },
  {
    id: 'notforme',
    label: 'Not My Style',
    hint: 'Clean brew, prefer softer profile',
    tone: 'gold',
    starter: false,
    artImg: './art/sensory/notforme.png',
  },
];

export function createPerfectDialInScreen(
  actions: UiActions,
  onEditCoffee?: (bag: CoffeeBag) => void,
): ScreenController {
  const root = document.createElement('section');
  root.className = 'bt-container';
  root.dataset.screen = 'dial-in';
  root.setAttribute('aria-label', 'Perfect Your Next Cup Dial-In');

  let symptomExpansionOverride: boolean | null = null;
  let latestVm: UiViewModel | null = null;

  const coffeePicker = createCoffeePickerDropdown({
    label: 'Which coffee are you dialing in?',
    compact: true,
    onSelectCoffee: (coffeeId) => actions.onSelectCoffee(coffeeId, 'dial-in'),
    onAddNewCoffee: () => actions.onNavigate('entry'),
    onEditCoffee,
    onToggleBagFinished: actions.onToggleBagFinished
      ? (coffeeId) => actions.onToggleBagFinished?.(coffeeId)
      : undefined,
    onDeleteCoffee: actions.onDeleteCoffee
      ? (coffeeId) => actions.onDeleteCoffee?.(coffeeId)
      : undefined,
  });

  root.innerHTML = `
    <div class="bt-screen-head bt-cup-head">
      <div class="bt-screen-head__copy">
        <h1>Dial-In Trail</h1>
        <p class="kp-hint kp-hidden" data-dial-coffee-label="1"></p>
      </div>
      <div class="bt-sliding-track bt-cup-mode-track" role="group" aria-label="Taste mode">
        <button type="button" class="bt-sliding-track__opt" data-dial-go-tab="quick" aria-pressed="false">Quick Taste</button>
        <button type="button" class="bt-sliding-track__opt" data-dial-go-tab="cva" aria-pressed="false">Full SCA</button>
        <button type="button" class="bt-sliding-track__opt" data-dial-go-tab="reviews" aria-pressed="false" data-dial-reviews-tab="1">My Tastings</button>
        <button type="button" class="bt-sliding-track__opt" data-dial-go-dial="1" aria-pressed="true">Dial-In</button>
      </div>
    </div>

    <div data-dial-picker-slot="1"></div>

    <div class="kp-panel bt-stack">
      <div class="bt-row bt-row--between" style="flex-wrap:nowrap;">
        <h2>1. How Did That Cup Taste?</h2>
        <button type="button" class="bt-quiet-link" style="white-space:nowrap;" data-toggle-more-sym="1" aria-expanded="false">All 16</button>
      </div>
      <div class="bt-sensory-grid" data-symptom-grid="1"></div>
    </div>

    <div class="bt-stack" data-advice-panel="1" aria-live="polite"></div>

    <div class="kp-panel bt-stack" data-timeline-panel="1"></div>
  `;

  const pickerSlot = root.querySelector('[data-dial-picker-slot]') as HTMLElement;
  pickerSlot.appendChild(coffeePicker.element);

  const coffeeLabelEl = root.querySelector('[data-dial-coffee-label]') as HTMLElement;
  const dialReviewsTabBtn = root.querySelector('[data-dial-reviews-tab]') as HTMLButtonElement;
  const moreBtn = root.querySelector('[data-toggle-more-sym]') as HTMLButtonElement;
  const symGridEl = root.querySelector('[data-symptom-grid]') as HTMLElement;
  const advicePanelEl = root.querySelector('[data-advice-panel]') as HTMLElement;
  const timelinePanelEl = root.querySelector('[data-timeline-panel]') as HTMLElement;

  const renderSymptoms = (vm: UiViewModel): void => {
    const isExpanded = symptomExpansionOverride ?? vm.experienceLevel === 'expert';
    const visible = isExpanded
      ? SENSORY_PLATES
      : SENSORY_PLATES.filter((s) => s.starter || s.id === vm.selectedSymptom);

    moreBtn.textContent = isExpanded ? 'Top 6' : `All ${SENSORY_PLATES.length}`;
    moreBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');

    symGridEl.innerHTML = visible
      .map((s) => {
        const active = s.id === vm.selectedSymptom;
        const greatClass = s.id === 'great' ? 'bt-sensory-plate--great' : '';
        return `
          <button type="button" class="bt-sensory-plate ${greatClass}" data-pick-symptom="${s.id}" aria-pressed="${active ? 'true' : 'false'}">
            <span class="bt-sensory-plate__art">
              <img src="${s.artImg}" class="bt-sensory-art" alt="" width="52" height="52" loading="lazy" decoding="async" />
            </span>
            <strong style="font-size:1rem;">${escapeHtml(s.label)}</strong>
            <span class="kp-hint" style="font-size:0.8125rem;">${escapeHtml(s.hint)}</span>
          </button>
        `;
      })
      .join('');
  };

  const renderAdvice = (vm: UiViewModel): void => {
    const advice = vm.dialInAdvice;
    const cur = vm.activeRecipe;
    const next = vm.nextRecipePreview;
    const baseGrind = cur ? cur.grinderSettingLabel : 'Medium';
    const baseTempF = cur ? cur.tempF : 200;
    const baseTempC = cur ? cur.tempC : 93;
    const baseTemp = formatTemp(baseTempF, baseTempC, vm.tempUnit);
    const baseRatioNum = cur ? cur.ratio : 16;
    const baseRatio = formatRatio(baseRatioNum);
    const baseTime = cur ? formatBrewDuration(cur.totalTimeS) : '02:45';

    if (!advice) {
      advicePanelEl.innerHTML = `
        <div class="bt-calib-slip">
          <div class="bt-recipe-card__band">
            <h2>2. This Cup &rarr; Next Cup</h2>
            <span class="kp-ticket">Baseline Ready</span>
          </div>
          <div class="bt-calib-slip__body">
            <div class="bt-coaching-note">
              <img src="./art/beanjamin/think.png" class="bt-bean-companion bt-bean-companion--lg" alt="Beanjamin" width="82" height="82" decoding="async" />
              <div>
                <strong>Calibration Instruments Armed</strong>
                <p class="kp-hint" style="margin-top:3px;">Tap any sensory card above and I'll sweep these four gauges to your exact Next Cup grind, temperature, ratio, and time tweak.</p>
              </div>
            </div>
            <div class="bt-dial-instrument-bezel kp-tnum" role="group" aria-label="Baseline brew calibration instruments">
              <div class="bt-delta-card">
                <span class="bt-delta-card__label">Grind</span>
                ${renderGrindShiftArcSvg(0)}
                <strong>${escapeHtml(baseGrind)}</strong>
              </div>
              <div class="bt-delta-card">
                <span class="bt-delta-card__label">Water Temp</span>
                ${renderThermalShiftBarSvg(baseTempF, baseTempF, 0)}
                <strong>${escapeHtml(baseTemp)}</strong>
              </div>
              <div class="bt-delta-card">
                <span class="bt-delta-card__label">Brew Ratio</span>
                ${renderRatioShiftCaliperSvg(baseRatioNum, baseRatioNum, 0)}
                <strong>${escapeHtml(baseRatio)}</strong>
              </div>
              <div class="bt-delta-card">
                <span class="bt-delta-card__label">Contact Time</span>
                ${renderTimeShiftMeterSvg(0)}
                <strong>${escapeHtml(baseTime)}</strong>
              </div>
            </div>
          </div>
        </div>
      `;
      return;
    }

    const badge = evidenceBadgeMeta(advice.evidenceTier);
    const d = advice.nextBrewDeltas;

    const grindBefore = baseGrind;
    const grindAfter = next
      ? next.grinderSettingLabel
      : d.grindDeltaUm !== 0
        ? `${d.grindDeltaUm < 0 ? 'Finer' : 'Coarser'} (${d.grindDeltaUm > 0 ? '+' : ''}${d.grindDeltaUm} µm)`
        : 'Keep same';

    const tempBefore = baseTemp;
    const tempAfter = next
      ? formatTemp(next.tempF, next.tempC, vm.tempUnit)
      : d.tempDeltaF !== 0
        ? `${d.tempDeltaF > 0 ? '+' : ''}${d.tempDeltaF}°F`
        : 'Keep same';

    const ratioBefore = baseRatio;
    const ratioAfter = next
      ? formatRatio(next.ratio)
      : d.ratioDelta !== 0
        ? `${d.ratioDelta > 0 ? '+' : ''}${d.ratioDelta.toFixed(1)}`
        : 'Keep same';

    const timeBefore = baseTime;
    const timeAfter = next
      ? formatBrewDuration(next.totalTimeS)
      : d.timeDeltaS !== 0
        ? `${d.timeDeltaS > 0 ? '+' : ''}${d.timeDeltaS}s`
        : 'Keep same';

    advicePanelEl.innerHTML = `
      <div class="bt-calib-slip">
        <div class="bt-recipe-card__band">
          <h2>2. This Cup &rarr; Next Cup</h2>
          <span class="kp-ticket">${badge.label}</span>
        </div>

        <div class="bt-calib-slip__body">
        <div class="bt-coaching-note">
          <img src="./art/beanjamin/${advice.canLockAsGold ? 'celebrate' : 'think'}.png" class="bt-bean-companion bt-bean-companion--lg" alt="Beanjamin" width="82" height="82" decoding="async" />
          <div style="min-width:0;flex:1;">
            <div class="bt-row bt-row--between">
              <strong>${escapeHtml(advice.symptomLabel)}:</strong>
              ${advice.canLockAsGold ? `<span class="bt-gold-stamp">${renderUiIcon('starFilled', { size: 13 })} GOLD CUP READY</span>` : ''}
            </div>
            <p style="margin-top:3px;">${escapeHtml(advice.plainSummary)}</p>
            <div class="kp-hint" style="margin-top:4px;">Likely cause: ${escapeHtml(advice.likelyCause)}</div>
          </div>
        </div>

        <div class="bt-dial-instrument-bezel kp-tnum" role="group" aria-label="Before and after dial-in calibration instruments">
          <div class="bt-delta-card ${d.grindDeltaUm !== 0 ? 'bt-delta-card--changed' : ''}">
            <span class="bt-delta-card__label">Grind</span>
            ${renderGrindShiftArcSvg(d.grindDeltaUm)}
            <strong>${escapeHtml(grindBefore)} &rarr; ${escapeHtml(grindAfter)}</strong>
          </div>
          <div class="bt-delta-card ${d.tempDeltaF !== 0 ? 'bt-delta-card--changed' : ''}">
            <span class="bt-delta-card__label">Water Temp</span>
            ${renderThermalShiftBarSvg(baseTempF, next?.tempF ?? baseTempF + d.tempDeltaF, d.tempDeltaF)}
            <strong>${escapeHtml(tempBefore)} &rarr; ${escapeHtml(tempAfter)}</strong>
          </div>
          <div class="bt-delta-card ${d.ratioDelta !== 0 ? 'bt-delta-card--changed' : ''}">
            <span class="bt-delta-card__label">Brew Ratio</span>
            ${renderRatioShiftCaliperSvg(baseRatioNum, next?.ratio ?? baseRatioNum + d.ratioDelta, d.ratioDelta)}
            <strong>${escapeHtml(ratioBefore)} &rarr; ${escapeHtml(ratioAfter)}</strong>
          </div>
          <div class="bt-delta-card ${d.timeDeltaS !== 0 ? 'bt-delta-card--changed' : ''}">
            <span class="bt-delta-card__label">Contact Time</span>
            ${renderTimeShiftMeterSvg(d.timeDeltaS)}
            <strong>${escapeHtml(timeBefore)} &rarr; ${escapeHtml(timeAfter)}</strong>
          </div>
        </div>

        <div class="bt-stack bt-stack--sm">
          ${advice.adjustments
            .map((adj) => {
              const adjBadge = evidenceBadgeMeta(adj.evidenceTier);
              return `
                <div class="kp-band bt-stack bt-stack--sm">
                  <div class="bt-row bt-row--between">
                    <strong>#${adj.priority} &middot; ${escapeHtml(adj.magnitudeLabel)}</strong>
                    <span class="kp-ticket ${adjBadge.ticketClass}">${adjBadge.code}</span>
                  </div>
                  <p class="kp-hint">${escapeHtml(adj.why)}</p>
                </div>
              `;
            })
            .join('')}
        </div>

        <div class="bt-row">
          ${
            advice.canLockAsGold
              ? `<button type="button" class="bt-btn bt-btn--sprout kp-btn--lg" data-lock-gold="1">
                   ${renderUiIcon('starFilled', { size: 18 })}
                   <span>Lock Winning Gold Recipe</span>
                 </button>`
              : `<button type="button" class="bt-btn bt-btn--terracotta kp-btn--lg" data-apply-dial="${advice.symptom}">
                   ${renderUiIcon('dialIn', { size: 18 })}
                   <span>Apply &amp; Brew Next Try</span>
                 </button>`
          }
          ${
            !advice.canLockAsGold
              ? `<button type="button" class="bt-btn kp-btn--lg" data-lock-gold="1">Lock Current as Gold</button>`
              : `<button type="button" class="bt-btn kp-btn--lg" data-dial-go-brew="1">Brew Gold Cup Again</button>`
          }
        </div>
        </div>
      </div>
    `;
  };

  const renderTimeline = (vm: UiViewModel): void => {
    if (vm.dialInTrail && vm.dialInTrail.length > 0) {
      const recent = [...vm.dialInTrail].slice(-8).reverse();
      const sparkPoints = [...vm.dialInTrail]
        .slice(-10)
        .filter((e) => typeof e.ratingStars === 'number' && e.ratingStars > 0)
        .map((e) => ({ attempt: e.attempt, stars: e.ratingStars as number }));
      const sparkHtml =
        sparkPoints.length >= 2
          ? `<div class="bt-trail-spark-wrap">
               <div class="bt-row bt-row--between">
                 <span class="kp-label">Cup Rating Progression</span>
                 <span class="kp-hint bt-tnum">${sparkPoints.length} rated tries</span>
               </div>
               ${renderDialInSparklineSvg(sparkPoints)}
             </div>`
          : '';
      const tastingById = new Map(vm.tastings.map((t) => [t.id, t]));
      timelinePanelEl.innerHTML = `
        <div class="bt-row bt-row--between">
          <h3>Past Tastings &amp; Dial-In Trail (${recent.length} recent)</h3>
          <span class="kp-hint">Newest first</span>
        </div>
        ${sparkHtml}
        <div class="bt-stack bt-stack--sm">
          ${recent
            .map((entry) => {
              const rawTasting = tastingById.get(entry.tastingId);
              const flavors = rawTasting
                ? [
                    ...(rawTasting.quick.flavorsLiked ?? []),
                    ...(rawTasting.cva.flavorWords?.flavor ?? []),
                  ].filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i)
                : [];
              const noteText = (rawTasting?.generalNotes ?? '').trim();
              return `
                <div class="bt-timeline-row kp-tnum" style="flex-direction:column;align-items:stretch;">
                  <div class="bt-row bt-row--between">
                    <div>
                      <strong>Try #${entry.attempt} &middot; ${escapeHtml(entry.methodRaw || entry.methodId)}</strong>
                      <span class="kp-hint"> &middot; ${escapeHtml(entry.date)}</span>
                    </div>
                    <div class="bt-row">
                      ${entry.grindSetting ? `<span class="kp-ticket">${escapeHtml(entry.grindSetting)}</span>` : ''}
                      ${
                        typeof entry.ratingStars === 'number' && entry.ratingStars > 0
                          ? `<span class="kp-ticket kp-ticket--yuzu">${renderUiIcon('starFilled', { size: 14 })} ${entry.ratingStars.toFixed(1)}</span>`
                          : ''
                      }
                      ${
                        typeof entry.cvaScore === 'number' && entry.cvaScore > 0
                          ? `<span class="kp-ticket kp-ticket--matcha">CVA ${entry.cvaScore.toFixed(1)}</span>`
                          : ''
                      }
                      ${
                        entry.symptom
                          ? `<span class="kp-ticket kp-ticket--cherry">${escapeHtml(entry.symptom)}</span>`
                          : ''
                      }
                    </div>
                  </div>
                  ${flavors.length > 0 ? `<span class="kp-hint" style="font-size:0.8125rem;">Flavors: ${escapeHtml(flavors.join(', '))}</span>` : ''}
                  ${noteText ? `<p class="bt-shop-entry__notes">${escapeHtml(noteText)}</p>` : ''}
                </div>
              `;
            })
            .join('')}
        </div>
      `;
      return;
    }

    const coffee = vm.coffees.find((c) => c.id === vm.activeCoffeeId);
    const matchingIds = new Set<string>(
      coffee ? [coffee.id, coffee.coffeeId, ...(coffee.legacyCoffeeIds ?? [])] : [],
    );
    const chronological = sortTastingsChronologicallyAsc(
      vm.tastings.filter((t) => matchingIds.has(t.coffeeId)),
    );
    const numbered = chronological.map((t, idx) => ({ t, tryNum: idx + 1 }));
    const history = numbered.slice(-8).reverse();

    if (history.length === 0) {
      timelinePanelEl.innerHTML = `
        <h3>Dial-In Trail</h3>
        <p class="kp-hint">No logged tastings for this coffee yet. Your brews and tweaks will appear here in chronological order.</p>
      `;
      return;
    }

    timelinePanelEl.innerHTML = `
      <div class="bt-row bt-row--between">
        <h3>Dial-In Trail (${history.length} recent)</h3>
        <span class="kp-hint">Newest first</span>
      </div>
      <div class="bt-stack bt-stack--sm">
        ${history
          .map(
            ({ t, tryNum }) => `
              <div class="bt-timeline-row kp-tnum">
                <div>
                  <strong>Try #${tryNum} &middot; ${escapeHtml(t.brew.methodRaw || t.brew.methodId)}</strong>
                  <span class="kp-hint"> &middot; ${escapeHtml(t.cuppingDate || t.savedAt.slice(0, 10))}</span>
                </div>
                <div class="bt-row">
                  ${t.brew.grindSetting ? `<span class="kp-ticket">${escapeHtml(t.brew.grindSetting)}</span>` : ''}
                  ${
                    typeof t.quick.ratingStars === 'number' && t.quick.ratingStars > 0
                      ? `<span class="kp-ticket kp-ticket--yuzu">${renderUiIcon('starFilled', { size: 14 })} ${t.quick.ratingStars.toFixed(1)}</span>`
                      : ''
                  }
                  ${
                    typeof t.cva.totalScore === 'number' && t.cva.totalScore > 0
                      ? `<span class="kp-ticket kp-ticket--matcha">CVA ${t.cva.totalScore.toFixed(1)}</span>`
                      : ''
                  }
                  ${
                    t.dialIn.symptom
                      ? `<span class="kp-ticket kp-ticket--cherry">${escapeHtml(t.dialIn.symptom)}</span>`
                      : ''
                  }
                </div>
              </div>
            `,
          )
          .join('')}
      </div>
    `;
  };

  const update = (vm: UiViewModel): void => {
    latestVm = vm;
    dialReviewsTabBtn.textContent =
      vm.tastings.length > 0 ? `My Tastings (${vm.tastings.length})` : 'My Tastings';
    coffeePicker.update(vm.coffees, vm.tastings, vm.activeCoffeeId);
    const coffee = vm.coffees.find((c) => c.id === vm.activeCoffeeId);
    coffeeLabelEl.textContent = coffee
      ? `${coffee.roaster ? `${coffee.roaster} · ` : ''}${coffee.name}`
      : '';
    coffeeLabelEl.classList.toggle('kp-hidden', !coffee);

    renderSymptoms(vm);
    renderAdvice(vm);
    renderTimeline(vm);
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    const goTabBtn = target.closest<HTMLElement>('[data-dial-go-tab]');
    if (goTabBtn?.dataset.dialGoTab) {
      try {
        sessionStorage.setItem(CUPPING_TARGET_TAB_SESSION_KEY, goTabBtn.dataset.dialGoTab);
      } catch {
        // ignore storage errors
      }
      actions.onNavigate('cupping');
      return;
    }

    if (target.closest('[data-dial-go-brew]')) {
      actions.onNavigate('brew');
      return;
    }

    if (target.closest('[data-toggle-more-sym]')) {
      const currentExpanded =
        symptomExpansionOverride ?? (latestVm?.experienceLevel === 'expert');
      symptomExpansionOverride = !currentExpanded;
      if (latestVm) renderSymptoms(latestVm);
      return;
    }

    const symBtn = target.closest<HTMLElement>('[data-pick-symptom]');
    if (symBtn && symBtn.dataset.pickSymptom) {
      actions.onSelectDialInSymptom(symBtn.dataset.pickSymptom as DialInSymptomId);
      return;
    }

    const applyBtn = target.closest<HTMLElement>('[data-apply-dial]');
    if (applyBtn && applyBtn.dataset.applyDial) {
      actions.onApplyDialIn(applyBtn.dataset.applyDial as DialInSymptomId);
      return;
    }

    if (target.closest('[data-lock-gold]')) {
      actions.onLockGoldRecipe();
    }
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    const currentExpanded =
      symptomExpansionOverride ?? (latestVm?.experienceLevel === 'expert');
    if (ev.key === 'Escape' && currentExpanded) {
      symptomExpansionOverride = false;
      if (latestVm) renderSymptoms(latestVm);
    }
  };

  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKeyDown);

  return {
    element: root,
    update,
    dispose(): void {
      coffeePicker.dispose();
      root.removeEventListener('click', onClick);
      root.removeEventListener('keydown', onKeyDown);
    },
  };
}
