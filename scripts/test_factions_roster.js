/**
 * test_factions_roster.js
 * Verification test for Faction System, Rosters, Models, Weapons, and AI Doctrines.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { factionManager } from '../src/core/factionManager.js';
import { GameState } from '../src/core/gameState.js';
import { Unit } from '../src/core/unit.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const factionsPath = path.join(rootDir, 'data/factions.json');
const modelsPath = path.join(rootDir, 'data/models.json');
const unitsPath = path.join(rootDir, 'data/units.json');
const weaponsPath = path.join(rootDir, 'data/weapons.json');

console.log('========================================================================');
console.log('🏛️  IRON HORIZON FACTION & ROSTER INTEGRITY VERIFICATION SUITE');
console.log('========================================================================\n');

let passedTests = 0;
let totalTests = 0;

function assert(condition, message) {
  totalTests++;
  if (condition) {
    console.log(`  ✅ [PASS] ${message}`);
    passedTests++;
  } else {
    console.error(`  ❌ [FAIL] ${message}`);
    process.exitCode = 1;
  }
}

// 1. Validate data/factions.json structure
console.log('📋 1. Factions JSON Schema & Roster Definitions');
const factionsData = JSON.parse(fs.readFileSync(factionsPath, 'utf8'));
const modelsData = JSON.parse(fs.readFileSync(modelsPath, 'utf8'));
const unitsData = JSON.parse(fs.readFileSync(unitsPath, 'utf8'));
const weaponsData = JSON.parse(fs.readFileSync(weaponsPath, 'utf8')).weapons;

assert(factionsData.factions && factionsData.factions.usa && factionsData.factions.russia, 'Factions "usa" and "russia" defined');
assert(factionsData.factions.usa.id === 'usa', 'Faction USA id matches');
assert(factionsData.factions.russia.id === 'russia', 'Faction Russia id matches');

const usa = factionsData.factions.usa;
const russia = factionsData.factions.russia;

assert(usa.colors && usa.colors.primary && usa.colors.accent, 'USA colors defined');
assert(russia.colors && russia.colors.primary && russia.colors.accent, 'Russia colors defined');
assert(usa.doctrines && usa.doctrines.length >= 3, `USA has ${usa.doctrines.length} doctrines defined`);
assert(russia.doctrines && russia.doctrines.length >= 3, `Russia has ${russia.doctrines.length} doctrines defined`);

// 2. Validate Roster Units & Model Links
console.log('\n🔍 2. Roster Units & Imported Models Verification');
const allFactions = [usa, russia];
let totalRosterUnits = 0;
let totalRealModels = 0;
let totalPlaceholders = 0;

for (const faction of allFactions) {
  console.log(`\n  Faction: [${faction.name}] (${faction.id})`);
  assert(faction.roster && Object.keys(faction.roster).length > 0, `Roster categories populated for ${faction.id}`);

  // Placeholders
  if (faction.placeholders) {
    for (const ph of Object.values(faction.placeholders)) {
      totalPlaceholders++;
      assert(ph.isPlaceholder, `Placeholder "${ph.id}" has isPlaceholder flag`);
      assert(ph.notice, `Placeholder "${ph.id}" has notice: "${ph.notice}"`);
    }
  }

  // Model-backed units
  for (const [category, units] of Object.entries(faction.roster)) {
    for (const item of units) {
      totalRosterUnits++;
      totalRealModels++;

      // Verify modelId exists in data/models.json
      const modelEntry = modelsData.models[item.modelId];
      assert(modelEntry !== undefined, `Model ID "${item.modelId}" exists in data/models.json`);

      if (modelEntry) {
        if (modelEntry.isPlaceholder || modelEntry.proceduralFallback) {
          assert(Boolean(modelEntry.runtimePath && modelEntry.runtimePath.endsWith('.glb')), `GLB placeholder slot registered: ${modelEntry.runtimePath}`);
        } else {
          const glbPath = path.join(rootDir, 'public', modelEntry.runtimePath);
          assert(fs.existsSync(glbPath), `GLB asset file exists on disk: ${modelEntry.runtimePath}`);
        }
      }

      // Verify unit entry exists in data/units.json
      const unitEntry = unitsData.units[item.unitId];
      assert(unitEntry !== undefined, `Unit "${item.unitId}" exists in data/units.json`);

      if (unitEntry) {
        assert(unitEntry.faction === faction.id, `Unit "${item.unitId}" faction matches "${faction.id}"`);
        assert(unitEntry.domain !== undefined, `Unit "${item.unitId}" domain defined (${unitEntry.domain})`);
        assert(unitEntry.hp > 0 && unitEntry.armor !== undefined, `Unit "${item.unitId}" has valid HP (${unitEntry.hp}) and armor (${unitEntry.armor})`);
        assert(unitEntry.sensorRange > 0, `Unit "${item.unitId}" has valid sensorRange (${unitEntry.sensorRange}m)`);
        const loadoutWeapons = unitEntry.loadout || unitEntry.weapons;
        assert(loadoutWeapons && loadoutWeapons.length > 0, `Unit "${item.unitId}" has loadout weapons`);

        // Verify each weapon exists
        for (const w of loadoutWeapons) {
          assert(weaponsData[w.weaponId] !== undefined, `Weapon "${w.weaponId}" exists in weapons.json`);
        }
      }
    }
  }
}

console.log(`\n  Roster Summary: Total ${totalRealModels} model-backed units across both factions, ${totalPlaceholders} placeholders`);

// 3. Faction Manager API
console.log('\n⚙️  3. FactionManager API Verification');
assert(factionManager.getPlayerFaction() === 'usa', 'Initial player faction is "usa"');
assert(factionManager.getEnemyFaction() === 'russia', 'Initial enemy faction is "russia"');

factionManager.setPlayerFaction('russia');
assert(factionManager.getPlayerFaction() === 'russia', 'Switched player faction to "russia"');

factionManager.setEnemyFaction('usa');
assert(factionManager.getEnemyFaction() === 'usa', 'Switched enemy faction to "usa"');

// Reset to default
factionManager.setFactions('usa', 'russia');
assert(factionManager.getPlayerFaction() === 'usa' && factionManager.getEnemyFaction() === 'russia', 'Reset factions to USA vs Russia');

const randomDoctrineUSA = factionManager.getRandomDoctrine('usa');
assert(typeof randomDoctrineUSA === 'string' && randomDoctrineUSA.length > 0, `Random USA doctrine picked: "${randomDoctrineUSA}"`);

const randomDoctrineRussia = factionManager.getRandomDoctrine('russia');
assert(typeof randomDoctrineRussia === 'string' && randomDoctrineRussia.length > 0, `Random Russia doctrine picked: "${randomDoctrineRussia}"`);

const randomRosterUSA = factionManager.pickRandomRoster('usa', 'aggressive_rush', 4);
assert(randomRosterUSA.length === 4, `USA random roster picked 4 units: ${randomRosterUSA.join(', ')}`);

// 4. GameState Integration
console.log('\n🎮 4. GameState Faction & Doctrine Integration');
const gs = new GameState();
assert(gs.getPlayerFaction() === 'usa', 'GameState initialized with default player faction "usa"');
assert(gs.getEnemyFaction() === 'russia', 'GameState initialized with default enemy faction "russia"');

gs.setFactions('russia', 'usa');
assert(gs.getPlayerFaction() === 'russia' && gs.getEnemyFaction() === 'usa', 'GameState setFactions works');

gs.setAiDoctrine('bomber_strike');
assert(gs.getAiDoctrine() === 'bomber_strike', 'GameState setAiDoctrine works');

// Spawn a unit and verify faction assignment
const playerTank = new Unit({ id: 'u_p1', type: 'tank', team: 'player', faction: gs.getPlayerFaction() });
assert(playerTank.faction === 'russia', 'Spawned unit correctly tagged with faction');

console.log('\n========================================================================');
console.log(`🏁 TEST COMPLETE: ${passedTests}/${totalTests} checks passed.`);
console.log('========================================================================\n');
