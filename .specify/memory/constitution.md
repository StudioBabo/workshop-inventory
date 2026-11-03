<!--
Sync Impact Report
==================
Version change: (unversioned template) → 1.0.0
Bump rationale: Initial ratification. All template placeholders replaced with
project-specific governance; this is the first adopted version.

Modified principles (template placeholder → new title):
- [PRINCIPLE_1_NAME] → I. Minimal-Friction Capture & Adjustment
- [PRINCIPLE_2_NAME] → II. Find It Fast (Search-First Retrieval)
- [PRINCIPLE_3_NAME] → III. Trustworthy Inventory State (NON-NEGOTIABLE)
- [PRINCIPLE_4_NAME] → IV. Clear, Simple Organization Model
- [PRINCIPLE_5_NAME] → V. Physical-World Bridge & Simplicity

Added sections:
- Product Constraints (replaces [SECTION_2_NAME])
- Development Workflow & Quality Gates (replaces [SECTION_3_NAME])
- Governance rules (replaces [GOVERNANCE_RULES])

Removed sections: none (template example comments removed after being replaced)

Dependent artifacts: templates under .specify/templates/ are resolved at command time
and were not modified by this command (per Scope Guard). The plan template's
"Constitution Check" gate reads these principles at runtime.

Follow-up TODOs: none. No placeholders intentionally deferred.
-->
# Workshop Inventory Constitution

## Core Principles

### I. Minimal-Friction Capture & Adjustment

The everyday actions of the app — adding an item and adjusting its quantity — MUST be
achievable with the fewest possible interactions.

- Creating an item MUST require only a title; every other attribute (image, description,
  container, location) MUST be optional and addable later.
- Quantity MUST default to a starting value so it never blocks item creation.
- Adjusting an item's quantity by one unit (use or restock) MUST be possible in a single
  interaction wherever the item is shown with its quantity, without opening an edit form.
- Any feature that adds a mandatory step to adding an item or adjusting a quantity MUST be
  justified in its plan's Complexity Tracking section and approved at review.

Rationale: the inventory is only useful if it stays current, and it only stays current if
updating it is faster than not bothering.

### II. Find It Fast (Search-First Retrieval)

Retrieval by search is the primary way to locate anything in the inventory.

- A single search MUST cover items, containers and locations and return all three kinds
  of results, clearly distinguished from each other.
- Every search result for an item MUST show where the item is (its own or inherited
  location, and its container if any).
- Search MUST match partial words and MUST be case-insensitive.
- Features MUST NOT introduce inventory data that is invisible to search unless the plan
  explicitly justifies the exclusion.

Rationale: the core question the app answers is "where is it and how many do I have?" —
answering it quickly is the product.

### III. Trustworthy Inventory State (NON-NEGOTIABLE)

The recorded inventory MUST reliably reflect reality as entered by the user.

- Every confirmed change (create, edit, quantity adjustment, delete) MUST be persisted
  durably before it is shown as successful; no confirmed change may be lost when the app
  is closed or the device restarts.
- Quantities MUST be whole numbers and MUST never become negative.
- Destructive actions (deleting an item, container or location) MUST require explicit
  confirmation and MUST NOT silently delete or orphan other records.

Rationale: a wrong count or a lost entry is worse than no inventory at all, because the
user stops trusting the app and goes back to searching drawers.

### IV. Clear, Simple Organization Model

The organization model MUST stay small, explicit and predictable.

- The model consists of Items, Containers and Locations. An item MAY belong to at most
  one container. A location MAY be assigned directly to an item or to a container.
- An item with its own location is found there; an item without its own location
  inherits the location of its container. This resolution rule MUST be applied
  consistently everywhere an item's whereabouts are displayed, searched or printed.
- New organizational concepts (e.g. nested containers, tags, multiple locations per item)
  MUST be introduced only through a specification that states how they interact with the
  inheritance rule above.

Rationale: a single, consistent answer to "where is this?" matters more than flexible but
ambiguous structures.

### V. Physical-World Bridge & Simplicity

The app exists to serve physical storage, so its output into the physical world MUST be
dependable, and the product MUST stay as simple as the job requires.

- Container labels (printed inventory lists and QR codes) MUST reflect the inventory at
  the time of printing, and every QR code MUST open that container's inventory in the app.
- A container's QR code/deeplink MUST remain valid for the lifetime of the container,
  including after its name, location or contents change.
- Features follow YAGNI: no accounts, sharing, sync services or multi-user features are
  added unless a specification explicitly requires them.

Rationale: labels stuck on boxes outlive individual app sessions and must keep working;
a personal tool stays usable only while it stays simple.

## Product Constraints

- **Audience**: a single person organizing their own spare parts, tools and consumables.
  There are no user accounts or roles in the initial version.
- **Primary context of use**: a phone or tablet in a workshop, often one-handed; core
  flows MUST be operable with large touch targets and without typing beyond an item
  title or a search term.
- **Data ownership**: inventory data belongs to the user and MUST NOT be sent to third
  parties without an explicit user action.
- **Responsiveness**: search results and quantity adjustments MUST feel instant for
  inventories of at least several thousand items.
- **Accessibility**: text and controls MUST remain legible and operable at the device's
  larger text-size settings.

## Development Workflow & Quality Gates

- Every feature starts with a specification (`/speckit-specify`) focused on user value,
  followed by a plan whose Constitution Check gate MUST pass against Principles I–V before
  tasks are generated.
- Each user story in a specification MUST be independently testable and delivered as an
  independently demonstrable increment, highest priority first.
- Automated tests MUST cover the location inheritance rule, the non-negative whole-number
  quantity rule, persistence of confirmed changes, and search across all three entity
  kinds. These tests MUST pass before a change is merged.
- Interaction-count goals (Principle I) are verified at review by walking through the
  add-item and adjust-quantity flows and counting the required interactions.
- Any deviation from a principle MUST be recorded in the plan's Complexity Tracking table
  with the reason and the simpler alternative that was rejected.

## Governance

- This constitution supersedes other practices and conventions for this project. Where a
  specification, plan or task conflicts with it, the constitution wins until amended.
- **Amendments**: proposed as a change to this file via `/speckit-constitution`, including
  an updated Sync Impact Report, a rationale, and migration steps for any affected specs,
  plans or stored data. An amendment takes effect when accepted by the project owner.
- **Versioning policy**: semantic versioning. MAJOR for removing or redefining a principle
  in a backward-incompatible way; MINOR for adding a principle or section or materially
  expanding guidance; PATCH for clarifications, wording and typo fixes.
- **Compliance review**: every plan MUST include a Constitution Check, and every review
  MUST confirm compliance with the principles or point to a justified, recorded exception.
  The constitution is re-read for relevance whenever a new feature specification starts.

**Version**: 1.0.0 | **Ratified**: 2026-11-02 | **Last Amended**: 2026-11-02
