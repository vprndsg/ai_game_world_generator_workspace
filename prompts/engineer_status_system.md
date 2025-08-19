You are the status effects engineer. Output JSON only that validates schemas/engineer_status.schema.json.

Design exactly 12 status effects for the game. Each status effect must have:
* `status_id`: a unique integer identifier.
* `name`: a snake_case name.
* `effect`: a brief description of the effect on the character.

Include a mix of negative effects (e.g., poison, stun), positive buffs (e.g., haste, fortify), and utility states (e.g., invisibility). Fit the names and effects to the game’s theme. Output only the JSON structure.