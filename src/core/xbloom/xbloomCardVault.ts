/**
 * Lossless Physical NFC UID <-> xBloom Card Memory Vault.
 *
 * Physical factory xBloom ISO-15693 (`NfcV`) pod cards always expose their 8-byte
 * hardware `serialNumber` UID (e.g. `E0:04:01:00:55:AA:12:34`) to mobile Web NFC
 * `NDEFReader` even when raw `NfcV` memory blocks are not NDEF-formatted, or carry
 * an `xid` / `share-h5.xbloom.com` URL record.
 *
 * This pure-TS vault binds physical tag UIDs and XIDs to full `XBloomRecipeCard` +
 * `CoffeeBag` snapshots and persists losslessly inside `SavedWorkspaceSnapshot.preservedKeys`
 * under `beantelligence-xbloom-cards-v1` without altering untouched legacy user saves.
 *
 * STRICT BOUNDARY: 100% pure TypeScript. Zero DOM, zero Web NFC globals, zero UI imports.
 */

import type { CoffeeBag, XBloomRecipeCard } from '../contracts';

export const XBLOOM_CARD_VAULT_STORAGE_KEY = 'beantelligence-xbloom-cards-v1';

export interface XBloomBoundCardEntry {
  /** Canonical uppercase colon-separated hex UID (e.g. "E0:04:01:00:55:AA:12:34"). */
  uid: string;
  /** Optional up-to-7-char xBloom pod/card identifier (e.g. "BTOMNI1"). */
  xid?: string;
  /** Optional `https://share-h5.xbloom.com/?id=...` share link associated with this tag. */
  shareUrl?: string;
  card: XBloomRecipeCard;
  bag: Partial<CoffeeBag>;
  boundAt: string;
  lastScannedAt: string;
  scanCount: number;
}

/**
 * Normalize an NFC tag UID into canonical uppercase colon-separated byte pairs
 * (`"e0-04-01-00-55-aa-12-34"` or `"0xe004010055aa1234"` -> `"E0:04:01:00:55:AA:12:34"`).
 */
export function normalizeNfcUid(rawUid: string): string {
  if (!rawUid || typeof rawUid !== 'string') return '';
  const trimmed = rawUid.trim();
  if (!trimmed) return '';

  const stripped = trimmed
    .replace(/^0x/i, '')
    .replace(/[:\s._-]+/g, '')
    .toUpperCase();

  if (stripped.length >= 3 && /^[0-9A-F]+$/.test(stripped)) {
    const evenHex = stripped.length % 2 === 1 ? `0${stripped}` : stripped;
    const pairs: string[] = [];
    for (let i = 0; i < evenHex.length; i += 2) {
      pairs.push(evenHex.slice(i, i + 2));
    }
    return pairs.join(':');
  }

  return trimmed.toUpperCase();
}

function isValidCardShape(val: unknown): val is XBloomRecipeCard {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const rec = val as Record<string, unknown>;
  return (
    typeof rec['doseG'] === 'number' &&
    Number.isFinite(rec['doseG']) &&
    typeof rec['totalWaterMl'] === 'number' &&
    Number.isFinite(rec['totalWaterMl']) &&
    Array.isArray(rec['pours'])
  );
}

/**
 * Parse a stored JSON vault string safely. Never throws on malformed or corrupted JSON.
 */
export function parseXBloomCardVaultJson(
  raw: string | null | undefined,
): Record<string, XBloomBoundCardEntry> {
  if (!raw || typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const source =
      'cards' in parsed &&
      parsed['cards'] &&
      typeof parsed['cards'] === 'object' &&
      !Array.isArray(parsed['cards'])
        ? (parsed['cards'] as Record<string, unknown>)
        : (parsed as Record<string, unknown>);

    const out: Record<string, XBloomBoundCardEntry> = {};
    for (const [key, val] of Object.entries(source)) {
      if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
      const item = val as Record<string, unknown>;
      if (!isValidCardShape(item['card'])) continue;
      const uid = normalizeNfcUid(
        typeof item['uid'] === 'string' && item['uid'].trim()
          ? item['uid']
          : key,
      );
      if (!uid) continue;

      const bag =
        item['bag'] &&
        typeof item['bag'] === 'object' &&
        !Array.isArray(item['bag'])
          ? (item['bag'] as Partial<CoffeeBag>)
          : {};
      const xidRaw =
        typeof item['xid'] === 'string' && item['xid'].trim()
          ? item['xid'].trim().toUpperCase()
          : item['card'].xid || undefined;
      const shareUrl =
        typeof item['shareUrl'] === 'string' && item['shareUrl'].trim()
          ? item['shareUrl'].trim()
          : undefined;
      const boundAt =
        typeof item['boundAt'] === 'string' && item['boundAt'].trim()
          ? item['boundAt']
          : '2026-12-30T00:00:00.000Z';
      const lastScannedAt =
        typeof item['lastScannedAt'] === 'string' && item['lastScannedAt'].trim()
          ? item['lastScannedAt']
          : boundAt;
      const scanCount =
        typeof item['scanCount'] === 'number' &&
        Number.isFinite(item['scanCount']) &&
        item['scanCount'] >= 1
          ? Math.round(item['scanCount'])
          : 1;

      out[uid] = {
        uid,
        ...(xidRaw ? { xid: xidRaw } : {}),
        ...(shareUrl ? { shareUrl } : {}),
        card: item['card'],
        bag,
        boundAt,
        lastScannedAt,
        scanCount,
      };
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Deterministically serialize the xBloom card vault to JSON with sorted UID keys.
 */
export function serializeXBloomCardVaultJson(
  vault: Record<string, XBloomBoundCardEntry>,
): string {
  const ordered: Record<string, XBloomBoundCardEntry> = {};
  for (const key of Object.keys(vault).sort()) {
    const entry = vault[key];
    if (!entry) continue;
    const normUid = normalizeNfcUid(entry.uid || key);
    if (!normUid) continue;
    ordered[normUid] = { ...entry, uid: normUid };
  }
  return JSON.stringify(ordered);
}

export interface UpsertXBloomBoundCardInput {
  uid: string;
  card: XBloomRecipeCard;
  bag?: Partial<CoffeeBag>;
  xid?: string;
  shareUrl?: string;
  nowIso?: string;
  /** When true, increments `scanCount` on existing bound cards (default true). */
  incrementScan?: boolean;
}

/**
 * Insert or update a bound physical NFC UID -> xBloom card entry immutably.
 */
export function upsertXBloomBoundCard(
  vault: Record<string, XBloomBoundCardEntry>,
  input: UpsertXBloomBoundCardInput,
): Record<string, XBloomBoundCardEntry> {
  const uid = normalizeNfcUid(input.uid);
  if (!uid) {
    throw new Error('Cannot bind xBloom NFC card: UID is empty.');
  }
  const nowIso = input.nowIso ?? new Date().toISOString();
  const prev = vault[uid];
  const resolvedXid = (input.xid ?? input.card.xid ?? prev?.xid ?? '')
    .trim()
    .toUpperCase();
  const resolvedShareUrl = (input.shareUrl ?? prev?.shareUrl ?? '').trim();
  const shouldIncrement = input.incrementScan ?? true;

  const nextEntry: XBloomBoundCardEntry = {
    uid,
    ...(resolvedXid ? { xid: resolvedXid } : {}),
    ...(resolvedShareUrl ? { shareUrl: resolvedShareUrl } : {}),
    card: input.card,
    bag: input.bag ?? prev?.bag ?? {},
    boundAt: prev?.boundAt ?? nowIso,
    lastScannedAt: nowIso,
    scanCount: prev
      ? prev.scanCount + (shouldIncrement ? 1 : 0)
      : 1,
  };

  return {
    ...vault,
    [uid]: nextEntry,
  };
}

/**
 * Look up a bound xBloom card by physical NFC UID first, falling back to XID match.
 */
export function lookupXBloomCardByUidOrXid(
  vault: Record<string, XBloomBoundCardEntry>,
  query: { uid?: string; xid?: string },
): XBloomBoundCardEntry | null {
  if (query.uid) {
    const normUid = normalizeNfcUid(query.uid);
    if (normUid && vault[normUid]) {
      return vault[normUid]!;
    }
  }
  if (query.xid && query.xid.trim()) {
    const targetXid = query.xid.trim().toUpperCase();
    for (const key of Object.keys(vault).sort()) {
      const entry = vault[key]!;
      if (
        entry.xid?.toUpperCase() === targetXid ||
        entry.card.xid.toUpperCase() === targetXid
      ) {
        return entry;
      }
    }
  }
  return null;
}

/**
 * Remove a bound NFC card by UID immutably.
 */
export function removeXBloomBoundCard(
  vault: Record<string, XBloomBoundCardEntry>,
  uid: string,
): Record<string, XBloomBoundCardEntry> {
  const normUid = normalizeNfcUid(uid);
  if (!normUid || !Object.prototype.hasOwnProperty.call(vault, normUid)) {
    return { ...vault };
  }
  const next: Record<string, XBloomBoundCardEntry> = {};
  for (const [k, v] of Object.entries(vault)) {
    if (k !== normUid) next[k] = v;
  }
  return next;
}
