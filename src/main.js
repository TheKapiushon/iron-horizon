import * as THREE from 'three';
import { GameState } from './core/gameState.js';
import { GameRenderer } from './render/renderer.js';
import { EnemyAI } from './ai/enemyAI.js';
import { UIOverlay } from './ui/hud.js';
import { MenuManager } from './ui/menuManager.js';
import { i18n } from './ui/i18n.js';
import { soundManager } from './ui/audio.js';
import { NetworkManager } from './net/networkManager.js';
import { DirectInputManager } from './render/directInput.js';
import { DirectControlHud } from './ui/directControlHud.js';
import { TuningPanel } from './ui/tuningPanel.js';
import { TacticalMap } from './ui/tacticalMap.js';
import { InputDebugOverlay } from './ui/inputDebugOverlay.js';
import { GroundDebugOverlay } from './render/groundDebugOverlay.js';
import { navGrid } from './ai/navGrid.js';
import { freezeBlackBox } from './core/freezeBlackBox.js';
import { modelLoader } from './render/modelLoader.js';
import { ModelAnimationManager } from './render/modelAnimationManager.js';
import { MODEL_CONFIG, MODEL_CATALOG } from './render/modelConfig.js';

// Initialize Game Engine Architecture & Freeze Flight Data Recorder
freezeBlackBox.init();

const urlParams = new URLSearchParams(window.location.search);
const isModelLab = urlParams.get('lab') === '1' || urlParams.has('lab');
const isMapLab = urlParams.get('maplab') === '1' || urlParams.has('maplab');
const isCarrierLab = urlParams.get('carrierlab') === '1' || urlParams.has('carrierlab');

if (isModelLab) {
  const container = document.getElementById('game-container');
  const uiContainer = document.getElementById('ui-container');
  if (uiContainer) uiContainer.style.display = 'none';

  import('./render/modelLab.js').then(({ initModelLab }) => {
    const lab = initModelLab(container);
    window.__ironHorizon = {
      THREE,
      modelLoader,
      modelAnimationManager: ModelAnimationManager,
      modelConfig: MODEL_CONFIG,
      modelCatalog: MODEL_CATALOG,
      modelLab: lab
    };
  });
} else if (isMapLab) {
  const container = document.getElementById('game-container');
  const uiContainer = document.getElementById('ui-container');
  if (uiContainer) uiContainer.style.display = 'none';

  import('./render/mapLab.js').then(({ initMapLab }) => {
    const lab = initMapLab(container);
    window.__ironHorizon = {
      THREE,
      mapLab: lab
    };
  });
} else if (isCarrierLab) {
  const container = document.getElementById('game-container');
  const uiContainer = document.getElementById('ui-container');
  if (uiContainer) uiContainer.style.display = 'none';

  import('./render/carrierLab.js').then(({ initCarrierLab }) => {
    const lab = initCarrierLab(container);
    window.__ironHorizon = {
      THREE,
      carrierLab: lab
    };
  });
} else {
  runGame();
}

function runGame() {
const gameState = new GameState();
const container = document.getElementById('game-container');
const uiContainer = document.getElementById('ui-container');

const renderer = new GameRenderer(container);
const enemyAI = new EnemyAI();
const uiOverlay = new UIOverlay(uiContainer);
const networkManager = new NetworkManager();
const directControlHud = new DirectControlHud(uiContainer);
const tuningPanel = new TuningPanel(uiContainer);
const tacticalMap = new TacticalMap({ wrapper: uiContainer });
const inputDebugOverlay = new InputDebugOverlay(uiContainer);
const groundDebugOverlay = new GroundDebugOverlay(uiContainer, renderer.scene);
directControlHud.tacticalMap = tacticalMap;
window.tacticalMap = tacticalMap;

// Simulation State
let isSimulationPaused = true; // Paused while on Main Menu
let lastSnapshotSendTime = 0;
let activeCommand = null;

// Stage 2 Camera & Quick Switch Settings
let quickSwitchEnabled = localStorage.getItem('iron_horizon_quick_switch') === 'true';
const initialCamDist = parseFloat(localStorage.getItem('iron_horizon_cam_dist') || '1.0');
const initialMouseSens = parseFloat(localStorage.getItem('iron_horizon_mouse_sens') || '1.0');
const initialInvertY = localStorage.getItem('iron_horizon_invert_y') === 'true';
renderer.chaseCamera.setCameraSettings({
  distanceScale: initialCamDist,
  sensitivityScale: initialMouseSens,
  invertY: initialInvertY
});

function activatePlayerVehicle(unit) {
  if (!unit) return;
  // Hand off previously controlled vehicle to AI
  const prevUnit = gameState.getSelectedUnit();
  if (prevUnit && prevUnit.id !== unit.id) {
    prevUnit.setDirectControlled(false);
    prevUnit.aiControlled = true;
  }

  gameState.selectUnit(unit.id);
  unit.setDirectControlled(true);
  unit.aiControlled = false;
  unit.isHumanControlled = true;

  directInput.setEnabled(true);
  directControlHud.setVisible(true);
  renderer.setDirectUnit(unit);
  container.classList.add('in-battle');
  directInput.requestPointerLock();
}

const directInput = new DirectInputManager(renderer.renderer.domElement, {
  onEscape: () => {
    if (menuManager.currentScreen === 'GAME') {
      menuManager.togglePause(true);
    }
  },
  onPointerLockExit: () => {
    if (tacticalMap.isOpen() || inputDebugOverlay.isOpen || (tuningPanel && tuningPanel.isOpen) || (renderer.chaseCamera && renderer.chaseCamera.isPodView)) {
      return; // Do not pause simulation when UI overlays/map/pod view take pointer focus
    }
    if (menuManager.currentScreen === 'GAME' && !menuManager.endScreenShown) {
      menuManager.togglePause(true);
    }
  },
  onCameraDistanceDelta: (delta) => {
    if (renderer && renderer.chaseCamera) {
      const newScale = renderer.chaseCamera.adjustDistanceScale(delta * 0.08);
      if (menuManager) {
        menuManager.camDistance = newScale;
        const slider = document.querySelector('#cam-distance-slider');
        if (slider) slider.value = Math.round(newScale * 100);
        const valDisplay = document.querySelector('#cam-distance-val');
        if (valDisplay) valDisplay.textContent = `${Math.round(newScale * 100)}%`;
      }
      try {
        localStorage.setItem('iron_horizon_cam_distance', newScale.toFixed(2));
      } catch (e) {}
    }
  }
});

tacticalMap.directInput = directInput;
inputDebugOverlay.directInput = directInput;

// Hook key events for F1 Input Debug Overlay
directInput.onKeyEvent = (ev) => {
  inputDebugOverlay.recordEvent(ev);
};

// Canvas click re-engages pointer lock during active battle
renderer.renderer.domElement.addEventListener('click', () => {
  if (menuManager.currentScreen === 'GAME' && !isSimulationPaused && !tuningPanel.isOpen) {
    directInput.requestPointerLock();
  }
});

// F4 Live Physics Tuning Panel toggle
window.addEventListener('keydown', (e) => {
  if (e.key === 'F4') {
    e.preventDefault();
    const activeUnit = gameState.getUnits().find(u => u.selected && u.health > 0) ||
      gameState.getUnits().find(u => u.team === 'player' && u.health > 0);
    tuningPanel.toggle(activeUnit);
  }
});

// Initialize Menu Manager with Network Integration
const menuManager = new MenuManager(uiContainer, {
  networkManager,
  gameState,
  onStartGame: async ({ playerCount, difficulty, chosenVehicle, spawnPointId, spawnMode, mapId, timeOfDay, weather, faction, enemyFaction, loadout }) => {
    networkManager.destroy(); // Offline / local mode
    uiOverlay.setNetworkInfo(null);
    uiOverlay.setLocalSlotId(1);
    isSimulationPaused = false;
    uiOverlay.setVisible(true);

    if (faction) gameState.playerFaction = faction;
    if (enemyFaction) gameState.enemyFaction = enemyFaction;

    if (renderer && renderer.controls) {
      renderer.controls.autoRotate = false;
    }

    // Set Map
    const targetMap = mapId || 'desert_outpost';
    gameState.setMap(targetMap);
    await renderer.loadMap(targetMap);
    navGrid.initGrid(targetMap);

    // Apply Time of Day & Weather
    renderer.setEnvironment(timeOfDay || 'noon', weather || 'clear');

    // Pre-warming shaders and effects with loading indicator
    let prewarmEl = document.createElement('div');
    prewarmEl.id = 'iron-prewarm-loader';
    prewarmEl.style.cssText = `
      position: fixed;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      background: rgba(15, 23, 42, 0.92);
      border: 1px solid #38bdf8;
      border-radius: 8px;
      padding: 16px 28px;
      color: #38bdf8;
      font-family: 'Chakra Petch', 'Share Tech Mono', sans-serif;
      font-size: 16px;
      letter-spacing: 1px;
      z-index: 100000;
      box-shadow: 0 0 30px rgba(56, 189, 248, 0.4);
      display: flex;
      align-items: center;
      gap: 12px;
    `;
    prewarmEl.innerHTML = `<span style="font-size:20px;">⚙️</span> <span>Preparing effects & shaders...</span>`;
    document.body.appendChild(prewarmEl);

    try {
      await renderer.prewarmEffects(gameState);
      soundManager.primeAudio();
    } catch (e) {
      console.warn('[Prewarm Error]', e);
    } finally {
      if (prewarmEl && prewarmEl.parentNode) prewarmEl.parentNode.removeChild(prewarmEl);
    }

    enemyAI.startNewMatch({ difficultyId: difficulty }, gameState);

    // Select chosen vehicle or spawn if needed (supports fighter, bomber, tank, ship, sam_medium, sam_long)
    let playerUnit = null;
    if (chosenVehicle) {
      if (spawnPointId) {
        playerUnit = gameState.spawnPlayerVehicle({
          vehicleType: chosenVehicle,
          spawnPointId,
          spawnMode,
          faction: gameState.playerFaction,
          loadout
        });
      } else {
        playerUnit = gameState.getUnits().find(u => u.team === 'player' && u.type === chosenVehicle && u.health > 0);
        if (!playerUnit) {
          playerUnit = gameState.spawnPlayerVehicle({
            vehicleType: chosenVehicle,
            spawnPointId,
            spawnMode,
            faction: gameState.playerFaction,
            loadout
          });
        }
      }
    }
    if (!playerUnit) {
      playerUnit = gameState.getUnits().find(u => u.team === 'player' && u.health > 0);
    }
    if (playerUnit) {
      activatePlayerVehicle(playerUnit);
    }
  },
  onStartMultiplayerMatch: ({ isHost, slotId, config }) => {
    isSimulationPaused = false;
    uiOverlay.setVisible(true);
    uiOverlay.setLocalSlotId(slotId);
    const roleTag = isHost ? 'HOST' : 'CLIENT';
    uiOverlay.setNetworkInfo(`ONLINE 20Hz • ROOM: ${networkManager.roomCode} • ${roleTag} (P${slotId})`);

    if (isHost) {
      // Host initializes match composition
      enemyAI.startNewMatch({ difficultyId: config ? config.difficulty : 'medium' }, gameState);
      // Mark client unit(s) as human-controlled so AI doesn't override them
      gameState.getUnits().forEach(u => {
        if (u.slotId !== 1) {
          u.isHumanControlled = true;
          u.aiControlled = false;
        }
      });
      const myUnit = gameState.getUnits().find(u => u.slotId === 1 && u.health > 0);
      if (myUnit) {
        activatePlayerVehicle(myUnit);
      }
    } else {
      // Client selects their initial unit
      const myUnit = gameState.getUnits().find(u => (u.slotId === slotId || u.team === 'enemy') && u.health > 0);
      if (myUnit) {
        activatePlayerVehicle(myUnit);
      }
    }
  },
  onRestart: async ({ playerCount, difficulty, chosenVehicle, mapId, timeOfDay, weather }) => {
    isSimulationPaused = false;
    menuManager.hideVehicleDestroyed();
    uiOverlay.setVisible(true);

    const targetMap = mapId || 'desert_outpost';
    gameState.setMap(targetMap);
    await renderer.loadMap(targetMap);
    navGrid.initGrid(targetMap);

    renderer.setEnvironment(timeOfDay || 'noon', weather || 'clear');
    renderer.resetMatch();
    directControlHud.reset();

    enemyAI.startNewMatch({ difficultyId: difficulty }, gameState);

    const vehicleToSpawn = chosenVehicle || menuManager.chosenVehicle || 'tank';
    let playerUnit = gameState.getUnits().find(u => u.team === 'player' && u.type === vehicleToSpawn && u.health > 0);
    if (!playerUnit) {
      playerUnit = gameState.respawnPlayerUnit(vehicleToSpawn);
    }
    if (!playerUnit) {
      playerUnit = gameState.getUnits().find(u => u.team === 'player' && u.health > 0);
    }
    if (playerUnit) {
      activatePlayerVehicle(playerUnit);
    }

    container.classList.add('in-battle');
    directInput.requestPointerLock();
    soundManager.resumeAudio();
    lastTime = performance.now();
    accumulator = 0;
  },
  onPauseToggle: (paused) => {
    const isMultiplayerActive = Boolean(networkManager && networkManager.isMatchRunning && networkManager.isOnlineCapable());
    if (!isMultiplayerActive) {
      isSimulationPaused = paused;
    }
    if (paused) {
      container.classList.remove('in-battle');
      directInput.exitPointerLock();
      soundManager.pauseAudio();
    } else {
      container.classList.add('in-battle');
      directInput.requestPointerLock();
      soundManager.resumeAudio();
      lastTime = performance.now();
      accumulator = 0;
    }
  },
  onReleasePointerLock: () => {
    container.classList.remove('in-battle');
    directInput.exitPointerLock();
  },
  onQuitToMenu: () => {
    isSimulationPaused = false;
    menuManager.hideVehicleDestroyed();
    container.classList.remove('in-battle');
    directInput.setEnabled(false);
    directInput.exitPointerLock();
    renderer.resetMatch();
    directControlHud.reset();
    renderer.setAtmosphereMode('dusk');
    soundManager.stopWeatherAmbience();
    soundManager.startMenuAmbience();
    uiOverlay.setVisible(false);
    directControlHud.setVisible(false);
    if (renderer && renderer.controls) {
      renderer.controls.autoRotate = true;
      renderer.controls.autoRotateSpeed = 0.22;
    }
  },
  onQualityChange: (level) => {
    renderer.setQuality(level);
  },
  onCameraSettingsChange: (settings) => {
    renderer.chaseCamera.setCameraSettings(settings);
    if (settings.quickSwitch !== undefined) {
      quickSwitchEnabled = settings.quickSwitch;
    }
    if (settings.throttleMode !== undefined) {
      directInput.setThrottleMode(settings.throttleMode);
    }
    if (settings.flightControlMode !== undefined) {
      directInput.setFlightControlMode(settings.flightControlMode);
    }
  }
});

menuManager.onModalStateChange = (isOpen) => {
  if (directControlHud && typeof directControlHud.setModalOpen === 'function') {
    directControlHud.setModalOpen(isOpen);
  }
};

// Start with Main Menu visible, HUD hidden, and dark dusk military atmosphere
uiOverlay.setVisible(false);
renderer.setAtmosphereMode('dusk');
if (renderer && renderer.controls) {
  renderer.controls.autoRotate = true;
  renderer.controls.autoRotateSpeed = 0.22;
}

// Background ambient 3D scene display
enemyAI.startNewMatch({}, gameState);

// Network Event Handlers: Clients send only control inputs (throttle, steering, aim, fire, weapon switch)
networkManager.on('player_action', ({ slotId, actionType, data }) => {
  if (actionType === 'control_input' && data) {
    const unit = gameState.getUnits().find(u => u.slotId === slotId && u.health > 0);
    if (unit) {
      gameState.applyDirectCommand(unit.id, data);
    }
  }
});

// Disconnects: if a player drops, their vehicle is handed over to the AI
networkManager.on('player_disconnected', ({ slotId }) => {
  console.warn(`[Network] Player slot ${slotId} disconnected. Handing over vehicle to AI.`);
  const handedOver = gameState.handoverPlayerUnitsToAI(slotId);
  uiOverlay.setNetworkInfo(`⚠️ P${slotId} DROPPED • AI CONTROLLING ${handedOver} VEHICLES`);
});

// Client receives 20Hz authoritative snapshot from host
networkManager.on('snapshot', (snapshot) => {
  gameState.applySnapshot(snapshot, 0.4);
});

networkManager.on('host_disconnected', () => {
  alert(i18n.lang === 'fa' ? 'ارتباط با میزبان قطع شد.' : 'Host disconnected.');
  menuManager.quitToMenu();
});

window.THREE = THREE;
window.__menuManager = menuManager;
window.__i18n = i18n;

// Expose on window for runtime testing & telemetry
window.__ironHorizon = {
  THREE,
  gameState,
  renderer,
  enemyAI,
  navGrid,
  uiOverlay,
  menuManager,
  networkManager,
  i18n,
  soundManager,
  getFps: () => uiOverlay.getFps(),
  getRenderInfo: () => renderer.lastRenderInfo || renderer.renderer.info.render,
  getUnits: () => gameState.getUnits(),
  spawnUnit: (type, team = 'player', x = 0, z = 0, heading = 0) => gameState.spawnUnit(type, team, x, z, heading),
  getProjectiles: () => gameState.getProjectiles(),
  getSelectedUnit: () => gameState.getSelectedUnit(),
  selectUnit: (id) => {
    const sel = gameState.getUnitById(id);
    if (sel) {
      activatePlayerVehicle(sel);
    }
  },
  getTerrainAt: (x, z) => gameState.getTerrainAt(x, z),
  startNewMatch: (options) => enemyAI.startNewMatch(options, gameState),
  getAiMatchInfo: () => enemyAI.getMatchInfo(),
  getAiDebugTelemetry: () => enemyAI.getDebugTelemetry(),
  toggleAiDebug: () => uiOverlay.toggleDebugOverlay(),
  setLanguage: (lang) => i18n.setLanguage(lang),
  setQuality: (level) => renderer.setQuality(level),
  triggerGameOver: (isVictory, stats) => menuManager.triggerGameOver(isVictory, stats),
  // Vehicle Combat Hooks
  getControlMode: () => 'direct',
  directInput,
  directControlHud,
  tuningPanel,
  inputDebugOverlay,
  groundDebugOverlay,
  toggleGroundDebug: () => groundDebugOverlay.toggle(),
  modelLoader,
  modelAnimationManager: ModelAnimationManager,
  modelConfig: MODEL_CONFIG,
  modelCatalog: MODEL_CATALOG,
  chaseCamera: renderer.chaseCamera,
  getAimInfo: () => renderer.getAimInfo(),
  // Multiplayer Testing Hooks
  createRoom: (code) => networkManager.createRoom(code),
  joinRoom: (code) => networkManager.joinRoom(code),
  startMultiplayerMatch: (config) => menuManager.startMultiplayerGame(config),
  // Match Loop & Effects Hooks
  respawnPlayer: (type) => {
    const newUnit = gameState.respawnPlayerUnit(type);
    if (newUnit) {
      activatePlayerVehicle(newUnit);
    }
    return newUnit;
  },
  setEffectsQuality: (q) => renderer.setEffectsQuality(q),
  getMatchTickets: () => gameState.teamTickets,
  getMatchStats: () => gameState.stats,
  triggerMatchEnd: (res) => gameState.triggerMatchEnd(res),
  // Base & Spawn Selection Hooks (War Thunder Style)
  baseManager: gameState.baseManager,
  getBases: (team) => gameState.getBases(team),
  getSpawnPoints: (vehicleType, team) => gameState.getSpawnPoints(vehicleType, team),
  getBaseStructures: (team) => gameState.getBaseStructures(team),
  damageStructure: (id, amount, attacker) => gameState.damageStructure(id, amount, attacker),
  getTacticalMapData: () => gameState.getTacticalMapData(),
  spawnPlayerVehicle: (options) => gameState.spawnPlayerVehicle(options),
  showSpawnSelection: (options) => menuManager.showSpawnSelection(options),
  tacticalMap
};
window.game = window.__ironHorizon;

// Fixed Timestep Simulation Settings
const FIXED_TIMESTEP = 1 / 60; // 60 Hz deterministic simulation rate
const MAX_ACCUMULATION = 0.2; // Prevent spiral of death on long freezes
let accumulator = 0;
let lastTime = performance.now();
let lastRenderTime = performance.now();
let errorPanelTimer = null;
const loggedSystemErrors = new Map();

// Pause simulation & rendering when browser tab is inactive to eliminate laptop heat and battery drain
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (soundManager && soundManager.stopFlightAudio) {
      soundManager.stopFlightAudio();
    }
  } else {
    lastTime = performance.now();
    lastRenderTime = performance.now();
    accumulator = 0;
  }
});

function logSystemError(systemName, err) {
  const errMessage = err?.message || String(err);
  const errStack = err?.stack || '';
  const dedupeKey = `${systemName}:${errMessage}`;
  const now = performance.now();
  const lastTime = loggedSystemErrors.get(dedupeKey) || 0;

  // Log once every 5 seconds per unique error to avoid console flooding while remaining fully visible
  if (now - lastTime > 5000) {
    loggedSystemErrors.set(dedupeKey, now);
    console.error(`[IronHorizon Exception][${systemName}] ${errMessage}`, errStack ? `\nStack:\n${errStack}` : '');
    showRuntimeError(`[${systemName}] ${errMessage}`);
  }
}

function showRuntimeError(msg) {
  let panel = document.getElementById('iron-runtime-error-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'iron-runtime-error-panel';
    panel.style.cssText = `
      position: fixed;
      top: 12px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(185, 28, 28, 0.92);
      color: #fff;
      font-family: monospace;
      font-size: 12px;
      padding: 6px 16px;
      border-radius: 4px;
      border: 1px solid #fca5a5;
      box-shadow: 0 4px 12px rgba(0,0,0,0.5);
      z-index: 999999;
      pointer-events: none;
      transition: opacity 0.3s ease;
    `;
    document.body.appendChild(panel);
  }
  panel.textContent = `⚠️ Runtime Alert: ${msg}`;
  panel.style.opacity = '1';
  if (errorPanelTimer) clearTimeout(errorPanelTimer);
  errorPanelTimer = setTimeout(() => {
    if (panel) panel.style.opacity = '0';
  }, 4000);
}

function gameLoop(currentTime) {
  // ARCHITECTURAL FIX 1: Schedule next frame at the TOP so errors never stop the animation loop
  requestAnimationFrame(gameLoop);

  // Tab Visibility Check: Pause rendering and simulation completely when hidden
  if (document.hidden) {
    lastTime = performance.now();
    lastRenderTime = performance.now();
    accumulator = 0;
    return;
  }

  // Target FPS Cap: 60 FPS (or 30 FPS in Battery-Saver mode)
  const targetFps = (renderer && renderer.targetFps) || 60;
  const minInterval = (1000 / targetFps) - 1.5; // Epsilon prevents stutter on matching display refresh
  if (currentTime - lastRenderTime < minInterval) {
    return;
  }
  lastRenderTime = currentTime;

  freezeBlackBox.setPhase('FRAME_START');
  const frameStartTime = performance.now();
  const frameTime = Math.min((currentTime - lastTime) / 1000, MAX_ACCUMULATION);
  lastTime = currentTime;

  const selectedUnit = gameState.getSelectedUnit();

  // 1. INPUT & DIRECT CONTROL SYSTEM
  try {
    if (!isSimulationPaused) {
      freezeBlackBox.setPhase('INPUT_PROCESS');
      // Process Vehicle Control Input before simulation step
      if (selectedUnit && selectedUnit.health > 0) {
        // 1. Mouse delta for camera orbit (free look for ALL vehicles; ignored while following missile/weapon)
        const { dx, dy } = directInput.consumeMouseDelta();
        renderer.chaseCamera.handleMouseDelta(dx, dy);

        // 2. Aim raycasting information from camera
        const aimInfo = renderer.getAimInfo();
        const isPod = Boolean(renderer.chaseCamera && renderer.chaseCamera.isPodView);
        const vDomain = selectedUnit ? (selectedUnit.domain || selectedUnit.type || selectedUnit.baseClass) : null;
        const camYaw = renderer.chaseCamera ? renderer.chaseCamera.yaw : 0;
        activeCommand = directInput.getCommand(aimInfo, isPod, vDomain, camYaw, renderer.chaseCamera);
        renderer.sightModeActive = activeCommand.sightMode;

        // Recenter camera behind vehicle (KeyC)
        if (activeCommand.recenterCamera && renderer.chaseCamera) {
          renderer.chaseCamera.recenter(selectedUnit.heading);
        }

        // Targeting Pod & Weapon Camera Handling
        const isAirVehicle = selectedUnit && (selectedUnit.domain === 'air' || selectedUnit.baseClass === 'fighter' || selectedUnit.baseClass === 'bomber' || selectedUnit.type === 'fighter' || selectedUnit.type === 'bomber');
        if (activeCommand.toggleGear && isAirVehicle) {
          selectedUnit.toggleGear();
          activeCommand.toggleGear = false;
        }
        if (activeCommand.togglePod && (selectedUnit.type === 'fighter' || selectedUnit.type === 'bomber' || selectedUnit.baseClass === 'fighter' || selectedUnit.baseClass === 'bomber')) {
          renderer.chaseCamera.togglePodView(selectedUnit);
        }
        if (activeCommand.setThermalMode) {
          renderer.chaseCamera.setPodThermalMode(activeCommand.setThermalMode);
        }
        if (activeCommand.toggleThermal) {
          renderer.chaseCamera.togglePodThermal();
        }
        if (activeCommand.cyclePodZoom) {
          renderer.chaseCamera.cyclePodZoom();
        }
        if (activeCommand.lockPodTarget && renderer.chaseCamera.isPodView) {
          renderer.chaseCamera.lockPodTarget(selectedUnit, [renderer.activeTerrainObject || renderer.terrainMesh, renderer.sea.mesh, renderer.unitGroup], gameState);
        }
        if (activeCommand.tacticalMap) {
          const isAircraft = selectedUnit && (
            selectedUnit.domain === 'air' ||
            selectedUnit.baseClass === 'fighter' ||
            selectedUnit.type === 'fighter' ||
            selectedUnit.baseClass === 'bomber' ||
            selectedUnit.type === 'bomber'
          );
          if (isAircraft) {
            renderer.chaseCamera.toggleAircraftFlirPod(selectedUnit, directInput, gameState, tacticalMap);
          } else {
            tacticalMap.toggle(gameState, selectedUnit, directInput);
          }
        }
        if (renderer.chaseCamera && renderer.chaseCamera.isPodView) {
          if (directInput.mouseClientX !== undefined && directInput.mouseClientY !== undefined) {
            renderer.chaseCamera.updatePodHoverTarget(directInput.mouseClientX, directInput.mouseClientY, gameState, selectedUnit);
          }
          const clickInfo = directInput.consumePodClick();
          if (clickInfo) {
            renderer.chaseCamera.handlePodClick(clickInfo.clientX, clickInfo.clientY, clickInfo.isMulti, gameState, selectedUnit);
          }
          const zoomDelta = directInput.consumePodZoomDelta();
          if (zoomDelta !== 0) {
            renderer.chaseCamera.handleZoomDelta(zoomDelta, selectedUnit);
          }
        }
        renderer.chaseCamera.setMissileCamHold(activeCommand.holdMissileCam, gameState, selectedUnit);

        // Optional quick vehicle switch (keys 1-5, when enabled in settings)
        if (quickSwitchEnabled && activeCommand.selectedWeaponSlot && activeCommand.selectedWeaponSlot >= 1 && activeCommand.selectedWeaponSlot <= 5) {
          const slotIdx = activeCommand.selectedWeaponSlot - 1;
          const livingFriendly = gameState.getUnits().filter(u => u.team === 'player' && u.health > 0);
          if (livingFriendly[slotIdx] && livingFriendly[slotIdx].id !== selectedUnit.id) {
            activatePlayerVehicle(livingFriendly[slotIdx]);
          }
        }

        // 4. Pass command object to core simulation or network host
        if (networkManager.mode === 'client') {
          networkManager.dispatchAction('control_input', activeCommand);
        } else {
          gameState.applyDirectCommand(selectedUnit.id, activeCommand);
        }
      } else {
        renderer.sightModeActive = false;
      }
    }
  } catch (inputErr) {
    logSystemError('INPUT_SYSTEM', inputErr);
  }

  // 2. SIMULATION: PHYSICS, MOVEMENT & TACTICAL AI
  if (!isSimulationPaused && (networkManager.mode === 'host' || networkManager.mode === 'offline')) {
    accumulator += frameTime;
    let subSteps = 0;
    while (accumulator >= FIXED_TIMESTEP && subSteps < 5) {
      // 2a. Physics, movement, weapons & projectiles
      try {
        freezeBlackBox.setPhase('SIM_STEP_PHYSICS');
        gameState.update(FIXED_TIMESTEP);
      } catch (simPhysErr) {
        logSystemError('PHYSICS_MOVEMENT_SYSTEM', simPhysErr);
      }

      // 2b. Tactical AI decision tree & navigation
      try {
        freezeBlackBox.setPhase('SIM_STEP_AI');
        enemyAI.update(FIXED_TIMESTEP, gameState);
      } catch (aiErr) {
        logSystemError('AI_SYSTEM', aiErr);
      }

      accumulator -= FIXED_TIMESTEP;
      subSteps++;
    }
    if (accumulator > FIXED_TIMESTEP * 2) {
      accumulator = 0; // Prune excessive accumulation
    }

    // 2c. Network Snapshot Broadcast (20Hz)
    try {
      freezeBlackBox.setPhase('NETWORK_SNAPSHOT');
      if (networkManager.mode === 'host' && networkManager.isMatchRunning) {
        if (currentTime - lastSnapshotSendTime >= 50) {
          lastSnapshotSendTime = currentTime;
          networkManager.sendStateSnapshot(gameState.getSnapshot());
        }
      }
    } catch (netErr) {
      logSystemError('NETWORK_SYSTEM', netErr);
    }

    // 2d. Match Rules & Progression (Victory / Defeat / Tactical Respawn)
    try {
      freezeBlackBox.setPhase('MATCH_RULES');
      if (menuManager.currentScreen === 'GAME' && !menuManager.endScreenShown) {
        if (gameState.matchEnded || gameState.teamTickets.player <= 0 || gameState.teamTickets.enemy <= 0) {
          const isVictory = gameState.teamTickets.enemy <= 0 || gameState.matchResult === 'VICTORY';
          menuManager.triggerGameOver(isVictory, {
            duration: gameState.matchDuration,
            unitsLost: gameState.playerLostCount,
            enemiesDestroyed: gameState.enemyLostCount,
            killsAir: (gameState.stats && gameState.stats.killsAir) || 0,
            killsGround: (gameState.stats && gameState.stats.killsGround) || 0,
            killsSea: (gameState.stats && gameState.stats.killsSea) || 0,
            shotsFired: (gameState.stats && gameState.stats.shotsFired) || 0,
            shotsHit: (gameState.stats && gameState.stats.shotsHit) || 0,
            damageDealt: (gameState.stats && gameState.stats.damageDealt) || 0,
            totalScore: (gameState.stats && gameState.stats.totalScore) || 0
          });
        } else {
          const playerUnit = gameState.getSelectedUnit() || gameState.getUnits().find(u => u.team === 'player' && u.health > 0);
          if (!playerUnit || playerUnit.health <= 0) {
            if (gameState.teamTickets.player > 0) {
              menuManager.showVehicleDestroyed(gameState.teamTickets.player, (selectedVehicleType, spawnPointId, spawnMode) => {
                menuManager.hideVehicleDestroyed();
                const newUnit = gameState.spawnPlayerVehicle({
                  vehicleType: selectedVehicleType,
                  spawnPointId,
                  spawnMode
                });
                if (newUnit) {
                  activatePlayerVehicle(newUnit);
                  container.classList.add('in-battle');
                  directInput.requestPointerLock();
                  soundManager.resumeAudio();
                  lastTime = performance.now();
                  accumulator = 0;
                }
              });
            }
          } else {
            menuManager.hideVehicleDestroyed();
          }
        }
      }
    } catch (rulesErr) {
      logSystemError('MATCH_RULES_SYSTEM', rulesErr);
    }
  }

  // 3. CAMERA AMBIENT DRIFT / CONTROLS STATE
  try {
    freezeBlackBox.setPhase('CAMERA_STATE');
    if (menuManager.currentScreen === 'MENU') {
      if (renderer && renderer.controls) {
        renderer.controls.autoRotate = true;
        renderer.controls.autoRotateSpeed = 0.4;
      }
    } else if (menuManager.currentScreen === 'GAME') {
      if (renderer && renderer.controls) {
        renderer.controls.autoRotate = false;
      }
    }
  } catch (camErr) {
    logSystemError('CAMERA_SYSTEM', camErr);
  }

  // 4. UI OVERLAY UPDATE (FPS counter, Tickets, Minimap, My Units)
  try {
    freezeBlackBox.setPhase('UI_OVERLAY_UPDATE');
    uiOverlay.update(gameState, renderer, enemyAI);
  } catch (uiErr) {
    logSystemError('UI_OVERLAY_SYSTEM', uiErr);
  }

  // 5. 3D RENDER STEP (Scene graph, shadows, particles, postprocessing)
  try {
    freezeBlackBox.setPhase('RENDER_STEP');
    renderer.render(gameState);
  } catch (renderErr) {
    logSystemError('RENDER_SYSTEM', renderErr);
  }

  // 6. VEHICLE COMBAT HUD UPDATE (Reticle, CCIP, Seeker, RWR, Weapon cards)
  try {
    freezeBlackBox.setPhase('DIRECT_HUD_UPDATE');
    if (!isSimulationPaused && selectedUnit) {
      const aimInfo = renderer.getAimInfo();
      const gunScreenPos = renderer.getGunScreenPosition(selectedUnit);
      const unitScreenPositions = renderer.getUnitScreenPositions(gameState);
      const leadInfo = (selectedUnit.type === 'fighter') ? renderer.getFighterLeadIndicator(selectedUnit, gameState) : null;
      const offScreenThreats = (selectedUnit.type === 'fighter') ? renderer.getOffScreenThreats(selectedUnit, gameState) : [];
      const isAirVehicle = (selectedUnit.domain === 'air' || selectedUnit.type === 'fighter' || selectedUnit.type === 'bomber' || selectedUnit.baseClass === 'fighter' || selectedUnit.baseClass === 'bomber');
      const bombImpact = isAirVehicle ? renderer.getFighterBombImpactPoint(selectedUnit, gameState) : null;
      const podInfo = renderer.getTargetingPodInfo();
      directControlHud.update(
        selectedUnit,
        aimInfo,
        activeCommand ? activeCommand.sightMode : false,
        gunScreenPos,
        unitScreenPositions,
        renderer.latestImpactHit,
        leadInfo,
        offScreenThreats,
        gameState,
        bombImpact,
        podInfo
      );
    }
  } catch (hudErr) {
    logSystemError('HUD_SYSTEM', hudErr);
  }

  // 6.5. DYNAMIC FLIGHT AUDIO UPDATE (Jet turbine, wind slipstream roar & afterburner)
  try {
    if (!isSimulationPaused && selectedUnit) {
      soundManager.updateFlightAudio(selectedUnit, 0.016);
    } else {
      soundManager.stopFlightAudio();
    }
  } catch (audioErr) {
    logSystemError('AUDIO_SYSTEM', audioErr);
  }

  // 7. INPUT DEBUG OVERLAY (F1 diagnostic)
  try {
    freezeBlackBox.setPhase('INPUT_DEBUG_UPDATE');
    if (inputDebugOverlay) {
      inputDebugOverlay.update(directInput, selectedUnit, renderer.chaseCamera);
    }
  } catch (inputDebugErr) {
    logSystemError('INPUT_DEBUG_SYSTEM', inputDebugErr);
  }

  // 7b. GROUND CONTACT DEBUG OVERLAY (F8 diagnostic)
  try {
    freezeBlackBox.setPhase('GROUND_DEBUG_UPDATE');
    if (groundDebugOverlay) {
      groundDebugOverlay.update(gameState);
    }
  } catch (groundDebugErr) {
    logSystemError('GROUND_DEBUG_SYSTEM', groundDebugErr);
  }

  // Telemetry & Watchdog
  const frameDuration = performance.now() - frameStartTime;
  if (renderer) {
    renderer.lastFrameDurationMs = frameDuration;
  }
  if (frameDuration > 100) {
    console.warn(`[Watchdog] Frame processing stall: ${frameDuration.toFixed(1)}ms in phase ${freezeBlackBox.currentPhase}`);
  }

  // Send Heartbeat to Freeze Black Box Worker
  freezeBlackBox.heartbeat({
    frameDuration,
    currentVehicle: selectedUnit ? selectedUnit.type : 'none',
    currentWeapon: selectedUnit && selectedUnit.weapons ? (selectedUnit.weapons[selectedUnit.selectedWeaponIndex || 0]?.type || 'none') : 'none',
    projectilesCount: gameState.projectiles ? gameState.projectiles.length : 0,
    explosionsCount: renderer.explosions ? renderer.explosions.length : 0,
    particlesCount: (renderer.dustParticles ? renderer.dustParticles.length : 0) + (renderer.damagePuffs ? renderer.damagePuffs.length : 0)
  });
}

requestAnimationFrame(gameLoop);
console.log('Iron Horizon - Stage 6 Multiplayer (PeerJS WebRTC 20Hz) initialized successfully.');
}
