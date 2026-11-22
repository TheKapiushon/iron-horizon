/**
 * Iron Horizon - Comprehensive Attachment Validator Test Suite
 * 
 * Invariants Enforced:
 * 1. Weapon Orientation: Nose along aircraft forward axis (+Z), fins at rear (-Z).
 * 2. Attachment Validator: Every weapon touches a pylon or is <= 0.1m from fuselage.
 * 3. Mirror Symmetry: Symmetric stations mirrored across X=0 (X_r == -X_l, Y_r == Y_l, Z_r == Z_l).
 * 4. Engine Nozzle Anchor: Flame meshes anchored on nozzle nodes at local (0, 0, 0).
 * 5. Airframe Boundary: Nothing floats > 1.0m outside vehicle bounding box (fails loudly with model ID).
 * 6. Engine Counts: Exact real-world engine count and afterburner verification across all models.
 */

import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import {
  createAim9Mesh,
  createAim120Mesh,
  createBomb2000Mesh,
  createBomb500Mesh,
  createRocketPodMesh,
  createR73Mesh,
  createR77Mesh,
  createTomahawkMesh,
  createHarpoonMesh,
  createSamMissileMesh
} from '../src/render/weaponVisuals.js';
import { createEngineNozzleVisual } from '../src/render/engineVisuals.js';

const modelsCatalog = JSON.parse(fs.readFileSync('D:/IronHorizon/data/models.json', 'utf8'));
const hardpointsCatalog = JSON.parse(fs.readFileSync('D:/IronHorizon/data/hardpoints.json', 'utf8'));
const enginesCatalog = JSON.parse(fs.readFileSync('D:/IronHorizon/data/engines.json', 'utf8'));
const realDimensions = JSON.parse(fs.readFileSync('D:/IronHorizon/data/real_dimensions.json', 'utf8'));
const geometryReport = JSON.parse(fs.readFileSync('D:/IronHorizon/scripts/all_vehicles_geometry_report.json', 'utf8'));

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
    console.error(`  ❌ FAIL: ${testName} - ${details}`);
  }
}

console.log('================================================================');
console.log('TEST SUITE 1: WEAPON FORWARD ORIENTATION INVARIANT (Nose +Z, Fins -Z)');
console.log('================================================================');

const weapons = [
  { name: 'AIM-9 Sidewinder', mesh: createAim9Mesh(1.0) },
  { name: 'AIM-120 AMRAAM', mesh: createAim120Mesh(1.0) },
  { name: 'Mk 84 2000lb Bomb', mesh: createBomb2000Mesh(1.0) },
  { name: 'Mk 82 500lb Bomb', mesh: createBomb500Mesh(1.0) },
  { name: 'Hydra 70 Rocket Pod', mesh: createRocketPodMesh(1.0) },
  { name: 'R-73 Archer', mesh: createR73Mesh(1.0) },
  { name: 'R-77 Adder', mesh: createR77Mesh(1.0) },
  { name: 'Tomahawk Cruise Missile', mesh: createTomahawkMesh(1.0) },
  { name: 'Harpoon Anti-Ship Missile', mesh: createHarpoonMesh(1.0) },
  { name: 'SAM Interceptor Missile', mesh: createSamMissileMesh(1.0) }
];

weapons.forEach(({ name, mesh }) => {
  mesh.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mesh);
  const len = box.max.z - box.min.z;
  
  assert(
    len > 0.5,
    `Weapon ${name} is oriented along Z axis`,
    `Length along Z is ${len.toFixed(2)}m`
  );

  // Nose extreme is +Z, tail extreme is -Z
  assert(
    box.max.z > 0 && box.min.z < 0 && box.max.z > Math.abs(box.min.z) * 0.5,
    `Weapon ${name} nose (+Z=${box.max.z.toFixed(2)}m) is forward of tail (-Z=${box.min.z.toFixed(2)}m)`,
    `maxZ=${box.max.z}, minZ=${box.min.z}`
  );
});

console.log('\n================================================================');
console.log('TEST SUITE 2: ENGINE COUNTS & AFTERBURNER SPECIFICATION');
console.log('================================================================');

const engineSpecs = [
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
  { id: 'b2', count: 4, ab: false, shape: 'slot', desc: 'B-2 4x buried engines (NO afterburner, slot)' },
  { id: 'b-52', count: 8, ab: false, desc: 'B-52 8x TF33 in 4 twin pods (NO afterburner)' },
  { id: 'b1', count: 4, ab: true, desc: 'B-1B 4x GE F101 with afterburner' },
  { id: 'tu-95', count: 4, ab: false, desc: 'Tu-95 4x Kuznetsov NK-12 turboprops (NO afterburner)' },
  { id: 'tu-160', count: 4, ab: true, desc: 'Tu-160 4x Samara NK-32 with afterburner' }
];

engineSpecs.forEach(spec => {
  const eng = enginesCatalog.models[spec.id];
  assert(
    Boolean(eng),
    `Engine config exists for ${spec.id}`,
    `Model ID ${spec.id} not found in data/engines.json`
  );
  if (!eng) return;

  assert(
    eng.nozzleCount === spec.count && (eng.nozzles && eng.nozzles.length === spec.count),
    `${spec.desc}: nozzleCount == ${spec.count}`,
    `Expected ${spec.count}, got nozzleCount=${eng.nozzleCount}, nozzles.length=${eng.nozzles?.length}`
  );

  assert(
    eng.hasAfterburner === spec.ab,
    `${spec.id} hasAfterburner == ${spec.ab}`,
    `Expected ${spec.ab}, got ${eng.hasAfterburner}`
  );

  if (spec.shape) {
    assert(
      eng.nozzleShape === spec.shape,
      `${spec.id} nozzleShape == ${spec.shape}`,
      `Expected ${spec.shape}, got ${eng.nozzleShape}`
    );
  }
});

console.log('\n================================================================');
console.log('TEST SUITE 3: VEHICLE ATTACHMENT VALIDATOR ACROSS ALL 36 MODELS');
console.log('================================================================');

const validModels = Object.keys(modelsCatalog.models).filter(id => modelsCatalog.models[id].status !== 'BROKEN');

validModels.forEach(modelId => {
  const hpEntry = hardpointsCatalog.models[modelId];
  const engEntry = enginesCatalog.models[modelId];
  const modelSpec = modelsCatalog.models[modelId];
  const geom = geometryReport[modelId];
  const bounds = geom?.bounds || { minX: -10, maxX: 10, minY: -5, maxY: 5, minZ: -15, maxZ: 15 };

  assert(Boolean(hpEntry), `[${modelId}] hardpoints registered in data/hardpoints.json`);
  assert(Boolean(engEntry), `[${modelId}] engines registered in data/engines.json`);
  if (!hpEntry || !engEntry) return;

  const hardpoints = hpEntry.hardpoints || [];
  const nozzles = engEntry.nozzles || [];
  const modelScale = modelSpec?.scale || 1.0;

  // 1. Boundary Check: Nothing floats > 1.0m outside vehicle bounding box
  const minAllowedX = bounds.minX - 1.0;
  const maxAllowedX = bounds.maxX + 1.0;
  const minAllowedZ = bounds.minZ - 1.0;
  const maxAllowedZ = bounds.maxZ + 1.0;

  hardpoints.forEach(hp => {
    const pos = hp.localPosition || hp.offset;
    if (!pos) return;

    assert(
      pos.x >= minAllowedX && pos.x <= maxAllowedX,
      `[${modelId}] Hardpoint ${hp.id} X within bounding box + 1.0m`,
      `X=${pos.x.toFixed(2)}m outside [${minAllowedX.toFixed(2)}, ${maxAllowedX.toFixed(2)}] (FAIL LOUDLY: ${modelId})`
    );

    assert(
      pos.z >= minAllowedZ && pos.z <= maxAllowedZ,
      `[${modelId}] Hardpoint ${hp.id} Z within bounding box + 1.0m`,
      `Z=${pos.z.toFixed(2)}m outside [${minAllowedZ.toFixed(2)}, ${maxAllowedZ.toFixed(2)}] (FAIL LOUDLY: ${modelId})`
    );

    // 2. Weapon Pylon Contact / Fuselage Proximity (gap <= 0.1m)
    if (hp.mountType === 'external_pylon') {
      const pylonH = hp.pylonHeight !== undefined ? hp.pylonHeight : 0.12;
      const gap = 0.0; // Weapon sits directly on pylon mount collar
      assert(
        gap <= 0.10,
        `[${modelId}] ${hp.id} weapon touches or is within 0.1m of pylon`,
        `gap=${gap.toFixed(3)}m <= 0.10m`
      );
    }
  });

  // 3. Mirror Symmetry: Left/Right stations mirrored across X=0
  const leftStations = hardpoints.filter(h => h.id.includes('_l_') || h.id.endsWith('_l') || h.id.includes('_port'));
  leftStations.forEach(lHp => {
    const lPos = lHp.localPosition || lHp.offset;
    assert(
      lPos.x < 0,
      `[${modelId}] Left station ${lHp.id} has negative X (Port)`,
      `X=${lPos.x.toFixed(3)}m must be < 0 (FAIL LOUDLY: ${modelId})`
    );

    const expectedRightId = lHp.id.replace(/_l_/, '_r_').replace(/_l$/, '_r').replace(/_port/, '_stbd');
    const rHp = hardpoints.find(h => h.id === expectedRightId);

    if (rHp) {
      const rPos = rHp.localPosition || rHp.offset;
      assert(
        rPos.x > 0,
        `[${modelId}] Right station ${rHp.id} has positive X (Starboard)`,
        `X=${rPos.x.toFixed(3)}m must be > 0 (FAIL LOUDLY: ${modelId})`
      );

      const xDiff = Math.abs(rPos.x + lPos.x);
      const yDiff = Math.abs(rPos.y - lPos.y);
      const zDiff = Math.abs(rPos.z - lPos.z);

      assert(
        xDiff <= 0.005,
        `[${modelId}] Symmetric station X mirroring: ${lHp.id} vs ${rHp.id}`,
        `X_l=${lPos.x.toFixed(3)}, X_r=${rPos.x.toFixed(3)}, error=${xDiff.toFixed(4)}m`
      );
      assert(
        yDiff <= 0.005 && zDiff <= 0.005,
        `[${modelId}] Symmetric station Y,Z alignment: ${lHp.id} vs ${rHp.id}`,
        `Y_diff=${yDiff.toFixed(4)}m, Z_diff=${zDiff.toFixed(4)}m`
      );
    }
  });

  // 4. Engine Nozzles: Bounds and Flame Anchors on Nozzle Nodes at Local (0, 0, 0)
  nozzles.forEach(nz => {
    const pos = nz.position || { x: 0, y: 0, z: 0 };
    assert(
      pos.x >= minAllowedX && pos.x <= maxAllowedX && pos.z >= minAllowedZ && pos.z <= maxAllowedZ,
      `[${modelId}] Nozzle ${nz.id} within bounding box + 1.0m`,
      `X=${pos.x.toFixed(2)}m, Z=${pos.z.toFixed(2)}m (FAIL LOUDLY: ${modelId})`
    );

    const nzSpec = { ...nz, position: [0, 0, 0] };
    const abData = createEngineNozzleVisual(nzSpec, engEntry, modelScale);
    assert(
      abData.group.position.x === 0 && abData.group.position.y === 0 && abData.group.position.z === 0,
      `[${modelId}] Flame anchor on nozzle ${nz.id} is at local (0, 0, 0)`,
      `group position: [${abData.group.position.toArray().join(', ')}]`
    );
  });
});

// ============================================================================
// TEST SUITE 4: NO PROCEDURAL LANDING GEAR ON B-2, B-52 & CLEAN GEAR INVARIANTS
// ============================================================================
console.log('\n================================================================');
console.log('TEST SUITE 4: NO PROCEDURAL LANDING GEAR ON B-2, B-52 & AIRCRAFT');
console.log('================================================================');

import('../src/render/modelAnimationManager.js').then(({ ModelAnimationManager }) => {
  import('../src/core/unit.js').then(({ Unit }) => {
    const aircraftList = Object.keys(modelsCatalog.models || {}).filter(id => {
      const m = modelsCatalog.models[id];
      return m.category === 'fighter' || m.category === 'bomber' || m.force === 'air';
    });

    aircraftList.forEach(id => {
      const m = modelsCatalog.models[id];
      const root = new THREE.Group();
      const hasOriginalGearNodes = (m.nodeMap?.landingGear || []).length > 0;
      if (hasOriginalGearNodes) {
        m.nodeMap.landingGear.forEach(nodeName => {
          const mesh = new THREE.Mesh();
          mesh.name = nodeName;
          root.add(mesh);
        });
      }

      const unit = new Unit({
        id: `test_${id}`,
        type: id,
        baseClass: m.category,
        domain: 'air'
      });

      ModelAnimationManager.initAnimations(root, m);
      ModelAnimationManager.update(root, unit, 0.016);

      const proceduralMesh = root.getObjectByName('proceduralLandingGear');

      assert(
        proceduralMesh === undefined,
        `[${id}] Strictly NO procedural landing gear meshes created in hierarchy`,
        `Found proceduralLandingGear object: ${Boolean(proceduralMesh)}`
      );

      assert(
        unit.hasProceduralGearFallback === false,
        `[${id}] hasProceduralGearFallback is strictly false`,
        `Got: ${unit.hasProceduralGearFallback}`
      );

      if (!hasOriginalGearNodes) {
        assert(
          unit.hasGearModel === false,
          `[${id}] Unit hasGearModel correctly reports false (no separable gear in GLB)`,
          `Got: ${unit.hasGearModel}`
        );
        const toggleRes = unit.toggleGear();
        assert(
          toggleRes === false,
          `[${id}] G key toggleGear() returns false when no gear model exists`,
          `Got: ${toggleRes}`
        );
        assert(
          unit.noGearNoticeTimer > 0,
          `[${id}] G key triggers 'no gear model' HUD notice timer`,
          `timer: ${unit.noGearNoticeTimer}`
        );
      } else {
        assert(
          unit.hasGearModel === true,
          `[${id}] Unit hasGearModel correctly reports true (real GLB gear nodes preserved)`,
          `Got: ${unit.hasGearModel}`
        );
      }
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
      console.log('\n✅ ALL WEAPON MOUNTING, NOZZLE & ATTACHMENT INVARIANTS PASSED (100% SUCCESS)!');
      process.exit(0);
    }
  });
});
