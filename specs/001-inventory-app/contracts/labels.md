# Contract: Label Output (Inventory List & QR Label)

**Feature**: [../spec.md](../spec.md) (FR-016, FR-027, FR-028, FR-032, US4-1/2/6, edge cases
"Empty container", "Long inventories", SC-009) | **Research**: [../research.md](../research.md) R9, R10

## Source: `LabelDocument`

A pure builder creates one `LabelDocument` from **committed** DB state at the moment the
user opens a label preview (snapshot semantics, spec Assumption). Field definitions:
[../data-model.md](../data-model.md) §Container Label. Both renderers below MUST render
the same `LabelDocument` without re-querying, so print and file outputs are identical.

```text
buildInventoryList(containerId, now) → InventoryListLabel
buildQrLabel(containerId)             → QrLabel
(container missing → "Container not found" state, no document)
```

## Renderers

| Renderer | Trigger | Output |
|---|---|---|
| **HTML print view** (Angular component at `/containers/:id/labels/list` \| `/qr`) | **Print** → `window.print()` (all platforms except iOS standalone) | OS print dialog (printer or "Save as PDF") |
| **PDF renderer** (jsPDF, lazy-loaded; embedded Noto Sans) | **Save / Share PDF**; and **Print** on iOS standalone | `File` (`application/pdf`) → `navigator.share({ files })` if `navigator.canShare` allows, else download |

File name: `<slug(containerName)>-inventory-<YYYY-MM-DD>.pdf` /
`<slug(containerName)>-qr-label.pdf` (`slug` = lowercase, non-alphanumerics → `-`,
max 40 chars; fallback `container`).

## Inventory list (`kind: 'inventory-list'`)

Page: `@page { size: auto; margin: 12mm }` (A4 or Letter as chosen in the print dialog);
PDF renderer uses A4 portrait (Letter if `navigator.language` is `en-US`).

| Region | Content | Rules |
|---|---|---|
| Header (every page) | Container name (bold, 16 pt); `Location: <name>` or `Location: no location`; `Printed: <date time>` (locale format) | FR-027 |
| Table | Columns **Item** (title, then a wrapping location line beneath it) · **Qty** (right-aligned, full digits, thousands separator per locale) | Every item of the container at build time, sorted by title (collator) |
| Empty container | Header + single row "No items" | Edge case "Empty container" |
| Pagination | Table header repeated per page (`thead { display: table-header-group }`); `tr { break-inside: avoid }`; PDF renderer starts a new page when the next row does not fit; footer `Page n / N` in PDF | Edge case "Long inventories" — no truncated or dropped rows |

Acceptance check: number of rendered rows == number of items in the container (or 1
"No items" row). Keep the title, location and quantity together. In both print and PDF,
use the snapshot's resolved location: `<name> · own` for a direct assignment,
`<name> · via box` for an inherited one, `No location known` otherwise. Never substitute
an item's location for the container header. Verify a mixed box, a box without a
location, and a move after preview open: only a fresh preview reflects the move.

## QR label (`kind: 'qr'`)

| Element | Spec |
|---|---|
| QR code | Encodes exactly `deeplinkUrl` ([deeplink.md](./deeplink.md)) — `https://softroad.ch/c/<uuid>` when printed from production, `https://dev.softroad.ch/c/<uuid>` from development (QR version 4); ECC level **M**; quiet zone **4 modules**; total printed size **40 mm × 40 mm** incl. quiet zone; vector (SVG `<rect>` with `shape-rendering: crispEdges` / PDF filled rects); pure black on white. |
| Name | Container name, bold, ≥ 4 mm cap height (~16 pt), centred below the code, max 2 lines then ellipsis. Human-readable fallback for finding the container via search (edge case "Scanning without the app"). |
| Layout | One label per page, top-left at the page margin, inside a thin dashed cut outline ≈ 50 mm × 62 mm. No other content (no URL text, no date). |
| Print CSS | Screen-only UI (buttons, app bar) hidden via `@media print`; `print-color-adjust: exact`. |

Acceptance checks: decoding the rendered QR (HTML screenshot or PDF raster) yields exactly
`deeplinkUrl`; after renaming/moving the container, a newly rendered label encodes the same
URL (D-2 in deeplink.md).

Origin note: labels meant to stay on boxes MUST be printed from the production app
(`https://softroad.ch`). A label printed from `dev.softroad.ch` encodes the dev origin
and refers to a container that exists only in the dev origin's local data (separate
browser storage — [container-image.md](./container-image.md) §Environments). Printing a
label is not an event and changes no data ([events.md](./events.md)).

## Out of scope (spec Assumptions)

Label printer integrations, label size templates, batch printing of several containers.
