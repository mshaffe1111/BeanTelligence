/**
 * W3C Web NFC (`window.NDEFReader`) & Universal xBloom Recipe Card / Share-URL Decoder.
 *
 * Decodes:
 *  1. Real Android Chrome Web NFC (`NDEFReader`) reading events across `url`, `absolute-url`,
 *     `text`, `mime` (`application/json`, `application/vnd.xbloom*`, `application/octet-stream`),
 *     `external`, `smart-poster`, and raw binary card payloads + tag `serialNumber` UID extraction.
 *  2. Honest detection of non-NDEF ISO-15693 factory xBloom cards when Chrome fires an empty
 *     NDEF message with a hardware UID, surfacing clear paste-fallback instructions.
 *  3. Physical xBloom ISO-15693 card binary payloads (32B signature + 7B XID + cup/tea byte +
 *     `pourCount << 3` + 8B pour blocks + grindSize/OFF + ratio + CRC-8/MAXIM-DOW) AND raw BLE
 *     `8001`/`8004` recipe blobs.
 *  4. iOS Safari & Desktop paste fallbacks: xBloom Share URLs (`share-h5.xbloom.com/?id=...`),
 *     xBloom cloud `recipeVo` JSON, XBRecipeWriterPlus JSON, BeanTelligence JSON, hex dumps, and XIDs.
 */

import type {
  CoffeeBag,
  ProcessMethod,
  RoastLevel,
  XBloomRecipeCard,
} from "../../core/contracts.ts";
import type { XBloomBoundCardEntry } from "../../core/xbloom/xbloomCardVault.ts";
import { bytesToHex, getNativeXBloomPlugin, hexToBytes } from "./xbloomBle.ts";
import type {
  XBloomAgitation,
  XBloomNativePluginListenerHandle,
  XBloomPourPattern,
  XBloomPourStepInput,
  XBloomRecipeProfile,
  XBloomVessel,
} from "./xbloomBle.ts";

export const XBLOOM_NFC_CUP_TYPE = {
  XPOD: 0x00,
  OTHER: 0x01,
  OMNI: 0x02,
  TEA: 0x03,
} as const;

export const XBLOOM_NFC_GRIND_OFFSET = 40;
export const XBLOOM_NFC_GRINDER_OFF = 41; // 0x29 -> grindSize === 81 -> grinder disabled

/** Verified Partner Roaster 3-letter XID prefixes for instant 100% offline roaster identification (`BT-185`). */
const XBLOOM_ROASTER_PREFIX_MAP: Readonly<Record<string, string>> = {
  VER: "Verve Coffee Roasters",
  ONY: "Onyx Coffee Lab",
  SEY: "SEY Coffee",
  BLK: "Black & White Coffee Roasters",
  BWC: "Black & White Coffee Roasters",
  PRO: "Proud Mary",
  MAN: "Manhattan Coffee Roasters",
  INT: "Intelligentsia",
  EQU: "Equator Coffees",
  MET: "Metric Coffee",
  HRT: "Heart Coffee Roasters",
  GHW: "George Howell",
  LMC: "La Marzocco",
  XBL: "xBloom Originals",
  XBM: "xBloom Originals",
  SAU: "xBloom Partner Pod",
  TEA: "xBloom Tea",
};

export function resolveXBloomRoasterFromXid(xid: string | null | undefined): string | undefined {
  const clean = (xid ?? "").trim().toUpperCase();
  if (clean.length < 3) return undefined;
  return XBLOOM_ROASTER_PREFIX_MAP[clean.slice(0, 3)];
}

const CRC8_MAXIM_DOW_TABLE: readonly number[] = [
  0x00, 0x5e, 0xbc, 0xe2, 0x61, 0x3f, 0xdd, 0x83, 0xc2, 0x9c, 0x7e, 0x20, 0xa3, 0xfd, 0x1f, 0x41,
  0x9d, 0xc3, 0x21, 0x7f, 0xfc, 0xa2, 0x40, 0x1e, 0x5f, 0x01, 0xe3, 0xbd, 0x3e, 0x60, 0x82, 0xdc,
  0x23, 0x7d, 0x9f, 0xc1, 0x42, 0x1c, 0xfe, 0xa0, 0xe1, 0xbf, 0x5d, 0x03, 0x80, 0xde, 0x3c, 0x62,
  0xbe, 0xe0, 0x02, 0x5c, 0xdf, 0x81, 0x63, 0x3d, 0x7c, 0x22, 0xc0, 0x9e, 0x1d, 0x43, 0xa1, 0xff,
  0x46, 0x18, 0xfa, 0xa4, 0x27, 0x79, 0x9b, 0xc5, 0x84, 0xda, 0x38, 0x66, 0xe5, 0xbb, 0x59, 0x07,
  0xdb, 0x85, 0x67, 0x39, 0xba, 0xe4, 0x06, 0x58, 0x19, 0x47, 0xa5, 0xfb, 0x78, 0x26, 0xc4, 0x9a,
  0x65, 0x3b, 0xd9, 0x87, 0x04, 0x5a, 0xb8, 0xe6, 0xa7, 0xf9, 0x1b, 0x45, 0xc6, 0x98, 0x7a, 0x24,
  0xf8, 0xa6, 0x44, 0x1a, 0x99, 0xc7, 0x25, 0x7b, 0x3a, 0x64, 0x86, 0xd8, 0x5b, 0x05, 0xe7, 0xb9,
  0x8c, 0xd2, 0x30, 0x6e, 0xed, 0xb3, 0x51, 0x0f, 0x4e, 0x10, 0xf2, 0xac, 0x2f, 0x71, 0x93, 0xcd,
  0x11, 0x4f, 0xad, 0xf3, 0x70, 0x2e, 0xcc, 0x92, 0xd3, 0x8d, 0x6f, 0x31, 0xb2, 0xec, 0x0e, 0x50,
  0xaf, 0xf1, 0x13, 0x4d, 0xce, 0x90, 0x72, 0x2c, 0x6d, 0x33, 0xd1, 0x8f, 0x0c, 0x52, 0xb0, 0xee,
  0x32, 0x6c, 0x8e, 0xd0, 0x53, 0x0d, 0xef, 0xb1, 0xf0, 0xae, 0x4c, 0x12, 0x91, 0xcf, 0x2d, 0x73,
  0xca, 0x94, 0x76, 0x28, 0xab, 0xf5, 0x17, 0x49, 0x08, 0x56, 0xb4, 0xea, 0x69, 0x37, 0xd5, 0x8b,
  0x57, 0x09, 0xeb, 0xb5, 0x36, 0x68, 0x8a, 0xd4, 0x95, 0xcb, 0x29, 0x77, 0xf4, 0xaa, 0x48, 0x16,
  0xe9, 0xb7, 0x55, 0x0b, 0x88, 0xd6, 0x34, 0x6a, 0x2b, 0x75, 0x97, 0xc9, 0x4a, 0x14, 0xf6, 0xa8,
  0x74, 0x2a, 0xc8, 0x96, 0x15, 0x4b, 0xa9, 0xf7, 0xb6, 0xe8, 0x0a, 0x54, 0xd7, 0x89, 0x6b, 0x35,
];

export type XBloomNfcPayloadFormat =
  | "xbloom-card-binary"
  | "xbloom-ble-blob"
  | "xbloom-share-url"
  | "xbloom-cloud-json"
  | "xbloom-writer-json"
  | "xbloom-generic-json"
  | "xbloom-xid"
  | "xbloom-vault-uid"
  | "iso15693-raw-non-ndef"
  | "unknown";

export type XBloomCardVaultLookup = (query: {
  uid?: string;
  xid?: string;
}) => XBloomBoundCardEntry | null;

export interface XBloomDecodedCardResult {
  readonly ok: boolean;
  readonly format: XBloomNfcPayloadFormat;
  readonly uid: string | null;
  readonly xid: string | null;
  readonly shareId: string | null;
  readonly shareUrl: string | null;
  readonly checksumValid: boolean | null;
  readonly rawHex?: string;
  readonly ndefDebugSummary?: string;
  readonly xbloomProfile: XBloomRecipeProfile | null;
  readonly coffeeBagHint: Partial<CoffeeBag>;
  readonly boundCard?: XBloomBoundCardEntry;
  readonly warnings: readonly string[];
  readonly fallbackHint?: string;
}

export interface WebNfcRecordLike {
  readonly recordType: string;
  readonly mediaType?: string;
  readonly id?: string;
  readonly encoding?: string;
  readonly lang?: string;
  readonly data?: DataView | ArrayBuffer | Uint8Array | null;
  toRecords?: () => readonly WebNfcRecordLike[];
}

export interface WebNfcReadingEventLike {
  readonly serialNumber?: string;
  readonly message: {
    readonly records: readonly WebNfcRecordLike[];
  };
}

export interface WebNfcReaderLike {
  scan(options?: { signal?: AbortSignal }): Promise<void>;
  addEventListener(type: "reading", listener: (ev: WebNfcReadingEventLike) => void): void;
  addEventListener(type: "readingerror", listener: (ev: Event) => void): void;
  removeEventListener(type: "reading", listener: (ev: WebNfcReadingEventLike) => void): void;
  removeEventListener(type: "readingerror", listener: (ev: Event) => void): void;
}

export interface XBloomNfcScanOptions {
  readonly signal?: AbortSignal;
  readonly readerFactory?: () => WebNfcReaderLike;
  readonly vaultLookup?: XBloomCardVaultLookup;
}

export interface XBloomNfcController {
  isSupported(): boolean;
  setVaultLookup(lookup: XBloomCardVaultLookup | null): void;
  scanCard(options?: {
    signal?: AbortSignal;
    vaultLookup?: XBloomCardVaultLookup;
  }): Promise<XBloomDecodedCardResult>;
  parseSharePayload(input: string | Uint8Array): XBloomDecodedCardResult;
  encodeCardBytes(
    profile: XBloomRecipeProfile,
    opts?: { xid?: string; signature32?: Uint8Array; includeSignature?: boolean },
  ): Uint8Array;
  fetchCloudRecipe(
    idOrXid: string,
    fetchImpl?: typeof fetch,
    timeoutMs?: number,
  ): Promise<XBloomDecodedCardResult>;
  abortActiveScan(): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// 1. CRC-8/MAXIM-DOW & Physical ISO-15693 Card / BLE Blob Binary Codecs
// ---------------------------------------------------------------------------

export function crc8MaximDow(bytes: Uint8Array): number {
  let crc = 0x00;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC8_MAXIM_DOW_TABLE[(crc ^ bytes[i]!) & 0xff]!;
  }
  return crc & 0xff;
}

function cupByteToVessel(cupByte: number): XBloomVessel {
  const low = cupByte & 0x0f;
  if (low === XBLOOM_NFC_CUP_TYPE.XPOD) return "xpod";
  if (low === XBLOOM_NFC_CUP_TYPE.OMNI) return "omni2";
  if (low === XBLOOM_NFC_CUP_TYPE.TEA) return "tea";
  return "third_party";
}

function vesselToCupByte(vessel: XBloomVessel | undefined): number {
  if (vessel === "xpod") return XBLOOM_NFC_CUP_TYPE.XPOD;
  if (vessel === "omni2") return XBLOOM_NFC_CUP_TYPE.OMNI;
  if (vessel === "tea") return XBLOOM_NFC_CUP_TYPE.TEA;
  return XBLOOM_NFC_CUP_TYPE.OTHER;
}

function binaryPatternToName(code: number): XBloomPourPattern {
  if (code === 0) return "center";
  if (code === 1) return "circular";
  return "spiral";
}

function cloudPatternToName(code: number): XBloomPourPattern {
  // Cloud API recipeVo.pourList uses 1=CENTERED, 2=SPIRAL, 3=CIRCULAR
  if (code === 1) return "center";
  if (code === 2) return "spiral";
  return "circular";
}

function binaryAgitationToName(mask: number): XBloomAgitation {
  const before = (mask & 0x01) !== 0;
  const after = (mask & 0x02) !== 0;
  if (before && after) return "both";
  if (before) return "before";
  if (after) return "after";
  return "none";
}

function agitationToBits(ag: XBloomPourStepInput["agitation"]): number {
  if (ag === "both" || ag === 3) return 3;
  if (ag === "before" || ag === 1) return 1;
  if (ag === "after" || ag === true || ag === 2) return 2;
  return 0;
}

function patternToBinary(pat: XBloomPourStepInput["pattern"]): number {
  const s = String(pat ?? "spiral").toLowerCase();
  if (pat === 0 || s === "center" || s === "centered") return 0;
  if (pat === 1 || s === "circular" || s === "ring" || s === "river") return 1;
  return 2;
}

function decodeXidBytes(slice: Uint8Array): string {
  let end = slice.length;
  while (end > 0 && slice[end - 1] === 0) end -= 1;
  let out = "";
  for (let i = 0; i < end; i++) {
    const c = slice[i]!;
    if (c >= 32 && c < 127) out += String.fromCharCode(c);
  }
  return out.trim();
}

function normalizeRoastHint(raw: unknown): RoastLevel | undefined {
  const s = String(raw ?? "").trim().toLowerCase();
  if (!s) return undefined;
  if (/very\s*light|nordic/.test(s)) return "light";
  if (/medium[\s_-]*light|light[\s_-]*medium/.test(s)) return "medium_light";
  if (/medium[\s_-]*dark|dark[\s_-]*medium/.test(s)) return "medium_dark";
  if (/light/.test(s)) return "light";
  if (/dark|espresso|french|italian/.test(s)) return "dark";
  if (/med/.test(s)) return "medium";
  return undefined;
}

function normalizeProcessHint(raw: unknown): ProcessMethod | undefined {
  const s = String(raw ?? "").trim().toLowerCase();
  if (!s) return undefined;
  if (/thermal[\s_-]*shock/.test(s)) return "thermal_shock";
  if (/carbonic/.test(s)) return "carbonic";
  if (/anaerobic/.test(s)) return "anaerobic";
  if (/wet[\s_-]*hull|giling/.test(s)) return "wet_hulled";
  if (/infus|co[\s_-]*ferment|koji/.test(s)) return "co_ferment";
  if (/honey|pulped[\s_-]*natural/.test(s)) return "honey";
  if (/natural|dry/.test(s)) return "natural";
  if (/wash|wet/.test(s)) return "washed";
  return undefined;
}

function parseTitleIntoBagHint(
  title: string,
  extra?: Partial<CoffeeBag>,
): Partial<CoffeeBag> {
  const cleanTitle = title.trim();
  const bag: Partial<CoffeeBag> = { ...extra };
  if (cleanTitle && !bag.name) {
    const splitPipe = cleanTitle.split(/\s*\|\s*/);
    if (splitPipe.length >= 2 && !bag.roaster) {
      bag.roaster = splitPipe[0]!.trim();
      bag.name = splitPipe.slice(1).join(" | ").trim();
    } else {
      const splitDash = cleanTitle.split(/\s+-\s+/);
      if (splitDash.length >= 2 && !bag.roaster) {
        bag.roaster = splitDash[0]!.trim();
        bag.name = splitDash.slice(1).join(" - ").trim();
      } else {
        bag.name = cleanTitle;
      }
    }
  }
  return bag;
}

/**
 * Encodes an xBloom recipe into the exact physical ISO-15693 card binary format
 * (with optional 32-byte UID signature prefix and trailing CRC-8/MAXIM-DOW byte).
 */
export function encodeXBloomCardBytes(
  profile: XBloomRecipeProfile,
  opts?: { xid?: string; signature32?: Uint8Array; includeSignature?: boolean },
): Uint8Array {
  const sig =
    opts?.signature32 && opts.signature32.length === 32
      ? opts.signature32
      : new Uint8Array(32);
  const xid = (opts?.xid ?? "").trim().slice(0, 7);
  const xidBytes = new Uint8Array(7);
  for (let i = 0; i < xid.length; i++) {
    xidBytes[i] = xid.charCodeAt(i) & 0xff;
  }

  const vessel = profile.vessel ?? "omni2";
  const pours = profile.pours.length > 0 ? profile.pours : [{ volumeMl: 240, tempC: 93 }];
  const cupByte =
    vessel === "tea"
      ? (((Math.max(1, pours.length) - 1) & 0x0f) << 4) | XBLOOM_NFC_CUP_TYPE.TEA
      : vesselToCupByte(vessel);

  const doseG = Math.max(1, Math.min(31, Math.round(Number(profile.doseG) || 15)));
  const grinderEnabled = !(
    profile.preGround === true ||
    profile.grinderOn === false ||
    profile.grindStep === 0 ||
    profile.grindStep === 0xfe
  );
  const grindSize = Math.max(1, Math.min(80, Math.round(Number(profile.grindStep) || 50)));
  const grindRpm = Math.max(60, Math.min(120, Math.round(Number(profile.grindRpm) || 90)));

  const body: number[] = [...sig, ...xidBytes, cupByte, (pours.length << 3) & 0xff];

  let totalVol = 0;
  for (let idx = 0; idx < pours.length; idx++) {
    const p = pours[idx]!;
    const vol = Math.max(1, Math.min(255, Math.round(Number(p.volumeMl) || 40)));
    totalVol += vol;
    const temp =
      p.tempC === "RT"
        ? 20
        : p.tempC === "BP"
          ? 98
          : Math.max(20, Math.min(98, Math.round(Number(p.tempC) || 93)));
    const pattern = patternToBinary(p.pattern);
    const agitation = agitationToBits(p.agitation);
    let pause = Math.max(0, Math.min(360, Math.round(Number(p.pauseS) || 0)));
    let waitMin = 0;
    let waitSec = pause;
    if (pause > 255) {
      waitMin = Math.floor(pause / 60);
      waitSec = pause % 60;
    }
    const negPause = waitSec === 0 ? 0x00 : (256 - waitSec) & 0xff;
    const waitMinBits = (waitMin & 0x07) << 5;
    const byte5 = idx === 0 ? waitMinBits | (doseG & 0x1f) : waitMinBits;
    const byte6 = idx === 0 ? grindRpm & 0xff : 0x00;
    const flowByte = Math.max(30, Math.min(35, Math.round((Number(p.flowRateMls) || 3.0) * 10)));

    body.push(vol, temp, pattern, agitation, negPause, byte5, byte6, flowByte);
  }

  const grindByte =
    vessel === "tea"
      ? (50 - XBLOOM_NFC_GRIND_OFFSET) & 0xff
      : grinderEnabled
        ? (grindSize - XBLOOM_NFC_GRIND_OFFSET) & 0xff
        : XBLOOM_NFC_GRINDER_OFF;
  const ratio = Math.max(
    1,
    Math.min(40, Math.round(Number(profile.ratio) || totalVol / Math.max(1, doseG))),
  );

  body.push(grindByte, ratio & 0xff);
  const crc = crc8MaximDow(Uint8Array.from(body));
  body.push(crc);

  const full = Uint8Array.from(body);
  return opts?.includeSignature === false ? full.slice(32) : full;
}

/**
 * Decodes physical xBloom ISO-15693 card binary payloads (with or without the 32-byte UID signature prefix).
 * Matches `davidwmoss/XBRecipeWriterPlus` (`parseData`) with permissive flags and sliding byte offsets `0..16`
 * so NDEF/TLV wrapper prefixes on `recordType: "unknown"` still decode cleanly (`BT-185`).
 */
export function decodeXBloomCardBytes(
  rawBytes: Uint8Array,
  opts?: { uid?: string | null; hasSignature?: boolean },
): XBloomDecodedCardResult | null {
  if (rawBytes.length < 20) return null;

  const tryDecode = (data: Uint8Array, hadPrefix: boolean): XBloomDecodedCardResult | null => {
    if (data.length < 44) return null;
    const cupByte = data[39]!;
    const cupLow = cupByte & 0x0f;
    if (cupLow > 4) return null;

    // BT-185: Do NOT reject low-bit flags in data[40] — matches XBRecipeWriterPlus `pourCount = pourLenByte >> 3`
    const pourLenByte = data[40]!;
    const pourCount = pourLenByte >> 3;
    if (pourCount < 1 || pourCount > 12) return null;

    const poursLen = pourCount * 8;
    const minLen = 44 + poursLen;
    if (data.length < minLen) return null;

    const xid = decodeXidBytes(data.subarray(32, 39)) || null;
    const vessel = cupByteToVessel(cupByte);

    const rawGrindByte = data[41 + poursLen]!;
    const grinderOff = rawGrindByte === XBLOOM_NFC_GRINDER_OFF;
    const signedOffset = rawGrindByte >= 128 ? rawGrindByte - 256 : rawGrindByte;
    const grindSize = grinderOff
      ? 0
      : Math.max(1, Math.min(80, signedOffset + XBLOOM_NFC_GRIND_OFFSET));
    const ratio = data[42 + poursLen]!;
    if (ratio < 1 || ratio > 60) return null;

    const storedCrc = data[43 + poursLen]!;
    const computedCrc = crc8MaximDow(data.subarray(0, 43 + poursLen));
    const checksumValid = storedCrc === computedCrc;

    let doseG = vessel === "tea" ? 5 : 15;
    let grindRpm = 120;
    const pours: XBloomPourStepInput[] = [];

    for (let i = 0; i < pourCount; i++) {
      const off = 41 + i * 8;
      const vol = data[off]!;
      const tempByte = data[off + 1]!;
      const patByte = data[off + 2]!;
      const agByte = data[off + 3]!;
      const negPause = data[off + 4]!;
      const doseWait = data[off + 5]!;
      const rpmByte = data[off + 6]!;
      const flowByte = data[off + 7]!;

      // BT-185: Allow tempByte === 0 or <= 20 as "RT" (room temp) and <= 105
      if (vol === 0 || patByte > 2 || agByte > 3 || tempByte > 105) {
        return null;
      }

      const waitMin = (doseWait >> 5) & 0x07;
      let pauseS = ((256 - negPause) & 0xff) + waitMin * 60;
      if (pauseS > 360) pauseS = 360;

      if (i === 0) {
        const parsedDose = doseWait & 0x1f;
        if (parsedDose >= 1 && parsedDose <= 31) doseG = parsedDose;
        if (rpmByte >= 60 && rpmByte <= 120) grindRpm = rpmByte;
      }

      const tempC: number | "RT" | "BP" =
        tempByte === 0 || tempByte <= 20 ? "RT" : tempByte >= 98 ? "BP" : tempByte;
      const flowRateMls =
        flowByte >= 20 && flowByte <= 45 ? Number((flowByte / 10).toFixed(1)) : 3.0;

      pours.push({
        volumeMl: vol,
        tempC,
        pattern: binaryPatternToName(patByte),
        agitation: binaryAgitationToName(agByte),
        pauseS,
        flowRateMls,
      });
    }

    const warnings: string[] = [];
    if (!checksumValid) {
      warnings.push(
        hadPrefix
          ? "Card CRC-8 checksum did not match: verify decoded grind and pour steps."
          : "Signature-stripped card payload decoded without UID prefix (CRC-8 not verifiable).",
      );
    }

    const inferredRoaster = resolveXBloomRoasterFromXid(xid);
    const xbloomProfile: XBloomRecipeProfile = {
      name: xid ? `xBloom Card ${xid}` : "xBloom NFC Card",
      model: "studio",
      vessel,
      doseG,
      ratio,
      grindStep: grinderOff ? 0 : grindSize,
      grindRpm,
      preGround: grinderOff,
      grinderOn: !grinderOff,
      pours,
    };

    return {
      ok: true,
      format: "xbloom-card-binary",
      uid: opts?.uid ?? null,
      xid,
      shareId: null,
      shareUrl: null,
      checksumValid,
      rawHex: bytesToHex(rawBytes),
      xbloomProfile,
      coffeeBagHint: {
        ...(inferredRoaster ? { roaster: inferredRoaster } : {}),
        ...(xid
          ? {
              name: `xBloom Pod ${xid}`,
              bagNotes: [`xBloom XID: ${xid}`],
              bagNotesRaw: `xBloom XID: ${xid}`,
            }
          : {}),
      },
      warnings,
    };
  };

  // BT-185: Sliding byte offset scan (0..16) preferring CRC-8 valid matches first,
  // then falling back to the first structurally valid pour sequence.
  let bestFallback: XBloomDecodedCardResult | null = null;
  const maxSlide = Math.min(16, Math.max(0, rawBytes.length - 20));
  for (let shift = 0; shift <= maxSlide; shift += 1) {
    const slice = shift === 0 ? rawBytes : rawBytes.subarray(shift);
    if (opts?.hasSignature !== false) {
      const withSig = tryDecode(slice, true);
      if (withSig) {
        if (withSig.checksumValid) return withSig;
        if (!bestFallback) bestFallback = withSig;
      }
    }
    if (opts?.hasSignature !== true) {
      const padded = new Uint8Array(32 + slice.length);
      padded.set(slice, 32);
      const withoutSig = tryDecode(padded, false);
      if (withoutSig) {
        if (withoutSig.checksumValid) return withoutSig;
        if (!bestFallback) bestFallback = withoutSig;
      }
    }
  }
  return bestFallback;
}

/**
 * Decodes a raw BLE `8001` / `8004` recipe blob (`[partsLen, ...pours..., grindByte, ratioX10]`).
 */
export function decodeXBloomBleRecipeBlob(
  blob: Uint8Array,
  uid: string | null = null,
): XBloomDecodedCardResult | null {
  if (blob.length < 11) return null;
  const partsLen = blob[0]!;
  if (partsLen < 8 || blob.length < 1 + partsLen + 2) return null;
  if (partsLen % 4 !== 0) return null;

  const grindWire = blob[1 + partsLen]!;
  const ratioX10 = blob[2 + partsLen]!;
  if (ratioX10 < 10 || ratioX10 > 255) return null;

  const preGround = grindWire === 0xfe || grindWire === 0;
  const pours: XBloomPourStepInput[] = [];
  let grindRpm = 90;
  let off = 1;
  const end = 1 + partsLen;

  while (off + 8 <= end) {
    let vol = 0;
    let tempByte = 93;
    let patByte = 2;
    let vibByte = 0;

    // Accumulate 127 mL split substeps sharing the same pour
    while (off + 4 <= end) {
      const b0 = blob[off]!;
      const b1 = blob[off + 1]!;
      const b2 = blob[off + 2]!;
      const b3 = blob[off + 3]!;
      // Timing block always has byte[1] === 0x00 and flow byte[3] in 30..35
      if (vol > 0 && b1 === 0x00 && b3 >= 25 && b3 <= 40) {
        const pauseS = (256 - b0) & 0xff;
        if (pours.length === 0 && b2 >= 60 && b2 <= 120) grindRpm = b2;
        const flowRateMls = Number((b3 / 10).toFixed(1));
        pours.push({
          volumeMl: vol,
          tempC: tempByte <= 20 ? "RT" : tempByte >= 98 ? "BP" : tempByte,
          pattern: binaryPatternToName(patByte),
          agitation: binaryAgitationToName(vibByte),
          pauseS,
          flowRateMls,
        });
        off += 4;
        break;
      }
      if (b0 === 0 || b2 > 2 || b3 > 3 || b1 < 15 || b1 > 105) return null;
      vol += b0;
      tempByte = b1;
      patByte = b2;
      vibByte = b3;
      off += 4;
    }
  }

  if (pours.length === 0 || off !== end) return null;
  const totalVol = pours.reduce((s, p) => s + p.volumeMl, 0);
  const ratio = Number((ratioX10 / 10).toFixed(1));
  const doseG = Math.max(5, Math.min(25, Math.round(totalVol / Math.max(1, ratio))));

  return {
    ok: true,
    format: "xbloom-ble-blob",
    uid,
    xid: null,
    shareId: null,
    shareUrl: null,
    checksumValid: null,
    rawHex: bytesToHex(blob),
    xbloomProfile: {
      name: "xBloom BLE Recipe",
      model: "studio",
      vessel: "omni2",
      doseG,
      ratio,
      grindStep: preGround ? 0 : grindWire,
      grindRpm,
      preGround,
      grinderOn: !preGround,
      pours,
    },
    coffeeBagHint: {},
    warnings: [],
  };
}

// ---------------------------------------------------------------------------
// 2. JSON, Share URL & Universal Fallback Parser (iOS Safari / Desktop / Android)
// ---------------------------------------------------------------------------

function parseRecipeJsonObject(
  obj: Record<string, unknown>,
  uid: string | null,
): XBloomDecodedCardResult | null {
  // Format A: xBloom cloud API `recipeVo`
  const recipeVo =
    obj.recipeVo && typeof obj.recipeVo === "object"
      ? (obj.recipeVo as Record<string, unknown>)
      : null;

  if (recipeVo) {
    const podsVo =
      recipeVo.podsVo && typeof recipeVo.podsVo === "object"
        ? (recipeVo.podsVo as Record<string, unknown>)
        : null;
    const rawName = String(recipeVo.theName ?? podsVo?.name ?? "").trim();
    const rawSub = String(podsVo?.subtitle ?? "").trim();
    const title = rawSub && rawName ? `${rawName} | ${rawSub}` : rawName || rawSub;
    const xid = String(podsVo?.id ?? recipeVo.xid ?? "").trim() || null;
    const shareUrl = String(recipeVo.shareRecipeLink ?? "").trim() || null;
    let shareId: string | null = null;
    if (shareUrl) {
      try {
        shareId = new URL(shareUrl).searchParams.get("id");
      } catch {
        // Ignore malformed share URL inside payload
      }
    }

    const doseG = Number(recipeVo.dose) || 15;
    const ratio = Number(recipeVo.grandWater) || 16;
    const grindSize = Number(recipeVo.grinderSize ?? XBLOOM_NFC_GRIND_OFFSET + XBLOOM_NFC_GRINDER_OFF);
    const isSetGrinder = Number(recipeVo.isSetGrinderSize ?? 1);
    const grinderOff =
      isSetGrinder === 2 || grindSize === XBLOOM_NFC_GRIND_OFFSET + XBLOOM_NFC_GRINDER_OFF;
    const rpmRaw = Number(recipeVo.rpm);
    const grindRpm = rpmRaw >= 60 && rpmRaw <= 120 ? rpmRaw : 120;
    const cupNum = Number(recipeVo.cupType ?? 2);
    const vessel: XBloomVessel =
      cupNum === 1 ? "xpod" : cupNum === 2 ? "omni2" : cupNum === 4 ? "tea" : "third_party";

    const pourList = Array.isArray(recipeVo.pourList) ? recipeVo.pourList : [];
    const pours: XBloomPourStepInput[] = pourList.map((raw) => {
      const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      const vibBefore = Number(p.isEnableVibrationBefore) === 1;
      const vibAfter = Number(p.isEnableVibrationAfter) === 1;
      const agitation: XBloomAgitation =
        vibBefore && vibAfter ? "both" : vibBefore ? "before" : vibAfter ? "after" : "none";
      const flowRaw = Number(p.flowRate) || 3.0;
      const flowRateMls = flowRaw > 10 ? Number((flowRaw / 10).toFixed(1)) : flowRaw;
      const tempVal = Number(p.temperature ?? 93);
      return {
        volumeMl: Math.max(1, Number(p.volume) || 40),
        tempC: tempVal <= 20 ? "RT" : tempVal >= 98 ? "BP" : tempVal,
        pattern: cloudPatternToName(Number(p.pattern ?? 2)),
        agitation,
        pauseS: Math.max(0, Number(p.pausing) || 0),
        flowRateMls,
      };
    });

    return {
      ok: true,
      format: "xbloom-cloud-json",
      uid,
      xid,
      shareId,
      shareUrl,
      checksumValid: null,
      xbloomProfile: {
        name: title || "xBloom Cloud Recipe",
        model: "studio",
        vessel,
        doseG,
        ratio,
        grindStep: grinderOff ? 0 : grindSize,
        grindRpm,
        preGround: grinderOff,
        grinderOn: !grinderOff,
        pours,
      },
      coffeeBagHint: parseTitleIntoBagHint(title, {
        roaster: podsVo?.roaster
          ? String(podsVo.roaster).trim()
          : resolveXBloomRoasterFromXid(xid),
        origin: podsVo?.origin ? String(podsVo.origin).trim() : undefined,
        region: podsVo?.region ? String(podsVo.region).trim() : undefined,
        process: normalizeProcessHint(podsVo?.process),
        roastLevel: normalizeRoastHint(podsVo?.roastLevel ?? podsVo?.roast),
        ...(rawSub
          ? {
              bagNotes: rawSub
                .split(/[,/·•|]+/)
                .map((s) => s.trim())
                .filter(Boolean)
                .slice(0, 6),
              bagNotesRaw: rawSub,
            }
          : {}),
      }),
      warnings: [],
    };
  }

  // Format B: XBRecipeWriterPlus or generic BeanTelligence / xbloom-ble JSON
  const rawPours = Array.isArray(obj.pours) ? obj.pours : null;
  const hasRecipeKeys =
    rawPours !== null ||
    obj.dosage != null ||
    obj.doseG != null ||
    obj.dose != null ||
    obj.grindSize != null ||
    obj.grindStep != null;

  if (!hasRecipeKeys) return null;

  const isWriterFormat = obj.dosage != null || obj.grindRPM != null || obj.cupType != null;
  const doseG = Number(obj.doseG ?? obj.dosage ?? obj.dose ?? 15) || 15;
  const ratio = Number(obj.ratio ?? 16) || 16;
  const grindSizeRaw = obj.grindStep ?? obj.grindSize ?? obj.grind;
  const grindStep = grindSizeRaw != null ? Number(grindSizeRaw) : 50;
  const grinderDisabled =
    obj.grinder === false ||
    obj.grinderOn === false ||
    obj.preGround === true ||
    grindStep === 0 ||
    grindStep === XBLOOM_NFC_GRIND_OFFSET + XBLOOM_NFC_GRINDER_OFF;
  const grindRpm = Number(obj.grindRpm ?? obj.grindRPM ?? obj.rpm ?? 90) || 90;

  let vessel: XBloomVessel = "omni2";
  if (typeof obj.cupType === "number") {
    vessel = cupByteToVessel(obj.cupType);
  } else if (typeof obj.vessel === "string") {
    const v = obj.vessel.toLowerCase();
    if (v === "xpod" || v === "omni2" || v === "third_party" || v === "tea") vessel = v;
  }

  const pours: XBloomPourStepInput[] = (rawPours ?? []).map((item) => {
    const parsed =
      typeof item === "string"
        ? (JSON.parse(item) as Record<string, unknown>)
        : ((item && typeof item === "object" ? item : {}) as Record<string, unknown>);
    const flowRaw = Number(parsed.flowRateMls ?? parsed.flowRate ?? parsed.flow_rate ?? 3.0);
    const flowRateMls = flowRaw > 10 ? Number((flowRaw / 10).toFixed(1)) : flowRaw;
    const patVal = parsed.pattern ?? parsed.pourPattern ?? "spiral";
    const pattern: XBloomPourPattern =
      typeof patVal === "number"
        ? binaryPatternToName(patVal)
        : String(patVal).toLowerCase().startsWith("cent")
          ? "center"
          : String(patVal).toLowerCase().startsWith("circ") ||
              String(patVal).toLowerCase() === "ring" ||
              String(patVal).toLowerCase() === "river"
            ? "circular"
            : "spiral";
    const agVal = parsed.agitation;
    const agitation: XBloomAgitation =
      typeof agVal === "number"
        ? binaryAgitationToName(agVal)
        : agVal === "both" || agVal === "before" || agVal === "after"
          ? agVal
          : agVal === true
            ? "after"
            : "none";
    const tRaw = parsed.tempC ?? parsed.temperature ?? parsed.temp ?? obj.tempC ?? 93;
    const tempC: number | "RT" | "BP" =
      tRaw === "RT" || tRaw === "BP" ? tRaw : Number(tRaw) || 93;

    return {
      volumeMl: Math.max(1, Number(parsed.volumeMl ?? parsed.volume ?? parsed.ml ?? 40)),
      tempC,
      pattern,
      agitation,
      pauseS: Math.max(0, Number(parsed.pauseS ?? parsed.pauseTime ?? parsed.pause ?? 0)),
      flowRateMls,
    };
  });

  const title = String(obj.title ?? obj.name ?? obj.coffeeName ?? "").trim();
  const bagHint = parseTitleIntoBagHint(title, {
    roaster: obj.roaster ? String(obj.roaster).trim() : undefined,
    name: obj.coffeeName ? String(obj.coffeeName).trim() : undefined,
    origin: obj.origin ? String(obj.origin).trim() : undefined,
    region: obj.region ? String(obj.region).trim() : undefined,
    process: normalizeProcessHint(obj.process),
    roastLevel: normalizeRoastHint(obj.roastLevel ?? obj.roast),
  });

  return {
    ok: true,
    format: isWriterFormat ? "xbloom-writer-json" : "xbloom-generic-json",
    uid,
    xid: obj.xid ? String(obj.xid).trim() : null,
    shareId: obj.shareId ? String(obj.shareId).trim() : null,
    shareUrl: obj.shareUrl ? String(obj.shareUrl).trim() : null,
    checksumValid: null,
    xbloomProfile: {
      name: title || bagHint.name || "xBloom Recipe",
      model: obj.model === "original" ? "original" : "studio",
      vessel,
      doseG,
      ratio,
      grindStep: grinderDisabled ? 0 : grindStep,
      grindRpm,
      preGround: grinderDisabled,
      grinderOn: !grinderDisabled,
      pours,
    },
    coffeeBagHint: bagHint,
    warnings: [],
  };
}

function parseXBloomUrl(rawUrl: string, uid: string | null): XBloomDecodedCardResult | null {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  const isXBloomLink =
    url.protocol === "xbloom:" ||
    host.includes("xbloom.com") ||
    host.includes("bbloom.app") ||
    url.searchParams.has("xid") ||
    url.searchParams.has("grind") ||
    url.searchParams.has("grindSize") ||
    url.searchParams.has("recipeHex");

  if (!isXBloomLink) return null;

  const recipeHex = url.searchParams.get("recipeHex") ?? url.searchParams.get("hex");
  if (recipeHex) {
    const raw = hexToBytes(recipeHex);
    const decodedBin = decodeXBloomCardBytes(raw, { uid }) ?? decodeXBloomBleRecipeBlob(raw, uid);
    if (decodedBin) {
      return {
        ...decodedBin,
        shareUrl: rawUrl.trim(),
      };
    }
  }

  const idParam = url.searchParams.get("id")?.trim() || null;
  const xidParam = url.searchParams.get("xid")?.trim() || null;
  const inferredXid =
    xidParam ?? (idParam && idParam.length <= 7 && /^[A-Za-z0-9_-]+$/.test(idParam) ? idParam : null);
  const shareId = idParam && idParam !== inferredXid ? idParam : null;

  const roaster = url.searchParams.get("roaster")?.trim() || undefined;
  const coffeeName =
    (url.searchParams.get("coffee") ?? url.searchParams.get("name") ?? url.searchParams.get("title"))
      ?.trim() || undefined;
  const origin = url.searchParams.get("origin")?.trim() || undefined;
  const region = url.searchParams.get("region")?.trim() || undefined;
  const process = normalizeProcessHint(url.searchParams.get("process"));
  const roastLevel = normalizeRoastHint(url.searchParams.get("roast"));

  const doseParam = Number(url.searchParams.get("dose") ?? url.searchParams.get("doseG"));
  const ratioParam = Number(url.searchParams.get("ratio"));
  const grindParam = Number(url.searchParams.get("grind") ?? url.searchParams.get("grindSize"));
  const rpmParam = Number(url.searchParams.get("rpm"));
  const tempCParam = Number(url.searchParams.get("tempC") ?? url.searchParams.get("temp"));
  const tempFParam = Number(url.searchParams.get("tempF"));
  const resolvedTempC = Number.isFinite(tempCParam) && tempCParam > 0
    ? tempCParam
    : Number.isFinite(tempFParam) && tempFParam > 100
      ? Math.round(((tempFParam - 32) * 5) / 9)
      : 93;

  // Optional compact pours query param: e.g. `pours=45@93:spiral:30,95@93:spiral:15,100@91:center:0`
  const poursParam = url.searchParams.get("pours")?.trim();
  const pours: XBloomPourStepInput[] = [];
  if (poursParam) {
    for (const seg of poursParam.split(",")) {
      const m = /^(\d+)(?:@(\d+|RT|BP))?(?::(center|circular|spiral))?(?::(\d+))?/i.exec(
        seg.trim(),
      );
      if (!m) continue;
      const tTok = m[2]?.toUpperCase();
      const tempC: number | "RT" | "BP" =
        tTok === "RT" || tTok === "BP" ? tTok : tTok ? Number(tTok) : resolvedTempC;
      pours.push({
        volumeMl: Number(m[1]),
        tempC,
        pattern: (m[3]?.toLowerCase() as XBloomPourPattern | undefined) ?? "spiral",
        pauseS: m[4] ? Number(m[4]) : 0,
        flowRateMls: 3.0,
      });
    }
  }

  const hasInlineRecipeParams =
    pours.length > 0 ||
    (Number.isFinite(doseParam) && doseParam > 0) ||
    (Number.isFinite(grindParam) && grindParam > 0);

  const doseG = Number.isFinite(doseParam) && doseParam > 0 ? doseParam : 15;
  const ratio = Number.isFinite(ratioParam) && ratioParam > 0 ? ratioParam : 16;

  const xbloomProfile: XBloomRecipeProfile | null = hasInlineRecipeParams
    ? {
        name: coffeeName || (inferredXid ? `xBloom ${inferredXid}` : "xBloom Shared Recipe"),
        model: "studio",
        vessel: "omni2",
        doseG,
        ratio,
        grindStep: Number.isFinite(grindParam) && grindParam > 0 ? grindParam : 50,
        grindRpm: Number.isFinite(rpmParam) && rpmParam >= 60 ? rpmParam : 90,
        preGround: grindParam === 0,
        grinderOn: grindParam !== 0,
        pours:
          pours.length > 0
            ? pours
            : [
                {
                  volumeMl: Math.round(doseG * ratio * 0.25),
                  tempC: resolvedTempC,
                  pattern: "spiral",
                  agitation: "after",
                  pauseS: 30,
                  flowRateMls: 3.0,
                },
                {
                  volumeMl: Math.round(doseG * ratio * 0.75),
                  tempC: resolvedTempC,
                  pattern: "spiral",
                  agitation: "none",
                  pauseS: 0,
                  flowRateMls: 3.0,
                },
              ],
      }
    : null;

  const warnings: string[] = [];
  if (!xbloomProfile && (shareId || inferredXid)) {
    warnings.push(
      "Share link ID extracted: use Fetch Cloud Recipe (or paste exported JSON/hex) to populate full pour steps offline.",
    );
  }

  return {
    ok: Boolean(shareId || inferredXid || xbloomProfile || coffeeName || roaster),
    format: "xbloom-share-url",
    uid,
    xid: inferredXid,
    shareId,
    shareUrl: rawUrl.trim(),
    checksumValid: null,
    xbloomProfile,
    coffeeBagHint: {
      ...(roaster ? { roaster } : {}),
      ...(coffeeName ? { name: coffeeName } : {}),
      ...(origin ? { origin } : {}),
      ...(region ? { region } : {}),
      ...(process ? { process } : {}),
      ...(roastLevel ? { roastLevel } : {}),
      ...(inferredXid ? { bagNotes: [`xBloom XID: ${inferredXid}`], bagNotesRaw: `xBloom XID: ${inferredXid}` } : {}),
    },
    warnings,
  };
}

/**
 * Universal fallback payload parser for iOS Safari, Desktop, and Android:
 * parses xBloom Share URLs, cloud `recipeVo` JSON, XBRecipeWriterPlus JSON, generic JSON,
 * raw physical ISO-15693 card hex dumps, BLE recipe blob hex, and standalone XIDs.
 */
export function parseXBloomSharePayload(
  input: string | Uint8Array,
  uid: string | null = null,
): XBloomDecodedCardResult {
  if (input instanceof Uint8Array) {
    const binCard = decodeXBloomCardBytes(input, { uid });
    if (binCard) return binCard;
    const bleBlob = decodeXBloomBleRecipeBlob(input, uid);
    if (bleBlob) return bleBlob;
    const asText = new TextDecoder("utf-8").decode(input).trim();
    if (asText) return parseXBloomSharePayload(asText, uid);
  }

  const text = typeof input === "string" ? input.trim() : "";
  if (!text) {
    return {
      ok: false,
      format: "unknown",
      uid,
      xid: null,
      shareId: null,
      shareUrl: null,
      checksumValid: null,
      xbloomProfile: null,
      coffeeBagHint: {},
      warnings: ["Input payload is empty."],
    };
  }

  // 1. Embedded URL inside pasted share message (e.g. "Check out this recipe https://share-h5.xbloom.com/?id=...")
  const urlMatch = /(?:https?:\/\/|xbloom:\/\/)[^\s"'<>]+/i.exec(text);
  if (urlMatch) {
    const parsedUrl = parseXBloomUrl(urlMatch[0], uid);
    if (parsedUrl) return parsedUrl;
  }

  // 2. JSON object payload (cloud recipeVo, XBRecipeWriterPlus, or generic JSON)
  const jsonStart = text.indexOf("{");
  const jsonEnd = text.lastIndexOf("}");
  if (jsonStart >= 0 && jsonEnd > jsonStart) {
    try {
      const parsed = JSON.parse(text.slice(jsonStart, jsonEnd + 1)) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const res = parseRecipeJsonObject(parsed as Record<string, unknown>, uid);
        if (res) return res;
      }
    } catch {
      // Not valid JSON; continue to hex / XID checks
    }
  }

  // 3. Raw hex dump (physical NFC card dump or BLE 8001/8004 recipe blob)
  const hexClean = text.replace(/^0x/i, "").replace(/[\s:,-]+/g, "");
  if (hexClean.length >= 22 && hexClean.length % 2 === 0 && /^[0-9a-f]+$/i.test(hexClean)) {
    const bytes = hexToBytes(hexClean);
    const binCard = decodeXBloomCardBytes(bytes, { uid });
    if (binCard) return binCard;
    const bleBlob = decodeXBloomBleRecipeBlob(bytes, uid);
    if (bleBlob) return bleBlob;
  }

  // 4. Standalone short XID token (e.g. "xid:A12B3" or "VER001" or "SAU012")
  const xidMatch = /^(?:xid\s*[:=]\s*)?([A-Za-z0-9]{2,8})$/i.exec(text);
  if (xidMatch) {
    const xid = xidMatch[1]!.toUpperCase();
    const inferredRoaster = resolveXBloomRoasterFromXid(xid);
    return {
      ok: true,
      format: "xbloom-xid",
      uid,
      xid,
      shareId: null,
      shareUrl: null,
      checksumValid: null,
      xbloomProfile: null,
      coffeeBagHint: {
        ...(inferredRoaster ? { roaster: inferredRoaster } : {}),
        name: `xBloom Pod ${xid}`,
        bagNotes: [`xBloom XID: ${xid}`],
        bagNotesRaw: `xBloom XID: ${xid}`,
      },
      warnings: ["Standalone XID detected: fetch cloud recipe or paste full recipe JSON."],
    };
  }

  return {
    ok: false,
    format: "unknown",
    uid,
    xid: null,
    shareId: null,
    shareUrl: null,
    checksumValid: null,
    xbloomProfile: null,
    coffeeBagHint: {},
    warnings: ["Unrecognized xBloom share URL, JSON, or NFC card hex payload."],
  };
}

// ---------------------------------------------------------------------------
// 3. W3C Web NFC (`window.NDEFReader`) Scanner & Record Decoder
// ---------------------------------------------------------------------------

function recordDataToU8(data: WebNfcRecordLike["data"]): Uint8Array {
  if (!data) return new Uint8Array(0);
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return new Uint8Array(0);
}

/**
 * Normalizes a hardware NFC UID into canonical 2-digit uppercase colon-separated hex
 * (e.g. Chrome Pixel's `5:0B:AA:DC:02:3C:77:E0` -> `05:0B:AA:DC:02:3C:77:E0`).
 */
export function normalizeNfcUidHex(raw: string | null | undefined): string | null {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return null;
  if (/[:\-\s]/.test(trimmed)) {
    const parts = trimmed
      .split(/[:\-\s]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length > 0 && parts.every((p) => /^[0-9a-fA-F]{1,2}$/.test(p))) {
      return parts.map((p) => p.padStart(2, "0").toUpperCase()).join(":");
    }
  }
  const cleanHex = trimmed.replace(/[^0-9a-fA-F]/g, "");
  if (cleanHex.length >= 4 && cleanHex.length % 2 === 0 && cleanHex.length === trimmed.length) {
    const pairs: string[] = [];
    for (let i = 0; i < cleanHex.length; i += 2) {
      pairs.push(cleanHex.slice(i, i + 2).toUpperCase());
    }
    return pairs.join(":");
  }
  return trimmed.toUpperCase();
}

function buildUidLookupCandidates(rawUid: string | null | undefined): string[] {
  const candidates: string[] = [];
  const pushUnique = (val: string | null | undefined): void => {
    const v = val?.trim();
    if (v && !candidates.includes(v)) candidates.push(v);
  };
  const canonical = normalizeNfcUidHex(rawUid);
  pushUnique(canonical);
  pushUnique(rawUid);
  if (canonical) {
    // Also check unpadded byte variants (e.g. Chrome Web NFC `5:0B:...` or `5:B:...`)
    const bytes = canonical.split(":");
    if (bytes.length > 1) {
      const stripFirst = bytes.map((b, i) => (i === 0 ? b.replace(/^0([0-9A-F])$/, "$1") : b)).join(":");
      const stripAll = bytes.map((b) => b.replace(/^0([0-9A-F])$/, "$1")).join(":");
      pushUnique(stripFirst);
      pushUnique(stripAll);
    }
  }
  return candidates;
}

export function isWebNfcSupported(): boolean {
  const win = globalThis.window as { NDEFReader?: unknown } | undefined;
  if (typeof win?.NDEFReader === "function") return true;
  const nativePlugin = getNativeXBloomPlugin();
  return Boolean(nativePlugin && typeof nativePlugin.startNfcScan === "function");
}

/**
 * Converts a canonical core `XBloomRecipeCard` into an executable BLE/NFC `XBloomRecipeProfile`.
 */
export function xbloomCardToProfile(card: XBloomRecipeCard): XBloomRecipeProfile {
  const vessel: XBloomVessel =
    card.cupType === "xpod"
      ? "xpod"
      : card.cupType === "omni_dripper_2"
        ? "omni2"
        : "third_party";
  const grinderOff =
    !card.useBuiltInGrinder || card.grindSize === null || card.grindSize <= 0;
  return {
    name: card.title || (card.xid ? `xBloom ${card.xid}` : "xBloom Recipe"),
    model: card.model,
    vessel,
    doseG: card.doseG,
    ratio: card.ratio,
    grindStep: grinderOff ? 0 : card.grindSize!,
    grindRpm: card.rpm,
    preGround: grinderOff,
    grinderOn: !grinderOff,
    pours: card.pours.map((p) => ({
      volumeMl: p.volumeMl,
      tempC: p.tempC,
      pattern: p.pattern === "river" ? "circular" : p.pattern,
      agitation: p.agitation,
      pauseS: p.pauseS,
      flowRateMls: p.flowRateMlPerS,
    })),
  };
}

function resolveVaultFallback(
  vaultLookup: XBloomCardVaultLookup | undefined,
  query: { uid?: string | null; rawUid?: string | null; xid?: string | null },
  base?: XBloomDecodedCardResult,
): XBloomDecodedCardResult | null {
  if (!vaultLookup) return null;
  const xidArg = query.xid?.trim() || undefined;
  const uidCandidates = [
    ...buildUidLookupCandidates(query.uid),
    ...buildUidLookupCandidates(query.rawUid),
  ];
  const uniqueUids = Array.from(new Set(uidCandidates));
  if (uniqueUids.length === 0 && !xidArg) return null;

  let bound: XBloomBoundCardEntry | null = null;
  for (const uidCand of uniqueUids) {
    bound = vaultLookup({ uid: uidCand, xid: xidArg });
    if (bound) break;
  }
  if (!bound && xidArg) {
    bound = vaultLookup({ xid: xidArg });
  }
  if (!bound) return null;

  return {
    ok: true,
    format: "xbloom-vault-uid",
    uid: normalizeNfcUidHex(bound.uid) ?? bound.uid,
    xid: bound.xid ?? bound.card.xid ?? base?.xid ?? null,
    shareId: base?.shareId ?? null,
    shareUrl: bound.shareUrl ?? base?.shareUrl ?? null,
    checksumValid: base?.checksumValid ?? null,
    ...(base?.rawHex ? { rawHex: base.rawHex } : {}),
    xbloomProfile: xbloomCardToProfile(bound.card),
    coffeeBagHint: {
      ...base?.coffeeBagHint,
      ...bound.bag,
    },
    boundCard: bound,
    warnings: [],
  };
}

export function decodeNdefReadingEvent(
  event: WebNfcReadingEventLike,
  opts?: { vaultLookup?: XBloomCardVaultLookup },
): XBloomDecodedCardResult {
  const rawUid = event.serialNumber?.trim() || null;
  const uid = normalizeNfcUidHex(rawUid);
  const records = event.message?.records ?? [];

  const flattenRecords = (list: readonly WebNfcRecordLike[]): WebNfcRecordLike[] => {
    const out: WebNfcRecordLike[] = [];
    for (const rec of list) {
      out.push(rec);
      if (rec.recordType === "smart-poster" && typeof rec.toRecords === "function") {
        try {
          out.push(...flattenRecords(rec.toRecords()));
        } catch {
          // Ignore malformed nested smart-poster records
        }
      }
    }
    return out;
  };

  const allRecords = flattenRecords(records);

  // BT-185: Always capture complete record metadata + raw hex dump so zero bytes from
  // physical ISO-15693 tags (`recordType: "unknown"` or 0 records) are ever hidden!
  const recordTags: string[] = [];
  const rawChunks: Uint8Array[] = [];
  for (const rec of allRecords) {
    const b = recordDataToU8(rec.data);
    const rType = String(rec.recordType || "unknown").toLowerCase();
    const mType = rec.mediaType ? `(${rec.mediaType})` : "";
    recordTags.push(`${rType}${mType}:${b.length}B`);
    if (b.length > 0) rawChunks.push(b);
  }
  const combinedRawLen = rawChunks.reduce((s, c) => s + c.length, 0);
  const combinedRaw = new Uint8Array(combinedRawLen);
  let rawOff = 0;
  for (const c of rawChunks) {
    combinedRaw.set(c, rawOff);
    rawOff += c.length;
  }
  const capturedRawHex = combinedRawLen > 0 ? bytesToHex(combinedRaw) : "";
  const ndefDebugSummary =
    allRecords.length === 0
      ? "records=0 (non-NDEF ISO-15693)"
      : `records=${allRecords.length} [${recordTags.join(", ")}]`;

  const attachDebug = (res: XBloomDecodedCardResult): XBloomDecodedCardResult => ({
    ...res,
    rawHex: res.rawHex ?? capturedRawHex,
    ndefDebugSummary,
  });

  const finalizeDecoded = (res: XBloomDecodedCardResult): XBloomDecodedCardResult => {
    if (!res.xbloomProfile) {
      const vaultHit = resolveVaultFallback(opts?.vaultLookup, { uid, rawUid, xid: res.xid }, res);
      if (vaultHit) return attachDebug(vaultHit);
    }
    return attachDebug(res);
  };

  for (const record of allRecords) {
    const bytes = recordDataToU8(record.data);
    if (bytes.length === 0) continue;

    const rType = String(record.recordType || "").toLowerCase();
    const mType = String(record.mediaType || "").toLowerCase();

    if (rType === "url" || rType === "absolute-url") {
      const text = new TextDecoder("utf-8").decode(bytes).trim();
      const res = parseXBloomSharePayload(text, uid);
      if (res.ok) return finalizeDecoded(res);
    } else if (rType === "text") {
      const encoding = record.encoding || "utf-8";
      const text = new TextDecoder(encoding).decode(bytes).trim();
      const res = parseXBloomSharePayload(text, uid);
      if (res.ok) return finalizeDecoded(res);
    } else if (rType === "mime") {
      if (
        mType.includes("json") ||
        mType.startsWith("text/") ||
        mType.includes("xbloom")
      ) {
        const binFirst = decodeXBloomCardBytes(bytes, { uid });
        if (binFirst) return attachDebug(binFirst);
        const text = new TextDecoder("utf-8").decode(bytes).trim();
        const res = parseXBloomSharePayload(text, uid);
        if (res.ok) return finalizeDecoded(res);
      } else {
        const res = parseXBloomSharePayload(bytes, uid);
        if (res.ok) return finalizeDecoded(res);
      }
    } else {
      // External types (e.g. "xbloom.com:recipe") or `recordType: "unknown"` raw ISO-15693 payloads
      const binFirst = decodeXBloomCardBytes(bytes, { uid });
      if (binFirst) return attachDebug(binFirst);
      const blobFirst = decodeXBloomBleRecipeBlob(bytes, uid);
      if (blobFirst) return attachDebug(blobFirst);
      const res = parseXBloomSharePayload(bytes, uid);
      if (res.ok) return finalizeDecoded(res);
    }
  }

  // Offline UID vault resolution for bound physical ISO-15693 factory xBloom cards!
  const vaultMatch = resolveVaultFallback(opts?.vaultLookup, { uid, rawUid });
  if (vaultMatch) {
    return attachDebug(vaultMatch);
  }

  // Honest detection for unbound factory ISO-15693 xBloom cards (0 records OR 0 readable payload bytes)
  if (uid && (allRecords.length === 0 || combinedRawLen === 0)) {
    return attachDebug({
      ok: false,
      format: "iso15693-raw-non-ndef",
      uid,
      xid: null,
      shareId: null,
      shareUrl: null,
      checksumValid: null,
      xbloomProfile: null,
      coffeeBagHint: {},
      warnings: [
        `Physical NFC tag detected (UID ${uid}) with no NDEF records. Factory xBloom ISO-15693 cards store raw blocks outside browser Web NFC.`,
      ],
      fallbackHint:
        "Tap this card on top of your connected xBloom machine, snap a photo of the card label, or paste an xBloom Share URL / XID to permanently link this UID.",
    });
  }

  return attachDebug({
    ok: false,
    format: "unknown",
    uid,
    xid: null,
    shareId: null,
    shareUrl: null,
    checksumValid: null,
    xbloomProfile: null,
    coffeeBagHint: {},
    warnings: ["Scanned NFC tag did not contain a recognized xBloom recipe payload."],
    fallbackHint:
      "Tap this card on top of your connected xBloom machine, snap a photo of the card label, or paste an xBloom Share URL / XID to link this card.",
  });
}

/**
 * Initiates a single W3C Web NFC card scan via `window.NDEFReader` (Android Chrome).
 * Must be triggered from a user gesture. Cleans up all listeners on match, error, or abort.
 */
export async function scanXBloomNfcCard(
  options?: XBloomNfcScanOptions,
): Promise<XBloomDecodedCardResult> {
  const signal = options?.signal;
  if (signal?.aborted) {
    throw new Error("NFC scan aborted.");
  }

  let reader: WebNfcReaderLike;
  if (options?.readerFactory) {
    reader = options.readerFactory();
  } else {
    const win = globalThis.window as { NDEFReader?: new () => WebNfcReaderLike } | undefined;
    const nativePlugin = !win?.NDEFReader ? getNativeXBloomPlugin() : null;

    // BT-197: Native Capacitor Android NfcAdapter reader-mode bridge (NDEF + raw ISO-15693 NfcV blocks)
    if (!win?.NDEFReader && nativePlugin && typeof nativePlugin.startNfcScan === "function") {
      return new Promise<XBloomDecodedCardResult>((resolve, reject) => {
        let settled = false;
        let listenerHandle: XBloomNativePluginListenerHandle | null = null;

        const cleanup = (): void => {
          signal?.removeEventListener("abort", onAbort);
          const h = listenerHandle;
          listenerHandle = null;
          if (h) {
            try {
              void Promise.resolve(h.remove()).catch(() => undefined);
            } catch {
              // Ignore listener cleanup errors
            }
          }
          try {
            void nativePlugin.stopNfcScan?.().catch(() => undefined);
          } catch {
            // Ignore stopNfcScan cleanup errors
          }
        };

        const onAbort = (): void => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error("NFC scan aborted."));
        };

        signal?.addEventListener("abort", onAbort, { once: true });

        void (async () => {
          try {
            listenerHandle = await Promise.resolve(
              nativePlugin.addListener("xbloomNfcTag", (ev) => {
                if (settled) return;
                settled = true;
                cleanup();

                const rawUid = typeof ev?.uid === "string" ? ev.uid.trim() : "";
                const uid = normalizeNfcUidHex(rawUid);
                const rawBlocksHex =
                  typeof ev?.rawBlocksHex === "string" ? ev.rawBlocksHex.trim() : "";
                const rawRecords = Array.isArray(ev?.records) ? ev.records : [];

                const webRecords: WebNfcRecordLike[] = rawRecords.map((item) => {
                  const rec = (item ?? {}) as Record<string, unknown>;
                  const dataHex = typeof rec.dataHex === "string" ? rec.dataHex : "";
                  return {
                    recordType: typeof rec.recordType === "string" ? rec.recordType : "unknown",
                    ...(typeof rec.mediaType === "string" && rec.mediaType
                      ? { mediaType: rec.mediaType }
                      : {}),
                    data: dataHex ? hexToBytes(dataHex) : new Uint8Array(0),
                  };
                });

                // 1. Try NDEF records first when present
                if (webRecords.length > 0) {
                  const ndefRes = decodeNdefReadingEvent(
                    { serialNumber: uid ?? rawUid, message: { records: webRecords } },
                    { vaultLookup: options?.vaultLookup },
                  );
                  if (ndefRes.ok || !rawBlocksHex) {
                    resolve({
                      ...ndefRes,
                      rawHex: ndefRes.rawHex || rawBlocksHex,
                    });
                    return;
                  }
                }

                // 2. Decode raw ISO-15693 NfcV memory blocks directly when available
                if (rawBlocksHex) {
                  const blockBytes = hexToBytes(rawBlocksHex);
                  const debugSummary = `native-nfcv:${blockBytes.length}B`;
                  const decoded =
                    decodeXBloomCardBytes(blockBytes, { uid }) ??
                    decodeXBloomBleRecipeBlob(blockBytes, uid);
                  if (decoded) {
                    resolve({
                      ...decoded,
                      uid: uid ?? decoded.uid,
                      rawHex: rawBlocksHex,
                      ndefDebugSummary: debugSummary,
                    });
                    return;
                  }
                  const parsed = parseXBloomSharePayload(blockBytes, uid);
                  if (parsed.ok) {
                    resolve({
                      ...parsed,
                      uid: uid ?? parsed.uid,
                      rawHex: rawBlocksHex,
                      ndefDebugSummary: debugSummary,
                    });
                    return;
                  }
                  const vaultHit = resolveVaultFallback(
                    options?.vaultLookup,
                    { uid, rawUid },
                  );
                  if (vaultHit) {
                    resolve({
                      ...vaultHit,
                      rawHex: rawBlocksHex,
                      ndefDebugSummary: debugSummary,
                    });
                    return;
                  }
                  resolve({
                    ok: false,
                    format: "iso15693-raw-non-ndef",
                    uid,
                    xid: null,
                    shareId: null,
                    shareUrl: null,
                    checksumValid: null,
                    rawHex: rawBlocksHex,
                    ndefDebugSummary: debugSummary,
                    xbloomProfile: null,
                    coffeeBagHint: {},
                    warnings: [
                      `Native ISO-15693 card scanned (UID ${uid ?? "unknown"}, ${blockBytes.length}B raw blocks).`,
                    ],
                    fallbackHint:
                      "Tap this card on top of your connected xBloom machine, snap a photo of the card label, or paste an xBloom Share URL / XID to permanently link this UID.",
                  });
                  return;
                }

                // 3. No NDEF records and no raw NfcV blocks -> fall back cleanly to UID vault / honest prompt
                resolve(
                  decodeNdefReadingEvent(
                    { serialNumber: uid ?? rawUid, message: { records: [] } },
                    { vaultLookup: options?.vaultLookup },
                  ),
                );
              }),
            );

            const startRes = await nativePlugin.startNfcScan!();
            if (startRes && startRes.ok === false) {
              throw new Error(startRes.error || "Native Android NFC reader failed to start.");
            }
          } catch (err) {
            if (settled) return;
            settled = true;
            cleanup();
            reject(err instanceof Error ? err : new Error(String(err)));
          }
        })();
      });
    }

    if (!win?.NDEFReader) {
      throw new Error(
        "Web NFC is not supported in this browser (available on Android Chrome or the BeanTelligence Android App). Paste an xBloom Share URL or Recipe JSON instead.",
      );
    }
    reader = new win.NDEFReader();
  }

  return new Promise<XBloomDecodedCardResult>((resolve, reject) => {
    let settled = false;

    const cleanup = (): void => {
      reader.removeEventListener("reading", onReading);
      reader.removeEventListener("readingerror", onReadingError);
      signal?.removeEventListener("abort", onAbort);
    };

    const onReading = (ev: WebNfcReadingEventLike): void => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(decodeNdefReadingEvent(ev, { vaultLookup: options?.vaultLookup }));
    };

    const onReadingError = (): void => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        ok: false,
        format: "iso15693-raw-non-ndef",
        uid: null,
        xid: null,
        shareId: null,
        shareUrl: null,
        checksumValid: null,
        xbloomProfile: null,
        coffeeBagHint: {},
        warnings: [
          "Browser Web NFC could not read NDEF data from this card (factory ISO-15693 cards require NDEF formatting or share-link import).",
        ],
        fallbackHint: "Paste the xBloom Share URL or exported Recipe JSON instead.",
      });
    };

    const onAbort = (): void => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("NFC scan aborted."));
    };

    reader.addEventListener("reading", onReading);
    reader.addEventListener("readingerror", onReadingError);
    signal?.addEventListener("abort", onAbort, { once: true });

    void reader.scan(signal ? { signal } : undefined).catch((err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err instanceof Error ? err : new Error(String(err)));
    });
  });
}

/**
 * Fetches recipe details from the xBloom public share endpoint for an RSA share ID or short XID.
 * For `2..8` char alphanumeric XIDs (e.g. `VER001`, `SAU012`), queries `tRecipeDetailOfPods.thtml`
 * with `adaptedModel: 2` (Studio) first and retries `adaptedModel: 1` (Original) if `recipeVo` is empty (`BT-185`).
 */
export async function fetchXBloomCloudRecipe(
  idOrXid: string,
  fetchImpl: typeof fetch | undefined = globalThis.fetch,
  timeoutMs = 0,
): Promise<XBloomDecodedCardResult> {
  const trimmed = idOrXid.trim();
  if (!trimmed || typeof fetchImpl !== "function") {
    return {
      ok: false,
      format: "unknown",
      uid: null,
      xid: null,
      shareId: null,
      shareUrl: null,
      checksumValid: null,
      xbloomProfile: null,
      coffeeBagHint: {},
      warnings: ["Cannot fetch xBloom cloud recipe without a valid ID and fetch support."],
    };
  }

  const byXid = trimmed.length >= 2 && trimmed.length <= 8 && /^[A-Za-z0-9_-]+$/.test(trimmed);
  const endpoint = byXid
    ? "https://client-api.xbloom.com/tRecipeDetailOfPods.thtml"
    : "https://client-api.xbloom.com/RecipeDetail.html";

  const runFetchJson = async (payload: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const ctrl =
      timeoutMs > 0 && typeof AbortController !== "undefined" ? new AbortController() : null;
    const timerId = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          accept: "application/json, text/plain, */*",
          "content-type": "application/json",
        },
        body: JSON.stringify(payload),
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
      if (!res.ok) {
        throw new Error(`xBloom cloud endpoint returned HTTP ${res.status}`);
      }
      return (await res.json()) as Record<string, unknown>;
    } finally {
      if (timerId !== null) clearTimeout(timerId);
    }
  };

  try {
    if (byXid) {
      for (const adaptedModel of [2, 1] as const) {
        const json = await runFetchJson({
          interfaceVersion: 19700101,
          skey: "testskey",
          xid: trimmed,
          languageType: 0,
          adaptedModel,
          isRefreshScanTime: 1,
          appVersion: "2.1.2",
        });
        const decoded = parseRecipeJsonObject(json, null);
        if (decoded) {
          return {
            ...decoded,
            xid: decoded.xid ?? trimmed.toUpperCase(),
          };
        }
      }
    } else {
      const json = await runFetchJson({
        interfaceVersion: 19700101,
        skey: "testskey",
        tableIdOfRSA: trimmed,
      });
      const decoded = parseRecipeJsonObject(json, null);
      if (decoded) return decoded;
    }

    const inferredRoaster = byXid ? resolveXBloomRoasterFromXid(trimmed) : undefined;
    return {
      ok: false,
      format: "xbloom-cloud-json",
      uid: null,
      xid: byXid ? trimmed.toUpperCase() : null,
      shareId: byXid ? null : trimmed,
      shareUrl: null,
      checksumValid: null,
      xbloomProfile: null,
      coffeeBagHint: inferredRoaster ? { roaster: inferredRoaster } : {},
      warnings: ["xBloom cloud response did not include a valid recipeVo payload."],
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const inferredRoaster = byXid ? resolveXBloomRoasterFromXid(trimmed) : undefined;
    return {
      ok: false,
      format: "xbloom-cloud-json",
      uid: null,
      xid: byXid ? trimmed.toUpperCase() : null,
      shareId: byXid ? null : trimmed,
      shareUrl: null,
      checksumValid: null,
      xbloomProfile: null,
      coffeeBagHint: inferredRoaster ? { roaster: inferredRoaster } : {},
      warnings: [`Cloud lookup unavailable (${msg}): paste exported recipe JSON or card hex instead.`],
    };
  }
}

export function createXBloomNfcController(opts?: {
  readerFactory?: () => WebNfcReaderLike;
  vaultLookup?: XBloomCardVaultLookup;
}): XBloomNfcController {
  let activeAbort: AbortController | null = null;
  let currentVaultLookup: XBloomCardVaultLookup | undefined = opts?.vaultLookup;

  return {
    isSupported(): boolean {
      return Boolean(opts?.readerFactory) || isWebNfcSupported();
    },
    setVaultLookup(lookup: XBloomCardVaultLookup | null): void {
      currentVaultLookup = lookup ?? undefined;
    },
    async scanCard(scanOpts): Promise<XBloomDecodedCardResult> {
      activeAbort?.abort();
      const ctrl = new AbortController();
      activeAbort = ctrl;

      const forwardAbort = (): void => ctrl.abort();
      scanOpts?.signal?.addEventListener("abort", forwardAbort, { once: true });

      try {
        return await scanXBloomNfcCard({
          signal: ctrl.signal,
          readerFactory: opts?.readerFactory,
          vaultLookup: scanOpts?.vaultLookup ?? currentVaultLookup,
        });
      } finally {
        scanOpts?.signal?.removeEventListener("abort", forwardAbort);
        if (activeAbort === ctrl) activeAbort = null;
      }
    },
    parseSharePayload(input): XBloomDecodedCardResult {
      const parsed = parseXBloomSharePayload(input);
      if (!parsed.xbloomProfile && parsed.xid) {
        const vaultHit = resolveVaultFallback(currentVaultLookup, { xid: parsed.xid }, parsed);
        if (vaultHit) return vaultHit;
      }
      return parsed;
    },
    encodeCardBytes(profile, encodeOpts): Uint8Array {
      return encodeXBloomCardBytes(profile, encodeOpts);
    },
    fetchCloudRecipe(idOrXid, fetchImpl, timeoutMs): Promise<XBloomDecodedCardResult> {
      return fetchXBloomCloudRecipe(idOrXid, fetchImpl, timeoutMs);
    },
    abortActiveScan(): void {
      activeAbort?.abort();
      activeAbort = null;
    },
    dispose(): void {
      activeAbort?.abort();
      activeAbort = null;
    },
  };
}
