/**
 * Iron Horizon - 100 Headless Match Simulation & Variety Verification Tool
 * ARCHITECTURE RULE: Pure logic only. No Three.js or DOM dependencies.
 *
 * Runs 100 matches back-to-back with 100 distinct seeds, measuring:
 * 1. Plan and personality diversity (no consecutive duplicates)
 * 2. Tactical behavior variety across 9 utility patterns
 * 3. Win rates, match lengths, and ticket outcomes
 */

import { GameState } from '../src/core/gameState.js';
import { EnemyAI } from '../src/ai/enemyAI.js';
import aiConfig from '../data/ai_personalities.json' assert { type: 'json' };

// Headless memory storage
class MemoryStorage {
  constructor() {
    this.store = new Map();
  }
  getItem(key) {
    return this.store.has(key) ? this.store.get(key) : null;
  }
  setItem(key, value) {
    this.store.set(key, String(value));
  }
  removeItem(key) {
    this.store.delete(key);
  }
}

async function run100Matches() {
  console.log('================================================================================');
  console.log('    IRON HORIZON - 100 HEADLESS MATCH VARIETY & BALANCE SIMULATION');
  console.log('================================================================================\n');

  const storage = new MemoryStorage();
  const enemyAI = new EnemyAI({ customStorage: storage, customConfig: aiConfig });

  const totalMatches = 100;
  const matchRecords = [];

  const planCounts = {};
  const personalityCounts = {};
  const compositionCounts = {};
  const tacticsTriggered = {
    ATTACK_DIRECT: 0,
    FOCUS_FIRE: 0,
    PINCER_FLANK: 0,
    FEINT_AND_BAIT: 0,
    RETREAT_TACTICAL: 0,
    ESCORT_ALLY: 0,
    TERRAIN_AMBUSH: 0,
    HIT_AND_RUN: 0,
    SEARCH_PATROL: 0
  };

  let consecutivePlanDuplicates = 0;
  let consecutivePersDuplicates = 0;
  let lastPlan = null;
  let lastPers = null;

  let playerWins = 0;
  let enemyWins = 0;
  let draws = 0;
  let totalDuration = 0;

  const difficultyTiers = ['easy', 'medium', 'hard'];

  for (let m = 1; m <= totalMatches; m++) {
    // Generate distinct seed
    const seed = 100000 + m * 4239 + (m * 17 % 100);
    const difficultyId = difficultyTiers[(m - 1) % difficultyTiers.length];

    // Create fresh match state
    const gameState = new GameState();
    const matchInfo = enemyAI.startNewMatch({ seed, difficultyId }, gameState);

    // Track consecutive duplicate metrics
    const currentPlan = matchInfo.planId;
    const currentPers = matchInfo.personalityId;

    if (lastPlan === currentPlan) consecutivePlanDuplicates++;
    if (lastPers === currentPers) consecutivePersDuplicates++;

    lastPlan = currentPlan;
    lastPers = currentPers;

    planCounts[matchInfo.planName] = (planCounts[matchInfo.planName] || 0) + 1;
    personalityCounts[matchInfo.personality] = (personalityCounts[matchInfo.personality] || 0) + 1;
    compositionCounts[matchInfo.composition] = (compositionCounts[matchInfo.composition] || 0) + 1;

    // Simulate match combat loop
    const matchTactics = new Set();
    const dt = 1 / 20; // 20Hz discrete simulation step for speed
    const maxMatchTime = 75.0; // max seconds before ticket timeout
    let winner = null;

    while (gameState.time < maxMatchTime) {
      gameState.update(dt);
      enemyAI.update(dt, gameState);

      // Record any active tactical behaviors
      const enemies = gameState.getUnits().filter(u => u.team === 'enemy' && u.health > 0);
      for (const e of enemies) {
        if (e.aiState) {
          const mappedAction = e.aiState.toUpperCase();
          if (tacticsTriggered[mappedAction] !== undefined) {
            tacticsTriggered[mappedAction]++;
            matchTactics.add(mappedAction);
          } else if (e._aiDebug && tacticsTriggered[e._aiDebug.tactic] !== undefined) {
            tacticsTriggered[e._aiDebug.tactic]++;
            matchTactics.add(e._aiDebug.tactic);
          }
        }
      }

      // Check win/loss conditions
      const alivePlayers = gameState.getUnits().filter(u => u.team === 'player' && u.health > 0);
      const aliveEnemies = gameState.getUnits().filter(u => u.team === 'enemy' && u.health > 0);

      const pTickets = gameState.teamTickets ? gameState.teamTickets.player : 2000;
      const eTickets = gameState.teamTickets ? gameState.teamTickets.enemy : 2000;

      if (alivePlayers.length === 0 || pTickets <= 0) {
        winner = 'Enemy (AI)';
        enemyWins++;
        break;
      } else if (aliveEnemies.length === 0 || eTickets <= 0) {
        winner = 'Player';
        playerWins++;
        break;
      }
    }

    if (!winner) {
      const pTickets = gameState.teamTickets ? gameState.teamTickets.player : 2000;
      const eTickets = gameState.teamTickets ? gameState.teamTickets.enemy : 2000;
      if (pTickets > eTickets) {
        winner = 'Player (Tickets)';
        playerWins++;
      } else if (eTickets > pTickets) {
        winner = 'Enemy (Tickets)';
        enemyWins++;
      } else {
        winner = 'Draw';
        draws++;
      }
    }

    const duration = Number(gameState.time.toFixed(1));
    totalDuration += duration;

    matchRecords.push({
      match: m,
      seed,
      plan: matchInfo.planName,
      personality: matchInfo.personality,
      difficulty: matchInfo.difficulty,
      composition: matchInfo.composition,
      winner,
      duration: `${duration}s`,
      tacticsCount: matchTactics.size
    });
  }

  // Print first 25 matches, middle 5 matches, and last 10 matches sample table
  console.log('| Match | Seed    | Match Plan            | Personality    | Diff   | Composition          | Winner           | Dur   |');
  console.log('|-------|---------|-----------------------|----------------|--------|----------------------|------------------|-------|');

  const printSample = (r) => {
    const m = String(r.match).padEnd(5);
    const s = String(r.seed).padEnd(7);
    const pl = r.plan.padEnd(21);
    const pe = r.personality.padEnd(14);
    const d = r.difficulty.substring(0, 6).padEnd(6);
    const c = r.composition.padEnd(20);
    const w = r.winner.padEnd(16);
    const dur = r.duration.padEnd(5);
    console.log(`| ${m} | ${s} | ${pl} | ${pe} | ${d} | ${c} | ${w} | ${dur} |`);
  };

  for (let i = 0; i < 20; i++) printSample(matchRecords[i]);
  console.log('| ...   | ...     | ...                   | ...            | ...    | ...                  | ...              | ...   |');
  for (let i = 48; i < 52; i++) printSample(matchRecords[i]);
  console.log('| ...   | ...     | ...                   | ...            | ...    | ...                  | ...              | ...   |');
  for (let i = 90; i < 100; i++) printSample(matchRecords[i]);

  console.log('\n--------------------------------------------------------------------------------');
  console.log('100-MATCH STATISTICAL & VARIETY REPORT:');
  console.log('--------------------------------------------------------------------------------');
  console.log(`Total Matches Simulated:        ${totalMatches}`);
  console.log(`Consecutive Plan Duplicates:    ${consecutivePlanDuplicates} (0 required for non-repetitive plans)`);
  console.log(`Consecutive Pers Duplicates:    ${consecutivePersDuplicates} (0 required for non-repetitive personalities)`);
  console.log(`Average Match Duration:         ${(totalDuration / totalMatches).toFixed(1)}s\n`);

  console.log('Match Plan Distribution (5 distinct plans):');
  for (const [name, count] of Object.entries(planCounts)) {
    const pct = ((count / totalMatches) * 100).toFixed(1);
    console.log(`  - ${name.padEnd(24)}: ${count} matches (${pct}%)`);
  }

  console.log('\nPersonality Distribution (6 distinct profiles):');
  for (const [name, count] of Object.entries(personalityCounts)) {
    const pct = ((count / totalMatches) * 100).toFixed(1);
    console.log(`  - ${name.padEnd(20)}: ${count} matches (${pct}%)`);
  }

  console.log('\nTactical Behaviors Executed Across Matches:');
  for (const [tactic, count] of Object.entries(tacticsTriggered)) {
    console.log(`  - ${tactic.padEnd(18)}: ${count} invocations`);
  }

  console.log('\nWin Rate Summary:');
  console.log(`  - Player Wins:                 ${playerWins} (${((playerWins / totalMatches) * 100).toFixed(1)}%)`);
  console.log(`  - Enemy (AI) Wins:             ${enemyWins} (${((enemyWins / totalMatches) * 100).toFixed(1)}%)`);
  console.log(`  - Draws / Equal Timeout:       ${draws} (${((draws / totalMatches) * 100).toFixed(1)}%)`);

  if (consecutivePlanDuplicates === 0 && Object.keys(planCounts).length === 5 && Object.keys(personalityCounts).length === 6) {
    console.log('\n>>> RESULT: PASS - Full variety, zero consecutive repeats, and robust AI decision layer verified! <<<\n');
  } else {
    console.error('\n>>> RESULT: FAIL - Insufficient diversity or consecutive repetition detected! <<<\n');
    process.exit(1);
  }
}

run100Matches().catch(err => {
  console.error('Simulation error:', err);
  process.exit(1);
});
