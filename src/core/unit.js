/**
 * Iron Horizon - Core Unit Simulation
 * ARCHITECTURE RULE: Pure logic only. NEVER import Three.js or src/render here.
 */

import unitsConfig from '../../data/units.json' assert { type: 'json' };
import modelsCatalog from '../../data/models.json' assert { type: 'json' };
import carrierHullData from '../../data/carrier_hull.json' assert { type: 'json' };
import hardpointsCatalog from '../../data/hardpoints.json' assert { type: 'json' };
import { getPhysicsConfig } from './physicsConfig.js';
import { getTerrainAt, getTerrainHeight, getWaterHeight, getActiveTerrainMap, MAP_SIZE, HALF_MAP, SEA_LEVEL } from './terrain.js';
import { Projectile } from './projectile.js';
import { createWeaponsForUnit } from './weapon.js';
import { createAbilitiesForUnit } from './abilities.js';
import { getSensorConfig, computeEffectiveRange, checkTerrainOcclusion, checkScanCone, updateUnitSensors, updateLockStateMachine, designateGroundTarget } from './sensorSystem.js';

let nextUnitId = 1;

export const WORLD_SPEED_SCALE = (unitsConfig && unitsConfig.worldSpeedScale) || 1.4;

export function normalizeAngle(angle) {
  if (!Number.isFinite(angle)) return 0;
  angle = (angle + Math.PI) % (2 * Math.PI);
  if (angle < 0) angle += 2 * Math.PI;
  return angle - Math.PI;
}

export function quatMultiply(a, b) {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z
  };
}

export function quatNormalize(q) {
  const len = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / len, y: q.y / len, z: q.z / len, w: q.w / len };
}

export function quatFromAxisAngle(ax, ay, az, angle) {
  const half = angle * 0.5;
  const s = Math.sin(half);
  return { x: ax * s, y: ay * s, z: az * s, w: Math.cos(half) };
}

export function getQuatAxes(q) {
  const x = q.x, y = q.y, z = q.z, w = q.w;
  return {
    fwd: {
      x: 2 * (x * z + w * y),
      y: 2 * (y * z - w * x),
      z: 1 - 2 * (x * x + y * y)
    },
    right: {
      x: 1 - 2 * (y * y + z * z),
      y: 2 * (x * y + w * z),
      z: 2 * (x * z - w * y)
    },
    up: {
      x: 2 * (x * y - w * z),
      y: 1 - 2 * (x * x + z * z),
      z: 2 * (y * z + w * x)
    }
  };
}

export class Unit {
  static config = null;

  static setConfig(cfg) {
    Unit.config = cfg;
  }

  /**
   * @param {Object} options
   * @param {string} options.type - 'fighter' | 'tank' | 'ship'
   * @param {string} options.team - 'player' | 'enemy'
   * @param {number} options.x
   * @param {number} options.z
   * @param {number} [options.heading]
   * @param {Object} [options.customSpec]
   * @param {number} [options.slotId]
   * @param {string} [options.id]
   */
  constructor({ type, team = 'player', x = undefined, y = undefined, z = undefined, position = null, heading = 0, customSpec = null, slotId = 1, id = null, spawnOnGround = false, faction = null, variant = null, loadout = null } = {}) {
    const finalX = x !== undefined ? x : (position && position.x !== undefined ? position.x : 0);
    const finalY = y !== undefined ? y : (position && position.y !== undefined ? position.y : undefined);
    const finalZ = z !== undefined ? z : (position && position.z !== undefined ? position.z : 0);
    x = finalX;
    y = finalY;
    z = finalZ;

    const unitKey = variant || type;
    let spec = customSpec || (Unit.config && Unit.config.units && (Unit.config.units[unitKey] || Unit.config.units[type])) || unitsConfig.units[unitKey] || unitsConfig.units[type];
    if (!spec) {
      throw new Error(`Unknown unit type: ${type}`);
    }
    if (loadout && Array.isArray(loadout)) {
      spec = { ...spec, loadout };
    }

    this.id = id || `unit_${nextUnitId++}`;
    this.type = type;
    this.variant = unitKey;
    this.name = spec.displayName || spec.name;
    this.team = team;
    this.slotId = slotId;
    this.domain = spec.domain; // 'air' | 'land' | 'sea'
    this.baseClass = spec.baseClass || (this.type === 'fighter' || this.type === 'bomber' ? this.type : (this.type === 'ship' ? 'ship' : (this.type === 'sam_long' || this.type === 'sam_medium' ? this.type : 'tank')));
    this.faction = faction || spec.faction || (this.team === 'player' ? 'usa' : 'russia');
    this.modelId = spec.modelId || null;
    this.sensorRange = spec.sensorRange || (this.domain === 'air' ? 220 : (this.domain === 'sea' ? 240 : 150));
    this.stealth = Boolean(spec.stealth);

    // World speed scale factor (loaded from config)
    this.worldSpeedScale = (Unit.config && Unit.config.worldSpeedScale) || (unitsConfig && unitsConfig.worldSpeedScale) || WORLD_SPEED_SCALE;

    // Load initial physics config for vehicle type if present
    const phys = this.getEffectivePhysics();

    // Stats loaded directly from data/units.json (no hardcoded numbers)
    this.maxHp = spec.hp;
    this.health = spec.hp;
    const cfg = spec.directControlConfig || {};
    this.maxSpeed = (cfg.maxSpeed || spec.speed || phys.maxSpeed || 48.0) * this.worldSpeedScale;
    this.minSpeed = (spec.minSpeed || 0) * this.worldSpeedScale;
    this.speed = this.minSpeed;
    this.turnRate = phys.turnRate || phys.hullTurnRate || spec.turnRate;
    this.turnAcceleration = spec.turnAcceleration || (this.turnRate * 2.5);
    this.turnDeceleration = spec.turnDeceleration || (this.turnRate * 3.5);
    this.angularVelocity = 0;
    this.acceleration = (phys.acceleration || spec.acceleration || 5.0) * this.worldSpeedScale;
    this.deceleration = (phys.drag || spec.deceleration || 4.0) * this.worldSpeedScale;
    this.turnSlowdownFactor = spec.turnSlowdownFactor !== undefined ? spec.turnSlowdownFactor : 0.45;
    this.arrivalRadius = spec.arrivalRadius !== undefined ? spec.arrivalRadius : (this.domain === 'air' ? 4.5 : 1.2);

    this.attackDamage = spec.attackDamage;
    this.attackRange = spec.attackRange;
    this.attackCooldown = spec.attackCooldown;
    this.armor = spec.armor;
    this.damageVariance = spec.damageVariance || 0;
    this.projectileSpeed = spec.projectileSpeed || 45;
    this.projectileType = spec.projectileType || 'bullet';
    this.damageMultipliers = { ...spec.damageMultipliers };

    // Dynamic feel variables
    this.prevSpeed = this.speed;
    this.prevGroundY = 0;
    this.turretYawRate = 0;
    this.turretAcceleration = (spec.directControlConfig && spec.directControlConfig.turretAcceleration) || spec.turretAcceleration || 3.0;

    // Tank weight and chassis dynamic feel
    this.startTorqueFactor = spec.startTorqueFactor || 0.45;
    this.suspensionStiffness = phys.suspensionStiffness || spec.suspensionStiffness || 26.0;
    this.suspensionDamping = phys.suspensionDamping || spec.suspensionDamping || 7.5;
    this.accelPitchFactor = spec.accelPitchFactor || 0.024;
    this.brakePitchFactor = spec.brakePitchFactor || 0.038;
    this.bumpBounceFactor = spec.bumpBounceFactor || 0.07;
    this.pitchDynamic = 0;
    this.pitchSpringVel = 0;
    this.suspensionBounce = 0;
    this.bounceVel = 0;

    // Fighter dynamic feel
    this.bankingFactor = spec.bankingFactor || 0.55;
    this.rollDamping = spec.rollDamping || 6.0;
    this.pitchDamping = spec.pitchDamping || 5.0;
    this.diveAccelFactor = (phys.diveAccel || spec.diveAccelFactor || 14.0) * this.worldSpeedScale;
    this.climbDecelFactor = (phys.climbRate || spec.climbDecelFactor || 16.0) * this.worldSpeedScale;
    this.stallBuffetFrequency = spec.stallBuffetFrequency || 32.0;
    this.stallBuffetAmplitude = spec.stallBuffetAmplitude || 0.045;
    this.buffetOffset = 0;
    this.vy = 0;

    // Ship dynamic feel
    const waveResp = phys.waveResponse || {};
    this.shipHeelFactor = waveResp.heelFactor !== undefined ? waveResp.heelFactor : (spec.shipHeelFactor || 0.15);
    this.shipHeelDamping = waveResp.heelDamping !== undefined ? waveResp.heelDamping : (spec.shipHeelDamping || 2.5);
    this.rollDynamic = 0;
    this.wakeScale = spec.wakeScale || 1.2;
    this.bowWaveScale = spec.bowWaveScale || 1.0;

    // Combat state
    this.attackCooldownTimer = 0;
    this.targetEnemyId = null;
    this.accuracyVarianceBonus = 0;
    this.aiState = 'idle';

    // Spatial state
    this.heading = heading; // radians around Y
    this.targetPosition = null; // { x, z }
    this.selected = false;

    // Camera & Direct Control configuration from data/units.json
    this.cameraConfig = spec.cameraConfig || null;
    this.directControlConfig = spec.directControlConfig || null;
    this.isDirectControlled = false;
    this.directCommand = null;
    this.turretYaw = heading;
    this.turretPitch = 0;

    // Driving & Telemetry state (data-driven)
    this.currentGear = 'N';
    this.currentRpm = (this.directControlConfig && this.directControlConfig.idleRpm) || 800;
    this.ammo = (this.directControlConfig && this.directControlConfig.maxAmmo) || 36;
    this.maxAmmo = (this.directControlConfig && this.directControlConfig.maxAmmo) || 36;
    this.isBraking = false;
    this.slopeGrade = 0;
    const modelKey = this.modelId || unitKey || type;
    const catModel = modelsCatalog?.models?.[modelKey];

    const LAND_MODEL_GROUND_OFFSETS = {
      'leopard_2a7v': 2.60,
      'chieftain_mk-5': 2.00,
      't29_heavy_tank': 2.25,
      'is-7_heavy_tank': 1.90,
      'russian_tank_kv-122_prototype': 1.65,
      'russian_tank_kv-1s': 1.35,
      'russian_tank_kv1_up-_armored': 1.40,
      'patriot': 2.48,
      's-400': 3.28
    };

    const SHIP_MODEL_WATERLINE_OFFSETS = {
      'uss_nimitz_cvn-68_aircraft_carrier': 0,
      'charles_de_gaulle_aircraft_carrier': 30.31,
      'brandenburg_class_frigate': 13.19,
      'sovremenny-class_destroyer': 12.30,
      'kirov-class_cruiser': 22.83,
      'makin-island': 26.98,
      'steregushchiy_class_corvette': 12.30,
      'roose-type-054a_class_frigate': 11.87
    };

    const calibratedWaterline = SHIP_MODEL_WATERLINE_OFFSETS[modelKey];
    // The rebuilt carrier asset puts its origin on the waterline, so a legitimate
    // waterline offset of 0 must win over the per-ship calibration table.
    this.waterlineOffset = (spec.waterlineOffset !== undefined && spec.waterlineOffset >= 0.0)
      ? spec.waterlineOffset
      : (catModel?.waterlineOffset !== undefined && catModel.waterlineOffset >= 0.0
          ? catModel.waterlineOffset
          : (calibratedWaterline || (catModel?.waterlineOffset !== undefined ? catModel.waterlineOffset : (spec.waterlineOffset || 0))));
    this.draftRatio = spec.draftRatio !== undefined ? spec.draftRatio : (catModel?.draftRatio !== undefined ? catModel.draftRatio : 0.20);

    const calibratedGround = LAND_MODEL_GROUND_OFFSETS[modelKey];
    this.groundOffset = (spec.groundOffset !== undefined && spec.groundOffset >= 1.0)
      ? spec.groundOffset
      : (catModel?.groundOffset !== undefined && catModel.groundOffset >= 1.0
          ? catModel.groundOffset
          : (calibratedGround || (spec.groundOffset !== undefined ? spec.groundOffset : (catModel?.groundOffset !== undefined ? catModel.groundOffset : 2.0))));
    this.pitch = 0;
    this.roll = 0;
    this.inReverseGear = false;
    this.reverseHoldTimer = 0;
    this.shipReverseHoldTimer = 0;
    const initH = (heading || 0) * 0.5;
    this.quaternion = { x: 0, y: Math.sin(initH), z: 0, w: Math.cos(initH) };
    this.contactPoints = null;
    this._cachedContactPoints = null;

    // Aircraft specific afterburner, aerodynamics & flight path state
    this.hasAfterburner = (spec.hasAfterburner !== undefined) 
      ? Boolean(spec.hasAfterburner) 
      : (this.type === 'fighter' || this.baseClass === 'fighter');
    this.afterburnerActive = false;
    this.transonicVaporTimer = 0;
    this.sonicBoomTriggered = false;
    this.velocity = null;
    this.prevSpeed = undefined;

    // Air altitude vs surface height
    this.airCruisingAltitude = 18.0;

    // Ship specific naval telegraph & compartments
    if (this.type === 'ship' || this.baseClass === 'ship' || this.domain === 'sea') {
      const cfg = this.directControlConfig || {};
      const baseSteps = cfg.telegraphSteps || [
        { name: 'REV', maxSpeed: -1.8, speedRatio: -0.35 },
        { name: 'STOP', maxSpeed: 0, speedRatio: 0 },
        { name: 'SLOW', maxSpeed: 2.2, speedRatio: 0.35 },
        { name: 'HALF', maxSpeed: 4.2, speedRatio: 0.65 },
        { name: 'FULL', maxSpeed: 6.8, speedRatio: 1.0 }
      ];
      this.telegraphSteps = baseSteps.map(step => ({
        ...step,
        maxSpeed: step.maxSpeed * this.worldSpeedScale
      }));
      this.currentTelegraphIndex = 1; // STOP
      this.currentTelegraph = 'STOP';
      this.targetSpeed = 0;
      this.rudderAngle = 0;
      this.selectedShellType = 'HE';
      this.selectedShellIndex = 1;
      this.shellTypes = cfg.shellTypes || [];
      this.compartments = (cfg.compartments || []).map(c => ({
        id: c.id,
        name: c.name,
        maxHp: c.maxHp,
        currentHp: c.hp || c.maxHp,
        role: c.role,
        speedPenalty: c.speedPenalty || 0,
        turnPenalty: c.turnPenalty || 0,
        detonationChance: c.detonationChance || 0,
        status: 'nominal'
      }));
      this.shipTurrets = (cfg.turrets || []).map(t => ({
        id: t.id,
        name: t.name,
        offset: { ...t.offset },
        traverseRate: t.traverseRate || 0.85,
        minRelYaw: t.minRelYaw || -2.35,
        maxRelYaw: t.maxRelYaw || 2.35,
        minPitch: t.minPitch || -0.12,
        maxPitch: t.maxPitch || 0.55,
        yaw: heading,
        pitch: 0,
        isBlocked: false,
        reloadTimer: 0
      }));
      this.ammo = cfg.maxAmmo || 120;
      this.maxAmmo = cfg.maxAmmo || 120;
    }

    // Fighter & Bomber flight dynamics
    const isAirVehicle = (this.domain === 'air' || this.type === 'fighter' || this.type === 'bomber' || this.baseClass === 'fighter' || this.baseClass === 'bomber');
    if (isAirVehicle) {
      const isBomber = (this.baseClass === 'bomber' || this.type === 'bomber');
      const cfg = this.directControlConfig || {};
      this.throttlePercent = 100;
      this.isWepActive = false;
      this.pitch = 0;
      this.roll = 0;
      this.isStalled = false;
      this.isCrashed = false;
      this.gunHeat = 0;
      this.isGunJammed = false;
      this.ammo = cfg.cannonRounds || (isBomber ? 0 : 400);
      this.maxAmmo = cfg.cannonRounds || (isBomber ? 0 : 400);
      this.selectedAamIndex = isBomber ? -1 : 1; // AIM-9 heat seeker (slot 2)
      this.selectedAgIndex = isBomber ? 0 : 5;  // 2000lb heavy bomb (slot 6)
      this.airCruisingAltitude = spec.cruiseAltitude || phys.cruiseAltitude || (isBomber ? 3000.0 : 55.0);
      this.flightCeiling = spec.flightCeiling || phys.ceiling || (isBomber ? 4000.0 : 450.0);
      this.maxG = spec.maxG || phys.maxG || (isBomber ? 3.0 : 9.0);
      this.speed = (cfg.cruiseSpeed || (this.maxSpeed * 0.75) || (isBomber ? 24.0 : 32.0));
      this.flaresAllowed = spec.flaresAllowed !== undefined ? spec.flaresAllowed : (phys.flaresAllowed !== undefined ? phys.flaresAllowed : true);
      this.flares = 16;
      this.maxFlares = 16;
      this.flareCooldown = 0;
      this.lockTimer = 0;
      this.lockState = 'idle';
      this.lockedTargetId = null;
      this.potentialTargetId = null;
      this.agilityWeightPenalty = 1.0;

      // Position initialization
      const posX = x !== undefined ? x : 0;
      const posZ = z !== undefined ? z : 0;
      const posY = y !== undefined ? y : this._calculateHeight(posX, posZ);
      this.position = { x: posX, y: posY, z: posZ };

      // Landing Gear State Machine (for all aircraft)
      const terrainH = getTerrainHeight(posX, posZ) || 0;
      const altAboveTerrain = posY - terrainH;
      const isSpawnOnGround = (altAboveTerrain <= 5.0) || Boolean(spawnOnGround);

      this.isTakeoffPhase = isSpawnOnGround;
      this.gearState = isSpawnOnGround ? 'DOWN' : 'UP';
      this.gearProgress = isSpawnOnGround ? 0.0 : 1.0; // 0.0 = fully extended (DOWN), 1.0 = fully stowed (UP)
      this.gearOverspeed = false;
      this.hasGearModel = null;
      this.gearNodesCount = 0;
      this.noGearNoticeTimer = 0;
      this.gearDragFactor = spec.gearDragFactor || phys.gearDragFactor || (isBomber ? 0.45 : 0.40);
      this.gearMaxSpeed = (spec.gearMaxSpeed || phys.gearMaxSpeed || (isBomber ? 22.0 : 28.0)) * this.worldSpeedScale;

      // Bomb Bay Doors State Machine (for Bombers & internal weapon bays)
      this.bayDoorOpen = false;
      this.bayDoorFactor = 0.0;
      this.bayDoorTimer = 0.0;
    }

    // Sensor, Radar & Electronic Warfare System (Task: Sensors, Radar Lock & Stealth)
    this.rcs = spec.rcs !== undefined ? spec.rcs : (this.domain === 'air' ? 3.0 : (this.domain === 'land' ? 9.0 : 3000.0));
    this.sensorId = spec.sensorId || this._getDefaultSensorId();
    this.sensor = getSensorConfig(this.sensorId);
    this.radarTracks = [];
    this.rwrContacts = [];
    this.radarLocks = [];
    this.rwrThreatWarning = false;
    this.rwrLockWarning = false;
    this.isRadarEmitting = (this.sensor && this.sensor.emitsRadiation === true);
    this.lockProgress = 0;
    this.designatedGroundTargetId = null;
    this.designatedGroundPos = null;

    // Air Defense & SAM System (Stage 5C-2)
    this.isSam = (this.type === 'sam_long' || this.type === 'sam_medium' || this.type === 's-400' || this.type === 'patriot' || this.baseClass === 'sam_long' || this.baseClass === 'sam_medium' || this.baseClass === 'sam');
    this.radarDetectionRange = (this.sensor && this.sensor.maxRange) || spec.radarDetectionRange || (this.isSam ? ((this.type === 'sam_long' || this.type === 's-400' || this.baseClass === 'sam_long') ? 160 : 110) : 0);
    this.radarLockTime = spec.radarLockTime || (this.sensor && this.sensor.lockTime) || (this.type === 'sam_long' ? 2.5 : (this.type === 'sam_medium' ? 1.8 : 1.5));
    this.minEngagementRange = spec.minEngagementRange || (this.type === 'sam_long' ? 25 : (this.type === 'sam_medium' ? 15 : 0));
    this.radarSweepAngle = 0;
    this.launcherElevation = 0; // 0 = travel/lowered, 1 = elevated/firing
    this.lockTimer = 0;
    this.lockState = this.isSam ? 'searching' : 'idle';
    this.radarTargetId = null;
    this.noTargetWarningTimer = 0;
    this.incomingMissiles = [];

    // Combat Subsystems & Suppression (Stage 5D)
    this.suppressionTimer = 0;
    this.lastHitZone = null;
    this.subsystems = {
      engine: 100, // 0-100%
      turret: 100, // 0-100%
      tracks: 100, // 0-100%
      crew: 100    // 0-100%
    };
    this.aaBurstCooldown = 0;
    this.floodingDamageTimer = 0;

    // Initialize Hardpoints & Data-Driven Weapons System (Stage 5A)
    const catalogHp = (hardpointsCatalog && hardpointsCatalog.models && (hardpointsCatalog.models[this.modelId] || hardpointsCatalog.models[this.type] || hardpointsCatalog.models[unitKey]))?.hardpoints;
    this.hardpoints = catalogHp ? [...catalogHp] : (spec.hardpoints ? [...spec.hardpoints] : []);
    this.launchPoints = spec.launchPoints ? JSON.parse(JSON.stringify(spec.launchPoints)) : [];
    this.weapons = createWeaponsForUnit(spec);
    this.abilities = createAbilitiesForUnit(this);
    this.isInResupplyZone = false;
    this.selectedWeaponIndex = 0;
    this.coaxCooldownTimer = 0;
    this.secondaryCooldownTimer = 0;
    const initialWeapon = this.getActiveWeapon();
    if (initialWeapon) {
      this.ammo = initialWeapon.currentAmmo;
      this.maxAmmo = initialWeapon.maxAmmo;
    }

    if (!this.position) {
      const att = this._calculateHeightAndAttitude(x, z);
      const initialY = y !== undefined ? y : att.y;
      this.position = { x, y: initialY, z };
      this.pitch = att.pitch || 0;
      this.roll = att.roll || 0;
    }

    // Avionics & Sensor BIT warmup countdown at match start (Requirement 2 & 3)
    this.sensorWarmupTime = 6.0;
  }

  _getDefaultSensorId() {
    if (this.type === 'b2' || this.type.startsWith('b-') || this.type === 'b1' || this.type.startsWith('tu-') || this.type === 'bomber') {
      return 'sensor_bomber_ground_radar';
    }
    if (this.type === 'f-22' || this.type === 'f-35' || this.type === 'fighter' || this.type === 'su-57') {
      return 'sensor_fighter_aesa';
    }
    if (this.domain === 'air') {
      return 'sensor_fighter_pulse_doppler';
    }
    if (this.type === 'sam_long' || this.type === 's-400' || this.baseClass === 'sam_long') {
      return 'sensor_sam_long_radar';
    }
    if (this.type === 'sam_medium' || this.type === 'patriot' || this.baseClass === 'sam_medium') {
      return 'sensor_sam_medium_radar';
    }
    if (this.domain === 'sea') {
      return 'sensor_naval_radar';
    }
    return 'sensor_tank_optics';
  }

  getAbilities() {
    return this.abilities || [];
  }

  triggerAbility(id, gameState) {
    if (!this.abilities || this.abilities.length === 0) {
      return { success: false, reason: 'No abilities available' };
    }
    const ab = this.abilities.find(a => a.id === id || a.key === id);
    if (ab) {
      return ab.trigger(gameState);
    }
    return { success: false, reason: `Ability "${id}" not found` };
  }

  reloadActiveWeapon() {
    const active = this.getActiveWeapon();
    if (active && active.startReload) {
      return active.startReload();
    }
    return false;
  }

  selectWeapon(index) {
    if (this.weapons && this.weapons.length > 0) {
      const curW = this.getActiveWeapon();
      // Only cancel partial manual reload if rounds remain in the magazine (tactical cancel)
      if (curW && curW.state === 'RELOADING' && curW.currentAmmo > 0) {
        curW.cancelReload();
      }
      this.selectedWeaponIndex = Math.max(0, Math.min(this.weapons.length - 1, index));
      const active = this.getActiveWeapon();
      if (active) {
        this.ammo = active.currentAmmo;
        this.maxAmmo = active.maxAmmo;
        if (this.type === 'ship' && this.shellTypes && this.shellTypes.length > index) {
          this.selectedShellIndex = index + 1;
          this.selectedShellType = this.shellTypes[index].id;
        }
      }
    }
  }

  cycleWeapon(delta) {
    if (this.weapons && this.weapons.length > 0) {
      const next = (this.selectedWeaponIndex + delta + this.weapons.length) % this.weapons.length;
      this.selectWeapon(next);
    }
  }

  cycleSecondaryWeapon() {
    if (!this.weapons || this.weapons.length <= 1) return;
    if (this.type === 'fighter') {
      // Stage 3 Fighter: Cycle air-to-ground weapon: heavy bombs -> rockets -> light bombs -> heavy bombs
      const agOrder = [5, 3, 4];
      const curAg = agOrder.indexOf(this.selectedAgIndex !== undefined ? this.selectedAgIndex : 5);
      const nextAg = agOrder[(curAg + 1) % agOrder.length];
      this.selectedAgIndex = nextAg;
      this.selectWeapon(nextAg);
    } else if (this.type === 'bomber') {
      const bOrder = [0, 1, 2];
      const curB = bOrder.indexOf(this.selectedWeaponIndex);
      const nextB = bOrder[(curB + 1) % bOrder.length];
      this.selectWeapon(nextB);
    } else if (this.type === 'tank') {
      // Stage 5 Tank: Ctrl switches between shells and coaxial MG (AP [0] -> HE [1] -> Smoke [2] -> Coax MG [3] -> AP [0])
      const weaponOrder = [0, 1, 2, 3];
      const cur = weaponOrder.indexOf(this.selectedWeaponIndex);
      const next = cur === -1 ? 0 : weaponOrder[(cur + 1) % weaponOrder.length];
      this.selectWeapon(next);
    } else if (this.type === 'ship') {
      // Stage 5 Ship: Ctrl switches missile type: Cruise Missile (4) <-> Heavy Anti-Ship Missile (5)
      this.selectedMissileIndex = (this.selectedMissileIndex === 5 ? 4 : 5);
      this.selectWeapon(this.selectedMissileIndex);
    } else if (this.isSam) {
      // Stage 3 SAM: Ctrl cycles target among hostile air threats
      this.cycleRadarTarget = true;
    } else {
      this.cycleWeapon(1);
    }
  }

  /**
   * Transforms a local offset (e.g. from hardpoints in units.json)
   * to world coordinates using the unit's position, heading, pitch, and roll.
   * Pure deterministic simulation math (no Three.js).
   * @param {{ x: number, y: number, z: number }} offset
   * @returns {{ x: number, y: number, z: number }}
   */
  transformLocalOffsetToWorld(offset) {
    if (!offset) {
      return { x: this.position.x, y: this.position.y, z: this.position.z };
    }
    const hx = offset.x || 0;
    const hy = offset.y || 0;
    const hz = offset.z || 0;

    const roll = this.roll || 0;
    const pitch = this.pitch || 0;
    const heading = this.heading || 0;

    // 1. Roll around local Z axis (+Z forward)
    const cosR = Math.cos(roll);
    const sinR = Math.sin(roll);
    const x1 = hx * cosR - hy * sinR;
    const y1 = hx * sinR + hy * cosR;
    const z1 = hz;

    // 2. Pitch around local X axis
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const x2 = x1;
    const y2 = y1 * cosP + z1 * sinP;
    const z2 = -y1 * sinP + z1 * cosP;

    // 3. Yaw around world Y axis (heading)
    const cosH = Math.cos(heading);
    const sinH = Math.sin(heading);
    const wx = x2 * cosH + z2 * sinH;
    const wy = y2;
    const wz = -x2 * sinH + z2 * cosH;

    return {
      x: this.position.x + wx,
      y: this.position.y + wy,
      z: this.position.z + wz
    };
  }

  /**
   * Calculates the exact real-time launch position and ejection velocity for a SAM canister slot,
   * taking into account launcher elevation, traverse azimuth, and chassis orientation.
   * Ensures missiles emerge from the authentic 3D tube mouth with zero floating/synthetic offset.
   * @param {number} slotIndex
   * @param {Object} [activeSlot]
   * @returns {{ position: {x:number, y:number, z:number}, velocity: {x:number, y:number, z:number}, slotId: string }}
   */
  getSamSlotLaunchTransform(slotIndex = 0, activeSlot = null) {
    const isS400 = (this.type === 'sam_long' || this.type === 's-400' || this.baseClass === 'sam_long');
    const isPatriot = (this.type === 'sam_medium' || this.type === 'patriot' || this.baseClass === 'sam_medium');

    let x0 = 0, y0 = 2.4, z0 = -2.0;
    if (activeSlot && (activeSlot.localPosition || activeSlot.offset)) {
      const pos = activeSlot.localPosition || activeSlot.offset;
      x0 = pos.x || 0;
      y0 = pos.y || 2.4;
      z0 = pos.z || -2.0;
    } else {
      const xOffsets = [-0.42, 0.42, -0.42, 0.42];
      const yOffsets = [2.46, 2.46, 0.56, 0.56];
      const idx = slotIndex % 4;
      x0 = xOffsets[idx];
      y0 = yOffsets[idx];
      z0 = isS400 ? -6.3 : 0.65;
    }

    let localX = x0, localY = y0, localZ = z0;
    let initialVelocity = null;

    if (isS400) {
      // S-400 Cold-Launch: Canister erector rotates around rear hinge pivot [0, 1.8m, -1.5m]
      const elev = (this.launcherElevation !== undefined ? this.launcherElevation : 1.0) * (Math.PI * 0.5);
      const Yh = 1.8, Zh = -1.5;
      const dy = y0 - Yh;
      const dz = z0 - Zh;
      localY = Yh + dy * Math.cos(elev) - dz * Math.sin(elev);
      localZ = Zh + dy * Math.sin(elev) + dz * Math.cos(elev);
      localX = x0;

      // Vertical launch gas booster ejection
      initialVelocity = {
        x: (Math.random() - 0.5) * 3.0,
        y: 65.0,
        z: (Math.random() - 0.5) * 3.0
      };
    } else if (isPatriot) {
      // Patriot M901: Canisters elevate in pitch, turntable traverses in yaw
      const elev = (this.launcherElevation !== undefined ? this.launcherElevation : 0.65) * 0.65;
      const turrYaw = (this.turretYaw !== undefined ? this.turretYaw : this.heading) - this.heading;

      // 1. Elevate canisters in pitch around rear hinge (Y=1.9m, Z=0.0m)
      const pY = 1.9 + (y0 - 1.9) * Math.cos(elev) - (z0 - 0.0) * Math.sin(elev);
      const pZ = 0.0 + (y0 - 1.9) * Math.sin(elev) + (z0 - 0.0) * Math.cos(elev);

      // 2. Traverse turntable in yaw
      localX = x0 * Math.cos(turrYaw) + pZ * Math.sin(turrYaw);
      localY = pY;
      localZ = -x0 * Math.sin(turrYaw) + pZ * Math.cos(turrYaw);

      // Angled canister ejection along launcher vector in world coordinates
      const worldAimYaw = this.heading + turrYaw;
      const spd = 85.0;
      initialVelocity = {
        x: Math.sin(worldAimYaw) * Math.cos(elev) * spd,
        y: Math.sin(elev) * spd,
        z: Math.cos(worldAimYaw) * Math.cos(elev) * spd
      };
    } else {
      // Other SAMs (Pantsir-S1, Avenger)
      const turrYaw = (this.turretYaw !== undefined ? this.turretYaw : this.heading) - this.heading;
      const elev = (this.turretPitch || 0);
      localX = x0 * Math.cos(turrYaw) + z0 * Math.sin(turrYaw);
      localY = y0 + Math.sin(elev) * 1.5;
      localZ = -x0 * Math.sin(turrYaw) + z0 * Math.cos(turrYaw);
      const worldAimYaw = this.heading + turrYaw;
      initialVelocity = {
        x: Math.sin(worldAimYaw) * 60.0,
        y: Math.sin(elev) * 60.0 + 20.0,
        z: Math.cos(worldAimYaw) * 60.0
      };
    }

    const worldPos = this.transformLocalOffsetToWorld({ x: localX, y: localY, z: localZ });
    return {
      position: worldPos,
      velocity: initialVelocity,
      slotId: activeSlot ? activeSlot.id : `slot_${slotIndex + 1}`
    };
  }

  getActiveWeapon() {
    return (this.weapons && this.weapons[this.selectedWeaponIndex]) || null;
  }

  getEquippedGuidedBomb() {
    if (!this.weapons || this.weapons.length === 0) return null;
    const active = this.getActiveWeapon();
    if (active && (active.category === 'guided bomb' || active.guidance === 'laser' || active.guidance === 'gps' || active.guidance === 'GPS' || active.guidance === 'flir-tv')) {
      return active;
    }
    return this.weapons.find(w => w.category === 'guided bomb' || w.guidance === 'laser' || w.guidance === 'gps' || w.guidance === 'GPS' || w.guidance === 'flir-tv') || null;
  }

  /**
   * Resolves a FLIR pod / tactical map ground designation into a real world target.
   * A designation can point at a mobile unit, a destructible base structure (the static
   * map objectives) or a bare ground point picked from the terrain raycast.
   * @param {Object} gameState
   * @param {string|null} targetId
   * @returns {{kind: 'unit'|'structure'|'point', id: string|null, position: {x:number,y:number,z:number}}|null}
   */
  _resolveGroundDesignation(gameState, targetId) {
    if (targetId) {
      const unit = (gameState && gameState.getUnitById) ? gameState.getUnitById(targetId) : null;
      if (unit && unit.health > 0) {
        return { kind: 'unit', id: targetId, position: unit.position };
      }
      const structures = (gameState && gameState.baseManager) ? gameState.baseManager.structures : null;
      if (structures) {
        const structure = structures.find(s => s.id === targetId);
        if (structure && !structure.isDestroyed) {
          return { kind: 'structure', id: targetId, position: structure.position };
        }
      }
    }
    if (this.designatedGroundPos && Number.isFinite(this.designatedGroundPos.x)) {
      return { kind: 'point', id: null, position: this.designatedGroundPos };
    }
    return null;
  }

  getGuidedBombStatus(gameState) {
    const bomb = this.getEquippedGuidedBomb();
    if (!bomb || bomb.currentAmmo <= 0) {
      return { status: 'NO_GUIDED_BOMBS', isValid: false, message: 'INVALID: NO GUIDED BOMBS', bomb: null };
    }

    const targetIds = (this.selectedGroundTargets && this.selectedGroundTargets.length > 0)
      ? this.selectedGroundTargets
      : (this.designatedGroundTargetId ? [this.designatedGroundTargetId] : []);
    const hasGroundPos = Boolean(this.designatedGroundPos && Number.isFinite(this.designatedGroundPos.x));

    if (targetIds.length === 0 && !hasGroundPos) {
      return { status: 'NO_TARGET', isValid: false, message: 'SELECT GROUND TARGET [CLICK]', bomb, targetCount: 0 };
    }

    // Real aerodynamic glide release envelope: R_glide = H * (L/D) + V_ac * sqrt(2*H/g)
    const glideRatio = bomb.glideRatio || 4.5;
    const g = 14.0;
    const calcMaxGlide = (tgtY) => {
      const H = Math.max(1.0, (this.position.y > (tgtY || 0)) ? (this.position.y - (tgtY || 0)) : (this.position.y || 0));
      const tFall = Math.sqrt((2.0 * H) / g);
      return H * glideRatio + (this.speed || 0) * tFall;
    };
    const inRangeTargets = [];

    for (const tid of targetIds) {
      const resolved = this._resolveGroundDesignation(gameState, tid);
      if (resolved && resolved.kind !== 'point') {
        const dHoriz = Math.hypot(resolved.position.x - this.position.x, resolved.position.z - this.position.z);
        const maxGlideSim = calcMaxGlide(resolved.position.y);
        if (dHoriz <= maxGlideSim) {
          inRangeTargets.push({ id: tid, kind: resolved.kind, distSim: dHoriz, distMeters: Math.round(dHoriz) });
        }
      }
    }

    if (targetIds.length === 0 && hasGroundPos) {
      const dHoriz = Math.hypot(this.designatedGroundPos.x - this.position.x, this.designatedGroundPos.z - this.position.z);
      const maxGlideSim = calcMaxGlide(this.designatedGroundPos.y || 0);
      if (dHoriz <= maxGlideSim) {
        return {
          status: 'VALID',
          isValid: true,
          message: `IN RANGE [FIRE GUIDED BOMB] (${Math.round(dHoriz)}m)`,
          bomb,
          targetCount: 1,
          inRangeTargets: [{ id: null, distSim: dHoriz, distMeters: Math.round(dHoriz) }]
        };
      }
      return {
        status: 'OUT_OF_RANGE',
        isValid: false,
        message: `OUT OF RANGE (${Math.round(dHoriz)}m > ${Math.round(maxGlideSim)}m)`,
        bomb,
        targetCount: 1,
        distMeters: Math.round(dHoriz),
        maxRangeMeters: Math.round(maxGlideSim)
      };
    }

    if (inRangeTargets.length === 0) {
      const firstResolved = this._resolveGroundDesignation(gameState, targetIds[0]);
      const d = firstResolved ? Math.round(Math.hypot(firstResolved.position.x - this.position.x, firstResolved.position.z - this.position.z)) : 0;
      const maxGlideSim = calcMaxGlide(firstResolved ? firstResolved.position.y : 0);
      return {
        status: 'OUT_OF_RANGE',
        isValid: false,
        message: `OUT OF RANGE (${d}m > ${Math.round(maxGlideSim)}m)`,
        bomb,
        targetCount: targetIds.length,
        distMeters: d,
        maxRangeMeters: Math.round(maxGlideSim)
      };
    }

    return {
      status: 'VALID',
      isValid: true,
      message: `IN RANGE [FIRE GUIDED BOMB] (${inRangeTargets.length} TGT${inRangeTargets.length > 1 ? 'S' : ''})`,
      bomb,
      targetCount: targetIds.length,
      inRangeTargets
    };
  }

  getWeapons() {
    return this.weapons || [];
  }

  setDirectControlled(enabled) {
    this.isDirectControlled = Boolean(enabled);
    if (!this.isDirectControlled) {
      this.directCommand = null;
    }
  }

  applyDirectCommand(cmd, gameState = null) {
    this.directCommand = cmd;
    if (cmd) {
      this.isDirectControlled = true;
      if (cmd.reload) {
        this.reloadActiveWeapon();
      }
      if (cmd.ability1 || cmd.deployFlares) {
        this.triggerAbility('KeyX', gameState);
      }
      if (cmd.ability2) {
        this.triggerAbility('KeyZ', gameState);
      }
      if (cmd.ability3) {
        this.triggerAbility('KeyT', gameState);
      }
      if (this.type === 'fighter') {
        if (cmd.switchAam && !cmd.reload) {
          // Fallback if switchAam separate
          this.selectedAamIndex = (this.selectedAamIndex === 1) ? 2 : 1;
          this.selectWeapon(this.selectedAamIndex);
        }
      }
      if (cmd.cycleSecondary) {
        this.cycleSecondaryWeapon();
      } else if (cmd.selectedWeaponSlot !== undefined && cmd.selectedWeaponSlot !== null) {
        this.selectWeapon(cmd.selectedWeaponSlot - 1);
      } else if (cmd.selectedShellIndex !== undefined && cmd.selectedShellIndex !== null) {
        this.selectWeapon(cmd.selectedShellIndex - 1);
      }
      if (cmd.toggleGear) {
        this.toggleGear();
      }
      if (cmd.weaponCycleDelta) {
        this.cycleWeapon(cmd.weaponCycleDelta);
      }
    }
  }

  /**
   * Toggle landing gear state machine for aircraft (Key G)
   * @returns {boolean} true if gear state was toggled
   */
  toggleGear() {
    if (this.domain !== 'air' && this.type !== 'fighter' && this.type !== 'bomber') return false;
    if (this.hasGearModel === false) {
      this.noGearNoticeTimer = 2.5;
      return false;
    }
    this.isTakeoffPhase = false;
    if (this.gearState === 'DOWN' || this.gearState === 'EXTENDING') {
      this.gearState = 'RETRACTING';
    } else {
      this.gearState = 'EXTENDING';
    }
    return true;
  }

  deployFlares(gameState) {
    if (this.type !== 'fighter') return false;
    if (this.flares <= 0 || (this.flareCooldown && this.flareCooldown > 0)) return false;

    this.flares--;
    this.flareCooldown = 0.45;

    if (gameState && gameState.addFlare) {
      const cosP = Math.cos(this.pitch || 0);
      const fwdX = Math.sin(this.heading) * cosP;
      const fwdY = Math.sin(this.pitch || 0);
      const fwdZ = Math.cos(this.heading) * cosP;
      const rightX = Math.cos(this.heading);
      const rightZ = -Math.sin(this.heading);

      for (const side of [-1, 1]) {
        const spreadSpeed = 7.0;
        const backSpeed = 12.0;
        gameState.addFlare({
          id: `flare_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
          sourceUnitId: this.id,
          team: this.team,
          position: {
            x: this.position.x - fwdX * 2.2 + rightX * side * 0.9,
            y: this.position.y - 0.2,
            z: this.position.z - fwdZ * 2.2 + rightZ * side * 0.9
          },
          velocity: {
            x: -fwdX * backSpeed + rightX * side * spreadSpeed,
            y: -1.5,
            z: -fwdZ * backSpeed + rightZ * side * spreadSpeed
          },
          lifetime: 2.8,
          maxLifetime: 2.8
        });
      }
    }
    return true;
  }

  /**
   * Set a new movement target.
   * @param {number} x
   * @param {number} z
   */
  moveTo(x, z) {
    this.waypoints = [{ x, z }];
    this.targetPosition = { x, z };
  }

  setPath(waypoints) {
    if (Array.isArray(waypoints) && waypoints.length > 0) {
      this.waypoints = [...waypoints];
      this.targetPosition = { ...this.waypoints[0] };
    } else {
      this.waypoints = [];
      this.targetPosition = null;
    }
  }

  /**
   * Get active physics configuration for this unit type (data/physics.json)
   * Supports live tuning in-game without reload.
   */
  getEffectivePhysics() {
    return getPhysicsConfig(this.baseClass || this.type) || {};
  }

  /**
   * Check if a coordinate is valid for this unit's domain.
   * Domain rules:
   * - Tank: land only, under maximum slope (default <= 0.55)
   * - Ship: navigable water only (depth >= 4.0m)
   * - Fighter: air within playable bounds
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  canTraverse(x, z) {
    const activeMap = getActiveTerrainMap() || {};
    const bounds = activeMap.playableBounds;

    if (bounds) {
      if (bounds.type === 'circle') {
        const dist = Math.hypot(x, z);
        if (dist > bounds.radius) return false;
      } else {
        if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) {
          return false;
        }
      }
    } else {
      const bound = HALF_MAP - 3;
      if (Math.abs(x) > bound || Math.abs(z) > bound) {
        return false;
      }
    }

    if (this.domain === 'air') {
      return true;
    }

    const terrain = getTerrainAt(x, z);
    if (this.domain === 'land') {
      return terrain.isDrivable;
    }
    if (this.domain === 'sea') {
      return this.isShipFootprintValid(x, z, this.heading);
    }

    return false;
  }

  /**
   * Validate full hull perimeter footprint against coastline and water depth.
   * Ships sample 9 points along their real hull geometry (Bow, Shoulders, Mid, Quarters, Stern, Center).
   * A ship can NEVER enter land or water shallower than its draft margin.
   */
  isShipFootprintValid(candX, candZ, candHeading = this.heading) {
    if (this.domain !== 'sea') return true;

    // The carrier uses the real hull outline (data/carrier_hull.json) instead of
    // a coarse rectangle, so it cannot clip piers with its flight-deck overhang.
    if (this.type === 'uss_nimitz_cvn-68_aircraft_carrier' || this.modelId === 'uss_nimitz_cvn-68_aircraft_carrier') {
      if (!this._isCarrierHullValid(candX, candZ, candHeading)) return false;
    }

    const activeMap = getActiveTerrainMap() || {};
    const bounds = activeMap.playableBounds;
    if (bounds) {
      if (bounds.type === 'circle') {
        const dist = Math.hypot(candX, candZ);
        if (dist > bounds.radius) return false;
      } else {
        if (candX < bounds.minX || candX > bounds.maxX || candZ < bounds.minZ || candZ > bounds.maxZ) {
          return false;
        }
      }
    } else {
      const bound = HALF_MAP - 3;
      if (Math.abs(candX) > bound || Math.abs(candZ) > bound) {
        return false;
      }
    }

    const shipLen = this.length || (this.spec && this.spec.length) || 155.0;
    const shipWid = this.width || (this.spec && this.spec.width) || 20.0;
    const sinH = Math.sin(candHeading);
    const cosH = Math.cos(candHeading);

    const halfLen = shipLen * 0.48;
    const halfWid = shipWid * 0.48;
    const qLen = shipLen * 0.35;
    const qWid = shipWid * 0.40;

    const footprintOffsets = [
      { name: 'Bow', dx: 0, dz: halfLen },
      { name: 'BowPort', dx: -qWid, dz: qLen },
      { name: 'BowStarboard', dx: qWid, dz: qLen },
      { name: 'MidPort', dx: -halfWid, dz: 0 },
      { name: 'MidStarboard', dx: halfWid, dz: 0 },
      { name: 'SternPort', dx: -qWid, dz: -qLen },
      { name: 'SternStarboard', dx: qWid, dz: -qLen },
      { name: 'Stern', dx: 0, dz: -halfLen },
      { name: 'Center', dx: 0, dz: 0 }
    ];

    const hasWater = activeMap.hasWater !== false && activeMap.seaLevel !== null && activeMap.seaLevel !== undefined;
    const seaLevel = hasWater ? activeMap.seaLevel : 0.0;

    for (let i = 0; i < footprintOffsets.length; i++) {
      const pt = footprintOffsets[i];
      const wx = candX + sinH * pt.dz + cosH * pt.dx;
      const wz = candZ + cosH * pt.dz - sinH * pt.dx;

      const terr = getTerrainAt(wx, wz);
      if (!terr || terr.type === 'land' || terr.rawHeight >= (seaLevel - 0.25) || !terr.isNavigable) {
        return false;
      }
    }

    return true;
  }

  /**
   * Samples the real hull outline at the waterline against terrain and depth,
   * including the draft margin that the rectangle footprint cannot express.
   */
  _isCarrierHullValid(candX, candZ, candHeading) {
    const outline = carrierHullData && carrierHullData.outline;
    const activeMap = getActiveTerrainMap() || {};
    const hasWater = activeMap.hasWater !== false && activeMap.seaLevel !== null && activeMap.seaLevel !== undefined;
    const seaLevel = hasWater ? activeMap.seaLevel : 0.0;
    const shipLength = this.length || (this.spec && this.spec.length) || 332.8;
    const draft = this.draftRatio ? shipLength * this.draftRatio : (carrierHullData.draft || 11.3);
    const pointValid = (x, z) => {
      const terr = getTerrainAt(x, z);
      if (!terr || terr.type === 'land' || !terr.isNavigable) return false;
      if (terr.rawHeight >= (seaLevel - 0.25)) return false;
      // Never let the hull enter water shallower than its draft.
      if (terr.rawHeight > (seaLevel - draft)) return false;
      return true;
    };
    if (!outline || outline.length < 3) return pointValid(candX, candZ);
    const sinH = Math.sin(candHeading);
    const cosH = Math.cos(candHeading);
    const toWorld = (ox, oz) => [
      candX + sinH * oz + cosH * ox,
      candZ + cosH * oz - sinH * ox
    ];
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i];
      const b = outline[(i + 1) % outline.length];
      const [ax, az] = toWorld(a[0], a[1]);
      const [bx, bz] = toWorld(b[0], b[1]);
      if (!pointValid(ax, az)) return false;
      if (!pointValid((ax + bx) * 0.5, (az + bz) * 0.5)) return false;
    }
    return pointValid(candX, candZ);
  }

  _calculateHeightAndAttitude(x, z, time = 0, dt = 0.016) {
    if (this.domain === 'air') {
      const terrain = getTerrainAt(x, z);
      const surfaceH = terrain ? terrain.height : 0;
      const activeMap = getActiveTerrainMap() || {};
      const isBomberUnit = (this.type === 'bomber' || this.baseClass === 'bomber');
      const fallbackCeiling = isBomberUnit ? 4000.0 : 450.0;
      const ceiling = Math.max(activeMap.playableBounds?.flightCeiling || 0, this.flightCeiling || fallbackCeiling);

      // If aircraft is on ground with landing gear down on runway
      if (this.gearState === 'DOWN' && this.isTakeoffPhase) {
        const gearOffset = (this.groundOffset !== undefined) ? this.groundOffset : (this.type === 'bomber' ? 0.35 : 0.12);
        const targetY = surfaceH + gearOffset;
        return { y: this.isDirectControlled ? this.position.y : targetY, pitch: this.pitch || 0, roll: this.roll || 0 };
      }

      const defaultCruise = isBomberUnit ? (this.airCruisingAltitude || 3000.0) : 55.0;
      const targetAltitude = (this.target && this.target.domain === 'air' && this.target.position)
        ? this.target.position.y
        : (this.airCruisingAltitude || (surfaceH + defaultCruise));
      const minClearance = isBomberUnit ? 45.0 : 25.0;
      const cruiseY = Math.min(ceiling - 5.0, Math.max(surfaceH + minClearance, targetAltitude));
      return { y: this.isDirectControlled ? this.position.y : cruiseY, pitch: this.pitch || 0, roll: this.roll || 0 };
    }

    if (this.domain === 'sea') {
      // 4 points on the ship (bow, stern, port, starboard) derived from real scaled bounding box (METERS_PER_UNIT = 1.0)
      const sinH = Math.sin(this.heading);
      const cosH = Math.cos(this.heading);
      const shipLen = this.length || (this.spec && this.spec.length) || 155.0;
      const shipWid = this.width || (this.spec && this.spec.width) || 20.0;
      const halfLen = shipLen * 0.45;
      const halfWid = shipWid * 0.45;

      const pBow = { x: x + sinH * halfLen, z: z + cosH * halfLen };
      const pStern = { x: x - sinH * halfLen, z: z - cosH * halfLen };
      const pPort = { x: x - cosH * halfWid, z: z + sinH * halfWid };
      const pStbd = { x: x + cosH * halfWid, z: z - sinH * halfWid };

      const hBow = getWaterHeight(pBow.x, pBow.z, time);
      const hStern = getWaterHeight(pStern.x, pStern.z, time);
      const hPort = getWaterHeight(pPort.x, pPort.z, time);
      const hStbd = getWaterHeight(pStbd.x, pStbd.z, time);

      const avgH = (hBow + hStern + hPort + hStbd) * 0.25;
      const targetY = avgH + (this.waterlineOffset || 0);

      // Pitch & Roll with exact Three.js sign convention:
      // In Three.js: positive X rotation pitches nose DOWN; negative X rotation pitches nose UP.
      // If hBow > hStern (nose up), pitch is negative.
      const rawPitch = Math.atan2(hStern - hBow, halfLen * 2);
      // If hStbd > hPort (starboard up), rolls left (positive Z rotation).
      const rawRoll = Math.atan2(hStbd - hPort, halfWid * 2);

      // Tunable clamping from data/physics.json: gentle wave pitch and roll based on ship displacement
      const phys = this.getEffectivePhysics();
      const waveResp = phys.waveResponse || {};
      const isMassiveShip = (this.length > 200 || this.type === 'uss_nimitz_cvn-68_aircraft_carrier' || this.baseClass === 'carrier' || this.type === 'charles_de_gaulle_aircraft_carrier');
      // Realistic naval pitch and roll limits: max 5.0 deg pitch, 10.0 deg roll for frigates/destroyers; 1.5 deg pitch, 3.0 deg roll for carrier
      const maxPitch = (isMassiveShip ? 1.5 : (waveResp.pitchClampDeg !== undefined ? Math.min(5.0, waveResp.pitchClampDeg) : 5.0)) * Math.PI / 180;
      const maxRoll = (isMassiveShip ? 3.0 : (waveResp.rollClampDeg !== undefined ? Math.min(10.0, waveResp.rollClampDeg) : 10.0)) * Math.PI / 180;
      const targetPitch = Math.max(-maxPitch, Math.min(maxPitch, rawPitch));
      const targetRoll = Math.max(-maxRoll, Math.min(maxRoll, rawRoll));

      // Damped smoothing
      const damp = Math.min(1, dt * (isMassiveShip ? 1.5 : (waveResp.wavePitchDamping || 4.0)));
      const currentY = (this.position && this.hasSnappedWater) ? this.position.y : targetY;
      const y = currentY + (targetY - currentY) * damp;
      this.hasSnappedWater = true;
      const pitch = (this.pitch || 0) + (targetPitch - (this.pitch || 0)) * damp;
      const roll = (this.roll || 0) + (targetRoll - (this.roll || 0)) * damp;

      if (!this._cachedContactPoints) {
        this._cachedContactPoints = [
          { name: 'Bow', x: 0, y: 0, z: 0 },
          { name: 'Stern', x: 0, y: 0, z: 0 },
          { name: 'Port', x: 0, y: 0, z: 0 },
          { name: 'Starboard', x: 0, y: 0, z: 0 }
        ];
      }
      this._cachedContactPoints[0].x = pBow.x; this._cachedContactPoints[0].y = hBow; this._cachedContactPoints[0].z = pBow.z;
      this._cachedContactPoints[1].x = pStern.x; this._cachedContactPoints[1].y = hStern; this._cachedContactPoints[1].z = pStern.z;
      this._cachedContactPoints[2].x = pPort.x; this._cachedContactPoints[2].y = hPort; this._cachedContactPoints[2].z = pPort.z;
      this._cachedContactPoints[3].x = pStbd.x; this._cachedContactPoints[3].y = hStbd; this._cachedContactPoints[3].z = pStbd.z;
      this.contactPoints = this._cachedContactPoints;

      return { y, pitch, roll };
    }

    if (this.domain === 'land') {
      // 7 points under tracks/wheels (front-left, front-right, mid-left, mid-right, rear-left, rear-right, center)
      const sinH = Math.sin(this.heading);
      const cosH = Math.cos(this.heading);
      const halfLen = this.isSam ? 5.2 : 3.8;
      const halfWid = this.isSam ? 1.5 : 1.7;

      const fwdX = sinH * halfLen;
      const fwdZ = cosH * halfLen;
      const rgtX = cosH * halfWid;
      const rgtZ = -sinH * halfWid;

      const pFL = { x: x + fwdX - rgtX, z: z + fwdZ - rgtZ };
      const pFR = { x: x + fwdX + rgtX, z: z + fwdZ + rgtZ };
      const pML = { x: x - rgtX, z: z - rgtZ };
      const pMR = { x: x + rgtX, z: z + rgtZ };
      const pRL = { x: x - fwdX - rgtX, z: z - fwdZ - rgtZ };
      const pRR = { x: x - fwdX + rgtX, z: z - fwdZ + rgtZ };
      const pCenter = { x, z };

      const hFL = getTerrainHeight(pFL.x, pFL.z);
      const hFR = getTerrainHeight(pFR.x, pFR.z);
      const hML = getTerrainHeight(pML.x, pML.z);
      const hMR = getTerrainHeight(pMR.x, pMR.z);
      const hRL = getTerrainHeight(pRL.x, pRL.z);
      const hRR = getTerrainHeight(pRR.x, pRR.z);
      const hCenter = getTerrainHeight(pCenter.x, pCenter.z);

      // Terrain normal alignment:
      // Front vs rear pitch (negative X rotation pitches nose UP in Three.js)
      const frontH = (hFL + hFR) * 0.5;
      const rearH = (hRL + hRR) * 0.5;
      const targetPitch = Math.atan2(rearH - frontH, halfLen * 2);

      // Left vs right roll (positive Z rotation rolls left in Three.js)
      const leftH = (hFL + hML + hRL) / 3.0;
      const rightH = (hFR + hMR + hRR) / 3.0;
      const targetRoll = Math.atan2(rightH - leftH, halfWid * 2);

      // Solve target height Y so that all 7 contact points sit flush with terrain
      // Corner height relative to vehicle center after pitch/roll rotation:
      const gOffset = (this.groundOffset !== undefined && this.groundOffset >= 1.0) ? this.groundOffset : 2.0;
      const rideHeight = 0.04; // 4cm ride clearance above ground

      const dyFL = -Math.sin(targetPitch) * halfLen - Math.sin(targetRoll) * halfWid - gOffset;
      const dyFR = -Math.sin(targetPitch) * halfLen + Math.sin(targetRoll) * halfWid - gOffset;
      const dyML = -Math.sin(targetRoll) * halfWid - gOffset;
      const dyMR = Math.sin(targetRoll) * halfWid - gOffset;
      const dyRL = Math.sin(targetPitch) * halfLen - Math.sin(targetRoll) * halfWid - gOffset;
      const dyRR = Math.sin(targetPitch) * halfLen + Math.sin(targetRoll) * halfWid - gOffset;
      const dyCenter = -gOffset;

      const yFL = hFL - dyFL + rideHeight;
      const yFR = hFR - dyFR + rideHeight;
      const yML = hML - dyML + rideHeight;
      const yMR = hMR - dyMR + rideHeight;
      const yRL = hRL - dyRL + rideHeight;
      const yRR = hRR - dyRR + rideHeight;
      const yCenter = hCenter - dyCenter + rideHeight;

      // targetY is the maximum required pivot height so NO point penetrates the ground, even over ridges
      const targetY = Math.max(yFL, yFR, yML, yMR, yRL, yRR, yCenter);

      if (!this.hasSnappedGround) {
        this.hasSnappedGround = true;
        this.contactPoints = [
          { name: 'FL', x: pFL.x, y: hFL, z: pFL.z, dx: -halfWid, dz: halfLen },
          { name: 'FR', x: pFR.x, y: hFR, z: pFR.z, dx: halfWid, dz: halfLen },
          { name: 'ML', x: pML.x, y: hML, z: pML.z, dx: -halfWid, dz: 0 },
          { name: 'MR', x: pMR.x, y: hMR, z: pMR.z, dx: halfWid, dz: 0 },
          { name: 'RL', x: pRL.x, y: hRL, z: pRL.z, dx: -halfWid, dz: -halfLen },
          { name: 'RR', x: pRR.x, y: hRR, z: pRR.z, dx: halfWid, dz: -halfLen },
          { name: 'Center', x: pCenter.x, y: hCenter, z: pCenter.z, dx: 0, dz: 0 }
        ];
        return { y: targetY, pitch: targetPitch, roll: targetRoll };
      }

      // Damped smoothing using suspension stiffness
      const phys = this.getEffectivePhysics();
      const stiff = phys.suspensionStiffness || this.suspensionStiffness || 26.0;
      const damp = Math.min(1, dt * (stiff * 0.38));
      const currentY = (this.position && this.hasSnappedGround) ? this.position.y : targetY;
      const y = currentY + (targetY - currentY) * damp;
      const pitch = (this.pitch || 0) + (targetPitch - (this.pitch || 0)) * damp;
      const roll = (this.roll || 0) + (targetRoll - (this.roll || 0)) * damp;

      this.contactPoints = [
        { name: 'FL', x: pFL.x, y: hFL, z: pFL.z, dx: -halfWid, dz: halfLen },
        { name: 'FR', x: pFR.x, y: hFR, z: pFR.z, dx: halfWid, dz: halfLen },
        { name: 'ML', x: pML.x, y: hML, z: pML.z, dx: -halfWid, dz: 0 },
        { name: 'MR', x: pMR.x, y: hMR, z: pMR.z, dx: halfWid, dz: 0 },
        { name: 'RL', x: pRL.x, y: hRL, z: pRL.z, dx: -halfWid, dz: -halfLen },
        { name: 'RR', x: pRR.x, y: hRR, z: pRR.z, dx: halfWid, dz: -halfLen },
        { name: 'Center', x: pCenter.x, y: hCenter, z: pCenter.z, dx: 0, dz: 0 }
      ];

      return { y, pitch, roll };
    }

    const terrain = getTerrainAt(x, z);
    return { y: terrain.height, pitch: 0, roll: 0 };
  }

  _calculateHeight(x, z, time = 0) {
    return this._calculateHeightAndAttitude(x, z, time, 0.016).y;
  }

  _applyNanGuard() {
    let nanFields = [];
    if (isNaN(this.position.x) || !isFinite(this.position.x)) nanFields.push(`pos.x=${this.position.x}`);
    if (isNaN(this.position.y) || !isFinite(this.position.y)) nanFields.push(`pos.y=${this.position.y}`);
    if (isNaN(this.position.z) || !isFinite(this.position.z)) nanFields.push(`pos.z=${this.position.z}`);
    if (isNaN(this.heading)) nanFields.push(`heading=${this.heading}`);
    if (isNaN(this.pitch)) nanFields.push(`pitch=${this.pitch}`);
    if (isNaN(this.roll)) nanFields.push(`roll=${this.roll}`);
    if (isNaN(this.speed)) nanFields.push(`speed=${this.speed}`);
    if (this.quaternion) {
      if (isNaN(this.quaternion.x)) nanFields.push(`quat.x=${this.quaternion.x}`);
      if (isNaN(this.quaternion.y)) nanFields.push(`quat.y=${this.quaternion.y}`);
      if (isNaN(this.quaternion.z)) nanFields.push(`quat.z=${this.quaternion.z}`);
      if (isNaN(this.quaternion.w)) nanFields.push(`quat.w=${this.quaternion.w}`);
    }

    if (nanFields.length > 0) {
      console.warn(`[NaN Guard] Unit ${this.id} (${this.type}) NaN detected: ${nanFields.join(', ')}`);
      if (this._lastValidState) {
        this.position.x = this._lastValidState.x;
        this.position.y = this._lastValidState.y;
        this.position.z = this._lastValidState.z;
        this.heading = this._lastValidState.heading;
        this.pitch = this._lastValidState.pitch;
        this.roll = this._lastValidState.roll;
        this.speed = this._lastValidState.speed;
        if (this._lastValidState.quat && this.quaternion) {
          this.quaternion.x = this._lastValidState.quat.x;
          this.quaternion.y = this._lastValidState.quat.y;
          this.quaternion.z = this._lastValidState.quat.z;
          this.quaternion.w = this._lastValidState.quat.w;
        }
      } else {
        this.position.y = Math.max(0, this.position.y || 0);
        this.speed = 0;
        this.heading = 0;
        this.pitch = 0;
        this.roll = 0;
        if (this.quaternion) {
          this.quaternion = { x: 0, y: 0, z: 0, w: 1 };
        }
      }
    } else {
      this._lastValidState = {
        x: this.position.x,
        y: this.position.y,
        z: this.position.z,
        heading: this.heading,
        pitch: this.pitch,
        roll: this.roll,
        speed: this.speed,
        quat: this.quaternion ? { ...this.quaternion } : null
      };
    }
  }

  /**
   * Simulation tick update (called by fixed timestep loop)
   * @param {number} dt - delta time in seconds
   * @param {import('./gameState.js').GameState} [gameState]
   */
  _updateWeaponsAndAbilities(dt, gameState) {
    // 30-Second Opening Deployment Grace Period: Weapons disabled
    if (gameState && gameState.time < 30.0 && this.directCommand) {
      this.directCommand.primaryFire = false;
      this.directCommand.fireSecondary = false;
      this.directCommand.dropAirToGround = false;
    }

    // 1. Resupply zone status check
    if (gameState && gameState.isUnitInResupplyZone) {
      this.isInResupplyZone = gameState.isUnitInResupplyZone(this);
    }

    // 2. Vehicle Abilities update
    if (this.abilities) {
      for (const ab of this.abilities) {
        ab.update(dt, gameState);
      }
    }

    // 3. Cooldown Timers
    if (this.attackCooldownTimer > 0) {
      this.attackCooldownTimer = Math.max(0, this.attackCooldownTimer - dt);
    }
    if (this.noTargetWarningTimer > 0) {
      this.noTargetWarningTimer = Math.max(0, this.noTargetWarningTimer - dt);
    }
    if (this.secondaryCooldownTimer > 0) {
      this.secondaryCooldownTimer = Math.max(0, this.secondaryCooldownTimer - dt);
    }
    if (this.missileCooldownTimer > 0) {
      this.missileCooldownTimer = Math.max(0, this.missileCooldownTimer - dt);
    }
    if (this.coaxCooldownTimer > 0) {
      this.coaxCooldownTimer = Math.max(0, this.coaxCooldownTimer - dt);
    }

    // 4. Weapons & Shared Reload State Machine update
    if (this.weapons) {
      const currentTarget = (this.targetEnemyId && gameState && gameState.getUnitById) ? gameState.getUnitById(this.targetEnemyId) : null;
      const aimHeading = (this.turretYaw !== undefined ? this.turretYaw : this.heading);
      for (const w of this.weapons) {
        w.update(dt, currentTarget, this.position, aimHeading, this.isInResupplyZone);
      }
      const activeW = this.getActiveWeapon();
      if (activeW) {
        this.ammo = activeW.currentAmmo;
        this.maxAmmo = activeW.maxAmmo;
      }
    }
  }

  update(dt, gameState) {
    if (this.health <= 0) return;

    // Spawn Protection Countdown & Boundary Break Check
    if (this.isSpawnProtected) {
      this.spawnProtectionTime = (this.spawnProtectionTime || 6.0) - dt;
      if (this.spawnProtectionTime <= 0) {
        this.isSpawnProtected = false;
        this.spawnProtectionTime = 0;
      }
      if (this.spawnOrigin) {
        const d = Math.hypot(this.position.x - this.spawnOrigin.x, this.position.z - this.spawnOrigin.z);
        if (d > 35.0) {
          this.isSpawnProtected = false;
          this.spawnProtectionTime = 0;
        }
      }
    }

    // Sensor warmup countdown
    if (this.sensorWarmupTime > 0) {
      this.sensorWarmupTime = Math.max(0, this.sensorWarmupTime - dt);
    }

    // Sensor, Radar & Electronic Warfare Simulation Tick
    if (gameState) {
      updateUnitSensors(this, dt, gameState);
      if (this.isDirectControlled) {
        const isLockReq = this.directCommand ? Boolean(this.directCommand.radarLock) : false;
        updateLockStateMachine(this, dt, gameState, isLockReq);
      }
    }

    // Advance weapons, reload state machine, resupply and vehicle abilities
    this._updateWeaponsAndAbilities(dt, gameState);

    if (this.isDirectControlled && this.directCommand) {
      const isTank = (this.type === 'tank' || this.baseClass === 'tank');
      const isShip = (this.type === 'ship' || this.baseClass === 'ship' || this.domain === 'sea');
      const isAir = (this.domain === 'air' || this.type === 'fighter' || this.type === 'bomber' || this.baseClass === 'fighter' || this.baseClass === 'bomber');
      const isSamUnit = (this.isSam || this.baseClass === 'sam_long' || this.baseClass === 'sam_medium');

      if (isTank && !isSamUnit) {
        this._updateTankDirectPhysics(dt, gameState);
        this._updateDirectTurret(dt);
        this._updateDirectShooting(dt, gameState);
      } else if (isShip) {
        this._updateShipDirectPhysics(dt, gameState);
        this._updateShipTurrets(dt);
        this._updateShipShooting(dt, gameState);
      } else if (isAir) {
        this._updateFighterDirectPhysics(dt, gameState);
        this._updateFighterGuns(dt, gameState);
      } else if (isSamUnit) {
        this._updateTankDirectPhysics(dt, gameState);
        this._updateDirectTurret(dt);
        this._updateSamDirectControl(dt, gameState);
      } else {
        this._updateDirectTurret(dt);
        this._updateDirectShooting(dt, gameState);
      }
      this._applyNanGuard();
      return;
    }

    // 1. Determine steering & target direction
    let targetAngle = this.heading;
    let distanceToTarget = 0;
    const hasTarget = this.targetPosition !== null;

    if (hasTarget) {
      const dx = this.targetPosition.x - this.position.x;
      const dz = this.targetPosition.z - this.position.z;
      distanceToTarget = Math.hypot(dx, dz);
      targetAngle = Math.atan2(dx, dz);
    }

    // 2. Curved Steering with Angular Acceleration & Deceleration (No Snapping)
    let desiredOmega = 0;
    if (hasTarget || (this.domain === 'air' && this.targetPosition)) {
      let angleDiff = normalizeAngle(targetAngle - this.heading);

      // Smooth lead-pursuit turn rate
      desiredOmega = Math.sign(angleDiff) * Math.min(this.turnRate, Math.abs(angleDiff) * 3.2);

      if (this.isSam) {
        if (Math.abs(this.speed) < 0.08) {
          desiredOmega = 0;
          this.angularVelocity = 0;
        } else {
          const wheelbase = (this.type === 's-400' || this.baseClass === 'sam_long') ? 6.8 : 5.8;
          const maxOmega = (Math.abs(this.speed) / wheelbase) * Math.tan(0.524);
          desiredOmega = Math.max(-maxOmega, Math.min(maxOmega, desiredOmega));
        }
      }
      const turnAccel = Math.abs(desiredOmega) > Math.abs(this.angularVelocity) ? this.turnAcceleration : this.turnDeceleration;
      const omegaDiff = desiredOmega - this.angularVelocity;
      this.angularVelocity += Math.sign(omegaDiff) * Math.min(Math.abs(omegaDiff), turnAccel * dt);
    } else {
      // Ease out angular velocity to zero when heading straight
      const decelStep = this.turnDeceleration * dt;
      if (this.angularVelocity > 0) this.angularVelocity = Math.max(0, this.angularVelocity - decelStep);
      else if (this.angularVelocity < 0) this.angularVelocity = Math.min(0, this.angularVelocity + decelStep);
    }

    this.heading = normalizeAngle(this.heading + this.angularVelocity * dt);

    // 3. Speed Easing: Curved Path Slowdown & Stopping Distance (Inertia)
    let angleDiffToTarget = 0;
    if (hasTarget) {
      angleDiffToTarget = normalizeAngle(targetAngle - this.heading);
    }

    const curveSpeedFactor = hasTarget ? Math.max(0.35, 1.0 - (Math.abs(angleDiffToTarget) / Math.PI) * this.turnSlowdownFactor) : 1.0;
    const stoppingDistance = (this.speed * this.speed) / (2 * Math.max(0.5, this.deceleration));
    const arrivalRadius = this.arrivalRadius;

    let targetSpeed = 0;
    if (hasTarget) {
      if (distanceToTarget <= arrivalRadius) {
        if (this.waypoints && this.waypoints.length > 1) {
          this.waypoints.shift();
          this.targetPosition = { ...this.waypoints[0] };
        } else {
          this.waypoints = [];
          if (this.domain !== 'air') {
            targetSpeed = 0;
            if (this.speed < 0.25) {
              this.targetPosition = null;
              this.speed = 0;
            }
          } else {
            this.targetPosition = null;
            targetSpeed = this.minSpeed;
          }
        }
      } else if (distanceToTarget < stoppingDistance * 1.6 && this.domain !== 'air') {
        // Smoothly ease down speed as approaching target
        const approachRatio = Math.max(0.05, distanceToTarget / (stoppingDistance * 1.6));
        targetSpeed = this.maxSpeed * approachRatio * curveSpeedFactor;
      } else {
        targetSpeed = this.maxSpeed * curveSpeedFactor;
      }
    } else if (this.domain === 'air') {
      targetSpeed = this.minSpeed;
    } else {
      targetSpeed = 0;
    }

    if (this.domain === 'air') {
      targetSpeed = Math.max(this.minSpeed, targetSpeed);
    }

    // Linear Acceleration and Deceleration
    if (this.speed < targetSpeed) {
      let accelRate = this.acceleration;
      if (this.type === 'tank' && this.speed < 2.0) {
        accelRate *= Math.min(1.0, this.startTorqueFactor + this.speed * 0.35);
      }
      this.speed = Math.min(targetSpeed, this.speed + accelRate * dt);
    } else if (this.speed > targetSpeed) {
      this.speed = Math.max(targetSpeed, this.speed - this.deceleration * dt);
    }

    // Enforce minSpeed rule (fighter cannot stop)
    if (this.speed < this.minSpeed) {
      this.speed = this.minSpeed;
    }

    // 4. Movement & collision/boundary sliding
    if (this.speed > 0.001) {
      const forwardX = Math.sin(this.heading);
      const forwardZ = Math.cos(this.heading);

      const deltaX = forwardX * this.speed * dt;
      const deltaZ = forwardZ * this.speed * dt;

      const nextX = this.position.x + deltaX;
      const nextZ = this.position.z + deltaZ;

      // Check full step
      if (this.canTraverse(nextX, nextZ)) {
        this.position.x = nextX;
        this.position.z = nextZ;
      } else {
        // Forbidden zone hit: attempt sliding along borders
        if (this.domain === 'sea') {
          const impactSpeed = Math.abs(this.speed);
          if (impactSpeed > 0.35) {
            const dmg = Math.max(5, Math.round(impactSpeed * 20.0));
            this.takeDamage(dmg);
            this.groundedTimer = 2.5;
            this.groundedMessage = `⚠️ GROUNDED! HULL IMPACT DAMAGE: -${dmg} HP`;
          }
        }

        let slid = false;
        const curX = this.position.x;
        const curZ = this.position.z;

        const canSlideX = this.canTraverse(nextX, curZ);
        const canSlideZ = this.canTraverse(curX, nextZ);

        if (canSlideX && !canSlideZ) {
          this.position.x = nextX;
          slid = true;
        } else if (canSlideZ && !canSlideX) {
          this.position.z = nextZ;
          slid = true;
        } else if (canSlideX && canSlideZ) {
          if (Math.abs(deltaX) >= Math.abs(deltaZ)) {
            this.position.x = nextX;
          } else {
            this.position.z = nextZ;
          }
          slid = true;
        }

        // Tangential angular deflection if direct axis-aligned slide is blocked (diagonal slope / coast)
        if (!slid && this.domain !== 'air') {
          const angles = [0.44, -0.44, 0.87, -0.87, 1.31, -1.31, 1.57, -1.57];
          for (const da of angles) {
            const defHeading = this.heading + da;
            const defX = curX + Math.sin(defHeading) * this.speed * dt;
            const defZ = curZ + Math.cos(defHeading) * this.speed * dt;
            if (this.canTraverse(defX, defZ)) {
              this.position.x = defX;
              this.position.z = defZ;
              this.heading = normalizeAngle(this.heading + da * dt * 3.5);
              slid = true;
              break;
            }
          }
        }

        // If completely blocked and surface unit, advance to next waypoint or ease speed, preserving targetPosition
        if (!slid && this.domain !== 'air') {
          this.speed = Math.max(0, this.speed - this.deceleration * 2.0 * dt);
          if (this.waypoints && this.waypoints.length > 1) {
            this.waypoints.shift();
            this.targetPosition = { ...this.waypoints[0] };
          }
        } else if (this.domain === 'air') {
          // If air unit ever approaches map bounds, gently deflect heading inward
          const activeMap = getActiveTerrainMap() || {};
          const bounds = activeMap.playableBounds;
          if (bounds) {
            if (bounds.type === 'circle') {
              if (Math.hypot(this.position.x, this.position.z) >= bounds.warningRadius) {
                const toCenter = Math.atan2(-this.position.x, -this.position.z);
                this.heading += (toCenter - this.heading) * dt * 2.0;
              }
            } else {
              const m = bounds.warningMargin || 120;
              if (this.position.x < bounds.minX + m || this.position.x > bounds.maxX - m ||
                  this.position.z < bounds.minZ + m || this.position.z > bounds.maxZ - m) {
                const toCenter = Math.atan2(-this.position.x, -this.position.z);
                this.heading += (toCenter - this.heading) * dt * 2.0;
              }
            }
          }
        }
      }
    }

    // 5. Update Y position & Dynamic Attitude according to domain
    const simTime = (gameState && gameState.time !== undefined) ? gameState.time : 0;
    const att = this._calculateHeightAndAttitude(this.position.x, this.position.z, simTime, dt);

    if (this.type === 'tank' || this.baseClass === 'tank' || this.domain === 'land') {
      // Dynamic hull pitch on acceleration & braking (Squat & Dive <= 1.5 deg)
      const currentAccel = (this.speed - (this.prevSpeed !== undefined ? this.prevSpeed : this.speed)) / Math.max(0.0001, dt);
      this.prevSpeed = this.speed;
      const maxSquatRad = 1.5 * Math.PI / 180; // 0.02618 rad
      const targetPitchDyn = currentAccel > 0
        ? -Math.min(maxSquatRad, currentAccel * 0.0018)
        : Math.min(maxSquatRad, Math.abs(currentAccel) * 0.0022);

      const springK = 18.0;
      const dampingK = 6.0;
      this.pitchSpringVel += ((targetPitchDyn - this.pitchDynamic) * springK - this.pitchSpringVel * dampingK) * dt;
      this.pitchDynamic += this.pitchSpringVel * dt;
      this.pitchDynamic = Math.max(-maxSquatRad, Math.min(maxSquatRad, this.pitchDynamic));

      // Suspension bounce over terrain slope changes
      const bumpSpeed = (att.y - (this.prevGroundY || att.y)) / Math.max(0.0001, dt);
      this.prevGroundY = att.y;
      const bumpImpulse = -Math.max(-2.5, Math.min(2.5, bumpSpeed)) * this.bumpBounceFactor;
      this.bounceVel += (bumpImpulse * springK - this.bounceVel * dampingK) * dt;
      this.suspensionBounce += this.bounceVel * dt;
      this.suspensionBounce = Math.max(-0.25, Math.min(0.25, this.suspensionBounce));

      this.position.y = att.y + this.suspensionBounce;
      this.pitch = att.pitch + this.pitchDynamic;
      this.roll = att.roll;

      // Post-attitude Safety Floor Invariant:
      // Guarantee that neither suspension bounce nor dynamic pitch squat can ever force any contact point underground
      const gOff = (this.groundOffset !== undefined && this.groundOffset >= 1.0) ? this.groundOffset : 2.0;
      const rideHeight = 0.04;
      let maxPen = 0;
      if (this.contactPoints) {
        for (const pt of this.contactPoints) {
          const dy = -Math.sin(this.pitch) * pt.dz + Math.sin(this.roll) * pt.dx - gOff;
          const ptWorldY = this.position.y + dy;
          const clr = ptWorldY - pt.y;
          const pen = -clr;
          if (pen > maxPen) maxPen = pen;
          if (clr < rideHeight) {
            this.position.y += (rideHeight - clr);
          }
        }
      }
      this.currentPenetration = Math.max(0, maxPen);

    } else if (this.domain === 'air' || this.type === 'fighter' || this.type === 'bomber' || this.baseClass === 'fighter' || this.baseClass === 'bomber') {
      // Banking proportional to turn rate
      const bankTarget = -this.angularVelocity * this.bankingFactor;
      this.roll += (bankTarget - this.roll) * (1 - Math.exp(-this.rollDamping * dt));

      // Light aerodynamic buffet near stall
      if (this.speed < this.minSpeed * 1.15) {
        const stallRatio = Math.max(0, (this.minSpeed * 1.15 - this.speed) / (this.minSpeed * 0.4));
        const buffet = Math.sin(simTime * this.stallBuffetFrequency) * this.stallBuffetAmplitude * stallRatio;
        this.pitch = att.pitch + buffet;
        this.roll += buffet * 0.6;
      } else {
        this.pitch = att.pitch;
      }
      this.position.y = att.y;

      // Landing gear auto-retract after takeoff in RTS / AI mode
      const terrainHRts = getTerrainHeight(this.position.x, this.position.z) || 0;
      const altAboveGroundRts = Math.max(0, this.position.y - terrainHRts);
      if (this.isTakeoffPhase && this.gearState === 'DOWN' && (this.speed > 18.0 || altAboveGroundRts > 12.0)) {
        this.gearState = 'RETRACTING';
        this.isTakeoffPhase = false;
      }
      if (this.gearState === 'RETRACTING') {
        this.gearProgress = Math.min(1.0, (this.gearProgress !== undefined ? this.gearProgress : 0.0) + dt * 1.6);
        if (this.gearProgress >= 1.0) this.gearState = 'UP';
      } else if (this.gearState === 'EXTENDING') {
        this.gearProgress = Math.max(0.0, (this.gearProgress !== undefined ? this.gearProgress : 1.0) - dt * 1.6);
        if (this.gearProgress <= 0.0) this.gearState = 'DOWN';
      }
      const gearDownRts = 1.0 - (this.gearProgress !== undefined ? this.gearProgress : (this.gearState === 'UP' ? 1.0 : 0.0));
      this.gearOverspeed = (this.speed > (this.gearMaxSpeed || 28.0) && gearDownRts > 0.15);

      // Bomb bay doors timer in RTS / AI mode
      if (this.bayDoorTimer > 0) {
        this.bayDoorTimer -= dt;
        this.bayDoorFactor = Math.min(1.0, (this.bayDoorFactor || 0.0) + dt * 4.0);
        this.bayDoorOpen = true;
      } else {
        this.bayDoorFactor = Math.max(0.0, (this.bayDoorFactor || 0.0) - dt * 2.0);
        this.bayDoorOpen = (this.bayDoorFactor > 0.01);
      }

      // Sync quaternion for AI fighter
      const qYaw = quatFromAxisAngle(0, 1, 0, this.heading);
      const qPitch = quatFromAxisAngle(1, 0, 0, this.pitch);
      const qRoll = quatFromAxisAngle(0, 0, 1, this.roll);
      this.quaternion = quatNormalize(quatMultiply(qYaw, quatMultiply(qPitch, qRoll)));

    } else if (this.type === 'ship' || this.baseClass === 'ship' || this.domain === 'sea') {
      // Hull roll (heel) into turns proportional to turn rate and speed
      const speedRatio = Math.abs(this.speed) / Math.max(0.1, this.maxSpeed);
      const heelTarget = -this.angularVelocity * speedRatio * this.shipHeelFactor;
      this.rollDynamic += (heelTarget - this.rollDynamic) * (1 - Math.exp(-this.shipHeelDamping * dt));
      this.position.y = att.y;
      this.pitch = att.pitch;
      const combinedRoll = att.roll + this.rollDynamic;
      const maxRoll = 12 * Math.PI / 180;
      this.roll = Math.max(-maxRoll, Math.min(maxRoll, combinedRoll));

    } else {
      this.position.y = att.y;
      this.pitch = att.pitch;
      this.roll = att.roll;
    }

    // Suppression and crew status
    if (this.suppressionTimer > 0) {
      this.suppressionTimer = Math.max(0, this.suppressionTimer - dt);
      this.accuracyVarianceBonus = 0.25;
    } else {
      this.accuracyVarianceBonus = 0;
    }

    // Ship progressive flooding damage if hull is destroyed & secondary AA defense
    if ((this.type === 'ship' || this.baseClass === 'ship' || this.domain === 'sea') && this.compartments) {
      const hullComp = this.compartments.find(c => c.id === 'hull');
      if (hullComp && hullComp.currentHp <= 0) {
        this.floodingDamageTimer = (this.floodingDamageTimer || 0) + dt;
        if (this.floodingDamageTimer >= 1.0) {
          this.floodingDamageTimer = 0;
          this.health = Math.max(0, this.health - 2); // 2 HP/sec progressive flooding
        }
      }
      this._updateShipAntiAir(dt, gameState);
    }

    if (gameState && gameState.getUnits) {
      if (this.isSam) {
        this._updateSamCombat(dt, gameState);
      } else {
        this._updateCombat(dt, gameState);
      }
    }
    this._applyNanGuard();
  }

  _updateCombat(dt, gameState) {
    if (this.health <= 0) return;
    const isOpeningGrace = (gameState && gameState.time !== undefined && gameState.time < 12.0);

    // 0. AI Tactical Reload, Countermeasures & Abilities
    if (this.team !== 'player' || !gameState?.directControlUnit || gameState.directControlUnit.id !== this.id) {
      // Auto-reload when active weapon magazine is empty
      const activeWpn = this.getActiveWeapon();
      if (activeWpn && activeWpn.currentAmmo === 0 && activeWpn.reserveAmmo > 0 && !activeWpn.isReloading) {
        this.reloadActiveWeapon();
      }

      // Check incoming guided missiles for defensive countermeasures
      if (gameState && gameState.getProjectiles) {
        const projs = gameState.getProjectiles();
        for (const p of projs) {
          if (p.team !== this.team && p.targetUnitId === this.id) {
            const dist = Math.hypot(p.position.x - this.position.x, p.position.z - this.position.z);
            if (dist < 60) {
              if (this.domain === 'air' && this.flaresAllowed !== false && (!this.flareCooldown || this.flareCooldown <= 0)) {
                this.deployFlares(gameState);
              } else if (this.domain === 'land') {
                this.triggerAbility('tank_smoke', gameState);
                this.triggerAbility('tank_active_protection', gameState);
              } else if (this.domain === 'sea') {
                this.triggerAbility('ship_decoys', gameState);
              }
              break;
            }
          }
        }
      }

      // Health-based defensive suppression reaction
      if (this.health < this.maxHp * 0.65) {
        if (this.domain === 'land') {
          this.triggerAbility('tank_smoke', gameState);
          this.triggerAbility('tank_active_protection', gameState);
        } else if (this.domain === 'sea') {
          this.triggerAbility('ship_damage_control', gameState);
        }
      }
    }

    // 1. Validate existing target and aim turret
    if (this.targetEnemyId) {
      const currentTarget = gameState.getUnitById(this.targetEnemyId);

      // Auto-switch to appropriate weapon capable of engaging target domain
      if (currentTarget && currentTarget.health > 0 && this.weapons && this.weapons.length > 0) {
        const active = this.getActiveWeapon();
        const dist = this.getDistanceTo(currentTarget);

        // Standoff doctrine: if target is far (>60m) and we have long-range cruise missiles or bombs, prioritize them
        let switched = false;
        if (dist > 50) {
          const standoffIdx = this.weapons.findIndex(w => (w.id.includes('cruise_missile') || w.id.includes('heavy_asm') || w.category === 'bomb') && (w.currentAmmo > 0 || w.reserveAmmo > 0) && w.canTargetDomain(currentTarget.domain));
          if (standoffIdx !== -1 && standoffIdx !== this.activeWeaponIndex) {
            this.selectWeapon(standoffIdx);
            switched = true;
          }
        }

        if (!switched && active && active.targetDomains && !active.targetDomains.includes(currentTarget.domain)) {
          const suitableIdx = this.weapons.findIndex(w => w.targetDomains && w.targetDomains.includes(currentTarget.domain) && (w.currentAmmo > 0 || w.reserveAmmo > 0));
          if (suitableIdx !== -1) {
            this.selectWeapon(suitableIdx);
          }
        }
      }

      const maxTrackingRange = (this.sensorRange || (this.domain === 'air' ? 220 : 160));
      if (!currentTarget || currentTarget.health <= 0 || this.getDistanceTo(currentTarget) > maxTrackingRange || !this.canDetectTarget(currentTarget, gameState)) {
        this.targetEnemyId = null;
      } else {
        const dx = currentTarget.position.x - this.position.x;
        const dz = currentTarget.position.z - this.position.z;
        const targetAngle = Math.atan2(dx, dz);
        let diff = normalizeAngle(targetAngle - (this.turretYaw !== undefined ? this.turretYaw : this.heading));
        const maxStep = (this.turnRate || 1.8) * 1.5 * dt;
        this.turretYaw = (this.turretYaw !== undefined ? this.turretYaw : this.heading) + Math.sign(diff) * Math.min(Math.abs(diff), maxStep);

        if (this.domain === 'air') {
          const airDiff = normalizeAngle(targetAngle - this.heading);
          this.heading += Math.sign(airDiff) * Math.min(Math.abs(airDiff), (this.turnRate || 2.4) * dt);
        }
      }
    }

    // 2. Scan for nearest detected enemy if no current target
    if (!this.targetEnemyId) {
      const enemies = gameState.getUnits().filter(u => u.team !== this.team && u.health > 0);
      let closestEnemy = null;
      let minDistance = Infinity;

      for (const enemy of enemies) {
        const canEngage = !this.weapons || this.weapons.some(w => w.canTargetDomain(enemy.domain) && (w.currentAmmo === -1 || w.currentAmmo > 0));
        if (!canEngage) continue;

        if (this.canDetectTarget(enemy, gameState)) {
          const dist = this.getDistanceTo(enemy);
          if (dist < minDistance) {
            minDistance = dist;
            closestEnemy = enemy;
          }
        }
      }

      if (closestEnemy) {
        this.targetEnemyId = closestEnemy.id;
        if (gameState && gameState.recordFirstContact) {
          gameState.recordFirstContact(this, closestEnemy, minDistance);
        }
      }
    }

    // 3. Fire if ready
    if (!isOpeningGrace && this.targetEnemyId && this.attackCooldownTimer <= 0) {
      const target = gameState.getUnitById(this.targetEnemyId);
      if (target && target.health > 0 && this.isInRange(target) && this.canDetectTarget(target, gameState)) {
        if (gameState && gameState.recordFirstShot) {
          gameState.recordFirstShot(this, target);
        }
        this.fireAt(target, gameState);
      }
    }
  }

  /**
   * Determine whether this unit can detect a target (via sensors or visual line-of-sight)
   * No unit attacks something it cannot see or detect through terrain.
   */
  canDetectTarget(target, gameState) {
    if (!target || target.health <= 0 || target.team === this.team) return false;

    // Strict 30-Second Opening Deployment Grace Period: Sensors and detection cold
    if (gameState && gameState.time < 30.0) {
      return false;
    }

    // Avionics / radar warmup at match start
    const isWarmingUp = (this.sensorWarmupTime && this.sensorWarmupTime > 0);

    // Line of sight terrain occlusion check
    const losClear = checkTerrainOcclusion(this.position, target.position);
    if (!losClear) {
      return false;
    }

    const dist = this.getDistanceTo(target);

    // 1. Radar track check (if unit has active radar or lock)
    if (!isWarmingUp && this.radarTracks && this.radarTracks.some(t => t.id === target.id)) {
      return true;
    }

    // 2. Visual detection within visual horizon
    const visualHorizon = (this.domain === 'air') ? 1800 : (this.domain === 'sea' ? 1200 : 800);
    if (dist <= visualHorizon) {
      return true;
    }

    // 3. Shared team datalink
    if (!isWarmingUp && gameState && gameState.getUnits) {
      const friendlies = gameState.getUnits().filter(u => u.team === this.team && u.id !== this.id && u.health > 0);
      for (const f of friendlies) {
        if (f.radarTracks && f.radarTracks.some(t => t.id === target.id)) {
          return true;
        }
      }
    }

    return false;
  }

  getDistanceTo(otherUnit) {
    if (!otherUnit || !otherUnit.position) return Infinity;
    const dx = otherUnit.position.x - this.position.x;
    const dy = otherUnit.position.y - this.position.y;
    const dz = otherUnit.position.z - this.position.z;
    return Math.hypot(dx, dy, dz);
  }

  isInRange(target) {
    const active = this.getActiveWeapon();
    const effectiveRange = active ? active.range : this.attackRange;
    if (this.domain === 'air' && active && (active.category === 'bomb' || active.type === 'bomb')) {
      const dx = target.position.x - this.position.x;
      const dz = target.position.z - this.position.z;
      return Math.hypot(dx, dz) <= effectiveRange;
    }
    return this.getDistanceTo(target) <= effectiveRange;
  }

  getDamageMultiplierAgainst(target) {
    if (!target) return 1.0;
    if (this.damageMultipliers) {
      if (this.damageMultipliers[target.type] !== undefined) {
        return this.damageMultipliers[target.type];
      }
      if (this.damageMultipliers[target.domain] !== undefined) {
        return this.damageMultipliers[target.domain];
      }
    }
    return 1.0;
  }

  fireAt(target, gameState) {
    let weapon = this.getActiveWeapon();
    if (weapon && ((typeof weapon.canTargetDomain === 'function' && !weapon.canTargetDomain(target.domain)) || !weapon.isReady())) {
      const alt = this.weapons.find(w => (typeof w.canTargetDomain === 'function' ? w.canTargetDomain(target.domain) : true) && w.isReady());
      if (alt) {
        this.selectWeapon(this.weapons.indexOf(alt));
        weapon = alt;
      }
    }

    if (weapon && !weapon.isReady()) {
      return;
    }

    const baseDmg = weapon ? weapon.damage : this.attackDamage;
    const cooldown = weapon ? (weapon.cycleTime || (weapon.fireRate ? 1 / weapon.fireRate : weapon.reloadTime)) : this.attackCooldown;
    const pSpeed = weapon ? weapon.speed : this.projectileSpeed;
    const pType = weapon ? weapon.type : this.projectileType;
    const blastRad = weapon ? weapon.blastRadius : 0;
    const guidance = weapon ? weapon.guidance : 'none';
    const turnRate = weapon ? weapon.turnRate : 0;
    const vfxKey = weapon ? weapon.vfxKey : 'vfx_tracer_yellow';
    const sfxKey = weapon ? weapon.sfxKey : 'sfx_cannon_fire';

    this.attackCooldownTimer = cooldown;
    if (weapon) {
      weapon.discharge();
      this.ammo = weapon.currentAmmo;
    }

    const multiplier = this.getDamageMultiplierAgainst(target);
    let damage = baseDmg * multiplier;

    const effectiveVariance = Math.max(0, this.damageVariance + (this.accuracyVarianceBonus || 0));
    if (effectiveVariance > 0) {
      const spread = (Math.random() * 2 - 1) * effectiveVariance;
      damage *= (1 + spread);
    }

    let initialVelocity = null;
    let startPos = null;

    if (this.isSam) {
      // SAM Multi-Tube Sequential Slot Launch (S-400, Patriot, Pantsir, Avenger)
      const tubeSlots = (this.hardpoints && this.hardpoints.length > 0)
        ? this.hardpoints.filter(h => h.mountType === 'launcher_tube')
        : [];
      const numSlots = tubeSlots.length > 0 ? tubeSlots.length : 4;
      const slotIndex = (this.currentSamSlotIndex || 0) % numSlots;
      this.currentSamSlotIndex = (slotIndex + 1) % numSlots;
      const activeSlot = tubeSlots.length > 0 ? tubeSlots[slotIndex] : null;

      const launchTransform = this.getSamSlotLaunchTransform(slotIndex, activeSlot);
      startPos = launchTransform.position;
      initialVelocity = launchTransform.velocity;
      this.lastLaunchedSlot = launchTransform.slotId;
      this.lastLaunchTime = (gameState && gameState.time) || 0;
    } else {
      if (this.type === 'sam_long' || this.baseClass === 'sam_long') {
        initialVelocity = {
          x: (Math.random() - 0.5) * 4,
          y: 65,
          z: (Math.random() - 0.5) * 4
        };
      } else if (this.type === 'sam_medium' || this.baseClass === 'sam_medium') {
        if (target && target.position) {
          const tDx = target.position.x - this.position.x;
          const tDy = target.position.y - this.position.y;
          const tDz = target.position.z - this.position.z;
          const tDistH = Math.hypot(tDx, tDz) || 1;
          const launchElev = Math.max(0.35, Math.min(1.2, Math.atan2(tDy + 12, tDistH)));
          const cosE = Math.cos(launchElev);
          const sinE = Math.sin(launchElev);
          const aimYaw = Math.atan2(tDx, tDz);
          const spd = pSpeed || 110;
          initialVelocity = {
            x: Math.sin(aimYaw) * cosE * (spd * 0.75),
            y: sinE * (spd * 0.75),
            z: Math.cos(aimYaw) * cosE * (spd * 0.75)
          };
        } else {
          const radYaw = this.turretYaw !== undefined ? this.turretYaw : this.heading;
          const elevAngle = 0.85;
          const cosE = Math.cos(elevAngle);
          initialVelocity = {
            x: Math.sin(radYaw) * cosE * 58,
            y: Math.sin(elevAngle) * 58,
            z: Math.cos(radYaw) * cosE * 58
          };
        }
      }

      startPos = {
        x: this.position.x,
        y: this.position.y + (this.domain === 'air' ? 0.2 : 1.2),
        z: this.position.z
      };
      if (this.hardpoints && this.hardpoints.length > 0) {
        const activeHp = this.hardpoints.find(h => h.mountType === 'launcher_tube' || h.mountType === 'vls_cell' || h.mountType === 'turret');
        if (activeHp) {
          const hpOffset = activeHp.localPosition || activeHp.offset || { x: 0, y: 2.8, z: 0 };
          startPos = this.transformLocalOffsetToWorld(hpOffset);
        }
      }
    }

    if (gameState && gameState.addProjectile) {
      const proj = new Projectile({
        sourceUnitId: this.id,
        sourceType: this.type,
        targetUnitId: target.id,
        team: this.team,
        startPosition: startPos,
        targetPosition: {
          x: target.position.x,
          y: target.position.y + (target.domain === 'air' ? 0.2 : 1.0),
          z: target.position.z
        },
        speed: pSpeed,
        damage: damage,
        projectileType: pType,
        weaponId: weapon ? (weapon.id || weapon.weaponId) : null,
        warheadWeight: weapon ? (weapon.warheadWeight || 0) : 0,
        range: weapon ? (weapon.range || 0) : 0,
        category: weapon ? weapon.category : '',
        fuseType: (target.domain === 'air') ? (weapon ? weapon.fuseType : (pType === 'missile' ? 'proximity' : 'impact')) : 'impact',
        proximityRadius: (target.domain === 'air' && weapon && weapon.fuseType === 'proximity') ? (weapon.category === 'SAM' ? 6.0 : 4.0) : 0,
        isSurfaceAttack: Boolean(this.isSam && target.domain !== 'air'),
        seekerCone: weapon ? weapon.seekerCone : 60,
        isCruiseMissile: weapon ? (weapon.category === 'land-attack cruise missile') : false,
        blastRadius: blastRad,
        guidance: guidance,
        turnRate: turnRate,
        velocity: initialVelocity,
        vfxKey: vfxKey,
        sfxKey: sfxKey,
        launchProfile: weapon ? weapon.launchProfile : null,
        launchHeading: this.heading
      });
      gameState.addProjectile(proj);
      this.breakSpawnProtection();
    }
  }

  _updateSamCombat(dt, gameState) {
    if (this.radarSilentMode) {
      this.targetEnemyId = null;
      this.lockState = 'searching';
      this.lockTimer = 0;
      this.launcherElevation = Math.max(0, this.launcherElevation - 0.6 * dt);
      return;
    }

    this.radarSweepAngle = (this.radarSweepAngle + Math.PI * 0.9 * dt) % (Math.PI * 2);

    if (this.attackCooldownTimer > 0) {
      this.attackCooldownTimer -= dt;
    }

    // 1. Validate existing target
    if (this.targetEnemyId) {
      const currentTarget = gameState.getUnitById(this.targetEnemyId);
      if (!currentTarget || currentTarget.health <= 0 || currentTarget.domain !== 'air') {
        this.targetEnemyId = null;
        this.lockState = 'searching';
        this.lockTimer = 0;
      } else {
        const dx = currentTarget.position.x - this.position.x;
        const dy = currentTarget.position.y - this.position.y;
        const dz = currentTarget.position.z - this.position.z;
        const dist = Math.hypot(dx, dy, dz);

        const targetRcs = currentTarget.rcs !== undefined ? currentTarget.rcs : 3.0;
        const effectiveRange = computeEffectiveRange(this.sensor || { maxRange: this.radarDetectionRange }, targetRcs);

        if (dist > effectiveRange || !checkTerrainOcclusion(this.position, currentTarget.position)) {
          // Target escaped radar coverage or masked behind terrain
          this.targetEnemyId = null;
          this.lockState = 'searching';
          this.lockTimer = 0;
        } else if (dist < this.minEngagementRange) {
          // Target in blind zone! Lock breaks, launcher cannot engage
          this.lockState = 'blind_zone';
          this.lockTimer = 0;
        } else {
          // Valid engagement envelope: aim launcher towards target and lock
          const targetAngle = Math.atan2(dx, dz);
          let diff = normalizeAngle(targetAngle - (this.turretYaw !== undefined ? this.turretYaw : this.heading));
          const maxStep = (this.turnRate || 1.1) * 1.5 * dt;
          this.turretYaw = (this.turretYaw !== undefined ? this.turretYaw : this.heading) + Math.sign(diff) * Math.min(Math.abs(diff), maxStep);

          // Elevate launch tubes
          this.launcherElevation = Math.min(1.0, this.launcherElevation + 1.2 * dt);

          // Track-then-lock sequence
          this.lockTimer += dt;
          if (this.lockTimer >= this.radarLockTime) {
            this.lockState = 'locked';
            // Fire if ready (Requirement 5: opening grace period)
            const isOpeningGrace = (gameState && gameState.time !== undefined && gameState.time < 12.0);
            if (!isOpeningGrace && this.attackCooldownTimer <= 0) {
              const activeW = this.getActiveWeapon();
              if (activeW && activeW.isReady()) {
                if (gameState && gameState.recordFirstShot) {
                  gameState.recordFirstShot(this, currentTarget);
                }
                this.fireAt(currentTarget, gameState);
                this.attackCooldownTimer = activeW.reloadTime;
                this.lockTimer = 0;
                this.lockState = 'tracking';
              }
            }
          } else {
            this.lockState = 'locking';
          }
        }
      }
    }

    // 2. Scan for nearest hostile air target within radar detection range (outside blind zone)
    if (!this.targetEnemyId) {
      const enemies = gameState.getUnits().filter(u => u.team !== this.team && u.health > 0 && u.domain === 'air');
      let bestTarget = null;
      let minDistance = Infinity;

      for (const enemy of enemies) {
        const dist = this.getDistanceTo(enemy);
        const targetRcs = enemy.rcs !== undefined ? enemy.rcs : 3.0;
        const effectiveRange = computeEffectiveRange(this.sensor || { maxRange: this.radarDetectionRange }, targetRcs);
        if (dist <= effectiveRange && dist >= this.minEngagementRange && dist < minDistance) {
          if (checkTerrainOcclusion(this.position, enemy.position)) {
            minDistance = dist;
            bestTarget = enemy;
          }
        }
      }

      if (bestTarget) {
        this.targetEnemyId = bestTarget.id;
        this.lockState = 'tracking';
        this.lockTimer = 0;
        if (gameState && gameState.recordFirstContact) {
          gameState.recordFirstContact(this, bestTarget, minDistance);
        }
      } else {
        this.lockState = 'searching';
        this.lockTimer = 0;
        // Slowly lower launcher when no targets in sky
        this.launcherElevation = Math.max(0, this.launcherElevation - 0.6 * dt);
      }
    }
  }

  _updateSamDirectControl(dt, gameState) {
    if (this.radarSilentMode) {
      this.radarTargetId = null;
      this.lockState = 'searching';
      this.lockTimer = 0;
      this.launcherElevation = Math.max(0, this.launcherElevation - 0.6 * dt);
      return;
    }

    this.radarSweepAngle = (this.radarSweepAngle + Math.PI * 0.9 * dt) % (Math.PI * 2);

    if (this.attackCooldownTimer > 0) {
      this.attackCooldownTimer = Math.max(0, this.attackCooldownTimer - dt);
    }
    if (this.noTargetWarningTimer > 0) {
      this.noTargetWarningTimer = Math.max(0, this.noTargetWarningTimer - dt);
    }

    const { fire = false, primaryFire = false, secondaryFire = false, aimDirection = null, aimPoint = null } = this.directCommand || {};
    const activeW = this.getActiveWeapon();
    const isFireTriggered = primaryFire || secondaryFire || fire;

    // 1. Scan for aerial target closest to crosshair / aim direction (or cycle targets with Ctrl)
    let bestTarget = null;
    let minAngle = Infinity;
    let minDistance = Infinity;
    const enemies = (gameState && gameState.getUnits) ? gameState.getUnits().filter(u => u.team !== this.team && u.health > 0 && u.domain === 'air') : [];

    if (this.cycleRadarTarget) {
      this.cycleRadarTarget = false;
      if (enemies.length > 0) {
        const curIdx = enemies.findIndex(e => e.id === this.radarTargetId);
        const nextTarget = enemies[(curIdx + 1) % enemies.length];
        this.radarTargetId = nextTarget.id;
        bestTarget = nextTarget;
      }
    } else if (this.radarTargetId) {
      const existing = enemies.find(e => e.id === this.radarTargetId);
      if (existing) {
        bestTarget = existing;
      } else {
        this.radarTargetId = null;
      }
    }

    if (!bestTarget) {
      for (const enemy of enemies) {
        const dx = enemy.position.x - this.position.x;
        const dy = enemy.position.y - this.position.y;
        const dz = enemy.position.z - this.position.z;
        const dist = Math.hypot(dx, dy, dz);

        const targetRcs = enemy.rcs !== undefined ? enemy.rcs : 3.0;
        const effectiveRange = computeEffectiveRange(this.sensor || { maxRange: this.radarDetectionRange }, targetRcs);

        if (dist <= effectiveRange && checkTerrainOcclusion(this.position, enemy.position)) {
          if (aimDirection) {
            const normDist = dist || 1;
            const dot = (dx * aimDirection.x + dy * aimDirection.y + dz * aimDirection.z) / normDist;
            const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
            if (angle < minAngle && angle < 0.65) { // within ~37 deg of crosshair
              minAngle = angle;
              bestTarget = enemy;
            }
          } else if (dist < minDistance) {
            bestTarget = enemy;
            minDistance = dist;
          }
        }
      }
    }

    if (bestTarget) {
      this.radarTargetId = bestTarget.id;
      const dx = bestTarget.position.x - this.position.x;
      const dy = bestTarget.position.y - this.position.y;
      const dz = bestTarget.position.z - this.position.z;
      const dist = Math.hypot(dx, dy, dz);

      if (dist < this.minEngagementRange) {
        this.lockState = 'blind_zone';
        this.samLockTimer = 0;
      } else {
        this.launcherElevation = Math.min(1.0, this.launcherElevation + 1.4 * dt);
        this.samLockTimer = (this.samLockTimer || 0) + dt;
        if (this.samLockTimer >= (this.radarLockTime || 2.0) || this.lockState === 'locked') {
          this.lockState = 'locked';
          if (isFireTriggered && this.attackCooldownTimer <= 0 && activeW && activeW.isReady()) {
            this.fireAt(bestTarget, gameState);
            this.attackCooldownTimer = activeW.cycleTimer || (1.0 / (activeW.fireRate || 0.15));
            this.samLockTimer = 0;
            this.lockState = 'tracking';
          }
        } else {
          this.lockState = 'locking';
          if (isFireTriggered) {
            this.noTargetWarningTimer = 1.8;
          }
        }
      }
    } else {
      this.radarTargetId = null;
      this.lockState = 'searching';
      this.samLockTimer = 0;

      // Check if player selected a ground/surface target with Tab
      const gPos = this.designatedGroundPos;
      const gId = this.designatedGroundTargetId;
      let targetUnit = null;
      if (gId && gameState && typeof gameState.getUnitById === 'function') {
        const u = gameState.getUnitById(gId);
        if (u && u.health > 0) targetUnit = u;
      }
      const targetPos = targetUnit ? targetUnit.position : gPos;

      if (targetPos) {
        // Elevate launcher tubes towards surface attack profile
        this.launcherElevation = Math.min(1.0, this.launcherElevation + 1.4 * dt);
        const tDx = targetPos.x - this.position.x;
        const tDz = targetPos.z - this.position.z;
        this.turretYaw = Math.atan2(tDx, tDz);

        if (isFireTriggered) {
          if (activeW && activeW.allowSurfaceAttack !== false && activeW.isReady() && this.attackCooldownTimer <= 0) {
            const dummyTarget = targetUnit || {
              id: gId || 'ground_strike_coord',
              domain: 'land',
              position: { ...targetPos }
            };
            this.fireAt(dummyTarget, gameState);
            this.attackCooldownTimer = activeW.cycleTimer || (1.0 / (activeW.fireRate || 0.15));
          }
        }
      } else {
        this.launcherElevation = Math.max(0, this.launcherElevation - 0.6 * dt);
        if (isFireTriggered) {
          // No locked aircraft and no ground target selected with Tab -> show "NO TARGET" and reject fire
          this.noTargetWarningTimer = 1.8;
        }
      }
    }
  }

  _updateDirectTurret(dt) {
    if (!this.directCommand) return;
    const { aimDirection, aimPoint } = this.directCommand;

    // Desired yaw: if aimDirection provided, derive yaw from it; else from aimPoint
    let targetYaw = this.heading;
    let targetPitch = 0;

    if (aimDirection && (Math.abs(aimDirection.x) > 0.0001 || Math.abs(aimDirection.z) > 0.0001)) {
      targetYaw = Math.atan2(aimDirection.x, aimDirection.z);
      const horizDist = Math.hypot(aimDirection.x, aimDirection.z);
      targetPitch = Math.atan2(aimDirection.y, horizDist);
    } else if (aimPoint) {
      const dx = aimPoint.x - this.position.x;
      const dz = aimPoint.z - this.position.z;
      const dy = aimPoint.y - this.position.y;
      targetYaw = Math.atan2(dx, dz);
      targetPitch = Math.atan2(dy, Math.hypot(dx, dz));
    }

    // Traverse towards target yaw
    let angleDiff = normalizeAngle(targetYaw - this.turretYaw);

    const phys = this.getEffectivePhysics();
    const turrHealth = this.subsystems ? (this.subsystems.turret / 100) : 1.0;
    const turrMult = turrHealth <= 0 ? 0.2 : (turrHealth < 0.5 ? 0.45 : 1.0);
    const baseTraverse = phys.turretRate || (this.directControlConfig && this.directControlConfig.turretTraverseRate) || this.turnRate || 2.0;
    const traverseRate = baseTraverse * turrMult;
    const turretAccel = ((this.directControlConfig && this.directControlConfig.turretAcceleration) || this.turretAcceleration || 3.2) * turrMult;

    // Turret Inertia: accelerate & decelerate with physical stopping distance
    const stopAngle = (this.turretYawRate * this.turretYawRate) / (2 * turretAccel);
    let targetSpeed = Math.sign(angleDiff) * traverseRate;
    if (Math.abs(angleDiff) < stopAngle * 1.25) {
      targetSpeed = Math.sign(angleDiff) * Math.min(traverseRate, Math.sqrt(2 * turretAccel * Math.max(0.01, Math.abs(angleDiff))));
    }

    if (Math.abs(angleDiff) < 0.005 && Math.abs(this.turretYawRate) < 0.05) {
      this.turretYaw = targetYaw;
      this.turretYawRate = 0;
    } else {
      const step = turretAccel * dt;
      if (this.turretYawRate < targetSpeed) this.turretYawRate = Math.min(targetSpeed, this.turretYawRate + step);
      else if (this.turretYawRate > targetSpeed) this.turretYawRate = Math.max(targetSpeed, this.turretYawRate - step);
      this.turretYaw += this.turretYawRate * dt;
    }
    this.turretYaw = normalizeAngle(this.turretYaw);

    // Pitch limits from data/physics.json or directControlConfig
    const elevLimits = phys.gunElevationLimits || {};
    const minPitch = elevLimits.minPitch !== undefined ? elevLimits.minPitch : ((this.directControlConfig && this.directControlConfig.maxPitchDown) ?? -0.16);
    const maxPitch = elevLimits.maxPitch !== undefined ? elevLimits.maxPitch : ((this.directControlConfig && this.directControlConfig.maxPitchUp) ?? 0.40);
    const clampedTargetPitch = Math.max(minPitch, Math.min(maxPitch, targetPitch));

    const pitchRate = traverseRate * 0.9;
    let pitchDiff = clampedTargetPitch - this.turretPitch;
    const maxPitchStep = pitchRate * dt;
    if (Math.abs(pitchDiff) <= maxPitchStep) {
      this.turretPitch = clampedTargetPitch;
    } else {
      this.turretPitch += Math.sign(pitchDiff) * maxPitchStep;
    }
  }

  _updateTankDirectPhysics(dt, gameState) {
    if (!this.directCommand) return;
    const phys = this.getEffectivePhysics();
    const cfg = this.directControlConfig || {};
    const { throttle = 0, steer = 0, brake = false, hasHeadingCommand = false, desiredHeading = null, keyW = false, keyA = false, keyD = false, keyS = false } = this.directCommand;
    this.isBraking = Boolean(brake);

    // Subsystem condition modifiers (Stage 5D)
    const engHealth = this.subsystems ? (this.subsystems.engine / 100) : 1.0;
    const trkHealth = this.subsystems ? (this.subsystems.tracks / 100) : 1.0;
    const engMult = engHealth <= 0 ? 0 : (engHealth <= 0.5 ? 0.45 : 1.0);
    const trkMult = trkHealth <= 0 ? 0.2 : (trkHealth <= 0.5 ? 0.55 : 1.0);

    // 1. Steering & Pivot Turn (Camera-Relative WASD Scheme with Direct Steer Fallback)
    if (hasHeadingCommand && desiredHeading !== null && desiredHeading !== undefined) {
      let angleDiff = normalizeAngle(desiredHeading - this.heading);

      // Handle 180-degree case without flipping back and forth
      if (Math.abs(angleDiff) >= Math.PI - 0.05) {
        if (!this._tankTurnSign) this._tankTurnSign = 1;
        angleDiff = this._tankTurnSign * Math.PI;
      } else {
        this._tankTurnSign = Math.sign(angleDiff) || 1;
      }

      if (this.isSam) {
        // Wheeled Ackermann kinematics for SAM vehicles (S-400 8x8, Patriot trailer/tractor, Pantsir 8x8)
        // When stopped (speed == 0), neutral pivot turn is strictly ZERO (no sliding/spinning in place)
        const wheelbase = (this.type === 's-400' || this.baseClass === 'sam_long') ? 6.8 : 5.8;
        const maxSteerAngle = 0.524; // 30 degrees maximum steering angle
        const steerAngle = Math.max(-maxSteerAngle, Math.min(maxSteerAngle, angleDiff));
        this.wheelSteerAngle = steerAngle;
        this.wheelRotation = (this.wheelRotation || 0) + (this.speed * dt) / 0.45;

        const isMoving = Math.abs(this.speed) > 0.08;
        if (isMoving && Math.abs(steerAngle) > 0.005) {
          // Turning radius R = wheelbase / tan(|steerAngle|) >= 11.0m
          const omega = (this.speed / wheelbase) * Math.tan(steerAngle);
          this.heading = normalizeAngle(this.heading + omega * dt);
        }
      } else {
        const basePivot = phys.hullTurnRate || cfg.pivotTurnRate || 1.4;
        const pivotRate = basePivot * trkMult;
        const movingRate = (basePivot * 0.85) * trkMult;
        const isMoving = Math.abs(this.speed) > 0.4;
        const turnRate = isMoving ? movingRate : pivotRate;

        const turnStep = Math.sign(angleDiff) * Math.min(Math.abs(angleDiff), turnRate * dt);
        this.heading = normalizeAngle(this.heading + turnStep);
      }
    } else if (Math.abs(steer) > 0.01) {
      this._tankTurnSign = null;
      if (this.isSam) {
        const wheelbase = (this.type === 's-400' || this.baseClass === 'sam_long') ? 6.8 : 5.8;
        const maxSteerAngle = 0.524;
        const steerAngle = steer * maxSteerAngle;
        this.wheelSteerAngle = steerAngle;
        this.wheelRotation = (this.wheelRotation || 0) + (this.speed * dt) / 0.45;

        const isMoving = Math.abs(this.speed) > 0.08;
        if (isMoving) {
          const omega = (this.speed / wheelbase) * Math.tan(steerAngle);
          this.heading = normalizeAngle(this.heading + omega * dt);
        }
      } else {
        const basePivot = phys.hullTurnRate || cfg.pivotTurnRate || 1.4;
        const pivotRate = basePivot * trkMult;
        const movingRate = (basePivot * 0.85) * trkMult;
        const isMoving = Math.abs(this.speed) > 0.4;
        const turnRate = isMoving ? movingRate : pivotRate;
        const steerDir = (this.speed < -0.4) ? -steer : steer;
        this.heading = normalizeAngle(this.heading + steerDir * turnRate * dt);
      }
    } else {
      this._tankTurnSign = null;
      if (this.isSam) {
        this.wheelSteerAngle = 0;
      }
      // With NO key pressed, maintain current heading
    }

    // 2. Terrain slope gradient calculation along forward direction
    const forwardX = Math.sin(this.heading);
    const forwardZ = Math.cos(this.heading);
    const sampleDist = 1.4;
    const hCurrent = getTerrainAt(this.position.x, this.position.z).height;
    const hAhead = getTerrainAt(this.position.x + forwardX * sampleDist, this.position.z + forwardZ * sampleDist).height;
    this.slopeGrade = (hAhead - hCurrent) / sampleDist; // positive = uphill, negative = downhill

    // 3. Acceleration, braking & speed with Heavy Tank Weight Feel (from data/physics.json)
    const accel = (phys.acceleration || cfg.acceleration || 5.0) * this.worldSpeedScale * engMult;
    const decel = (cfg.deceleration || 4.0) * this.worldSpeedScale;
    const brakeDecel = (phys.braking || cfg.brakeDecel || 14.0) * this.worldSpeedScale;
    const baseMaxFwdSpeed = (cfg.maxSpeed || phys.maxSpeed || (this.maxSpeed / this.worldSpeedScale) || 9.5) * this.worldSpeedScale;
    const maxFwdSpeed = baseMaxFwdSpeed * (engMult === 0 ? 0 : (engMult < 1.0 ? 0.5 : 1.0));
    const maxRevSpeed = (cfg.reverseMaxSpeed || -3.2) * this.worldSpeedScale;
    const slopeFactor = cfg.slopeResistanceFactor || 1.2;

    const slopeAccelMod = -this.slopeGrade * slopeFactor * 3.5;

    // Slope limit enforcement (from data/physics.json slopeLimit)
    const slopeLimit = phys.slopeLimit !== undefined ? phys.slopeLimit : 0.55;
    if (this.slopeGrade > slopeLimit && throttle > 0) {
      // Slope too steep: tracks slip against ground and forward speed bleeds off
      this.speed = Math.max(0, this.speed - (this.slopeGrade - slopeLimit) * 12.0 * dt);
    }

    // Slow start: torque spools up from standstill
    const startTorqueFactor = Math.min(1.0, this.startTorqueFactor + Math.abs(this.speed) * 0.35);

    // Configurable reverse engage delay on S (default: 0.45s; disable via autoReverseOnS: false or reverseEngageDelay: -1)
    const reverseDelay = (cfg.reverseEngageDelay !== undefined) ? cfg.reverseEngageDelay : (phys.reverseEngageDelay !== undefined ? phys.reverseEngageDelay : 0.45);
    const autoReverseEnabled = (cfg.autoReverseOnS !== false && reverseDelay >= 0);

    const forwardIntent = Boolean(hasHeadingCommand || keyW || keyA || keyD || throttle > 0.05);
    const sHeld = Boolean((this.directCommand.brake || keyS || throttle < -0.05) && !forwardIntent);
    const wHeld = forwardIntent;

    if (wHeld) {
      this.reverseHoldTimer = 0;
      this.inReverseGear = false;
      this.isBraking = false;
      const effectiveAccel = Math.max(0.6, (accel + slopeAccelMod) * startTorqueFactor);
      let effectiveMaxSpeed = (engMult === 0) ? 0 : Math.max(1.5 * engMult, maxFwdSpeed * (1 - Math.max(0, this.slopeGrade * 0.35)));
      if (this.relocateModeActive) effectiveMaxSpeed *= 1.5;
      this.speed = Math.min(effectiveMaxSpeed, this.speed + effectiveAccel * 1.0 * dt);
    } else if (sHeld) {
      if (this.speed > 0.08) {
        // Forward motion: S acts as brake to decelerate vehicle to complete stop
        this.isBraking = true;
        this.inReverseGear = false;
        this.reverseHoldTimer = 0;
        const activeDecel = (engMult === 0) ? brakeDecel * 1.5 : brakeDecel;
        this.speed = Math.max(0, this.speed - activeDecel * dt);
      } else {
        // Vehicle stopped (or already reversing)
        if (autoReverseEnabled) {
          this.reverseHoldTimer = (this.reverseHoldTimer || 0) + dt;
          if (this.reverseHoldTimer >= reverseDelay || this.inReverseGear) {
            // Reverse delay elapsed: engage reverse gear!
            this.inReverseGear = true;
            this.isBraking = false;
            const effectiveAccel = Math.max(0.6, (accel - slopeAccelMod) * startTorqueFactor);
            this.speed = Math.max(maxRevSpeed, this.speed - effectiveAccel * 1.0 * dt);
          } else {
            // Holding at stop during delay threshold
            this.isBraking = true;
            this.speed = 0;
          }
        } else {
          this.isBraking = true;
          this.speed = 0;
        }
      }
    } else if (this.isBraking || engMult === 0) {
      this.reverseHoldTimer = 0;
      this.inReverseGear = false;
      const activeDecel = (engMult === 0) ? brakeDecel * 1.5 : brakeDecel;
      if (this.speed > 0) {
        this.speed = Math.max(0, this.speed - activeDecel * dt);
      } else if (this.speed < 0) {
        this.speed = Math.min(0, this.speed + activeDecel * dt);
      }
    } else {
      this.reverseHoldTimer = 0;
      this.inReverseGear = false;
      const coastDecel = decel * dt;
      if (this.speed > 0) {
        this.speed = Math.max(0, this.speed - coastDecel);
      } else if (this.speed < 0) {
        this.speed = Math.min(0, this.speed + coastDecel);
      }
      if (Math.abs(this.slopeGrade) > 0.15) {
        this.speed -= this.slopeGrade * 1.5 * dt;
      }
    }

    // 4. Position update & Land restriction
    if (Math.abs(this.speed) > 0.001) {
      const deltaX = forwardX * this.speed * dt;
      const deltaZ = forwardZ * this.speed * dt;
      const nextX = this.position.x + deltaX;
      const nextZ = this.position.z + deltaZ;

      if (this.canTraverse(nextX, nextZ)) {
        this.position.x = nextX;
        this.position.z = nextZ;
      } else {
        if (this.canTraverse(nextX, this.position.z)) {
          this.position.x = nextX;
        } else if (this.canTraverse(this.position.x, nextZ)) {
          this.position.z = nextZ;
        } else {
          this.speed = 0;
        }
      }
    }

    const simTime = (gameState && gameState.time !== undefined) ? gameState.time : 0;
    const att = this._calculateHeightAndAttitude(this.position.x, this.position.z, simTime, dt);

    // Dynamic hull pitch on acceleration & braking (Squat & Dive)
    // STAGE 1: Acceleration squat must be tiny (max about 1.5 degrees ≈ 0.026 rad, smoothed) and visual-only.
    const currentAccel = (this.speed - (this.prevSpeed !== undefined ? this.prevSpeed : this.speed)) / Math.max(0.0001, dt);
    this.prevSpeed = this.speed;
    const maxSquatRad = 1.5 * Math.PI / 180; // 0.02618 rad
    // When accelerating forward (currentAccel > 0), rear squats and nose rises (pitch negative in Three.js)
    // When braking (currentAccel < 0), nose dives (pitch positive in Three.js)
    const targetPitchDyn = currentAccel > 0
      ? -Math.min(maxSquatRad, currentAccel * 0.0018)
      : Math.min(maxSquatRad, Math.abs(currentAccel) * 0.0022);

    const springK = phys.suspensionStiffness || this.suspensionStiffness || 26.0;
    const dampingK = phys.suspensionDamping || this.suspensionDamping || 7.5;
    this.pitchSpringVel += ((targetPitchDyn - this.pitchDynamic) * springK - this.pitchSpringVel * dampingK) * dt;
    this.pitchDynamic += this.pitchSpringVel * dt;
    this.pitchDynamic = Math.max(-maxSquatRad, Math.min(maxSquatRad, this.pitchDynamic));

    // Suspension bounce over terrain slope changes
    const bumpSpeed = (att.y - (this.prevGroundY || att.y)) / Math.max(0.0001, dt);
    this.prevGroundY = att.y;
    const bumpImpulse = -Math.max(-2.5, Math.min(2.5, bumpSpeed)) * this.bumpBounceFactor;
    this.bounceVel += (bumpImpulse * springK - this.bounceVel * dampingK) * dt;
    this.suspensionBounce += this.bounceVel * dt;
    this.suspensionBounce = Math.max(-0.25, Math.min(0.25, this.suspensionBounce));

    this.position.y = att.y + this.suspensionBounce;
    this.pitch = att.pitch + this.pitchDynamic;
    this.roll = att.roll;

    // Post-attitude Safety Floor Invariant:
    // Guarantee that neither suspension bounce nor dynamic pitch squat can ever force any contact point underground
    const gOff = (this.groundOffset !== undefined && this.groundOffset >= 1.0) ? this.groundOffset : 2.0;
    const rideHeight = 0.04;
    let maxPen = 0;
    if (this.contactPoints) {
      for (const pt of this.contactPoints) {
        const dy = -Math.sin(this.pitch) * pt.dz + Math.sin(this.roll) * pt.dx - gOff;
        const ptWorldY = this.position.y + dy;
        const clr = ptWorldY - pt.y;
        const pen = -clr;
        if (pen > maxPen) maxPen = pen;
        if (clr < rideHeight) {
          this.position.y += (rideHeight - clr);
        }
      }
    }
    this.currentPenetration = Math.max(0, maxPen);

    // 5. Gear & RPM
    this._updateGearAndRpm(throttle);
  }

  _updateGearAndRpm(throttle) {
    const cfg = this.directControlConfig || {};
    const gears = cfg.gears || [
      { name: 'R', minSpeed: -3.5, maxSpeed: 0, minRpm: 800, maxRpm: 2400 },
      { name: 'N', minSpeed: 0, maxSpeed: 0, minRpm: 800, maxRpm: 800 },
      { name: '1', minSpeed: 0, maxSpeed: 2.2, minRpm: 850, maxRpm: 2600 },
      { name: '2', minSpeed: 2.0, maxSpeed: 4.5, minRpm: 1200, maxRpm: 2600 },
      { name: '3', minSpeed: 4.0, maxSpeed: 6.8, minRpm: 1400, maxRpm: 2600 }
    ];

    if (this.speed < -0.2) {
      this.currentGear = 'R';
      const rGear = gears.find(g => g.name === 'R') || gears[0];
      const pct = Math.min(1, Math.abs(this.speed) / Math.abs(rGear.maxSpeed));
      this.currentRpm = Math.round(rGear.minRpm + pct * (rGear.maxRpm - rGear.minRpm));
    } else if (Math.abs(this.speed) <= 0.2 && Math.abs(throttle) < 0.05) {
      this.currentGear = 'N';
      this.currentRpm = cfg.idleRpm || 800;
    } else {
      if (this.speed <= 2.2) {
        this.currentGear = '1';
        const g = gears.find(x => x.name === '1') || { minRpm: 850, maxRpm: 2600 };
        const pct = Math.min(1, Math.max(0, this.speed / 2.2));
        this.currentRpm = Math.round(g.minRpm + pct * (g.maxRpm - g.minRpm));
      } else if (this.speed <= 4.5) {
        this.currentGear = '2';
        const g = gears.find(x => x.name === '2') || { minRpm: 1200, maxRpm: 2600 };
        const pct = Math.min(1, Math.max(0, (this.speed - 2.0) / 2.5));
        this.currentRpm = Math.round(g.minRpm + pct * (g.maxRpm - g.minRpm));
      } else {
        this.currentGear = '3';
        const g = gears.find(x => x.name === '3') || { minRpm: 1400, maxRpm: 2600 };
        const pct = Math.min(1, Math.max(0, (this.speed - 4.2) / 2.6));
        this.currentRpm = Math.round(g.minRpm + pct * (g.maxRpm - g.minRpm));
      }
    }
  }

  _updateDirectShooting(dt, gameState) {
    if (this.attackCooldownTimer > 0) {
      this.attackCooldownTimer -= dt;
    }
    if (this.coaxCooldownTimer > 0) {
      this.coaxCooldownTimer -= dt;
    }

    if (!this.directCommand) return;
    const { fire = false, primaryFire = false, secondaryFire = false } = this.directCommand;

    // 1. Primary Cannon Fire (LMB or fire when shell 1-3 selected)
    const isPrimaryTriggered = primaryFire || (fire && this.selectedWeaponIndex < 3);
    const activeShell = (this.weapons && this.weapons.length > 0)
      ? (this.selectedWeaponIndex < 3 ? this.weapons[this.selectedWeaponIndex] : this.weapons[0])
      : null;

    const isReady = activeShell ? activeShell.isReady() : (this.attackCooldownTimer <= 0 && this.ammo > 0);
    if (isPrimaryTriggered && isReady) {
      const cfg = this.directControlConfig || {};
      const crewHealth = this.subsystems ? (this.subsystems.crew / 100) : 1.0;
      const crewReloadPenalty = (crewHealth < 0.5 || this.suppressionTimer > 0) ? 1.5 : 1.0;
      const baseReload = activeShell ? activeShell.reloadTime : (cfg.reloadTime || this.attackCooldown || 3.2);
      const reloadTime = baseReload * crewReloadPenalty;
      this.attackCooldownTimer = reloadTime;

      if (activeShell) {
        activeShell.discharge();
        if (crewReloadPenalty > 1.0 && activeShell.state === 'RELOADING') {
          activeShell.reloadTimer = reloadTime;
        }
        this.ammo = activeShell.currentAmmo;
      } else {
        this.ammo--;
      }

      // Main gun barrel and hull recoil dynamics
      this.barrelRecoil = 0.35;
      this.hullRecoilPitch = -0.04;

      // Calculate muzzle start position & ballistic velocity
      const barrelElevation = this.turretPitch;
      const barrelYaw = this.turretYaw;

      const cosPitch = Math.cos(barrelElevation);
      const sinPitch = Math.sin(barrelElevation);
      const dirX = Math.sin(barrelYaw) * cosPitch;
      const dirY = sinPitch;
      const dirZ = Math.cos(barrelYaw) * cosPitch;

      const muzzleDistance = 2.4;
      const startPos = {
        x: this.position.x + dirX * muzzleDistance,
        y: this.position.y + 1.2 + dirY * muzzleDistance,
        z: this.position.z + dirZ * muzzleDistance
      };

      const pSpeed = activeShell ? activeShell.speed : (this.projectileSpeed || 65);
      const velocity = {
        x: dirX * pSpeed,
        y: dirY * pSpeed,
        z: dirZ * pSpeed
      };

      // Fast, flat trajectory with slight realistic ballistic drop
      const shellGravity = 4.2;
      const pDamage = activeShell ? activeShell.damage : this.attackDamage;
      const isSmoke = activeShell && (activeShell.id.includes('smoke') || activeShell.type === 'smoke');
      const pType = isSmoke ? 'smoke' : (activeShell ? activeShell.type : (this.projectileType || 'shell'));
      const blastRadius = activeShell ? activeShell.blastRadius : 0;
      const vfxKey = activeShell ? activeShell.vfxKey : 'vfx_shell_tracer_orange';
      const sfxKey = activeShell ? activeShell.sfxKey : 'sfx_tank_fire';

      if (gameState && gameState.addProjectile) {
        const proj = new Projectile({
          sourceUnitId: this.id,
          sourceType: this.type,
          targetUnitId: null,
          team: this.team,
          startPosition: startPos,
          targetPosition: { x: startPos.x + dirX * 100, y: startPos.y + dirY * 100, z: startPos.z + dirZ * 100 },
          speed: pSpeed,
          damage: pDamage,
          projectileType: pType,
          weaponId: activeShell ? activeShell.id : 'tank_main_gun',
          warheadWeight: activeShell ? (activeShell.warheadWeight || 8.5) : 8.5,
          range: activeShell ? (activeShell.range || 800) : 800,
          gravity: (pType === 'bullet' ? 2.0 : shellGravity),
          velocity: velocity,
          blastRadius: blastRadius,
          vfxKey: vfxKey,
          sfxKey: sfxKey
        });
        gameState.addProjectile(proj);
      this.breakSpawnProtection();
      }
    }

    // 2. Secondary Coaxial Machine Gun Fire (Space or fire when coax selected)
    const isCoaxTriggered = secondaryFire || (fire && this.selectedWeaponIndex === 3);
    const coaxWpn = (this.weapons && this.weapons.length > 3)
      ? (this.weapons.find(w => w.id === 'tank_coax_mg') || this.weapons[3])
      : null;

    const isCoaxReady = coaxWpn ? coaxWpn.isReady() : (this.coaxCooldownTimer <= 0 && this.ammo > 0);
    if (isCoaxTriggered && coaxWpn && isCoaxReady) {
      coaxWpn.discharge();
      this.coaxCooldownTimer = coaxWpn.cycleTimer || (1.0 / (coaxWpn.fireRate || 12.5));
      if (this.selectedWeaponIndex === 3) this.ammo = coaxWpn.currentAmmo;

      const barrelElevation = this.turretPitch;
      const barrelYaw = this.turretYaw;
      const cosPitch = Math.cos(barrelElevation);
      const sinPitch = Math.sin(barrelElevation);
      const dirX = Math.sin(barrelYaw) * cosPitch;
      const dirY = sinPitch;
      const dirZ = Math.cos(barrelYaw) * cosPitch;

      const rightX = Math.cos(barrelYaw);
      const rightZ = -Math.sin(barrelYaw);
      const startPos = {
        x: this.position.x + dirX * 2.1 + rightX * 0.25,
        y: this.position.y + 1.25 + dirY * 2.1,
        z: this.position.z + dirZ * 2.1 + rightZ * 0.25
      };

      const pSpeed = coaxWpn.speed || 85;
      const spreadX = (Math.random() - 0.5) * 0.024;
      const spreadY = (Math.random() - 0.5) * 0.024;
      const velocity = {
        x: (dirX + spreadX) * pSpeed,
        y: (dirY + spreadY) * pSpeed,
        z: (dirZ + spreadX) * pSpeed
      };

      if (gameState && gameState.addProjectile) {
        const proj = new Projectile({
          sourceUnitId: this.id,
          sourceType: this.type,
          targetUnitId: null,
          team: this.team,
          startPosition: startPos,
          targetPosition: { x: startPos.x + dirX * 150, y: startPos.y + dirY * 150, z: startPos.z + dirZ * 150 },
          speed: pSpeed,
          damage: coaxWpn.damage || 8,
          projectileType: 'bullet',
          gravity: 3.5,
          velocity: velocity,
          blastRadius: 0,
          vfxKey: coaxWpn.vfxKey || 'vfx_tracer_orange',
          sfxKey: coaxWpn.sfxKey || 'sfx_cannon_fire'
        });
        gameState.addProjectile(proj);
      this.breakSpawnProtection();
      }
    }
  }

  _updateShipDirectPhysics(dt, gameState) {
    if (!this.directCommand) return;
    const phys = this.getEffectivePhysics();
    const cfg = this.directControlConfig || {};
    const { steer = 0, telegraphDelta = 0, selectedShellIndex, hasHeadingCommand = false, desiredHeading = null, keyW = false, keyA = false, keyD = false, keyS = false } = this.directCommand;

    // 1. Shell type selection (1: HE, 2: AP, 3: SAP)
    if (selectedShellIndex && this.shellTypes && this.shellTypes.length >= selectedShellIndex) {
      this.selectedShellIndex = selectedShellIndex;
      this.selectedShellType = this.shellTypes[selectedShellIndex - 1].id;
    }

    // 2. Telegraph Step Adjustment (Tapped W/S) & Camera-Relative Forward Intent
    const forwardIntent = Boolean(hasHeadingCommand || keyW || keyA || keyD || telegraphDelta > 0);
    if (telegraphDelta !== 0 && this.telegraphSteps) {
      this.currentTelegraphIndex = Math.max(0, Math.min(this.telegraphSteps.length - 1, this.currentTelegraphIndex + telegraphDelta));
      const step = this.telegraphSteps[this.currentTelegraphIndex];
      this.currentTelegraph = step.name;
      this.shipReverseHoldTimer = 0;
    } else if (forwardIntent && this.telegraphSteps && this.currentTelegraphIndex <= 1) {
      this.currentTelegraphIndex = (this.currentTelegraphIndex === 0) ? 1 : 2;
      this.currentTelegraph = this.telegraphSteps[this.currentTelegraphIndex].name;
    }

    // Configurable reverse delay for ship (default: 0.5s; disable via autoReverseOnS: false or reverseEngageDelay: -1)
    const shipRevDelay = (cfg.reverseEngageDelay !== undefined) ? cfg.reverseEngageDelay : 0.5;
    const autoRevShipEnabled = (cfg.autoReverseOnS !== false && shipRevDelay >= 0);
    const sHeld = Boolean((this.directCommand.brake || keyS || this.directCommand.throttle < -0.05) && !forwardIntent);
    const wHeld = forwardIntent;

    if (sHeld && !wHeld) {
      if (this.currentTelegraphIndex === 1 && Math.abs(this.speed) <= 0.20 && this.telegraphSteps) {
        // Ship has stopped at STOP (Index 1) and S is held: count reverse delay
        if (autoRevShipEnabled) {
          this.shipReverseHoldTimer = (this.shipReverseHoldTimer || 0) + dt;
          if (this.shipReverseHoldTimer >= shipRevDelay) {
            // Engage REV telegraph (Index 0)
            this.currentTelegraphIndex = 0;
            const revStep = this.telegraphSteps[0];
            this.currentTelegraph = revStep.name;
          }
        }
      }
    } else {
      this.shipReverseHoldTimer = 0;
    }

    // Compartment condition penalties
    const engineComp = (this.compartments || []).find(c => c.id === 'engine');
    const engineDestroyed = engineComp && engineComp.currentHp <= 0;
    const engineDamaged = engineComp && engineComp.currentHp < engineComp.maxHp * 0.5;
    let engineFactor = 1.0;
    if (engineDestroyed) engineFactor = 0.25;
    else if (engineDamaged) engineFactor = 0.65;

    const rudderComp = (this.compartments || []).find(c => c.id === 'rudder');
    const rudderDestroyed = rudderComp && rudderComp.currentHp <= 0;
    const rudderDamaged = rudderComp && rudderComp.currentHp < rudderComp.maxHp * 0.5;
    let rudderFactor = 1.0;
    if (rudderDestroyed) rudderFactor = 0.3;
    else if (rudderDamaged) rudderFactor = 0.65;

    // Target speed from active telegraph step & physics maxSpeed
    const baseNavalSpeed = (cfg.maxSpeed || phys.maxSpeed || 7.5) * this.worldSpeedScale;
    const activeStep = (this.telegraphSteps && this.telegraphSteps[this.currentTelegraphIndex]) || { maxSpeed: 0, speedRatio: 0 };
    const stepTarget = activeStep.speedRatio !== undefined ? (activeStep.speedRatio * baseNavalSpeed) : activeStep.maxSpeed;
    this.targetSpeed = stepTarget * engineFactor;

    // 3. Heavy Inertia Acceleration & Deceleration (from data/physics.json)
    const accel = (phys.acceleration || cfg.acceleration || 0.7) * engineFactor;
    const decel = phys.braking || cfg.deceleration || 0.45;

    if (this.speed < this.targetSpeed) {
      this.speed = Math.min(this.targetSpeed, this.speed + accel * dt);
    } else if (this.speed > this.targetSpeed) {
      this.speed = Math.max(this.targetSpeed, this.speed - decel * dt);
    }

    // 4. Rudder steering & hydrodynamic turning radius (Camera-Relative WASD Scheme)
    const maxRudder = cfg.maxRudderAngle || 0.60;
    const rudderRate = (phys.rudderRate || cfg.rudderTurnRate || 0.45) * rudderFactor;
    let targetRudder = 0;

    if (hasHeadingCommand && desiredHeading !== null && desiredHeading !== undefined) {
      let angleDiff = normalizeAngle(desiredHeading - this.heading);

      // Handle 180-degree case without flipping back and forth
      if (Math.abs(angleDiff) >= Math.PI - 0.05) {
        if (!this._shipTurnSign) this._shipTurnSign = 1;
        angleDiff = this._shipTurnSign * Math.PI;
      } else {
        this._shipTurnSign = Math.sign(angleDiff) || 1;
      }

      targetRudder = Math.max(-maxRudder, Math.min(maxRudder, angleDiff * 1.5));
    } else if (Math.abs(steer) > 0.01) {
      this._shipTurnSign = null;
      targetRudder = steer * maxRudder;
    } else {
      this._shipTurnSign = null;
      targetRudder = 0; // Rudder centers when no heading key is pressed
    }

    // Smooth rudder movement
    if (this.rudderAngle < targetRudder) {
      this.rudderAngle = Math.min(targetRudder, this.rudderAngle + rudderRate * dt);
    } else if (this.rudderAngle > targetRudder) {
      this.rudderAngle = Math.max(targetRudder, this.rudderAngle - rudderRate * dt);
    }

    // Hydrodynamic turning circle based on turningRadius (omega = speed / R)
    const turnRadius = phys.turningRadius || 55.0;
    const effectiveTurnRate = (Math.abs(this.speed) / Math.max(12.0, turnRadius)) * rudderFactor;

    if (Math.abs(this.rudderAngle) > 0.005 && Math.abs(this.speed) > 0.05) {
      const turnDir = (this.speed < -0.05) ? -Math.sign(this.rudderAngle) : Math.sign(this.rudderAngle);
      this.heading = normalizeAngle(this.heading + turnDir * effectiveTurnRate * (Math.abs(this.rudderAngle) / maxRudder) * dt);
    }

    // 5. Position integration & Sea-only restriction
    if (Math.abs(this.speed) > 0.001) {
      const fwdX = Math.sin(this.heading);
      const fwdZ = Math.cos(this.heading);
      const deltaX = fwdX * this.speed * dt;
      const deltaZ = fwdZ * this.speed * dt;
      const nextX = this.position.x + deltaX;
      const nextZ = this.position.z + deltaZ;

      if (this.canTraverse(nextX, nextZ)) {
        this.position.x = nextX;
        this.position.z = nextZ;
      } else {
        // Coastline or boundary collision: evaluate impact speed
        const impactSpeed = Math.abs(this.speed);
        if (impactSpeed > 0.35) {
          const dmg = Math.max(6, Math.round(impactSpeed * 22.0));
          this.takeDamage(dmg);
          this.groundedTimer = 3.5;
          this.groundedMessage = `⚠️ GROUNDED! HULL IMPACT DAMAGE: -${dmg} HP (REVERSE [S] TO FREE)`;
          if (typeof window !== 'undefined' && window.__ironHorizon && window.__ironHorizon.renderer) {
            const cam = window.__ironHorizon.renderer.chaseCamera;
            if (cam && typeof cam.applyShake === 'function') cam.applyShake(0.45);
          }
        } else {
          this.groundedTimer = 2.0;
          this.groundedMessage = '⚠️ SHALLOW WATER / SHORELINE BLOCKED (REVERSE [S])';
        }

        // Coastal sliding: attempt sliding along X or Z if valid
        let slid = false;
        const curX = this.position.x;
        const curZ = this.position.z;
        if (this.canTraverse(nextX, curZ)) {
          this.position.x = nextX;
          this.speed *= 0.5;
          slid = true;
        } else if (this.canTraverse(curX, nextZ)) {
          this.position.z = nextZ;
          this.speed *= 0.5;
          slid = true;
        }

        // If direct sliding failed, try small tangential deflections (+-15, +-30 deg)
        if (!slid) {
          const deflections = [0.26, -0.26, 0.52, -0.52];
          for (const da of deflections) {
            const defH = this.heading + da;
            const defX = curX + Math.sin(defH) * (this.speed * 0.4) * dt;
            const defZ = curZ + Math.cos(defH) * (this.speed * 0.4) * dt;
            if (this.canTraverse(defX, defZ)) {
              this.position.x = defX;
              this.position.z = defZ;
              this.speed *= 0.4;
              this.heading = normalizeAngle(this.heading + da * dt * 2.0);
              slid = true;
              break;
            }
          }
        }

        if (!slid) {
          // Fully blocked by coastline: stop ship
          this.speed = 0;
          this.currentTelegraphIndex = 1; // STOP
          this.currentTelegraph = 'STOP';
        }
      }
    }

    if (this.groundedTimer > 0) {
      this.groundedTimer = Math.max(0, this.groundedTimer - dt);
    }

    const simTime = (gameState && gameState.time !== undefined) ? gameState.time : 0;
    const att = this._calculateHeightAndAttitude(this.position.x, this.position.z, simTime, dt);
    this.position.y = att.y;

    // Pitch and Roll clamping from data/physics.json waveResponse (Strict realistic naval limits: 5.0 deg pitch, 10.0 deg roll; 1.5 deg pitch, 3.0 deg roll for carrier)
    const waveResp = phys.waveResponse || {};
    const isMassiveShip = (this.length > 200 || this.type === 'uss_nimitz_cvn-68_aircraft_carrier' || this.baseClass === 'carrier' || this.type === 'charles_de_gaulle_aircraft_carrier');
    const maxPitch = (isMassiveShip ? 1.5 : (waveResp.pitchClampDeg !== undefined ? Math.min(5.0, waveResp.pitchClampDeg) : 5.0)) * Math.PI / 180;
    this.pitch = Math.max(-maxPitch, Math.min(maxPitch, att.pitch));

    // Hydrodynamic hull roll (heel) into turns
    const heelSpeedRatio = Math.abs(this.speed) / Math.max(0.1, this.maxSpeed);
    const rudderNorm = (this.rudderAngle || 0) / (cfg.maxRudderAngle || 0.60);
    const heelFactor = waveResp.heelFactor !== undefined ? waveResp.heelFactor : (this.shipHeelFactor || 0.12);
    const heelDamping = waveResp.heelDamping !== undefined ? waveResp.heelDamping : (this.shipHeelDamping || 2.5);
    const heelTarget = -rudderNorm * heelSpeedRatio * heelFactor;
    this.rollDynamic += (heelTarget - this.rollDynamic) * (1 - Math.exp(-heelDamping * dt));
    const combinedRoll = att.roll + this.rollDynamic;
    const maxRoll = (isMassiveShip ? 3.0 : (waveResp.rollClampDeg !== undefined ? Math.min(10.0, waveResp.rollClampDeg) : 10.0)) * Math.PI / 180;
    this.roll = Math.max(-maxRoll, Math.min(maxRoll, combinedRoll));
  }

  _updateShipTurrets(dt) {
    if (!this.directCommand) return;
    const { aimDirection, aimPoint } = this.directCommand;

    let targetWorldYaw = this.heading;
    let targetPitch = 0;

    if (aimDirection && (Math.abs(aimDirection.x) > 0.0001 || Math.abs(aimDirection.z) > 0.0001)) {
      targetWorldYaw = Math.atan2(aimDirection.x, aimDirection.z);
      const horizDist = Math.hypot(aimDirection.x, aimDirection.z);
      targetPitch = Math.atan2(aimDirection.y, horizDist);
    } else if (aimPoint) {
      const dx = aimPoint.x - this.position.x;
      const dz = aimPoint.z - this.position.z;
      const dy = aimPoint.y - this.position.y;
      targetWorldYaw = Math.atan2(dx, dz);
      targetPitch = Math.atan2(dy, Math.hypot(dx, dz));
    }

    this.turretYaw = targetWorldYaw;
    this.turretPitch = targetPitch;

    if (!this.shipTurrets) return;

    const cfg = this.directControlConfig || {};
    for (const turret of this.shipTurrets) {
      // Calculate relative angle to ship heading
      let relYaw = normalizeAngle(targetWorldYaw - this.heading);

      // Check blocked arc
      if (relYaw < turret.minRelYaw || relYaw > turret.maxRelYaw) {
        turret.isBlocked = true;
      } else {
        turret.isBlocked = false;
        // Traverse towards target with angular acceleration & deceleration
        let turretDiff = normalizeAngle(targetWorldYaw - turret.yaw);

        const traverseRate = turret.traverseRate || 0.85;
        const turretAccel = cfg.turretAcceleration || this.turretAcceleration || 1.5;

        if (turret.yawRate === undefined) turret.yawRate = 0;
        const stopAngle = (turret.yawRate * turret.yawRate) / (2 * turretAccel);
        let targetRate = Math.sign(turretDiff) * traverseRate;
        if (Math.abs(turretDiff) < stopAngle * 1.25) {
          targetRate = Math.sign(turretDiff) * Math.min(traverseRate, Math.sqrt(2 * turretAccel * Math.max(0.01, Math.abs(turretDiff))));
        }

        if (Math.abs(turretDiff) < 0.005 && Math.abs(turret.yawRate) < 0.05) {
          turret.yaw = targetWorldYaw;
          turret.yawRate = 0;
        } else {
          const step = turretAccel * dt;
          if (turret.yawRate < targetRate) turret.yawRate = Math.min(targetRate, turret.yawRate + step);
          else if (turret.yawRate > targetRate) turret.yawRate = Math.max(targetRate, turret.yawRate - step);
          turret.yaw += turret.yawRate * dt;
        }
        turret.yaw = normalizeAngle(turret.yaw);
      }

      turret.pitch = Math.max(turret.minPitch, Math.min(turret.maxPitch, targetPitch));
    }
  }

  _updateShipShooting(dt, gameState) {
    if (this.attackCooldownTimer > 0) {
      this.attackCooldownTimer -= dt;
    }
    if (this.secondaryCooldownTimer > 0) {
      this.secondaryCooldownTimer -= dt;
    }
    if (this.missileCooldownTimer > 0) {
      this.missileCooldownTimer -= dt;
    }

    if (!this.directCommand) return;
    const { fire = false, primaryFire = false, secondaryFire = false } = this.directCommand;

    // 1. Anti-Air Machine Gun / Autocannon (40mm Bofors)
    const aaWeapon = (this.weapons && this.weapons.length > 3)
      ? (this.weapons.find(w => w.id === 'ship_aa_cannon_40mm') || this.weapons[3])
      : null;

    // 2. Main 128mm Dual Turrets
    const mainBatteryWeapon = (this.weapons && this.weapons.length > 0)
      ? (this.selectedWeaponIndex < 3 ? this.weapons[this.selectedWeaponIndex] : this.weapons[0])
      : null;

    // 3. Active Deck Missile (Cruise Missile, Heavy Anti-Ship Missile, or Surface-to-Air Missile)
    const activeMissile = (this.getActiveWeapon && this.getActiveWeapon()) && (this.getActiveWeapon().category?.includes('missile') || this.getActiveWeapon().type === 'missile' || this.getActiveWeapon().category === 'SAM') ? this.getActiveWeapon() : null;
    const cruiseMissileWpn = (this.weapons && this.weapons.find(w => w.id === 'ship_cruise_missile' || w.id === 'tomahawk' || w.id === 'ship_land_attack')) || (this.weapons && this.weapons[4]);
    const heavyAsmWpn = (this.weapons && this.weapons.find(w => w.id === 'ship_heavy_asm' || w.id === 'ship_asm_missile' || w.id === 'harpoon' || w.id === 'ship_anti_ship')) || (this.weapons && this.weapons[5]);
    const samWpn = (this.weapons && this.weapons.find(w => w.id === 'sm_2' || w.id === 'ship_sam' || w.category === 'SAM' || w.category?.includes('SAM') || w.category === 'surface-to-air missile')) || null;

    const lockedAirTarget = (this.lockState === 'locked' && this.lockedTargetId && gameState && gameState.getUnitById) ? gameState.getUnitById(this.lockedTargetId) : null;
    const isTargetAir = Boolean(lockedAirTarget && (lockedAirTarget.domain === 'air' || lockedAirTarget.baseClass === 'fighter' || lockedAirTarget.baseClass === 'bomber' || lockedAirTarget.type === 'fighter' || lockedAirTarget.type === 'bomber'));

    let activeMissileWpn = activeMissile;
    if (!activeMissileWpn) {
      if (isTargetAir && samWpn) {
        activeMissileWpn = samWpn;
      } else if (this.selectedWeaponIndex === 5 || this.selectedMissileIndex === 5) {
        activeMissileWpn = heavyAsmWpn;
      } else {
        activeMissileWpn = cruiseMissileWpn || (this.weapons && this.weapons[4]);
      }
    }

    // A. Main Battery Fire (LMB when 128mm shells 0-2 selected)
    const isMainTriggered = (primaryFire || fire) && this.selectedWeaponIndex < 3;
    const isMainReady = mainBatteryWeapon ? mainBatteryWeapon.isReady() : (this.attackCooldownTimer <= 0 && this.ammo > 0);

    if (isMainTriggered && isMainReady) {
      const cfg = this.directControlConfig || {};
      const cycleInterval = mainBatteryWeapon ? (mainBatteryWeapon.cycleTimer || (1.0 / (mainBatteryWeapon.fireRate || 0.26))) : (cfg.reloadTime || 3.8);
      this.attackCooldownTimer = cycleInterval;

      if (mainBatteryWeapon) {
        mainBatteryWeapon.discharge();
        if (this.selectedWeaponIndex < 3) this.ammo = mainBatteryWeapon.currentAmmo;
      } else {
        this.ammo--;
      }

      this.barrelRecoil = 0.45;
      this.hullRecoilRoll = (Math.random() > 0.5 ? 1 : -1) * 0.025;

      const pSpeed = mainBatteryWeapon ? mainBatteryWeapon.speed : 65;
      const damage = mainBatteryWeapon ? mainBatteryWeapon.damage : 42;
      const gravity = 8.5;
      const blastRadius = mainBatteryWeapon ? mainBatteryWeapon.blastRadius : 6.0;
      const pType = mainBatteryWeapon ? mainBatteryWeapon.type : 'shell';
      const vfxKey = mainBatteryWeapon ? mainBatteryWeapon.vfxKey : 'vfx_shell_naval_he';
      const sfxKey = mainBatteryWeapon ? mainBatteryWeapon.sfxKey : 'sfx_naval_fire';

      const turrets = this.shipTurrets || [{ yaw: this.turretYaw, pitch: this.turretPitch, isBlocked: false, offset: { x: 0, y: 1.6, z: 0 } }];

      for (const turret of turrets) {
        if (turret.isBlocked) continue;

        const barrelYaw = turret.yaw;
        const barrelPitch = turret.pitch || 0;
        const cosP = Math.cos(barrelPitch);
        const sinP = Math.sin(barrelPitch);
        const dirX = Math.sin(barrelYaw) * cosP;
        const dirY = sinP;
        const dirZ = Math.cos(barrelYaw) * cosP;

        const offX = Math.cos(this.heading) * (turret.offset.x || 0) + Math.sin(this.heading) * (turret.offset.z || 0);
        const offZ = -Math.sin(this.heading) * (turret.offset.x || 0) + Math.cos(this.heading) * (turret.offset.z || 0);

        const startPos = {
          x: this.position.x + offX + dirX * 2.6,
          y: this.position.y + (turret.offset.y || 1.6) + dirY * 2.6,
          z: this.position.z + offZ + dirZ * 2.6
        };

        const velocity = {
          x: dirX * pSpeed,
          y: dirY * pSpeed,
          z: dirZ * pSpeed
        };

        if (gameState && gameState.addProjectile) {
          const proj = new Projectile({
            sourceUnitId: this.id,
            sourceType: this.type,
            targetUnitId: null,
            team: this.team,
            startPosition: startPos,
            targetPosition: { x: startPos.x + dirX * 150, y: startPos.y + dirY * 150, z: startPos.z + dirZ * 150 },
            speed: pSpeed,
            damage: damage,
            projectileType: pType,
            weaponId: activeShell ? activeShell.id : 'naval_battery',
            warheadWeight: activeShell ? (activeShell.warheadWeight || 14.0) : 14.0,
            range: activeShell ? (activeShell.range || 1000) : 1000,
            gravity: gravity,
            velocity: velocity,
            blastRadius: blastRadius,
            vfxKey: vfxKey,
            sfxKey: sfxKey
          });
          gameState.addProjectile(proj);
      this.breakSpawnProtection();
        }
      }
    }

    // B. Anti-Air Machine Gun Fire (LMB when AA selected or when missiles selected)
    const isAaTriggered = (primaryFire || fire) && (this.selectedWeaponIndex === 3 || this.selectedWeaponIndex >= 4);
    const isAaReady = aaWeapon ? aaWeapon.isReady() : (this.secondaryCooldownTimer <= 0 && this.ammo > 0);
    if (isAaTriggered && aaWeapon && isAaReady) {
      aaWeapon.discharge();
      this.secondaryCooldownTimer = aaWeapon.cycleTimer || (1.0 / (aaWeapon.fireRate || 6.25));
      if (this.selectedWeaponIndex === 3) this.ammo = aaWeapon.currentAmmo;

      const cosP = Math.cos(this.turretPitch || 0);
      const dirX = Math.sin(this.turretYaw || this.heading) * cosP;
      const dirY = Math.sin(this.turretPitch || 0);
      const dirZ = Math.cos(this.turretYaw || this.heading) * cosP;

      const spread = (Math.random() - 0.5) * 0.02;
      const pSpeed = aaWeapon.speed || 150;
      const startPos = {
        x: this.position.x + dirX * 2.0,
        y: this.position.y + 2.8 + dirY * 2.0,
        z: this.position.z + dirZ * 2.0
      };

      const velocity = {
        x: (dirX + spread) * pSpeed,
        y: (dirY + spread) * pSpeed,
        z: (dirZ + spread) * pSpeed
      };

      if (gameState && gameState.addProjectile) {
        const proj = new Projectile({
          sourceUnitId: this.id,
          sourceType: this.type,
          targetUnitId: null,
          team: this.team,
          startPosition: startPos,
          targetPosition: { x: startPos.x + dirX * 150, y: startPos.y + dirY * 150, z: startPos.z + dirZ * 150 },
          speed: pSpeed,
          damage: aaWeapon.damage || 16,
          projectileType: 'bullet',
          weaponId: aaWeapon.id || 'ship_aa_cannon_40mm',
          warheadWeight: aaWeapon.warheadWeight || 0.45,
          range: aaWeapon.range || 700,
          gravity: 3.5,
          velocity: velocity,
          blastRadius: aaWeapon.blastRadius || 1.2,
          vfxKey: aaWeapon.vfxKey || 'vfx_flak_tracer',
          sfxKey: aaWeapon.sfxKey || 'sfx_aa_fire'
        });
        gameState.addProjectile(proj);
      this.breakSpawnProtection();
      }
    }

    // C. Deck Missile Launch (Space key fires active missile from ship deck/hull launch points)
    const isMissileTriggered = secondaryFire || (activeMissileWpn && this.getActiveWeapon() === activeMissileWpn && (primaryFire || fire));
    const isMissileReady = activeMissileWpn ? activeMissileWpn.isReady() : ((this.missileCooldownTimer || 0) <= 0);
    if (isMissileTriggered && activeMissileWpn && isMissileReady) {
      const isSamLaunch = Boolean((isTargetAir && samWpn) || activeMissileWpn.category === 'SAM' || activeMissileWpn.id === 'sm_2' || activeMissileWpn.id === 'ship_sam');
      const firingWpn = (isSamLaunch && samWpn) ? samWpn : activeMissileWpn;
      firingWpn.discharge();
      this.missileCooldownTimer = firingWpn.cycleTimer || (1.0 / (firingWpn.fireRate || 0.5));
      if (this.selectedWeaponIndex >= 3) this.ammo = firingWpn.currentAmmo;

      if (isSamLaunch && lockedAirTarget) {
        // Authentic Naval VLS SAM launch toward locked air target
        const lPoints = (this.launchPoints && this.launchPoints.length > 0) ? this.launchPoints : (unitsConfig.units?.ship?.launchPoints || []);
        const matchingLps = lPoints.filter(lp => lp.id.includes('sam') || lp.id.includes('vls') || lp.id.includes('cruise'));
        const activeLpList = matchingLps.length > 0 ? matchingLps : lPoints;
        this._shipCanisterCycle = (this._shipCanisterCycle || 0) + 1;
        const activeLp = activeLpList.length > 0 ? activeLpList[(this._shipCanisterCycle - 1) % activeLpList.length] : null;
        const lpOffset = activeLp ? (activeLp.localPosition || activeLp.offset) : { x: 0, y: 1.8, z: 3.5 };
        const startPos = this.transformLocalOffsetToWorld(lpOffset);

        if (gameState && gameState.addProjectile) {
          const proj = new Projectile({
            sourceUnitId: this.id,
            sourceType: this.type,
            targetUnitId: lockedAirTarget.id,
            team: this.team,
            startPosition: startPos,
            targetPosition: { ...lockedAirTarget.position },
            speed: firingWpn.speed || 145,
            damage: firingWpn.damage || 160,
            projectileType: 'missile',
            category: 'SAM',
            fuseType: 'proximity',
            proximityRadius: 6.5,
            seekerCone: 75,
            isCruiseMissile: false,
            gravity: 0,
            velocity: { x: 0, y: 35.0, z: 0 },
            blastRadius: firingWpn.blastRadius || 6.5,
            guidance: 'radar',
            turnRate: firingWpn.turnRate || 3.2,
            vfxKey: 'vfx_sam_launch',
            sfxKey: 'sfx_sam_launch'
          });
          proj.climbTimer = 0.45;
          gameState.addProjectile(proj);
          this.breakSpawnProtection();
        }
        return;
      }

      // Select launch points matching the active missile weapon type
      const isCruise = (activeMissileWpn.id === 'ship_cruise_missile');
      const allLps = (this.launchPoints && this.launchPoints.length > 0)
        ? this.launchPoints
        : (unitsConfig.units?.ship?.launchPoints || []);

      const matchingLps = allLps.filter(lp => isCruise ? lp.id.includes('cruise') : lp.id.includes('asm'));
      const activeLpList = matchingLps.length > 0 ? matchingLps : allLps;

      // Cycle between available launch points
      this._shipCanisterCycle = (this._shipCanisterCycle || 0) + 1;
      const activeLp = activeLpList.length > 0
        ? activeLpList[(this._shipCanisterCycle - 1) % activeLpList.length]
        : null;

      const lpOffset = activeLp ? (activeLp.localPosition || activeLp.offset) : { x: 0, y: 0.38, z: isCruise ? 2.45 : -1.09 };
      const startPos = this.transformLocalOffsetToWorld(lpOffset);

      const cosP = Math.cos(this.turretPitch || 0);
      const dirX = Math.sin(this.turretYaw || this.heading) * cosP;
      const dirZ = Math.cos(this.turretYaw || this.heading) * cosP;
      const pSpeed = activeMissileWpn.speed || 85;

      // Upward booster climb arc then cruise to target
      let velocity;
      if (activeLp && activeLp.direction) {
        // Rotate local direction vector by unit roll, pitch, and heading
        const hx = activeLp.direction[0], hy = activeLp.direction[1], hz = activeLp.direction[2];
        const cosR = Math.cos(this.roll || 0), sinR = Math.sin(this.roll || 0);
        const x1 = hx * cosR - hy * sinR, y1 = hx * sinR + hy * cosR, z1 = hz;
        const cosPch = Math.cos(this.pitch || 0), sinPch = Math.sin(this.pitch || 0);
        const x2 = x1, y2 = y1 * cosPch + z1 * sinPch, z2 = -y1 * sinPch + z1 * cosPch;
        const cosH = Math.cos(this.heading || 0), sinH = Math.sin(this.heading || 0);
        const lDirX = x2 * cosH + z2 * sinH;
        const lDirY = y2;
        const lDirZ = -x2 * sinH + z2 * cosH;

        if (isCruise) {
          // Vertical launch VLS
          velocity = { x: lDirX * 12.0, y: 32.0, z: lDirZ * 12.0 };
        } else {
          // Angled deck canister
          velocity = {
            x: (dirX * 0.4 + lDirX * 0.6) * pSpeed * 0.75,
            y: 22.0,
            z: (dirZ * 0.4 + lDirZ * 0.6) * pSpeed * 0.75
          };
        }
      } else {
        velocity = {
          x: dirX * pSpeed * 0.65,
          y: 28.0,
          z: dirZ * pSpeed * 0.65
        };
      }

      let tgtPos = null;
      if (this.designatedGroundPos) {
        tgtPos = { ...this.designatedGroundPos };
      } else if (this.directCommand && this.directCommand.aimPoint) {
        tgtPos = { ...this.directCommand.aimPoint };
      } else if (activeMissileWpn.lockedTargetId && gameState.getUnitById) {
        const u = gameState.getUnitById(activeMissileWpn.lockedTargetId);
        if (u) tgtPos = { ...u.position };
      } else if (this.targetEnemyId && gameState.getUnitById) {
        const u = gameState.getUnitById(this.targetEnemyId);
        if (u) tgtPos = { ...u.position };
      }
      if (!tgtPos) {
        tgtPos = { x: startPos.x + dirX * 300, y: startPos.y + 15, z: startPos.z + dirZ * 300 };
      }

      if (gameState && gameState.addProjectile) {
        const proj = new Projectile({
          sourceUnitId: this.id,
          sourceType: this.type,
          targetUnitId: this.designatedGroundTargetId || activeMissileWpn.lockedTargetId || this.targetEnemyId || this.radarTargetId || null,
          targetStructureId: this.designatedStructureId || null,
          team: this.team,
          startPosition: startPos,
          targetPosition: tgtPos,
          speed: pSpeed,
          damage: activeMissileWpn.damage || 140,
          projectileType: 'missile',
          weaponId: activeMissileWpn.id || 'ship_cruise_missile',
          warheadWeight: activeMissileWpn.warheadWeight || 450.0,
          range: activeMissileWpn.range || 2500,
          category: activeMissileWpn.category || 'anti-ship missile',
          fuseType: activeMissileWpn.fuseType || 'impact',
          proximityRadius: (activeMissileWpn.fuseType === 'proximity') ? 4.0 : 0,
          seekerCone: activeMissileWpn.seekerCone || 60,
          isCruiseMissile: (activeMissileWpn.category === 'land-attack cruise missile' || activeMissileWpn.id === 'ship_cruise_missile'),
          gravity: 0,
          velocity: velocity,
          blastRadius: activeMissileWpn.blastRadius || 7.5,
          guidance: activeMissileWpn.guidance || 'radar',
          turnRate: activeMissileWpn.turnRate || 1.4,
          vfxKey: activeMissileWpn.vfxKey || 'vfx_missile_cruise',
          sfxKey: activeMissileWpn.sfxKey || 'sfx_missile_launch',
          launchProfile: activeMissileWpn.launchProfile || null,
          launchHeading: this.heading
        });
        proj.climbTimer = 0.65;
        gameState.addProjectile(proj);
      this.breakSpawnProtection();
      }
    }
  }

  _updateFighterDirectPhysics(dt, gameState) {
    if (!this.directCommand) return;
    const phys = this.getEffectivePhysics();
    const cfg = this.directControlConfig || {};
    const { throttle = 0, steer = 0, arrowRoll = 0, arrowPitch = 0, aimDirection, freeLook = false } = this.directCommand;

    // 0. Ensure quaternion is initialized and normalized
    if (!this.quaternion || isNaN(this.quaternion.w)) {
      const initH = (this.heading || 0) * 0.5;
      this.quaternion = { x: 0, y: Math.sin(initH), z: 0, w: Math.cos(initH) };
    }

    // 0a. FLIR Targeting Pod Autopilot Level Flight Hold Invariant
    if (this.isInPodView) {
      const holdH = (this._podHoldHeading !== undefined) ? this._podHoldHeading : this.heading;
      const holdAlt = (this._podHoldAltitude !== undefined) ? this._podHoldAltitude : this.position.y;
      const holdSpeed = (this._podHoldSpeed !== undefined) ? this._podHoldSpeed : this.speed;
      this.heading = holdH;
      this.pitch = 0;
      this.roll = 0;
      this.aoa = 0;
      this.aoaDeg = 0;
      this.currentG = 1.0;
      this.position.y = holdAlt;
      this.speed = holdSpeed;
      this.quaternion = { x: 0, y: Math.sin(holdH * 0.5), z: 0, w: Math.cos(holdH * 0.5) };

      // Maintain steady horizontal cruise forward
      const vx = Math.sin(holdH) * this.speed;
      const vz = Math.cos(holdH) * this.speed;
      this.velocity = { x: vx, y: 0, z: vz };
      this.position.x += vx * dt;
      this.position.z += vz * dt;
      this.isLevelFlightHolding = true;
      return;
    }

    // 1. Throttle adjustment (W/S)
    const throttleMode = this.directCommand.throttleMode || 'hold';
    const isWActive = Boolean(this.directCommand.keyW || throttle > 0 || (this.directCommand.hasHeadingCommand && this.directCommand.relativeAngle !== null && Math.abs(this.directCommand.relativeAngle) < Math.PI * 0.55));
    const isSActive = Boolean(this.directCommand.keyS || this.directCommand.brake || throttle < 0);

    if (throttleMode === 'toggle') {
      if (this.directCommand.telegraphDelta > 0) {
        this.throttlePercent = Math.min(110, this.throttlePercent + 25);
      } else if (this.directCommand.telegraphDelta < 0) {
        this.throttlePercent = Math.max(0, this.throttlePercent - 25);
      }
    } else {
      if (isWActive) {
        this.throttlePercent = Math.min(110, this.throttlePercent + 35 * dt);
      } else if (isSActive) {
        this.throttlePercent = Math.max(0, this.throttlePercent - 35 * dt);
      } else if (this.throttlePercent > 100) {
        // WEP boost only while holding W; relaxes back to 100% on release
        this.throttlePercent = Math.max(100, this.throttlePercent - 25 * dt);
      }
    }
    this.isWepActive = (this.throttlePercent > 100);

    // Target thrust speed (unit-specific config from data/units.json, fallback to physics template)
    const maxSpeed = (cfg.maxSpeed || phys.maxSpeed || 48.0) * this.worldSpeedScale;
    const cruiseSpeed = (cfg.cruiseSpeed || (maxSpeed * 0.75));
    const wepSpeed = (cfg.wepSpeed || (maxSpeed * 1.15));
    const minSpd = (cfg.minSpeed || (maxSpeed * 0.35));
    const stallSpeed = (cfg.stallSpeed || phys.stallSpeed || (maxSpeed * 0.28));

    const afterburnerSpeedThreshold = cfg.afterburnerSpeedThreshold || (maxSpeed * 0.88);
    const transonicSpeedThreshold = cfg.transonicSpeedThreshold || (maxSpeed * 0.85);

    // Automatic Afterburner activation
    // Lights only after passing speed threshold (~Mach 0.95 or WEP > 100% while accelerating or holding W)
    // Non-afterburning aircraft (A-10, B-2, B-52, bombers without AB) NEVER light one (hasAfterburner: false)
    if (this.hasAfterburner) {
      const isAccelerating = (this.prevSpeed !== undefined && this.speed >= this.prevSpeed - 0.05);
      const isAboveSpeed = (this.speed >= afterburnerSpeedThreshold);
      const isWepAccelerating = (this.throttlePercent > 100 && this.speed >= cruiseSpeed && (isAccelerating || isWActive));
      this.afterburnerActive = Boolean(isAboveSpeed || isWepAccelerating || this.afterburnerBoostActive || (isWActive && this.throttlePercent > 100));
    } else {
      this.afterburnerActive = false;
      this.afterburnerBoostActive = false;
    }

    // Transonic crossing detection for sonic-boom sound and vapor cone effect
    if (this.prevSpeed !== undefined) {
      if (this.prevSpeed < transonicSpeedThreshold && this.speed >= transonicSpeedThreshold) {
        this.transonicVaporTimer = 0.8;
        this.sonicBoomTriggered = true;
      }
    }
    this.prevSpeed = this.speed;

    if (this.transonicVaporTimer > 0) {
      this.transonicVaporTimer = Math.max(0, this.transonicVaporTimer - dt);
    }

    let targetThrustSpeed = 0;
    if (this.afterburnerBoostActive) {
      targetThrustSpeed = wepSpeed * 1.25;
      this.isWepActive = true;
    } else if (this.throttlePercent <= 100) {
      targetThrustSpeed = minSpd + (this.throttlePercent / 100) * (maxSpeed - minSpd);
    } else {
      const wepRatio = (this.throttlePercent - 100) / 10;
      targetThrustSpeed = maxSpeed + wepRatio * (wepSpeed - maxSpeed);
    }

    // Flares countermeasure cooldown and trigger
    if (this.flareCooldown > 0) {
      this.flareCooldown = Math.max(0, this.flareCooldown - dt);
    }
    if (this.directCommand.deployFlares) {
      if (this.flaresAllowed !== false && (this.type !== 'bomber' || this.spec?.flaresAllowed !== false)) {
        this.deployFlares(gameState);
      }
    }

    // Landing Gear input processed in applyDirectCommand / toggleGear()
    if (this.noGearNoticeTimer > 0) {
      this.noGearNoticeTimer = Math.max(0, this.noGearNoticeTimer - dt);
    }
    if (this.directCommand.toggleGear) {
      this.directCommand.toggleGear = false;
    }

    const terrainH = getTerrainHeight(this.position.x, this.position.z) || 0;
    const altAboveSurface = Math.max(0, this.position.y - terrainH);

    // Auto-retract after takeoff (above 12m or speed > 18 m/s)
    if (this.isTakeoffPhase && this.gearState === 'DOWN' && (this.speed > 18.0 || altAboveSurface > 12.0)) {
      this.gearState = 'RETRACTING';
      this.isTakeoffPhase = false;
    }

    // Step gear state machine
    const gearTransitionSpeed = cfg.gearTransitionSpeed || 1.6;
    if (this.gearState === 'RETRACTING') {
      this.gearProgress = Math.min(1.0, (this.gearProgress !== undefined ? this.gearProgress : 0.0) + dt * gearTransitionSpeed);
      if (this.gearProgress >= 1.0) {
        this.gearState = 'UP';
      }
    } else if (this.gearState === 'EXTENDING') {
      this.gearProgress = Math.max(0.0, (this.gearProgress !== undefined ? this.gearProgress : 1.0) - dt * gearTransitionSpeed);
      if (this.gearProgress <= 0.0) {
        this.gearState = 'DOWN';
      }
    }

    // Aerodynamic drag penalty when gear is down
    const gearDownRatio = 1.0 - (this.gearProgress !== undefined ? this.gearProgress : (this.gearState === 'UP' ? 1.0 : 0.0));
    const gearDragPenalty = 1.0 + (this.gearDragFactor || 0.40) * gearDownRatio;

    // Speed limit warning for gear-down
    const gearMaxSpd = (this.gearMaxSpeed || (this.type === 'bomber' ? 22.0 : 28.0) * this.worldSpeedScale);
    this.gearOverspeed = (this.speed > gearMaxSpd && gearDownRatio > 0.15);

    // Bomb bay door state machine
    const isBomberAirframe = (this.baseClass === 'bomber' || this.type === 'bomber');
    if (this.directCommand && (this.directCommand.dropAirToGround || (isBomberAirframe && (this.directCommand.secondaryFire || this.directCommand.fireSecondary || this.directCommand.primaryFire)))) {
      this.bayDoorTimer = 0.6;
      this.bayDoorOpen = true;
    }

    if (this.bayDoorTimer > 0) {
      this.bayDoorTimer -= dt;
      this.bayDoorFactor = Math.min(1.0, (this.bayDoorFactor || 0.0) + dt * 4.0);
      this.bayDoorOpen = true;
    } else {
      this.bayDoorFactor = Math.max(0.0, (this.bayDoorFactor || 0.0) - dt * 2.0);
      this.bayDoorOpen = (this.bayDoorFactor > 0.01);
    }

    // Weight penalty from loaded bombs
    let weightPenalty = 1.0;
    if (this.weapons && this.weapons.length > 0) {
      const b2000 = this.weapons.find(w => w.id === 'bomb_2000lb');
      const b500 = this.weapons.find(w => w.id === 'bomb_500lb');
      if (b2000 && b2000.currentAmmo > 0) {
        weightPenalty *= 0.72; // -28% agility when 2000lb heavy bomb is loaded
      } else if (b500 && b500.currentAmmo > 0) {
        weightPenalty *= 0.88; // -12% agility when 500lb bomb is loaded
      }
    }
    this.agilityWeightPenalty = weightPenalty;

    const boostMult = this.afterburnerActive ? 1.45 : 1.0;
    const accel = (phys.acceleration || cfg.acceleration || 9.0) * this.worldSpeedScale * weightPenalty * boostMult / (1.0 + gearDownRatio * 0.25);
    const decel = (phys.drag || cfg.deceleration || 5.5) * this.worldSpeedScale * gearDragPenalty;
    if (this.speed < targetThrustSpeed) {
      this.speed = Math.min(targetThrustSpeed, this.speed + accel * dt);
    } else if (this.speed > targetThrustSpeed) {
      this.speed = Math.max(targetThrustSpeed, this.speed - decel * dt);
    }

    // 2. Extract current orientation frame from quaternion
    const axes = getQuatAxes(this.quaternion);
    const fwd = axes.fwd;     // Forward direction in world (+Z rotated)
    const right = axes.right; // Right direction in world (+X rotated)
    const up = axes.up;       // Up direction in world (+Y rotated)

    // 3. Gravity energy exchange on speed (climb slows down, dive speeds up)
    const diveFactor = (phys.diveAccel || cfg.diveAccelFactor || this.diveAccelFactor || 14.0);
    const climbFactor = (phys.climbRate || cfg.climbDecelFactor || this.climbDecelFactor || 16.0);
    if (fwd.y < -0.05) {
      this.speed = Math.min(95.0, this.speed + Math.abs(fwd.y) * diveFactor * dt);
    } else if (fwd.y > 0.05) {
      this.speed = Math.max(minSpd * 0.4, this.speed - fwd.y * climbFactor * dt);
    }

    // 4. Aerodynamic Corner-Speed & Control Authority
    // Dynamic pressure q = 0.5 * rho * v^2; control surface authority scales with sqrt(v / v_corner)
    const isBomberUnit = (this.baseClass === 'bomber' || this.type === 'bomber');
    const cornerSpd = (phys.cornerSpeed || (isBomberUnit ? 160.0 : 210.0)) * this.worldSpeedScale;
    const qRatio = Math.sqrt(Math.max(0.12, Math.min(1.0, this.speed / Math.max(1.0, cornerSpd))));
    const compressFactor = (this.speed > 400.0) ? Math.max(0.70, 1.0 - (this.speed - 400.0) * 0.0005) : 1.0;

    // Angle of Attack (AoA) estimation from previous velocity vector
    let currentAoA = 0;
    if (this.velocity) {
      const vMag = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z);
      if (vMag > 1.0) {
        const normVx = this.velocity.x / vMag;
        const normVy = this.velocity.y / vMag;
        const normVz = this.velocity.z / vMag;
        const dotFwd = Math.max(-1.0, Math.min(1.0, fwd.x * normVx + fwd.y * normVy + fwd.z * normVz));
        const dotUp = Math.max(-1.0, Math.min(1.0, up.x * normVx + up.y * normVy + up.z * normVz));
        currentAoA = Math.atan2(-dotUp, dotFwd);
      }
    }
    this.aoa = currentAoA;
    this.aoaDeg = (currentAoA * 180) / Math.PI;

    // Stall condition: below stall speed OR exceeding critical AoA
    const criticalAoADeg = phys.aoaStallDeg || (isBomberUnit ? 14.0 : 22.0);
    this.isStalled = (this.speed < stallSpeed) || (Math.abs(this.aoaDeg) > criticalAoADeg);
    const stallPenalty = this.isStalled ? 0.35 : 1.0;
    const controlAuthority = qRatio * compressFactor * stallPenalty * weightPenalty;

    // 5. Angular rate limits (from data/physics.json) with structural G-limiting
    const maxG = (this.maxG || phys.maxG || (isBomberUnit ? 3.0 : 9.0));
    const gLimitedRate = (maxG * 9.81) / Math.max(8.0, this.speed);

    const maxRollRate = (phys.rollRate || cfg.maxRollRate || (isBomberUnit ? 1.15 : 3.4)) * controlAuthority;
    const maxPitchRate = Math.min((phys.pitchRate || cfg.maxPitchRate || (isBomberUnit ? 0.85 : 1.9)) * controlAuthority, gLimitedRate);
    const maxYawRate = Math.min((phys.turnRate || cfg.maxYawRate || (isBomberUnit ? 0.75 : 1.4)) * controlAuthority, gLimitedRate * 0.7);

    // Rate increments for this frame
    let dPitch = 0;
    let dYaw = 0;
    let dRoll = 0;

    const flightMode = this.directCommand.flightControlMode || 'mouse_aim';
    const isPodView = Boolean(this.directCommand.isPodView);
    const isFreeLook = Boolean(freeLook || this.directCommand.freeLook);

    // 1. Dedicated keyboard attitude control (Arrow Keys)
    // ArrowLeft / ArrowRight: roll left / right around long body axis without changing heading or flight path direction
    // ArrowUp / ArrowDown: pitch nose up / down (attitude moves first; flight path follows through aerodynamics)
    const hasArrowRoll = (arrowRoll !== 0);
    const hasArrowPitch = (arrowPitch !== 0);

    if (hasArrowRoll) {
      // ArrowRight (arrowRoll > 0) rolls right (negative Z rotation in body frame)
      // ArrowLeft (arrowRoll < 0) rolls left (positive Z rotation in body frame)
      dRoll = (arrowRoll > 0 ? -1 : 1) * maxRollRate * dt;
    }

    if (hasArrowPitch) {
      // ArrowUp (arrowPitch > 0) pitches nose up (negative X rotation)
      // ArrowDown (arrowPitch < 0) pitches nose down (positive X rotation)
      dPitch = (arrowPitch > 0 ? -1 : 1) * maxPitchRate * dt;
    }

    // 2. Camera-Relative 3D Flight Navigation (W/A/D act relative to camera view)
    const hasHeadingCommand = Boolean(this.directCommand.hasHeadingCommand && (this.directCommand.desiredDirection || this.directCommand.desiredHeading !== null));

    if (hasHeadingCommand) {
      const desDir = this.directCommand.desiredDirection;
      if (desDir) {
        // Full 3D Camera Guidance:
        // Project target 3D look direction into aircraft body coordinates
        const localX = right.x * desDir.x + right.y * desDir.y + right.z * desDir.z;
        const localY = up.x * desDir.x + up.y * desDir.y + up.z * desDir.z;
        const localZ = fwd.x * desDir.x + fwd.y * desDir.y + fwd.z * desDir.z;

        // Pitch Error: localY > 0 -> target above -> pitch up (dPitch < 0)
        //              localY < 0 -> target below -> pitch down (dPitch > 0)
        const pitchError = Math.atan2(localY, Math.max(0.01, localZ));
        if (!hasArrowPitch) {
          dPitch = -Math.sign(pitchError) * Math.min(Math.abs(pitchError), maxPitchRate * dt);
        }

        // Yaw & Roll Error: localX > 0 -> target right -> bank and yaw right
        //                   localX < 0 -> target left -> bank and yaw left
        const yawError = Math.atan2(localX, Math.max(0.01, localZ));
        const desiredBank = Math.max(-1.15, Math.min(1.15, -Math.sign(yawError) * Math.min(Math.PI * 0.5, Math.abs(yawError)) * 1.5));
        const currentBank = Math.asin(Math.max(-1, Math.min(1, right.y)));
        const bankError = desiredBank - currentBank;

        if (!hasArrowRoll) {
          dRoll = Math.sign(bankError) * Math.min(Math.abs(bankError), maxRollRate * dt);
        }

        dYaw = Math.sign(yawError) * Math.min(Math.abs(yawError), maxYawRate * 0.85 * dt);
      } else {
        // 2D horizontal heading fallback
        const curHeading = Math.atan2(fwd.x, fwd.z);
        let headingDiff = normalizeAngle(this.directCommand.desiredHeading - curHeading);

        if (Math.abs(headingDiff) >= Math.PI - 0.05) {
          if (!this._aircraftTurnSign) this._aircraftTurnSign = 1;
          headingDiff = this._aircraftTurnSign * Math.PI;
        } else {
          this._aircraftTurnSign = Math.sign(headingDiff) || 1;
        }

        const desiredBank = Math.max(-1.15, Math.min(1.15, -Math.sign(headingDiff) * Math.min(Math.PI * 0.5, Math.abs(headingDiff)) * 1.5));
        const currentBank = Math.asin(Math.max(-1, Math.min(1, right.y)));
        const bankError = desiredBank - currentBank;

        if (!hasArrowRoll) {
          dRoll = Math.sign(bankError) * Math.min(Math.abs(bankError), maxRollRate * dt);
        }

        dYaw = Math.sign(headingDiff) * Math.min(Math.abs(headingDiff), maxYawRate * 0.85 * dt);

        if (!hasArrowPitch) {
          const vertErr = -Math.asin(Math.max(-1, Math.min(1, fwd.y)));
          const pitchAssist = Math.abs(Math.sin(currentBank)) * 0.45;
          dPitch = Math.sign(vertErr) * Math.min(Math.abs(vertErr), maxPitchRate * dt * 0.5) - pitchAssist * dt;
        }
      }
    } else {
      // With NO heading key pressed (hands-off), maintain current heading and attitude
      this._aircraftTurnSign = null;
      dYaw = 0;

      if (!hasArrowRoll) {
        const currentBank = Math.asin(Math.max(-1, Math.min(1, right.y)));
        dRoll = -Math.sign(currentBank) * Math.min(Math.abs(currentBank), maxRollRate * dt * 0.8);
      }

      if (!hasArrowPitch) {
        dPitch = 0; // Hold current pitch attitude without forced pitch moments
      }
    }

    // 6. Stall nose-drop & aerodynamic airframe buffeting
    if (this.isStalled) {
      const stallDeficit = Math.max(0, (stallSpeed - this.speed) / Math.max(1.0, stallSpeed));
      dPitch += (0.65 + stallDeficit * 0.45) * dt; // Positive X-rotation pitches nose down into relative wind
      // Recoverable buffet oscillation on airframe
      const buffetFreq = performance.now() * 0.038;
      dPitch += Math.sin(buffetFreq) * (0.025 + stallDeficit * 0.035) * dt;
      dRoll += Math.cos(buffetFreq * 1.25) * 0.035 * dt;
    }

    // 7. G-load calculation & Energy-based speed bleeding in hard turns
    const turnRateMag = Math.hypot(dPitch, dYaw) / Math.max(0.0001, dt);
    const normalAccel = turnRateMag * this.speed;
    const computedG = Math.max(0.2, (up.y || 1.0) + (normalAccel / 9.81));
    this.currentG = Math.min(maxG, computedG);

    // Energy bleed: induced drag grows with (G - 1)^1.45 + sin^2(AoA)
    // Holding forward drive (W active) delivers full thrust countering turn drag, preventing speed loss while turning!
    const excessG = Math.max(0.0, this.currentG - 1.0);
    const inducedFactor = phys.inducedDragFactor || (isBomberUnit ? 0.52 : 0.38);
    const sinAoA = Math.sin(this.aoa || 0);
    const energyBleedRate = (Math.pow(excessG, 1.45) * inducedFactor * 14.5) + (sinAoA * sinAoA * 42.0);
    if (!isWActive && this.speed > minSpd && excessG > 0.15) {
      this.speed = Math.max(minSpd, this.speed - energyBleedRate * dt);
    }

    // Aerodynamic Telemetry for Camera, Audio & HUD
    this.dynamicPressure = 0.5 * 1.225 * this.speed * this.speed;
    this.machNumber = this.speed / 340.3;
    const vortexThresh = phys.vortexGThreshold || (isBomberUnit ? 2.5 : 4.5);
    this.wingtipVortexActive = (this.currentG >= vortexThresh || Math.abs(this.aoaDeg) >= 15.0);
    this.transonicVaporActive = (this.machNumber >= 0.94 && this.machNumber <= 1.06);

    // Apply incremental rotations to quaternion using instantaneous angular velocity vector
    const rotMagnitude = Math.hypot(dPitch, dYaw, dRoll);
    if (rotMagnitude > 0.000001) {
      const dq = quatFromAxisAngle(dPitch / rotMagnitude, dYaw / rotMagnitude, dRoll / rotMagnitude, rotMagnitude);
      this.quaternion = quatNormalize(quatMultiply(this.quaternion, dq));
    }

    // Re-extract forward vector after orientation update
    const updatedAxes = getQuatAxes(this.quaternion);
    const updatedFwd = updatedAxes.fwd;

    // 6. 3D Position Integration with aerodynamic flight path lag
    // Nose rotates first (attitude control); flight path (velocity) follows gradually through aerodynamics
    if (!this.velocity) {
      this.velocity = { x: updatedFwd.x * this.speed, y: updatedFwd.y * this.speed, z: updatedFwd.z * this.speed };
    }
    const targetVx = updatedFwd.x * this.speed;
    let targetVy = updatedFwd.y * this.speed;
    const targetVz = updatedFwd.z * this.speed;

    const rawCeiling = this.flightCeiling || phys.ceiling || (isBomberAirframe ? 4000.0 : 450.0);
    // Normalize if specified in display meters for fighters (e.g. 4500m -> 450.0)
    const flightCeiling = (!isBomberAirframe && rawCeiling > 1000) ? rawCeiling / 10.0 : rawCeiling;

    // Soft ceiling mechanics for fighters:
    // Smooth fade of climb rate and vertical thrust as aircraft nears 4500m (450.0 sim units)
    if (!isBomberAirframe) {
      const softMargin = 25.0; // 250m soft fade zone (425.0 to 450.0 sim units = 4250m to 4500m)
      const softFloor = flightCeiling - softMargin;
      if (this.position.y > softFloor) {
        const proximity = Math.min(1.0, Math.max(0.0, (this.position.y - softFloor) / softMargin));
        if (targetVy > 0) {
          // Vertical climb authority decays smoothly to zero at the ceiling
          targetVy *= (1.0 - proximity);
        }
        if (updatedFwd.y > 0 && this.position.y >= flightCeiling - 4.0) {
          // Gentle aerodynamic restorative pitch-down moment easing into level cruise at ceiling
          const qLevel = quatFromAxisAngle(1, 0, 0, (proximity * 0.6) * dt);
          this.quaternion = quatNormalize(quatMultiply(this.quaternion, qLevel));
        }
        if (this.position.y >= flightCeiling && this.velocity.y > 0) {
          this.velocity.y *= Math.max(0.0, 1.0 - 6.0 * dt);
        }
      }
    }

    const followRate = hasArrowPitch ? 3.5 : 8.5;
    const followFactor = 1.0 - Math.exp(-followRate * dt);
    this.velocity.x += (targetVx - this.velocity.x) * followFactor;
    this.velocity.y += (targetVy - this.velocity.y) * followFactor;
    this.velocity.z += (targetVz - this.velocity.z) * followFactor;

    this.position.x += this.velocity.x * dt;
    this.position.y += this.velocity.y * dt;
    this.position.z += this.velocity.z * dt;

    // 7. Flight ceiling enforcement
    if (isBomberAirframe) {
      if (this.position.y > flightCeiling) {
        this.position.y = flightCeiling;
        if (updatedFwd.y > 0) {
          const qLevel = quatFromAxisAngle(1, 0, 0, 1.2 * dt);
          this.quaternion = quatNormalize(quatMultiply(this.quaternion, qLevel));
        }
      }
    } else {
      // Soft cushion buffer: strictly prevents aircraft from exceeding ceiling meaningfully
      if (this.position.y > flightCeiling + 0.5) {
        this.position.y = flightCeiling + 0.5;
        if (this.velocity.y > 0) this.velocity.y = 0;
      }
    }

    // 8. Surface & Water Crash Detection (Safe during runway takeoff on gear)
    const terrain = getTerrainAt(this.position.x, this.position.z);
    const surfaceHeight = terrain ? terrain.height : 0;

    if (!this.isTakeoffPhase && this.position.y <= surfaceHeight + 0.35) {
      this.position.y = surfaceHeight;
      this.health = 0;
      this.isCrashed = true;
      if (gameState) {
        const impactData = {
          x: this.position.x,
          y: surfaceHeight + 0.5,
          z: this.position.z,
          surface: terrain && terrain.type === 'sea' ? 'sea' : 'land',
          hitUnitId: this.id,
          hitDetails: { destroyed: true, compartment: 'airframe' }
        };
        if (gameState.addRecentImpact) {
          gameState.addRecentImpact(impactData);
        } else if (gameState.recentImpacts) {
          gameState.recentImpacts.push(impactData);
        }
      }
    }

    // 9. Update legacy Euler angles for UI HUD, radar, minimap and telemetry
    const curAxes = getQuatAxes(this.quaternion);
    this.heading = Math.atan2(curAxes.fwd.x, curAxes.fwd.z);
    this.pitch = Math.asin(Math.max(-1, Math.min(1, curAxes.fwd.y)));
    this.roll = Math.asin(Math.max(-1, Math.min(1, curAxes.right.y)));
  }

  _updateFighterGuns(dt, gameState) {
    if (!this.directCommand) return;
    const cfg = this.directControlConfig || {};
    const { fire = false, primaryFire = false, secondaryFire = false, dropAirToGround = false } = this.directCommand;
    const activeWeapon = (this.weapons && this.weapons[this.selectedAamIndex || 1]) || this.getActiveWeapon();

    // 1. Seeker acquisition & lock synchronization for guided missiles & bombs
    if (this.lockState === 'locked' && this.lockedTargetId) {
      if (activeWeapon) activeWeapon.lockedTargetId = this.lockedTargetId;
      if (this.sensor && (this.sensor.canDesignateGround || this.type === 'bomber')) {
        this.designatedGroundTargetId = this.lockedTargetId;
      }
    } else if (this.lockState === 'locking') {
      // In-progress radar acquisition via updateLockStateMachine - preserve state
    } else if (this.type !== 'bomber' && activeWeapon && (activeWeapon.guidance === 'heat' || activeWeapon.guidance === 'radar') && (!this.radarTracks || this.radarTracks.length === 0)) {
      const fovDeg = activeWeapon.seekerFov || 35;
      const maxFovRad = (fovDeg * 0.5) * (Math.PI / 180);
      const maxRange = activeWeapon.range || 60;

      const cosP = Math.cos(this.pitch);
      const noseX = Math.sin(this.heading) * cosP;
      const noseY = Math.sin(this.pitch);
      const noseZ = Math.cos(this.heading) * cosP;

      let bestTarget = null;
      let minAngle = Infinity;

      if (gameState && gameState.getUnits) {
        for (const u of gameState.getUnits()) {
          if (u.team !== this.team && u.health > 0 && u.domain === 'air') {
            const dx = u.position.x - this.position.x;
            const dy = u.position.y - this.position.y;
            const dz = u.position.z - this.position.z;
            const dist = Math.hypot(dx, dy, dz);
            if (dist > 0.1 && dist <= maxRange) {
              const dot = (dx * noseX + dy * noseY + dz * noseZ) / dist;
              const clampedDot = Math.max(-1, Math.min(1, dot));
              const angle = Math.acos(clampedDot);
              if (angle <= maxFovRad && angle < minAngle) {
                minAngle = angle;
                bestTarget = u;
              }
            }
          }
        }
      }

      if (bestTarget) {
        const reqLockTime = activeWeapon.lockTime || 1.2;
        this.lockTimer = (this.lockTimer || 0) + dt;
        if (this.lockTimer >= reqLockTime) {
          this.lockState = 'locked';
          this.lockedTargetId = bestTarget.id;
          activeWeapon.lockedTargetId = bestTarget.id;
        } else {
          this.lockState = 'locking';
          this.lockedTargetId = null;
          activeWeapon.lockedTargetId = null;
        }
        this.potentialTargetId = bestTarget.id;
      } else {
        this.lockState = 'searching';
        this.lockTimer = 0;
        this.lockedTargetId = null;
        this.potentialTargetId = null;
        activeWeapon.lockedTargetId = null;
      }
    } else if (this.lockState !== 'locking' && this.lockState !== 'locked') {
      this.lockState = (this.radarTracks && this.radarTracks.length > 0) ? 'searching' : 'idle';
      this.lockTimer = 0;
      this.lockedTargetId = null;
      this.potentialTargetId = null;
    }

    // 2. Gun Cooling & Jamming
    const coolRate = cfg.coolRate || 0.28;
    this.gunHeat = Math.max(0, this.gunHeat - coolRate * dt);
    if (this.isGunJammed && this.gunHeat <= 0.45) {
      this.isGunJammed = false;
    }

    if (this.attackCooldownTimer > 0) {
      this.attackCooldownTimer = Math.max(0, this.attackCooldownTimer - dt);
    }
    if (this.noTargetWarningTimer > 0) {
      this.noTargetWarningTimer = Math.max(0, this.noTargetWarningTimer - dt);
    }
    if (this.secondaryCooldownTimer > 0) {
      this.secondaryCooldownTimer = Math.max(0, this.secondaryCooldownTimer - dt);
    }

    const cannonWpn = (this.weapons && this.weapons.length > 0)
      ? (this.weapons.find(w => w.id === 'fighter_cannon_20mm' || w.category === 'cannon') || null)
      : null;
    const isCannonTriggered = !this.isInPodView && cannonWpn && (primaryFire || (fire && this.selectedWeaponIndex === this.weapons.indexOf(cannonWpn)));
    const isCannonReady = cannonWpn ? cannonWpn.isReady() : (this.attackCooldownTimer <= 0 && this.ammo > 0);

    // Primary Fire: 20mm Internal Cannon (LMB) - Excluded for Bombers
    if (this.type !== 'bomber' && isCannonTriggered && !this.isGunJammed && isCannonReady) {
      const fireInterval = cannonWpn ? (cannonWpn.cycleTimer || (1.0 / (cannonWpn.fireRate || 10))) : (60 / (cfg.cannonRpm || 600));
      this.attackCooldownTimer = fireInterval;

      if (cannonWpn) {
        cannonWpn.discharge();
        if (this.selectedWeaponIndex === 0) this.ammo = cannonWpn.currentAmmo;
      } else {
        this.ammo = Math.max(0, this.ammo - 1);
      }

      const overheatRate = cfg.overheatRate || 0.05;
      this.gunHeat += overheatRate;
      if (this.gunHeat >= 1.0) {
        this.gunHeat = 1.0;
        this.isGunJammed = true;
      }

      let dirX, dirY, dirZ;
      if (this.quaternion) {
        const axes = getQuatAxes(this.quaternion);
        dirX = axes.fwd.x;
        dirY = axes.fwd.y;
        dirZ = axes.fwd.z;
      } else {
        const cosPitch = Math.cos(this.pitch || 0);
        dirX = Math.sin(this.heading || 0) * cosPitch;
        dirY = Math.sin(this.pitch || 0);
        dirZ = Math.cos(this.heading || 0) * cosPitch;
      }
      const pSpeed = cannonWpn ? cannonWpn.speed : (cfg.bulletSpeed || 180);

      // Inherit aircraft forward velocity + muzzle velocity
      const acVx = dirX * (this.speed || 0);
      const acVy = dirY * (this.speed || 0);
      const acVz = dirZ * (this.speed || 0);

      const velocity = {
        x: acVx + dirX * pSpeed,
        y: acVy + dirY * pSpeed,
        z: acVz + dirZ * pSpeed
      };

      const gunHp = (this.hardpoints && this.hardpoints.find(h => h.id === 'hp_internal_gun' || h.id === 'gun_main' || h.mountType === 'turret')) ||
                    { offset: { x: 0, y: 0.08, z: 2.35 } };
      const gunOffset = gunHp.localPosition || gunHp.offset || { x: 0, y: 0.08, z: 2.35 };
      const startPos = this.transformLocalOffsetToWorld(gunOffset);

      const pDamage = cannonWpn ? cannonWpn.damage : (cfg.cannonDamage || 18);
      const vfxKey = cannonWpn ? cannonWpn.vfxKey : 'vfx_tracer_yellow';
      const sfxKey = cannonWpn ? cannonWpn.sfxKey : 'sfx_cannon_fire';

      if (gameState && gameState.addProjectile) {
        const proj = new Projectile({
          sourceUnitId: this.id,
          sourceType: this.type,
          targetUnitId: null,
          team: this.team,
          startPosition: startPos,
          targetPosition: { x: startPos.x + dirX * 300, y: startPos.y + dirY * 300, z: startPos.z + dirZ * 300 },
          speed: pSpeed,
          damage: pDamage,
          projectileType: 'bullet',
          weaponId: cannonWpn ? cannonWpn.id : 'fighter_cannon_20mm',
          warheadWeight: cannonWpn ? (cannonWpn.warheadWeight || 0.12) : 0.12,
          range: cannonWpn ? (cannonWpn.range || 600) : 600,
          gravity: 9.8,
          velocity: velocity,
          blastRadius: cannonWpn ? (cannonWpn.blastRadius || 0.5) : 0.5,
          guidance: 'none',
          vfxKey: vfxKey,
          sfxKey: sfxKey
        });
        gameState.addProjectile(proj);
      this.breakSpawnProtection();
      }
    }

    // Secondary Fire: Missiles / Rockets / Bombs (Space for AAM, B / MMB for Air-to-Ground)
    let secWeapon = null;
    let isSecTriggered = false;

    const isBomberUnit = (this.baseClass === 'bomber' || this.type === 'bomber');
    const phys = this.getEffectivePhysics();
    this._bombSalvoTimer = Math.max(0, (this._bombSalvoTimer || 0) - dt);
    const bombSpacing = (this.bombReleaseSpacing !== undefined) ? this.bombReleaseSpacing : (phys.bombReleaseSpacing || 0.12);

    if (isBomberUnit) {
      const isBombTriggered = primaryFire || secondaryFire || dropAirToGround || fire;
      const bWeapon = this.getActiveWeapon();
      if (isBombTriggered) {
        // Space hold keeps bay doors open automatically
        this.bayDoorTimer = 0.6;
        this.bayDoorOpen = true;
        if (bWeapon && bWeapon.currentAmmo > 0 && this._bombSalvoTimer <= 0) {
          secWeapon = bWeapon;
          isSecTriggered = true;
          this._bombSalvoTimer = bombSpacing;
          // Continuous salvo release without reload pause between bombs
          bWeapon.currentAmmo--;
          if (bWeapon.currentAmmo <= 0) {
            bWeapon.currentAmmo = 0;
            bWeapon.state = (bWeapon.reserveAmmo > 0 || bWeapon.reserveAmmo === -1) ? 'RELOADING' : 'EMPTY';
            bWeapon.reloadTimer = bWeapon.reloadTime;
            bWeapon.cycleTimer = 0;
          } else {
            bWeapon.state = 'FIRING';
            bWeapon.cycleTimer = bombSpacing;
          }
          this.ammo = bWeapon.currentAmmo;
          this.secondaryCooldownTimer = 0;
        }
      } else {
        this._bombSalvoTimer = 0;
      }
    } else if (this.isInPodView && (fire || primaryFire || secondaryFire || dropAirToGround)) {
      // In FLIR targeting pod view: releasing guided bomb
      const gStatus = this.getGuidedBombStatus(gameState);
      if (gStatus.isValid && gStatus.bomb) {
        secWeapon = gStatus.bomb;
        isSecTriggered = true;
        this.bayDoorTimer = 1.4;
        this.bayDoorOpen = true;
      } else {
        this.guidedBombFeedback = gStatus.message;
        isSecTriggered = false;
      }
    } else if (dropAirToGround) {
      const gBomb = this.getEquippedGuidedBomb();
      if (gBomb && gBomb.currentAmmo > 0) {
        const gStatus = this.getGuidedBombStatus(gameState);
        if (gStatus.isValid) {
          secWeapon = gBomb;
          isSecTriggered = true;
          this.bayDoorTimer = 1.4;
          this.bayDoorOpen = true;
        } else if (gStatus.status === 'OUT_OF_RANGE') {
          this.guidedBombFeedback = gStatus.message;
          isSecTriggered = false;
        } else {
          this.guidedBombFeedback = gStatus.message;
          // Fallback to unguided if no valid guided designation
          const agWpn = (this.getActiveWeapon && this.getActiveWeapon()) && (this.getActiveWeapon().type === 'bomb' || this.getActiveWeapon().type === 'rocket' || this.getActiveWeapon().category?.includes('bomb') || this.getActiveWeapon().category?.includes('rocket')) ? this.getActiveWeapon() : null;
          secWeapon = agWpn || (this.weapons && this.weapons[this.selectedAgIndex || 5]) || (this.getActiveWeapon && this.getActiveWeapon()) || null;
          isSecTriggered = true;
        }
      } else {
        const agWpn = (this.getActiveWeapon && this.getActiveWeapon()) && (this.getActiveWeapon().type === 'bomb' || this.getActiveWeapon().type === 'rocket' || this.getActiveWeapon().category?.includes('bomb') || this.getActiveWeapon().category?.includes('rocket')) ? this.getActiveWeapon() : null;
        secWeapon = agWpn || (this.weapons && this.weapons[this.selectedAgIndex || 5]) || (this.getActiveWeapon && this.getActiveWeapon()) || null;
        isSecTriggered = true;
      }
      if (secWeapon && (secWeapon.type === 'bomb' || secWeapon.category?.includes('bomb'))) {
        this.bayDoorTimer = 1.4;
        this.bayDoorOpen = true;
      }
    } else if (secondaryFire) {
      const aamWpn = (this.getActiveWeapon && this.getActiveWeapon()) && (this.getActiveWeapon().type === 'missile' || this.getActiveWeapon().category?.includes('missile')) ? this.getActiveWeapon() : null;
      secWeapon = aamWpn || (this.weapons && this.weapons[this.selectedAamIndex || 1]) || (this.getActiveWeapon && this.getActiveWeapon()) || null;
      isSecTriggered = true;
    } else if (fire && this.selectedWeaponIndex >= 0) {
      secWeapon = (this.getActiveWeapon && this.getActiveWeapon()) || (this.weapons && this.weapons[this.selectedWeaponIndex]);
      isSecTriggered = true;
    }

    const isSecReady = secWeapon ? (isBomberUnit ? true : secWeapon.isReady()) : (this.secondaryCooldownTimer <= 0);
    if (isSecTriggered && secWeapon && isSecReady) {
      if (!isBomberUnit) {
        secWeapon.discharge();
        this.secondaryCooldownTimer = secWeapon.cycleTimer || (1.0 / (secWeapon.fireRate || 0.5));
        if (this.selectedWeaponIndex > 0) this.ammo = secWeapon.currentAmmo;
      }

      let dirX, dirY, dirZ;
      if (this.quaternion) {
        const axes = getQuatAxes(this.quaternion);
        dirX = axes.fwd.x;
        dirY = axes.fwd.y;
        dirZ = axes.fwd.z;
      } else {
        const cosPitch = Math.cos(this.pitch || 0);
        dirX = Math.sin(this.heading || 0) * cosPitch;
        dirY = Math.sin(this.pitch || 0);
        dirZ = Math.cos(this.heading || 0) * cosPitch;
      }

      const pType = secWeapon.type || 'missile';
      const pSpeed = secWeapon.speed || 150;

      // Identify active hardpoint for this discharge (cycle through assigned hardpoints)
      const hpIds = secWeapon.hardpointIds || [];
      secWeapon._hpCycle = (secWeapon._hpCycle || 0);
      const activeHpId = hpIds.length > 0 ? hpIds[secWeapon._hpCycle % hpIds.length] : 'hp_fuselage_c';
      secWeapon._hpCycle++;

      const activeHp = (this.hardpoints && this.hardpoints.find(h => h.id === activeHpId)) ||
                       (this.hardpoints && this.hardpoints.find(h => h.mountType !== 'turret')) ||
                       { offset: { x: 0, y: -0.22, z: -0.35 } };
      const hpOffset = activeHp.localPosition || activeHp.offset || { x: 0, y: -0.22, z: -0.35 };
      const startPos = this.transformLocalOffsetToWorld(hpOffset);

      let bGravity = 0;
      let velocity = null;

      // Inherit aircraft velocity
      const acVx = dirX * (this.speed || 0);
      const acVy = dirY * (this.speed || 0);
      const acVz = dirZ * (this.speed || 0);

      if (pType === 'bomb') {
        bGravity = 14.0;
        // Drops from aircraft with forward momentum + downward separation impulse
        velocity = {
          x: acVx,
          y: acVy - 2.5,
          z: acVz
        };
      } else if (pType === 'rocket') {
        bGravity = 2.0;
        // Rocket motor ignites with aircraft forward momentum + motor speed
        velocity = {
          x: acVx + dirX * pSpeed,
          y: acVy + dirY * pSpeed,
          z: acVz + dirZ * pSpeed
        };
      } else {
        // Missile: accelerates away from aircraft forward velocity
        bGravity = 0;
        velocity = {
          x: acVx + dirX * pSpeed,
          y: acVy + dirY * pSpeed,
          z: acVz + dirZ * pSpeed
        };
      }

      const pDamage = secWeapon.damage || 80;
      const blastRadius = secWeapon.blastRadius || 4.0;
      const guidance = secWeapon.guidance || 'none';
      const turnRate = secWeapon.turnRate || 0;
      const vfxKey = secWeapon.vfxKey || 'vfx_missile_smoke';
      const sfxKey = secWeapon.sfxKey || 'sfx_missile_launch';

      if (gameState && gameState.addProjectile) {
        let tgtPos = null;
        let tgtId = null;
        if (this.selectedGroundTargets && this.selectedGroundTargets.length > 0) {
          tgtId = this.selectedGroundTargets[0];
          // Rotate target queue so subsequent releases track consecutive designated targets
          if (this.selectedGroundTargets.length > 1) {
            this.selectedGroundTargets.push(this.selectedGroundTargets.shift());
            this.designatedGroundTargetId = this.selectedGroundTargets[0];
          }
        } else {
          tgtId = secWeapon.lockedTargetId || this.designatedGroundTargetId || this.lockedTargetId || this.targetEnemyId || this.radarTargetId;
        }

        // Resolve the FLIR / tactical designation to a unit, a base structure or a ground point
        const resolvedDesignation = this._resolveGroundDesignation(gameState, tgtId);
        let targetStructureId = null;
        if (resolvedDesignation) {
          tgtPos = { ...resolvedDesignation.position };
          if (resolvedDesignation.kind === 'structure') {
            targetStructureId = resolvedDesignation.id;
            tgtId = resolvedDesignation.id;
          }
        }
        this.designatedStructureId = targetStructureId;
        if (!tgtPos) {
          tgtPos = { x: startPos.x + dirX * 300, y: startPos.y + dirY * 300, z: startPos.z + dirZ * 300 };
        }

        const proj = new Projectile({
          sourceUnitId: this.id,
          sourceType: this.type,
          targetUnitId: targetStructureId ? null : (tgtId || null),
          targetStructureId: targetStructureId || this.designatedStructureId || null,
          team: this.team,
          startPosition: startPos,
          targetPosition: tgtPos,
          speed: pSpeed,
          damage: pDamage,
          projectileType: pType,
          category: secWeapon.category || pType,
          weaponId: secWeapon.id || null,
          warheadWeight: secWeapon.warheadWeight || (pType === 'bomb' ? 430 : 10),
          range: secWeapon.range || 1600,
          fuseType: secWeapon.fuseType || (pType === 'missile' ? 'proximity' : 'impact'),
          proximityRadius: (secWeapon.fuseType === 'proximity') ? 4.0 : 0,
          seekerCone: secWeapon.seekerCone || 50,
          isCruiseMissile: (secWeapon.category === 'land-attack cruise missile'),
          gravity: bGravity,
          drag: (pType === 'bomb') ? 0.0008 : (secWeapon.drag || 0),
          velocity: velocity,
          blastRadius: blastRadius,
          guidance: guidance,
          turnRate: turnRate,
          cep: secWeapon.cep !== undefined ? secWeapon.cep : (pType === 'bomb' && guidance !== 'none' ? 0.5 : 0),
          glideRatio: secWeapon.glideRatio || 0,
          vfxKey: vfxKey,
          sfxKey: sfxKey
        });
        gameState.addProjectile(proj);
      this.breakSpawnProtection();
      }
    }
  }

  takeCompartmentDamage(amount, impactLocation = null, projectileType = 'shell') {
    if (this.isSpawnProtected) {
      return {
        remainingHp: this.health,
        damageDealt: 0,
        damagedCompartment: 'none',
        compartmentStatus: 'protected',
        hasDetonated: false,
        isBomb: projectileType === 'bomb'
      };
    }
    this.suppressionTimer = 2.5;

    if (!this.compartments || this.compartments.length === 0) {
      return {
        remainingHp: this.takeDamage(amount),
        damageDealt: Math.round(amount),
        damagedCompartment: 'hull',
        compartmentStatus: 'nominal',
        hasDetonated: false,
        isBomb: projectileType === 'bomb'
      };
    }

    const isBomb = (projectileType === 'bomb');
    let targetCompId = 'hull';

    if (isBomb) {
      // Bombs produce massive structural concussive damage to hull + deck compartment
      const hullComp = this.compartments.find(c => c.id === 'hull') || this.compartments[0];
      const hullDamage = amount * 0.6;
      hullComp.currentHp = Math.max(0, hullComp.currentHp - hullDamage);
      if (hullComp.currentHp <= 0) hullComp.status = 'destroyed';
      else if (hullComp.currentHp < hullComp.maxHp * 0.5) hullComp.status = 'damaged';

      // Pick secondary compartment for remaining 40%
      const secondaryPool = ['engine', 'rudder', 'magazine'];
      targetCompId = secondaryPool[Math.floor(Math.random() * secondaryPool.length)];
    } else {
      // Pick targeted compartment: random weighted distribution
      const compWeights = [
        { id: 'hull', weight: 45 },
        { id: 'engine', weight: 25 },
        { id: 'rudder', weight: 15 },
        { id: 'magazine', weight: 15 }
      ];
      const rand = Math.random() * 100;
      let sum = 0;
      for (const cw of compWeights) {
        sum += cw.weight;
        if (rand <= sum) {
          targetCompId = cw.id;
          break;
        }
      }
    }

    const comp = this.compartments.find(c => c.id === targetCompId) || this.compartments[0];
    const compDamage = isBomb ? (amount * 0.4) : amount;
    comp.currentHp = Math.max(0, comp.currentHp - compDamage);
    if (comp.currentHp <= 0) {
      comp.status = 'destroyed';
    } else if (comp.currentHp < comp.maxHp * 0.5) {
      comp.status = 'damaged';
    }

    // Magazine detonation risk!
    let totalDmg = amount;
    let hasDetonated = false;
    if (comp.id === 'magazine' && comp.currentHp <= 0) {
      const detChance = isBomb ? 0.50 : (comp.detonationChance || 0.28);
      if (Math.random() < detChance) {
        totalDmg += 140; // Massive catastrophic explosion!
        hasDetonated = true;
      }
    }

    const effectiveDamage = Math.max(1, totalDmg - this.armor * 0.2);
    this.health = Math.max(0, this.health - effectiveDamage);

    return {
      remainingHp: this.health,
      damageDealt: Math.round(effectiveDamage),
      damagedCompartment: comp.id,
      compartmentStatus: comp.status,
      hasDetonated,
      isBomb
    };
  }

  takeArmorDamage(amount, impactLocation = null, projDir = null, projectileType = 'shell') {
    this.suppressionTimer = 2.5;

    if (projectileType === 'smoke') {
      const dmg = 5;
      this.health = Math.max(0, this.health - dmg);
      return {
        remainingHp: this.health,
        damageDealt: dmg,
        hitZone: 'smoke',
        isRicochet: false,
        isSmoke: true
      };
    }

    // 1. Determine hit zone (front / side / rear)
    let hitZone = 'side';
    let angleOfIncidence = 0;
    let isRicochet = false;

    const heading = this.heading || 0;
    const fwdX = Math.sin(heading);
    const fwdZ = Math.cos(heading);
    const rgtX = Math.cos(heading);
    const rgtZ = -Math.sin(heading);

    let normInX = 0;
    let normInZ = 0;
    if (projDir) {
      const inX = -projDir.x;
      const inZ = -projDir.z;
      const inLen = Math.hypot(inX, inZ) || 1;
      normInX = inX / inLen;
      normInZ = inZ / inLen;
    }

    if (impactLocation) {
      const dx = impactLocation.x - this.position.x;
      const dz = impactLocation.z - this.position.z;
      const localZ = dx * fwdX + dz * fwdZ;
      if (localZ > 0.8) {
        hitZone = 'front';
      } else if (localZ < -0.8) {
        hitZone = 'rear';
      } else {
        hitZone = 'side';
      }
    } else if (projDir) {
      const dotFwd = normInX * fwdX + normInZ * fwdZ;
      if (dotFwd > 0.6) {
        hitZone = 'front';
      } else if (dotFwd < -0.6) {
        hitZone = 'rear';
      } else {
        hitZone = 'side';
      }
    }

    // Calculate angle of incidence relative to the surface normal of the struck zone
    if (projDir) {
      if (hitZone === 'front') {
        const cosAngle = Math.max(-1, Math.min(1, normInX * fwdX + normInZ * fwdZ));
        angleOfIncidence = Math.acos(cosAngle);
      } else if (hitZone === 'rear') {
        const cosAngle = Math.max(-1, Math.min(1, -(normInX * fwdX + normInZ * fwdZ)));
        angleOfIncidence = Math.acos(cosAngle);
      } else {
        const cosAngle = Math.max(-1, Math.min(1, Math.abs(normInX * rgtX + normInZ * rgtZ)));
        angleOfIncidence = Math.acos(cosAngle);
      }
    }

    this.lastHitZone = hitZone;

    // 2. Armor and damage calculation
    let effectiveArmorMult = 1.0;
    let damageMult = 1.0;

    if (projectileType === 'blast' || projectileType === 'bomb') {
      effectiveArmorMult = 0.7;
      damageMult = projectileType === 'bomb' ? 1.6 : 1.0;
    } else if (hitZone === 'front') {
      effectiveArmorMult = 1.8;
      damageMult = 0.70;
      if (angleOfIncidence > 1.15) { // > 66 degrees glancing angle
        isRicochet = true;
      }
    } else if (hitZone === 'side') {
      effectiveArmorMult = 1.0;
      damageMult = 1.0;
      if (angleOfIncidence > 1.25) { // > 72 degrees glancing angle
        isRicochet = true;
      }
    } else if (hitZone === 'rear') {
      effectiveArmorMult = 0.45;
      damageMult = 1.45;
    }

    let finalDamage = amount * damageMult;
    if (isRicochet) {
      finalDamage = Math.max(2, amount * 0.15);
    } else {
      finalDamage = Math.max(1, finalDamage - (this.armor * effectiveArmorMult * 0.25));
    }

    // 3. Subsystem damage
    if (!this.subsystems) {
      this.subsystems = { engine: 100, turret: 100, tracks: 100, crew: 100 };
    }

    let damagedSubsystem = null;
    if (!isRicochet) {
      if (hitZone === 'rear') {
        this.subsystems.engine = Math.max(0, this.subsystems.engine - Math.round(finalDamage * 0.9));
        damagedSubsystem = 'engine';
      } else if (hitZone === 'side' || projectileType === 'blast') {
        this.subsystems.tracks = Math.max(0, this.subsystems.tracks - Math.round(finalDamage * 0.8));
        damagedSubsystem = 'tracks';
      } else if (hitZone === 'front') {
        if (Math.random() < 0.5) {
          this.subsystems.turret = Math.max(0, this.subsystems.turret - Math.round(finalDamage * 0.6));
          damagedSubsystem = 'turret';
        } else {
          this.subsystems.crew = Math.max(0, this.subsystems.crew - Math.round(finalDamage * 0.6));
          damagedSubsystem = 'crew';
        }
      }
    }

    this.health = Math.max(0, this.health - finalDamage);

    return {
      remainingHp: this.health,
      damageDealt: Math.round(finalDamage),
      hitZone,
      isRicochet,
      ricochet: isRicochet,
      damagedSubsystem,
      subsystems: { ...this.subsystems }
    };
  }

  _updateShipAntiAir(dt, gameState) {
    if (this.aaBurstCooldown > 0) {
      this.aaBurstCooldown = Math.max(0, this.aaBurstCooldown - dt);
      return;
    }

    if (!gameState || !gameState.getUnits) return;

    // Scan for hostile air units within 48m
    const airThreats = gameState.getUnits().filter(u => u.team !== this.team && u.domain === 'air' && u.health > 0);
    let nearestThreat = null;
    let minDist = 48.0;

    for (const air of airThreats) {
      const dist = this.getDistanceTo(air);
      if (dist <= minDist) {
        minDist = dist;
        nearestThreat = air;
      }
    }

    if (nearestThreat) {
      this.aaBurstCooldown = 0.35; // Rapid 40mm Bofors flak cadence

      const dx = nearestThreat.position.x - this.position.x;
      const dy = nearestThreat.position.y - (this.position.y + 2.5);
      const dz = nearestThreat.position.z - this.position.z;
      const dist = Math.hypot(dx, dy, dz) || 1;
      const speed = 120;

      const startPos = {
        x: this.position.x,
        y: this.position.y + 2.5,
        z: this.position.z
      };

      const velocity = {
        x: (dx / dist) * speed,
        y: (dy / dist) * speed,
        z: (dz / dist) * speed
      };

      if (gameState.addProjectile) {
        gameState.addProjectile(new Projectile({
          sourceUnitId: this.id,
          sourceType: 'ship_aa',
          targetUnitId: nearestThreat.id,
          team: this.team,
          startPosition: startPos,
          targetPosition: { ...nearestThreat.position },
          speed: speed,
          damage: 16,
          projectileType: 'bullet',
          gravity: 2.0,
          velocity: velocity,
          blastRadius: 1.5,
          vfxKey: 'vfx_flak_tracer',
          sfxKey: 'sfx_aa_fire'
        }));
      }
    }
  }

  breakSpawnProtection() {
    this.justFiredWeapon = true;
    if (this.isSpawnProtected) {
      this.isSpawnProtected = false;
      this.spawnProtectionTime = 0;
    }
  }

  takeDamage(amount) {
    if (this.isSpawnProtected || (this.matchTime !== undefined && this.matchTime < 30.0)) {
      return this.health;
    }
    this.suppressionTimer = 2.0;
    const effectiveDamage = Math.max(1, amount - this.armor * 0.2);
    this.health = Math.max(0, this.health - effectiveDamage);
    return this.health;
  }
}
