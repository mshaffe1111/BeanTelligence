/**
 * BeanTelligence — 100% Custom Symmetrical Dual-Ring SVG Flavor Wheel
 * Zero external charting libraries, zero uneven popped-out wedges at 0 notes!
 *
 * 9 SCA-grounded flavor families with 45 outer tasting notes rendered in bright
 * Botanical Daylight Craft wedges WITH crisp, right-side-up radial outer labels
 * so no outer wedge is ever a blank empty block (BT-030).
 */

import { escapeHtml } from '../utils/formatters.ts';

export interface FlavorFamily {
  readonly id: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly fill: string;
  readonly tint: string;
  readonly textOnFill: string;
  readonly notes: readonly string[];
}

export const FLAVOR_FAMILIES: readonly FlavorFamily[] = [
  {
    id: 'fruity',
    label: 'Fruity',
    shortLabel: 'Fruity',
    fill: '#D94B22',
    tint: '#FCECE6',
    textOnFill: '#FFFFFF',
    notes: ['Berry', 'Stone Fruit', 'Citrus', 'Tropical', 'Dried Fruit'],
  },
  {
    id: 'floral',
    label: 'Floral',
    shortLabel: 'Floral',
    fill: '#C4255C',
    tint: '#FCE9F0',
    textOnFill: '#FFFFFF',
    notes: ['Jasmine', 'Rose', 'Honeysuckle', 'Orange Blossom', 'Chamomile'],
  },
  {
    id: 'sweet',
    label: 'Sweet',
    shortLabel: 'Sweet',
    fill: '#C98304',
    tint: '#FCF4DE',
    textOnFill: '#FFFFFF',
    notes: ['Caramel', 'Honey', 'Brown Sugar', 'Maple Syrup', 'Vanilla'],
  },
  {
    id: 'nutty',
    label: 'Nutty & Cocoa',
    shortLabel: 'Cocoa',
    fill: '#8E5A3C',
    tint: '#F3EAE4',
    textOnFill: '#FFFFFF',
    notes: ['Dark Chocolate', 'Milk Chocolate', 'Toasted Almond', 'Hazelnut', 'Praline'],
  },
  {
    id: 'spices',
    label: 'Spices',
    shortLabel: 'Spices',
    fill: '#BD5824',
    tint: '#FAEEE6',
    textOnFill: '#FFFFFF',
    notes: ['Cinnamon', 'Cardamom', 'Clove', 'Baking Spice', 'Nutmeg'],
  },
  {
    id: 'roasted',
    label: 'Roasted',
    shortLabel: 'Roast',
    fill: '#2E5266',
    tint: '#E7EFF2',
    textOnFill: '#FFFFFF',
    notes: ['Cacao Nib', 'Malt', 'Toasted Grain', 'Smoky', 'Roasty'],
  },
  {
    id: 'green',
    label: 'Tea & Herbal',
    shortLabel: 'Herbal',
    fill: '#0B7268',
    tint: '#E2F3F0',
    textOnFill: '#FFFFFF',
    notes: ['Black Tea', 'Green Tea', 'Herbal', 'Cedar', 'Mint'],
  },
  {
    id: 'tart',
    label: 'Bright & Winey',
    shortLabel: 'Bright',
    fill: '#1668B2',
    tint: '#E6F1FA',
    textOnFill: '#FFFFFF',
    notes: ['Winey', 'Juicy Acid', 'Apple Cider', 'Blackcurrant', 'Tangy'],
  },
  {
    id: 'crisp',
    label: 'Orchard & Clean',
    shortLabel: 'Clean',
    fill: '#2E8B7A',
    tint: '#E5F5F1',
    textOnFill: '#FFFFFF',
    notes: ['Honeycrisp', 'Pear', 'Pie Crust', 'Crisp', 'Silky Clean'],
  },
] as const;

const SHORT_WHEEL_LABELS: Record<string, string> = {
  'Stone Fruit': 'Stone',
  'Dried Fruit': 'Dried',
  Honeysuckle: 'Honeys.',
  'Orange Blossom': 'Blossom',
  Chamomile: 'Chamom.',
  'Brown Sugar': 'Brn Sug',
  'Maple Syrup': 'Maple',
  'Dark Chocolate': 'Dk Choc',
  'Milk Chocolate': 'Mk Choc',
  'Toasted Almond': 'Almond',
  'Baking Spice': 'Bk Spice',
  'Cacao Nib': 'Cacao',
  'Toasted Grain': 'Grain',
  'Black Tea': 'Blk Tea',
  'Green Tea': 'Grn Tea',
  'Juicy Acid': 'Juicy',
  'Apple Cider': 'Cider',
  Blackcurrant: 'Currant',
  Honeycrisp: 'Apple',
  'Pie Crust': 'Crust',
  'Silky Clean': 'Silky',
};

export interface FlavorWheelController {
  readonly element: HTMLElement;
  setSelected(notes: readonly string[]): void;
  getSelected(): string[];
  dispose(): void;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number): [number, number] {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function describeAnnularSector(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startDeg: number,
  endDeg: number,
): string {
  const [ox1, oy1] = polarToCartesian(cx, cy, rOuter, startDeg);
  const [ox2, oy2] = polarToCartesian(cx, cy, rOuter, endDeg);
  const [ix2, iy2] = polarToCartesian(cx, cy, rInner, endDeg);
  const [ix1, iy1] = polarToCartesian(cx, cy, rInner, startDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;

  return [
    `M ${ox1.toFixed(2)} ${oy1.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${ox2.toFixed(2)} ${oy2.toFixed(2)}`,
    `L ${ix2.toFixed(2)} ${iy2.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${ix1.toFixed(2)} ${iy1.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function createFlavorWheel(options: {
  initialSelected?: readonly string[];
  onChange: (selected: string[]) => void;
}): FlavorWheelController {
  const root = document.createElement('div');
  root.className = 'bt-wheel-wrap';

  let selected = new Set<string>(
    (options.initialSelected ?? []).map((n) => n.trim()).filter(Boolean),
  );
  let activeFamilyId: string = FLAVOR_FAMILIES[0].id;

  const svgHost = document.createElement('div');
  svgHost.className = 'bt-wheel-ceramic-plate';

  const familyDeck = document.createElement('div');
  familyDeck.className = 'bt-stack bt-stack--sm';
  familyDeck.style.width = '100%';

  const selectedTray = document.createElement('div');
  selectedTray.className = 'bt-stack bt-stack--sm';
  selectedTray.style.width = '100%';

  root.append(svgHost, familyDeck, selectedTray);

  const toggleNote = (note: string): void => {
    const clean = note.trim();
    if (!clean) return;
    if (selected.has(clean)) {
      selected.delete(clean);
    } else {
      selected.add(clean);
    }
    render();
    options.onChange([...selected]);
  };

  const renderSvg = (): string => {
    const cx = 200;
    const cy = 200;
    const famCount = FLAVOR_FAMILIES.length;
    const famSweep = 360 / famCount;

    const parts: string[] = [];

    FLAVOR_FAMILIES.forEach((fam, fIdx) => {
      const fStart = fIdx * famSweep;
      const fEnd = fStart + famSweep;
      const fMid = (fStart + fEnd) / 2;
      const isFocused = fam.id === activeFamilyId;

      const innerPath = describeAnnularSector(cx, cy, 40, 120, fStart + 0.5, fEnd - 0.5);
      const [lx, ly] = polarToCartesian(cx, cy, 82, fMid);

      parts.push(
        `<g class="bt-wheel-wedge" data-wheel-family="${escapeHtml(fam.id)}" role="button" tabindex="0" aria-label="Flavor family ${escapeHtml(fam.label)}" aria-pressed="${isFocused ? 'true' : 'false'}">` +
          `<path d="${innerPath}" fill="${fam.fill}" stroke="#FFFFFF" stroke-width="1.8"/>` +
          (isFocused
            ? `<path d="${describeAnnularSector(cx, cy, 35, 39, fStart + 1.5, fEnd - 1.5)}" fill="${fam.fill}"/>`
            : '') +
          `<text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle" fill="${fam.textOnFill}" font-size="12" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(fam.shortLabel)}</text>` +
          `</g>`,
      );

      const noteSweep = famSweep / fam.notes.length;
      fam.notes.forEach((note, nIdx) => {
        const nStart = fStart + nIdx * noteSweep;
        const nEnd = nStart + noteSweep;
        const nMid = (nStart + nEnd) / 2;
        const isPicked = selected.has(note);
        // Uniform circular outer silhouette (188) at 0 notes; picked notes expand slightly to 195!
        const outerR = isPicked ? 195 : 188;
        const outerPath = describeAnnularSector(cx, cy, 122, outerR, nStart + 0.45, nEnd - 0.45);
        const fill = isPicked ? fam.fill : fam.tint;

        const [tx, ty] = polarToCartesian(cx, cy, isPicked ? 158 : 155, nMid);
        // Keep text readable right-side-up on both right (0..180) and left (180..360) hemispheres
        const isLeftHalf = nMid > 180;
        const rot = isLeftHalf ? nMid + 90 : nMid - 90;
        const shortText = SHORT_WHEEL_LABELS[note] ?? note;
        const labelColor = isPicked ? fam.textOnFill : '#1D1612';

        // BT-084: Outer radial slivers stay visual on mobile (sub-note picking happens via >=44px chips below!)
        parts.push(
          `<g class="bt-wheel-wedge bt-wheel-outer-wedge" data-wheel-note="${escapeHtml(note)}" data-wheel-parent="${escapeHtml(fam.id)}" aria-hidden="true">` +
            `<path d="${outerPath}" fill="${fill}" stroke="#FFFFFF" stroke-width="1.5"/>` +
            `<text x="${tx.toFixed(1)}" y="${(ty + 2.8).toFixed(1)}" text-anchor="middle" transform="rotate(${rot.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)})" fill="${labelColor}" font-size="8.2" font-weight="${isPicked ? '700' : '600'}" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(shortText)}</text>` +
            `<title>${escapeHtml(note)}</title>` +
            `</g>`,
        );
      });
    });

    // Clean sunlit center readout hub
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="34" fill="#FFFFFF" stroke="rgba(42,31,24,0.12)" stroke-width="1.2"/>`,
      `<text x="${cx}" y="${cy - 1}" text-anchor="middle" fill="#1D1612" font-size="19" font-weight="600" font-family="Fraunces, Georgia, serif">${selected.size}</text>`,
      `<text x="${cx}" y="${cy + 14}" text-anchor="middle" fill="#554A43" font-size="11.5" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${selected.size === 1 ? 'note' : 'notes'}</text>`,
    );

    return `<svg class="bt-wheel-svg" viewBox="0 0 400 400" role="group" aria-label="Interactive Coffee Flavor Wheel" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;
  };

  const render = (): void => {
    svgHost.innerHTML = renderSvg();

    const activeFamily =
      FLAVOR_FAMILIES.find((f) => f.id === activeFamilyId) ?? FLAVOR_FAMILIES[0];

    familyDeck.innerHTML = `
      <div class="kp-band">
        <div class="bt-row bt-row--between" style="margin-bottom: 8px;">
          <span class="bt-row" style="gap: 8px;">
            <span class="bt-family-swatch" style="background-color:${activeFamily.fill};" aria-hidden="true"></span>
            <strong>${escapeHtml(activeFamily.label)} Notes</strong>
          </span>
          <span class="kp-hint">Tap a family above, pick notes below</span>
        </div>
        <div class="bt-row">
          ${activeFamily.notes
            .map((note) => {
              const picked = selected.has(note);
              return `<button type="button" class="kp-ticket kp-ticket--btn ${picked ? 'kp-ticket--selected' : ''}" data-ticket-note="${escapeHtml(note)}" aria-pressed="${picked ? 'true' : 'false'}">${escapeHtml(note)}</button>`;
            })
            .join('')}
        </div>
      </div>
    `;

    if (selected.size === 0) {
      selectedTray.innerHTML =
        '<p class="kp-hint">No flavor notes selected yet. Tap any labeled wedge on the wheel above.</p>';
    } else {
      selectedTray.innerHTML = `
        <div class="bt-row bt-row--between">
          <span class="kp-label">Selected Tasting Notes (${selected.size})</span>
          <button type="button" class="bt-btn bt-btn--text bt-btn--compact" data-wheel-clear="1">Clear notes</button>
        </div>
        <div class="bt-row">
          ${[...selected]
            .map(
              (note) =>
                `<button type="button" class="kp-ticket kp-ticket--btn kp-ticket--matcha" data-remove-note="${escapeHtml(note)}" aria-label="Remove ${escapeHtml(note)}">${escapeHtml(note)} &times;</button>`,
            )
            .join('')}
        </div>
      `;
    }
  };

  const handleClick = (ev: Event): void => {
    const target = ev.target as Element | null;
    if (!target) return;

    const famEl = target.closest('[data-wheel-family]');
    if (famEl) {
      const fid = famEl.getAttribute('data-wheel-family');
      if (fid) {
        activeFamilyId = fid;
        render();
      }
      return;
    }

    const noteWedge = target.closest('[data-wheel-note]');
    if (noteWedge) {
      const note = noteWedge.getAttribute('data-wheel-note');
      const parent = noteWedge.getAttribute('data-wheel-parent');
      if (parent) activeFamilyId = parent;
      if (note) toggleNote(note);
      return;
    }

    const ticketBtn = target.closest('[data-ticket-note]');
    if (ticketBtn) {
      const note = ticketBtn.getAttribute('data-ticket-note');
      if (note) toggleNote(note);
      return;
    }

    const removeBtn = target.closest('[data-remove-note]');
    if (removeBtn) {
      const note = removeBtn.getAttribute('data-remove-note');
      if (note) toggleNote(note);
      return;
    }

    if (target.closest('[data-wheel-clear]')) {
      selected.clear();
      render();
      options.onChange([]);
    }
  };

  const handleKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const target = ev.target as Element | null;
    if (!target) return;
    const famEl = target.closest('[data-wheel-family]');
    if (famEl) {
      ev.preventDefault();
      const fid = famEl.getAttribute('data-wheel-family');
      handleClick(ev);
      if (fid) {
        svgHost.querySelector<SVGElement>(`[data-wheel-family="${fid}"]`)?.focus();
      }
      return;
    }
    if (target.closest('[data-wheel-note]')) {
      ev.preventDefault();
      handleClick(ev);
    }
  };

  root.addEventListener('click', handleClick);
  root.addEventListener('keydown', handleKeyDown);
  render();

  return {
    element: root,
    setSelected(notes: readonly string[]): void {
      const next = new Set(notes.map((n) => n.trim()).filter(Boolean));
      const same =
        next.size === selected.size && [...next].every((item) => selected.has(item));
      if (same) return;
      selected = next;
      render();
    },
    getSelected(): string[] {
      return [...selected];
    },
    dispose(): void {
      root.removeEventListener('click', handleClick);
      root.removeEventListener('keydown', handleKeyDown);
    },
  };
}
