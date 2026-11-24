import * as THREE from 'three';
import { ChaseCamera } from '../src/render/chaseCamera.js';
import { Unit } from '../src/core/unit.js';
import { DirectInputManager } from '../src/render/directInput.js';
import { ModelAnimationManager } from '../src/render/modelAnimationManager.js';
import { getModelConfig } from '../src/render/modelConfig.js';
import fs from 'fs';

console.log('================================================================');
console.log('  STAGE 103: CAMERA TILT, A/D SCREEN SIGNS, W+A/D & GEAR SUITE  ');
console.log('================================================================\n');

let passCount = 0;
let failCount = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passCount++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failCount++;
  }
}

function createChaseCam() {
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
  const scene = new THREE.Scene();
  return new ChaseCamera(cam, scene);
}

// =====================================================================
// SUITE 1: Camera Tilt Elimination & Scalar Yaw/Pitch Rebuilding
// =====================================================================
console.log('--- TEST SUITE 1: Camera Tilt Elimination (10,000 Mouse Moves) ---');
{
  const chaseCam = createChaseCam();
  const fighterUnit = new Unit({ type: 'fighter', team: 'player', position: { x: 0, y: 50, z: 0 }, heading: 0 });
  chaseCam.setUnit(fighterUnit);

  // 10,000 random mouse movements (large, small, diagonal, violent shakes)
  let seed = 12345;
  function pseudoRandom() {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  }

  for (let i = 0; i < 10000; i++) {
    const dx = (pseudoRandom() - 0.5) * 800;
    const dy = (pseudoRandom() - 0.5) * 800;
    chaseCam.handleMouseDelta(dx, dy);
  }

  // Stop mouse motion and update camera transform
  chaseCam.handleMouseDelta(0, 0);
  chaseCam.update(0.016, fighterUnit, false);

  // Invariant 1: The camera right vector MUST remain strictly horizontal (camRight.y == 0, NO ROLL)
  const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(chaseCam.orbitQuat);
  assert(Math.abs(camRight.y) < 1e-5, `Camera horizon stays strictly level after 10,000 mouse moves (camRight.y = ${camRight.y.toExponential(3)} ~ 0)`);

  // Invariant 2: Euler roll component of orbitQuat is strictly 0
  const euler = new THREE.Euler().setFromQuaternion(chaseCam.orbitQuat, 'YXZ');
  assert(Math.abs(euler.z) < 1e-5, `Camera Euler roll is strictly 0.000 rad (actual: ${euler.z.toFixed(6)})`);

  // Invariant 3: Looking straight up (+89.8 deg) and straight down (-89.8 deg)
  chaseCam.yaw = 0;
  chaseCam.pitch = (Math.PI * 0.5) - 0.002; // straight up near pole
  const qYawU = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), chaseCam.yaw);
  const qPitchU = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -chaseCam.pitch);
  chaseCam.orbitQuat.copy(qYawU).multiply(qPitchU).normalize();
  chaseCam.update(0.016, fighterUnit, false);
  const upFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(chaseCam.orbitQuat);
  const upRight = new THREE.Vector3(1, 0, 0).applyQuaternion(chaseCam.orbitQuat);
  assert(upFwd.y > 0.999 && !isNaN(upFwd.y), `Camera pitch straight up reaches vertical pole without singularity (fwd.y = ${upFwd.y.toFixed(4)})`);
  assert(Math.abs(upRight.y) < 1e-5, `Camera right vector at zenith pole stays horizontal (camRight.y = ${upRight.y.toExponential(3)})`);

  chaseCam.pitch = -((Math.PI * 0.5) - 0.002); // straight down near pole
  const qPitchD = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -chaseCam.pitch);
  chaseCam.orbitQuat.copy(qYawU).multiply(qPitchD).normalize();
  chaseCam.update(0.016, fighterUnit, false);
  const downFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(chaseCam.orbitQuat);
  const downRight = new THREE.Vector3(1, 0, 0).applyQuaternion(chaseCam.orbitQuat);
  assert(downFwd.y < -0.999 && !isNaN(downFwd.y), `Camera pitch straight down reaches nadir pole without singularity (fwd.y = ${downFwd.y.toFixed(4)})`);
  assert(Math.abs(downRight.y) < 1e-5, `Camera right vector at nadir pole stays horizontal (camRight.y = ${downRight.y.toExponential(3)})`);

  // Invariant 4: Zero roll verified across all vehicle types (Tank, Ship, SAM)
  const tankUnit = new Unit({ type: 'tank', team: 'player', position: { x: 0, y: 2, z: 0 }, heading: 0.5 });
  chaseCam.setUnit(tankUnit);
  for (let i = 0; i < 2000; i++) chaseCam.handleMouseDelta((pseudoRandom() - 0.5) * 400, (pseudoRandom() - 0.5) * 400);
  chaseCam.update(0.016, tankUnit, false);
  const tankRight = new THREE.Vector3(1, 0, 0).applyQuaternion(chaseCam.orbitQuat);
  assert(Math.abs(tankRight.y) < 1e-5, `Tank camera roll stays strictly 0 (camRight.y = ${tankRight.y.toExponential(3)})`);

  const shipUnit = new Unit({ type: 'ship', team: 'player', position: { x: 0, y: 0.5, z: 0 }, heading: 1.2 });
  chaseCam.setUnit(shipUnit);
  for (let i = 0; i < 2000; i++) chaseCam.handleMouseDelta((pseudoRandom() - 0.5) * 400, (pseudoRandom() - 0.5) * 400);
  chaseCam.update(0.016, shipUnit, false);
  const shipRight = new THREE.Vector3(1, 0, 0).applyQuaternion(chaseCam.orbitQuat);
  assert(Math.abs(shipRight.y) < 1e-5, `Ship camera roll stays strictly 0 (camRight.y = ${shipRight.y.toExponential(3)})`);
}

// =====================================================================
// SUITE 2: A/D Screen Space Directions (A = Left, D = Right)
// =====================================================================
console.log('\n--- TEST SUITE 2: Screen-Space A/D Direction Rectification ---');
{
  const chaseCam = createChaseCam();
  const fighterUnit = new Unit({ type: 'fighter', team: 'player', position: { x: 0, y: 50, z: 0 }, heading: 0 });
  chaseCam.setUnit(fighterUnit);
  chaseCam.yaw = 0;
  chaseCam.pitch = 0.2;
  const qY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0);
  const qP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.2);
  chaseCam.orbitQuat.copy(qY).multiply(qP).normalize();
  chaseCam.update(0.016, fighterUnit, false);

  // Setup Three.js projection camera behind unit looking forward
  const testCam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
  testCam.position.copy(chaseCam.camera.position);
  testCam.up.copy(chaseCam.camera.up);
  testCam.lookAt(chaseCam.focusPoint);
  testCam.updateMatrixWorld();
  testCam.updateProjectionMatrix();

  // Test camera right vector screen projection
  const camRightWorld = chaseCam.getRightDirection();
  const centerNdc = new THREE.Vector3(0, 50, 0).project(testCam);
  const rightPointNdc = new THREE.Vector3(0, 50, 0).addScaledVector(camRightWorld, 5.0).project(testCam);
  const leftPointNdc = new THREE.Vector3(0, 50, 0).addScaledVector(camRightWorld, -5.0).project(testCam);

  assert(rightPointNdc.x > centerNdc.x, `getRightDirection() projects to SCREEN RIGHT (NDC X: ${rightPointNdc.x.toFixed(3)} > ${centerNdc.x.toFixed(3)})`);
  assert(leftPointNdc.x < centerNdc.x, `-getRightDirection() projects to SCREEN LEFT (NDC X: ${leftPointNdc.x.toFixed(3)} < ${centerNdc.x.toFixed(3)})`);

  // DirectInputManager command test
  const inputMgr = new DirectInputManager(null);
  inputMgr.isEnabled = true;

  // Press KeyD -> Aircraft heading command must steer toward right of screen
  inputMgr.keys.add('KeyD');
  const cmdD = inputMgr.getCommand(null, false, 'air', 0, chaseCam);
  assert(cmdD.desiredDirection !== null, 'KeyD generates desired direction for aircraft');
  const dProj = new THREE.Vector3(0, 50, 0).addScaledVector(new THREE.Vector3(cmdD.desiredDirection.x, cmdD.desiredDirection.y, cmdD.desiredDirection.z), 10.0).project(testCam);
  assert(dProj.x > centerNdc.x, `Aircraft KeyD moves toward RIGHT side of screen (NDC X = +${dProj.x.toFixed(3)})`);

  // Press KeyA -> Aircraft heading command must steer toward left of screen
  inputMgr.keys.clear();
  inputMgr.keys.add('KeyA');
  const cmdA = inputMgr.getCommand(null, false, 'air', 0, chaseCam);
  assert(cmdA.desiredDirection !== null, 'KeyA generates desired direction for aircraft');
  const aProj = new THREE.Vector3(0, 50, 0).addScaledVector(new THREE.Vector3(cmdA.desiredDirection.x, cmdA.desiredDirection.y, cmdA.desiredDirection.z), 10.0).project(testCam);
  assert(aProj.x < centerNdc.x, `Aircraft KeyA moves toward LEFT side of screen (NDC X = ${aProj.x.toFixed(3)})`);

  // Ground vehicles: Tank steering
  const tank = new Unit({ type: 'tank', team: 'player', position: { x: 0, y: 1, z: 0 }, heading: 0, speed: 5.0 });
  tank.applyDirectCommand({ steer: 1.0 }); // Steer Right (KeyD)
  tank._updateTankDirectPhysics(0.1, null);
  const tankHeadingAfterD = tank.heading;
  const tankPosAfterD = new THREE.Vector3(tank.position.x + Math.sin(tankHeadingAfterD) * 5.0, 1, tank.position.z + Math.cos(tankHeadingAfterD) * 5.0).project(testCam);
  assert(tankPosAfterD.x > 0, `Tank steering with D turns toward SCREEN RIGHT (projected NDC X = +${tankPosAfterD.x.toFixed(3)})`);

  const tank2 = new Unit({ type: 'tank', team: 'player', position: { x: 0, y: 1, z: 0 }, heading: 0, speed: 5.0 });
  tank2.applyDirectCommand({ steer: -1.0 }); // Steer Left (KeyA)
  tank2._updateTankDirectPhysics(0.1, null);
  const tankHeadingAfterA = tank2.heading;
  const tankPosAfterA = new THREE.Vector3(tank2.position.x + Math.sin(tankHeadingAfterA) * 5.0, 1, tank2.position.z + Math.cos(tankHeadingAfterA) * 5.0).project(testCam);
  assert(tankPosAfterA.x < 0, `Tank steering with A turns toward SCREEN LEFT (projected NDC X = ${tankPosAfterA.x.toFixed(3)})`);

  // Ship steering
  const ship = new Unit({ type: 'ship', team: 'player', position: { x: 0, y: 0.5, z: 0 }, heading: 0, speed: 8.0 });
  ship.canTraverse = () => true;
  ship.currentTelegraphIndex = 4;
  ship.applyDirectCommand({ steer: 1.0 }); // Steer Right (KeyD)
  for (let s = 0; s < 15; s++) ship._updateShipDirectPhysics(0.1, null);
  const shipPosAfterD = new THREE.Vector3(ship.position.x + Math.sin(ship.heading) * 10.0, 0.5, ship.position.z + Math.cos(ship.heading) * 10.0).project(testCam);
  assert(shipPosAfterD.x > 0, `Ship steering with D turns toward SCREEN RIGHT (projected NDC X = +${shipPosAfterD.x.toFixed(3)})`);

  const ship2 = new Unit({ type: 'ship', team: 'player', position: { x: 0, y: 0.5, z: 0 }, heading: 0, speed: 8.0 });
  ship2.canTraverse = () => true;
  ship2.currentTelegraphIndex = 4;
  ship2.applyDirectCommand({ steer: -1.0 }); // Steer Left (KeyA)
  for (let s = 0; s < 15; s++) ship2._updateShipDirectPhysics(0.1, null);
  const shipPosAfterA = new THREE.Vector3(ship2.position.x + Math.sin(ship2.heading) * 10.0, 0.5, ship2.position.z + Math.cos(ship2.heading) * 10.0).project(testCam);
  assert(shipPosAfterA.x < 0, `Ship steering with A turns toward SCREEN LEFT (projected NDC X = ${shipPosAfterA.x.toFixed(3)})`);
}

// =====================================================================
// SUITE 3: W with A or D (Full Throttle, Afterburner & Speed Retention)
// =====================================================================
console.log('\n--- TEST SUITE 3: Holding W + D / W + A Maintains Thrust & Speed ---');
{
  const fighter = new Unit({
    type: 'fighter',
    team: 'player',
    position: { x: 0, y: 150, z: 0 },
    speed: 40.0,
    heading: 0
  });

  fighter.throttlePercent = 110;
  fighter.hasAfterburner = true;

  // Simulate holding W + D for 60 consecutive frames
  const cmdWD = {
    keyW: true,
    keyD: true,
    throttle: 1.0,
    steer: 1.0,
    hasHeadingCommand: true,
    desiredDirection: { x: 0.707, y: 0, z: 0.707 },
    relativeAngle: Math.PI * 0.25
  };

  const initialSpeed = fighter.speed;
  for (let f = 0; f < 60; f++) {
    fighter.applyDirectCommand(cmdWD);
    fighter._updateFighterDirectPhysics(0.016, null);
  }

  assert(fighter.throttlePercent >= 110, `Throttle stays at 110% (WEP) while holding W+D (actual: ${fighter.throttlePercent}%)`);
  assert(fighter.afterburnerActive === true, `Afterburner stays strictly ON while holding W+D (actual: ${fighter.afterburnerActive})`);
  assert(fighter.speed >= initialSpeed, `Zero speed loss while holding W+D and turning (speed: ${fighter.speed.toFixed(2)} m/s >= ${initialSpeed.toFixed(2)} m/s)`);

  // Simulate holding W + A for 60 consecutive frames
  const cmdWA = {
    keyW: true,
    keyA: true,
    throttle: 1.0,
    steer: -1.0,
    hasHeadingCommand: true,
    desiredDirection: { x: -0.707, y: 0, z: 0.707 },
    relativeAngle: -Math.PI * 0.25
  };

  for (let f = 0; f < 60; f++) {
    fighter.applyDirectCommand(cmdWA);
    fighter._updateFighterDirectPhysics(0.016, null);
  }

  assert(fighter.throttlePercent >= 110, `Throttle stays at 110% (WEP) while holding W+A (actual: ${fighter.throttlePercent}%)`);
  assert(fighter.afterburnerActive === true, `Afterburner stays strictly ON while holding W+A (actual: ${fighter.afterburnerActive})`);
  assert(fighter.speed >= initialSpeed, `Zero speed loss while holding W+A and turning (speed: ${fighter.speed.toFixed(2)} m/s >= ${initialSpeed.toFixed(2)} m/s)`);

  // Ground tank test: turning does not cancel forward acceleration
  const tank = new Unit({ type: 'tank', team: 'player', position: { x: 0, y: 1, z: 0 }, speed: 2.0, heading: 0 });
  const tankInitSpeed = tank.speed;
  for (let f = 0; f < 30; f++) {
    tank.applyDirectCommand({ keyW: true, keyD: true, throttle: 1.0, steer: 1.0 });
    tank._updateTankDirectPhysics(0.016, null);
  }
  assert(tank.speed > tankInitSpeed, `Tank accelerates forward while steering right with W+D (speed: ${tank.speed.toFixed(2)} > ${tankInitSpeed.toFixed(2)} m/s)`);
}

// =====================================================================
// SUITE 4: Landing Gear (Key G, Auto-Retract on Takeoff, Air Spawn UP)
// =====================================================================
console.log('\n--- TEST SUITE 4: Landing Gear State Machine & Animation ---');
{
  // 1. Aircraft spawned in air starts with gear UP
  const airFighter = new Unit({
    type: 'fighter',
    team: 'player',
    position: { x: 0, y: 100, z: 0 },
    spawnOnGround: false
  });
  assert(airFighter.gearState === 'UP', `Aircraft spawned in air starts with gear UP (actual: ${airFighter.gearState})`);
  assert(airFighter.gearProgress === 1.0, `Airborne gear progress is 1.0 (fully stowed)`);

  // 2. Aircraft spawned on runway starts with gear DOWN
  const groundFighter = new Unit({
    type: 'fighter',
    team: 'player',
    position: { x: 0, y: 0.1, z: 0 },
    spawnOnGround: true
  });
  assert(groundFighter.gearState === 'DOWN', `Aircraft spawned on runway starts with gear DOWN (actual: ${groundFighter.gearState})`);
  assert(groundFighter.gearProgress === 0.0, `Runway gear progress is 0.0 (fully extended)`);

  // 3. Takeoff auto-retract: speed > 18 m/s or alt > 12m
  groundFighter.speed = 22.0;
  groundFighter.position.y = 15.0;
  groundFighter.isTakeoffPhase = true;
  groundFighter.applyDirectCommand({ keyW: true, throttle: 1.0 });
  groundFighter._updateFighterDirectPhysics(0.016, null);
  assert(groundFighter.gearState === 'RETRACTING', `Takeoff triggers automatic gear retraction to RETRACTING (actual: ${groundFighter.gearState})`);

  // Step state machine until fully UP
  for (let f = 0; f < 60; f++) groundFighter._updateFighterDirectPhysics(0.02, null);
  assert(groundFighter.gearState === 'UP' && groundFighter.gearProgress >= 1.0, `Gear finishes auto-retracting to UP (state: ${groundFighter.gearState}, progress: ${groundFighter.gearProgress.toFixed(2)})`);

  // 4. Pressing G key toggles gear down/up
  const toggleResult = groundFighter.toggleGear();
  assert(toggleResult === true, `toggleGear() returns true when pressing G`);
  assert(groundFighter.gearState === 'EXTENDING', `Pressing G while UP switches gearState to EXTENDING (actual: ${groundFighter.gearState})`);

  for (let f = 0; f < 60; f++) groundFighter._updateFighterDirectPhysics(0.02, null);
  assert(groundFighter.gearState === 'DOWN' && groundFighter.gearProgress <= 0.0, `Gear finishes extending to DOWN (state: ${groundFighter.gearState}, progress: ${groundFighter.gearProgress.toFixed(2)})`);

  groundFighter.toggleGear();
  assert(groundFighter.gearState === 'RETRACTING', `Pressing G while DOWN switches gearState back to RETRACTING`);

  // 5. 3D Model Scene-Graph Node Folding Verification (F-35 / Fighter.glb)
  const dummyGroup = new THREE.Group();
  const innerModel = new THREE.Group();
  innerModel.name = 'innerModelTransform';
  dummyGroup.add(innerModel);

  const noseG = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1, 0.2), new THREE.MeshBasicMaterial());
  noseG.name = 'noseGear_45';
  noseG.position.set(0, -0.5, 3.0);
  innerModel.add(noseG);

  const leftG = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1, 0.2), new THREE.MeshBasicMaterial());
  leftG.name = 'leftGear_51';
  leftG.position.set(-1.2, -0.5, -0.5);
  innerModel.add(leftG);

  const rightG = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1, 0.2), new THREE.MeshBasicMaterial());
  rightG.name = 'rightGear_57';
  rightG.position.set(1.2, -0.5, -0.5);
  innerModel.add(rightG);

  const leftDoor = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 1.5), new THREE.MeshBasicMaterial());
  leftDoor.name = 'leftNoseDoor_21';
  innerModel.add(leftDoor);

  const f35Config = getModelConfig('fighter');
  ModelAnimationManager.initAnimations(dummyGroup, f35Config);

  // When gear is DOWN: nodes visible and extended
  groundFighter.gearState = 'DOWN';
  groundFighter.gearProgress = 0.0;
  ModelAnimationManager.update(dummyGroup, groundFighter, 0.016, null);
  assert(noseG.visible === true && leftG.visible === true && rightG.visible === true, `Gear nodes are visible when gear is DOWN`);

  // When gear is UP: nodes hidden and stowed into body
  groundFighter.gearState = 'UP';
  groundFighter.gearProgress = 1.0;
  ModelAnimationManager.update(dummyGroup, groundFighter, 0.016, null);
  assert(noseG.visible === false && leftG.visible === false && rightG.visible === false, `Gear nodes are hidden (visible: false) when gear is UP`);
}

console.log('\n================================================================');
console.log(`RESULTS: ${passCount} PASSED, ${failCount} FAILED`);
console.log('================================================================\n');

if (failCount > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
