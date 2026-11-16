/**
 * Iron Horizon - Utility Decision System (Stage 4+)
 * Replaces fixed branching with dynamic utility evaluations and situational weight profiles.
 * ARCHITECTURE RULE: Pure logic only. NEVER import Three.js or src/render here.
 */

import { getTerrainHeight } from '../core/terrain.js';

export const AI_ACTIONS = {
  ATTACK_DIRECT: 'ATTACK_DIRECT',
  FOCUS_FIRE: 'FOCUS_FIRE',
  PINCER_FLANK: 'PINCER_FLANK',
  FEINT_AND_BAIT: 'FEINT_AND_BAIT',
  RETREAT_TACTICAL: 'RETREAT_TACTICAL',
  ESCORT_ALLY: 'ESCORT_ALLY',
  TERRAIN_AMBUSH: 'TERRAIN_AMBUSH',
  HIT_AND_RUN: 'HIT_AND_RUN',
  SEARCH_PATROL: 'SEARCH_PATROL'
};

export class UtilitySystem {
  constructor() {
    this.actionKeys = Object.values(AI_ACTIONS);
  }

  /**
   * Compute dynamic situational weight modifiers based on tickets, losses, and match phase.
   */
  computeDynamicWeights(personality, matchPlan, gameState, matchTime = 0) {
    const weights = {};

    const planBiases = (matchPlan && matchPlan.utilityBiases) || {};
    const persBiases = (personality && personality.utilityBiases) || {};

    // 1. Baseline: Personality profile modulated by Game Plan
    for (const action of this.actionKeys) {
      const pB = persBiases[action] !== undefined ? persBiases[action] : 1.0;
      const mB = planBiases[action] !== undefined ? planBiases[action] : 1.0;
      weights[action] = pB * mB;
    }

    if (!gameState) return weights;

    // 2. Situational Ticket Ratio Adjustment
    const playerTickets = gameState.teamTickets ? gameState.teamTickets.player : 2000;
    const enemyTickets = gameState.teamTickets ? gameState.teamTickets.enemy : 2000;
    const ticketRatio = enemyTickets / Math.max(1, playerTickets);

    if (ticketRatio < 0.8) {
      // Losing tickets: become more aggressive and focused
      const urgency = Math.min(1.0, (0.8 - ticketRatio) * 2.0);
      weights.ATTACK_DIRECT *= (1.0 + urgency * 0.45);
      weights.FOCUS_FIRE *= (1.0 + urgency * 0.5);
      weights.RETREAT_TACTICAL *= Math.max(0.2, 1.0 - urgency * 0.4);
      weights.PINCER_FLANK *= (1.0 + urgency * 0.2);
    } else if (ticketRatio > 1.25) {
      // Winning tickets: protect lead, fight conservatively
      const caution = Math.min(1.0, (ticketRatio - 1.25) * 1.5);
      weights.RETREAT_TACTICAL *= (1.0 + caution * 0.45);
      weights.ESCORT_ALLY *= (1.0 + caution * 0.4);
      weights.FEINT_AND_BAIT *= (1.0 + caution * 0.35);
      weights.ATTACK_DIRECT *= Math.max(0.4, 1.0 - caution * 0.35);
    }

    // 3. Casualty Disadvantage Adjustment
    const enemyLosses = gameState.enemyLostCount || 0;
    const playerLosses = gameState.playerLostCount || 0;
    const lossDiff = enemyLosses - playerLosses;

    if (lossDiff > 0) {
      // Outnumbered / sustained losses: favor ambush, escort, and hit & run
      const disadvantage = Math.min(1.0, lossDiff * 0.3);
      weights.TERRAIN_AMBUSH *= (1.0 + disadvantage * 0.4);
      weights.ESCORT_ALLY *= (1.0 + disadvantage * 0.35);
      weights.HIT_AND_RUN *= (1.0 + disadvantage * 0.3);
      weights.ATTACK_DIRECT *= Math.max(0.5, 1.0 - disadvantage * 0.25);
    }

    return weights;
  }

  /**
   * Evaluate all candidate actions for a specific unit
   */
  evaluateUnit(unit, unitIndex, friendlyUnits, knownTargetsMap, dynamicWeights, difficulty, matchTime, homeBase, prng = Math.random) {
    const rawScores = {};
    const hpRatio = unit.health / unit.maxHp;
    const isWounded = hpRatio <= (unit.retreatThreshold || 0.3);
    const knownEntries = Array.from(knownTargetsMap.values());
    const visibleEntries = knownEntries.filter(e => e.memory.isVisible);

    // Distance metrics to nearest known target
    let nearestDist = Infinity;
    let nearestTarget = null;
    for (const e of knownEntries) {
      const d = Math.hypot(e.unit.position.x - unit.position.x, e.unit.position.z - unit.position.z);
      if (d < nearestDist) {
        nearestDist = d;
        nearestTarget = e.unit;
      }
    }

    // Nearest visible target
    let nearestVisibleTarget = null;
    let nearestVisibleDist = Infinity;
    for (const e of visibleEntries) {
      const d = Math.hypot(e.unit.position.x - unit.position.x, e.unit.position.z - unit.position.z);
      if (d < nearestVisibleDist) {
        nearestVisibleDist = d;
        nearestVisibleTarget = e.unit;
      }
    }

    // 1. ATTACK_DIRECT
    if (visibleEntries.length > 0 && !isWounded) {
      let score = 0.55;
      if (nearestVisibleDist <= (unit.attackRange || 45) * 1.2) score += 0.3;
      if (hpRatio > 0.65) score += 0.15;
      rawScores.ATTACK_DIRECT = Math.min(1.0, score);
    } else {
      rawScores.ATTACK_DIRECT = 0.15;
    }

    // 2. FOCUS_FIRE
    if (visibleEntries.length > 0) {
      // High utility if allies are nearby to coordinate with
      const nearbyAllies = friendlyUnits.filter(u => u.id !== unit.id && u.health > 0 && Math.hypot(u.position.x - unit.position.x, u.position.z - unit.position.z) < 65);
      let score = 0.4 + (nearbyAllies.length * 0.18);
      // Extra utility if target is weak or direct-controlled
      const weakest = this._findWeakestVisibleTarget(visibleEntries);
      if (weakest && (weakest.health / weakest.maxHp) < 0.4) score += 0.25;
      rawScores.FOCUS_FIRE = Math.min(1.0, score);
    } else {
      rawScores.FOCUS_FIRE = 0.1;
    }

    // 3. PINCER_FLANK
    if (visibleEntries.length > 0 && !isWounded) {
      // Good utility when advancing from mid-range
      let score = 0.45;
      if (nearestVisibleDist > 30 && nearestVisibleDist < 90) score += 0.35;
      if (unit.domain === 'air' || unit.type === 'tank') score += 0.15;
      rawScores.PINCER_FLANK = Math.min(1.0, score);
    } else {
      rawScores.PINCER_FLANK = 0.2;
    }

    // 4. FEINT_AND_BAIT
    if (visibleEntries.length > 0 && !isWounded) {
      let score = 0.35;
      // High utility if an ally is in defensive hold or ambush behind us
      const hasBackingAlly = friendlyUnits.some(u => u.id !== unit.id && u.health > 0 && u.position.x < unit.position.x);
      if (hasBackingAlly && nearestVisibleDist < 55) score += 0.35;
      if (unitIndex === 0) score += 0.15; // Lead scout bias
      rawScores.FEINT_AND_BAIT = Math.min(1.0, score);
    } else {
      rawScores.FEINT_AND_BAIT = 0.15;
    }

    // 5. RETREAT_TACTICAL
    if (isWounded && (difficulty.retreatEnabled !== false)) {
      let score = 0.75 + (1.0 - hpRatio) * 0.3;
      if (nearestDist < 40) score += 0.2; // Under direct pressure
      rawScores.RETREAT_TACTICAL = Math.min(1.0, score);
    } else {
      rawScores.RETREAT_TACTICAL = hpRatio < 0.45 ? 0.35 : 0.05;
    }

    // 6. ESCORT_ALLY
    const woundedAlly = friendlyUnits.find(u => u.id !== unit.id && u.health > 0 && (u.health / u.maxHp) < 0.45);
    const samAlly = friendlyUnits.find(u => u.id !== unit.id && u.health > 0 && u.isSam);
    if (!isWounded && (woundedAlly || samAlly)) {
      let score = 0.45;
      if (unit.type === 'tank' || unit.type === 'ship') score += 0.25; // Armored escorts
      if (woundedAlly) score += 0.2;
      rawScores.ESCORT_ALLY = Math.min(1.0, score);
    } else {
      rawScores.ESCORT_ALLY = 0.1;
    }

    // 7. TERRAIN_AMBUSH
    if (!isWounded && unit.domain !== 'air') {
      let score = 0.35;
      // Check if nearby terrain has elevation rise (ridge/hill)
      const currentH = getTerrainHeight(unit.position.x, unit.position.z);
      const ridgeH = getTerrainHeight(unit.position.x + 15, unit.position.z + 15);
      if (ridgeH > currentH + 2.0) score += 0.3; // Natural reverse slope
      if (nearestDist > 45 && nearestDist < 95) score += 0.25;
      rawScores.TERRAIN_AMBUSH = Math.min(1.0, score);
    } else {
      rawScores.TERRAIN_AMBUSH = 0.1;
    }

    // 8. HIT_AND_RUN
    if (unit.domain === 'air') {
      let score = 0.65;
      if (nearestVisibleDist < 45) score += 0.25;
      rawScores.HIT_AND_RUN = Math.min(1.0, score);
    } else if (unit.speed > 8.0 && !isWounded) {
      rawScores.HIT_AND_RUN = 0.35;
    } else {
      rawScores.HIT_AND_RUN = 0.05;
    }

    // 9. SEARCH_PATROL
    if (visibleEntries.length === 0 && knownEntries.length > 0) {
      // Enemies have slipped into fog of war: search last-known position!
      rawScores.SEARCH_PATROL = 0.85;
    } else if (visibleEntries.length === 0) {
      // Nothing seen anywhere: patrol map center
      rawScores.SEARCH_PATROL = 0.7;
    } else {
      rawScores.SEARCH_PATROL = 0.1;
    }

    // Multiply raw scores by dynamic weights
    const finalScores = [];
    for (const action of this.actionKeys) {
      const weight = dynamicWeights[action] !== undefined ? dynamicWeights[action] : 1.0;
      const score = (rawScores[action] || 0) * weight;
      finalScores.push({ action, score, rawScore: rawScores[action] || 0 });
    }

    // Sort descending by score
    finalScores.sort((a, b) => b.score - a.score);

    // Apply difficulty mistake simulation
    let chosenIndex = 0;
    const mistakeChance = difficulty.mistakeProbability || 0;
    if (mistakeChance > 0 && finalScores.length > 1 && prng() < mistakeChance) {
      // Suboptimal choice or hesitation
      chosenIndex = (prng() < 0.75) ? 1 : Math.min(2, finalScores.length - 1);
    }

    const chosenAction = finalScores[chosenIndex].action;

    return {
      bestAction: chosenAction,
      primaryTarget: nearestVisibleTarget || nearestTarget,
      topScores: finalScores.slice(0, 3).map(s => ({ action: s.action, score: Number(s.score.toFixed(2)) })),
      allScores: finalScores
    };
  }

  _findWeakestVisibleTarget(visibleEntries) {
    let weakest = null;
    let minHp = Infinity;
    for (const e of visibleEntries) {
      if (e.unit.health < minHp) {
        minHp = e.unit.health;
        weakest = e.unit;
      }
    }
    return weakest;
  }
}
