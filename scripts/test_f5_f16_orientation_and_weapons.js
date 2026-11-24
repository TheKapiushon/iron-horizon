import fs from 'fs';
import path from 'path';

function assert(condition, message) {
  if (!condition) {
    console.error(`❌ ASSERTION FAILED: ${message}`);
    process.exit(1);
  }
}

console.log('--- RUNNING TEST: F-5 and F-16 Orientation, Hardpoint & Engine Calibration ---');

const modelsData = JSON.parse(fs.readFileSync('D:/IronHorizon/data/models.json', 'utf8'));
const overridesData = JSON.parse(fs.readFileSync('D:/IronHorizon/data/model_overrides.json', 'utf8'));
const hpData = JSON.parse(fs.readFileSync('D:/IronHorizon/data/hardpoints.json', 'utf8'));
const engData = JSON.parse(fs.readFileSync('D:/IronHorizon/data/engines.json', 'utf8'));

// 1. Check F-5 Tiger II
const f5Model = modelsData.models['f-5'];
const f5Override = overridesData.overrides['f-5'];
const f5Hp = hpData.models['f-5'];
const f5Eng = engData.models['f-5'];

assert(f5Model, 'f-5 exists in models.json');
assert(f5Override, 'f-5 exists in model_overrides.json');
assert(f5Hp, 'f-5 exists in hardpoints.json');
assert(f5Eng, 'f-5 exists in engines.json');

// F-5 Orientation: raw model is nose +Z, so rotation must be strictly [0, 0, 0]
assert(f5Model.rotation[0] === 0 && f5Model.rotation[1] === 0 && f5Model.rotation[2] === 0,
  `F-5 rotation in models.json must be [0, 0, 0], got ${JSON.stringify(f5Model.rotation)}`);
assert(f5Override.rotation[0] === 0 && f5Override.rotation[1] === 0 && f5Override.rotation[2] === 0,
  `F-5 rotation in model_overrides.json must be [0, 0, 0], got ${JSON.stringify(f5Override.rotation)}`);

// F-5 Scale & Target Length
assert(Math.abs(f5Model.scale - 0.44318) < 0.01, `F-5 scale should be ~0.443, got ${f5Model.scale}`);
assert(f5Model.targetLength === 14.5, `F-5 targetLength should be 14.5, got ${f5Model.targetLength}`);

// F-5 Engines (Twin J85)
assert(f5Eng.nozzleCount === 2, `F-5 nozzleCount must be 2, got ${f5Eng.nozzleCount}`);
assert(f5Eng.hasAfterburner === true, 'F-5 hasAfterburner must be true');
assert(f5Eng.nozzles.length === 2, `F-5 must have 2 nozzles, got ${f5Eng.nozzles.length}`);
const [f5_nl, f5_nr] = f5Eng.nozzles;
assert(Math.abs(f5_nl.position.x - (-0.42)) < 0.05, `F-5 left nozzle X should be ~ -0.42, got ${f5_nl.position.x}`);
assert(Math.abs(f5_nr.position.x - 0.42) < 0.05, `F-5 right nozzle X should be ~ +0.42, got ${f5_nr.position.x}`);
assert(f5_nl.position.z < -7.0 && f5_nr.position.z < -7.0, 'F-5 nozzles must be located at rear tail exhaust (Z < -7.0m)');
assert(f5_nl.direction[2] === -1 && f5_nr.direction[2] === -1, 'F-5 nozzle thrust direction must be [0, 0, -1]');

// F-5 Hardpoints (5 stations: Gun, 2 Wingtips, 2 Underwing, Centerline)
assert(f5Hp.hardpoints.length === 6, `F-5 should have 6 hardpoint stations, got ${f5Hp.hardpoints.length}`);
const f5_wing_l = f5Hp.hardpoints.find(h => h.id === 'hp_wing_l_out');
const f5_wing_r = f5Hp.hardpoints.find(h => h.id === 'hp_wing_r_out');
assert(f5_wing_l && f5_wing_r, 'F-5 wingtip rails present');
assert(Math.abs(f5_wing_l.localPosition.x + f5_wing_r.localPosition.x) < 0.001, 'F-5 wingtips must be symmetric in X');
assert(f5_wing_l.localPosition.x < -3.5, 'F-5 left wingtip outboard rail X < -3.5m');


// 2. Check F-16 Fighting Falcon
const f16Model = modelsData.models['f-16'];
const f16Override = overridesData.overrides['f-16'];
const f16Hp = hpData.models['f-16'];
const f16Eng = engData.models['f-16'];

assert(f16Model, 'f-16 exists in models.json');
assert(f16Override, 'f-16 exists in model_overrides.json');
assert(f16Hp, 'f-16 exists in hardpoints.json');
assert(f16Eng, 'f-16 exists in engines.json');

// F-16 Orientation: raw model is nose -Z, so rotation must be strictly [0, PI, 0]
assert(Math.abs(f16Model.rotation[1] - Math.PI) < 0.001,
  `F-16 rotation in models.json must be [0, PI, 0], got ${JSON.stringify(f16Model.rotation)}`);
assert(Math.abs(f16Override.rotation[1] - Math.PI) < 0.001,
  `F-16 rotation in model_overrides.json must be [0, PI, 0], got ${JSON.stringify(f16Override.rotation)}`);

// F-16 Scale & Target Length
assert(Math.abs(f16Model.scale - 1.641) < 0.01, `F-16 scale should be ~1.641, got ${f16Model.scale}`);
assert(f16Model.targetLength === 15.0, `F-16 targetLength should be 15.0, got ${f16Model.targetLength}`);

// F-16 Engine (Single F100/F110)
assert(f16Eng.nozzleCount === 1, `F-16 nozzleCount must be 1, got ${f16Eng.nozzleCount}`);
assert(f16Eng.hasAfterburner === true, 'F-16 hasAfterburner must be true');
assert(f16Eng.nozzles.length === 1, `F-16 must have 1 nozzle, got ${f16Eng.nozzles.length}`);
const f16_nc = f16Eng.nozzles[0];
assert(Math.abs(f16_nc.position.x) < 0.01, `F-16 nozzle must be centerline X=0, got ${f16_nc.position.x}`);
assert(f16_nc.position.z < -7.0, `F-16 nozzle must be at rear exhaust (Z < -7.0m), got ${f16_nc.position.z}`);
assert(f16_nc.direction[2] === -1, 'F-16 nozzle thrust direction must be [0, 0, -1]');

// F-16 Hardpoints (Gun, Wingtip Station 1/9, Inboard Station 3/7, Centerline Station 5)
assert(f16Hp.hardpoints.length === 6, `F-16 should have 6 hardpoint stations, got ${f16Hp.hardpoints.length}`);
const f16_gun = f16Hp.hardpoints.find(h => h.id === 'hp_internal_gun');
const f16_w1 = f16Hp.hardpoints.find(h => h.id === 'hp_wing_l_out');
const f16_w9 = f16Hp.hardpoints.find(h => h.id === 'hp_wing_r_out');
assert(f16_gun && f16_gun.localPosition.z > 2.0, 'F-16 M61 gun must be in forward strake (Z > 2.0)');
assert(f16_w1 && f16_w9, 'F-16 wingtip rails present');
assert(Math.abs(f16_w1.localPosition.x + f16_w9.localPosition.x) < 0.001, 'F-16 wingtips must be symmetric in X');
assert(f16_w1.localPosition.x < -4.5, 'F-16 left wingtip rail X < -4.5m');


// 3. Confirm reference aircraft remained UNCHANGED
const f35Model = modelsData.models['f-35'];
assert(Math.abs(f35Model.rotation[1] - (-Math.PI * 0.5)) < 0.001, 'F-35 rotation unchanged');
const f22Model = modelsData.models['f-22'];
assert(Math.abs(f22Model.rotation[1] - Math.PI) < 0.001, 'F-22 rotation unchanged');

console.log('✅ ALL ORIENTATION, ENGINE, AND HARDPOINT TESTS PASSED FOR F-5 & F-16!');
