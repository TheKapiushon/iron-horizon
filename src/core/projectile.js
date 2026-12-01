/**
 * Iron Horizon - Core Projectile Simulation with Advanced Missile Flight Mechanics
 * ARCHITECTURE RULE: Pure logic only. NEVER import Three.js or src/render here.
 * Deterministic simulation at 60Hz.
 */

let nextProjectileId = 1;

export class Projectile {
  /**
   * @param {Object} options
   * @param {string} options.sourceUnitId
   * @param {string} options.sourceType
   * @param {string} options.targetUnitId
   * @param {string} options.team - 'player' | 'enemy'
   * @param {{ x: number, y: number, z: number }} options.startPosition
   * @param {{ x: number, y: number, z: number }} options.targetPosition
   * @param {number} options.speed
   * @param {number} options.damage
   * @param {string} [options.projectileType]
   * @param {string} [options.category]
   * @param {number} [options.gravity]
   * @param {{ x: number, y: number, z: number }} [options.velocity]
   * @param {number} [options.blastRadius]
   * @param {string} [options.guidance]
   * @param {number} [options.turnRate]
   * @param {string} [options.vfxKey]
   * @param {string} [options.sfxKey]
   * @param {string} [options.fuseType]
   * @param {number} [options.proximityRadius]
   * @param {number} [options.seekerCone]
   * @param {number} [options.boostDuration]
   * @param {number} [options.cruiseAltitude]
   * @param {boolean} [options.isCruiseMissile]
   */
  constructor({
    sourceUnitId,
    sourceType,
    targetUnitId,
    team,
    startPosition,
    targetPosition,
    speed,
    damage,
    projectileType = 'bullet',
    category = '',
    gravity = 0,
    velocity = null,
    blastRadius = 0,
    guidance = 'none',
    turnRate = 0,
    vfxKey = '',
    sfxKey = '',
    fuseType = 'impact',
    proximityRadius = 0,
    seekerCone = 60,
    boostDuration = 2.0,
    cruiseAltitude = 10.0,
    isCruiseMissile = false,
    isSurfaceAttack = false,
    drag = 0,
    cep = 0,
    targetStructureId = null,
    warheadWeight = 0,
    range = 0,
    weaponId = null,
    glideRatio = 0
  } = {}) {
    this.id = `proj_${nextProjectileId++}`;
    this.sourceUnitId = sourceUnitId;
    this.sourceType = sourceType;
    this.targetUnitId = targetUnitId;
    this.targetStructureId = targetStructureId;
    this.team = team;
    this.position = { ...startPosition };
    this.targetPosition = { ...targetPosition };
    this.speed = speed;
    this.damage = damage;
    this.projectileType = projectileType;
    this.category = category || (projectileType === 'missile' ? 'missile' : projectileType);
    this.gravity = gravity;
    this.drag = drag || (projectileType === 'bomb' ? 0.0008 : 0);

    // Circular Error Probable (CEP) for precision guided bombs
    const isBombMunition = (this.projectileType === 'bomb' || (this.category && this.category.includes('bomb')));
    this.cep = (cep !== undefined && cep > 0) ? cep : (isBombMunition && guidance !== 'none' ? 0.5 : 0);
    this.glideRatio = glideRatio || (isBombMunition && guidance !== 'none' ? 4.5 : 0);
    this.lastGuidanceCmd = { x: 0, y: 0, z: 0 };
    this.lastGlideAuthority = 0;
    if (this.cep > 0) {
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.random() * (this.cep * 0.7);
      this.cepOffset = {
        x: Math.cos(angle) * radius,
        z: Math.sin(angle) * radius
      };
    } else {
      this.cepOffset = { x: 0, z: 0 };
    }
    if (velocity) {
      this.velocity = { ...velocity };
    } else if (startPosition && targetPosition) {
      const dx = targetPosition.x - startPosition.x;
      const dy = targetPosition.y - startPosition.y;
      const dz = targetPosition.z - startPosition.z;
      const d = Math.hypot(dx, dy, dz) || 1;
      const spd = speed || 40;
      this.velocity = {
        x: (dx / d) * spd,
        y: (dy / d) * spd,
        z: (dz / d) * spd
      };
    } else {
      this.velocity = null;
    }
    this.blastRadius = blastRadius || 0;
    this.guidance = guidance || 'none';
    this.turnRate = turnRate || 0;
    this.vfxKey = vfxKey || '';
    this.sfxKey = sfxKey || '';
    this.weaponId = weaponId;
    this.warheadWeight = warheadWeight || (this.blastRadius ? Math.pow(this.blastRadius / 3.6, 3) : 10.0);
    this.range = range || (this.isCruiseMissile ? 2500 : 1200);

    // Advanced Missile Mechanics
    this.fuseType = fuseType;
    if (this.fuseType === 'impact') {
      this.proximityRadius = 0;
    } else if (this.fuseType === 'proximity' && proximityRadius <= 0) {
      this.proximityRadius = (this.category === 'SAM') ? 9.5 : (this.category === 'CIWS' ? 3.0 : 4.0);
    } else {
      this.proximityRadius = (this.category === 'SAM') ? Math.max(9.0, proximityRadius) : proximityRadius;
    }

    this.seekerCone = seekerCone || 60;
    this.boostDuration = boostDuration !== undefined ? boostDuration : ((this.category === 'SAM') ? 3.5 : 2.0);
    this.phase = 'boost';
    this.isBoosting = true;
    this.lossOfLock = false;

    // Land-Attack Cruise Missile (Tomahawk)
    this.isCruiseMissile = isCruiseMissile || (this.category === 'land-attack cruise missile') || (this.projectileType === 'cruise_missile');
    this.isSurfaceAttack = Boolean(isSurfaceAttack || (this.category === 'SAM' && this.targetPosition && !this.targetUnitId));
    this.cruiseAltitude = cruiseAltitude || 10.0;
    this.cruiseStage = this.isCruiseMissile ? 'climb' : 'none'; // 'climb' | 'cruise' | 'terminal_dive'

    this.alive = true;
    this.hasImpacted = false;
    this.impactPosition = null;
    this.impactSurface = 'land';
    this.impactUnitId = null;
    this.hitDetails = null;
    this.lifetime = 0;
    const estFlightTime = (this.range && this.speed > 0) ? (this.range / Math.max(15, this.speed)) * 1.6 : 12.0;
    this.maxLifetime = (this.projectileType === 'bomb' || (this.category && this.category.includes('bomb')))
      ? 300.0
      : Math.max(25.0, estFlightTime);
    this.decoyedByFlareId = null;
    this.notchTimer = 0;
  }

  /**
   * Returns current smoke trail emission parameters for renderer
   * @returns {{ active: boolean, phase: string, density: number }}
   */
  getSmokeTrailState() {
    const isMissileOrRocket = (this.projectileType === 'missile' || this.projectileType === 'rocket' || this.isCruiseMissile);
    return {
      active: isMissileOrRocket && this.alive,
      phase: this.phase,
      density: this.isBoosting ? 1.0 : 0.35
    };
  }

  /**
   * Handle impact damage and splash radius
   * @param {Object} gameState
   * @param {Object|null} directHitUnit
   * @private
   */
  _onImpact(gameState, directHitUnit = null) {
    if (!this.alive && this.hasImpacted) return;
    this.alive = false;
    this.hasImpacted = true;
    this.impactPosition = { ...this.position };

    // Smoke shell screen deployment
    const isSmoke = (this.projectileType === 'smoke' || this.vfxKey === 'vfx_smoke_screen');
    if (isSmoke && gameState && gameState.addSmokeScreen) {
      gameState.addSmokeScreen({
        x: this.position.x,
        y: this.position.y,
        z: this.position.z,
        radius: 14.0,
        duration: 15.0
      });
    }

    // 1. Direct hit damage
    if (directHitUnit && directHitUnit.health > 0) {
      this.impactUnitId = directHitUnit.id;
      const projDir = this.velocity ? {
        x: this.velocity.x,
        y: this.velocity.y,
        z: this.velocity.z
      } : {
        x: this.targetPosition.x - this.position.x,
        y: this.targetPosition.y - this.position.y,
        z: this.targetPosition.z - this.position.z
      };
      const len = Math.hypot(projDir.x, projDir.y, projDir.z) || 1;
      projDir.x /= len; projDir.y /= len; projDir.z /= len;

      if (directHitUnit.type === 'ship' && directHitUnit.takeCompartmentDamage) {
        this.hitDetails = directHitUnit.takeCompartmentDamage(this.damage, this.position, this.projectileType);
      } else if (directHitUnit.type === 'tank' && directHitUnit.takeArmorDamage) {
        this.hitDetails = directHitUnit.takeArmorDamage(this.damage, this.position, projDir, this.projectileType);
      } else {
        const remaining = directHitUnit.takeDamage(this.damage);
        this.hitDetails = {
          remainingHp: remaining,
          damageDealt: Math.round(this.damage),
          hitZone: 'hull'
        };
      }
    }

    // 2. Blast radius area damage
    if (this.blastRadius > 0 && gameState && gameState.getUnits) {
      for (const other of gameState.getUnits()) {
        if (other.health > 0 && other.id !== this.impactUnitId) {
          const dx = other.position.x - this.position.x;
          const dy = other.position.y - this.position.y;
          const dz = other.position.z - this.position.z;
          const dist = Math.hypot(dx, dy, dz);
          if (dist <= this.blastRadius) {
            const factor = Math.max(0, 1 - (dist / this.blastRadius));
            const splashDamage = this.damage * factor * 0.85;
            if (other.type === 'ship' && other.takeCompartmentDamage) {
              other.takeCompartmentDamage(splashDamage, this.position, this.projectileType);
            } else if (other.type === 'tank' && other.takeArmorDamage) {
              other.takeArmorDamage(splashDamage, this.position, null, 'blast');
            } else {
              other.takeDamage(splashDamage);
            }
          }
        }
      }
    }

    // 2b. Base Structure Damage (Tactical Map / Precision Strike Target)
    if (gameState && gameState.baseManager && gameState.baseManager.structures) {
      const effBlast = Math.max(10.0, (this.blastRadius || 0) + 4.0);
      for (const s of gameState.baseManager.structures) {
        if (!s.isDestroyed && s.team !== this.team) {
          const sdx = s.position.x - this.position.x;
          const sdz = s.position.z - this.position.z;
          const sdist = Math.hypot(sdx, sdz);
          const isDirectTarget = (this.targetStructureId && s.id === this.targetStructureId);
          if (sdist <= effBlast || isDirectTarget) {
            const factor = isDirectTarget ? 1.0 : Math.max(0.25, 1.0 - (sdist / effBlast));
            const structDmg = this.damage * factor;
            gameState.baseManager.damageStructure(s.id, structDmg, null, gameState);
          }
        }
      }
    }

    // 3. Register impact in gameState for rendering
    if (gameState) {
      const impactData = {
        x: this.position.x,
        y: this.position.y,
        z: this.position.z,
        surface: this.impactSurface || 'land',
        hitUnitId: this.impactUnitId,
        timestamp: Date.now(),
        hitDetails: {
          ...(this.hitDetails || {}),
          blastRadius: this.blastRadius,
          vfxKey: this.vfxKey,
          sfxKey: this.sfxKey,
          isBomb: (this.projectileType === 'bomb'),
          isSmoke,
          warheadWeight: this.warheadWeight || 0,
          weaponId: this.weaponId || null,
          category: this.category || '',
          projectileType: this.projectileType || ''
        }
      };
      if (gameState.addRecentImpact) {
        gameState.addRecentImpact(impactData);
      } else if (gameState.recentImpacts) {
        if (gameState.recentImpacts.length >= 30) {
          gameState.recentImpacts.splice(0, gameState.recentImpacts.length - 29);
        }
        gameState.recentImpacts.push(impactData);
      }
    }
  }

  /**
   * Advance projectile simulation
   * @param {number} dt
   * @param {import('./gameState.js').GameState} gameState
   */
  update(dt, gameState) {
    if (!this.alive) return;

    // NaN & Infinity Guard
    if (!Number.isFinite(this.position.x) || !Number.isFinite(this.position.y) || !Number.isFinite(this.position.z) ||
        (this.velocity && (!Number.isFinite(this.velocity.x) || !Number.isFinite(this.velocity.y) || !Number.isFinite(this.velocity.z)))) {
      console.warn(`[Non-Finite Guard] Projectile ${this.id} (${this.projectileType}) invalid coordinates/velocity. Detonating safely.`);
      this._onImpact(gameState, null);
      return;
    }

    this.lifetime += dt;
    if (this.lifetime >= this.maxLifetime) {
      this.alive = false;
      return;
    }

    // Boost vs Coast Phase Management
    if (this.lifetime < this.boostDuration) {
      this.phase = 'boost';
      this.isBoosting = true;
    } else {
      this.phase = 'coast';
      this.isBoosting = false;
    }

    // Proximity Fuse Check: Detonates when passing close to any hostile unit
    if (this.fuseType === 'proximity' && this.proximityRadius > 0 && gameState && gameState.getUnits) {
      for (const unit of gameState.getUnits()) {
        if (unit.id !== this.sourceUnitId && unit.team !== this.team && unit.health > 0) {
          const dx = unit.position.x - this.position.x;
          const dy = unit.position.y - this.position.y;
          const dz = unit.position.z - this.position.z;
          const dist = Math.hypot(dx, dy, dz);
          if (dist <= this.proximityRadius) {
            this._onImpact(gameState, unit);
            return;
          }
        }
      }
    }

    // Land-Attack Cruise Missile (Tomahawk) Flight Profile
    if (this.isCruiseMissile && this.velocity) {
      const terrainNow = (gameState && gameState.getTerrainAt) ? gameState.getTerrainAt(this.position.x, this.position.z) : { height: 0, type: 'water' };
      const groundY = terrainNow ? terrainNow.height : 0;
      const targetCruiseY = groundY + this.cruiseAltitude;

      const toTgtX = this.targetPosition.x - this.position.x;
      const toTgtZ = this.targetPosition.z - this.position.z;
      const horizDist = Math.hypot(toTgtX, toTgtZ);

      // State transitions: climb -> cruise -> terminal_dive
      if (this.cruiseStage === 'climb') {
        if (this.position.y >= targetCruiseY || this.lifetime > 1.8) {
          this.cruiseStage = 'cruise';
        } else {
          this.velocity.y = Math.max(this.velocity.y, 20.0); // Positive climb rate
        }
      }

      if (this.cruiseStage === 'cruise') {
        const altAboveTarget = Math.max(0, this.position.y - this.targetPosition.y);
        const reqDiveDist = Math.max(48.0, altAboveTarget * 2.5);
        if (horizDist <= reqDiveDist) {
          this.cruiseStage = 'terminal_dive';
        } else {
          // Terrain Following: smooth adjustment to targetCruiseY
          const altDiff = targetCruiseY - this.position.y;
          this.velocity.y += altDiff * 4.0 * dt;
          this.velocity.y *= Math.max(0, 1 - 2.5 * dt); // Damp vertical oscillation

          // Horizontal steering and acceleration towards target
          const desAngle = Math.atan2(toTgtX, toTgtZ);
          const cruiseSpeed = this.speed || 85;
          const desVx = Math.sin(desAngle) * cruiseSpeed;
          const desVz = Math.cos(desAngle) * cruiseSpeed;
          const steerRate = 5.5 * dt;
          this.velocity.x += (desVx - this.velocity.x) * steerRate;
          this.velocity.z += (desVz - this.velocity.z) * steerRate;
        }
      }

      if (this.cruiseStage === 'terminal_dive') {
        // Steep terminal pitch down into ground/target coordinate
        const toTgtY = this.targetPosition.y - this.position.y;
        const totDist = Math.hypot(toTgtX, toTgtY, toTgtZ) || 1;
        if (totDist <= 1.8) {
          const tgtUnit = (this.targetUnitId && gameState && gameState.getUnitById) ? gameState.getUnitById(this.targetUnitId) : null;
          this._onImpact(gameState, tgtUnit);
          return;
        }
        const terminalSpeed = (this.speed || 85) * 1.3;
        const desVx = (toTgtX / totDist) * terminalSpeed;
        const desVy = (toTgtY / totDist) * terminalSpeed;
        const desVz = (toTgtZ / totDist) * terminalSpeed;
        const diveRate = Math.min(1.0, (totDist < 80 ? 12.0 : 7.5) * dt);
        this.velocity.x += (desVx - this.velocity.x) * diveRate;
        this.velocity.y += (desVy - this.velocity.y) * diveRate;
        this.velocity.z += (desVz - this.velocity.z) * diveRate;
      }
    }

    // Ballistic physics & guided flight mode
    if (this.velocity) {
      // Proportional navigation homing if guided
      const gLower = (this.guidance || '').toLowerCase();
      const isHoming = (gLower.includes('ir') || gLower.includes('heat') || gLower.includes('radar') || gLower.includes('semi-active') || gLower.includes('laser') || gLower.includes('gps') || gLower.includes('flir') || gLower.includes('tv') || gLower.includes('optical') || gLower.includes('inertial') || this.category === 'guided bomb');
      
      if (isHoming && !this.lossOfLock && !this.isCruiseMissile && gameState) {
        let tPos = null;
        let tVel = null;

        // 1. IR Flare Countermeasure Seduction
        if (this.guidance === 'IR' || this.guidance === 'heat') {
          if (this.decoyedByFlareId && gameState.getFlares) {
            const flare = gameState.getFlares().find(f => f.id === this.decoyedByFlareId);
            if (flare) {
              tPos = flare.position;
            } else {
              this.guidance = 'none'; // Flare burnt out, missile goes dumb
              this.lossOfLock = true;
            }
          } else if (gameState.getFlares) {
            const flares = gameState.getFlares();
            for (const flare of flares) {
              const fdx = flare.position.x - this.position.x;
              const fdy = flare.position.y - this.position.y;
              const fdz = flare.position.z - this.position.z;
              const fdist = Math.hypot(fdx, fdy, fdz);
              if (fdist < 85) {
                const spd = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z) || 1;
                const dot = (fdx * this.velocity.x + fdy * this.velocity.y + fdz * this.velocity.z) / (fdist * spd);
                if (dot > 0.60) {
                  // High probability of seduction by hot flares
                  if (Math.random() < 0.85) {
                    this.decoyedByFlareId = flare.id;
                    tPos = flare.position;
                    break;
                  }
                }
              }
            }
          }
        }

        // 2. Radar Chaff & Naval Decoy Countermeasure Seduction
        if ((this.guidance === 'radar' || this.guidance === 'semi-active') && !tPos && gameState.getFlares) {
          const flares = gameState.getFlares();
          for (const flare of flares) {
            // Only radar chaff bundles or naval decoys with radar cross-section affect radar seekers
            const isRadarDecoy = flare.isChaff || flare.type === 'chaff' || (flare.radarCrossSection && flare.radarCrossSection > 0);
            if (!isRadarDecoy) continue;

            const fdx = flare.position.x - this.position.x;
            const fdy = flare.position.y - this.position.y;
            const fdz = flare.position.z - this.position.z;
            const fdist = Math.hypot(fdx, fdy, fdz);
            if (fdist < 75) {
              const spd = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z) || 1;
              const dot = (fdx * this.velocity.x + fdy * this.velocity.y + fdz * this.velocity.z) / (fdist * spd);
              if (dot > 0.60) {
                // High probability for large naval decoys / chaff bundles
                const seductionRate = (flare.radarCrossSection && flare.radarCrossSection > 50) ? 0.75 : 0.45;
                if (!this._chaffChecked && Math.random() < seductionRate) {
                  this.guidance = 'none'; // Radar lock broken by chaff / decoy
                  this.lossOfLock = true;
                  break;
                }
                this._chaffChecked = true;
              }
            }
          }
        }

        // 2b. Designated base structure tracking (FLIR pod / tactical map structure designation)
        if (!tPos && this.targetStructureId && gameState && gameState.baseManager && gameState.baseManager.structures) {
          const st = gameState.baseManager.structures.find(s => s.id === this.targetStructureId);
          if (st && !st.isDestroyed) {
            tPos = { x: st.position.x, y: st.position.y, z: st.position.z };
            this.targetPosition = { ...tPos };
          }
        }

        // 3. Normal Target Tracking & Seeker Cone Check
        if (!tPos && this.targetUnitId && gameState.getUnitById && !this.lossOfLock) {
          const target = gameState.getUnitById(this.targetUnitId);
          if (target && target.health > 0) {
            const losX = target.position.x - this.position.x;
            const losY = target.position.y - this.position.y;
            const losZ = target.position.z - this.position.z;
            const losDist = Math.hypot(losX, losY, losZ) || 1;

            // Seeker Cone & Gimbal Limit Check
            const spd = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z) || 1;
            const dot = (losX * this.velocity.x + losY * this.velocity.y + losZ * this.velocity.z) / (losDist * spd);
            const halfConeRad = ((this.seekerCone || 60) * 0.5) * (Math.PI / 180);
            const angle = Math.acos(Math.max(-1, Math.min(1, dot)));

            // Laser & FLIR-TV Smoke Obscuration Check
            if ((this.guidance === 'laser' || this.guidance === 'FLIR-TV') && gameState.isLineOfSightBlocked && gameState.isLineOfSightBlocked(this.position, target.position)) {
              this.guidance = 'none'; // Laser designator beam obscured by aerosol smoke
              this.lossOfLock = true;
            }

            const isBombMunition = (this.category === 'guided bomb' || (this.projectileType === 'bomb' && this.guidance !== 'none'));
            const isGpsInertial = (gLower.includes('gps') || gLower.includes('inertial'));
            const pitchoverGrace = isBombMunition ? 4.0 : 1.5;
            const isInitialPitchover = (this.category === 'SAM' || this.isVls || this.initialVelocitySet || isBombMunition) && this.lifetime < pitchoverGrace;
            // Guided kits (GPS/INS + laser) fly a stored designation: a wide gimbal angle after
            // release must never dump guidance, or the bomb goes ballistic and never arrives.
            if (angle > halfConeRad && !isInitialPitchover && !isGpsInertial && !isBombMunition) {
              // Target maneuvered outside seeker cone -> Loss of Lock
              this.guidance = 'none';
              this.lossOfLock = true;
            } else {
              // Radar Notching check
              if (this.guidance === 'radar' || this.guidance === 'semi-active') {
                const normLosX = losX / losDist;
                const normLosZ = losZ / losDist;
                const tHead = target.heading || 0;
                const tDirX = Math.sin(tHead);
                const tDirZ = Math.cos(tHead);
                const aspectDot = normLosX * tDirX + normLosZ * tDirZ;
                const isCold = (aspectDot > 0.78);
                const isNotch = (Math.abs(aspectDot) < 0.24 && Math.abs(target.speed || 0) > 6);

                if (isCold || isNotch) {
                  this.notchTimer = (this.notchTimer || 0) + dt;
                  if (this.notchTimer > 0.35) {
                    this.guidance = 'none';
                    this.lossOfLock = true;
                  }
                } else {
                  this.notchTimer = Math.max(0, (this.notchTimer || 0) - dt);
                }
              }

              if (!this.lossOfLock) {
                const tHead = target.heading || 0;
                const tSpd = target.speed || 0;
                tVel = {
                  x: Math.sin(tHead) * tSpd,
                  y: 0,
                  z: Math.cos(tHead) * tSpd
                };
                if (isBombMunition) {
                  // Track real target 3D position every frame; PN handles lead & wind dynamically
                  tPos = {
                    x: target.position.x,
                    y: target.position.y,
                    z: target.position.z
                  };
                  this.targetPosition = { ...tPos };
                } else {
                  let leadX = 0;
                  let leadZ = 0;
                  if (tSpd && target.heading !== undefined) {
                    const pSpd = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z) || this.speed || 100;
                    const rawDist = Math.hypot(target.position.x - this.position.x, target.position.y - this.position.y, target.position.z - this.position.z);
                    const timeToHit = Math.min(1.5, rawDist / pSpd);
                    leadX = tVel.x * timeToHit;
                    leadZ = tVel.z * timeToHit;
                  }
                  tPos = {
                    x: target.position.x + leadX,
                    y: target.position.y + (target.domain === 'air' ? 0.2 : 1.0),
                    z: target.position.z + leadZ
                  };
                }
              }
            }
          }
        }

        // 4. Ground Coordinate / Laser Spot / GPS Waypoint Tracking (Pod or Tactical Map)
        const isGroundGuided = (gLower.includes('laser') || gLower.includes('gps') || gLower.includes('flir') || gLower.includes('tv') || gLower.includes('optical') || gLower.includes('inertial') || this.category === 'guided bomb' || this.isSurfaceAttack || Boolean(this.category === 'SAM' && this.targetPosition));
        if (!tPos && this.targetPosition && !this.lossOfLock && isGroundGuided) {
          const losX = this.targetPosition.x - this.position.x;
          const losY = this.targetPosition.y - this.position.y;
          const losZ = this.targetPosition.z - this.position.z;
          const losDist = Math.hypot(losX, losY, losZ) || 1;

          // Seeker Cone & Gimbal Limit Check for laser/optical
          const spd = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z) || 1;
          const dot = (losX * this.velocity.x + losY * this.velocity.y + losZ * this.velocity.z) / (losDist * spd);
          const halfConeRad = ((this.seekerCone || 60) * 0.5) * (Math.PI / 180);
          const angle = Math.acos(Math.max(-1, Math.min(1, dot)));

          const isBombMunition = (this.category === 'guided bomb' || (this.projectileType === 'bomb' && this.guidance !== 'none'));
          if (this.guidance === 'laser' && !isBombMunition && angle > halfConeRad && this.lifetime > 1.2) {
            this.lossOfLock = true;
          } else {
            tPos = this.targetPosition;
          }
        }

        // Steer toward tPos
        if (tPos) {
          const isGuidedBomb = (this.category === 'guided bomb' || (this.projectileType === 'bomb' && this.guidance !== 'none'));
          if (isGuidedBomb) {
            // Precision Guided Bomb: true 3D proportional navigation toward the designated point,
            // gravity compensation, and glide authority limited by the kit's real lift-to-drag ratio.
            // Intercept lead: aim where the moving target will be at time-to-go, otherwise the
            // LOS-align term is pure pursuit and trails a crossing target by speed x lag.
            let leadX = 0;
            let leadZ = 0;
            if (tVel && (Math.abs(tVel.x) > 0.01 || Math.abs(tVel.z) > 0.01)) {
              const projSpd = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z) || 60;
              const R0 = Math.hypot(tPos.x - this.position.x, tPos.y - this.position.y, tPos.z - this.position.z) || 1;
              const tGo = Math.min(30, R0 / Math.max(30, projSpd));
              leadX = tVel.x * tGo;
              leadZ = tVel.z * tGo;
            }

            const aimX = tPos.x + leadX + (this.cepOffset ? this.cepOffset.x : 0);
            const aimY = tPos.y || 0;
            const aimZ = tPos.z + leadZ + (this.cepOffset ? this.cepOffset.z : 0);

            const rx = aimX - this.position.x;
            const ry = aimY - this.position.y;
            const rz = aimZ - this.position.z;
            const R = Math.hypot(rx, ry, rz) || 0.001;
            const g = this.gravity || 14.0;

            const ux = rx / R;
            const uy = ry / R;
            const uz = rz / R;

            const tvx = tVel ? tVel.x : 0;
            const tvy = tVel ? tVel.y : 0;
            const tvz = tVel ? tVel.z : 0;

            // Relative closing rate dR/dt = V_t - V
            const drx = tvx - this.velocity.x;
            const dry = tvy - this.velocity.y;
            const drz = tvz - this.velocity.z;

            // LOS angular velocity: Omega = (R x dR/dt) / R^2
            const invR2 = 1.0 / (R * R);
            const ox = (ry * drz - rz * dry) * invR2;
            const oy = (rz * drx - rx * drz) * invR2;
            const oz = (rx * dry - ry * drx) * invR2;

            // True Proportional Navigation (N = 4.0, 5.0 in the terminal phase): a_PN = N * (Omega x V_rel)
            const vrx = -drx, vry = -dry, vrz = -drz;
            const N = (R < 120) ? 5.0 : 4.0;
            let ax = N * (oy * vrz - oz * vry);
            let ay = N * (oz * vrx - ox * vrz);
            let az = N * (ox * vry - oy * vrx);

            // Gravity compensation perpendicular to the LOS (cancels the sag that makes bombs fall short)
            const gDotU = g * uy;
            ax += -gDotU * ux;
            ay += g - gDotU * uy;
            az += -gDotU * uz;

            // Energy-honest glide speed: the kit never accelerates the bomb for free.
            // It holds the airframe's reference speed (data glideRatio/speed) and gains speed diving.
            const glideRatio = this.glideRatio || 4.5;
            const curSpd = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z) || 1;
            // Drag-limited terminal velocity: a bomb never accelerates past the speed where drag balances weight.
            const vTerminal = Math.sqrt(g / Math.max(this.drag || 0.0008, 1e-4));
            const targetSpd = Math.min(Math.max(curSpd, this.speed || 55), vTerminal);

            // Wind feed-forward: the seeker steers a ground track, so the air-relative velocity
            // must be commanded as (desired ground velocity - wind) or the kit settles upwind of the aim point.
            const windNow = (gameState && typeof gameState.getWind === 'function')
              ? gameState.getWind()
              : (gameState && gameState.wind ? gameState.wind : null);
            const windX = windNow ? (windNow.x || 0) : 0;
            const windZ = windNow ? (windNow.z || 0) : 0;

            const alignGain = (this.lifetime < 2.0) ? 3.2 : (R < 60 ? 9.0 : (R < 200 ? 3.5 : 2.2));
            ax += ((ux * targetSpd) - windX - this.velocity.x) * alignGain;
            ay += (uy * targetSpd - this.velocity.y) * alignGain;
            az += ((uz * targetSpd) - windZ - this.velocity.z) * alignGain;

            // A guided kit pushes only across the flight path (fins/lift = normal force).
            // Speed along the path comes from gravity and drag alone, so the along-track command is
            // dropped when it would brake the bomb (that only wastes energy and stalls the glide).
            const vMag = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z) || 1;
            const vhx = this.velocity.x / vMag;
            const vhy = this.velocity.y / vMag;
            const vhz = this.velocity.z / vMag;
            const alongAccel = ax * vhx + ay * vhy + az * vhz;
            // Keep only the accelerating part of the along-path command (a dive onto the aim point);
            // braking along the path is not available to a pure glider and wastes energy.
            if (alongAccel < 0) {
              ax -= alongAccel * vhx;
              ay -= alongAccel * vhy;
              az -= alongAccel * vhz;
            }

            // Authority: the kit's lift-to-drag ratio sustains the glide (L/D * g); close in, the fins
            // can pull harder for the terminal correction, which is what nulls the last few metres.
            const terminalBoost = (R < 150) ? 2.8 : 1.0;
            const maxAccel = Math.max(glideRatio * g * terminalBoost, 20.0);
            const aMag = Math.hypot(ax, ay, az);
            if (aMag > maxAccel) {
              const scale = maxAccel / aMag;
              ax *= scale;
              ay *= scale;
              az *= scale;
            }

            this.lastGuidanceCmd = { x: ax, y: ay, z: az };
            this.lastGlideAuthority = Math.min(1.0, aMag / maxAccel);

            this.velocity.x += ax * dt;
            this.velocity.y += ay * dt;
            this.velocity.z += az * dt;
          } else {
            const desiredDx = tPos.x - this.position.x;
            const desiredDy = tPos.y - this.position.y;
            const desiredDz = tPos.z - this.position.z;
            const desiredDist = Math.hypot(desiredDx, desiredDy, desiredDz);
            if (desiredDist <= 1.8) {
              const tgtUnit = (this.targetUnitId && gameState && gameState.getUnitById) ? gameState.getUnitById(this.targetUnitId) : null;
              this._onImpact(gameState, tgtUnit);
              return;
            }
            if (desiredDist > 0.001) {
              const curSpeed = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z) || this.speed || 100;
              const targetSpeed = this.speed || 120;
              const effSpeed = Math.min(targetSpeed, curSpeed + 80 * dt);
              const desiredVx = (desiredDx / desiredDist) * effSpeed;
              const desiredVy = (desiredDy / desiredDist) * effSpeed;
              const desiredVz = (desiredDz / desiredDist) * effSpeed;
              const effTurnRate = (desiredDist < 120) ? 10.0 : ((this.category === 'SAM') ? Math.max(5.5, (this.turnRate || 3.5) * 1.5) : (this.turnRate || 2.4));
              const turnFactor = Math.min(1.0, effTurnRate * dt);
              this.velocity.x += (desiredVx - this.velocity.x) * turnFactor;
              this.velocity.y += (desiredVy - this.velocity.y) * turnFactor;
              this.velocity.z += (desiredVz - this.velocity.z) * turnFactor;
            }
          }
        }
      }

      const prevX = this.position.x;
      const prevY = this.position.y;
      const prevZ = this.position.z;

      // Ballistic aerodynamic drag (air-relative if wind is active)
      if (this.drag > 0) {
        const wind = (gameState && typeof gameState.getWind === 'function')
          ? gameState.getWind()
          : (gameState && gameState.wind ? gameState.wind : null);
        const wx = wind ? (wind.x || 0) : 0;
        const wz = wind ? (wind.z || 0) : 0;
        const relVx = this.velocity.x - wx;
        const relVy = this.velocity.y;
        const relVz = this.velocity.z - wz;
        const relSpd = Math.hypot(relVx, relVy, relVz);
        const dragAcc = this.drag * relSpd * dt;
        this.velocity.x -= relVx * dragAcc;
        this.velocity.y -= relVy * dragAcc;
        this.velocity.z -= relVz * dragAcc;
      }

      this.velocity.y -= this.gravity * dt;
      this.position.x += this.velocity.x * dt;
      this.position.y += this.velocity.y * dt;
      this.position.z += this.velocity.z * dt;

      // Post-step NaN & Infinity Guard
      if (!Number.isFinite(this.position.x) || !Number.isFinite(this.position.y) || !Number.isFinite(this.position.z) ||
          !Number.isFinite(this.velocity.x) || !Number.isFinite(this.velocity.y) || !Number.isFinite(this.velocity.z)) {
        this._onImpact(gameState, null);
        return;
      }

      // 1. Unit collision check (with swept segment check for high-speed impacts)
      const segDx = this.position.x - prevX;
      const segDy = this.position.y - prevY;
      const segDz = this.position.z - prevZ;
      const segLen2 = segDx * segDx + segDy * segDy + segDz * segDz;

      if (this.alive && gameState && gameState.getUnits) {
        for (const unit of gameState.getUnits()) {
          if (unit.id !== this.sourceUnitId && unit.team !== this.team && unit.health > 0) {
            let cx = this.position.x;
            let cy = this.position.y;
            let cz = this.position.z;
            if (segLen2 > 1e-6) {
              const tSeg = Math.max(0, Math.min(1, ((unit.position.x - prevX) * segDx + (unit.position.y - prevY) * segDy + (unit.position.z - prevZ) * segDz) / segLen2));
              cx = prevX + segDx * tSeg;
              cy = prevY + segDy * tSeg;
              cz = prevZ + segDz * tSeg;
            }
            const dx = unit.position.x - cx;
            const dy = unit.position.y - cy;
            const dz = unit.position.z - cz;

            let isHit = false;
            if (unit.type === 'ship') {
              const sHead = unit.heading || 0;
              const sinH = Math.sin(sHead);
              const cosH = Math.cos(sHead);
              const localX = dx * cosH - dz * sinH;
              const localZ = dx * sinH + dz * cosH;
              if (Math.abs(localX) <= 4.5 && Math.abs(localZ) <= 19.5 && Math.abs(dy) <= 6.5) {
                isHit = true;
              }
            } else {
              const isGuidedDesignated = (this.targetUnitId && this.targetUnitId === unit.id && (this.category === 'guided bomb' || this.projectileType === 'bomb'));
              const hitRadius = unit.domain === 'air' ? 2.5 : (isGuidedDesignated ? 0.95 : 2.0);
              const hitDy = isGuidedDesignated ? 1.5 : 3.5;
              if (Math.hypot(dx, dz) < hitRadius && Math.abs(dy) < hitDy) {
                isHit = true;
              }
            }

            if (isHit) {
              this.position.x = cx;
              this.position.y = cy;
              this.position.z = cz;
              this._onImpact(gameState, unit);
              return;
            }
          }
        }
      }

      // 2. Terrain / water collision check
      if (gameState && gameState.getTerrainAt) {
        const terrain = gameState.getTerrainAt(this.position.x, this.position.z);
        if (terrain && this.position.y <= terrain.height) {
          // Interpolate back along this step to the exact ground crossing, otherwise
          // the impact point (and the measured miss distance) is biased by up to v*dt.
          if (Number.isFinite(prevY) && prevY > terrain.height && prevY !== this.position.y) {
            const tCross = Math.max(0, Math.min(1, (prevY - terrain.height) / (prevY - this.position.y)));
            this.position.x = prevX + segDx * tCross;
            this.position.z = prevZ + segDz * tCross;
          }
          this.position.y = terrain.height;
          this.impactSurface = terrain.type;
          // If this is a guided munition impacting directly on its designated target's footprint, register direct hit
          let directTgt = null;
          if (this.targetUnitId && gameState.getUnitById) {
            const tgt = gameState.getUnitById(this.targetUnitId);
            if (tgt && tgt.health > 0) {
              const dHoriz = Math.hypot(tgt.position.x - this.position.x, tgt.position.z - this.position.z);
              const directTol = (tgt.type === 'ship') ? 20.0 : 3.5;
              if (dHoriz <= directTol) directTgt = tgt;
            }
          }
          this._onImpact(gameState, directTgt);
          return;
        }
      }
      return;
    }

    // Target coordinate tracking for non-ballistic projectiles
    let targetUnit = null;
    if (gameState && gameState.getUnitById && this.targetUnitId) {
      targetUnit = gameState.getUnitById(this.targetUnitId);
      if (targetUnit && targetUnit.health > 0) {
        this.targetPosition.x = targetUnit.position.x;
        this.targetPosition.y = targetUnit.position.y;
        this.targetPosition.z = targetUnit.position.z;
      }
    }

    const dx = this.targetPosition.x - this.position.x;
    const dy = this.targetPosition.y - this.position.y;
    const dz = this.targetPosition.z - this.position.z;
    const distance = Math.hypot(dx, dy, dz);
    const step = this.speed * dt;

    if (distance <= step || distance < 0.9) {
      this.position.x = this.targetPosition.x;
      this.position.y = this.targetPosition.y;
      this.position.z = this.targetPosition.z;
      this._onImpact(gameState, targetUnit);
    } else {
      const invDist = distance > 0.0001 ? (1.0 / distance) : 0;
      this.position.x += (dx * invDist) * step;
      this.position.y += (dy * invDist) * step;
      this.position.z += (dz * invDist) * step;
    }
  }
}
