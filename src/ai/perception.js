/**
 * Iron Horizon - AI Perception System (Stage 4+)
 * Simulates limited vision, radar detection, terrain occlusion,
 * memory of last-seen positions, and search confidence.
 * ARCHITECTURE RULE: Pure logic only. NEVER import Three.js or src/render here.
 */

import { getTerrainHeight } from '../core/terrain.js';
import { computeEffectiveRange, checkScanCone } from '../core/sensorSystem.js';

export class PerceptionManager {
  constructor(config = {}) {
    this.visionRanges = config.visionRange || { air: 800, land: 400, sea: 600 };
    this.radarRanges = config.radarRange || { air: 3200, land: 1800, sea: 3500, sam: 4200 };
    this.occlusionBuffer = config.terrainOcclusionHeightBuffer || 1.2;
    this.lostTargetSearchRadius = config.lostTargetSearchRadius || 35;

    // Knowledge map: targetId -> targetMemory
    this.knowledge = new Map();
  }

  /**
   * Reset knowledge base for a new match
   */
  reset() {
    this.knowledge.clear();
  }

  /**
   * Main perception tick
   * @param {number} matchTime
   * @param {Array} friendlyUnits (AI team)
   * @param {Array} candidateTargets (Player team)
   * @param {number} memoryDuration
   * @param {number} visionMultiplier
   */
  update(matchTime, friendlyUnits, candidateTargets, memoryDuration = 18.0, visionMultiplier = 1.0) {
    // 30-Second Opening Deployment Grace Period: Sensors and perception remain cold
    if (matchTime < 30.0) {
      return;
    }
    const aliveFriendlies = friendlyUnits.filter(u => u.health > 0);
    const aliveTargets = candidateTargets.filter(u => u.health > 0);

    for (const target of aliveTargets) {
      let isVisible = false;
      let detectedBy = null;
      let detectionMode = 'none'; // 'visual' | 'radar'

      for (const friendly of aliveFriendlies) {
        const dist = Math.hypot(
          target.position.x - friendly.position.x,
          target.position.z - friendly.position.z
        );

        // 1. Radar check (Active RF emissions, 4th-root RCS scaling, scan cone & terrain LOS)
        if (friendly.isRadarEmitting !== false && !friendly.radarSilentMode && (!friendly.sensorWarmupTime || friendly.sensorWarmupTime <= 0)) {
          const sensor = friendly.sensor || {
            maxRange: (friendly.isSam ? this.radarRanges.sam : (this.radarRanges[friendly.domain] || 90)),
            refRcs: 1.0,
            scanCone: (friendly.isSam || friendly.domain === 'sea') ? 360 : 120,
            elevationCone: 60
          };
          const targetRcs = target.rcs !== undefined ? target.rcs : (target.domain === 'air' ? 3.0 : 10.0);
          const radarRange = computeEffectiveRange(sensor, targetRcs) * visionMultiplier;

          if (dist <= radarRange) {
            const forwardHeading = (friendly.turretYaw !== undefined) ? friendly.turretYaw : (friendly.heading || 0);
            const forwardPitch = (friendly.turretPitch !== undefined) ? friendly.turretPitch : (friendly.pitch || 0);
            const coneResult = checkScanCone(friendly.position, forwardHeading, forwardPitch, target.position, sensor.scanCone || 120, sensor.elevationCone || 60);

            if (coneResult.inCone) {
              const losClear = this.checkLineOfSight(friendly.position, target.position);
              if (losClear) {
                isVisible = true;
                detectedBy = friendly.id;
                detectionMode = 'radar';
                break;
              }
            }
          }
        }

        // 2. RWR Passive detection of active radar emitters (e.g. SAM active radar reveals SAM to air)
        if (friendly.domain === 'air' && target.isRadarEmitting) {
          const tSensor = target.sensor || { maxRange: 160, rwrDetectMultiplier: 1.5 };
          const rwrDist = (tSensor.maxRange || 160) * (tSensor.rwrDetectMultiplier || 1.5);
          if (dist <= rwrDist) {
            const losClear = this.checkLineOfSight(friendly.position, target.position);
            if (losClear) {
              isVisible = true;
              detectedBy = friendly.id;
              detectionMode = 'rwr';
              break;
            }
          }
        }

        // 3. Visual check with 3D distance and terrain line-of-sight
        const dist3D = Math.hypot(
          target.position.x - friendly.position.x,
          target.position.y - friendly.position.y,
          target.position.z - friendly.position.z
        );
        const visionRange = (this.visionRanges[friendly.domain] || 60) * visionMultiplier;
        if (dist3D <= visionRange) {
          const losClear = this.checkLineOfSight(friendly.position, target.position);
          if (losClear) {
            isVisible = true;
            detectedBy = friendly.id;
            detectionMode = 'visual';
            break;
          }
        }
      }

      let mem = this.knowledge.get(target.id);
      if (isVisible) {
        if (!mem) {
          mem = {
            id: target.id,
            type: target.type,
            domain: target.domain,
            lastSeenPos: { x: target.position.x, y: target.position.y, z: target.position.z },
            lastSeenTime: matchTime,
            isVisible: true,
            confidence: 1.0,
            detectionMode,
            detectedBy
          };
          this.knowledge.set(target.id, mem);
        } else {
          mem.lastSeenPos.x = target.position.x;
          mem.lastSeenPos.y = target.position.y;
          mem.lastSeenPos.z = target.position.z;
          mem.lastSeenTime = matchTime;
          mem.isVisible = true;
          mem.confidence = 1.0;
          mem.detectionMode = detectionMode;
          mem.detectedBy = detectedBy;
        }
      } else if (mem) {
        // Target lost from direct sight: decay confidence
        mem.isVisible = false;
        const timeSinceSeen = matchTime - mem.lastSeenTime;
        mem.confidence = Math.max(0, 1.0 - (timeSinceSeen / memoryDuration));
      }
    }

    // Prune dead or completely forgotten entries (confidence = 0 for > 5s)
    const activeTargetIds = new Set(aliveTargets.map(t => t.id));
    for (const [id, mem] of this.knowledge.entries()) {
      if (!activeTargetIds.has(id)) {
        this.knowledge.delete(id);
      } else if (!mem.isVisible && mem.confidence <= 0 && (matchTime - mem.lastSeenTime) > memoryDuration + 5.0) {
        this.knowledge.delete(id);
      }
    }
  }

  /**
   * Fast Raycast Terrain Occlusion Check
   * Returns true if terrain does NOT obstruct the line of sight between p1 and p2.
   */
  checkLineOfSight(p1, p2) {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dz = p2.z - p1.z;
    const horizDist = Math.hypot(dx, dz);

    if (horizDist < 4.0) return true; // Close proximity is always visible

    // If both points are high in the air, terrain cannot block
    if (p1.y > 22.0 && p2.y > 22.0) return true;

    // Sample 5 points along the ray
    const numSamples = Math.min(8, Math.max(4, Math.floor(horizDist / 15)));
    for (let i = 1; i < numSamples; i++) {
      const t = i / numSamples;
      const sampleX = p1.x + dx * t;
      const sampleZ = p1.z + dz * t;
      const rayY = p1.y + dy * t;

      const groundY = getTerrainHeight(sampleX, sampleZ);
      if (groundY > rayY + this.occlusionBuffer) {
        return false; // Obstructed by ridge or hill
      }
    }

    return true;
  }

  /**
   * Get all targets currently visible to the AI team
   */
  getVisibleTargets(allCandidateUnits) {
    const visibleIds = new Set();
    for (const [id, mem] of this.knowledge.entries()) {
      if (mem.isVisible && mem.confidence > 0.4) {
        visibleIds.add(id);
      }
    }
    return allCandidateUnits.filter(u => visibleIds.has(u.id) && u.health > 0);
  }

  /**
   * Get all known targets (both visible and recently remembered)
   */
  getKnownTargets(allCandidateUnits) {
    const knownMap = new Map();
    for (const [id, mem] of this.knowledge.entries()) {
      if (mem.confidence > 0.05) {
        const realUnit = allCandidateUnits.find(u => u.id === id);
        if (realUnit && realUnit.health > 0) {
          knownMap.set(id, {
            unit: realUnit,
            memory: mem
          });
        }
      }
    }
    return knownMap;
  }

  /**
   * Get target knowledge record
   */
  getKnowledge(targetId) {
    return this.knowledge.get(targetId) || null;
  }
}
