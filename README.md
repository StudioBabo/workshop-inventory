# workshop-inventory

Personal inventory app for spare parts, tools and consumables.

Track items in containers at locations, search everything, adjust quantities
in a few taps, and print container labels (inventory list or QR code with a
deep link into the container).

## Design

[Parts Bench · screens and acceptance rules](specs/001-inventory-app/design/README.md) · [Interactive prototype](specs/001-inventory-app/design/prototype.html) (download and open locally)

[![Desktop inventory and item detail](specs/001-inventory-app/design/screens/desktop.png)](specs/001-inventory-app/design/README.md)

## Status

Spec phase — see [specs/001-inventory-app/spec.md](specs/001-inventory-app/spec.md)
and the project constitution in `.specify/memory/constitution.md`.

## Layout

- `specs/` — feature specifications (spec-driven development via Spec Kit, see `.specify/`)
- `src/` — application code (populated during implementation)
- `doc/` — documentation (populated during implementation)

## Tooling

- [Spec Kit](https://github.github.com/spec-kit/) (`specify` CLI) drives the
  spec → plan → tasks → implement → converge loop.
