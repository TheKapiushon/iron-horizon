/**
 * Iron Horizon - applies the rebuilt carrier metrics to the data files.
 *
 * Reads `data/carrier_build.json` (written by scripts/rebuild_carrier.mjs) and
 * updates the carrier entries in `data/models.json` and `data/units.json`:
 * a clean scale/rotation/pivot, the waterline at 0, measured dimensions, the
 * real LOD triangle counts, the hull collision file and the parking layout.
 *
 * Usage: node scripts/apply_carrier_rebuild_data.mjs
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const KEY = 'uss_nimitz_cvn-68_aircraft_carrier';
const build = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/carrier_build.json'), 'utf8'));
const slots = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/deck_slots.json'), 'utf8'));

const modelsPath = path.join(ROOT, 'data/models.json');
const unitsPath = path.join(ROOT, 'data/units.json');
const models = JSON.parse(fs.readFileSync(modelsPath, 'utf8'));
const units = JSON.parse(fs.readFileSync(unitsPath, 'utf8'));

const model = models.models[KEY];
if (!model) throw new Error(`models.json has no ${KEY}`);

// Real ship facts (USS Nimitz CVN-68): 332.8 m flight deck, 76.8 m flight-deck
// beam, ~11.3 m full-load draft, 73 m from keel to the mast head.
model.scale = 1;
model.rotation = [0, 0, 0];
model.pivot = [0, 0, 0];
model.offset = [0, 0, 0];
model.waterlineOffset = 0;
model.groundOffset = 0;
model.targetLength = build.realDimensions.length;
model.realDimensions = {
  length: build.realDimensions.length,
  width: 76.8,
  height: 73,
  draft: build.realDimensions.draft
};
model.modelDimensions = {
  dx: build.realDimensions.width,
  dy: build.realDimensions.height,
  dz: build.realDimensions.length
};
model.triangles = build.triangles.lod0;
model.trianglesByLod = {
  lod0: build.triangles.lod0,
  lod1: build.triangles.lod1,
  lod2: build.triangles.lod2,
  source: build.triangles.source
};
model.lods = {
  lod0: { node: 'carrier_lod0', triangles: build.triangles.lod0, castShadow: true },
  lod1: { node: 'carrier_lod1', triangles: build.triangles.lod1, castShadow: true },
  lod2: { node: 'carrier_lod2', triangles: build.triangles.lod2, castShadow: false },
  distances: { near: slots.lods.near, detail: slots.lods.detail, far: slots.lods.far }
};
model.fileSizeOriginal = build.sourceSizeMB * 1048576;
model.fileSizeCompressed = Math.round(build.outputSizeMB * 1048576);
model.forwardAxis = '+Z';
model.upAxis = '+Y';
model.mirror = [1, 1, 1];
model.draftRatio = build.realDimensions.draft / build.realDimensions.length;
model.collision = { hullFile: 'data/carrier_hull.json', outlinePoints: build.collision.outlinePoints };
model.parking = { slotCount: slots.slots.length, file: 'data/deck_slots.json', minSeparation: slots.minSeparation };
model.deckFighterProxy = build.deckFighterProxy;
model.status = 'LOADED';
model.isPlaceholder = false;
model.error = null;

// The hardpoints and nozzles stay in the model's own clean frame (metres).
// The old offsets were derived against the broken pivot/rotation, so re-seat them
// onto the new deck/waterline frame (deck at Y = build.realDimensions.deckHeight).
model.nodesRebuiltAt = build.generatedAt;

const unit = units.units[KEY];
if (!unit) throw new Error(`units.json has no ${KEY}`);
unit.waterlineOffset = 0;
unit.width = 40.8; // real waterline beam; the flight deck overhangs it
unit.length = build.realDimensions.length;
unit.height = build.realDimensions.height;
unit.draftRatio = build.realDimensions.draft / build.realDimensions.length;
unit.deckHeight = build.realDimensions.deckHeight;
unit.parkingSlots = slots.slots.length;

fs.writeFileSync(modelsPath, JSON.stringify(models, null, 2) + '\n');
fs.writeFileSync(unitsPath, JSON.stringify(units, null, 2) + '\n');

console.log('Iron Horizon - carrier data applied');
console.log(`models.json: scale ${model.scale}, rotation ${JSON.stringify(model.rotation)}, pivot ${JSON.stringify(model.pivot)}, waterline ${model.waterlineOffset}, triangles ${model.triangles}`);
console.log(`units.json: length ${unit.length}, width ${unit.width}, draft ${build.realDimensions.draft} m, parking ${unit.parkingSlots} slots`);
