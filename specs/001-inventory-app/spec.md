# Feature Specification: Workshop Inventory App

**Feature Branch**: `spec/initial-spec`

**Created**: 2026-11-02

**Status**: Draft

**Input**: User description: "I need an app that supports me in keeping my spareparts, tools and consumables organized. i want to be able to create am item. If i want i can assign it to a container. in order to know where i find the item, i either assign a location to the item or the container. the item is described by a title, an optional image, an optional description and a quantity. In the app i want to search for containers, location and items. if i am going to use an item, i want to easily adjust its quantity, with a few clicks as possible. also adding items has to be as easy as possible. The app has to offer a labeling function for containers, which allows to print the inventory of a container as a list or i can print a QR code with a deeplink into the containers inventory in the app."

## Approved interface · Parts Bench

[All screens and implementation rules](design/README.md) · [Downloadable interactive prototype](design/prototype.html) · [Visual acceptance](quickstart.md#visual-acceptance)

| **Items** | **Title** | **Item detail** |
|:---:|:---:|:---:|
| [![Items: 27 items · two at zero](design/screens/items.png)](design/screens/items.png) | [![Title: Enter M3 standoffs brass](design/screens/add-title.png)](design/screens/add-title.png) | [![Item detail: M4 × 20 wood screws](design/screens/detail.png)](design/screens/detail.png) |
| 27 items · two at zero | Enter M3 standoffs brass | M4 × 20 wood screws |

![Desktop inventory with selected item beside the list](design/screens/desktop.png)

The gallery defines the required appearance. The prototype illustrates the flow; its simulated scanner, sample data and demo-only storage are not production features.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Quickly add and count items (Priority: P1)

As a hobbyist or tradesperson, I want to record a spare part, tool or consumable in my
inventory with as little effort as possible — a title, then a quantity (pre-filled with
1), save — and then finish the details (photo, description, corrections) right in the
item's detail view, which opens immediately after saving.

**Why this priority**: Without items and quantities there is no inventory. This is the
smallest slice that already delivers value ("how many M4 screws do I have left?") and it
is the action performed most often, so its ease decides whether the app gets used at all.

**Independent Test**: Can be fully tested by creating several items through the title →
quantity wizard (some saved with the pre-filled quantity, some with an entered quantity,
some subsequently enriched with photo and description in their detail view), then using
and restocking them, closing and reopening the app, and checking that every item and
count is still correct.

**Acceptance Scenarios**:

1. **Given** the item list, **When** the user taps "add item", enters the title "M4 x 20
   screws" and taps "next", **Then** the app shows the quantity step with "1" pre-filled.
2. **Given** the quantity step showing 50, **When** the user taps "save", **Then** the
   item is created with title "M4 x 20 screws" and quantity 50, and its detail view opens.
3. **Given** the detail view right after creating an item, **When** the user adds a photo
   and a description, and edits the title or quantity, **Then** the item reflects all
   changes without leaving the detail view.
4. **Given** the detail view of a saved item, **When** the user starts "add another item",
   **Then** the add-item flow begins again from the detail view — without returning to the
   item list — with the previously chosen container and location preselected.
5. **Given** an item with quantity 50, **When** the user taps the "use one" control on that
   item, **Then** the quantity immediately shows 49 without opening any edit form.
6. **Given** an item with quantity 49, **When** the user taps the "restock one" control,
   **Then** the quantity shows 50.
7. **Given** an item with quantity 50, **When** the user chooses to adjust by a specific
   amount and enters "use 12", **Then** the quantity shows 38.
8. **Given** an item with quantity 0, **When** the user taps "use one", **Then** the
   quantity stays 0 and the user is told the item is out of stock.
9. **Given** an item was just adjusted, **When** the user closes and reopens the app,
   **Then** the adjusted quantity is still shown.
10. **Given** an existing item, **When** the user edits its title, image, description or
   quantity, or deletes it after confirming, **Then** the change is reflected everywhere
   the item appears.
11. **Given** 50 screws, **When** the user uses 12 and taps **Undo** once,
    **Then** 38 returns to 50 everywhere, including after reopening. Two rapid uses
    followed by Undo reverse only the second use. A stale Undo cannot replace newer data.

---

### User Story 2 - Organize items in containers and locations (Priority: P2)

As the user, I want to put items into containers (boxes, drawers, bins, cases) and assign
locations (e.g. "Garage – Shelf 3") either to an item directly or to its container, so
that the app always tells me where I will physically find each item.

**Why this priority**: Knowing *where* something is, is the second core need after knowing
*that* and *how many*. It builds on items from Story 1 and is the foundation for search
results that show whereabouts and for container labels.

**Independent Test**: Can be fully tested by creating locations and containers, assigning
items to containers and/or locations, then opening each item and verifying the displayed
whereabouts follow the inheritance rule, including after moving a container.

**Acceptance Scenarios**:

1. **Given** an existing item and a container "Box A", **When** the user assigns the item
   to "Box A", **Then** the item shows "Box A" as its container and appears in the
   inventory of "Box A".
2. **Given** container "Box A" with location "Garage – Shelf 3" and an item in "Box A"
   without its own location, **When** the user views the item, **Then** the item's
   location is shown as "Garage – Shelf 3" (inherited from "Box A").
3. **Given** an item in "Box A" that has its own location "Workbench", **When** the user
   views the item, **Then** the item's location is shown as "Workbench", not the
   container's location.
4. **Given** "Box A" containing three items without their own locations, **When** the user
   changes the location of "Box A" to "Basement", **Then** all three items show
   "Basement" as their location without any further action.
5. **Given** an item that is in no container, **When** the user assigns it the location
   "Drawer cabinet", **Then** the item shows "Drawer cabinet" as its location.
6. **Given** the add-item form, **When** the user creates a new container or location
   inline while adding the item, **Then** the item is saved with that container or
   location without leaving the add-item flow.
7. **Given** an item in "Box A", **When** the user moves it to "Box B" or removes it from
   any container, **Then** the item's container and resolved location update accordingly.
8. **Given** an item with neither its own location nor a container location, **When** the
   user views it, **Then** the app shows that no location is known.

---

### User Story 3 - Search across items, containers and locations (Priority: P2)

As the user, I want one search that finds items, containers and locations by name (and
items also by description), so I can quickly find a thing and see where it is.

**Why this priority**: Search is how the user retrieves anything once the inventory grows
beyond a handful of entries. It depends on Story 1 (items) and is most useful with Story 2
(whereabouts), so it ranks alongside Story 2.

**Independent Test**: Can be fully tested by populating an inventory with known items,
containers and locations, searching for full and partial terms in different letter cases,
and verifying the right results of each kind are returned with their whereabouts.

**Acceptance Scenarios**:

1. **Given** an item "Cordless drill" in container "Tool case" at location "Garage",
   **When** the user searches "drill", **Then** the item appears in the results showing
   its quantity, container "Tool case" and location "Garage".
2. **Given** a container "Screw box" and a location "Screw shelf", **When** the user
   searches "screw", **Then** results include items, the container and the location
   matching "screw", each clearly labelled by kind.
3. **Given** an item "Sandpaper P120", **When** the user searches "SANDPAPER" or "paper",
   **Then** the item is found (case-insensitive, partial match).
4. **Given** an item whose description mentions "fits Bosch grinder", **When** the user
   searches "bosch", **Then** the item is found.
5. **Given** search results, **When** the user selects a container or location result,
   **Then** the user sees that container's inventory or all containers and items at that
   location.
6. **Given** an item in the search results, **When** the user taps "use one" directly in
   the results, **Then** its quantity decreases by one without leaving the results.
7. **Given** a search term with no matches, **When** the user searches, **Then** the app
   states that nothing was found and offers to add a new item with that term as its title.

---

### User Story 4 - Label containers with printed lists and QR codes (Priority: P3)

As the user, I want to print a label for a container — either a list of its current
contents or a QR code — and when I scan the QR code with my phone, the app opens that
container's inventory directly.

**Why this priority**: Labels connect the physical boxes to the app and save opening boxes
or searching. They require containers (Story 2) to exist, and the app is already useful
without them, so they come last.

**Independent Test**: Can be fully tested by creating a container with items, producing
the inventory-list label and the QR-code label, printing or saving them, then scanning the
QR code from inside the app and confirming the container's inventory opens.

**Acceptance Scenarios**:

1. **Given** container "Box A" with 5 items, **When** the user chooses "print inventory
   list", **Then** a printable document is produced showing the container name, its
   location, the generation date and each item's title, quantity and resolved location.
   An item stored at the Workbench shows “Workbench · own” even when the box is on
   Shelf 3. An item following the box shows “Shelf 3 · via box”.
2. **Given** container "Box A", **When** the user chooses "print QR label", **Then** a
   printable label is produced showing a QR code and the container's name in
   human-readable text.
3. **Given** a printed QR label for "Box A", **When** the user scans it with the app's own
   scan function on the device on which the app is installed, **Then** the app opens directly to the inventory of "Box A".
4. **Given** a printed QR label for "Box A", **When** "Box A" is later renamed, moved to a
   different location, or its contents change, **Then** scanning the same label still
   opens the current inventory of that container.
5. **Given** a QR label of a container that has since been deleted, **When** the user
   scans it, **Then** the app states that the container no longer exists instead of
   showing an error or an unrelated container.
6. **Given** the print or export step, **When** the user chooses to save instead of print,
   **Then** the label or list is available as a file the user can print later.

---

### Edge Cases

- **Quantity floor**: decreasing below 0 by one or by an entered amount is rejected; the
  quantity stays at its previous value (or at 0) and the user is informed.
- **Invalid quantity input**: non-numeric, fractional or negative quantities entered
  manually are rejected with a clear message; the previous value is kept.
- **Very large quantities**: quantities up to at least 999,999 are accepted and displayed
  in full.
- **Missing title**: an item cannot be saved without a title; the user is told the title
  is required. Titles consisting only of spaces count as missing.
- **Cancelling mid-add**: Back from quantity returns to title without losing the title,
  quantity or selected container and location. Next restores the entered quantity. Back
  from title, Cancel from either step or closing the app discards the item draft. No
  partial item is saved. Containers or locations already confirmed inline remain saved.
- **Duplicate names**: two items, containers or locations may share the same name; search
  results and pickers show enough context (container, location) to tell them apart.
- **Deleting a container that holds items**: after confirmation, the items are kept and
  become unassigned (no container); items that relied on the container's location then
  show "no location known". The confirmation states how many items are affected.
- **Deleting a location in use**: after confirmation, items and containers that used it
  lose that location; the confirmation states how many items and containers are affected.
- **Empty container**: an inventory-list label for an empty container prints the header
  and an explicit "no items" line.
- **Long inventories**: an inventory list for a container with many items continues over
  multiple pages without cutting off entries.
- **Image problems**: if the user cancels taking a photo or the camera/photo library is
  unavailable or permission is denied, the item can still be saved without an image.
- **Scanning without the app**: scanning a QR label on a device without the app installed
  is not supported in v1 (see Assumptions); the human-readable container name printed on
  every QR label still lets the user find the container via search.
- **App closed mid-change**: if the app is closed or the device loses power while adding
  an item or adjusting a quantity, already confirmed changes are preserved and
  unconfirmed entries are not saved half-complete.
- **Rapid repeated taps**: tapping "use one" several times in quick succession reduces
  the quantity by exactly the number of taps.

## Requirements *(mandatory)*

### Functional Requirements

**Items & quantities**

- **FR-001**: Creating an item MUST be a two-step flow: the user enters a title first,
  taps "next", is shown a quantity step, and saves. Image, description, container and
  location MUST be optional at creation and MUST be addable or editable afterwards from
  the item's detail view.
- **FR-002**: An item MUST have a title (required, non-blank), at most one optional image,
  an optional free-text description and a quantity.
- **FR-003**: The quantity step of the add-item flow MUST pre-fill a quantity of 1, so
  saving without changing it creates the item with quantity 1.
- **FR-004**: Quantities MUST be whole numbers between 0 and at least 999,999 inclusive;
  the system MUST reject any change that would make a quantity negative or fractional and
  MUST keep the previous value.
- **FR-005**: Users MUST be able to decrease ("use") and increase ("restock") an item's
  quantity by one with a single tap from the item detail view, from container
  inventories and from search results, without opening an edit form.
- **FR-006**: Users MUST be able to decrease or increase an item's quantity by an entered
  amount, or set it to an exact value, in no more than three interactions after selecting
  the item.
- **FR-007**: Users MUST be able to add an image to an item by taking a photo with the
  device camera or choosing an existing picture, and to replace or remove it later.
- **FR-008**: Users MUST be able to edit all attributes of an item and to delete an item
  after explicit confirmation.
- **FR-009**: After saving a new item, the system MUST open that item's detail view, from
  which the user MUST be able to add or change the image, description, title and
  quantity, and MUST be able to start adding the next new item (e.g. an "add another"
  action) without leaving the detail view, keeping the previously chosen container and
  location preselected.
- **FR-010**: When an item is added from inside a container's inventory, that container
  MUST be preselected for the new item.
- **FR-011**: The system MUST indicate visually when an item's quantity is 0
  (out of stock).

**Containers & locations**

- **FR-012**: Users MUST be able to create, rename and delete containers; a container MUST
  have a name and MAY have one location.
- **FR-013**: Users MUST be able to create, rename and delete locations; a location MUST
  have a name.
- **FR-014**: Users MUST be able to assign an item to at most one container, move it to
  another container, or remove it from its container.
- **FR-015**: Users MUST be able to assign at most one location directly to an item and to
  remove it.
- **FR-016**: The system MUST resolve an item's location as follows: the item's own
  location if set; otherwise its container's location if the item is in a container that
  has a location; otherwise "no location known". This resolved location MUST be used
  consistently in item views, container inventories, search results and inventory lists,
  and MUST indicate whether it is the item's own or inherited from the container.
- **FR-017**: Changing a container's location MUST immediately change the resolved
  location of all its items that have no location of their own.
- **FR-018**: Users MUST be able to create a new container or location from within the
  add-item and edit-item flows without leaving them.
- **FR-019**: Users MUST be able to view a container's inventory: its name, location and
  every item it contains with title, quantity and image thumbnail.
- **FR-020**: Users MUST be able to view a location: the containers assigned to it and the
  items whose resolved location is that location.
- **FR-021**: Deleting a container or a location MUST require explicit confirmation that
  states how many items (and, for locations, containers) are affected; it MUST NOT delete
  any items, and affected items/containers MUST become unassigned from the deleted
  record.

**Search**

- **FR-022**: The system MUST provide a single search that matches items (by title and
  description), containers (by name) and locations (by name).
- **FR-023**: Search MUST be case-insensitive and MUST match partial words anywhere in the
  searched text.
- **FR-024**: Search results MUST be grouped or labelled by kind (item, container,
  location); each item result MUST show its quantity, container (if any) and resolved
  location.
- **FR-025**: Selecting a container or location result MUST open that container's
  inventory or that location's view; selecting an item result MUST open the item.
- **FR-026**: When a search returns no results, the system MUST offer to create a new item
  using the search term as its title.

**Labeling**

- **FR-027**: For any container, users MUST be able to generate a printable inventory
  list containing the container name, its location (or "no location"), the generation
  date, and each item's title, quantity and resolved location with its source (FR-016),
  or “No location known”. Preview, print and saved file MUST use the same snapshot
  taken when the preview opens. Reopen the preview to capture changes.
- **FR-028**: For any container, users MUST be able to generate a printable QR label
  containing a QR code and the container name in human-readable text.
- **FR-029**: The QR code MUST encode a deeplink to the container. The app MUST offer its
  own scan function that opens that container's inventory directly, on every supported
  device. Where the device lets its standard camera hand links to the installed app,
  scanning with that camera MUST open the same inventory.
- **FR-030**: A container's deeplink MUST stay the same for the life of the container,
  regardless of renaming, relocation or changes to its contents.
- **FR-031**: Opening a deeplink to a container that no longer exists MUST show a clear
  message that the container was not found.
- **FR-032**: Users MUST be able to send generated labels and lists to a printer available
  to the device or save them as a file for later printing.

**Data reliability**

- **FR-033**: Every confirmed change (create, edit, quantity adjustment, assignment,
  delete) MUST be stored durably before it is shown as completed and MUST survive closing
  the app and restarting the device.
- **FR-034**: The app's core functions (adding, editing, adjusting, searching, viewing
  containers and locations, and opening container deeplinks) MUST work without an
  internet connection.

**Interface and correction**

- **FR-035**: All inventory views MUST follow the approved [Parts Bench visual contract](design/README.md).
  On phones, dock the full-width primary action above navigation without covering rows.
  On wide screens keep the list beside the selected record. Retain one-tap counts,
  visible search on lists, clear location source and accessible controls at larger text sizes.
- **FR-036**: After a confirmed use, restock or exact quantity change, offer one-tap
  **Undo** for the latest change for five seconds, pausing on hover or focus. No extra
  confirmation step. A newer count change replaces the offer. Undo must persist a new
  correction, never erase history, resurrect an item or overwrite intervening edits.
  Reject stale or failed corrections with feedback. No Undo for creation, deletion or Undo itself.

### Key Entities *(include if feature involves data)*

- **Item**: A spare part, tool or consumable the user owns. Attributes: title (required),
  optional single image, optional description, quantity. Optionally belongs to exactly
  one Container; optionally has its own Location. Its *resolved location* is its own
  location if set, otherwise its container's location, otherwise unknown.
- **Container**: A physical storage unit (box, bin, drawer, case) that holds zero or more
  Items. Attributes: name (required), optional Location, and a permanent identity that is
  used for its deeplink/QR code. Containers do not contain other containers in v1.
- **Location**: A named physical place (e.g. "Garage – Shelf 3"). Can be assigned to
  Containers and directly to Items; one location can be used by many containers and
  items.
- **Quantity**: The count of units of an Item currently on hand; a whole number, never
  below 0. Changed by "use" (decrement) and "restock" (increment) adjustments or by
  setting an exact value.
- **Container Label**: A printable output for one Container, either an inventory list
  (snapshot of contents at generation time) or a QR label (deeplink to the container's
  live inventory in the app).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can add a new item in no more than 3 interactions (open add, enter
  title and tap "next", tap "save" on the pre-filled quantity step) and in under
  10 seconds.
- **SC-002**: A user can add 10 items to the same container in a row in under 2 minutes
  using the "add another" action from the item detail view.
- **SC-003**: A user can record using or restocking one unit of an item in 1 interaction
  once the item is visible, and in no more than 3 interactions starting from a scanned
  container QR code.
- **SC-004**: With an inventory of 5,000 items, search results appear within 1 second of
  the user finishing typing for 95% of searches.
- **SC-005**: In usability testing, at least 90% of first-time users can find where a
  named item is stored using search, without help, within 30 seconds.
- **SC-006**: 100% of scans of a printed QR label for an existing container, made with the
  app's scan function, open that container's inventory, including after the container has been renamed or moved.
- **SC-007**: 0 confirmed changes are lost across app restarts and device restarts in
  reliability testing of at least 500 mixed changes.
- **SC-008**: 0 instances of negative or fractional quantities can be produced through
  any user action.
- **SC-009**: A printable inventory list or QR label for a container can be produced in
  no more than 4 interactions from the container's inventory view.
- **SC-010**: Every implemented screen and changed state passes the [visual review checklist](design/README.md#review-checklist)
  with no unapproved visual differences, obscured actions or horizontal page overflow.
  At 320 px and 200% text, quantities and essential actions remain readable and usable.

## Assumptions

- **Single user, no accounts**: the app is a personal tool for one person on their own
  device; there are no user accounts, sign-in, sharing or multi-user collaboration in v1.
- **Mobile-first**: the primary devices are a phone or tablet, because QR scanning, taking
  item photos and following deeplinks happen on such devices in the workshop. The
  responsive desktop layout is also required in v1 (FR-035), without adding steps on mobile.
- **Whole-number quantities**: quantity is a whole number of units that never goes
  negative; units of measure (meters, liters, packs) and fractional amounts are out of
  scope for v1 — the user encodes the unit in the title if needed (e.g. "Cable ties
  (packs of 100)").
- **Default quantity**: the quantity step of the add flow is pre-filled with 1, so the
  user can save without typing a quantity.
- **Two-step adding**: adding an item is a two-step flow (title, then quantity); image,
  description, title and quantity are completed or corrected in the item detail view,
  which opens immediately after saving.
- **No nesting**: containers cannot be placed inside other containers in v1; a container
  has its own location instead.
- **One image per item**: each item has at most one optional image.
- **Single location per record**: an item or container has at most one location; an item
  is in at most one container.
- **Labeling is export-and-print**: labels and lists are produced as printable output that
  the user prints with any printer the device can reach or saves as a file; special label
  printer integration, label size templates and batch printing of many containers are out
  of scope for v1.
- **Inventory list is a snapshot**: a printed inventory list reflects the contents at the
  time the preview opens and must be regenerated to reflect later changes; the QR label always
  leads to the live inventory.
- **Adjustment types**: quantity changes are increments (restock) and decrements (use), by
  one or by an entered amount, plus setting an exact value; no history log of adjustments
  or low-stock alerts in v1.
- **Search scope**: search spans items (title and description), containers (name) and
  locations (name); filtering, sorting options and barcode scanning of products are out of
  scope for v1.
- **QR scanning**: QR codes are scanned with the scan function inside the app; this works
  on every supported device. The device's standard camera is an additional way in where
  the platform hands the link to the installed app (Android). On iPhone and iPad it opens
  the link in the browser, which cannot see the app's data, so the app explains there to
  scan from inside the app (accepted by the user, 2026-12-26). The app is assumed to be
  installed on the scanning device.
- **Local data**: inventory data is stored on the user's device; cloud sync, backup
  services and import from other tools are out of scope for v1.
