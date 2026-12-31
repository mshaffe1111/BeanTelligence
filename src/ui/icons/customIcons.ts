/**
 * BeanTelligence — 100% Custom Kiln Pop Ceramic-Ink SVG Iconography
 * Zero stock icon libraries, zero emojis.
 *
 * Brew methods: 32x32 viewBox, 2px ceramic-ink outlines + soft semantic tint fills.
 * Core UI icons: 24x24 viewBox, 2px ceramic-ink outlines matching tactile keycaps.
 */

export type BrewMethodIconId =
  | 'v60'
  | 'xbloom'
  | 'kalita'
  | 'chemex'
  | 'switch'
  | 'clever'
  | 'siphon'
  | 'aeropress'
  | 'press'
  | 'moka'
  | 'turkish'
  | 'phin'
  | 'espresso'
  | 'drip'
  | 'cold'
  | 'philips5500'
  | 'cupping';

export type UiIconId =
  | 'homeBar'
  | 'cafeShop'
  | 'settingsGear'
  | 'settingsVault'
  | 'beanjamin'
  | 'shelf'
  | 'addBag'
  | 'brewer'
  | 'brewerXbloom'
  | 'nfcCard'
  | 'bluetoothWave'
  | 'refractometerPrism'
  | 'timer'
  | 'cuppingSpoon'
  | 'dialIn'
  | 'aiPrompt'
  | 'copy'
  | 'paste'
  | 'uploadSave'
  | 'downloadSave'
  | 'play'
  | 'pause'
  | 'reset'
  | 'nextStep'
  | 'check'
  | 'close'
  | 'chevronRight'
  | 'chevronDown'
  | 'search'
  | 'edit'
  | 'trash'
  | 'soundOn'
  | 'soundOff'
  | 'voice'
  | 'scale'
  | 'thermometer'
  | 'grinder'
  | 'droplet'
  | 'starFilled'
  | 'starHalf'
  | 'starEmpty'
  | 'flavorWheel'
  | 'labCompass'
  | 'labLens'
  | 'starterLens'
  | 'cameraReset'
  | 'warning'
  | 'info'
  | 'arrowUp'
  | 'arrowDown';

/**
 * Custom 32x32 SVG inner markup for all 14 canonical BrewMethodId values
 * plus legacy Philips 5500 and SCA cupping bowl.
 */
export const BREW_METHOD_ICONS: Record<BrewMethodIconId, string> = {
  // Monolithic CNC xBloom Studio brewer tower + suspended Omni Dripper 2 + scale base
  xbloom: [
    '<rect x="5" y="4.5" width="9" height="23" rx="2" fill="var(--color-surface-subtle)" stroke="currentColor" stroke-width="1.85"/>',
    '<circle cx="9.5" cy="9.5" r="2.1" fill="var(--color-yuzu)" stroke="currentColor" stroke-width="1.6"/>',
    '<line x1="7.5" y1="14.5" x2="11.5" y2="14.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    '<path d="M14 7.5h11.5a1.5 1.5 0 0 1 1.5 1.5v2H14V7.5z" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>',
    '<path d="M16.5 13.5h8.5l-1.6 6.5h-5.3l-1.6-6.5z" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>',
    '<line x1="20.75" y1="11" x2="20.75" y2="13.5" stroke="var(--color-cherry)" stroke-width="1.85" stroke-linecap="round"/>',
    '<path d="M16.5 22h8.5l.6 4.2a1.3 1.3 0 0 1-1.3 1.3h-7.1a1.3 1.3 0 0 1-1.3-1.3L16.5 22z" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="1.8"/>',
    '<line x1="4" y1="27.5" x2="27.5" y2="27.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ].join(''),

  // Conical ribbed Hario V60 dripper on glass server rim
  v60: [
    '<path d="M7 7h18l-6.5 14h-5L7 7z" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M11 10.5c2 1.2 4 3 5 6.5M16 9.5c1.6 1.5 2.6 3.5 3 6.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    '<path d="M23.5 9.5c3.2 0 4 2.2 3.2 4.5-.6 1.8-2.3 2.7-4.5 2.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    '<path d="M9 21h14v4a3 3 0 0 1-3 3h-8a3 3 0 0 1-3-3v-4z" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<line x1="16" y1="21" x2="16" y2="24.5" stroke="var(--color-cherry)" stroke-width="2" stroke-linecap="round"/>',
  ].join(''),

  // Flat-bottom Kalita Wave with pleated filter rim
  kalita: [
    '<path d="M6.5 8.5l2-2 2.5 2 2.5-2 2.5 2 2.5-2 2.5 2 2.5-2 2 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    '<path d="M8 9.5h16l-2.5 12h-11L8 9.5z" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M23.5 11.5c2.8 0 3.5 2 3 4.2-.5 1.8-2 2.5-4 2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    '<rect x="7" y="21.5" width="18" height="3" rx="1.5" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="2"/>',
    '<line x1="12" y1="24.5" x2="12" y2="27" stroke="var(--color-cherry)" stroke-width="2" stroke-linecap="round"/>',
    '<line x1="16" y1="24.5" x2="16" y2="27.5" stroke="var(--color-cherry)" stroke-width="2" stroke-linecap="round"/>',
    '<line x1="20" y1="24.5" x2="20" y2="27" stroke="var(--color-cherry)" stroke-width="2" stroke-linecap="round"/>',
  ].join(''),

  // Hourglass Chemex carafe with wood collar & tie bead
  chemex: [
    '<path d="M9 5h14l-4.2 10 5.7 10.5A2.5 2.5 0 0 1 22.3 29H9.7a2.5 2.5 0 0 1-2.2-3.5L13.2 15 9 5z" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M9.6 22.5h12.8l1.6 3a2 2 0 0 1-1.8 2.9H9.8a2 2 0 0 1-1.8-2.9l1.6-3z" fill="var(--color-cherry-tint)" stroke="none"/>',
    '<rect x="11.5" y="13" width="9" height="4.5" rx="1.5" fill="var(--color-yuzu)" stroke="currentColor" stroke-width="2"/>',
    '<circle cx="16" cy="15.25" r="1.3" fill="var(--color-ink)"/>',
  ].join(''),

  // Hario Switch glass cone with mechanical toggle lever at base
  switch: [
    '<path d="M7.5 6.5h17l-5.8 13.5h-5.4L7.5 6.5z" fill="var(--color-matcha-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M10.5 14h11" stroke="var(--color-matcha)" stroke-width="2" stroke-linecap="round"/>',
    '<rect x="10.5" y="20" width="11" height="4" rx="1.5" fill="var(--color-surface)" stroke="currentColor" stroke-width="2"/>',
    '<circle cx="16" cy="22" r="1.4" fill="var(--color-cherry)"/>',
    '<path d="M21.5 22h4.8l1.7-2.2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    '<line x1="16" y1="24" x2="16" y2="28" stroke="var(--color-cobalt)" stroke-width="2" stroke-linecap="round"/>',
  ].join(''),

  // Clever Dripper steep-and-release brewer with lid & stopper foot
  clever: [
    '<path d="M8.5 7h15" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    '<path d="M14 5h4v2h-4z" fill="var(--color-yuzu)" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    '<path d="M8.5 9h15l-2.5 13H11L8.5 9z" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M23 11.5c2.6 0 3.5 1.8 3 4-.4 1.8-1.8 2.8-3.8 2.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    '<path d="M10 22h12l1.5 4.5h-15L10 22z" fill="var(--color-surface)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<circle cx="16" cy="24.2" r="1.2" fill="var(--color-ink)"/>',
  ].join(''),

  // Twin-chamber vacuum siphon brewer with flame below
  siphon: [
    '<path d="M10.5 5h11l-2.3 8.5h-6.4L10.5 5z" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<line x1="16" y1="13.5" x2="16" y2="23.5" stroke="currentColor" stroke-width="2"/>',
    '<circle cx="16" cy="20" r="5" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="2"/>',
    '<path d="M21 15h4v12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    '<line x1="9" y1="28" x2="26" y2="28" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    '<path d="M16 25.5c1.1 0 1.8.8 1.8 1.7 0 1-1.8 1.8-1.8 1.8s-1.8-.8-1.8-1.8c0-.9.7-1.7 1.8-1.7z" fill="var(--color-cherry)"/>',
  ].join(''),

  // AeroPress chamber, flanged rim, inner plunger & filter cap
  aeropress: [
    '<line x1="10" y1="5" x2="22" y2="5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    '<rect x="12.5" y="5" width="7" height="9" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="2"/>',
    '<line x1="8" y1="14" x2="24" y2="14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    '<rect x="10.5" y="14" width="11" height="10.5" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2"/>',
    '<rect x="9.5" y="24.5" width="13" height="3" rx="1.2" fill="var(--color-cherry)" stroke="currentColor" stroke-width="2"/>',
    '<line x1="13" y1="18" x2="19" y2="18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ].join(''),

  // French Press plunger beaker with rod & submerged mesh disc
  press: [
    '<circle cx="15" cy="5.5" r="1.8" fill="var(--color-cherry)" stroke="currentColor" stroke-width="1.8"/>',
    '<line x1="15" y1="7.3" x2="15" y2="21" stroke="currentColor" stroke-width="2"/>',
    '<path d="M9 9.5h12v16a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-16z" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M7.5 9.5h15" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    '<path d="M21 12.5h3a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-2.5 2.5h-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    '<line x1="10" y1="21" x2="20" y2="21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    '<path d="M10 21h10v4.5a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1V21z" fill="var(--color-cherry-tint)" stroke="none"/>',
  ].join(''),

  // Octagonal Italian stovetop Moka pot
  moka: [
    '<circle cx="15.5" cy="5.5" r="1.6" fill="var(--color-ink)"/>',
    '<path d="M9.5 9l6-2 6 2" fill="var(--color-surface)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M8.5 9h14l-2 9h-10l-2-9z" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M10.5 18h10l2 9.5h-14l2-9.5z" fill="var(--color-cherry-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M21.8 11.5h3.2c1.2 0 2 1 1.7 2.2l-1.2 5.3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    '<line x1="15.5" y1="9" x2="15.5" y2="27.5" stroke="currentColor" stroke-width="1.5"/>',
  ].join(''),

  // Flared Turkish cezve / ibrik with long pouring handle & crema foam
  turkish: [
    '<path d="M9 12c1-2 2.5-2.5 4.5-2.5s3.5.5 4.5 2.5" fill="var(--color-yuzu)" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    '<path d="M8.5 12h10l2 14a1.8 1.8 0 0 1-1.8 2H8.3a1.8 1.8 0 0 1-1.8-2l2-14z" fill="var(--color-cherry-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M18.5 14.5l9.5-5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    '<circle cx="28" cy="9.5" r="1.4" fill="var(--color-ink)"/>',
  ].join(''),

  // Vietnamese Phin filter perched atop clear condensed-milk glass
  phin: [
    '<line x1="14" y1="5.5" x2="18" y2="5.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    '<rect x="10.5" y="7.5" width="11" height="8.5" rx="1" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2"/>',
    '<line x1="7.5" y1="16" x2="24.5" y2="16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    '<path d="M9.5 16h13l-1.5 11.5h-10L9.5 16z" fill="var(--color-surface)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M10.7 23h10.6l-.6 4.5h-9.4L10.7 23z" fill="var(--color-yuzu-tint)" stroke="none"/>',
    '<line x1="16" y1="16" x2="16" y2="20.5" stroke="var(--color-cherry)" stroke-width="2" stroke-linecap="round"/>',
  ].join(''),

  // Espresso portafilter pulling twin extraction streams into demitasse
  espresso: [
    '<path d="M5 10h11v4.5a3.5 3.5 0 0 1-3.5 3.5h-4A3.5 3.5 0 0 1 5 14.5V10z" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M16 11.5h10.5a1.5 1.5 0 0 1 0 3H16" fill="var(--color-cherry)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<line x1="9" y1="18" x2="9" y2="21.5" stroke="var(--color-cherry)" stroke-width="2" stroke-linecap="round"/>',
    '<line x1="12" y1="18" x2="12" y2="21.5" stroke="var(--color-cherry)" stroke-width="2" stroke-linecap="round"/>',
    '<path d="M6.5 22h8.5v3a3 3 0 0 1-3 3h-2.5a3 3 0 0 1-3-3v-3z" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M15 23h1.8a1.5 1.5 0 0 1 0 3H15" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  ].join(''),

  // Auto-Drip batch coffee brewer with carafe
  drip: [
    '<path d="M7 6h18v5h-9v16H7V6z" fill="var(--color-surface-subtle)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M15 11h9l-1.5 4h-6L15 11z" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M14.5 18h10l1 7.5a1.5 1.5 0 0 1-1.5 1.5h-9a1.5 1.5 0 0 1-1.5-1.5l1-7.5z" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<line x1="6" y1="27" x2="26" y2="27" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    '<circle cx="11" cy="11" r="1.2" fill="var(--color-cherry)"/>',
  ].join(''),

  // Cold Brew carafe with mesh infusion core & ice cubes
  cold: [
    '<path d="M10 6h12v3l2.5 4.5V26a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V13.5L10 9V6z" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<rect x="13" y="9" width="6" height="12" rx="1.5" fill="var(--color-surface)" stroke="currentColor" stroke-width="1.8" stroke-dasharray="2 1.5"/>',
    '<rect x="10" y="21.5" width="4" height="4" rx="0.8" fill="var(--color-surface)" stroke="currentColor" stroke-width="1.6"/>',
    '<rect x="17.5" y="20" width="4" height="4" rx="0.8" fill="var(--color-surface)" stroke="currentColor" stroke-width="1.6"/>',
  ].join(''),

  // Super-automatic Philips 5500 LatteGo silhouette (hopper, dual spout, carafe)
  philips5500: [
    '<rect x="6" y="6" width="20" height="21" rx="2.5" fill="var(--color-surface-subtle)" stroke="currentColor" stroke-width="2"/>',
    '<line x1="6" y1="12" x2="26" y2="12" stroke="currentColor" stroke-width="2"/>',
    '<circle cx="10.5" cy="9" r="1.2" fill="var(--color-cobalt)"/>',
    '<circle cx="15" cy="9" r="1.2" fill="var(--color-yuzu)"/>',
    '<circle cx="19.5" cy="9" r="1.2" fill="var(--color-cherry)"/>',
    '<rect x="9.5" y="12" width="6.5" height="4" fill="var(--color-ink)"/>',
    '<path d="M9.5 20h6.5v5a1.5 1.5 0 0 1-1.5 1.5H11A1.5 1.5 0 0 1 9.5 25v-5z" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="1.8"/>',
    '<rect x="19" y="15" width="4.5" height="10" rx="1" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="1.8"/>',
  ].join(''),

  // SCA Cupping bowl with tasting spoon & aroma curls
  cupping: [
    '<path d="M6.5 16h19l-2 8.5a3 3 0 0 1-3 2.5h-9a3 3 0 0 1-3-2.5L6.5 16z" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M12 11.5c0-1.5 1.5-2 1.5-3.5M16.5 11.5c0-1.5 1.5-2 1.5-3.5" fill="none" stroke="var(--color-cherry)" stroke-width="1.8" stroke-linecap="round"/>',
    '<path d="M21 15l5.5-7.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    '<ellipse cx="20" cy="15.5" rx="2.4" ry="1.4" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="1.6"/>',
  ].join(''),
};

/**
 * Custom 24x24 SVG inner markup for core BeanTelligence navigation,
 * kitchen tools, cupping, and dial-in UI actions.
 */
export const UI_ICONS: Record<UiIconId, string> = {
  // Welcoming Home / Coffee Bar arch icon (zero creepy bean face!)
  homeBar: [
    '<path d="M4 11.2L12 4.5l8 6.7V19a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 19v-7.8z" fill="var(--surface-tint)" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    '<path d="M9.5 20.8v-6.3a2.5 2.5 0 0 1 5 0v6.3" fill="var(--surface-bone)" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  ].join(''),

  // At a Coffee Shop cafe awning & ceramic cup icon
  cafeShop: [
    '<path d="M4 9.5l1.5-4.5h13L20 9.5" fill="var(--accent-tangerine-wash)" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    '<path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    '<path d="M6 12v7.5h12V12" fill="var(--surface-bone)" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    '<path d="M10 19.5V15h4v4.5" fill="var(--surface-tint)" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  ].join(''),

  // Unmistakable 6-tooth precision Settings Gear icon (replaces confusing canister/trash-can silhouette!)
  settingsGear: [
    '<circle cx="12" cy="12" r="3.2" fill="var(--surface-tint)" stroke="currentColor" stroke-width="1.8"/>',
    '<path d="M12 3.2v2.1M12 18.7v2.1M3.2 12h2.1M18.7 12h2.1M5.8 5.8l1.5 1.5M16.7 16.7l1.5 1.5M18.2 5.8l-1.5 1.5M7.3 16.7l-1.5 1.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    '<circle cx="12" cy="12" r="6.7" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  ].join(''),

  // Alias kept pointing to the exact same unmistakable Settings Gear icon
  settingsVault: [
    '<circle cx="12" cy="12" r="3.2" fill="var(--surface-tint)" stroke="currentColor" stroke-width="1.8"/>',
    '<path d="M12 3.2v2.1M12 18.7v2.1M3.2 12h2.1M18.7 12h2.1M5.8 5.8l1.5 1.5M16.7 16.7l1.5 1.5M18.2 5.8l-1.5 1.5M7.3 16.7l-1.5 1.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    '<circle cx="12" cy="12" r="6.7" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  ].join(''),

  // Sleek Botanical Pour-Over Droplet emblem (replaces creepy bean face everywhere!)
  beanjamin: [
    '<path d="M5.5 9.5h13l-4.2 8.5h-4.6L5.5 9.5z" fill="var(--surface-tint)" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    '<path d="M12 3.5s3 3 3 4.8a3 3 0 1 1-6 0c0-1.8 3-4.8 3-4.8z" fill="var(--accent-tangerine)" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
    '<line x1="8.5" y1="20.5" x2="15.5" y2="20.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  ].join(''),

  // Coffee bags lined on a counter shelf
  shelf: [
    '<rect x="3.5" y="5" width="7.5" height="12" rx="1.8" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="2"/>',
    '<rect x="13" y="7" width="7.5" height="10" rx="1.8" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2"/>',
    '<line x1="2.5" y1="20" x2="21.5" y2="20" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    '<line x1="5.8" y1="9.5" x2="8.8" y2="9.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  ].join(''),

  // Coffee bag with plus stamp
  addBag: [
    '<path d="M5 6.5l1.5-3h9l1.5 3V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6.5z" fill="var(--color-cherry-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<line x1="5" y1="6.5" x2="17" y2="6.5" stroke="currentColor" stroke-width="2"/>',
    '<circle cx="17.5" cy="16.5" r="4.5" fill="var(--color-yuzu)" stroke="currentColor" stroke-width="1.8"/>',
    '<path d="M17.5 14.5v4M15.5 16.5h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  ].join(''),

  // Gooseneck pour kettle over cone
  brewer: [
    '<path d="M5 10h9l-2 9H7l-2-9z" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M14 14.5c2.5 0 3.2-4.5 6-5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    '<path d="M5 12H3.5a1.5 1.5 0 0 0 0 3H5" fill="none" stroke="currentColor" stroke-width="2"/>',
    '<path d="M7.5 7h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ].join(''),

  // Monolithic CNC xBloom Studio tower + suspended Omni Dripper 2 silhouette (24x24)
  brewerXbloom: [
    '<rect x="3.5" y="3.5" width="7" height="17" rx="1.5" fill="var(--color-surface-subtle)" stroke="currentColor" stroke-width="1.75"/>',
    '<circle cx="7" cy="7.5" r="1.5" fill="var(--color-yuzu)" stroke="currentColor" stroke-width="1.4"/>',
    '<path d="M10.5 6h9a1 1 0 0 1 1 1v1.5h-10V6z" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>',
    '<path d="M12.5 11h6.5l-1.3 5h-3.9l-1.3-5z" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>',
    '<line x1="15.75" y1="8.5" x2="15.75" y2="11" stroke="var(--color-cherry)" stroke-width="1.75" stroke-linecap="round"/>',
    '<rect x="12.5" y="17.5" width="6.5" height="3" rx="1" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="1.6"/>',
    '<line x1="3" y1="20.5" x2="21" y2="20.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  ].join(''),

  // ISO-15693 NFC card with radiating induction arcs (24x24)
  nfcCard: [
    '<rect x="3" y="5" width="13" height="14" rx="2" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="1.75"/>',
    '<rect x="5.8" y="8.2" width="4.2" height="3.2" rx="0.8" fill="var(--color-surface)" stroke="currentColor" stroke-width="1.4"/>',
    '<line x1="5.8" y1="14.8" x2="12.5" y2="14.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    '<path d="M18 9.2a4.2 4.2 0 0 1 0 5.6" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>',
    '<path d="M20.4 7a7.2 7.2 0 0 1 0 10" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>',
  ].join(''),

  // Precision geometric Bluetooth waveguide glyph (24x24)
  bluetoothWave: [
    '<path d="M7.5 7.5l9 9-4.5 4V3.5l4.5 4-9 9" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>',
    '<path d="M19.2 9.2a4 4 0 0 1 0 5.6" fill="none" stroke="var(--color-cherry)" stroke-width="1.75" stroke-linecap="round"/>',
  ].join(''),

  // Optical refractometer prism & sample droplet glyph (24x24)
  refractometerPrism: [
    '<polygon points="12,4 20.5,18.5 3.5,18.5" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>',
    '<line x1="3.5" y1="11.5" x2="9.2" y2="11.5" stroke="var(--color-cherry)" stroke-width="1.75" stroke-linecap="round"/>',
    '<line x1="14.8" y1="11.5" x2="20.5" y2="9.2" stroke="var(--color-yuzu)" stroke-width="1.75" stroke-linecap="round"/>',
    '<line x1="15.4" y1="13.2" x2="20.5" y2="14.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  ].join(''),

  // Kitchen brew stopwatch
  timer: [
    '<line x1="9.5" y1="3" x2="14.5" y2="3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    '<line x1="12" y1="3" x2="12" y2="5.5" stroke="currentColor" stroke-width="2"/>',
    '<circle cx="12" cy="13.5" r="7.5" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2"/>',
    '<path d="M12 13.5V9.5M12 13.5l3 2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ].join(''),

  // Cupping spoon & tasting bowl
  cuppingSpoon: [
    '<path d="M4 13h16l-1.6 6a2.5 2.5 0 0 1-2.4 2H8a2.5 2.5 0 0 1-2.4-2L4 13z" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M15 11l5.5-6.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    '<ellipse cx="13.5" cy="12" rx="2.5" ry="1.4" fill="var(--color-surface)" stroke="currentColor" stroke-width="1.8"/>',
  ].join(''),

  // Precision sensory radar / drafting compass for Coffee Lab (#/lab)
  labCompass: [
    '<polygon points="12,3.2 19.6,7.6 19.6,16.4 12,20.8 4.4,16.4 4.4,7.6" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    '<polygon points="12,6.8 16.5,10 15.2,15.6 8.4,14.8 7.8,9.4" fill="var(--color-yuzu-tint)" stroke="var(--color-cherry)" stroke-width="1.7" stroke-linejoin="round"/>',
    '<line x1="12" y1="3.2" x2="12" y2="20.8" stroke="currentColor" stroke-width="1.2" opacity="0.5"/>',
    '<line x1="4.4" y1="7.6" x2="19.6" y2="16.4" stroke="currentColor" stroke-width="1.2" opacity="0.5"/>',
    '<circle cx="12" cy="12" r="1.7" fill="currentColor"/>',
  ].join(''),

  // Precision rotary dial-in knob
  dialIn: [
    '<circle cx="12" cy="13" r="7.5" fill="var(--color-matcha-tint)" stroke="currentColor" stroke-width="2"/>',
    '<path d="M12 13l4-4" stroke="var(--color-cherry)" stroke-width="2.2" stroke-linecap="round"/>',
    '<circle cx="12" cy="13" r="1.6" fill="currentColor"/>',
    '<path d="M12 2.5v1.8M5 6l1.2 1.2M19 6l-1.2 1.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ].join(''),

  // Universal Web-Search AI Prompt (magnifying lens + geometric north star)
  aiPrompt: [
    '<circle cx="10.5" cy="10.5" r="6.5" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2"/>',
    '<line x1="15.5" y1="15.5" x2="20.5" y2="20.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    '<path d="M10.5 7l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z" fill="var(--color-yuzu)" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
  ].join(''),

  copy: [
    '<rect x="9" y="8" width="11" height="12" rx="2" fill="var(--color-surface)" stroke="currentColor" stroke-width="2"/>',
    '<path d="M15 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ].join(''),

  paste: [
    '<rect x="5" y="5" width="14" height="16" rx="2" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2"/>',
    '<rect x="9" y="3" width="6" height="4" rx="1" fill="var(--color-yuzu)" stroke="currentColor" stroke-width="1.8"/>',
    '<path d="M8.5 12h7M8.5 16h5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ].join(''),

  uploadSave: [
    '<path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    '<path d="M12 15V4.5M8 8.5l4-4 4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  ].join(''),

  downloadSave: [
    '<path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    '<path d="M12 4.5V15M8 11l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  ].join(''),

  play: [
    '<path d="M7.5 5.5l11 6.5-11 6.5V5.5z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  ].join(''),

  pause: [
    '<rect x="6.5" y="5.5" width="4" height="13" rx="1" fill="currentColor" stroke="currentColor" stroke-width="1.5"/>',
    '<rect x="13.5" y="5.5" width="4" height="13" rx="1" fill="currentColor" stroke="currentColor" stroke-width="1.5"/>',
  ].join(''),

  reset: [
    '<path d="M4.5 12a7.5 7.5 0 1 1 2.2 5.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    '<path d="M4.5 6.5V12H10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  ].join(''),

  nextStep: [
    '<path d="M5.5 6l8.5 6-8.5 6V6z" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    '<line x1="18" y1="6" x2="18" y2="18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  ].join(''),

  check: [
    '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  ].join(''),

  close: [
    '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  ].join(''),

  chevronRight: [
    '<path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  ].join(''),

  chevronDown: [
    '<path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  ].join(''),

  search: [
    '<circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/>',
    '<line x1="15.5" y1="15.5" x2="20" y2="20" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  ].join(''),

  edit: [
    '<path d="M4.5 19.5l3.5-.8L18.5 8.2a2 2 0 0 0-2.8-2.8L5.3 15.9l-.8 3.6z" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  ].join(''),

  trash: [
    '<path d="M4.5 7h15M9 7V4.5h6V7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    '<path d="M6.5 7l1 12.5a1.5 1.5 0 0 0 1.5 1.5h6a1.5 1.5 0 0 0 1.5-1.5L17.5 7" fill="var(--color-berry-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  ].join(''),

  soundOn: [
    '<path d="M4 9.5h4l5-4v13l-5-4H4v-5z" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M16.5 9.5a3.5 3.5 0 0 1 0 5M19 7a7 7 0 0 1 0 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ].join(''),

  soundOff: [
    '<path d="M4 9.5h4l5-4v13l-5-4H4v-5z" fill="var(--color-surface-subtle)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M16 9.5l5 5M21 9.5l-5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ].join(''),

  voice: [
    '<rect x="9" y="4" width="6" height="10" rx="3" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="2"/>',
    '<path d="M6 11a6 6 0 0 0 12 0M12 17v3.5M9 20.5h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ].join(''),

  scale: [
    '<rect x="3.5" y="10" width="17" height="10" rx="2.5" fill="var(--color-surface-subtle)" stroke="currentColor" stroke-width="2"/>',
    '<line x1="6" y1="7" x2="18" y2="7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    '<line x1="12" y1="7" x2="12" y2="10" stroke="currentColor" stroke-width="2"/>',
    '<rect x="7" y="13" width="10" height="4" rx="1" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="1.6"/>',
  ].join(''),

  thermometer: [
    '<path d="M10 5a2 2 0 0 1 4 0v9.2a3.8 3.8 0 1 1-4 0V5z" fill="var(--color-cherry-tint)" stroke="currentColor" stroke-width="2"/>',
    '<circle cx="12" cy="17.5" r="1.8" fill="var(--color-cherry)"/>',
    '<line x1="12" y1="10" x2="12" y2="16" stroke="var(--color-cherry)" stroke-width="2" stroke-linecap="round"/>',
  ].join(''),

  grinder: [
    '<path d="M6.5 6h11l-1.5 5h-8L6.5 6z" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<rect x="8" y="11" width="8" height="9.5" rx="1.5" fill="var(--color-surface)" stroke="currentColor" stroke-width="2"/>',
    '<path d="M12 6V3.5h5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    '<circle cx="12" cy="15.5" r="1.4" fill="currentColor"/>',
  ].join(''),

  droplet: [
    '<path d="M12 3.5C12 3.5 6 10.2 6 14.5a6 6 0 0 0 12 0C18 10.2 12 3.5 12 3.5z" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" fill="none" stroke="var(--color-cobalt)" stroke-width="1.8" stroke-linecap="round"/>',
  ].join(''),

  starFilled: [
    '<path d="M12 3.5l2.6 5.3 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8L12 3.5z" fill="var(--color-yuzu)" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>',
  ].join(''),

  starHalf: [
    '<path d="M12 3.5l2.6 5.3 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8L12 3.5z" fill="var(--color-surface)" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>',
    '<path d="M12 3.5v13.3l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8L12 3.5z" fill="var(--color-yuzu)" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>',
  ].join(''),

  starEmpty: [
    '<path d="M12 3.5l2.6 5.3 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8L12 3.5z" fill="var(--color-surface)" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>',
  ].join(''),

  flavorWheel: [
    '<circle cx="12" cy="12" r="8.5" fill="var(--color-yuzu-tint)" stroke="currentColor" stroke-width="2"/>',
    '<circle cx="12" cy="12" r="3.5" fill="var(--color-surface)" stroke="currentColor" stroke-width="1.8"/>',
    '<path d="M12 3.5v5M12 15.5v5M3.5 12h5M15.5 12h5M6 6l3.5 3.5M14.5 14.5L18 18" stroke="currentColor" stroke-width="1.6"/>',
  ].join(''),

  labLens: [
    '<path d="M9.5 4h5M10.5 4v5.5L5.8 18a1.8 1.8 0 0 0 1.6 2.6h9.2a1.8 1.8 0 0 0 1.6-2.6l-4.7-8.5V4" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<line x1="8" y1="15.5" x2="16" y2="15.5" stroke="var(--color-cobalt)" stroke-width="2"/>',
  ].join(''),

  starterLens: [
    '<circle cx="12" cy="12" r="8" fill="var(--color-matcha-tint)" stroke="currentColor" stroke-width="2"/>',
    '<path d="M12 8v4l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    '<circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
  ].join(''),

  cameraReset: [
    '<ellipse cx="12" cy="13" rx="8.5" ry="4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="32 10"/>',
    '<path d="M17.5 10.5l2.5 2.2-2.6 2.1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    '<circle cx="12" cy="10" r="2.6" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="1.8"/>',
  ].join(''),

  warning: [
    '<path d="M12 3.8l8.5 15.2a1.2 1.2 0 0 1-1 1.8H4.5a1.2 1.2 0 0 1-1-1.8L12 3.8z" fill="var(--color-yuzu)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    '<line x1="12" y1="10" x2="12" y2="14.2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    '<circle cx="12" cy="17.2" r="1.1" fill="currentColor"/>',
  ].join(''),

  info: [
    '<circle cx="12" cy="12" r="8.5" fill="var(--color-cobalt-tint)" stroke="currentColor" stroke-width="2"/>',
    '<line x1="12" y1="11" x2="12" y2="16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    '<circle cx="12" cy="8" r="1.1" fill="currentColor"/>',
  ].join(''),

  arrowUp: [
    '<path d="M12 19V5M6.5 10.5L12 5l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  ].join(''),

  arrowDown: [
    '<path d="M12 5v14M6.5 13.5L12 19l5.5-5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  ].join(''),
};

export interface IconRenderOptions {
  size?: number;
  label?: string;
  className?: string;
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Resolve any raw brew method string (including legacy aliases like "Hario V60" or "coldbrew")
 * to one of our bespoke 32x32 custom brew method icons.
 */
export function resolveBrewMethodIconId(raw: string): BrewMethodIconId {
  const key = raw.trim().toLowerCase();
  if (key in BREW_METHOD_ICONS) {
    return key as BrewMethodIconId;
  }
  if (key.includes('xbloom')) return 'xbloom';
  if (key.includes('v60')) return 'v60';
  if (key.includes('kalita') || key.includes('wave')) return 'kalita';
  if (key.includes('chemex')) return 'chemex';
  if (key.includes('switch')) return 'switch';
  if (key.includes('clever')) return 'clever';
  if (key.includes('siphon') || key.includes('syphon')) return 'siphon';
  if (key.includes('aero')) return 'aeropress';
  if (key.includes('french') || key.includes('press')) return 'press';
  if (key.includes('moka')) return 'moka';
  if (key.includes('turkish') || key.includes('cezve') || key.includes('ibrik')) return 'turkish';
  if (key.includes('phin')) return 'phin';
  if (key.includes('philips') || key.includes('lattego') || key.includes('5500')) return 'philips5500';
  if (key.includes('espresso')) return 'espresso';
  if (key.includes('cold')) return 'cold';
  if (key.includes('cup')) return 'cupping';
  if (key.includes('drip')) return 'drip';
  return 'v60';
}

/** Render a 32x32 bespoke brew method icon SVG string. */
export function renderBrewMethodIcon(
  methodId: string,
  options: IconRenderOptions = {},
): string {
  const id = resolveBrewMethodIconId(methodId);
  const size = options.size ?? 32;
  const cls = options.className ? `kp-icon ${options.className}` : 'kp-icon';
  const a11y = options.label
    ? `role="img" aria-label="${escapeAttr(options.label)}"`
    : 'aria-hidden="true"';

  return `<span class="${escapeAttr(cls)}" style="width:${size}px;height:${size}px;"><svg viewBox="0 0 32 32" width="${size}" height="${size}" fill="none" xmlns="http://www.w3.org/2000/svg" ${a11y}>${BREW_METHOD_ICONS[id]}</svg></span>`;
}

/** Render a 24x24 bespoke UI action icon SVG string. */
export function renderUiIcon(
  iconId: UiIconId,
  options: IconRenderOptions = {},
): string {
  const size = options.size ?? 20;
  const cls = options.className ? `kp-icon ${options.className}` : 'kp-icon';
  const a11y = options.label
    ? `role="img" aria-label="${escapeAttr(options.label)}"`
    : 'aria-hidden="true"';

  return `<span class="${escapeAttr(cls)}" style="width:${size}px;height:${size}px;"><svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" xmlns="http://www.w3.org/2000/svg" ${a11y}>${UI_ICONS[iconId]}</svg></span>`;
}
