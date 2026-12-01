import * as THREE from 'three';
import { normalizeAngle } from '../core/unit.js';
import { getPhysicsConfig } from '../core/physicsConfig.js';
import { getTerrainHeight } from '../core/terrain.js';

/**
 * ChaseCamera - Third-person free-orbit chase camera with sight mode and aim raycaster.
 * ARCHITECTURE RULE: Visual and camera handling only. Reads unit position and outputs aim vectors.
 */
export class ChaseCamera {
  constructor(camera, scene) {
    this.camera = camera;
    this.scene = scene;

    // Free-orbit spherical angles & quaternion orientation
    this.orbitQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.2)).normalize();
    this.yaw = 0; // Radians
    this.pitch = 0.2; // Radians
    this.distance = 15; // Current distance from target
    this.targetDistance = 15;

    // Current camera focus point (interpolated)
    this.focusPoint = new THREE.Vector3();
    this.currentPosition = new THREE.Vector3();
    this.targetPosition = new THREE.Vector3();

    // Sight mode state
    this.isSightMode = false;
    this.currentFov = 50;
    this.normalFov = 50;
    this.sightFov = 24;

    // Raycaster for aim point
    this.raycaster = new THREE.Raycaster();
    this.screenCenter = new THREE.Vector2(0, 0); // Center of viewport

    // Aim point gizmo in 3D scene
    this._initAimGizmo();

    // Aim data cache
    this.aimInfo = {
      point: { x: 0, y: 0, z: 0 },
      direction: { x: 0, y: 0, z: 1 },
      distance: 50,
      hitObject: null
    };

    // Sensitivities & limits
    this.mouseSensitivity = 0.0022;
    this.sensitivityScale = 1.0;
    this.distanceScale = 1.0;
    this.invertY = false;
    this.minPitch = -0.22;
    this.maxPitch = 1.05;

    // Free-look mode & spring-back state
    this.freeLookActive = false;
    this.freeLookYaw = 0;
    this.freeLookPitch = 0;
    this.currentUnitType = null;

    // Camera trauma / suppression shake (Stage 5D)
    this.shakeIntensity = 0;
    this.shakeDuration = 0;
    this.shakeTimer = 0;

    // FLIR / Targeting Pod State (Fighters & Bombers)
    this.isPodView = false;
    this.podGimbalYaw = 0; // Local azimuth in radians [-2.618, +2.618] (-150 to +150 deg)
    this.podGimbalPitch = -0.26; // Local elevation in radians [-1.571, +0.349] (-90 to +20 deg)
    this.podZoomStep = 0;
    this.podFovLevels = [50, 25, 12.5, 6.25]; // 1.0X, 2.0X, 4.0X, 8.0X
    this.podZoomLabels = ['1.0X', '2.0X', '4.0X', '8.0X'];
    this.podThermalMode = 'off'; // 'off' | 'white_hot' | 'black_hot'
    this.podLockedPos = null; // { x, y, z } world coordinates
    this.podLockedTargetId = null;
    this.podSlantRange = 0;
    this.podGimbalLimitExceeded = false;

    // Missile / Weapon Tracking Camera (Shift hold)
    this.missileCamActive = false;
    this.trackedProjectileId = null;
    this.missileCamHadAliveTarget = false;
    this.missileCamImpactHoldTimer = 0;
    this.missileCamReturnTimer = 0;
    this.missileCamReturnDuration = 0.8;
    this.missileCamBlendTimer = 0;
    this.missileCamBlendDuration = 0.3;
    this.missileCamStartPos = new THREE.Vector3();
    this.missileCamStartQuat = new THREE.Quaternion();
    this.missileCamCurQuat = new THREE.Quaternion();
    this.missileCamInitialized = false;
    this.missileCamLastCamPos = new THREE.Vector3();
    this.missileCamLastLookTarget = new THREE.Vector3();
  }

  // --- FLIR / TARGETING POD API ---

  toggleAircraftFlirPod(unit, directInput, gameState, tacticalMap = null) {
    if (!unit) return this.isPodView;
    const willOpen = !this.isPodView;

    if (willOpen) {
      // 1. Enter FLIR pod view
      this.setPodView(true, unit);
      this.podThermalMode = 'white_hot'; // Default to white-hot thermal
      unit.isInPodView = true;
      unit._podHoldHeading = unit.heading;
      unit._podHoldAltitude = unit.position.y;
      unit._podHoldSpeed = unit.speed;
      if (directInput && typeof directInput.setPodView === 'function') {
        directInput.setPodView(true);
      }
      if (!unit.selectedGroundTargets) unit.selectedGroundTargets = [];
      if (unit.designatedGroundTargetId && !unit.selectedGroundTargets.includes(unit.designatedGroundTargetId)) {
        unit.selectedGroundTargets.push(unit.designatedGroundTargetId);
      }

      // 2. Release pointer lock so mouse cursor is visible for ground target clicking
      if (directInput && typeof directInput.exitPointerLock === 'function') {
        directInput.exitPointerLock();
      } else if (typeof document !== 'undefined' && document.exitPointerLock) {
        document.exitPointerLock();
      }
    } else {
      // 1. Exit FLIR pod view and restore flight camera
      this.setPodView(false, unit);
      unit.isInPodView = false;
      unit._hoveredPodTargetId = null;
      if (directInput && typeof directInput.setPodView === 'function') {
        directInput.setPodView(false);
      }

      // 2. Request pointer lock to resume flight control
      if (directInput && typeof directInput.requestPointerLock === 'function') {
        directInput.requestPointerLock();
        setTimeout(() => {
          if (typeof document !== 'undefined' && !document.pointerLockElement) {
            if (tacticalMap && typeof tacticalMap._showResumePrompt === 'function') {
              tacticalMap._showResumePrompt();
            } else {
              this._showResumePrompt(directInput);
            }
          }
        }, 120);
      }
    }
    return this.isPodView;
  }

  toggleFighterFlirPod(unit, directInput, gameState, tacticalMap = null) {
    return this.toggleAircraftFlirPod(unit, directInput, gameState, tacticalMap);
  }

  _showResumePrompt(directInput) {
    if (typeof document === 'undefined') return;
    let prompt = document.getElementById('tac-resume-prompt');
    if (!prompt) {
      prompt = document.createElement('div');
      prompt.id = 'tac-resume-prompt';
      prompt.style.cssText = `
        position: fixed;
        bottom: 70px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(15, 23, 42, 0.94);
        border: 2px solid #00f0ff;
        border-radius: 6px;
        color: #00f0ff;
        font-family: 'Share Tech Mono', monospace, sans-serif;
        font-size: 14px;
        font-weight: 700;
        letter-spacing: 2px;
        padding: 10px 24px;
        z-index: 9999;
        cursor: pointer;
        box-shadow: 0 0 20px rgba(0, 240, 255, 0.4);
        animation: pulse 1.5s infinite alternate;
        user-select: none;
      `;
      document.body.appendChild(prompt);
    }
    prompt.textContent = '🖱️ CLICK ANYWHERE TO RESUME CONTROL';
    prompt.style.display = 'block';

    const onUserClick = () => {
      prompt.style.display = 'none';
      if (directInput && typeof directInput.requestPointerLock === 'function') {
        directInput.requestPointerLock();
      }
      window.removeEventListener('click', onUserClick);
    };
    window.addEventListener('click', onUserClick, { once: true });

    const onLockChange = () => {
      if (document.pointerLockElement) {
        prompt.style.display = 'none';
        document.removeEventListener('pointerlockchange', onLockChange);
      }
    };
    document.addEventListener('pointerlockchange', onLockChange);
  }

  findGroundTargetAtScreen(clientX, clientY, gameState, selectedUnit, maxPixelDist = 65) {
    if (!this.camera || !gameState || !gameState.getUnits) return null;
    let best = null;
    let minD = maxPixelDist;
    const w = (typeof window !== 'undefined') ? window.innerWidth : 1280;
    const h = (typeof window !== 'undefined') ? window.innerHeight : 720;

    for (const u of gameState.getUnits()) {
      if (u.id === selectedUnit.id || u.team === selectedUnit.team || u.health <= 0) continue;
      // Filter for surface units (ground armor, SAMs, structures, naval)
      if (u.domain !== 'land' && u.domain !== 'sea' && !u.isSam && u.type !== 'tank') continue;

      const p = new THREE.Vector3(u.position.x, u.position.y, u.position.z);
      p.project(this.camera);

      // Must be in front of near plane and within frustum depth
      if (p.z >= -1 && p.z <= 1) {
        const sx = (p.x * 0.5 + 0.5) * w;
        const sy = (-p.y * 0.5 + 0.5) * h;
        const d = Math.hypot(sx - clientX, sy - clientY);
        if (d < minD) {
          minD = d;
          best = u;
        }
      }
    }
    return best;
  }

  updatePodHoverTarget(clientX, clientY, gameState, selectedUnit) {
    if (!this.isPodView || !selectedUnit) return;
    const tgt = this.findGroundTargetAtScreen(clientX, clientY, gameState, selectedUnit);
    selectedUnit._hoveredPodTargetId = tgt ? tgt.id : null;
  }

    /**
   * Snaps a ground designation onto a hostile base structure (the 16 static map objectives).
   * Without this the pod designates bare terrain next to a hangar/radar and the guided bomb
   * can never register a direct hit on the target itself.
   * @param {Object} gameState
   * @param {{x:number,y:number,z:number}} point
   * @param {string} playerTeam
   * @param {number} [radius=30]
   * @returns {Object|null}
   */
  findDesignatedStructure(gameState, point, playerTeam = 'player', radius = 30) {
    if (!gameState || !gameState.baseManager || !gameState.baseManager.structures || !point) return null;
    let best = null;
    let bestDist = radius;
    for (const s of gameState.baseManager.structures) {
      if (!s || s.isDestroyed) continue;
      if (s.team === playerTeam) continue;
      const d = Math.hypot(s.position.x - point.x, s.position.z - point.z);
      if (d < bestDist && Math.abs((s.position.y || 0) - (point.y || 0)) < 40) {
        bestDist = d;
        best = s;
      }
    }
    return best;
  }

  handlePodClick(clientX, clientY, isMulti, gameState, selectedUnit) {
    if (!this.isPodView || !selectedUnit) return null;
    const tgt = this.findGroundTargetAtScreen(clientX, clientY, gameState, selectedUnit);
    if (!selectedUnit.selectedGroundTargets) selectedUnit.selectedGroundTargets = [];

    if (tgt) {
      const idx = selectedUnit.selectedGroundTargets.indexOf(tgt.id);
      if (isMulti) {
        // Multi-select with Shift or Ctrl
        if (idx >= 0) {
          selectedUnit.selectedGroundTargets.splice(idx, 1);
        } else {
          selectedUnit.selectedGroundTargets.push(tgt.id);
        }
      } else {
        // Single-select: clicking an already selected sole target deselects it
        if (idx >= 0 && selectedUnit.selectedGroundTargets.length === 1) {
          selectedUnit.selectedGroundTargets = [];
        } else {
          selectedUnit.selectedGroundTargets = [tgt.id];
        }
      }
      selectedUnit.designatedGroundTargetId = selectedUnit.selectedGroundTargets[0] || null;
      this.podLockedTargetId = selectedUnit.designatedGroundTargetId;
      if (tgt) {
        this.podLockedPos = { ...tgt.position };
        selectedUnit.designatedGroundPos = { ...tgt.position };
      }
      return tgt;
    }

    // Direct ground point designation via camera raycast when clicking ground terrain
    if (this.camera) {
      const w = (typeof window !== 'undefined') ? window.innerWidth : 1280;
      const h = (typeof window !== 'undefined') ? window.innerHeight : 720;
      const ndcX = (clientX / w) * 2 - 1;
      const ndcY = -(clientY / h) * 2 + 1;
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
      const ray = raycaster.ray;
      if (ray.direction.y < -0.001) {
        let hitX = null;
        let hitY = 0;
        let hitZ = null;
        const maxDist = 25000;
        if (gameState && typeof gameState.getTerrainHeight === 'function') {
          // Ray-march against actual 3D terrain height so hills/plateaus designate accurately
          let prevT = 0;
          const stepT = 25;
          for (let t = stepT; t <= maxDist; t += stepT) {
            const px = ray.origin.x + ray.direction.x * t;
            const py = ray.origin.y + ray.direction.y * t;
            const pz = ray.origin.z + ray.direction.z * t;
            const th = gameState.getTerrainHeight(px, pz);
            if (py <= th) {
              // Binary refine intersection
              let lo = prevT;
              let hi = t;
              for (let iter = 0; iter < 10; iter++) {
                const mid = 0.5 * (lo + hi);
                const mx = ray.origin.x + ray.direction.x * mid;
                const my = ray.origin.y + ray.direction.y * mid;
                const mz = ray.origin.z + ray.direction.z * mid;
                if (my <= gameState.getTerrainHeight(mx, mz)) {
                  hi = mid;
                } else {
                  lo = mid;
                }
              }
              hitX = ray.origin.x + ray.direction.x * hi;
              hitZ = ray.origin.z + ray.direction.z * hi;
              hitY = gameState.getTerrainHeight(hitX, hitZ);
              break;
            }
            prevT = t;
          }
        }
        if (hitX === null) {
          const t = -ray.origin.y / ray.direction.y;
          if (t > 0 && t < maxDist) {
            hitX = ray.origin.x + ray.direction.x * t;
            hitZ = ray.origin.z + ray.direction.z * t;
            hitY = (gameState && typeof gameState.getTerrainHeight === 'function')
              ? gameState.getTerrainHeight(hitX, hitZ)
              : 0;
          }
        }
        if (hitX !== null) {
          // Snap onto a hostile base structure under the crosshair so the designated target is
          // the objective itself (direct hit + destruction), not the dirt beside it.
          const structure = this.findDesignatedStructure(gameState, { x: hitX, y: hitY, z: hitZ }, selectedUnit.team);
          if (structure) {
            selectedUnit.selectedGroundTargets = [structure.id];
            selectedUnit.designatedGroundTargetId = structure.id;
            selectedUnit.designatedGroundPos = { ...structure.position };
            this.podLockedPos = { ...structure.position };
            this.podLockedTargetId = structure.id;
            return { id: structure.id, type: 'structure', position: selectedUnit.designatedGroundPos };
          }
          selectedUnit.designatedGroundPos = { x: hitX, y: hitY, z: hitZ };
          selectedUnit.designatedGroundTargetId = null;
          selectedUnit.selectedGroundTargets = [];
          this.podLockedPos = { ...selectedUnit.designatedGroundPos };
          this.podLockedTargetId = null;
          return { id: null, type: 'ground', position: selectedUnit.designatedGroundPos };
        }
      }
    }
    return null;
  }

  togglePodView(unit = null) {
    this.setPodView(!this.isPodView, unit);
    return this.isPodView;
  }

  setPodView(active, unit = null) {
    const wasActive = this.isPodView;
    this.isPodView = Boolean(active);
    if (this.isPodView && !wasActive) {
      if (this.podThermalMode === 'off') {
        this.podThermalMode = 'white_hot'; // Default to white-hot thermal on pod enter
      }
      this.currentFov = this.podFovLevels[this.podZoomStep];
      if (this.camera) {
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }
      // If unit already has a designated ground target (e.g. from bomber ground radar), adopt it!
      if (unit && unit.designatedGroundPos) {
        this.podLockedPos = { ...unit.designatedGroundPos };
        this.podLockedTargetId = unit.designatedGroundTargetId || null;
      }
    } else if (!this.isPodView && wasActive) {
      this.currentFov = this.normalFov;
      if (this.camera) {
        this.camera.fov = this.normalFov;
        this.camera.updateProjectionMatrix();
      }
    }
  }

  togglePodThermal() {
    if (this.isPodView) {
      this.podThermalMode = (this.podThermalMode === 'black_hot') ? 'white_hot' : 'black_hot';
    } else {
      if (this.podThermalMode === 'off') {
        this.podThermalMode = 'white_hot';
      } else if (this.podThermalMode === 'white_hot') {
        this.podThermalMode = 'black_hot';
      } else {
        this.podThermalMode = 'off';
      }
    }
    return this.podThermalMode;
  }

  setPodThermalMode(mode) {
    if (mode === 'off' || mode === 'white_hot' || mode === 'black_hot') {
      this.podThermalMode = mode;
    }
  }

  cyclePodZoom() {
    this.podZoomStep = (this.podZoomStep + 1) % this.podFovLevels.length;
    this.currentFov = this.podFovLevels[this.podZoomStep];
    if (this.camera && this.isPodView) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
    return this.podZoomStep;
  }

  setPodZoomStep(step) {
    this.podZoomStep = Math.max(0, Math.min(this.podFovLevels.length - 1, step));
    this.currentFov = this.podFovLevels[this.podZoomStep];
    if (this.camera && this.isPodView) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }

  slewPodGimbal(dx, dy) {
    if (!this.isPodView) return;
    const zoomRatio = (this.currentFov || 50) / 50.0;
    const sens = this.mouseSensitivity * (this.sensitivityScale || 1.0) * Math.max(0.12, zoomRatio);
    const pitchDelta = (this.invertY ? dy : -dy) * sens;

    // Azimuth limits: [-150 deg, +150 deg] (-2.618 to +2.618 rad)
    this.podGimbalYaw = Math.max(-2.618, Math.min(2.618, this.podGimbalYaw - dx * sens));
    // Elevation limits: [-90 deg, +20 deg] (-1.571 to +0.349 rad)
    this.podGimbalPitch = Math.max(-1.571, Math.min(0.349, this.podGimbalPitch + pitchDelta));

    // Deliberate large manual slew (> 35px) breaks ground lock so player can retarget freely;
    // normal mouse aim/flutter (< 35px) preserves lock tracking smoothly.
    if (Math.hypot(dx, dy) > 35.0 && this.podLockedPos) {
      this.podLockedPos = null;
      this.podLockedTargetId = null;
    }
  }

  lockPodTarget(unit, raycastTargets = [], gameState = null) {
    if (!this.isPodView || !unit) return null;

    this.raycaster.setFromCamera(this.screenCenter, this.camera);
    let hitPoint = null;
    let hitUnitId = null;

    if (raycastTargets && raycastTargets.length > 0) {
      const intersects = this.raycaster.intersectObjects(raycastTargets, true);
      for (const hit of intersects) {
        let parent = hit.object;
        let isSelf = false;
        let uId = null;
        let pIter = 0;
        while (parent && pIter++ < 40) {
          if (parent.userData) {
            if (parent.userData.unitId === unit.id) {
              isSelf = true;
              break;
            }
            if (parent.userData.unitId) {
              uId = parent.userData.unitId;
            }
          }
          parent = parent.parent;
        }
        if (!isSelf) {
          hitPoint = hit.point;
          hitUnitId = uId;
          break;
        }
      }
    }

    if (!hitPoint) {
      hitPoint = new THREE.Vector3().copy(this.raycaster.ray.origin).addScaledVector(this.raycaster.ray.direction, 250);
    }

    this.podLockedPos = { x: hitPoint.x, y: hitPoint.y, z: hitPoint.z };
    this.podLockedTargetId = hitUnitId;

    // Screen-centre lock that lands on terrain over a base objective snaps to that structure
    if (!hitUnitId) {
      const structure = this.findDesignatedStructure(gameState, this.podLockedPos, unit.team);
      if (structure) {
        this.podLockedPos = { ...structure.position };
        this.podLockedTargetId = structure.id;
        unit.designatedGroundPos = { ...structure.position };
        unit.designatedGroundTargetId = structure.id;
        unit.selectedGroundTargets = [structure.id];
        return { point: this.podLockedPos, targetId: structure.id };
      }
    }

    unit.designatedGroundPos = { ...this.podLockedPos };
    unit.designatedGroundTargetId = hitUnitId;

    return { point: this.podLockedPos, targetId: hitUnitId };
  }

  unlockPodTarget(unit = null) {
    this.podLockedPos = null;
    this.podLockedTargetId = null;
    if (unit) {
      unit.designatedGroundPos = null;
      unit.designatedGroundTargetId = null;
    }
  }

  // --- WEAPON / MISSILE CHASE CAMERA API ---

  isMissileCamActive() {
    return Boolean(this.missileCamActive || this.missileCamImpactHoldTimer > 0);
  }

  setMissileCamHold(active, gameState = null, unit = null) {
    const wasActive = this.missileCamActive;
    this.missileCamActive = Boolean(active);

    if (this.missileCamActive) {
      if (!this.trackedProjectileId || !wasActive) {
        this.trackedProjectileId = this._findLatestPlayerProjectile(gameState, unit);
        this.missileCamHadAliveTarget = Boolean(this.trackedProjectileId);
        if (this.missileCamHadAliveTarget) {
          this.missileCamBlendTimer = this.missileCamBlendDuration;
          if (this.camera) {
            this.missileCamStartPos.copy(this.camera.position);
            this.missileCamStartQuat.copy(this.camera.quaternion);
          }
          this.missileCamInitialized = false;
        }
      }
    } else if (!this.missileCamActive && wasActive) {
      // Releasing Shift returns immediately with smooth easing
      if (this.trackedProjectileId || this.missileCamImpactHoldTimer > 0 || this.missileCamHadAliveTarget) {
        this.missileCamReturnTimer = this.missileCamReturnDuration;
      }
      this.trackedProjectileId = null;
      this.missileCamImpactHoldTimer = 0;
      this.missileCamHadAliveTarget = false;
      this.missileCamBlendTimer = 0;
    }
  }

  cycleTrackedProjectile(gameState = null, unit = null) {
    if (!gameState || !gameState.projectiles) return;
    const playerProjs = gameState.projectiles.filter(p => p.alive && (p.team === 'player' || (unit && p.sourceUnitId === unit.id)));
    if (playerProjs.length <= 1) return;

    const curIdx = playerProjs.findIndex(p => p.id === this.trackedProjectileId);
    const nextIdx = (curIdx + 1) % playerProjs.length;
    this.trackedProjectileId = playerProjs[nextIdx].id;
  }

  _findLatestPlayerProjectile(gameState, unit) {
    if (!gameState || !gameState.projectiles) return null;
    const projs = gameState.projectiles;
    // Prefer alive projectile from active unit or friendly team
    for (let i = projs.length - 1; i >= 0; i--) {
      const p = projs[i];
      if (p.alive && (p.team === 'player' || (unit && p.sourceUnitId === unit.id))) {
        return p.id;
      }
    }
    // Fallback: recently detonated projectile
    for (let i = projs.length - 1; i >= 0; i--) {
      const p = projs[i];
      if (p.team === 'player' && p.lifetime < 2.5) {
        return p.id;
      }
    }
    return null;
  }

  setCameraSettings({ distanceScale = 1.0, sensitivityScale = 1.0, invertY = false } = {}) {
    if (distanceScale !== undefined) this.distanceScale = Math.max(0.5, Math.min(2.5, distanceScale));
    if (sensitivityScale !== undefined) this.sensitivityScale = Math.max(0.3, Math.min(4.0, sensitivityScale));
    if (invertY !== undefined) this.invertY = Boolean(invertY);
  }

  adjustDistanceScale(delta) {
    const cur = (this.distanceScale !== undefined) ? this.distanceScale : 1.0;
    this.distanceScale = Math.max(0.5, Math.min(2.5, cur + delta));
    return this.distanceScale;
  }

  setFreeLook(active) {
    this.freeLookActive = Boolean(active);
  }

  recenter(targetHeading = null) {
    if (targetHeading !== null && targetHeading !== undefined) {
      this.yaw = normalizeAngle(targetHeading);
    }
    this.pitch = 0.20;
    this.freeLookYaw = 0;
    this.freeLookPitch = 0;
    const qH = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    const qP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -this.pitch);
    this.orbitQuat.copy(qH).multiply(qP).normalize();
  }

  getLookDirection() {
    return new THREE.Vector3(0, 0, 1).applyQuaternion(this.orbitQuat).normalize();
  }

  getRightDirection() {
    return new THREE.Vector3(-1, 0, 0).applyQuaternion(this.orbitQuat).normalize();
  }

  getUpDirection() {
    return new THREE.Vector3(0, 1, 0).applyQuaternion(this.orbitQuat).normalize();
  }

  reset() {
    this.yaw = 0;
    this.pitch = 0.2;
    this.orbitQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.2)).normalize();
    this.isSightMode = false;
    this.currentFov = this.normalFov;
    if (this.camera) {
      this.camera.fov = this.normalFov;
      this.camera.updateProjectionMatrix();
    }
    this.freeLookActive = false;
    this.freeLookYaw = 0;
    this.freeLookPitch = 0;
    this.shakeIntensity = 0;
    this.shakeDuration = 0;
    this.shakeTimer = 0;
  }

  _initAimGizmo() {
    this.gizmoGroup = new THREE.Group();
    this.gizmoGroup.name = 'aimGizmo';

    // Outer circle
    const ringGeo = new THREE.RingGeometry(0.5, 0.65, 32);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00ffcc,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthTest: false
    });
    this.aimRing = new THREE.Mesh(ringGeo, ringMat);
    this.gizmoGroup.add(this.aimRing);

    // Center dot
    const dotGeo = new THREE.SphereGeometry(0.18, 12, 12);
    const dotMat = new THREE.MeshBasicMaterial({
      color: 0xff3344,
      depthTest: false
    });
    this.aimDot = new THREE.Mesh(dotGeo, dotMat);
    this.gizmoGroup.add(this.aimDot);

    this.gizmoGroup.visible = false;
    this.scene.add(this.gizmoGroup);
  }

  setUnit(unit) {
    if (!unit) return;
    this.currentUnitType = unit.type;
    this.currentUnitDomain = unit.domain;
    this.freeLookYaw = 0;
    this.freeLookPitch = 0;

    const cfg = unit.cameraConfig || {};
    if (unit.type === 'fighter') {
      const phys = getPhysicsConfig('aircraft') || {};
      const widthRatio = phys.fighterScreenWidthRatio ?? cfg.fighterScreenWidthRatio ?? 0.70;
      const wingspan = cfg.wingspan || 2.98;
      const aspect = this.camera.aspect || (16 / 9);
      const fovRad = ((cfg.normalFov || 50) * Math.PI) / 180;
      this.targetDistance = wingspan / (2 * widthRatio * aspect * Math.tan(fovRad * 0.5));
      this.distance = this.targetDistance;
    } else {
      this.targetDistance = cfg.chaseDistance || 15;
      this.distance = this.targetDistance;
    }
    this.normalFov = cfg.normalFov || 50;
    this.sightFov = cfg.sightFov || 24;
    this.currentFov = this.normalFov;
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();

    // Align initial camera yaw with unit heading
    this.yaw = unit.heading || 0;
    this.pitch = cfg.pitchOffset || 0.15;
    const qH = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    const qP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -this.pitch);
    this.orbitQuat.copy(qH).multiply(qP).normalize();

    const centerY = (unit.type === 'ship') ? (0.45 + (cfg.centerOffsetY !== undefined ? cfg.centerOffsetY : 1.9)) : (unit.position.y + (cfg.centerOffsetY !== undefined ? cfg.centerOffsetY : (unit.type === 'fighter' ? 0.0 : 1.25)));
    this.focusPoint.set(unit.position.x, centerY, unit.position.z);
    this._updateCameraTransform(0.1);
    this._performAimRaycast(unit, []);
  }

  handleMouseDelta(dx, dy) {
    if (this.isMissileCamActive()) {
      return; // Ignore mouse look while following weapon/missile
    }

    if (this.isPodView) {
      this.slewPodGimbal(dx, dy);
      return;
    }

    const sens = this.mouseSensitivity * (this.sensitivityScale || 1.0);
    const pitchDelta = (this.invertY ? dy : -dy) * sens;
    const yawDelta = -dx * sens;

    if (this.freeLookActive) {
      this.freeLookYaw += yawDelta;
      this.freeLookPitch += pitchDelta;
    }

    // Task 1: Store yaw and pitch as scalar angles, rebuild camera orientation each frame from them
    // with the world-up vector (0, 1, 0) and STRICTLY ZERO roll across all vehicles.
    // Allows looking in every direction (full 360-degree yaw, pitch up to straight up and straight down with smooth handling at the poles).
    this.yaw = normalizeAngle(this.yaw + yawDelta);
    const maxPitch = (Math.PI * 0.5) - 0.002; // ~89.88 degrees (smooth handling at poles avoiding singularity)
    this.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.pitch + pitchDelta));

    const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    const qPitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -this.pitch);
    this.orbitQuat.copy(qYaw).multiply(qPitch).normalize();
  }

  handleZoomDelta(delta, unit) {
    if (this.isPodView) {
      if (delta < 0) this.setPodZoomStep(Math.min(this.podFovLevels.length - 1, this.podZoomStep + 1));
      else if (delta > 0) this.setPodZoomStep(Math.max(0, this.podZoomStep - 1));
      return;
    }

    // Phase 2 restore: Remove wheel zoom from vehicle chase camera.
    // Camera distance stays fixed and can only be changed via Settings slider (distanceScale).
  }

  update(dt, unit, sightModeActive, raycastTargets = [], gameState = null) {
    if (!unit) {
      this.gizmoGroup.visible = false;
      return null;
    }

    this.currentUnitType = unit.type;
    this.currentUnitDomain = unit.domain;
    const cfg = unit.cameraConfig || {};
    const smoothing = cfg.cameraSmoothing || 12.0;
    const fovSpeed = cfg.fovTransitionSpeed || 6.0;

    // 0. WEAPON / MISSILE CHASE CAMERA (Hold Shift/U or Impact Hold)
    if (this.missileCamActive || this.missileCamImpactHoldTimer > 0) {
      let trackedProj = null;
      if (gameState && gameState.projectiles) {
        if (this.trackedProjectileId) {
          trackedProj = gameState.projectiles.find(p => p.id === this.trackedProjectileId);
        }
        if (!trackedProj && this.missileCamActive && this.missileCamImpactHoldTimer <= 0) {
          // Poll for newest living projectile if holding Shift
          const newId = this._findLatestPlayerProjectile(gameState, unit);
          if (newId) {
            this.trackedProjectileId = newId;
            trackedProj = gameState.projectiles.find(p => p.id === this.trackedProjectileId);
          }
        }
      }

      if (trackedProj && trackedProj.alive) {
        this.missileCamHadAliveTarget = true;
        this.missileCamImpactHoldTimer = 0;
        const pPos = trackedProj.position;

        // 1. Calculate weapon velocity forward direction
        let dir = new THREE.Vector3(0, 0, 1);
        if (trackedProj.velocity) {
          const v = trackedProj.velocity;
          const vSq = v.x * v.x + v.y * v.y + v.z * v.z;
          if (vSq > 0.01) {
            dir.set(v.x, v.y, v.z).normalize();
          }
        } else if (trackedProj.targetPosition) {
          const tp = trackedProj.targetPosition;
          dir.set(tp.x - pPos.x, tp.y - pPos.y, tp.z - pPos.z);
          if (dir.lengthSq() > 0.01) {
            dir.normalize();
          } else {
            dir.set(0, 0, 1);
          }
        }

        // 2. Velocity-aligned frame with World-Up (0, 1, 0), purging all weapon roll
        let worldUp = new THREE.Vector3(0, 1, 0);
        if (Math.abs(dir.dot(worldUp)) > 0.96) {
          // Singularity guard when dropping vertically
          worldUp.set(0, 0, -1);
        }
        const right = new THREE.Vector3().crossVectors(dir, worldUp).normalize();
        const up = new THREE.Vector3().crossVectors(right, dir).normalize();

        // Target orientation matrix (camera looks down -Z)
        const rotMat = new THREE.Matrix4().makeBasis(right, up, dir.clone().negate());
        const targetQuat = new THREE.Quaternion().setFromRotationMatrix(rotMat);

        // 3. Angular rate limiter (limit angular slewing rate to avoid sudden spins)
        if (!this.missileCamInitialized) {
          this.missileCamCurQuat.copy(targetQuat);
          this.missileCamInitialized = true;
        } else {
          const maxAngleStep = Math.min(3.2 * dt, 0.25);
          this.missileCamCurQuat.rotateTowards(targetQuat, maxAngleStep);
        }

        // 4. Follow position placed 15-40m behind and slightly above along smoothed orientation
        const isBomb = (trackedProj.projectileType === 'bomb' || trackedProj.category?.includes('bomb'));
        const camFollowDist = isBomb ? 28.0 : 20.0;
        const camFollowHeight = isBomb ? 6.5 : 4.5;

        const curFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.missileCamCurQuat);
        const curUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.missileCamCurQuat);

        let targetCamPos = new THREE.Vector3(
          pPos.x - curFwd.x * camFollowDist + curUp.x * camFollowHeight,
          pPos.y - curFwd.y * camFollowDist + curUp.y * camFollowHeight,
          pPos.z - curFwd.z * camFollowDist + curUp.z * camFollowHeight
        );

        // Terrain clamping
        if (typeof getTerrainHeight === 'function') {
          const gH = getTerrainHeight(targetCamPos.x, targetCamPos.z);
          if (Number.isFinite(gH) && targetCamPos.y < gH + 1.2) {
            targetCamPos.y = gH + 1.2;
          }
        }

        // 5. Smooth blend-in over ~0.3s when initiating missile follow
        if (this.missileCamBlendTimer > 0) {
          this.missileCamBlendTimer = Math.max(0, this.missileCamBlendTimer - dt);
          const progress = 1.0 - (this.missileCamBlendTimer / this.missileCamBlendDuration);
          const ease = progress * progress * (3.0 - 2.0 * progress); // smoothstep
          this.camera.position.lerpVectors(this.missileCamStartPos, targetCamPos, ease);
          this.camera.quaternion.slerpQuaternions(this.missileCamStartQuat, this.missileCamCurQuat, ease);
        } else {
          this.camera.position.copy(targetCamPos);
          this.camera.quaternion.copy(this.missileCamCurQuat);
        }

        this.camera.fov = 48;
        this.camera.updateProjectionMatrix();
        this.camera.updateMatrixWorld(true);

        this.missileCamLastCamPos.copy(this.camera.position);
        const lookFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
        this.missileCamLastLookTarget.copy(this.camera.position).addScaledVector(lookFwd, 60.0);

        this.aimInfo = {
          point: { x: pPos.x, y: pPos.y, z: pPos.z },
          direction: { x: dir.x, y: dir.y, z: dir.z },
          distance: 50,
          hitObject: null
        };
        this.gizmoGroup.visible = false;
        return this.aimInfo;
      } else if (this.missileCamHadAliveTarget || this.missileCamImpactHoldTimer > 0) {
        // Projectile just impacted, was intercepted, or detonated!
        // Hold camera for 2.0s to witness impact, explosion, and smoke
        if (this.missileCamImpactHoldTimer <= 0) {
          this.missileCamImpactHoldTimer = 2.0;
          this.missileCamHadAliveTarget = false;
          this.trackedProjectileId = null;
        }
        this.missileCamImpactHoldTimer -= dt;
        if (this.missileCamImpactHoldTimer <= 0) {
          this.missileCamImpactHoldTimer = 0;
          this.missileCamActive = false;
          this.missileCamReturnTimer = this.missileCamReturnDuration;
        }

        this.camera.position.copy(this.missileCamLastCamPos);
        this.camera.lookAt(this.missileCamLastLookTarget);
        this.camera.updateProjectionMatrix();
        this.gizmoGroup.visible = false;
        return this.aimInfo;
      }
    }

    // 1. FLIR / TARGETING POD MODE (Fighter & Bomber)
    if (this.isPodView && (unit.domain === 'air' || unit.type === 'fighter' || unit.type === 'bomber')) {
      const isBomber = (unit.type === 'bomber' || Boolean(unit.isBomber));
      const podOffset = isBomber ? { x: 0, y: -0.90, z: 4.2 } : { x: 0, y: -0.22, z: 1.85 };

      // Compute aircraft basis vectors & quaternion
      let qAircraft;
      if (unit.quaternion) {
        qAircraft = new THREE.Quaternion(unit.quaternion.x, unit.quaternion.y, unit.quaternion.z, unit.quaternion.w);
      } else {
        const euler = new THREE.Euler(unit.pitch || 0, unit.heading || 0, unit.roll || 0, 'YXZ');
        qAircraft = new THREE.Quaternion().setFromEuler(euler);
      }

      const podWorldPos = new THREE.Vector3(podOffset.x, podOffset.y, podOffset.z)
        .applyQuaternion(qAircraft)
        .add(unit.position);

      // If locked onto a ground point or unit, auto-track world position
      if (this.podLockedPos) {
        // If locked to a dynamic unit that is still alive, track unit position
        if (this.podLockedTargetId && gameState && gameState.getUnitById) {
          const lTgt = gameState.getUnitById(this.podLockedTargetId);
          if (lTgt && lTgt.health > 0) {
            this.podLockedPos = { ...lTgt.position };
            unit.designatedGroundPos = { ...this.podLockedPos };
          }
        }

        const toTgt = new THREE.Vector3(this.podLockedPos.x, this.podLockedPos.y, this.podLockedPos.z).sub(podWorldPos);
        const distToTgt = toTgt.length();
        if (distToTgt > 0.5) {
          const invQ = qAircraft.clone().invert();
          const localDir = toTgt.clone().applyQuaternion(invQ).normalize();

          const desYaw = Math.atan2(localDir.x, localDir.z);
          const desPitch = Math.asin(Math.max(-1, Math.min(1, localDir.y)));

          // Check gimbal limits: Azimuth [-150, +150 deg], Elevation [-90, +20 deg]
          const isAzInLimit = (desYaw >= -2.618 && desYaw <= 2.618);
          const isElInLimit = (desPitch >= -1.571 && desPitch <= 0.349);

          if (isAzInLimit && isElInLimit) {
            this.podGimbalYaw = desYaw;
            this.podGimbalPitch = desPitch;
            this.podGimbalLimitExceeded = false;
          } else {
            this.podGimbalLimitExceeded = true;
          }
        }
      }

      // Compute world direction from local pod gimbal angles
      const cosP = Math.cos(this.podGimbalPitch);
      const sinP = Math.sin(this.podGimbalPitch);
      const sinY = Math.sin(this.podGimbalYaw);
      const cosY = Math.cos(this.podGimbalYaw);
      const localFwd = new THREE.Vector3(sinY * cosP, sinP, cosY * cosP);
      const worldPodFwd = localFwd.applyQuaternion(qAircraft).normalize();
      const worldPodUp = new THREE.Vector3(0, 1, 0).applyQuaternion(qAircraft).normalize();

      this.camera.position.copy(podWorldPos);
      this.camera.up.copy(worldPodUp);
      this.camera.lookAt(
        podWorldPos.x + worldPodFwd.x * 300,
        podWorldPos.y + worldPodFwd.y * 300,
        podWorldPos.z + worldPodFwd.z * 300
      );

      this.camera.fov = this.podFovLevels[this.podZoomStep];
      this.camera.updateProjectionMatrix();

      // Slant range raycast
      this.raycaster.setFromCamera(this.screenCenter, this.camera);
      let hitDist = 250;
      let hitPoint = null;

      if (raycastTargets && raycastTargets.length > 0) {
        const hits = this.raycaster.intersectObjects(raycastTargets, true);
        for (const h of hits) {
          let p = h.object;
          let isSelf = false;
          let pIter = 0;
          while (p && pIter++ < 30) {
            if (p.userData && p.userData.unitId === unit.id) { isSelf = true; break; }
            p = p.parent;
          }
          if (!isSelf) {
            hitPoint = h.point;
            hitDist = h.distance;
            break;
          }
        }
      }
      if (!hitPoint) {
        hitPoint = new THREE.Vector3().copy(this.camera.position).addScaledVector(worldPodFwd, hitDist);
      }
      this.podSlantRange = Math.round(hitDist);

      this.aimInfo = {
        point: { x: hitPoint.x, y: hitPoint.y, z: hitPoint.z },
        direction: { x: worldPodFwd.x, y: worldPodFwd.y, z: worldPodFwd.z },
        distance: hitDist,
        hitObject: null
      };

      this.gizmoGroup.visible = false;
      this.camera.updateMatrixWorld(true);
      return this.aimInfo;
    }

    this.isSightMode = Boolean(sightModeActive);

    // Free-look spring-back for backwards compatibility if freeLookActive was used
    if (!this.freeLookActive) {
      const springSpeed = 8.0;
      this.freeLookYaw += (0 - this.freeLookYaw) * (1 - Math.exp(-springSpeed * dt));
      this.freeLookPitch += (0 - this.freeLookPitch) * (1 - Math.exp(-springSpeed * dt));
    }

    // Effective spherical angles (base yaw + free-look)
    const effYaw = this.yaw + this.freeLookYaw;
    const effPitch = Math.max(this.minPitch, Math.min(this.maxPitch, this.pitch + this.freeLookPitch));

    // Speed-dependent camera dynamics (lag & dynamic FOV expansion)
    const minSpd = unit.minSpeed || 0;
    const maxSpd = Math.max(minSpd + 1, unit.maxSpeed || 40);
    const speedRatio = Math.max(0, Math.min(1.5, (unit.speed - minSpd) / (maxSpd - minSpd)));

    const speedLag = (this.isSightMode || unit.type === 'fighter') ? 0 : speedRatio * (cfg.speedLagFactor || 2.0);
    const isAirUnit = (unit.domain === 'air' || unit.type === 'fighter' || unit.type === 'bomber');
    const airPhys = isAirUnit ? (getPhysicsConfig(unit.type === 'bomber' ? 'bomber' : 'aircraft') || {}) : {};
    const maxFovBoost = airPhys.speedFovBoost ?? cfg.speedFovBoost ?? (unit.type === 'fighter' ? 24.0 : (unit.type === 'bomber' ? 14.0 : 10.0));
    // War Thunder dynamic FOV widening curve: expands aggressively at high speed (spdRatio^1.35)
    const speedFovBoost = this.isSightMode ? 0 : Math.pow(Math.max(0, speedRatio), 1.35) * maxFovBoost;

    // Fighter framing: Follow distance dynamically computed from wingspan and FOV to fill target screen width
    if (unit.type === 'fighter') {
      const phys = getPhysicsConfig('aircraft') || {};
      const widthRatio = phys.fighterScreenWidthRatio ?? cfg.fighterScreenWidthRatio ?? 0.70;
      const wingspan = cfg.wingspan || 2.98;
      const aspect = this.camera.aspect || (16 / 9);
      const fovRad = ((this.normalFov || 50) * Math.PI) / 180;
      this.targetDistance = wingspan / (2 * widthRatio * aspect * Math.tan(fovRad * 0.5));
    }

    // 1. Smoothly interpolate FOV for sight mode & high-speed flight
    const baseFov = this.isSightMode ? this.sightFov : this.normalFov;
    const targetFov = baseFov + speedFovBoost;
    this.currentFov += (targetFov - this.currentFov) * (1 - Math.exp(-fovSpeed * dt));
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();

    // 2. Smoothly interpolate distance with distance scale and speed lag
    const effectiveTargetDist = (this.targetDistance * (this.distanceScale || 1.0)) + ((unit.type === 'fighter') ? 0 : speedLag);
    this.distance += (effectiveTargetDist - this.distance) * (1 - Math.exp(-smoothing * dt));

    // 3. Smooth focus point following unit center
    let desiredCenterY = unit.position.y + (cfg.centerOffsetY !== undefined ? cfg.centerOffsetY : (unit.type === 'fighter' ? 0.0 : 1.25));
    if (unit.type === 'ship') {
      const calmWaterline = 0.45;
      desiredCenterY = calmWaterline + (cfg.centerOffsetY !== undefined ? cfg.centerOffsetY : 1.9);
    }

    const targetFocus = new THREE.Vector3(unit.position.x, desiredCenterY, unit.position.z);
    const focusLagSmoothing = Math.max(4.0, smoothing * (1.0 - speedRatio * 0.2));
    this.focusPoint.lerp(targetFocus, 1 - Math.exp(-focusLagSmoothing * dt));

    // 4. Calculate camera orthonormal vectors from quaternion orbit orientation
    // Rebuilt with World-Up vector (0, 1, 0) and STRICTLY ZERO roll across all vehicles
    const fwdVec = new THREE.Vector3(0, 0, 1).applyQuaternion(this.orbitQuat).normalize();
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.orbitQuat).normalize();
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.orbitQuat).normalize();

    // Screen Anchor Y: anchors the vehicle vertically (0.64 = 64% from top of screen for fighter)
    const phys = getPhysicsConfig('aircraft') || {};
    const screenAnchorY = (unit.type === 'fighter')
      ? (phys.fighterScreenAnchorY ?? cfg.fighterScreenAnchorY ?? cfg.screenAnchorY ?? 0.64)
      : (cfg.screenAnchorY !== undefined ? cfg.screenAnchorY : 0.625);
    const anchorNdc = 1.0 - 2.0 * screenAnchorY;
    const fovRad = (this.camera.fov * Math.PI) / 180;
    const anchorElevation = -anchorNdc * this.distance * Math.tan(fovRad * 0.5);

    let shoulderOffsetX = 0;
    let shoulderOffsetZ = 0;
    if (!this.isSightMode && (unit.type === 'sam_long' || unit.type === 'sam_medium')) {
      const shoulderDist = -2.4;
      shoulderOffsetX = camRight.x * shoulderDist;
      shoulderOffsetZ = camRight.z * shoulderDist;
    }

    const lookAheadDist = 300;
    let lookTarget = null;

    if (this.isSightMode) {
      const sightOff = cfg.sightOffset || { x: 0, y: 2.0, z: 2.0 };
      const sightForward = sightOff.z !== undefined ? sightOff.z : 0.5;
      this.targetPosition.set(
        unit.position.x + fwdVec.x * sightForward,
        unit.position.y + sightOff.y,
        unit.position.z + fwdVec.z * sightForward
      );
      this.camera.position.lerp(this.targetPosition, 1 - Math.exp(-smoothing * dt));
      this.camera.up.copy(camUp);
      lookTarget = new THREE.Vector3(
        this.camera.position.x + fwdVec.x * lookAheadDist,
        this.camera.position.y + fwdVec.y * lookAheadDist,
        this.camera.position.z + fwdVec.z * lookAheadDist
      );
      this.camera.lookAt(lookTarget);
    } else {
      this.targetPosition.set(
        this.focusPoint.x - fwdVec.x * this.distance + camUp.x * anchorElevation + shoulderOffsetX,
        this.focusPoint.y - fwdVec.y * this.distance + camUp.y * anchorElevation,
        this.focusPoint.z - fwdVec.z * this.distance + camUp.z * anchorElevation + shoulderOffsetZ
      );
      // Terrain and sea surface collision push-out: guarantee camera clearance above ground and ocean
      if (typeof getTerrainHeight === 'function') {
        const targetGroundH = getTerrainHeight(this.targetPosition.x, this.targetPosition.z);
        if (Number.isFinite(targetGroundH) && this.targetPosition.y < targetGroundH + 0.8) {
          this.targetPosition.y = targetGroundH + 0.8;
        }
      }
      const minWaterY = (unit.type === 'ship' || unit.domain === 'sea') ? 2.5 : 1.2;
      if (this.targetPosition.y < minWaterY) {
        this.targetPosition.y = minWaterY;
      }

      this.camera.position.lerp(this.targetPosition, 1 - Math.exp(-smoothing * dt));

      if (typeof getTerrainHeight === 'function') {
        const curGroundH = getTerrainHeight(this.camera.position.x, this.camera.position.z);
        if (Number.isFinite(curGroundH) && this.camera.position.y < curGroundH + 0.8) {
          this.camera.position.y = curGroundH + 0.8;
        }
      }
      if (this.camera.position.y < minWaterY) {
        this.camera.position.y = minWaterY;
      }

      this.camera.up.copy(camUp);

      lookTarget = new THREE.Vector3(
        this.focusPoint.x + fwdVec.x * lookAheadDist + camUp.x * anchorElevation,
        this.focusPoint.y + fwdVec.y * lookAheadDist + camUp.y * anchorElevation,
        this.focusPoint.z + fwdVec.z * lookAheadDist + camUp.z * anchorElevation
      );
      this.camera.lookAt(lookTarget);
    }

    // Dynamic camera buffet: combat damage trauma shake + supersonic wind buffet & dynamic pressure
    let totalShakeX = 0, totalShakeY = 0, totalShakeZ = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - (dt || 0.016));
      const prog = this.shakeTimer / this.shakeDuration;
      const curIntensity = this.shakeIntensity * prog * prog;
      const t = performance.now() * 0.04;
      totalShakeX += Math.sin(t * 1.3) * curIntensity * 0.35;
      totalShakeY += Math.cos(t * 1.7) * curIntensity * 0.35;
      totalShakeZ += Math.sin(t * 2.1) * curIntensity * 0.25;
    } else {
      this.shakeIntensity = 0;
    }

    // Aerodynamic wind buffet & dynamic pressure micro-vibrations for aircraft
    if (unit && (unit.domain === 'air' || unit.type === 'fighter' || unit.type === 'bomber')) {
      const mach = unit.machNumber || (unit.speed / 340.3);
      if (mach > 0.65) {
        const t = performance.now() * 0.06;
        // Transonic peak buffet around Mach 0.95 - 1.05
        const transonicPeak = (mach >= 0.92 && mach <= 1.08) ? 0.045 : 0.0;
        const machBuffet = Math.min(0.075, (mach - 0.65) * 0.040) + transonicPeak;
        const gBuffet = Math.max(0, (unit.currentG || 1.0) - 4.5) * 0.006;
        const totalAeroBuffet = machBuffet + gBuffet;
        totalShakeX += Math.sin(t * 2.8) * totalAeroBuffet * 0.45;
        totalShakeY += Math.cos(t * 3.4) * totalAeroBuffet * 0.55;
        totalShakeZ += Math.sin(t * 2.1) * totalAeroBuffet * 0.35;
      }
    }

    if (totalShakeX !== 0 || totalShakeY !== 0 || totalShakeZ !== 0) {
      this.camera.position.x += totalShakeX;
      this.camera.position.y += totalShakeY;
      this.camera.position.z += totalShakeZ;
    }

    // Smooth return transition from weapon tracking camera (no sudden snaps)
    if (this.missileCamReturnTimer > 0) {
      this.missileCamReturnTimer = Math.max(0, this.missileCamReturnTimer - dt);
      const progress = 1.0 - (this.missileCamReturnTimer / this.missileCamReturnDuration);
      const ease = progress * progress * (3.0 - 2.0 * progress); // smoothstep ease-in-out
      this.camera.position.lerpVectors(this.missileCamLastCamPos, this.camera.position, ease);
      const currentLook = new THREE.Vector3().lerpVectors(this.missileCamLastLookTarget, lookTarget, ease);
      this.camera.lookAt(currentLook);
    }

    this.camera.updateMatrixWorld(true);

    // 5. Aim Raycast from camera center into the world
    this._performAimRaycast(unit, raycastTargets);

    return this.aimInfo;
  }

  _performAimRaycast(unit, raycastTargets) {
    this.raycaster.setFromCamera(this.screenCenter, this.camera);

    let hitPoint = null;
    let hitObject = null;

    if (unit.type === 'fighter') {
      // Stage 1 Mouse-aim: fixed far distance (1000m) along camera forward ray; never raycast onto terrain
      hitPoint = new THREE.Vector3()
        .copy(this.raycaster.ray.origin)
        .addScaledVector(this.raycaster.ray.direction, 1000);
    } else {
      const maxDistance = unit.directControlConfig?.aimPointMaxDistance || 250;
      if (raycastTargets && raycastTargets.length > 0) {
        // Exclude the player's own unit mesh to prevent expensive per-triangle raycasting against own hull
        const filteredTargets = [];
        for (const t of raycastTargets) {
          if (!t) continue;
          if (t.userData && t.userData.unitId === unit.id) continue;
          if (t.name === unit.id) continue;
          filteredTargets.push(t);
        }
        const intersects = this.raycaster.intersectObjects(filteredTargets, true);
        // Find closest intersect that is not the unit itself
        for (const hit of intersects) {
          let parent = hit.object;
          let isSelf = false;
          let pIter = 0;
          while (parent && pIter++ < 50) {
            if (parent.userData && parent.userData.unitId === unit.id) {
              isSelf = true;
              break;
            }
            parent = parent.parent;
          }
          if (!isSelf) {
            hitPoint = hit.point;
            hitObject = hit.object;
            break;
          }
        }
      }

      if (!hitPoint) {
        // Fallback: ray point at maxDistance along ray direction
        hitPoint = new THREE.Vector3()
          .copy(this.raycaster.ray.origin)
          .addScaledVector(this.raycaster.ray.direction, maxDistance);
      }
    }

    // Update aim gizmo
    this.gizmoGroup.visible = true;
    this.gizmoGroup.position.copy(hitPoint);
    // Scale gizmo slightly with distance so it remains clear and visible
    const camDist = this.camera.position.distanceTo(hitPoint);
    const scale = Math.max(0.6, Math.min(3.5, camDist * 0.035));
    this.gizmoGroup.scale.set(scale, scale, scale);

    // Compute aim direction from unit center to hit point
    const dx = hitPoint.x - unit.position.x;
    const dy = hitPoint.y - unit.position.y;
    const dz = hitPoint.z - unit.position.z;
    const distance = Math.hypot(dx, dy, dz);

    this.aimInfo = {
      point: { x: hitPoint.x, y: hitPoint.y, z: hitPoint.z },
      direction: {
        x: distance > 0.001 ? dx / distance : 0,
        y: distance > 0.001 ? dy / distance : 0,
        z: distance > 0.001 ? dz / distance : 1
      },
      distance,
      hitObject
    };
  }

  shake(intensity = 1.0, duration = 0.4) {
    this.shakeIntensity = Math.min(2.5, (this.shakeIntensity || 0) + intensity);
    this.shakeDuration = Math.max(this.shakeDuration || 0, duration);
    this.shakeTimer = this.shakeDuration;
  }

  _updateCameraTransform(dt) {
    const cosPitch = Math.cos(this.pitch);
    const sinPitch = Math.sin(this.pitch);

    const offsetX = -Math.sin(this.yaw) * cosPitch * this.distance;
    const offsetY = sinPitch * this.distance;
    const offsetZ = -Math.cos(this.yaw) * cosPitch * this.distance;

    this.camera.position.set(
      this.focusPoint.x + offsetX,
      this.focusPoint.y + offsetY,
      this.focusPoint.z + offsetZ
    );

    // Apply trauma shake offset (Stage 5D)
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - (dt || 0.016));
      const prog = this.shakeTimer / this.shakeDuration;
      const curIntensity = this.shakeIntensity * prog * prog; // Quadratic damping
      const t = performance.now() * 0.04;
      const sx = Math.sin(t * 1.3) * curIntensity * 0.35;
      const sy = Math.cos(t * 1.7) * curIntensity * 0.35;
      const sz = Math.sin(t * 2.1) * curIntensity * 0.25;
      this.camera.position.x += sx;
      this.camera.position.y += sy;
      this.camera.position.z += sz;
    } else {
      this.shakeIntensity = 0;
    }

    this.camera.lookAt(this.focusPoint);
  }

  setVisible(visible) {
    this.gizmoGroup.visible = Boolean(visible);
  }

  destroy() {
    if (this.gizmoGroup && this.gizmoGroup.parent) {
      this.gizmoGroup.parent.remove(this.gizmoGroup);
    }
  }
}
