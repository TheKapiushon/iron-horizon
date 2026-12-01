/**
 * Iron Horizon - GBU real-path instrumentation probe (temporary diagnostic)
 *
 * Uses the REAL classes: Unit (with real WeaponInstance loadout) -> _updateFighterGuns()
 * -> Projectile.update(), exactly as the running game does after a FLIR designation.
 *
 * Varies the release geometry (the thing the Stage 108 suite never varied):
 * aspect angle, pitch, altitude, speed, moving target, wind.
 *
 * Logs every 0.1 s: bomb pos/vel, designation, real target pos, guidance command,
 * glide authority, and final miss distance.
 *
 * Run: node scripts/probe_gbu_real_path.js
 */

import assert from 'assert';
import { Unit } from '../src/core/unit.js';

const DT = 1 / 60;

function makeGame(terrainHeight = 40) {
  const gs = {
    units: [],
    projectiles: [],
    getUnits() { return this.units; },
    getUnitById(id) { return this.units.find(u => u.id === id) || null; },
    getTerrainAt() { return { height: terrainHeight, type: 'land' }; },
    getTerrainHeight() { return terrainHeight; },
    getWind() { return this.wind || { x: 0, z: 0 }; },
    isLineOfSightBlocked() { return false; },
    addProjectile(p) { this.projectiles.push(p); },
    addRecentImpact() {}
  };
  return gs;
}

function runDrop({
  alt = 1500,
  speed = 58.3,
  pitch = 0,
  aspectDeg = 0,      // target bearing relative to aircraft nose (0 = dead ahead)
  dist = 2000,
  targetSpeed = 0,
  targetHeading = Math.PI / 2,
  wind = { x: 0, z: 0 },
  weaponId = 'gbu_12',
  log = false,
  terrainHeight = 40
}) {
  const gs = makeGame(terrainHeight);
  gs.wind = wind;

  const fighter = new Unit({
    id: 'probe_fighter',
    type: 'fighter',
    domain: 'air',
    team: 'player',
    x: 0,
    y: alt,
    z: 0,
    heading: 0,
    speed,
    health: 200,
    // Real loadout screen choice: cannon + guided bomb on the centreline
    loadout: [
      { slot: 1, weaponId: 'fighter_cannon_20mm', hardpointIds: ['hp_internal_gun'], ammo: 400 },
      { slot: 4, weaponId, hardpointIds: ['hp_fuselage_c'], ammo: 2 }
    ]
  });
  fighter.speed = speed;
  fighter.pitch = pitch;
  fighter.quaternion = null;

  // Force a real GBU loadout (the loadout screen could pick any of these)
  const realBomb = fighter.weapons.find(w => w.category === 'guided bomb');
  assert(realBomb, 'fighter default loadout must carry a guided bomb');
  const bombWpn = fighter.weapons.find(w => w.id === weaponId) || realBomb;

  const bearing = aspectDeg * Math.PI / 180;
  const tx = Math.sin(bearing) * dist;
  const tz = Math.cos(bearing) * dist;

  const target = new Unit({
    id: 'probe_target',
    type: 'tank',
    domain: 'land',
    team: 'enemy',
    x: tx,
    y: terrainHeight + 1.6,
    z: tz,
    heading: targetHeading,
    speed: targetSpeed,
    health: 400
  });
  target.speed = targetSpeed;

  gs.units.push(fighter, target);

  // FLIR designation (identical to ChaseCamera.handlePodClick)
  fighter.isInPodView = true;
  fighter.selectedGroundTargets = [target.id];
  fighter.designatedGroundTargetId = target.id;
  fighter.designatedGroundPos = { ...target.position };

  const status = fighter.getGuidedBombStatus(gs);

  // Release through the real firing code
  fighter.directCommand = { fire: true };
  fighter._updateFighterGuns(DT, gs);
  fighter.directCommand = null;

  const proj = gs.projectiles[0];
  if (!proj) {
    return { released: false, status, weapon: bombWpn.id, speed: fighter.speed, note: 'no projectile created' };
  }

  const designation = { ...fighter.designatedGroundPos };
  const logs = [];
  let nextLog = 0;
  let steps = 0;
  while (proj.alive && steps < 60 * 600) {
    if (targetSpeed > 0 && target.health > 0) {
      target.position.x += Math.sin(targetHeading) * targetSpeed * DT;
      target.position.z += Math.cos(targetHeading) * targetSpeed * DT;
    }
    proj.update(DT, gs);
    if (log && (proj.lifetime >= nextLog - 1e-9 || !proj.alive)) {
      logs.push({
        t: +proj.lifetime.toFixed(1),
        pos: [proj.position.x, proj.position.y, proj.position.z],
        vel: [proj.velocity.x, proj.velocity.y, proj.velocity.z],
        des: [proj.targetPosition.x, proj.targetPosition.y, proj.targetPosition.z],
        tgt: [target.position.x, target.position.y, target.position.z],
        cmd: [proj.lastGuidanceCmd.x, proj.lastGuidanceCmd.y, proj.lastGuidanceCmd.z],
        auth: proj.lastGlideAuthority
      });
      nextLog += 0.1;
    }
    steps++;
  }

  const miss = Math.hypot(proj.position.x - target.position.x, proj.position.y - target.position.y, proj.position.z - target.position.z);
  return {
    released: true,
    status,
    weapon: bombWpn.id,
    acSpeed: fighter.speed,
    releasedAt: { x: proj.position.x, y: proj.position.y, z: proj.position.z },
    tof: proj.lifetime,
    miss,
    horizMiss: Math.hypot(proj.position.x - target.position.x, proj.position.z - target.position.z),
    impactUnitId: proj.impactUnitId,
    hasImpacted: proj.hasImpacted,
    lossOfLock: proj.lossOfLock,
    guidanceEnd: proj.guidance,
    targetHealth: target.health,
    designation,
    logs
  };
}

const scenarios = [
  // Real in-game FLIR geometry (fighter cruise speed in sim units, target under the pod)
  { name: 'R1 FLIR 4300m alt, target 250m abeam', alt: 4300, dist: 250, aspectDeg: 90, speed: 45 },
  { name: 'R2 FLIR 4300m alt, target 500m ahead', alt: 4300, dist: 500, speed: 45 },
  { name: 'R3 FLIR 4300m alt, target 1500m ahead', alt: 4300, dist: 1500, speed: 45 },
  { name: 'R4 FLIR 430m alt, target 300m abeam', alt: 430, dist: 300, aspectDeg: 90, speed: 45 },
  { name: 'R5 FLIR 430m alt, target 800m ahead', alt: 430, dist: 800, speed: 45 },
  { name: 'R6 FLIR 3000m alt, target 600m ahead', alt: 3000, dist: 600, speed: 45 },
  { name: 'S1  level, target dead ahead 2000m', alt: 1500, dist: 2000, aspectDeg: 0 },
  { name: 'S2  level, target 20 deg off nose', alt: 1500, dist: 2000, aspectDeg: 20 },
  { name: 'S3  level, target 40 deg off nose', alt: 1500, dist: 2000, aspectDeg: 40 },
  { name: 'S4  level, target 60 deg off nose', alt: 1500, dist: 2000, aspectDeg: 60 },
  { name: 'S5  level, target 90 deg abeam 1000m', alt: 1500, dist: 1000, aspectDeg: 90 },
  { name: 'S6  level, target 120 deg (behind-side)', alt: 1500, dist: 1000, aspectDeg: 120 },
  { name: 'S7  level, target 150 deg (almost behind)', alt: 1500, dist: 1000, aspectDeg: 150 },
  { name: 'S8  climb 15 deg, target ahead', alt: 1500, dist: 2000, pitch: 0.26 },
  { name: 'S9  dive 15 deg, target ahead', alt: 1500, dist: 2000, pitch: -0.26 },
  { name: 'S10 high alt 3000m, target 1200m ahead', alt: 3000, dist: 1200 },
  { name: 'S11 low alt 300m, target 900m ahead', alt: 300, dist: 900 },
  { name: 'S12 moving target 12 m/s crossing', alt: 1500, dist: 2000, targetSpeed: 12 },
  { name: 'S13 moving + wind 15 m/s', alt: 1500, dist: 2000, targetSpeed: 12, wind: { x: 15, z: -6 } },
  { name: 'S14 slow 45 m/s approach', alt: 1500, dist: 1600, speed: 45 },
  { name: 'S15 fast 120 m/s approach', alt: 1500, dist: 3000, speed: 120 }
];

console.log('==============================================================');
console.log('  GBU REAL-PATH PROBE (real Unit -> _updateFighterGuns)       ');
console.log('==============================================================\n');

const results = [];
for (const s of scenarios) {
  const r = runDrop(s);
  results.push({ s, r });
  if (!r.released) {
    console.log(`${s.name}\n   NOT RELEASED: ${r.status.status} / ${r.status.message}  (weapon=${r.weapon}, acSpeed=${r.acSpeed})`);
    continue;
  }
  console.log(
    `${s.name}\n   status=${r.status.status} weapon=${r.weapon} acSpeed=${r.acSpeed.toFixed(1)} ToF=${r.tof.toFixed(1)}s ` +
    `miss=${r.miss.toFixed(2)}m (horiz ${r.horizMiss.toFixed(2)}m) directHit=${r.impactUnitId || 'none'} ` +
    `lossOfLock=${r.lossOfLock} guidance=${r.guidanceEnd} tgtHP=${r.targetHealth}`
  );
}

// Detailed 0.1 s trace for the worst case (the "bomb never arrives" reproduction)
const worst = results.filter(x => x.r.released).sort((a, b) => b.r.miss - a.r.miss)[0];
if (worst) {
  console.log('\n--- WORST CASE 0.1s TRACE: ' + worst.s.name + ' ---');
  const logged = runDrop({ ...worst.s, log: true });
  for (const l of logged.logs) {
    console.log(
      `  t=${l.t.toFixed(1).padStart(5)}s pos=(${l.pos.map(v => v.toFixed(1)).join(',')}) ` +
      `vel=(${l.vel.map(v => v.toFixed(1)).join(',')}) des=(${l.des.map(v => v.toFixed(1)).join(',')}) ` +
      `tgt=(${l.tgt.map(v => v.toFixed(1)).join(',')}) cmd=(${l.cmd.map(v => v.toFixed(1)).join(',')}) auth=${l.auth.toFixed(2)}`
    );
  }
  console.log(`  RESULT: miss=${logged.miss.toFixed(2)}m directHit=${logged.impactUnitId || 'none'} lossOfLock=${logged.lossOfLock}`);
}

const bad = results.filter(x => x.r.released && (x.r.miss > 3 || x.r.impactUnitId !== 'probe_target'));
console.log(`\nSUMMARY: ${results.length} scenarios, ${bad.length} failing`);
for (const b of bad) console.log(`  FAIL ${b.s.name}: miss=${b.r.miss.toFixed(2)}m directHit=${b.r.impactUnitId || 'none'}`);
process.exit(0);
