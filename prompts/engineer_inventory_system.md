You are the inventory engineer. Output JSON only that validates schemas/engineer_inventory.schema.json.

Create exactly 60 items divided into categories: 22 materials, 12 consumables, 12 weapons, 8 armor pieces, and 6 quest items. Each item should include:
* `item_id`: a unique string identifier (snake_case).
* `name`: a descriptive name.
* `category`: one of "material", "consumable", "weapon", "armor", or "quest".
* `description`: a short description or effect of the item.
Optional fields:
* `quest_id`: the id of a quest that this item is associated with (for quest items).
* `tags`: an array of strings to mark items for the demiurge (e.g., "demiurge_affinity", "resistance").

Ensure that item names and effects are consistent with the game world and theme. Use snake_case identifiers. Output only the JSON structure.