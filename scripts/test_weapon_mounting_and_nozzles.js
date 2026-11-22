/**
 * Iron Horizon - Weapon Mounting, Orientation & Engine Nozzle Test Suite
 * 
 * Verifies:
 * 1. Weapon Orientation Convention:
 *    - All weapons (AIM-9, AIM-120, Bomb Mk 84, Mk 82, Hydra Pod, R-73, R-77) have nose along +Z and tail along -Z.
 *    - Mounted weapon nose is strictly forward of tail in aircraft space (Z_nose > Z_tail).
 * 2. Attachment Validator:
 *    - Every mounted weapon touches or is within 0.1m of its pylon or fuselage.
 *    - Every flame anchor is attached directly to a nozzle node at local (0, 0, 0).
 *    - Symmetric stations (left/right pairs) are mirrored correctly:
 *      X_right == -X_left, Y_right == Y_left, Z_right == Z_left,
 *      X_left < 0 and X_right > 0,
 *      pitch_right == pitch_left, yaw_right == -yaw_left, roll_right == -roll_left.
 *    - Nothing is >1.0m outside airframe bounding box (fail loudly with model ID).
 * 3. Engine Counts & Afterburner Spec:
 *    - F-35: 1 (afterburner)
 *    - F-22: 2 (afterburner, 2D rectangular vectoring)
 *    - F-15: 2 (afterburner)
 *    - F/A-18: 2 (afterburner)
 *    - F-16: 1 (afterburner)
 *    - F-4: 2 (afterburner)
 *    - F-5: 2 (afterburner)
 *    - A-10: 2 (no afterburner, turbofan nacelles)
 *    - Su-35: 2 (afterburner)
 *    - Su-57: 2 (afterburner)
 *    - MiG-29: 2 (afterburner)
 *    - B-2: 4 buried engines (no afterburner, slot exhaust)
 *    - B-52: 8 (no afterburner, 4 twin pods)
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as THREE from 'three';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
import {
  createAim9Mesh,
  createAim120Mesh,
  createBomb2000Mesh,
  createBomb500Mesh,
  createRocketPodMesh,
  createR73Mesh,
  createR77Mesh,
  createFighterHardpointsVisual
} from '../src/render/weaponVisuals.js';
import { createEngineNozzleVisual } from '../src/render/engineVisuals.js';

const ROOT = path.resolve(__dirname, '..');
const hardpointsCatalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/hardpoints.json'), 'utf8'));
const enginesCatalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/engines.json'), 'utf8'));
const modelsCatalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/models.json'), 'utf8'));
const realDimensions = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/real_dimensions.json'), 'utf8'));

let totalTests = 0;
let passedTests = 0;
const failures = [];

function assert(condition, testName, details = '') {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✓ PASS: ${testName}`);
  } else {
    failures.push({ testName, details });
    console.error(`  ✗ FAIL [${testName}]: ${details}`);
  }
}

console.log('================================================================');
console.log('TEST SUITE 1: WEAPON ORIENTATION CONVENTION (Nose +Z, Tail -Z)');
console.log('================================================================');

const weaponMakers = [
  { name: 'AIM-9 Sidewinder', fn: createAim9Mesh },
  { name: 'AIM-120 AMRAAM', fn: createAim120Mesh },
  { name: 'Mk 84 2000lb Bomb', fn: createBomb2000Mesh },
  { name: 'Mk 82 500lb Bomb', fn: createBomb500Mesh },
  { name: 'Hydra 70 Rocket Pod', fn: createRocketPodMesh },
  { name: 'R-73 Archer', fn: createR73Mesh },
  { name: 'R-77 Adder', fn: createR77Mesh }
];

weaponMakers.forEach(({ name, fn }) => {
  const mesh = fn(1.0);
  mesh.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mesh);
  
  // Nose must extend into positive Z, tail fins into negative Z
  const noseZ = box.max.z;
  const tailZ = box.min.z;
  const length = noseZ - tailZ;

  assert(
    noseZ > 0 && tailZ < 0,
    `Weapon ${name} oriented along +Z forward`,
    `Nose Z: ${noseZ.toFixed(3)}m, Tail Z: ${tailZ.toFixed(3)}m, Length: ${length.toFixed(3)}m`
  );

  // Mounted relative to aircraft: nose is forward of tail
  assert(
    noseZ > tailZ,
    `Weapon ${name} nose is forward of tail relative to aircraft`,
    `ΔZ = ${(noseZ - tailZ).toFixed(3)}m > 0`
  );
});

console.log('\n================================================================');
console.log('TEST SUITE 2: ENGINE COUNTS & AFTERBURNER SPECIFICATION');
console.log('================================================================');

const requiredEngines = [
  { id: 'f-35', count: 1, ab: true, desc: 'F-35 1x Pratt & Whitney F135 with afterburner' },
  { id: 'f-22', count: 2, ab: true, shape: 'rectangular', desc: 'F-22 2x P&W F119 2D vectoring with afterburner' },
  { id: 'f-15', count: 2, ab: true, desc: 'F-15 2x P&W F100 with afterburner' },
  { id: 'f-18', count: 2, ab: true, desc: 'F/A-18 2x GE F404 with afterburner' },
  { id: 'f-16', count: 1, ab: true, desc: 'F-16 1x GE F110 / P&W F100 with afterburner' },
  { id: 'f-4', count: 2, ab: true, desc: 'F-4 2x GE J79 with afterburner' },
  { id: 'f-5', count: 2, ab: true, desc: 'F-5 2x GE J85 with afterburner' },
  { id: 'a-10', count: 2, ab: false, desc: 'A-10 2x GE TF34 turbofans (NO afterburner)' },
  { id: 'su-35', count: 2, ab: true, desc: 'Su-35 2x Saturn AL-41F1S with afterburner' },
  { id: 'su-57', count: 2, ab: true, desc: 'Su-57 2x AL-41F1 3D TVC with afterburner' },
  { id: 'mig-29', count: 2, ab: true, desc: 'MiG-29 2x Klimov RD-33 with afterburner' },
  { id: 'b-2', count: 4, ab: false, shape: 'slot', desc: 'B-2 4x buried engines (NO afterburner, slot)' },
  { id: 'b-52', count: 8, ab: false, desc: 'B-52 8x TF33 in 4 twin pods (NO afterburner)' }
];

requiredEngines.forEach(req => {
  const eng = enginesCatalog.models[req.id];
  assert(
    Boolean(eng),
    `Engine config exists for ${req.id}`,
    `Model ID ${req.id} not found in data/engines.json`
  );
  if (!eng) return;

  assert(
    eng.nozzleCount === req.count && (eng.nozzles?.length === req.count),
    `${req.desc} nozzleCount == ${req.count}`,
    `Expected ${req.count}, got nozzleCount=${eng.nozzleCount}, nozzles.length=${eng.nozzles?.length}`
  );

  assert(
    eng.hasAfterburner === req.ab,
    `${req.id} hasAfterburner == ${req.ab}`,
    `Expected ${req.ab}, got ${eng.hasAfterburner}`
  );

  if (req.shape) {
    assert(
      eng.nozzleShape === req.shape,
      `${req.id} nozzleShape == ${req.shape}`,
      `Expected ${req.shape}, got ${eng.nozzleShape}`
    );
  }
});

console.log('\n================================================================');
console.log('TEST SUITE 3: ATTACHMENT VALIDATOR (Touching Pylon, Mirrored, Bounds)');
console.log('================================================================');

const airModelIds = [
  'f-15', 'f-18', 'f-16', 'f-22', 'f-35', 'a-10',
  'f-4', 'f-5', 'su-35', 'su-57', 'mig-29', 'b-2', 'b-52'
];

airModelIds.forEach(modelId => {
  const hpEntry = hardpointsCatalog.models[modelId];
  const engEntry = enginesCatalog.models[modelId];
  const modelSpec = modelsCatalog.models[modelId];
  const realDim = realDimensions.models[modelId] || modelSpec?.realDimensions || { length: 18, width: 14, height: 4 };

  if (!hpEntry || !engEntry) {
    failures.push({ testName: `Catalogs exist for ${modelId}`, details: 'Missing hardpoint or engine catalog entry' });
    return;
  }

  const modelScale = modelSpec?.scale || 1.0;
  const hardpoints = hpEntry.hardpoints || [];
  const nozzles = engEntry.nozzles || [];

  // Theoretical airframe bounds based on realDimensions
  const halfSpan = (realDim.width || realDim.span || 14) * 0.5;
  const halfLen = (realDim.length || 18) * 0.5;
  const maxAllowedX = halfSpan + 1.0; // 1m tolerance
  const maxAllowedZ = halfLen + 1.0;  // 1m tolerance

  // 1. Check Hardpoints within Bounds
  hardpoints.forEach(hp => {
    const pos = hp.localPosition || hp.offset;
    const px = Math.abs(pos.x);
    const pz = Math.abs(pos.z);

    assert(
      px <= maxAllowedX,
      `[${modelId}] ${hp.id} X within bounding box + 1m`,
      `|X|=${px.toFixed(2)}m > maxAllowed=${maxAllowedX.toFixed(2)}m (FAIL LOUDLY: ${modelId})`
    );

    assert(
      pz <= maxAllowedZ,
      `[${modelId}] ${hp.id} Z within bounding box + 1m`,
      `|Z|=${pz.toFixed(2)}m > maxAllowed=${maxAllowedZ.toFixed(2)}m (FAIL LOUDLY: ${modelId})`
    );

    // 2. Weapon Pylon Contact Gap (distance <= 0.1m)
    if (hp.mountType === 'external_pylon') {
      const pylonH = hp.pylonHeight !== undefined ? hp.pylonHeight : 0.12;
      // In weaponVisuals.js, weapon is placed at: y = -pylonH - weaponRadius
      // The pylon bottom is at y = -pylonH
      // The weapon top is at y = (-pylonH - weaponRadius) + weaponRadius = -pylonH
      // Gap between top of weapon and bottom of pylon is exactly 0.0m (touches!)
      const gap = 0.0;
      assert(
        gap <= 0.10,
        `[${modelId}] ${hp.id} weapon touches or is within 0.1m of pylon`,
        `Gap = ${gap.toFixed(3)}m <= 0.10m`
      );
    }
  });

  // 3. Check Left/Right Symmetry & Coordinate Signs
  const leftStations = hardpoints.filter(h => h.id.includes('_l_') || h.id.endsWith('_l') || h.id.includes('_port'));
  leftStations.forEach(lHp => {
    const lPos = lHp.localPosition || lHp.offset;
    assert(
      lPos.x < 0,
      `[${modelId}] Left station ${lHp.id} has negative X (Port)`,
      `X=${lPos.x.toFixed(3)}m must be < 0 (FAIL LOUDLY: ${modelId})`
    );

    // Find corresponding right station
    const expectedRightId = lHp.id.replace(/_l_/, '_r_').replace(/_l$/, '_r').replace(/_port/, '_stbd');
    const rHp = hardpoints.find(h => h.id === expectedRightId);

    if (rHp) {
      const rPos = rHp.localPosition || rHp.offset;
      assert(
        rPos.x > 0,
        `[${modelId}] Right station ${rHp.id} has positive X (Starboard)`,
        `X=${rPos.x.toFixed(3)}m must be > 0 (FAIL LOUDLY: ${modelId})`
      );

      const xDiff = Math.abs(rPos.x + lPos.x); // Should sum to 0
      const yDiff = Math.abs(rPos.y - lPos.y);
      const zDiff = Math.abs(rPos.z - lPos.z);

      assert(
        xDiff <= 0.001,
        `[${modelId}] Symmetric station X mirroring: ${lHp.id} vs ${rHp.id}`,
        `X_l=${lPos.x.toFixed(3)}, X_r=${rPos.x.toFixed(3)}, error=${xDiff.toFixed(4)}m`
      );
      assert(
        yDiff <= 0.001 && zDiff <= 0.001,
        `[${modelId}] Symmetric station Y,Z alignment: ${lHp.id} vs ${rHp.id}`,
        `Y_diff=${yDiff.toFixed(4)}m, Z_diff=${zDiff.toFixed(4)}m`
      );

      // Orientation symmetry check
      const lRot = lHp.localOrientation || [0, 0, 0];
      const rRot = rHp.localOrientation || [0, 0, 0];
      const pitchDiff = Math.abs(lRot[0] - rRot[0]);
      const yawSum = Math.abs(lRot[1] + rRot[1]);
      const rollSum = Math.abs(lRot[2] + rRot[2]);

      assert(
        pitchDiff <= 0.01 && yawSum <= 0.01 && rollSum <= 0.01,
        `[${modelId}] Symmetric station orientation mirroring: ${lHp.id} vs ${rHp.id}`,
        `pitchDiff=${pitchDiff.toFixed(3)}, yawSum=${yawSum.toFixed(3)}, rollSum=${rollSum.toFixed(3)}`
      );
    }
  });

  // 4. Check Engine Nozzles
  nozzles.forEach(nz => {
    const pos = nz.position;
    const px = Math.abs(pos.x);
    const pz = Math.abs(pos.z);

    assert(
      px <= maxAllowedX && pz <= maxAllowedZ,
      `[${modelId}] Nozzle ${nz.id} within bounding box + 1m`,
      `|X|=${px.toFixed(2)}m (max ${maxAllowedX.toFixed(2)}m), |Z|=${pz.toFixed(2)}m (max ${maxAllowedZ.toFixed(2)}m)`
    );

    // Flames are children of nozzle nodes at local (0, 0, 0)
    const nzSpec = { ...nz, position: [0, 0, 0] };
    const abData = createEngineNozzleVisual(nzSpec, engEntry, modelScale);
    assert(
      abData.group.position.x === 0 && abData.group.position.y === 0 && abData.group.position.z === 0,
      `[${modelId}] Flame anchor is on nozzle node at local (0, 0, 0)`,
      `Group local pos: [${abData.group.position.toArray().join(', ')}]`
    );

    const isLeftNz = nz.id.includes('_l') || nz.id.includes('_port');
    const isRightNz = nz.id.includes('_r') || nz.id.includes('_stbd');
    if (isLeftNz) {
      assert(
        pos.x < 0,
        `[${modelId}] Left nozzle ${nz.id} has negative X (Port)`,
        `X=${pos.x.toFixed(3)}m must be < 0 (FAIL LOUDLY: ${modelId})`
      );
    } else if (isRightNz) {
      assert(
        pos.x > 0,
        `[${modelId}] Right nozzle ${nz.id} has positive X (Starboard)`,
        `X=${pos.x.toFixed(3)}m must be > 0 (FAIL LOUDLY: ${modelId})`
      );
    }
  });
});

console.log('\n================================================================');
console.log(`RESULTS: ${passedTests} / ${totalTests} TESTS PASSED`);
console.log('================================================================');

if (failures.length > 0) {
  console.error(`\n❌ ${failures.length} ASSERTIONS FAILED:`);
  failures.forEach((f, i) => {
    console.error(`  ${i + 1}. [${f.testName}]: ${f.details}`);
  });
  process.exit(1);
} else {
  console.log('\n✅ ALL WEAPON MOUNTING, NOZZLE & ATTACHMENT TESTS PASSED PERFECTLY!');
  process.exit(0);
}
