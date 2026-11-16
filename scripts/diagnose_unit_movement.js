import { GameState } from '../src/core/gameState.js';
import { EnemyAI } from '../src/ai/enemyAI.js';
const FIXED_TIMESTEP = 1 / 60;
import { getTerrainHeight } from '../src/core/terrain.js';

console.log('========================================================================');
console.log('🔍 IRON HORIZON: DIAGNOSING UNIT MOVEMENT & GROUND STICKING (0s, 5s, 20s)');
console.log('========================================================================\n');

const gameState = new GameState();
const enemyAI = new EnemyAI();

// Initialize match exactly as main.js does:
enemyAI.startNewMatch({ difficultyId: 'medium' }, gameState);

function snapshotUnits(t) {
  const units = gameState.getUnits();
  console.log(`\n--- SNAPSHOT AT t = ${t.toFixed(1)}s (Total units: ${units.length}) ---`);
  return units.map(u => {
    const terrainH = getTerrainHeight(u.position.x, u.position.z) || 0;
    const altAboveGround = u.position.y - terrainH;
    const info = {
      id: u.id,
      type: u.type,
      domain: u.domain,
      team: u.team,
      pos: { x: +u.position.x.toFixed(2), y: +u.position.y.toFixed(2), z: +u.position.z.toFixed(2) },
      speed: +u.speed.toFixed(2),
      altAboveGround: +altAboveGround.toFixed(2),
      aiState: u.aiState || 'none',
      targetPos: u.targetPosition ? { x: +u.targetPosition.x.toFixed(1), z: +u.targetPosition.z.toFixed(1) } : null,
      gearState: u.gearState || 'N/A',
      isDirectControlled: Boolean(u.isDirectControlled),
      health: u.health
    };
    console.log(`[${u.team.toUpperCase()} ${u.id} (${u.type}/${u.domain})] Pos: (${info.pos.x}, ${info.pos.y}, ${info.pos.z}) | Speed: ${info.speed} m/s | AltAGL: ${info.altAboveGround}m | AI: ${info.aiState} | Target: ${JSON.stringify(info.targetPos)} | Gear: ${info.gearState}`);
    return info;
  });
}

const snap0 = snapshotUnits(0);

const totalTicks = 20 * 60; // 20 seconds at 60Hz
let snap5 = null;
let snap20 = null;

for (let tick = 1; tick <= totalTicks; tick++) {
  gameState.update(FIXED_TIMESTEP);
  enemyAI.update(FIXED_TIMESTEP, gameState);

  if (tick === 5 * 60) {
    snap5 = snapshotUnits(5.0);
  }
  if (tick === 20 * 60) {
    snap20 = snapshotUnits(20.0);
  }
}

console.log('\n========================================================================');
console.log('📊 DISPLACEMENT ANALYSIS BETWEEN t=0s AND t=20s');
console.log('========================================================================');

snap0.forEach((u0, idx) => {
  const u20 = snap20.find(u => u.id === u0.id);
  if (!u20) return;
  const dx = u20.pos.x - u0.pos.x;
  const dy = u20.pos.y - u0.pos.y;
  const dz = u20.pos.z - u0.pos.z;
  const dist = Math.hypot(dx, dz);
  console.log(`Unit ${u0.id} (${u0.type}): Moved ${dist.toFixed(2)}m (dx=${dx.toFixed(2)}, dz=${dz.toFixed(2)}, dy=${dy.toFixed(2)}) | Speed at 20s: ${u20.speed} m/s | AI: ${u20.aiState}`);
});
