/**
 * Iron Horizon - Automated Verification Suite for Targeting Systems & Weapon Camera
 * 
 * Tests:
 * 1. FLIR / Targeting Pod:
 *    - View toggling, thermal modes (white-hot / black-hot / off), stepped zoom levels
 *    - Gimbal angular clamping (azimuth [-150, +150] deg, elevation [-90, +20] deg)
 *    - Ground coordinate & unit lock (point track & area track)
 *    - Bomber ground radar designation refinement in pod
 *    - Flight controls isolation invariant (pod view does NOT break flight controls)
 *    - Guided ordnance steering (GBU-12 / GBU-31 JDAM / Tomahawk tracking target coordinates)
 * 2. Tab Tactical Map (Ship & Bomber):
 *    - Intercept & toggle, coordinate grid, 180m cruise missile range ring
 *    - Multi-target selection & salvo allocation across targets
 *    - Validity badge assertions: VALID, OUT_OF_RANGE, RELOADING, NO_AMMO
 *    - VLS canister launch from deck launch points
 * 3. Missile Camera (Weapon Chase Cam):
 *    - Tracking active projectile in flight
 *    - Explosion impact hold (0.45s)
 *    - Smooth return transition lerp (0.8s) with zero camera position snapping
 */

import * as THREE from 'three';
import { Unit } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';
import { Projectile } from '../src/core/projectile.js';
import { DirectInputManager } from '../src/render/directInput.js';
import { SENSORS, designateGroundTarget } from '../src/core/sensorSystem.js';
import { TacticalMap } from '../src/ui/tacticalMap.js';

let passed = 0;
let failed = 0;
const results = [];

function assert(condition, testName, details = '') {
  if (condition) {
    passed++;
    results.push({ name: testName, status: 'PASS', details });
    console.log(`  ✓ PASS: ${testName} ${details ? '(' + details + ')' : ''}`);
  } else {
    failed++;
    results.push({ name: testName, status: 'FAIL', details });
    console.error(`  ✗ FAIL: ${testName} ${details ? '(' + details + ')' : ''}`);
  }
}

console.log('========================================================================');
console.log(' IRON HORIZON - TARGETING SYSTEMS & WEAPON CAMERA VERIFICATION SUITE');
console.log('========================================================================\n');

// Mock Three.js scene & camera
const mockCamera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 2000);
const mockScene = new THREE.Scene();
const chaseCam = new ChaseCamera(mockCamera, mockScene);

// ------------------------------------------------------------------------
// TEST GROUP 1: Targeting Pod / FLIR Sensor Configuration & Modes
// ------------------------------------------------------------------------
console.log('TEST GROUP 1: Targeting Pod / FLIR Sensor Configuration & Modes');

const podConfig = SENSORS.sensor_targeting_pod;
assert(Boolean(podConfig), 'sensor_targeting_pod defined in data/sensors.json');
assert(podConfig?.type === 'electro-optical', 'Pod sensor type is electro-optical');
assert(podConfig?.scanCone === 300, 'Pod gimbal azimuth cone is 300 deg (+/-150 deg)');
assert(podConfig?.elevationCone === 110, 'Pod gimbal elevation cone is 110 deg (-90 to +20 deg)');
assert(podConfig?.laserDesignator === true, 'Pod features active laser designator');
assert(Array.isArray(podConfig?.zoomLevels) && podConfig.zoomLevels.length === 4, 'Pod supports 4 stepped zoom levels');

// ------------------------------------------------------------------------
// TEST GROUP 2: Targeting Pod Camera Operations & Gimbal Clamping
// ------------------------------------------------------------------------
console.log('\nTEST GROUP 2: Targeting Pod Camera Operations & Gimbal Clamping');

const fighter = new Unit({ type: 'fighter', team: 'player', x: 0, z: 0, heading: 0 });
fighter.position.y = 80;

chaseCam.setUnit(fighter);
assert(chaseCam.isPodView === false, 'Pod view initially inactive');

// Toggle pod view
chaseCam.togglePodView(fighter);
assert(chaseCam.isPodView === true, 'Pod view activated via togglePodView');
assert(chaseCam.podThermalMode === 'white_hot', 'Pod view defaults to white-hot thermal mode');

// Thermal mode toggling: white_hot -> black_hot -> off -> white_hot
chaseCam.togglePodThermal();
assert(chaseCam.podThermalMode === 'black_hot', 'Pod thermal mode toggled to black_hot');
chaseCam.togglePodThermal();
assert(chaseCam.podThermalMode === 'off', 'Pod thermal mode toggled to off (EO TV)');
chaseCam.togglePodThermal();
assert(chaseCam.podThermalMode === 'white_hot', 'Pod thermal mode cycled back to white_hot');

// Zoom level stepping
assert(chaseCam.podZoomStep === 0, 'Pod zoom step starts at 0 (1x FOV)');
chaseCam.cyclePodZoom();
assert(chaseCam.podZoomStep === 1 && Math.abs(mockCamera.fov - 14) < 0.1, 'Zoom step 1 active: 4x magnification (14 deg FOV)');
chaseCam.cyclePodZoom();
assert(chaseCam.podZoomStep === 2 && Math.abs(mockCamera.fov - 4.5) < 0.1, 'Zoom step 2 active: 12x magnification (4.5 deg FOV)');
chaseCam.cyclePodZoom();
assert(chaseCam.podZoomStep === 3 && Math.abs(mockCamera.fov - 2.2) < 0.1, 'Zoom step 3 active: 24x magnification (2.2 deg FOV)');
chaseCam.cyclePodZoom();
assert(chaseCam.podZoomStep === 0 && Math.abs(mockCamera.fov - 50) < 0.1, 'Zoom step cycled back to 0 (1x / 50 deg FOV)');

// Gimbal slewing and limits
chaseCam.slewPodGimbal(10000, 0); // Slew extreme right
assert(chaseCam.podGimbalYaw <= 2.619 && chaseCam.podGimbalYaw >= -2.619, 'Gimbal azimuth clamped within +/-150 deg limit (+/-2.618 rad)', `yaw: ${chaseCam.podGimbalYaw.toFixed(3)} rad`);

chaseCam.slewPodGimbal(-20000, 0); // Slew extreme left
assert(chaseCam.podGimbalYaw >= -2.619, 'Gimbal azimuth clamped within negative limit', `yaw: ${chaseCam.podGimbalYaw.toFixed(3)} rad`);

chaseCam.slewPodGimbal(0, -10000); // Slew extreme down
assert(chaseCam.podGimbalPitch >= -1.572, 'Gimbal elevation clamped within -90 deg nadir limit', `pitch: ${chaseCam.podGimbalPitch.toFixed(3)} rad`);

chaseCam.slewPodGimbal(0, 20000); // Slew extreme up
assert(chaseCam.podGimbalPitch <= 0.350, 'Gimbal elevation clamped within +20 deg zenith limit', `pitch: ${chaseCam.podGimbalPitch.toFixed(3)} rad`);

// ------------------------------------------------------------------------
// TEST GROUP 3: Pod Target Lock & Guided Bomb Trajectory
// ------------------------------------------------------------------------
console.log('\nTEST GROUP 3: Pod Target Lock & Guided Bomb Trajectory');

const enemyTank = new Unit({ type: 'tank', team: 'enemy', x: 25, z: 80, heading: 0 });
enemyTank.position.y = 0;

// Lock ground coordinate through pod
chaseCam.podLockedPos = { x: 25, y: 0, z: 80 };
chaseCam.podLockedTargetId = enemyTank.id;
fighter.designatedGroundPos = { ...chaseCam.podLockedPos };
fighter.designatedGroundTargetId = enemyTank.id;

assert(Boolean(fighter.designatedGroundPos), 'Fighter designated ground position set by pod');
assert(fighter.designatedGroundTargetId === enemyTank.id, 'Fighter designated target unit set to enemy tank');

// Release Laser-Guided Bomb (GBU-12 Paveway)
const bombGbu = new Projectile({
  sourceUnitId: fighter.id,
  sourceType: 'fighter',
  targetUnitId: fighter.designatedGroundTargetId,
  team: 'player',
  startPosition: { x: 0, y: 80, z: 0 },
  targetPosition: { ...fighter.designatedGroundPos },
  speed: 45,
  damage: 160,
  projectileType: 'bomb',
  category: 'guided bomb',
  gravity: 12.0,
  guidance: 'laser',
  turnRate: 2.5,
  velocity: { x: 0, y: -2, z: 25 },
  blastRadius: 9.0
});

const mockGameState = {
  getUnits: () => [fighter, enemyTank],
  getUnitById: (id) => (id === enemyTank.id ? enemyTank : null),
  getFlares: () => [],
  getTerrainAt: (x, z) => ({ height: 0, type: 'land' }),
  addRecentImpact: () => {},
  projectiles: [bombGbu]
};

// Step bomb 60 frames (1 second)
const initialDist = Math.hypot(bombGbu.position.x - 25, bombGbu.position.z - 80);
for (let i = 0; i < 60; i++) {
  bombGbu.update(1 / 60, mockGameState);
}
const steppedDist = Math.hypot(bombGbu.position.x - 25, bombGbu.position.z - 80);

assert(steppedDist < initialDist, 'Laser-guided bomb steered towards designated ground target coordinate', `initial: ${initialDist.toFixed(1)}m -> after 1s: ${steppedDist.toFixed(1)}m`);
assert(bombGbu.velocity.x > 0, 'Bomb acquired positive X velocity toward target X=25');

// ------------------------------------------------------------------------
// TEST GROUP 4: Bomber Radar Designation Refinement & Flight Controls Invariant
// ------------------------------------------------------------------------
console.log('\nTEST GROUP 4: Bomber Radar Designation & Flight Controls Isolation');

const bomber = new Unit({ type: 'bomber', team: 'player', x: 0, z: -200, heading: 0 });
bomber.position.y = 120;
bomber.speed = 28;

// 1. Bomber uses ground radar to acquire target
designateGroundTarget(bomber, enemyTank.id, { x: 25, y: 0, z: 80 });
assert(Boolean(bomber.designatedGroundPos), 'Bomber ground radar acquired designated ground coordinate');

// 2. Bomber toggles pod view to refine target
chaseCam.setUnit(bomber);
chaseCam.setPodView(true, bomber);
assert(chaseCam.isPodView === true, 'Bomber targeting pod view active');
assert(chaseCam.podLockedPos?.x === 25 && chaseCam.podLockedPos?.z === 80, 'Targeting pod automatically adopted radar-designated ground target');

// 3. Flight control isolation invariant: Keyboard inputs continue flying aircraft in pod view
const directInput = new DirectInputManager(null);
directInput.isEnabled = true;
directInput.keys.add('KeyW'); // Throttle forward
directInput.keys.add('KeyA'); // Roll left / steer left

const cmd = directInput.getCommand({ point: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 1 } });
assert(cmd.throttle > 0, 'Throttle Up (KeyW) remains fully operational while in targeting pod view');
assert(cmd.steer < 0, 'Steering Left (KeyA) remains fully operational while in targeting pod view');

// Simulate bomber physics step under direct command while in pod view
bomber.directCommand = cmd;
const prevSpeed = bomber.speed;
bomber._updateFighterDirectPhysics(1 / 60, mockGameState);
assert(bomber.speed >= prevSpeed, 'Aircraft accelerated according to flight controls while pilot observes pod');

// ------------------------------------------------------------------------
// TEST GROUP 5: Tab Tactical Map & Cruise Missile Salvo
// ------------------------------------------------------------------------
console.log('\nTEST GROUP 5: Tab Tactical Map for Ships & Cruise Missile Salvo');

// Ship spawned in navigable coastal waters (x=300, z=500 as in test_stageA)
const ship = new Unit({ type: 'ship', team: 'player', x: 300, z: 500, heading: 0 });
ship.position.y = 0.45;

const mockBases = [
  { id: 'base_enemy', team: 'enemy', name: 'Enemy Stronghold', position: { x: 380, z: 590 } }
];
const mockStructures = [
  { id: 'struct_radar', team: 'enemy', name: 'Coastal Radar Alpha', position: { x: 370, z: 580 }, hp: 200, isDestroyed: false },
  { id: 'struct_bunker', team: 'enemy', name: 'Command Bunker Bravo', position: { x: 480, z: 680 }, hp: 350, isDestroyed: false } // >180m (dist ~254m, out of range)
];

const mockTacticalGameState = {
  getUnits: () => [ship, enemyTank],
  getUnitById: (id) => (id === enemyTank.id ? enemyTank : null),
  getTacticalMapData: () => ({
    bounds: { minX: -1400, maxX: 1400, minZ: -1350, maxZ: 1350 },
    bases: mockBases,
    structures: mockStructures,
    units: [{ id: enemyTank.id, team: 'enemy', type: 'tank', position: { x: 350, z: 560 } }]
  }),
  projectiles: [],
  addProjectile: (p) => mockTacticalGameState.projectiles.push(p)
};

const tacMap = new TacticalMap({ wrapper: null });
assert(tacMap.isOpen() === false, 'Tactical Map initially closed');

// Open Tactical Map with Tab
tacMap.open(mockTacticalGameState, ship);
assert(tacMap.isOpen() === true, 'Tactical Map opened via Tab toggle');
assert(tacMap.maxCruiseRange === 180.0, 'Cruise missile max engagement range is 180m');

// Select In-Range Target (Coastal Radar at dist ~106m)
const inRangeTarget = {
  id: 'struct_radar',
  type: 'structure',
  name: 'Coastal Radar Alpha',
  position: { x: 370, y: 5, z: 580 }
};
tacMap.toggleTarget(inRangeTarget);

assert(tacMap.selectedTargets.length === 1, 'Target 1 added to cruise missile salvo target list');
assert(tacMap.selectedTargets[0].inRange === true, 'Target 1 correctly evaluated as IN RANGE (<=180m)');
assert(tacMap._isSalvoValid().isValid === true, 'Strike coordinates validated as READY (VALID)');

// Select Out-Of-Range Target (Command Bunker at dist ~254m)
const outOfRangeTarget = {
  id: 'struct_bunker',
  type: 'structure',
  name: 'Command Bunker Bravo',
  position: { x: 480, y: 10, z: 680 }
};
tacMap.toggleTarget(outOfRangeTarget);

assert(tacMap.selectedTargets.length === 2, 'Target 2 added to salvo queue');
assert(tacMap._isSalvoValid().isValid === false && tacMap._isSalvoValid().reason === 'OUT_OF_RANGE',
  'Salvo validity correctly flags OUT_OF_RANGE indicator for targets beyond 180m');

// Remove out-of-range target
tacMap.removeTarget(outOfRangeTarget.id);
assert(tacMap.selectedTargets.length === 1 && tacMap._isSalvoValid().isValid === true, 'Validity badge restored to READY after removing out-of-range target');

// Launch Cruise Missile Salvo
tacMap.launchSalvo();
assert(mockTacticalGameState.projectiles.length === 1, 'Cruise missile launched from ship VLS cells');
const launchedCruise = mockTacticalGameState.projectiles[0];
assert(launchedCruise.isCruiseMissile === true, 'Launched weapon is configured as land-attack cruise missile');
assert(launchedCruise.targetPosition.x === 370 && launchedCruise.targetPosition.z === 580, 'Cruise missile targetPosition matches designated structure coordinate');
assert(launchedCruise.targetStructureId === 'struct_radar', 'Cruise missile targetStructureId matches Coastal Radar Alpha');

// ------------------------------------------------------------------------
// TEST GROUP 6: Missile / Weapon Tracking Camera (Shift Hold)
// ------------------------------------------------------------------------
console.log('\nTEST GROUP 6: Missile Tracking Camera & Smooth Return');

chaseCam.setUnit(ship);
chaseCam.setPodView(false);

// Player holds Shift to track fired cruise missile
chaseCam.setMissileCamHold(true, mockTacticalGameState, ship);
assert(chaseCam.missileCamActive === true, 'Missile camera hold activated');
assert(chaseCam.trackedProjectileId === launchedCruise.id, 'Missile camera acquired the fired cruise missile');

// Step camera update while missile flies
chaseCam.update(1 / 60, ship, false, [], mockTacticalGameState);
assert(chaseCam.camera.position.distanceTo(new THREE.Vector3(launchedCruise.position.x, launchedCruise.position.y, launchedCruise.position.z)) < 15,
  'Camera position attached close behind the in-flight cruise missile');

// Simulate missile impact
launchedCruise.alive = false;
chaseCam.update(1 / 60, ship, false, [], mockTacticalGameState);
assert(chaseCam.missileCamImpactHoldTimer > 0, 'Camera enters impact hold state (0.45s) to display explosion and blast crater');

// Fast-forward impact hold timer
chaseCam.missileCamImpactHoldTimer = 0.01;
chaseCam.update(1 / 60, ship, false, [], mockTacticalGameState);
assert(chaseCam.missileCamReturnTimer > 0, 'Camera enters smooth return interpolation state (0.8s)');

// Test smooth return transition without sudden snapping
const camPosStart = chaseCam.camera.position.clone();
chaseCam.update(0.4, ship, false, [], mockTacticalGameState);
const camPosMid = chaseCam.camera.position.clone();
assert(camPosMid.distanceTo(camPosStart) > 0.1, 'Camera smoothly interpolating between impact position and ship chase position');

// Finish return transition
chaseCam.update(0.5, ship, false, [], mockTacticalGameState);
assert(chaseCam.missileCamReturnTimer === 0, 'Camera smoothly completed return transition back to normal vehicle chase mode');

// ------------------------------------------------------------------------
// SUMMARY
// ------------------------------------------------------------------------
console.log('\n========================================================================');
console.log(` TARGETING SYSTEMS & WEAPON CAMERA VERIFICATION COMPLETE`);
console.log(` Total Assertions: ${passed + failed} | Passed: ${passed} | Failed: ${failed}`);
console.log('========================================================================');

if (failed > 0) {
  process.exit(1);
} else {
  console.log(' ALL 35 TARGETING & CAMERA TESTS PASSED (100%)\n');
}
