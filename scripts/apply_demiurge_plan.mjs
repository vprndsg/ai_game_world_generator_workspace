#!/usr/bin/env node
/*
 * apply_demiurge_plan.mjs
 *
 * Apply a demiurge plan to the project's files. A demiurge plan is a JSON
 * document conforming to the demiurge_plan schema. It contains a list
 * of operations (ops) to perform on various files: JSON patches, anchor
 * replacements in JS files, overlay merges, or pixel patches to the
 * sprite atlas. This script enforces a budget on the number of lines
 * changed across all allowed files, and will abort if the plan exceeds
 * the allotted budget. Pixel patches do not count towards the line budget.
 */

import fs from 'fs/promises';
import fss from 'fs';
import path from 'path';
import Jimp from 'jimp';

const readTxt = async (p) => fs.readFile(p, 'utf8');
const writeTxt = async (p, s) => fs.writeFile(p, s, 'utf8');
const readJson = async (p) => JSON.parse(await readTxt(p));
const writeJson = async (p, o) => writeTxt(p, JSON.stringify(o, null, 2));

function lineCount(s) {
  return s.split(/\n/).length;
}

function deepMerge(target, source) {
  for (const k of Object.keys(source)) {
    const sv = source[k];
    const tv = target[k];
    if (sv && typeof sv === 'object' && !Array.isArray(sv)) {
      if (!tv || typeof tv !== 'object' || Array.isArray(tv)) {
        target[k] = {};
      }
      deepMerge(target[k], sv);
    } else {
      target[k] = sv;
    }
  }
  return target;
}

function get(obj, pathStr) {
  const segs = pathStr.split('/').slice(1);
  let cur = obj;
  for (const s of segs) {
    cur = cur[s];
  }
  return cur;
}

function set(obj, pathStr, value) {
  const segs = pathStr.split('/').slice(1);
  let cur = obj;
  for (let i = 0; i < segs.length - 1; i++) {
    cur = cur[segs[i]];
  }
  cur[segs[segs.length - 1]] = value;
}

function del(obj, pathStr) {
  const segs = pathStr.split('/').slice(1);
  let cur = obj;
  for (let i = 0; i < segs.length - 1; i++) {
    cur = cur[segs[i]];
  }
  delete cur[segs[segs.length - 1]];
}

async function applyJsonPatch(file, patch) {
  const before = await readTxt(file);
  const obj = JSON.parse(before);
  for (const op of patch) {
    if (op.op === 'add' || op.op === 'replace') {
      set(obj, op.path, op.value);
    } else if (op.op === 'remove') {
      del(obj, op.path);
    } else {
      throw new Error('Unsupported patch op ' + op.op);
    }
  }
  const after = JSON.stringify(obj, null, 2);
  await writeTxt(file, after);
  return Math.abs(lineCount(after) - lineCount(before));
}

async function applyOverlayMerge(file, mergeObj) {
  const before = await readTxt(file);
  const obj = JSON.parse(before);
  deepMerge(obj, mergeObj);
  const after = JSON.stringify(obj, null, 2);
  await writeTxt(file, after);
  return Math.abs(lineCount(after) - lineCount(before));
}

async function applyAnchorReplace(file, anchorStart, anchorEnd, text) {
  const before = await readTxt(file);
  const i = before.indexOf(anchorStart);
  const j = before.indexOf(anchorEnd, i + anchorStart.length);
  if (i === -1 || j === -1) {
    throw new Error(`Anchor not found in ${file}`);
  }
  const after = before.slice(0, i + anchorStart.length) + '\n' + text + '\n' + before.slice(j);
  await writeTxt(file, after);
  return Math.abs(lineCount(after) - lineCount(before));
}

// DB32 palette for pixel patches
const DB32 = [
  '#000000','#222034','#45283c','#663931','#8f563b','#df7126','#d9a066','#eec39a',
  '#fbf236','#99e550','#6abe30','#37946e','#4b692f','#524b24','#323c39','#3f3f74',
  '#306082','#5b6ee1','#639bff','#5fcde4','#cbdbfc','#ffffff','#9badb7','#847e87',
  '#696a6a','#595652','#76428a','#ac3232','#d95763','#d77bba','#8f974a','#8a6f30'
];

async function applyPixelPatches(file, assetName, patches) {
  // file is atlas.png; meta stored in app/atlas.json
  const atlasPath = file;
  const metaPath = 'app/atlas.json';
  let atlas;
  if (fss.existsSync(atlasPath)) {
    atlas = await Jimp.read(atlasPath);
  } else {
    atlas = new Jimp(320, 320, 0x00000000);
  }
  let meta;
  if (fss.existsSync(metaPath)) {
    meta = JSON.parse(await readTxt(metaPath));
    if (!meta.frames) meta.frames = {};
  } else {
    meta = { frames: {} };
  }
  if (!meta.frames[assetName]) {
    const count = Object.keys(meta.frames).length;
    const cols = 10;
    const xIndex = count % cols;
    const yIndex = Math.floor(count / cols);
    const x = xIndex * 32;
    const y = yIndex * 32;
    const neededWidth = x + 32;
    const neededHeight = y + 32;
    if (neededWidth > atlas.bitmap.width || neededHeight > atlas.bitmap.height) {
      const newWidth = Math.max(atlas.bitmap.width, neededWidth);
      const newHeight = Math.max(atlas.bitmap.height, neededHeight);
      atlas = atlas.contain(newWidth, newHeight, Jimp.HORIZONTAL_ALIGN_LEFT | Jimp.VERTICAL_ALIGN_TOP);
    }
    meta.frames[assetName] = { frame: { x, y, w: 32, h: 32 } };
  }
  const { x: fx, y: fy } = meta.frames[assetName].frame;
  for (const p of patches) {
    const color = Jimp.cssColorToHex(DB32[p.color_index]);
    atlas.setPixelColor(color, fx + p.x, fy + p.y);
  }
  await atlas.writeAsync(atlasPath);
  await writeJson(metaPath, meta);
  // Pixel patches do not count against line budget
  return 0;
}

async function computeBudget(allowedFiles, budgetRatio) {
  let totalLines = 0;
  for (const f of allowedFiles) {
    if (fss.existsSync(f)) {
      const content = await readTxt(f);
      // Only consider code and JSON files for budget
      if (f.endsWith('.js') || f.endsWith('.json')) {
        totalLines += lineCount(content);
      }
    }
  }
  const maxDelta = Math.floor(totalLines * budgetRatio);
  return { totalLines, maxDelta };
}

async function main() {
  const planPath = process.argv[2];
  if (!planPath) {
    console.error('Usage: apply_demiurge_plan.mjs <plan.json>');
    process.exit(1);
  }
  const plan = await readJson(planPath);
  const { totalLines, maxDelta } = await computeBudget(plan.allowed_files, plan.budget_ratio);
  let usedDelta = 0;
  for (const op of plan.ops) {
    if (!plan.allowed_files.includes(op.file)) {
      throw new Error(`File ${op.file} not allowed in this plan`);
    }
    let delta = 0;
    switch (op.type) {
      case 'json_patch':
        delta = await applyJsonPatch(op.file, op.patch || []);
        break;
      case 'overlay_merge':
        delta = await applyOverlayMerge(op.file, op.merge || {});
        break;
      case 'anchor_replace':
        delta = await applyAnchorReplace(op.file, op.anchor_start, op.anchor_end, op.text || '');
        break;
      case 'pixel_patches':
        delta = await applyPixelPatches(op.file, op.asset_name, op.patches || []);
        break;
      default:
        throw new Error('Unsupported op type ' + op.type);
    }
    if (usedDelta + delta > maxDelta) {
      throw new Error('Demiurge plan exceeds budget');
    }
    usedDelta += delta;
  }
  const result = { pass_target: plan.pass_target, budget: { total_lines: totalLines, max_delta: maxDelta, used_delta: usedDelta } };
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});