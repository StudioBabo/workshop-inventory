# Contract: Container Deeplink URL

**Feature**: [../spec.md](../spec.md) (FR-029–FR-031, FR-034, US4-3..5, SC-006) |
**Research**: [../research.md](../research.md) R8, R13, R15, R20 | **Hosting**: [container-image.md](./container-image.md)

This is a **frozen** contract: the URL is printed into QR codes on physical labels and
MUST keep working for the lifetime of each container.

## Format

```text
deeplink   = appBase "c/" containerId
appBase    = document.baseURI of the running app = "https://" host "/"   (always ends with "/")
host       = "softroad.ch"            (production — the only base printed on real labels)
           | "dev.softroad.ch"        (development / testing)
           | "localhost:8080"         (local container run; scheme http, secure context via localhost)
containerId= UUID v4, lowercase hex, 8-4-4-4-12      (Container.id = container entity_id, data-model.md)
```

| Environment | Deeplink base | Example |
|---|---|---|
| **Production** | `https://softroad.ch/c/<uuid>` | `https://softroad.ch/c/3f2b8c1e-9a4d-4f6b-8e21-5c7d0a9b1f34` |
| Development | `https://dev.softroad.ch/c/<uuid>` | `https://dev.softroad.ch/c/3f2b8c1e-9a4d-4f6b-8e21-5c7d0a9b1f34` |
| Local container | `http://localhost:8080/c/<uuid>` | for testing only |

- **Production origin: `https://softroad.ch`** (user decision, research R20). The app is
  served at the origin **root** — no base path — so `appBase` is exactly
  `https://softroad.ch/`. Changing the production host or adding a path prefix later
  would break OS-camera scans of every printed label and is therefore treated as a
  breaking change of this contract.
- The base is **not** compiled into the build: one image serves all environments and the
  formatter uses `document.baseURI` at label-generation time (container-image.md). A
  label therefore always encodes the origin it was printed from; labels printed on
  `dev.softroad.ch` point to dev (separate storage — container-image.md §Environments).
- No query string, no fragment, no container name or location in the URL (renaming,
  moving or changing contents MUST NOT change the URL — FR-030).
- Length: 58 chars (prod), 62 chars (dev) → QR **version 4** (33 × 33 modules) at ECC
  level M, ≈ 0.98 mm per module at 40 mm incl. quiet zone (checked with `qrcode` 1.5.4).

## Formatter (generation)

`formatContainerDeeplink(id) = new URL('c/' + id, document.baseURI).href`

Used only by the QR label builder ([labels.md](./labels.md)).

## Parser (in-app scanner, research R7)

Input: raw decoded QR text. Output: `{ kind: 'container', containerId } | { kind: 'foreign' }`.

1. Parse as URL; on failure → `foreign`.
2. Take `pathname`; match `/(?:^|\/)c\/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/?$/i`.
3. Match → `container` with the id lowercased; else `foreign`.

The **host is ignored on purpose** (unchanged by the softroad.ch decision): a label from
`softroad.ch`, `dev.softroad.ch`, `localhost` or any future domain opens the container
with that id **in the origin of the app doing the scan**. If that origin's local data has
no such container (e.g. a dev label scanned in the production app), the normal
"Container not found" state is shown (D-3) — never another container.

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
- D-5 With `document.baseURI = 'https://softroad.ch/'`,
  `format(id) === 'https://softroad.ch/c/' + id` (unit test); `parse()` returns the same
  id for that URL and for the same path under `https://dev.softroad.ch/`,
  `http://localhost:8080/` and any other host.

## Origin readiness

On 2026-12-27 public DNS returned SERVFAIL for both hosts with authoritative REFUSED.
Before remote rollout or printing real labels, the operator must confirm zone control
with Servertown, including whether anyone else could claim a missing zone. Repair the
delegation, verify authoritative and independent public answers for both names, enable
and validate DNSSEC and CAA for the issuing CA, protect registrar and DNS accounts
with 2FA, auto-renewal and registrar lock where available. Verify TLS, HSTS and live
routes on both origins before printing. Dedicate the production origin to this app:
other scripts on it share access to the inventory. Recheck after DNS or host changes.
