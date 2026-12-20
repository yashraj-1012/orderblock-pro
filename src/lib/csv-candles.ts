import type { Candle } from "./order-block";

export type CsvParseResult = {
  candles: Candle[];
  warnings: string[];
};

function splitCsvLine(line: string, lineNumber: number): string[] {
  const fields: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        field += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      fields.push(field.trim());
      field = "";
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error(`CSV line ${lineNumber}: unclosed quoted field.`);
  fields.push(field.trim());
  return fields;
}

function parseTimestamp(value: string, lineNumber: number): number {
  const numeric = Number(value);
  const timestamp = value !== "" && Number.isFinite(numeric)
    ? (numeric < 100_000_000_000 ? numeric * 1000 : numeric)
    : Date.parse(value);
  if (!Number.isFinite(timestamp)) {
    throw new Error(`CSV line ${lineNumber}: invalid timestamp/date "${value}".`);
  }
  return timestamp;
}

/**
 * Parse comma-separated OHLCV data. Required headers: timestamp (or date), open,
 * high, low, close. Volume is optional. Rows must be chronological and unique.
 */
export function parseCandlesCsv(csv: string): CsvParseResult {
  const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length < 2) throw new Error("CSV must contain a header and at least one candle row.");

  const headers = splitCsvLine(lines[0], 1).map((header) => header.toLowerCase().trim());
  const timestampColumn = headers.includes("timestamp") ? "timestamp" : "date";
  const required = [timestampColumn, "open", "high", "low", "close"];
  const missing = required.filter((header) => !headers.includes(header));
  if (missing.length) throw new Error(`CSV is missing required column(s): ${missing.join(", ")}.`);

  const index = (name: string) => headers.indexOf(name);
  const candles: Candle[] = [];
  const warnings: string[] = [];

  for (let row = 1; row < lines.length; row += 1) {
    const lineNumber = row + 1;
    const values = splitCsvLine(lines[row], lineNumber);
    if (values.length !== headers.length) {
      throw new Error(`CSV line ${lineNumber}: expected ${headers.length} columns, found ${values.length}.`);
    }
    const timestamp = parseTimestamp(values[index(timestampColumn)], lineNumber);
    const number = (name: string): number => {
      const raw = values[index(name)];
      const parsed = Number(raw);
      if (raw === "" || !Number.isFinite(parsed)) {
        throw new Error(`CSV line ${lineNumber}: invalid ${name} value "${raw}".`);
      }
      return parsed;
    };
    const open = number("open");
    const high = number("high");
    const low = number("low");
    const close = number("close");
    const volume = headers.includes("volume") && values[index("volume")] !== ""
      ? number("volume")
      : undefined;

    if (high < Math.max(open, close, low) || low > Math.min(open, close, high)) {
      throw new Error(`CSV line ${lineNumber}: invalid OHLC range.`);
    }
    if (volume !== undefined && volume < 0) {
      throw new Error(`CSV line ${lineNumber}: volume cannot be negative.`);
    }
    if (candles.length && timestamp <= candles[candles.length - 1].timestamp) {
      throw new Error(`CSV line ${lineNumber}: timestamps must be strictly increasing; sort and remove duplicates.`);
    }
    candles.push({ timestamp, open, high, low, close, ...(volume === undefined ? {} : { volume }) });
  }

  if (!headers.includes("volume")) warnings.push("No volume column found; volume-based analysis will be unavailable.");
  else if (candles.some((candle) => candle.volume === undefined)) warnings.push("Some rows have blank volume values.");
  return { candles, warnings };
}
