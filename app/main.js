// main.js
// This script loads the generated data and exposes hooks that the demiurge can patch.

// Import generated JSON data. During runtime these files will be populated by the pipeline.
import worldSpec from './data/world_spec.json' assert { type: 'json' };
import dialogues from './data/dialogue.json' assert { type: 'json' };
import abilities from './data/abilities.json' assert { type: 'json' };
import statusEffects from './data/status_effects.json' assert { type: 'json' };
import inventory from './data/inventory.json' assert { type: 'json' };
import events from './data/events.json' assert { type: 'json' };
import quests from './data/quests.json' assert { type: 'json' };

// Canvas setup
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

// Draw function stub. The demiurge may inject rendering modifications between the hooks below.
export function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  // [hook_dem_tiles_start]
  // Demiurge may replace or augment this block to apply tints or shaders.
  // [hook_dem_tiles_end]
  ctx.fillStyle = '#202020';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

// Call draw once to initialise
draw();

// Dialogue choice handler. Called when the player selects a dialogue option.
export function onChoiceSelected(choice) {
  // [hook_dem_dialogue_eval_start]
  // Demiurge may record or bias tags here.
  // [hook_dem_dialogue_eval_end]
  if (Array.isArray(choice?.grants_item_ids)) {
    for (const id of choice.grants_item_ids) {
      console.log('Granted item', id);
    }
  }
}

// Event picker function. Selects an event from a list of candidates.
export function pickEvent(candidates) {
  // [hook_dem_events_start]
  // Demiurge may bias event selection here.
  // [hook_dem_events_end]
  return candidates[Math.floor(Math.random() * candidates.length)];
}

// Expose data for debugging
console.log({ worldSpec, dialogues, abilities, statusEffects, inventory, events, quests });