/**
 * BeanTelligence — Sprint 12 (BT-124) Frameless Multi-Tone Shaded Roastery Vector Art
 * Zero stock icon libraries, zero emojis, zero monochrome Lucide wireframes, zero wireframe-in-squircle slop.
 *
 * Craft palette (60-30-10 harmony across both #183628 Botanical Forest & #F6F3EC Sunlit Cream):
 *  - Porcelain ceramic body: var(--ico-porcelain, #F5EFE4)
 *  - Brushed brass accent:   var(--ico-brass, #E5A93B)
 *  - Kiln terracotta focal:  var(--ico-terracotta, #C84B28)
 *  - Brewed coffee amber:    var(--ico-coffee, #8C3B1A)
 *  - Botanical sage tone:    var(--ico-sage, #5AA67B)
 *  - Borosilicate sheen:     var(--ico-glass, #CFE3EC)
 *  - Crisp contour ink:      currentColor (1.65px-1.85px rounded joins)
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
  | 'orea_v4'
  | 'origami'
  | 'april'
  | 'fellow_stagg_x'
  | 'cafec_deep_27'
  | 'timemore_b75'
  | 'nextlevel_pulsar'
  | 'ceado_hoop'
  | 'fellow_aiden'
  | 'flair_58'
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
  | 'arrowDown'
  | 'cameraScan'
  | 'freezerSnow'
  | 'rescueDroplet';

const P = 'var(--ico-porcelain, #F5EFE4)';
const B = 'var(--ico-brass, #E5A93B)';
const T = 'var(--ico-terracotta, #C84B28)';
const C = 'var(--ico-coffee, #8C3B1A)';
const S = 'var(--ico-sage, #5AA67B)';
const G = 'var(--ico-glass, #CFE3EC)';
const W = 'var(--ico-sheen, #FFFFFF)';

/**
 * Multi-tone shaded 32x32 brewer illustrations for legacy fallbacks & inline badges.
 */
export const BREW_METHOD_ICONS: Record<BrewMethodIconId, string> = {
  xbloom: [
    `<rect x="5" y="4.5" width="9" height="23" rx="2" fill="#2A4437" stroke="currentColor" stroke-width="1.75"/>`,
    `<circle cx="9.5" cy="9.5" r="2.2" fill="${B}" stroke="currentColor" stroke-width="1.4"/>`,
    `<line x1="7.5" y1="14.5" x2="11.5" y2="14.5" stroke="${B}" stroke-width="1.6" stroke-linecap="round"/>`,
    `<path d="M14 7.5h11.5a1.5 1.5 0 0 1 1.5 1.5v2H14V7.5z" fill="#3A594A" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>`,
    `<path d="M16.5 13.5h8.5l-1.6 6.5h-5.3l-1.6-6.5z" fill="${P}" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>`,
    `<line x1="20.75" y1="11" x2="20.75" y2="13.5" stroke="${T}" stroke-width="2" stroke-linecap="round"/>`,
    `<path d="M16.5 22h8.5l.6 4.2a1.3 1.3 0 0 1-1.3 1.3h-7.1a1.3 1.3 0 0 1-1.3-1.3L16.5 22z" fill="${C}" stroke="currentColor" stroke-width="1.75"/>`,
    `<line x1="4" y1="27.5" x2="27.5" y2="27.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  ].join(''),

  v60: [
    `<path d="M7 7h18l-6.5 14h-5L7 7z" fill="${P}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<path d="M11 10.5c2 1.2 4 3 5 6.5M16 9.5c1.6 1.5 2.6 3.5 3 6.5" stroke="${S}" stroke-width="1.5" stroke-linecap="round"/>`,
    `<path d="M23.5 9.5c3.2 0 4 2.2 3.2 4.5-.6 1.8-2.3 2.7-4.5 2.7" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"/>`,
    `<path d="M9 21h14v4a3 3 0 0 1-3 3h-8a3 3 0 0 1-3-3v-4z" fill="${G}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<path d="M9.8 24.5h12.4v.6a2.1 2.1 0 0 1-2.1 2.1h-8.2a2.1 2.1 0 0 1-2.1-2.1v-.6z" fill="${C}"/>`,
    `<line x1="16" y1="21" x2="16" y2="24.5" stroke="${T}" stroke-width="2" stroke-linecap="round"/>`,
  ].join(''),

  kalita: [
    `<path d="M6.5 8.5l2-2 2.5 2 2.5-2 2.5 2 2.5-2 2.5 2 2.5-2 2 2" fill="none" stroke="${P}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<path d="M8 9.5h16l-2.5 12h-11L8 9.5z" fill="${P}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<path d="M23.5 11.5c2.8 0 3.5 2 3 4.2-.5 1.8-2 2.5-4 2.5" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"/>`,
    `<rect x="7" y="21.5" width="18" height="3" rx="1.5" fill="${B}" stroke="currentColor" stroke-width="1.8"/>`,
    `<line x1="12" y1="24.5" x2="12" y2="27" stroke="${C}" stroke-width="2" stroke-linecap="round"/>`,
    `<line x1="16" y1="24.5" x2="16" y2="27.5" stroke="${C}" stroke-width="2" stroke-linecap="round"/>`,
    `<line x1="20" y1="24.5" x2="20" y2="27" stroke="${C}" stroke-width="2" stroke-linecap="round"/>`,
  ].join(''),

  chemex: [
    `<path d="M9 5h14l-4.2 10 5.7 10.5A2.5 2.5 0 0 1 22.3 29H9.7a2.5 2.5 0 0 1-2.2-3.5L13.2 15 9 5z" fill="${G}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<path d="M9.6 22.2h12.8l1.6 3.2a2 2 0 0 1-1.8 2.9H9.8a2 2 0 0 1-1.8-2.9l1.6-3.2z" fill="${C}"/>`,
    `<rect x="11.5" y="13" width="9" height="4.5" rx="1.5" fill="${B}" stroke="currentColor" stroke-width="1.8"/>`,
    `<circle cx="16" cy="15.25" r="1.4" fill="${T}"/>`,
  ].join(''),

  switch: [
    `<path d="M7.5 6.5h17l-5.8 13.5h-5.4L7.5 6.5z" fill="${G}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<path d="M10.5 13.5h11l-2.3 5.5h-6.4l-2.3-5.5z" fill="${C}"/>`,
    `<rect x="10.5" y="20" width="11" height="4" rx="1.5" fill="#2A4437" stroke="currentColor" stroke-width="1.8"/>`,
    `<circle cx="16" cy="22" r="1.5" fill="${B}"/>`,
    `<path d="M21.5 22h4.8l1.7-2.2" fill="none" stroke="${T}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<line x1="16" y1="24" x2="16" y2="28" stroke="${C}" stroke-width="2" stroke-linecap="round"/>`,
  ].join(''),

  clever: [
    `<path d="M8.5 7h15" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
    `<path d="M14 5h4v2h-4z" fill="${B}" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`,
    `<path d="M8.5 9h15l-2.5 13H11L8.5 9z" fill="${P}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<path d="M10 15h12l-1.2 6.5h-9.6L10 15z" fill="${C}"/>`,
    `<path d="M23 11.5c2.6 0 3.5 1.8 3 4-.4 1.8-1.8 2.8-3.8 2.8" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"/>`,
    `<path d="M10 22h12l1.5 4.5h-15L10 22z" fill="${B}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>`,
  ].join(''),

  siphon: [
    `<path d="M10.5 5h11l-2.3 8.5h-6.4L10.5 5z" fill="${G}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<line x1="16" y1="13.5" x2="16" y2="23.5" stroke="currentColor" stroke-width="2"/>`,
    `<circle cx="16" cy="20" r="5" fill="${C}" stroke="currentColor" stroke-width="1.85"/>`,
    `<path d="M21 15h4v12" fill="none" stroke="${B}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<line x1="9" y1="28" x2="26" y2="28" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
    `<path d="M16 25.2c1.2 0 2 .9 2 1.8 0 1-2 2-2 2s-2-1-2-2c0-.9.8-1.8 2-1.8z" fill="${T}"/>`,
  ].join(''),

  aeropress: [
    `<line x1="10" y1="5" x2="22" y2="5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
    `<rect x="12.5" y="5" width="7" height="9" fill="${P}" stroke="currentColor" stroke-width="1.85"/>`,
    `<line x1="8" y1="14" x2="24" y2="14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
    `<rect x="10.5" y="14" width="11" height="10.5" fill="#465A50" stroke="currentColor" stroke-width="1.85"/>`,
    `<rect x="9.5" y="24.5" width="13" height="3" rx="1.2" fill="${T}" stroke="currentColor" stroke-width="1.8"/>`,
    `<line x1="13" y1="18" x2="19" y2="18" stroke="${B}" stroke-width="1.8" stroke-linecap="round"/>`,
  ].join(''),

  press: [
    `<circle cx="15" cy="5.5" r="1.8" fill="${B}" stroke="currentColor" stroke-width="1.6"/>`,
    `<line x1="15" y1="7.3" x2="15" y2="21" stroke="${B}" stroke-width="2"/>`,
    `<path d="M9 9.5h12v16a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-16z" fill="${G}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<path d="M10 17h10v8.5a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1V17z" fill="${C}"/>`,
    `<path d="M7.5 9.5h15" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
    `<path d="M21 12.5h3a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-2.5 2.5h-3" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"/>`,
    `<line x1="10" y1="21" x2="20" y2="21" stroke="${B}" stroke-width="2.2" stroke-linecap="round"/>`,
  ].join(''),

  moka: [
    `<circle cx="15.5" cy="5.5" r="1.6" fill="${B}"/>`,
    `<path d="M9.5 9l6-2 6 2" fill="${P}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<path d="M8.5 9h14l-2 9h-10l-2-9z" fill="${P}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<path d="M10.5 18h10l2 9.5h-14l2-9.5z" fill="${T}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<path d="M21.8 11.5h3.2c1.2 0 2 1 1.7 2.2l-1.2 5.3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
    `<line x1="15.5" y1="9" x2="15.5" y2="27.5" stroke="currentColor" stroke-width="1.4" opacity="0.5"/>`,
  ].join(''),

  turkish: [
    `<path d="M9 12c1-2 2.5-2.5 4.5-2.5s3.5.5 4.5 2.5" fill="${B}" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>`,
    `<path d="M8.5 12h10l2 14a1.8 1.8 0 0 1-1.8 2H8.3a1.8 1.8 0 0 1-1.8-2l2-14z" fill="${T}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<path d="M18.5 14.5l9.5-5" stroke="${B}" stroke-width="2.4" stroke-linecap="round"/>`,
    `<circle cx="28" cy="9.5" r="1.4" fill="currentColor"/>`,
  ].join(''),

  phin: [
    `<line x1="14" y1="5.5" x2="18" y2="5.5" stroke="${B}" stroke-width="2" stroke-linecap="round"/>`,
    `<rect x="10.5" y="7.5" width="11" height="8.5" rx="1" fill="${P}" stroke="currentColor" stroke-width="1.85"/>`,
    `<line x1="7.5" y1="16" x2="24.5" y2="16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
    `<path d="M9.5 16h13l-1.5 11.5h-10L9.5 16z" fill="${G}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<path d="M10.7 23h10.6l-.6 4.5h-9.4L10.7 23z" fill="${P}"/>`,
    `<line x1="16" y1="16" x2="16" y2="21.5" stroke="${C}" stroke-width="2" stroke-linecap="round"/>`,
  ].join(''),

  espresso: [
    `<path d="M5 10h11v4.5a3.5 3.5 0 0 1-3.5 3.5h-4A3.5 3.5 0 0 1 5 14.5V10z" fill="#3B5347" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<path d="M16 11.5h10.5a1.5 1.5 0 0 1 0 3H16" fill="${B}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>`,
    `<line x1="9" y1="18" x2="9" y2="21.5" stroke="${C}" stroke-width="2" stroke-linecap="round"/>`,
    `<line x1="12" y1="18" x2="12" y2="21.5" stroke="${C}" stroke-width="2" stroke-linecap="round"/>`,
    `<path d="M6.5 22h8.5v3a3 3 0 0 1-3 3h-2.5a3 3 0 0 1-3-3v-3z" fill="${T}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>`,
    `<path d="M15 23h1.8a1.5 1.5 0 0 1 0 3H15" fill="none" stroke="currentColor" stroke-width="1.7"/>`,
  ].join(''),

  drip: [
    `<path d="M7 6h18v5h-9v16H7V6z" fill="#2A4437" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<path d="M15 11h9l-1.5 4h-6L15 11z" fill="${P}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>`,
    `<path d="M14.5 18h10l1 7.5a1.5 1.5 0 0 1-1.5 1.5h-9a1.5 1.5 0 0 1-1.5-1.5l1-7.5z" fill="${C}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>`,
    `<line x1="6" y1="27" x2="26" y2="27" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
    `<circle cx="11" cy="11" r="1.4" fill="${B}"/>`,
  ].join(''),

  cold: [
    `<path d="M10 6h12v3l2.5 4.5V26a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V13.5L10 9V6z" fill="${G}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<path d="M8.5 16h15v9.8a1.2 1.2 0 0 1-1.2 1.2H9.7a1.2 1.2 0 0 1-1.2-1.2V16z" fill="${C}"/>`,
    `<rect x="13" y="9" width="6" height="10" rx="1.5" fill="${P}" stroke="currentColor" stroke-width="1.6"/>`,
    `<rect x="10" y="21" width="4.2" height="4.2" rx="0.8" fill="${W}" opacity="0.85"/>`,
    `<rect x="17.5" y="19.5" width="4.2" height="4.2" rx="0.8" fill="${W}" opacity="0.85"/>`,
  ].join(''),

  orea_v4: [
    `<path d="M7.5 7h17l-2.5 11h-12L7.5 7z" fill="${P}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<rect x="6.5" y="18" width="19" height="3.2" rx="1.4" fill="#2A4437" stroke="currentColor" stroke-width="1.75"/>`,
    `<path d="M9.5 21.2h13l1 5.5a1.5 1.5 0 0 1-1.5 1.8H10a1.5 1.5 0 0 1-1.5-1.8l1-5.5z" fill="${C}" stroke="currentColor" stroke-width="1.75"/>`,
  ].join(''),

  origami: [
    `<path d="M6.5 7.5l3 11.5h13l3-11.5-3.2 2-3.2-2-3.1 2-3.1-2-3.2 2-3.2-2z" fill="${T}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>`,
    `<rect x="8.5" y="19" width="15" height="2.8" rx="1.2" fill="${B}" stroke="currentColor" stroke-width="1.6"/>`,
    `<path d="M10 21.8h12l.8 5a1.5 1.5 0 0 1-1.5 1.7H10.7a1.5 1.5 0 0 1-1.5-1.7l.8-5z" fill="${C}" stroke="currentColor" stroke-width="1.75"/>`,
  ].join(''),

  april: [
    `<rect x="8.5" y="6.5" width="15" height="12.5" rx="2.2" fill="${P}" stroke="currentColor" stroke-width="1.85"/>`,
    `<rect x="6.5" y="19" width="19" height="2.6" rx="1.2" fill="${P}" stroke="currentColor" stroke-width="1.7"/>`,
    `<path d="M10 21.6h12l1 5.2a1.5 1.5 0 0 1-1.5 1.7H10.5A1.5 1.5 0 0 1 9 26.8l1-5.2z" fill="${C}" stroke="currentColor" stroke-width="1.75"/>`,
  ].join(''),

  fellow_stagg_x: [
    `<rect x="9" y="6" width="14" height="3.2" rx="1" fill="${G}" stroke="currentColor" stroke-width="1.7"/>`,
    `<rect x="9.5" y="9.2" width="13" height="9.8" fill="#2A4437" stroke="currentColor" stroke-width="1.85"/>`,
    `<rect x="7" y="19" width="18" height="2.5" rx="1.2" fill="#2A4437" stroke="currentColor" stroke-width="1.7"/>`,
    `<path d="M10 21.5h12v5a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-5z" fill="${C}" stroke="currentColor" stroke-width="1.75"/>`,
  ].join(''),

  cafec_deep_27: [
    `<path d="M10 6h12l-4.5 14.5h-3L10 6z" fill="${B}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<path d="M11 6l5-2 5 2" fill="${P}" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`,
    `<rect x="9.5" y="20.5" width="13" height="2.2" rx="1" fill="${B}" stroke="currentColor" stroke-width="1.6"/>`,
    `<path d="M10.5 22.7h11l.8 4.5a1.3 1.3 0 0 1-1.3 1.5H11a1.3 1.3 0 0 1-1.3-1.5l.8-4.5z" fill="${C}" stroke="currentColor" stroke-width="1.75"/>`,
  ].join(''),

  timemore_b75: [
    `<path d="M7.5 7h17l-2.8 12.5h-11.4L7.5 7z" fill="${G}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<path d="M10 12.5l3 2 3-2 3 2 3-2" fill="none" stroke="${P}" stroke-width="1.6" stroke-linecap="round"/>`,
    `<path d="M10 20h12l1 6.5a1.5 1.5 0 0 1-1.5 1.8H10.5A1.5 1.5 0 0 1 9 26.5l1-6.5z" fill="${C}" stroke="currentColor" stroke-width="1.75"/>`,
  ].join(''),

  nextlevel_pulsar: [
    `<rect x="9.5" y="5" width="13" height="2.6" rx="1.2" fill="#2A4437" stroke="currentColor" stroke-width="1.6"/>`,
    `<rect x="11" y="7.6" width="10" height="12" fill="${G}" stroke="currentColor" stroke-width="1.8"/>`,
    `<rect x="11.8" y="13" width="8.4" height="6" fill="${C}"/>`,
    `<line x1="21" y1="18.2" x2="26" y2="16.4" stroke="${B}" stroke-width="2.2" stroke-linecap="round"/>`,
    `<path d="M10 20.5h12l1 6.2a1.4 1.4 0 0 1-1.4 1.8H10.4A1.4 1.4 0 0 1 9 26.7l1-6.2z" fill="${C}" stroke="currentColor" stroke-width="1.75"/>`,
  ].join(''),

  ceado_hoop: [
    `<rect x="11" y="5.5" width="10" height="6.5" rx="1" fill="#2A4437" stroke="currentColor" stroke-width="1.7"/>`,
    `<rect x="7.5" y="9" width="17" height="10.5" rx="2.5" fill="${T}" stroke="currentColor" stroke-width="1.85"/>`,
    `<path d="M10 19.5h12v7a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-7z" fill="${C}" stroke="currentColor" stroke-width="1.8"/>`,
  ].join(''),

  fellow_aiden: [
    `<rect x="6" y="5.5" width="20" height="22" rx="3" fill="#2A4437" stroke="currentColor" stroke-width="1.85"/>`,
    `<circle cx="11.5" cy="11.5" r="2.2" fill="${P}" stroke="currentColor" stroke-width="1.5"/>`,
    `<rect x="10.5" y="16.5" width="11" height="9" rx="1.6" fill="#182C22" stroke="${B}" stroke-width="1.5"/>`,
  ].join(''),

  flair_58: [
    `<path d="M13 13l12-7" stroke="${B}" stroke-width="2.4" stroke-linecap="round"/>`,
    `<path d="M12 11h6v9h-6z" fill="#2A4437" stroke="currentColor" stroke-width="1.8"/>`,
    `<circle cx="10.5" cy="12" r="2.2" fill="${B}" stroke="currentColor" stroke-width="1.4"/>`,
    `<path d="M7.5 25.5c0-2 3.8-3 8.5-3s8.5 1 8.5 3v1.5h-17v-1.5z" fill="#2A4437" stroke="currentColor" stroke-width="1.8"/>`,
    `<rect x="13" y="21.5" width="4.5" height="3.5" rx="0.8" fill="${C}"/>`,
  ].join(''),

  philips5500: [
    `<rect x="6" y="6" width="20" height="21" rx="2.5" fill="#2A4437" stroke="currentColor" stroke-width="1.85"/>`,
    `<line x1="6" y1="12" x2="26" y2="12" stroke="currentColor" stroke-width="1.8"/>`,
    `<circle cx="10.5" cy="9" r="1.3" fill="${G}"/>`,
    `<circle cx="15" cy="9" r="1.3" fill="${B}"/>`,
    `<circle cx="19.5" cy="9" r="1.3" fill="${T}"/>`,
    `<path d="M9.5 20h6.5v5a1.5 1.5 0 0 1-1.5 1.5H11A1.5 1.5 0 0 1 9.5 25v-5z" fill="${P}" stroke="currentColor" stroke-width="1.75"/>`,
    `<rect x="19" y="15" width="4.5" height="10" rx="1" fill="${G}" stroke="currentColor" stroke-width="1.75"/>`,
  ].join(''),

  cupping: [
    `<path d="M6.5 16h19l-2 8.5a3 3 0 0 1-3 2.5h-9a3 3 0 0 1-3-2.5L6.5 16z" fill="${P}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>`,
    `<ellipse cx="16" cy="16" rx="9" ry="2.2" fill="${C}" stroke="currentColor" stroke-width="1.5"/>`,
    `<path d="M12 11c0-1.5 1.5-2 1.5-3.5M16.5 11c0-1.5 1.5-2 1.5-3.5" fill="none" stroke="${B}" stroke-width="1.8" stroke-linecap="round"/>`,
    `<path d="M21 15l5.5-7.5" stroke="${B}" stroke-width="2.1" stroke-linecap="round"/>`,
  ].join(''),
};

/**
 * Frameless Multi-Tone Shaded 24x24 Roastery Vector Art (BT-124).
 * Rich layered porcelain, brass, kiln terracotta, brewed coffee amber, and botanical sage fills
 * paired with crisp contours — expressive on #183628 Forest, #C84620 Terracotta, and #F6F3EC Cream!
 */
export const UI_ICONS: Record<UiIconId, string> = {
  // Sunlit Roastery Home — Terracotta gable roof, warm porcelain walls, brass arched doorway
  homeBar: [
    `<path d="M4.8 11.2L12 5.2l7.2 6V19a1.6 1.6 0 0 1-1.6 1.6H6.4A1.6 1.6 0 0 1 4.8 19v-7.8z" fill="${P}" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>`,
    `<path d="M3 11.5L12 4l9 7.5-1.5 1.3L12 6.5 4.5 12.8 3 11.5z" fill="${T}" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>`,
    `<path d="M9.6 20.6v-5.8a2.4 2.4 0 0 1 4.8 0v5.8z" fill="${B}" stroke="currentColor" stroke-width="1.5"/>`,
    `<circle cx="13" cy="17.6" r="0.7" fill="currentColor"/>`,
  ].join(''),

  // Artisan Café Shop — Striped kiln terracotta & porcelain awning over warm ceramic storefront
  cafeShop: [
    `<path d="M5.2 10.5h13.6v9a1.3 1.3 0 0 1-1.3 1.3H6.5a1.3 1.3 0 0 1-1.3-1.3v-9z" fill="${P}" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>`,
    `<path d="M3.5 9.6L5.3 4.5h13.4l1.8 5.1a2.4 2.4 0 0 1-4.3 1.1 2.4 2.4 0 0 1-4.2 0 2.4 2.4 0 0 1-4.2 0 2.4 2.4 0 0 1-4.3-1.1z" fill="${T}" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/>`,
    `<path d="M9.2 4.5l-.8 5.8h3.4l.2-5.8H9.2zm5.6 0l.8 5.8h2.6l-1.1-5.8h-2.3z" fill="${P}" opacity="0.92"/>`,
    `<rect x="8.8" y="14.2" width="6.4" height="6.6" rx="1" fill="${B}" stroke="currentColor" stroke-width="1.5"/>`,
    `<circle cx="13.5" cy="17.6" r="0.7" fill="currentColor"/>`,
  ].join(''),

  // Machined Brass Precision Settings Wheel (8-lobe mechanical dial with porcelain core)
  settingsGear: [
    `<path d="M10.4 3h3.2l.6 2.2a7 7 0 0 1 1.9.8l2-1.1 2.2 2.2-1.1 2c.3.6.6 1.2.8 1.9l2.2.6v3.2l-2.2.6a7 7 0 0 1-.8 1.9l1.1 2-2.2 2.2-2-1.1a7 7 0 0 1-1.9.8l-.6 2.2h-3.2l-.6-2.2a7 7 0 0 1-1.9-.8l-2 1.1-2.2-2.2 1.1-2a7 7 0 0 1-.8-1.9L2 13.6v-3.2l2.2-.6a7 7 0 0 1 .8-1.9l-1.1-2 2.2-2.2 2 1.1a7 7 0 0 1 1.9-.8L10.4 3z" fill="${B}" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>`,
    `<circle cx="12" cy="12" r="3.4" fill="${P}" stroke="currentColor" stroke-width="1.6"/>`,
    `<circle cx="12" cy="12" r="1.1" fill="${T}"/>`,
  ].join(''),

  settingsVault: [
    `<path d="M10.4 3h3.2l.6 2.2a7 7 0 0 1 1.9.8l2-1.1 2.2 2.2-1.1 2c.3.6.6 1.2.8 1.9l2.2.6v3.2l-2.2.6a7 7 0 0 1-.8 1.9l1.1 2-2.2 2.2-2-1.1a7 7 0 0 1-1.9.8l-.6 2.2h-3.2l-.6-2.2a7 7 0 0 1-1.9-.8l-2 1.1-2.2-2.2 1.1-2a7 7 0 0 1-.8-1.9L2 13.6v-3.2l2.2-.6a7 7 0 0 1 .8-1.9l-1.1-2 2.2-2.2 2 1.1a7 7 0 0 1 1.9-.8L10.4 3z" fill="${B}" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>`,
    `<circle cx="12" cy="12" r="3.4" fill="${P}" stroke="currentColor" stroke-width="1.6"/>`,
    `<circle cx="12" cy="12" r="1.1" fill="${T}"/>`,
  ].join(''),

  // Botanical Pour-Over Droplet Emblem
  beanjamin: [
    `<path d="M5.5 10h13l-4.2 8.2H9.7L5.5 10z" fill="${P}" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>`,
    `<path d="M12 3.2s3.2 3.2 3.2 5a3.2 3.2 0 1 1-6.4 0c0-1.8 3.2-5 3.2-5z" fill="${T}" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>`,
    `<path d="M11 7.6c-.4.5-.5 1.1-.3 1.7" stroke="${W}" stroke-width="1.2" stroke-linecap="round"/>`,
    `<line x1="8" y1="20.4" x2="16" y2="20.4" stroke="${B}" stroke-width="2" stroke-linecap="round"/>`,
  ].join(''),

  // Standing Roastery Coffee Bags on Counter Shelf
  shelf: [
    `<rect x="3.2" y="4.5" width="7.8" height="13" rx="1.6" fill="${P}" stroke="currentColor" stroke-width="1.6"/>`,
    `<rect x="5" y="7.5" width="4.2" height="4.2" rx="0.8" fill="${T}"/>`,
    `<rect x="13" y="6.8" width="7.8" height="10.7" rx="1.6" fill="${S}" stroke="currentColor" stroke-width="1.6"/>`,
    `<rect x="14.8" y="9.8" width="4.2" height="3.2" rx="0.8" fill="${B}"/>`,
    `<line x1="2.2" y1="20.2" x2="21.8" y2="20.2" stroke="${B}" stroke-width="2.2" stroke-linecap="round"/>`,
  ].join(''),

  // Specialty Roastery Coffee Bag + Brass Plus Badge
  addBag: [
    `<path d="M4.8 6.4l1.5-2.9h8.8l1.5 2.9v12.2a1.8 1.8 0 0 1-1.8 1.8H6.6a1.8 1.8 0 0 1-1.8-1.8V6.4z" fill="${P}" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>`,
    `<line x1="4.8" y1="6.4" x2="16.6" y2="6.4" stroke="currentColor" stroke-width="1.5"/>`,
    `<circle cx="10.7" cy="12" r="2.2" fill="${S}" opacity="0.88"/>`,
    `<circle cx="17.6" cy="16.8" r="4.4" fill="${B}" stroke="currentColor" stroke-width="1.55"/>`,
    `<path d="M17.6 14.8v4M15.6 16.8h4" stroke="#183628" stroke-width="1.8" stroke-linecap="round"/>`,
  ].join(''),

  // Gooseneck Kettle Pouring Amber Stream (Multi-Tone Brew Tab Emblem)
  brewer: [
    `<path d="M5.2 9.5h8.8l-1.5 9.2H6.7L5.2 9.5z" fill="${P}" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>`,
    `<path d="M6.2 14h6.8l-.6 4.4H6.8L6.2 14z" fill="${C}" opacity="0.9"/>`,
    `<path d="M14 14.2c2.5 0 3.2-4.6 6-5.4" fill="none" stroke="${B}" stroke-width="2" stroke-linecap="round"/>`,
    `<path d="M20.2 10.6c0 1.4-.4 3.4-.4 4.8" stroke="${T}" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="2 2"/>`,
    `<path d="M5.2 11.4H3.6a1.5 1.5 0 0 0 0 3h1.6" fill="none" stroke="currentColor" stroke-width="1.75"/>`,
    `<path d="M7.2 7.2h4.8" stroke="${B}" stroke-width="2" stroke-linecap="round"/>`,
    `<circle cx="9.6" cy="5.8" r="1.1" fill="${B}"/>`,
  ].join(''),

  // CNC xBloom Studio Smart Machine (Forest Tower + Brass Dial + Porcelain Dripper + Amber Carafe)
  brewerXbloom: [
    `<rect x="3.5" y="3.5" width="7" height="17" rx="1.5" fill="#2A4437" stroke="currentColor" stroke-width="1.6"/>`,
    `<circle cx="7" cy="7.4" r="1.6" fill="${B}" stroke="currentColor" stroke-width="1.2"/>`,
    `<path d="M10.5 6h9a1 1 0 0 1 1 1v1.6h-10V6z" fill="${B}" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>`,
    `<path d="M12.5 11h6.5l-1.3 4.8h-3.9L12.5 11z" fill="${P}" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`,
    `<line x1="15.75" y1="8.6" x2="15.75" y2="11" stroke="${T}" stroke-width="1.8" stroke-linecap="round"/>`,
    `<rect x="12.5" y="17" width="6.5" height="3.5" rx="1" fill="${C}" stroke="currentColor" stroke-width="1.5"/>`,
    `<line x1="3" y1="20.6" x2="21" y2="20.6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>`,
  ].join(''),

  // ISO-15693 Roaster NFC Recipe Card with Brass Contact Chip & Induction Arcs
  nfcCard: [
    `<rect x="3" y="4.8" width="13.2" height="14.4" rx="2" fill="${P}" stroke="currentColor" stroke-width="1.65"/>`,
    `<rect x="5.6" y="7.8" width="4.6" height="3.6" rx="0.8" fill="${B}" stroke="currentColor" stroke-width="1.3"/>`,
    `<line x1="5.6" y1="14.8" x2="13" y2="14.8" stroke="${T}" stroke-width="1.8" stroke-linecap="round"/>`,
    `<path d="M18 9a4.4 4.4 0 0 1 0 6" fill="none" stroke="${B}" stroke-width="1.85" stroke-linecap="round"/>`,
    `<path d="M20.4 6.8a7.4 7.4 0 0 1 0 10.4" fill="none" stroke="${S}" stroke-width="1.85" stroke-linecap="round"/>`,
  ].join(''),

  // Brass & Sage Bluetooth Waveguide Glyph
  bluetoothWave: [
    `<path d="M7.5 7.5l8.8 8.8-4.4 4.2V3.5l4.4 4.2-8.8 8.8" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<path d="M18.6 9.2a4.2 4.2 0 0 1 0 5.6" fill="none" stroke="${B}" stroke-width="1.9" stroke-linecap="round"/>`,
    `<circle cx="11.9" cy="12" r="1.4" fill="${T}"/>`,
  ].join(''),

  // Optical Refractometer Borosilicate Prism with Refracted Amber/Gold Beam
  refractometerPrism: [
    `<polygon points="12,3.8 20.6,18.8 3.4,18.8" fill="${G}" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>`,
    `<polygon points="12,3.8 15.8,18.8 3.4,18.8" fill="${P}" opacity="0.65"/>`,
    `<line x1="3" y1="11.8" x2="8.8" y2="11.8" stroke="${T}" stroke-width="2" stroke-linecap="round"/>`,
    `<line x1="14.6" y1="11.2" x2="20.8" y2="8.8" stroke="${B}" stroke-width="2" stroke-linecap="round"/>`,
    `<line x1="15.2" y1="13" x2="20.8" y2="14.8" stroke="${S}" stroke-width="1.8" stroke-linecap="round"/>`,
  ].join(''),

  // Brass-Crowned Barista Stopwatch
  timer: [
    `<line x1="9.5" y1="3" x2="14.5" y2="3" stroke="${B}" stroke-width="2.2" stroke-linecap="round"/>`,
    `<line x1="12" y1="3" x2="12" y2="5.8" stroke="${B}" stroke-width="2"/>`,
    `<circle cx="12" cy="13.6" r="7.4" fill="${P}" stroke="currentColor" stroke-width="1.7"/>`,
    `<path d="M12 13.6V9.4M12 13.6l3.2 2.1" stroke="${T}" stroke-width="2" stroke-linecap="round"/>`,
    `<circle cx="12" cy="13.6" r="1.3" fill="currentColor"/>`,
  ].join(''),

  // Ceramic Cupping Bowl with Rich Amber Coffee & Brass Tasting Spoon
  cuppingSpoon: [
    `<path d="M3.8 12.8h16.4l-1.8 6.2a2.5 2.5 0 0 1-2.4 2H8a2.5 2.5 0 0 1-2.4-2l-1.8-6.2z" fill="${P}" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>`,
    `<ellipse cx="12" cy="12.8" rx="8.1" ry="1.8" fill="${C}" stroke="currentColor" stroke-width="1.45"/>`,
    `<path d="M14.8 10.8l5.8-6.4" stroke="${B}" stroke-width="2.1" stroke-linecap="round"/>`,
    `<ellipse cx="13.6" cy="11.4" rx="2.6" ry="1.4" fill="${B}" stroke="currentColor" stroke-width="1.4"/>`,
  ].join(''),

  // Coffee Lab Brass Hexagonal Sensory Radar Prism
  labCompass: [
    `<polygon points="12,2.8 20,7.4 20,16.6 12,21.2 4,16.6 4,7.4" fill="${P}" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>`,
    `<polygon points="12,6.2 17,9.6 15.6,15.8 8.2,15 7.4,9.2" fill="${B}" opacity="0.88" stroke="${T}" stroke-width="1.55" stroke-linejoin="round"/>`,
    `<line x1="12" y1="3.4" x2="12" y2="20.6" stroke="currentColor" stroke-width="1" opacity="0.35"/>`,
    `<line x1="4.5" y1="7.8" x2="19.5" y2="16.2" stroke="currentColor" stroke-width="1" opacity="0.35"/>`,
    `<circle cx="12" cy="12" r="1.9" fill="${T}" stroke="${W}" stroke-width="0.9"/>`,
  ].join(''),

  // Precision Machined Rotary Dial-In Knob (Dark Forest Face + Brass Rim + Terracotta Needle)
  dialIn: [
    `<circle cx="12" cy="13.2" r="7.4" fill="${P}" stroke="currentColor" stroke-width="1.7"/>`,
    `<circle cx="12" cy="13.2" r="4.8" fill="${S}" opacity="0.28"/>`,
    `<path d="M12 13.2l4.2-4.2" stroke="${T}" stroke-width="2.3" stroke-linecap="round"/>`,
    `<circle cx="12" cy="13.2" r="1.7" fill="${B}" stroke="currentColor" stroke-width="1.2"/>`,
    `<path d="M12 2.4v2M4.8 6l1.3 1.3M19.2 6l-1.3 1.3" stroke="${B}" stroke-width="2" stroke-linecap="round"/>`,
  ].join(''),

  // Magnifying Roaster Lens + Brass Compass Star
  aiPrompt: [
    `<circle cx="10.5" cy="10.5" r="6.5" fill="${G}" stroke="currentColor" stroke-width="1.75"/>`,
    `<line x1="15.4" y1="15.4" x2="20.6" y2="20.6" stroke="${B}" stroke-width="2.5" stroke-linecap="round"/>`,
    `<path d="M10.5 6.8l1 2.7 2.7 1-2.7 1-1 2.7-1-2.7-2.7-1 2.7-1z" fill="${B}" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>`,
  ].join(''),

  copy: [
    `<path d="M15 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3" fill="${P}" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>`,
    `<rect x="9" y="8" width="11" height="12" rx="2" fill="${P}" stroke="currentColor" stroke-width="1.75"/>`,
    `<line x1="12" y1="12.5" x2="17" y2="12.5" stroke="${B}" stroke-width="1.7" stroke-linecap="round"/>`,
    `<line x1="12" y1="16" x2="15.8" y2="16" stroke="${T}" stroke-width="1.7" stroke-linecap="round"/>`,
  ].join(''),

  paste: [
    `<rect x="5" y="5" width="14" height="16" rx="2" fill="${P}" stroke="currentColor" stroke-width="1.75"/>`,
    `<rect x="9" y="3" width="6" height="4" rx="1" fill="${B}" stroke="currentColor" stroke-width="1.6"/>`,
    `<path d="M8.5 11.8h7M8.5 15.8h5" stroke="${T}" stroke-width="1.9" stroke-linecap="round"/>`,
  ].join(''),

  uploadSave: [
    `<path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
    `<path d="M12 15V4.5M8 8.5l4-4 4 4" fill="none" stroke="${B}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>`,
  ].join(''),

  downloadSave: [
    `<path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
    `<path d="M12 4.5V15M8 11l4 4 4-4" fill="none" stroke="${S}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>`,
  ].join(''),

  play: [
    `<path d="M7.5 5.5l11 6.5-11 6.5V5.5z" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>`,
  ].join(''),

  pause: [
    `<rect x="6.5" y="5.5" width="4" height="13" rx="1" fill="currentColor" stroke="currentColor" stroke-width="1.4"/>`,
    `<rect x="13.5" y="5.5" width="4" height="13" rx="1" fill="currentColor" stroke="currentColor" stroke-width="1.4"/>`,
  ].join(''),

  reset: [
    `<path d="M4.5 12a7.5 7.5 0 1 1 2.2 5.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
    `<path d="M4.5 6.5V12H10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  ].join(''),

  nextStep: [
    `<path d="M5.5 6l8.5 6-8.5 6V6z" fill="currentColor" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>`,
    `<line x1="18" y1="6" x2="18" y2="18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>`,
  ].join(''),

  check: [
    `<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
  ].join(''),

  close: [
    `<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
  ].join(''),

  chevronRight: [
    `<path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  ].join(''),

  chevronDown: [
    `<path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  ].join(''),

  search: [
    `<circle cx="10.5" cy="10.5" r="6.3" fill="${G}" opacity="0.45" stroke="currentColor" stroke-width="1.9"/>`,
    `<line x1="15.4" y1="15.4" x2="20" y2="20" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
  ].join(''),

  edit: [
    `<path d="M4.5 19.5l3.5-.8L18.5 8.2a2 2 0 0 0-2.8-2.8L5.3 15.9l-.8 3.6z" fill="${B}" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>`,
    `<path d="M13.5 7.5l3 3" stroke="${P}" stroke-width="1.5"/>`,
  ].join(''),

  trash: [
    `<path d="M4.5 7h15M9 7V4.5h6V7" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<path d="M6.5 7l1 12.5a1.5 1.5 0 0 0 1.5 1.5h6a1.5 1.5 0 0 0 1.5-1.5L17.5 7" fill="${T}" opacity="0.22" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>`,
  ].join(''),

  soundOn: [
    `<path d="M4 9.5h4l5-4v13l-5-4H4v-5z" fill="${P}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>`,
    `<path d="M16.5 9.5a3.5 3.5 0 0 1 0 5M19 7a7 7 0 0 1 0 10" fill="none" stroke="${B}" stroke-width="1.95" stroke-linecap="round"/>`,
  ].join(''),

  soundOff: [
    `<path d="M4 9.5h4l5-4v13l-5-4H4v-5z" fill="${P}" opacity="0.5" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>`,
    `<path d="M16 9.5l5 5M21 9.5l-5 5" stroke="${T}" stroke-width="2" stroke-linecap="round"/>`,
  ].join(''),

  voice: [
    `<rect x="9" y="4" width="6" height="10" rx="3" fill="${B}" stroke="currentColor" stroke-width="1.75"/>`,
    `<path d="M6 11a6 6 0 0 0 12 0M12 17v3.5M9 20.5h6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>`,
  ].join(''),

  scale: [
    `<rect x="3.5" y="10" width="17" height="10" rx="2.5" fill="${P}" stroke="currentColor" stroke-width="1.75"/>`,
    `<line x1="6" y1="6.8" x2="18" y2="6.8" stroke="${B}" stroke-width="2.2" stroke-linecap="round"/>`,
    `<line x1="12" y1="6.8" x2="12" y2="10" stroke="currentColor" stroke-width="1.8"/>`,
    `<rect x="7" y="13" width="10" height="4" rx="1" fill="#183628" stroke="currentColor" stroke-width="1.3"/>`,
    `<line x1="9" y1="15" x2="14.5" y2="15" stroke="${B}" stroke-width="1.5" stroke-linecap="round"/>`,
  ].join(''),

  thermometer: [
    `<path d="M10 5a2 2 0 0 1 4 0v9.2a3.8 3.8 0 1 1-4 0V5z" fill="${P}" stroke="currentColor" stroke-width="1.75"/>`,
    `<circle cx="12" cy="17.5" r="2.1" fill="${T}"/>`,
    `<line x1="12" y1="9.5" x2="12" y2="16.2" stroke="${T}" stroke-width="2.1" stroke-linecap="round"/>`,
  ].join(''),

  grinder: [
    `<path d="M6.5 6h11l-1.5 5h-8L6.5 6z" fill="${B}" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>`,
    `<rect x="8" y="11" width="8" height="9.5" rx="1.5" fill="${P}" stroke="currentColor" stroke-width="1.75"/>`,
    `<path d="M12 6V3.5h5.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<circle cx="12" cy="15.5" r="1.6" fill="${T}"/>`,
  ].join(''),

  droplet: [
    `<path d="M12 3.5C12 3.5 6 10.2 6 14.5a6 6 0 0 0 12 0C18 10.2 12 3.5 12 3.5z" fill="${G}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>`,
    `<path d="M9.6 14.6a2.4 2.4 0 0 0 2.4 2.4" fill="none" stroke="${W}" stroke-width="1.8" stroke-linecap="round"/>`,
  ].join(''),

  starFilled: [
    `<path d="M12 3.5l2.6 5.3 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8L12 3.5z" fill="${B}" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>`,
  ].join(''),

  starHalf: [
    `<path d="M12 3.5l2.6 5.3 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8L12 3.5z" fill="${P}" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>`,
    `<path d="M12 3.5v13.3l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8L12 3.5z" fill="${B}" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>`,
  ].join(''),

  starEmpty: [
    `<path d="M12 3.5l2.6 5.3 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8L12 3.5z" fill="${P}" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>`,
  ].join(''),

  flavorWheel: [
    `<circle cx="12" cy="12" r="8.5" fill="${P}" stroke="currentColor" stroke-width="1.75"/>`,
    `<path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5H12V3.5z" fill="${T}" opacity="0.68"/>`,
    `<path d="M20.5 12a8.5 8.5 0 0 1-8.5 8.5V12h8.5z" fill="${B}" opacity="0.72"/>`,
    `<path d="M12 20.5A8.5 8.5 0 0 1 3.5 12H12v8.5z" fill="${S}" opacity="0.68"/>`,
    `<circle cx="12" cy="12" r="3.2" fill="${P}" stroke="currentColor" stroke-width="1.6"/>`,
  ].join(''),

  labLens: [
    `<path d="M9.5 4h5M10.5 4v5.5L5.8 18a1.8 1.8 0 0 0 1.6 2.6h9.2a1.8 1.8 0 0 0 1.6-2.6l-4.7-8.5V4" fill="${G}" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>`,
    `<path d="M7.6 15.2h8.8l1.4 2.7a1.5 1.5 0 0 1-1.3 2.2H7.5a1.5 1.5 0 0 1-1.3-2.2l1.4-2.7z" fill="${C}"/>`,
  ].join(''),

  starterLens: [
    `<circle cx="12" cy="12" r="8" fill="${S}" opacity="0.28" stroke="currentColor" stroke-width="1.75"/>`,
    `<path d="M12 8v4l3 2" fill="none" stroke="${T}" stroke-width="2" stroke-linecap="round"/>`,
    `<circle cx="12" cy="12" r="1.4" fill="currentColor"/>`,
  ].join(''),

  cameraReset: [
    `<ellipse cx="12" cy="13" rx="8.5" ry="4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="32 10"/>`,
    `<path d="M17.5 10.5l2.5 2.2-2.6 2.1" fill="none" stroke="${B}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<circle cx="12" cy="10" r="2.6" fill="${P}" stroke="currentColor" stroke-width="1.7"/>`,
  ].join(''),

  warning: [
    `<path d="M12 3.8l8.5 15.2a1.2 1.2 0 0 1-1 1.8H4.5a1.2 1.2 0 0 1-1-1.8L12 3.8z" fill="${B}" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>`,
    `<line x1="12" y1="10" x2="12" y2="14.2" stroke="#183628" stroke-width="2.2" stroke-linecap="round"/>`,
    `<circle cx="12" cy="17.2" r="1.15" fill="#183628"/>`,
  ].join(''),

  info: [
    `<circle cx="12" cy="12" r="8.5" fill="${B}" opacity="0.28" stroke="currentColor" stroke-width="1.75"/>`,
    `<line x1="12" y1="11" x2="12" y2="16" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>`,
    `<circle cx="12" cy="7.8" r="1.2" fill="${T}"/>`,
  ].join(''),

  arrowUp: [
    `<path d="M12 19V5M6.5 10.5L12 5l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  ].join(''),

  arrowDown: [
    `<path d="M12 5v14M6.5 13.5L12 19l5.5-5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  ].join(''),

  cameraScan: [
    `<rect x="3" y="6.5" width="18" height="13" rx="2.8" fill="${P}" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>`,
    `<path d="M8.5 6.5l1.4-2.2h4.2l1.4 2.2" fill="${B}" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`,
    `<circle cx="12" cy="13" r="4" fill="${G}" stroke="currentColor" stroke-width="1.7"/>`,
    `<circle cx="12" cy="13" r="1.7" fill="${T}"/>`,
    `<circle cx="17.2" cy="9.6" r="1" fill="${B}"/>`,
  ].join(''),

  freezerSnow: [
    `<rect x="6.5" y="4" width="11" height="16.5" rx="3" fill="${G}" stroke="currentColor" stroke-width="1.7"/>`,
    `<rect x="8.5" y="2.8" width="7" height="2.6" rx="1" fill="${B}" stroke="currentColor" stroke-width="1.5"/>`,
    `<path d="M12 8.2v8M8.8 10.2l6.4 4M15.2 10.2l-6.4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`,
    `<circle cx="12" cy="12.2" r="1.5" fill="${W}" stroke="currentColor" stroke-width="1.2"/>`,
  ].join(''),

  rescueDroplet: [
    `<path d="M12 3.2C12 3.2 5.8 10 5.8 14.5a6.2 6.2 0 1 0 12.4 0C18.2 10 12 3.2 12 3.2z" fill="${B}" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>`,
    `<path d="M9.6 15.2l2.4-2.8 2.4 2.8" fill="none" stroke="${T}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<line x1="12" y1="12.6" x2="12" y2="17.6" stroke="${T}" stroke-width="2" stroke-linecap="round"/>`,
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
 * Resolve any raw brew method string (including all 25 canonical IDs & legacy aliases)
 * to one of our bespoke 32x32 custom multi-tone brew method icons.
 */
export function resolveBrewMethodIconId(raw: string): BrewMethodIconId {
  const key = raw.trim().toLowerCase();
  if (key in BREW_METHOD_ICONS) {
    return key as BrewMethodIconId;
  }
  if (key.includes('orea')) return 'orea_v4';
  if (key.includes('origami')) return 'origami';
  if (key.includes('april')) return 'april';
  if (key.includes('stagg')) return 'fellow_stagg_x';
  if (key.includes('deep') || key.includes('cafec')) return 'cafec_deep_27';
  if (key.includes('b75') || key.includes('timemore')) return 'timemore_b75';
  if (key.includes('pulsar') || key.includes('nextlevel')) return 'nextlevel_pulsar';
  if (key.includes('hoop') || key.includes('ceado')) return 'ceado_hoop';
  if (key.includes('aiden')) return 'fellow_aiden';
  if (key.includes('flair')) return 'flair_58';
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

/** Render a 32x32 bespoke multi-tone brew method icon SVG string. */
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

/** Render a 24x24 bespoke multi-tone UI action icon SVG string. */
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
