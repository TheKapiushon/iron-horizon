/**
 * Iron Horizon - Core Weapon and Hardpoint System with Advanced Reload State Machine
 * ARCHITECTURE RULE: Pure logic only. NEVER import Three.js or src/render here.
 * Deterministic simulation at 60Hz.
 */

import weaponsConfig from '../../data/weapons.json' assert { type: 'json' };
import { normalizeAngle } from './unit.js';

export const RELOAD_STATE = {
  READY: 'READY',
  FIRING: 'FIRING',
  RELOADING: 'RELOADING',
  EMPTY: 'EMPTY',
  RESUPPLY: 'RESUPPLY'
};

export class WeaponInstance {
  /**
   * @param {Object} spec - Base weapon definition from weapons.json
   * @param {Object} loadoutEntry - Unit loadout entry from units.json
   */
  constructor(spec, loadoutEntry = {}) {
    if (!spec) {
      throw new Error('WeaponInstance requires a valid weapon spec');
    }

    this.spec = spec;
    this.id = spec.id;
    this.name = spec.name || spec.displayName || spec.id;
    this.displayName = spec.displayName || spec.name || spec.id;
    this.category = spec.category || 'cannon';
    this.type = spec.type || 'bullet'; // 'bullet' | 'shell' | 'missile' | 'rocket' | 'bomb'
    this.damage = spec.damage || 20;
    this.blastRadius = spec.blastRadius || 0;
    this.range = spec.range || 50;
    this.speed = spec.speed || 50;
    this.fireRate = spec.fireRate !== undefined ? spec.fireRate : (1.0 / (spec.reloadTime || 1.0));
    this.reloadTime = spec.reloadTime || 1.0;
    this.guidance = spec.guidance || 'dumb'; // 'dumb' | 'IR' | 'radar' | 'semi-active' | 'laser' | 'GPS' | 'FLIR-TV' | 'inertial+terminal'
    this.turnRate = spec.turnRate || 0;
    this.lockTime = spec.lockTime || 0;
    this.seekerCone = spec.seekerCone !== undefined ? spec.seekerCone : (spec.seekerFov || 0);
    this.seekerFov = this.seekerCone;
    this.fuseType = spec.fuseType || 'impact';
    this.mountType = spec.mountType || 'turret'; // 'external pylon' | 'internal bay' | 'VLS' | 'turret'
    this.weight = spec.weight || 50;
    this.allowSurfaceAttack = Boolean(spec.allowSurfaceAttack);
    this.targetDomains = Array.isArray(spec.targetDomains) ? [...spec.targetDomains] : ['air', 'land', 'sea'];
    this.warheadWeight = spec.warheadWeight !== undefined ? spec.warheadWeight : (this.blastRadius ? Math.pow(this.blastRadius / 3.6, 3) : 10);
    this.spread = spec.spread !== undefined ? spec.spread : 0;
    this.cep = spec.cep !== undefined ? spec.cep : 0;
    this.glideRatio = spec.glideRatio !== undefined ? spec.glideRatio : 0;
    // Ship-launched cruise missile launch profile (data/weapons.json -> launchProfile)
    this.launchProfile = spec.launchProfile ? { ...spec.launchProfile } : null;
    
    // Effects keys
    this.effects = spec.effects || {};
    this.vfxKey = spec.vfxKey || this.effects.vfx || 'vfx_tracer_yellow';
    this.sfxKey = spec.sfxKey || this.effects.sfx || 'sfx_cannon_fire';
    this.trailKey = this.effects.trail || '';
    this.impactVfx = this.effects.impactVfx || '';

    // Slot & Hardpoints
    this.slot = loadoutEntry.slot || 1;
    this.hardpointIds = loadoutEntry.hardpointIds ? [...loadoutEntry.hardpointIds] : [];
    this.launchPointIds = loadoutEntry.launchPointIds ? [...loadoutEntry.launchPointIds] : [];

    // Capacity & Ammo
    this.magazineSize = spec.magazineSize !== undefined ? spec.magazineSize : (spec.ammoCount !== undefined ? spec.ammoCount : 100);
    this.maxAmmo = this.magazineSize; // Backward compatibility
    
    // Reserve ammo
    if (loadoutEntry.reserveAmmo !== undefined) {
      this.reserveAmmo = loadoutEntry.reserveAmmo;
    } else if (spec.reserveAmmo !== undefined) {
      this.reserveAmmo = spec.reserveAmmo;
    } else {
      this.reserveAmmo = 0;
    }

    // Initial magazine ammo
    if (loadoutEntry.ammo !== undefined) {
      this.currentAmmo = Math.min(loadoutEntry.ammo, this.magazineSize);
    } else {
      this.currentAmmo = this.magazineSize;
    }

    // State machine & timers
    this.state = (this.currentAmmo > 0) ? RELOAD_STATE.READY : (this.reserveAmmo > 0 || this.reserveAmmo === -1 ? RELOAD_STATE.RELOADING : RELOAD_STATE.EMPTY);
    this.reloadTimer = (this.state === RELOAD_STATE.RELOADING) ? this.reloadTime : 0;
    this.cycleTimer = 0;
    this.resupplyTimer = 0;
    this.isInterrupted = false;

    // Guidance runtime state
    this.lockTimer = 0;
    this.lockedTargetId = null;
    this.isLocking = false;
    this.hasLock = false;
  }

  /**
   * Check if weapon is currently ready to discharge
   * @returns {boolean}
   */
  isReady() {
    return (
      (this.state === RELOAD_STATE.READY || this.state === RELOAD_STATE.FIRING) &&
      this.currentAmmo > 0 &&
      this.reloadTimer <= 0 &&
      this.cycleTimer <= 0
    );
  }

  /**
   * Alias for isReady()
   */
  canFire() {
    return this.isReady();
  }

  /**
   * Discharge weapon: consumes 1 round and updates state machine
   * @returns {boolean} True if successfully discharged
   */
  discharge() {
    if (!this.isReady()) {
      return false;
    }

    this.currentAmmo--;

    if (this.currentAmmo <= 0) {
      this.currentAmmo = 0;
      if (this.reserveAmmo > 0 || this.reserveAmmo === -1) {
        this.state = RELOAD_STATE.RELOADING;
        this.reloadTimer = this.reloadTime;
        this.cycleTimer = 0;
      } else {
        this.state = RELOAD_STATE.EMPTY;
        this.reloadTimer = 0;
        this.cycleTimer = 0;
      }
    } else {
      if (this.fireRate > 0) {
        this.cycleTimer = 1.0 / this.fireRate;
        this.state = RELOAD_STATE.FIRING;
      } else {
        this.state = RELOAD_STATE.READY;
      }
    }

    return true;
  }

  /**
   * Initiate manual reload (e.g. key R)
   * @returns {boolean} True if reload initiated
   */
  startReload() {
    if (this.state === RELOAD_STATE.RELOADING) {
      return false; // Already reloading
    }

    if (this.currentAmmo >= this.magazineSize) {
      return false; // Already full
    }

    if (this.reserveAmmo === 0) {
      if (this.currentAmmo <= 0) {
        this.state = RELOAD_STATE.EMPTY;
      }
      return false; // No reserves to reload
    }

    this.state = RELOAD_STATE.RELOADING;
    this.reloadTimer = this.reloadTime;
    this.cycleTimer = 0;
    this.isInterrupted = false;
    return true;
  }

  /**
   * Cancel/interrupt current reload (e.g. on weapon switch)
   * @returns {boolean}
   */
  cancelReload() {
    if (this.state === RELOAD_STATE.RELOADING) {
      this.state = (this.currentAmmo > 0) ? RELOAD_STATE.READY : RELOAD_STATE.EMPTY;
      this.reloadTimer = 0;
      this.isInterrupted = true;
      return true;
    }
    return false;
  }

  /**
   * Complete reload and replenish magazine from reserve pool
   */
  finishReload() {
    const needed = this.magazineSize - this.currentAmmo;
    if (needed > 0) {
      if (this.reserveAmmo === -1) {
        this.currentAmmo = this.magazineSize;
      } else {
        const transfer = Math.min(needed, Math.max(0, this.reserveAmmo));
        this.currentAmmo += transfer;
        this.reserveAmmo -= transfer;
      }
    }

    this.reloadTimer = 0;
    this.isInterrupted = false;
    this.state = (this.currentAmmo > 0) ? RELOAD_STATE.READY : RELOAD_STATE.EMPTY;
  }

  /**
   * Resupply tick at friendly base/zone
   * @param {boolean} instant - Instantly fill both magazine and maximum reserve
   */
  resupply(instant = false) {
    const baseReserve = (this.spec.reserveAmmo !== undefined) ? this.spec.reserveAmmo : (this.magazineSize * 2);
    if (instant) {
      this.currentAmmo = this.magazineSize;
      this.reserveAmmo = baseReserve;
      this.state = RELOAD_STATE.READY;
      this.reloadTimer = 0;
      this.cycleTimer = 0;
      return;
    }

    // Step-wise resupply
    if (this.currentAmmo < this.magazineSize) {
      this.currentAmmo = Math.min(this.magazineSize, this.currentAmmo + Math.max(1, Math.round(this.magazineSize * 0.25)));
    }
    if (this.reserveAmmo !== -1 && this.reserveAmmo < baseReserve) {
      this.reserveAmmo = Math.min(baseReserve, this.reserveAmmo + Math.max(1, Math.round(baseReserve * 0.25)));
    }

    if (this.currentAmmo >= this.magazineSize && (this.reserveAmmo === -1 || this.reserveAmmo >= baseReserve)) {
      this.state = RELOAD_STATE.READY;
    }
  }

  /**
   * Advance weapon timers and guidance tracking
   * @param {number} dt
   * @param {Object|null} targetUnit
   * @param {{ x: number, y: number, z: number }|null} shooterPos
   * @param {number} shooterHeading
   * @param {boolean} isInResupplyZone
   */
  update(dt, targetUnit = null, shooterPos = null, shooterHeading = 0, isInResupplyZone = false) {
    // 1. Resupply Zone handling
    if (isInResupplyZone) {
      const baseReserve = (this.spec.reserveAmmo !== undefined) ? this.spec.reserveAmmo : (this.magazineSize * 2);
      const needsAmmo = (this.currentAmmo < this.magazineSize) || (this.reserveAmmo !== -1 && this.reserveAmmo < baseReserve);
      if (needsAmmo) {
        if (this.state !== RELOAD_STATE.RESUPPLY && this.state !== RELOAD_STATE.FIRING) {
          this.state = RELOAD_STATE.RESUPPLY;
        }
        this.resupplyTimer += dt;
        if (this.resupplyTimer >= 1.2) {
          this.resupplyTimer = 0;
          this.resupply(false);
        }
      } else if (this.state === RELOAD_STATE.RESUPPLY) {
        this.state = RELOAD_STATE.READY;
        this.resupplyTimer = 0;
      }
    } else if (this.state === RELOAD_STATE.RESUPPLY) {
      this.state = (this.currentAmmo > 0) ? RELOAD_STATE.READY : RELOAD_STATE.EMPTY;
      this.resupplyTimer = 0;
    }

    // 2. Cycle timer (between rounds in firing state)
    if (this.cycleTimer > 0) {
      this.cycleTimer = Math.max(0, this.cycleTimer - dt);
      if (this.cycleTimer <= 0 && this.state === RELOAD_STATE.FIRING) {
        this.state = (this.currentAmmo > 0) ? RELOAD_STATE.READY : (this.reserveAmmo > 0 || this.reserveAmmo === -1 ? RELOAD_STATE.RELOADING : RELOAD_STATE.EMPTY);
        if (this.state === RELOAD_STATE.RELOADING) {
          this.reloadTimer = this.reloadTime;
        }
      }
    }

    // 3. Reload timer
    if (this.state === RELOAD_STATE.RELOADING) {
      this.reloadTimer = Math.max(0, this.reloadTimer - dt);
      if (this.reloadTimer <= 0) {
        this.finishReload();
      }
    } else if (this.state === RELOAD_STATE.EMPTY && this.currentAmmo === 0 && (this.reserveAmmo > 0 || this.reserveAmmo === -1)) {
      // Auto-reload on empty magazine when reserve ammunition is available
      this.startReload();
    }

    // 4. Guidance lock acquisition
    const isHoming = (this.guidance === 'IR' || this.guidance === 'heat' || this.guidance === 'radar' || this.guidance === 'semi-active' || this.guidance === 'laser' || this.guidance === 'GPS');
    if (isHoming) {
      if (targetUnit && targetUnit.health > 0 && shooterPos) {
        const dx = targetUnit.position.x - shooterPos.x;
        const dz = targetUnit.position.z - shooterPos.z;
        const dy = targetUnit.position.y - shooterPos.y;
        const dist = Math.hypot(dx, dy, dz);

        if (dist <= this.range) {
          const targetAngle = Math.atan2(dx, dz);
          const diff = Math.abs(normalizeAngle(targetAngle - shooterHeading));
          const maxFovRad = ((this.seekerCone || 45) * 0.5) * (Math.PI / 180);

          if (diff <= maxFovRad) {
            this.isLocking = true;
            this.lockTimer += dt;
            if (this.lockTimer >= (this.lockTime || 1.0)) {
              this.hasLock = true;
              this.lockedTargetId = targetUnit.id;
            }
            return;
          }
        }
      }

      // Lost lock / out of cone
      this.isLocking = false;
      this.hasLock = false;
      this.lockTimer = 0;
      this.lockedTargetId = null;
    }
  }

  /**
   * Can this weapon engage targets in the specified domain?
   * @param {string} domain - 'air' | 'land' | 'sea'
   * @returns {boolean}
   */
  canTargetDomain(domain) {
    if (this.allowSurfaceAttack && (domain === 'land' || domain === 'sea' || domain === 'structure')) {
      return true;
    }
    return this.targetDomains.includes(domain);
  }
}

/**
 * Creates weapon instances for a unit based on its unitSpec
 * @param {Object} unitSpec
 * @returns {WeaponInstance[]}
 */
export function createWeaponsForUnit(unitSpec) {
  const allWeapons = weaponsConfig.weapons || {};
  const loadout = unitSpec.loadout || [];
  const instances = [];

  for (const entry of loadout) {
    const spec = allWeapons[entry.weaponId];
    if (spec) {
      instances.push(new WeaponInstance(spec, entry));
    }
  }

  // Fallback if no loadout defined
  if (instances.length === 0) {
    const fallbackId = unitSpec.projectileType === 'shell' ? 'tank_cannon_75mm_ap' :
                       unitSpec.projectileType === 'missile' ? 'naval_battery_128mm_he' : 'fighter_cannon_20mm';
    const fallbackSpec = allWeapons[fallbackId] || {
      id: fallbackId,
      name: unitSpec.name || 'Main Armament',
      displayName: unitSpec.name || 'Main Armament',
      category: 'cannon',
      type: unitSpec.projectileType || 'bullet',
      damage: unitSpec.attackDamage || 25,
      blastRadius: 0,
      range: unitSpec.attackRange || 45,
      speed: unitSpec.projectileSpeed || 50,
      reloadTime: unitSpec.attackCooldown || 1.0,
      fireRate: 1.0 / (unitSpec.attackCooldown || 1.0),
      magazineSize: 100,
      reserveAmmo: 200,
      guidance: 'dumb',
      targetDomains: ['air', 'land', 'sea'],
      vfxKey: 'vfx_tracer_yellow',
      sfxKey: 'sfx_cannon_fire'
    };
    instances.push(new WeaponInstance(fallbackSpec, { slot: 1, ammo: 100, reserveAmmo: 200 }));
  }

  return instances;
}

export function getAllWeaponsConfig() {
  return weaponsConfig.weapons || {};
}
