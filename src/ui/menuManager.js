import { i18n } from './i18n.js';
import { soundManager } from './audio.js';
import { NetworkManager } from '../net/networkManager.js';
import { BUILD_STAMP } from '../buildStamp.js';
import { SpawnSelector } from './spawnSelector.js';
import { VehiclePreview } from './vehiclePreview.js';
import { LoadoutManager } from '../core/loadoutManager.js';
import { getSpeedKmh, getMachNumber, getKnots, getSensorRangeKm } from '../core/unitConversions.js';
import factionsConfig from '../../data/factions.json' assert { type: 'json' };
import unitsConfig from '../../data/units.json' assert { type: 'json' };
import weaponsConfig from '../../data/weapons.json' assert { type: 'json' };
import mapsConfig from '../../data/maps.json' assert { type: 'json' };
import { rollMatchEnvironment, WEATHER_PRESETS } from '../core/environmentConfig.js';

/**
 * MenuManager - War Thunder-style Tactical UI and Multi-Screen Flow Manager.
 * Orchestrates:
 * 1. Main Menu -> Match Setup -> 3D Vehicle Selection -> Loadout Configuration -> Tactical Spawn Selection -> Game
 * 2. Settings Modal (Graphics presets, Audio, Flight & Camera controls, Language)
 * 3. Controls Help Screen Modal (All keybindings & flight instrumentation)
 * 4. Tactical In-Game Pause Menu (ESC) & Results Screens (Victory/Defeat)
 */
export class MenuManager {
  constructor(uiContainer, callbacks = {}) {
    this.container = uiContainer;
    this.callbacks = callbacks;
    this.networkManager = callbacks.networkManager || new NetworkManager();
    this.gameState = callbacks.gameState || null;
    this.spawnSelector = null;
    this.vehiclePreview = null;

    // Current Screen State
    this.currentScreen = 'MENU'; // 'MENU' | 'MATCH_SETUP' | 'VEHICLE_SELECT' | 'LOADOUT' | 'GAME' | 'PAUSED' | 'GAMEOVER'
    
    // Match Setup State
    this.playerFaction = 'usa';
    this.enemyFaction = 'russia';
    this.selectedMapId = 'desert_outpost';
    this.effectiveMapId = 'desert_outpost';
    this.selectedTimeOfDay = 'auto'; // 'auto' (random per match) or explicit preset key
    this.selectedWeather = 'auto';     // 'auto' (weighted random per match) or explicit preset key
    this.forcedWeather = null;        // Hook to force specific weather
    this.forcedTimeOfDay = null;      // Hook to force specific time of day
    this.activeMatchWeather = 'clear';
    this.activeMatchTimeOfDay = 'noon';
    this.difficulty = 'medium';
    this.playerCount = 1;

    // Vehicle & Loadout State
    this.chosenVehicle = 'm1a2_abrams';
    this.selectedCategory = 'all';
    this.currentLoadout = [];
    this.selectedSpawnPointId = null;
    this.selectedSpawnMode = null;

    // Settings
    this.graphicsQuality = localStorage.getItem('iron_horizon_gfx') || 'high';
    this.camDistance = parseFloat(localStorage.getItem('iron_horizon_cam_dist') || '1.0');
    this.mouseSens = parseFloat(localStorage.getItem('iron_horizon_mouse_sens') || '1.0');
    this.invertY = localStorage.getItem('iron_horizon_invert_y') === 'true';
    this.quickSwitch = localStorage.getItem('iron_horizon_quick_switch') === 'true';
    this.throttleMode = localStorage.getItem('iron_horizon_throttle_mode') || 'hold';
    this.flightControlMode = localStorage.getItem('iron_horizon_flight_control_mode') || 'mouse_aim';
    this.audioVolume = parseInt(localStorage.getItem('iron_horizon_vol') || '70', 10);

    this.endScreenShown = false;

    this._createDOM();
    this._attachKeyListeners();
    this._initNetworkListeners();

    // Re-render text whenever language changes
    i18n.onChange(() => {
      this.refreshTexts();
      if (this.currentScreen === 'VEHICLE_SELECT') {
        this.renderVehicleSelect();
      } else if (this.currentScreen === 'LOADOUT') {
        this.renderLoadoutScreen();
      }
    });

    const startAmbienceOnce = () => {
      if (this.currentScreen === 'MENU' || this.currentScreen === 'MATCH_SETUP' || this.currentScreen === 'VEHICLE_SELECT' || this.currentScreen === 'LOADOUT') {
        soundManager.startMenuAmbience();
      }
      window.removeEventListener('pointerdown', startAmbienceOnce);
      window.removeEventListener('keydown', startAmbienceOnce);
    };
    window.addEventListener('pointerdown', startAmbienceOnce);
    window.addEventListener('keydown', startAmbienceOnce);
  }

  _createDOM() {
    this.wrapper = document.createElement('div');
    this.wrapper.id = 'menu-system';
    this.wrapper.className = 'menu-system-container';

    this.wrapper.innerHTML = `
      <!-- =========================================================================
           1. MAIN MENU SCREEN
           ========================================================================= -->
      <div id="screen-main-menu" class="screen-view active">
        <div class="menu-hero">
          <div class="logo-emblem"></div>
          <h1 class="game-main-title" data-i18n="gameTitle">Iron Horizon</h1>
          <p class="game-main-subtitle" data-i18n="gameSubtitle">3D Tactical Vehicle Combat</p>
        </div>

        <div class="menu-action-panel">
          <button id="btn-open-newgame" class="menu-primary-btn" data-i18n="newGame">New Game</button>
          <button id="btn-open-controls-main" class="menu-secondary-btn" data-i18n="controls">Controls & Systems</button>
          <button id="btn-open-settings" class="menu-secondary-btn" data-i18n="settings">Settings</button>
          <button id="btn-open-about" class="menu-secondary-btn" data-i18n="about">About</button>
          <button id="btn-open-multiplayer" class="menu-accent-btn" data-i18n="multiplayer">Online Multiplayer</button>
          <a id="btn-open-model-lab" class="menu-secondary-btn" href="?lab=1" style="display:flex;align-items:center;justify-content:center;text-decoration:none;color:#38bdf8;border-color:#0284c7;font-weight:600;">🧪 Model Lab (3D Inspect)</a>
        </div>

        <div class="menu-footer-badge">
          <span>HTML5 Three.js PWA • 100% Offline Capable • War Thunder Tactical Systems</span>
        </div>

        <div class="menu-build-stamp" id="menu-build-stamp" title="Build Stamp - Synchronized Build Information">
          <div class="build-stamp-header">
            <span class="stamp-dot"></span>
            <span class="stamp-version">v${BUILD_STAMP.version}</span>
            <span class="stamp-sep">•</span>
            <span class="stamp-date">${BUILD_STAMP.builtAtReadable}</span>
          </div>
          <div class="build-stamp-features">${BUILD_STAMP.features.slice(0, 4).join(' | ')}</div>
        </div>
      </div>

      <!-- =========================================================================
           2. MATCH SETUP SCREEN
           ========================================================================= -->
      <div id="screen-match-setup" class="screen-view">
        <div class="flow-header-panel">
          <div class="flow-step-breadcrumb">
            <span class="step-chip active" data-i18n="stepSetup">1 Setup</span>
            <span class="step-divider">──</span>
            <span class="step-chip" data-i18n="stepVehicle">2 Vehicle</span>
            <span class="step-divider">──</span>
            <span class="step-chip" data-i18n="stepLoadout">3 Loadout</span>
            <span class="step-divider">──</span>
            <span class="step-chip" data-i18n="stepSpawn">4 Spawn</span>
          </div>
          <h2 class="flow-screen-title" data-i18n="matchSetup">Mission Setup</h2>
          <p class="flow-screen-subtitle" data-i18n="matchSetupSubtitle">Configure combat theater, opposing forces, and battle conditions</p>
        </div>

        <div class="setup-scroll-area">
          <div class="setup-grid-container">
            <!-- Faction Selection -->
            <div class="setup-section-card">
              <h3 class="setup-section-heading" data-i18n="factionLabel">Player Faction</h3>
              <div class="selector-btn-group faction-toggle-group" id="player-faction-group">
                <button class="select-chip active" data-val="usa" data-i18n="factionUsa">United States (NATO)</button>
                <button class="select-chip" data-val="russia" data-i18n="factionRussia">Russian Federation</button>
              </div>

              <h3 class="setup-section-heading" style="margin-top: 16px;" data-i18n="enemyFactionLabel">Opposing Faction</h3>
              <div class="selector-btn-group faction-toggle-group" id="enemy-faction-group">
                <button class="select-chip" data-val="usa" data-i18n="factionUsa">United States (NATO)</button>
                <button class="select-chip active" data-val="russia" data-i18n="factionRussia">Russian Federation</button>
              </div>
            </div>

            <!-- Environmental Conditions -->
            <div class="setup-section-card">
              <h3 class="setup-section-heading" data-i18n="timeOfDayLabel">Time of Day</h3>
              <div class="selector-btn-group" id="setup-tod-group">
                <button class="select-chip active" data-val="auto" data-i18n="todAuto">Random (Auto)</button>
                <button class="select-chip" data-val="dawn" data-i18n="todDawn">Dawn</button>
                <button class="select-chip" data-val="morning" data-i18n="todMorning">Morning</button>
                <button class="select-chip" data-val="noon" data-i18n="todNoon">Noon</button>
                <button class="select-chip" data-val="afternoon" data-i18n="todAfternoon">Afternoon</button>
                <button class="select-chip" data-val="dusk" data-i18n="todDusk">Dusk</button>
                <button class="select-chip" data-val="night" data-i18n="todNight">Night</button>
              </div>

              <h3 class="setup-section-heading" style="margin-top: 14px;" data-i18n="weatherLabel">Weather</h3>
              <div class="selector-btn-group" id="setup-weather-group">
                <button class="select-chip active" data-val="auto" data-i18n="weatherAuto">Random (Auto)</button>
                <button class="select-chip" data-val="clear" data-i18n="weatherClear">Clear</button>
                <button class="select-chip" data-val="partly_cloudy" data-i18n="weatherPartlyCloudy">Partly Cloudy</button>
                <button class="select-chip" data-val="overcast" data-i18n="weatherOvercast">Overcast</button>
                <button class="select-chip" data-val="fog" data-i18n="weatherFog">Dense Fog</button>
                <button class="select-chip" data-val="rain" data-i18n="weatherRain">Rain</button>
                <button class="select-chip" data-val="storm" data-i18n="weatherStorm">Severe Storm</button>
              </div>

              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 14px;">
                <div>
                  <h3 class="setup-section-heading" data-i18n="difficulty">Difficulty</h3>
                  <div class="selector-btn-group" id="setup-difficulty-group">
                    <button class="select-chip" data-val="easy" data-i18n="diffEasy">Easy</button>
                    <button class="select-chip active" data-val="medium" data-i18n="diffMedium">Medium</button>
                    <button class="select-chip" data-val="hard" data-i18n="diffHard">Hard</button>
                  </div>
                </div>
                <div>
                  <h3 class="setup-section-heading" data-i18n="playerCount">Player Count</h3>
                  <div class="selector-btn-group" id="setup-player-count-group">
                    <button class="select-chip active" data-val="1">1P Solo</button>
                    <button class="select-chip" data-val="2">2P</button>
                    <button class="select-chip" data-val="4">4P</button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Map Selection (Full Width 7 Maps) -->
            <div class="setup-section-card setup-card-full">
              <h3 class="setup-section-heading" data-i18n="mapLabel">Theater of Operations (7 Maps)</h3>
              <div class="map-card-grid" id="setup-map-group">
                <!-- Dynamically rendered maps -->
              </div>
            </div>
          </div>
        </div>

        <div class="flow-footer-bar">
          <button id="btn-setup-back" class="action-btn-cancel" data-i18n="back">Back</button>
          <button id="btn-setup-next" class="menu-primary-btn" data-i18n="nextVehicleBtn">Proceed to Vehicle Selection ></button>
        </div>
      </div>

      <!-- =========================================================================
           3. VEHICLE SELECTION SCREEN (WITH 3D INTERACTIVE PREVIEW)
           ========================================================================= -->
      <div id="screen-vehicle-select" class="screen-view">
        <div class="flow-header-panel">
          <div class="flow-step-breadcrumb">
            <span class="step-chip completed" data-i18n="stepSetup">1 Setup</span>
            <span class="step-divider">──</span>
            <span class="step-chip active" data-i18n="stepVehicle">2 Vehicle</span>
            <span class="step-divider">──</span>
            <span class="step-chip" data-i18n="stepLoadout">3 Loadout</span>
            <span class="step-divider">──</span>
            <span class="step-chip" data-i18n="stepSpawn">4 Spawn</span>
          </div>
          <div class="vehicle-select-top-bar">
            <div>
              <h2 class="flow-screen-title" data-i18n="vehicleSelectTitle">VEHICLE SELECTION & SPECIFICATIONS</h2>
              <p class="flow-screen-subtitle" data-i18n="vehicleSelectSubtitle">3D tactical model inspection, structural telemetry, and weapons suite</p>
            </div>
            <div class="category-filter-chips" id="vehicle-category-chips">
              <button class="filter-chip active" data-cat="all" data-i18n="catAll">All Units</button>
              <button class="filter-chip" data-cat="tank" data-i18n="catTanks">Armor / MBT</button>
              <button class="filter-chip" data-cat="fighter" data-i18n="catFighters">Fighters</button>
              <button class="filter-chip" data-cat="bomber" data-i18n="catBombers">Bombers</button>
              <button class="filter-chip" data-cat="ship" data-i18n="catShips">Warships</button>
              <button class="filter-chip" data-cat="sam" data-i18n="catAirDefense">Air Defense (SAM)</button>
            </div>
          </div>
        </div>

        <div class="vehicle-select-body">
          <!-- Left Column: Vehicle Roster Cards -->
          <div class="vehicle-roster-column" id="vehicle-roster-list">
            <!-- Dynamically populated roster cards -->
          </div>

          <!-- Center Column: 3D Model Viewer Canvas -->
          <div class="vehicle-preview-column">
            <div class="preview-3d-stage" id="vehicle-preview-container">
              <!-- Three.js Canvas injected here -->
            </div>
            <div class="preview-interaction-overlay">
              <span class="orbit-badge" data-i18n="orbitInstructions">Drag: 360° Orbit • Wheel: Zoom • Auto-rotation active</span>
              <button id="btn-preview-toggle-afterburner" class="tactical-mini-btn" title="Toggle Afterburner Flame">🔥 Afterburner: OFF</button>
              <button id="btn-preview-toggle-bay-doors" class="tactical-mini-btn" title="Toggle Internal Bay Doors">🚪 Bay Doors: CLOSED</button>
              <button id="btn-preview-reset-cam" class="tactical-mini-btn" title="Reset View">↺ Reset View</button>
            </div>
          </div>

          <!-- Right Column: Vehicle Technical Telemetry & Specifications -->
          <div class="vehicle-specs-column" id="vehicle-specs-panel">
            <!-- Dynamically populated specs -->
          </div>
        </div>

        <div class="flow-footer-bar">
          <button id="btn-vehicle-back" class="action-btn-cancel" data-i18n="backToSetupBtn">< Back to Mission Setup</button>
          <button id="btn-vehicle-next" class="menu-primary-btn" data-i18n="nextLoadoutBtn">Configure Weapons Loadout ></button>
        </div>
      </div>

      <!-- =========================================================================
           4. LOADOUT CONFIGURATION SCREEN
           ========================================================================= -->
      <div id="screen-loadout" class="screen-view">
        <div class="flow-header-panel">
          <div class="flow-step-breadcrumb">
            <span class="step-chip completed" data-i18n="stepSetup">1 Setup</span>
            <span class="step-divider">──</span>
            <span class="step-chip completed" data-i18n="stepVehicle">2 Vehicle</span>
            <span class="step-divider">──</span>
            <span class="step-chip active" data-i18n="stepLoadout">3 Loadout</span>
            <span class="step-divider">──</span>
            <span class="step-chip" data-i18n="stepSpawn">4 Spawn</span>
          </div>
          <h2 class="flow-screen-title" data-i18n="loadoutTitle">PAYLOAD & HARDPOINT LOADOUT CONFIGURATION</h2>
          <p class="flow-screen-subtitle" data-i18n="loadoutSubtitle">Assign authorized munitions to external pylons, internal bays, and weapon mounts</p>
        </div>

        <div class="loadout-body-container" id="loadout-content-container">
          <!-- Dynamically generated loadout slots & weight gauges -->
        </div>

        <div class="flow-footer-bar">
          <button id="btn-loadout-default" class="select-chip" data-i18n="standardLoadout">Default Loadout</button>
          <button id="btn-loadout-back" class="action-btn-cancel" data-i18n="backToVehicleBtn">< Back to Vehicle Selection</button>
          <button id="btn-loadout-next" class="menu-primary-btn" data-i18n="proceedToSpawnBtn">Proceed to Tactical Spawn ></button>
        </div>
      </div>

      <!-- =========================================================================
           5. CONTROLS HELP SCREEN MODAL
           ========================================================================= -->
      <div id="screen-controls-modal" class="modal-dialog hidden">
        <div class="modal-box glassmorphism controls-card-expanded">
          <div class="controls-header-row">
            <div>
              <h2 class="modal-title" data-i18n="controlsHelpTitle">TACTICAL CONTROLS & FLIGHT SYSTEMS</h2>
              <p class="controls-header-subtitle" data-i18n="controlsHelpSubtitle">Complete battlefield keybindings and instrumentation guide</p>
            </div>
            <div class="controls-tab-bar" id="controls-tab-bar">
              <button class="controls-tab-btn active" data-tab="all">All Systems</button>
              <button class="controls-tab-btn" data-tab="flight">Flight & Aircraft</button>
              <button class="controls-tab-btn" data-tab="armor">Armor & Tanks</button>
              <button class="controls-tab-btn" data-tab="naval">Warships & Naval</button>
              <button class="controls-tab-btn" data-tab="sam">Air Defense (SAM)</button>
            </div>
          </div>

          <div id="controls-tab-content" class="controls-expanded-table-container">
            <!-- Dynamically populated keybindings table -->
          </div>

          <div class="modal-action-row">
            <button id="btn-close-controls" class="action-btn-confirm" data-i18n="close">Close</button>
          </div>
        </div>
      </div>

      <!-- =========================================================================
           6. SETTINGS MODAL
           ========================================================================= -->
      <div id="screen-settings-modal" class="modal-dialog hidden">
        <div class="modal-box glassmorphism settings-card">
          <h2 class="modal-title" data-i18n="settings">Settings</h2>

          <!-- Audio Volume -->
          <div class="config-row">
            <div class="label-with-val">
              <span class="config-label" data-i18n="audioVolume">Sound Volume</span>
              <span id="volume-val-display" class="val-pill">${this.audioVolume}%</span>
            </div>
            <input type="range" id="volume-slider" min="0" max="100" value="${this.audioVolume}" class="tactical-slider" />
          </div>

          <!-- Graphics Quality -->
          <div class="config-row">
            <label class="config-label" data-i18n="graphicsQuality">Graphics Quality</label>
            <div class="selector-btn-group" id="gfx-quality-group">
              <button class="select-chip ${this.graphicsQuality === 'auto' ? 'active' : ''}" data-val="auto" data-i18n="gfxAuto">Auto</button>
              <button class="select-chip ${this.graphicsQuality === 'low' ? 'active' : ''}" data-val="low" data-i18n="gfxLow">Low</button>
              <button class="select-chip ${this.graphicsQuality === 'medium' ? 'active' : ''}" data-val="medium" data-i18n="gfxMedium">Medium</button>
              <button class="select-chip ${this.graphicsQuality === 'high' ? 'active' : ''}" data-val="high" data-i18n="gfxHigh">High</button>
              <button class="select-chip ${this.graphicsQuality === 'battery' ? 'active' : ''}" data-val="battery" data-i18n="gfxBattery">Battery</button>
            </div>
          </div>

          <!-- Language -->
          <div class="config-row">
            <label class="config-label" data-i18n="language">Language</label>
            <div class="selector-btn-group" id="lang-select-group">
              <button class="select-chip ${i18n.lang === 'en' ? 'active' : ''}" data-val="en" data-i18n="langEn">English</button>
              <button class="select-chip ${i18n.lang === 'fa' ? 'active' : ''}" data-val="fa" data-i18n="langFa">فارسی (Persian)</button>
            </div>
          </div>

          <!-- Camera Distance -->
          <div class="config-row">
            <div class="label-with-val">
              <span class="config-label" data-i18n="camDistance">Camera Distance</span>
              <span id="cam-dist-display" class="val-pill">${this.camDistance.toFixed(1)}x</span>
            </div>
            <input type="range" id="cam-dist-slider" min="0.6" max="1.8" step="0.1" value="${this.camDistance}" class="tactical-slider" />
          </div>

          <!-- Mouse Sensitivity -->
          <div class="config-row">
            <div class="label-with-val">
              <span class="config-label" data-i18n="mouseSensitivity">Mouse Sensitivity</span>
              <span id="mouse-sens-display" class="val-pill">${this.mouseSens.toFixed(1)}x</span>
            </div>
            <input type="range" id="mouse-sens-slider" min="0.4" max="2.5" step="0.1" value="${this.mouseSens}" class="tactical-slider" />
          </div>

          <!-- Invert Mouse Y -->
          <div class="config-row">
            <label class="config-label" data-i18n="invertY">Invert Mouse Y</label>
            <div class="selector-btn-group" id="invert-y-group">
              <button class="select-chip ${!this.invertY ? 'active' : ''}" data-val="false" data-i18n="off">OFF</button>
              <button class="select-chip ${this.invertY ? 'active' : ''}" data-val="true" data-i18n="on">ON</button>
            </div>
          </div>

          <!-- Flight Control Mode -->
          <div class="config-row">
            <label class="config-label" data-i18n="flightControlMode">Flight Control Mode</label>
            <div class="selector-btn-group" id="flight-control-group">
              <button class="select-chip ${this.flightControlMode === 'mouse_aim' ? 'active' : ''}" data-val="mouse_aim" data-i18n="mouseAim">Mouse-Aim (War Thunder)</button>
              <button class="select-chip ${this.flightControlMode === 'direct' ? 'active' : ''}" data-val="direct" data-i18n="directControl">Direct Pitch & Roll</button>
            </div>
          </div>

          <!-- Throttle Mode -->
          <div class="config-row">
            <label class="config-label" data-i18n="throttleMode">Throttle Control</label>
            <div class="selector-btn-group" id="throttle-mode-group">
              <button class="select-chip ${this.throttleMode === 'hold' ? 'active' : ''}" data-val="hold" data-i18n="throttleHold">Hold W/S</button>
              <button class="select-chip ${this.throttleMode === 'toggle' ? 'active' : ''}" data-val="toggle" data-i18n="throttleToggle">Toggle Steps</button>
            </div>
          </div>

          <div class="modal-action-row">
            <button id="btn-close-settings" class="action-btn-confirm" data-i18n="close">Close</button>
          </div>
        </div>
      </div>

      <!-- =========================================================================
           7. PAUSE SCREEN MODAL (ESC)
           ========================================================================= -->
      <div id="screen-pause-modal" class="modal-dialog hidden">
        <div class="modal-box glassmorphism pause-card">
          <div class="pause-icon">⏸</div>
          <h2 class="modal-title" data-i18n="paused">Game Paused</h2>
          <div id="pause-multiplayer-note" class="pause-multiplayer-note hidden" data-i18n="multiplayerPauseNote">
            Multiplayer match running. Simulation continues for other players.
          </div>
          <div class="pause-menu-actions">
            <button id="btn-pause-resume" class="menu-primary-btn" data-i18n="resume">Resume Game</button>
            <button id="btn-pause-controls" class="menu-secondary-btn" data-i18n="controls">Controls & Systems</button>
            <button id="btn-pause-settings" class="menu-secondary-btn" data-i18n="settings">Settings</button>
            <button id="btn-pause-restart" class="menu-secondary-btn" data-i18n="restart">Restart Match</button>
            <button id="btn-pause-quit" class="menu-danger-btn" data-i18n="quitToMenu">Quit to Menu</button>
          </div>
        </div>
      </div>

      <!-- =========================================================================
           8. CONFIRMATION MODAL
           ========================================================================= -->
      <div id="screen-confirm-modal" class="modal-dialog hidden">
        <div class="modal-box glassmorphism confirm-card">
          <div class="confirm-icon">⚠️</div>
          <h3 id="confirm-modal-title" class="modal-title">Confirm Action</h3>
          <p id="confirm-modal-desc" class="confirm-desc">Are you sure?</p>
          <div class="modal-action-row">
            <button id="btn-confirm-yes" class="menu-danger-btn" data-i18n="confirmYes">Confirm</button>
            <button id="btn-confirm-cancel" class="action-btn-cancel" data-i18n="confirmCancel">Cancel</button>
          </div>
        </div>
      </div>

      <!-- =========================================================================
           9. VEHICLE DESTROYED MODAL
           ========================================================================= -->
      <div id="screen-vehicle-destroyed-modal" class="modal-dialog hidden">
        <div class="modal-box glassmorphism destroyed-card">
          <div class="destroyed-header">
            <div class="destroyed-icon">💥</div>
            <h2 class="destroyed-title" data-i18n="vehicleDestroyedTitle">VEHICLE DESTROYED</h2>
            <p class="destroyed-desc" data-i18n="vehicleDestroyedDesc">Your vehicle has been neutralized. Friendly reinforcement tickets remain.</p>
          </div>
          <div class="destroyed-tickets-row">
            <span class="tickets-label" data-i18n="remainingTicketsLabel">Friendly Tickets Remaining:</span>
            <span id="destroyed-tickets-val" class="tickets-val">0</span>
          </div>
          <div class="respawn-selection-section">
            <span class="respawn-section-title" data-i18n="selectVehicleRespawn">Select Vehicle to Redeploy:</span>
            <div class="respawn-grid">
              <button class="respawn-btn-card" data-vehicle="fighter">
                <span class="respawn-icon">✈️</span>
                <span class="respawn-name" data-i18n="respawnFighter">F-35B Fighter</span>
              </button>
              <button class="respawn-btn-card" data-vehicle="bomber">
                <span class="respawn-icon">💣</span>
                <span class="respawn-name" data-i18n="respawnBomber">B-52 Bomber</span>
              </button>
              <button class="respawn-btn-card" data-vehicle="tank">
                <span class="respawn-icon">🛡️</span>
                <span class="respawn-name" data-i18n="respawnTank">Leopard Tank</span>
              </button>
              <button class="respawn-btn-card" data-vehicle="ship">
                <span class="respawn-icon">🚢</span>
                <span class="respawn-name" data-i18n="respawnShip">Frigate Destroyer</span>
              </button>
              <button class="respawn-btn-card" data-vehicle="sam_medium">
                <span class="respawn-icon">📡</span>
                <span class="respawn-name" data-i18n="respawnSamMed">Patriot SAM</span>
              </button>
              <button class="respawn-btn-card" data-vehicle="sam_long">
                <span class="respawn-icon">🚀</span>
                <span class="respawn-name" data-i18n="respawnSamLong">S-400 SAM</span>
              </button>
            </div>
          </div>
          <div class="destroyed-secondary-actions">
            <button id="btn-destroyed-restart" class="menu-secondary-btn" data-i18n="restart">Restart Match</button>
            <button id="btn-destroyed-quit" class="menu-danger-btn" data-i18n="quitToMenu">Quit to Menu</button>
          </div>
        </div>
      </div>

      <!-- =========================================================================
           10. ABOUT MODAL
           ========================================================================= -->
      <div id="screen-about-modal" class="modal-dialog hidden">
        <div class="modal-box glassmorphism about-card">
          <h2 class="modal-title" data-i18n="aboutTitle">About Iron Horizon</h2>
          <div class="about-content-body">
            <p data-i18n="aboutDesc"></p>
            <div class="about-highlight-box">
              <span class="box-icon">⚡</span>
              <span data-i18n="architectureRule"></span>
            </div>
            <div class="about-meta">
              <span data-i18n="version"></span>
            </div>
          </div>
          <div class="modal-action-row">
            <button id="btn-close-about" class="action-btn-confirm" data-i18n="close">Close</button>
          </div>
        </div>
      </div>

      <!-- =========================================================================
           11. END SCREEN (VICTORY / DEFEAT)
           ========================================================================= -->
      <div id="screen-end-modal" class="modal-dialog hidden">
        <div class="modal-box glassmorphism end-screen-card" id="end-card-box">
          <div class="end-banner-header">
            <div class="end-symbol" id="end-icon">🏆</div>
            <h1 class="end-title" id="end-title-text" data-i18n="victory">VICTORY!</h1>
            <p class="end-subtitle" id="end-desc-text" data-i18n="victoryDesc"></p>
          </div>

          <div class="match-summary-stats">
            <h3 class="stats-header-title" data-i18n="matchStats">Match Statistics</h3>
            <div class="stat-row">
              <span class="stat-name" data-i18n="matchDuration">Match Duration:</span>
              <span class="stat-value" id="stat-duration">00:00</span>
            </div>
            <div class="stat-row">
              <span class="stat-name" data-i18n="unitsLost">Friendly Units Lost:</span>
              <span class="stat-value text-red" id="stat-units-lost">0</span>
            </div>
            <div class="stat-row">
              <span class="stat-name" data-i18n="statsKillsAir">Aircraft Destroyed:</span>
              <span class="stat-value text-green" id="stat-kills-air">0</span>
            </div>
            <div class="stat-row">
              <span class="stat-name" data-i18n="statsKillsGround">Ground Vehicles Destroyed:</span>
              <span class="stat-value text-green" id="stat-kills-ground">0</span>
            </div>
            <div class="stat-row">
              <span class="stat-name" data-i18n="statsKillsSea">Naval Vessels Sunk:</span>
              <span class="stat-value text-green" id="stat-kills-sea">0</span>
            </div>
            <div class="stat-row">
              <span class="stat-name" data-i18n="statsShotsFired">Shots Fired:</span>
              <span class="stat-value" id="stat-shots-fired">0</span>
            </div>
            <div class="stat-row">
              <span class="stat-name" data-i18n="statsAccuracy">Firing Accuracy:</span>
              <span class="stat-value" id="stat-accuracy">0%</span>
            </div>
            <div class="stat-row">
              <span class="stat-name" data-i18n="statsDamageDealt">Damage Inflicted:</span>
              <span class="stat-value" id="stat-damage-dealt">0</span>
            </div>
            <div class="stat-row">
              <span class="stat-name" data-i18n="statsTotalScore">Battle Score:</span>
              <span class="stat-value text-amber" id="stat-total-score">0 PTS</span>
            </div>
          </div>

          <div class="modal-action-row">
            <button id="btn-end-playagain" class="action-btn-confirm" data-i18n="playAgain">Play Again</button>
            <button id="btn-end-menu" class="action-btn-cancel" data-i18n="mainMenu">Main Menu</button>
          </div>
        </div>
      </div>

      <!-- =========================================================================
           12. MULTIPLAYER MODAL
           ========================================================================= -->
      <div id="multiplayer-modal" class="modal-dialog hidden">
        <div class="modal-box glassmorphism multiplayer-card">
          <h2 class="modal-title" data-i18n="multiplayer">Online Multiplayer</h2>

          <div id="multiplayer-offline-warning" class="offline-alert hidden">
            ⚠️ <span data-i18n="netOfflineWarning">Offline mode active. Multiplayer requires an internet connection.</span>
          </div>

          <div class="lobby-tab-bar">
            <button id="tab-btn-host" class="tab-btn active" data-i18n="hostGame">Create Room</button>
            <button id="tab-btn-join" class="tab-btn" data-i18n="joinGame">Join Room</button>
          </div>

          <div id="panel-host-room" class="tab-panel active">
            <div class="room-code-display-box">
              <span class="room-code-label" data-i18n="roomCode">Room Code</span>
              <div class="room-code-pill">
                <span id="display-room-code" class="code-text">-----</span>
                <button id="btn-copy-room-code" class="copy-btn" title="Copy Code">📋</button>
              </div>
              <small class="room-instruction" data-i18n="roomCreated">Share this code with your opponent</small>
            </div>
          </div>

          <div id="panel-join-room" class="tab-panel hidden">
            <div class="join-input-group">
              <input type="text" id="input-join-code" class="tactical-input" maxlength="6" placeholder="ROOM CODE (e.g. 7K9A4)" />
              <button id="btn-action-join" class="action-btn-confirm" data-i18n="joinBtn">Join</button>
            </div>
            <div id="join-status-message" class="status-msg-pill"></div>
          </div>

          <div class="lobby-players-section">
            <h4 class="lobby-section-title" data-i18n="playersLabel">Connected Players (2-4)</h4>
            <div id="lobby-slots-list" class="lobby-slots-grid"></div>
          </div>

          <div class="modal-action-row">
            <button id="btn-lobby-launch" class="action-btn-confirm" data-i18n="startBattle">Launch Battle</button>
            <button id="btn-close-multiplayer" class="action-btn-cancel" data-i18n="back">Back</button>
          </div>
        </div>
      </div>
    `;

    this.container.appendChild(this.wrapper);
    this._cacheElements();
    this._renderMapCards();
    this._bindEvents();
    this.refreshTexts();
  }

  _cacheElements() {
    this.screenMainMenu = this.wrapper.querySelector('#screen-main-menu');
    this.screenMatchSetup = this.wrapper.querySelector('#screen-match-setup');
    this.screenVehicleSelect = this.wrapper.querySelector('#screen-vehicle-select');
    this.screenLoadout = this.wrapper.querySelector('#screen-loadout');

    // Modals
    this.modalPause = this.wrapper.querySelector('#screen-pause-modal');
    this.pauseMultiplayerNote = this.wrapper.querySelector('#pause-multiplayer-note');
    this.btnPauseControls = this.wrapper.querySelector('#btn-pause-controls');
    this.modalSettings = this.wrapper.querySelector('#screen-settings-modal');
    this.modalAbout = this.wrapper.querySelector('#screen-about-modal');
    this.modalEnd = this.wrapper.querySelector('#screen-end-modal');
    this.modalConfirm = this.wrapper.querySelector('#screen-confirm-modal');
    this.confirmTitle = this.wrapper.querySelector('#confirm-modal-title');
    this.confirmDesc = this.wrapper.querySelector('#confirm-modal-desc');
    this.btnConfirmYes = this.wrapper.querySelector('#btn-confirm-yes');
    this.btnConfirmCancel = this.wrapper.querySelector('#btn-confirm-cancel');

    this.modalControls = this.wrapper.querySelector('#screen-controls-modal');
    this.controlsTabBar = this.wrapper.querySelector('#controls-tab-bar');
    this.controlsTabContent = this.wrapper.querySelector('#controls-tab-content');
    this.btnCloseControls = this.wrapper.querySelector('#btn-close-controls');

    this.modalDestroyed = this.wrapper.querySelector('#screen-vehicle-destroyed-modal');
    this.destroyedTicketsVal = this.wrapper.querySelector('#destroyed-tickets-val');
    this.btnDestroyedRestart = this.wrapper.querySelector('#btn-destroyed-restart');
    this.btnDestroyedQuit = this.wrapper.querySelector('#btn-destroyed-quit');

    this.modalMultiplayer = this.wrapper.querySelector('#multiplayer-modal');
    this.tabBtnHost = this.wrapper.querySelector('#tab-btn-host');
    this.tabBtnJoin = this.wrapper.querySelector('#tab-btn-join');
    this.panelHostRoom = this.wrapper.querySelector('#panel-host-room');
    this.panelJoinRoom = this.wrapper.querySelector('#panel-join-room');
    this.displayRoomCode = this.wrapper.querySelector('#display-room-code');
    this.btnCopyRoomCode = this.wrapper.querySelector('#btn-copy-room-code');
    this.inputJoinCode = this.wrapper.querySelector('#input-join-code');
    this.btnActionJoin = this.wrapper.querySelector('#btn-action-join');
    this.joinStatusMessage = this.wrapper.querySelector('#join-status-message');
    this.lobbySlotsList = this.wrapper.querySelector('#lobby-slots-list');
    this.btnLobbyLaunch = this.wrapper.querySelector('#btn-lobby-launch');
    this.multiplayerOfflineWarning = this.wrapper.querySelector('#multiplayer-offline-warning');

    // End screen elements
    this.endIcon = this.wrapper.querySelector('#end-icon');
    this.endTitle = this.wrapper.querySelector('#end-title-text');
    this.endDesc = this.wrapper.querySelector('#end-desc-text');
    this.statDuration = this.wrapper.querySelector('#stat-duration');
    this.statLost = this.wrapper.querySelector('#stat-units-lost');
    this.statKillsAir = this.wrapper.querySelector('#stat-kills-air');
    this.statKillsGround = this.wrapper.querySelector('#stat-kills-ground');
    this.statKillsSea = this.wrapper.querySelector('#stat-kills-sea');
    this.statShotsFired = this.wrapper.querySelector('#stat-shots-fired');
    this.statAccuracy = this.wrapper.querySelector('#stat-accuracy');
    this.statDamageDealt = this.wrapper.querySelector('#stat-damage-dealt');
    this.statTotalScore = this.wrapper.querySelector('#stat-total-score');
  }

  _renderMapCards() {
    const mapGrid = this.wrapper.querySelector('#setup-map-group');
    if (!mapGrid) return;

    // Filter out debug-only procedural fallback maps from normal selection
    const maps = (mapsConfig.maps || []).filter(m => !m.debugOnly && !m.hidden);
    const isFa = (i18n.lang === 'fa');

    // 1. Random Map Card
    const isRandomActive = (this.selectedMapId === 'random');
    const randomCardHtml = `
      <div class="map-card ${isRandomActive ? 'active' : ''}" data-val="random">
        <div class="map-card-preview-wrap map-preview-random">
          <div class="map-random-icon-overlay">🎲</div>
          <span class="map-card-badge">${isFa ? 'انتخاب خودکار' : 'RANDOM THEATER'}</span>
        </div>
        <div class="map-card-info">
          <div class="map-card-header">
            <h4 class="map-card-title">${isFa ? 'میدان نبرد تصادفی' : 'Random Map'}</h4>
            <span class="map-card-dim">${isFa ? 'مقیاس واقعی' : 'Real-World Scale'}</span>
          </div>
          <p class="map-card-desc">${isFa ? 'استقرار خودکار و تصادفی در یکی از ۶ میدان نبرد واقعی با شرایط جوی متغیر' : 'Randomized automated deployment across all 6 real operational theaters'}</p>
          <div class="map-card-meta">
            <span class="map-stat-chip env-chip">🎲 ${isFa ? 'محیط متغیر' : 'Dynamic Theater'}</span>
            <span class="map-stat-chip vehicle-chip">✈️ 🛡️ 🚢 ${isFa ? 'همه یگان‌ها' : 'All Classes'}</span>
            <span class="map-stat-chip target-chip">🎯 16 ${isFa ? 'هدف' : 'Targets'}</span>
          </div>
        </div>
      </div>
    `;

    // 2. Real Map Cards for all 7 maps
    const mapCardsHtml = maps.map(m => {
      const isDefault = (m.id === this.selectedMapId);
      const title = (isFa && m.nameFa) ? m.nameFa : m.name;
      const desc = (isFa && m.descriptionFa) ? m.descriptionFa : m.description;
      const envName = (isFa && m.environmentFa) ? m.environmentFa : (m.environment || 'Temperate');
      const envIcon = m.envIcon || '🗺️';
      const badge = m.type === 'glb' ? 'GLB 3D MESH' : 'PROCEDURAL';

      return `
        <div class="map-card ${isDefault ? 'active' : ''}" data-val="${m.id}">
          <div class="map-card-preview-wrap">
            <img src="${m.previewImage || `/images/map_previews/${m.id}.png`}" alt="${title}" class="map-card-thumb" onerror="this.src='/images/map_previews/desert_outpost.png'" />
            <span class="map-card-badge">${badge}</span>
          </div>
          <div class="map-card-info">
            <div class="map-card-header">
              <h4 class="map-card-title">${title}</h4>
              <span class="map-card-dim">${m.size ? `${Math.round(m.size.width)} × ${Math.round(m.size.depth)} m` : '2000 × 2000 m'}</span>
            </div>
            <p class="map-card-desc">${desc}</p>
            <div class="map-card-meta">
              <span class="map-stat-chip env-chip">${envIcon} ${envName}</span>
              <span class="map-stat-chip vehicle-chip">✈️ 🛡️ 🚢 ${isFa ? 'سه دامنه' : 'Tri-Domain'}</span>
              <span class="map-stat-chip target-chip">🎯 16 ${isFa ? 'هدف' : 'Targets'}</span>
            </div>
          </div>
        </div>
      `;
    }).join('');

    mapGrid.innerHTML = randomCardHtml + mapCardsHtml;
  }

  _selectMap(mapId) {
    this.selectedMapId = mapId;
    if (mapId === 'random') {
      const allMaps = (mapsConfig.maps || []).filter(m => !m.debugOnly && !m.hidden);
      const randMap = allMaps[Math.floor(Math.random() * allMaps.length)];
      this.effectiveMapId = randMap ? randMap.id : 'desert_outpost';
    } else {
      this.effectiveMapId = mapId;
    }

    if (this.gameState && typeof this.gameState.setMap === 'function') {
      this.gameState.setMap(this.effectiveMapId);
    }

    this._highlightCards('#setup-map-group', mapId);
  }

  _bindEvents() {
    // 1. Main Menu Navigation
    this.wrapper.querySelector('#btn-open-newgame').addEventListener('click', () => {
      soundManager.playClick();
      this.showMatchSetup();
    });

    this.wrapper.querySelector('#btn-open-controls-main').addEventListener('click', () => {
      soundManager.playClick();
      this.showControlsHelp();
    });

    this.wrapper.querySelector('#btn-open-settings').addEventListener('click', () => {
      soundManager.playClick();
      this.modalSettings.classList.remove('hidden');
      this._syncModalState();
    });

    this.wrapper.querySelector('#btn-close-settings').addEventListener('click', () => {
      soundManager.playClick();
      this.modalSettings.classList.add('hidden');
      this._syncModalState();
    });

    this.wrapper.querySelector('#btn-open-about').addEventListener('click', () => {
      soundManager.playClick();
      this.modalAbout.classList.remove('hidden');
      this._syncModalState();
    });

    this.wrapper.querySelector('#btn-close-about').addEventListener('click', () => {
      soundManager.playClick();
      this.modalAbout.classList.add('hidden');
      this._syncModalState();
    });

    // 2. Match Setup Navigation
    this.wrapper.querySelector('#btn-setup-back').addEventListener('click', () => {
      soundManager.playClick();
      this.showMainMenu();
    });

    this.wrapper.querySelector('#btn-setup-next').addEventListener('click', () => {
      soundManager.playSelect();
      this.showVehicleSelect();
    });

    // Faction Toggles
    this.wrapper.querySelectorAll('#player-faction-group .select-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this._highlightChips('#player-faction-group', btn.getAttribute('data-val'));
        this.playerFaction = btn.getAttribute('data-val');
        // Auto-invert enemy faction
        const enemyVal = this.playerFaction === 'usa' ? 'russia' : 'usa';
        this._highlightChips('#enemy-faction-group', enemyVal);
        this.enemyFaction = enemyVal;
        // Update default vehicle for chosen faction
        this.chosenVehicle = this.playerFaction === 'usa' ? 'm1a2_abrams' : 't90m';
      });
    });

    this.wrapper.querySelectorAll('#enemy-faction-group .select-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this._highlightChips('#enemy-faction-group', btn.getAttribute('data-val'));
        this.enemyFaction = btn.getAttribute('data-val');
      });
    });

    // Environment Toggles
    this.wrapper.querySelectorAll('#setup-tod-group .select-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this._highlightChips('#setup-tod-group', btn.getAttribute('data-val'));
        this.selectedTimeOfDay = btn.getAttribute('data-val');
      });
    });

    this.wrapper.querySelectorAll('#setup-weather-group .select-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this._highlightChips('#setup-weather-group', btn.getAttribute('data-val'));
        this.selectedWeather = btn.getAttribute('data-val');
      });
    });

    this.wrapper.querySelectorAll('#setup-difficulty-group .select-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this._highlightChips('#setup-difficulty-group', btn.getAttribute('data-val'));
        this.difficulty = btn.getAttribute('data-val');
      });
    });

    this.wrapper.querySelectorAll('#setup-player-count-group .select-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this._highlightChips('#setup-player-count-group', btn.getAttribute('data-val'));
        this.playerCount = parseInt(btn.getAttribute('data-val'), 10);
      });
    });

    // Map Cards Selection (delegated on container so dynamic re-renders always work)
    const mapGroup = this.wrapper.querySelector('#setup-map-group');
    if (mapGroup) {
      mapGroup.addEventListener('click', (e) => {
        const card = e.target.closest('.map-card');
        if (!card) return;
        soundManager.playClick();
        const val = card.getAttribute('data-val');
        this._selectMap(val);
      });
    }

    // 3. Vehicle Selection Navigation
    this.wrapper.querySelector('#btn-vehicle-back').addEventListener('click', () => {
      soundManager.playClick();
      this.showMatchSetup();
    });

    this.wrapper.querySelector('#btn-vehicle-next').addEventListener('click', () => {
      soundManager.playSelect();
      this.showLoadout();
    });

    // Category Filter Chips
    this.wrapper.querySelectorAll('#vehicle-category-chips .filter-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        soundManager.playClick();
        this.wrapper.querySelectorAll('#vehicle-category-chips .filter-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        this.selectedCategory = chip.getAttribute('data-cat');
        this.renderVehicleSelect();
      });
    });

    // Reset Camera Preview button
    this.wrapper.querySelector('#btn-preview-reset-cam').addEventListener('click', () => {
      soundManager.playClick();
      if (this.vehiclePreview) {
        this.vehiclePreview.setVehicle(this.chosenVehicle, this.playerFaction);
        const btn = this.wrapper.querySelector('#btn-preview-toggle-afterburner');
        if (btn) {
          btn.textContent = '🔥 Afterburner: OFF';
          btn.classList.remove('active');
        }
        const bayBtn = this.wrapper.querySelector('#btn-preview-toggle-bay-doors');
        if (bayBtn) {
          bayBtn.textContent = '🚪 Bay Doors: CLOSED';
          bayBtn.classList.remove('active');
        }
      }
    });

    // Toggle Afterburner Preview button
    const abBtn = this.wrapper.querySelector('#btn-preview-toggle-afterburner');
    if (abBtn) {
      abBtn.addEventListener('click', () => {
        soundManager.playClick();
        if (this.vehiclePreview) {
          const isActive = this.vehiclePreview.toggleAfterburner();
          abBtn.textContent = isActive ? '🔥 Afterburner: ON' : '🔥 Afterburner: OFF';
          abBtn.classList.toggle('active', isActive);
        }
      });
    }

    // Toggle Bay Doors Preview button
    const bayBtn = this.wrapper.querySelector('#btn-preview-toggle-bay-doors');
    if (bayBtn) {
      bayBtn.addEventListener('click', () => {
        soundManager.playClick();
        if (this.vehiclePreview) {
          const isOpen = this.vehiclePreview.toggleBayDoors();
          bayBtn.textContent = isOpen ? '🚪 Bay Doors: OPEN' : '🚪 Bay Doors: CLOSED';
          bayBtn.classList.toggle('active', isOpen);
        }
      });
    }

    // 4. Loadout Screen Navigation
    this.wrapper.querySelector('#btn-loadout-back').addEventListener('click', () => {
      soundManager.playClick();
      this.showVehicleSelect();
    });

    this.wrapper.querySelector('#btn-loadout-default').addEventListener('click', () => {
      soundManager.playClick();
      this.currentLoadout = LoadoutManager.getDefaultLoadout(this.chosenVehicle);
      this.renderLoadoutScreen();
    });

    this.wrapper.querySelector('#btn-loadout-next').addEventListener('click', () => {
      soundManager.playSelect();
      // Validate loadout first
      const val = LoadoutManager.validateLoadout(this.chosenVehicle, this.currentLoadout);
      if (!val.valid) {
        console.warn('[Loadout Validation Errors]', val.errors);
        this.renderLoadoutScreen();
        return;
      }
      this.showSpawnSelection({
        vehicleType: this.chosenVehicle,
        onDeploy: ({ vehicleType, spawnPointId, spawnMode }) => {
          this.chosenVehicle = vehicleType;
          this.selectedSpawnPointId = spawnPointId;
          this.selectedSpawnMode = spawnMode;
          this.startGame();
        },
        onChangeVehicle: () => {
          if (this.spawnSelector) this.spawnSelector.hide();
          this.showVehicleSelect();
        }
      });
    });

    // 5. Controls Modal
    this.btnCloseControls.addEventListener('click', () => {
      soundManager.playClick();
      this.modalControls.classList.add('hidden');
      this._syncModalState();
    });

    this.controlsTabBar.querySelectorAll('.controls-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this.controlsTabBar.querySelectorAll('.controls-tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.renderControlsContent(btn.getAttribute('data-tab'));
      });
    });

    // 6. Pause Screen Buttons
    this.wrapper.querySelector('#btn-pause-resume').addEventListener('click', () => {
      soundManager.playClick();
      this.togglePause(false);
    });

    if (this.btnPauseControls) {
      this.btnPauseControls.addEventListener('click', () => {
        soundManager.playClick();
        this.showControlsHelp();
      });
    }

    this.wrapper.querySelector('#btn-pause-settings').addEventListener('click', () => {
      soundManager.playClick();
      this.modalSettings.classList.remove('hidden');
      this._syncModalState();
    });

    this.wrapper.querySelector('#btn-pause-restart').addEventListener('click', () => {
      soundManager.playClick();
      this.openConfirmModal('restart', () => {
        this.restartGame();
      });
    });

    this.wrapper.querySelector('#btn-pause-quit').addEventListener('click', () => {
      soundManager.playClick();
      this.openConfirmModal('quit', () => {
        this.quitToMenu();
      });
    });

    // 7. End Screen Buttons
    this.wrapper.querySelector('#btn-end-playagain').addEventListener('click', () => {
      soundManager.playClick();
      this.modalEnd.classList.add('hidden');
      this.restartGame();
    });

    this.wrapper.querySelector('#btn-end-menu').addEventListener('click', () => {
      soundManager.playClick();
      this.modalEnd.classList.add('hidden');
      this.quitToMenu();
    });

    // 8. Vehicle Destroyed Modal
    this.btnDestroyedRestart.addEventListener('click', () => {
      soundManager.playClick();
      this.restartGame();
    });

    this.btnDestroyedQuit.addEventListener('click', () => {
      soundManager.playClick();
      this.quitToMenu();
    });

    this.modalDestroyed.querySelectorAll('.respawn-btn-card').forEach(btn => {
      btn.addEventListener('click', () => {
        soundManager.playClick();
        const v = btn.getAttribute('data-vehicle');
        this.modalDestroyed.classList.add('hidden');
        if (this._onVehicleRespawnCallback) {
          const cb = this._onVehicleRespawnCallback;
          this._onVehicleRespawnCallback = null;
          cb(v);
        } else if (this.callbacks.onRespawnVehicle) {
          this.callbacks.onRespawnVehicle(v);
        } else {
          this.showSpawnSelection({
            vehicleType: v,
            onDeploy: ({ vehicleType, spawnPointId, spawnMode }) => {
              this.chosenVehicle = vehicleType;
              this.selectedSpawnPointId = spawnPointId;
              this.selectedSpawnMode = spawnMode;
              this.startGame();
            }
          });
        }
      });
    });

    // 9. Settings Event Handlers
    const volSlider = this.wrapper.querySelector('#volume-slider');
    const volDisplay = this.wrapper.querySelector('#volume-val-display');
    volSlider.addEventListener('input', (e) => {
      this.audioVolume = parseInt(e.target.value, 10);
      volDisplay.textContent = `${this.audioVolume}%`;
      soundManager.setMasterVolume(this.audioVolume / 100);
      localStorage.setItem('iron_horizon_vol', this.audioVolume);
    });

    this.wrapper.querySelectorAll('#gfx-quality-group .select-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this._highlightChips('#gfx-quality-group', btn.getAttribute('data-val'));
        this.graphicsQuality = btn.getAttribute('data-val');
        localStorage.setItem('iron_horizon_gfx', this.graphicsQuality);
        if (this.callbacks.onQualityChange) {
          this.callbacks.onQualityChange(this.graphicsQuality);
        }
      });
    });

    this.wrapper.querySelectorAll('#lang-select-group .select-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this._highlightChips('#lang-select-group', btn.getAttribute('data-val'));
        const l = btn.getAttribute('data-val');
        i18n.setLanguage(l);
      });
    });

    const camSlider = this.wrapper.querySelector('#cam-dist-slider');
    const camDisplay = this.wrapper.querySelector('#cam-dist-display');
    camSlider.addEventListener('input', (e) => {
      this.camDistance = parseFloat(e.target.value);
      camDisplay.textContent = `${this.camDistance.toFixed(1)}x`;
      localStorage.setItem('iron_horizon_cam_dist', this.camDistance);
      if (this.callbacks.onCameraSettingChange) {
        this.callbacks.onCameraSettingChange('distanceScale', this.camDistance);
      }
    });

    const sensSlider = this.wrapper.querySelector('#mouse-sens-slider');
    const sensDisplay = this.wrapper.querySelector('#mouse-sens-display');
    sensSlider.addEventListener('input', (e) => {
      this.mouseSens = parseFloat(e.target.value);
      sensDisplay.textContent = `${this.mouseSens.toFixed(1)}x`;
      localStorage.setItem('iron_horizon_mouse_sens', this.mouseSens);
      if (this.callbacks.onCameraSettingChange) {
        this.callbacks.onCameraSettingChange('sensitivityScale', this.mouseSens);
      }
    });

    this.wrapper.querySelectorAll('#invert-y-group .select-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this._highlightChips('#invert-y-group', btn.getAttribute('data-val'));
        this.invertY = (btn.getAttribute('data-val') === 'true');
        localStorage.setItem('iron_horizon_invert_y', this.invertY);
        if (this.callbacks.onCameraSettingChange) {
          this.callbacks.onCameraSettingChange('invertY', this.invertY);
        }
      });
    });

    this.wrapper.querySelectorAll('#flight-control-group .select-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this._highlightChips('#flight-control-group', btn.getAttribute('data-val'));
        this.flightControlMode = btn.getAttribute('data-val');
        localStorage.setItem('iron_horizon_flight_control_mode', this.flightControlMode);
      });
    });

    this.wrapper.querySelectorAll('#throttle-mode-group .select-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this._highlightChips('#throttle-mode-group', btn.getAttribute('data-val'));
        this.throttleMode = btn.getAttribute('data-val');
        localStorage.setItem('iron_horizon_throttle_mode', this.throttleMode);
      });
    });

    // 10. Multiplayer Modal
    this.wrapper.querySelector('#btn-open-multiplayer').addEventListener('click', () => {
      soundManager.playClick();
      const isOnline = this.networkManager.isOnlineCapable();
      if (!isOnline) {
        this.multiplayerOfflineWarning.classList.remove('hidden');
      } else {
        this.multiplayerOfflineWarning.classList.add('hidden');
        this.switchToHostTab();
      }
      this.modalMultiplayer.classList.remove('hidden');
      this._syncModalState();
    });

    this.wrapper.querySelector('#btn-close-multiplayer').addEventListener('click', () => {
      soundManager.playClick();
      this.modalMultiplayer.classList.add('hidden');
      this.networkManager.destroy();
      this._syncModalState();
    });

    this.tabBtnHost.addEventListener('click', () => {
      soundManager.playClick();
      this.switchToHostTab();
    });

    this.tabBtnJoin.addEventListener('click', () => {
      soundManager.playClick();
      this.switchToJoinTab();
    });

    this.btnCopyRoomCode.addEventListener('click', () => {
      soundManager.playClick();
      const code = this.displayRoomCode.textContent;
      if (code && code !== '-----' && code !== '...') {
        navigator.clipboard.writeText(code).then(() => {
          this.btnCopyRoomCode.textContent = '✓';
          setTimeout(() => { this.btnCopyRoomCode.textContent = '📋'; }, 1500);
        }).catch(() => {});
      }
    });

    this.btnActionJoin.addEventListener('click', () => {
      soundManager.playSelect();
      this.actionJoinRoom();
    });

    this.inputJoinCode.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.actionJoinRoom();
    });

    this.btnLobbyLaunch.addEventListener('click', () => {
      if (this.networkManager.mode === 'host') {
        soundManager.playSelect();
        this.networkManager.startMatch({ difficulty: this.difficulty });
      }
    });

    // Window resize handler for 3D vehicle preview
    window.addEventListener('resize', () => {
      if (this.vehiclePreview && this.currentScreen === 'VEHICLE_SELECT') {
        this.vehiclePreview.resize();
      }
    });
  }

  // =========================================================================
  // SCREEN SWITCHING & FLOW LOGIC
  // =========================================================================

  switchScreen(screenName) {
    this.currentScreen = screenName;

    // Hide all main screen views
    [this.screenMainMenu, this.screenMatchSetup, this.screenVehicleSelect, this.screenLoadout].forEach(s => {
      if (s) s.classList.remove('active');
    });

    if (screenName === 'MENU') {
      this.screenMainMenu.classList.add('active');
      if (this.vehiclePreview) this.vehiclePreview.stop();
      soundManager.startMenuAmbience();
    } else if (screenName === 'MATCH_SETUP') {
      this.screenMatchSetup.classList.add('active');
      if (this.vehiclePreview) this.vehiclePreview.stop();
    } else if (screenName === 'VEHICLE_SELECT') {
      this.screenVehicleSelect.classList.add('active');
      this.renderVehicleSelect();
      if (!this.vehiclePreview) {
        const previewContainer = this.wrapper.querySelector('#vehicle-preview-container');
        this.vehiclePreview = new VehiclePreview(previewContainer);
      }
      this.vehiclePreview.setVehicle(this.chosenVehicle, this.playerFaction);
      const abBtn = this.wrapper.querySelector('#btn-preview-toggle-afterburner');
      if (abBtn) {
        abBtn.textContent = '🔥 Afterburner: OFF';
        abBtn.classList.remove('active');
      }
      const bayBtn = this.wrapper.querySelector('#btn-preview-toggle-bay-doors');
      if (bayBtn) {
        bayBtn.textContent = '🚪 Bay Doors: CLOSED';
        bayBtn.classList.remove('active');
      }
      this.vehiclePreview.resize();
      this.vehiclePreview.start();
    } else if (screenName === 'LOADOUT') {
      this.screenLoadout.classList.add('active');
      if (this.vehiclePreview) this.vehiclePreview.stop();
      this.renderLoadoutScreen();
    } else if (screenName === 'GAME') {
      if (this.vehiclePreview) this.vehiclePreview.stop();
      soundManager.stopMenuAmbience();
    }
  }

  showMainMenu() {
    this.switchScreen('MENU');
  }

  showMatchSetup() {
    this.switchScreen('MATCH_SETUP');
  }

  showVehicleSelect() {
    this.switchScreen('VEHICLE_SELECT');
  }

  showLoadout() {
    this.switchScreen('LOADOUT');
  }

  // =========================================================================
  // 3. VEHICLE SELECTION RENDERING & STATS PANEL
  // =========================================================================

  renderVehicleSelect() {
    const rosterList = this.wrapper.querySelector('#vehicle-roster-list');
    const specsPanel = this.wrapper.querySelector('#vehicle-specs-panel');
    if (!rosterList || !specsPanel) return;

    const factionData = (factionsConfig.factions || {})[this.playerFaction] || factionsConfig.factions.usa;
    const roster = factionData.roster || {};
    const allUnits = unitsConfig.units || {};

    // Collect list of unit items for chosen category
    let unitItems = [];
    const catKeys = (this.selectedCategory === 'all') 
      ? ['tank', 'fighter', 'bomber', 'ship', 'sam']
      : (this.selectedCategory === 'sam' || this.selectedCategory === 'air_defense' ? ['sam'] : [this.selectedCategory]);

    for (const ck of catKeys) {
      const items = roster[ck] || [];
      unitItems.push(...items);
    }

    // Add generic archetypes if missing
    if (unitItems.length === 0) {
      unitItems = [
        { unitId: 'fighter', name: 'F-35B Lightning II', role: 'Multirole Stealth Fighter', isStealth: true },
        { unitId: 'tank', name: 'Leopard 2A7V', role: 'Main Battle Tank', isStealth: false },
        { unitId: 'ship', name: 'Arleigh Burke Destroyer', role: 'Guided Missile Destroyer', isStealth: false }
      ];
    }

    // Render Roster Cards
    rosterList.innerHTML = unitItems.map(item => {
      const isSelected = (item.unitId === this.chosenVehicle);
      const spec = allUnits[item.unitId] || allUnits[item.modelId] || {};
      const stealthBadge = (item.isStealth || spec.stealth) ? '<span class="unit-card-stealth-tag">STEALTH</span>' : '';

      return `
        <div class="vehicle-roster-card ${isSelected ? 'active' : ''}" data-unit="${item.unitId}">
          <div class="card-glow-indicator"></div>
          <div class="card-text-block">
            <div class="card-name-row">
              <span class="card-unit-name">${item.name}</span>
              ${stealthBadge}
            </div>
            <span class="card-unit-role">${item.role || spec.domain?.toUpperCase() || 'COMBAT VEHICLE'}</span>
          </div>
          <span class="card-select-arrow">❯</span>
        </div>
      `;
    }).join('');

    // Attach click listeners to cards
    rosterList.querySelectorAll('.vehicle-roster-card').forEach(card => {
      card.addEventListener('click', () => {
        soundManager.playClick();
        rosterList.querySelectorAll('.vehicle-roster-card').forEach(c => c.classList.remove('active'));
        card.classList.add('active');
        this.chosenVehicle = card.getAttribute('data-unit');
        if (this.vehiclePreview) {
          this.vehiclePreview.setVehicle(this.chosenVehicle, this.playerFaction);
      const abBtn = this.wrapper.querySelector('#btn-preview-toggle-afterburner');
      if (abBtn) {
        abBtn.textContent = '🔥 Afterburner: OFF';
        abBtn.classList.remove('active');
      }
      const bayBtn = this.wrapper.querySelector('#btn-preview-toggle-bay-doors');
      if (bayBtn) {
        bayBtn.textContent = '🚪 Bay Doors: CLOSED';
        bayBtn.classList.remove('active');
      }
        }
        this._renderVehicleSpecs(specsPanel);
        // Reset current loadout to default for newly selected vehicle
        this.currentLoadout = LoadoutManager.getDefaultLoadout(this.chosenVehicle);
      });
    });

    this._renderVehicleSpecs(specsPanel);
  }

  _renderVehicleSpecs(specsPanel) {
    const allUnits = unitsConfig.units || {};
    const unitSpec = allUnits[this.chosenVehicle] || allUnits.fighter || {};
    const factionData = (factionsConfig.factions || {})[this.playerFaction] || {};

    const domain = unitSpec.domain || 'air';
    const baseClass = unitSpec.baseClass || (domain === 'air' ? (unitSpec.cruiseAltitude >= 90 ? 'bomber' : 'fighter') : domain);
    const speedKmH = getSpeedKmh(unitSpec.directControlConfig?.maxSpeed || unitSpec.speed || 30, domain, baseClass);
    const mach = getMachNumber(speedKmH);
    const knots = getKnots(speedKmH);
    const hp = unitSpec.hp || 100;
    const rcs = unitSpec.rcs !== undefined ? unitSpec.rcs : 2.5;
    const sensorRangeKm = getSensorRangeKm(unitSpec.sensorRange || 150);
    const maxPayload = unitSpec.maxPayloadWeight || 4500;
    const isStealth = Boolean(unitSpec.stealth || rcs < 0.1);

    // List of weapon names carried or compatible
    const loadoutSlots = unitSpec.loadoutSlots || [];
    const weaponNames = new Set();
    loadoutSlots.forEach(s => {
      if (Array.isArray(s.allowedWeapons)) {
        s.allowedWeapons.forEach(wid => {
          const w = (weaponsConfig.weapons || {})[wid];
          if (w) weaponNames.add(w.displayName || w.name || wid);
        });
      }
    });

    const weaponsListHtml = Array.from(weaponNames).slice(0, 6).map(wName => {
      return `<span class="armament-pill">${wName}</span>`;
    }).join('');

    const speedDisplay = (domain === 'air')
      ? `${speedKmH} km/h (M ${mach.toFixed(2)})`
      : ((domain === 'sea') ? `${speedKmH} km/h (${knots} kts)` : `${speedKmH} km/h`);

    specsPanel.innerHTML = `
      <div class="specs-card-header">
        <div class="specs-faction-badge">${factionData.shortName || 'USA'} • ${unitSpec.domain?.toUpperCase() || 'AIR'}</div>
        <h3 class="specs-vehicle-title">${unitSpec.displayName || unitSpec.name || this.chosenVehicle}</h3>
        <p class="specs-vehicle-desc">${unitSpec.description || 'Frontline tactical combat platform.'}</p>
      </div>

      <div class="specs-telemetry-grid">
        <div class="telemetry-bar-item">
          <div class="telemetry-label-row">
            <span class="telemetry-name" data-i18n="statSpeed">Max Speed</span>
            <span class="telemetry-val">${speedDisplay}</span>
          </div>
          <div class="telemetry-progress-track">
            <div class="telemetry-fill-bar" style="width: ${Math.min(100, (speedKmH / 1500) * 100)}%;"></div>
          </div>
        </div>

        <div class="telemetry-bar-item">
          <div class="telemetry-label-row">
            <span class="telemetry-name" data-i18n="statArmor">Armor / HP</span>
            <span class="telemetry-val">${hp} HP</span>
          </div>
          <div class="telemetry-progress-track">
            <div class="telemetry-fill-bar fill-green" style="width: ${Math.min(100, (hp / 1200) * 100)}%;"></div>
          </div>
        </div>

        <div class="telemetry-bar-item">
          <div class="telemetry-label-row">
            <span class="telemetry-name" data-i18n="statSensors">Sensor Range</span>
            <span class="telemetry-val">${sensorRangeKm} km</span>
          </div>
          <div class="telemetry-progress-track">
            <div class="telemetry-fill-bar fill-cyan" style="width: ${Math.min(100, (sensorRangeKm / 380) * 100)}%;"></div>
          </div>
        </div>

        <div class="telemetry-bar-item">
          <div class="telemetry-label-row">
            <span class="telemetry-name" data-i18n="statRcs">Radar Cross Section</span>
            <span class="telemetry-val ${isStealth ? 'text-green' : 'text-amber'}">${rcs} m² ${isStealth ? '(LOW OBSERVABLE)' : ''}</span>
          </div>
          <div class="telemetry-progress-track">
            <div class="telemetry-fill-bar fill-amber" style="width: ${Math.min(100, (rcs / 15) * 100)}%;"></div>
          </div>
        </div>

        <div class="telemetry-bar-item">
          <div class="telemetry-label-row">
            <span class="telemetry-name" data-i18n="statMaxPayload">Payload Capacity</span>
            <span class="telemetry-val">${maxPayload} kg</span>
          </div>
          <div class="telemetry-progress-track">
            <div class="telemetry-fill-bar fill-steel" style="width: ${Math.min(100, (maxPayload / 25000) * 100)}%;"></div>
          </div>
        </div>
      </div>

      <div class="specs-armaments-section">
        <h4 class="specs-section-title" data-i18n="compatibleArmaments">Authorized Munitions</h4>
        <div class="armaments-cloud">
          ${weaponsListHtml || '<span class="armament-pill">Standard Vehicle Ordnance</span>'}
        </div>
      </div>
    `;
  }

  // =========================================================================
  // 4. LOADOUT CONFIGURATION SCREEN RENDERING
  // =========================================================================

  renderLoadoutScreen() {
    const container = this.wrapper.querySelector('#loadout-content-container');
    if (!container) return;

    const allUnits = unitsConfig.units || {};
    const unitSpec = allUnits[this.chosenVehicle] || allUnits.fighter || {};
    const allWeapons = weaponsConfig.weapons || {};

    const slots = LoadoutManager.getUnitLoadoutSlots(this.chosenVehicle);
    if (!this.currentLoadout || this.currentLoadout.length === 0) {
      this.currentLoadout = LoadoutManager.getDefaultLoadout(this.chosenVehicle);
    }

    const currentWeight = LoadoutManager.calculateLoadoutWeight(this.currentLoadout);
    const maxWeight = unitSpec.maxPayloadWeight || 4500;
    const weightPercent = Math.min(100, Math.round((currentWeight / maxWeight) * 100));
    const isOverweight = currentWeight > maxWeight;

    // Validate loadout
    const valResult = LoadoutManager.validateLoadout(this.chosenVehicle, this.currentLoadout);

    const unitPresets = LoadoutManager.getUnitPresets(this.chosenVehicle);
    const presetsList = Object.entries(unitPresets);
    const presetsHtml = (presetsList.length > 0) ? `
      <div class="loadout-presets-bar">
        <span class="presets-label" data-i18n="loadoutPresets">${i18n.currentLang === 'fa' ? 'الگوهای تسلیحاتی:' : 'TACTICAL PRESETS:'}</span>
        <div class="preset-buttons-wrap">
          ${presetsList.map(([k, p]) => `
            <button class="preset-pill-btn" data-preset="${k}">
              ${i18n.currentLang === 'fa' ? (p.nameFa || p.name) : p.name}
            </button>
          `).join('')}
        </div>
      </div>
    ` : '';

    let slotsHtml = slots.map(slotDef => {
      const currentEntry = this.currentLoadout.find(item => item.slot === slotDef.slot) || {
        slot: slotDef.slot,
        weaponId: slotDef.defaultWeaponId || (slotDef.allowedWeapons && slotDef.allowedWeapons[0])
      };

      // Get allowed weapons for this slot
      const allowedWpns = [];
      if (Array.isArray(slotDef.allowedWeapons)) {
        slotDef.allowedWeapons.forEach(wid => {
          if (allWeapons[wid]) allowedWpns.push(allWeapons[wid]);
        });
      } else if (Array.isArray(slotDef.allowedCategories)) {
        Object.values(allWeapons).forEach(w => {
          if (slotDef.allowedCategories.includes(w.category)) allowedWpns.push(w);
        });
      }
      if (allowedWpns.length === 0 && allWeapons[currentEntry.weaponId]) {
        allowedWpns.push(allWeapons[currentEntry.weaponId]);
      }

      const activeWeapon = allWeapons[currentEntry.weaponId] || allowedWpns[0] || {};

      const optionsHtml = allowedWpns.map(w => {
        const isSel = (w.id === currentEntry.weaponId);
        return `<option value="${w.id}" ${isSel ? 'selected' : ''}>${w.displayName || w.name} (${w.weight || 50} kg)</option>`;
      }).join('');

      return `
        <div class="loadout-slot-card" data-slot="${slotDef.slot}">
          <div class="slot-card-header">
            <span class="slot-station-badge">STATION ${slotDef.slot}</span>
            <span class="slot-mount-type">${slotDef.mountType ? slotDef.mountType.toUpperCase() : 'EXTERNAL PYLON'}</span>
          </div>
          <h4 class="slot-title">${slotDef.name}</h4>
          
          <div class="slot-selector-wrap">
            <select class="loadout-weapon-select" data-slot="${slotDef.slot}">
              ${optionsHtml}
            </select>
          </div>

          <div class="slot-weapon-intel">
            <div class="intel-stat-row">
              <span class="intel-lbl">Type / Caliber:</span>
              <span class="intel-val">${activeWeapon.category?.toUpperCase() || 'CANNON'}</span>
            </div>
            <div class="intel-stat-row">
              <span class="intel-lbl">Guidance:</span>
              <span class="intel-val text-cyan">${activeWeapon.guidance?.toUpperCase() || 'DUMB'}</span>
            </div>
            <div class="intel-stat-row">
              <span class="intel-lbl">Warhead Damage:</span>
              <span class="intel-val">${activeWeapon.damage || 25} HP</span>
            </div>
            <div class="intel-stat-row">
              <span class="intel-lbl">Effective Range:</span>
              <span class="intel-val">${activeWeapon.range || 50} m</span>
            </div>
            <div class="intel-stat-row">
              <span class="intel-lbl">Payload Mass:</span>
              <span class="intel-val">${activeWeapon.weight || 50} kg</span>
            </div>
          </div>
        </div>
      `;
    }).join('');

    container.innerHTML = `
      <div class="loadout-overview-card">
        <div class="loadout-vehicle-banner">
          <div class="banner-title-block">
            <span class="banner-sub">${this.playerFaction.toUpperCase()} • ${unitSpec.domain?.toUpperCase() || 'AIR'}</span>
            <h3 class="banner-name">${unitSpec.displayName || unitSpec.name || this.chosenVehicle}</h3>
          </div>
          <div class="weight-meter-block">
            <div class="weight-label-row">
              <span class="weight-title" data-i18n="payloadWeight">Total Payload Weight</span>
              <span class="weight-numbers ${isOverweight ? 'text-red' : ''}">${currentWeight} / ${maxWeight} kg (${weightPercent}%)</span>
            </div>
            <div class="weight-progress-track">
              <div class="weight-progress-bar ${isOverweight ? 'bar-overweight' : (weightPercent > 85 ? 'bar-heavy' : 'bar-normal')}" style="width: ${weightPercent}%;"></div>
            </div>
          </div>
        </div>

        <div class="loadout-validation-banner ${valResult.valid ? 'status-valid' : 'status-invalid'}">
          <span class="status-icon">${valResult.valid ? '✓' : '⚠️'}</span>
          <span class="status-msg">${valResult.valid ? i18n.t('combatReadyNotice') : (valResult.errors[0] || i18n.t('loadoutInvalidNotice'))}</span>
        </div>
        ${presetsHtml}
      </div>

      <div class="loadout-slots-grid">
        ${slotsHtml}
      </div>
    `;

    // Attach click listeners to tactical preset buttons
    container.querySelectorAll('.preset-pill-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        soundManager.playClick();
        const pKey = btn.getAttribute('data-preset');
        this.currentLoadout = LoadoutManager.getPresetLoadout(this.chosenVehicle, pKey);
        this.renderLoadoutScreen();
      });
    });

    // Attach change listeners to weapon select dropdowns
    container.querySelectorAll('.loadout-weapon-select').forEach(sel => {
      sel.addEventListener('change', (e) => {
        soundManager.playClick();
        const slotNum = parseInt(sel.getAttribute('data-slot'), 10);
        const newWpnId = e.target.value;

        const entryIndex = this.currentLoadout.findIndex(item => item.slot === slotNum);
        if (entryIndex >= 0) {
          this.currentLoadout[entryIndex].weaponId = newWpnId;
        } else {
          this.currentLoadout.push({ slot: slotNum, weaponId: newWpnId });
        }

        this.renderLoadoutScreen();
      });
    });
  }

  // =========================================================================
  // 5. CONTROLS HELP SCREEN CONTENT
  // =========================================================================

  showControlsHelp() {
    this.modalControls.classList.remove('hidden');
    this._syncModalState();
    this.renderControlsContent('all');
  }

  showVehicleControls(vehicleType = 'all') {
    this.showControlsHelp();
    this.renderControlsContent(vehicleType);
  }

  getVehicleControlsData(vehicleType = 'all') {
    return [
      { key: 'W / S', desc: 'Throttle / Manual Transmission Gears / Naval Telegraph', group: 'flight' },
      { key: 'A / D', desc: 'Roll / Turn / Rudder Steering', group: 'flight' },
      { key: 'Q / E', desc: 'Rudder Yaw Trim / Coaxial Traverse', group: 'flight' },
      { key: 'G', desc: 'Landing Gear UP / DOWN', group: 'flight' },
      { key: 'B / MMB', desc: 'Internal Bomb Bay Doors & Release Bombs', group: 'flight' },
      { key: 'X', desc: 'Countermeasures: Dispense Flare & Chaff Bundle', group: 'defense' },
      { key: 'LMB', desc: 'Primary Fire: Main Cannon', group: 'combat' },
      { key: 'RMB', desc: 'Gunner Optics Zoom / Sight Mode', group: 'combat' },
      { key: 'Space', desc: 'Secondary Weapon Fire', group: 'combat' },
      { key: 'Left Ctrl', desc: 'Cycle Secondary Munitions', group: 'combat' },
      { key: 'R', desc: 'Reload Active Cannon', group: 'combat' },
      { key: 'V', desc: 'FLIR Targeting Pod Camera', group: 'sensors' },
      { key: 'N', desc: 'FLIR Thermal Mode Toggle', group: 'sensors' },
      { key: 'Z', desc: 'Targeting Pod Stepped Zoom', group: 'sensors' },
      { key: 'T / F', desc: 'Radar Lock & Target Designation (Air & Ground)', group: 'sensors' },
      { key: 'Tab', desc: 'Tactical Salvo Strike Map', group: 'tactical' },
      { key: 'Shift / U', desc: 'Weapon Tracking Camera', group: 'tactical' },
      { key: 'Mouse', desc: 'Free-Look Orbit Camera', group: 'tactical' },
      { key: 'C', desc: 'Recenter Camera Behind Vehicle', group: 'tactical' },
      { key: 'Esc', desc: 'Pause Match & In-Game Menu', group: 'tactical' }
    ];
  }

  renderControlsContent(tab = 'all') {
    const content = this.wrapper.querySelector('#controls-tab-content');
    if (!content) return;

    const isFa = (i18n && i18n.lang === 'fa');

    const allControls = [
      { key: 'W', desc: 'Aircraft: Fly toward 3D camera view (climb/dive) & auto-afterburner; Tanks/Ships: Move forward', descFa: 'هواگرد: پرواز در راستای دید سه‌بعدی دوربین (شیرجه/اوج‌گیری) و پس‌سوز خودکار؛ تانک و ناو: حرکت به جلو', tags: ['flight', 'armor', 'naval', 'sam'] },
      { key: 'S', desc: 'Reduce speed / Brake (Holding S after vehicle stops engages Reverse: 0.45s tank, 0.5s ship)', descFa: 'کاهش سرعت / ترمز (نگه‌داشتن S پس از توقف وسیله، دنده عقب را فعال می‌کند: ۰٫۴۵ث تانک، ۰٫۵ث شناور)', tags: ['flight', 'armor', 'naval', 'sam'] },
      { key: 'A / D', desc: 'Aircraft: Bank & turn left/right of camera view; Tanks/Ships: Hull-relative steer left / right', descFa: 'هواگرد: گردش و بنک به چپ/راست راستای دید دوربین؛ تانک و ناو: گردش بدنه به چپ / راست (کاملاً وابسته به جهت بدنه)', tags: ['flight', 'armor', 'naval', 'sam'] },
      { key: 'Arrow Left / Right', desc: 'Aircraft Roll Attitude (Roll around longitudinal axis without changing heading)', descFa: 'کنترل زاویه رول هواگرد (چرخش حول محور طولی بدون تغییر جهت پرواز یا هدینگ)', tags: ['flight'] },
      { key: 'Arrow Up / Down', desc: 'Aircraft Pitch Attitude (Pitch nose up/down; flight path follows aerodynamically)', descFa: 'کنترل زاویه پیچ هواگرد (بالا/پایین بردن دماغه؛ بردار سرعت با تأخیر آیرودینامیکی تعقیب می‌کند)', tags: ['flight'] },
      { key: 'Mouse', desc: '360° Unlimited Orbit Camera (Never moves vehicle; rotates view freely without gimbal lock; turrets follow aim)', descFa: 'چرخش آزاد و نامحدود ۳۶۰ درجه دوربین مبتنی بر کواترنیون (بدون قفل گیمبال؛ هرگز وسیله را هدایت نمی‌کند؛ برجک‌ها دید را دنبال می‌کنند)', tags: ['flight', 'armor', 'naval', 'sam'] },
      { key: 'C', desc: 'Recenter Camera directly behind vehicle heading', descFa: 'بازنشانی فوری زاویه دید دوربین دقیقاً پشت سر وسیله نقلیه', tags: ['flight', 'armor', 'naval', 'sam'] },
      { key: '+ / -', desc: 'Adjust Chase Camera Distance for ALL vehicles (Saved to settings)', descFa: 'تنظیم فاصله دوربین دید سوم‌شخص برای تمامی وسایل نقلیه (ذخیره در تنظیمات)', tags: ['flight', 'armor', 'naval', 'sam'] },
      { key: 'Mouse Wheel', desc: 'Cycle Weapons / Shells Only (Fixed camera distance; zoom via Settings slider or +/- keys)', descFa: 'تنها تعویض سلاح و نوع گلوله‌ها (بدون زوم ناخواسته؛ تنظیم فاصله با کلیدهای +/- یا اسلایدر تنظیمات)', tags: ['flight', 'armor', 'naval', 'sam'] },
      { key: 'Shift / U', desc: 'Weapon Tracking Camera (Hold to follow missile, bomb, or shell in flight until explosion)', descFa: 'دوربین تعقیب سلاح (نگه‌داشتن Shift برای همراهی موشک، بمب یا گلوله تا لحظه اصابت)', tags: ['flight', 'naval', 'sam', 'armor'] },
      { key: 'G', desc: 'Landing Gear UP / DOWN (Smooth animation; auto-retracts after takeoff)', descFa: 'چرخ و ارابه فرود هواگرد (باز / جمع) با انیمیشن پیوسته و جمع‌شدن خودکار پس از پرواز', tags: ['flight'] },
      { key: 'Tab', desc: '2D Tactical Salvo Strike Map (Warship & Bomber): Click targets (Shift/Ctrl for multi), Enter/Fire to launch', descFa: 'نقشه تاکتیکی ۲بعدی (شناور و بمب‌افکن): کلیک برای انتخاب هدف (Shift/Ctrl برای چندتایی)، Enter برای شلیک', tags: ['naval', 'flight'] },
      { key: 'LMB', desc: 'Primary Fire: Main Cannon / High-Velocity Gun / Selected Weapon', descFa: 'آتش اصلی: توپ اتوماتیک ۲۰ میلی‌متری / توپ اصلی تانک / برجک‌های ناو', tags: ['flight', 'armor', 'naval', 'sam'] },
      { key: 'RMB', desc: 'Gunner Optics Zoom / Sight Mode / SAM Radar Scope', descFa: 'بزرگ‌نمایی اپتیک دیده‌بان / زوم نشانه‌گیری / اسکوپ راداری PPI سامانه پدافند', tags: ['armor', 'naval', 'sam'] },
      { key: 'Space', desc: 'Secondary Weapon Fire (Coaxial MG / AAM Missile / VLS Cruise Missile)', descFa: 'شلیک سلاح ثانویه (مسلسل هم‌محور تانک / موشک حرارتی / موشک کروز VLS ناو)', tags: ['flight', 'armor', 'naval', 'sam'] },
      { key: 'Left Ctrl', desc: 'Cycle Secondary Munitions / Alternate Shell Types', descFa: 'چرخش میان مهمات ثانویه و تغییر نوع گلوله‌های زره‌پوش', tags: ['flight', 'armor', 'naval', 'sam'] },
      { key: 'R', desc: 'Reload Active Cannon / Cycle Air-to-Air Missile Seeker', descFa: 'بارگذاری مجدد خشاب توپ / انتخاب جستجوگر موشک هوا‌به‌هوا', tags: ['flight', 'armor'] },
      { key: 'V', desc: 'Electro-Optical FLIR Targeting Pod Camera (Fighters & Bombers)', descFa: 'دوربین غلاف الکترواپتیکال و دید حرارتی FLIR (جنگنده و بمب‌افکن)', tags: ['flight'] },
      { key: 'N', desc: 'FLIR Thermal Mode Toggle (White-Hot / Black-Hot / Off)', descFa: 'تغییر فیلتر دید حرارتی FLIR (گرم‌سفید / گرم‌سیاه / خاموش)', tags: ['flight'] },
      { key: 'Z', desc: 'Targeting Pod Stepped Zoom (1x, 4x, 12x, 24x)', descFa: 'تغییر مرحله‌ای زوم پاد نشانه‌گیری (۱x، ۴x، ۱۲x، ۲۴x)', tags: ['flight'] },
      { key: 'T / F', desc: 'Radar Lock / Laser Target Designation on Ground Target / Tank Smoke', descFa: 'قفل راداری و نشانه‌گذاری لیزری نقطه هدف با غلاف FLIR / پرتاب نارنجک دودزا در تانک', tags: ['flight', 'sam', 'armor'] },
      { key: 'B / MMB', desc: 'Internal Bomb Bay Doors & Release Guided/Free-Fall Bombs', descFa: 'درب‌های محفظه بمب داخلی و رهاسازی بمب‌های هدایت‌شونده و سقوط آزاد', tags: ['flight'] },
      { key: 'X', desc: 'Countermeasures: Dispense Flare & Chaff Bundle / Radar Silence', descFa: 'اقدامات متقابل: پرتاب بسته شراره/چف (هوایی) یا سکوت راداری پدافند', tags: ['flight', 'sam'] },
      { key: 'C', desc: 'Free-Look Orbit Camera', descFa: 'دوربین دید آزاد و پیرامونی (Free-Look)', tags: ['flight', 'armor', 'naval', 'sam'] },
      { key: 'Esc', desc: 'Pause Match & In-Game Menu', descFa: 'توقف موقت بازی و منوی حین نبرد', tags: ['flight', 'armor', 'naval', 'sam'] }
    ];

    const filtered = (tab === 'all') ? allControls : allControls.filter(c => c.tags && c.tags.includes(tab));

    content.innerHTML = `
      <table class="controls-data-table">
        <thead>
          <tr>
            <th style="width: 220px;">${isFa ? 'کلید یا ورودی' : 'KEYBINDING'}</th>
            <th>${isFa ? 'عملکرد و مشخصات سامانه رزمی' : 'FUNCTION & SYSTEM SPECIFICATION'}</th>
          </tr>
        </thead>
        <tbody>
          ${filtered.map(item => `
            <tr>
              <td><kbd class="tactical-kbd">${item.key}</kbd></td>
              <td class="control-desc-cell">${isFa ? item.descFa : item.desc}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  // =========================================================================
  // 6. SPAWN SELECTION & MATCH LAUNCH
  // =========================================================================

  showSpawnSelection({ vehicleType = 'tank', onDeploy = null, onChangeVehicle = null } = {}) {
    const targetMap = this.effectiveMapId || this.selectedMapId || 'desert_outpost';
    if (this.gameState && typeof this.gameState.setMap === 'function') {
      this.gameState.setMap(targetMap);
    }

    if (!this.spawnSelector) {
      this.spawnSelector = new SpawnSelector({
        wrapper: this.wrapper,
        gameState: this.gameState,
        onDeploy,
        onChangeVehicle,
        onCancel: () => {
          if (onChangeVehicle) onChangeVehicle();
        }
      });
    }
    this.spawnSelector.open({
      vehicleType,
      gameState: this.gameState,
      onDeploy,
      onChangeVehicle
    });
  }

  setForcedEnvironment({ weather = null, timeOfDay = null } = {}) {
    this.forcedWeather = weather;
    this.forcedTimeOfDay = timeOfDay;
    if (weather) {
      this.selectedWeather = weather;
      this._highlightChips('#setup-weather-group', weather);
    }
    if (timeOfDay) {
      this.selectedTimeOfDay = timeOfDay;
      this._highlightChips('#setup-tod-group', timeOfDay);
    }
  }

  startGame() {
    this.switchScreen('GAME');
    this.endScreenShown = false;
    if (this.modalPause) this.modalPause.classList.add('hidden');
    if (this.modalEnd) this.modalEnd.classList.add('hidden');
    if (this.spawnSelector) this.spawnSelector.hide();
    this._syncModalState();

    // Resolve environment (weighted random per match unless forced by hook or selection)
    const env = rollMatchEnvironment({
      forceWeather: (this.forcedWeather || (this.selectedWeather !== 'auto' && this.selectedWeather !== 'random' ? this.selectedWeather : null)),
      forceTimeOfDay: (this.forcedTimeOfDay || (this.selectedTimeOfDay !== 'auto' && this.selectedTimeOfDay !== 'random' ? this.selectedTimeOfDay : null))
    });
    this.activeMatchWeather = env.weather;
    this.activeMatchTimeOfDay = env.timeOfDay;

    const wPreset = WEATHER_PRESETS[env.weather] || {};
    const visPct = Math.round((wPreset.visibilityFactor !== undefined ? wPreset.visibilityFactor : 1.0) * 100);
    console.log(`[Match Start Environment] Weather: ${env.weather} (${wPreset.name || env.weather}) | Visibility: ${visPct}% | TimeOfDay: ${env.timeOfDay} | Map: ${this.effectiveMapId || this.selectedMapId}`);

    if (this.callbacks.onStartGame) {
      this.callbacks.onStartGame({
        playerCount: this.playerCount,
        difficulty: this.difficulty,
        controlMode: this.controlMode,
        chosenVehicle: this.chosenVehicle,
        faction: this.playerFaction,
        enemyFaction: this.enemyFaction,
        loadout: this.currentLoadout,
        spawnPointId: this.selectedSpawnPointId,
        spawnMode: this.selectedSpawnMode,
        mapId: this.effectiveMapId || this.selectedMapId,
        timeOfDay: env.timeOfDay,
        weather: env.weather
      });
    }
  }

  restartGame() {
    this.switchScreen('GAME');
    this.endScreenShown = false;
    if (this.modalPause) this.modalPause.classList.add('hidden');
    if (this.modalEnd) this.modalEnd.classList.add('hidden');
    if (this.modalConfirm) this.modalConfirm.classList.add('hidden');
    if (this.modalControls) this.modalControls.classList.add('hidden');
    if (this.modalDestroyed) this.modalDestroyed.classList.add('hidden');
    if (this.modalSettings) this.modalSettings.classList.add('hidden');
    this._syncModalState();

    // Re-roll environment on match restart if set to auto/random
    const env = rollMatchEnvironment({
      forceWeather: (this.forcedWeather || (this.selectedWeather !== 'auto' && this.selectedWeather !== 'random' ? this.selectedWeather : null)),
      forceTimeOfDay: (this.forcedTimeOfDay || (this.selectedTimeOfDay !== 'auto' && this.selectedTimeOfDay !== 'random' ? this.selectedTimeOfDay : null))
    });
    this.activeMatchWeather = env.weather;
    this.activeMatchTimeOfDay = env.timeOfDay;

    const wPreset = WEATHER_PRESETS[env.weather] || {};
    const visPct = Math.round((wPreset.visibilityFactor !== undefined ? wPreset.visibilityFactor : 1.0) * 100);
    console.log(`[Match Restart Environment] Weather: ${env.weather} (${wPreset.name || env.weather}) | Visibility: ${visPct}% | TimeOfDay: ${env.timeOfDay} | Map: ${this.effectiveMapId || this.selectedMapId}`);

    if (this.callbacks.onRestart) {
      this.callbacks.onRestart({
        playerCount: this.playerCount,
        difficulty: this.difficulty,
        chosenVehicle: this.chosenVehicle,
        faction: this.playerFaction,
        enemyFaction: this.enemyFaction,
        loadout: this.currentLoadout,
        mapId: this.effectiveMapId || this.selectedMapId,
        timeOfDay: env.timeOfDay,
        weather: env.weather
      });
    }
  }

  quitToMenu() {
    this.switchScreen('MENU');
    this.endScreenShown = false;
    if (this.modalPause) this.modalPause.classList.add('hidden');
    if (this.modalEnd) this.modalEnd.classList.add('hidden');
    if (this.modalConfirm) this.modalConfirm.classList.add('hidden');
    if (this.modalControls) this.modalControls.classList.add('hidden');
    if (this.modalDestroyed) this.modalDestroyed.classList.add('hidden');
    if (this.modalSettings) this.modalSettings.classList.add('hidden');
    this._syncModalState();

    if (this.callbacks.onQuitToMenu) {
      this.callbacks.onQuitToMenu();
    }
  }

  togglePause(forceState = null) {
    if (this.currentScreen !== 'GAME' && this.currentScreen !== 'PAUSED') return;
    const shouldPause = (forceState !== null) ? forceState : (this.currentScreen === 'GAME');

    if (shouldPause) {
      this.currentScreen = 'PAUSED';
      this.modalPause.classList.remove('hidden');
      soundManager.startMenuAmbience();
      if (document.exitPointerLock) document.exitPointerLock();
      this._syncModalState();
    } else {
      this.currentScreen = 'GAME';
      this.modalPause.classList.add('hidden');
      if (this.modalControls) this.modalControls.classList.add('hidden');
      if (this.modalSettings) this.modalSettings.classList.add('hidden');
      if (this.modalConfirm) this.modalConfirm.classList.add('hidden');
      soundManager.stopMenuAmbience();
      this._syncModalState();
    }

    if (this.callbacks.onPauseToggle) {
      this.callbacks.onPauseToggle(shouldPause);
    }
  }

  triggerGameOver(isVictory = false, stats = {}) {
    let matchDuration = stats.matchDuration;
    if (!matchDuration && stats.duration !== undefined) {
      const m = Math.floor(stats.duration / 60);
      const s = Math.floor(stats.duration % 60);
      matchDuration = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    let accuracy = stats.accuracy;
    if (accuracy === undefined && stats.shotsFired > 0) {
      accuracy = Math.round((stats.shotsHit / stats.shotsFired) * 100);
    }
    return this.showEndScreen({
      isVictory: Boolean(isVictory),
      matchDuration,
      unitsLost: stats.unitsLost,
      killsAir: stats.killsAir,
      killsGround: stats.killsGround,
      killsSea: stats.killsSea,
      shotsFired: stats.shotsFired,
      accuracy,
      damageDealt: stats.damageDealt,
      totalScore: stats.totalScore
    });
  }

  showEndScreen(results = {}) {
    if (this.endScreenShown) return;
    this.endScreenShown = true;
    this.currentScreen = 'GAMEOVER';

    if (document.exitPointerLock) document.exitPointerLock();

    const isVictory = Boolean(results.isVictory);
    this.endIcon.textContent = isVictory ? '🏆' : '💀';
    this.endTitle.textContent = isVictory ? i18n.t('victory') : i18n.t('defeat');
    this.endDesc.textContent = isVictory ? i18n.t('victoryDesc') : i18n.t('defeatDesc');

    const cardBox = this.wrapper.querySelector('#end-card-box');
    if (cardBox) {
      if (isVictory) {
        cardBox.classList.remove('defeat-border');
        cardBox.classList.add('victory-border');
      } else {
        cardBox.classList.remove('victory-border');
        cardBox.classList.add('defeat-border');
      }
    }

    // Populate statistics
    if (this.statDuration) this.statDuration.textContent = results.matchDuration || '02:45';
    if (this.statLost) this.statLost.textContent = results.unitsLost !== undefined ? results.unitsLost : 1;
    if (this.statKillsAir) this.statKillsAir.textContent = results.killsAir || 0;
    if (this.statKillsGround) this.statKillsGround.textContent = results.killsGround || 0;
    if (this.statKillsSea) this.statKillsSea.textContent = results.killsSea || 0;
    if (this.statShotsFired) this.statShotsFired.textContent = results.shotsFired || 0;
    if (this.statAccuracy) this.statAccuracy.textContent = `${results.accuracy || 0}%`;
    if (this.statDamageDealt) this.statDamageDealt.textContent = results.damageDealt || 0;
    if (this.statTotalScore) this.statTotalScore.textContent = `${results.totalScore || 0} PTS`;

    this.modalEnd.classList.remove('hidden');
    soundManager.startMenuAmbience();
    this._syncModalState();
  }

  showVehicleDestroyed(data = {}, onRespawn = null) {
    if (this.endScreenShown || this.currentScreen !== 'GAME') return;
    const tickets = (typeof data === 'number') ? data : (data.remainingTickets !== undefined ? data.remainingTickets : 0);
    if (this.destroyedTicketsVal) {
      this.destroyedTicketsVal.textContent = tickets.toString();
    }
    if (typeof onRespawn === 'function') {
      this._onVehicleRespawnCallback = onRespawn;
    }
    this.modalDestroyed.classList.remove('hidden');
    if (document.exitPointerLock) document.exitPointerLock();
    this._syncModalState();
  }

  hideVehicleDestroyed() {
    if (this.modalDestroyed) {
      this.modalDestroyed.classList.add('hidden');
      this._syncModalState();
    }
  }

  openConfirmModal(action, onConfirm) {
    if (action === 'restart') {
      this.confirmTitle.textContent = i18n.t('confirmRestartTitle');
      this.confirmDesc.textContent = i18n.t('confirmRestartDesc');
    } else {
      this.confirmTitle.textContent = i18n.t('confirmQuitTitle');
      this.confirmDesc.textContent = i18n.t('confirmQuitDesc');
    }

    const handleYes = () => {
      soundManager.playClick();
      this.modalConfirm.classList.add('hidden');
      this.btnConfirmYes.removeEventListener('click', handleYes);
      this._syncModalState();
      if (onConfirm) onConfirm();
    };

    const handleCancel = () => {
      soundManager.playClick();
      this.modalConfirm.classList.add('hidden');
      this.btnConfirmYes.removeEventListener('click', handleYes);
      this.btnConfirmCancel.removeEventListener('click', handleCancel);
      this._syncModalState();
    };

    this.btnConfirmYes.addEventListener('click', handleYes);
    this.btnConfirmCancel.addEventListener('click', handleCancel);
    this.modalConfirm.classList.remove('hidden');
    this._syncModalState();
  }

  _highlightChips(selector, activeVal) {
    const parent = this.wrapper.querySelector(selector);
    if (!parent) return;
    parent.querySelectorAll('.select-chip').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-val') === String(activeVal));
    });
  }

  _highlightCards(selector, activeVal) {
    const parent = this.wrapper.querySelector(selector);
    if (!parent) return;
    parent.querySelectorAll('.map-card').forEach(card => {
      card.classList.toggle('active', card.getAttribute('data-val') === String(activeVal));
    });
  }

  refreshTexts() {
    this.wrapper.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      const val = i18n.t(key);
      if (val) {
        if (el.tagName === 'INPUT' && el.type === 'text') {
          el.placeholder = val;
        } else {
          el.textContent = val;
        }
      }
    });
    this._renderMapCards();
  }

  _attachKeyListeners() {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.currentScreen === 'GAME') {
          this.togglePause(true);
        } else if (this.currentScreen === 'PAUSED') {
          if (!this.modalConfirm.classList.contains('hidden')) {
            this.modalConfirm.classList.add('hidden');
          } else if (!this.modalSettings.classList.contains('hidden')) {
            this.modalSettings.classList.add('hidden');
          } else if (!this.modalControls.classList.contains('hidden')) {
            this.modalControls.classList.add('hidden');
          } else {
            this.togglePause(false);
          }
        }
      }
    });
  }

  _initNetworkListeners() {
    this.networkManager.on('roomCreated', (code) => {
      if (this.displayRoomCode) this.displayRoomCode.textContent = code;
    });
    this.networkManager.on('roomJoined', (code) => {
      if (this.joinStatusMessage) {
        this.joinStatusMessage.textContent = `Joined Room: ${code}`;
        this.joinStatusMessage.className = 'status-msg-pill success';
      }
    });
    this.networkManager.on('playerJoined', () => this.updateLobbySlots());
    this.networkManager.on('playerLeft', () => this.updateLobbySlots());
  }

  switchToHostTab() {
    this.tabBtnHost.classList.add('active');
    this.tabBtnJoin.classList.remove('active');
    this.panelHostRoom.classList.remove('hidden');
    this.panelJoinRoom.classList.add('hidden');
    this.networkManager.createRoom().then(code => {
      if (this.displayRoomCode) this.displayRoomCode.textContent = code;
      this.updateLobbySlots();
    }).catch(err => console.warn('[Net Error]', err));
  }

  switchToJoinTab() {
    this.tabBtnJoin.classList.add('active');
    this.tabBtnHost.classList.remove('active');
    this.panelJoinRoom.classList.remove('hidden');
    this.panelHostRoom.classList.add('hidden');
  }

  actionJoinRoom() {
    const code = this.inputJoinCode.value.trim().toUpperCase();
    if (!code || code.length < 5) return;
    this.btnActionJoin.disabled = true;
    this.networkManager.joinRoom(code).then(() => {
      this.btnActionJoin.disabled = false;
      this.updateLobbySlots();
    }).catch(err => {
      this.btnActionJoin.disabled = false;
      if (this.joinStatusMessage) {
        this.joinStatusMessage.textContent = 'Connection failed';
        this.joinStatusMessage.className = 'status-msg-pill error';
      }
    });
  }

  updateLobbySlots() {
    if (!this.lobbySlotsList) return;
    const maxPlayers = this.playerCount || 2;
    const connected = this.networkManager.getConnectedSlots();
    let slotsHtml = '';
    for (let slot = 1; slot <= maxPlayers; slot++) {
      const isFilled = connected.includes(slot);
      const isMe = (slot === this.networkManager.slotId);
      slotsHtml += `
        <div class="lobby-slot-pill ${isFilled ? 'filled' : 'empty'}">
          <span class="slot-num">P${slot}</span>
          <span class="slot-name">${isFilled ? (isMe ? 'YOU' : 'REMOTE') : 'WAITING...'}</span>
        </div>
      `;
    }
    this.lobbySlotsList.innerHTML = slotsHtml;
  }

  isPauseOpen() {
    return this.currentScreen === 'PAUSED';
  }

  isAnyModalOpen() {
    return Boolean(
      (this.modalPause && !this.modalPause.classList.contains('hidden')) ||
      (this.modalConfirm && !this.modalConfirm.classList.contains('hidden')) ||
      (this.modalEnd && !this.modalEnd.classList.contains('hidden')) ||
      (this.modalDestroyed && !this.modalDestroyed.classList.contains('hidden')) ||
      (this.modalSettings && !this.modalSettings.classList.contains('hidden')) ||
      (this.modalControls && !this.modalControls.classList.contains('hidden')) ||
      (this.modalAbout && !this.modalAbout.classList.contains('hidden')) ||
      (this.modalMultiplayer && !this.modalMultiplayer.classList.contains('hidden'))
    );
  }

  _syncModalState() {
    const isOpen = this.isAnyModalOpen();
    if (this.wrapper) {
      this.wrapper.classList.toggle('has-modal-open', isOpen);
    }
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('modal-dialog-open', isOpen);
    }
    if (typeof this.onModalStateChange === 'function') {
      this.onModalStateChange(isOpen);
    }
  }

  destroy() {
    if (this.vehiclePreview) {
      this.vehiclePreview.destroy();
      this.vehiclePreview = null;
    }
    if (this.wrapper && this.wrapper.parentNode) {
      this.wrapper.parentNode.removeChild(this.wrapper);
    }
  }
}
