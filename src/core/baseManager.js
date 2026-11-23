/**
 * BaseManager (War Thunder Style Bases & Spawn Selection)
 * Strict Architecture Rule: src/core must NEVER import from Three.js or src/render.
 */

import { getActiveTerrainMap, getTerrainHeight, getTerrainAt } from './terrain.js';
import unitsConfig from '../../data/units.json' assert { type: 'json' };

export class BaseManager {
  constructor() {
    this.bases = { player: {}, enemy: {} };
    this.structures = [];
    this.mapData = null;
  }

  /**
   * Initialize bases and structures from the active map definition
   */
  init(mapData = null) {
    this.mapData = mapData || getActiveTerrainMap() || {};
    this.bases = { player: {}, enemy: {} };
    this.structures = [];

    const mapBases = this.mapData.bases || {};

    for (const team of ['player', 'enemy']) {
      const teamBases = mapBases[team] || {};
      for (const [baseKey, baseDef] of Object.entries(teamBases)) {
        const baseCopy = {
          id: baseDef.id || `base_${team}_${baseKey}`,
          type: baseDef.type || baseKey,
          name: baseDef.name,
          nameFa: baseDef.nameFa || baseDef.name,
          team,
          position: { ...baseDef.position },
          runway: baseDef.runway ? { ...baseDef.runway } : null,
          airSpawn: baseDef.airSpawn ? { ...baseDef.airSpawn } : null,
          spawnPoint: baseDef.spawnPoint ? { ...baseDef.spawnPoint } : null
        };

        this.bases[team][baseKey] = baseCopy;

        // Register structures
        if (Array.isArray(baseDef.structures)) {
          for (const s of baseDef.structures) {
            this.structures.push({
              id: s.id,
              baseId: baseCopy.id,
              team,
              name: s.name,
              nameFa: s.nameFa || s.name,
              type: s.type, // 'radar', 'sam', 'depot', 'hangar', 'bunker', 'pier'
              position: { ...s.position },
              hp: s.hp || 350,
              maxHp: s.maxHp || s.hp || 350,
              points: s.points || 50,
              isCapturable: Boolean(s.isCapturable),
              isDestroyed: Boolean(s.isDestroyed),
              captureRadius: s.captureRadius || 25.0,
              captureProgress: 0.0,
              capturedBy: null
            });
          }
        }
      }
    }
  }

  /**
   * Retrieve all bases (or filtered by team)
   */
  getBases(team = null) {
    if (team) {
      return Object.values(this.bases[team] || {});
    }
    return [
      ...Object.values(this.bases.player || {}),
      ...Object.values(this.bases.enemy || {})
    ];
  }

  /**
   * Retrieve all base structures
   */
  getBaseStructures(team = null) {
    if (team) {
      return this.structures.filter(s => s.team === team);
    }
    return this.structures;
  }

  /**
   * Find a specific structure by ID
   */
  getStructureById(structureId) {
    return this.structures.find(s => s.id === structureId) || null;
  }

  /**
   * Apply damage to a structure (from bombs, cruise missiles, artillery, shells)
   */
  damageStructure(structureId, amount, attackerUnit = null, gameState = null) {
    const s = this.getStructureById(structureId);
    if (!s || s.isDestroyed) {
      return { success: false, destroyed: false };
    }

    s.hp = Math.max(0, s.hp - amount);

    if (s.hp <= 0 && !s.isDestroyed) {
      s.isDestroyed = true;

      // Deduct tickets from the defending team
      if (gameState && gameState.teamTickets && s.points) {
        gameState.teamTickets[s.team] = Math.max(0, gameState.teamTickets[s.team] - s.points);
      }

      // Record visual/destruction event in impacts
      if (gameState && gameState.addRecentImpact) {
        gameState.addRecentImpact({
          x: s.position.x,
          y: s.position.y,
          z: s.position.z,
          type: 'structure_destroyed',
          structureId: s.id,
          team: s.team
        });
      }

      return {
        success: true,
        destroyed: true,
        structure: s,
        points: s.points,
        attackerTeam: attackerUnit ? attackerUnit.team : null
      };
    }

    return {
      success: true,
      destroyed: false,
      structure: s,
      hp: s.hp,
      maxHp: s.maxHp
    };
  }

  /**
   * Get all available spawn points for a team, annotated with vehicle compatibility
   */
  getSpawnPoints(vehicleType = null, team = 'player') {
    const teamBases = this.bases[team] || {};
    const spawnPoints = [];

    // Helper to evaluate vehicle compatibility
    const checkCompatibility = (validDomains, validVehicles, vType) => {
      if (!vType) return true;
      if (validVehicles && validVehicles.includes(vType)) return true;
      const spec = (unitsConfig && unitsConfig.units && unitsConfig.units[vType]) || {};
      const baseClass = spec.baseClass || vType;
      if (validVehicles && validVehicles.includes(baseClass)) return true;
      const domain = spec.domain || ((baseClass === 'fighter' || baseClass === 'bomber') ? 'air' : ((baseClass === 'ship') ? 'sea' : 'land'));
      return validDomains.includes(domain);
    };

    // 1. Airfield Spawns (Air Ingress DEFAULT & Runway Takeoff Optional)
    if (teamBases.airfield) {
      const af = teamBases.airfield;
      if (af.airSpawn) {
        const isCompat = checkCompatibility(af.airSpawn.validDomains || ['air'], af.airSpawn.validVehicles || ['fighter', 'bomber'], vehicleType);
        spawnPoints.push({
          id: af.airSpawn.id,
          baseId: af.id,
          baseName: af.name,
          baseNameFa: af.nameFa,
          name: af.airSpawn.name,
          nameFa: af.airSpawn.nameFa,
          team,
          type: 'air',
          spawnMode: 'air',
          position: { ...af.airSpawn.position },
          heading: af.airSpawn.heading || 0,
          altitude: af.airSpawn.altitude || 90.0,
          speed: af.airSpawn.speed || 30.0,
          validDomains: ['air'],
          validVehicles: ['fighter', 'bomber'],
          isValidForVehicle: isCompat,
          icon: '✈️',
          description: 'Airborne ingress at cruise speed (Landing gear UP)'
        });
      }

      if (af.runway) {
        const isCompat = checkCompatibility(af.runway.validDomains || ['air'], af.runway.validVehicles || ['fighter', 'bomber'], vehicleType);
        spawnPoints.push({
          id: af.runway.id,
          baseId: af.id,
          baseName: af.name,
          baseNameFa: af.nameFa,
          name: af.runway.name,
          nameFa: af.runway.nameFa,
          team,
          type: 'runway',
          spawnMode: 'runway',
          position: af.runway.start ? { ...af.runway.start } : { ...af.position },
          heading: af.runway.heading || 0,
          length: af.runway.length || 200,
          width: af.runway.width || 24,
          validDomains: ['air'],
          validVehicles: ['fighter', 'bomber'],
          isValidForVehicle: isCompat,
          icon: '🛫',
          description: 'Ground takeoff from designated paved runway (Landing gear DOWN)'
        });
      }
    }

    // 2. Ground Base Spawn
    if (teamBases.ground_base && teamBases.ground_base.spawnPoint) {
      const gb = teamBases.ground_base;
      const sp = gb.spawnPoint;
      const isCompat = checkCompatibility(sp.validDomains || ['land'], sp.validVehicles || ['tank', 'sam_medium', 'sam_long'], vehicleType);
      spawnPoints.push({
        id: sp.id,
        baseId: gb.id,
        baseName: gb.name,
        baseNameFa: gb.nameFa,
        name: sp.name,
        nameFa: sp.nameFa,
        team,
        type: 'ground',
        spawnMode: 'ground',
        position: { ...sp.position },
        radius: sp.radius || 35.0,
        heading: sp.heading || 0,
        validDomains: ['land'],
        validVehicles: ['tank', 'sam_medium', 'sam_long'],
        isValidForVehicle: isCompat,
        icon: '🛡️',
        description: 'Army operating base staging zone (Ground armored vehicles & SAMs)'
      });
    }

    // 3. Naval Port Spawn
    if (teamBases.naval_port && teamBases.naval_port.spawnPoint) {
      const np = teamBases.naval_port;
      const sp = np.spawnPoint;
      const isCompat = checkCompatibility(sp.validDomains || ['sea'], sp.validVehicles || ['ship'], vehicleType);
      spawnPoints.push({
        id: sp.id,
        baseId: np.id,
        baseName: np.name,
        baseNameFa: np.nameFa,
        name: sp.name,
        nameFa: sp.nameFa,
        team,
        type: 'naval',
        spawnMode: 'naval',
        position: { ...sp.position },
        radius: sp.radius || 45.0,
        heading: sp.heading || 0,
        minDepth: sp.minDepth || 4.0,
        validDomains: ['sea'],
        validVehicles: ['ship'],
        isValidForVehicle: isCompat,
        icon: '⚓',
        description: 'Deepwater naval anchorage & refueling berth (Warships & Frigates)'
      });
    }

    return spawnPoints;
  }

  /**
   * Validate whether a spawn point is legitimate for a vehicle type and team
   */
  validateSpawnPoint(spawnPointId, vehicleType, team = 'player') {
    const points = this.getSpawnPoints(vehicleType, team);
    const sp = points.find(p => p.id === spawnPointId);
    if (!sp) {
      return {
        valid: false,
        reason: `Spawn point "${spawnPointId}" does not exist for team ${team}.`,
        spawnPoint: null
      };
    }
    if (!sp.isValidForVehicle) {
      return {
        valid: false,
        reason: `Vehicle "${vehicleType}" cannot deploy at ${sp.type} spawn point. Required domains: ${sp.validDomains.join(', ')}.`,
        spawnPoint: sp
      };
    }
    return {
      valid: true,
      reason: 'OK',
      spawnPoint: sp
    };
  }

  /**
   * Calculate physical spawn coordinates with anti-stacking jitter and orientation
   */
  calculateSpawnTransform(spawnPoint, vehicleType, existingUnits = [], terrain = null) {
    const pos = { ...spawnPoint.position };
    const heading = spawnPoint.heading || 0;

    // Count existing friendly units near this spawn zone to avoid stacking
    const nearUnits = existingUnits.filter(u => {
      if (!u || u.health <= 0) return false;
      if (u.team !== spawnPoint.team) return false;
      const dx = u.position.x - pos.x;
      const dz = u.position.z - pos.z;
      return Math.hypot(dx, dz) < 180.0;
    });

    const stackIndex = nearUnits.length;
    let targetX = pos.x;
    let targetY = pos.y;
    let targetZ = pos.z;
    let initialSpeed = 0;
    let gearState = 'DOWN';

    const spec = (unitsConfig && unitsConfig.units && unitsConfig.units[vehicleType]) || {};
    const worldSpeedScale = (unitsConfig && unitsConfig.worldSpeedScale) || 1.4;
    const isBomber = (vehicleType === 'bomber' || spec.baseClass === 'bomber' || spec.type === 'bomber' || (spec.cruiseAltitude && spec.cruiseAltitude >= 90));

    const isSamVehicle = (vehicleType === 'sam_medium' || vehicleType === 'sam_long' || spec.baseClass === 'sam_long' || spec.baseClass === 'sam_medium' || spec.isSam);

    if (spawnPoint.spawnMode === 'runway') {
      // Staggered along runway centerline (25m intervals)
      const forwardDist = stackIndex * 24.0;
      targetX += Math.cos(heading) * forwardDist;
      targetZ += Math.sin(heading) * forwardDist;
      const runwayH = getTerrainHeight(targetX, targetZ) || 0;
      const gearOffset = spec.groundOffset !== undefined ? spec.groundOffset : (isBomber ? 0.35 : 0.12);
      targetY = runwayH + gearOffset;
      initialSpeed = 0;
      gearState = 'DOWN';
    } else if (spawnPoint.spawnMode === 'air') {
      // Tactical formation offset in air (V-formation stagger)
      const row = Math.floor(stackIndex / 2);
      const side = (stackIndex % 2 === 0) ? 1 : -1;
      const lateral = side * (row + 1) * 38.0;
      const trailing = (row + 1) * 45.0;

      // Perpendicular vector
      const nx = -Math.sin(heading);
      const nz = Math.cos(heading);
      const fx = Math.cos(heading);
      const fz = Math.sin(heading);

      targetX += nx * lateral - fx * trailing;
      targetZ += nz * lateral - fz * trailing;
      const terrainH = getTerrainHeight(targetX, targetZ) || 0;
      if (isBomber) {
        const bomberCruise = spec.cruiseAltitude || 3000.0;
        targetY = Math.max(terrainH + 50.0, bomberCruise);
        initialSpeed = (spec.directControlConfig && spec.directControlConfig.cruiseSpeed) ? spec.directControlConfig.cruiseSpeed : ((spec.speed || 24.0) * worldSpeedScale);
      } else {
        const fighterCruise = spec.cruiseAltitude || spawnPoint.altitude || 55.0;
        targetY = Math.max(terrainH + 30.0, fighterCruise);
        initialSpeed = (spec.directControlConfig && spec.directControlConfig.cruiseSpeed) ? spec.directControlConfig.cruiseSpeed : ((spec.speed || 32.0) * worldSpeedScale);
      }
      gearState = 'UP';
    } else if (spawnPoint.spawnMode === 'ground') {
      if (isSamVehicle) {
        // SAM on high ground near base (Requirement 4)
        const samStructure = this.structures.find(s => s.team === spawnPoint.team && s.type === 'sam');
        let placedOnSam = false;
        if (samStructure) {
          const sT = getTerrainAt(samStructure.position.x, samStructure.position.z);
          if (sT.type === 'land' && (sT.isDrivable || sT.slope < 0.55)) {
            targetX = samStructure.position.x;
            targetZ = samStructure.position.z;
            placedOnSam = true;
          }
        }
        if (!placedOnSam) {
          // Find highest drivable point in base perimeter (radius 20m - 45m)
          let maxElevation = -Infinity;
          let bestPt = null;
          for (let r = 20; r <= 45; r += 5) {
            for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
              const cx = pos.x + Math.cos(a) * r;
              const cz = pos.z + Math.sin(a) * r;
              const t = getTerrainAt(cx, cz);
              if (t.type === 'land' && (t.isDrivable || t.slope < 0.50)) {
                if (t.height > maxElevation) {
                  maxElevation = t.height;
                  bestPt = { x: cx, z: cz };
                }
              }
            }
          }
          if (bestPt) {
            targetX = bestPt.x;
            targetZ = bestPt.z;
          } else {
            targetX = pos.x + 25.0;
            targetZ = pos.z + 20.0;
          }
        }
      } else {
        // 3-column parking grid offset (18m spacing)
        const col = (stackIndex % 3) - 1; // -1, 0, +1
        const row = Math.floor(stackIndex / 3);
        const spacing = 18.0;

        const nx = -Math.sin(heading);
        const nz = Math.cos(heading);
        const fx = Math.cos(heading);
        const fz = Math.sin(heading);

        targetX += nx * (col * spacing) - fx * (row * spacing);
        targetZ += nz * (col * spacing) - fz * (row * spacing);
      }

      // Verify spawn candidate is on drivable terrain (not on an impassable cliff/slope)
      let terrainCheck = getTerrainAt(targetX, targetZ);
      if (!terrainCheck.isDrivable) {
        const fallbacks = [
          { x: pos.x, z: pos.z },
          { x: pos.x - 15, z: pos.z },
          { x: pos.x - 22, z: pos.z },
          { x: pos.x - 12, z: pos.z - 12 },
          { x: pos.x, z: pos.z - 18 },
          { x: pos.x + 12, z: pos.z - 18 }
        ];
        for (const fb of fallbacks) {
          const fbT = getTerrainAt(fb.x, fb.z);
          if (fbT.isDrivable) {
            targetX = fb.x;
            targetZ = fb.z;
            break;
          }
        }
      }

      // De-clustering separation: ensure candidate is >= 16m from all existing units
      let attempts = 0;
      while (attempts < 8) {
        const conflict = existingUnits.find(u => u && u.health > 0 && Math.hypot(u.position.x - targetX, u.position.z - targetZ) < 16.0);
        if (!conflict) break;
        attempts++;
        const offsetAngle = heading + attempts * (Math.PI * 0.5);
        const candX = targetX + Math.cos(offsetAngle) * 20.0;
        const candZ = targetZ + Math.sin(offsetAngle) * 20.0;
        const cT = getTerrainAt(candX, candZ);
        if (cT.isDrivable || cT.slope < 0.55) {
          targetX = candX;
          targetZ = candZ;
        } else {
          targetX += Math.cos(offsetAngle) * 20.0;
          targetZ += Math.sin(offsetAngle) * 20.0;
        }
      }

      const groundH = getTerrainHeight(targetX, targetZ) || 0;
      const groundOffset = spec.groundOffset !== undefined ? spec.groundOffset : (spec.baseClass === 'sam_long' || spec.baseClass === 'sam_medium' ? 0.08 : 0.08);
      targetY = groundH + groundOffset;
      initialSpeed = 0;
      gearState = 'DOWN';
    } else if (spawnPoint.spawnMode === 'naval') {
      // Mooring staggered rows in deep water (140m spacing for real-scale warships)
      const isSmallMap = Math.hypot(pos.x, pos.z) < 120.0;
      const col = (stackIndex % 2 === 0) ? 1 : -1;
      const row = Math.floor(stackIndex / 2);
      const spacing = isSmallMap ? 16.0 : 140.0;

      const nx = -Math.sin(heading);
      const nz = Math.cos(heading);

      targetX += nx * (col * spacing);
      targetZ += nz * (col * spacing) - (row * spacing * 1.5);

      // Verify spawn candidate is navigable deep water
      let navCheck = getTerrainAt(targetX, targetZ);
      if (!navCheck.isNavigable) {
        const stepDist = isSmallMap ? 15.0 : 60.0;
        const seaFallbacks = [
          { x: pos.x, z: pos.z },
          { x: pos.x - stepDist, z: pos.z + stepDist * 0.5 },
          { x: pos.x - stepDist * 1.5, z: pos.z + stepDist },
          { x: pos.x + stepDist, z: pos.z + stepDist }
        ];
        for (const sfb of seaFallbacks) {
          const sfbT = getTerrainAt(sfb.x, sfb.z);
          if (sfbT.isNavigable) {
            targetX = sfb.x;
            targetZ = sfb.z;
            break;
          }
        }
      }

      const waterlineOffset = spec.waterlineOffset !== undefined ? spec.waterlineOffset : 0.0;
      targetY = 0.0 + waterlineOffset; // Waterline at sea level
      initialSpeed = 0;
      gearState = 'DOWN';
    }

    // Global anti-clustering conflict resolver across all modes
    const isNavalMode = (spawnPoint.spawnMode === 'naval');
    const isSmallMap = Math.hypot(pos.x, pos.z) < 120.0;
    const minSeparation = isNavalMode ? (isSmallMap ? 16.0 : 110.0) : 16.0;

    let finalAttempts = 0;
    while (finalAttempts < 8) {
      const conflict = existingUnits.find(u => u && u.health > 0 && Math.hypot(u.position.x - targetX, u.position.z - targetZ) < minSeparation);
      if (!conflict) break;
      finalAttempts++;
      const offsetAngle = heading + finalAttempts * (Math.PI * 0.5);
      const shiftDist = (spawnPoint.spawnMode === 'air') ? 38.0 : (isNavalMode ? 120.0 : 20.0);
      targetX += Math.cos(offsetAngle) * shiftDist;
      targetZ += Math.sin(offsetAngle) * shiftDist;
    }

    return {
      x: targetX,
      y: targetY,
      z: targetZ,
      heading,
      speed: initialSpeed,
      gearState,
      spawnProtectionDuration: 6.0
    };
  }

  /**
   * Apply temporary invulnerability spawn protection to a unit
   */
  applySpawnProtection(unit, duration = 6.0) {
    if (!unit) return;
    unit.isSpawnProtected = true;
    unit.spawnProtectionTime = duration;
    unit.spawnProtectionMaxTime = duration;
    unit.spawnOrigin = {
      x: unit.position.x,
      y: unit.position.y,
      z: unit.position.z
    };
  }

  /**
   * Update spawn protection state: expires on time, distance > 35m, or weapon firing
   */
  updateSpawnProtection(unit, deltaTime, didFireWeapon = false) {
    if (!unit || !unit.isSpawnProtected) return;

    if (didFireWeapon) {
      unit.isSpawnProtected = false;
      unit.spawnProtectionTime = 0;
      return;
    }

    unit.spawnProtectionTime -= deltaTime;
    if (unit.spawnProtectionTime <= 0) {
      unit.isSpawnProtected = false;
      unit.spawnProtectionTime = 0;
      return;
    }

    if (unit.spawnOrigin) {
      const dist = Math.hypot(unit.position.x - unit.spawnOrigin.x, unit.position.z - unit.spawnOrigin.z);
      if (dist > 35.0) {
        unit.isSpawnProtected = false;
        unit.spawnProtectionTime = 0;
      }
    }
  }

  /**
   * Compile tactical map data payload for top-down canvas / UI / Tab map rendering
   */
  getTacticalMapData(gameState = null) {
    const activeMap = this.mapData || getActiveTerrainMap() || {};
    const bounds = activeMap.playableBounds || { minX: -1400, maxX: 1400, minZ: -1350, maxZ: 1350, radius: 1500 };

    const basesList = [
      ...this.getBases('player'),
      ...this.getBases('enemy')
    ];

    const structuresList = this.structures.map(s => ({
      id: s.id,
      baseId: s.baseId,
      team: s.team,
      type: s.type,
      name: s.name,
      nameFa: s.nameFa,
      position: { ...s.position },
      hp: s.hp,
      maxHp: s.maxHp,
      hpPercent: Math.round((s.hp / s.maxHp) * 100),
      isDestroyed: s.isDestroyed,
      isCapturable: s.isCapturable
    }));

    const unitsList = (gameState && gameState.getUnits) ? gameState.getUnits().filter(u => u.health > 0).map(u => ({
      id: u.id,
      team: u.team,
      type: u.type,
      domain: u.domain,
      position: { x: u.position.x, z: u.position.z },
      heading: u.heading || 0,
      health: u.health,
      maxHp: u.maxHp || u.health
    })) : [];

    return {
      id: activeMap.id || 'desert_outpost',
      mapId: activeMap.id || 'desert_outpost',
      name: activeMap.name || 'Sinai Gulf',
      nameFa: activeMap.nameFa || 'خلیج سینا',
      mapName: activeMap.name || 'Sinai Gulf',
      mapNameFa: activeMap.nameFa || 'خلیج سینا',
      bounds,
      bases: basesList,
      structures: structuresList,
      playerSpawns: this.getSpawnPoints(null, 'player'),
      enemySpawns: this.getSpawnPoints(null, 'enemy'),
      units: unitsList,
      teamTickets: gameState ? gameState.teamTickets : { player: 2000, enemy: 2000 }
    };
  }
}

export const baseManager = new BaseManager();
