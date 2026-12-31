/**
 * Universal Cross-Grinder `BTGOLD1:` Gold Recipe Trading Card Share Codec (`v2.2.0` Sprint 15).
 *
 * Encodes a complete dialed-in specialty coffee recipe (bean identity, roast/process/notes,
 * brewer, world-champion architecture, Kalita variant, dose/water/temp/time, canonical optical
 * particle-size target `D50 µm`, source grinder label, and optional per-pulse pour schedule)
 * into a compact URL-safe `BTGOLD1:<base64url>` code with embedded IEEE 802.3 CRC-32 integrity
 * verification (and 100% wire-key compatibility with `#/cupping` Trading Card PNG footers).
 *
 * When a friend pastes a `BTGOLD1:` code into their own BeanTelligence workspace, `targetGrindUm`
 * (`D50 µm`) automatically translates onto ANY of the 30 calibrated grinders (including physical
 * Fellow Ode Gen 2 third-detents, Timemore S3 tenth-dials, Comandante clicks, xBloom Studio steps,
 * Philips 5500 ceramic steps, and optional scoped DiFluid Omni anchors).
 *
 * Pure TypeScript — zero DOM (`btoa`/`atob`), zero Node `Buffer`, zero UI, zero PixiJS imports.
 */

import type {
  BrewMethodId,
  BrewRecipe,
  CoffeeBag,
  DecodedGoldRecipeShare,
  GoldRecipeSharePayload,
  GoldRecipeSharePulse,
  KalitaVariantId,
  OmniParticleCalibration,
  UserGrinderCalibration,
} from '../contracts';
import {
  findGrinderByNameOrId,
  getGrinderProfile,
  grinderSettingToMicrons,
  invertOmniOpticalD50ToGrinderSetting,
  micronsToGrinderSetting,
  predictOmniOpticalD50Um,
} from '../gear/grinders';
import { isKalitaVariantId } from '../gear/kalitaVariants';
import { isSupportedBrewMethodId } from '../gear/methods';
import {
  bytesToUtf8,
  crc32Hex,
  normalizeMethodId,
  normalizeProcessMethod,
  normalizeRoastLevel,
  normalizeTechniqueId,
  utf8ToBytes,
} from '../storage/schema';

export const BTGOLD1_PREFIX = 'BTGOLD1:';

const B64URL_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const B64URL_LOOKUP: Int16Array = (() => {
  const table = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64URL_CHARS.length; i++) {
    table[B64URL_CHARS.charCodeAt(i)] = i;
  }
  // Accept standard Base64 '+' and '/' seamlessly if pasted through external messengers
  table['+'.charCodeAt(0)] = 62;
  table['/'.charCodeAt(0)] = 63;
  return table;
})();

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function encodePureBase64Url(str: string): string {
  const bytes = utf8ToBytes(str);
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    out +=
      B64URL_CHARS[(n >> 18) & 63]! +
      B64URL_CHARS[(n >> 12) & 63]! +
      B64URL_CHARS[(n >> 6) & 63]! +
      B64URL_CHARS[n & 63]!;
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const n = bytes[i]! << 16;
    out += B64URL_CHARS[(n >> 18) & 63]! + B64URL_CHARS[(n >> 12) & 63]!;
  } else if (rem === 2) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8);
    out +=
      B64URL_CHARS[(n >> 18) & 63]! +
      B64URL_CHARS[(n >> 12) & 63]! +
      B64URL_CHARS[(n >> 6) & 63]!;
  }
  return out;
}

function decodePureBase64Url(b64: string): string | null {
  const clean = b64.replace(/[\s=]+/g, '');
  if (!clean) return null;
  const out: number[] = [];
  let buf = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    const val = code < 128 ? B64URL_LOOKUP[code]! : -1;
    if (val < 0) return null;
    buf = (buf << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >> bits) & 0xff);
    }
  }
  return bytesToUtf8(new Uint8Array(out));
}

type WirePulseTuple =
  | readonly [string, number, number, number]
  | readonly [string, number, number, number, number];

interface BtGold1WireBody {
  v: 1;
  n: string;
  r: string;
  o?: string;
  rl?: string;
  /** Process method (`p` aligns with UI PNG card codec; `pr` also accepted on decode). */
  p?: string;
  pr?: string;
  dc?: 1;
  nt?: string[];
  m: string;
  /** Technique ID (`t` aligns with UI PNG card codec; `tq` also accepted on decode). */
  t?: string;
  tq?: string;
  kv?: string;
  d: number;
  w: number;
  tf: number;
  /** Total brew duration in seconds (`s` aligns with UI PNG card codec; `ts` also accepted). */
  s: number;
  ts?: number;
  /** Canonical optical particle-size target `D50 µm` (`um` aligns with UI PNG card codec; `u` also accepted). */
  um: number;
  u?: number;
  gi?: string;
  gn?: string;
  gs?: string;
  /** Optional per-pulse pour schedule tuples (`[label, pourWaterG, startTimeS, durationS, tempC?]`). */
  pl?: WirePulseTuple[];
  /** Embedded IEEE 802.3 CRC-32 hex digest over canonical `BtGold1WireBody` without `c`. */
  c?: string;
}

/**
 * Assemble a `GoldRecipeSharePayload` directly from an active `CoffeeBag` and `BrewRecipe`.
 */
export function buildGoldRecipeSharePayloadFromRecipe(
  bag: CoffeeBag | null,
  recipe: BrewRecipe,
  options: {
    readonly sourceGrinderName?: string;
    readonly targetGrindUm?: number;
    readonly kalitaVariant?: KalitaVariantId;
  } = {},
): GoldRecipeSharePayload {
  const notes = (bag?.bagNotes ?? [])
    .map((n) => n.trim())
    .filter(Boolean)
    .slice(0, 6);
  const pulses: GoldRecipeSharePulse[] = recipe.steps
    .filter((s) => s.pourWaterG > 0 || s.kind === 'steep' || s.kind === 'bloom')
    .map((s) => {
      const customTempC = (s as { readonly tempC?: number }).tempC;
      return {
        label: s.label,
        pourWaterG: round1(s.pourWaterG),
        startTimeS: Math.round(s.startTimeS),
        durationS: Math.max(1, Math.round(s.endTimeS - s.startTimeS)),
        ...(customTempC !== undefined && Number.isFinite(customTempC)
          ? { tempC: round1(customTempC) }
          : {}),
      };
    });

  const canonicalD50Um = Math.round(
    clamp(
      options.targetGrindUm ?? recipe.predictedOpticalD50Um ?? recipe.grindUm,
      75,
      1600,
    ),
  );

  return {
    coffeeName: bag?.name?.trim() || 'Dialed-In Specialty Lot',
    roaster: bag?.roaster?.trim() || 'Specialty Roaster',
    ...(bag?.origin?.trim() ? { origin: bag.origin.trim() } : {}),
    ...(bag?.roastLevel && bag.roastLevel !== 'unknown'
      ? { roastLevel: bag.roastLevel }
      : {}),
    ...(bag?.process && bag.process !== 'unknown'
      ? { process: bag.process }
      : {}),
    ...(bag?.decaf ? { decaf: true } : {}),
    ...(notes.length > 0 ? { notes } : {}),
    methodId: recipe.methodId,
    techniqueId: recipe.techniqueId,
    ...(options.kalitaVariant ? { kalitaVariant: options.kalitaVariant } : {}),
    doseG: round1(recipe.doseG),
    waterG: round1(recipe.waterG),
    tempF: round1(recipe.tempF),
    totalTimeS: Math.round(recipe.totalTimeS),
    targetGrindUm: canonicalD50Um,
    sourceGrinderId: recipe.grinderId,
    sourceGrinderName:
      options.sourceGrinderName?.trim() || recipe.grinderName,
    sourceSettingLabel: recipe.grinderSettingLabel,
    ...(pulses.length > 0 ? { pulses } : {}),
  };
}

/**
 * Encode a `GoldRecipeSharePayload` into a compact, CRC-verified `BTGOLD1:<base64url>` code
 * containing only URL-safe `[A-Za-z0-9_-]` payload characters.
 */
export function encodeGoldRecipeShareCode(
  payload: GoldRecipeSharePayload,
): string {
  const safeMethodId: BrewMethodId = isSupportedBrewMethodId(payload.methodId)
    ? payload.methodId
    : 'v60';
  const safeDoseG = round1(
    clamp(Number.isFinite(payload.doseG) ? payload.doseG : 18, 4, 150),
  );
  const safeWaterG = round1(
    clamp(Number.isFinite(payload.waterG) ? payload.waterG : 288, 12, 2500),
  );
  const safeTempF = round1(
    clamp(Number.isFinite(payload.tempF) ? payload.tempF : 200, 35, 212),
  );
  const safeTimeS = Math.round(
    clamp(
      Number.isFinite(payload.totalTimeS) ? payload.totalTimeS : 180,
      5,
      86400,
    ),
  );
  const safeTargetUm = Math.round(
    clamp(
      Number.isFinite(payload.targetGrindUm) ? payload.targetGrindUm : 650,
      75,
      1600,
    ),
  );

  const cleanNotes = (payload.notes ?? [])
    .map((s) => String(s).trim())
    .filter(Boolean)
    .slice(0, 8);

  const wirePulses: WirePulseTuple[] | undefined =
    payload.pulses && payload.pulses.length > 0
      ? payload.pulses.slice(0, 16).map((p) => {
          const lbl = String(p.label ?? 'Pour').trim().slice(0, 48) || 'Pour';
          const wg = round1(
            clamp(Number.isFinite(p.pourWaterG) ? p.pourWaterG : 0, 0, 2500),
          );
          const st = Math.round(
            clamp(Number.isFinite(p.startTimeS) ? p.startTimeS : 0, 0, 86400),
          );
          const dur = Math.round(
            clamp(Number.isFinite(p.durationS) ? p.durationS : 15, 0, 86400),
          );
          if (p.tempC !== undefined && Number.isFinite(p.tempC)) {
            return [lbl, wg, st, dur, round1(clamp(p.tempC, 4, 100))] as const;
          }
          return [lbl, wg, st, dur] as const;
        })
      : undefined;

  const bodyWithoutCrc: BtGold1WireBody = {
    v: 1,
    n: (payload.coffeeName ?? '').trim() || 'Specialty Coffee',
    r: (payload.roaster ?? '').trim() || 'Specialty Roaster',
    ...(payload.origin?.trim() ? { o: payload.origin.trim() } : {}),
    ...(payload.roastLevel && payload.roastLevel !== 'unknown'
      ? { rl: payload.roastLevel }
      : {}),
    ...(payload.process && payload.process !== 'unknown'
      ? { p: payload.process }
      : {}),
    ...(payload.decaf ? { dc: 1 } : {}),
    ...(cleanNotes.length > 0 ? { nt: cleanNotes } : {}),
    m: safeMethodId,
    ...(payload.techniqueId ? { t: payload.techniqueId } : {}),
    ...(payload.kalitaVariant && isKalitaVariantId(payload.kalitaVariant)
      ? { kv: payload.kalitaVariant }
      : {}),
    d: safeDoseG,
    w: safeWaterG,
    tf: safeTempF,
    s: safeTimeS,
    um: safeTargetUm,
    ...(payload.sourceGrinderId?.trim()
      ? { gi: payload.sourceGrinderId.trim() }
      : {}),
    ...(payload.sourceGrinderName?.trim()
      ? { gn: payload.sourceGrinderName.trim() }
      : {}),
    ...(payload.sourceSettingLabel?.trim()
      ? { gs: payload.sourceSettingLabel.trim() }
      : {}),
    ...(wirePulses ? { pl: wirePulses } : {}),
  };

  const crc = crc32Hex(JSON.stringify(bodyWithoutCrc));
  const fullJson = JSON.stringify({ ...bodyWithoutCrc, c: crc });
  return `${BTGOLD1_PREFIX}${encodePureBase64Url(fullJson)}`;
}

function invalidShareResult(error: string): DecodedGoldRecipeShare {
  return {
    valid: false,
    error,
    codeVersion: 'BTGOLD1',
    payload: null,
    targetGrinderId: null,
    targetGrinderName: null,
    translatedSettingLabel: null,
    translatedSettingNumber: null,
    translatedMicrons: null,
    clampedToGrinderRange: false,
    translationNote: error,
  };
}

/**
 * Decode & CRC-verify a `BTGOLD1:` share code (supporting both `BTGOLD1:<base64url>` and
 * `BTGOLD1:<crc>.<base64url>`) and automatically translate its canonical `targetGrindUm` (`D50 µm`)
 * onto `targetGrinderId` across all 30 calibrated grinders. Never throws on malformed input.
 */
export function decodeGoldRecipeShareCode(
  rawCode: string,
  targetGrinderId?: string | null,
  calibration?: UserGrinderCalibration,
  omniCalibration?: OmniParticleCalibration | null,
): DecodedGoldRecipeShare {
  if (typeof rawCode !== 'string') {
    return invalidShareResult('Empty or non-string recipe share code.');
  }

  let trimmed = rawCode.trim().replace(/^`+|`+$/g, '').trim();
  const prefixIdx = trimmed.indexOf(BTGOLD1_PREFIX);
  if (prefixIdx > 0) {
    const tail = trimmed.slice(prefixIdx);
    const tokenMatch = tail.match(
      /^BTGOLD1:(?:[0-9a-fA-F]+\.)?[A-Za-z0-9\-_+/=]+/,
    );
    if (tokenMatch) {
      trimmed = tokenMatch[0];
    }
  }

  if (!trimmed.startsWith(BTGOLD1_PREFIX)) {
    return invalidShareResult(
      'Recipe code must start with BTGOLD1: check that the full share code was copied.',
    );
  }

  const body = trimmed.slice(BTGOLD1_PREFIX.length).trim();
  if (!body) {
    return invalidShareResult('Empty BTGOLD1 recipe payload.');
  }

  let externalCrc: string | null = null;
  let b64Payload = body;
  const dotIdx = body.indexOf('.');
  if (dotIdx > 0) {
    externalCrc = body.slice(0, dotIdx).trim().toLowerCase();
    b64Payload = body.slice(dotIdx + 1).trim();
  }

  const json = decodePureBase64Url(b64Payload);
  if (!json) {
    return invalidShareResult(
      'Corrupted Base64URL characters inside BTGOLD1 recipe code.',
    );
  }

  if (externalCrc !== null) {
    const actualExternalCrc = crc32Hex(json).toLowerCase();
    if (actualExternalCrc !== externalCrc) {
      return invalidShareResult(
        'BTGOLD1 checksum mismatch: one or more characters in the share code were altered or cut off.',
      );
    }
  }

  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(json);
  } catch {
    return invalidShareResult(
      'Corrupted or truncated BTGOLD1 recipe payload (checksum/JSON verification failed).',
    );
  }

  if (
    typeof parsedUnknown !== 'object' ||
    parsedUnknown === null ||
    Array.isArray(parsedUnknown)
  ) {
    return invalidShareResult('Invalid BTGOLD1 recipe envelope object.');
  }

  const rawRecord = parsedUnknown as Record<string, unknown>;
  if (typeof rawRecord.c === 'string') {
    const expectedEmbeddedCrc = rawRecord.c.trim().toLowerCase();
    const copyWithoutC: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(rawRecord)) {
      if (k !== 'c') copyWithoutC[k] = val;
    }
    const actualEmbeddedCrc = crc32Hex(JSON.stringify(copyWithoutC)).toLowerCase();
    if (actualEmbeddedCrc !== expectedEmbeddedCrc) {
      return invalidShareResult(
        'BTGOLD1 checksum mismatch: one or more characters in the share code were altered or cut off.',
      );
    }
  }

  const env = rawRecord as Partial<BtGold1WireBody>;
  const resolvedTimeS =
    typeof env.s === 'number' && Number.isFinite(env.s)
      ? env.s
      : typeof env.ts === 'number' && Number.isFinite(env.ts)
        ? env.ts
        : Number.NaN;
  const resolvedUm =
    typeof env.um === 'number' && Number.isFinite(env.um)
      ? env.um
      : typeof env.u === 'number' && Number.isFinite(env.u)
        ? env.u
        : Number.NaN;

  if (
    typeof env.n !== 'string' ||
    typeof env.r !== 'string' ||
    typeof env.m !== 'string' ||
    typeof env.d !== 'number' ||
    !Number.isFinite(env.d) ||
    typeof env.w !== 'number' ||
    !Number.isFinite(env.w) ||
    typeof env.tf !== 'number' ||
    !Number.isFinite(env.tf) ||
    !Number.isFinite(resolvedTimeS) ||
    !Number.isFinite(resolvedUm)
  ) {
    return invalidShareResult(
      'Incomplete BTGOLD1 payload: missing required coffee, brewer, mass, temperature, or D50 micron fields.',
    );
  }

  const normMethod = isSupportedBrewMethodId(env.m)
    ? env.m
    : normalizeMethodId(env.m);
  const methodId: BrewMethodId = isSupportedBrewMethodId(normMethod)
    ? normMethod
    : 'v60';

  const rawTechnique =
    typeof env.t === 'string'
      ? env.t
      : typeof env.tq === 'string'
        ? env.tq
        : '';
  const techniqueId = rawTechnique
    ? normalizeTechniqueId(rawTechnique)
    : 'standard';

  const kalitaVariant =
    typeof env.kv === 'string' && isKalitaVariantId(env.kv)
      ? env.kv
      : undefined;
  const roastLevel =
    typeof env.rl === 'string' ? normalizeRoastLevel(env.rl) : undefined;
  const rawProcString =
    typeof env.p === 'string'
      ? env.p
      : typeof env.pr === 'string'
        ? env.pr
        : undefined;
  const process = rawProcString
    ? normalizeProcessMethod(rawProcString)
    : undefined;

  const notes = Array.isArray(env.nt)
    ? env.nt
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim())
    : undefined;

  const rawPulsesSource = Array.isArray(env.pl)
    ? env.pl
    : Array.isArray(rawRecord.p)
      ? (rawRecord.p as unknown[])
      : undefined;

  const pulses: GoldRecipeSharePulse[] | undefined = rawPulsesSource
    ? rawPulsesSource
        .filter(
          (row): row is WirePulseTuple =>
            Array.isArray(row) &&
            row.length >= 4 &&
            typeof row[0] === 'string' &&
            typeof row[1] === 'number' &&
            Number.isFinite(row[1]) &&
            typeof row[2] === 'number' &&
            Number.isFinite(row[2]) &&
            typeof row[3] === 'number' &&
            Number.isFinite(row[3]),
        )
        .map((row) => ({
          label: row[0],
          pourWaterG: round1(clamp(row[1], 0, 2500)),
          startTimeS: Math.round(clamp(row[2], 0, 86400)),
          durationS: Math.round(clamp(row[3], 0, 86400)),
          ...(typeof row[4] === 'number' && Number.isFinite(row[4])
            ? { tempC: round1(clamp(row[4], 4, 100)) }
            : {}),
        }))
    : undefined;

  const targetGrindUm = Math.round(clamp(resolvedUm, 75, 1600));
  const payload: GoldRecipeSharePayload = {
    coffeeName: env.n.trim() || 'Specialty Coffee',
    roaster: env.r.trim() || 'Specialty Roaster',
    ...(typeof env.o === 'string' && env.o.trim()
      ? { origin: env.o.trim() }
      : {}),
    ...(roastLevel && roastLevel !== 'unknown' ? { roastLevel } : {}),
    ...(process && process !== 'unknown' ? { process } : {}),
    ...(env.dc === 1 ? { decaf: true } : {}),
    ...(notes && notes.length > 0 ? { notes } : {}),
    methodId,
    techniqueId,
    ...(kalitaVariant ? { kalitaVariant } : {}),
    doseG: round1(clamp(env.d, 4, 150)),
    waterG: round1(clamp(env.w, 12, 2500)),
    tempF: round1(clamp(env.tf, 35, 212)),
    totalTimeS: Math.round(clamp(resolvedTimeS, 5, 86400)),
    targetGrindUm,
    ...(typeof env.gi === 'string' && env.gi.trim()
      ? { sourceGrinderId: env.gi.trim() }
      : {}),
    ...(typeof env.gn === 'string' && env.gn.trim()
      ? { sourceGrinderName: env.gn.trim() }
      : {}),
    ...(typeof env.gs === 'string' && env.gs.trim()
      ? { sourceSettingLabel: env.gs.trim() }
      : {}),
    ...(pulses && pulses.length > 0 ? { pulses } : {}),
  };

  const requestedGrinderQuery =
    (targetGrinderId ?? '').trim() || (payload.sourceGrinderId ?? '').trim();
  if (!requestedGrinderQuery) {
    return {
      valid: true,
      codeVersion: 'BTGOLD1',
      payload,
      targetGrinderId: null,
      targetGrinderName: null,
      translatedSettingLabel: null,
      translatedSettingNumber: null,
      translatedMicrons: null,
      clampedToGrinderRange: false,
      translationNote: `Verified Gold recipe targeting ${targetGrindUm} µm D50. Select any grinder to translate into exact clicks or dial numbers.`,
    };
  }

  const grinder =
    findGrinderByNameOrId(requestedGrinderQuery) ??
    getGrinderProfile(requestedGrinderQuery);

  const omniMapped = omniCalibration
    ? invertOmniOpticalD50ToGrinderSetting(
        grinder.id,
        targetGrindUm,
        omniCalibration,
      )
    : undefined;

  const mapped =
    omniMapped ??
    micronsToGrinderSetting(grinder.id, targetGrindUm, calibration);

  const translatedMicrons = omniMapped
    ? (predictOmniOpticalD50Um(grinder.id, mapped.setting, omniCalibration!) ??
      grinderSettingToMicrons(grinder.id, mapped.setting, calibration))
    : grinderSettingToMicrons(grinder.id, mapped.setting, calibration);

  const sourceSummary = payload.sourceGrinderName
    ? payload.sourceSettingLabel
      ? ` from ${payload.sourceGrinderName} (${payload.sourceSettingLabel})`
      : ` from ${payload.sourceGrinderName}`
    : '';

  const translationNote = mapped.clamped
    ? `Target ${targetGrindUm} µm D50${sourceSummary} sits outside ${grinder.name}'s burr range, clamped safely to ${mapped.label} (~${translatedMicrons} µm).`
    : `Translated ${targetGrindUm} µm D50${sourceSummary} onto ${grinder.name}: ${mapped.label} (~${translatedMicrons} µm).`;

  return {
    valid: true,
    codeVersion: 'BTGOLD1',
    payload,
    targetGrinderId: grinder.id,
    targetGrinderName: grinder.name,
    translatedSettingLabel: mapped.label,
    translatedSettingNumber: mapped.setting,
    translatedMicrons,
    clampedToGrinderRange: mapped.clamped,
    translationNote,
  };
}

export const decodeAndTranslateGoldRecipeShareCode = decodeGoldRecipeShareCode;
