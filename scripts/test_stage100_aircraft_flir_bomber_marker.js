import assert from 'assert';
import fs from 'fs';
import * as THREE from 'three';
import { Unit } from '../src/core/unit.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';
import { DirectInputManager } from '../src/render/directInput.js';

console.log('================================================================');
console.log('  STAGE 100: AIRCRAFT FLIR (TAB) & BOMBER CCIP MARKER TEST SUITE ');
console.log('================================================================\n');

let passedTests = 0;
let totalTests = 0;

function it(desc, fn) {
  totalTests++;
  try {
    fn();
    console.log(`  [PASS] ${desc}`);
    passedTests++;
  } catch (err) {
    console.error(`  [FAIL] ${desc}: ${err.message}`);
    process.exitCode = 1;
  }
}

// Mock DOM environment if running headless in Node
if (typeof document === 'undefined') {
  global.document = {
    pointerLockElement: null,
    exitPointerLock: () => { global.document.pointerLockElement = null; },
    getElementById: (id) => null,
    createElement: (tag) => ({
      id: '',
      style: {},
      textContent: '',
      innerHTML: '',
      classList: { add: () => {}, remove: () => {}, contains: () => false },
      appendChild: () => {},
      addEventListener: () => {},
      removeEventListener: () => {}
    }),
    body: { appendChild: () => {} },
    addEventListener: () => {},
    removeEventListener: () => {}
  };
}
if (typeof window === 'undefined') {
  global.window = {
    innerWidth: 1920,
    innerHeight: 1080,
    addEventListener: () => {},
    removeEventListener: () => {}
  };
}

function createChaseCam() {
  const scene = new THREE.Scene();
  const threeCam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 5000);
  return new ChaseCamera(threeCam, scene);
}

// ----------------------------------------------------------------------------
console.log('--- TEST SUITE 1: Universal Aircraft Tab FLIR Pod & Pointer Lock ---');
// ----------------------------------------------------------------------------
{
  const cam = createChaseCam();
  const directInput = new DirectInputManager({ requestPointerLock: () => {}, exitPointerLock: () => {} });
  
  // Fighter test
  const fighter = new Unit({ type: 'fighter', team: 'player', x: 0, y: 150, z: 0, heading: 0.785 });
  fighter.speed = 45;

  it('Fighter Tab enters FLIR pod view and releases pointer lock', () => {
    cam.toggleAircraftFlirPod(fighter, directInput, null, null);
    assert.strictEqual(cam.isPodView, true, 'cam.isPodView should be true');
    assert.strictEqual(fighter.isInPodView, true, 'fighter.isInPodView should be true');
    assert.strictEqual(directInput._isPodView, true, 'directInput._isPodView should be true');
    assert.strictEqual(cam.podThermalMode, 'white_hot', 'Default thermal mode should be white_hot');
  });

  // Bomber test
  const bomber = new Unit({ type: 'bomber', team: 'player', x: 0, y: 3000, z: 0, heading: 1.57 });
  bomber.speed = 38;

  const camBomber = createChaseCam();
  const directInputBomber = new DirectInputManager({ requestPointerLock: () => {}, exitPointerLock: () => {} });

  it('Bomber Tab enters FLIR pod view and releases pointer lock', () => {
    camBomber.toggleAircraftFlirPod(bomber, directInputBomber, null, null);
    assert.strictEqual(camBomber.isPodView, true, 'camBomber.isPodView should be true');
    assert.strictEqual(bomber.isInPodView, true, 'bomber.isInPodView should be true');
    assert.strictEqual(directInputBomber._isPodView, true, 'directInputBomber._isPodView should be true');
  });
}

// ----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 2: Autopilot Level Flight Hold Invariant ---');
// ----------------------------------------------------------------------------
{
  const bomber = new Unit({ type: 'bomber', team: 'player', x: 100, y: 3000, z: 200, heading: 1.0 });
  bomber.speed = 35.0;

  const cam = createChaseCam();
  const directInput = new DirectInputManager({ requestPointerLock: () => {}, exitPointerLock: () => {} });
  cam.toggleAircraftFlirPod(bomber, directInput, null, null);

  it('Autopilot locks heading, altitude, and speed strictly during flight loop', () => {
    const initHeading = bomber.heading;
    const initAlt = bomber.position.y;
    const initSpeed = bomber.speed;

    bomber.directCommand = { throttle: -1, steer: 1, arrowPitch: -1, arrowRoll: 1 };

    // Simulate 60 physics frames with perturbed steering / pitch inputs
    for (let frame = 0; frame < 60; frame++) {
      bomber._updateFighterDirectPhysics(0.016, null);
    }

    assert.strictEqual(bomber.heading, initHeading, 'Heading must remain strictly identical');
    assert.strictEqual(bomber.position.y, initAlt, 'Altitude must remain strictly identical');
    assert.strictEqual(bomber.speed, initSpeed, 'Speed must remain strictly identical');
    assert.strictEqual(bomber.pitch, 0, 'Pitch must be 0 level');
    assert.strictEqual(bomber.roll, 0, 'Roll must be 0 level');
    assert.strictEqual(bomber.isLevelFlightHolding, true, 'isLevelFlightHolding flag must be active');
  });
}

// ----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 3: Mouse Slewing Without Pointer Lock ---');
// ----------------------------------------------------------------------------
{
  const cam = createChaseCam();
  const directInput = new DirectInputManager({ requestPointerLock: () => {}, exitPointerLock: () => {} });
  directInput.isEnabled = true;
  const fighter = new Unit({ type: 'fighter', team: 'player', x: 0, y: 150, z: 0 });
  cam.toggleAircraftFlirPod(fighter, directInput, null, null);

  it('Mouse movements accumulate deltas in pod view even without pointer lock', () => {
    assert.strictEqual(directInput.isPointerLocked, false, 'Pointer lock should not be active');
    
    // Simulate mouse movements
    directInput._onMouseMove({ clientX: 200, clientY: 150, movementX: 15, movementY: -10 });
    const { dx, dy } = directInput.consumeMouseDelta();
    assert.strictEqual(dx, 15, 'dx should accumulate 15');
    assert.strictEqual(dy, -10, 'dy should accumulate -10');

    // Slew pod gimbal with consumed delta
    const initYaw = cam.podGimbalYaw;
    const initPitch = cam.podGimbalPitch;
    cam.handleMouseDelta(dx, dy);

    assert.notStrictEqual(cam.podGimbalYaw, initYaw, 'Gimbal yaw must have slewed');
    assert.notStrictEqual(cam.podGimbalPitch, initPitch, 'Gimbal pitch must have slewed');
  });
}

// ----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 4: Stepped Zoom Levels & Hotkeys ---');
// ----------------------------------------------------------------------------
{
  const cam = createChaseCam();
  const fighter = new Unit({ type: 'fighter', team: 'player', x: 0, y: 150, z: 0 });
  cam.setPodView(true, fighter);

  it('Calibrated 1.0X, 2.0X, 4.0X, 8.0X discrete optical zoom steps', () => {
    assert.deepStrictEqual(cam.podFovLevels, [50, 25, 12.5, 6.25], 'FOV levels must match [50, 25, 12.5, 6.25]');
    assert.deepStrictEqual(cam.podZoomLabels, ['1.0X', '2.0X', '4.0X', '8.0X'], 'Labels must match 1.0X - 8.0X');
    assert.strictEqual(cam.podZoomStep, 0, 'Initial zoom step is 0 (1.0X)');

    // Zoom in (+1 step)
    cam.handleZoomDelta(-1, fighter);
    assert.strictEqual(cam.podZoomStep, 1, 'Zoom step is 1 (2.0X)');
    assert.strictEqual(cam.currentFov, 25, 'Current FOV is 25');

    cam.handleZoomDelta(-1, fighter);
    assert.strictEqual(cam.podZoomStep, 2, 'Zoom step is 2 (4.0X)');

    cam.handleZoomDelta(-1, fighter);
    assert.strictEqual(cam.podZoomStep, 3, 'Zoom step is 3 (8.0X)');

    // Clamps at max zoom step
    cam.handleZoomDelta(-1, fighter);
    assert.strictEqual(cam.podZoomStep, 3, 'Zoom step clamps at 3 (8.0X)');

    // Zoom out (-1 step)
    cam.handleZoomDelta(+1, fighter);
    assert.strictEqual(cam.podZoomStep, 2, 'Zoom step drops back to 2 (4.0X)');
  });
}

// ----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 5: Thermal Modes (W / B / TV) ---');
// ----------------------------------------------------------------------------
{
  const cam = createChaseCam();
  cam.isPodView = true;

  it('White-Hot (W), Black-Hot (B), and cycle toggle', () => {
    cam.setPodThermalMode('white_hot');
    assert.strictEqual(cam.podThermalMode, 'white_hot', 'Mode is white_hot');

    cam.setPodThermalMode('black_hot');
    assert.strictEqual(cam.podThermalMode, 'black_hot', 'Mode is black_hot');

    cam.togglePodThermal();
    assert.strictEqual(cam.podThermalMode, 'white_hot', 'Toggled back to white_hot');
  });
}

// ----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 6: Target Designation & Guided Bomb Release ---');
// ----------------------------------------------------------------------------
{
  const fighter = new Unit({ type: 'fighter', team: 'player', x: 0, y: 200, z: 0 });
  fighter.weapons = [
    {
      id: 'gbu_12_paveway',
      name: 'GBU-12 Paveway II',
      type: 'bomb',
      category: 'guided_bomb',
      guidance: 'laser',
      currentAmmo: 2,
      range: 200,
      damage: 350,
      isReady: () => true,
      discharge: function() { this.currentAmmo--; }
    }
  ];

  const targetEnemy = new Unit({ type: 'tank', team: 'enemy', x: 40, y: 0, z: 40 });
  targetEnemy.health = 100;
  targetEnemy.domain = 'land';

  const mockGameState = {
    getUnits: () => [fighter, targetEnemy],
    getUnitById: (id) => [fighter, targetEnemy].find(u => u.id === id),
    time: 10,
    projectiles: [],
    addProjectile: function(p) { this.projectiles.push(p); }
  };

  it('Multi-target selection and laser-guided bomb release', () => {
    fighter.isInPodView = true;
    fighter.selectedGroundTargets = [targetEnemy.id];
    fighter.designatedGroundTargetId = targetEnemy.id;

    const gStatus = fighter.getGuidedBombStatus(mockGameState);
    assert.strictEqual(gStatus.isValid, true, 'Status should be VALID');
    assert.strictEqual(gStatus.status, 'VALID', 'Status string must be VALID');

    // Fire Space
    fighter.directCommand = { secondaryFire: true };
    fighter._updateFighterGuns(0.016, mockGameState);
    assert.strictEqual(mockGameState.projectiles.length, 1, 'Guided bomb should be released');
    assert.strictEqual(mockGameState.projectiles[0].targetUnitId, targetEnemy.id, 'Bomb tracks designated enemy target');
  });
}

// ----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 7: Bomber CCIP Impact Marker & Cluster Spread Ring ---');
// ----------------------------------------------------------------------------
{
  it('CCIP marker base dimensions enlarged to 68px (>= 64px) with spread ring', () => {
    // Read directControlHud styles and elements
    const hudSource = fs.readFileSync('D:/IronHorizon/src/ui/directControlHud.js', 'utf8');

    assert(hudSource.includes('.dc-ccip-marker {'), '.dc-ccip-marker class must exist');
    assert(hudSource.includes('width: 68px;'), '.dc-ccip-marker width must be enlarged to 68px');
    assert(hudSource.includes('height: 68px;'), '.dc-ccip-marker height must be enlarged to 68px');
    assert(hudSource.includes('@keyframes ccipPulse'), '@keyframes ccipPulse must be defined');
    assert(hudSource.includes('animation: ccipPulse'), 'ccipPulse animation must be applied');
    assert(hudSource.includes('.dc-ccip-spread-ring'), '.dc-ccip-spread-ring class must exist');
    assert(hudSource.includes('<div class="dc-ccip-spread-ring"></div>'), 'dc-ccip-spread-ring HTML element must be in DOM template');
  });

  it('FLIR HUD Reference tactical frame components exist in directControlHud.js', () => {
    const hudSource = fs.readFileSync('D:/IronHorizon/src/ui/directControlHud.js', 'utf8');

    assert(hudSource.includes('id="dc-pod-zoom-center"'), 'Top center zoom badge element must exist');
    assert(hudSource.includes('id="dc-pod-alt-val"'), 'Left 28K altitude element must exist');
    assert(hudSource.includes('id="dc-pod-range-val"'), 'Left range readout element must exist');
    assert(hudSource.includes('id="dc-pod-compass-tag"'), 'Top right compass heading element must exist');
    assert(hudSource.includes('id="dc-pod-center-reticle"'), 'Center crosshair with gap and corner brackets must exist');
    assert(hudSource.includes('id="dc-pod-mode-letter"'), 'Bottom center mode letter element must exist');
    assert(hudSource.includes('id="dc-pod-targets-container"'), 'Ground targets silhouette and TGT LOCK layer must exist');
  });
}

console.log('\n================================================================');
console.log(`RESULTS: ${passedTests} / ${totalTests} TESTS PASSED (${Math.round((passedTests / totalTests) * 100)}% SUCCESS)`);
console.log('================================================================\n');
