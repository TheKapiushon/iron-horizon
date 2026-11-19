/**
 * Iron Horizon - Tactical Execution Engine (Stage 4+)
 * Concrete physical steering and weapon orchestration for utility decisions:
 * - Direct Attack & Focus Fire
 * - Coordinated Pincer Flank
 * - Feints & Baiting
 * - Tactical Retreats & Smoke Screens
 * - Escort & Shielding
 * - Reverse-Slope Terrain Ambush
 * - Hit-and-Run Energy Maneuvers for Aircraft
 * - Last-Known Position Searching & Reconnaissance
 * - SAM, Flare, Bomb, and Ordnance Management
 *
 * ARCHITECTURE RULE: Pure simulation logic only. NEVER import Three.js or src/render here.
 */

import { getTerrainHeight, getTerrainAt, getActiveTerrainMap } from '../core/terrain.js';
import { navGrid } from './navGrid.js';

export class TacticalExecutor {
  constructor(homeBase = { x: -30, z: 15 }) {
    this.homeBase = homeBase;
  }

  /**
   * Helper that checks A* Navigation Grid pathfinding before steering
   */
  _orderMove(unit, targetX, targetZ) {
    if (!unit) return;
    if (unit.domain === 'air') {
      unit.moveTo(targetX, targetZ);
      return;
    }
    const path = navGrid.findPath(unit.domain, unit.position.x, unit.position.z, targetX, targetZ);
    if (path && path.length > 0) {
      unit.setPath(path);
    } else {
      unit.moveTo(targetX, targetZ);
    }
  }

  /**
   * Main tactical router for an individual AI unit
   */
  execute(actionType, unit, index, target, friendlyUnits, perception, gameState, difficulty, dt, matchTime) {
    if (!unit || unit.health <= 0) return;

    // Tactical weapon countermeasures, abilities and reload
    this._handleDefensiveCountermeasures(unit, gameState, matchTime);
    this._handleTacticalAbilities(unit, target, gameState, matchTime);
    this._handleTacticalReload(unit);

    switch (actionType) {
      case 'OPENING_PHASE':
        this._executeOpeningPhase(unit, gameState?.activeAiDoctrine || 'aggressive', perception, gameState, dt, matchTime);
        break;

      case 'ATTACK_DIRECT':
        this._executeAttackDirect(unit, target, gameState, difficulty, dt);
        break;

      case 'FOCUS_FIRE':
        this._executeFocusFire(unit, target, friendlyUnits, gameState, difficulty, dt);
        break;

      case 'PINCER_FLANK':
        this._executePincerFlank(unit, index, target, gameState, difficulty, dt);
        break;

      case 'FEINT_AND_BAIT':
        this._executeFeintAndBait(unit, target, friendlyUnits, gameState, difficulty, dt, matchTime);
        break;

      case 'RETREAT_TACTICAL':
        this._executeRetreat(unit, target, gameState, difficulty, dt);
        break;

      case 'ESCORT_ALLY':
        this._executeEscort(unit, friendlyUnits, target, gameState, difficulty, dt);
        break;

      case 'TERRAIN_AMBUSH':
        this._executeTerrainAmbush(unit, target, gameState, difficulty, dt);
        break;

      case 'HIT_AND_RUN':
        this._executeHitAndRun(unit, target, gameState, difficulty, dt, matchTime);
        break;

      case 'SEARCH_PATROL':
        this._executeSearchPatrol(unit, perception, gameState, dt, matchTime);
        break;

      default:
        this._executeAttackDirect(unit, target, gameState, difficulty, dt);
        break;
    }
  }

  /**
   * 1. Direct Attack: Advance into optimal weapon envelope and engage
   */
  _executeAttackDirect(unit, target, gameState, difficulty, dt) {
    unit.aiState = 'attacking';
    // SAM units only engage aircraft: redirect to active enemy air threats
    if (unit.isSam && (!target || target.domain !== 'air') && gameState && gameState.getUnits) {
      const airTarget = gameState.getUnits().find(u => u.team !== unit.team && u.health > 0 && u.domain === 'air');
      if (airTarget) target = airTarget;
    }
    if (!target) return;

    const dist = Math.hypot(target.position.x - unit.position.x, target.position.z - unit.position.z);
    this._selectOptimalWeapon(unit, target, dist);

    if (unit.isSam) {
      // SAM air defense standoff positioning: stay outside blind zone, inside engagement envelope
      const minSafe = (unit.minEngagementRange || 25) + 10;
      const maxRange = (unit.radarDetectionRange || 110) * 0.75;
      if (dist < minSafe) {
        // Back away from overhead blind zone
        const awayX = unit.position.x - (target.position.x - unit.position.x);
        const awayZ = unit.position.z - (target.position.z - unit.position.z);
        this._orderMove(unit, awayX, awayZ);
      } else if (dist > maxRange) {
        this._orderMove(unit, target.position.x, target.position.z);
      } else {
        unit.targetPosition = null;
      }
      return;
    }

    const attackRange = unit.attackRange || 45;
    const optimalRange = attackRange * 0.72;

    if (dist > optimalRange) {
      this._orderMove(unit, target.position.x, target.position.z);
    } else if (unit.domain !== 'air') {
      // Surface units execute tactical standoff / flanking maneuver in firing envelope
      const angle = Math.atan2(unit.position.x - target.position.x, unit.position.z - target.position.z);
      const strafeSign = (unit.id && unit.id.charCodeAt(unit.id.length - 1) % 2 === 0) ? 1 : -1;
      const strafeAngle = angle + strafeSign * 0.75;
      const desiredRange = optimalRange * 0.85;
      const maneuverX = target.position.x + Math.sin(strafeAngle) * desiredRange;
      const maneuverZ = target.position.z + Math.cos(strafeAngle) * desiredRange;
      if (unit.canTraverse(maneuverX, maneuverZ)) {
        this._orderMove(unit, maneuverX, maneuverZ);
      } else {
        this._orderMove(unit, target.position.x, target.position.z);
      }
    } else {
      // Fighters continue fly-through
      unit.moveTo(target.position.x, target.position.z);
    }

    // Aim imperfected by difficulty
    this._applyAimImperfection(unit, difficulty);
  }

  /**
   * 2. Focus Fire: Coordinate weapons on primary squad target
   */
  _executeFocusFire(unit, target, friendlyUnits, gameState, difficulty, dt) {
    unit.aiState = 'focus_firing';
    if (!target) return;

    const dist = Math.hypot(target.position.x - unit.position.x, target.position.z - unit.position.z);
    this._selectOptimalWeapon(unit, target, dist);

    // Coordinate firing range
    const desiredDist = (unit.attackRange || 45) * 0.65;
    if (dist > desiredDist) {
      this._orderMove(unit, target.position.x, target.position.z);
    } else if (unit.domain !== 'air') {
      const angle = Math.atan2(unit.position.x - target.position.x, unit.position.z - target.position.z);
      const strafeSign = (unit.id && unit.id.charCodeAt(unit.id.length - 1) % 2 === 0) ? 1 : -1;
      const strafeAngle = angle + strafeSign * 0.65;
      const maneuverX = target.position.x + Math.sin(strafeAngle) * desiredDist;
      const maneuverZ = target.position.z + Math.cos(strafeAngle) * desiredDist;
      if (unit.canTraverse(maneuverX, maneuverZ)) {
        this._orderMove(unit, maneuverX, maneuverZ);
      } else {
        this._orderMove(unit, target.position.x, target.position.z);
      }
    } else {
      unit.moveTo(target.position.x, target.position.z);
    }

    this._applyAimImperfection(unit, difficulty);
  }

  /**
   * 3. Coordinated Pincer Flank: Navigate along angled outer wings
   */
  _executePincerFlank(unit, index, target, gameState, difficulty, dt) {
    unit.aiState = 'flanking';
    if (!target) return;

    const dist = Math.hypot(target.position.x - unit.position.x, target.position.z - unit.position.z);
    this._selectOptimalWeapon(unit, target, dist);

    // Alternating left/right wing angle (+55 deg / -55 deg)
    const flankSign = (index % 2 === 0) ? 1 : -1;
    const flankAngleRad = flankSign * (55 * Math.PI / 180);
    const directAngle = Math.atan2(target.position.x - unit.position.x, target.position.z - unit.position.z);
    const approachAngle = directAngle + flankAngleRad;

    const offsetDist = Math.min(35, dist * 0.65);
    const flankX = target.position.x - Math.sin(approachAngle) * offsetDist;
    const flankZ = target.position.z - Math.cos(approachAngle) * offsetDist;

    if (unit.canTraverse(flankX, flankZ)) {
      this._orderMove(unit, flankX, flankZ);
    } else {
      this._orderMove(unit, target.position.x, target.position.z);
    }

    this._applyAimImperfection(unit, difficulty);
  }

  /**
   * 4. Feints & Baiting: Probe forward to draw attention, then withdraw toward friendly killzone
   */
  _executeFeintAndBait(unit, target, friendlyUnits, gameState, difficulty, dt, matchTime) {
    unit.aiState = 'baiting';
    if (!target) return;

    const dist = Math.hypot(target.position.x - unit.position.x, target.position.z - unit.position.z);
    this._selectOptimalWeapon(unit, target, dist);

    // If target is far, advance to provoke attention
    if (dist > 45) {
      this._orderMove(unit, target.position.x, target.position.z);
    } else {
      // Within danger zone: peel back toward friendly base or heavy units
      const peelTarget = this.homeBase;
      const dx = peelTarget.x - unit.position.x;
      const dz = peelTarget.z - unit.position.z;
      const len = Math.hypot(dx, dz) || 1;
      const withdrawX = unit.position.x + (dx / len) * 25;
      const withdrawZ = unit.position.z + (dz / len) * 25;

      if (unit.canTraverse(withdrawX, withdrawZ)) {
        this._orderMove(unit, withdrawX, withdrawZ);
      } else {
        this._orderMove(unit, this.homeBase.x, this.homeBase.z);
      }
    }

    this._applyAimImperfection(unit, difficulty);
  }

  /**
   * 5. Tactical Retreat: Fallback to home perimeter and deploy smoke if available
   */
  _executeRetreat(unit, nearestThreat, gameState, difficulty, dt) {
    unit.aiState = 'retreating';

    // Deploy smoke grenade if tank
    if (unit.type === 'tank' && unit.weapons) {
      const smokeIdx = unit.weapons.findIndex(w => w.id === 'tank_cannon_75mm_smoke' && w.currentAmmo > 0);
      if (smokeIdx !== -1) {
        unit.selectWeapon(smokeIdx);
      }
    }

    let retreatX = this.homeBase.x;
    let retreatZ = this.homeBase.z;

    if (nearestThreat) {
      const dx = unit.position.x - nearestThreat.position.x;
      const dz = unit.position.z - nearestThreat.position.z;
      const len = Math.hypot(dx, dz) || 1;
      retreatX = unit.position.x + (dx / len) * 40;
      retreatZ = unit.position.z + (dz / len) * 40;
    }

    if (unit.canTraverse(retreatX, retreatZ)) {
      this._orderMove(unit, retreatX, retreatZ);
    } else {
      this._orderMove(unit, this.homeBase.x, this.homeBase.z);
    }
  }

  /**
   * 6. Escort & Shielding: Form defensive barrier in front of vulnerable/damaged ally
   */
  _executeEscort(unit, friendlyUnits, nearestThreat, gameState, difficulty, dt) {
    unit.aiState = 'escorting';

    // Find VIP or wounded ally
    const vip = friendlyUnits.find(u => u.id !== unit.id && u.health > 0 && (u.isSam || (u.health / u.maxHp) < 0.45));
    if (!vip) {
      this._executeAttackDirect(unit, nearestThreat, gameState, difficulty, dt);
      return;
    }

    let guardX = vip.position.x;
    let guardZ = vip.position.z;

    if (nearestThreat) {
      // Interpose between VIP and incoming threat
      const dx = nearestThreat.position.x - vip.position.x;
      const dz = nearestThreat.position.z - vip.position.z;
      const len = Math.hypot(dx, dz) || 1;
      guardX = vip.position.x + (dx / len) * 16;
      guardZ = vip.position.z + (dz / len) * 16;
    }

    if (unit.canTraverse(guardX, guardZ)) {
      this._orderMove(unit, guardX, guardZ);
    } else {
      this._orderMove(unit, vip.position.x, vip.position.z);
    }

    if (nearestThreat) {
      const dist = Math.hypot(nearestThreat.position.x - unit.position.x, nearestThreat.position.z - unit.position.z);
      this._selectOptimalWeapon(unit, nearestThreat, dist);
    }
  }

  /**
   * 7. Terrain Ambush: Hold position in reverse slope until enemy crosses crest
   */
  _executeTerrainAmbush(unit, target, gameState, difficulty, dt) {
    unit.aiState = 'ambushing';
    if (!target) return;

    const dist = Math.hypot(target.position.x - unit.position.x, target.position.z - unit.position.z);

    // If target enters lethal ambush zone (< 32m), spring attack!
    if (dist < 32) {
      this._executeAttackDirect(unit, target, gameState, difficulty, dt);
      return;
    }

    // Otherwise maintain low profile behind terrain
    unit.targetPosition = null; // Hold concealed station
    this._selectOptimalWeapon(unit, target, dist);
  }

  /**
   * 8. Hit-and-Run Energy Tactics: Dive attack run -> bomb/rocket release -> high-speed climb away
   */
  _executeHitAndRun(unit, target, gameState, difficulty, dt, matchTime) {
    unit.aiState = 'hit_and_run';
    if (!target) return;

    if (!unit._hitRunPhase) unit._hitRunPhase = 'INGRESS';
    if (!unit._hitRunTimer) unit._hitRunTimer = 0;

    const dist = Math.hypot(target.position.x - unit.position.x, target.position.z - unit.position.z);

    if (unit._hitRunPhase === 'INGRESS') {
      // Approach target at cruising/max speed
      unit.moveTo(target.position.x, target.position.z);
      this._selectOptimalWeapon(unit, target, dist);

      if (dist < 30) {
        // Attack point reached: deliver ordnance and initiate break-away
        unit._hitRunPhase = 'EGRESS';
        unit._hitRunTimer = matchTime;

        // Try dropping bomb or heavy rocket
        if (unit.weapons) {
          const bombIdx = unit.weapons.findIndex(w => (w.id === 'bomb_500lb' || w.id === 'rocket_pod_unguided') && w.currentAmmo > 0);
          if (bombIdx !== -1) {
            unit.selectWeapon(bombIdx);
          }
        }
      }
    } else if (unit._hitRunPhase === 'EGRESS') {
      // High-speed climb/extension away from target
      const dx = unit.position.x - target.position.x;
      const dz = unit.position.z - target.position.z;
      const len = Math.hypot(dx, dz) || 1;
      const extendX = unit.position.x + (dx / len) * 60;
      const extendZ = unit.position.z + (dz / len) * 60;

      unit.moveTo(extendX, extendZ);

      // After 3.5s or distance > 65, reset to INGRESS for another attack run
      if (matchTime - unit._hitRunTimer > 3.5 || dist > 65) {
        unit._hitRunPhase = 'INGRESS';
      }
    }
  }

  /**
   * 9. Search & Reconnaissance: Patrol toward last-known target position or map patrol route
   */
  _executeSearchPatrol(unit, perception, gameState, dt, matchTime) {
    unit.aiState = 'searching';

    // Check if perception has any remembered last-known positions
    let searchTargetPos = null;
    let highestConfidence = -1;

    if (perception && perception.knowledge) {
      for (const [id, mem] of perception.knowledge.entries()) {
        if (!mem.isVisible && mem.confidence > highestConfidence) {
          highestConfidence = mem.confidence;
          searchTargetPos = mem.lastSeenPos;
        }
      }
    }

    if (searchTargetPos && highestConfidence > 0) {
      this._orderMove(unit, searchTargetPos.x, searchTargetPos.z);
      return;
    }

    // Map-aware domain patrol routes & combat air/sea patrol
    const activeMap = getActiveTerrainMap() || {};
    const routes = activeMap.aiNav?.navNodes || activeMap.aiNavRoutes || [];

    if (unit.domain === 'sea') {
      unit.aiState = 'patrolling';
      const navalNodes = routes.filter(n => n.type === 'naval_transit');
      if (navalNodes.length > 0) {
        if (unit._patrolNodeIdx === undefined) {
          const charCode = (unit.id && unit.id.length > 0) ? unit.id.charCodeAt(unit.id.length - 1) : 0;
          unit._patrolNodeIdx = Math.abs(charCode) % navalNodes.length;
        }
        let targetNode = navalNodes[unit._patrolNodeIdx % navalNodes.length];
        const dist = Math.hypot(targetNode.x - unit.position.x, targetNode.z - unit.position.z);
        if (dist < 55) {
          unit._patrolNodeIdx = (unit._patrolNodeIdx + 1) % navalNodes.length;
          targetNode = navalNodes[unit._patrolNodeIdx % navalNodes.length];
        }
        this._orderMove(unit, targetNode.x, targetNode.z);
      } else {
        // Find navigable water in heading direction or perpendicular
        const fwdX = unit.position.x + Math.sin(unit.heading) * 80;
        const fwdZ = unit.position.z + Math.cos(unit.heading) * 80;
        if (unit.canTraverse(fwdX, fwdZ)) {
          this._orderMove(unit, fwdX, fwdZ);
        } else {
          const turnX = unit.position.x - Math.cos(unit.heading) * 60;
          const turnZ = unit.position.z + Math.sin(unit.heading) * 60;
          if (unit.canTraverse(turnX, turnZ)) {
            this._orderMove(unit, turnX, turnZ);
          }
        }
      }
      return;
    }

    if (unit.domain === 'air') {
      unit.aiState = 'patrolling';
      // Fly forward at cruise speed, heading toward opposing team's airspace
      const targetBase = unit.team === 'player'
        ? (activeMap.bases?.enemy?.airfield?.position || { x: 300, z: -300 })
        : (activeMap.bases?.player?.airfield?.position || { x: -300, z: 300 });
      unit.moveTo(targetBase.x, targetBase.z);
      unit.speed = Math.max(unit.minSpeed, unit.speed);
      return;
    }

    if (unit.domain === 'land') {
      if (unit.isSam) {
        // SAM scans the sky with rotating PPI radar sweep
        unit.radarSweeping = true;
        unit.radarSweepAngle = (unit.radarSweepAngle || 0) + (dt || 0.016) * 2.5;
        unit.aiState = 'scanning';
        return;
      }

      unit.aiState = 'patrolling';
      const landNodes = routes.filter(n => n.type === 'patrol' || n.type === 'rally' || n.type === 'chokepoint');
      if (landNodes.length > 0) {
        if (unit._patrolNodeIdx === undefined) {
          const charCode = (unit.id && unit.id.length > 0) ? unit.id.charCodeAt(unit.id.length - 1) : 0;
          unit._patrolNodeIdx = Math.abs(charCode) % landNodes.length;
        }
        let targetNode = landNodes[unit._patrolNodeIdx % landNodes.length];
        const dist = Math.hypot(targetNode.x - unit.position.x, targetNode.z - unit.position.z);
        if (dist < 35) {
          unit._patrolNodeIdx = (unit._patrolNodeIdx + 1) % landNodes.length;
          targetNode = landNodes[unit._patrolNodeIdx % landNodes.length];
        }
        this._orderMove(unit, targetNode.x, targetNode.z);
      } else {
        const targetBase = unit.team === 'player'
          ? (activeMap.bases?.enemy?.ground_base?.position || { x: 100, z: -100 })
          : (activeMap.bases?.player?.ground_base?.position || { x: -100, z: 100 });
        this._orderMove(unit, targetBase.x, targetBase.z);
      }
    }
  }

  /**
   * Opening Phase Deployment & Advance according to doctrine (Requirement 2)
   * Units first move, scout, or take up positions according to doctrine before any contact.
   */
  _executeOpeningPhase(unit, doctrine, perception, gameState, dt, matchTime) {
    const activeMap = getActiveTerrainMap() || {};
    const routes = activeMap.aiNav?.navNodes || [];

    // 1. Air Units: CAP or reconnaissance search
    if (unit.domain === 'air') {
      const isDefensive = (doctrine === 'defensive' || doctrine === 'turtle' || doctrine === 'sam_umbrella');
      const enemyBasePos = unit.team === 'player'
        ? (activeMap.bases?.enemy?.airfield?.position || { x: 300, z: -300 })
        : (activeMap.bases?.player?.airfield?.position || { x: -300, z: 300 });

      if (isDefensive) {
        unit.aiState = 'defensive_cap';
        const homeBase = unit.team === 'enemy' ? activeMap.bases?.enemy?.airfield?.position : activeMap.bases?.player?.airfield?.position;
        const basePos = homeBase || { x: unit.position.x, z: unit.position.z };
        const capAngle = (matchTime * 0.45) + (unit.slotId || 1);
        const capX = basePos.x + Math.cos(capAngle) * 65.0;
        const capZ = basePos.z + Math.sin(capAngle) * 65.0;
        unit.moveTo(capX, capZ);
      } else {
        unit.aiState = 'recon_patrol';
        const midX = (unit.position.x + enemyBasePos.x) * 0.45;
        const midZ = (unit.position.z + enemyBasePos.z) * 0.45;
        unit.moveTo(midX, midZ);
      }
      unit.speed = Math.max(unit.minSpeed || 20, unit.speed || 28);
      return;
    }

    // 2. SAM Units: Deploy SAM umbrella on high ground near base
    if (unit.isSam) {
      unit.aiState = 'sam_umbrella';
      unit.radarSweeping = true;
      unit.radarSweepAngle = (unit.radarSweepAngle || 0) + (dt || 0.016) * 2.8;
      unit.targetPosition = null;
      unit.speed = 0;
      return;
    }

    // 3. Ground / Tanks: Move along routes or set up defensive lines
    if (unit.domain === 'land') {
      const isDefensive = (doctrine === 'defensive' || doctrine === 'turtle' || doctrine === 'sam_umbrella');

      if (isDefensive) {
        unit.aiState = 'defensive_line';
        const rallyNodes = routes.filter(n => n.type === 'rally' || n.type === 'chokepoint');
        if (rallyNodes.length > 0) {
          const homeBase = unit.team === 'enemy' ? activeMap.bases?.enemy?.ground_base?.position : activeMap.bases?.player?.ground_base?.position;
          let bestNode = rallyNodes[0];
          let bestDist = Infinity;
          for (const node of rallyNodes) {
            const d = homeBase ? Math.hypot(node.x - homeBase.x, node.z - homeBase.z) : 0;
            if (d < bestDist) {
              bestDist = d;
              bestNode = node;
            }
          }
          this._orderMove(unit, bestNode.x, bestNode.z);
        } else {
          const fwd = unit.heading || 0;
          this._orderMove(unit, unit.position.x + Math.sin(fwd) * 25, unit.position.z + Math.cos(fwd) * 25);
        }
      } else {
        unit.aiState = 'advancing_routes';
        const patrolNodes = routes.filter(n => n.type === 'patrol' || n.type === 'chokepoint');
        if (patrolNodes.length > 0) {
          if (unit._patrolNodeIdx === undefined) {
            const code = unit.id ? unit.id.charCodeAt(unit.id.length - 1) : 0;
            unit._patrolNodeIdx = Math.abs(code) % patrolNodes.length;
          }
          const targetNode = patrolNodes[unit._patrolNodeIdx % patrolNodes.length];
          this._orderMove(unit, targetNode.x, targetNode.z);
        } else {
          const enemyBase = unit.team === 'enemy' ? activeMap.bases?.player?.ground_base?.position : activeMap.bases?.enemy?.ground_base?.position;
          if (enemyBase) {
            this._orderMove(unit, (unit.position.x + enemyBase.x) * 0.5, (unit.position.z + enemyBase.z) * 0.5);
          }
        }
      }
      return;
    }

    // 4. Naval Units: Advance along sea lanes or hold defensive approaches
    if (unit.domain === 'sea') {
      unit.aiState = 'naval_transit';
      const navalNodes = routes.filter(n => n.type === 'naval_transit');
      if (navalNodes.length > 0) {
        if (unit._patrolNodeIdx === undefined) {
          const code = unit.id ? unit.id.charCodeAt(unit.id.length - 1) : 0;
          unit._patrolNodeIdx = Math.abs(code) % navalNodes.length;
        }
        const targetNode = navalNodes[unit._patrolNodeIdx % navalNodes.length];
        this._orderMove(unit, targetNode.x, targetNode.z);
      } else {
        const forwardX = unit.position.x + Math.sin(unit.heading) * 60;
        const forwardZ = unit.position.z + Math.cos(unit.heading) * 60;
        if (unit.canTraverse(forwardX, forwardZ)) {
          this._orderMove(unit, forwardX, forwardZ);
        }
      }
    }
  }

  /**
   * Optimal weapon selector based on domain, armor, distance, and munitions
   */
  _selectOptimalWeapon(unit, target, dist) {
    if (!unit.weapons || unit.weapons.length === 0 || !target) return;

    if (unit.isSam) {
      const samIdx = unit.weapons.findIndex(w => w.guidance === 'radar' && w.currentAmmo > 0);
      if (samIdx !== -1) { unit.selectWeapon(samIdx); return; }
    }

    if (unit.type === 'fighter') {
      if (target.domain === 'air') {
        if (dist > 40) {
          const rdrIdx = unit.weapons.findIndex(w => w.id === 'aam_med_radar' && w.currentAmmo > 0);
          if (rdrIdx !== -1) { unit.selectWeapon(rdrIdx); return; }
        }
        if (dist <= 40) {
          const heatIdx = unit.weapons.findIndex(w => w.id === 'aam_short_heat' && w.currentAmmo > 0);
          if (heatIdx !== -1) { unit.selectWeapon(heatIdx); return; }
        }
        const gunIdx = unit.weapons.findIndex(w => w.id === 'fighter_cannon_20mm');
        if (gunIdx !== -1) unit.selectWeapon(gunIdx);
      } else {
        // Ground / sea strike
        if (dist > 25) {
          const b500Idx = unit.weapons.findIndex(w => w.id === 'bomb_500lb' && w.currentAmmo > 0);
          if (b500Idx !== -1) { unit.selectWeapon(b500Idx); return; }
          const rktIdx = unit.weapons.findIndex(w => w.id === 'rocket_pod_unguided' && w.currentAmmo > 0);
          if (rktIdx !== -1) { unit.selectWeapon(rktIdx); return; }
        }
        const gunIdx = unit.weapons.findIndex(w => w.id === 'fighter_cannon_20mm');
        if (gunIdx !== -1) unit.selectWeapon(gunIdx);
      }
    } else if (unit.type === 'tank') {
      if (target.type === 'tank' || target.type === 'ship') {
        const apIdx = unit.weapons.findIndex(w => w.id === 'tank_cannon_75mm_ap' && w.currentAmmo > 0);
        if (apIdx !== -1) { unit.selectWeapon(apIdx); return; }
      }
      const heIdx = unit.weapons.findIndex(w => w.id === 'tank_cannon_75mm_he' && w.currentAmmo > 0);
      if (heIdx !== -1) { unit.selectWeapon(heIdx); return; }
      const mgIdx = unit.weapons.findIndex(w => w.id === 'tank_coax_mg');
      if (mgIdx !== -1) unit.selectWeapon(mgIdx);
    } else if (unit.type === 'ship') {
      if (dist > 45 && (target.domain === 'sea' || target.domain === 'land')) {
        const asmIdx = unit.weapons.findIndex(w => w.id === 'ship_asm_missile' && w.currentAmmo > 0);
        if (asmIdx !== -1) { unit.selectWeapon(asmIdx); return; }
      }
      const apIdx = unit.weapons.findIndex(w => w.id === 'naval_battery_128mm_ap' && w.currentAmmo > 0);
      if (target.type === 'ship' && apIdx !== -1) { unit.selectWeapon(apIdx); return; }
      const heIdx = unit.weapons.findIndex(w => w.id === 'naval_battery_128mm_he');
      if (heIdx !== -1) unit.selectWeapon(heIdx);
    }
  }

  /**
   * Automatic countermeasure reaction
   */
  _handleDefensiveCountermeasures(unit, gameState, matchTime) {
    if (unit.domain === 'air' && unit.incomingMissiles && unit.incomingMissiles.length > 0) {
      if (unit.deployFlares && (!unit._lastAiFlareTime || matchTime - unit._lastAiFlareTime > 2.0)) {
        unit.deployFlares(gameState);
        unit._lastAiFlareTime = matchTime;
      }
    }
  }

  /**
   * Tactical unit abilities usage
   */
  _handleTacticalAbilities(unit, target, gameState, matchTime) {
    if (!unit.abilities || unit.abilities.length === 0) return;

    // 1. Tank Smoke Screen when damaged
    if (unit.domain === 'land' && unit.health < unit.maxHp * 0.5) {
      if (unit.useAbility && (!unit._lastAiSmokeTime || matchTime - unit._lastAiSmokeTime > 16.0)) {
        unit.useAbility('smoke');
        unit._lastAiSmokeTime = matchTime;
      }
    }

    // 2. Tank Active Protection System against incoming projectiles
    if (unit.domain === 'land' && gameState && gameState.projectiles) {
      const incoming = gameState.projectiles.find(p => p.alive && p.team !== unit.team && Math.hypot(p.x - unit.position.x, p.z - unit.position.z) < 22);
      if (incoming && unit.useAbility) {
        unit.useAbility('active_protection');
      }
    }

    // 3. Air Afterburner during attack runs or high-threat disengagements
    if (unit.domain === 'air' && target) {
      const dist = Math.hypot(target.position.x - unit.position.x, target.position.z - unit.position.z);
      if (dist > 50 && dist < 170 && unit.useAbility) {
        unit.useAbility('afterburner');
      }
    }

    // 4. Naval Decoys against incoming anti-ship missiles
    if (unit.domain === 'sea' && gameState && gameState.projectiles) {
      const incomingMissile = gameState.projectiles.find(p => p.alive && p.team !== unit.team && (p.type === 'missile' || p.category === 'missile') && Math.hypot(p.x - unit.position.x, p.z - unit.position.z) < 65);
      if (incomingMissile && unit.useAbility) {
        unit.useAbility('decoys');
      }
    }

    // 5. Naval CIWS point defense mode
    if (unit.domain === 'sea' && unit.useAbility) {
      unit.useAbility('ciws_auto');
    }
  }

  /**
   * Tactical weapon magazine reload
   */
  _handleTacticalReload(unit) {
    if (!unit.weapons || unit.weapons.length === 0) return;
    const curWpn = unit.getActiveWeapon ? unit.getActiveWeapon() : null;
    if (curWpn && curWpn.currentAmmo === 0 && curWpn.reserveAmmo > 0 && curWpn.state === 'READY') {
      if (unit.reloadSelectedWeapon) {
        unit.reloadSelectedWeapon();
      }
    }
  }

  /**
   * Apply difficulty aim perturbation
   */
  _applyAimImperfection(unit, difficulty) {
    if (!difficulty) return;
    unit.accuracyVarianceBonus = difficulty.aimSpread || 0;
  }
}
