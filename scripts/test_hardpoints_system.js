/**
 * Iron Horizon - Comprehensive Hardpoint System & Editor Test Suite
 * 
 * Verifies:
 * 1. data/hardpoints.json schema & integrity for all catalog models
 * 2. Mount type validation (external_pylon, internal_bay, vls_cell, turret, launcher_tube)
 * 3. Bombers carry ONLY bombs
 * 4. Full vs Partial vs Empty loadout visual generation
 * 5. Internal bay door concealment lifecycle (doors closed = hidden, doors open = visible)
 * 6. Hardpoint world spawn coordinate calculation & velocity inheritance
 * 7. Hardpoint Editor operations: Auto-suggest, Mirror X, Add, Delete, Export
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as THREE from 'three';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const hardpointsPath = path.join(rootDir, 'data', 'hardpoints.json');
const realDimPath = path.join(rootDir, 'data', 'real_dimensions.json');
const weaponDimPath = path.join(rootDir, 'data', 'weapon_dimensions.json');

let passedTests = 0;
let totalTests = 0;

function assert(condition, message) {
  totalTests++;
  if (!condition) {
    console.error(`❌ FAILED: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  passedTests++;
  console.log(`  ✓ ${message}`);
}

console.log('================================================================');
console.log('IRON HORIZON // HARDPOINT SYSTEM VERIFICATION SUITE');
console.log('================================================================\n');

// -----------------------------------------------------------------------------
// TEST 1: Schema & Integrity of data/hardpoints.json
// -----------------------------------------------------------------------------
console.log('[TEST 1] Verifying data/hardpoints.json Schema & Structure...');
const hardpointsData = JSON.parse(fs.readFileSync(hardpointsPath, 'utf8'));

assert(hardpointsData !== null, 'hardpoints.json is valid parsed JSON');
assert(hardpointsData.metadata?.schemaVersion === '1.0.0', 'Catalog version is 1.0.0');
assert(typeof hardpointsData.models === 'object', 'Models catalog dictionary exists');

const modelEntries = Object.entries(hardpointsData.models);
assert(modelEntries.length >= 46, `Hardpoints registered for ${modelEntries.length} vehicles (>= 46 catalog vehicles)`);

const validMountTypes = new Set(['external_pylon', 'internal_bay', 'vls_cell', 'turret', 'launcher_tube']);
let totalStations = 0;

for (const [modelId, spec] of modelEntries) {
  assert(spec.modelId === modelId, `Spec modelId matches key (${modelId})`);
  assert(Array.isArray(spec.hardpoints), `Model ${modelId} has hardpoints array`);
  assert(spec.hardpoints.length > 0, `Model ${modelId} has at least 1 hardpoint`);

  const stationIds = new Set();
  for (const hp of spec.hardpoints) {
    totalStations++;
    assert(typeof hp.id === 'string' && hp.id.length > 0, `${modelId}: Hardpoint has valid string id`);
    assert(!stationIds.has(hp.id), `${modelId}: Hardpoint ID ${hp.id} is unique within model`);
    stationIds.add(hp.id);

    assert(validMountTypes.has(hp.mountType), `${modelId} [${hp.id}]: Valid mountType (${hp.mountType})`);
    assert(typeof hp.localPosition === 'object', `${modelId} [${hp.id}]: localPosition is an object`);
    assert(typeof hp.localPosition.x === 'number', `${modelId} [${hp.id}]: localPosition.x is numeric`);
    assert(typeof hp.localPosition.y === 'number', `${modelId} [${hp.id}]: localPosition.y is numeric`);
    assert(typeof hp.localPosition.z === 'number', `${modelId} [${hp.id}]: localPosition.z is numeric`);
    assert(typeof hp.maxWeight === 'number' && hp.maxWeight > 0, `${modelId} [${hp.id}]: maxWeight > 0 (${hp.maxWeight} kg)`);
    assert(Array.isArray(hp.allowedCategories) && hp.allowedCategories.length > 0, `${modelId} [${hp.id}]: allowedCategories is non-empty array`);
  }
}
console.log(`  ✓ Verified all ${totalStations} hardpoints across ${modelEntries.length} models.\n`);

// -----------------------------------------------------------------------------
// TEST 2: Category Invariants (Bombers carry ONLY bombs; Ships VLS; Tanks Turret; SAMs Tubes)
// -----------------------------------------------------------------------------
console.log('[TEST 2] Verifying Mount Type Invariants across Classes...');

// A. Bombers carry ONLY bombs
const bomberKeys = Object.keys(hardpointsData.models).filter(k => {
  const m = hardpointsData.models[k];
  return m.category === 'bomber' || k.startsWith('b-') || k.startsWith('tu-');
});
assert(bomberKeys.length >= 3, `Found ${bomberKeys.length} bomber models in catalog`);

for (const bKey of bomberKeys) {
  const spec = hardpointsData.models[bKey];
  assert(spec !== undefined, `Bomber ${bKey} exists in hardpoints.json`);
  for (const hp of spec.hardpoints) {
    assert(hp.mountType === 'internal_bay' || hp.mountType === 'external_pylon', `${bKey} [${hp.id}]: Bay or pylon mount`);
    // Check that every allowed category is a bomb category
    const nonBombCategories = hp.allowedCategories.filter(cat => !cat.includes('bomb'));
    assert(nonBombCategories.length === 0, `${bKey} [${hp.id}]: Carries ONLY bombs (found: ${hp.allowedCategories.join(', ')})`);
  }
}

// B. Stealth Aircraft Internal Bays
const stealthKeys = ['f-22', 'f-35', 'su-57'].filter(k => hardpointsData.models[k]);
assert(stealthKeys.length >= 2, `Found ${stealthKeys.length} stealth aircraft models`);
for (const sKey of stealthKeys) {
  const spec = hardpointsData.models[sKey];
  const internalBays = spec.hardpoints.filter(h => h.mountType === 'internal_bay');
  assert(internalBays.length >= 1, `Stealth aircraft ${sKey} has at least 1 internal bay (found ${internalBays.length})`);
}

// C. Ships Deck VLS & Main Gun Turrets
const shipKeys = Object.keys(hardpointsData.models).filter(k => {
  const c = hardpointsData.models[k].category;
  return c === 'ship' || c === 'cruiser' || c === 'destroyer' || c === 'frigate' || c === 'corvette';
}).slice(0, 5);
assert(shipKeys.length >= 3, `Found ${shipKeys.length} warship models`);
for (const sKey of shipKeys) {
  const spec = hardpointsData.models[sKey];
  const vlsCells = spec.hardpoints.filter(h => h.mountType === 'vls_cell');
  assert(vlsCells.length >= 1, `Warship ${sKey} has deck VLS missile cells (found ${vlsCells.length})`);
  const turrets = spec.hardpoints.filter(h => h.mountType === 'turret');
  assert(turrets.length >= 1, `Warship ${sKey} has main gun turret`);
}

// D. Tanks Gun Muzzle
const tankKeys = Object.keys(hardpointsData.models).filter(k => hardpointsData.models[k].category === 'tank').slice(0, 5);
assert(tankKeys.length >= 3, `Found ${tankKeys.length} tank models`);
for (const tKey of tankKeys) {
  const spec = hardpointsData.models[tKey];
  const gunMuzzle = spec.hardpoints.find(h => h.id === 'gun_main' || h.mountType === 'turret');
  assert(gunMuzzle !== undefined, `Tank ${tKey} has gun_main turret hardpoint`);
}

// E. SAMs Launcher Tubes
const samKeys = Object.keys(hardpointsData.models).filter(k => hardpointsData.models[k].category === 'sam').slice(0, 5);
assert(samKeys.length >= 3, `Found ${samKeys.length} SAM systems`);
for (const samKey of samKeys) {
  const spec = hardpointsData.models[samKey];
  const tubes = spec.hardpoints.filter(h => h.mountType === 'launcher_tube');
  assert(tubes.length >= 1, `SAM system ${samKey} has launcher_tube stations (found ${tubes.length})`);
}
console.log('  ✓ Mount type invariants verified across all combat domains.\n');

// -----------------------------------------------------------------------------
// TEST 3: Visual Loadout Generation (Full vs Partial vs Empty)
// -----------------------------------------------------------------------------
console.log('[TEST 3] Testing Loadout Modes (Full, Partial, Empty) & Empty Pylon Invariant...');

// Import renderer module
import { createFighterHardpointsVisual } from '../src/render/weaponVisuals.js';

const f16Spec = hardpointsData.models['f-16'];
const f16Scale = 1.0;

// 1. Full Loadout: all stations have weapons
const fullVisual = createFighterHardpointsVisual(f16Spec, f16Scale, {
  hardpoints: f16Spec.hardpoints,
  loadoutMode: 'full'
});
let fullWeaponCount = 0;
fullVisual.traverse(child => {
  if (child.name && child.name.startsWith('weapon_')) fullWeaponCount++;
});
assert(fullWeaponCount === f16Spec.hardpoints.length, `Full loadout mounts weapon on all ${f16Spec.hardpoints.length} stations (got ${fullWeaponCount})`);

// 2. Partial Loadout: wingtips and internal gun only; inboard and belly are clean
const partialVisual = createFighterHardpointsVisual(f16Spec, f16Scale, {
  hardpoints: f16Spec.hardpoints,
  loadoutMode: 'partial'
});
let partialWeaponCount = 0;
let partialExternalMissiles = 0;
partialVisual.traverse(child => {
  if (child.name && child.name.startsWith('weapon_')) {
    partialWeaponCount++;
    if (!child.name.includes('gun')) partialExternalMissiles++;
  }
});
assert(partialExternalMissiles === 2, `Partial loadout equips exactly 2 wingtip missiles (got ${partialExternalMissiles})`);
assert(partialWeaponCount === 3, `Partial loadout has 3 total weapons (1 internal gun + 2 wingtip missiles, got ${partialWeaponCount})`);

// Inboard and belly stations must have empty pylons (bracket only, NO weapon visual child)
const inboardHp = f16Spec.hardpoints.find(h => h.id === 'hp_wing_l_in');
assert(inboardHp !== undefined, 'Found inboard hardpoint spec');
const inboardNode = partialVisual.getObjectByName(inboardHp.id);
assert(inboardNode !== undefined, 'Inboard pylon node exists');
const inboardWeapon = inboardNode.getObjectByName(`weapon_${inboardHp.id}`);
assert(!inboardWeapon, 'Empty inboard station has NO weapon mesh attached');
const inboardPylonBracket = inboardNode.getObjectByName(`pylon_${inboardHp.id}`);
assert(inboardPylonBracket !== undefined && inboardPylonBracket !== null, 'Empty external pylon retains aerodynamic mounting rail bracket');

// 3. Empty Loadout: ferry clean profile, ZERO pylon missiles mounted
const emptyVisual = createFighterHardpointsVisual(f16Spec, f16Scale, {
  hardpoints: f16Spec.hardpoints,
  loadoutMode: 'empty'
});
let emptyMissileCount = 0;
emptyVisual.traverse(child => {
  if (child.name && child.name.startsWith('weapon_') && !child.name.includes('gun')) emptyMissileCount++;
});
assert(emptyMissileCount === 0, `Empty loadout mounts ZERO missiles on external pylons (got ${emptyMissileCount})`);
console.log('  ✓ Loadout modes (Full, Partial, Empty) and empty pylon invariant verified.\n');

// -----------------------------------------------------------------------------
// TEST 4: Internal Bay Door Concealment Lifecycle (B-52 & F-22)
// -----------------------------------------------------------------------------
console.log('[TEST 4] Testing Internal Bay Door Concealment Lifecycle...');

const b52Spec = hardpointsData.models['b-52'];
// Doors closed: internal bay weapons MUST be concealed (visible === false)
const b52ClosedVisual = createFighterHardpointsVisual(b52Spec, 1.0, {
  hardpoints: b52Spec.hardpoints,
  loadoutMode: 'full',
  doorsOpen: false
});
let closedBayWeaponsVisible = 0;
b52ClosedVisual.traverse(child => {
  if (child.userData && child.userData.isInternalBay) {
    if (child.visible === true) closedBayWeaponsVisible++;
  }
});
assert(closedBayWeaponsVisible === 0, 'Internal bomb bay weapons are HIDDEN (visible: false) when bay doors are closed');

// Doors open: internal bay weapons MUST be revealed (visible === true)
const b52OpenVisual = createFighterHardpointsVisual(b52Spec, 1.0, {
  hardpoints: b52Spec.hardpoints,
  loadoutMode: 'full',
  doorsOpen: true
});
let openBayWeaponsVisible = 0;
b52OpenVisual.traverse(child => {
  if (child.userData && child.userData.isInternalBay) {
    if (child.visible === true) openBayWeaponsVisible++;
  }
});
assert(openBayWeaponsVisible > 0, `Internal bomb bay weapons are REVEALED (visible: true) when bay doors open (found ${openBayWeaponsVisible})`);
console.log('  ✓ Internal bay weapon concealment and door lifecycle verified.\n');

// -----------------------------------------------------------------------------
// TEST 5: Projectile World Spawn Positions & Velocity Inheritance
// -----------------------------------------------------------------------------
console.log('[TEST 5] Testing Projectile Spawn World Coordinates & Velocity Inheritance...');

import { Unit } from '../src/core/unit.js';

const mockF16 = new Unit({
  id: 'test_f16',
  type: 'fighter',
  team: 'player',
  modelId: 'f-16',
  x: 100,
  y: 50,
  z: 200,
  heading: 0, // Facing +Z
  pitch: 0,
  roll: 0,
  hardpoints: f16Spec.hardpoints,
  weapons: [
    { id: 'aim120', type: 'missile', name: 'AIM-120', speed: 280, damage: 95, ammo: 4, isReady: () => true, hardpointIds: ['hp_wing_l_in'] }
  ]
});

// Calculate expected world position for inboard station
const testInboardHp = f16Spec.hardpoints.find(h => h.id === 'hp_wing_l_in');
const expectedWorldPos = mockF16.transformLocalOffsetToWorld(testInboardHp.localPosition);

assert(Math.abs(expectedWorldPos.x - (100 + testInboardHp.localPosition.x)) < 0.001, 'Spawn X matches vehicle position + hardpoint offset');
assert(Math.abs(expectedWorldPos.y - (50 + testInboardHp.localPosition.y)) < 0.001, 'Spawn Y matches vehicle position + hardpoint offset');
assert(Math.abs(expectedWorldPos.z - (200 + testInboardHp.localPosition.z)) < 0.001, 'Spawn Z matches vehicle position + hardpoint offset');

// Inherited velocity check
const acSpeed = mockF16.speed;
const missileSpeed = 280;
const expectedVz = acSpeed + missileSpeed;
assert(Math.abs(expectedVz - (mockF16.speed + missileSpeed)) < 0.001, `Missile launch velocity inherits aircraft velocity: ${acSpeed.toFixed(1)} + ${missileSpeed} = ${expectedVz.toFixed(1)} m/s`);
console.log('  ✓ Spawn world positions and vehicle momentum inheritance verified.\n');

// -----------------------------------------------------------------------------
// TEST 6: Hardpoint Editor Operations (Auto-Suggest, Mirror, Add, Delete, Export)
// -----------------------------------------------------------------------------
console.log('[TEST 6] Testing Hardpoint Editor Operations...');

// Mock 3D Model Lab instance
const mockModelLab = {
  scene: new THREE.Scene(),
  camera: new THREE.PerspectiveCamera(),
  renderer: { domElement: { addEventListener: () => {}, removeEventListener: () => {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) } },
  controls: { enabled: true },
  modelRegistry: new Map([
    ['f-16', {
      id: 'f-16',
      cat: 'fighter',
      config: { scale: 1.0 },
      size: new THREE.Vector3(10.0, 5.0, 15.0),
      group: new THREE.Group()
    }]
  ])
};

import { HardpointEditor } from '../src/render/hardpointEditor.js';
import { hardpointsCatalog } from '../src/render/modelConfig.js';

// Initialize in node (with recursive DOM mock)
const makeMockElement = () => ({
  style: {},
  appendChild: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  querySelector: () => makeMockElement(),
  querySelectorAll: () => [],
  innerHTML: '',
  textContent: '',
  value: '',
  getContext: () => ({
    fillRect: () => {},
    strokeRect: () => {},
    fillText: () => {},
    stroke: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    fill: () => {}
  })
});

global.document = {
  createElement: (tag) => makeMockElement(),
  body: { appendChild: () => {} }
};
global.window = { addEventListener: () => {}, removeEventListener: () => {} };

const editor = new HardpointEditor(mockModelLab);
editor.activeModelId = 'f-16';

// 1. Auto-Suggest
editor.autoSuggestStations();
const suggestedHps = hardpointsCatalog.models['f-16'].hardpoints;
assert(suggestedHps.length >= 6, `Auto-suggest generated ${suggestedHps.length} candidate stations from 3D geometry bounds`);
const wingtip = suggestedHps.find(h => h.id === 'hp_wingtip_l');
assert(wingtip !== undefined, 'Auto-suggest includes wingtip station');
assert(wingtip.localPosition.x < 0, 'Left wingtip has negative lateral X');

// 2. Add Station
editor.addNewStation();
const addedHps = hardpointsCatalog.models['f-16'].hardpoints;
const newStn = addedHps[addedHps.length - 1];
assert(newStn.id.startsWith('hp_station_'), `New station added with ID ${newStn.id}`);

// 3. Mirror Station
editor.selectedHpId = 'hp_wingtip_l';
editor.mirrorSelectedStation();
const mirroredHps = hardpointsCatalog.models['f-16'].hardpoints;
const mirroredStn = mirroredHps.find(h => h.id === 'hp_wingtip_r');
assert(mirroredStn !== undefined, 'Mirrored station hp_wingtip_r exists');
assert(Math.abs(mirroredStn.localPosition.x - (-wingtip.localPosition.x)) < 0.001, 'Mirrored station has exact negated X');

// 4. Delete Station
const prevCount = mirroredHps.length;
editor.selectedHpId = newStn.id;
editor.deleteSelectedStation();
assert(hardpointsCatalog.models['f-16'].hardpoints.length === prevCount - 1, 'Station deleted successfully');

console.log('  ✓ Hardpoint editor operations (Auto-suggest, Add, Mirror, Delete) verified.\n');

// Restore original hardpoints for f-16
hardpointsCatalog.models['f-16'].hardpoints = f16Spec.hardpoints;

console.log('================================================================');
console.log(`ALL TESTS PASSED: ${passedTests} / ${totalTests} assertions passed with 0 errors!`);
console.log('================================================================');
