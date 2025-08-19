#!/bin/bash
# run_pipeline.sh
# Orchestrate multi-agent generation pipeline using LM Studio API and validate outputs.

set -e

# Prompt for theme from user
if [ -t 0 ]; then
  # Running interactively
  echo -n "Enter theme: "
  read THEME
else
  # Non-interactive fallback; default theme
  THEME="default_world"
fi

BUILD_DIR="build"
mkdir -p "$BUILD_DIR"

LM_URL="http://localhost:1234/v1/chat/completions"
MODEL="Qwen2.5-7B-Instruct"

# Helper function to call LM Studio API. Accepts system prompt file and user JSON string.
call_lm() {
  local sys_file="$1"
  local user_payload="$2"
  # Read system prompt content
  local sys_content
  sys_content=$(<"$sys_file")
  # Construct JSON payload via jq to ensure proper quoting
  local payload
  payload=$(jq -n \
    --arg model "$MODEL" \
    --arg system "$sys_content" \
    --arg user "$user_payload" \
    '{model: $model, response_format:{type:"json_object"}, messages:[{role:"system", content:$system},{role:"user", content:$user}], temperature:0.1}')
  # Perform API call
  curl -s "$LM_URL" -H "Content-Type: application/json" -d "$payload" | jq -r '.choices[0].message.content'
}

echo "Running architect agent..."
# Prepare user payload for architect
ARCH_USER=$(jq -n --arg theme "$THEME" '{ theme: $theme, tile_size: 32, palette: "DB32", style: "top down 16 bit console, crisp outlines, no antialias", interactions: 8 }')
ARCHITECT_JSON=$(call_lm "prompts/architect_system.md" "$ARCH_USER")
echo "$ARCHITECT_JSON" > "$BUILD_DIR/architect.json"
node scripts/validate_json.mjs "$BUILD_DIR/architect.json" schemas/architect.schema.json

echo "Running world engineer..."
# Prepare world engineer user payload
WORLD_USER=$(jq -n --argjson architect "$(cat "$BUILD_DIR/architect.json")" '{ architect: $architect }')
WORLD_JSON=$(call_lm "prompts/engineer_world_system.md" "$WORLD_USER")
echo "$WORLD_JSON" > "$BUILD_DIR/world_spec.json"
node scripts/validate_json.mjs "$BUILD_DIR/world_spec.json" schemas/engineer_world.schema.json

echo "Running art plan engineer..."
ART_USER=$(jq -n --argjson world "$(cat "$BUILD_DIR/world_spec.json")" '{ world: $world, tile_size: 32, palette: "DB32", style: "top down 16 bit console, crisp outlines, no antialias" }')
ART_JSON=$(call_lm "prompts/engineer_art_plan_system.md" "$ART_USER")
echo "$ART_JSON" > "$BUILD_DIR/art_plan.json"
node scripts/validate_json.mjs "$BUILD_DIR/art_plan.json" schemas/engineer_art_plan.schema.json

echo "Running dialogue engineer..."
DLG_USER=$(jq -n --argjson world "$(cat "$BUILD_DIR/world_spec.json")" '{ world: $world, interactions: 8 }')
DLG_JSON=$(call_lm "prompts/engineer_dialogue_system.md" "$DLG_USER")
echo "$DLG_JSON" > "$BUILD_DIR/dialogue.json"
node scripts/validate_json.mjs "$BUILD_DIR/dialogue.json" schemas/engineer_dialogue.schema.json

echo "Running abilities engineer..."
ABL_USER=$(jq -n --argjson world "$(cat "$BUILD_DIR/world_spec.json")" '{ world: $world, total: 24 }')
ABL_JSON=$(call_lm "prompts/engineer_abilities_system.md" "$ABL_USER")
echo "$ABL_JSON" > "$BUILD_DIR/abilities.json"
node scripts/validate_json.mjs "$BUILD_DIR/abilities.json" schemas/engineer_abilities.schema.json

echo "Running status effects engineer..."
STS_USER=$(jq -n --argjson world "$(cat "$BUILD_DIR/world_spec.json")" '{ world: $world, total: 12 }')
STS_JSON=$(call_lm "prompts/engineer_status_system.md" "$STS_USER")
echo "$STS_JSON" > "$BUILD_DIR/status_effects.json"
node scripts/validate_json.mjs "$BUILD_DIR/status_effects.json" schemas/engineer_status.schema.json

echo "Running inventory engineer..."
INV_USER=$(jq -n --argjson world "$(cat "$BUILD_DIR/world_spec.json")" '{ world: $world, total: 60 }')
INV_JSON=$(call_lm "prompts/engineer_inventory_system.md" "$INV_USER")
echo "$INV_JSON" > "$BUILD_DIR/inventory.json"
node scripts/validate_json.mjs "$BUILD_DIR/inventory.json" schemas/engineer_inventory.schema.json

echo "Running events engineer..."
EVT_USER=$(jq -n --argjson world "$(cat "$BUILD_DIR/world_spec.json")" '{ world: $world, total: 30 }')
EVT_JSON=$(call_lm "prompts/engineer_events_system.md" "$EVT_USER")
echo "$EVT_JSON" > "$BUILD_DIR/events.json"
node scripts/validate_json.mjs "$BUILD_DIR/events.json" schemas/engineer_events.schema.json

echo "Running quests engineer..."
QST_USER=$(jq -n --argjson architect "$(cat "$BUILD_DIR/architect.json")" --argjson world "$(cat "$BUILD_DIR/world_spec.json")" '{ architect: $architect, world: $world }')
QST_JSON=$(call_lm "prompts/engineer_quests_system.md" "$QST_USER")
echo "$QST_JSON" > "$BUILD_DIR/quests.json"
node scripts/validate_json.mjs "$BUILD_DIR/quests.json" schemas/engineer_quests.schema.json

echo "Stitching data into app/data..."
node scripts/stitch.mjs

# Prepare context for demiurge
echo "Preparing demiurge context..."
jq -n \
  --slurpfile world app/data/world_spec.json \
  --slurpfile dialogue app/data/dialogue.json \
  --slurpfile abilities app/data/abilities.json \
  --slurpfile status app/data/status_effects.json \
  --slurpfile inventory app/data/inventory.json \
  --slurpfile events app/data/events.json \
  --slurpfile quests app/data/quests.json \
  --argjson allowed '["app/main.js","app/illusion.js","app/data/world_spec.json","app/data/dialogue.json","app/data/abilities.json","app/data/status_effects.json","app/data/inventory.json","app/data/events.json","app/data/quests.json","app/atlas.json","app/atlas.png"]' \
  '{ world: $world[0], dialogue: $dialogue[0], abilities: $abilities[0], status: $status[0], inventory: $inventory[0], events: $events[0], quests: $quests[0], allowed_files: $allowed }' \
  > "$BUILD_DIR/demiurge_context.json"

# Run demiurge passes
for PASS in 0 0.25 0.5 0.75 1; do
  echo "Running demiurge pass $PASS..."
  DEM_USER=$(jq -n --slurpfile ctx "$BUILD_DIR/demiurge_context.json" --argjson pass "$PASS" --argjson budget 0.1 '{ context: $ctx[0], pass_target: $pass, budget_ratio: $budget }')
  PLAN_JSON=$(call_lm "prompts/demiurge_system.md" "$DEM_USER")
  echo "$PLAN_JSON" > "$BUILD_DIR/demiurge_plan_${PASS}.json"
  node scripts/validate_json.mjs "$BUILD_DIR/demiurge_plan_${PASS}.json" schemas/demiurge_plan.schema.json
  node scripts/apply_demiurge_plan.mjs "$BUILD_DIR/demiurge_plan_${PASS}.json"
done

echo "Running integrity validation..."
node scripts/validate_integrity.mjs

echo "Pipeline complete. Results are in app/data and build directories."