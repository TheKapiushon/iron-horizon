/**
 * DirectInputManager - Captures keyboard and mouse input for Direct Control mode.
 * ARCHITECTURE RULE: Render/UI layer only. Converts raw browser events into pure data command objects.
 */

import { freezeBlackBox } from '../core/freezeBlackBox.js';

export const DEFAULT_KEY_BINDINGS = {
  throttleUp: ['KeyW', 'ArrowUp'],
  throttleDown: ['KeyS', 'ArrowDown'],
  steerLeft: ['KeyA', 'ArrowLeft'],
  steerRight: ['KeyD', 'ArrowRight'],
  primaryFire: ['Mouse0'],
  secondaryFire: ['Space'],
  cycleSecondary: ['ControlLeft', 'ControlRight', 'KeyQ'],
  reload: ['KeyR'],
  switchAam: ['KeyR'],
  dropAirToGround: ['KeyB', 'Mouse1'],
  deployFlares: ['KeyX'],
  ability1: ['KeyX'],
  ability2: ['KeyZ', 'KeyE'],
  ability3: ['KeyY'],
  radarLock: ['KeyT', 'KeyF'],
  aimSight: ['Mouse2'],
  missileCam: ['ShiftLeft', 'ShiftRight', 'KeyU'],
  togglePod: ['KeyV'],
  toggleThermal: ['KeyN'],
  cyclePodZoom: ['KeyZ'],
  lockPodTarget: ['KeyT', 'KeyF'],
  tacticalMap: ['Tab'],
  freeLook: ['KeyC'],
  recenterCamera: ['KeyC'],
  toggleGear: ['KeyG']
};

export class DirectInputManager {
  constructor(domElement, callbacks = {}) {
    this.domElement = domElement || (typeof document !== 'undefined' ? document.body : null);
    this.callbacks = {
      onEscape: callbacks.onEscape || (() => {}),
      onPointerLockExit: callbacks.onPointerLockExit || (() => {}),
      onSightToggle: callbacks.onSightToggle || (() => {}),
      onCameraDistanceDelta: callbacks.onCameraDistanceDelta || (() => {})
    };

    this.keys = new Set();
    this.tappedKeys = new Set();
    this.mouseButtons = new Set();
    this.tappedMouseButtons = new Set();
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    this.mouseClientX = 0;
    this.mouseClientY = 0;
    this.lastPodClick = null;
    this.podZoomDelta = 0;
    this._isPodView = false;
    this.zoomDelta = 0;
    this.weaponCycleDelta = 0;

    this.throttleMode = 'hold'; // 'hold' | 'toggle'
    this.flightControlMode = 'mouse_aim'; // 'mouse_aim' | 'direct'

    this.onKeyEvent = null; // Optional diagnostic hook for InputDebugOverlay (F1)

    this.bindings = Object.assign({}, DEFAULT_KEY_BINDINGS);
    this._loadBindings();

    this.isPointerLocked = false;
    this.isEnabled = false;
    this.isMapOpen = false;

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onMouseMove = this._onMouseMove.bind(this);
    this._onMouseDown = this._onMouseDown.bind(this);
    this._onMouseUp = this._onMouseUp.bind(this);
    this._onWheel = this._onWheel.bind(this);
    this._onPointerLockChange = this._onPointerLockChange.bind(this);
    this._onContextMenu = this._onContextMenu.bind(this);
    this._onBlur = this._onBlur.bind(this);

    this._attachListeners();
  }

  _onBlur() {
    this.keys.clear();
    this.tappedKeys.clear();
    this.mouseButtons.clear();
    this.tappedMouseButtons.clear();
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    this.mouseClientX = 0;
    this.mouseClientY = 0;
    this.lastPodClick = null;
    this.podZoomDelta = 0;
    this._isPodView = false;
    if (navigator.keyboard && typeof navigator.keyboard.unlock === 'function') {
      try { navigator.keyboard.unlock(); } catch (e) {}
    }
  }

  _loadBindings() {
    try {
      const saved = localStorage.getItem('iron_horizon_key_bindings');
      if (saved) {
        const parsed = JSON.parse(saved);
        this.bindings = Object.assign({}, DEFAULT_KEY_BINDINGS, parsed);
      }
      const savedThrottle = localStorage.getItem('iron_horizon_throttle_mode');
      if (savedThrottle) this.throttleMode = savedThrottle;
      const savedFlight = localStorage.getItem('iron_horizon_flight_control_mode');
      if (savedFlight) this.flightControlMode = savedFlight;
    } catch (e) {
      // Ignore localStorage errors
    }
  }

  saveBindings() {
    try {
      localStorage.setItem('iron_horizon_key_bindings', JSON.stringify(this.bindings));
      localStorage.setItem('iron_horizon_throttle_mode', this.throttleMode);
      localStorage.setItem('iron_horizon_flight_control_mode', this.flightControlMode);
    } catch (e) {
      // Ignore
    }
  }

  setBinding(action, keys) {
    if (this.bindings[action] !== undefined) {
      this.bindings[action] = Array.isArray(keys) ? keys : [keys];
      this.saveBindings();
    }
  }

  getBinding(action) {
    return this.bindings[action] ? [...this.bindings[action]] : [];
  }

  getBindings() {
    return Object.assign({}, this.bindings);
  }

  resetBindings() {
    this.bindings = Object.assign({}, DEFAULT_KEY_BINDINGS);
    this.throttleMode = 'hold';
    this.flightControlMode = 'mouse_aim';
    this.saveBindings();
  }

  setThrottleMode(mode) {
    if (mode === 'hold' || mode === 'toggle') {
      this.throttleMode = mode;
      this.saveBindings();
    }
  }

  setFlightControlMode(mode) {
    if (mode === 'mouse_aim' || mode === 'direct') {
      this.flightControlMode = mode;
      this.saveBindings();
    }
  }

  _isActionHeld(action) {
    const list = this.bindings[action] || [];
    for (const item of list) {
      if (item.startsWith('Mouse')) {
        const btn = parseInt(item.replace('Mouse', ''), 10);
        if (this.mouseButtons.has(btn)) return true;
      } else {
        if (this.keys.has(item)) return true;
      }
    }
    return false;
  }

  _isActionTapped(action) {
    const list = this.bindings[action] || [];
    for (const item of list) {
      if (item.startsWith('Mouse')) {
        const btn = parseInt(item.replace('Mouse', ''), 10);
        if (this.tappedMouseButtons.has(btn)) return true;
      } else {
        if (this.tappedKeys.has(item)) return true;
      }
    }
    return false;
  }

  _attachListeners() {
    if (typeof window === 'undefined') return;
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('wheel', this._onWheel, { passive: true });
    if (typeof document !== 'undefined') {
      document.addEventListener('pointerlockchange', this._onPointerLockChange);
    }
    if (this.domElement && typeof this.domElement.addEventListener === 'function') {
      this.domElement.addEventListener('contextmenu', this._onContextMenu);
    }
    window.addEventListener('blur', this._onBlur);
  }

  destroy() {
    if (typeof window === 'undefined') return;
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('wheel', this._onWheel);
    if (typeof document !== 'undefined') {
      document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    }
    if (this.domElement && typeof this.domElement.removeEventListener === 'function') {
      this.domElement.removeEventListener('contextmenu', this._onContextMenu);
    }
    window.removeEventListener('blur', this._onBlur);
  }

  _onContextMenu(e) {
    if (this.isEnabled) {
      e.preventDefault();
    }
  }

  _onKeyDown(e) {
    // Call preventDefault for all gameplay bound keys while playing (even on repeat key events)
    if (this.isEnabled) {
      const isBoundKey = e.code === 'Space' || e.code === 'Tab' ||
        e.code.startsWith('Arrow') || e.code.startsWith('Control') ||
        e.code.startsWith('Key') || e.code.startsWith('Digit') ||
        e.code.startsWith('Shift') || e.code === 'Equal' || e.code === 'Minus' ||
        e.code === 'NumpadAdd' || e.code === 'NumpadSubtract';
      if (isBoundKey) {
        e.preventDefault();
      }
    }

    if (this._isPodView) {
      if (e.code === 'Equal' || e.code === 'NumpadAdd') {
        this.podZoomDelta -= 1;
      } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
        this.podZoomDelta += 1;
      } else if (e.code === 'KeyW') {
        this.setThermalMode = 'white_hot';
      } else if (e.code === 'KeyB') {
        this.setThermalMode = 'black_hot';
      }
    } else {
      if (e.code === 'Equal' || e.code === 'NumpadAdd') {
        if (this.callbacks.onCameraDistanceDelta) this.callbacks.onCameraDistanceDelta(+1);
      } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
        if (this.callbacks.onCameraDistanceDelta) this.callbacks.onCameraDistanceDelta(-1);
      }
    }

    if (this.onKeyEvent) {
      let handler = 'DirectInput.pass';
      if (e.code === 'KeyG') handler = 'Unit.toggleGear';
      else if (e.code.startsWith('Shift') || e.code === 'KeyU') handler = 'ChaseCamera.missileCam';
      else if (e.code === 'Equal' || e.code === 'Minus' || e.code === 'NumpadAdd' || e.code === 'NumpadSubtract') handler = 'ChaseCamera.distance';
      else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') handler = 'Aircraft.attitudeRoll';
      else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') handler = 'Aircraft.attitudePitch';
      else if (e.code === 'KeyW' || e.code === 'KeyS') handler = 'DirectInput.throttle';
      else if (e.code === 'KeyA' || e.code === 'KeyD') handler = 'DirectInput.steer';
      else if (e.code === 'Space') handler = 'Weapons.secondaryFire';
      else if (e.code === 'KeyV' || e.code === 'KeyN' || e.code === 'KeyZ') handler = 'TargetingPod';
      else if (e.code === 'Tab') handler = 'TacticalMap';
      else handler = 'DirectInput.boundKey';

      this.onKeyEvent({
        type: 'KEYDOWN',
        code: e.code,
        handler,
        target: 'window',
        consumed: true
      });
    }

    if (e.repeat) return;

    freezeBlackBox.recordEvent({ type: 'KEYDOWN', code: e.code });

    if (e.code === 'Escape') {
      if (this.isPointerLocked) {
        this.exitPointerLock();
      }
      this.callbacks.onEscape();
      return;
    }

    if (e.code === 'ControlLeft' || e.code === 'ControlRight' || e.code === 'KeyQ') {
      this.tappedKeys.add('CycleSecondary');
    }

    this.keys.add(e.code);
    this.tappedKeys.add(e.code);
  }

  _onKeyUp(e) {
    freezeBlackBox.recordEvent({ type: 'KEYUP', code: e.code });
    this.keys.delete(e.code);
  }

  _onMouseDown(e) {
    if (!this.isEnabled) return;

    freezeBlackBox.recordEvent({ type: 'MOUSEDOWN', button: e.button });
    this.mouseButtons.add(e.button);
    this.tappedMouseButtons.add(e.button);

    // In targeting pod view: mouse click designates ground target(s)
    if (this._isPodView) {
      if (e.button === 0) {
        this.lastPodClick = {
          clientX: e.clientX,
          clientY: e.clientY,
          isMulti: Boolean(e.shiftKey || e.ctrlKey)
        };
      }
      return;
    }

    // While tactical map is open, do not trap mouse into pointer lock
    if (this.isMapOpen || (typeof document !== 'undefined' && document.getElementById('screen-tactical-map-modal') && !document.getElementById('screen-tactical-map-modal').classList.contains('hidden'))) {
      return;
    }

    // If in direct control and clicked canvas, request pointer lock
    if (!this.isPointerLocked && (e.button === 0 || e.button === 2)) {
      this.requestPointerLock();
    }
  }

  _onMouseUp(e) {
    freezeBlackBox.recordEvent({ type: 'MOUSEUP', button: e.button });
    this.mouseButtons.delete(e.button);
  }

  _onMouseMove(e) {
    if (!this.isEnabled) return;
    this.mouseClientX = e.clientX;
    this.mouseClientY = e.clientY;

    if (this._isPodView) {
      // In FLIR targeting pod view: pointer lock is released for ground cursor interaction,
      // but mouse movements slew the pod gimbal smoothly over the terrain
      const movX = (e.movementX !== undefined && e.movementX !== 0)
        ? e.movementX
        : (this._lastClientX !== undefined ? (e.clientX - this._lastClientX) : 0);
      const movY = (e.movementY !== undefined && e.movementY !== 0)
        ? e.movementY
        : (this._lastClientY !== undefined ? (e.clientY - this._lastClientY) : 0);
      this._lastClientX = e.clientX;
      this._lastClientY = e.clientY;
      this.mouseDeltaX += movX;
      this.mouseDeltaY += movY;
      return;
    }

    this._lastClientX = e.clientX;
    this._lastClientY = e.clientY;

    if (!this.isPointerLocked) return;
    this.mouseDeltaX += e.movementX || 0;
    this.mouseDeltaY += e.movementY || 0;
  }

  _onWheel(e) {
    if (!this.isEnabled) return;
    const delta = Math.sign(e.deltaY);
    if (this._isPodView) {
      // Mouse wheel in pod view strictly zooms targeting pod
      this.podZoomDelta += delta;
      return;
    }
    // While tactical map is open, mouse wheel zooms map and does NOT switch weapons
    if (this.isMapOpen || (typeof document !== 'undefined' && document.getElementById('screen-tactical-map-modal') && !document.getElementById('screen-tactical-map-modal').classList.contains('hidden'))) {
      return;
    }
    // Phase 2 behavior: mouse wheel strictly cycles weapons; camera distance is fixed (Settings slider only)
    this.weaponCycleDelta += delta;
  }

  _onPointerLockChange() {
    const wasLocked = this.isPointerLocked;
    this.isPointerLocked = (document.pointerLockElement === this.domElement);
    if (wasLocked && !this.isPointerLocked) {
      if (this.callbacks.onPointerLockExit) {
        this.callbacks.onPointerLockExit();
      }
    }
  }

  requestPointerLock() {
    try {
      const p = this.domElement.requestPointerLock();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          // Suppress error when user gesture has not occurred yet
        });
      }
      if (typeof navigator !== 'undefined' && navigator.keyboard && typeof navigator.keyboard.lock === 'function') {
        navigator.keyboard.lock(['ControlLeft', 'ControlRight', 'KeyW', 'KeyQ', 'Space']).catch(() => {});
      }
    } catch (err) {
      // Suppress synchronous error in environments without pointer lock
    }
  }

  exitPointerLock() {
    try {
      if (typeof document !== 'undefined' && document.exitPointerLock) {
        document.exitPointerLock();
      }
    } catch (err) {
      // Suppress error
    }
    if (typeof navigator !== 'undefined' && navigator.keyboard && typeof navigator.keyboard.unlock === 'function') {
      try {
        navigator.keyboard.unlock();
      } catch (e) {}
    }
  }

  setEnabled(val) {
    this.isEnabled = Boolean(val);
    if (!this.isEnabled) {
      this.keys.clear();
      this.tappedKeys.clear();
      this.mouseButtons.clear();
      this.tappedMouseButtons.clear();
      this.mouseDeltaX = 0;
      this.mouseDeltaY = 0;
      this.zoomDelta = 0;
      this.weaponCycleDelta = 0;
      if (this.isPointerLocked) {
        this.exitPointerLock();
      }
    }
  }

  consumeMouseDelta() {
    const dx = this.mouseDeltaX;
    const dy = this.mouseDeltaY;
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    return { dx, dy };
  }

  consumePodClick() {
    const click = this.lastPodClick;
    this.lastPodClick = null;
    return click;
  }

  consumePodZoomDelta() {
    const z = this.podZoomDelta || 0;
    this.podZoomDelta = 0;
    return z;
  }

  setPodView(active) {
    this._isPodView = Boolean(active);
  }

  consumeSetThermalMode() {
    const mode = this.setThermalMode;
    this.setThermalMode = null;
    return mode;
  }

  consumeZoomDelta() {
    const z = this.zoomDelta;
    this.zoomDelta = 0;
    return z;
  }

  consumeWeaponCycleDelta() {
    const d = this.weaponCycleDelta;
    this.weaponCycleDelta = 0;
    return d;
  }

  getCommand(aimInfo = null, isPodView = false, vehicleDomain = null, camYaw = 0, chaseCamera = null) {
    this._isPodView = Boolean(isPodView);
    const isAir = (vehicleDomain === 'air' || vehicleDomain === 'fighter' || vehicleDomain === 'bomber');

    const keyW = this.keys.has('KeyW') || (!isAir && this.keys.has('ArrowUp'));
    const keyS = this.keys.has('KeyS') || (!isAir && this.keys.has('ArrowDown'));
    const keyA = this.keys.has('KeyA') || (!isAir && this.keys.has('ArrowLeft'));
    const keyD = this.keys.has('KeyD') || (!isAir && this.keys.has('ArrowRight'));

    let hasHeadingCommand = false;
    let desiredHeading = null;
    let desiredDirection = null;
    let relativeAngle = null;

    if (isAir) {
      // Aircraft 3D flight control (War Thunder style):
      // W: flies toward 3D direction camera is looking (mouse pulled down -> dives, mouse pulled up -> climbs)
      // D: moves toward right of camera view; A: moves toward left of camera view
      // S: reduces speed / throttle (does NOT steer)
      // Hands-off (no W/A/D): keeps current heading, throttle level remains where it was
      const camFwd = (chaseCamera && typeof chaseCamera.getLookDirection === 'function')
        ? chaseCamera.getLookDirection()
        : (aimInfo && aimInfo.direction ? aimInfo.direction : { x: Math.sin(camYaw), y: 0, z: Math.cos(camYaw) });

      const camRight = (chaseCamera && typeof chaseCamera.getRightDirection === 'function')
        ? chaseCamera.getRightDirection()
        : { x: Math.cos(camYaw), y: 0, z: -Math.sin(camYaw) };

      let dirX = 0;
      let dirY = 0;
      let dirZ = 0;

      if (keyW) {
        dirX += camFwd.x;
        dirY += (camFwd.y !== undefined ? camFwd.y : 0);
        dirZ += camFwd.z;
      }
      if (keyD) {
        dirX += camRight.x;
        dirY += (camRight.y !== undefined ? camRight.y : 0);
        dirZ += camRight.z;
      }
      if (keyA) {
        dirX -= camRight.x;
        dirY -= (camRight.y !== undefined ? camRight.y : 0);
        dirZ -= camRight.z;
      }

      const mag = Math.hypot(dirX, dirY, dirZ);
      if (mag > 0.0001 && (keyW || keyA || keyD)) {
        hasHeadingCommand = true;
        desiredDirection = { x: dirX / mag, y: dirY / mag, z: dirZ / mag };
        desiredHeading = Math.atan2(dirX, dirZ);
        relativeAngle = Math.atan2(keyD ? 1 : (keyA ? -1 : 0), keyW ? 1 : 0);
      }
    } else {
      // Ships & Ground Vehicles: strictly HULL-RELATIVE.
      // W: forward, S: reverse/brake, A: steer left, D: steer right.
      // Mouse only rotates camera and turret/guns.
      hasHeadingCommand = false;
      desiredHeading = null;
      desiredDirection = null;
      relativeAngle = null;
    }

    let throttle = 0;
    if (isAir) {
      if (this.keys.has('KeyW')) throttle += 1;
      if (this.keys.has('KeyS')) throttle -= 1;
    } else {
      if (this._isActionHeld('throttleUp') || this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle += 1;
      if (this._isActionHeld('throttleDown') || this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle -= 1;
    }

    let steer = 0;
    if (isAir) {
      if (this.keys.has('KeyD')) steer += 1;
      if (this.keys.has('KeyA')) steer -= 1;
    } else {
      if (this._isActionHeld('steerRight') || this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer += 1;
      if (this._isActionHeld('steerLeft') || this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer -= 1;
    }

    // Aircraft attitude control via arrow keys (roll around longitudinal axis, pitch nose up/down)
    let arrowRoll = 0;
    if (this.keys.has('ArrowRight')) arrowRoll += 1;
    if (this.keys.has('ArrowLeft')) arrowRoll -= 1;

    let arrowPitch = 0;
    if (this.keys.has('ArrowUp')) arrowPitch += 1;
    if (this.keys.has('ArrowDown')) arrowPitch -= 1;

    // Telegraph step changes for ships (tapped W/S)
    let telegraphDelta = 0;
    if (this._isActionTapped('throttleUp') || this.tappedKeys.has('KeyW') || (!isAir && this.tappedKeys.has('ArrowUp'))) telegraphDelta += 1;
    if (this._isActionTapped('throttleDown') || this.tappedKeys.has('KeyS') || (!isAir && this.tappedKeys.has('ArrowDown'))) telegraphDelta -= 1;

    // Weapon slot selection keys (1 to 9)
    let selectedWeaponSlot = null;
    if (this.tappedKeys.has('Digit1') || this.tappedKeys.has('Numpad1')) selectedWeaponSlot = 1;
    if (this.tappedKeys.has('Digit2') || this.tappedKeys.has('Numpad2')) selectedWeaponSlot = 2;
    if (this.tappedKeys.has('Digit3') || this.tappedKeys.has('Numpad3')) selectedWeaponSlot = 3;
    if (this.tappedKeys.has('Digit4') || this.tappedKeys.has('Numpad4')) selectedWeaponSlot = 4;
    if (this.tappedKeys.has('Digit5') || this.tappedKeys.has('Numpad5')) selectedWeaponSlot = 5;
    if (this.tappedKeys.has('Digit6') || this.tappedKeys.has('Numpad6')) selectedWeaponSlot = 6;
    if (this.tappedKeys.has('Digit7') || this.tappedKeys.has('Numpad7')) selectedWeaponSlot = 7;
    if (this.tappedKeys.has('Digit8') || this.tappedKeys.has('Numpad8')) selectedWeaponSlot = 8;
    if (this.tappedKeys.has('Digit9') || this.tappedKeys.has('Numpad9')) selectedWeaponSlot = 9;

    const deployFlares = this._isActionTapped('deployFlares') || this.tappedKeys.has('KeyX');
    const reload = this._isActionTapped('reload') || this.tappedKeys.has('KeyR');
    const switchAam = this._isActionTapped('switchAam') || this.tappedKeys.has('KeyR');
    const ability1 = this._isActionTapped('ability1') || deployFlares;
    const ability2 = this._isActionTapped('ability2') || this.tappedKeys.has('KeyZ') || this.tappedKeys.has('KeyE');
    const ability3 = this._isActionTapped('ability3') || this.tappedKeys.has('KeyY');
    const radarLock = this._isActionTapped('radarLock') || this.tappedKeys.has('KeyT') || this.tappedKeys.has('KeyF');
    const dropAirToGround = this._isActionTapped('dropAirToGround') || this.tappedKeys.has('KeyB') || this.tappedMouseButtons.has(1);
    const toggleGear = this._isActionTapped('toggleGear') || this.tappedKeys.has('KeyG');
    const togglePod = this._isActionTapped('togglePod') || this.tappedKeys.has('KeyV');
    const toggleThermal = this._isActionTapped('toggleThermal') || this.tappedKeys.has('KeyN');
    const setThermalMode = this.consumeSetThermalMode();
    const cyclePodZoom = this._isActionTapped('cyclePodZoom');
    const lockPodTarget = this._isActionTapped('lockPodTarget') || this.tappedKeys.has('KeyT') || this.tappedKeys.has('KeyF');
    const tacticalMap = this._isActionTapped('tacticalMap') || this.tappedKeys.has('Tab');
    const holdMissileCam = this._isActionHeld('missileCam') || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('KeyU');
    const weaponCycleDelta = this.consumeWeaponCycleDelta();

    const primaryFire = this._isActionHeld('primaryFire') || this.mouseButtons.has(0);
    const secondaryFire = this._isActionHeld('secondaryFire') || this.keys.has('Space');
    const cycleSecondary = this._isActionTapped('cycleSecondary') || this.tappedKeys.has('CycleSecondary');
    const fire = primaryFire; // Backwards compatibility
    const sightMode = this._isActionHeld('aimSight') || this.mouseButtons.has(2);
    const recenterCamera = this._isActionTapped('recenterCamera') || this.tappedKeys.has('KeyC');
    const freeLook = true; // Mouse always acts as free-orbit / free-look across all vehicles
    const brake = (this.keys.has('KeyS') || this._isActionHeld('throttleDown')) && !(this.keys.has('KeyW') || this._isActionHeld('throttleUp'));

    this.tappedKeys.clear();
    this.tappedMouseButtons.clear();

    const effThrottle = this.isMapOpen ? 0 : throttle;
    const effSteer = this.isMapOpen ? 0 : steer;
    const effBrake = this.isMapOpen ? false : brake;
    const effFire = this.isMapOpen ? false : fire;
    const effPrimaryFire = this.isMapOpen ? false : primaryFire;
    const effSecondaryFire = this.isMapOpen ? false : secondaryFire;

    return {
      throttle: effThrottle,
      steer: effSteer,
      brake: effBrake,
      keyW: this.isMapOpen ? false : keyW,
      keyS: this.isMapOpen ? false : keyS,
      keyA: this.isMapOpen ? false : keyA,
      keyD: this.isMapOpen ? false : keyD,
      hasHeadingCommand: this.isMapOpen ? false : hasHeadingCommand,
      desiredHeading,
      desiredDirection,
      camYaw,
      relativeAngle,
      recenterCamera,
      arrowRoll: this.isMapOpen ? 0 : arrowRoll,
      arrowPitch: this.isMapOpen ? 0 : arrowPitch,
      fire: effFire,
      primaryFire: effPrimaryFire,
      secondaryFire: effSecondaryFire,
      cycleSecondary,
      reload,
      switchAam,
      radarLock,
      ability1,
      ability2,
      ability3,
      dropAirToGround,
      toggleGear,
      togglePod,
      toggleThermal,
      setThermalMode,
      cyclePodZoom,
      lockPodTarget,
      tacticalMap,
      holdMissileCam,
      sightMode,
      freeLook,
      deployFlares,
      telegraphDelta,
      selectedWeaponSlot,
      selectedShellIndex: selectedWeaponSlot,
      weaponCycleDelta,
      throttleMode: this.throttleMode,
      flightControlMode: this.flightControlMode,
      isPodView: Boolean(isPodView),
      aimPoint: aimInfo ? aimInfo.point : null,
      aimDirection: aimInfo ? aimInfo.direction : null
    };
  }
}
