/**
 * Iron Horizon - Core Vehicle Abilities & Cooldown System
 * ARCHITECTURE RULE: Pure logic only. NEVER import Three.js or src/render here.
 * Deterministic simulation at 60Hz.
 */

export const ABILITY_DEFINITIONS = {
  // Tank Abilities
  tank_smoke: {
    id: 'tank_smoke',
    name: 'Smoke Screen',
    nameFa: 'پرده دود استتار',
    key: 'KeyX',
    cooldown: 18.0,
    activeDuration: 15.0,
    maxCharges: 4,
    description: 'Deploys an aerosol smoke screen breaking visual and missile locks.',
    onTrigger: (unit, gameState) => {
      if (gameState && gameState.addSmokeScreen) {
        gameState.addSmokeScreen({
          x: unit.position.x,
          y: unit.position.y + 0.5,
          z: unit.position.z,
          radius: 14.0,
          duration: 15.0
        });
      }
      return { success: true, message: 'Smoke screen deployed' };
    }
  },
  tank_active_protection: {
    id: 'tank_active_protection',
    name: 'Active Protection (APS)',
    nameFa: 'سامانه دفاع فعال (تروفی)',
    key: 'KeyZ',
    cooldown: 15.0,
    activeDuration: 8.0,
    maxCharges: 3,
    description: 'Active radar intercepts incoming missiles and rockets within 10m.',
    onTrigger: (unit, gameState) => {
      unit.apsActive = true;
      return { success: true, message: 'APS point defense engaged' };
    },
    onTick: (unit, dt, gameState) => {
      if (!unit.apsActive) return;
      if (!gameState || !gameState.getProjectiles) return;
      
      const projs = gameState.getProjectiles();
      for (const p of projs) {
        if (p.alive && p.team !== unit.team && (p.projectileType === 'missile' || p.projectileType === 'rocket')) {
          const dx = p.position.x - unit.position.x;
          const dy = p.position.y - unit.position.y;
          const dz = p.position.z - unit.position.z;
          const dist = Math.hypot(dx, dy, dz);
          if (dist <= 10.0) {
            // Intercept incoming ordnance
            p.alive = false;
            p.hasImpacted = true;
            if (gameState.addRecentImpact) {
              gameState.addRecentImpact({
                x: p.position.x,
                y: p.position.y,
                z: p.position.z,
                surface: 'air',
                timestamp: Date.now(),
                hitDetails: { vfxKey: 'vfx_flak_burst', sfxKey: 'sfx_explosion_small' }
              });
            }
            break;
          }
        }
      }
    },
    onExpire: (unit) => {
      unit.apsActive = false;
    }
  },
  tank_thermal_zoom: {
    id: 'tank_thermal_zoom',
    name: 'Thermal / FLIR Sight',
    nameFa: 'دوربین حرارتی دید در شب',
    key: 'KeyT',
    cooldown: 1.0,
    activeDuration: 0, // Toggle
    maxCharges: -1,
    description: 'Toggles high-contrast thermal FLIR optics and enhanced zoom.',
    onTrigger: (unit) => {
      unit.thermalOpticsActive = !unit.thermalOpticsActive;
      return { success: true, active: unit.thermalOpticsActive, message: `Thermal mode: ${unit.thermalOpticsActive ? 'ON' : 'OFF'}` };
    }
  },

  // Fighter & Bomber Abilities
  fighter_flares_chaff: {
    id: 'fighter_flares_chaff',
    name: 'Flares & Chaff Decoy',
    nameFa: 'شراره و باریکه‌های چف',
    key: 'KeyX',
    cooldown: 4.0,
    activeDuration: 3.5,
    maxCharges: 16,
    description: 'Dispenses high-temperature pyrotechnic flares and radar-reflective chaff.',
    onTrigger: (unit, gameState) => {
      const hd = unit.heading || 0;
      const bVx = Math.sin(hd) * (unit.speed || 15);
      const bVz = Math.cos(hd) * (unit.speed || 15);

      for (let i = 0; i < 4; i++) {
        const angle = hd + Math.PI + (Math.random() - 0.5) * 1.2;
        const ejectSpeed = 12 + Math.random() * 8;
        const flareObj = {
          id: `flare_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          sourceUnitId: unit.id,
          team: unit.team,
          position: {
            x: unit.position.x + (Math.random() - 0.5) * 2,
            y: unit.position.y - 0.3,
            z: unit.position.z + (Math.random() - 0.5) * 2
          },
          velocity: {
            x: bVx * 0.4 + Math.sin(angle) * ejectSpeed,
            y: (Math.random() - 0.5) * 6 - 2,
            z: bVz * 0.4 + Math.cos(angle) * ejectSpeed
          },
          lifetime: 3.5 + Math.random() * 1.5,
          temperature: 2000,
          radarCrossSection: 15.0
        };
        if (gameState && gameState.addFlare) {
          gameState.addFlare(flareObj);
        }
      }
      return { success: true, message: 'Countermeasures dispensed' };
    }
  },
  fighter_afterburner: {
    id: 'fighter_afterburner',
    name: 'Afterburner Boost',
    nameFa: 'بوست پس‌سوز موتور',
    key: 'KeyZ',
    cooldown: 12.0,
    activeDuration: 5.0,
    maxCharges: -1,
    description: 'Injects additional fuel into jet exhaust for +40% surge in acceleration.',
    onTrigger: (unit) => {
      unit.afterburnerBoostActive = true;
      return { success: true, message: 'Afterburner boost engaged' };
    },
    onExpire: (unit) => {
      unit.afterburnerBoostActive = false;
    }
  },

  // SAM Abilities
  sam_radar_toggle: {
    id: 'sam_radar_toggle',
    name: 'Radar Transmitter ON/OFF',
    nameFa: 'خاموش/روشن رادار ردگیری',
    key: 'KeyZ',
    cooldown: 2.0,
    activeDuration: 0, // Toggle
    maxCharges: -1,
    description: 'Toggles active radar emissions. When OFF, emissions cease and radar drops target locks.',
    onTrigger: (unit) => {
      unit.radarSilentMode = !unit.radarSilentMode;
      if (unit.radarSilentMode) {
        unit.radarTargetId = null;
        unit.lockState = 'searching';
        unit.lockTimer = 0;
      }
      return { success: true, active: !unit.radarSilentMode, message: `Radar: ${unit.radarSilentMode ? 'SILENT (OFF)' : 'ACTIVE (ON)'}` };
    }
  },
  sam_relocate: {
    id: 'sam_relocate',
    name: 'Fast Relocation Mode',
    nameFa: 'جابجایی سریع موضع',
    key: 'KeyX',
    cooldown: 15.0,
    activeDuration: 8.0,
    maxCharges: -1,
    description: 'Stows missile canisters into convoy transit travel mode for +50% road mobility.',
    onTrigger: (unit) => {
      unit.relocateModeActive = true;
      unit.launcherElevation = 0;
      return { success: true, message: 'Relocation transit mode engaged' };
    },
    onExpire: (unit) => {
      unit.relocateModeActive = false;
    }
  },

  // Ship Abilities
  ship_decoys: {
    id: 'ship_decoys',
    name: 'SRBOC / Nulka Decoy Mortars',
    nameFa: 'پرتابگر چف و فریب‌دهنده دریایی',
    key: 'KeyX',
    cooldown: 20.0,
    activeDuration: 12.0,
    maxCharges: 4,
    description: 'Launches active RF/IR naval decoy seducing incoming anti-ship cruise missiles.',
    onTrigger: (unit, gameState) => {
      for (let i = 0; i < 3; i++) {
        const offsetAng = (unit.heading || 0) + (i - 1) * 0.8 + Math.PI * 0.5;
        const decoyObj = {
          id: `decoy_ship_${Date.now()}_${i}`,
          sourceUnitId: unit.id,
          team: unit.team,
          position: {
            x: unit.position.x + Math.sin(offsetAng) * 25,
            y: 1.5,
            z: unit.position.z + Math.cos(offsetAng) * 25
          },
          velocity: { x: 0, y: 0, z: 0 },
          lifetime: 14.0,
          temperature: 1500,
          radarCrossSection: 500.0 // Giant naval radar signature
        };
        if (gameState && gameState.addFlare) {
          gameState.addFlare(decoyObj);
        }
      }
      return { success: true, message: 'Naval decoy launched' };
    }
  },
  ship_ciws_auto: {
    id: 'ship_ciws_auto',
    name: 'CIWS Autonomous Point Defense',
    nameFa: 'دفاع خودکار سامانه فالانکس',
    key: 'KeyZ',
    cooldown: 2.0,
    activeDuration: 0, // Toggle
    maxCharges: -1,
    description: 'Toggles Phalanx CIWS auto-fire mode against incoming missiles and aircraft in 40m.',
    onTrigger: (unit) => {
      unit.ciwsAutoMode = !unit.ciwsAutoMode;
      return { success: true, active: unit.ciwsAutoMode, message: `CIWS Auto: ${unit.ciwsAutoMode ? 'ENGAGED' : 'STANDBY'}` };
    },
    onTick: (unit, dt, gameState) => {
      if (!unit.ciwsAutoMode) return;
      if (!gameState || !gameState.getProjectiles) return;

      // Scan incoming ordnance
      const projs = gameState.getProjectiles();
      for (const p of projs) {
        if (p.alive && p.team !== unit.team && (p.projectileType === 'missile' || p.projectileType === 'bomb' || p.projectileType === 'rocket')) {
          const dx = p.position.x - unit.position.x;
          const dy = p.position.y - unit.position.y;
          const dz = p.position.z - unit.position.z;
          const dist = Math.hypot(dx, dy, dz);
          if (dist <= 40.0) {
            // Automated CIWS interception burst
            if (Math.random() < 0.35 * (dt / 0.016)) {
              p.alive = false;
              p.hasImpacted = true;
              if (gameState.addRecentImpact) {
                gameState.addRecentImpact({
                  x: p.position.x,
                  y: p.position.y,
                  z: p.position.z,
                  surface: 'air',
                  timestamp: Date.now(),
                  hitDetails: { vfxKey: 'vfx_flak_burst', sfxKey: 'sfx_aa_fire' }
                });
              }
              break;
            }
          }
        }
      }
    }
  }
};

export class AbilityInstance {
  constructor(def, unit) {
    this.def = def;
    this.unit = unit;
    this.id = def.id;
    this.name = def.name;
    this.nameFa = def.nameFa;
    this.key = def.key || '';
    this.cooldown = def.cooldown || 10.0;
    this.cooldownTimer = 0;
    this.activeDuration = def.activeDuration || 0;
    this.activeTimer = 0;
    this.isActive = false;
    this.charges = def.maxCharges !== undefined ? def.maxCharges : -1;
    this.maxCharges = this.charges;
  }

  isReady() {
    if (this.cooldownTimer > 0) return false;
    if (this.charges !== -1 && this.charges <= 0) return false;
    return true;
  }

  trigger(gameState) {
    if (!this.isReady()) {
      return { success: false, reason: this.cooldownTimer > 0 ? 'Cooldown active' : 'No charges remaining' };
    }

    if (this.charges > 0) {
      this.charges--;
    }

    this.cooldownTimer = this.cooldown;
    if (this.activeDuration > 0) {
      this.isActive = true;
      this.activeTimer = this.activeDuration;
    }

    if (this.def.onTrigger) {
      return this.def.onTrigger(this.unit, gameState);
    }

    return { success: true };
  }

  update(dt, gameState) {
    if (this.cooldownTimer > 0) {
      this.cooldownTimer = Math.max(0, this.cooldownTimer - dt);
    }

    if (this.isActive) {
      if (this.def.onTick) {
        this.def.onTick(this.unit, dt, gameState);
      }

      this.activeTimer = Math.max(0, this.activeTimer - dt);
      if (this.activeTimer <= 0) {
        this.isActive = false;
        if (this.def.onExpire) {
          this.def.onExpire(this.unit);
        }
      }
    } else if (this.def.onTick) {
      // Periodic check even if not in temporary duration (e.g. continuous toggle state)
      this.def.onTick(this.unit, dt, gameState);
    }
  }
}

/**
 * Creates ability instances for a unit based on its type
 * @param {Object} unit
 * @returns {AbilityInstance[]}
 */
export function createAbilitiesForUnit(unit) {
  const isAirDefense = (unit.baseClass === 'sam_long' || unit.baseClass === 'sam_medium' || (unit.id && (unit.id.includes('sam') || unit.id.includes('s-400') || unit.id.includes('patriot') || unit.id.includes('pantsir') || unit.id.includes('avenger') || unit.id.includes('shorad'))));
  const baseClass = isAirDefense 
    ? (unit.id && (unit.id.includes('long') || unit.id.includes('s-400')) ? 'sam_long' : 'sam_medium')
    : (unit.baseClass || (unit.domain === 'air' ? (unit.cruiseAltitude >= 90 ? 'bomber' : 'fighter') : (unit.domain === 'sea' ? 'ship' : 'tank')));
  const type = baseClass || unit.type || 'fighter';
  const abilities = [];

  switch (type) {
    case 'tank':
      abilities.push(new AbilityInstance(ABILITY_DEFINITIONS.tank_smoke, unit));
      abilities.push(new AbilityInstance(ABILITY_DEFINITIONS.tank_active_protection, unit));
      abilities.push(new AbilityInstance(ABILITY_DEFINITIONS.tank_thermal_zoom, unit));
      break;
    case 'fighter':
      abilities.push(new AbilityInstance(ABILITY_DEFINITIONS.fighter_flares_chaff, unit));
      abilities.push(new AbilityInstance(ABILITY_DEFINITIONS.fighter_afterburner, unit));
      break;
    case 'bomber':
      abilities.push(new AbilityInstance(ABILITY_DEFINITIONS.fighter_flares_chaff, unit));
      break;
    case 'sam_long':
    case 'sam_medium':
      abilities.push(new AbilityInstance(ABILITY_DEFINITIONS.sam_radar_toggle, unit));
      abilities.push(new AbilityInstance(ABILITY_DEFINITIONS.sam_relocate, unit));
      break;
    case 'ship':
      abilities.push(new AbilityInstance(ABILITY_DEFINITIONS.ship_decoys, unit));
      abilities.push(new AbilityInstance(ABILITY_DEFINITIONS.ship_ciws_auto, unit));
      break;
    default:
      break;
  }

  return abilities;
}
