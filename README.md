# workshop-inventory

Personal inventory app for spare parts, tools and consumables.

Track items in containers at locations, search everything, adjust quantities
in a few taps, and print container labels (inventory list or QR code with a
deep link into the container).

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
