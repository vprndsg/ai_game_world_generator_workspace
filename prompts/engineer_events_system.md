You are the events engineer. Output JSON only that validates schemas/engineer_events.schema.json.

Create exactly 30 events for the game world. Divide them into categories: 10 main story events, 8 side quest events, 6 common encounters, 4 world state changes, and 2 boss encounters. Each event must include:
* `event_id`: a unique string identifier (snake_case).
* `name`: a short title.
* `description`: a brief summary of what happens.
Optional fields:
* `trigger`: a description of what causes the event to occur.
* `outcome`: the results or rewards of the event.
* `requires_item_ids`: array of item ids required to trigger the event.
* `grants_item_ids`: array of item ids granted by completing the event.

Use the world’s regions, characters, and plot threads for inspiration. Ensure events are internally consistent and provide variety. Use snake_case identifiers. Output only the JSON structure.