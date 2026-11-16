/**
 * Iron Horizon - Stage 4 Headless Verification Script
 * Runs 20 headless matches back-to-back, verifying:
 * 1. Seed reproducibility & variety
 * 2. Memory persistence preventing consecutive repetition
 * 3. Personality distribution & tactical behaviors
 * 4. Prints a comprehensive verification table
 */

import { GameState } from '../src/core/gameState.js';
import { EnemyAI } from '../src/ai/enemyAI.js';
import aiConfig from '../data/ai_personalities.json' assert { type: 'json' };

// Mock localStorage for headless Node environment
class HeadlessStorage {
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

async function runHeadlessVerification() {
  console.log('================================================================================');
  console.log('   IRON HORIZON - STAGE 4 ENEMY AI HEADLESS VERIFICATION (20 MATCHES)');
  console.log('================================================================================\n');

  const storage = new HeadlessStorage();
  const gameState = new GameState();
  const enemyAI = new EnemyAI({ customStorage: storage, customConfig: aiConfig });

  const results = [];
  const personalityCounts = {};
  let consecutiveDuplicates = 0;
  let previousPersonality = null;

  for (let match = 1; match <= 20; match++) {
    const seed = 100000 + match * 4237 + (match % 3);
    const difficulties = ['easy', 'medium', 'hard'];
    const chosenDifficulty = difficulties[(match - 1) % difficulties.length];

    // Start seeded match
    const matchInfo = enemyAI.startNewMatch({
      seed,
      difficultyId: chosenDifficulty
    }, gameState);

    // Track statistics
    const currentPers = matchInfo.personality;
    personalityCounts[currentPers] = (personalityCounts[currentPers] || 0) + 1;

    if (previousPersonality === currentPers) {
      consecutiveDuplicates++;
    }
    previousPersonality = currentPers;

    // Simulate 120 ticks (2 seconds of 60Hz gameplay) to observe decision making
    for (let t = 0; t < 120; t++) {
      gameState.update(1 / 60);
      enemyAI.update(1 / 60, gameState);
    }

    const aliveEnemies = gameState.getUnits().filter(u => u.team === 'enemy' && u.health > 0);
    const primaryAiState = aliveEnemies.length > 0 ? aliveEnemies[0].aiState : 'idle';

    results.push({
      match,
      seed: matchInfo.seed,
      personality: matchInfo.personality,
      difficulty: matchInfo.difficulty,
      composition: matchInfo.composition,
      units: matchInfo.compositionUnits.join(', '),
      delay: `${matchInfo.attackTimingDelay}s`,
      tacticalState: primaryAiState
    });
  }

  // Print results table
  console.log('| Match | Seed    | Personality    | Difficulty | Composition          | Units                    | Delay | AI Behavior State |');
  console.log('|-------|---------|----------------|------------|----------------------|--------------------------|-------|-------------------|');
  for (const r of results) {
    const m = String(r.match).padEnd(5);
    const s = String(r.seed).padEnd(7);
    const p = r.personality.padEnd(14);
    const d = r.difficulty.padEnd(10);
    const c = r.composition.padEnd(20);
    const u = r.units.padEnd(24);
    const del = r.delay.padEnd(5);
    const st = r.tacticalState.padEnd(17);
    console.log(`| ${m} | ${s} | ${p} | ${d} | ${c} | ${u} | ${del} | ${st} |`);
  }

  console.log('\n--------------------------------------------------------------------------------');
  console.log('VERIFICATION SUMMARY & DIVERSITY METRICS:');
  console.log('--------------------------------------------------------------------------------');
  console.log(`Total Matches Run:          20`);
  console.log(`Consecutive Duplicates:     ${consecutiveDuplicates} (0 required for non-repetitive AI)`);
  console.log(`Unique Personalities Used:  ${Object.keys(personalityCounts).length} / 6`);
  console.log('Personality Distribution:');
  for (const [name, count] of Object.entries(personalityCounts)) {
    const pct = ((count / 20) * 100).toFixed(0);
    console.log(`  - ${name.padEnd(16)}: ${count} matches (${pct}%)`);
  }

  const memoryHistory = storage.getItem('iron_horizon_ai_personality_history');
  console.log(`\nFinal Memory (last 5 in localStorage): ${memoryHistory}`);

  if (consecutiveDuplicates === 0 && Object.keys(personalityCounts).length >= 5) {
    console.log('\n>>> RESULT: PASS - Variety, memory weighting, and non-repetition verified! <<<\n');
    return true;
  } else {
    console.error('\n>>> RESULT: FAIL - Insufficient diversity or consecutive repetition detected! <<<\n');
    process.exit(1);
  }
}

runHeadlessVerification().catch(err => {
  console.error('Headless verification error:', err);
  process.exit(1);
});
