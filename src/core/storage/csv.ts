/**
 * Pure TypeScript RFC-4180 CSV parser & serializer.
 *
 * Guarantees:
 * - Preserves UTF-8 BOM detection & optional emission.
 * - Preserves multiline quoted fields (embedded LF / CRLF).
 * - Preserves doubled double-quotes (`""`).
 * - Preserves leading/trailing spaces inside cells verbatim (zero silent trimming).
 * - Handles CRLF (`\r\n`) and LF (`\n`) cleanly.
 */

export interface ParsedCsvTable {
  headers: string[];
  rows: string[][];
  hasBom: boolean;
  lineEnding: '\r\n' | '\n';
}

export interface SerializeCsvOptions {
  bom?: boolean;
  lineEnding?: '\r\n' | '\n';
  trailingNewline?: boolean;
}

const UTF8_BOM = '\uFEFF';

/**
 * Parse an RFC-4180 CSV string into raw headers and string[][] data rows.
 * Empty trailing lines are ignored, while empty cells within data rows are preserved.
 */
export function parseCsv(input: string): ParsedCsvTable {
  if (!input) {
    return { headers: [], rows: [], hasBom: false, lineEnding: '\r\n' };
  }

  const hasBom = input.charCodeAt(0) === 0xfeff;
  const text = hasBom ? input.slice(1) : input;

  // Detect dominant line ending outside quoted fields (fallback CRLF for legacy parity)
  let crlfCount = 0;
  let lfOnlyCount = 0;

  const allRows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < text.length && text[i + 1] === '"') {
          currentCell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"' && currentCell.length === 0) {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell);
      currentCell = '';
    } else if (ch === '\r') {
      if (i + 1 < text.length && text[i + 1] === '\n') {
        crlfCount++;
        i++;
      } else {
        lfOnlyCount++;
      }
      currentRow.push(currentCell);
      allRows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else if (ch === '\n') {
      lfOnlyCount++;
      currentRow.push(currentCell);
      allRows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    allRows.push(currentRow);
  }

  // Drop completely empty lines and Excel/Numbers comma-only empty footer rows (`,,,,,,`),
  // while preserving any row that contains at least one non-empty cell (including single-space `' '`).
  const nonEmptyRows = allRows.filter((r) => r.some((c) => c !== ''));

  const lineEnding: '\r\n' | '\n' =
    lfOnlyCount > crlfCount ? '\n' : '\r\n';

  if (nonEmptyRows.length === 0) {
    return { headers: [], rows: [], hasBom, lineEnding };
  }

  const headers = nonEmptyRows[0] ?? [];
  const dataRows = nonEmptyRows.slice(1);

  return {
    headers,
    rows: dataRows,
    hasBom,
    lineEnding,
  };
}

/**
 * Parse a CSV string into an array of header -> value record objects.
 */
export function parseCsvObjects(input: string): {
  headers: string[];
  records: Record<string, string>[];
  hasBom: boolean;
  lineEnding: '\r\n' | '\n';
} {
  const table = parseCsv(input);
  const records: Record<string, string>[] = table.rows.map((row) => {
    const rec: Record<string, string> = {};
    for (let i = 0; i < table.headers.length; i++) {
      const key = table.headers[i];
      if (key !== undefined) {
        rec[key] = row[i] ?? '';
      }
    }
    return rec;
  });

  return {
    headers: table.headers,
    records,
    hasBom: table.hasBom,
    lineEnding: table.lineEnding,
  };
}

/**
 * Escape a single CSV cell per RFC-4180.
 */
export function escapeCsvCell(value: string): string {
  const s = value ?? '';
  if (
    s.includes(',') ||
    s.includes('"') ||
    s.includes('\n') ||
    s.includes('\r')
  ) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Serialize headers and string[][] rows (or Record<string, string>[]) into RFC-4180 CSV.
 */
export function serializeCsv(
  headers: readonly string[],
  rows: readonly (readonly string[] | Record<string, string>)[],
  options: SerializeCsvOptions = {},
): string {
  const bom = options.bom ?? true;
  const lineEnding = options.lineEnding ?? '\r\n';
  const trailingNewline = options.trailingNewline ?? false;

  const lines: string[] = [];
  lines.push(headers.map((h) => escapeCsvCell(h)).join(','));

  for (const row of rows) {
    if (Array.isArray(row)) {
      const cells: string[] = [];
      for (let i = 0; i < headers.length; i++) {
        cells.push(escapeCsvCell(row[i] ?? ''));
      }
      lines.push(cells.join(','));
    } else {
      const rec = row as Record<string, string>;
      lines.push(headers.map((h) => escapeCsvCell(rec[h] ?? '')).join(','));
    }
  }

  let body = lines.join(lineEnding);
  if (trailingNewline && body.length > 0) {
    body += lineEnding;
  }
  return bom ? UTF8_BOM + body : body;
}
