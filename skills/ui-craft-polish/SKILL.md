---
name: ui-craft-polish
category: Design
description: "Audit and refine web interfaces on desktop and mobile to eliminate clutter, overflow, and layout defects."
---

# UI Craft Polish

Inspect real rendered pages at desktop (`1440x900`) and mobile (`390x844`) in both light and dark themes to keep interfaces crisp and calm.

## Craft Checklist
1. **Zero horizontal overflow.** `document.documentElement.scrollWidth <= window.innerWidth` on every viewport.
2. **Clear visual hierarchy.** One primary action per view; remove redundant subtitles, decorative pills, and helper text that repeats obvious labels.
3. **Consistent spacing and alignment.** Align card grids, form rows, and buttons cleanly with balanced padding and concentric corner radii.
4. **Stable hover and focus states.** Interactions must never cause layout shift; keyboard focus rings must stay clearly visible.
5. **Readable contrast.** Verify text, muted metadata, borders, and button states remain legible in both light and dark color schemes.

## Verification
- Capture desktop and mobile screenshots before and after changes and inspect them visually before finishing.
