/**
 * BeanTelligence — Sprint 11 (v1.5.0) `#183628` Matte Forest & Brass xBloom Smart Machine Cockpit
 *
 * Mounted on `#/gear` whenever `xBloom Studio` (`methodId === 'xbloom'`) is selected:
 *  - Model switch: `xBloom Studio (1-80 · 60-120 RPM)` vs `xBloom Original (1-30)`
 *  - Dripper cradle: `xPod` | `Omni Dripper 2` | `Other Dripper` (auto-locks Shaker Agitation OFF!)
 *  - Interactive Multi-Pour Stage Deck (volume mL w/ `>127 mL -> 2x BLE packets` notice, tempC/'RT'/'BP',
 *    3.0-3.5 mL/s flow, custom SVG Center/Circular/Spiral pattern, Agitation, pauseS, + Add / Remove / Sync Science)
 *  - Real Web Bluetooth GATT (`Connect BLE`, `Send Recipe`, `Start/Stop on xBloom`) + honest `SIMULATED BENCH`
 *    Dry-Run Bench + Phone Web NFC Scan
 *  - Collapsible NFC Card Vault (`beantelligence-xbloom-cards-v1`) & Binary NDEF Maxim CRC-8 Hex + BLE Diagnostic Log
 *
 * Zero `<select>`, zero `999px` pillboxes, zero glowing dots, zero em-dashes, all inputs `16px` + `>=44px` touch targets.
 */

import type {
  XBloomAgitationMode,
  XBloomCupType,
  XBloomGrinderRpm,
  XBloomModelId,
  XBloomPourPattern,
  XBloomPourStage,
  XBloomRecipeCard,
  XBloomSpecialTemp,
} from '../../core/contracts.ts';
import {
  boilingPointAtAltitudeC,
  BUILTIN_XBLOOM_REFERENCE_CARDS,
  bytesToHex,
  encodeXBloomNfcPayload,
  grinderSettingToMicrons,
  splitVolumeIntoFirmwareSubPackets,
  synthesizeXBloomCardFromRecipe,
  XBLOOM_VALID_RPMS,
} from '../../core/index.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import type { UiActions, UiViewModel } from '../types.ts';
import { escapeHtml } from '../utils/formatters.ts';

const DEFAULT_ANDROID_APK_URL =
  'https://github.com/mshaffe1111/BeanTelligence/releases/latest/download/BeanTelligence-Android.apk';

export interface XBloomCockpitController {
  readonly element: HTMLElement;
  update(vm: UiViewModel): void;
  dispose(): void;
}

const PATTERN_CYCLE: readonly XBloomPourPattern[] = ['center', 'circular', 'spiral'];
const AGITATION_CYCLE: readonly XBloomAgitationMode[] = ['none', 'before', 'after', 'both'];

function renderPourPatternGlyph(pattern: XBloomPourPattern): string {
  if (pattern === 'center') {
    return '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><circle cx="10" cy="10" r="2.6" fill="currentColor" stroke="none"/></svg>';
  }
  if (pattern === 'circular' || pattern === 'river') {
    return '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><circle cx="10" cy="10" r="3.2" stroke-dasharray="3 2"/></svg>';
  }
  return '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M10 10a1.5 1.5 0 1 1 1.5-1.5c0 1.8-1.5 3-3.2 3-2.4 0-4.2-2-4.2-4.4 0-3 2.5-5.3 5.7-5.3 3.7 0 6.5 2.8 6.5 6.5 0 2.5-1.3 4.8-3.4 6"/></svg>';
}

function formatPatternLabel(pattern: XBloomPourPattern): string {
  if (pattern === 'center') return 'Center';
  if (pattern === 'circular' || pattern === 'river') return 'Circular';
  return 'Spiral';
}

function formatAgitationLabel(mode: XBloomAgitationMode): string {
  switch (mode) {
    case 'before':
      return 'Before';
    case 'after':
      return 'After';
    case 'both':
      return 'Both';
    default:
      return 'Off';
  }
}

function agitationToMask(mode: XBloomAgitationMode): 0 | 1 | 2 | 3 {
  if (mode === 'before') return 1;
  if (mode === 'after') return 2;
  if (mode === 'both') return 3;
  return 0;
}

function patternToCode(pattern: XBloomPourPattern): 0 | 1 | 2 {
  if (pattern === 'center') return 0;
  if (pattern === 'spiral') return 2;
  return 1;
}

function resolveTempC(t: number | XBloomSpecialTemp, maxTempC = 95): number {
  if (t === 'RT') return 22;
  if (t === 'BP') return 100;
  return Math.max(40, Math.min(maxTempC, Math.round(t)));
}

function computeMaxStageTempC(vm: UiViewModel | null): number {
  const altM = (vm?.altitudeFt ?? 0) * 0.3048;
  const altBoilC = boilingPointAtAltitudeC(altM);
  const recipe = vm?.activeRecipe as
    | (NonNullable<UiViewModel['activeRecipe']> & { boilPointC?: number })
    | null
    | undefined;
  const recipeBoilC =
    typeof recipe?.boilPointC === 'number' && Number.isFinite(recipe.boilPointC) && recipe.boilPointC > 60
      ? recipe.boilPointC
      : typeof recipe?.altitudeBoilCapC === 'number' &&
          Number.isFinite(recipe.altitudeBoilCapC) &&
          recipe.altitudeBoilCapC > 60
        ? recipe.altitudeBoilCapC
        : altBoilC;
  const effectiveBoilC = Math.min(altBoilC, recipeBoilC);
  return Math.max(40, Math.min(95, Math.floor(effectiveBoilC - 0.5)));
}

function recomputeCardDerived(
  base: XBloomRecipeCard,
  nextPours: XBloomPourStage[],
  overrides: Partial<XBloomRecipeCard> = {},
  maxTempC = 95,
): XBloomRecipeCard {
  const model = overrides.model ?? base.model;
  const cupType = overrides.cupType ?? base.cupType;
  const maxGrind = model === 'studio' ? 80 : 30;
  const doseG = overrides.doseG ?? base.doseG;
  const rawGrind = overrides.grindSize !== undefined ? overrides.grindSize : base.grindSize;
  const grindSize = rawGrind !== null ? Math.max(1, Math.min(maxGrind, Math.round(rawGrind))) : null;
  const rpm = (overrides.rpm ?? base.rpm) as XBloomGrinderRpm;
  const cleanPours = nextPours.map((p, idx) => {
    const vol = Math.max(1, Math.min(400, Math.round(p.volumeMl)));
    const flow = model === 'original' ? 3.5 : Math.round(Math.max(3.0, Math.min(3.5, p.flowRateMlPerS)) * 10) / 10;
    const agitation: XBloomAgitationMode = cupType === 'other' ? 'none' : p.agitation;
    const pauseS = Math.max(0, Math.min(360, Math.round(p.pauseS)));
    const clampedTempC: number | XBloomSpecialTemp =
      typeof p.tempC === 'number' ? Math.max(40, Math.min(maxTempC, Math.round(p.tempC))) : p.tempC;
    return {
      ...p,
      pourNumber: idx + 1,
      label: idx === 0 ? 'Bloom' : `Pour ${idx + 1}`,
      volumeMl: vol,
      tempC: clampedTempC,
      effectiveTempC: resolveTempC(clampedTempC, maxTempC),
      flowRateMlPerS: flow,
      hardwarePatternCode: patternToCode(p.pattern),
      pauseS,
      agitation,
      hardwareAgitationMask: agitationToMask(agitation),
      firmwareSubPacketsMl: splitVolumeIntoFirmwareSubPackets(vol),
    };
  });
  const totalWaterMl = cleanPours.reduce((sum, p) => sum + p.volumeMl, 0);
  const carafeIceG = overrides.carafeIceG ?? base.carafeIceG;
  const ratio = Math.round(((totalWaterMl + carafeIceG) / Math.max(1, doseG)) * 10) / 10;
  const predictedMicrons =
    grindSize !== null
      ? model === 'studio'
        ? grinderSettingToMicrons('xbloom-omni', grindSize)
        : Math.round(420 + ((grindSize - 1) / 29) * 630)
      : null;
  const estimatedTotalTimeS = Math.round(
    cleanPours.reduce((s, p) => s + p.volumeMl / p.flowRateMlPerS + p.pauseS, 15),
  );
  return {
    ...base,
    ...overrides,
    model,
    cupType,
    doseG,
    grindSize,
    predictedMicrons,
    rpm: model === 'original' ? 80 : rpm,
    totalWaterMl,
    ratio,
    pours: cleanPours,
    estimatedTotalTimeS,
  };
}

export function createXBloomCockpit(actions: UiActions): XBloomCockpitController {
  const root = document.createElement('section');
  root.className = 'bt-xbloom-cockpit kp-hidden';
  root.dataset.xbloomCockpit = '1';
  root.setAttribute('aria-label', 'xBloom Studio Smart Machine and Multi-Pour Recipe Card Cockpit');

  let latestVm: UiViewModel | null = null;
  let localCard: XBloomRecipeCard | null = null;
  let inspectorOpen = false;
  let copyFeedback = '';

  root.innerHTML = `
    <div class="bt-xbloom-cockpit__head">
      <div class="bt-xbloom-cockpit__titles">
        <span class="bt-lab-kicker">XBLOOM SMART MACHINE &middot; MULTI-POUR CARD</span>
        <h2 class="bt-lab-bezel__title">xBloom Studio Cockpit</h2>
      </div>
      <div class="bt-xbloom-mode-group" role="group" aria-label="xBloom hardware model">
        <button type="button" id="bt-xbloom-model-studio" class="bt-lab-mode-btn" data-xb-model="studio" aria-pressed="true">Studio (1&ndash;80 &middot; RPM)</button>
        <button type="button" id="bt-xbloom-model-original" class="bt-lab-mode-btn" data-xb-model="original" aria-pressed="false">Original (1&ndash;30)</button>
      </div>
    </div>

    <div class="bt-xbloom-reconcile bt-tnum" data-xb-reconcile="1">
      Omni Step 46 &middot; 90 RPM &middot; 15.0g : 240mL (1:16.0) &middot; &Sigma; Pours 240mL (100.0%)
    </div>

    <div class="bt-xbloom-cradle-row">
      <span class="bt-xbloom-sublabel">Dripper Cradle</span>
      <div class="bt-xbloom-cradle-track" role="group" aria-label="xBloom dripper cradle">
        <button type="button" class="bt-lab-mode-btn" data-xb-cup="xpod" aria-pressed="false">xPod</button>
        <button type="button" class="bt-lab-mode-btn" data-xb-cup="omni_dripper_2" aria-pressed="true">Omni Dripper 2</button>
        <button type="button" class="bt-lab-mode-btn" data-xb-cup="other" aria-pressed="false">Other Dripper</button>
      </div>
    </div>

    <div class="bt-xbloom-cardless-banner" id="bt-xbloom-cardless-banner" data-xb-cardless-banner="1">
      <div class="bt-xbloom-cardless-banner__copy">
        <span class="bt-lab-kicker">CUSTOM BEANS MODE &middot; CARDLESS AI ROASTMASTER</span>
        <p class="bt-xbloom-cardless-banner__text bt-tnum" data-xb-cardless-text="1">
          No xPod NFC card needed. Tuned directly for your active beans. Brew cardless via Connect xBloom Bluetooth (BLE) or dial these settings on your Studio.
        </p>
      </div>
      <button type="button" id="bt-xbloom-reoptimize-bean" class="bt-btn bt-btn--compact bt-btn--terracotta" data-xb-reset-science="1">
        ${renderUiIcon('reset', { size: 15 })}
        <span>Re-Optimize for Active Bean</span>
      </button>
    </div>

    <div class="bt-xbloom-safety-note kp-hidden" data-xb-safety-note="1" role="status">
      Shaker Agitation Locked OFF for Third-Party Dripper
    </div>

    <div class="bt-xbloom-grinder-bar">
      <div class="bt-xbloom-grinder-field">
        <label class="bt-xbloom-sublabel" for="bt-xb-grind-step" data-xb-step-label="1">Omni Step (1&ndash;80)</label>
        <input id="bt-xb-grind-step" class="kp-input bt-xbloom-dark-input bt-tnum" type="number" min="1" max="80" step="1" value="46" />
      </div>
      <div class="bt-xbloom-rpm-block" data-xb-rpm-wrap="1">
        <span class="bt-xbloom-sublabel">Burr Motor RPM (Studio)</span>
        <div class="bt-xbloom-rpm-keys" role="group" aria-label="xBloom grinder RPM" data-xb-rpm-keys="1">
          ${XBLOOM_VALID_RPMS.map(
            (rpm) =>
              `<button type="button" class="bt-xbloom-rpm-key bt-tnum" data-xb-rpm="${rpm}" aria-pressed="${rpm === 90 ? 'true' : 'false'}">${rpm}</button>`,
          ).join('')}
        </div>
      </div>
    </div>

    <div class="bt-xbloom-pours-section">
      <div class="bt-row bt-row--between" style="gap:8px;">
        <span class="bt-xbloom-sublabel">Multi-Pour Stage Deck</span>
        <div class="bt-row" style="gap:6px;">
          <button type="button" id="bt-xbloom-add-stage" class="bt-xbloom-ghost-btn" data-xb-add-stage="1">+ Add Stage</button>
          <button type="button" id="bt-xbloom-reset-science" class="bt-xbloom-ghost-btn" data-xb-reset-science="1">
            ${renderUiIcon('reset', { size: 14 })}
            <span>Sync Science</span>
          </button>
        </div>
      </div>
      <div class="bt-xbloom-pour-list" data-xb-pour-list="1"></div>
    </div>

    <div class="bt-xbloom-hw-bar">
      <div class="bt-xbloom-hw-status bt-tnum" data-xb-hw-status="1">
        <span class="bt-xbloom-hw-status__text" data-xb-hw-text="1">Ready to pair xBloom over Web Bluetooth</span>
        <span class="bt-xbloom-sim-stamp kp-hidden" data-xb-sim-stamp="1">SIMULATED BENCH</span>
      </div>
      <div class="bt-xbloom-action-blades">
        <button type="button" id="bt-xbloom-connect-ble" class="bt-btn bt-btn--compact bt-btn--clay" data-xb-connect-ble="1">
          ${renderUiIcon('bluetoothWave', { size: 16 })}
          <span data-xb-connect-label="1">Connect xBloom BLE</span>
        </button>
        <button type="button" id="bt-xbloom-push-ble" class="bt-btn bt-btn--compact bt-btn--clay" data-xb-push-ble="1">
          <span>Send Recipe</span>
        </button>
        <button type="button" id="bt-xbloom-start-ble" class="bt-btn bt-btn--compact bt-btn--terracotta" data-xb-start-ble="1">
          ${renderUiIcon('play', { size: 16 })}
          <span data-xb-start-label="1">Start on xBloom</span>
        </button>
        <button type="button" id="bt-xbloom-dry-run" class="bt-xbloom-ghost-btn" data-xb-dry-run="1" aria-pressed="false">
          <span>Dry-Run Bench</span>
        </button>
        <button type="button" id="bt-gear-scan-nfc" class="bt-xbloom-ghost-btn" data-xb-scan-nfc="1">
          ${renderUiIcon('nfcCard', { size: 16 })}
          <span>Scan NFC Card</span>
        </button>
      </div>
      <p class="bt-xbloom-notice kp-hidden" data-xb-notice="1" role="status"></p>
      <div id="bt-xbloom-native-apk-badge" class="bt-xbloom-native-badge kp-hidden bt-tnum" data-xb-native-apk-badge="1">
        Native Android BLE &amp; NFC Engine Active (TRANSPORT_LE &middot; MTU 185)
      </div>
      <div id="bt-xbloom-android-apk-bar" class="bt-xbloom-apk-bar" data-xb-android-apk-bar="1">
        <div class="bt-xbloom-apk-bar__copy">
          <strong class="bt-xbloom-apk-bar__title" data-xb-apk-title="1">Optional: Native Android App (.APK) for Direct xBloom BLE</strong>
          <p class="bt-xbloom-apk-bar__desc" data-xb-apk-desc="1">BeanTelligence web works 100% without any APK for all 26 brewers, xBloom cardless recipes, and NFC. This optional Android App (.APK) is only needed for direct Android phone Bluetooth control of a physical xBloom (TRANSPORT_LE + MTU 185), and supports 1-tap in-app Check for Updates without reinstalling APKs.</p>
        </div>
        <a id="bt-xbloom-download-apk" class="bt-btn bt-btn--terracotta bt-xbloom-apk-btn" href="${DEFAULT_ANDROID_APK_URL}" target="_blank" rel="noopener noreferrer" data-xb-download-apk="1">
          ${renderUiIcon('downloadSave', { size: 16 })}
          <span>Download Android App (.APK)</span>
        </a>
      </div>
    </div>

    <div class="bt-xbloom-inspector-wrap">
      <button type="button" id="bt-xbloom-inspector-toggle" class="bt-xbloom-inspector-toggle" data-xb-inspector-toggle="1" aria-expanded="false">
        <span data-xb-inspector-label="1">NFC Card Vault &amp; NDEF Hex Inspector (0 Bound Cards)</span>
        ${renderUiIcon('chevronDown', { size: 16 })}
      </button>

      <div class="bt-xbloom-inspector-body kp-hidden" data-xb-inspector-body="1">
        <div class="bt-xbloom-inspector-block">
          <label class="bt-xbloom-sublabel" for="bt-xbloom-bind-uid-input">Bind Physical Card UID to Current Recipe</label>
          <div class="bt-xbloom-inline-form">
            <input id="bt-xbloom-bind-uid-input" class="kp-input bt-xbloom-dark-input bt-tnum" type="text" placeholder="e.g. E0:04:01:00:55:AA:12:34" />
            <button type="button" id="bt-xbloom-bind-uid-btn" class="bt-btn bt-btn--compact bt-btn--terracotta" data-xb-bind-uid="1">Bind UID</button>
          </div>
          <div class="bt-xbloom-bound-list bt-tnum" data-xb-bound-list="1"></div>
        </div>

        <div class="bt-xbloom-inspector-block">
          <label class="bt-xbloom-sublabel" for="bt-gear-xbloom-import-input">Import xBloom Share Link, JSON, or NDEF Hex</label>
          <div class="bt-xbloom-inline-form">
            <input id="bt-gear-xbloom-import-input" class="kp-input bt-xbloom-dark-input" type="text" placeholder="https://share-h5.xbloom.com/?id=... or recipeVo JSON" />
            <button type="button" id="bt-gear-xbloom-import-btn" class="bt-btn bt-btn--compact bt-btn--clay" data-xb-import-btn="1">Import</button>
          </div>
          <div class="bt-row" style="gap:6px;">
            <button type="button" id="bt-xbloom-copy-json" class="bt-xbloom-ghost-btn" data-xb-copy-json="1">
              ${renderUiIcon('copy', { size: 14 })}
              <span>Copy Card JSON</span>
            </button>
            <button type="button" id="bt-xbloom-copy-log" class="bt-xbloom-ghost-btn" data-xb-copy-log="1">
              ${renderUiIcon('copy', { size: 14 })}
              <span>Copy Log</span>
            </button>
            <span class="bt-xbloom-copy-status" data-xb-copy-status="1"></span>
          </div>
          <div class="bt-xbloom-presets-row" data-xb-presets="1"></div>
        </div>

        <div class="bt-xbloom-inspector-block">
          <span class="bt-xbloom-sublabel">Binary NDEF Payload &amp; Maxim CRC-8 Hex</span>
          <pre class="bt-xbloom-mono-box" data-xb-ndef-hex="1"></pre>
        </div>

        <div class="bt-xbloom-inspector-block">
          <span class="bt-xbloom-sublabel">BLE GATT Diagnostic Log</span>
          <pre class="bt-xbloom-mono-box bt-xbloom-mono-box--log" data-xb-diag-log="1"></pre>
        </div>
      </div>
    </div>
  `;

  const reconcileEl = root.querySelector('[data-xb-reconcile]') as HTMLElement;
  const cardlessTextEl = root.querySelector('[data-xb-cardless-text]') as HTMLElement;
  const safetyNoteEl = root.querySelector('[data-xb-safety-note]') as HTMLElement;
  const stepLabelEl = root.querySelector('[data-xb-step-label]') as HTMLElement;
  const grindStepInput = root.querySelector('#bt-xb-grind-step') as HTMLInputElement;
  const rpmWrapEl = root.querySelector('[data-xb-rpm-wrap]') as HTMLElement;
  const pourListEl = root.querySelector('[data-xb-pour-list]') as HTMLElement;
  const hwTextEl = root.querySelector('[data-xb-hw-text]') as HTMLElement;
  const simStampEl = root.querySelector('[data-xb-sim-stamp]') as HTMLElement;
  const connectLabelEl = root.querySelector('[data-xb-connect-label]') as HTMLElement;
  const startLabelEl = root.querySelector('[data-xb-start-label]') as HTMLElement;
  const dryRunBtn = root.querySelector('#bt-xbloom-dry-run') as HTMLButtonElement;
  const noticeEl = root.querySelector('[data-xb-notice]') as HTMLElement;
  const nativeApkBadgeEl = root.querySelector('[data-xb-native-apk-badge]') as HTMLElement;
  const androidApkBarEl = root.querySelector('[data-xb-android-apk-bar]') as HTMLElement;
  const apkTitleEl = root.querySelector('[data-xb-apk-title]') as HTMLElement;
  const apkDownloadLinkEl = root.querySelector('[data-xb-download-apk]') as HTMLAnchorElement;
  const inspectorToggleBtn = root.querySelector('#bt-xbloom-inspector-toggle') as HTMLButtonElement;
  const inspectorLabelEl = root.querySelector('[data-xb-inspector-label]') as HTMLElement;
  const inspectorBodyEl = root.querySelector('[data-xb-inspector-body]') as HTMLElement;
  const bindUidInput = root.querySelector('#bt-xbloom-bind-uid-input') as HTMLInputElement;
  const boundListEl = root.querySelector('[data-xb-bound-list]') as HTMLElement;
  const importInput = root.querySelector('#bt-gear-xbloom-import-input') as HTMLInputElement;
  const copyStatusEl = root.querySelector('[data-xb-copy-status]') as HTMLElement;
  const presetsRowEl = root.querySelector('[data-xb-presets]') as HTMLElement;
  const ndefHexEl = root.querySelector('[data-xb-ndef-hex]') as HTMLElement;
  const diagLogEl = root.querySelector('[data-xb-diag-log]') as HTMLElement;

  const resolveActiveCard = (vm: UiViewModel): XBloomRecipeCard => {
    if (vm.hardware?.activeXBloomCard) {
      localCard = vm.hardware.activeXBloomCard;
      return vm.hardware.activeXBloomCard;
    }
    if (localCard) return localCard;
    const bag = vm.coffees.find((c) => c.id === vm.activeCoffeeId);
    if (vm.activeRecipe) {
      localCard = synthesizeXBloomCardFromRecipe(vm.activeRecipe, bag);
      return localCard;
    }
    localCard = BUILTIN_XBLOOM_REFERENCE_CARDS[0]!.card;
    return localCard;
  };

  const commitCard = (next: XBloomRecipeCard): void => {
    localCard = next;
    actions.onUpdateActiveXBloomCard?.(next);
    if (latestVm) render(latestVm, true);
  };

  const renderPourRows = (card: XBloomRecipeCard, maxTempC: number): void => {
    const isOrig = card.model === 'original';
    const agLocked = card.cupType === 'other';

    pourListEl.innerHTML = card.pours
      .map((p, idx) => {
        const subPackets = p.firmwareSubPacketsMl?.length
          ? p.firmwareSubPacketsMl
          : splitVolumeIntoFirmwareSubPackets(p.volumeMl);
        const packetText =
          subPackets.length > 1
            ? `${subPackets.length}× BLE packets (${subPackets.join('+')}mL)`
            : '';
        const tempDisplay =
          typeof p.tempC === 'number' ? String(Math.min(maxTempC, Math.round(p.tempC))) : '';
        const tempLabel =
          typeof p.tempC === 'string'
            ? `Temp (${p.tempC} · max ${maxTempC}°C)`
            : `Temp (max ${maxTempC}°C)`;
        return `
          <div class="bt-xbloom-pour-row" data-xb-pour-idx="${idx}">
            <div class="bt-xbloom-pour-row__head">
              <strong class="bt-tnum">P${idx + 1} &middot; ${escapeHtml(p.label)}</strong>
              <span class="bt-xbloom-packet-note bt-tnum${packetText ? '' : ' kp-hidden'}" data-xb-packet-note="${idx}">${escapeHtml(packetText)}</span>
              ${
                card.pours.length > 1
                  ? `<button type="button" class="bt-xbloom-rm-btn" data-xb-rm-pour="${idx}" aria-label="Remove Pour ${idx + 1}">${renderUiIcon('close', { size: 14 })}</button>`
                  : ''
              }
            </div>
            <div class="bt-xbloom-pour-controls">
              <div class="bt-xbloom-mini-field">
                <label class="bt-xbloom-mini-label" for="bt-xb-vol-${idx}">Vol (mL)</label>
                <input id="bt-xb-vol-${idx}" class="kp-input bt-xbloom-dark-input bt-tnum" type="number" min="1" max="350" step="1" value="${Math.round(p.volumeMl)}" data-xb-pfield="vol" data-xb-pidx="${idx}" />
              </div>
              <div class="bt-xbloom-mini-field">
                <label class="bt-xbloom-mini-label" for="bt-xb-temp-${idx}" data-xb-temp-label="${idx}">${escapeHtml(tempLabel)}</label>
                <div class="bt-xbloom-temp-pair">
                  <input id="bt-xb-temp-${idx}" class="kp-input bt-xbloom-dark-input bt-tnum" type="number" min="40" max="${maxTempC}" step="1" value="${tempDisplay}" placeholder="${typeof p.tempC === 'string' ? p.tempC : String(Math.min(maxTempC, 93))}" data-xb-pfield="temp" data-xb-pidx="${idx}" />
                  <button type="button" class="bt-xbloom-chip-btn bt-tnum" data-xb-cycle-temp="${idx}" title="Cycle numeric °C, RT (22°C Samo), or BP (100°C)">${typeof p.tempC === 'string' ? p.tempC : '°C'}</button>
                </div>
              </div>
              <div class="bt-xbloom-mini-field">
                <label class="bt-xbloom-mini-label" for="bt-xb-pause-${idx}">Pause (s)</label>
                <input id="bt-xb-pause-${idx}" class="kp-input bt-xbloom-dark-input bt-tnum" type="number" min="0" max="255" step="5" value="${Math.round(p.pauseS)}" data-xb-pfield="pause" data-xb-pidx="${idx}" />
              </div>
              <div class="bt-xbloom-pour-toggles">
                <button type="button" class="bt-xbloom-chip-btn bt-tnum" data-xb-cycle-flow="${idx}" ${isOrig ? 'disabled' : ''} title="Cycle spout flow rate 3.0 to 3.5 mL/s">${p.flowRateMlPerS.toFixed(1)} mL/s</button>
                <button type="button" class="bt-xbloom-chip-btn" data-xb-cycle-pat="${idx}" title="Cycle pour pattern: Center, Circular, Spiral">
                  ${renderPourPatternGlyph(p.pattern)}
                  <span>${formatPatternLabel(p.pattern)}</span>
                </button>
                <button type="button" class="bt-xbloom-chip-btn" data-xb-cycle-ag="${idx}" ${agLocked ? 'disabled' : ''} title="${agLocked ? 'Shaker locked off for third-party dripper' : 'Cycle cradle shaker agitation'}">Shake: ${formatAgitationLabel(p.agitation)}</button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  };

  const syncPourRowsInPlace = (card: XBloomRecipeCard, maxTempC: number): void => {
    card.pours.forEach((p, idx) => {
      const subPackets = p.firmwareSubPacketsMl?.length
        ? p.firmwareSubPacketsMl
        : splitVolumeIntoFirmwareSubPackets(p.volumeMl);
      const packetEl = pourListEl.querySelector(`[data-xb-packet-note="${idx}"]`) as HTMLElement | null;
      if (packetEl) {
        if (subPackets.length > 1) {
          packetEl.textContent = `${subPackets.length}× BLE packets (${subPackets.join('+')}mL)`;
          packetEl.classList.remove('kp-hidden');
        } else {
          packetEl.textContent = '';
          packetEl.classList.add('kp-hidden');
        }
      }
      const tempLabelEl = pourListEl.querySelector(`[data-xb-temp-label="${idx}"]`) as HTMLElement | null;
      if (tempLabelEl) {
        tempLabelEl.textContent =
          typeof p.tempC === 'string'
            ? `Temp (${p.tempC} · max ${maxTempC}°C)`
            : `Temp (max ${maxTempC}°C)`;
      }
      const tempInputEl = pourListEl.querySelector(`#bt-xb-temp-${idx}`) as HTMLInputElement | null;
      if (tempInputEl) {
        tempInputEl.max = String(maxTempC);
        if (document.activeElement !== tempInputEl && typeof p.tempC === 'number') {
          tempInputEl.value = String(Math.min(maxTempC, Math.round(p.tempC)));
        }
      }
      const volInputEl = pourListEl.querySelector(`#bt-xb-vol-${idx}`) as HTMLInputElement | null;
      if (volInputEl && document.activeElement !== volInputEl) {
        volInputEl.value = String(Math.round(p.volumeMl));
      }
      const pauseInputEl = pourListEl.querySelector(`#bt-xb-pause-${idx}`) as HTMLInputElement | null;
      if (pauseInputEl && document.activeElement !== pauseInputEl) {
        pauseInputEl.value = String(Math.round(p.pauseS));
      }
    });
  };

  const render = (vm: UiViewModel, _preserveFocused = true): void => {
    latestVm = vm;
    const isXbloom = String(vm.activeMethodId) === 'xbloom';
    root.classList.toggle('kp-hidden', !isXbloom);
    if (!isXbloom) return;

    const card = resolveActiveCard(vm);
    const hw = vm.hardware;
    const maxTempC = computeMaxStageTempC(vm);

    root.querySelectorAll<HTMLElement>('[data-xb-model]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.xbModel === card.model ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-xb-cup]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.xbCup === card.cupType ? 'true' : 'false');
    });
    safetyNoteEl.classList.toggle('kp-hidden', card.cupType !== 'other');

    const isStudio = card.model === 'studio';
    stepLabelEl.textContent = isStudio ? 'Omni Step (1–80)' : 'Original Step (1–30)';
    grindStepInput.max = isStudio ? '80' : '30';
    if (document.activeElement !== grindStepInput) {
      grindStepInput.value = String(card.grindSize ?? (isStudio ? 46 : 15));
    }
    rpmWrapEl.classList.toggle('kp-hidden', !isStudio);
    root.querySelectorAll<HTMLElement>('[data-xb-rpm]').forEach((b) => {
      b.setAttribute('aria-pressed', Number(b.dataset.xbRpm) === card.rpm ? 'true' : 'false');
    });

    const sumMl = card.pours.reduce((s, p) => s + p.volumeMl, 0);
    const pct = card.totalWaterMl > 0 ? ((sumMl / card.totalWaterMl) * 100).toFixed(1) : '100.0';
    const stepPrefix = isStudio
      ? `Omni Step ${card.grindSize ?? '--'} · ${card.rpm} RPM`
      : `Original Step ${card.grindSize ?? '--'}`;
    reconcileEl.textContent = `${stepPrefix} · ${card.doseG.toFixed(1)}g : ${card.totalWaterMl}mL (1:${card.ratio.toFixed(1)}) · Σ Pours ${sumMl}mL (${pct}%)`;
    const activeBag = vm.coffees.find((c) => c.id === vm.activeCoffeeId || c.coffeeId === vm.activeCoffeeId);
    const bagName = activeBag?.name?.trim() || 'your active coffee';
    const firstTemp = card.pours[0]?.tempC;
    const tempStr =
      typeof firstTemp === 'number'
        ? vm.tempUnit === 'F'
          ? `${Math.round((firstTemp * 9) / 5 + 32)}°F`
          : `${Math.round(firstTemp)}°C`
        : String(firstTemp ?? '93°C');
    const primaryPattern = formatPatternLabel(card.pours[Math.min(1, card.pours.length - 1)]?.pattern ?? 'spiral');
    cardlessTextEl.textContent = `No xPod NFC card needed. Tuned directly for ${bagName}: ${isStudio ? `Omni Step ${card.grindSize ?? 46} (${card.rpm} RPM low-fines speed)` : `Step ${card.grindSize ?? 15}`} · ${tempStr} · ${card.pours.length}-Pour ${primaryPattern}. Brew cardless via Connect xBloom BLE or dial these settings on your Studio.`;

    // BT-139: NEVER destroy a focused <input>/<textarea> inside pourListEl with innerHTML!
    const activeEl = document.activeElement;
    const isEditingInsidePours =
      activeEl instanceof HTMLElement &&
      (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA') &&
      pourListEl.contains(activeEl);
    if (isEditingInsidePours && pourListEl.querySelectorAll('.bt-xbloom-pour-row').length === card.pours.length) {
      syncPourRowsInPlace(card, maxTempC);
    } else if (!isEditingInsidePours) {
      renderPourRows(card, maxTempC);
    }

    // Hardware telemetry & honest capability status
    const connState = hw?.xbloomConnectionState ?? 'disconnected';
    const dryRun = Boolean(hw?.xbloomDryRunActive);
    const phase = hw?.xbloomMachinePhase ?? 'idle';
    const isRunningPhase = phase === 'grinding' || phase === 'heating' || phase === 'pouring';

    simStampEl.classList.toggle('kp-hidden', !dryRun);
    dryRunBtn.setAttribute('aria-pressed', dryRun ? 'true' : 'false');
    connectLabelEl.textContent =
      connState === 'connected'
        ? 'Disconnect'
        : connState === 'connecting'
          ? 'Connecting...'
          : 'Connect xBloom BLE';
    startLabelEl.textContent = isRunningPhase ? 'Stop xBloom' : 'Start on xBloom';

    if (connState === 'connected' || dryRun) {
      const tempPart =
        typeof hw?.xbloomLiveTempC === 'number' ? ` · ${Math.round(hw.xbloomLiveTempC)}°C` : '';
      const wtPart =
        typeof hw?.xbloomLiveWeightG === 'number' ? ` · ${hw.xbloomLiveWeightG.toFixed(1)}g` : '';
      const stepPart =
        hw && hw.xbloomActivePourStep > 0 ? ` · Pour ${hw.xbloomActivePourStep}/${card.pours.length}` : '';
      hwTextEl.textContent = `${hw?.xbloomDeviceName || 'xBloom Studio'} · ${phase.toUpperCase()}${tempPart}${wtPart}${stepPart}`;
    } else if (hw && !hw.webBluetoothSupported) {
      hwTextEl.textContent =
        'Web Bluetooth unavailable on this browser. Use Dry-Run Bench, Android Chrome NFC, or Share Link import.';
    } else {
      hwTextEl.textContent = hw?.webNfcSupported
        ? 'Web Bluetooth & Android NFC ready for xBloom Studio.'
        : 'Web Bluetooth ready for xBloom Studio. Tap Connect BLE or Dry-Run Bench.';
    }

    if (hw?.lastHardwareNotice) {
      noticeEl.textContent = hw.lastHardwareNotice;
      noticeEl.classList.remove('kp-hidden');
    } else {
      noticeEl.classList.add('kp-hidden');
    }

    // BT-197: Native Android Capacitor APK status badge or 1-tap APK download CTA
    const isNativeApk = Boolean(hw?.isNativeAndroidApk);
    const apkUrl = (hw?.androidApkDownloadUrl ?? '').trim() || DEFAULT_ANDROID_APK_URL;
    apkDownloadLinkEl.href = apkUrl;
    nativeApkBadgeEl.classList.toggle('kp-hidden', !isNativeApk);
    androidApkBarEl.classList.toggle('kp-hidden', isNativeApk);
    if (!isNativeApk) {
      const prominentApk = Boolean(
        hw?.isAndroidBrowser ||
          connState === 'error' ||
          (hw?.lastHardwareNotice && /Android|timed out|blocked/i.test(hw.lastHardwareNotice)),
      );
      androidApkBarEl.classList.toggle('is-prominent', prominentApk);
      apkTitleEl.textContent = prominentApk
        ? 'Direct Android Bluetooth for Physical xBloom (Optional .APK)'
        : 'Optional: Native Android App (.APK) for Direct xBloom BLE';
    }

    // Inspector & Vault
    const boundCount = hw?.boundCardCount ?? 0;
    inspectorLabelEl.textContent = `NFC Card Vault & NDEF Hex Inspector (${boundCount} Bound ${boundCount === 1 ? 'Card' : 'Cards'})`;
    inspectorToggleBtn.setAttribute('aria-expanded', inspectorOpen ? 'true' : 'false');
    inspectorBodyEl.classList.toggle('kp-hidden', !inspectorOpen);

    if (hw?.lastScannedNfcUid && !bindUidInput.value && document.activeElement !== bindUidInput) {
      bindUidInput.value = hw.lastScannedNfcUid;
    }

    const boundCards = hw?.boundCards ?? [];
    boundListEl.innerHTML =
      boundCards.length === 0
        ? '<span class="bt-xbloom-muted">No physical NFC UIDs bound yet.</span>'
        : boundCards
            .slice(0, 6)
            .map(
              (entry) =>
                `<div class="bt-xbloom-bound-row"><span>${escapeHtml(entry.uid)}</span><span>${escapeHtml(entry.card.title)}</span></div>`,
            )
            .join('');

    const presets =
      hw?.builtinReferenceCards && hw.builtinReferenceCards.length > 0
        ? hw.builtinReferenceCards
        : BUILTIN_XBLOOM_REFERENCE_CARDS;
    presetsRowEl.innerHTML = presets
      .map(
        (preset) =>
          `<button type="button" class="bt-xbloom-ghost-btn" data-xb-preset="${escapeHtml(preset.id)}">${escapeHtml(preset.label)}</button>`,
      )
      .join('');

    let ndefHex = hw?.activeCardNdefHex ?? '';
    if (!ndefHex) {
      try {
        ndefHex = bytesToHex(encodeXBloomNfcPayload(card));
      } catch {
        ndefHex = '--';
      }
    }
    ndefHexEl.textContent = ndefHex;

    const logs = hw?.diagnosticLog ?? [];
    diagLogEl.textContent =
      logs.length > 0
        ? logs.slice(-24).join('\n')
        : 'No BLE/NFC frames recorded yet. Connect BLE, toggle Dry-Run Bench, or scan an NFC card.';

    copyStatusEl.textContent = copyFeedback;
  };

  const syncStageInput = (input: HTMLInputElement, commitDom: boolean): void => {
    if (!latestVm) return;
    // BT-139: Never intercept text-draft fields (Bind UID / Import) on change/focusout!
    if (input === bindUidInput || input === importInput) return;

    const card = resolveActiveCard(latestVm);
    const maxTempC = computeMaxStageTempC(latestVm);

    if (input.id === 'bt-xb-grind-step') {
      const maxG = card.model === 'studio' ? 80 : 30;
      const parsed = Number(input.value);
      const val =
        Number.isFinite(parsed) && input.value.trim()
          ? Math.max(1, Math.min(maxG, Math.round(parsed)))
          : (card.grindSize ?? 46);
      if (commitDom) input.value = String(val);
      commitCard(
        recomputeCardDerived(card, card.pours, { grindSize: val, useBuiltInGrinder: true }, maxTempC),
      );
      return;
    }

    const field = input.dataset.xbPfield;
    const idx = Number(input.dataset.xbPidx);
    if (!field || !Number.isInteger(idx) || idx < 0 || idx >= card.pours.length) return;
    const stage = card.pours[idx]!;
    const nextPours = card.pours.map((p) => ({ ...p }));

    if (field === 'vol') {
      const n = Number(input.value);
      const val =
        Number.isFinite(n) && input.value.trim()
          ? Math.max(1, Math.min(350, Math.round(n)))
          : stage.volumeMl;
      if (commitDom) input.value = String(val);
      nextPours[idx]!.volumeMl = val;
    } else if (field === 'temp') {
      const n = Number(input.value);
      if (Number.isFinite(n) && input.value.trim()) {
        const val = Math.max(40, Math.min(maxTempC, Math.round(n)));
        if (commitDom) input.value = String(val);
        nextPours[idx]!.tempC = val;
      } else if (commitDom && typeof stage.tempC === 'number') {
        input.value = String(Math.min(maxTempC, Math.round(stage.tempC)));
      }
    } else if (field === 'pause') {
      const n = Number(input.value);
      const val =
        Number.isFinite(n) && input.value.trim()
          ? Math.max(0, Math.min(255, Math.round(n)))
          : stage.pauseS;
      if (commitDom) input.value = String(val);
      nextPours[idx]!.pauseS = val;
    }

    localCard = recomputeCardDerived(card, nextPours, {}, maxTempC);
    actions.onUpdateActiveXBloomCard?.(localCard);
    render(latestVm, true);
  };

  // BT-139: Commit numeric stage edits ONLY on change/blur (or Enter), NEVER on per-keystroke input!
  const onChange = (ev: Event): void => {
    if (ev.target instanceof HTMLInputElement) syncStageInput(ev.target, true);
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key !== 'Enter') return;
    if (!(ev.target instanceof HTMLInputElement)) return;
    if (ev.target === bindUidInput) {
      ev.preventDefault();
      const uid = bindUidInput.value.trim();
      if (uid) actions.onBindXBloomCardUid?.(uid);
      return;
    }
    if (ev.target === importInput) {
      ev.preventDefault();
      const raw = importInput.value.trim();
      if (raw) void actions.onImportXBloomPayload?.(raw, true);
      return;
    }
    if (ev.target.id === 'bt-xb-grind-step' || ev.target.dataset.xbPfield) {
      syncStageInput(ev.target, true);
    }
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target || !latestVm) return;
    const card = resolveActiveCard(latestVm);
    const maxTempC = computeMaxStageTempC(latestVm);

    const modelBtn = target.closest<HTMLElement>('[data-xb-model]');
    if (modelBtn && (modelBtn.dataset.xbModel === 'studio' || modelBtn.dataset.xbModel === 'original')) {
      const nextModel = modelBtn.dataset.xbModel as XBloomModelId;
      actions.onSetXBloomModel?.(nextModel);
      commitCard(recomputeCardDerived(card, card.pours, { model: nextModel }, maxTempC));
      return;
    }

    const cupBtn = target.closest<HTMLElement>('[data-xb-cup]');
    if (
      cupBtn &&
      (cupBtn.dataset.xbCup === 'xpod' ||
        cupBtn.dataset.xbCup === 'omni_dripper_2' ||
        cupBtn.dataset.xbCup === 'other')
    ) {
      const nextCup = cupBtn.dataset.xbCup as XBloomCupType;
      commitCard(recomputeCardDerived(card, card.pours, { cupType: nextCup }, maxTempC));
      return;
    }

    const rpmBtn = target.closest<HTMLElement>('[data-xb-rpm]');
    if (rpmBtn?.dataset.xbRpm) {
      const nextRpm = Number(rpmBtn.dataset.xbRpm) as XBloomGrinderRpm;
      commitCard(recomputeCardDerived(card, card.pours, { rpm: nextRpm }, maxTempC));
      return;
    }

    if (target.closest('[data-xb-add-stage]')) {
      if (card.pours.length < 8) {
        const last = card.pours[card.pours.length - 1];
        const fallbackTemp = Math.min(maxTempC, 92);
        const nextPours: XBloomPourStage[] = [
          ...card.pours,
          {
            pourNumber: card.pours.length + 1,
            label: `Pour ${card.pours.length + 1}`,
            volumeMl: 50,
            tempC: last?.tempC ?? fallbackTemp,
            effectiveTempC: last?.effectiveTempC ?? fallbackTemp,
            flowRateMlPerS: card.model === 'original' ? 3.5 : 3.2,
            pattern: 'spiral',
            hardwarePatternCode: 2,
            pauseS: 15,
            agitation: 'none',
            hardwareAgitationMask: 0,
            firmwareSubPacketsMl: [50],
          },
        ];
        commitCard(recomputeCardDerived(card, nextPours, {}, maxTempC));
      }
      return;
    }

    const rmBtn = target.closest<HTMLElement>('[data-xb-rm-pour]');
    if (rmBtn?.dataset.xbRmPour !== undefined && card.pours.length > 1) {
      const idx = Number(rmBtn.dataset.xbRmPour);
      const nextPours = card.pours.filter((_, i) => i !== idx);
      commitCard(recomputeCardDerived(card, nextPours, {}, maxTempC));
      return;
    }

    if (target.closest('[data-xb-reset-science]')) {
      localCard = null;
      actions.onResetXBloomCardToScienceRecipe?.();
      render(latestVm, false);
      return;
    }

    const tempCycle = target.closest<HTMLElement>('[data-xb-cycle-temp]');
    if (tempCycle?.dataset.xbCycleTemp !== undefined) {
      const idx = Number(tempCycle.dataset.xbCycleTemp);
      const cur = card.pours[idx]?.tempC;
      const nextTemp: number | XBloomSpecialTemp =
        cur === 'RT' ? 'BP' : cur === 'BP' ? Math.min(maxTempC, 93) : 'RT';
      const nextPours = card.pours.map((p, i) => (i === idx ? { ...p, tempC: nextTemp } : p));
      commitCard(recomputeCardDerived(card, nextPours, {}, maxTempC));
      return;
    }

    const flowCycle = target.closest<HTMLElement>('[data-xb-cycle-flow]');
    if (flowCycle?.dataset.xbCycleFlow !== undefined && card.model === 'studio') {
      const idx = Number(flowCycle.dataset.xbCycleFlow);
      const cur = card.pours[idx]?.flowRateMlPerS ?? 3.2;
      const nextFlow = cur >= 3.49 ? 3.0 : Math.round((cur + 0.1) * 10) / 10;
      const nextPours = card.pours.map((p, i) => (i === idx ? { ...p, flowRateMlPerS: nextFlow } : p));
      commitCard(recomputeCardDerived(card, nextPours, {}, maxTempC));
      return;
    }

    const patCycle = target.closest<HTMLElement>('[data-xb-cycle-pat]');
    if (patCycle?.dataset.xbCyclePat !== undefined) {
      const idx = Number(patCycle.dataset.xbCyclePat);
      const cur = card.pours[idx]?.pattern ?? 'spiral';
      const curPos = PATTERN_CYCLE.indexOf(cur === 'river' ? 'circular' : cur);
      const nextPat = PATTERN_CYCLE[(curPos + 1) % PATTERN_CYCLE.length]!;
      const nextPours = card.pours.map((p, i) => (i === idx ? { ...p, pattern: nextPat } : p));
      commitCard(recomputeCardDerived(card, nextPours, {}, maxTempC));
      return;
    }

    const agCycle = target.closest<HTMLElement>('[data-xb-cycle-ag]');
    if (agCycle?.dataset.xbCycleAg !== undefined && card.cupType !== 'other') {
      const idx = Number(agCycle.dataset.xbCycleAg);
      const cur = card.pours[idx]?.agitation ?? 'none';
      const curPos = AGITATION_CYCLE.indexOf(cur);
      const nextAg = AGITATION_CYCLE[(curPos + 1) % AGITATION_CYCLE.length]!;
      const nextPours = card.pours.map((p, i) => (i === idx ? { ...p, agitation: nextAg } : p));
      commitCard(recomputeCardDerived(card, nextPours, {}, maxTempC));
      return;
    }

    if (target.closest('[data-xb-connect-ble]')) {
      if (latestVm.hardware?.xbloomConnectionState === 'connected') {
        void actions.onDisconnectXBloomBle?.();
      } else {
        void actions.onConnectXBloomBle?.();
      }
      return;
    }

    if (target.closest('[data-xb-push-ble]')) {
      void actions.onPushRecipeToXBloom?.();
      return;
    }

    if (target.closest('[data-xb-start-ble]')) {
      const ph = latestVm.hardware?.xbloomMachinePhase ?? 'idle';
      if (ph === 'grinding' || ph === 'heating' || ph === 'pouring') {
        void actions.onStopXBloomMachineBrew?.();
      } else {
        void actions.onStartXBloomMachineBrew?.();
      }
      return;
    }

    if (target.closest('[data-xb-dry-run]')) {
      actions.onToggleXBloomDryRun?.(!latestVm.hardware?.xbloomDryRunActive);
      return;
    }

    if (target.closest('[data-xb-scan-nfc]')) {
      void actions.onScanXBloomNfc?.();
      return;
    }

    if (target.closest('[data-xb-inspector-toggle]')) {
      inspectorOpen = !inspectorOpen;
      render(latestVm, true);
      return;
    }

    if (target.closest('[data-xb-bind-uid]')) {
      const uid = bindUidInput.value.trim();
      if (uid) {
        actions.onBindXBloomCardUid?.(uid);
      }
      return;
    }

    if (target.closest('[data-xb-import-btn]')) {
      const raw = importInput.value.trim();
      if (raw) {
        void actions.onImportXBloomPayload?.(raw, true);
      }
      return;
    }

    const presetBtn = target.closest<HTMLElement>('[data-xb-preset]');
    if (presetBtn?.dataset.xbPreset) {
      actions.onSelectBuiltinXBloomCard?.(presetBtn.dataset.xbPreset, true);
      return;
    }

    if (target.closest('[data-xb-copy-json]')) {
      const json = JSON.stringify(card, null, 2);
      void navigator.clipboard?.writeText(json).then(
        () => {
          copyFeedback = 'Card JSON copied';
          if (latestVm) render(latestVm, true);
        },
        () => {
          copyFeedback = 'Clipboard unavailable';
          if (latestVm) render(latestVm, true);
        },
      );
      return;
    }

    if (target.closest('[data-xb-copy-log]')) {
      const logTxt = (latestVm.hardware?.diagnosticLog ?? []).join('\n') || 'No BLE/NFC logs yet.';
      void navigator.clipboard?.writeText(logTxt).then(
        () => {
          copyFeedback = 'BLE log copied';
          if (latestVm) render(latestVm, true);
        },
        () => {
          copyFeedback = 'Clipboard unavailable';
          if (latestVm) render(latestVm, true);
        },
      );
    }
  };

  root.addEventListener('change', onChange);
  root.addEventListener('focusout', onChange);
  root.addEventListener('keydown', onKeyDown);
  root.addEventListener('click', onClick);

  return {
    element: root,
    update(vm: UiViewModel): void {
      render(vm, true);
    },
    dispose(): void {
      root.removeEventListener('change', onChange);
      root.removeEventListener('focusout', onChange);
      root.removeEventListener('keydown', onKeyDown);
      root.removeEventListener('click', onClick);
    },
  };
}
