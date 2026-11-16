/**
 * Iron Horizon - AI Memory & Deterministic PRNG
 * Handles match seeding, history memory in localStorage, and variety weighting
 * for both Personalities and Game Plans.
 */

// Simple string hash to integer
export function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return hash >>> 0;
}

// Mulberry32 deterministic PRNG
export function createPRNG(seedInput) {
  let s = typeof seedInput === 'number'
    ? (seedInput >>> 0)
    : hashString(String(seedInput));

  if (s === 0) s = 1337;

  return function nextRandom() {
    s |= 0;
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STORAGE_KEY_PERSONALITY = 'iron_horizon_ai_personality_history';
const STORAGE_KEY_PLAN = 'iron_horizon_ai_plan_history';
let memoryStorageCache = [];
let planStorageCache = [];

export class AIMemory {
  constructor(customStorage = null) {
    this.storage = customStorage || (typeof window !== 'undefined' && window.localStorage ? window.localStorage : null);
  }

  getHistory(key = STORAGE_KEY_PERSONALITY, cache = memoryStorageCache) {
    if (this.storage) {
      try {
        const raw = this.storage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed.slice(0, 5);
        }
      } catch (e) {
        console.warn('Could not read from storage, using cache:', e);
      }
    }
    return [...cache].slice(0, 5);
  }

  getPersonalityHistory() {
    return this.getHistory(STORAGE_KEY_PERSONALITY, memoryStorageCache);
  }

  getPlanHistory() {
    return this.getHistory(STORAGE_KEY_PLAN, planStorageCache);
  }

  recordMatch(personalityId, planId = null) {
    const history = this.getPersonalityHistory();
    const updated = [personalityId, ...history.filter((_, i) => i < 4)];
    memoryStorageCache = updated;

    if (this.storage) {
      try {
        this.storage.setItem(STORAGE_KEY_PERSONALITY, JSON.stringify(updated));
      } catch (e) {}
    }

    if (planId) {
      const planHistory = this.getPlanHistory();
      const updatedPlans = [planId, ...planHistory.filter((_, i) => i < 4)];
      planStorageCache = updatedPlans;
      if (this.storage) {
        try {
          this.storage.setItem(STORAGE_KEY_PLAN, JSON.stringify(updatedPlans));
        } catch (e) {}
      }
    }

    return updated;
  }

  clearHistory() {
    memoryStorageCache = [];
    planStorageCache = [];
    if (this.storage) {
      try {
        this.storage.removeItem(STORAGE_KEY_PERSONALITY);
        this.storage.removeItem(STORAGE_KEY_PLAN);
      } catch (e) {}
    }
  }

  /**
   * Weighted random selection using history penalties
   */
  _pickWithHistory(itemMap, history, prng = Math.random) {
    const keys = Object.keys(itemMap);
    const recencyPenalties = [0.01, 0.15, 0.35, 0.60, 0.85];

    const weightedItems = keys.map(key => {
      let weight = 100;
      for (let i = 0; i < history.length; i++) {
        if (history[i] === key) {
          const penalty = recencyPenalties[i] !== undefined ? recencyPenalties[i] : 0.9;
          weight *= penalty;
        }
      }
      return { key, weight: Math.max(1, weight) };
    });

    const totalWeight = weightedItems.reduce((acc, item) => acc + item.weight, 0);
    let r = prng() * totalWeight;

    let selectedKey = weightedItems[0].key;
    for (const item of weightedItems) {
      if (r <= item.weight) {
        selectedKey = item.key;
        break;
      }
      r -= item.weight;
    }

    return itemMap[selectedKey];
  }

  /**
   * Pick personality with penalty weighting against recently used personalities.
   */
  pickPersonality(personalitiesMap, prng = Math.random) {
    const history = this.getPersonalityHistory();
    return this._pickWithHistory(personalitiesMap, history, prng);
  }

  /**
   * Pick match plan with penalty weighting against recently used game plans.
   */
  pickMatchPlan(plansMap, prng = Math.random) {
    const history = this.getPlanHistory();
    return this._pickWithHistory(plansMap, history, prng);
  }
}
