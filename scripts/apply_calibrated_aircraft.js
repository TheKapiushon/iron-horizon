import fs from 'fs';
import path from 'path';

const ROOT = 'D:/IronHorizon';
const hpPath = path.join(ROOT, 'data/hardpoints.json');
const engPath = path.join(ROOT, 'data/engines.json');
const calPath = path.join(ROOT, 'scripts/calibrated_aircraft_data.json');

const hpData = JSON.parse(fs.readFileSync(hpPath, 'utf8'));
const engData = JSON.parse(fs.readFileSync(engPath, 'utf8'));
const calData = JSON.parse(fs.readFileSync(calPath, 'utf8'));

const REF_AIRCRAFT = ['f-35', 'f-22', 'f-18', 'f-15', 'b1'];

console.log('Original hardpoints models count:', Object.keys(hpData.models).length);
console.log('Original engines models count:', Object.keys(engData.models).length);

// Record reference aircraft state to verify no changes occur to them
const refHpSnapshot = {};
const refEngSnapshot = {};
for (const id of REF_AIRCRAFT) {
  refHpSnapshot[id] = JSON.stringify(hpData.models[id]);
  refEngSnapshot[id] = JSON.stringify(engData.models[id]);
}

// Update target aircraft
for (const [id, item] of Object.entries(calData)) {
  if (REF_AIRCRAFT.includes(id)) {
    console.warn(`SKIPPING reference aircraft ${id}`);
    continue;
  }
  if (item.error) {
    console.warn(`Skipping ${id} due to calibration error: ${item.error}`);
    continue;
  }

  // Update hardpoints
  if (item.hardpoints && item.hardpoints.length > 0) {
    const existing = hpData.models[id] || {};
    hpData.models[id] = {
      ...existing,
      modelId: id,
      hardpoints: item.hardpoints
    };
  }

  // Update engines
  if (item.engineConfig) {
    const existingEng = engData.models[id] || {};
    engData.models[id] = {
      ...existingEng,
      modelId: id,
      nozzleCount: item.engineConfig.nozzleCount,
      hasAfterburner: item.engineConfig.hasAfterburner,
      nozzles: item.engineConfig.nozzles
    };
  }

  console.log(`Updated ${id}: ${item.hardpoints?.length} HPs, ${item.engineConfig?.nozzles?.length} nozzles (AB: ${item.engineConfig?.hasAfterburner})`);
}

// Ensure A-10 is configured properly
if (engData.models['a-10']) {
  engData.models['a-10'].hasAfterburner = false;
  engData.models['a-10'].nozzleCount = 2;
}

// Strict check: Reference aircraft must be 100% IDENTICAL
for (const id of REF_AIRCRAFT) {
  if (JSON.stringify(hpData.models[id]) !== refHpSnapshot[id]) {
    throw new Error(`CRITICAL: Reference aircraft hardpoints altered for ${id}!`);
  }
  if (JSON.stringify(engData.models[id]) !== refEngSnapshot[id]) {
    throw new Error(`CRITICAL: Reference aircraft engines altered for ${id}!`);
  }
}

console.log('Verified 100% invariant preservation for reference aircraft:', REF_AIRCRAFT.join(', '));

// Write back
fs.writeFileSync(hpPath, JSON.stringify(hpData, null, 2) + '\n', 'utf8');
fs.writeFileSync(engPath, JSON.stringify(engData, null, 2) + '\n', 'utf8');

console.log('Successfully saved data/hardpoints.json and data/engines.json!');
