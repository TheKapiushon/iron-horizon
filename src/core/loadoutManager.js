/**
 * Iron Horizon - Core Loadout Management & Validation API
 * ARCHITECTURE RULE: Pure logic only. NEVER import Three.js or src/render here.
 * Deterministic simulation at 60Hz.
 */

import unitsConfig from '../../data/units.json' assert { type: 'json' };
import weaponsConfig from '../../data/weapons.json' assert { type: 'json' };

export class LoadoutManager {
  /**
   * Retrieves all unit specifications
   */
  static getUnitsConfig() {
    return unitsConfig.units || {};
  }

  /**
   * Retrieves all weapon specifications
   */
  static getWeaponsConfig() {
    return weaponsConfig.weapons || {};
  }

  /**
   * Get loadout slots available for a unit type
   * @param {string} unitType 
   * @returns {Array<Object>}
   */
  static getUnitLoadoutSlots(unitType) {
    const unit = (unitsConfig.units || {})[unitType];
    if (!unit) return [];
    if (unit.loadoutSlots && unit.loadoutSlots.length > 0) {
      return JSON.parse(JSON.stringify(unit.loadoutSlots));
    }
    if (unit.baseClass && unit.baseClass !== unitType) {
      return this.getUnitLoadoutSlots(unit.baseClass);
    }
    return [];
  }

  /**
   * Get default loadout for a unit type
   * @param {string} unitType
   * @returns {Array<Object>}
   */
  static getDefaultLoadout(unitType) {
    const unit = (unitsConfig.units || {})[unitType];
    if (!unit) return [];
    if (unit.loadout && Array.isArray(unit.loadout) && unit.loadout.length > 0) {
      return JSON.parse(JSON.stringify(unit.loadout));
    }
    const slots = this.getUnitLoadoutSlots(unitType);
    if (slots && slots.length > 0) {
      return slots.map(s => ({
        slot: s.slot,
        weaponId: s.defaultWeaponId || (Array.isArray(s.allowedWeapons) && s.allowedWeapons[0]) || 'fighter_cannon_20mm',
        ammo: s.defaultAmmo || 100
      }));
    }
    if (unit.baseClass && unit.baseClass !== unitType) {
      return this.getDefaultLoadout(unit.baseClass);
    }
    return [];
  }

  /**
   * Calculate total payload weight for a loadout selection
   * @param {Array<Object>} loadoutList - Array of { slot, weaponId, ammo }
   * @returns {number} Weight in kg
   */
  static calculateLoadoutWeight(loadoutList) {
    if (!Array.isArray(loadoutList)) return 0;
    const allWeapons = weaponsConfig.weapons || {};
    let totalWeight = 0;

    for (const item of loadoutList) {
      if (!item || !item.weaponId) continue;
      const wpn = allWeapons[item.weaponId];
      if (!wpn) continue;

      const unitWeight = wpn.weight !== undefined ? wpn.weight : 50;
      const count = item.ammo !== undefined && item.ammo > 0 ? item.ammo : (wpn.magazineSize || 1);
      
      // For cannons/MGs with large ammo counts, weight represents weapon mount + ammo pack
      if (wpn.category === 'cannon' || wpn.category === 'MG' || wpn.category === 'CIWS') {
        const ammoWeight = (wpn.ammoWeight || 0.25) * count;
        totalWeight += unitWeight + ammoWeight;
      } else if (wpn.category === 'rocket') {
        const podCount = Math.max(1, Math.ceil(count / (wpn.magazineSize || 20)));
        const rocketAmmoWeight = (wpn.ammoWeight || 4.0) * count;
        totalWeight += (unitWeight * podCount) + rocketAmmoWeight;
      } else {
        totalWeight += unitWeight * count;
      }
    }

    return Math.round(totalWeight);
  }

  /**
   * Validate a chosen loadout for a unit
   * @param {string} unitType
   * @param {Array<Object>} loadoutSelection
   * @returns {{ valid: boolean, errors: string[], totalWeight: number, maxWeight: number }}
   */
  static validateLoadout(unitType, loadoutSelection) {
    const unit = (unitsConfig.units || {})[unitType];
    const errors = [];

    if (!unit) {
      return {
        valid: false,
        errors: [`Unknown unit type: "${unitType}"`],
        totalWeight: 0,
        maxWeight: 0
      };
    }

    const slots = unit.loadoutSlots || [];
    const maxPayload = unit.maxPayloadWeight !== undefined ? unit.maxPayloadWeight : 10000;
    const allWeapons = weaponsConfig.weapons || {};

    if (!Array.isArray(loadoutSelection) || loadoutSelection.length === 0) {
      errors.push('Loadout selection must be a non-empty array.');
      return { valid: false, errors, totalWeight: 0, maxWeight: maxPayload };
    }

    const assignedSlots = new Set();

    for (const item of loadoutSelection) {
      if (!item || item.slot === undefined) {
        errors.push('Each loadout item must specify a slot index.');
        continue;
      }

      if (assignedSlots.has(item.slot)) {
        errors.push(`Duplicate assignment for slot ${item.slot}.`);
      }
      assignedSlots.add(item.slot);

      const slotDef = slots.find(s => s.slot === item.slot);
      if (!slotDef) {
        errors.push(`Slot ${item.slot} is not defined for unit "${unitType}".`);
        continue;
      }

      if (!item.weaponId) {
        errors.push(`Slot ${item.slot} has no weaponId assigned.`);
        continue;
      }

      const wpn = allWeapons[item.weaponId];
      if (!wpn) {
        errors.push(`Weapon "${item.weaponId}" not found in weapons.json.`);
        continue;
      }

      // Check allowed weapons if explicitly specified
      if (Array.isArray(slotDef.allowedWeapons) && slotDef.allowedWeapons.length > 0) {
        if (!slotDef.allowedWeapons.includes(item.weaponId)) {
          const categoryAllowed = Array.isArray(slotDef.allowedCategories) && slotDef.allowedCategories.includes(wpn.category);
          if (!categoryAllowed) {
            errors.push(`Weapon "${item.weaponId}" is not allowed in slot ${item.slot}. Allowed: ${slotDef.allowedWeapons.join(', ')}`);
          }
        }
      }

      // Check allowed categories if specified
      if (Array.isArray(slotDef.allowedCategories) && slotDef.allowedCategories.length > 0) {
        if (!slotDef.allowedCategories.includes(wpn.category)) {
          errors.push(`Category "${wpn.category}" is not permitted in slot ${item.slot}. Allowed: ${slotDef.allowedCategories.join(', ')}`);
        }
      }

      // Check mountType compatibility if specified
      if (slotDef.mountType && wpn.mountType) {
        const slotMount = slotDef.mountType.toLowerCase();
        const wpnMount = wpn.mountType.toLowerCase();
        
        let compatible = (slotMount === wpnMount) || wpnMount.includes(slotMount) || slotMount.includes(wpnMount);
        if (!compatible) {
          if (slotMount === 'internal bay') {
            compatible = wpn.category === 'free-fall bomb' || wpn.category === 'guided bomb' || wpn.category === 'land-attack cruise missile';
          } else if (slotMount === 'vls') {
            compatible = wpn.category === 'VLS' || wpn.category === 'SAM' || wpn.category === 'land-attack cruise missile' || wpn.category === 'anti-ship missile';
          } else if (slotMount === 'external pylon') {
            compatible = wpnMount !== 'internal bay' || wpn.category === 'free-fall bomb' || wpn.category === 'guided bomb' || wpn.category === 'air-to-air missile' || wpn.category === 'anti-radiation missile' || wpn.category === 'anti-ship missile' || wpn.category === 'rocket' || wpn.category === 'air-to-ground missile';
          } else if (slotMount === 'turret' || slotMount === 'launcher tube') {
            compatible = wpn.category === 'cannon' || wpn.category === 'MG' || wpn.category === 'CIWS' || wpn.category === 'SAM' || wpn.category === 'anti-tank missile' || wpn.type === 'smoke';
          }
        }

        if (!compatible) {
          errors.push(`Mount type mismatch for slot ${item.slot}: requires "${slotDef.mountType}" but weapon is "${wpn.mountType}".`);
        }
      }
    }

    const totalWeight = this.calculateLoadoutWeight(loadoutSelection);
    if (totalWeight > maxPayload) {
      errors.push(`Total loadout weight (${totalWeight} kg) exceeds maximum payload limit (${maxPayload} kg).`);
    }

    return {
      valid: errors.length === 0,
      errors,
      totalWeight,
      maxWeight: maxPayload
    };
  }

  /**
   * Get all weapons eligible for a specific unit slot
   * @param {string} unitType
   * @param {number} slotNumber
   * @returns {Array<Object>}
   */
  static getAvailableWeaponsForSlot(unitType, slotNumber) {
    const unit = (unitsConfig.units || {})[unitType];
    if (!unit) return [];
    const slotDef = (unit.loadoutSlots || []).find(s => s.slot === slotNumber);
    if (!slotDef) return [];

    const allWeapons = weaponsConfig.weapons || {};
    const eligible = [];

    for (const [id, wpn] of Object.entries(allWeapons)) {
      if (slotDef.allowedWeapons && slotDef.allowedWeapons.length > 0) {
        if (slotDef.allowedWeapons.includes(id)) {
          eligible.push(wpn);
          continue;
        }
      }
      if (slotDef.allowedCategories && slotDef.allowedCategories.length > 0) {
        if (slotDef.allowedCategories.includes(wpn.category)) {
          if (!slotDef.mountType || slotDef.mountType === wpn.mountType) {
            eligible.push(wpn);
          }
        }
      }
    }

    return eligible;
  }

  /**
   * Get presets available for a unit type
   * @param {string} unitType
   * @returns {Object<string, Object>}
   */
  static getUnitPresets(unitType) {
    const unit = (unitsConfig.units || {})[unitType];
    if (!unit) return {};
    if (unit.presets && Object.keys(unit.presets).length > 0) {
      return JSON.parse(JSON.stringify(unit.presets));
    }
    if (unit.baseClass && unit.baseClass !== unitType) {
      return this.getUnitPresets(unit.baseClass);
    }
    return {};
  }

  /**
   * Get loadout array for a specific preset
   * @param {string} unitType
   * @param {string} presetKey
   * @returns {Array<Object>}
   */
  static getPresetLoadout(unitType, presetKey) {
    const presets = this.getUnitPresets(unitType);
    if (presets && presets[presetKey] && Array.isArray(presets[presetKey].loadout)) {
      return JSON.parse(JSON.stringify(presets[presetKey].loadout));
    }
    return this.getDefaultLoadout(unitType);
  }

  /**
   * Validate all presets defined on a unit
   * @param {string} unitType
   * @returns {{ allValid: boolean, results: Object<string, Object> }}
   */
  static validateAllPresets(unitType) {
    const presets = this.getUnitPresets(unitType);
    const results = {};
    let allValid = true;

    for (const [key, preset] of Object.entries(presets)) {
      const res = this.validateLoadout(unitType, preset.loadout);
      results[key] = res;
      if (!res.valid) allValid = false;
    }

    return { allValid, results };
  }
}
