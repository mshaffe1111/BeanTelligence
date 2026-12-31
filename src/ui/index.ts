/**
 * BeanTelligence — "Botanical Daylight Craft" Frameless AppShell & Public Entrypoint
 *
 * - Frameless 48px top bar: BeanTelligence wordmark + Botanical pour-over droplet icon (left),
 *   1 unmistakable 44x44px Settings Gear icon button (right).
 * - Hides redundant bottom/side navigation bar on `#/home` so Screen 1 is calm & zero-scroll;
 *   displays clean sub-screen navigation (`Home · Brew · Shop · Cup · Perfect`) on sub-screens.
 * - Quiet Settings & Backup Vault slide-over drawer holds ALL Import/Export controls,
 *   Experience Depth (`Starter | Craft | Lab`), Temp Unit (`°F | °C`), and Audio Mode.
 * - Exposes persistent `getHomeStageMount()` and `getBrewStageMount()` (never detached!).
 */

import '../styles/tokens.css';
import '../styles/base.css';
import '../styles/components.css';
import '../styles/layout.css';
import '../styles/screens.css';

import type { CoffeeBag, ExperienceLevel, SoundMode, TempUnit } from '../core/contracts.ts';
import { renderUiIcon } from './icons/customIcons.ts';
import type { UiIconId } from './icons/customIcons.ts';
import { createBrewStudioScreen } from './screens/BrewStudio.ts';
import { createCoffeeEntryScreen } from './screens/CoffeeEntry.ts';
import { createCoffeeLabScreen } from './screens/CoffeeLab.ts';
import { createCoffeeShelfScreen } from './screens/CoffeeShelf.ts';
import { createCoffeeShopScreen } from './screens/CoffeeShop.ts';
import { createCuppingReviewScreen } from './screens/CuppingReview.ts';
import { createHomeShelfScreen } from './screens/HomeShelf.ts';
import { createMethodGearScreen } from './screens/MethodGear.ts';
import { createPerfectDialInScreen } from './screens/PerfectDialIn.ts';
import { setModalOverlayState } from './utils/sprint16PalateHelpers.ts';
import type {
  ScreenController,
  UiActions,
  UiRoute,
  UiShellController,
  UiViewModel,
} from './types.ts';

export * from './types.ts';
export * from './icons/customIcons.ts';
export { createFlavorWheel, FLAVOR_FAMILIES } from './components/FlavorWheel.ts';
export type { FlavorFamily, FlavorWheelController } from './components/FlavorWheel.ts';

const DEFAULT_ANDROID_APK_URL =
  'https://github.com/mshaffe1111/BeanTelligence/releases/latest/download/BeanTelligence-Android.apk';

interface NavTabDef {
  readonly route: UiRoute;
  readonly label: string;
  readonly icon: UiIconId;
}

const SUBSCREEN_TABS: readonly NavTabDef[] = [
  { route: 'home', label: 'Home', icon: 'homeBar' },
  { route: 'shelf', label: 'Shelf', icon: 'shelf' },
  { route: 'gear', label: 'Brew', icon: 'brewer' },
  { route: 'shop', label: 'Shop', icon: 'cafeShop' },
  { route: 'cupping', label: 'Taste', icon: 'cuppingSpoon' },
];

export function mountBeanTelligenceUI(
  rootEl: HTMLElement,
  initialVm: UiViewModel,
  actions: UiActions,
): UiShellController {
  rootEl.innerHTML = '';

  const shell = document.createElement('div');
  shell.className = 'bt-app';
  shell.dataset.btTheme = 'flagship-oklch-alabaster';

  // Hidden shared file picker used by Settings/Vault drawer + Home 0-record restore link
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.json,.csv,.txt';
  fileInput.className = 'kp-sr-only';
  fileInput.id = 'bt-vault-import-input';

  const triggerRestorePicker = (): void => {
    fileInput.click();
  };

  // ---- Sub-Screen Navigation (Hidden on Screen 1 #/home) ----
  const nav = document.createElement('nav');
  nav.className = 'bt-nav';
  nav.setAttribute('aria-label', 'Primary navigation');
  nav.innerHTML = SUBSCREEN_TABS.map(
    (tab) => `
      <button type="button" class="bt-nav__item" data-nav-route="${tab.route}" aria-current="false">
        ${renderUiIcon(tab.icon, { size: 23 })}
        <span class="bt-nav__label">${tab.label}</span>
      </button>
    `,
  ).join('');

  // ---- Main Column: Frameless 48px Top Bar + Persistent 7-Screen Host ----
  const mainCol = document.createElement('div');
  mainCol.className = 'bt-main';

  const topbar = document.createElement('header');
  topbar.className = 'bt-topbar';
  topbar.innerHTML = `
    <button type="button" class="bt-brand" data-brand-home="1" aria-label="BeanTelligence home">
      <img class="bt-brand__logo" src="./art/beantelligence_logo.png" alt="BeanTelligence" width="112" height="42" />
      <span class="kp-sr-only">BeanTelligence</span>
    </button>

    <div class="bt-topbar__actions">
      <button type="button" class="bt-icon-action" data-open-lab="1" aria-label="Coffee Lab charts and taste profiles" aria-current="false">
        ${renderUiIcon('labCompass', { size: 24 })}
      </button>
      <button type="button" class="bt-icon-action" data-open-settings="1" aria-label="Settings and backup vault" aria-expanded="false">
        ${renderUiIcon('settingsGear', { size: 24 })}
      </button>
    </div>
  `;

  const viewStack = document.createElement('main');
  viewStack.id = 'bt-main-view';

  const homeScreen = createHomeShelfScreen(actions, triggerRestorePicker);
  const entryScreen = createCoffeeEntryScreen(actions);
  const startEditCoffee = (bag: CoffeeBag): void => {
    if (actions.onStartEditCoffee) {
      actions.onStartEditCoffee(bag.id);
    } else {
      actions.onNavigate('entry');
    }
    entryScreen.startEditing(bag);
  };
  const shelfScreen = createCoffeeShelfScreen(actions, startEditCoffee);
  const gearScreen = createMethodGearScreen(actions, startEditCoffee);
  const brewScreen = createBrewStudioScreen(actions, startEditCoffee);
  const shopScreen = createCoffeeShopScreen(actions);
  const cuppingScreen = createCuppingReviewScreen(actions, startEditCoffee);
  const dialInScreen = createPerfectDialInScreen(actions, startEditCoffee);
  const labScreen = createCoffeeLabScreen(actions);

  const screens: Record<UiRoute, ScreenController> = {
    home: homeScreen,
    shelf: shelfScreen,
    entry: entryScreen,
    gear: gearScreen,
    brew: brewScreen,
    shop: shopScreen,
    cupping: cuppingScreen,
    'dial-in': dialInScreen,
    lab: labScreen,
  };

  for (const screen of Object.values(screens)) {
    screen.element.hidden = true;
    viewStack.appendChild(screen.element);
  }

  // ---- Quiet Slide-Over Settings & Backup Vault Drawer (Zero Backdrop Blur) ----
  const drawerBackdrop = document.createElement('div');
  drawerBackdrop.className = 'bt-drawer-backdrop kp-hidden';
  drawerBackdrop.dataset.closeSettings = '1';
  drawerBackdrop.setAttribute('aria-hidden', 'true');

  const drawer = document.createElement('aside');
  drawer.className = 'bt-settings-drawer kp-hidden';
  drawer.setAttribute('role', 'dialog');
  drawer.setAttribute('aria-modal', 'true');
  drawer.setAttribute('aria-label', 'Settings and Backup Vault');
  drawer.innerHTML = `
    <div class="bt-drawer-head">
      <h2>Settings &amp; Vault</h2>
      <button type="button" class="bt-icon-action" data-close-settings="1" aria-label="Close settings">
        ${renderUiIcon('close', { size: 20 })}
      </button>
    </div>

    <div class="bt-drawer-section">
      <span class="bt-drawer-section__title">Experience depth</span>
      <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Experience depth">
        <button type="button" class="bt-sliding-track__opt" data-exp-level="newbie" aria-pressed="false">Starter</button>
        <button type="button" class="bt-sliding-track__opt" data-exp-level="enthusiast" aria-pressed="false">Craft</button>
        <button type="button" class="bt-sliding-track__opt" data-exp-level="expert" aria-pressed="false">Lab</button>
      </div>
      <p class="kp-hint">Starter keeps guides simple; Lab reveals microns, EY%, and TDS telemetry.</p>
    </div>

    <div class="bt-drawer-section">
      <span class="bt-drawer-section__title">Temperature unit</span>
      <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Temperature unit">
        <button type="button" class="bt-sliding-track__opt" data-drawer-temp="F" aria-pressed="false">Fahrenheit (&deg;F)</button>
        <button type="button" class="bt-sliding-track__opt" data-drawer-temp="C" aria-pressed="false">Celsius (&deg;C)</button>
      </div>
    </div>

    <div class="bt-drawer-section">
      <span class="bt-drawer-section__title">Brew timer audio</span>
      <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Brew audio mode">
        <button type="button" class="bt-sliding-track__opt" data-drawer-sound="voice" aria-pressed="false">Voice</button>
        <button type="button" class="bt-sliding-track__opt" data-drawer-sound="chime" aria-pressed="false">Chime</button>
        <button type="button" class="bt-sliding-track__opt" data-drawer-sound="off" aria-pressed="false">Silent</button>
      </div>
    </div>

    <div class="bt-drawer-section kp-hidden" data-drawer-omni-section="1">
      <span class="bt-drawer-section__title">Active optical grinder anchor</span>
      <div class="kp-ticket kp-ticket--cobalt bt-tnum" data-drawer-omni="1"></div>
    </div>

    <div class="bt-drawer-section" id="bt-settings-ble-hub" data-drawer-ble-hub="1">
      <span class="bt-drawer-section__title">Bluetooth &amp; Smart Gear</span>
      <div class="bt-drawer-ble-well">
        <p class="kp-hint bt-tnum" data-drawer-ble-status="1">Web Bluetooth · xBloom Studio · BLE Scale · DiFluid R2</p>
        <div class="bt-drawer-ble-actions">
          <button type="button" id="bt-settings-ble-xbloom" class="bt-btn bt-btn--compact bt-btn--clay" data-drawer-ble-xbloom="1">
            ${renderUiIcon('bluetoothWave', { size: 16 })}
            <span data-drawer-ble-xbloom-label="1">Connect xBloom Studio (BLE)</span>
          </button>
          <button type="button" id="bt-settings-ble-scale" class="bt-btn bt-btn--compact bt-btn--clay" data-drawer-ble-scale="1">
            ${renderUiIcon('bluetoothWave', { size: 16 })}
            <span data-drawer-ble-scale-label="1">Connect BLE Scale</span>
          </button>
          <button type="button" id="bt-settings-ble-difluid" class="bt-btn bt-btn--compact bt-btn--clay" data-drawer-ble-difluid="1">
            ${renderUiIcon('refractometerPrism', { size: 16 })}
            <span data-drawer-ble-difluid-label="1">Connect DiFluid R2</span>
          </button>
        </div>
        <p id="bt-settings-native-apk-status" class="bt-drawer-native-apk kp-hidden bt-tnum" data-drawer-native-apk-status="1">Native Android APK Active (TRANSPORT_LE &middot; xBloom &middot; DiFluid R2 &middot; BLE Scale)</p>
        <p class="kp-hint" style="font-size:0.76rem;" data-drawer-apk-note="1">Web app works 100% without any APK for all 26 brewers. Optional APK enables direct Android phone Bluetooth for xBloom, DiFluid R2 &amp; BLE Scales + 1-tap in-app Check for Updates without reinstalling.</p>
        <a id="bt-settings-download-apk" class="bt-btn bt-btn--compact bt-btn--terracotta bt-drawer-apk-link" href="${DEFAULT_ANDROID_APK_URL}" target="_blank" rel="noopener noreferrer" data-drawer-download-apk="1">
          ${renderUiIcon('downloadSave', { size: 16 })}
          <span data-drawer-download-apk-label="1">Optional Android App (.APK) &middot; Direct xBloom BLE</span>
        </a>
        <button type="button" class="bt-quiet-link" data-drawer-open-xbloom="1">Open xBloom Studio Cockpit &rarr;</button>
      </div>
    </div>

    <div class="bt-drawer-section">
      <span class="bt-drawer-section__title">Local backup vault</span>
      <div class="bt-drawer-vault-well">
        <p class="kp-hint bt-tnum" data-vault-summary="1">0 coffees · 0 brews · 100% local-first</p>
        <button type="button" class="bt-btn bt-btn--jade" data-drawer-import="1">
          ${renderUiIcon('uploadSave', { size: 18 })}
          <span>Load save file (.json / .csv / .txt)</span>
        </button>
        <div class="bt-row">
          <button type="button" class="bt-btn bt-btn--compact" style="flex:1;" data-drawer-export="v6_json">
            ${renderUiIcon('downloadSave', { size: 16 })}
            <span>Export v6 JSON</span>
          </button>
          <button type="button" class="bt-btn bt-btn--compact" style="flex:1;" data-drawer-export="history_csv">
            ${renderUiIcon('downloadSave', { size: 16 })}
            <span>Export CSV</span>
          </button>
        </div>
      </div>
    </div>

    <div class="bt-row bt-row--between" style="margin-top:auto;padding-top:12px;border-top:1px solid var(--hairline);gap:10px;">
      <div style="display:flex;flex-direction:column;gap:2px;min-width:0;">
        <span class="kp-hint bt-tnum" style="font-size:0.8125rem;" data-drawer-build="1">Build dev</span>
        <span id="bt-settings-gpu-readout" class="kp-hint bt-tnum" style="font-size:0.75rem;color:var(--ink-secondary);" data-drawer-gpu-readout="1">3D Engine: WebGL2 &middot; Studio Shader</span>
        <span class="kp-hint bt-tnum kp-hidden" style="font-size:0.8125rem;color:var(--accent-support-ink);font-weight:600;" data-drawer-update-status="1" aria-live="polite"></span>
      </div>
      <button type="button" class="bt-btn bt-btn--compact bt-btn--mist" data-drawer-check-updates="1">
        ${renderUiIcon('reset', { size: 15 })}
        <span>Check for Updates</span>
      </button>
    </div>

    <div class="bt-drawer-done-bar">
      <button type="button" class="bt-btn bt-btn--forest bt-drawer-done-btn" data-close-settings="1">
        <span>Done</span>
      </button>
    </div>
  `;

  const toastEl = document.createElement('div');
  toastEl.className = 'bt-toast kp-hidden';
  toastEl.setAttribute('role', 'status');
  toastEl.setAttribute('aria-live', 'polite');

  mainCol.append(topbar, viewStack);
  shell.append(fileInput, nav, mainCol, drawerBackdrop, drawer, toastEl);
  rootEl.appendChild(shell);

  const labToggleBtn = topbar.querySelector('[data-open-lab]') as HTMLButtonElement;
  const settingsToggleBtn = topbar.querySelector('[data-open-settings]') as HTMLButtonElement;
  const drawerOmniSectionEl = drawer.querySelector('[data-drawer-omni-section]') as HTMLElement;
  const drawerOmniEl = drawer.querySelector('[data-drawer-omni]') as HTMLElement;
  const drawerBleStatusEl = drawer.querySelector('[data-drawer-ble-status]') as HTMLElement;
  const drawerBleXbloomLabelEl = drawer.querySelector('[data-drawer-ble-xbloom-label]') as HTMLElement;
  const drawerBleScaleLabelEl = drawer.querySelector('[data-drawer-ble-scale-label]') as HTMLElement;
  const drawerBleDifluidLabelEl = drawer.querySelector('[data-drawer-ble-difluid-label]') as HTMLElement;
  const drawerNativeApkStatusEl = drawer.querySelector('[data-drawer-native-apk-status]') as HTMLElement;
  const drawerApkNoteEl = drawer.querySelector('[data-drawer-apk-note]') as HTMLElement;
  const drawerDownloadApkEl = drawer.querySelector('[data-drawer-download-apk]') as HTMLAnchorElement;
  const drawerDownloadApkLabelEl = drawer.querySelector('[data-drawer-download-apk-label]') as HTMLElement;
  const vaultSummaryEl = drawer.querySelector('[data-vault-summary]') as HTMLElement;
  const drawerBuildEl = drawer.querySelector('[data-drawer-build]') as HTMLElement;
  const drawerGpuReadoutEl = drawer.querySelector('[data-drawer-gpu-readout]') as HTMLElement;
  const drawerUpdateStatusEl = drawer.querySelector('[data-drawer-update-status]') as HTMLElement;

  let latestVm: UiViewModel = initialVm;
  let currentRoute: UiRoute | null = null;
  let settingsOpen = false;
  let lastLevel: ExperienceLevel | null = null;
  let lastTempUnit: TempUnit | null = null;
  let lastSoundMode: SoundMode | null = null;
  let lastToastId: string | null = null;

  const setSettingsOpen = (open: boolean, restoreKeyboardFocus = false): void => {
    settingsOpen = open;
    shell.classList.toggle('bt-app--drawer-open', open);
    drawerBackdrop.classList.toggle('kp-hidden', !open);
    drawer.classList.toggle('kp-hidden', !open);
    settingsToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    setModalOverlayState('settings-drawer', open, () => {
      if (settingsOpen) setSettingsOpen(false, false);
    });
    if (open) {
      delete settingsToggleBtn.dataset.escapeRestored;
      drawer.querySelector<HTMLElement>('[data-close-settings]')?.focus();
    } else if (restoreKeyboardFocus) {
      settingsToggleBtn.dataset.escapeRestored = '1';
      settingsToggleBtn.focus({ preventScroll: true });
    } else {
      delete settingsToggleBtn.dataset.escapeRestored;
      settingsToggleBtn.blur();
      const activeEl = document.activeElement;
      if (activeEl instanceof HTMLElement && (drawer.contains(activeEl) || activeEl === settingsToggleBtn)) {
        activeEl.blur();
      }
    }
  };

  const update = (vm: UiViewModel): void => {
    latestVm = vm;
    if (currentRoute !== vm.route) {
      currentRoute = vm.route;
      for (const [routeId, ctrl] of Object.entries(screens)) {
        ctrl.element.hidden = routeId !== vm.route;
      }
      shell.classList.toggle('bt-app--home', vm.route === 'home');
      shell.classList.toggle('bt-app--gear', vm.route === 'gear');
      mainCol.classList.toggle('bt-main--studio', vm.route === 'brew');

      const highlightedNav: UiRoute | null =
        vm.route === 'entry'
          ? 'shelf'
          : vm.route === 'brew'
            ? 'gear'
            : vm.route === 'dial-in'
              ? 'cupping'
              : vm.route === 'lab'
                ? null
                : vm.route;
      nav.querySelectorAll<HTMLElement>('[data-nav-route]').forEach((btn) => {
        const active = highlightedNav !== null && btn.dataset.navRoute === highlightedNav;
        btn.setAttribute('aria-current', active ? 'page' : 'false');
        btn.classList.toggle('is-active', active);
      });
      labToggleBtn.classList.toggle('is-active', vm.route === 'lab');
      labToggleBtn.setAttribute('aria-current', vm.route === 'lab' ? 'page' : 'false');

      if (vm.route !== 'entry') {
        entryScreen.clearEditing();
      }
      if (typeof globalThis.window?.scrollTo === 'function') {
        globalThis.window.scrollTo(0, 0);
      }
    }

    if (lastLevel !== vm.experienceLevel) {
      lastLevel = vm.experienceLevel;
      drawer.querySelectorAll<HTMLElement>('[data-exp-level]').forEach((btn) => {
        btn.setAttribute(
          'aria-pressed',
          btn.dataset.expLevel === vm.experienceLevel ? 'true' : 'false',
        );
      });
    }
    if (lastTempUnit !== vm.tempUnit) {
      lastTempUnit = vm.tempUnit;
      drawer.querySelectorAll<HTMLElement>('[data-drawer-temp]').forEach((btn) => {
        btn.setAttribute('aria-pressed', btn.dataset.drawerTemp === vm.tempUnit ? 'true' : 'false');
      });
    }
    if (lastSoundMode !== vm.soundMode) {
      lastSoundMode = vm.soundMode;
      drawer.querySelectorAll<HTMLElement>('[data-drawer-sound]').forEach((btn) => {
        btn.setAttribute(
          'aria-pressed',
          btn.dataset.drawerSound === vm.soundMode ? 'true' : 'false',
        );
      });
    }

    const coffeeLabel = vm.counts.coffeeCount === 1 ? 'coffee' : 'coffees';
    const brewLabel = vm.counts.brewCount === 1 ? 'brew' : 'brews';
    const goldPart = vm.counts.goldCount > 0 ? ` · ${vm.counts.goldCount} gold` : '';
    const cafePart = vm.counts.cafeCount > 0 ? ` · ${vm.counts.cafeCount} café` : '';
    vaultSummaryEl.textContent = `${vm.counts.coffeeCount} ${coffeeLabel} · ${vm.counts.brewCount} ${brewLabel}${cafePart}${goldPart} · 100% local vault`;
    drawerBuildEl.textContent = `Build ${vm.buildId ?? 'dev'}`;
    const rawGpu = (vm.hardware?.gpu3dSummary ?? '').trim();
    drawerGpuReadoutEl.textContent = rawGpu
      ? (rawGpu.toLowerCase().startsWith('3d engine') ? rawGpu : `3D Engine: ${rawGpu}`)
      : '3D Engine: WebGL2 · Mobile Studio Shader';
    if (vm.updateStatusText) {
      drawerUpdateStatusEl.textContent = vm.updateStatusText;
      drawerUpdateStatusEl.classList.remove('kp-hidden');
    }

    // BT-159: Live Bluetooth & Smart Gear hub status inside Settings & Vault
    const hw = vm.hardware;
    const xbConn = hw?.xbloomConnectionState === 'connected';
    const scaleConn = Boolean(hw?.scaleConnected);
    const refConn = Boolean(hw?.refractometerConnected);
    const bleCap = hw?.isNativeAndroidApk
      ? 'Native Android BLE Engine (TRANSPORT_LE)'
      : hw?.webBluetoothSupported
        ? 'Web Bluetooth Ready'
        : 'Dry-Run / Browser BLE';
    drawerBleStatusEl.textContent = `${bleCap} · xBloom: ${xbConn ? hw?.xbloomDeviceName || 'Connected' : 'Standby'} · Scale: ${scaleConn ? hw?.scaleDeviceName || 'Connected' : 'Standby'} · R2: ${refConn ? 'Connected' : 'Standby'}`;
    const isNativeApk = Boolean(hw?.isNativeAndroidApk);
    drawerNativeApkStatusEl.classList.toggle('kp-hidden', !isNativeApk);
    drawerApkNoteEl.classList.toggle('kp-hidden', isNativeApk);
    drawerDownloadApkEl.href = (hw?.androidApkDownloadUrl ?? '').trim() || DEFAULT_ANDROID_APK_URL;
    drawerDownloadApkEl.classList.toggle('bt-btn--mist', isNativeApk);
    drawerDownloadApkEl.classList.toggle('bt-btn--terracotta', !isNativeApk);
    drawerDownloadApkLabelEl.textContent = isNativeApk
      ? 'Download Latest APK'
      : 'Optional Android App (.APK) · Direct xBloom BLE';
    drawerBleXbloomLabelEl.textContent = xbConn
      ? 'Disconnect xBloom Studio (BLE)'
      : 'Connect xBloom Studio (BLE)';
    drawerBleScaleLabelEl.textContent = scaleConn ? 'BLE Scale Connected' : 'Connect BLE Scale';
    drawerBleDifluidLabelEl.textContent = refConn
      ? 'Read DiFluid R2 (Connected)'
      : 'Connect DiFluid R2';

    // BT-069 / BT-101: Surface active DiFluid Omni optical calibration anchor in Settings drawer
    const omni = vm.omniCalibration;
    const opticalD50 = omni?.d50Um ?? vm.activeRecipe?.predictedOpticalD50Um;
    if (omni?.dial || typeof opticalD50 === 'number') {
      const dialLabel = omni?.dial ? `Dial ${omni.dial}` : 'Calibrated';
      const d50Label =
        typeof opticalD50 === 'number' && Number.isFinite(opticalD50)
          ? ` (${Math.round(opticalD50)} µm D50)`
          : '';
      drawerOmniEl.textContent = `DiFluid Omni anchor · ${dialLabel}${d50Label}`;
      drawerOmniSectionEl.classList.remove('kp-hidden');
    } else {
      drawerOmniSectionEl.classList.add('kp-hidden');
    }

    if (vm.toast) {
      if (vm.toast.id !== lastToastId) {
        lastToastId = vm.toast.id;
        toastEl.textContent = vm.toast.text;
        toastEl.className = `bt-toast bt-toast--${vm.toast.tone}`;
      }
    } else if (lastToastId !== null) {
      lastToastId = null;
      toastEl.classList.add('kp-hidden');
    }

    brewScreen.update(vm);
    if (vm.route !== 'brew') {
      screens[vm.route].update(vm);
    }
  };

  const onFileChange = (): void => {
    const file = fileInput.files?.[0];
    if (file) {
      setSettingsOpen(false);
      void actions.onImportSaveFile(file);
      fileInput.value = '';
    }
  };

  const onShellClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-brand-home]')) {
      actions.onNavigate('home');
      return;
    }

    if (target.closest('[data-open-lab]')) {
      setSettingsOpen(false);
      actions.onNavigate('lab');
      return;
    }

    if (target.closest('[data-open-settings]')) {
      setSettingsOpen(!settingsOpen, false);
      return;
    }

    if (target.closest('[data-close-settings]')) {
      setSettingsOpen(false, false);
      return;
    }

    if (target.closest('[data-drawer-import]')) {
      triggerRestorePicker();
      return;
    }

    if (target.closest('[data-drawer-ble-xbloom]')) {
      if (latestVm.hardware?.xbloomConnectionState === 'connected') {
        void actions.onDisconnectXBloomBle?.();
      } else {
        void actions.onConnectXBloomBle?.();
      }
      return;
    }

    if (target.closest('[data-drawer-ble-scale]')) {
      void actions.onConnectBleScale?.();
      return;
    }

    if (target.closest('[data-drawer-ble-difluid]')) {
      void actions.onReadBleRefractometer?.(false);
      return;
    }

    if (target.closest('[data-drawer-open-xbloom]')) {
      setSettingsOpen(false, false);
      actions.onSelectMethod('xbloom');
      actions.onNavigate('gear');
      return;
    }

    if (target.closest('[data-drawer-check-updates]')) {
      drawerUpdateStatusEl.textContent = 'Checking…';
      drawerUpdateStatusEl.style.color = 'var(--ink-secondary)';
      drawerUpdateStatusEl.classList.remove('kp-hidden');
      void Promise.resolve(actions.onCheckForUpdates?.()).then(
        (res) => {
          const status =
            res && typeof res === 'object' && 'status' in res
              ? String((res as { status?: unknown }).status)
              : '';
          if (status === 'up-to-date') {
            drawerUpdateStatusEl.textContent = 'Up to date';
            drawerUpdateStatusEl.style.color = 'var(--accent-support-ink)';
          } else if (status === 'update-available') {
            drawerUpdateStatusEl.textContent = 'Update ready…';
            drawerUpdateStatusEl.style.color = 'var(--accent-hero-ink)';
          } else {
            drawerUpdateStatusEl.textContent = 'Up to date (local)';
            drawerUpdateStatusEl.style.color = 'var(--ink-secondary)';
          }
        },
        () => {
          drawerUpdateStatusEl.textContent = 'Offline / unavailable';
          drawerUpdateStatusEl.style.color = 'var(--ink-muted)';
        },
      );
      return;
    }

    const expBtn = target.closest<HTMLElement>('[data-exp-level]');
    if (expBtn && expBtn.dataset.expLevel) {
      actions.onSetExperienceLevel(expBtn.dataset.expLevel as ExperienceLevel);
      return;
    }

    const tempBtn = target.closest<HTMLElement>('[data-drawer-temp]');
    if (tempBtn && (tempBtn.dataset.drawerTemp === 'F' || tempBtn.dataset.drawerTemp === 'C')) {
      actions.onSetTempUnit(tempBtn.dataset.drawerTemp);
      return;
    }

    const soundBtn = target.closest<HTMLElement>('[data-drawer-sound]');
    if (soundBtn && soundBtn.dataset.drawerSound) {
      actions.onSetSoundMode(soundBtn.dataset.drawerSound as SoundMode);
      return;
    }

    const exportBtn = target.closest<HTMLElement>('[data-drawer-export]');
    if (exportBtn && exportBtn.dataset.drawerExport) {
      actions.onExportSaveFile(exportBtn.dataset.drawerExport as 'v6_json' | 'history_csv');
      return;
    }

    const navBtn = target.closest<HTMLElement>('[data-nav-route]');
    if (navBtn && navBtn.dataset.navRoute) {
      const dest = navBtn.dataset.navRoute as UiRoute;
      // BT-071: Clicking Brew while a brew timer is active/paused returns straight to #/brew!
      if (
        dest === 'gear' &&
        (latestVm.timer.running || (latestVm.timer.elapsedS > 0 && !latestVm.timer.completed))
      ) {
        actions.onNavigate('brew');
        return;
      }
      actions.onNavigate(dest);
    }
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape' && settingsOpen) {
      setSettingsOpen(false, true);
    } else if (ev.key === 'Tab' && settingsToggleBtn.dataset.escapeRestored) {
      delete settingsToggleBtn.dataset.escapeRestored;
    }
  };

  const onSettingsBtnBlur = (): void => {
    delete settingsToggleBtn.dataset.escapeRestored;
  };

  // BT-087: Mobile virtual keyboard state (`html.bt-kb-open` & `--kb-inset`) is owned canonically
  // by `src/app/bootstrap.ts` (`attachMobileKeyboardViewportGuard`) — zero duplicate listeners here.
  fileInput.addEventListener('change', onFileChange);
  shell.addEventListener('click', onShellClick);
  settingsToggleBtn.addEventListener('blur', onSettingsBtnBlur);
  window.addEventListener('keydown', onKeyDown);
  update(initialVm);

  return {
    update,
    getHomeStageMount: () => homeScreen.getHomeStageMount(),
    getBrewStageMount: () => brewScreen.getBrewStageMount(),
    getExtractionChartMount: () => brewScreen.getExtractionChartMount(),
    dispose(): void {
      setModalOverlayState('settings-drawer', false);
      fileInput.removeEventListener('change', onFileChange);
      shell.removeEventListener('click', onShellClick);
      settingsToggleBtn.removeEventListener('blur', onSettingsBtnBlur);
      window.removeEventListener('keydown', onKeyDown);
      for (const screen of Object.values(screens)) {
        screen.dispose();
      }
      shell.remove();
    },
  };
}
