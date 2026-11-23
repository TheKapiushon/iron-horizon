/**
 * Iron Horizon - Sensor, Radar & Electronic Warfare System
 * 
 * ARCHITECTURE RULES:
 * - Pure ES module logic.
 * - ZERO imports from Three.js or src/render/.
 * - 60Hz deterministic simulation.
 * - All sensor stats loaded data-driven from data/sensors.json.
 * - Radar detection ranges scale with Radar Cross-Section (RCS) via the 4th-root rule.
 */

import sensorsData from '../../data/sensors.json' assert { type: 'json' };
import { getTerrainHeight, getTerrainWeather } from './terrain.js';

export const SENSORS = sensorsData.sensors || {};

/**
 * Normalizes an angle to [-PI, +PI]
 * @param {number} angle
 * @returns {number}
 */
export function normalizeAngle(angle) {
  let a = angle % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Returns full sensors dictionary
 */
export function getAllSensorsConfig() {
  return SENSORS;
}

/**
 * Returns single sensor config by ID
 * @param {string} sensorId
 * @returns {Object|null}
 */
export function getSensorConfig(sensorId) {
  return SENSORS[sensorId] || null;
}

/**
 * Calculates effective radar detection range using the physical 4th-root radar range equation:
 * R_eff = R_max * (RCS / RCS_ref)^(1/4) * (1 - lookdownPenalty * lookdownFactor)
 * 
 * @param {Object} sensor - Sensor configuration
 * @param {number} targetRcs - Radar Cross-Section in m^2
 * @param {number} [lookdownFactor=0] - 0.0 (level/climb) to 1.0 (steep look-down into ground clutter)
 * @returns {number} Effective detection range in meters
 */
export function computeEffectiveRange(sensor, targetRcs, lookdownFactor = 0, customWeatherVis = null) {
  if (!sensor) return 60.0;
  const maxRange = sensor.range || sensor.maxRange || 200.0;
  const refRcs = sensor.refRcs || 1.0;
  const rcs = Math.max(0.0001, targetRcs !== undefined ? targetRcs : 1.0);

  // 4th-root scaling rule
  const rcsRatio = rcs / refRcs;
  const rcsScaling = Math.pow(rcsRatio, 0.25);

  // Look-down penalty into ground clutter
  const penalty = (sensor.lookdownPenalty || 0.0) * Math.max(0, Math.min(1.0, lookdownFactor));
  const clutterFactor = Math.max(0.2, 1.0 - penalty);

  let effective = maxRange * rcsScaling * clutterFactor;

  // Environmental Weather & Precipitation Attenuation (Stage: Graphics & Weather)
  const weather = getTerrainWeather();
  const vis = customWeatherVis !== null ? customWeatherVis : (weather && weather.visibilityFactor !== undefined ? weather.visibilityFactor : 1.0);
  if (vis < 0.999) {
    const isOptical = sensor.type === 'optical' || (sensor.id && sensor.id.includes('optics'));
    if (isOptical) {
      effective *= vis; // Direct line-of-sight visual degradation in fog/storm
    } else {
      effective *= (1.0 - (1.0 - vis) * 0.35); // Atmospheric RF precipitation attenuation
    }
  }

  // Minimum physical optical/IR bleedthrough threshold (12m), maximum horizon limit (2.5x maxRange)
  return Math.max(12.0, Math.min(maxRange * 2.5, effective));
}

/**
 * Fast raycast line-of-sight check against terrain elevation.
 * Returns true if terrain does NOT obstruct the straight line between posA and posB.
 * 
 * @param {{x: number, y: number, z: number}} posA
 * @param {{x: number, y: number, z: number}} posB
 * @param {number} [buffer=0.8] - Margin above ground in meters
 * @returns {boolean}
 */
export function checkTerrainOcclusion(posA, posB, buffer = 0.8) {
  const dx = posB.x - posA.x;
  const dy = posB.y - posA.y;
  const dz = posB.z - posA.z;
  const horizDist = Math.hypot(dx, dz);

  if (horizDist < 3.0) return true; // Very close range always clear

  // If both observer and target are above max terrain hill (~26m), cannot be obstructed
  if (posA.y > 26.0 && posB.y > 26.0) return true;

  const numSamples = Math.min(10, Math.max(4, Math.floor(horizDist / 18)));
  for (let i = 1; i < numSamples; i++) {
    const t = i / numSamples;
    const sx = posA.x + dx * t;
    const sz = posA.z + dz * t;
    const rayY = posA.y + dy * t;

    const groundY = getTerrainHeight(sx, sz);
    if (groundY > rayY + buffer) {
      return false; // Terrain occluded
    }
  }

  return true;
}

/**
 * Checks whether targetPos is within the sensor's directional scan cone
 * 
 * @param {{x: number, y: number, z: number}} origin
 * @param {number} heading - Azimuth angle in radians (0 is +Z)
 * @param {number} pitch - Elevation angle in radians
 * @param {{x: number, y: number, z: number}} targetPos
 * @param {number} scanConeDeg - Horizontal FOV in degrees (e.g. 120 or 360)
 * @param {number} elevationConeDeg - Vertical FOV in degrees (e.g. 60)
 * @returns {{ inCone: boolean, azDiffDeg: number, elDiffDeg: number, dist: number }}
 */
export function checkScanCone(origin, heading, pitch, targetPos, scanConeDeg = 360, elevationConeDeg = 60) {
  const dx = targetPos.x - origin.x;
  const dy = targetPos.y - origin.y;
  const dz = targetPos.z - origin.z;
  const horizDist = Math.hypot(dx, dz);
  const totalDist = Math.hypot(dx, dy, dz) || 1;

  if (scanConeDeg >= 359) {
    // Omnidirectional azimuth (SAM search or naval radar)
    const targetPitch = Math.atan2(dy, horizDist);
    const elDiffRad = Math.abs(normalizeAngle(targetPitch - pitch));
    const elDiffDeg = (elDiffRad * 180) / Math.PI;
    const inCone = elDiffDeg <= elevationConeDeg * 0.5;
    return { inCone, azDiffDeg: 0, elDiffDeg, dist: totalDist };
  }

  // Directional cone (fighter nose AESA / pulse-doppler or ground mapping)
  const targetAzimuth = Math.atan2(dx, dz);
  const azDiffRad = Math.abs(normalizeAngle(targetAzimuth - heading));
  const azDiffDeg = (azDiffRad * 180) / Math.PI;

  const targetPitch = Math.atan2(dy, horizDist);
  const elDiffRad = Math.abs(normalizeAngle(targetPitch - pitch));
  const elDiffDeg = (elDiffRad * 180) / Math.PI;

  const inCone = (azDiffDeg <= scanConeDeg * 0.5) && (elDiffDeg <= elevationConeDeg * 0.5);
  return { inCone, azDiffDeg, elDiffDeg, dist: totalDist };
}

/**
 * Updates all radar tracks and sensor detection for a unit
 * 
 * @param {import('./unit.js').Unit} unit
 * @param {number} dt
 * @param {import('./gameState.js').GameState} gameState
 */
export function updateUnitSensors(unit, dt, gameState) {
  if (!unit || unit.health <= 0 || !gameState) return;

  if (unit.sensorWarmupTime && unit.sensorWarmupTime > 0) {
    unit.radarTracks = [];
    unit.isRadarEmitting = false;
    return;
  }

  const sensor = unit.sensor || getSensorConfig(unit.sensorId) || getSensorConfig('sensor_fighter_pulse_doppler');
  if (!sensor) return;

  // Track radar on/off state (SAM radar_toggle ability or manual emission control)
  const isEmitting = (unit.radarSilentMode !== true) && (unit.radarOn !== false) && (sensor.emitsRadiation === true);
  unit.isRadarEmitting = isEmitting;

  // Initialize track lists if needed
  if (!unit.radarTracks) unit.radarTracks = [];
  if (!unit.rwrContacts) unit.rwrContacts = [];

  // 1. Radar Search & Tracking
  const tracks = [];
  if (isEmitting && gameState.getUnits) {
    const candidates = gameState.getUnits();
    const forwardHeading = (unit.domain !== 'air' && unit.turretYaw !== undefined) ? unit.turretYaw : (unit.heading || 0);
    const forwardPitch = (unit.domain !== 'air' && unit.turretPitch !== undefined) ? unit.turretPitch : (unit.pitch || 0);

    for (const target of candidates) {
      if (target.id === unit.id || target.team === unit.team || target.health <= 0) continue;

      // Domain capability check
      if (target.domain === 'air' && !sensor.canDetectAir) continue;
      if (target.domain === 'land' && !sensor.canDetectGround) continue;
      if (target.domain === 'sea' && !sensor.canDetectSea) continue;

      // Scan cone check
      const coneResult = checkScanCone(
        unit.position,
        forwardHeading,
        forwardPitch,
        target.position,
        sensor.scanCone || 120,
        sensor.elevationCone || 60
      );

      if (!coneResult.inCone) continue;

      // Lookdown factor: observer higher than target looking towards terrain
      let lookdownFactor = 0;
      if (unit.position.y > target.position.y && unit.position.y > 15.0) {
        lookdownFactor = Math.min(1.0, (unit.position.y - target.position.y) / 40.0);
      }

      // 4th-root RCS effective range calculation
      const targetRcs = target.rcs !== undefined ? target.rcs : (target.domain === 'air' ? 3.0 : 10.0);
      const effectiveRange = computeEffectiveRange(sensor, targetRcs, lookdownFactor);

      if (coneResult.dist <= effectiveRange) {
        // Line-of-sight terrain occlusion check
        const losClear = checkTerrainOcclusion(unit.position, target.position);
        if (losClear) {
          const isStealth = (targetRcs < 0.1);
          tracks.push({
            id: target.id,
            unit: target,
            distance: Math.round(coneResult.dist),
            azDiffDeg: Math.round(coneResult.azDiffDeg),
            elDiffDeg: Math.round(coneResult.elDiffDeg),
            bearingDeg: Math.round((normalizeAngle(Math.atan2(target.position.x - unit.position.x, target.position.z - unit.position.z) - unit.heading) * 180) / Math.PI),
            rcs: targetRcs,
            effectiveRange: Math.round(effectiveRange),
            isStealth,
            domain: target.domain,
            type: target.type
          });
        }
      }
    }
  }

  unit.radarTracks = tracks;

  // 2. Radar Warning Receiver (RWR) Passive Detection
  // Detects active radar emissions from hostiles even at 1.5x range (one-way transmission law)
  const rwr = [];
  let isBeingLocked = false;
  let isBeingPainted = false;

  if (gameState.getUnits && (unit.domain === 'air' || unit.domain === 'sea' || unit.baseClass === 'ship' || unit.type === 'ship')) {
    for (const emitter of gameState.getUnits()) {
      if (emitter.id === unit.id || emitter.team === unit.team || emitter.health <= 0) continue;
      if (!emitter.isRadarEmitting) continue;

      const emSensor = emitter.sensor || getSensorConfig(emitter.sensorId);
      if (!emSensor || !emSensor.emitsRadiation) continue;

      const edx = emitter.position.x - unit.position.x;
      const edy = emitter.position.y - unit.position.y;
      const edz = emitter.position.z - unit.position.z;
      const dist = Math.hypot(edx, edy, edz);

      // RWR passive intercept range = maxRange * rwrDetectMultiplier (usually 1.5x)
      const rwrMaxDist = (emSensor.maxRange || 200) * (emSensor.rwrDetectMultiplier || 1.5);

      if (dist <= rwrMaxDist) {
        const losClear = checkTerrainOcclusion(emitter.position, unit.position);
        if (losClear) {
          // Angle from aircraft nose to emitter
          const angleToEmitter = Math.atan2(edx, edz);
          const relBearingRad = normalizeAngle(angleToEmitter - (unit.heading || 0));
          const relBearingDeg = Math.round((relBearingRad * 180) / Math.PI);

          const isLockingUs = (emitter.lockedTargetId === unit.id || emitter.radarTargetId === unit.id);
          if (isLockingUs) isBeingLocked = true;
          isBeingPainted = true;

          const signalStrength = Math.max(0.1, 1.0 - (dist / rwrMaxDist));

          rwr.push({
            id: emitter.id,
            sourceType: emitter.type,
            domain: emitter.domain,
            isSam: Boolean(emitter.isSam || emitter.type.startsWith('sam')),
            bearingDeg: relBearingDeg,
            distance: Math.round(dist),
            signalStrength: +signalStrength.toFixed(2),
            isLocking: isLockingUs
          });
        }
      }
    }
  }

  unit.rwrContacts = rwr;
  unit.rwrThreatWarning = isBeingPainted;
  unit.rwrLockWarning = isBeingLocked;
}

/**
 * Updates the Radar Lock State Machine & Lock Breaking Logic
 * 
 * @param {import('./unit.js').Unit} unit
 * @param {number} dt
 * @param {import('./gameState.js').GameState} gameState
 * @param {boolean} lockCommand - True if player pressed/held radar lock key (e.g. KeyF)
 */
export function updateLockStateMachine(unit, dt, gameState, lockCommand = false) {
  if (!unit || unit.health <= 0) return;

  const sensor = unit.sensor || getSensorConfig(unit.sensorId) || getSensorConfig('sensor_fighter_pulse_doppler');
  if (!sensor || !sensor.canLock) {
    unit.lockState = 'none';
    unit.lockTimer = 0;
    unit.lockedTargetId = null;
    return;
  }

  if (unit.radarSilentMode) {
    unit.lockState = 'silent';
    unit.lockTimer = 0;
    unit.lockedTargetId = null;
    return;
  }

  const tracks = unit.radarTracks || [];
  const reqLockTime = sensor.lockTime || 1.5;
  const isFighter = (unit.baseClass === 'fighter' || unit.type === 'fighter' || (unit.domain === 'air' && sensor.lockRangeMax));
  const lockRangeMaxMeters = sensor.lockRangeMax || 1000.0;
  const lockRangeSolidMeters = sensor.lockRangeSolid || 500.0;
  const lockMaxSim = lockRangeMaxMeters / 10.0;
  const lockSolidSim = lockRangeSolidMeters / 10.0;

  // 1. Manual Lock Trigger / Target Cycle (Player pressed Lock Key)
  if (lockCommand) {
    if (unit.lockState === 'locked' && tracks.length > 1) {
      // Cycle to next available track
      const curIndex = tracks.findIndex(t => t.id === unit.lockedTargetId);
      const nextTrack = tracks[(curIndex + 1) % tracks.length];
      unit.potentialTargetId = nextTrack.id;
      unit.lockedTargetId = null;
      unit.lockState = 'locking';
      unit.lockTimer = 0;
      unit.lockProgress = 0;
    } else if (unit.lockState !== 'locking' && unit.lockState !== 'locked') {
      // Find best track (closest or lowest bearing deviation within lock range if fighter, or air threats if naval SAM)
      if (tracks.length > 0) {
        const isShip = (unit.domain === 'sea' || unit.baseClass === 'ship' || unit.type === 'ship');
        let pool = tracks;
        if (isShip) {
          const airTracks = tracks.filter(t => t.domain === 'air');
          if (airTracks.length > 0) pool = airTracks;
        } else if (isFighter) {
          const eligible = tracks.filter(t => t.distance <= lockMaxSim);
          if (eligible.length > 0) pool = eligible;
        }
        const sorted = [...pool].sort((a, b) => a.azDiffDeg - b.azDiffDeg || a.distance - b.distance);
        unit.potentialTargetId = sorted[0].id;
        unit.lockState = 'locking';
        unit.lockTimer = 0;
        unit.lockProgress = 0;
      }
    }
  } else if (isFighter && unit.lockState !== 'locking' && unit.lockState !== 'locked') {
    // Fighter radar automatic acquisition window: targets inside 1000m start acquiring
    const inWindow = tracks.filter(t => t.distance <= lockMaxSim);
    if (inWindow.length > 0) {
      inWindow.sort((a, b) => a.azDiffDeg - b.azDiffDeg || a.distance - b.distance);
      unit.potentialTargetId = inWindow[0].id;
      unit.lockState = 'locking';
      unit.lockTimer = 0;
      unit.lockProgress = 0;
    }
  }

  // 2. Acquisition Progression (State: 'locking')
  if (unit.lockState === 'locking') {
    const candidateTrack = tracks.find(t => t.id === unit.potentialTargetId);
    if (!candidateTrack) {
      // Target lost while acquiring
      unit.lockState = 'searching';
      unit.lockTimer = 0;
      unit.potentialTargetId = null;
      unit.lockProgress = 0;
    } else {
      const distSim = candidateTrack.distance;
      const distMeters = distSim * 10.0;

      if (isFighter && distMeters > lockRangeMaxMeters) {
        // Target outside lock range window
        unit.lockState = 'searching';
        unit.lockTimer = 0;
        unit.potentialTargetId = null;
        unit.lockProgress = 0;
      } else {
        unit.lockTimer = (unit.lockTimer || 0) + dt;
        let progress = 0;
        if (isFighter) {
          // Continuous progression across the 1000m -> 500m window
          const distProgress = Math.max(0.0, Math.min(1.0, (lockRangeMaxMeters - distMeters) / (lockRangeMaxMeters - lockRangeSolidMeters)));
          const timeProgress = Math.min(1.0, unit.lockTimer / reqLockTime);
          progress = Math.max(distProgress, timeProgress);
        } else {
          progress = Math.min(1.0, unit.lockTimer / reqLockTime);
        }
        unit.lockProgress = progress;

        // Solid lock by 500m or full progress
        if ((isFighter && distMeters <= lockRangeSolidMeters) || unit.lockProgress >= 1.0) {
          unit.lockState = 'locked';
          unit.lockedTargetId = candidateTrack.id;
          unit.radarTargetId = candidateTrack.id;
          unit.lockProgress = 1.0;
          unit.justLocked = true; // One-shot trigger for lock tone sfx
          if (sensor.canDesignateGround || unit.type === 'bomber' || candidateTrack.domain === 'land' || candidateTrack.domain === 'sea') {
            const targetObj = gameState.getUnitById ? gameState.getUnitById(candidateTrack.id) : null;
            if (targetObj) {
              designateGroundTarget(unit, targetObj.id, targetObj.position);
            }
          }
        }
      }
    }
  }

  // 3. Lock Maintenance & Lock Break Invariants (State: 'locked')
  if (unit.lockState === 'locked') {
    const target = gameState.getUnitById(unit.lockedTargetId);
    if (!target || target.health <= 0) {
      breakRadarLock(unit, 'target_destroyed');
      return;
    }

    const currentTrack = tracks.find(t => t.id === unit.lockedTargetId);
    const targetRcs = target.rcs !== undefined ? target.rcs : 1.0;
    const isStealth = (targetRcs < 0.1);

    // BREAK CONDITION 1: Target left scan cone / seeker gimbal
    const coneResult = checkScanCone(
      unit.position,
      (unit.domain !== 'air' && unit.turretYaw !== undefined) ? unit.turretYaw : (unit.heading || 0),
      (unit.domain !== 'air' && unit.turretPitch !== undefined) ? unit.turretPitch : (unit.pitch || 0),
      target.position,
      sensor.scanCone || 120,
      sensor.elevationCone || 60
    );

    // Allow slight tracking gimbal margin (+15%) before hard break
    const maxAllowedAngle = (sensor.scanCone || 120) * 0.5 * 1.15;
    if (coneResult.azDiffDeg > maxAllowedAngle) {
      breakRadarLock(unit, 'left_cone');
      return;
    }

    // BREAK CONDITION 2: Target distance exceeds effective range (+15% track margin)
    // Note: for fighters, lock window is 1000m to 500m; stays solid at closer ranges (< 500m) until broken by cone, chaff, terrain masking, or moving beyond 1000m
    const effectiveRange = isFighter ? lockMaxSim : computeEffectiveRange(sensor, targetRcs);
    if (coneResult.dist > effectiveRange * 1.15) {
      breakRadarLock(unit, 'out_of_range');
      return;
    }

    // BREAK CONDITION 3: Terrain masking (mountain occlusion)
    const losClear = checkTerrainOcclusion(unit.position, target.position);
    if (!losClear) {
      breakRadarLock(unit, 'terrain_masking');
      return;
    }

    // BREAK CONDITION 4: Countermeasures (Chaff / Decoys / Multispectral Smoke)
    if (gameState.getFlares) {
      const activeFlares = gameState.getFlares();
      for (const flare of activeFlares) {
        if (flare.sourceUnitId === target.id) {
          const fdx = flare.position.x - unit.position.x;
          const fdy = flare.position.y - unit.position.y;
          const fdz = flare.position.z - unit.position.z;
          const fdist = Math.hypot(fdx, fdy, fdz);
          // If chaff bundle is close to target line-of-sight
          const distToTgt = Math.hypot(flare.position.x - target.position.x, flare.position.z - target.position.z);
          if (distToTgt < 35.0) {
            // Chaff radar reflection breaks lock
            const breakChance = isStealth ? 0.95 : 0.75;
            if (Math.random() < breakChance * dt * 2.5) {
              breakRadarLock(unit, 'chaff_countermeasure');
              return;
            }
          }
        }
      }
    }

    if (gameState.isLineOfSightBlocked && (target.domain === 'land' || target.domain === 'sea')) {
      if (gameState.isLineOfSightBlocked(unit.position, target.position)) {
        breakRadarLock(unit, 'smoke_obscuration');
        return;
      }
    }

    // BREAK CONDITION 5: Doppler Beam Notching (flying perpendicular to radar beam)
    const normDx = (target.position.x - unit.position.x) / coneResult.dist;
    const normDz = (target.position.z - unit.position.z) / coneResult.dist;
    const tHeading = target.heading || 0;
    const tFwdX = Math.sin(tHeading);
    const tFwdZ = Math.cos(tHeading);
    const aspectDot = Math.abs(normDx * tFwdX + normDz * tFwdZ);

    // If target is flying perpendicular to radar line of sight with good speed
    if (aspectDot < 0.22 && Math.abs(target.speed || 0) > 10.0 && unit.position.y > target.position.y) {
      unit.notchTimer = (unit.notchTimer || 0) + dt;
      const notchLimit = isStealth ? 0.3 : 0.7; // Stealth notches twice as fast
      if (unit.notchTimer >= notchLimit) {
        breakRadarLock(unit, 'beam_notch');
        return;
      }
    } else {
      unit.notchTimer = Math.max(0, (unit.notchTimer || 0) - dt * 2.0);
    }
  }

  // Fallback idle/searching state
  if (unit.lockState !== 'locked' && unit.lockState !== 'locking') {
    unit.lockState = tracks.length > 0 ? 'searching' : 'idle';
  }
}

/**
 * Safely breaks radar lock and resets lock tracking
 * 
 * @param {import('./unit.js').Unit} unit
 * @param {string} reason
 */
export function breakRadarLock(unit, reason = 'unknown') {
  unit.lockState = 'searching';
  unit.lockTimer = 0;
  unit.lockProgress = 0;
  unit.lockedTargetId = null;
  unit.potentialTargetId = null;
  unit.radarTargetId = null;
  unit.lockBreakReason = reason;
  if (unit.designatedGroundTargetId) {
    unit.designatedGroundTargetId = null;
    unit.designatedGroundPos = null;
  }
}

/**
 * Designated ground target function for bombers
 * 
 * @param {import('./unit.js').Unit} bomber
 * @param {string|null} targetUnitId
 * @param {{x: number, y: number, z: number}|null} [groundCoordinate=null]
 */
export function designateGroundTarget(bomber, targetUnitId, groundCoordinate = null) {
  if (!bomber) return;
  bomber.designatedGroundTargetId = targetUnitId;
  bomber.designatedGroundPos = groundCoordinate ? { ...groundCoordinate } : null;
}

/**
 * Public Track & Sensor Query API for HUD, AI, and targeting systems
 */

/**
 * Returns list of radar contacts currently tracked by unit
 * @param {import('./unit.js').Unit} unit
 * @returns {Array<Object>}
 */
export function getUnitRadarTracks(unit) {
  return unit?.radarTracks || [];
}

/**
 * Returns list of RWR emitters detecting or painting unit
 * @param {import('./unit.js').Unit} unit
 * @returns {Array<Object>}
 */
export function getUnitRwrContacts(unit) {
  return unit?.rwrContacts || [];
}

/**
 * Returns current lock telemetry for unit
 * @param {import('./unit.js').Unit} unit
 * @returns {{ state: string, progress: number, targetId: string|null, reason: string|null }}
 */
export function getUnitRadarLockInfo(unit) {
  return {
    state: unit?.lockState || 'idle',
    progress: unit?.lockProgress || 0,
    targetId: unit?.lockedTargetId || unit?.potentialTargetId || null,
    reason: unit?.lockBreakReason || null
  };
}

