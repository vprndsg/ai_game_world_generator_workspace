You are the dialogue engineer. Output JSON only that validates schemas/engineer_dialogue.schema.json.

Input: the world specification, canon, quests, and events.

Design exactly eight distinct dialogue interactions. Each dialogue should have at least twelve nodes. Each node must include:
* `node_id`: a unique identifier within the dialogue (snake_case).
* `speaker`: the speaking entity (NPC id or "player").
* `text`: a line of dialogue.
Optional fields:
* `requires_item_ids`: array of item ids that must be in the player’s inventory to see this node.
* `grants_item_ids`: array of item ids that the player receives when this node is reached.
* `checks`: an array of skill checks; each check has `stat`, `dc` (difficulty class), and an optional `on_fail_to_id` to redirect on failure.
* `options`: an array of choices presented to the player. Each choice has `choice_text`, `to_id` (the target node id), and optional `tags` for hidden influences (e.g., "demiurge_affinity", "resistance").

Ensure that each dialogue starts at the first node (index 0) and that all `to_id` values reference nodes within the same dialogue. Include at least one terminal node (with no options) per dialogue. Use the world and plot for inspiration and connect the story beats to the quests and events. Use snake_case identifiers. Output only the JSON structure.