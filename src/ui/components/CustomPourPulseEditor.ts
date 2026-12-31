/**
 * BeanTelligence — Sprint 12 (BT-137) 20-Year Experimenter Per-Pulse Recipe Editor
 *
 * Collapsible deck on `#/gear` (for non-xBloom brewers) letting seasoned brewers edit,
 * add, or remove individual pour pulses (`Step Label`, `Water +g`, `Start s`, `Duration s`,
 * `Agitation`), view live gram reconciliation, apply via `actions.onSetCustomPourPulses`,
 * or reset cleanly back to the active World-Champion architecture.
 *
 * Strict BT-139 focus preservation: commits numeric edits on `change`/`focusout` only
 * and NEVER calls `innerHTML` while any `<input>` inside the editor has DOM focus.
 */

import type { AgitationLevel, BrewRecipe, CustomPourPulseInput } from '../../core/contracts.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import type { UiActions, UiViewModel } from '../types.ts';
import { escapeHtml } from '../utils/formatters.ts';

export interface CustomPourPulseEditorController {
  readonly element: HTMLElement;
  update(vm: UiViewModel): void;
  dispose(): void;
}

interface MutablePulse {
  label: string;
  waterDeltaG: number;
  startS: number;
  durationS: number;
  agitation: AgitationLevel;
}

const AGITATION_CYCLE: readonly AgitationLevel[] = ['gentle', 'moderate', 'active'];

function formatAgitation(ag: AgitationLevel): string {
  switch (ag) {
    case 'moderate':
      return 'Swirl';
    case 'active':
      return 'Active Stir';
    default:
      return 'Gentle';
  }
}

function seedFromRecipe(recipe: BrewRecipe | null): MutablePulse[] {
  if (!recipe || recipe.steps.length === 0) {
    return [
      { label: 'Bloom', waterDeltaG: 45, startS: 0, durationS: 45, agitation: 'moderate' },
      { label: 'Main Pour', waterDeltaG: 205, startS: 45, durationS: 60, agitation: 'gentle' },
    ];
  }
  const activeSteps = recipe.steps.filter((s) => s.pourWaterG > 0 || s.kind === 'bloom' || s.kind === 'pour');
  const source = activeSteps.length > 0 ? activeSteps : recipe.steps.slice(0, 4);
  return source.map((step) => ({
    label: step.label || `Pour ${step.index + 1}`,
    waterDeltaG: Math.max(0, Math.round(step.pourWaterG)),
    startS: Math.max(0, Math.round(step.startTimeS)),
    durationS: Math.max(5, Math.round(Math.max(10, step.endTimeS - step.startTimeS))),
    agitation: /stir|excavat|vigorous/i.test(`${step.agitationCue ?? ''} ${step.instruction}`)
      ? 'active'
      : /swirl|spin|center/i.test(`${step.agitationCue ?? ''} ${step.instruction}`)
        ? 'moderate'
        : 'gentle',
  }));
}

function clonePulses(pulses: readonly CustomPourPulseInput[]): MutablePulse[] {
  return pulses.map((p, idx) => ({
    label: p.label || `Pour ${idx + 1}`,
    waterDeltaG: Math.max(0, Math.round(p.waterDeltaG)),
    startS: Math.max(0, Math.round(p.startS)),
    durationS: Math.max(5, Math.round(p.durationS)),
    agitation: p.agitation ?? 'gentle',
  }));
}

export function createCustomPourPulseEditor(actions: UiActions): CustomPourPulseEditorController {
  const root = document.createElement('section');
  root.className = 'bt-pulse-editor';
  root.dataset.customPulseEditor = '1';
  root.setAttribute('aria-label', 'Customize Individual Pour Pulses');

  let open = false;
  let dirtyDraft = false;
  let draft: MutablePulse[] = [];
  let lastSeedKey = '';
  let latestVm: UiViewModel | null = null;

  root.innerHTML = `
    <button type="button" id="bt-custom-pulses-toggle" class="bt-pulse-editor__toggle" data-cp-toggle="1" aria-expanded="false">
      <span class="bt-pulse-editor__copy">
        <span class="bt-pulse-editor__title">
          <span>Customize Individual Pours</span>
          <span class="bt-pulse-editor__active-tag kp-hidden" data-cp-active-tag="1">CUSTOM ACTIVE</span>
        </span>
        <span class="bt-pulse-editor__sub" data-cp-sub="1">20-year recipe deck: adjust pour grams, start times &amp; agitation</span>
      </span>
      ${renderUiIcon('chevronDown', { size: 18 })}
    </button>

    <div class="bt-pulse-editor__body kp-hidden" data-cp-body="1">
      <div class="bt-pulse-editor__sum bt-tnum" data-cp-sum="1">Total: 250g across 2 pours</div>
      <div class="bt-pulse-editor__list" data-cp-list="1"></div>
      <div class="bt-pulse-editor__actions">
        <button type="button" id="bt-custom-pulses-add" class="bt-btn bt-btn--compact bt-btn--mist" data-cp-add="1">+ Add Pour</button>
        <button type="button" id="bt-custom-pulses-apply" class="bt-btn bt-btn--compact bt-btn--terracotta" data-cp-apply="1">
          ${renderUiIcon('check', { size: 16 })}
          <span>Apply Custom Pours</span>
        </button>
        <button type="button" id="bt-custom-pulses-reset" class="bt-btn bt-btn--compact bt-btn--text" data-cp-reset="1">
          ${renderUiIcon('reset', { size: 15 })}
          <span>Reset to Champion Recipe</span>
        </button>
      </div>
    </div>
  `;

  const toggleBtn = root.querySelector('[data-cp-toggle]') as HTMLButtonElement;
  const activeTagEl = root.querySelector('[data-cp-active-tag]') as HTMLElement;
  const bodyEl = root.querySelector('[data-cp-body]') as HTMLElement;
  const sumEl = root.querySelector('[data-cp-sum]') as HTMLElement;
  const listEl = root.querySelector('[data-cp-list]') as HTMLElement;

  const updateSummary = (): void => {
    const totalG = draft.reduce((acc, p) => acc + Math.max(0, Math.round(p.waterDeltaG)), 0);
    const totalEnd = draft.reduce((m, p) => Math.max(m, p.startS + p.durationS), 0);
    const mm = Math.floor(totalEnd / 60);
    const ss = totalEnd % 60;
    sumEl.textContent = `Total: ${totalG}g across ${draft.length} ${draft.length === 1 ? 'pour' : 'pours'} · Est. ${mm}:${String(ss).padStart(2, '0')}`;
  };

  const renderRows = (): void => {
    updateSummary();
    listEl.innerHTML = draft
      .map(
        (p, idx) => `
          <div class="bt-pulse-row" data-cp-row="${idx}">
            <div class="bt-pulse-row__head">
              <strong class="bt-tnum">Pour ${idx + 1}</strong>
              ${
                draft.length > 1
                  ? `<button type="button" class="bt-pulse-row__rm" data-cp-rm="${idx}" aria-label="Remove Pour ${idx + 1}">${renderUiIcon('close', { size: 14 })}</button>`
                  : ''
              }
            </div>
            <div class="bt-pulse-row__grid">
              <div class="kp-field bt-pulse-row__label-field">
                <label class="kp-label" for="bt-cp-lbl-${idx}">Step Label</label>
                <input id="bt-cp-lbl-${idx}" class="kp-input" type="text" value="${escapeHtml(p.label)}" data-cp-field="label" data-cp-idx="${idx}" />
              </div>
              <div class="kp-field">
                <label class="kp-label" for="bt-cp-g-${idx}">Water (+g)</label>
                <input id="bt-cp-g-${idx}" class="kp-input bt-tnum" type="number" min="0" max="1200" step="5" value="${Math.round(p.waterDeltaG)}" data-cp-field="water" data-cp-idx="${idx}" />
              </div>
              <div class="kp-field">
                <label class="kp-label" for="bt-cp-start-${idx}">Start (s)</label>
                <input id="bt-cp-start-${idx}" class="kp-input bt-tnum" type="number" min="0" max="1800" step="5" value="${Math.round(p.startS)}" data-cp-field="start" data-cp-idx="${idx}" />
              </div>
              <div class="kp-field">
                <label class="kp-label" for="bt-cp-dur-${idx}">Duration (s)</label>
                <input id="bt-cp-dur-${idx}" class="kp-input bt-tnum" type="number" min="5" max="600" step="5" value="${Math.round(p.durationS)}" data-cp-field="dur" data-cp-idx="${idx}" />
              </div>
              <div class="kp-field bt-pulse-row__ag-field">
                <span class="kp-label">Agitation</span>
                <button type="button" class="bt-btn bt-btn--compact bt-btn--mist" data-cp-ag="${idx}">
                  ${formatAgitation(p.agitation)}
                </button>
              </div>
            </div>
          </div>
        `,
      )
      .join('');
  };

  const commitFieldFromInput = (input: HTMLInputElement): void => {
    const field = input.dataset.cpField;
    const idx = Number(input.dataset.cpIdx);
    if (!field || !Number.isInteger(idx) || idx < 0 || idx >= draft.length) return;
    const item = draft[idx]!;
    dirtyDraft = true;
    if (field === 'label') {
      item.label = input.value.trim() || `Pour ${idx + 1}`;
      input.value = item.label;
    } else if (field === 'water') {
      const n = Number(input.value);
      item.waterDeltaG = Number.isFinite(n) && input.value.trim() ? Math.max(0, Math.min(1200, Math.round(n))) : item.waterDeltaG;
      input.value = String(item.waterDeltaG);
    } else if (field === 'start') {
      const n = Number(input.value);
      item.startS = Number.isFinite(n) && input.value.trim() ? Math.max(0, Math.min(1800, Math.round(n))) : item.startS;
      input.value = String(item.startS);
    } else if (field === 'dur') {
      const n = Number(input.value);
      item.durationS = Number.isFinite(n) && input.value.trim() ? Math.max(5, Math.min(600, Math.round(n))) : item.durationS;
      input.value = String(item.durationS);
    }
    updateSummary();
  };

  const onChange = (ev: Event): void => {
    if (ev.target instanceof HTMLInputElement && listEl.contains(ev.target)) {
      commitFieldFromInput(ev.target);
    }
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-cp-toggle]')) {
      open = !open;
      toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      bodyEl.classList.toggle('kp-hidden', !open);
      if (open) renderRows();
      return;
    }

    if (target.closest('[data-cp-add]')) {
      if (draft.length < 10) {
        const prev = draft[draft.length - 1];
        const nextStart = prev ? prev.startS + prev.durationS : 0;
        draft.push({
          label: `Pour ${draft.length + 1}`,
          waterDeltaG: 50,
          startS: nextStart,
          durationS: 30,
          agitation: 'gentle',
        });
        dirtyDraft = true;
        renderRows();
      }
      return;
    }

    const rmBtn = target.closest<HTMLElement>('[data-cp-rm]');
    if (rmBtn?.dataset.cpRm !== undefined && draft.length > 1) {
      draft.splice(Number(rmBtn.dataset.cpRm), 1);
      dirtyDraft = true;
      renderRows();
      return;
    }

    const agBtn = target.closest<HTMLElement>('[data-cp-ag]');
    if (agBtn?.dataset.cpAg !== undefined) {
      const idx = Number(agBtn.dataset.cpAg);
      const cur = draft[idx];
      if (cur) {
        const pos = AGITATION_CYCLE.indexOf(cur.agitation);
        cur.agitation = AGITATION_CYCLE[(pos + 1) % AGITATION_CYCLE.length]!;
        dirtyDraft = true;
        agBtn.textContent = formatAgitation(cur.agitation);
      }
      return;
    }

    if (target.closest('[data-cp-apply]')) {
      const payload: CustomPourPulseInput[] = draft.map((p) => ({
        label: p.label,
        waterDeltaG: p.waterDeltaG,
        startS: p.startS,
        durationS: p.durationS,
        agitation: p.agitation,
      }));
      dirtyDraft = false;
      actions.onSetCustomPourPulses?.(payload);
      return;
    }

    if (target.closest('[data-cp-reset]')) {
      dirtyDraft = false;
      actions.onSetCustomPourPulses?.(null);
      if (latestVm) {
        draft = seedFromRecipe(latestVm.activeRecipe);
        renderRows();
      }
    }
  };

  root.addEventListener('change', onChange);
  root.addEventListener('focusout', onChange);
  root.addEventListener('click', onClick);

  return {
    element: root,
    update(vm: UiViewModel): void {
      latestVm = vm;
      const isXbloom = String(vm.activeMethodId) === 'xbloom';
      root.classList.toggle('kp-hidden', isXbloom);
      if (isXbloom) return;

      const hasCustom = Boolean(
        (vm.customPourPulses && vm.customPourPulses.length > 0) || vm.activeRecipe?.hasCustomPulses,
      );
      activeTagEl.classList.toggle('kp-hidden', !hasCustom);

      const seedKey = `${vm.activeCoffeeId ?? ''}|${vm.activeMethodId}|${vm.activeTechniqueId}|${Math.round(vm.activeRecipe?.waterG ?? 0)}|${vm.customPourPulses?.length ?? 0}`;
      const isEditing =
        document.activeElement instanceof HTMLElement && listEl.contains(document.activeElement);

      if ((!dirtyDraft || seedKey !== lastSeedKey) && !isEditing) {
        lastSeedKey = seedKey;
        dirtyDraft = false;
        draft =
          vm.customPourPulses && vm.customPourPulses.length > 0
            ? clonePulses(vm.customPourPulses)
            : seedFromRecipe(vm.activeRecipe);
        if (open) renderRows();
      }
    },
    dispose(): void {
      root.removeEventListener('change', onChange);
      root.removeEventListener('focusout', onChange);
      root.removeEventListener('click', onClick);
    },
  };
}
