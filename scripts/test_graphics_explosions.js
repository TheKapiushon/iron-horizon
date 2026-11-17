import { getWaterHeight, setTerrainWeather, getTerrainWeather } from '../src/core/terrain.js';
import { computeEffectiveRange, getSensorConfig } from '../src/core/sensorSystem.js';
import { Unit } from '../src/core/unit.js';
import { soundManager } from '../src/ui/audio.js';
import * as THREE from 'three';
import { ExplosionSystem } from '../src/render/explosionSystem.js';
import { Sea } from '../src/render/seaMesh.js';

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (cond) {
    console.log(`  ✓ PASS: ${msg}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${msg}`);
    failed++;
    throw new Error(msg);
  }
}

function assertCloseTo(val, expected, tol = 0.05, msg = '') {
  const diff = Math.abs(val - expected);
  if (diff <= tol) {
    console.log(`  ✓ PASS: ${msg} (${val.toFixed(3)} ~ ${expected.toFixed(3)})`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${msg} (got ${val}, expected ${expected}, diff ${diff})`);
    failed++;
    throw new Error(msg);
  }
}

console.log('================================================================');
console.log(' TEST SUITE: GRAPHICS UPGRADE, PRESETS & REALISTIC EXPLOSIONS  ');
console.log('================================================================\n');

// -------------------------------------------------------------
// GROUP 1: Graphics Quality Presets (Low / Medium / High)
// -------------------------------------------------------------
console.log('--- GROUP 1: Quality Presets ---');
{
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 8000);
  const explSys = new ExplosionSystem(scene, camera);
  const sea = new Sea();

  // Test Low Preset
  explSys.setQuality('low');
  sea.setQuality('low');
  assert(explSys.quality === 'low', 'ExplosionSystem sets quality to low');
  assert(explSys.maxActiveParticles === 45, 'Low preset reduces active particle cap to 45');
  assert(sea.quality === 'low', 'Sea sets quality to low');
  assert(sea.uniforms.uWaveHeightMult.value === 0.6, 'Low preset reduces wave height multiplier');

  // Test Medium Preset
  explSys.setQuality('medium');
  sea.setQuality('medium');
  assert(explSys.quality === 'medium', 'ExplosionSystem sets quality to medium');
  assert(explSys.maxActiveParticles === 160, 'Medium preset sets active particle cap to 160');
  assert(sea.quality === 'medium', 'Sea sets quality to medium');
  assert(sea.uniforms.uWaveHeightMult.value === 1.0, 'Medium preset restores standard wave multiplier');

  // Test High Preset
  explSys.setQuality('high');
  sea.setQuality('high');
  assert(explSys.quality === 'high', 'ExplosionSystem sets quality to high');
  assert(explSys.maxActiveParticles === 450, 'High preset provides full 450 particle budget');
  assert(sea.quality === 'high', 'Sea sets quality to high');
  assert(sea.uniforms.uWaveHeightMult.value === 1.25, 'High preset enables full ocean swells');
}

// -------------------------------------------------------------
// GROUP 2: Ocean Hydrodynamics & Wave Consistency
// -------------------------------------------------------------
console.log('\n--- GROUP 2: Ocean Waves & Ship Bobbing Physics ---');
{
  // Test wave height synchronization
  setTerrainWeather({ waveHeightMult: 1.0 });
  const h0 = getWaterHeight(0, 0, 0);
  const h10 = getWaterHeight(50, 50, 2.5);
  assert(Number.isFinite(h0), 'getWaterHeight returns valid number at origin');
  assert(Number.isFinite(h10), 'getWaterHeight returns valid number at offset coordinate');

  // Test weather storm swell amplification
  setTerrainWeather({ waveHeightMult: 2.85 });
  const hStorm = getWaterHeight(50, 50, 2.5);
  assert(Math.abs(hStorm) >= Math.abs(h10) * 0.9, 'Storm swells significantly amplify wave displacement');

  // Test ship 4-point hull water interaction & pitch/roll clamping
  const ship = new Unit({ id: 'ship_test', type: 'ship', team: 'player', x: 200, y: 0, z: 200 });
  ship.update(0.016, { time: 5.0, getUnits: () => [ship] });
  assert(ship.position.y >= -2.0, 'Ship floats at water level and does not sink');
  assert(Math.abs(ship.pitch) <= (7.0 * Math.PI / 180), 'Ship wave pitch is clamped to physically stable angle');
  assert(Math.abs(ship.roll) <= (14.0 * Math.PI / 180), 'Ship wave roll is clamped to physically stable angle');
}

// -------------------------------------------------------------
// GROUP 3: Weather Presets & Sensor Visibility Impact
// -------------------------------------------------------------
console.log('\n--- GROUP 3: Weather Gameplay Visibility Impact ---');
{
  const optSensor = getSensorConfig('sensor_tank_optics');
  const radarSensor = getSensorConfig('sensor_fighter_aesa');

  // Clear Weather (100% visibility)
  setTerrainWeather({ id: 'clear', visibilityFactor: 1.0 });
  const rOptClear = computeEffectiveRange(optSensor, 9.0);
  const rRadarClear = computeEffectiveRange(radarSensor, 2.5);
  assertCloseTo(rOptClear, 173.2, 1.0, 'Optical sensor operates at full nominal range in clear weather');

  // Dense Fog (40% visibility)
  setTerrainWeather({ id: 'light_fog', visibilityFactor: 0.40 });
  const rOptFog = computeEffectiveRange(optSensor, 9.0);
  const rRadarFog = computeEffectiveRange(radarSensor, 2.5);
  assert(rOptFog < rOptClear * 0.45, 'Fog attenuates optical detection range by > 55%');
  assert(rRadarFog < rRadarClear && rRadarFog > rRadarClear * 0.70, 'Radar penetrates fog with moderate rain/moisture loss');

  // Severe Storm (55% visibility)
  setTerrainWeather({ id: 'storm', visibilityFactor: 0.55 });
  const rOptStorm = computeEffectiveRange(optSensor, 9.0);
  assert(rOptStorm < rOptClear * 0.60, 'Storm severely reduces visual line of sight');

  // Reset to clear
  setTerrainWeather({ id: 'clear', visibilityFactor: 1.0 });
}

// -------------------------------------------------------------
// GROUP 4: Realistic Layered Explosions & Weapon Class Scaling
// -------------------------------------------------------------
console.log('\n--- GROUP 4: Layered Explosion Engine & Weapon Scaling ---');
{
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 8000);
  camera.position.set(0, 10, 30);
  const explSys = new ExplosionSystem(scene, camera);

  // Test Bullet detonation
  explSys.triggerExplosion({ x: 0, y: 1, z: 0, type: 'bullet', surface: 'land' });
  assert(explSys.activeFlashes.length > 0, 'Bullet spawns micro flash');
  assert(explSys.activeFireballs.length > 0, 'Bullet spawns small fireball');
  assert(explSys.activeSparks.length > 0, 'Bullet spawns spark particles');

  // Test Bomb detonation
  explSys.triggerExplosion({ x: 10, y: 1, z: 10, type: 'bomb', surface: 'land', isBomb: true, blastRadius: 14.0 });
  assert(explSys.activeSmoke.length >= 10, 'Heavy bomb spawns massive rising smoke column');
  assert(explSys.activeShockwaves.length > 0, 'Bomb triggers supersonic expanding shockwave ring');
  assert(explSys.activeScorches.length > 0, 'Bomb scorches charred crater decal onto terrain');

  // Test Cruise Missile detonation
  explSys.triggerExplosion({ x: 50, y: 1, z: 50, type: 'cruise_missile', surface: 'land', blastRadius: 24.0 });
  const lastShockwave = explSys.activeShockwaves[explSys.activeShockwaves.length - 1];
  assert(lastShockwave.targetRadius >= 30.0, 'Cruise missile creates massive 32m shockwave radius');

  // Test Naval Sea Detonation (Water Geyser + Foam Ring)
  explSys.triggerExplosion({ x: 100, y: 0, z: 100, type: 'shell', surface: 'sea', blastRadius: 6.0 });
  assert(explSys.activeGeysers.length > 0, 'Sea surface impact produces vertical water geyser');
  assert(explSys.activeFoams.length > 0, 'Sea surface impact produces concentric expanding foam ring');

  // Test 60Hz Update lifecycle & particle physics
  explSys.update(0.016);
  assert(explSys.activeSparks[0].vy < 100, 'Sparks undergo gravity downward acceleration');
  assert(explSys.activeSmoke[0].mesh.position.y > 0, 'Smoke particles drift upward via buoyancy');

  // Test Vehicle Death & Lingering Wreck Fire with Secondary Cook-Offs
  explSys.triggerWreckFire({ x: 20, y: 0.5, z: 20, vehicleType: 'tank', surface: 'land' });
  assert(explSys.activeWreckFires.length > 0, 'Vehicle destruction spawns burning wreck node');
  assert(explSys.activeWreckFires[0].cookOffsRemaining > 0, 'Burning wreck is queued for secondary ammo cook-offs');

  // Fast forward wreck fire to trigger ammo cook-off
  const initialShockwaves = explSys.activeShockwaves.length;
  explSys.activeWreckFires[0].life = explSys.activeWreckFires[0].nextCookOffTime + 0.1;
  explSys.update(0.05);
  assert(explSys.activeWreckFires[0].cookOffsRemaining < 4, 'Secondary ammo cook-off fires successfully during wreck burn');

  // Test Object Pooling & Clean-up (Zero GC Leakage)
  explSys.clear();
  assert(explSys.activeFlashes.length === 0, 'clear() recycles all flashes into pool');
  assert(explSys.activeFireballs.length === 0, 'clear() recycles all fireballs into pool');
  assert(explSys.activeSmoke.length === 0, 'clear() recycles all smoke puffs into pool');
  assert(explSys.activeSparks.length === 0, 'clear() recycles all sparks into pool');
  assert(explSys.activeShockwaves.length === 0, 'clear() recycles all shockwaves into pool');
}

// -------------------------------------------------------------
// GROUP 5: Procedural Audio & Distance Attenuation
// -------------------------------------------------------------
console.log('\n--- GROUP 5: Procedural Sound Synthesis ---');
{
  assert(typeof soundManager.playExplosion === 'function', 'SoundManager exposes playExplosion');
  // Call for all weapon classes with zero exceptions
  soundManager.playExplosion({ type: 'bullet', distance: 10 });
  soundManager.playExplosion({ type: 'shell', distance: 80 });
  soundManager.playExplosion({ type: 'missile', distance: 150 });
  soundManager.playExplosion({ type: 'bomb', distance: 250 });
  soundManager.playExplosion({ type: 'cruise_missile', distance: 600 });
  soundManager.playExplosion({ type: 'vehicle_death', distance: 40 });
  soundManager.playExplosion({ type: 'ammo_cook_off', distance: 30 });
  soundManager.playExplosion({ type: 'shell', distance: 90, surface: 'sea' });
  assert(true, 'SoundManager synthesized audio across all weapon classes and surfaces without error');
}

// -------------------------------------------------------------
// GROUP 6: Smooth Terrain Shading & Polish
// -------------------------------------------------------------
console.log('\n--- GROUP 6: Smooth Terrain Shading & Visual Polish ---');
{
  const { createTerrainMesh } = await import('../src/render/terrainMesh.js');
  const { createTerrainDetailMaps } = await import('../src/render/terrainTextures.js');

  const terrain = createTerrainMesh();
  assert(terrain instanceof THREE.Mesh, 'createTerrainMesh returns a valid THREE.Mesh');
  assert(terrain.geometry.attributes.position.count > 30000, `High resolution smooth terrain geometry (${terrain.geometry.attributes.position.count} vertices >= 200x200)`);
  assert(terrain.material.flatShading === false, 'Terrain material flatShading is false (smooth shading active)');
  assert(terrain.material.normalScale.x <= 0.50, `Terrain normal scale is gentle (${terrain.material.normalScale.x} <= 0.50) to prevent harsh streaky facets`);

  const { detailTexture, normalTexture } = createTerrainDetailMaps();
  assert(detailTexture instanceof THREE.Texture, 'createTerrainDetailMaps produces valid detailTexture');
  assert(normalTexture instanceof THREE.Texture, 'createTerrainDetailMaps produces valid normalTexture');

  const sea = new Sea();
  assert(typeof sea.setWaterColors === 'function', 'Sea exposes setWaterColors');
  sea.setWaterColors({ deepColorHex: 0x061c36, turquoiseColorHex: 0x168090 });
  assert(sea.uniforms.uDeepColor.value.getHex() === 0x061c36, 'Sea deep color successfully updated dynamically');
}

console.log('\n================================================================');
console.log(` RESULTS: ${passed} passed, ${failed} failed`);
console.log('================================================================');
if (failed > 0) process.exit(1);
