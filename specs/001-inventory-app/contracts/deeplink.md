# Contract: Container Deeplink URL

**Feature**: [../spec.md](../spec.md) (FR-029–FR-031, FR-034, US4-3..5, SC-006) |
**Research**: [../research.md](../research.md) R8, R13, R15

This is a **frozen** contract: the URL is printed into QR codes on physical labels and
MUST keep working for the lifetime of each container.

## Format

```text
deeplink   = appBase "c/" containerId
appBase    = document.baseURI of the running app, e.g. "https://<origin>/" or
             "https://<origin>/<base-path>/"        (always ends with "/")
containerId= UUID v4, lowercase hex, 8-4-4-4-12      (Container.id, data-model.md)
```

Example: `https://inventory.example.org/c/3f2b8c1e-9a4d-4f6b-8e21-5c7d0a9b1f34`

- Production origin: **[NEEDS CLARIFICATION: production origin/domain — research R13]**.
  The format above is independent of it; only the printed host differs.
- No query string, no fragment, no container name or location in the URL (renaming,
  moving or changing contents MUST NOT change the URL — FR-030).
- Length ≈ 40 chars + origin → QR version 4–5 at ECC level M.

## Formatter (generation)

`formatContainerDeeplink(id) = new URL('c/' + id, document.baseURI).href`

Used only by the QR label builder ([labels.md](./labels.md)).

## Parser (in-app scanner, research R7)

Input: raw decoded QR text. Output: `{ kind: 'container', containerId } | { kind: 'foreign' }`.

1. Parse as URL; on failure → `foreign`.
2. Take `pathname`; match `/(?:^|\/)c\/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/?$/i`.
3. Match → `container` with the id lowercased; else `foreign`.

The **host is ignored on purpose**: labels printed from a preview/dev origin, or before a
future domain change, still open the right container when scanned in-app.

## Resolution behaviour of `/c/:containerId`

| Condition | Result |
|---|---|
| Id malformed | "This label is not valid" + link to search. |
| Container exists locally | `replaceUrl` → `/containers/:containerId` (live inventory; current name/location/contents — US4-3/4). |
| Container does not exist, app running as installed app (`display-mode: standalone`) or on a non-iOS platform | **Container not found** state: "This container no longer exists. Its label can be thrown away." + **Search** (FR-031, US4-5). Never shows another container. |
| Container does not exist, iOS, **not** standalone (opened in Safari by the system camera) | Guidance state: "Labels open in your installed Workshop Inventory app. Open it from your Home Screen and tap **Scan**." (iOS Safari has storage separate from the Home Screen app — research R8.) |
| Offline | Same as above — resolution uses only local IndexedDB and the service-worker-cached app shell (FR-034). |

## Platform behaviour summary (scan → app)

| Platform | System camera / Lens scan | In-app **Scan** |
|---|---|---|
| Android, Chrome-installed (WebAPK) | Opens WebAPK (if "Open supported links" enabled) or a Chrome tab; same storage → container inventory shown. `launch_handler.client_mode: navigate-existing` reuses an open window. | ✅ |
| iOS / iPadOS, Home Screen app | Opens Safari (isolated storage) → guidance state above. | ✅ (supported path) |
| Desktop Chromium | Opens tab/app window; same storage. | ✅ (webcam) |

## Invariants (tested)

- D-1 `parse(format(id)).containerId === id` for random ids (round-trip).
- D-2 Renaming, relocating, or changing items of a container leaves `format(id)` unchanged.
- D-3 A deleted container's URL resolves to "not found", never to another container
  (UUIDs are never reused).
- D-4 `/c/:id` works with network disabled after first install.
