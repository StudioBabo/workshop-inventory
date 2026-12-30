# Parts Bench · visual contract

**Workshop Inventory** / [Feature spec](../spec.md) / [Routes](../contracts/routes.md) / [Tasks](../tasks.md)

Approved design · 2026-12-27 · FR-035, FR-036, SC-010

**Start with the inventory, not a dashboard.** On a phone you can see what a part is, where it lives and how many remain, then count it without opening the record. On a large screen the selected part stays beside the list.

[Open the prototype file](prototype.html) · [Implementation rules](#implementation-rules) · [Review checklist](#review-checklist)

GitHub displays HTML as source. Download the raw file and open it locally, or open `design/prototype.html` from the checkout. No install, server or account. Use demo data only. **About → Reset demo data** restores the sample workshop.

## Screen gallery

These are captures of the approved prototype, **not** screenshots of a released app. Select a frame for full size. The reference size is 390 × 844 CSS px; all content below the fold remains scrollable. Each row demonstrates related states, not necessarily successive taps.

### Find a part and adjust stock

| **Items** | **Item detail** | **Out of stock** |
|:---:|:---:|:---:|
| [![Items: 27 items · two at zero](screens/items.png)](screens/items.png) | [![Item detail: M4 × 20 wood screws](screens/detail.png)](screens/detail.png) | [![Out of stock: 8 mm wall plugs](screens/zero.png)](screens/zero.png) |
| 27 items · two at zero | M4 × 20 wood screws | 8 mm wall plugs |

### Add another item

| **Title** | **Quantity** | **Validation** |
|:---:|:---:|:---:|
| [![Title: Enter M3 standoffs brass](screens/add-title.png)](screens/add-title.png) | [![Quantity: Default 1](screens/add-quantity.png)](screens/add-quantity.png) | [![Validation: Reject 2.5; keep draft](screens/invalid.png)](screens/invalid.png) |
| Enter M3 standoffs brass | Default 1 | Reject 2.5; keep draft |

### Recover and confirm

| **Adjustment sheet** | **Undo** | **Delete location** |
|:---:|:---:|:---:|
| [![Adjustment sheet: Use 12 from 50](screens/adjust.png)](screens/adjust.png) | [![Undo: 38 left · reverse once](screens/undo.png)](screens/undo.png) | [![Delete location: Affected counts; keep items](screens/confirm.png)](screens/confirm.png) |
| Use 12 from 50 | 38 left · reverse once | Affected counts; keep items |

### Organize by container

| **Containers** | **Box inventory** | **Location picker** |
|:---:|:---:|:---:|
| [![Containers: Contents and stock](screens/containers.png)](screens/containers.png) | [![Box inventory: Screw box A](screens/container.png)](screens/container.png) | [![Location picker: Move the box](screens/picker.png)](screens/picker.png) |
| Contents and stock | Screw box A | Move the box |

### Find a location or search

| **Locations** | **Location detail** | **Grouped results** |
|:---:|:---:|:---:|
| [![Locations: Item and box totals](screens/locations.png)](screens/locations.png) | [![Location detail: Garage – Pegboard](screens/location.png)](screens/location.png) | [![Grouped results: Search for screw](screens/search.png)](screens/search.png) |
| Item and box totals | Garage – Pegboard | Search for screw |

### Handle missing results and scan

| **No results** | **Scanner** | **Missing container** |
|:---:|:---:|:---:|
| [![No results: Offer to add flux capacitor](screens/empty.png)](screens/empty.png) | [![Scanner: Simulation only](screens/scan.png)](screens/scan.png) | [![Missing container: Deleted box link](screens/missing.png)](screens/missing.png) |
| Offer to add flux capacitor | Simulation only | Deleted box link |

### Print and inspect

| **Inventory list** | **QR label** | **About** |
|:---:|:---:|:---:|
| [![Inventory list: Snapshot at preview time](screens/list-label.png)](screens/list-label.png) | [![QR label: Demo link only](screens/qr-label.png)](screens/qr-label.png) | [![About: Demo copy only](screens/about.png)](screens/about.png) |
| Tool case · own and inherited locations | Demo link only | Demo copy only |

### Desktop · 1280 × 900

![Selected cordless drill beside the items list with independent action bars](screens/desktop.png)

## Implementation rules

**What is binding?** [Spec](../spec.md) defines outcomes, [routes](../contracts/routes.md) define navigation, and this document defines visual hierarchy, colors, typography, spacing, responsive behavior and states. The [prototype](prototype.html) is the interaction reference. Match its rendered appearance and timing, not its code. Preserve the written contracts where the demo is incomplete. Propose conflicting changes in a review rather than silently replacing the design.

### Layout

- **Phone and tablet below 900 CSS px:** single pane; steel header with a 4 px yellow/black diagonal stripe, title and reachable search on lists. Use 12 px side gutters. Keep the scroll area between the header and a separate action dock, above Items / Containers / Locations / Scan navigation. Account for safe areas and the software keyboard. Keep the focused field and next action reachable. Never float Add over a row.
- **From 900 CSS px:** 216 px navigation rail, light header, right-aligned search, independent list and detail scrolling. In split view use `clamp(380px, 38%, 520px)` for the list and a 640 px content cap for the inspector. Retain list selection, filters and scroll on detail changes. Each pane owns its action bar. Center dialogs rather than anchoring them to the bottom. Reflow to a single pane if enlarged text prevents safe use.
- **Compact widths (≤22em) and large text:** wrap long names, stack the counter under location and allow icon-only navigation with accessible names. Keep all quantity digits and controls visible. No horizontal page scrolling at 320 px or at 200% text. Preserve search access in landscape.

### Tokens and components

Use [tokens.css](tokens.css) as the reference for the Angular theme. Bundle the equivalent values in production, not files from `specs/`. Material/CDK provides behavior, focus management and virtualization, not a replacement visual theme.

| Role | Required treatment |
|---|---|
| Canvas and surface | Concrete `#e9e6de`, paper `#fbfaf6`, line `#c9c4b7`, 6 px corners. Ink `#1b1e1d`; muted `#54595a`. |
| Structure | Steel `#242927`, selected rail `#343b38`, light text `#f4f2ec`. One yellow `#ffc21a` primary action per pane, pressed `#eaae00`, dark text and 2 px keyline. Yellow also marks active navigation and focus on steel. |
| Typography | Local Barlow 400/600/700 body (1rem/1.35); Barlow Condensed 600/700/800 for uppercase actions, headings and tabular quantities. 1.75rem title and list counts; detail count up to 4.25rem, shrink or wrap controls for six digits. Preserve system scaling and glyph fallbacks. Noto Sans stays the PDF font. |
| Whereabouts | Container = uppercase white on black tape `#171918`. Location = pin plus name and **own** or **via box**. Detail names the source container; inherited text uses `#1e5b45`. Explicit unknown state. Do not infer location from color. |
| Count | Row opens item independently of the −/+ keys. Keys 52 × 48 px minimum in rows; 84 px tall on detail. Count stays centered on dark steel. At zero show 0, **Out of stock** and an icon, dark red `#a8261c` on `#fbe9e5`; reject use without changing stock. Keep focus and scroll stable during repeated taps. |
| Actions | Primary buttons ≥52 px tall, all hit areas ≥48 × 48 CSS px. Fixed-in-layout full-width dock for Add, Next, Save and Add another; no floating button. Confirmation sheets state affected counts, name the target, offer cancel and visually separate destructive actions. |
| Feedback | Announce committed changes via a polite live region without stealing focus. Show quantity Undo for 5 s, pausing while hovered or focused. Do not obscure the counter or dock. See [event rules](../contracts/events.md#undo-a-count-change). Errors keep input and explain recovery. |
| Access | Visible 3 px focus ring `#0b63c4` on light backgrounds, yellow on dark. Keyboard order follows reading order, trap and restore dialog focus, label icons with the item and action. Support reduced motion. Verify contrast, larger text, long labels and actual thumb reach. |

### Where the demo stops

- Do not copy the prototype's short-height rule that hides search at 520 px or less. Keep the search field usable with the keyboard open. Let text scale and controls reflow rather than copying font-size caps. Precache both Latin and Latin Extended UI fonts.
- Use [the shell rules](../contracts/routes.md#global-shell) for quantity shortcuts, photo placement and feedback priority. Only the last committed count adjustment can be undone, never photo changes or deletion.
- Demo data, localStorage, hash routes, demo reset and inline assets/scripts are **not** app architecture. Use the planned event store, path routes, service worker, offline fonts and strict CSP. Never ship the demo, its data or its reset control. In About, show real version, storage and installation information and warnings per [routes](../contracts/routes.md).
- Use the scanner frame, **not** the simulated-label buttons, with the real camera, photo fallback, permission states and iOS guidance. Demo QR links point to `prototype.invalid`: never attach them to boxes. Implement [production links](../contracts/deeplink.md).
- Keep the two-column inventory list. Under each bold item title wrap the location and source (own, via box or No location known); keep quantities right-aligned. For both label kinds implement real print, PDF save/share and page rules from [labels](../contracts/labels.md), not the demo HTML download. Render real thumbnails when present. Prioritize the written accessibility and stale-Undo safeguards even if a frame omits them.

## Review checklist

**For every UI PR**, identify the affected frames below. Attach side-by-side reference and implementation captures for the changed states at phone and desktop sizes, with the commit, browser and viewport. Include a short interaction walkthrough for changes that images cannot prove.

| Increment | Required evidence as it lands |
|---|---|
| Shell and US1 · T017–T020, T034–T042 | Items, both wizard steps, invalid, detail, adjustment, Undo, zero, About and desktop. Verify quantity → Back → Next retains the draft and exiting discards it. Check Add → Next → Save, Add another, one-tap counts, Undo and keyboard use. |
| US2 · T043–T049 | Both lists and detail views, picker and delete confirmation. Verify moving a box and overriding its location. |
| US3 · T050–T054 | Grouped and empty results. Count in place; open a result and go back without losing context. |
| US4 · T055–T063 | Both previews, mixed and unknown locations, scan and missing link. Check actual printed output and real device behavior separately. |
| Cross-cutting · T066–T067, T076 | Repeat at 320, 390, 899, 900 and 1280 px; enlarge text to 200%, test a software keyboard and verify no inaccessible actions, clipping or overlap. |

Use the same sample titles, containers and counts in **test-only fixtures**. Freeze time, load fonts, disable animations, fix browser/OS, locale, dimensions and pixel ratio. First compare the **actual app** to this gallery by eye; record each permitted difference (e.g. real camera or OS controls). Reject unapproved changes to layout, typography, colors, interaction counts or states. Only then approve app-specific Playwright baselines. Later diffs must fail CI and include expected, actual and diff images for review. Do not update baselines just to silence failures. No automatic comparison of two prototype renders counts as app acceptance.

Intentional redesigns change the affected contract, prototype, gallery and relevant tasks together in a reviewed PR. Keep UI baselines separate from these design references. See [validation instructions](../quickstart.md#visual-acceptance).

## Regenerating the gallery

`capture.cjs` is documentation tooling, not part of the app. From this directory with Node and Playwright 1.66.1 available, run `node capture.cjs <new-directory>` (use a fresh path outside the repo). Set `CHROME_BIN` to a compatible Chromium executable if necessary. The script uses a clean offline browser profile, fixed clock, UTC, en-US, DPR 1 and reduced motion. Original captures: Linux Chromium 158.0.8127.88. Review generated files before replacing any approved image.

The single-file prototype embeds its CSS and JavaScript, Barlow and Barlow Condensed (OFL 1.1) and qrcode-generator 2.0.4 (MIT). Full third-party notices are embedded in the file. Preserve them on redistribution.
