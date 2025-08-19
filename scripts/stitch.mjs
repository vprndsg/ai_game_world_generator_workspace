#!/usr/bin/env node
/*
 * stitch.mjs
 *
 * This script reads the generated JSON files from the build directory,
 * links them together, resolves dependencies between quests, items, dialogue
 * and events, and writes the final game data into the app/data directory.
 * It ensures that quest items are properly associated with quests and that
 * required quest items are granted by at least one dialogue node or event.
 */

import fs from 'fs/promises';
import path from 'path';

async function readJSON(file) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

async function writeJSON(file, obj) {
  await fs.writeFile(file, JSON.stringify(obj, null, 2), 'utf8');
}

async function main() {
  // Load inputs from build
  const world = await readJSON('build/world_spec.json');
  const dialogue = await readJSON('build/dialogue.json');
  const abilities = await readJSON('build/abilities.json');
  const statusEffects = await readJSON('build/status_effects.json');
  const inventory = await readJSON('build/inventory.json');
  const events = await readJSON('build/events.json');
  const quests = await readJSON('build/quests.json');

  // Identify quest items
  const questItems = inventory.items.filter((item) => item.category === 'quest');
  const questItemIds = questItems.map((item) => item.item_id);

  // Ensure each quest step has requires and grants arrays
  for (const q of quests.quests) {
    for (const step of q.steps) {
      if (!step.requires_item_ids) step.requires_item_ids = [];
      if (!step.grants_item_ids) step.grants_item_ids = [];
      if (!step.on_complete_events) step.on_complete_events = [];
    }
  }

  // Link quest items to quests if missing
  let qi = 0;
  for (const q of quests.quests) {
    for (const step of q.steps) {
      if (step.requires_item_ids.length === 0 && qi < questItemIds.length) {
        step.requires_item_ids.push(questItemIds[qi]);
        // Tag quest item with quest_id for reference
        const item = inventory.items.find((it) => it.item_id === questItemIds[qi]);
        if (item && !item.quest_id) item.quest_id = q.quest_id;
        qi++;
      }
    }
  }

  // Guarantee that every required item can be granted by dialogues or events
  const requiredSet = new Set();
  for (const q of quests.quests) {
    for (const step of q.steps) {
      for (const rid of step.requires_item_ids) requiredSet.add(rid);
    }
  }
  const grantedSet = new Set();
  // check dialogue grants
  for (const d of dialogue.dialogues) {
    for (const n of d.nodes) {
      for (const gid of (n.grants_item_ids || [])) {
        grantedSet.add(gid);
      }
    }
  }
  // check event grants
  for (const e of events.events) {
    for (const gid of (e.grants_item_ids || [])) {
      grantedSet.add(gid);
    }
  }
  // For any required item not granted, add grant to first node of first dialogue
  const firstDialog = dialogue.dialogues[0];
  const firstNode = firstDialog.nodes[0];
  if (!firstNode.grants_item_ids) firstNode.grants_item_ids = [];
  for (const rid of requiredSet) {
    if (!grantedSet.has(rid)) {
      firstNode.grants_item_ids.push(rid);
    }
  }

  // Write final files to app/data
  await fs.mkdir('app/data', { recursive: true });
  await writeJSON('app/data/world_spec.json', world);
  await writeJSON('app/data/dialogue.json', dialogue);
  await writeJSON('app/data/abilities.json', abilities);
  await writeJSON('app/data/status_effects.json', statusEffects);
  await writeJSON('app/data/inventory.json', inventory);
  await writeJSON('app/data/events.json', events);
  await writeJSON('app/data/quests.json', quests);

  // Also write a summary of quest-item links
  const links = {
    quest_items: questItems.map((it) => ({ item_id: it.item_id, quest_id: it.quest_id || null })),
    quest_requires: quests.quests.map((q) => ({ quest_id: q.quest_id, steps: q.steps.map((s) => ({ step_id: s.step_id, requires_item_ids: s.requires_item_ids })) }))
  };
  await writeJSON('app/data/links.json', links);

  console.log('stitch complete');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});