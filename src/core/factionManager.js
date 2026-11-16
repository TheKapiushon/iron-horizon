/**
 * factionManager.js
 * Core Faction and Roster Management System.
 * Manages USA and Russia factions, doctrines, and dynamic roster selections.
 *
 * ARCHITECTURE RULE: Pure logic only. NEVER import Three.js or src/render here.
 */

import factionsData from '../../data/factions.json' assert { type: 'json' };
import unitsData from '../../data/units.json' assert { type: 'json' };
import modelsData from '../../data/models.json' assert { type: 'json' };

export class FactionManager {
  constructor(customFactions = null) {
    this.factions = (customFactions && customFactions.factions) || factionsData.factions || {};
    this.playerFactionId = 'usa';
    this.enemyFactionId = 'russia';
  }

  /**
   * Get all registered factions
   * @returns {Object} Map of factionId -> Faction Definition
   */
  getFactions() {
    return this.factions;
  }

  /**
   * Get a specific faction by ID
   * @param {string} factionId - 'usa' | 'russia'
   * @returns {Object|null}
   */
  getFaction(factionId) {
    return this.factions[factionId] || null;
  }

  /**
   * Set the active player faction
   * @param {string} factionId - 'usa' | 'russia'
   */
  setPlayerFaction(factionId) {
    if (!this.factions[factionId]) {
      console.warn(`[FactionManager] Unknown player faction "${factionId}", defaulting to "usa".`);
      this.playerFactionId = 'usa';
      return;
    }
    this.playerFactionId = factionId;
  }

  /**
   * Get current player faction ID
   * @returns {string}
   */
  getPlayerFaction() {
    return this.playerFactionId;
  }

  /**
   * Set the active enemy faction
   * @param {string} factionId - 'usa' | 'russia'
   */
  setEnemyFaction(factionId) {
    if (!this.factions[factionId]) {
      console.warn(`[FactionManager] Unknown enemy faction "${factionId}", defaulting to "russia".`);
      this.enemyFactionId = 'russia';
      return;
    }
    this.enemyFactionId = factionId;
  }

  /**
   * Get current enemy faction ID
   * @returns {string}
   */
  getEnemyFaction() {
    return this.enemyFactionId;
  }

  /**
   * Set both player and enemy factions in a single call
   * @param {string} playerFactionId
   * @param {string} enemyFactionId
   */
  setFactions(playerFactionId, enemyFactionId) {
    this.setPlayerFaction(playerFactionId);
    this.setEnemyFaction(enemyFactionId);
  }

  /**
   * Get available AI doctrines for a faction
   * @param {string} factionId
   * @returns {Array<string>}
   */
  getDoctrines(factionId) {
    const f = this.getFaction(factionId);
    return (f && f.doctrines) ? [...f.doctrines] : ['air_first'];
  }

  /**
   * Pick a random doctrine for a faction
   * @param {string} factionId
   * @param {Function} [prng] - optional PRNG function returning [0, 1)
   * @returns {string}
   */
  getRandomDoctrine(factionId, prng = Math.random) {
    const doctrines = this.getDoctrines(factionId);
    const idx = Math.floor(prng() * doctrines.length);
    return doctrines[idx] || 'air_first';
  }

  /**
   * Get all roster units for a faction, optionally filtered by category
   * @param {string} factionId
   * @param {string} [category] - 'fighter' | 'bomber' | 'sam' | 'tank' | 'ship'
   * @returns {Array<Object>}
   */
  getRoster(factionId, category = null) {
    const f = this.getFaction(factionId);
    if (!f || !f.roster) return [];
    if (category) {
      return f.roster[category] ? [...f.roster[category]] : [];
    }
    const all = [];
    for (const cat of Object.keys(f.roster)) {
      all.push(...f.roster[cat]);
    }
    return all;
  }

  /**
   * Find a specific unit in any faction's roster by unitId
   * @param {string} unitId
   * @returns {{ factionId: string, category: string, unit: Object }|null}
   */
  findRosterUnit(unitId) {
    for (const [fId, fDef] of Object.entries(this.factions)) {
      if (!fDef.roster) continue;
      for (const [cat, units] of Object.entries(fDef.roster)) {
        const found = units.find(u => u.unitId === unitId || u.modelId === unitId);
        if (found) {
          return { factionId: fId, category: cat, unit: found };
        }
      }
    }
    return null;
  }

  /**
   * Pick a randomized roster for a match tailored to a doctrine
   * @param {string} factionId
   * @param {string} [doctrineId]
   * @param {number} [count=3]
   * @param {Function} [prng]
   * @returns {Array<string>} List of unit IDs
   */
  pickRandomRoster(factionId, doctrineId = null, count = 3, prng = Math.random) {
    const f = this.getFaction(factionId);
    if (!f || !f.roster) return ['fighter', 'tank', 'ship'];

    const doctrine = doctrineId || f.defaultAiDoctrine || 'air_first';
    const fighters = f.roster.fighter || [];
    const bombers = f.roster.bomber || [];
    const sams = f.roster.sam || [];
    const tanks = f.roster.tank || [];
    const ships = f.roster.ship || [];

    const isUsa = (factionId === 'usa');

    const pickOne = (arr, fallback) => {
      if (arr && arr.length > 0) {
        const item = arr[Math.floor(prng() * arr.length)];
        return item.unitId;
      }
      return fallback;
    };

    const chosen = [];

    // Tailor composition strictly from this faction's roster according to doctrine
    switch (doctrine) {
      case 'bomber_strike':
        // 1 heavy bomber + 1 fighter escort + 1 ground/sea support
        chosen.push(pickOne(bombers, isUsa ? 'b-52' : 'tu-95'));
        chosen.push(pickOne(fighters, isUsa ? 'f-16' : 'su-35'));
        chosen.push(prng() > 0.5 ? pickOne(tanks, isUsa ? 'm1a2_abrams' : 't-90m') : pickOne(ships, isUsa ? 'arleigh_burke_destroyer' : 'admiral_gorshkov_frigate'));
        break;

      case 'sam_umbrella':
        // 1 SAM battery + 1 air superiority fighter + 1 heavy tank
        chosen.push(pickOne(sams, isUsa ? 'patriot' : 's-400'));
        chosen.push(pickOne(fighters, isUsa ? 'f-35' : 'su-35'));
        chosen.push(pickOne(tanks, isUsa ? 'm1a2_abrams' : 't-90m'));
        break;

      case 'naval_bombardment':
        // 2 combatant ships + 1 air/missile unit
        chosen.push(pickOne(ships, isUsa ? 'arleigh_burke_destroyer' : 'admiral_gorshkov_frigate'));
        chosen.push(pickOne(ships, isUsa ? 'brandenburg_class_frigate' : 'slava_class_cruiser'));
        chosen.push(prng() > 0.5 ? pickOne(fighters, isUsa ? 'f-35' : 'su-57') : pickOne(bombers, isUsa ? 'b2' : 'tu-160'));
        break;

      case 'air_first':
        // 2 advanced fighters + 1 ground/sea
        chosen.push(pickOne(fighters, isUsa ? 'f-22' : 'su-57'));
        chosen.push(pickOne(fighters, isUsa ? 'f-35' : 'su-35'));
        chosen.push(pickOne(tanks, isUsa ? 'm1a2_abrams' : 't-90m'));
        break;

      case 'aggressive_rush':
        // 2 heavy tanks + 1 attack fighter/bomber
        chosen.push(pickOne(tanks, isUsa ? 'm1a2_abrams' : 't-90m'));
        chosen.push(pickOne(tanks, isUsa ? 'm1128_stryker' : 't-14_armata'));
        chosen.push(pickOne(fighters, isUsa ? 'a-10' : 'mig-29'));
        break;

      case 'flanking':
      default:
        // Balanced triad: 1 air, 1 land, 1 sea
        chosen.push(pickOne(fighters, isUsa ? 'f-16' : 'mig-29'));
        chosen.push(pickOne(tanks, isUsa ? 'm1128_stryker' : 't-14_armata'));
        chosen.push(pickOne(ships, isUsa ? 'arleigh_burke_destroyer' : 'admiral_gorshkov_frigate'));
        break;
    }

    // Adjust length to match requested count
    while (chosen.length < count) {
      chosen.push(pickOne(fighters, isUsa ? 'f-16' : 'mig-29'));
    }
    return chosen.slice(0, count);
  }
}

// Global Singleton Instance
export const factionManager = new FactionManager();
