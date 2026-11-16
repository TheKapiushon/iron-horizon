/**
 * Iron Horizon - Live Physics Tuning Panel (Stage 4 / Bug 4)
 * ARCHITECTURE RULE: Visual UI overlay only. Interacts cleanly with src/core/physicsConfig.js.
 * Opened/Closed with F4 key. Real-time changes immediately alter simulation state without restarting.
 */

import { getPhysicsConfig, updatePhysicsParam, resetPhysicsToDefaults, exportPhysicsJson, onPhysicsChange } from '../core/physicsConfig.js';
import unitsConfig from '../../data/units.json' assert { type: 'json' };

export class TuningPanel {
  constructor(parentContainer) {
    this.container = parentContainer || document.body;
    this.isOpen = false;
    this.activeCategory = 'aircraft';
    this.selectedHardpointId = 'hp_wing_l_out';
    this.selectedShipLaunchPointId = 'lp_cruise_fwd_port';
    this.toastTimer = null;

    this.categories = [
      { id: 'aircraft', name: '✈️ Aircraft (F-16/MiG-29)', unitType: 'fighter' },
      { id: 'tank', name: '🛡️ Battle Tank', unitType: 'tank' },
      { id: 'ship', name: '⚓ Naval Frigate', unitType: 'ship' },
      { id: 'sam_long', name: '🎯 SAM Long (S-400)', unitType: 'sam_long' },
      { id: 'sam_medium', name: '🚀 SAM Med (Patriot)', unitType: 'sam_medium' }
    ];

    // Schema defining slider ranges, steps, units and explanations
    this.paramSchema = {
      aircraft: [
        { key: 'maxSpeed', label: 'Max Speed', unit: 'm/s', min: 15, max: 90, step: 1, desc: 'Top level flight airspeed at 100% throttle' },
        { key: 'stallSpeed', label: 'Stall Speed', unit: 'm/s', min: 8, max: 30, step: 0.5, desc: 'Speed below which wing loses lift and nose drops' },
        { key: 'turnRate', label: 'Yaw / Rudder Rate', unit: 'rad/s', min: 0.4, max: 3.5, step: 0.05, desc: 'Rudder steering and mouse-aim yaw authority' },
        { key: 'rollRate', label: 'Roll / Bank Rate', unit: 'rad/s', min: 1.0, max: 6.0, step: 0.1, desc: 'Aileron roll responsiveness into banked turns' },
        { key: 'pitchRate', label: 'Pitch / Elevator Rate', unit: 'rad/s', min: 0.5, max: 4.0, step: 0.1, desc: 'Elevator pull and dive response to mouse-aim' },
        { key: 'acceleration', label: 'Engine Acceleration', unit: 'm/s²', min: 2.0, max: 25.0, step: 0.5, desc: 'Jet engine thrust spool-up rate' },
        { key: 'drag', label: 'Aerodynamic Drag', unit: 'm/s²', min: 1.0, max: 15.0, step: 0.5, desc: 'Deceleration rate when cutting throttle' },
        { key: 'climbRate', label: 'Climb Speed Bleed', unit: 'factor', min: 5.0, max: 35.0, step: 1.0, desc: 'Kinetic energy lost while climbing uphill' },
        { key: 'diveAccel', label: 'Dive Speed Gain', unit: 'factor', min: 5.0, max: 35.0, step: 1.0, desc: 'Gravitational acceleration gained when diving' },
        { key: 'ceiling', label: 'Flight Altitude Ceiling', unit: 'm', min: 60.0, max: 300.0, step: 5.0, desc: 'Max operational ceiling altitude before leveling off' },
        { key: 'fighterScreenWidthRatio', label: 'Screen Width Ratio', unit: 'ratio', min: 0.30, max: 0.95, step: 0.01, desc: 'Aircraft wingspan screen fill percentage (default 0.70 = 70% width)' },
        { key: 'fighterScreenAnchorY', label: 'Screen Anchor Y', unit: 'ratio', min: 0.45, max: 0.85, step: 0.01, desc: 'Aircraft vertical anchor from screen top (~0.64 = 64% from top)' },
        { key: 'speedLines.minSpeedRatio', label: 'Speed Lines Min Ratio', unit: 'ratio', min: 0.40, max: 0.95, step: 0.05, desc: 'Airspeed ratio (speed/maxSpeed) below which streak lines are completely hidden (0%)' },
        { key: 'speedLines.maxOpacity', label: 'Speed Lines Max Opacity', unit: 'alpha', min: 0.05, max: 0.70, step: 0.05, desc: 'Maximum subtle streak opacity at top speed and WEP' },
        { key: 'speedLines.afterburnerBoost', label: 'Afterburner Streak Boost', unit: 'boost', min: 0.0, max: 0.60, step: 0.05, desc: 'Additional opacity boost when WEP / afterburner is engaged' }
      ],
      tank: [
        { key: 'maxSpeed', label: 'Max Forward Speed', unit: 'm/s', min: 3.0, max: 20.0, step: 0.5, desc: 'Top speed on level ground in high gear' },
        { key: 'acceleration', label: 'Engine Acceleration', unit: 'm/s²', min: 1.0, max: 15.0, step: 0.5, desc: 'Diesel turbine acceleration and torque spool-up' },
        { key: 'braking', label: 'Emergency Braking', unit: 'm/s²', min: 4.0, max: 30.0, step: 1.0, desc: 'Track braking deceleration force' },
        { key: 'hullTurnRate', label: 'Hull Steering Rate', unit: 'rad/s', min: 0.4, max: 3.0, step: 0.05, desc: 'Differential track steering and pivot rate' },
        { key: 'turretRate', label: 'Turret Traverse Rate', unit: 'rad/s', min: 0.3, max: 3.0, step: 0.05, desc: 'Electric/hydraulic turret rotation speed' },
        { key: 'gunElevationLimits.minPitch', label: 'Gun Depression (Down)', unit: 'rad', min: -0.40, max: 0.0, step: 0.01, desc: 'Lowest barrel depression angle (-0.16 rad = -9.2°)' },
        { key: 'gunElevationLimits.maxPitch', label: 'Gun Elevation (Up)', unit: 'rad', min: 0.15, max: 1.2, step: 0.01, desc: 'Highest barrel elevation angle (+0.40 rad = +22.9°)' },
        { key: 'slopeLimit', label: 'Max Slope Grade Limit', unit: 'grade', min: 0.25, max: 0.90, step: 0.02, desc: 'Steepest slope grade climbable before tracks slip' },
        { key: 'suspensionStiffness', label: 'Suspension Stiffness', unit: 'K', min: 8.0, max: 50.0, step: 1.0, desc: 'Spring response rate under 4 track contact points' },
        { key: 'suspensionDamping', label: 'Suspension Damping', unit: 'rate', min: 2.0, max: 20.0, step: 0.5, desc: 'Shock absorber damping preventing chassis oscillation' }
      ],
      ship: [
        { key: 'maxSpeed', label: 'Flank Speed', unit: 'm/s', min: 2.0, max: 18.0, step: 0.5, desc: 'Maximum sustained naval speed at FULL telegraph' },
        { key: 'acceleration', label: 'Naval Acceleration', unit: 'm/s²', min: 0.1, max: 3.0, step: 0.05, desc: 'Boiler / turbine spool rate with displacement inertia' },
        { key: 'braking', label: 'Water Drag / Stop Decel', unit: 'm/s²', min: 0.1, max: 2.5, step: 0.05, desc: 'Hydrodynamic stopping resistance' },
        { key: 'rudderRate', label: 'Rudder Traverse Rate', unit: 'rad/s', min: 0.1, max: 1.5, step: 0.05, desc: 'Rudder deflection speed' },
        { key: 'turningRadius', label: 'Tactical Turning Radius', unit: 'm', min: 20.0, max: 150.0, step: 5.0, desc: 'Hydrodynamic turning circle radius (omega = speed/R)' },
        { key: 'waveResponse.pitchClampDeg', label: 'Wave Pitch Visual Clamp', unit: 'deg', min: 2.0, max: 15.0, step: 0.5, desc: 'Strict visual pitch clamp keeping ship horizontal' },
        { key: 'waveResponse.rollClampDeg', label: 'Wave Roll Visual Clamp', unit: 'deg', min: 4.0, max: 25.0, step: 0.5, desc: 'Strict visual roll clamp under ocean swell' },
        { key: 'waveResponse.heelFactor', label: 'Turn Heeling Factor', unit: 'factor', min: 0.02, max: 0.40, step: 0.01, desc: 'Centrifugal hull lean/roll into high-speed turns' },
        { key: 'waveResponse.heelDamping', label: 'Heel Damping', unit: 'rate', min: 0.5, max: 6.0, step: 0.1, desc: 'Damping rate smoothing the heeling motion' },
        { key: 'waveResponse.wavePitchDamping', label: 'Wave Response Damping', unit: 'rate', min: 1.0, max: 10.0, step: 0.2, desc: 'Damping response to 4 bow/stern/port/stbd water samples' }
      ],
      sam_long: [
        { key: 'maxSpeed', label: 'Chassis Top Speed', unit: 'm/s', min: 2.0, max: 15.0, step: 0.5, desc: 'Max road speed for heavy TEL missile transporter' },
        { key: 'acceleration', label: 'Chassis Acceleration', unit: 'm/s²', min: 1.0, max: 10.0, step: 0.5, desc: 'Engine acceleration spool-up' },
        { key: 'braking', label: 'Braking Deceleration', unit: 'm/s²', min: 4.0, max: 25.0, step: 1.0, desc: 'Chassis brake force' },
        { key: 'hullTurnRate', label: 'Hull Steering Rate', unit: 'rad/s', min: 0.3, max: 2.5, step: 0.05, desc: 'Steering turn rate' },
        { key: 'turretRate', label: 'Launcher Traverse Rate', unit: 'rad/s', min: 0.2, max: 2.5, step: 0.05, desc: 'Missile canister traverse and slew speed' },
        { key: 'slopeLimit', label: 'Max Slope Grade Limit', unit: 'grade', min: 0.20, max: 0.80, step: 0.02, desc: 'Steepest slope TEL vehicle can navigate' },
        { key: 'suspensionStiffness', label: 'Suspension Stiffness', unit: 'K', min: 10.0, max: 50.0, step: 1.0, desc: 'Suspension spring firmness' }
      ],
      sam_medium: [
        { key: 'maxSpeed', label: 'Tactical Top Speed', unit: 'm/s', min: 3.0, max: 18.0, step: 0.5, desc: 'Agile tactical mobile SAM chassis speed' },
        { key: 'acceleration', label: 'Engine Acceleration', unit: 'm/s²', min: 1.0, max: 12.0, step: 0.5, desc: 'Mobile SAM sprint acceleration' },
        { key: 'braking', label: 'Braking Deceleration', unit: 'm/s²', min: 4.0, max: 25.0, step: 1.0, desc: 'Rapid emergency stop force' },
        { key: 'hullTurnRate', label: 'Hull Steering Rate', unit: 'rad/s', min: 0.4, max: 3.0, step: 0.05, desc: 'Chassis agility' },
        { key: 'turretRate', label: 'Radar Traverse Rate', unit: 'rad/s', min: 0.4, max: 3.0, step: 0.05, desc: 'Track radar and missile mount slew rate' },
        { key: 'slopeLimit', label: 'Max Slope Grade Limit', unit: 'grade', min: 0.25, max: 0.85, step: 0.02, desc: 'Terrain slope grade threshold' },
        { key: 'suspensionStiffness', label: 'Suspension Stiffness', unit: 'K', min: 10.0, max: 50.0, step: 1.0, desc: 'Suspension firmness' }
      ]
    };

    this._createDom();
    this._bindEvents();
  }

  _createDom() {
    this.wrapper = document.createElement('div');
    this.wrapper.id = 'iron-tuning-panel';
    this.wrapper.style.display = 'none';
    this.wrapper.innerHTML = `
      <style>
        #iron-tuning-panel {
          position: fixed;
          top: 48px;
          right: 32px;
          width: 520px;
          max-height: calc(100vh - 96px);
          background: rgba(10, 16, 26, 0.94);
          border: 1px solid rgba(56, 189, 248, 0.4);
          border-radius: 8px;
          box-shadow: 0 12px 36px rgba(0, 0, 0, 0.75), 0 0 20px rgba(56, 189, 248, 0.15);
          color: #e2e8f0;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, monospace, sans-serif;
          z-index: 99999;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          backdrop-filter: blur(12px);
          user-select: none;
        }
        .itp-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 12px 16px;
          background: linear-gradient(90deg, rgba(30, 41, 59, 0.9) 0%, rgba(15, 23, 42, 0.9) 100%);
          border-bottom: 1px solid rgba(56, 189, 248, 0.25);
        }
        .itp-title {
          font-size: 13px;
          font-weight: 800;
          letter-spacing: 0.8px;
          color: #38bdf8;
          text-transform: uppercase;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .itp-close-btn {
          background: transparent;
          border: 1px solid rgba(255, 255, 255, 0.15);
          color: #94a3b8;
          width: 26px;
          height: 26px;
          border-radius: 4px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 14px;
          transition: all 0.15s ease;
        }
        .itp-close-btn:hover {
          background: rgba(239, 68, 68, 0.25);
          border-color: #ef4444;
          color: #f87171;
        }
        .itp-tabs {
          display: flex;
          background: rgba(15, 23, 42, 0.8);
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          overflow-x: auto;
        }
        .itp-tab {
          flex: 1;
          padding: 8px 10px;
          background: transparent;
          border: none;
          color: #94a3b8;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
          text-align: center;
          white-space: nowrap;
          border-bottom: 2px solid transparent;
          transition: all 0.15s ease;
        }
        .itp-tab:hover {
          color: #e2e8f0;
          background: rgba(255, 255, 255, 0.03);
        }
        .itp-tab.active {
          color: #38bdf8;
          background: rgba(56, 189, 248, 0.08);
          border-bottom: 2px solid #38bdf8;
        }
        .itp-body {
          padding: 14px 16px;
          overflow-y: auto;
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .itp-param-card {
          background: rgba(30, 41, 59, 0.45);
          border: 1px solid rgba(255, 255, 255, 0.06);
          border-radius: 6px;
          padding: 8px 12px;
          display: flex;
          flex-direction: column;
          gap: 6px;
          transition: border-color 0.15s ease;
        }
        .itp-param-card:hover {
          border-color: rgba(56, 189, 248, 0.3);
          background: rgba(30, 41, 59, 0.65);
        }
        .itp-param-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .itp-param-label {
          font-size: 12px;
          font-weight: 600;
          color: #f1f5f9;
        }
        .itp-param-val-badge {
          font-size: 11px;
          font-family: monospace;
          color: #4ade80;
          background: rgba(34, 197, 94, 0.12);
          border: 1px solid rgba(34, 197, 94, 0.3);
          padding: 1px 6px;
          border-radius: 4px;
        }
        .itp-param-control {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .itp-slider {
          flex: 1;
          height: 6px;
          accent-color: #38bdf8;
          cursor: pointer;
        }
        .itp-num-input {
          width: 72px;
          background: rgba(15, 23, 42, 0.85);
          border: 1px solid rgba(56, 189, 248, 0.3);
          border-radius: 4px;
          color: #e2e8f0;
          padding: 3px 6px;
          font-size: 11px;
          font-family: monospace;
          text-align: right;
        }
        .itp-num-input:focus {
          outline: none;
          border-color: #4ade80;
          box-shadow: 0 0 6px rgba(74, 222, 128, 0.35);
        }
        .itp-param-desc {
          font-size: 10px;
          color: #94a3b8;
          line-height: 1.3;
        }
        .itp-footer {
          padding: 10px 16px;
          background: rgba(15, 23, 42, 0.95);
          border-top: 1px solid rgba(255, 255, 255, 0.08);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .itp-action-btn {
          padding: 6px 12px;
          font-size: 11px;
          font-weight: 600;
          border-radius: 4px;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 6px;
          transition: all 0.15s ease;
        }
        .itp-reset-btn {
          background: rgba(239, 68, 68, 0.15);
          border: 1px solid rgba(239, 68, 68, 0.35);
          color: #fca5a5;
        }
        .itp-reset-btn:hover {
          background: rgba(239, 68, 68, 0.3);
          border-color: #ef4444;
          color: #fee2e2;
        }
        .itp-copy-btn {
          background: rgba(56, 189, 248, 0.15);
          border: 1px solid rgba(56, 189, 248, 0.35);
          color: #bae6fd;
        }
        .itp-copy-btn:hover {
          background: rgba(56, 189, 248, 0.3);
          border-color: #38bdf8;
          color: #e0f2fe;
        }
        .itp-toast {
          position: absolute;
          bottom: 50px;
          left: 16px;
          right: 16px;
          background: rgba(34, 197, 94, 0.95);
          color: #052e16;
          font-weight: 700;
          font-size: 11px;
          padding: 6px 12px;
          border-radius: 4px;
          display: none;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
          text-align: center;
          animation: itpFadeIn 0.2s ease;
        }
        @keyframes itpFadeIn {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }
      </style>
      <div class="itp-header">
        <div class="itp-title">
          <span>⚡ [F4] VEHICLE PHYSICS LIVE TUNER</span>
          <span style="font-size: 10px; font-weight: normal; color: #94a3b8;">WAR THUNDER REFERENCE</span>
        </div>
        <button class="itp-close-btn" id="itp-btn-close" title="Close Live Tuner (F4)">✕</button>
      </div>
      <div class="itp-tabs" id="itp-tabs-bar">
        ${this.categories.map(c => `
          <button class="itp-tab ${c.id === this.activeCategory ? 'active' : ''}" data-cat="${c.id}">
            ${c.name}
          </button>
        `).join('')}
      </div>
      <div class="itp-body" id="itp-params-container">
        <!-- Rendered dynamically -->
      </div>
      <div class="itp-toast" id="itp-toast-msg"></div>
      <div class="itp-footer">
        <button class="itp-action-btn itp-reset-btn" id="itp-btn-reset" title="Reset all categories to physics.json defaults">
          ↺ Reset Defaults
        </button>
        <button class="itp-action-btn itp-copy-btn" id="itp-btn-copy" title="Copy updated physics.json configuration to clipboard">
          📋 Copy JSON Config
        </button>
      </div>
    `;

    this.container.appendChild(this.wrapper);
  }

  _bindEvents() {
    // F4 hotkey toggle
    window.addEventListener('keydown', (e) => {
      if (e.key === 'F4') {
        e.preventDefault();
        this.toggle();
      }
    });

    // Close button
    this.wrapper.querySelector('#itp-btn-close').addEventListener('click', () => {
      this.close();
    });

    // Tab buttons
    this.wrapper.querySelector('#itp-tabs-bar').addEventListener('click', (e) => {
      const btn = e.target.closest('.itp-tab');
      if (!btn) return;
      const cat = btn.getAttribute('data-cat');
      if (cat && cat !== this.activeCategory) {
        this.activeCategory = cat;
        this.wrapper.querySelectorAll('.itp-tab').forEach(b => {
          b.classList.toggle('active', b.getAttribute('data-cat') === cat);
        });
        this.renderParams();
      }
    });

    // Reset Defaults
    this.wrapper.querySelector('#itp-btn-reset').addEventListener('click', () => {
      resetPhysicsToDefaults();
      this.showToast('↺ All physics parameters reset to data/physics.json defaults!');
      this.renderParams();
    });

    // Copy JSON
    this.wrapper.querySelector('#itp-btn-copy').addEventListener('click', () => {
      const json = exportPhysicsJson();
      if (navigator.clipboard) {
        navigator.clipboard.writeText(json).then(() => {
          this.showToast('📋 data/physics.json copied to clipboard successfully!');
        }).catch(() => {
          this.showToast('JSON ready (Check console)');
          console.log('--- EXPORTED physics.json ---\n', json);
        });
      } else {
        console.log('--- EXPORTED physics.json ---\n', json);
        this.showToast('Exported to developer console log');
      }
    });

    // Listen to external physics changes
    onPhysicsChange(() => {
      if (this.isOpen) {
        this.renderParams();
      }
    });
  }

  toggle(activeUnit = null) {
    if (this.isOpen) {
      this.close();
    } else {
      this.open(activeUnit);
    }
  }

  open(activeUnit = null) {
    this.isOpen = true;
    this.wrapper.style.display = 'flex';

    // Auto-select tab matching player's current vehicle
    if (activeUnit) {
      const match = this.categories.find(c => c.unitType === activeUnit.type || (activeUnit.type === 'fighter' && c.id === 'aircraft'));
      if (match) {
        this.activeCategory = match.id;
        this.wrapper.querySelectorAll('.itp-tab').forEach(b => {
          b.classList.toggle('active', b.getAttribute('data-cat') === this.activeCategory);
        });
      }
    }

    this.renderParams();

    // Release pointer lock so user can drag sliders
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  close() {
    this.isOpen = false;
    this.wrapper.style.display = 'none';
  }

  _getNestedValue(obj, key) {
    if (!obj) return null;
    if (key.includes('.')) {
      const parts = key.split('.');
      let cur = obj;
      for (const p of parts) {
        if (cur === undefined || cur === null) return null;
        cur = cur[p];
      }
      return cur;
    }
    return obj[key];
  }

  renderParams() {
    const container = this.wrapper.querySelector('#itp-params-container');
    const schemaList = this.paramSchema[this.activeCategory] || [];
    const cfg = getPhysicsConfig(this.activeCategory);

    container.innerHTML = schemaList.map(schema => {
      const rawVal = this._getNestedValue(cfg, schema.key);
      const val = (rawVal !== undefined && rawVal !== null) ? rawVal : schema.min;
      const formattedVal = typeof val === 'number' ? (Number.isInteger(schema.step) ? val.toString() : val.toFixed(2)) : val;

      return `
        <div class="itp-param-card" data-key="${schema.key}">
          <div class="itp-param-top">
            <span class="itp-param-label">${schema.label}</span>
            <span class="itp-param-val-badge" id="badge-${schema.key.replace('.', '-')}">${formattedVal} ${schema.unit}</span>
          </div>
          <div class="itp-param-control">
            <input type="range" class="itp-slider"
              min="${schema.min}" max="${schema.max}" step="${schema.step}" value="${val}"
              data-key="${schema.key}" />
            <input type="number" class="itp-num-input"
              min="${schema.min}" max="${schema.max}" step="${schema.step}" value="${formattedVal}"
              data-key="${schema.key}" />
          </div>
          <div class="itp-param-desc">${schema.desc}</div>
        </div>
      `;
    }).join('');

    // Attach real-time input listeners to sliders & number boxes
    container.querySelectorAll('.itp-slider').forEach(slider => {
      slider.addEventListener('input', (e) => {
        const key = e.target.getAttribute('data-key');
        const numVal = parseFloat(e.target.value);
        this._onParamInput(key, numVal);
      });
    });

    container.querySelectorAll('.itp-num-input').forEach(numInput => {
      numInput.addEventListener('change', (e) => {
        const key = e.target.getAttribute('data-key');
        const numVal = parseFloat(e.target.value);
        this._onParamInput(key, numVal);
      });
    });

    if (this.activeCategory === 'aircraft') {
      this._renderHardpointTuner(container);
    } else if (this.activeCategory === 'ship') {
      this._renderShipLaunchPointsTuner(container);
    }
  }

  _renderHardpointTuner(container) {
    const hardpoints = unitsConfig.units?.fighter?.hardpoints || [];
    if (hardpoints.length === 0) return;

    if (!hardpoints.find(h => h.id === this.selectedHardpointId)) {
      this.selectedHardpointId = hardpoints[0].id;
    }
    const curHp = hardpoints.find(h => h.id === this.selectedHardpointId) || hardpoints[0];

    const hpSection = document.createElement('div');
    hpSection.className = 'itp-hardpoint-section';
    hpSection.style.cssText = 'margin-top: 18px; padding: 14px; background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(56, 189, 248, 0.4); border-radius: 6px; box-shadow: 0 4px 12px rgba(0,0,0,0.3);';

    const curRot = curHp.rotation || [0, 0, 0];
    const curOff = curHp.offset || { x: 0, y: 0, z: 0 };
    const curPylonH = curHp.pylonHeight !== undefined ? curHp.pylonHeight : (curHp.id === 'hp_fuselage_c' ? 0.12 : (curHp.id.includes('out') ? 0.04 : 0.08));

    hpSection.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; border-bottom: 1px solid rgba(56, 189, 248, 0.2); padding-bottom: 8px;">
        <span style="font-weight: 700; color: #38bdf8; font-size: 11px; letter-spacing: 0.5px;">🎯 HARDPOINT LIVE NUDGE (FIGHTER)</span>
        <button id="itp-copy-hardpoints-btn" style="background: rgba(56, 189, 248, 0.15); color: #38bdf8; border: 1px solid #38bdf8; border-radius: 3px; font-size: 10px; font-weight: 600; padding: 4px 8px; cursor: pointer; transition: all 0.2s ease;">
          📋 Copy Hardpoints JSON
        </button>
      </div>
      <div style="margin-bottom: 12px;">
        <label style="font-size: 10px; color: #94a3b8; display: block; margin-bottom: 4px; text-transform: uppercase;">Select Hardpoint:</label>
        <select id="itp-hp-selector" style="width: 100%; background: #0f172a; color: #f1f5f9; border: 1px solid #334155; padding: 6px; border-radius: 4px; font-size: 11px; cursor: pointer;">
          ${hardpoints.map(h => `
            <option value="${h.id}" ${h.id === this.selectedHardpointId ? 'selected' : ''}>
              ${h.name} (${h.id})
            </option>
          `).join('')}
        </select>
      </div>
      <div id="itp-hp-controls">
        ${this._buildHpSliderHtml('pos-x', 'Position X (Offset X)', curOff.x, -2.5, 2.5, 0.01, 'm', 'Lateral distance from aircraft centerline (+ Left / - Right)')}
        ${this._buildHpSliderHtml('pos-y', 'Position Y (Offset Y)', curOff.y, -0.6, 0.6, 0.01, 'm', 'Vertical attachment height to wing/belly underside')}
        ${this._buildHpSliderHtml('pos-z', 'Position Z (Offset Z)', curOff.z, -2.5, 2.5, 0.01, 'm', 'Longitudinal position along fuselage/chord (+ Nose / - Tail)')}
        ${this._buildHpSliderHtml('rot-x', 'Pitch (Rotation X)', curRot[0], -0.5, 0.5, 0.01, 'rad', 'Nose up/down pitch angle relative to aircraft chord')}
        ${this._buildHpSliderHtml('rot-y', 'Yaw (Rotation Y)', curRot[1], -0.5, 0.5, 0.01, 'rad', 'Toe in/out yaw angle relative to flight axis')}
        ${this._buildHpSliderHtml('rot-z', 'Roll (Rotation Z)', curRot[2], -0.5, 0.5, 0.01, 'rad', 'Cant / bank roll angle')}
        ${this._buildHpSliderHtml('pylon-h', 'Pylon Height', curPylonH, 0.02, 0.30, 0.01, 'm', 'Structural pylon bracket height bridging wing to weapon rail')}
      </div>
    `;

    container.appendChild(hpSection);

    // Event listener for hardpoint selection change
    hpSection.querySelector('#itp-hp-selector').addEventListener('change', (e) => {
      this.selectedHardpointId = e.target.value;
      this.renderParams();
    });

    // Copy JSON button
    hpSection.querySelector('#itp-copy-hardpoints-btn').addEventListener('click', () => {
      const jsonStr = JSON.stringify(unitsConfig.units.fighter.hardpoints, null, 2);
      if (navigator.clipboard) {
        navigator.clipboard.writeText(jsonStr).then(() => {
          this.showToast('📋 units.json hardpoints copied to clipboard!');
        }).catch(() => {
          console.log('--- FIGHTER HARDPOINTS ---\n', jsonStr);
          this.showToast('Hardpoints JSON logged to console');
        });
      } else {
        console.log('--- FIGHTER HARDPOINTS ---\n', jsonStr);
        this.showToast('Hardpoints JSON logged to console');
      }
    });

    // Live nudge slider input listeners
    const bindHpInput = (sliderId, onVal) => {
      const card = hpSection.querySelector(`[data-hp-key="${sliderId}"]`);
      if (!card) return;
      const slider = card.querySelector('.itp-slider');
      const numInput = card.querySelector('.itp-num-input');
      const badge = card.querySelector('.itp-param-val-badge');

      const updateAll = (val) => {
        if (isNaN(val)) return;
        badge.textContent = `${val.toFixed(2)} ${card.getAttribute('data-unit')}`;
        slider.value = val;
        numInput.value = val.toFixed(2);
        onVal(val);
        this._applyHardpointNudgeToScene(curHp);
      };

      slider.addEventListener('input', (e) => updateAll(parseFloat(e.target.value)));
      numInput.addEventListener('change', (e) => updateAll(parseFloat(e.target.value)));
    };

    bindHpInput('pos-x', (v) => { curHp.offset.x = v; });
    bindHpInput('pos-y', (v) => { curHp.offset.y = v; });
    bindHpInput('pos-z', (v) => { curHp.offset.z = v; });
    bindHpInput('rot-x', (v) => { if (!curHp.rotation) curHp.rotation = [0, 0, 0]; curHp.rotation[0] = v; });
    bindHpInput('rot-y', (v) => { if (!curHp.rotation) curHp.rotation = [0, 0, 0]; curHp.rotation[1] = v; });
    bindHpInput('rot-z', (v) => { if (!curHp.rotation) curHp.rotation = [0, 0, 0]; curHp.rotation[2] = v; });
    bindHpInput('pylon-h', (v) => { curHp.pylonHeight = v; });
  }

  _renderShipLaunchPointsTuner(container) {
    const launchPoints = unitsConfig.units?.ship?.launchPoints || [];
    if (launchPoints.length === 0) return;

    if (!launchPoints.find(lp => lp.id === this.selectedShipLaunchPointId)) {
      this.selectedShipLaunchPointId = launchPoints[0].id;
    }
    const curLp = launchPoints.find(lp => lp.id === this.selectedShipLaunchPointId) || launchPoints[0];

    const lpSection = document.createElement('div');
    lpSection.className = 'itp-launchpoint-section';
    lpSection.style.cssText = 'margin-top: 18px; padding: 14px; background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(56, 189, 248, 0.4); border-radius: 6px; box-shadow: 0 4px 12px rgba(0,0,0,0.3);';

    const curOff = curLp.offset || { x: 0, y: 0, z: 0 };

    lpSection.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; border-bottom: 1px solid rgba(56, 189, 248, 0.2); padding-bottom: 8px;">
        <span style="font-weight: 700; color: #38bdf8; font-size: 11px; letter-spacing: 0.5px;">⚓ SHIP LAUNCH POINT LIVE NUDGE</span>
        <button id="itp-copy-launchpoints-btn" style="background: rgba(56, 189, 248, 0.15); color: #38bdf8; border: 1px solid #38bdf8; border-radius: 3px; font-size: 10px; font-weight: 600; padding: 4px 8px; cursor: pointer; transition: all 0.2s ease;">
          📋 Copy Launch Points JSON
        </button>
      </div>
      <div style="margin-bottom: 12px;">
        <label style="font-size: 10px; color: #94a3b8; display: block; margin-bottom: 4px; text-transform: uppercase;">Select Launch Point:</label>
        <select id="itp-lp-selector" style="width: 100%; background: #0f172a; color: #f1f5f9; border: 1px solid #334155; padding: 6px; border-radius: 4px; font-size: 11px; cursor: pointer;">
          ${launchPoints.map(lp => `
            <option value="${lp.id}" ${lp.id === this.selectedShipLaunchPointId ? 'selected' : ''}>
              ${lp.name} (${lp.id})
            </option>
          `).join('')}
        </select>
      </div>
      <div id="itp-lp-controls">
        ${this._buildHpSliderHtml('pos-x', 'Position X (Offset X)', curOff.x, -1.0, 1.0, 0.01, 'm', 'Lateral offset from ship centerline (+ Port / - Starboard)')}
        ${this._buildHpSliderHtml('pos-y', 'Position Y (Offset Y)', curOff.y, 0.0, 2.0, 0.01, 'm', 'Vertical height relative to ship deck surface')}
        ${this._buildHpSliderHtml('pos-z', 'Position Z (Offset Z)', curOff.z, -4.0, 4.0, 0.05, 'm', 'Longitudinal position (+ Bow / - Stern)')}
      </div>
    `;

    container.appendChild(lpSection);

    // Event listener for launch point selection change
    lpSection.querySelector('#itp-lp-selector').addEventListener('change', (e) => {
      this.selectedShipLaunchPointId = e.target.value;
      this.renderParams();
    });

    // Copy JSON button
    lpSection.querySelector('#itp-copy-launchpoints-btn').addEventListener('click', () => {
      const jsonStr = JSON.stringify(unitsConfig.units.ship.launchPoints, null, 2);
      if (navigator.clipboard) {
        navigator.clipboard.writeText(jsonStr).then(() => {
          this.showToast('📋 units.json launchPoints copied to clipboard!');
        }).catch(() => {
          console.log('--- SHIP LAUNCH POINTS ---\n', jsonStr);
          this.showToast('Launch Points JSON logged to console');
        });
      } else {
        console.log('--- SHIP LAUNCH POINTS ---\n', jsonStr);
        this.showToast('Launch Points JSON logged to console');
      }
    });

    // Live nudge slider input listeners
    const bindLpInput = (sliderId, onVal) => {
      const card = lpSection.querySelector(`[data-hp-key="${sliderId}"]`);
      if (!card) return;
      const slider = card.querySelector('.itp-slider');
      const numInput = card.querySelector('.itp-num-input');
      const badge = card.querySelector('.itp-param-val-badge');

      const updateAll = (val) => {
        if (isNaN(val)) return;
        badge.textContent = `${val.toFixed(2)} ${card.getAttribute('data-unit')}`;
        slider.value = val;
        numInput.value = val.toFixed(2);
        onVal(val);
        this._applyShipLaunchPointNudgeToScene(curLp);
      };

      slider.addEventListener('input', (e) => updateAll(parseFloat(e.target.value)));
      numInput.addEventListener('change', (e) => updateAll(parseFloat(e.target.value)));
    };

    bindLpInput('pos-x', (v) => { curOff.x = v; });
    bindLpInput('pos-y', (v) => { curOff.y = v; });
    bindLpInput('pos-z', (v) => { curOff.z = v; });
  }

  _applyShipLaunchPointNudgeToScene(lp) {
    const ih = window.__ironHorizon;
    if (!ih || !ih.gameState || !ih.renderer) return;

    const ship = ih.gameState.getUnits().find(u => u.type === 'ship' && u.team === 'player');
    if (!ship) return;

    // Sync in unit instance if present
    const unitLp = ship.launchPoints?.find(l => l.id === lp.id);
    if (unitLp) {
      unitLp.offset = { ...lp.offset };
    }

    const mesh = ih.renderer.unitMeshes.get(ship.id);
    if (!mesh) return;
    const lpVisual = mesh.getObjectByName('shipLaunchPoints');
    if (!lpVisual) return;

    const targetPt = lpVisual.getObjectByName(lp.id);
    if (targetPt) {
      targetPt.position.set(lp.offset.x, lp.offset.y, lp.offset.z);
    }
  }

  _buildHpSliderHtml(key, label, val, min, max, step, unit, desc) {
    const formatted = typeof val === 'number' ? val.toFixed(2) : '0.00';
    return `
      <div class="itp-param-card" data-hp-key="${key}" data-unit="${unit}">
        <div class="itp-param-top">
          <span class="itp-param-label" style="color: #cbd5e1;">${label}</span>
          <span class="itp-param-val-badge" style="background: rgba(56, 189, 248, 0.2); color: #38bdf8;">${formatted} ${unit}</span>
        </div>
        <div class="itp-param-control">
          <input type="range" class="itp-slider" min="${min}" max="${max}" step="${step}" value="${val}" />
          <input type="number" class="itp-num-input" min="${min}" max="${max}" step="${step}" value="${formatted}" />
        </div>
        <div class="itp-param-desc">${desc}</div>
      </div>
    `;
  }

  _applyHardpointNudgeToScene(hp) {
    const ih = window.__ironHorizon;
    if (!ih || !ih.gameState || !ih.renderer) return;

    const fighter = ih.gameState.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
    if (!fighter) return;

    // Sync in unit instance if present
    const unitHp = fighter.hardpoints?.find(h => h.id === hp.id);
    if (unitHp) {
      unitHp.offset = { ...hp.offset };
      unitHp.rotation = [...(hp.rotation || [0, 0, 0])];
      unitHp.pylonHeight = hp.pylonHeight;
    }

    const mesh = ih.renderer.unitMeshes.get(fighter.id);
    if (!mesh) return;
    const hpVisual = mesh.getObjectByName('fighterHardpoints');
    if (!hpVisual) return;

    const ox = hp.offset.x;
    const oy = hp.offset.y;
    const oz = hp.offset.z;
    const pylonH = hp.pylonHeight !== undefined ? hp.pylonHeight : (hp.id === 'hp_fuselage_c' ? 0.12 : (hp.id.includes('out') ? 0.04 : 0.08));

    const pylon = hpVisual.getObjectByName('pylon_' + hp.id);
    const wpn = hpVisual.getObjectByName('weapon_' + hp.id);

    if (pylon) {
      pylon.position.set(ox, oy - pylonH * 0.5, oz);
      if (hp.rotation) pylon.rotation.set(hp.rotation[0], hp.rotation[1], hp.rotation[2]);
    }

    if (wpn) {
      let wpnY = oy - pylonH;
      if (hp.id.includes('wing_') && hp.id.includes('out')) {
        wpnY -= 0.042;
      } else if (hp.id.includes('wing_') && hp.id.includes('in')) {
        wpnY -= 0.058;
      }
      wpn.position.set(ox, wpnY, oz);
      if (hp.rotation) wpn.rotation.set(hp.rotation[0], hp.rotation[1], hp.rotation[2]);
    }
  }

  _onParamInput(key, numVal) {
    if (isNaN(numVal)) return;

    // Apply live change to physicsConfig store
    updatePhysicsParam(this.activeCategory, key, numVal);

    // Sync other input and badge
    const badge = this.wrapper.querySelector(`#badge-${key.replace('.', '-')}`);
    const schema = (this.paramSchema[this.activeCategory] || []).find(s => s.key === key);
    const unit = schema ? schema.unit : '';
    const formattedVal = Number.isInteger(schema?.step) ? numVal.toString() : numVal.toFixed(2);

    if (badge) badge.textContent = `${formattedVal} ${unit}`;

    const card = this.wrapper.querySelector(`.itp-param-card[data-key="${key}"]`);
    if (card) {
      const slider = card.querySelector('.itp-slider');
      const numInput = card.querySelector('.itp-num-input');
      if (slider && parseFloat(slider.value) !== numVal) slider.value = numVal;
      if (numInput && parseFloat(numInput.value) !== numVal) numInput.value = formattedVal;
    }

    this.showToast(`⚡ Live Updated: ${this.activeCategory}.${key} = ${formattedVal} ${unit}`);
  }

  showToast(text) {
    const el = this.wrapper.querySelector('#itp-toast-msg');
    if (!el) return;
    el.textContent = text;
    el.style.display = 'block';
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      el.style.display = 'none';
    }, 2400);
  }
}
