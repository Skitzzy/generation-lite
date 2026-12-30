import * as React from "react";
import {
  decodeChatPaletteBlock,
  extractDomain,
  isExternalUrl,
  parseChatPaletteContent,
  sanitizeSafeUrl,
  type CalloutBlock,
  type CalloutTone,
  type ChatContentSegment,
  type ChatPaletteBlock,
  type ComparisonCell,
  type ComparisonTableBlock,
  type ComparisonTableRow,
  type LinkCardItem,
  type LinkCardsBlock,
  type MediaCarouselBlock,
  type MediaCarouselItem,
  type MetricStripBlock,
  type MetricStripItem,
  type PaletteTone,
  type PillStripBlock,
  type PillStripItem,
  type QuickRepliesBlock,
  type QuickReplyOption,
  type StatusCardItem,
  type StatusCardsBlock,
} from "./chat-palette-parser.ts";
import { Button } from "./primitives.tsx";

export {
  decodeChatPaletteBlock,
  parseChatPaletteContent,
  sanitizeSafeUrl,
  type CalloutBlock,
  type CalloutTone,
  type ChatContentSegment,
  type ChatPaletteBlock,
  type ComparisonCell,
  type ComparisonTableBlock,
  type ComparisonTableRow,
  type LinkCardItem,
  type LinkCardsBlock,
  type MediaCarouselBlock,
  type MediaCarouselItem,
  type MetricStripBlock,
  type MetricStripItem,
  type PaletteTone,
  type PillStripBlock,
  type PillStripItem,
  type QuickRepliesBlock,
  type QuickReplyOption,
  type StatusCardItem,
  type StatusCardsBlock,
};

function GlQuickRepliesView({
  block,
  autoResolved = false,
  resolvedByReply,
  onSelectQuickReply,
}: {
  readonly block: QuickRepliesBlock;
  readonly autoResolved?: boolean;
  readonly resolvedByReply?: string;
  readonly onSelectQuickReply?: (value: string, label: string) => void;
}): React.JSX.Element {
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const chosen = block.options.find((opt) => opt.id === selectedId) ?? null;

  if (autoResolved && !chosen) {
    const preview = resolvedByReply?.trim().slice(0, 80);
    return (
      <div className="gl-cp-block gl-cp-block-settled" data-palette-type="quick_replies" data-settled="auto">
        {block.prompt ? <p className="gl-cp-heading">{block.prompt}</p> : null}
        <div className="gl-cp-quick-settled" role="status">
          <span className="gl-cp-status-dot gl-cp-status-dot-success" aria-hidden="true" />
          <span>Answered in chat</span>
          {preview ? <span className="gl-cp-quick-chosen">{preview}</span> : null}
        </div>
      </div>
    );
  }

  return (
    <div className="gl-cp-block" data-palette-type="quick_replies" data-settled={chosen ? "selected" : "open"}>
      {block.prompt ? <p className="gl-cp-heading">{block.prompt}</p> : null}
      {chosen ? (
        <div className="gl-cp-quick-settled" role="status">
          <span className="gl-cp-status-dot gl-cp-status-dot-success" aria-hidden="true" />
          <span>Selected:</span>
          <span className="gl-cp-quick-chosen">{chosen.label}</span>
          <Button variant="tonal" size="sm" className="gl-cp-change-btn" onClick={() => setSelectedId(null)}>
            Change
          </Button>
        </div>
      ) : (
        <div className="gl-cp-quick-list">
          {block.options.map((opt) => (
            <Button
              key={opt.id}
              variant={opt.recommended ? "lit" : "tonal"}
              size="sm"
              className="gl-cp-quick-btn"
              onClick={() => {
                setSelectedId(opt.id);
                onSelectQuickReply?.(opt.value, opt.label);
              }}
            >
              {opt.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

function GlPillStripView({ block }: { readonly block: PillStripBlock }): React.JSX.Element {
  return (
    <div className="gl-cp-block" data-palette-type="pill_strip">
      {block.title ? <p className="gl-cp-heading">{block.title}</p> : null}
      <div className="gl-cp-pills">
        {block.items.map((item, idx) => {
          const tone = item.tone ?? "neutral";
          return (
            <span key={`${item.label}-${idx}`} className="gl-cp-pill">
              <span
                className={`gl-cp-status-dot${tone !== "neutral" ? ` gl-cp-status-dot-${tone}` : ""}`}
                aria-hidden="true"
              />
              <span className="gl-cp-pill-label">{item.label}</span>
              {item.value ? <span className="gl-cp-pill-val gl-tabular">{item.value}</span> : null}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function GlLinkCardsView({ block }: { readonly block: LinkCardsBlock }): React.JSX.Element {
  return (
    <div className="gl-cp-block" data-palette-type="link_cards">
      {block.title ? <p className="gl-cp-heading">{block.title}</p> : null}
      <div className="gl-cp-links">
        {block.items.map((item, idx) => {
          const safeUrl = sanitizeSafeUrl(item.url);
          if (!safeUrl) {
            return (
              <div key={`${item.title}-${idx}`} className="gl-cp-link-card gl-cp-link-blocked">
                <span className="gl-cp-link-title">{item.title}</span>
                <span className="gl-cp-link-desc">Blocked unsafe URL</span>
              </div>
            );
          }
          const external = isExternalUrl(safeUrl);
          return (
            <a
              key={`${item.title}-${idx}`}
              className="gl-cp-link-card"
              href={safeUrl}
              target={external ? "_blank" : undefined}
              rel={external ? "noopener noreferrer" : undefined}
            >
              <span className="gl-cp-link-title">{item.title}</span>
              {item.description ? <span className="gl-cp-link-desc">{item.description}</span> : null}
              <span className="gl-cp-link-domain">{item.domain ?? extractDomain(safeUrl)}</span>
            </a>
          );
        })}
      </div>
    </div>
  );
}

function GlMetricStripView({ block }: { readonly block: MetricStripBlock }): React.JSX.Element {
  return (
    <div className="gl-cp-block" data-palette-type="metric_strip">
      {block.title ? <p className="gl-cp-heading">{block.title}</p> : null}
      <div className="gl-cp-metrics">
        {block.items.map((item, idx) => (
          <div key={`${item.label}-${idx}`} className="gl-cp-metric-tile">
            <span className="gl-cp-metric-label">{item.label}</span>
            <span className="gl-cp-metric-value">{item.value}</span>
            {item.delta ? (
              <span className={`gl-cp-metric-delta${item.tone && item.tone !== "neutral" ? ` gl-cp-tone-${item.tone}` : ""}`}>
                {item.delta}
              </span>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function GlStatusCardsView({ block }: { readonly block: StatusCardsBlock }): React.JSX.Element {
  return (
    <div className="gl-cp-block" data-palette-type="status_cards">
      {block.title ? <p className="gl-cp-heading">{block.title}</p> : null}
      <div className="gl-cp-status-list">
        {block.items.map((item, idx) => {
          const tone = item.tone ?? "neutral";
          return (
            <div key={`${item.title}-${idx}`} className="gl-cp-status-row">
              <div className="gl-cp-status-left">
                <span
                  className={`gl-cp-status-dot${tone !== "neutral" ? ` gl-cp-status-dot-${tone}` : ""}`}
                  aria-hidden="true"
                />
                <div className="gl-cp-status-text">
                  <span className="gl-cp-status-title">{item.title}</span>
                  {item.detail ? <span className="gl-cp-status-detail">{item.detail}</span> : null}
                </div>
              </div>
              <span className="gl-cp-status-label">{item.status}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function GlComparisonTableView({ block }: { readonly block: ComparisonTableBlock }): React.JSX.Element {
  return (
    <div className="gl-cp-block" data-palette-type="comparison_table">
      {block.title ? <p className="gl-cp-heading">{block.title}</p> : null}
      <div className="gl-cp-table-scroll">
        <table className="gl-cp-table">
          <thead>
            <tr>
              {block.columns.map((col, idx) => (
                <th key={`${col}-${idx}`}>{col}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, rowIdx) => (
              <tr key={rowIdx}>
                {block.columns.map((_, colIdx) => {
                  const cell = row.cells[colIdx] ?? { label: "" };
                  const safeUrl = cell.url ? sanitizeSafeUrl(cell.url) : null;
                  if (safeUrl) {
                    const external = isExternalUrl(safeUrl);
                    return (
                      <td key={colIdx}>
                        <a
                          className="gl-cp-cell-link"
                          href={safeUrl}
                          target={external ? "_blank" : undefined}
                          rel={external ? "noopener noreferrer" : undefined}
                        >
                          {cell.label}
                        </a>
                      </td>
                    );
                  }
                  return <td key={colIdx}>{cell.label}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function GlCalloutView({ block }: { readonly block: CalloutBlock }): React.JSX.Element {
  const dotTone = block.tone === "warn" ? "warning" : block.tone === "info" ? "accent" : block.tone;
  return (
    <div className={`gl-cp-callout gl-cp-callout-${block.tone}`} data-palette-type="callout">
      {block.title ? (
        <div className="gl-cp-callout-head">
          <span className={`gl-cp-status-dot gl-cp-status-dot-${dotTone}`} aria-hidden="true" />
          <span className="gl-cp-callout-title">{block.title}</span>
        </div>
      ) : null}
      <p className="gl-cp-callout-body">{block.body}</p>
    </div>
  );
}

function GlMediaCarouselView({ block }: { readonly block: MediaCarouselBlock }): React.JSX.Element {
  const [index, setIndex] = React.useState(0);
  const count = block.items.length;
  const active = block.items[index % count];
  const safeSrc = active ? sanitizeSafeUrl(active.src) : null;

  return (
    <div className="gl-cp-block" data-palette-type="media_carousel">
      {block.title ? <p className="gl-cp-heading">{block.title}</p> : null}
      <div className="gl-cp-media-frame">
        {active && safeSrc ? (
          active.kind === "video" ? (
            <video className="gl-cp-media-asset" src={safeSrc} controls playsInline aria-label={active.alt} />
          ) : (
            <img className="gl-cp-media-asset" src={safeSrc} alt={active.alt} loading="lazy" />
          )
        ) : (
          <span className="gl-cp-media-blocked">Blocked unsafe media URL</span>
        )}
      </div>
      <div className="gl-cp-media-bar">
        <p className="gl-cp-media-caption">{active?.caption ?? active?.alt ?? ""}</p>
        {count > 1 ? (
          <div className="gl-cp-media-nav">
            <Button
              variant="tonal"
              size="sm"
              aria-label="Previous slide"
              onClick={() => setIndex((prev) => (prev - 1 + count) % count)}
            >
              Prev
            </Button>
            <span className="gl-cp-media-counter">
              {index + 1} / {count}
            </span>
            <Button
              variant="tonal"
              size="sm"
              aria-label="Next slide"
              onClick={() => setIndex((prev) => (prev + 1) % count)}
            >
              Next
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ChatPaletteRenderer({
  blocks,
  autoResolved = false,
  resolvedByReply,
  onSelectQuickReply,
}: {
  readonly blocks: readonly ChatPaletteBlock[];
  readonly autoResolved?: boolean;
  readonly resolvedByReply?: string;
  readonly onSelectQuickReply?: (value: string, label: string) => void;
}): React.JSX.Element {
  return (
    <div className="gl-cp-stack">
      {blocks.map((block, idx) => {
        if (block.type === "quick_replies") {
          return (
            <GlQuickRepliesView
              key={idx}
              block={block}
              autoResolved={autoResolved}
              resolvedByReply={resolvedByReply}
              onSelectQuickReply={onSelectQuickReply}
            />
          );
        }
        if (block.type === "pill_strip") {
          return <GlPillStripView key={idx} block={block} />;
        }
        if (block.type === "link_cards") {
          return <GlLinkCardsView key={idx} block={block} />;
        }
        if (block.type === "metric_strip") {
          return <GlMetricStripView key={idx} block={block} />;
        }
        if (block.type === "status_cards") {
          return <GlStatusCardsView key={idx} block={block} />;
        }
        if (block.type === "comparison_table") {
          return <GlComparisonTableView key={idx} block={block} />;
        }
        if (block.type === "callout") {
          return <GlCalloutView key={idx} block={block} />;
        }
        return <GlMediaCarouselView key={idx} block={block} />;
      })}
    </div>
  );
}
