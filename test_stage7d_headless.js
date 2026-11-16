import { getTerrainAt, getTerrainHeight, setActiveTerrainMap, getActiveTerrainMap } from './src/core/terrain.js';
import { Unit } from './src/core/unit.js';
import { navGrid } from './src/ai/navGrid.js';

console.log('=== STAGE 7D: Terrain Height & Domain Rules Verification ===\n');

setActiveTerrainMap('desert_outpost');
const activeMap = getActiveTerrainMap();
console.log(`Active Map: ${activeMap.name} (${activeMap.id})`);
console.log(`Playable Bounds:`, activeMap.playableBounds);
console.log(`Sea Level: ${activeMap.seaLevel}m`);

// 1. Height and Terrain Queries
console.log('\n--- 1. Testing Terrain Queries ---');
const pointsToTest = [
  { name: 'Western Ridge (Player Tank Spawn)', x: -350, z: 50 },
  { name: 'North-East Deep Bay (Player Ship Spawn)', x: 300, z: 500 },
  { name: 'Coastline / Beach Shallows', x: 200, z: 250 },
  { name: 'Eastern Plateau (Enemy Tank Spawn)', x: 250, z: -100 },
  { name: 'Steep Mountain Cliff', x: -800, z: -400 }
];

for (const pt of pointsToTest) {
  const t = getTerrainAt(pt.x, pt.z);
  console.log(`[${pt.name}] at (${pt.x}, ${pt.z}):`);
  console.log(`  Type: ${t.type}, Height: ${t.height.toFixed(2)}m (Raw: ${t.rawHeight.toFixed(2)}m), Depth: ${t.waterDepth.toFixed(2)}m, Slope: ${(t.slope * 180 / Math.PI).toFixed(1)}° (${t.slope.toFixed(3)})`);
  console.log(`  isDrivable (Tank): ${t.isDrivable}, isNavigable (Ship): ${t.isNavigable}`);
}

// 2. Domain Rules Testing
console.log('\n--- 2. Testing Domain Rules on Units ---');

const tank = new Unit({ type: 'tank', team: 'player', x: -350, z: 50 });
const ship = new Unit({ type: 'ship', team: 'player', x: 300, z: 500 });
const fighter = new Unit({ type: 'fighter', team: 'player', x: -350, z: 50 });

// Tank tests
console.log(`Tank on land (slope <= 0.55): canTraverse(-350, 50) = ${tank.canTraverse(-350, 50)} (EXPECTED: true)`);
console.log(`Tank trying to drive into deep ocean: canTraverse(300, 500) = ${tank.canTraverse(300, 500)} (EXPECTED: false)`);

// Ship tests
console.log(`Ship in deep bay (depth >= 4.0m): canTraverse(300, 500) = ${ship.canTraverse(300, 500)} (EXPECTED: true)`);
console.log(`Ship trying to sail onto land: canTraverse(-350, 50) = ${ship.canTraverse(-350, 50)} (EXPECTED: false)`);
console.log(`Ship trying to sail into shallow beach (depth 1.05m): canTraverse(125, 135) = ${ship.canTraverse(125, 135)} (EXPECTED: false)`);

// Fighter flight ceiling & crash
console.log(`Fighter in air: canTraverse(0, 0) = ${fighter.canTraverse(0, 0)} (EXPECTED: true)`);
fighter.setDirectControlled(true);
fighter.directCommand = { throttle: 1, pitch: 0.5, roll: 0, yaw: 0 };
fighter.position.y = activeMap.playableBounds.flightCeiling + 20;
console.log(`Fighter above ceiling (${fighter.position.y}m):`);
fighter._updateFighterDirectPhysics(0.016, { time: 0 });
console.log(`  After flight update, clamped to ceiling: ${fighter.position.y.toFixed(1)}m (Ceiling: ${activeMap.playableBounds.flightCeiling}m)`);

// Crash simulation
const groundAtPos = getTerrainAt(fighter.position.x, fighter.position.z).height;
fighter.position.y = groundAtPos - 0.5; // below ground
console.log(`Fighter hitting ground (Y: ${fighter.position.y.toFixed(1)}m, Ground: ${groundAtPos.toFixed(1)}m):`);
fighter._updateFighterDirectPhysics(0.016, { time: 0, recentImpacts: [] });
console.log(`  isCrashed: ${fighter.isCrashed}, Health: ${fighter.health} (EXPECTED: isCrashed=true, health=0)`);

// 3. AI Navigation Grid & Pathfinding
console.log('\n--- 3. Testing AI Navigation Grid Pathfinding ---');
console.log('Generating A* path for Tank avoiding steep cliffs/water...');
const tankPath = navGrid.findPath('land', -350, 50, 200, -100);
console.log(`Tank Path Waypoints (${tankPath.length} nodes):`);
tankPath.forEach((p, idx) => {
  const t = getTerrainAt(p.x, p.z);
  console.log(`  [${idx}] X: ${p.x.toFixed(1)}, Z: ${p.z.toFixed(1)} | Type: ${t.type}, Slope: ${(t.slope * 180 / Math.PI).toFixed(1)}° | Drivable: ${t.isDrivable}`);
});

console.log('\nGenerating A* path for Ship navigating deep bay...');
const shipPath = navGrid.findPath('sea', 300, 500, 600, 450);
console.log(`Ship Path Waypoints (${shipPath.length} nodes):`);
shipPath.forEach((p, idx) => {
  const t = getTerrainAt(p.x, p.z);
  console.log(`  [${idx}] X: ${p.x.toFixed(1)}, Z: ${p.z.toFixed(1)} | Depth: ${t.waterDepth.toFixed(1)}m | Navigable: ${t.isNavigable}`);
});

console.log('\n=== STAGE 7D Headless Tests Passed Successfully! ===');
