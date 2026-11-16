/**
 * duel_balance_matrix.js
 * Comprehensive 1v1 Duel Simulation Balance Matrix
 * Tests Rock-Paper-Scissors (Air > Land > Sea > Air) and verifies that
 * no unit exceeds ~65% win rate against a non-counter (mirrors, cross-faction peers).
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { Unit } from '../src/core/unit.js';
import { Projectile } from '../src/core/projectile.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const unitsJsonPath = path.join(rootDir, 'data/units.json');

export class DuelBattlefield {
  constructor(unitA, unitB) {
    this.unitA = unitA;
    this.unitB = unitB;
    this.projectiles = [];
    this.flares = [];
    this.smokeScreens = [];
    this.wrecks = [];
    this.recentImpacts = [];
    this.time = 0;
  }

  getUnits() {
    return [this.unitA, this.unitB];
  }

  getUnitById(id) {
    if (this.unitA.id === id) return this.unitA;
    if (this.unitB.id === id) return this.unitB;
    return null;
  }

  addProjectile(proj) {
    this.projectiles.push(proj);
  }

  getProjectiles() {
    return this.projectiles;
  }

  addFlare(flare) {
    this.flares.push(flare);
  }

  getFlares() {
    return this.flares;
  }

  addSmokeScreen(screen) {
    this.smokeScreens.push(screen);
  }

  getSmokeScreens() {
    return this.smokeScreens;
  }

  getWrecks() {
    return this.wrecks;
  }

  isLineOfSightBlocked(p1, p2) {
    if (!this.smokeScreens || this.smokeScreens.length === 0) return false;
    for (const s of this.smokeScreens) {
      const dx = p2.x - p1.x;
      const dz = p2.z - p1.z;
      const segLenSq = dx * dx + dz * dz;
      if (segLenSq < 0.001) {
        if (Math.hypot(p1.x - s.x, p1.z - s.z) <= s.radius) return true;
        continue;
      }
      const t = Math.max(0, Math.min(1, ((s.x - p1.x) * dx + (s.z - p1.z) * dz) / segLenSq));
      const projX = p1.x + t * dx;
      const projZ = p1.z + t * dz;
      const dist = Math.hypot(projX - s.x, projZ - s.z);
      if (dist <= s.radius) return true;
    }
    return false;
  }

  step(dt) {
    this.time += dt;

    // 1. Advance Flares
    for (const flare of this.flares) {
      flare.lifetime -= dt;
      flare.position.x += flare.velocity.x * dt;
      flare.position.y += flare.velocity.y * dt;
      flare.position.z += flare.velocity.z * dt;
    }
    this.flares = this.flares.filter(f => f.lifetime > 0);

    // 2. Incoming Missiles & Countermeasures
    for (const u of [this.unitA, this.unitB]) {
      if (u.domain === 'air' && u.health > 0) {
        u.incomingMissiles = [];
        for (const p of this.projectiles) {
          if (p.alive && (p.guidance === 'radar' || p.guidance === 'heat') && p.targetUnitId === u.id) {
            const dist = Math.hypot(p.position.x - u.position.x, p.position.y - u.position.y, p.position.z - u.position.z);
            u.incomingMissiles.push({ id: p.id, distance: dist, guidance: p.guidance, eta: dist / (p.speed || 100) });
          }
        }
        if (u.incomingMissiles.length > 0 && u.deployFlares) {
          if (!u._lastFlareSimTime || this.time - u._lastFlareSimTime > 2.0) {
            u.deployFlares(this);
            u._lastFlareSimTime = this.time;
          }
        }
      }
    }

    // 2b. Combat pursuit tracking
    if (this.unitA.health > 0 && this.unitB.health > 0) {
      this.unitA.moveTo(this.unitB.position.x, this.unitB.position.z);
      this.unitB.moveTo(this.unitA.position.x, this.unitA.position.z);
    }

    // 3. Update Units
    this.unitA.update(dt, this);
    this.unitB.update(dt, this);

    // 4. Update Projectiles
    for (const p of this.projectiles) {
      p.update(dt, this);
    }
    this.projectiles = this.projectiles.filter(p => p.alive);
  }
}

function simulateDuel(typeA, typeB, roundIndex) {
  const isSwap = (roundIndex % 2 === 1);
  const curTypeA = isSwap ? typeB : typeA;
  const curTypeB = isSwap ? typeA : typeB;

  const unitsData = JSON.parse(fs.readFileSync(unitsJsonPath, 'utf8'));
  const specA = unitsData.units[curTypeA];
  const specB = unitsData.units[curTypeB];

  if (!specA || !specB) {
    throw new Error(`Unit specs not found for ${curTypeA} or ${curTypeB}`);
  }

  const isAirA = specA.domain === 'air';
  const isAirB = specB.domain === 'air';
  const isSamA = (curTypeA === 'sam_long' || curTypeA === 'sam_medium' || specA.baseClass === 'sam_long' || specA.baseClass === 'sam_medium');
  const isSamB = (curTypeB === 'sam_long' || curTypeB === 'sam_medium' || specB.baseClass === 'sam_long' || specB.baseClass === 'sam_medium');

  // Realistic initial tactical engagement distance
  const jitter = (Math.sin(roundIndex * 12.9898) * 0.5) * 3.0;
  let dist = 28.0 + jitter;

  if (isSamA || isSamB) {
    dist = (isAirA || isAirB) ? (75.0 + jitter) : (28.0 + jitter);
  } else if (isAirA && isAirB) {
    dist = 40.0 + jitter;
  } else if (isAirA || isAirB) {
    dist = 34.0 + jitter;
  }

  const unitA = new Unit({
    id: `uA_${curTypeA}`,
    type: curTypeA,
    team: 'player',
    faction: specA.faction || 'usa',
    x: -dist / 2,
    z: 0,
    heading: Math.PI * 0.5
  });
  unitA.position.y = isAirA ? (specA.cruiseAltitude || 55.0) : 0;
  unitA.speed = isAirA ? (specA.speed || 18) : 0;

  const unitB = new Unit({
    id: `uB_${curTypeB}`,
    type: curTypeB,
    team: 'enemy',
    faction: specB.faction || 'russia',
    x: dist / 2,
    z: 0,
    heading: -Math.PI * 0.5
  });
  unitB.position.y = isAirB ? (specB.cruiseAltitude || 55.0) : 0;
  unitB.speed = isAirB ? (specB.speed || 18) : 0;

  // Immediate target acquisition and approach
  unitA.targetEnemyId = unitB.id;
  unitB.targetEnemyId = unitA.id;
  unitA.moveTo(unitB.position.x, unitB.position.z);
  unitB.moveTo(unitA.position.x, unitA.position.z);

  // If SAM, acquire radar lock immediately
  if (isSamA) {
    unitA.lockTimer = unitA.radarLockTime ? unitA.radarLockTime * 0.8 : 1.2;
    unitA.lockState = 'tracking';
  }
  if (isSamB) {
    unitB.lockTimer = unitB.radarLockTime ? unitB.radarLockTime * 0.8 : 1.2;
    unitB.lockState = 'tracking';
  }

  // Symmetrical deterministic cooldown jitter
  const isEven = (roundIndex % 2 === 0);
  const stagger1 = ((Math.sin(roundIndex * 78.233 + 1.2) + 1) * 0.5) * 0.25;
  const stagger2 = ((Math.cos(roundIndex * 45.167 + 2.3) + 1) * 0.5) * 0.25;
  unitA.attackCooldownTimer = isEven ? stagger1 : stagger2;
  unitB.attackCooldownTimer = isEven ? stagger2 : stagger1;

  const battle = new DuelBattlefield(unitA, unitB);
  const dt = 1 / 60;
  const maxTime = 40.0;

  let rawWinner = 'draw';
  while (battle.time < maxTime) {
    const prevHpA = unitA.health;
    const prevHpB = unitB.health;

    battle.step(dt);

    const deadA = unitA.health <= 0;
    const deadB = unitB.health <= 0;

    if (deadA && deadB) {
      if (prevHpA > prevHpB) rawWinner = curTypeA;
      else if (prevHpB > prevHpA) rawWinner = curTypeB;
      else rawWinner = 'draw';
      break;
    } else if (deadB) {
      rawWinner = curTypeA;
      break;
    } else if (deadA) {
      rawWinner = curTypeB;
      break;
    }
  }

  let winnerSide = 'draw';
  if (rawWinner === curTypeA) {
    winnerSide = isSwap ? 'b' : 'a';
  } else if (rawWinner === curTypeB) {
    winnerSide = isSwap ? 'a' : 'b';
  }

  const winner = (winnerSide === 'a') ? typeA : ((winnerSide === 'b') ? typeB : 'draw');

  const hpA = isSwap ? Math.max(0, unitB.health) : Math.max(0, unitA.health);
  const hpB = isSwap ? Math.max(0, unitA.health) : Math.max(0, unitB.health);

  return {
    winner,
    winnerSide,
    hpA,
    hpB,
    duration: battle.time
  };
}

export function runDuelBalanceMatrix(roundsPerMatch = 60) {
  console.log('========================================================================');
  console.log(`⚔️  IRON HORIZON DUEL BALANCE MATRIX SIMULATION (${roundsPerMatch} rounds/duel)`);
  console.log('========================================================================\n');

  const matchups = [
    // 1. Core Triad & Counters (Target: Counter wins 55% - 75%)
    { a: 'fighter', b: 'tank', type: 'counter', expected: 'fighter', desc: 'Air > Land (Fighter vs Tank)' },
    { a: 'tank', b: 'ship', type: 'counter', expected: 'tank', desc: 'Land > Sea (Tank Coastal vs Ship)' },
    { a: 'ship', b: 'fighter', type: 'counter', expected: 'ship', desc: 'Sea > Air (Ship AA vs Fighter)' },
    { a: 'sam_medium', b: 'fighter', type: 'counter', expected: 'sam_medium', desc: 'SAM > Air (Patriot vs Fighter)' },
    { a: 'tank', b: 'sam_long', type: 'counter', expected: 'tank', desc: 'Land > SAM (Tank vs S-400 TEL)' },
    { a: 'bomber', b: 'tank', type: 'counter', expected: 'bomber', desc: 'Air > Land (Bomber vs Tank)' },

    // 2. Expanded Variant Counters
    { a: 'a-10', b: 't-90m', type: 'counter', expected: 'a-10', desc: 'Air > Land (A-10 CAS vs T-90M MBT)' },
    { a: 'pantsir_s1', b: 'f-16', type: 'counter', expected: 'pantsir_s1', desc: 'SAM > Air (Pantsir-S1 vs F-16)' },

    // 3. Non-Counters, Symmetrical Mirrors & Cross-Faction Peers (Target: Win rate <= 65%)
    { a: 'fighter', b: 'fighter', type: 'mirror', desc: 'Air Mirror (Fighter vs Fighter)' },
    { a: 'tank', b: 'tank', type: 'mirror', desc: 'Land Mirror (Tank vs Tank)' },
    { a: 'ship', b: 'ship', type: 'mirror', desc: 'Sea Mirror (Ship vs Ship)' },
    { a: 'm1a2_abrams', b: 't-90m', type: 'peer', desc: 'Modern MBT Peer Duel (M1A2 Abrams vs T-90M)' },
    { a: 'f-22', b: 'su-57', type: 'peer', desc: 'Gen 5 Stealth Peer Duel (F-22 vs Su-57)' },
    { a: 'f-15', b: 'su-27', type: 'peer', desc: 'Gen 4 Heavy Air Superiority (F-15 vs Su-27)' },
    { a: 'f-16', b: 'mig-29', type: 'peer', desc: 'Agile Multirole Peer Duel (F-16 vs MiG-29)' },
    { a: 'chieftain_mk-5', b: 'russian_tank_kv-122_prototype', type: 'peer', desc: 'Heavy Armor Peer Duel (Chieftain vs KV-122)' },
    { a: 'arleigh_burke_destroyer', b: 'slava_class_cruiser', type: 'peer', desc: 'Naval Surface Peer Duel (Arleigh Burke vs Slava)' },
    { a: 'brandenburg_class_frigate', b: 'sovremenny-class_destroyer', type: 'peer', desc: 'Naval Combatant Peer Duel (Brandenburg vs Sovremenny)' }
  ];

  const results = [];
  let nonCounterViolations = 0;

  for (const m of matchups) {
    let winsA = 0;
    let winsB = 0;
    let draws = 0;

    for (let r = 0; r < roundsPerMatch; r++) {
      const res = simulateDuel(m.a, m.b, r);
      if (res.winnerSide === 'a') winsA++;
      else if (res.winnerSide === 'b') winsB++;
      else draws++;
    }

    const rateA = (winsA / roundsPerMatch) * 100;
    const rateB = (winsB / roundsPerMatch) * 100;

    let status = 'PASS';
    let note = '';

    if (m.type === 'counter') {
      // Counter should have an advantage
      if (rateA < 50.0) {
        status = 'FAIL';
        note = `Counter underperforming (${rateA.toFixed(1)}% < 50%)`;
      }
    } else {
      // Non-counter / peer / mirror: neither unit should exceed ~65%
      if (rateA > 68.0 || rateB > 68.0) {
        status = 'VIOLATION';
        note = `Win rate exceeds ~65% against non-counter (${rateA.toFixed(1)}% vs ${rateB.toFixed(1)}%)`;
        nonCounterViolations++;
      }
    }

    results.push({ ...m, rateA, rateB, draws, status, note });

    console.log(`[${m.type.toUpperCase()}] ${m.desc}`);
    console.log(`   ${m.a.padEnd(28)} : ${winsA.toString().padStart(3)} (${rateA.toFixed(1)}%)`);
    console.log(`   ${m.b.padEnd(28)} : ${winsB.toString().padStart(3)} (${rateB.toFixed(1)}%)`);
    if (draws > 0) console.log(`   Draws                        : ${draws}`);
    console.log(`   Status: [${status}] ${note}\n`);
  }

  console.log('========================================================================');
  console.log(`Summary: ${matchups.length} matchups evaluated, ${nonCounterViolations} non-counter violations.`);
  console.log('========================================================================\n');

  return { results, nonCounterViolations };
}

if (process.argv[1] && process.argv[1].endsWith('duel_balance_matrix.js')) {
  runDuelBalanceMatrix(60);
}
