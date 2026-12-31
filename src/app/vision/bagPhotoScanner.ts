import { parseCoffeeAiResponse } from "../../core/index.ts";
import type { CoffeeBag } from "../../core/index.ts";

export interface BagPhotoScanResult {
  readonly previewDataUrl: string;
  readonly extractedText: string;
  readonly parsedBag: Partial<CoffeeBag> | null;
  readonly detectedXbloomUrl?: string | null;
  readonly methodUsed: string;
  readonly guidance: string;
}

export interface ScanCoffeeBagPhotoOptions {
  readonly quickLineParser?: (rawLine: string) => CoffeeBag | null;
}

interface DetectedBarcodeLike {
  readonly rawValue?: string;
}

interface BarcodeDetectorLike {
  detect(source: unknown): Promise<readonly DetectedBarcodeLike[]>;
}

interface BarcodeDetectorCtorLike {
  new (options?: { readonly formats?: readonly string[] }): BarcodeDetectorLike;
}

interface DetectedTextLike {
  readonly rawValue?: string;
}

interface TextDetectorLike {
  detect(source: unknown): Promise<readonly DetectedTextLike[]>;
}

interface TextDetectorCtorLike {
  new (): TextDetectorLike;
}

const MAX_PREVIEW_DIM_PX = 1200;
const MAX_FALLBACK_DATA_URL_BYTES = 2_400_000;
const XBLOOM_URL_RE =
  /(?:https?:\/\/[^\s"'<>]*xbloom\.com[^\s"'<>]*|xbloom:\/\/[^\s"'<>]+|https?:\/\/[^\s"'<>]*[?&]xid=[a-z0-9_-]{3,16}[^\s"'<>]*)/i;
const CAMERA_FILENAME_NOISE_RE =
  /^(?:img|pxl|dsc|dsci|mvimg|vid|photo|image|picture|pic|capture|screenshot|screen\s*shot|scan|unnamed|file|camera|whatsapp\s*image|signal)[_\-\s0-9]*$/i;

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof globalThis.btoa === "function") {
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
      binary += String.fromCharCode(...slice);
    }
    return globalThis.btoa(binary);
  }
  const bufCtor = (globalThis as { Buffer?: { from(data: Uint8Array): { toString(enc: string): string } } }).Buffer;
  if (bufCtor) {
    return bufCtor.from(bytes).toString("base64");
  }
  return "";
}

async function readFileBytesSafe(file: File): Promise<Uint8Array> {
  try {
    if (typeof file.arrayBuffer === "function") {
      const buf = await file.arrayBuffer();
      return new Uint8Array(buf);
    }
  } catch {
    // Fall back to FileReader below
  }
  if (typeof FileReader !== "undefined") {
    return new Promise<Uint8Array>((resolve) => {
      try {
        const reader = new FileReader();
        reader.onload = () => {
          if (reader.result instanceof ArrayBuffer) {
            resolve(new Uint8Array(reader.result));
          } else {
            resolve(new Uint8Array(0));
          }
        };
        reader.onerror = () => resolve(new Uint8Array(0));
        reader.readAsArrayBuffer(file);
      } catch {
        resolve(new Uint8Array(0));
      }
    });
  }
  return new Uint8Array(0);
}

async function decodeImageBitmapSafe(file: File): Promise<ImageBitmap | null> {
  const createBitmap = (
    globalThis as { createImageBitmap?: (source: Blob) => Promise<ImageBitmap> }
  ).createImageBitmap;
  if (typeof createBitmap !== "function") return null;
  try {
    return await createBitmap(file);
  } catch {
    return null;
  }
}

function buildDownscaledPreviewFromBitmap(bitmap: ImageBitmap): string {
  try {
    const srcW = Math.max(1, bitmap.width || 1);
    const srcH = Math.max(1, bitmap.height || 1);
    const scale = Math.min(1, MAX_PREVIEW_DIM_PX / Math.max(srcW, srcH));
    const dstW = Math.max(1, Math.round(srcW * scale));
    const dstH = Math.max(1, Math.round(srcH * scale));

    const doc = globalThis.document;
    if (!doc || typeof doc.createElement !== "function") return "";
    const canvas = doc.createElement("canvas");
    canvas.width = dstW;
    canvas.height = dstH;
    const ctx = canvas.getContext?.("2d");
    if (!ctx) return "";
    ctx.drawImage(bitmap, 0, 0, dstW, dstH);
    const url = canvas.toDataURL("image/jpeg", 0.82);
    return url.startsWith("data:image/") ? url : "";
  } catch {
    return "";
  }
}

function buildFallbackPreviewDataUrl(file: File, bytes: Uint8Array): string {
  if (bytes.length > 0 && bytes.length <= MAX_FALLBACK_DATA_URL_BYTES) {
    const mime = file.type && file.type.startsWith("image/") ? file.type : "image/jpeg";
    const encoded = bytesToBase64(bytes);
    if (encoded) {
      return `data:${mime};base64,${encoded}`;
    }
  }
  try {
    if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
      return URL.createObjectURL(file);
    }
  } catch {
    // ignore URL creation failure
  }
  return "";
}

function decodeLatin1OrUtf8(bytes: Uint8Array): string {
  try {
    if (typeof TextDecoder !== "undefined") {
      return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    }
  } catch {
    // fall through
  }
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i]!;
    out += b >= 32 && b <= 126 ? String.fromCharCode(b) : b === 10 || b === 13 ? "\n" : " ";
  }
  return out;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
    0
  );
}

function extractPngTextChunks(bytes: Uint8Array): string[] {
  if (
    bytes.length < 24 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47 ||
    bytes[4] !== 0x0d ||
    bytes[5] !== 0x0a ||
    bytes[6] !== 0x1a ||
    bytes[7] !== 0x0a
  ) {
    return [];
  }

  const found: string[] = [];
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = readUint32BE(bytes, offset);
    const type = String.fromCharCode(
      bytes[offset + 4]!,
      bytes[offset + 5]!,
      bytes[offset + 6]!,
      bytes[offset + 7]!,
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) break;

    if (type === "tEXt" && length > 0) {
      const slice = bytes.subarray(dataStart, dataEnd);
      const sepIdx = slice.indexOf(0);
      const rawText =
        sepIdx >= 0
          ? decodeLatin1OrUtf8(slice.subarray(sepIdx + 1))
          : decodeLatin1OrUtf8(slice);
      const clean = rawText.split("\0").join("").trim();
      if (clean.length >= 2) found.push(clean);
    } else if (type === "iTXt" && length > 5) {
      const slice = bytes.subarray(dataStart, dataEnd);
      const nul1 = slice.indexOf(0);
      if (nul1 >= 0 && nul1 + 2 < slice.length) {
        const compressionFlag = slice[nul1 + 1];
        if (compressionFlag === 0) {
          const nul2 = slice.indexOf(0, nul1 + 3);
          const nul3 = nul2 >= 0 ? slice.indexOf(0, nul2 + 1) : -1;
          if (nul3 >= 0 && nul3 + 1 < slice.length) {
            const clean = decodeLatin1OrUtf8(slice.subarray(nul3 + 1))
              .split("\0")
              .join("")
              .trim();
            if (clean.length >= 2) found.push(clean);
          }
        }
      }
    }

    offset = dataEnd + 4;
    if (type === "IEND") break;
  }

  return found;
}

function extractJpegTextSegments(bytes: Uint8Array): string[] {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return [];
  }

  const found: string[] = [];
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1]!;
    if (marker === 0xd9 || marker === 0xda) break; // EOI or Start of Scan
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const segLen = ((bytes[offset + 2]! << 8) | bytes[offset + 3]!) >>> 0;
    if (segLen < 2 || offset + 2 + segLen > bytes.length) break;

    const payload = bytes.subarray(offset + 4, offset + 2 + segLen);
    if (marker === 0xfe) {
      // JPEG COM comment segment
      const comment = decodeLatin1OrUtf8(payload).split("\0").join("").trim();
      if (comment.length >= 3) found.push(comment);
    } else if (marker === 0xe1) {
      const text = decodeLatin1OrUtf8(payload);
      // Extract XMP <dc:description> / <dc:title> or embedded xBloom URLs cleanly
      const xmpMatches = text.match(/<rdf:li[^>]*>([^<]{3,320})<\/rdf:li>/gi) ?? [];
      for (const m of xmpMatches) {
        const inner = m.replace(/<[^>]+>/g, "").trim();
        if (inner.length >= 3) found.push(inner);
      }
      const xbloomMatch = text.match(XBLOOM_URL_RE);
      if (xbloomMatch?.[0]) {
        found.push(xbloomMatch[0]);
      }
    }

    offset += 2 + segLen;
  }

  return found;
}

function extractReadableFilenameHint(fileName: string): string {
  const base = fileName
    .replace(/^.*[\\/]/, "")
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!base || base.length < 3) return "";
  if (CAMERA_FILENAME_NOISE_RE.test(base)) return "";
  // Ignore timestamp-heavy names like "20260412 064512"
  const lettersOnly = base.replace(/[^a-z]/gi, "");
  if (lettersOnly.length < 4) return "";
  return base;
}

function detectXbloomUrlInText(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(XBLOOM_URL_RE);
  if (urlMatch?.[0]) {
    return urlMatch[0].replace(/[),.;]+$/, "");
  }
  return null;
}

async function runNativeBarcodeDetection(source: unknown): Promise<string[]> {
  const ctor = (globalThis as { BarcodeDetector?: BarcodeDetectorCtorLike }).BarcodeDetector;
  if (typeof ctor !== "function" || !source) return [];

  let detector: BarcodeDetectorLike;
  try {
    detector = new ctor({
      formats: ["qr_code", "ean_13", "ean_8", "upc_a", "upc_e", "code_128"],
    });
  } catch {
    try {
      detector = new ctor();
    } catch {
      return [];
    }
  }

  try {
    const items = await detector.detect(source);
    return items
      .map((item) => (typeof item.rawValue === "string" ? item.rawValue.trim() : ""))
      .filter((val) => val.length > 0);
  } catch {
    return [];
  }
}

async function runNativeTextDetection(source: unknown): Promise<string[]> {
  const ctor = (globalThis as { TextDetector?: TextDetectorCtorLike }).TextDetector;
  if (typeof ctor !== "function" || !source) return [];
  try {
    const detector = new ctor();
    const blocks = await detector.detect(source);
    return blocks
      .map((b) => (typeof b.rawValue === "string" ? b.rawValue.trim() : ""))
      .filter((val) => val.length > 0);
  } catch {
    return [];
  }
}

function hasMeaningfulBagFields(bag: Partial<CoffeeBag> | null): bag is Partial<CoffeeBag> {
  if (!bag) return false;
  return Boolean(
    (bag.name && bag.name.trim()) ||
      (bag.roaster && bag.roaster.trim()) ||
      (bag.origin && bag.origin.trim()) ||
      (bag.bagNotes && bag.bagNotes.length > 0) ||
      (bag.process && bag.process !== "unknown") ||
      (bag.roastLevel && bag.roastLevel !== "unknown"),
  );
}

/**
 * Zero-CDN 4-Tier Bag Photo Camera & Label Reader (`BT-130` / `BT-135`).
 *
 * Tier 1: Canvas `<= 1200px` preview data URL (with raw base64 / object URL fallback).
 * Tier 2: Native `BarcodeDetector` (auto-routes xBloom QR share links).
 * Tier 3: Native `TextDetector` OCR when supported by the browser.
 * Tier 4: Pure-JS PNG `tEXt`/`iTXt`, JPEG `COM`/XMP metadata, and readable filename heuristics
 *         fed through Core's `parseCoffeeAiResponse` (+ optional `quickLineParser` fallback).
 *
 * 100% offline, zero external scripts, never throws on Safari, Firefox, or Happy-DOM.
 */
export async function scanCoffeeBagPhoto(
  file: File,
  options: ScanCoffeeBagPhotoOptions = {},
): Promise<BagPhotoScanResult> {
  const bytes = await readFileBytesSafe(file);
  const bitmap = await decodeImageBitmapSafe(file);
  let previewDataUrl = "";
  const methods: string[] = [];
  const extractedParts: string[] = [];
  let detectedXbloomUrl: string | null = null;

  try {
    previewDataUrl =
      (bitmap ? buildDownscaledPreviewFromBitmap(bitmap) : "") ||
      buildFallbackPreviewDataUrl(file, bytes);

    const detectorSource: unknown = bitmap ?? file;

    // Tier 2: Native Barcode / QR Detection
    const barcodeValues = await runNativeBarcodeDetection(detectorSource);
    if (barcodeValues.length > 0) {
      methods.push("barcode-detector");
      for (const raw of barcodeValues) {
        const xb = detectXbloomUrlInText(raw);
        if (xb && !detectedXbloomUrl) {
          detectedXbloomUrl = xb;
        }
        extractedParts.push(raw);
      }
    }

    // Tier 3: Native On-Device TextDetector OCR
    const ocrLines = await runNativeTextDetection(detectorSource);
    if (ocrLines.length > 0) {
      methods.push("text-detector");
      extractedParts.push(ocrLines.join("\n"));
    }
  } finally {
    try {
      bitmap?.close?.();
    } catch {
      // ignore bitmap close errors
    }
  }

  // Tier 4A: Pure-JS PNG tEXt/iTXt & JPEG COM/XMP metadata
  const metadataTexts = [...extractPngTextChunks(bytes), ...extractJpegTextSegments(bytes)];
  if (metadataTexts.length > 0) {
    methods.push("image-metadata");
    for (const chunk of metadataTexts) {
      const xb = detectXbloomUrlInText(chunk);
      if (xb && !detectedXbloomUrl) {
        detectedXbloomUrl = xb;
      }
      extractedParts.push(chunk);
    }
  }

  // Tier 4B: Clean filename hint (only if it has meaningful coffee words)
  const filenameHint = extractReadableFilenameHint(file.name || "");
  if (filenameHint) {
    methods.push("filename-hint");
    extractedParts.push(filenameHint);
  }

  const extractedText = extractedParts
    .map((part) => part.trim())
    .filter((part, idx, arr) => part.length > 0 && arr.indexOf(part) === idx)
    .join("\n");

  if (!detectedXbloomUrl && extractedText) {
    detectedXbloomUrl = detectXbloomUrlInText(extractedText);
  }

  let parsedBag: Partial<CoffeeBag> | null = null;
  if (extractedText) {
    const parsed = parseCoffeeAiResponse(extractedText);
    if (hasMeaningfulBagFields(parsed.bag)) {
      parsedBag = { ...parsed.bag };
    }
    const firstUsefulLine =
      extractedText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length >= 3 && !XBLOOM_URL_RE.test(line)) ?? "";
    if (firstUsefulLine && options.quickLineParser) {
      const quickBag = options.quickLineParser(firstUsefulLine);
      if (quickBag) {
        if (!parsedBag) {
          parsedBag = {
            roaster: quickBag.roaster,
            name: quickBag.name,
            origin: quickBag.origin,
            roastLevel: quickBag.roastLevel,
            process: quickBag.process,
            bagNotes: [...quickBag.bagNotes],
            elevationClass: quickBag.elevationClass,
            decaf: quickBag.decaf,
            blend: quickBag.blend,
          };
        } else {
          parsedBag = {
            ...parsedBag,
            name: parsedBag.name?.trim() ? parsedBag.name : quickBag.name,
            roaster: parsedBag.roaster?.trim() ? parsedBag.roaster : quickBag.roaster,
            origin: parsedBag.origin?.trim() ? parsedBag.origin : quickBag.origin,
          };
        }
      }
    } else if (parsedBag && !parsedBag.name?.trim() && firstUsefulLine) {
      parsedBag = { ...parsedBag, name: firstUsefulLine.slice(0, 72) };
    }
  }

  const methodUsed = methods.length > 0 ? methods.join("+") : "preview-only";

  let guidance: string;
  if (detectedXbloomUrl) {
    guidance =
      "Found an xBloom recipe QR code on this bag! Loading your xBloom recipe card automatically.";
  } else if (parsedBag && hasMeaningfulBagFields(parsedBag)) {
    guidance =
      "We read your bag photo and filled in what we spotted. Give the card a quick glance and tap Save.";
  } else {
    guidance =
      "Photo loaded onto your bag card! If your browser could not read text from the label, use your phone's Live Text or Lens to copy the label, or just type the bag name above.";
  }

  return {
    previewDataUrl,
    extractedText,
    parsedBag,
    detectedXbloomUrl,
    methodUsed,
    guidance,
  };
}
