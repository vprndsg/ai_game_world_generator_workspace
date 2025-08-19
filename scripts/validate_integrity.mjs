#!/usr/bin/env node
/*
 * validate_integrity.mjs
 *
 * Perform cross-file integrity checks on the final app data after stitching and
 * demiurge passes. This script ensures that counts match required totals,
 * identifiers are unique, references are valid, and that the game logic
 * does not contain unreachable or missing dependencies. It also performs
 * a fixpoint computation to ensure all required quest items are obtainable.
 */

import fs from 'fs';

function j(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function set(arr) {
  return new Set(arr || []);
}

function hasAll(s, req) {
  for (const x of req) {
    if (!s.has(x)) return false;
  }
  return true;
}

function uniq(arr) {
  return new Set(arr).size === (arr || []).length;
}

function idx(arr, key) {
  const m = new Map();
  for (const o of arr || []) {
    m.set(o[key], o);
  }
  return m;
}

function ensure(cond, msg, errs) {
  if (!cond) errs.push(msg);
}

// Determine reachable dialogue nodes (assume first node is the start)
function reachableNodeIds(dialogue) {
  const nodes = dialogue.nodes || [];
  if (nodes.length === 0) return new Set();
  const start = nodes[0].node_id;
  const map = new Map();
  for (const n of nodes) map.set(n.node_id, n);
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const v = queue.shift();
    const n = map.get(v);
    for (const o of (n.options || [])) {
      if (!seen.has(o.to_id)) {
        seen.add(o.to_id);
        queue.push(o.to_id);
      }
    }
  }
  return seen;
}

function main() {
  const errs = [];
  const world = j('app/data/world_spec.json');
  const dlg = j('app/data/dialogue.json');
  const abl = j('app/data/abilities.json');
  const sts = j('app/data/status_effects.json');
  const inv = j('app/data/inventory.json');
  const evt = j('app/data/events.json');
  const qst = fs.existsSync('app/data/quests.json') ? j('app/data/quests.json') : { quests: [] };

  // Counts
  ensure(Array.isArray(dlg.dialogues) && dlg.dialogues.length === 8, 'dialogues length != 8', errs);
  ensure(Array.isArray(abl.abilities) && abl.abilities.length === 24, 'abilities length != 24', errs);
  ensure(Array.isArray(sts.status_effects) && sts.status_effects.length === 12, 'status effects length != 12', errs);
  ensure(Array.isArray(inv.items) && inv.items.length === 60, 'inventory length != 60', errs);
  ensure(Array.isArray(evt.events) && evt.events.length === 30, 'events length != 30', errs);

  // Unique ids
  const itemIds = inv.items.map((x) => x.item_id);
  const abilIds = abl.abilities.map((x) => x.ability_id);
  const evIds = evt.events.map((x) => x.event_id);
  const dialogIds = (dlg.dialogues || []).map((d) => d.dialogue_id);
  const questIds = (qst.quests || []).map((q) => q.quest_id);
  ensure(uniq(itemIds), 'duplicate item_id', errs);
  ensure(uniq(abilIds), 'duplicate ability_id', errs);
  ensure(uniq(evIds), 'duplicate event_id', errs);
  ensure(uniq(dialogIds), 'duplicate dialogue_id', errs);
  ensure(uniq(questIds), 'duplicate quest_id', errs);

  // Inventory categories
  const allowedCats = new Set(['material','consumable','weapon','armor','quest']);
  for (const it of inv.items) {
    ensure(allowedCats.has(it.category), `item ${it.item_id} bad category`, errs);
  }

  // Dialogue structure and links
  const itemIndex = idx(inv.items, 'item_id');
  for (const d of dlg.dialogues || []) {
    const nodeIndex = idx(d.nodes, 'node_id');
    ensure(nodeIndex.size === (d.nodes || []).length, `dialogue ${d.dialogue_id} duplicate node_id`, errs);
    for (const n of d.nodes || []) {
      // Option target exists
      for (const o of (n.options || [])) {
        ensure(nodeIndex.has(o.to_id), `dialogue ${d.dialogue_id} option to_id missing: ${o.to_id}`, errs);
      }
      // Requires items exist
      for (const rid of (n.requires_item_ids || [])) {
        ensure(itemIndex.has(rid), `dialogue ${d.dialogue_id} node ${n.node_id} requires missing item ${rid}`, errs);
      }
      // Grants items exist
      for (const gid of (n.grants_item_ids || [])) {
        ensure(itemIndex.has(gid), `dialogue ${d.dialogue_id} node ${n.node_id} grants missing item ${gid}`, errs);
      }
    }
    // Terminal nodes check
    const terminal = (d.nodes || []).filter((n) => !n.options || n.options.length === 0);
    ensure(terminal.length > 0, `dialogue ${d.dialogue_id} has no terminal node`, errs);
  }

  // Abilities prereqs are DAG
  const abilIndex = idx(abl.abilities, 'ability_id');
  for (const a of abl.abilities) {
    if (a.prerequisite_id != null) {
      ensure(abilIndex.has(a.prerequisite_id), `ability ${a.ability_id} bad prereq`, errs);
    }
  }
  // Cycle detection on ability tree
  (function() {
    const graph = new Map();
    for (const a of abl.abilities) {
      graph.set(a.ability_id, []);
    }
    for (const a of abl.abilities) {
      if (a.prerequisite_id != null) graph.get(a.ability_id).push(a.prerequisite_id);
    }
    const temp = new Set();
    const perm = new Set();
    let cyc = false;
    function dfs(v) {
      if (perm.has(v)) return;
      if (temp.has(v)) {
        cyc = true;
        return;
      }
      temp.add(v);
      for (const u of graph.get(v) || []) dfs(u);
      temp.delete(v);
      perm.add(v);
    }
    for (const v of graph.keys()) dfs(v);
    ensure(!cyc, 'abilities contain a cycle', errs);
  })();

  // Events links
  for (const e of evt.events || []) {
    for (const rid of (e.requires_item_ids || [])) {
      ensure(itemIndex.has(rid), `event ${e.event_id} requires missing item ${rid}`, errs);
    }
    for (const gid of (e.grants_item_ids || [])) {
      ensure(itemIndex.has(gid), `event ${e.event_id} grants missing item ${gid}`, errs);
    }
  }

  // Quest links and hints
  let mainCount = 0;
  let sideCount = 0;
  const regionNames = (world.regions || []).map((r) => r.name);
  const regionSet = new Set(regionNames);
  for (const q of qst.quests || []) {
    if (q.is_main) mainCount++; else sideCount++;
    ensure(Array.isArray(q.steps) && q.steps.length >= 3, `quest ${q.quest_id} has <3 steps`, errs);
    for (const s of q.steps || []) {
      if (s.location_hint && regionNames.length) {
        ensure(regionSet.has(s.location_hint), `quest ${q.quest_id} step ${s.step_id} bad location_hint`, errs);
      }
      for (const rid of (s.requires_item_ids || [])) {
        ensure(itemIndex.has(rid), `quest ${q.quest_id} step ${s.step_id} requires missing item ${rid}`, errs);
      }
      for (const gid of (s.grants_item_ids || [])) {
        ensure(itemIndex.has(gid), `quest ${q.quest_id} step ${s.step_id} grants missing item ${gid}`, errs);
      }
      for (const eid of (s.on_complete_events || [])) {
        ensure(evIds.includes(eid), `quest ${q.quest_id} step ${s.step_id} bad event id ${eid}`, errs);
      }
    }
  }
  ensure(mainCount === 1, 'must have exactly 1 main quest', errs);
  ensure(sideCount >= 12, 'need at least 12 side quests', errs);

  // Reachability and item provisioning fixpoint
  function reachableDialogueNodes(dialogue) {
    return reachableNodeIds(dialogue);
  }
  const reachableMap = new Map();
  for (const d of dlg.dialogues || []) {
    reachableMap.set(d.dialogue_id, reachableDialogueNodes(d));
  }
  // Items obtainable from dialogues and events (iterative)
  let obtained = new Set();
  let changed = true;
  while (changed) {
    changed = false;
    // Dialogue grants
    for (const d of dlg.dialogues || []) {
      const rset = reachableMap.get(d.dialogue_id);
      for (const n of d.nodes || []) {
        if (!rset.has(n.node_id)) continue;
        const req = n.requires_item_ids || [];
        if (hasAll(obtained, req)) {
          for (const gid of (n.grants_item_ids || [])) {
            if (!obtained.has(gid)) {
              obtained.add(gid);
              changed = true;
            }
          }
        }
      }
    }
    // Event grants
    for (const e of evt.events || []) {
      const req = e.requires_item_ids || [];
      if (hasAll(obtained, req)) {
        for (const gid of (e.grants_item_ids || [])) {
          if (!obtained.has(gid)) {
            obtained.add(gid);
            changed = true;
          }
        }
      }
    }
  }
  // Ensure all required main quest items obtainable
  const missingReq = [];
  for (const q of qst.quests || []) {
    if (!q.is_main) continue;
    for (const s of q.steps || []) {
      for (const rid of (s.requires_item_ids || [])) {
        if (!obtained.has(rid)) missingReq.push({ quest_id: q.quest_id, step_id: s.step_id, item_id: rid });
      }
    }
  }
  ensure(missingReq.length === 0, `main quest missing required items: ${JSON.stringify(missingReq)}`, errs);

  // Budget enforcement: ensure counts have not changed after demiurge
  ensure((dlg.dialogues || []).length === 8, 'demiurge changed dialogue count', errs);
  ensure((abl.abilities || []).length === 24, 'demiurge changed abilities count', errs);
  ensure((sts.status_effects || []).length === 12, 'demiurge changed status count', errs);
  ensure((inv.items || []).length === 60, 'demiurge changed inventory count', errs);
  ensure((evt.events || []).length === 30, 'demiurge changed events count', errs);

  if (errs.length) {
    console.error('INTEGRITY FAIL');
    for (const e of errs) console.error('- ' + e);
    process.exit(1);
  } else {
    console.log('INTEGRITY OK');
    console.log(`obtainable_items=${obtained.size}`);
    process.exit(0);
  }
}

main();