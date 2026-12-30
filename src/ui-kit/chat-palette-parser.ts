export type PaletteTone = "neutral" | "accent" | "success" | "warning" | "danger";
export type CalloutTone = "info" | "warn" | "success" | "danger";

export interface QuickReplyOption {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly recommended?: boolean;
}

export interface QuickRepliesBlock {
  readonly type: "quick_replies";
  readonly prompt?: string;
  readonly options: readonly QuickReplyOption[];
}

export interface PillStripItem {
  readonly label: string;
  readonly value?: string;
  readonly tone?: PaletteTone;
}

export interface PillStripBlock {
  readonly type: "pill_strip";
  readonly title?: string;
  readonly items: readonly PillStripItem[];
}

export interface LinkCardItem {
  readonly title: string;
  readonly url: string;
  readonly description?: string;
  readonly domain?: string;
}

export interface LinkCardsBlock {
  readonly type: "link_cards";
  readonly title?: string;
  readonly items: readonly LinkCardItem[];
}

export interface MetricStripItem {
  readonly label: string;
  readonly value: string;
  readonly delta?: string;
  readonly tone?: PaletteTone;
}

export interface MetricStripBlock {
  readonly type: "metric_strip";
  readonly title?: string;
  readonly items: readonly MetricStripItem[];
}

export interface StatusCardItem {
  readonly title: string;
  readonly status: string;
  readonly detail?: string;
  readonly tone?: PaletteTone;
}

export interface StatusCardsBlock {
  readonly type: "status_cards";
  readonly title?: string;
  readonly items: readonly StatusCardItem[];
}

export interface ComparisonCell {
  readonly label: string;
  readonly url?: string;
}

export interface ComparisonTableRow {
  readonly cells: readonly ComparisonCell[];
}

export interface ComparisonTableBlock {
  readonly type: "comparison_table";
  readonly title?: string;
  readonly columns: readonly string[];
  readonly rows: readonly ComparisonTableRow[];
}

export interface CalloutBlock {
  readonly type: "callout";
  readonly tone: CalloutTone;
  readonly title?: string;
  readonly body: string;
}

export interface MediaCarouselItem {
  readonly kind: "image" | "video";
  readonly src: string;
  readonly alt: string;
  readonly caption?: string;
}

export interface MediaCarouselBlock {
  readonly type: "media_carousel";
  readonly title?: string;
  readonly items: readonly MediaCarouselItem[];
}

export type ChatPaletteBlock =
  | QuickRepliesBlock
  | PillStripBlock
  | LinkCardsBlock
  | MetricStripBlock
  | StatusCardsBlock
  | ComparisonTableBlock
  | CalloutBlock
  | MediaCarouselBlock;

export type ChatContentSegment =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "palette"; readonly blocks: readonly ChatPaletteBlock[] }
  | { readonly kind: "fallback"; readonly label: string };

const SAFE_PROTOCOLS = new Set(["https:", "http:"]);
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const FENCED_PALETTE_RE = /```(?:gl-ui|ui-kit)\s*\r?\n([\s\S]*?)```/g;

export function sanitizeSafeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHAR_RE.test(trimmed)) return null;
  if (trimmed.startsWith("/")) {
    return trimmed.startsWith("//") || trimmed.startsWith("/\\") ? null : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (!SAFE_PROTOCOLS.has(parsed.protocol)) return null;
    if (parsed.username !== "" || parsed.password !== "") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isExternalUrl(safeUrl: string): boolean {
  return safeUrl.startsWith("https://") || safeUrl.startsWith("http://");
}

export function extractDomain(safeUrl: string): string {
  if (!isExternalUrl(safeUrl)) return "local";
  try {
    return new URL(safeUrl).hostname;
  } catch {
    return "";
  }
}

function toFieldMap(value: unknown): ReadonlyMap<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return new Map<string, unknown>(Object.entries(value));
}

function readString(map: ReadonlyMap<string, unknown>, key: string): string {
  const val = map.get(key);
  return typeof val === "string" ? val.trim() : "";
}

function readOptionalString(map: ReadonlyMap<string, unknown>, key: string): string | undefined {
  const val = readString(map, key);
  return val.length > 0 ? val : undefined;
}

function readTone(map: ReadonlyMap<string, unknown>, key: string): PaletteTone {
  const raw = readString(map, key);
  if (raw === "accent" || raw === "success" || raw === "warning" || raw === "danger") return raw;
  return "neutral";
}

function readCalloutTone(map: ReadonlyMap<string, unknown>): CalloutTone {
  const raw = readString(map, "tone");
  if (raw === "warn" || raw === "warning") return "warn";
  if (raw === "success" || raw === "danger") return raw;
  return "info";
}

function decodeQuickReplies(map: ReadonlyMap<string, unknown>): QuickRepliesBlock | null {
  const rawOptions = map.get("options");
  if (!Array.isArray(rawOptions)) return null;
  const options: QuickReplyOption[] = [];
  for (let i = 0; i < rawOptions.length && options.length < 8; i += 1) {
    const item = toFieldMap(rawOptions[i]);
    if (!item) continue;
    const label = readString(item, "label");
    if (!label) continue;
    const value = readString(item, "value") || label;
    const id = readString(item, "id") || `opt-${i}`;
    options.push({ id, label, value, recommended: item.get("recommended") === true });
  }
  if (options.length === 0) return null;
  return { type: "quick_replies", prompt: readOptionalString(map, "prompt"), options };
}

function decodePillStrip(map: ReadonlyMap<string, unknown>): PillStripBlock | null {
  const rawItems = map.get("items");
  if (!Array.isArray(rawItems)) return null;
  const items: PillStripItem[] = [];
  for (let i = 0; i < rawItems.length && items.length < 10; i += 1) {
    const item = toFieldMap(rawItems[i]);
    if (!item) continue;
    const label = readString(item, "label");
    if (!label) continue;
    items.push({
      label,
      value: readOptionalString(item, "value"),
      tone: readTone(item, "tone"),
    });
  }
  if (items.length === 0) return null;
  return { type: "pill_strip", title: readOptionalString(map, "title"), items };
}

function decodeLinkCards(map: ReadonlyMap<string, unknown>): LinkCardsBlock | null {
  const rawItems = map.get("items");
  if (!Array.isArray(rawItems)) return null;
  const items: LinkCardItem[] = [];
  for (let i = 0; i < rawItems.length && items.length < 8; i += 1) {
    const item = toFieldMap(rawItems[i]);
    if (!item) continue;
    const title = readString(item, "title");
    const url = readString(item, "url");
    if (!title || !url) continue;
    items.push({
      title,
      url,
      description: readOptionalString(item, "description"),
      domain: readOptionalString(item, "domain"),
    });
  }
  if (items.length === 0) return null;
  return { type: "link_cards", title: readOptionalString(map, "title"), items };
}

function decodeMetricStrip(map: ReadonlyMap<string, unknown>): MetricStripBlock | null {
  const rawItems = map.get("items");
  if (!Array.isArray(rawItems)) return null;
  const items: MetricStripItem[] = [];
  for (let i = 0; i < rawItems.length && items.length < 6; i += 1) {
    const item = toFieldMap(rawItems[i]);
    if (!item) continue;
    const label = readString(item, "label");
    const value = readString(item, "value");
    if (!label || !value) continue;
    items.push({
      label,
      value,
      delta: readOptionalString(item, "delta"),
      tone: readTone(item, "tone"),
    });
  }
  if (items.length === 0) return null;
  return { type: "metric_strip", title: readOptionalString(map, "title"), items };
}

function decodeStatusCards(map: ReadonlyMap<string, unknown>): StatusCardsBlock | null {
  const rawItems = map.get("items");
  if (!Array.isArray(rawItems)) return null;
  const items: StatusCardItem[] = [];
  for (let i = 0; i < rawItems.length && items.length < 8; i += 1) {
    const item = toFieldMap(rawItems[i]);
    if (!item) continue;
    const title = readString(item, "title");
    const status = readString(item, "status");
    if (!title || !status) continue;
    items.push({
      title,
      status,
      detail: readOptionalString(item, "detail"),
      tone: readTone(item, "tone"),
    });
  }
  if (items.length === 0) return null;
  return { type: "status_cards", title: readOptionalString(map, "title"), items };
}

function decodeComparisonCell(raw: unknown): ComparisonCell {
  if (typeof raw === "string") return { label: raw.trim() };
  const map = toFieldMap(raw);
  if (!map) return { label: "" };
  return {
    label: readString(map, "label") || readString(map, "text"),
    url: readOptionalString(map, "url"),
  };
}

function decodeComparisonTable(map: ReadonlyMap<string, unknown>): ComparisonTableBlock | null {
  const rawCols = map.get("columns");
  const rawRows = map.get("rows");
  if (!Array.isArray(rawCols) || !Array.isArray(rawRows)) return null;
  const columns = rawCols.filter((c): c is string => typeof c === "string" && c.trim().length > 0).map((c) => c.trim());
  if (columns.length === 0) return null;
  const rows: ComparisonTableRow[] = [];
  for (let i = 0; i < rawRows.length && rows.length < 16; i += 1) {
    const rowObj = toFieldMap(rawRows[i]);
    const cellList = Array.isArray(rawRows[i]) ? rawRows[i] : rowObj?.get("cells");
    if (!Array.isArray(cellList)) continue;
    rows.push({ cells: cellList.slice(0, columns.length).map(decodeComparisonCell) });
  }
  if (rows.length === 0) return null;
  return { type: "comparison_table", title: readOptionalString(map, "title"), columns, rows };
}

function decodeCallout(map: ReadonlyMap<string, unknown>): CalloutBlock | null {
  const body = readString(map, "body");
  if (!body) return null;
  return {
    type: "callout",
    tone: readCalloutTone(map),
    title: readOptionalString(map, "title"),
    body,
  };
}

function decodeMediaCarousel(map: ReadonlyMap<string, unknown>): MediaCarouselBlock | null {
  const rawItems = map.get("items");
  if (!Array.isArray(rawItems)) return null;
  const items: MediaCarouselItem[] = [];
  for (let i = 0; i < rawItems.length && items.length < 10; i += 1) {
    const item = toFieldMap(rawItems[i]);
    if (!item) continue;
    const src = readString(item, "src");
    const alt = readString(item, "alt");
    if (!src || !alt) continue;
    const kind = readString(item, "kind") === "video" ? "video" : "image";
    items.push({ kind, src, alt, caption: readOptionalString(item, "caption") });
  }
  if (items.length === 0) return null;
  return { type: "media_carousel", title: readOptionalString(map, "title"), items };
}

export function decodeChatPaletteBlock(raw: unknown): ChatPaletteBlock | null {
  const map = toFieldMap(raw);
  if (!map) return null;
  const type = readString(map, "type");
  if (type === "quick_replies") return decodeQuickReplies(map);
  if (type === "pill_strip") return decodePillStrip(map);
  if (type === "link_cards") return decodeLinkCards(map);
  if (type === "metric_strip") return decodeMetricStrip(map);
  if (type === "status_cards") return decodeStatusCards(map);
  if (type === "comparison_table") return decodeComparisonTable(map);
  if (type === "callout") return decodeCallout(map);
  if (type === "media_carousel") return decodeMediaCarousel(map);
  return null;
}

function decodeFencePayload(rawJson: string): readonly ChatPaletteBlock[] {
  let parsed: unknown;
  try {
    // boundary-ok: strict fail-closed runtime decoder validates every field of fenced gl-ui JSON blocks
    parsed = JSON.parse(rawJson);
  } catch {
    return [];
  }
  if (Array.isArray(parsed)) {
    return parsed.map(decodeChatPaletteBlock).filter((b): b is ChatPaletteBlock => b !== null);
  }
  const envelope = toFieldMap(parsed);
  const nested = envelope?.get("blocks");
  if (Array.isArray(nested)) {
    return nested.map(decodeChatPaletteBlock).filter((b): b is ChatPaletteBlock => b !== null);
  }
  const single = decodeChatPaletteBlock(parsed);
  return single ? [single] : [];
}

export function parseChatPaletteContent(rawText: string): readonly ChatContentSegment[] {
  const segments: ChatContentSegment[] = [];
  let cursor = 0;
  FENCED_PALETTE_RE.lastIndex = 0;
  let match = FENCED_PALETTE_RE.exec(rawText);
  while (match !== null) {
    const leading = rawText.slice(cursor, match.index).trim();
    if (leading) segments.push({ kind: "text", text: leading });
    const decoded = decodeFencePayload(match[1] ?? "");
    if (decoded.length > 0) {
      segments.push({ kind: "palette", blocks: decoded });
    } else {
      segments.push({ kind: "fallback", label: "Unsupported or invalid UI block" });
    }
    cursor = match.index + match[0].length;
    match = FENCED_PALETTE_RE.exec(rawText);
  }
  const trailing = rawText.slice(cursor).trim();
  if (trailing) segments.push({ kind: "text", text: trailing });
  return segments;
}
