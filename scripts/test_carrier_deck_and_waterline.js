/**
 * Iron Horizon - Stage 88 Verification Suite (rebuilt carrier contract)
 *
 * Ship waterline calibration, the rebuilt carrier asset (LODs, deck parking,
 * low-poly deck fighters) and carrier LOD behaviour.
 */

import fs from 'fs';
import * as THREE from 'three';
import { Unit } from '../src/core/unit.js';
import { setActiveTerrainMap } from '../src/core/terrain.js';
import { createCarrierDeckAircraft, prepareCarrierModel, updateCarrierLodVisibility, deckSlotsConfig } from '../src/render/carrierOptimizer.js';
import carrierHullData from '../data/carrier_hull.json' assert { type: 'json' };

const CARRIER = 'uss_nimitz_cvn-68_aircraft_carrier';

async function runStage88Suite() {
  console.log('========================================================================');
  console.log('🚢 STAGE 88: SHIP WATERLINE & REBUILT CARRIER SUITE');
  console.log('========================================================================\n');

  let passedTests = 0;
  let totalTests = 0;

  function assert(condition, message) {
    totalTests++;
    if (condition) {
      console.log(`  ✓ PASS: ${message}`);
      passedTests++;
    } else {
      console.error(`  ❌ FAIL: ${message}`);
      process.exitCode = 1;
    }
  }

  const unitsConfig = JSON.parse(fs.readFileSync('data/units.json', 'utf8')).units;
  const modelsCatalog = JSON.parse(fs.readFileSync('data/models.json', 'utf8')).models;

  // -------------------------------------------------------------------------
  // SUITE 1: Ship Waterline & Hull Draft Calibration
  // -------------------------------------------------------------------------
  console.log('Suite 1: Ship Waterline & Hull Draft Calibration');

  const shipsToVerify = [
    { id: 'brandenburg_class_frigate', expectedDraftRatio: 0.15, minOffset: 12.0, maxOffset: 14.5 },
    { id: 'roose-type-054a_class_frigate', expectedDraftRatio: 0.15, minOffset: 10.5, maxOffset: 13.0 },
    { id: CARRIER, exactOffset: 0, expectedDraftRatio: 0.034 },
    { id: 'sovremenny-class_destroyer', expectedDraftRatio: 0.17, minOffset: 11.0, maxOffset: 13.5 },
    { id: 'kirov-class_cruiser', expectedDraftRatio: 0.15, minOffset: 21.5, maxOffset: 24.5 }
  ];

  for (const ship of shipsToVerify) {
    const uSpec = unitsConfig[ship.id] || {};
    const cat = modelsCatalog[ship.id] || {};
    const offset = uSpec.waterlineOffset !== undefined ? uSpec.waterlineOffset : cat.waterlineOffset;
    const draftRatio = uSpec.draftRatio !== undefined ? uSpec.draftRatio : cat.draftRatio;

    if (ship.exactOffset !== undefined) {
      // The rebuilt asset puts its origin exactly on the waterline.
      assert(offset === ship.exactOffset, `[${ship.id}] waterlineOffset is exactly ${ship.exactOffset}m (asset origin = waterline)`);
      assert(
        Math.abs(draftRatio - ship.expectedDraftRatio) < 0.01,
        `[${ship.id}] draftRatio (${(draftRatio * 100).toFixed(1)}%) matches the real 11.3m draft of a 332.8m hull`
      );
      assert(
        Math.abs(carrierHullData.draft - 11.34) < 0.2,
        `[${ship.id}] hull collision draft ${carrierHullData.draft}m matches the real Nimitz draft`
      );
    } else {
      assert(
        offset >= ship.minOffset && offset <= ship.maxOffset,
        `[${ship.id}] waterlineOffset (${offset}m) sits within calibrated range [${ship.minOffset}m, ${ship.maxOffset}m]`
      );
      assert(
        Math.abs(draftRatio - ship.expectedDraftRatio) < 0.05,
        `[${ship.id}] draftRatio (${(draftRatio * 100).toFixed(1)}%) aligns with naval specs (target: ${(ship.expectedDraftRatio * 100).toFixed(1)}%)`
      );
    }

    const unit = new Unit({ type: ship.id, team: 'player', x: 0, z: 0, heading: 0 });
    assert(
      unit.waterlineOffset === offset,
      `[${ship.id}] Unit runtime instance initialized with the correct waterlineOffset (${unit.waterlineOffset}m)`
    );
  }

  // -------------------------------------------------------------------------
  // SUITE 2: 30-Second Simulation Buoyancy & Float Stability
  // -------------------------------------------------------------------------
  console.log('\nSuite 2: 30-Second Dynamic Ocean Buoyancy & Wave Damping');
  setActiveTerrainMap('desert_outpost');

  const testCarrier = new Unit({ type: CARRIER, team: 'player', x: 0, z: 200, heading: 0 });
  const testFrigate = new Unit({ type: 'brandenburg_class_frigate', team: 'enemy', x: 100, z: 200, heading: 0 });

  let stable = true;
  let carrierMaxPitch = 0;
  let carrierMaxRoll = 0;
  let frigateMaxPitch = 0;

  const dt = 1 / 60;
  for (let tick = 0; tick < 1800; tick++) {
    const time = tick * dt;
    testCarrier.update(dt, time, null);
    testFrigate.update(dt, time, null);
    if (isNaN(testCarrier.position.y) || isNaN(testFrigate.position.y)) {
      stable = false;
      break;
    }
    carrierMaxPitch = Math.max(carrierMaxPitch, Math.abs(testCarrier.pitch || 0) * (180 / Math.PI));
    carrierMaxRoll = Math.max(carrierMaxRoll, Math.abs(testCarrier.roll || 0) * (180 / Math.PI));
    frigateMaxPitch = Math.max(frigateMaxPitch, Math.abs(testFrigate.pitch || 0) * (180 / Math.PI));
  }

  // Origin sits on the waterline, so the hull bottom must be draft below it.
  const hullBottomY = (testCarrier.position.y || 0) - carrierHullData.draft;
  assert(
    Math.abs(testCarrier.position.y || 0) < 0.6 && hullBottomY < -carrierHullData.draft * 0.9,
    `Carrier origin sits on the waterline and the hull bottom is one draft below it (origin ${(testCarrier.position.y || 0).toFixed(2)}m, hull bottom ${hullBottomY.toFixed(2)}m, draft ${carrierHullData.draft}m)`
  );
  assert(stable, 'Ships remain stably floating after 30 seconds of simulation');
  assert(carrierMaxPitch <= 1.85, `Carrier max wave pitch is gently clamped (${carrierMaxPitch.toFixed(2)} deg <= 1.85 deg)`);
  assert(carrierMaxRoll <= 3.6, `Carrier max wave roll is gently clamped (${carrierMaxRoll.toFixed(2)} deg <= 3.6 deg)`);
  assert(frigateMaxPitch <= 6.5, `Frigate wave pitch stays within responsive wave bounds (${frigateMaxPitch.toFixed(2)} deg <= 6.5 deg)`);

  // -------------------------------------------------------------------------
  // SUITE 3: Deck parking layout & real-F-18 instanced deck fighters
  // -------------------------------------------------------------------------
  console.log('\nSuite 3: Deck Parking & Real-F-18 Instanced Deck Fighters');

  const slots = deckSlotsConfig.slots || [];
  assert(slots.length >= 20, `data/deck_slots.json defines 20+ parking slots (actual: ${slots.length})`);
  assert(
    Math.abs(deckSlotsConfig.flightDeckY - carrierHullData.deckHeight) < 0.2,
    `Parking planes sit on the measured flight deck (${deckSlotsConfig.flightDeckY}m vs deck ${carrierHullData.deckHeight}m)`
  );

  // Synthetic stand-in template for the proxy GLB (the real one is loaded in-game).
  const template = new THREE.Group();
  const proxyMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2, 1, 12),
    new THREE.MeshStandardMaterial({ color: 0x7c848c })
  );
  template.add(proxyMesh);

  const instancedDeck = createCarrierDeckAircraft(template);
  assert(instancedDeck && instancedDeck.isInstancedMesh === true, 'Deck aircraft are built as THREE.InstancedMesh (one draw call)');
  assert(instancedDeck.count === slots.length, `Instanced mesh instance count matches the slot count (${instancedDeck.count})`);
  assert(instancedDeck.userData.isDeckAircraft === true, 'Instanced mesh is marked as static deck props');

  // Every slot must be inside the real deck outline and clear of the island.
  const outline = carrierHullData.deckOutline;
  const insideOutline = (x, z) => {
    let inside = false;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const [xi, zi] = outline[i];
      const [xj, zj] = outline[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  };
  const island = carrierHullData.island;
  let allInBounds = true;
  let insideIsland = 0;
  for (const slot of slots) {
    const [x, , z] = slot.position;
    if (!insideOutline(x, z)) {
      allInBounds = false;
      console.error('Slot outside the hull outline:', slot);
    }
    if (x >= island.minX && x <= island.maxX && z >= island.minZ && z <= island.maxZ) insideIsland++;
  }
  assert(allInBounds, `All ${slots.length} parked aircraft sit inside the flight-deck outline`);
  assert(insideIsland === 0, `No parked aircraft overlaps the island superstructure (${insideIsland} overlaps)`);
  assert(
    slots.every((s) => Math.abs(s.heading) <= 0.35),
    'All parked aircraft point toward the bow (heading within ±20° of the bow)'
  );
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i].position;
      const b = slots[j].position;
      const d = Math.hypot(a[0] - b[0], a[2] - b[2]);
      if (d < deckSlotsConfig.minSeparation) {
        allInBounds = false;
        console.error('Overlapping slots:', slots[i].slotId, slots[i].position.join(','), slots[j].slotId, slots[j].position.join(','), d.toFixed(2));
      }
    }
  }
  assert(allInBounds, `No parked aircraft overlap (minimum ${deckSlotsConfig.minSeparation}m separation enforced)`);

  // -------------------------------------------------------------------------
  // SUITE 4: LOD switching & destruction hook
  // -------------------------------------------------------------------------
  console.log('\nSuite 4: Carrier LOD Switching & Destruction Hook');

  const root = new THREE.Group();
  const lod0 = new THREE.Group();
  lod0.name = 'carrier_lod0';
  lod0.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
  const lod1 = new THREE.Group();
  lod1.name = 'carrier_lod1';
  const lod2 = new THREE.Group();
  lod2.name = 'carrier_lod2';
  root.add(lod0, lod1, lod2);
  const unitMesh = new THREE.Group();
  unitMesh.add(root);
  unitMesh.userData.deckAircraft = instancedDeck;

  prepareCarrierModel(root);
  assert(lod1.visible === false && lod2.visible === false, 'prepareCarrierModel hides the distance LODs until the renderer needs them');

  updateCarrierLodVisibility(unitMesh, 50 * 50, false);
  assert(lod0.visible === true && lod1.visible === false && lod2.visible === false, 'Close range shows LOD0 with the parked deck aircraft');
  assert(instancedDeck.visible === true, 'Parked deck aircraft are visible at deck range');

  updateCarrierLodVisibility(unitMesh, 500 * 500, false);
  assert(lod0.visible === false && lod1.visible === true && lod2.visible === false, 'Medium range switches to LOD1');
  assert(instancedDeck.visible === false, 'Parked deck aircraft are hidden beyond deck range');

  updateCarrierLodVisibility(unitMesh, 1500 * 1500, false);
  assert(lod0.visible === false && lod1.visible === false && lod2.visible === true, 'Long range switches to LOD2');

  updateCarrierLodVisibility(unitMesh, 50 * 50, true);
  assert(instancedDeck.visible === false, 'Deck aircraft disappear when the carrier is destroyed');
  assert(lod2.visible === true, 'Destroyed carrier keeps its cheapest LOD');

  // -------------------------------------------------------------------------
  // SUITE 5: Rebuilt asset contract (real LODs, no runtime merging)
  // -------------------------------------------------------------------------
  console.log('\nSuite 5: Rebuilt Asset Contract (real LOD nodes & triangle budget)');

  const model = modelsCatalog[CARRIER];
  assert(model.scale === 1 && model.rotation.every((v) => v === 0) && model.pivot.every((v) => v === 0), 'Carrier config has no scale/rotation/pivot rig (baked into the asset)');
  assert(model.waterlineOffset === 0, 'Carrier model config keeps the waterline at the asset origin (0)');
  assert(!!model.lods && !!model.lods.lod0 && !!model.lods.lod1 && !!model.lods.lod2, 'Carrier config describes all three real LOD nodes');
  assert(
    model.lods.lod0.triangles > model.lods.lod1.triangles && model.lods.lod1.triangles > model.lods.lod2.triangles,
    `LOD triangles decrease with distance (${model.lods.lod0.triangles} > ${model.lods.lod1.triangles} > ${model.lods.lod2.triangles})`
  );
  assert(
    model.triangles <= 400000,
    `Carrier LOD0 stays inside the optimized budget (${model.triangles.toLocaleString()} <= 400,000 triangles)`
  );
  assert(!!model.collision && model.collision.outlinePoints > 8, `Carrier ships with a hull collision outline (${model.collision?.outlinePoints} points)`);
  assert(!!model.parking && model.parking.slotCount >= 20, `Carrier ships with its verified parking layout (${model.parking?.slotCount} slots)`);

  console.log('\n========================================================================');
  console.log(`RESULTS: ${passedTests} / ${totalTests} TESTS PASSED`);
  console.log('========================================================================');

  if (passedTests === totalTests) {
    console.log('\n✅ ALL STAGE 88 REBUILT-CARRIER INVARIANTS PASSED!\n');
  } else {
    console.error('\n❌ SOME STAGE 88 TESTS FAILED!\n');
    process.exit(1);
  }
}

runStage88Suite().catch((err) => {
  console.error(err);
  process.exit(1);
});
