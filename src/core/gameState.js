/**
 * GameState - Core simulation state
 * NOTE: Architecture Rule: This module must NEVER import anything from Three.js or src/render.
 */

import { getTerrainAt, getTerrainHeight, getActiveTerrainMap, setActiveTerrainMap, MAP_SIZE, SEA_LEVEL } from './terrain.js';
import { Unit, normalizeAngle } from './unit.js';
import unitsConfig from '../../data/units.json' assert { type: 'json' };
import { factionManager } from './factionManager.js';
import { baseManager } from './baseManager.js';

export class GameState {
  constructor() {
    this.tick = 0;
    this.time = 0;
    this.entities = [];
    this.projectiles = [];
    this.flares = [];
    this.wrecks = [];
    this.smokeScreens = [];
    this.selectedUnitId = null;
    this.cameraFollowUnit = false;
    this.controlMode = 'direct'; // Third-person vehicle combat
    this.isPaused = false;
    this.recentImpacts = [];
    this.mapSize = MAP_SIZE;
    this.seaLevel = SEA_LEVEL;
    this.playerLostCount = 0;
    this.enemyLostCount = 0;
    this.matchDuration = 0;

    // Faction and Doctrine State (Stage 6)
    this.playerFaction = 'usa';
    this.enemyFaction = 'russia';
    this.activeAiDoctrine = 'sam_umbrella';

    this.initialTickets = unitsConfig.matchRules?.initialTickets || 2000;
    this.teamTickets = { player: this.initialTickets, enemy: this.initialTickets };
    this.stats = {
      killsAir: 0,
      killsGround: 0,
      killsSea: 0,
      damageDealt: 0,
      shotsFired: 0,
      shotsHit: 0,
      totalScore: 0
    };
    this.matchEnded = false;
    this.matchResult = null; // 'VICTORY' | 'DEFEAT'
    this.playerWreckState = null;

    this.baseManager = baseManager;
    this.baseManager.init(getActiveTerrainMap());

    this._initStageUnits();
  }

  setMap(mapId) {
    setActiveTerrainMap(mapId);
    if (this.baseManager) {
      this.baseManager.init(getActiveTerrainMap());
    }
  }

  setFactions(playerFactionId, enemyFactionId) {
    this.playerFaction = playerFactionId || 'usa';
    this.enemyFaction = enemyFactionId || 'russia';
    factionManager.setFactions(this.playerFaction, this.enemyFaction);
  }

  getPlayerFaction() {
    return this.playerFaction;
  }

  getEnemyFaction() {
    return this.enemyFaction;
  }

  setAiDoctrine(doctrineId) {
    this.activeAiDoctrine = doctrineId;
  }

  getAiDoctrine() {
    return this.activeAiDoctrine;
  }

  _initStageUnits(enemyTypes = ['fighter', 'tank', 'ship'], playerTypes = ['fighter', 'tank', 'ship'], options = {}) {
    if (options.playerFaction) this.playerFaction = options.playerFaction;
    if (options.enemyFaction) this.enemyFaction = options.enemyFaction;
    if (options.doctrine) this.activeAiDoctrine = options.doctrine;

    this.entities = [];
    this.projectiles = [];
    this.flares = [];
    this.wrecks = [];
    this.smokeScreens = [];
    this.playerLostCount = 0;
    this.enemyLostCount = 0;
    this.matchDuration = 0;
    this.teamTickets = { player: this.initialTickets, enemy: this.initialTickets };
    this.stats = {
      killsAir: 0,
      killsGround: 0,
      killsSea: 0,
      damageDealt: 0,
      shotsFired: 0,
      shotsHit: 0,
      totalScore: 0
    };
    this.matchEnded = false;
    this.matchResult = null;
    this.playerWreckState = null;
    this.outOfBoundsTimer = 10.0;
    this.outOfBoundsState = { warning: false, out: false, timeLeft: 10.0 };

    // Combat contact and engagement timeline tracking
    this.hasFirstContact = false;
    this.firstContactTime = null;
    this.firstContactDistance = null;
    this.firstContactUnits = null;
    this.combatStartedTime = null;
    this.firstShotFiredTime = null;

    const activeMap = getActiveTerrainMap() || {};
    const sp = activeMap.spawnPoints || {};
    const pSp = sp.player || {};
    const eSp = sp.enemy || {};

    const isSmallMap = (activeMap.playableBounds && activeMap.playableBounds.radius < 500);
    const pNavalHead = (pSp.sea && pSp.sea.heading) || 0.8;
    const eNavalHead = (eSp.sea && eSp.sea.heading) || -2.3;
    const pNx = -Math.sin(pNavalHead);
    const pNz = Math.cos(pNavalHead);
    const eNx = -Math.sin(eNavalHead);
    const eNz = Math.cos(eNavalHead);
    const nSpacing = isSmallMap ? 14.0 : 150.0;

    const playerSlots = {
      air: [
        pSp.air ? { x: pSp.air.x, z: pSp.air.z, heading: pSp.air.heading || 0 } : { x: -65, z: -65, heading: 0.8 },
        pSp.air ? { x: pSp.air.x - 35, z: pSp.air.z + 25, heading: pSp.air.heading || 0 } : { x: -100, z: -40, heading: 0.8 },
        pSp.air ? { x: pSp.air.x + 25, z: pSp.air.z - 35, heading: pSp.air.heading || 0 } : { x: -40, z: -100, heading: 0.8 }
      ],
      land: [
        pSp.land ? { x: pSp.land.x, z: pSp.land.z, heading: pSp.land.heading || 0 } : { x: -50, z: -40, heading: 0.8 },
        pSp.land ? { x: pSp.land.x - 18, z: pSp.land.z + 12, heading: pSp.land.heading || 0 } : { x: -68, z: -28, heading: 0.8 },
        pSp.land ? { x: pSp.land.x + 18, z: pSp.land.z + 12, heading: pSp.land.heading || 0 } : { x: -32, z: -28, heading: 0.8 }
      ],
      sea: [
        pSp.sea ? { x: pSp.sea.x, z: pSp.sea.z, heading: pNavalHead } : { x: -72, z: -56, heading: 0.8 },
        pSp.sea ? { x: pSp.sea.x + pNx * nSpacing, z: pSp.sea.z + pNz * nSpacing, heading: pNavalHead } : { x: -72 + pNx * nSpacing, z: -56 + pNz * nSpacing, heading: 0.8 },
        pSp.sea ? { x: pSp.sea.x - pNx * nSpacing, z: pSp.sea.z - pNz * nSpacing, heading: pNavalHead } : { x: -72 - pNx * nSpacing, z: -56 - pNz * nSpacing, heading: 0.8 }
      ]
    };

    const enemySlots = {
      air: [
        eSp.air ? { x: eSp.air.x, z: eSp.air.z, heading: eSp.air.heading || Math.PI } : { x: 65, z: 65, heading: -2.3 },
        eSp.air ? { x: eSp.air.x + 35, z: eSp.air.z + 25, heading: eSp.air.heading || Math.PI } : { x: 100, z: 90, heading: -2.3 },
        eSp.air ? { x: eSp.air.x - 25, z: eSp.air.z - 35, heading: eSp.air.heading || Math.PI } : { x: 40, z: 30, heading: -2.3 }
      ],
      land: [
        eSp.land ? { x: eSp.land.x, z: eSp.land.z, heading: eSp.land.heading || -Math.PI * 0.75 } : { x: 50, z: 45, heading: -2.3 },
        eSp.land ? { x: eSp.land.x - 18, z: eSp.land.z - 12, heading: eSp.land.heading || -Math.PI * 0.75 } : { x: 32, z: 33, heading: -2.3 },
        eSp.land ? { x: eSp.land.x + 18, z: eSp.land.z - 12, heading: eSp.land.heading || -Math.PI * 0.75 } : { x: 68, z: 33, heading: -2.3 }
      ],
      sea: [
        eSp.sea ? { x: eSp.sea.x, z: eSp.sea.z, heading: eNavalHead } : { x: 72, z: 56, heading: -2.3 },
        eSp.sea ? { x: eSp.sea.x + eNx * nSpacing, z: eSp.sea.z + eNz * nSpacing, heading: eNavalHead } : { x: 72 + eNx * nSpacing, z: 56 + eNz * nSpacing, heading: -2.3 },
        eSp.sea ? { x: eSp.sea.x - eNx * nSpacing, z: eSp.sea.z - eNz * nSpacing, heading: eNavalHead } : { x: 72 - eNx * nSpacing, z: 56 - eNz * nSpacing, heading: -2.3 }
      ]
    };

    const playerIndices = { air: 0, land: 0, sea: 0 };
    for (const type of playerTypes) {
      let transform = null;
      if (this.baseManager) {
        const sps = this.baseManager.getSpawnPoints(type, 'player');
        const chosen = sps.find(p => p.isValidForVehicle) || sps[0];
        if (chosen) {
          transform = this.baseManager.calculateSpawnTransform(chosen, type, this.getUnits(), this.terrain);
        }
      }

      if (!transform) {
        const spec = unitsConfig.units[type] || {};
        const isAir = (spec.domain === 'air' || spec.baseClass === 'fighter' || spec.baseClass === 'bomber' || type === 'fighter' || type === 'bomber');
        const domain = spec.domain || (isAir ? 'air' : ((type === 'ship' || spec.domain === 'sea') ? 'sea' : 'land'));
        const slots = playerSlots[domain] || playerSlots.land;
        const idx = playerIndices[domain] % slots.length;
        playerIndices[domain]++;
        const slot = slots[idx];
        transform = { x: slot.x, y: 0, z: slot.z, heading: slot.heading };
      }

      const unit = new Unit({
        type,
        team: 'player',
        faction: this.playerFaction,
        slotId: 1,
        x: transform.x,
        y: transform.y,
        z: transform.z,
        heading: transform.heading,
        spawnOnGround: (transform.gearState === 'DOWN')
      });
      if (unit.domain === 'land') {
        const gh = getTerrainHeight(unit.position.x, unit.position.z);
        const gClr = (unit.groundOffset !== undefined && unit.groundOffset >= 0.2) ? unit.groundOffset : 0.45;
        unit.position.y = gh + gClr;
        unit.hasSnappedGround = true;
      } else if (transform.y !== undefined) {
        unit.position.y = transform.y;
        unit.hasSnappedGround = true;
      }
      if (transform.speed !== undefined) unit.speed = transform.speed;
      if (transform.gearState) {
        unit.gearState = transform.gearState;
        unit.gearProgress = (transform.gearState === 'UP') ? 1.0 : 0.0;
        unit.isTakeoffPhase = (transform.gearState === 'DOWN');
      }
      if (this.baseManager) {
        this.baseManager.applySpawnProtection(unit, 6.0);
      }
      this.addEntity(unit);
    }

    const enemyIndices = { air: 0, land: 0, sea: 0 };
    for (const type of enemyTypes) {
      let transform = null;
      if (this.baseManager) {
        const sps = this.baseManager.getSpawnPoints(type, 'enemy');
        const chosen = sps.find(p => p.isValidForVehicle) || sps[0];
        if (chosen) {
          transform = this.baseManager.calculateSpawnTransform(chosen, type, this.getUnits(), this.terrain);
        }
      }

      if (!transform) {
        const spec = unitsConfig.units[type] || {};
        const isAir = (spec.domain === 'air' || spec.baseClass === 'fighter' || spec.baseClass === 'bomber' || type === 'fighter' || type === 'bomber');
        const domain = spec.domain || (isAir ? 'air' : ((type === 'ship' || spec.domain === 'sea') ? 'sea' : 'land'));
        const slots = enemySlots[domain] || enemySlots.land;
        const idx = enemyIndices[domain] % slots.length;
        enemyIndices[domain]++;
        const slot = slots[idx];
        transform = { x: slot.x, y: 0, z: slot.z, heading: slot.heading };
      }

      const unit = new Unit({
        type,
        team: 'enemy',
        faction: this.enemyFaction,
        slotId: 2,
        x: transform.x,
        y: transform.y,
        z: transform.z,
        heading: transform.heading,
        spawnOnGround: (transform.gearState === 'DOWN')
      });
      if (unit.domain === 'land') {
        const gh = getTerrainHeight(unit.position.x, unit.position.z);
        const gClr = (unit.groundOffset !== undefined && unit.groundOffset >= 0.2) ? unit.groundOffset : 0.45;
        unit.position.y = gh + gClr;
        unit.hasSnappedGround = true;
      } else if (transform.y !== undefined) {
        unit.position.y = transform.y;
        unit.hasSnappedGround = true;
      }
      if (transform.speed !== undefined) unit.speed = transform.speed;
      if (transform.gearState) {
        unit.gearState = transform.gearState;
        unit.gearProgress = (transform.gearState === 'UP') ? 1.0 : 0.0;
        unit.isTakeoffPhase = (transform.gearState === 'DOWN');
      }
      if (this.baseManager) {
        this.baseManager.applySpawnProtection(unit, 6.0);
      }
      this.addEntity(unit);
    }

    const firstPlayerUnit = this.getUnits().find(u => u.team === 'player');
    if (firstPlayerUnit) {
      this.selectUnit(firstPlayerUnit.id);
    }
  }

  resetMatch(enemyTypes = ['fighter', 'tank', 'ship'], playerTypes = ['fighter', 'tank', 'ship'], options = {}) {
    this.tick = 0;
    this.time = 0;

    let finalPlayerTypes = [...playerTypes];
    let finalEnemyTypes = [...enemyTypes];

    if (options.randomizeRoster) {
      const pFact = options.playerFaction || this.playerFaction;
      const eFact = options.enemyFaction || this.enemyFaction;
      const doc = options.doctrine || factionManager.getRandomDoctrine(eFact);
      this.activeAiDoctrine = doc;
      finalPlayerTypes = factionManager.pickRandomRoster(pFact, null, 3);
      finalEnemyTypes = factionManager.pickRandomRoster(eFact, doc, 3);
    }

    this._initStageUnits(finalEnemyTypes, finalPlayerTypes, options);
  }

  update(deltaTime) {
    if (this.isPaused) return;
    this.time += deltaTime;
    this.tick++;

    // 1. Units simulation
    for (const entity of this.entities) {
      if (entity.update) {
        entity.update(deltaTime, this);
      }
    }

    // 2. Projectiles simulation
    for (const proj of this.projectiles) {
      if (proj.update) {
        proj.update(deltaTime, this);
      }
    }
    this.projectiles = this.projectiles.filter(p => p.alive);

    // 2b. Advance countermeasures (flares)
    for (const flare of this.flares) {
      flare.lifetime -= deltaTime;
      flare.position.x += flare.velocity.x * deltaTime;
      flare.position.y += flare.velocity.y * deltaTime;
      flare.position.z += flare.velocity.z * deltaTime;
      // Air drag and gravity
      flare.velocity.x *= (1 - 0.75 * deltaTime);
      flare.velocity.y = flare.velocity.y * (1 - 0.75 * deltaTime) - 9.8 * 0.45 * deltaTime;
      flare.velocity.z *= (1 - 0.75 * deltaTime);
    }
    this.flares = this.flares.filter(f => f.lifetime > 0);

    // 2c. Update Radar Lock & Incoming Missile Warnings for Aircraft & Ships (RWR)
    const rwrUnits = this.getUnits().filter(u => (u.domain === 'air' || u.domain === 'sea' || u.baseClass === 'ship' || u.type === 'ship') && u.health > 0);
    for (const rUnit of rwrUnits) {
      rUnit.incomingMissiles = [];
      rUnit.radarLocks = [];
    }

    // Check active tracking/locks from hostiles (SAMs, interceptors, fighters)
    for (const u of this.getUnits()) {
      if (u.health > 0 && (u.lockState === 'locking' || u.lockState === 'locked')) {
        const lockedId = u.targetEnemyId || u.radarTargetId || u.lockedTargetId;
        if (lockedId) {
          const lockedTarget = this.getUnitById(lockedId);
          if (lockedTarget && (lockedTarget.domain === 'air' || lockedTarget.domain === 'sea' || lockedTarget.baseClass === 'ship' || lockedTarget.type === 'ship') && lockedTarget.team !== u.team && lockedTarget.health > 0) {
            const dx = u.position.x - lockedTarget.position.x;
            const dy = u.position.y - lockedTarget.position.y;
            const dz = u.position.z - lockedTarget.position.z;
            const dist = Math.hypot(dx, dy, dz);
            const angleToLock = Math.atan2(dx, dz);
            const relBearingRad = normalizeAngle(angleToLock - (lockedTarget.heading || 0));
            const relBearingDeg = Math.round((relBearingRad * 180) / Math.PI);

            lockedTarget.radarLocks.push({
              sourceId: u.id,
              sourceType: u.type,
              distance: Math.round(dist),
              relBearingDeg,
              relBearingRad,
              lockState: u.lockState,
              isSam: Boolean(u.isSam)
            });
          }
        }
      }
    }

    for (const p of this.projectiles) {
      if (p.alive && (p.projectileType === 'missile' || p.guidance === 'radar' || p.guidance === 'heat') && p.targetUnitId) {
        const target = this.getUnitById(p.targetUnitId);
        if (target && (target.domain === 'air' || target.domain === 'sea' || target.baseClass === 'ship' || target.type === 'ship') && target.health > 0) {
          const dx = p.position.x - target.position.x;
          const dy = p.position.y - target.position.y;
          const dz = p.position.z - target.position.z;
          const dist = Math.hypot(dx, dy, dz);
          const spd = (p.speed || 110);
          const eta = +(dist / spd).toFixed(1);

          // Relative bearing from aircraft nose (-180 to +180 deg)
          const angleToMissile = Math.atan2(dx, dz);
          const relBearingRad = normalizeAngle(angleToMissile - (target.heading || 0));
          const relBearingDeg = Math.round((relBearingRad * 180) / Math.PI);

          target.incomingMissiles.push({
            id: p.id,
            distance: Math.round(dist),
            eta,
            relBearingDeg,
            relBearingRad,
            guidance: p.guidance,
            isSam: Boolean(p.vfxKey && p.vfxKey.includes('sam'))
          });
        }
      }
    }

    // 2d. Advance Smoke Screens (Stage 5D)
    for (const s of this.smokeScreens) {
      s.duration -= deltaTime;
    }
    this.smokeScreens = this.smokeScreens.filter(s => s.duration > 0);

    // 2e. Advance Persistent Wrecks (Stage 5D)
    for (const w of this.wrecks) {
      w.lifetime -= deltaTime;
      if (w.unitType === 'ship') {
        w.roll = (w.roll || 0) + 0.04 * deltaTime;
        w.position.y -= 0.05 * deltaTime; // Slowly sink into ocean
      }
    }
    this.wrecks = this.wrecks.filter(w => w.lifetime > 0);

    // 3. Remove dead units (0 HP), deduct tickets, update score & check wreck cam
    const aliveEntities = [];
    const penalties = unitsConfig.matchRules?.unitLossTicketPenalties || { tank: 300, fighter: 350, ship: 500 };
    const scoreVals = unitsConfig.matchRules?.scoreValues || { killAir: 450, killGround: 350, killSea: 550, damagePointMultiplier: 2.5 };

    for (const entity of this.entities) {
      if (entity.health > 0) {
        aliveEntities.push(entity);
      } else {
        // Record persistent wreck on battlefield (Stage 5D)
        this.wrecks.push({
          id: `wreck_${entity.id}_${Math.round(this.time * 100)}`,
          unitId: entity.id,
          unitType: entity.type,
          team: entity.team,
          position: { ...entity.position },
          heading: entity.heading,
          pitch: entity.pitch || 0,
          roll: entity.roll || 0,
          timeOfDeath: this.time,
          lifetime: 45.0 // persists for 45s on the map
        });

        const penalty = penalties[entity.type] || 350;
        if (entity.team === 'player') {
          this.playerLostCount = (this.playerLostCount || 0) + 1;
          this.teamTickets.player = Math.max(0, this.teamTickets.player - penalty);

          // If this was player's currently piloted vehicle, activate death camera & wreck state
          if (entity.id === this.selectedUnitId || entity.isDirectControlled) {
            const wreckDuration = unitsConfig.matchRules?.wreckCamDurationSeconds || 2.5;
            this.playerWreckState = {
              x: entity.position.x,
              y: entity.position.y,
              z: entity.position.z,
              unitType: entity.type,
              wreckStartTime: this.time,
              wreckDuration: wreckDuration,
              canRespawn: false
            };
          }
        } else if (entity.team === 'enemy') {
          this.enemyLostCount = (this.enemyLostCount || 0) + 1;
          this.teamTickets.enemy = Math.max(0, this.teamTickets.enemy - penalty);

          if (entity.type === 'fighter') {
            this.stats.killsAir++;
            this.stats.totalScore += scoreVals.killAir || 450;
          } else if (entity.type === 'tank') {
            this.stats.killsGround++;
            this.stats.totalScore += scoreVals.killGround || 350;
          } else if (entity.type === 'ship') {
            this.stats.killsSea++;
            this.stats.totalScore += scoreVals.killSea || 550;
          }
        }
        if (entity.id === this.selectedUnitId) {
          this.selectedUnitId = null;
        }
      }
    }
    this.entities = aliveEntities;
    this.matchDuration += deltaTime;

    // Check player wreck timer to enable vehicle respawn selection
    if (this.playerWreckState && !this.playerWreckState.canRespawn) {
      if (this.time - this.playerWreckState.wreckStartTime >= this.playerWreckState.wreckDuration) {
        this.playerWreckState.canRespawn = true;
      }
    }

    // Check ticket exhaustion for match end
    if (!this.matchEnded) {
      if (this.teamTickets.player <= 0) {
        this.triggerMatchEnd('DEFEAT');
      } else if (this.teamTickets.enemy <= 0) {
        this.triggerMatchEnd('VICTORY');
      }
    }

    // 4. Playable Boundary Tracking (Stage 7C)
    this._checkPlayableBounds(deltaTime);
  }

  _checkPlayableBounds(deltaTime) {
    const activeMap = this.activeMap || getActiveTerrainMap() || {};
    const bounds = activeMap.playableBounds;
    if (!bounds) {
      this.outOfBoundsState = { warning: false, out: false, timeLeft: 10.0 };
      return;
    }

    const playerUnit = this.getSelectedUnit() || this.entities.find(u => u.team === 'player' && u.health > 0);
    if (!playerUnit) {
      this.outOfBoundsState = { warning: false, out: false, timeLeft: 10.0 };
      return;
    }

    let isWarning = false;
    let isOut = false;

    if (bounds.type === 'circle') {
      const dist = Math.hypot(playerUnit.position.x, playerUnit.position.z);
      isWarning = dist > bounds.warningRadius;
      isOut = dist > bounds.radius;
    } else {
      const margin = bounds.warningMargin || 120.0;
      const x = playerUnit.position.x;
      const z = playerUnit.position.z;
      isWarning = x < (bounds.minX + margin) || x > (bounds.maxX - margin) ||
                  z < (bounds.minZ + margin) || z > (bounds.maxZ - margin);
      isOut = x < bounds.minX || x > bounds.maxX ||
              z < bounds.minZ || z > bounds.maxZ;
    }

    const maxCeiling = Math.max(bounds.flightCeiling || 0, (playerUnit.flightCeiling || 0) + 100);
    if (playerUnit.domain === 'air' && maxCeiling > 0) {
      if (playerUnit.position.y > maxCeiling - 20) isWarning = true;
      if (playerUnit.position.y > maxCeiling) isOut = true;
    }

    if (isOut) {
      this.outOfBoundsTimer = Math.max(0, (this.outOfBoundsTimer !== undefined ? this.outOfBoundsTimer : 10.0) - deltaTime);
      // Soft penalty when countdown reaches 0:
      // Turn heading back towards origin and gentle 2% health decay per sec (no instant death!)
      if (this.outOfBoundsTimer <= 0) {
        if (playerUnit.heading !== undefined) {
          playerUnit.heading = Math.atan2(-playerUnit.position.x, -playerUnit.position.z);
        }
        playerUnit.health = Math.max(1, playerUnit.health - (playerUnit.maxHealth || 100) * 0.02 * deltaTime);
      }
    } else {
      this.outOfBoundsTimer = 10.0;
    }

    this.outOfBoundsState = {
      warning: isWarning || isOut,
      out: isOut,
      timeLeft: this.outOfBoundsTimer !== undefined ? this.outOfBoundsTimer : 10.0,
      unit: playerUnit
    };
  }

  triggerMatchEnd(result) {
    if (this.matchEnded) return;
    this.matchEnded = true;
    this.matchResult = result;
  }

  recordFirstContact(unitA, unitB, distance) {
    if (!this.hasFirstContact) {
      this.hasFirstContact = true;
      this.firstContactTime = this.time;
      this.firstContactDistance = distance;
      this.firstContactUnits = {
        unitA: unitA ? unitA.id : null,
        unitB: unitB ? unitB.id : null,
        typeA: unitA ? unitA.type : null,
        typeB: unitB ? unitB.type : null,
        teamA: unitA ? unitA.team : null,
        teamB: unitB ? unitB.team : null
      };
    }
  }

  recordFirstShot(shooterUnit, targetUnit) {
    if (this.firstShotFiredTime === null) {
      this.firstShotFiredTime = this.time;
      this.combatStartedTime = this.time;
    }
  }

  getBases(team = null) {
    return this.baseManager ? this.baseManager.getBases(team) : [];
  }

  getSpawnPoints(vehicleType = null, team = 'player') {
    return this.baseManager ? this.baseManager.getSpawnPoints(vehicleType, team) : [];
  }

  getBaseStructures(team = null) {
    return this.baseManager ? this.baseManager.getBaseStructures(team) : [];
  }

  damageStructure(structureId, amount, attackerUnit = null) {
    return this.baseManager ? this.baseManager.damageStructure(structureId, amount, attackerUnit, this) : { success: false };
  }

  getTacticalMapData() {
    return this.baseManager ? this.baseManager.getTacticalMapData(this) : null;
  }

  spawnPlayerVehicle({ vehicleType = 'fighter', spawnPointId = null, spawnMode = null, variant = null, faction = null, loadout = null } = {}) {
    let chosenSp = null;
    if (this.baseManager) {
      const validPoints = this.baseManager.getSpawnPoints(vehicleType, 'player');
      if (spawnPointId) {
        chosenSp = validPoints.find(p => p.id === spawnPointId);
      }
      if (!chosenSp && spawnMode) {
        chosenSp = validPoints.find(p => p.spawnMode === spawnMode && p.isValidForVehicle);
      }
      if (!chosenSp) {
        chosenSp = validPoints.find(p => p.isValidForVehicle) || validPoints[0];
      }
    }

    let transform = null;
    if (chosenSp && this.baseManager) {
      transform = this.baseManager.calculateSpawnTransform(chosenSp, vehicleType, this.getUnits(), this.terrain);
    } else {
      const activeMap = getActiveTerrainMap() || {};
      const pSp = activeMap.spawnPoints?.player || {};
      const spec = unitsConfig.units[vehicleType] || {};
      const isAir = (spec.domain === 'air' || spec.baseClass === 'fighter' || spec.baseClass === 'bomber' || vehicleType === 'fighter' || vehicleType === 'bomber');
      const domain = spec.domain || (isAir ? 'air' : ((vehicleType === 'ship' || spec.domain === 'sea') ? 'sea' : 'land'));
      const sp = pSp[domain] || { x: 0, y: 0, z: 0, heading: 0 };
      transform = { x: sp.x, y: sp.y || 0, z: sp.z, heading: sp.heading || 0 };
    }

    const newUnit = new Unit({
      type: vehicleType,
      variant: variant || vehicleType,
      team: 'player',
      faction: faction || this.playerFaction,
      slotId: 1,
      x: transform.x,
      y: transform.y,
      z: transform.z,
      heading: transform.heading || 0,
      spawnOnGround: (transform.gearState === 'DOWN'),
      loadout: loadout || null
    });

    if (newUnit.domain === 'land') {
      const gh = getTerrainHeight(newUnit.position.x, newUnit.position.z);
      const gClr = (newUnit.groundOffset !== undefined && newUnit.groundOffset >= 0.2) ? newUnit.groundOffset : 0.45;
      newUnit.position.y = gh + gClr;
      newUnit.hasSnappedGround = true;
    } else if (transform.y !== undefined) {
      newUnit.position.y = transform.y;
      newUnit.hasSnappedGround = true;
    }
    if (transform.speed !== undefined) {
      newUnit.speed = transform.speed;
    }
    if (transform.gearState) {
      newUnit.gearState = transform.gearState;
      newUnit.gearProgress = (transform.gearState === 'UP') ? 1.0 : 0.0;
      newUnit.isTakeoffPhase = (transform.gearState === 'DOWN');
    }

    if (this.baseManager) {
      this.baseManager.applySpawnProtection(newUnit, transform.spawnProtectionDuration || 6.0);
    }

    this.addEntity(newUnit);
    this.selectUnit(newUnit.id);
    if (this.controlMode === 'direct') {
      newUnit.setDirectControlled(true);
    }
    this.playerWreckState = null;
    return newUnit;
  }

  respawnPlayerUnit(unitType = 'fighter', spawnPointId = null) {
    return this.spawnPlayerVehicle({ vehicleType: unitType, spawnPointId });
  }

  addEntity(entity) {
    this.entities.push(entity);
  }

  addProjectile(projectile) {
    if (!this.projectiles) this.projectiles = [];
    if (this.projectiles.length >= 150) {
      this.projectiles.splice(0, this.projectiles.length - 149); // Evict oldest to guarantee strict upper bound
    }
    this.projectiles.push(projectile);
  }

  addRecentImpact(impact) {
    if (!this.recentImpacts) this.recentImpacts = [];
    if (this.recentImpacts.length >= 30) {
      this.recentImpacts.splice(0, this.recentImpacts.length - 29);
    }
    this.recentImpacts.push(impact);
  }

  getProjectiles() {
    return this.projectiles;
  }

  addFlare(flare) {
    if (!this.flares) this.flares = [];
    this.flares.push(flare);
  }

  getFlares() {
    return this.flares || [];
  }

  addSmokeScreen({ x, y, z, radius = 12.0, duration = 15.0 }) {
    if (!this.smokeScreens) this.smokeScreens = [];
    this.smokeScreens.push({
      id: `smoke_${Date.now()}_${Math.round(Math.random() * 1000)}`,
      x,
      y,
      z,
      radius,
      duration,
      maxDuration: duration
    });
  }

  getSmokeScreens() {
    return this.smokeScreens || [];
  }

  getWrecks() {
    return this.wrecks || [];
  }

  isLineOfSightBlocked(p1, p2) {
    if (!this.smokeScreens || this.smokeScreens.length === 0) return false;
    for (const s of this.smokeScreens) {
      // Distance from smoke center to segment (p1 -> p2)
      const dx = p2.x - p1.x;
      const dz = p2.z - p1.z;
      const segLenSq = dx * dx + dz * dz;
      if (segLenSq < 0.001) {
        if (Math.hypot(p1.x - s.x, p1.z - s.z) <= s.radius) return true;
        continue;
      }
      const t = Math.max(0, Math.min(1, ((s.x - p1.x) * dx + (s.z - p1.z) * dz) / segLenSq));
      const projX = p1.x + t * dx;
      const projZ = p1.z + t * dz;
      const dist = Math.hypot(projX - s.x, projZ - s.z);
      if (dist <= s.radius) return true;
    }
    return false;
  }

  getUnits() {
    return this.entities.filter(e => e instanceof Unit);
  }

  isUnitInResupplyZone(unit) {
    if (!unit || !this.activeMap) return false;
    const sp = this.activeMap.spawnPoints;
    if (!sp) return false;
    const teamSp = sp[unit.team] || sp.player;
    if (!teamSp) return false;

    const basePos = teamSp[unit.domain] || teamSp.land || teamSp.air || teamSp.sea;
    if (!basePos) return false;

    const dx = unit.position.x - basePos.x;
    const dz = unit.position.z - basePos.z;
    return Math.hypot(dx, dz) <= 38.0;
  }

  getUnitById(id) {
    return this.entities.find(e => e.id === id) || null;
  }

  spawnUnit(type, team = 'player', x = 0, z = 0, heading = 0) {
    let spawnX = x;
    let spawnZ = z;
    let spawnHeading = heading;
    let spawnY = undefined;
    let spawnSpeed = undefined;
    let gearState = undefined;

    if (x === 0 && z === 0 && this.baseManager) {
      const sps = this.baseManager.getSpawnPoints(type, team);
      const chosen = sps.find(p => p.isValidForVehicle) || sps[0];
      if (chosen) {
        const tr = this.baseManager.calculateSpawnTransform(chosen, type, this.getUnits(), this.terrain);
        spawnX = tr.x;
        spawnZ = tr.z;
        spawnHeading = tr.heading;
        spawnY = tr.y;
        spawnSpeed = tr.speed;
        gearState = tr.gearState;
      }
    }

    const faction = (team === 'player') ? this.playerFaction : this.enemyFaction;
    const unit = new Unit({
      type,
      team,
      faction,
      slotId: team === 'player' ? 1 : 2,
      x: spawnX,
      z: spawnZ,
      heading: spawnHeading
    });

    if (spawnY !== undefined) unit.position.y = spawnY;
    if (spawnSpeed !== undefined) unit.speed = spawnSpeed;
    if (gearState) {
      unit.gearState = gearState;
      unit.gearProgress = (gearState === 'UP') ? 1.0 : 0.0;
    }

    if (this.baseManager) {
      this.baseManager.applySpawnProtection(unit, 6.0);
    }

    this.addEntity(unit);
    return unit;
  }

  setControlMode(mode) {
    this.controlMode = 'direct';
    return 'direct';
  }

  toggleControlMode() {
    return 'direct';
  }

  applyDirectCommand(unitId, cmd) {
    const unit = this.getUnitById(unitId);
    if (unit && unit.isDirectControlled) {
      unit.applyDirectCommand(cmd);
      return true;
    }
    return false;
  }

  selectUnit(id) {
    this.selectedUnitId = id;
    for (const entity of this.entities) {
      if (entity instanceof Unit) {
        entity.selected = (entity.id === id);
        entity.setDirectControlled(entity.id === id && entity.team === 'player');
      }
    }
  }

  getSelectedUnit() {
    if (!this.selectedUnitId) return null;
    return this.getUnitById(this.selectedUnitId);
  }

  handoverPlayerUnitsToAI(slotId) {
    let count = 0;
    for (const unit of this.getUnits()) {
      if (unit.slotId === slotId || (slotId === 2 && unit.team === 'enemy')) {
        unit.aiControlled = true;
        unit.isHumanControlled = false;
        count++;
      }
    }
    return count;
  }

  /**
   * Core query function: returns terrain classification and height at (x, z)
   */
  getTerrainAt(x, z) {
    return getTerrainAt(x, z);
  }

  getTerrainHeight(x, z) {
    return getTerrainHeight(x, z);
  }

  getSnapshot() {
    return {
      tick: this.tick,
      time: this.time,
      selectedUnitId: this.selectedUnitId,
      playerLostCount: this.playerLostCount,
      enemyLostCount: this.enemyLostCount,
      matchDuration: this.matchDuration,
      teamTickets: { ...this.teamTickets },
      initialTickets: this.initialTickets,
      matchEnded: this.matchEnded,
      matchResult: this.matchResult,
      playerWreckState: this.playerWreckState ? { ...this.playerWreckState } : null,
      stats: { ...this.stats },
      entities: this.entities.map(e => ({
        id: e.id,
        type: e.type,
        team: e.team,
        slotId: e.slotId || (e.team === 'player' ? 1 : 2),
        domain: e.domain,
        position: { ...e.position },
        targetPosition: e.targetPosition ? { ...e.targetPosition } : null,
        heading: e.heading,
        turretYaw: e.turretYaw !== undefined ? e.turretYaw : e.heading,
        turretPitch: e.turretPitch || 0,
        pitch: e.pitch || 0,
        roll: e.roll || 0,
        speed: e.speed,
        health: e.health,
        maxHp: e.maxHp,
        selected: e.selected,
        aiControlled: Boolean(e.aiControlled)
      })),
      projectiles: this.projectiles.map(p => ({
        id: p.id,
        sourceType: p.sourceType,
        team: p.team,
        position: { ...p.position },
        speed: p.speed
      }))
    };
  }

  applySnapshot(snapshot, lerpFactor = 0.35) {
    if (!snapshot || !Array.isArray(snapshot.entities)) return;

    this.tick = snapshot.tick;
    this.time = snapshot.time;
    this.playerLostCount = snapshot.playerLostCount || 0;
    this.enemyLostCount = snapshot.enemyLostCount || 0;
    this.matchDuration = snapshot.matchDuration || 0;
    if (snapshot.teamTickets) this.teamTickets = { ...snapshot.teamTickets };
    if (snapshot.initialTickets) this.initialTickets = snapshot.initialTickets;
    if (snapshot.matchEnded !== undefined) this.matchEnded = snapshot.matchEnded;
    if (snapshot.matchResult !== undefined) this.matchResult = snapshot.matchResult;
    if (snapshot.playerWreckState !== undefined) this.playerWreckState = snapshot.playerWreckState;
    if (snapshot.stats) this.stats = { ...snapshot.stats };

    const snapUnitMap = new Map();
    for (const sU of snapshot.entities) {
      snapUnitMap.set(sU.id, sU);
    }

    // 1. Update or remove existing units
    const currentUnits = this.getUnits();
    const retainedUnits = [];

    for (const unit of currentUnits) {
      const sU = snapUnitMap.get(unit.id);
      if (sU) {
        // Interpolate position smoothly
        unit.position.x += (sU.position.x - unit.position.x) * lerpFactor;
        unit.position.y += (sU.position.y - unit.position.y) * lerpFactor;
        unit.position.z += (sU.position.z - unit.position.z) * lerpFactor;

        // Smooth angle interpolation (avoid 360 wrap jump)
        let angleDiff = (sU.heading - unit.heading + Math.PI) % (Math.PI * 2) - Math.PI;
        unit.heading += angleDiff * lerpFactor;

        if (sU.turretYaw !== undefined) {
          let turretDiff = (sU.turretYaw - (unit.turretYaw || unit.heading) + Math.PI) % (Math.PI * 2) - Math.PI;
          unit.turretYaw = (unit.turretYaw || unit.heading) + turretDiff * lerpFactor;
        }
        if (sU.turretPitch !== undefined) {
          unit.turretPitch = (unit.turretPitch || 0) + (sU.turretPitch - (unit.turretPitch || 0)) * lerpFactor;
        }
        if (sU.pitch !== undefined) {
          unit.pitch = (unit.pitch || 0) + (sU.pitch - (unit.pitch || 0)) * lerpFactor;
        }
        if (sU.roll !== undefined) {
          unit.roll = (unit.roll || 0) + (sU.roll - (unit.roll || 0)) * lerpFactor;
        }

        unit.health = sU.health;
        unit.speed = sU.speed;
        unit.maxHp = sU.maxHp;
        unit.slotId = sU.slotId;
        unit.aiControlled = sU.aiControlled;
        unit.targetPosition = sU.targetPosition ? { ...sU.targetPosition } : null;

        retainedUnits.push(unit);
        snapUnitMap.delete(unit.id); // Handled
      }
    }

    // 2. Add newly spawned units in snapshot
    for (const [newId, sU] of snapUnitMap.entries()) {
      const newUnit = new Unit({
        id: sU.id,
        type: sU.type,
        team: sU.team,
        slotId: sU.slotId,
        x: sU.position.x,
        z: sU.position.z,
        heading: sU.heading
      });
      newUnit.health = sU.health;
      newUnit.position.y = sU.position.y;
      newUnit.targetPosition = sU.targetPosition ? { ...sU.targetPosition } : null;
      newUnit.aiControlled = sU.aiControlled;
      retainedUnits.push(newUnit);
    }

    this.entities = retainedUnits;

    // 3. Sync projectiles
    if (Array.isArray(snapshot.projectiles)) {
      this.projectiles = snapshot.projectiles.map(p => ({
        id: p.id,
        sourceType: p.sourceType,
        team: p.team,
        position: { ...p.position },
        speed: p.speed,
        alive: true
      }));
    }
  }
}
