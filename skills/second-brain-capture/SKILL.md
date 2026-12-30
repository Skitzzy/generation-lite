---
name: second-brain-capture
category: Brain
description: "Capture links, documents, and raw ideas into a local Markdown inbox with clean searchable metadata."
---

# Second Brain Capture

Save raw inputs quickly into your local Brain folder so nothing useful is lost and everything stays private on disk.

## Storage Location
- Default folder: `data/brain/inbox/` (or `$GENERATION_BRAIN_DIR/inbox/` if configured).

## Capture Format
Create one Markdown file per item named `YYYY-MM-DD-<short-slug>.md` with minimal YAML frontmatter:

```markdown
---
title: "Concise source or thought title"
captured: 2026-01-15
type: article | note | reference | idea
source: "https://example.com/article"
tags: [topic-a, topic-b]
---

## Key Points
- Preserve concrete claims, figures, and quotes accurately.

## Why It Matters
- One or two sentences linking this to your current goals or projects.
```

## Rules
- Never overwrite existing notes silently; append a dated section or create a new file.
- Keep raw captures concise and clean so they are fast to query later.
