/**
 * test_roster_integrity.js
 * Comprehensive automated verification for USA and Russia factions:
 * 1. Roster integrity: every unit has model, weapons, faction, valid stats.
 * 2. Model mapping: every real model maps to a valid on-disk GLB file; placeholders marked clearly.
 * 3. Weapon mapping: every weapon referenced in loadout exists in data/weapons.json.
 * 4. Faction API: setPlayerFaction, setEnemyFaction, pickRandomRoster for all 6 doctrines.
 * 5. Generates summary table of Real Models vs Placeholders.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import factionsData from './data/factions.json' assert { type: 'json' };
import unitsData from './data/units.json' assert { type: 'json' };
import modelsData from './data/models.json' assert { type: 'json' };
import weaponsData from './data/weapons.json' assert { type: 'json' };
import { factionManager } from './src/core/factionManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log('========================================================================');
console.log('🛡️  IRON HORIZON: ROSTER & FACTION INTEGRITY AUDIT (USA & RUSSIA)');
console.log('========================================================================\n');

const factions = factionsData.factions;
const units = unitsData.units;
const models = modelsData.models;
const weapons = weaponsData.weapons;

let totalChecks = 0;
let failedChecks = 0;

function assert(condition, message) {
  totalChecks++;
  if (!condition) {
    failedChecks++;
    console.error(`  ❌ [FAIL]: ${message}`);
  }
}

// 1. Verify Factions Structure
console.log('[1/4] Verifying Factions Schema & Doctrines...');
const requiredFactions = ['usa', 'russia'];
const expectedDoctrines = [
  'aggressive_rush',
  'sam_umbrella',
  'flanking',
  'air_first',
  'bomber_strike',
  'naval_bombardment'
];

for (const fId of requiredFactions) {
  const f = factions[fId];
  assert(Boolean(f), `Faction ${fId} exists in data/factions.json`);
  assert(Boolean(f.name), `Faction ${fId} has valid name: ${f?.name}`);
  assert(Boolean(f.colors && f.colors.primary), `Faction ${fId} has primary color`);
  assert(Boolean(f.emblem), `Faction ${fId} has SVG emblem`);
  assert(Boolean(f.defaultAiDoctrine), `Faction ${fId} has defaultAiDoctrine: ${f?.defaultAiDoctrine}`);

  for (const doc of expectedDoctrines) {
    assert(f.doctrines && f.doctrines.includes(doc), `Faction ${fId} supports doctrine: ${doc}`);
    assert(f.doctrineDescriptions && f.doctrineDescriptions[doc], `Faction ${fId} has description for doctrine: ${doc}`);
  }
}

// 2. Verify Roster Units, Weapons, and Faction Mapping
console.log('\n[2/4] Verifying Roster Units, Stats, Weapons & Faction Mapping...');
const auditedUnits = new Set();
const missingModelTable = [];
const realModelTable = [];

for (const fId of requiredFactions) {
  const f = factions[fId];
  const roster = f.roster || {};

  for (const [category, unitList] of Object.entries(roster)) {
    for (const item of unitList) {
      const uId = item.unitId;
      auditedUnits.add(uId);

      const uSpec = units[uId];
      assert(Boolean(uSpec), `Unit [${uId}] in ${fId} roster exists in data/units.json`);
      if (!uSpec) continue;

      // Faction check
      assert(uSpec.faction === fId, `Unit [${uId}] faction matches roster (${uSpec.faction} === ${fId})`);

      // Stats check
      assert(uSpec.hp > 0, `Unit [${uId}] has positive HP: ${uSpec.hp}`);
      assert(uSpec.speed > 0, `Unit [${uId}] has positive speed: ${uSpec.speed}`);
      assert(uSpec.armor >= 0, `Unit [${uId}] has valid armor: ${uSpec.armor}`);
      assert(uSpec.sensorRange > 0, `Unit [${uId}] has positive sensorRange: ${uSpec.sensorRange}`);
      assert(Boolean(uSpec.domain), `Unit [${uId}] has valid domain: ${uSpec.domain}`);

      // Model check
      const mId = item.modelId || uSpec.modelId || uId;
      const mSpec = models[mId];
      assert(Boolean(mSpec), `Unit [${uId}] has registered model [${mId}] in data/models.json`);

      const isPlaceholder = Boolean(mSpec && mSpec.isPlaceholder);
      if (isPlaceholder) {
        missingModelTable.push({
          unitId: uId,
          name: item.name || uSpec.name,
          faction: fId,
          category,
          modelId: mId,
          proceduralType: mSpec.proceduralType || 'procedural_fallback'
        });
      } else if (mSpec) {
        // Verify real GLB exists on disk
        let glbExists = false;
        const targetPath = mSpec.runtimePath || mSpec.glbPath;
        if (targetPath) {
          const fullP1 = path.join(__dirname, 'public', targetPath.replace(/^\//, ''));
          const fullP2 = path.join(__dirname, targetPath.replace(/^\//, ''));
          glbExists = fs.existsSync(fullP1) || fs.existsSync(fullP2);
        }
        assert(glbExists, `Real model GLB exists for [${uId}]: ${targetPath}`);
        realModelTable.push({
          unitId: uId,
          name: item.name || uSpec.name,
          faction: fId,
          category,
          modelId: mId,
          glbPath: targetPath
        });
      }

      // Weapons check
      const loadout = uSpec.loadout || [];
      assert(loadout.length > 0, `Unit [${uId}] has at least one weapon in loadout`);
      for (const slot of loadout) {
        const wId = slot.weaponId;
        const wSpec = weapons[wId];
        assert(Boolean(wSpec), `Weapon [${wId}] in unit [${uId}] exists in data/weapons.json`);
      }
    }
  }
}

// 3. Verify FactionManager API and Randomized Roster Generation
console.log('\n[3/4] Testing FactionManager API & 6 Doctrines Roster Generation...');
factionManager.setFactions('usa', 'russia');
assert(factionManager.getPlayerFaction() === 'usa', 'FactionManager setPlayerFaction returns usa');
assert(factionManager.getEnemyFaction() === 'russia', 'FactionManager setEnemyFaction returns russia');

for (const fId of requiredFactions) {
  for (const doc of expectedDoctrines) {
    const picked = factionManager.pickRandomRoster(fId, doc, 3);
    assert(picked && picked.length === 3, `pickRandomRoster(${fId}, ${doc}) returned 3 units`);
    for (const pId of picked) {
      assert(units[pId] !== undefined, `Picked unit [${pId}] exists in units.json`);
    }
  }
}

// 4. Print Summary Tables
console.log('\n========================================================================');
console.log(`📊 REAL 3D GLB MODELS AUDIT (${realModelTable.length} REAL MODELS ACTIVE)`);
console.log('========================================================================');
console.table(realModelTable.map(r => ({
  ID: r.unitId,
  Name: r.name,
  Faction: r.faction.toUpperCase(),
  Category: r.category.toUpperCase(),
  GLB: r.glbPath
})));

console.log('\n========================================================================');
console.log(`⚠️  MARKED PLACEHOLDERS TABLE (${missingModelTable.length} UNITS WITH PROCEDURAL FALLBACK)`);
console.log('========================================================================');
console.table(missingModelTable.map(m => ({
  ID: m.unitId,
  Name: m.name,
  Faction: m.faction.toUpperCase(),
  Category: m.category.toUpperCase(),
  Status: 'PROCEDURAL PLACEHOLDER',
  FallbackMesh: m.proceduralType
})));

console.log('========================================================================');
console.log(`Total checks: ${totalChecks} | Failed: ${failedChecks}`);
console.log('========================================================================\n');

if (failedChecks > 0) {
  console.error(`❌ TEST FAILED: ${failedChecks} assertions failed.`);
  process.exit(1);
} else {
  console.log(`✅ ROSTER INTEGRITY VERIFIED: All ${auditedUnits.size} roster units have valid models, weapons, factions, and stats!`);
  process.exit(0);
}
