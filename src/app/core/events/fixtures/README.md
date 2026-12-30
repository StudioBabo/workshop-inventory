# Golden events

One binary `EventEnvelope` per v1 `EventType`, as stored on devices. They must decode to the
same values in every later version ([rules](../../../../../specs/001-inventory-app/contracts/events.md)),
so **never regenerate or edit one to make a test pass**. Add a file when an event type is added.

They were encoded with `buf convert`, not with the app's own runtime:

```sh
npx buf convert proto --type workshop.inventory.events.v1.EventEnvelope \
  --from event.json --to src/app/core/events/fixtures/<event-type>.bin#format=binpb
```
