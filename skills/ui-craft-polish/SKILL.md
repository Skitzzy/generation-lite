---
name: ui-craft-polish
category: Design
description: "Build and polish web interfaces using src/ui-kit/ tokens, primitives, chat palette blocks, and REGISTRY.json on desktop and mobile."
---

# UI Craft Polish

Inspect real rendered pages at desktop (`1440x900`) and mobile (`390x844`) in both light and dark themes to keep interfaces crisp and calm.

## Single-SSOT Base UI Kit Rules
1. **Check `src/ui-kit/REGISTRY.json` first.** Reuse `src/ui-kit/index.tsx` primitives (`Button`, `Card`, `Badge`, `Input`, `SearchInput`, `Tabs`, `Dialog`, `EmptyState`, `SectionHeader`, `KeyValueRow`, `SegmentedControl`, `ToastNotice`) and portable elements (`TaskCard`, `ChatComposer`, `ChatBubble`, `ArtifactFoldout`, `SearchFilterBar`) instead of hand-rolling duplicates.
2. **Use `--gl-*` tokens only.** Inherit Daylight Precision (Light), Midnight Glass (Dark), and Zero-Snap Motion timings from `src/ui-kit/tokens.css`.
3. **Structured chat responses.** Emit fenced ```gl-ui JSON blocks using `quick_replies`, `pill_strip`, `link_cards`, `metric_strip`, `status_cards`, `comparison_table`, `callout`, or `media_carousel` rather than walls of plain text.
4. **Rebuild after edits.** Run `bun run build:ui` so `public/app.js` and `public/app.css` stay in sync with `src/ui-kit/` and `src/ui/`.

## Craft Checklist
1. **Zero horizontal overflow.** `document.documentElement.scrollWidth <= window.innerWidth` on every viewport.
2. **Clear visual hierarchy.** One primary action per view; remove redundant subtitles, decorative pills, and helper text that repeats obvious labels.
3. **Consistent spacing and alignment.** Align card grids, form rows, and buttons cleanly with balanced padding, concentric corner radii, and `44px` mobile touch targets.
4. **Zero-snap motion & stable hover/focus.** Animate transitions smoothly (respecting `prefers-reduced-motion`), prevent hover layout shift, and keep keyboard focus rings clearly visible.
5. **Readable contrast.** Verify text, muted metadata, borders, and opaque dialogs keep `>= 4.5:1` contrast in both light and dark color schemes.

## Verification
- Open the live **UI Kit** tab alongside your Space, capture desktop and mobile screenshots in Light and Dark mode, and inspect them visually before finishing.
