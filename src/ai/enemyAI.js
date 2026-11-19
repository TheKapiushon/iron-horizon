/**
 * Iron Horizon - Upgraded Enemy AI System
 * Offline, non-repetitive, utility-based tactical AI with:
 * - Match Plans & dynamic situational weight profiles
 * - Perception modeling (limited vision/radar, terrain occlusion, last-seen memory)
 * - Advanced tactics (feints, baiting, pincers, focus fire, escort, ambushes, hit-and-run, flares/SAMs/bombs)
 * - Scaled imperfection (reaction delay, aim spread, mistakes by difficulty)
 * - Comprehensive debug telemetry
 *
 * ARCHITECTURE RULE: Pure logic only. NEVER import Three.js or src/render here.
 */

import aiConfig from '../../data/ai_personalities.json' assert { type: 'json' };
import { AIMemory, createPRNG } from './aiMemory.js';
import { PerceptionManager } from './perception.js';
import { UtilitySystem, AI_ACTIONS } from './utilitySystem.js';
import { TacticalExecutor } from './tactics.js';

export class EnemyAI {
  constructor(options = {}) {
    this.memory = new AIMemory(options.customStorage || null);
    this.config = options.customConfig || aiConfig;

    this.homeBase = { x: -30, z: 15 };
    this.perception = new PerceptionManager(this.config.perception || {});
    this.friendlyPerception = new PerceptionManager(this.config.perception || {});
    this.utilitySystem = new UtilitySystem();
    this.tacticalExecutor = new TacticalExecutor(this.homeBase);

    // AI Runtime State
    this.seed = null;
    this.prng = null;
    this.matchPlan = null;
    this.personality = null;
    this.difficulty = null;
    this.composition = null;
    this.attackTimingDelay = 0;
    this.matchTime = 0;
    this.decisionTimer = 0;
    this.dynamicWeights = {};

    // Unit debug telemetry cache: unitId -> debugInfo
    this.unitDebugMap = new Map();

    this.startNewMatch(options);
  }

  /**
   * Start or reset a match with seeded parameters and anti-repetition memory
   */
  startNewMatch({ seed = null, difficultyId = 'medium', personalityId = null, matchPlanId = null, doctrineId = null, compositionId = null, randomizeRoster = true } = {}, gameState = null) {
    // 1. Determine deterministic seed
    this.seed = seed !== null ? seed : Math.floor(100000 + Math.random() * 900000);
    this.prng = createPRNG(this.seed);

    // 2. Select Difficulty
    const diffs = this.config.difficulties || {};
    this.difficulty = diffs[difficultyId] || diffs['medium'] || {
      reactionDelay: 0.45,
      aimSpread: 0.08,
      mistakeProbability: 0.08,
      visionRangeMultiplier: 1.0,
      memoryDuration: 18.0,
      coordinationFactor: 0.75,
      retreatEnabled: true
    };

    // 3. Select Match Plan / Doctrine (with anti-repetition memory)
    const plans = this.config.matchPlans || {};
    const requestedPlan = doctrineId || matchPlanId || (gameState && gameState.getAiDoctrine ? gameState.getAiDoctrine() : null);
    if (requestedPlan && plans[requestedPlan]) {
      this.matchPlan = plans[requestedPlan];
    } else {
      this.matchPlan = this.memory.pickMatchPlan(plans, this.prng);
    }

    // 4. Select Personality (with anti-repetition memory)
    const personalities = this.config.personalities || {};
    if (personalityId && personalities[personalityId]) {
      this.personality = personalities[personalityId];
    } else {
      this.personality = this.memory.pickPersonality(personalities, this.prng);
    }

    // Record both to persistent memory
    this.memory.recordMatch(this.personality ? this.personality.id : 'aggressive', this.matchPlan ? this.matchPlan.id : 'rush');

    // 5. Select Unit Composition
    const comps = this.config.compositions || [];
    if (compositionId) {
      this.composition = comps.find(c => c.id === compositionId) || comps[0];
    } else {
      const compIndex = Math.floor(this.prng() * comps.length);
      this.composition = comps[compIndex] || comps[0];
    }

    // 6. Select Attack Timing Delay
    const timing = (this.personality && this.personality.attackTiming) || { minDelay: 0, maxDelay: 1.5 };
    const openingDelay = (this.matchPlan && this.matchPlan.openingDelay) || 0.5;
    this.attackTimingDelay = openingDelay + this.prng() * (timing.maxDelay - timing.minDelay);

    // 7. Reset runtime state
    this.matchTime = 0;
    this.decisionTimer = 0;
    this.perception.reset();
    if (this.friendlyPerception) this.friendlyPerception.reset();
    this.unitDebugMap.clear();

    // 8. If gameState is provided, reinitialize unit composition with randomized doctrine & roster
    if (gameState && gameState.resetMatch && this.composition) {
      const shouldRandomize = randomizeRoster !== false;
      const docId = this.matchPlan ? this.matchPlan.id : (doctrineId || null);
      gameState.resetMatch(this.composition.units, ['fighter', 'tank', 'ship'], {
        randomizeRoster: shouldRandomize,
        doctrine: docId,
        playerFaction: gameState.playerFaction || 'usa',
        enemyFaction: gameState.enemyFaction || 'russia'
      });
      this.applyDifficultyModifiers(gameState);
    }

    return this.getMatchInfo();
  }

  applyDifficultyModifiers(gameState) {
    if (!gameState) return;
    const enemyUnits = gameState.getUnits().filter(u => u.team === 'enemy');
    for (const unit of enemyUnits) {
      unit.accuracyVarianceBonus = this.difficulty.aimSpread || 0;
      unit.retreatThreshold = this.personality ? this.personality.retreatThreshold : 0.25;
    }
  }

  getMatchInfo() {
    return {
      seed: this.seed,
      planName: this.matchPlan ? this.matchPlan.name : 'Standard Rush',
      planTag: this.matchPlan ? this.matchPlan.tag : 'Offensive',
      planId: this.matchPlan ? this.matchPlan.id : 'rush',
      personality: this.personality ? this.personality.name : 'Aggressive',
      personalityTag: this.personality ? this.personality.tag : 'Assault',
      personalityId: this.personality ? this.personality.id : 'aggressive',
      difficulty: this.difficulty ? (this.difficulty.name || 'Medium') : 'Medium',
      difficultyId: this.difficulty ? (this.difficulty.id || 'medium') : 'medium',
      composition: this.composition ? this.composition.name : 'Balanced Triad',
      compositionUnits: this.composition ? this.composition.units : ['fighter', 'tank', 'ship'],
      attackTimingDelay: Number(this.attackTimingDelay.toFixed(1)),
      matchTime: Number(this.matchTime.toFixed(1))
    };
  }

  /**
   * Fixed-timestep update loop called by the game engine at 60Hz
   */
  update(deltaTime, gameState) {
    if (!gameState || !this.personality || !this.matchPlan) return;

    this.matchTime += deltaTime;
    this.decisionTimer += deltaTime;

    const allUnits = gameState.getUnits();
    const enemies = allUnits.filter(u => u.team === 'enemy' && u.health > 0);
    const players = allUnits.filter(u => u.team === 'player' && u.health > 0);

    if (enemies.length === 0 || players.length === 0) return;

    // 1. Perception Update: limited vision/radar, terrain occlusion, last-seen confidence
    const visionMult = this.difficulty.visionRangeMultiplier || 1.0;
    const memDuration = this.difficulty.memoryDuration || 18.0;
    this.perception.update(this.matchTime, enemies, players, memDuration, visionMult);
    if (this.friendlyPerception) {
      this.friendlyPerception.update(this.matchTime, players, enemies, memDuration, visionMult);
    }

    // 2. Throttle tactical decisions based on difficulty reaction delay
    const reactionDelay = this.difficulty.reactionDelay !== undefined ? this.difficulty.reactionDelay : 0.45;
    if (this.decisionTimer < reactionDelay) {
      return;
    }
    this.decisionTimer = 0;

    // 3. Compute dynamic situational weights based on match tickets, losses, phase
    this.dynamicWeights = this.utilitySystem.computeDynamicWeights(
      this.personality,
      this.matchPlan,
      gameState,
      this.matchTime
    );

    // 4. Retrieve known target intelligence
    const knownTargetsMap = this.perception.getKnownTargets(players);
    const friendlyKnownTargets = this.friendlyPerception ? this.friendlyPerception.getKnownTargets(enemies) : new Map();
    const visibleKnownTargets = Array.from(knownTargetsMap.values()).filter(e => e.memory && e.memory.isVisible);

    // Opening phase: deploy/advance state according to doctrine before any verified contact (Strict 30s Grace Period)
    const openingPhaseDuration = Math.max(30.0, this.personality?.openingDeployTime || this.matchPlan?.openingDeployTime || 30.0);
    const isOpeningPhase = (this.matchTime < openingPhaseDuration);
    const canAttack = !isOpeningPhase && (this.matchTime >= (this.attackTimingDelay || 30.0));

    // 5. Evaluate and execute decisions for ENEMY AI units
    enemies.forEach((unit, index) => {
      if (unit.isHumanControlled && !unit.aiControlled) {
        return;
      }

      if (isOpeningPhase) {
        // Opening phase deploy/advance state: SAM umbrella, defensive lines, route advance, air CAP
        this.tacticalExecutor.execute(
          'OPENING_PHASE',
          unit,
          index,
          null,
          enemies,
          this.perception,
          gameState,
          this.difficulty,
          reactionDelay,
          this.matchTime
        );
        const debugInfo = {
          unitId: unit.id,
          unitType: unit.type,
          hpPct: Math.round((unit.health / unit.maxHp) * 100),
          plan: this.matchPlan.name,
          goal: `Opening Deploy (${unit.aiState})`,
          tactic: unit.aiState.toUpperCase(),
          topScores: [{ action: unit.aiState.toUpperCase(), score: 1.0 }],
          perceptionState: 'OPENING_DEPLOY'
        };
        unit._aiDebug = debugInfo;
        this.unitDebugMap.set(unit.id, debugInfo);
        return;
      }

      // If no visible targets are detected by sensors or line of sight, unit scouts / search patrols
      if (visibleKnownTargets.length === 0) {
        this.tacticalExecutor.execute(
          'SEARCH_PATROL',
          unit,
          index,
          null,
          enemies,
          this.perception,
          gameState,
          this.difficulty,
          reactionDelay,
          this.matchTime
        );
        const debugInfo = {
          unitId: unit.id,
          unitType: unit.type,
          hpPct: Math.round((unit.health / unit.maxHp) * 100),
          plan: this.matchPlan.name,
          goal: 'Search & Patrol',
          tactic: unit.aiState.toUpperCase(),
          topScores: [{ action: unit.aiState.toUpperCase(), score: 1.0 }],
          perceptionState: 'SEARCHING'
        };
        unit._aiDebug = debugInfo;
        this.unitDebugMap.set(unit.id, debugInfo);
        return;
      }

      // Evaluate candidate actions via utility system once contact is made
      const evalResult = this.utilitySystem.evaluateUnit(
        unit,
        index,
        enemies,
        knownTargetsMap,
        this.dynamicWeights,
        this.difficulty,
        this.matchTime,
        this.homeBase,
        this.prng
      );

      // Execute chosen action
      this.tacticalExecutor.execute(
        evalResult.bestAction,
        unit,
        index,
        evalResult.primaryTarget,
        enemies,
        this.perception,
        gameState,
        this.difficulty,
        reactionDelay,
        this.matchTime
      );

      // Cache debug telemetry for overlay
      const targetMemory = evalResult.primaryTarget ? this.perception.getKnowledge(evalResult.primaryTarget.id) : null;
      const perceptionState = targetMemory ? (targetMemory.isVisible ? 'VIS' : `MEM (${Math.round(targetMemory.confidence * 100)}%)`) : 'NO_CONTACT';

      const debugInfo = {
        unitId: unit.id,
        unitType: unit.type,
        hpPct: Math.round((unit.health / unit.maxHp) * 100),
        plan: this.matchPlan.name,
        goal: evalResult.primaryTarget ? `${evalResult.primaryTarget.type.toUpperCase()}` : 'Patrol / Search',
        tactic: evalResult.bestAction,
        topScores: evalResult.topScores,
        perceptionState
      };

      unit._aiDebug = debugInfo;
      this.unitDebugMap.set(unit.id, debugInfo);
    });

    // 6. Evaluate and execute decisions for FRIENDLY AI units (units not currently piloted by human player)
    const friendlyAiUnits = players.filter(u => !u.isDirectControlled && (!u.isHumanControlled || u.aiControlled));
    friendlyAiUnits.forEach((unit, index) => {
      let primaryTarget = null;
      let minTargetDist = Infinity;

      // Find closest known hostile or line of sight contact
      for (const enemy of enemies) {
        if (enemy.health <= 0) continue;
        const d = Math.hypot(enemy.position.x - unit.position.x, enemy.position.z - unit.position.z);
        const kMem = this.friendlyPerception ? this.friendlyPerception.getKnowledge(enemy.id) : null;
        const isKnown = kMem ? (kMem.isVisible || kMem.confidence > 0.35) : (d < unit.sensorRange);
        if (isKnown && d < minTargetDist) {
          minTargetDist = d;
          primaryTarget = enemy;
        }
      }

      if (primaryTarget && canAttack) {
        this.tacticalExecutor.execute(
          'ATTACK_DIRECT',
          unit,
          index,
          primaryTarget,
          players,
          this.friendlyPerception,
          gameState,
          this.difficulty,
          reactionDelay,
          this.matchTime
        );
      } else {
        this.tacticalExecutor.execute(
          'SEARCH_PATROL',
          unit,
          index,
          null,
          players,
          this.friendlyPerception,
          gameState,
          this.difficulty,
          reactionDelay,
          this.matchTime
        );
      }

      const debugInfo = {
        unitId: unit.id,
        unitType: unit.type,
        hpPct: Math.round((unit.health / unit.maxHp) * 100),
        plan: 'Friendly Escort / Support',
        goal: primaryTarget ? `${primaryTarget.type.toUpperCase()}` : 'Patrol / Scan',
        tactic: unit.aiState.toUpperCase(),
        topScores: [{ action: unit.aiState.toUpperCase(), score: 1.0 }],
        perceptionState: primaryTarget ? 'ENGAGING' : 'PATROL'
      };

      unit._aiDebug = debugInfo;
      this.unitDebugMap.set(unit.id, debugInfo);
    });
  }

  /**
   * Get formatted debug telemetry for HUD overlay
   */
  getDebugTelemetry() {
    return {
      matchPlan: this.matchPlan ? this.matchPlan.name : 'None',
      personality: this.personality ? this.personality.name : 'None',
      difficulty: this.difficulty ? (this.difficulty.name || 'Medium') : 'Medium',
      matchTime: Number(this.matchTime.toFixed(1)),
      dynamicWeights: { ...this.dynamicWeights },
      units: Array.from(this.unitDebugMap.values())
    };
  }
}
