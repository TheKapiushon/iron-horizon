/**
 * Iron Horizon - Headless Balance Testing Tool (Stage 5E)
 * ARCHITECTURE RULE: Headless pure logic only. No Three.js or DOM dependencies.
 * Simulates unit matchups 100 times each and reports win rates.
 * Supports all data-driven weapons, hardpoints, and both SAM air-defense types.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Unit } from '../src/core/unit.js';
import { Projectile } from '../src/core/projectile.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const unitsJsonPath = path.resolve(__dirname, '../data/units.json');

export class HeadlessBattleField {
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
      flare.velocity.x *= (1 - 0.75 * dt);
      flare.velocity.y = flare.velocity.y * (1 - 0.75 * dt) - 9.8 * 0.45 * dt;
      flare.velocity.z *= (1 - 0.75 * dt);
    }
    this.flares = this.flares.filter(f => f.lifetime > 0);

    // 2. Incoming Missile Warning Radar Calculation
    for (const u of [this.unitA, this.unitB]) {
      if (u.domain === 'air' && u.health > 0) {
        u.incomingMissiles = [];
        for (const p of this.projectiles) {
          if (p.alive && (p.guidance === 'radar' || p.guidance === 'heat') && p.targetUnitId === u.id) {
            const dist = Math.hypot(p.position.x - u.position.x, p.position.y - u.position.y, p.position.z - u.position.z);
            u.incomingMissiles.push({
              id: p.id,
              distance: dist,
              guidance: p.guidance,
              eta: dist / (p.speed || 100)
            });
          }
        }

        // Automatic flare countermeasure defense reflex
        if (u.incomingMissiles.length > 0 && u.deployFlares) {
          if (!u._lastFlareSimTime || this.time - u._lastFlareSimTime > 2.0) {
            u.deployFlares(this);
            u._lastFlareSimTime = this.time;
          }
        }
      }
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

/**
 * Configure realistic engagement distance and spatial attitude for unit pairing
 */
function getMatchupInitialSetup(typeA, typeB, roundIndex) {
  const unitsData = JSON.parse(fs.readFileSync(unitsJsonPath, 'utf8'));
  const specA = unitsData.units[typeA];
  const specB = unitsData.units[typeB];

  const isAirA = specA.domain === 'air';
  const isAirB = specB.domain === 'air';
  const isSamA = (typeA === 'sam_long' || typeA === 'sam_medium');
  const isSamB = (typeB === 'sam_long' || typeB === 'sam_medium');

  const jitter = (Math.sin(roundIndex * 12.9898) * 0.5) * 6.0;
  let dist = 36.0 + jitter;

  if (isSamA || isSamB) {
    if (isAirA || isAirB) {
      // SAM vs Air: Long-range air defense intercept envelope (65m - 90m)
      dist = 75.0 + jitter;
    } else {
      // SAM vs Surface: Close-in ground attack on SAM battery (32m - 42m)
      dist = 36.0 + jitter;
    }
  } else if (isAirA || isAirB) {
    // Air vs Surface or Air vs Air: 45m - 60m
    dist = 50.0 + jitter;
  }

  return {
    dist,
    altA: isAirA ? 18.0 : 0,
    altB: isAirB ? 18.0 : 0,
    speedA: isAirA ? (specA.speed || 16) : 0,
    speedB: isAirB ? (specB.speed || 16) : 0
  };
}

/**
 * Simulates a single 1v1 duel between typeA and typeB
 */
function simulateDuel(typeA, typeB, roundIndex) {
  const setup = getMatchupInitialSetup(typeA, typeB, roundIndex);

  const unitA = new Unit({
    id: `sim_${typeA}_A`,
    type: typeA,
    team: 'player',
    x: -setup.dist / 2,
    z: 0,
    heading: Math.PI * 0.5
  });
  unitA.position.y = setup.altA;
  unitA.speed = setup.speedA;

  const unitB = new Unit({
    id: `sim_${typeB}_B`,
    type: typeB,
    team: 'enemy',
    x: setup.dist / 2,
    z: 0,
    heading: -Math.PI * 0.5
  });
  unitB.position.y = setup.altB;
  unitB.speed = setup.speedB;

  // Stagger cooldowns slightly to emulate combat reaction variance
  const staggerA = ((Math.sin(roundIndex * 78.233 + 1.2) + 1) * 0.5) * (unitA.attackCooldown || 1.0);
  const staggerB = ((Math.cos(roundIndex * 45.167 + 2.3) + 1) * 0.5) * (unitB.attackCooldown || 1.0);
  unitA.attackCooldownTimer = staggerA;
  unitB.attackCooldownTimer = staggerB;

  const battle = new HeadlessBattleField(unitA, unitB);
  const dt = 1 / 60;
  const maxSimulationTime = 40.0;

  let winner = 'draw';
  while (battle.time < maxSimulationTime) {
    const prevHpA = unitA.health;
    const prevHpB = unitB.health;
    battle.step(dt);

    const deadA = unitA.health <= 0;
    const deadB = unitB.health <= 0;

    if (deadA && deadB) {
      if (prevHpA > prevHpB) winner = typeA;
      else if (prevHpB > prevHpA) winner = typeB;
      else winner = 'draw';
      break;
    } else if (deadB) {
      winner = typeA;
      break;
    } else if (deadA) {
      winner = typeB;
      break;
    }
  }

  return {
    winner,
    remainingHpA: Math.max(0, unitA.health),
    remainingHpB: Math.max(0, unitB.health),
    maxHpA: unitA.maxHp,
    maxHpB: unitB.maxHp,
    duration: battle.time
  };
}

export function runFullBalanceSimulation(numRounds = 100) {
  const unitsData = JSON.parse(fs.readFileSync(unitsJsonPath, 'utf8'));
  Unit.setConfig(unitsData);

  const matchups = [
    // 1. Core Triad
    { category: 'Core Triad', attacker: 'fighter', defender: 'tank', expectedWinner: 'fighter', targetRange: '60% - 70%' },
    { category: 'Core Triad', attacker: 'tank', defender: 'ship', expectedWinner: 'tank', targetRange: '60% - 70%' },
    { category: 'Core Triad', attacker: 'ship', defender: 'fighter', expectedWinner: 'ship', targetRange: '60% - 70%' },

    // 2. Air Defense SAMs vs Aircraft
    { category: 'Air Defense vs Air', attacker: 'sam_long', defender: 'fighter', expectedWinner: 'sam_long', targetRange: '70% - 85%' },
    { category: 'Air Defense vs Air', attacker: 'sam_medium', defender: 'fighter', expectedWinner: 'sam_medium', targetRange: '65% - 80%' },

    // 3. Ground & Naval Assault vs Air Defense SAMs
    { category: 'Surface vs Air Defense', attacker: 'tank', defender: 'sam_long', expectedWinner: 'tank', targetRange: '90% - 100%' },
    { category: 'Surface vs Air Defense', attacker: 'tank', defender: 'sam_medium', expectedWinner: 'tank', targetRange: '90% - 100%' },
    { category: 'Surface vs Air Defense', attacker: 'ship', defender: 'sam_long', expectedWinner: 'ship', targetRange: '85% - 100%' },
    { category: 'Surface vs Air Defense', attacker: 'ship', defender: 'sam_medium', expectedWinner: 'ship', targetRange: '85% - 100%' },

    // 4. SAM Comparison
    { category: 'Air Defense Comparison', attacker: 'sam_medium', defender: 'sam_long', expectedWinner: 'draw', targetRange: 'Draw (Air-only doctrine)' }
  ];

  console.log('========================================================================================');
  console.log(`  IRON HORIZON HEADLESS BALANCE SIMULATOR - STAGE 5E (${numRounds} rounds per matchup)`);
  console.log('========================================================================================\n');

  const results = [];

  for (const match of matchups) {
    let winsA = 0;
    let winsB = 0;
    let draws = 0;
    let totalHpA = 0;
    let totalHpB = 0;
    let totalDuration = 0;

    for (let r = 0; r < numRounds; r++) {
      const outcome = simulateDuel(match.attacker, match.defender, r);
      if (outcome.winner === match.attacker) winsA++;
      else if (outcome.winner === match.defender) winsB++;
      else draws++;

      totalHpA += outcome.remainingHpA;
      totalHpB += outcome.remainingHpB;
      totalDuration += outcome.duration;
    }

    const winRateA = (winsA / numRounds) * 100;
    const winRateB = (winsB / numRounds) * 100;
    const drawRate = (draws / numRounds) * 100;
    const avgDuration = +(totalDuration / numRounds).toFixed(2);
    const avgRemHpA = +(totalHpA / numRounds).toFixed(1);
    const avgRemHpB = +(totalHpB / numRounds).toFixed(1);

    results.push({
      category: match.category,
      attacker: match.attacker,
      defender: match.defender,
      expectedWinner: match.expectedWinner,
      targetRange: match.targetRange,
      winRateAttacker: winRateA,
      winRateDefender: winRateB,
      drawRate,
      avgDuration,
      avgRemHpA,
      avgRemHpB
    });

    console.log(`[${match.category}] ${match.attacker.toUpperCase()} vs ${match.defender.toUpperCase()}`);
    console.log(`  Target Expectation : ${match.expectedWinner.toUpperCase()} Advantage (${match.targetRange})`);
    console.log(`  ${match.attacker.padEnd(12)} Wins: ${winsA.toString().padStart(3)} (${winRateA.toFixed(1)}%) | Avg HP: ${avgRemHpA}`);
    console.log(`  ${match.defender.padEnd(12)} Wins: ${winsB.toString().padStart(3)} (${winRateB.toFixed(1)}%) | Avg HP: ${avgRemHpB}`);
    if (draws > 0) {
      console.log(`  Draws        : ${draws.toString().padStart(3)} (${drawRate.toFixed(1)}%)`);
    }
    console.log(`  Avg Fight Duration : ${avgDuration}s\n`);
  }

  // --- BALANCE RECOMMENDATIONS ANALYSIS ---
  console.log('========================================================================================');
  console.log('  DATA-DRIVEN BALANCE ANALYSIS & RECOMMENDATIONS');
  console.log('  (Notice: Rules mandate NO auto-editing of data/units.json; review recommendations below)');
  console.log('========================================================================================');

  const recommendations = [];

  // 1. Core Triad check
  const fVsT = results.find(r => r.attacker === 'fighter' && r.defender === 'tank');
  const tVsS = results.find(r => r.attacker === 'tank' && r.defender === 'ship');
  const sVsF = results.find(r => r.attacker === 'ship' && r.defender === 'fighter');

  if (fVsT && (fVsT.winRateAttacker < 55 || fVsT.winRateAttacker > 75)) {
    recommendations.push({
      matchup: 'Fighter vs Tank',
      currentWinRate: `${fVsT.winRateAttacker.toFixed(1)}%`,
      target: '60% - 70%',
      recommendation: fVsT.winRateAttacker < 55
        ? 'Increase fighter rocket/bomb damage against land or adjust fighter damageMultiplier[tank] from 1.025 to 1.35.'
        : 'Slightly decrease fighter cannon/rocket damage against armored vehicles.'
    });
  }

  if (tVsS && (tVsS.winRateAttacker < 55 || tVsS.winRateAttacker > 75)) {
    recommendations.push({
      matchup: 'Tank vs Ship',
      currentWinRate: `${tVsS.winRateAttacker.toFixed(1)}%`,
      target: '60% - 70%',
      recommendation: tVsS.winRateAttacker > 75
        ? 'Reduce tank 75mm shell damage against naval armor or increase ship 128mm HE cannon splash damage.'
        : 'Increase tank damageMultiplier[sea] to enhance coastal defense effectiveness.'
    });
  }

  if (sVsF && (sVsF.winRateAttacker < 55 || sVsF.winRateAttacker > 75)) {
    recommendations.push({
      matchup: 'Ship vs Fighter',
      currentWinRate: `${sVsF.winRateAttacker.toFixed(1)}%`,
      target: '60% - 70%',
      recommendation: sVsF.winRateAttacker < 55
        ? 'Buff ship automated 40mm anti-air battery damage (currently 16) or increase fire rate cadence.'
        : 'Allow fighter flares to decoy ship radar and reduce 40mm flak range from 48m to 42m.'
    });
  }

  // 2. SAM Air Defense check
  const samLvsF = results.find(r => r.attacker === 'sam_long' && r.defender === 'fighter');
  const samMvsF = results.find(r => r.attacker === 'sam_medium' && r.defender === 'fighter');

  if (samLvsF) {
    recommendations.push({
      matchup: 'SAM Long (S-400) vs Fighter',
      currentWinRate: `${samLvsF.winRateAttacker.toFixed(1)}%`,
      target: '70% - 85%',
      recommendation: 'S-400 fulfills its strategic role with 160m detection range; maintain high missile damage (160) but long reload (6.0s) and large blind zone (25m) so fast jets can evade by closing in.'
    });
  }

  if (samMvsF) {
    recommendations.push({
      matchup: 'SAM Medium (Patriot) vs Fighter',
      currentWinRate: `${samMvsF.winRateAttacker.toFixed(1)}%`,
      target: '65% - 80%',
      recommendation: 'Patriot maintains tactical point-defense with 110m range, 1.8s lock time, and smaller 15m blind zone; rapid 3.5s reload offers sustained protection.'
    });
  }

  // 3. Surface vs Air Defense check
  const tVsSam = results.find(r => r.attacker === 'tank' && r.defender === 'sam_long');
  if (tVsSam && tVsSam.winRateAttacker >= 90) {
    recommendations.push({
      matchup: 'Tanks & Ships vs SAM Batteries',
      currentWinRate: `${tVsSam.winRateAttacker.toFixed(1)}%`,
      target: '90% - 100%',
      recommendation: 'Air defense units are intentionally defenseless against surface forces (air-only missile seekers); preserve this combined-arms dynamic to require tank/naval escorts.'
    });
  }

  recommendations.forEach((rec, idx) => {
    console.log(`\n${idx + 1}. [${rec.matchup}]`);
    console.log(`   Simulated Rate : ${rec.currentWinRate} (Target: ${rec.target})`);
    console.log(`   Recommendation : ${rec.recommendation}`);
  });

  console.log('\n========================================================================================');
  return { results, recommendations };
}

if (process.argv[1] && process.argv[1].endsWith('balanceSimulator.js')) {
  runFullBalanceSimulation(100);
}
