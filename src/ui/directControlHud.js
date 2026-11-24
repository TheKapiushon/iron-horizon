/**
 * DirectControlHud - User interface overlay for Direct Control mode.
 * Supports:
 * 1. Tank Mode (Stage 8B):
 *    - Bottom-Left Dial (Hull + Turret orientation, Gear, Speed km/h, RPM, Brake badge)
 *    - Bottom-Center Single Ammo Slot (APCBC Shell, Reload Bar)
 * 2. Ship Mode (Stage 8C):
 *    - Top Compass Strip (Bearing scale 0-360 deg)
 *    - Top-Right Damage Panel (Silhouette X-Ray with compartments: hull, engine, rudder, magazine)
 *    - Bottom-Left Naval Navigation (Top-down ship silhouette, dual turrets with blocked arcs, rudder angle, speed telegraph)
 *    - Bottom-Center Ammo Hotbar (Shells 1: HE, 2: AP, 3: SAP, and turret reload indicators)
 *    - Range-finding with "Measuring range" delay and "HIT" / "CRITICAL HIT" flash banners
 * 3. Dual Reticles & Floating 3D Name Tags
 * ARCHITECTURE RULE: Visual UI only. Pure DOM/CSS, does not alter simulation core.
 */

import { soundManager } from './audio.js';
import { i18n, translations } from './i18n.js';
import { getTerrainHeight } from '../core/terrain.js';
import { getSpeedKmh, getMachNumber, getKnots, getAltitudeM, formatDistance, SIM_TO_DISPLAY_FACTOR } from '../core/unitConversions.js';

export class DirectControlHud {
  constructor(parentContainer) {
    this.container = parentContainer || document.body;
    this.visible = false;
    this.isSightMode = false;

    // Rangefinder state
    this.measuredRange = null;
    this.measuringTimer = 0;
    this.lastAimDistance = 0;

    // Hit banner state
    this.hitBannerTimer = 0;
    this.hitBannerText = '';
    this.lastProcessedHitTime = 0;

    this._createDom();
  }

  _createDom() {
    this.wrapper = document.createElement('div');
    this.wrapper.id = 'direct-control-hud';
    this.wrapper.style.display = 'none';

    this.wrapper.innerHTML = `
      <style>
        #direct-control-hud {
          position: absolute;
          inset: 0;
          pointer-events: none;
          user-select: none;
          z-index: 40;
          font-family: 'Rajdhani', -apple-system, BlinkMacSystemFont, sans-serif;
        }

        /* 1. Top Mode Tag */
        .dc-mode-tag {
          position: absolute;
          top: 42px;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          align-items: center;
          gap: 12px;
          max-width: min(60vw, 760px);
          background: rgba(12, 22, 34, 0.88);
          border: 1px solid rgba(0, 255, 204, 0.4);
          box-shadow: 0 0 16px rgba(0, 255, 204, 0.2);
          backdrop-filter: blur(6px);
          padding: 6px 18px;
          border-radius: 4px;
          color: #e0f2fe;
          font-size: 13px;
          letter-spacing: 1.5px;
          font-weight: 600;
          text-transform: uppercase;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .dc-mode-pill {
          background: #00ffcc;
          color: #05141e;
          font-weight: 800;
          padding: 2px 8px;
          border-radius: 2px;
          font-size: 11px;
          flex-shrink: 0;
        }

        .dc-hint {
          color: #94a3b8;
          font-size: 11px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          max-width: 480px;
        }

        /* 2. Top Compass Strip (War Thunder Naval inspired) */
        .dc-compass-strip-container {
          position: absolute;
          top: 80px;
          left: 50%;
          transform: translateX(-50%);
          width: 380px;
          height: 32px;
          background: rgba(8, 16, 26, 0.75);
          border: 1px solid rgba(0, 255, 204, 0.3);
          border-radius: 4px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          align-items: center;
          box-shadow: 0 2px 10px rgba(0,0,0,0.5);
        }

        .dc-compass-caret {
          width: 0;
          height: 0;
          border-left: 5px solid transparent;
          border-right: 5px solid transparent;
          border-top: 6px solid #00ffcc;
          margin-bottom: 2px;
        }

        .dc-compass-ticks {
          position: relative;
          width: 100%;
          height: 22px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-family: monospace;
          font-size: 12px;
          font-weight: 700;
          color: #00ffcc;
          letter-spacing: 1px;
        }

        /* 3. Reticles */
        .dc-aim-marker {
          position: absolute;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -50%);
          width: 34px;
          height: 34px;
          pointer-events: none;
        }

        .dc-aim-circle {
          position: absolute;
          inset: 3px;
          border: 1.5px solid rgba(0, 255, 204, 0.9);
          border-radius: 50%;
          box-shadow: 0 0 8px rgba(0, 255, 204, 0.5);
        }

        .dc-aim-dot {
          position: absolute;
          top: 50%;
          left: 50%;
          width: 4px;
          height: 4px;
          background: #ff3344;
          border-radius: 50%;
          transform: translate(-50%, -50%);
          box-shadow: 0 0 6px #ff3344;
        }

        /* Hit Marker Flash X */
        .dc-hit-marker-x {
          position: absolute;
          inset: -4px;
          display: none;
          align-items: center;
          justify-content: center;
          color: #ff1744;
          font-size: 26px;
          font-weight: 900;
          text-shadow: 0 0 8px #ff1744;
        }

        /* Hit Feedback Banner */
        .dc-hit-banner {
          position: absolute;
          top: calc(50% - 48px);
          left: 50%;
          transform: translateX(-50%);
          background: rgba(26, 8, 12, 0.9);
          border: 1px solid #ff3344;
          box-shadow: 0 0 16px rgba(255, 51, 68, 0.6);
          color: #ffffff;
          padding: 3px 14px;
          border-radius: 3px;
          font-size: 13px;
          font-weight: 800;
          letter-spacing: 1.5px;
          display: none;
          text-transform: uppercase;
        }

        /* Rangefinder Box & Measuring Range Pill */
        .dc-range-box {
          position: absolute;
          top: calc(50% + 24px);
          left: 50%;
          transform: translateX(-50%);
          background: rgba(10, 18, 28, 0.85);
          padding: 2px 10px;
          border-radius: 2px;
          color: #00ffcc;
          font-family: monospace;
          font-size: 12px;
          letter-spacing: 1px;
          border: 1px solid rgba(0, 255, 204, 0.35);
          white-space: nowrap;
        }

        .dc-measuring-pill {
          background: rgba(0, 255, 204, 0.2);
          color: #00ffcc;
          border: 1px solid #00ffcc;
          font-style: italic;
        }

        /* Gun Lag Marker */
        .dc-gun-marker {
          position: absolute;
          width: 36px;
          height: 36px;
          pointer-events: none;
          transform: translate(-50%, -50%);
          transition: opacity 0.2s ease;
        }

        .dc-gun-ring {
          position: absolute;
          inset: 0;
          border: 2px dashed rgba(255, 255, 255, 0.85);
          border-radius: 50%;
          box-shadow: 0 0 8px rgba(255, 255, 255, 0.4);
        }

        .dc-gun-chevron {
          position: absolute;
          width: 8px;
          height: 2px;
          background: #ffffff;
        }
        .dc-gun-c-top { top: -4px; left: 14px; width: 8px; height: 3px; }
        .dc-gun-c-bottom { bottom: -4px; left: 14px; width: 8px; height: 3px; }
        .dc-gun-c-left { top: 14px; left: -4px; width: 3px; height: 8px; }
        .dc-gun-c-right { top: 14px; right: -4px; width: 3px; height: 8px; }

        /* 4. Tank Bottom-Left Dial Widget */
        .dc-bottom-left-widget {
          position: absolute;
          bottom: 24px;
          left: 24px;
          display: flex;
          align-items: center;
          gap: 16px;
          background: rgba(10, 18, 28, 0.85);
          border: 1px solid rgba(0, 255, 204, 0.3);
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.7);
          backdrop-filter: blur(8px);
          padding: 14px 18px;
          border-radius: 8px;
        }

        .dc-dial-canvas-box {
          position: relative;
          width: 100px;
          height: 100px;
          border-radius: 50%;
          background: radial-gradient(circle, rgba(16, 28, 44, 0.9) 0%, rgba(5, 12, 20, 0.95) 100%);
          border: 1.5px solid rgba(0, 255, 204, 0.45);
          box-shadow: 0 0 12px rgba(0, 255, 204, 0.15) inset;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .dc-dial-compass-svg {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
        }

        .dc-hull-icon {
          position: absolute;
          width: 38px;
          height: 58px;
          transform-origin: center center;
          transition: transform 0.05s linear;
        }

        .dc-turret-line {
          position: absolute;
          width: 4px;
          height: 48px;
          background: #00ffcc;
          transform-origin: center bottom;
          top: 2px;
          left: 48px;
          box-shadow: 0 0 8px #00ffcc;
          border-radius: 2px;
          transition: transform 0.05s linear;
        }

        .dc-telemetry-panel {
          display: flex;
          flex-direction: column;
          gap: 4px;
          min-width: 95px;
        }

        .dc-gear-row {
          display: flex;
          align-items: baseline;
          gap: 6px;
        }

        .dc-gear-label {
          color: #94a3b8;
          font-size: 11px;
          letter-spacing: 1px;
        }

        .dc-gear-val {
          color: #00ffcc;
          font-size: 20px;
          font-weight: 800;
        }

        .dc-speed-row {
          color: #ffffff;
          font-size: 18px;
          font-weight: 700;
          font-family: monospace;
        }

        .dc-rpm-row {
          color: #94a3b8;
          font-size: 12px;
          font-family: monospace;
        }

        .dc-brake-badge {
          display: inline-block;
          font-size: 10px;
          font-weight: 800;
          color: #ff3344;
          background: rgba(255, 51, 68, 0.2);
          border: 1px solid rgba(255, 51, 68, 0.5);
          padding: 1px 6px;
          border-radius: 2px;
          margin-top: 4px;
          text-align: center;
        }

        /* Red Directional Hit Vignette (Stage 5D) */
        .dc-hit-vignette {
          position: absolute;
          inset: 0;
          pointer-events: none;
          box-shadow: inset 0 0 90px rgba(255, 23, 68, 0.85);
          opacity: 0;
          transition: opacity 0.25s ease-out;
          z-index: 55;
        }

        .dc-tank-subsystems-panel {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 3px;
          margin-top: 6px;
        }

        .dc-subsys-tag {
          font-size: 9px;
          font-weight: 800;
          font-family: monospace;
          padding: 1px 4px;
          border-radius: 2px;
          text-align: center;
        }

        .dc-subsys-nominal {
          color: #00ffcc;
          background: rgba(0, 255, 204, 0.15);
          border: 1px solid rgba(0, 255, 204, 0.35);
        }

        .dc-subsys-damaged {
          color: #ffb300;
          background: rgba(255, 179, 0, 0.2);
          border: 1px solid rgba(255, 179, 0, 0.5);
        }

        .dc-subsys-destroyed {
          color: #ff1744;
          background: rgba(255, 23, 68, 0.3);
          border: 1px solid #ff1744;
          animation: pulse-wep 0.35s infinite alternate;
        }

        /* 5. Tank Bottom-Center Single Ammo Slot */
        .dc-bottom-center-widget {
          position: absolute;
          bottom: 24px;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          align-items: center;
          gap: 16px;
          background: rgba(10, 18, 28, 0.85);
          border: 1px solid rgba(0, 255, 204, 0.3);
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.7);
          backdrop-filter: blur(8px);
          padding: 8px 22px;
          border-radius: 8px;
        }

        .dc-shell-icon {
          width: 28px;
          height: 38px;
        }

        .dc-ammo-info {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        .dc-ammo-count {
          color: #ffffff;
          font-size: 16px;
          font-weight: 800;
          font-family: monospace;
        }

        .dc-ammo-type {
          color: #94a3b8;
          font-size: 11px;
          letter-spacing: 1px;
        }

        .dc-reload-bar-container {
          display: flex;
          flex-direction: column;
          gap: 4px;
          width: 140px;
        }

        .dc-reload-bar-bg {
          width: 100%;
          height: 8px;
          background: rgba(255, 255, 255, 0.1);
          border-radius: 4px;
          overflow: hidden;
          border: 1px solid rgba(0, 255, 204, 0.2);
        }

        .dc-reload-bar-fill {
          height: 100%;
          width: 100%;
          background: #00ffcc;
          transition: width 0.08s linear;
        }

        .dc-reload-status {
          font-size: 11px;
          font-weight: 700;
          color: #00ffcc;
          letter-spacing: 1px;
          text-align: right;
        }

        /* 6. Naval Top-Right Damage Panel (X-Ray Silhouette, below utility row) */
        .dc-naval-damage-panel {
          position: absolute;
          top: 56px;
          right: 14px;
          width: 260px;
          background: rgba(8, 16, 26, 0.92);
          border: 1px solid rgba(0, 255, 204, 0.35);
          box-shadow: 0 4px 24px rgba(0, 0, 0, 0.8);
          backdrop-filter: blur(8px);
          padding: 10px 14px;
          border-radius: 6px;
          display: none;
          flex-direction: column;
          gap: 6px;
          z-index: 40;
        }

        .dc-damage-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 1px;
          color: #94a3b8;
          border-bottom: 1px solid rgba(0, 255, 204, 0.2);
          padding-bottom: 4px;
        }

        .dc-damage-status-tag {
          color: #00ffcc;
          font-family: monospace;
        }

        .dc-ship-xray-svg {
          width: 100%;
          height: 60px;
        }

        .dc-compartment-list {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 4px;
          font-size: 10px;
          font-family: monospace;
        }

        .dc-comp-badge {
          padding: 2px 4px;
          border-radius: 2px;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .dc-comp-nominal {
          background: rgba(0, 255, 204, 0.12);
          color: #00ffcc;
          border: 1px solid rgba(0, 255, 204, 0.3);
        }

        .dc-comp-damaged {
          background: rgba(255, 179, 0, 0.2);
          color: #ffb300;
          border: 1px solid rgba(255, 179, 0, 0.5);
        }

        .dc-comp-destroyed {
          background: rgba(255, 23, 68, 0.25);
          color: #ff1744;
          border: 1px solid rgba(255, 23, 68, 0.7);
        }

        /* 7. Naval Bottom-Left Navigation & Telegraph */
        .dc-naval-nav-widget {
          position: absolute;
          bottom: 24px;
          left: 24px;
          background: rgba(8, 16, 26, 0.88);
          border: 1px solid rgba(0, 255, 204, 0.35);
          box-shadow: 0 4px 24px rgba(0, 0, 0, 0.8);
          backdrop-filter: blur(8px);
          padding: 12px 16px;
          border-radius: 8px;
          display: none;
          align-items: center;
          gap: 16px;
        }

        .dc-ship-topdown-box {
          position: relative;
          width: 44px;
          height: 120px;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .dc-ship-hull-topdown {
          width: 100%;
          height: 100%;
        }

        .dc-turret-line-fwd, .dc-turret-line-aft {
          position: absolute;
          width: 3px;
          height: 32px;
          background: #00ffcc;
          transform-origin: center bottom;
          box-shadow: 0 0 6px #00ffcc;
          border-radius: 1px;
          transition: transform 0.05s linear;
        }

        .dc-turret-line-fwd {
          top: 14px;
          left: 20px;
        }

        .dc-turret-line-aft {
          bottom: 18px;
          left: 20px;
        }

        .dc-turret-blocked {
          background: #ff3344 !important;
          box-shadow: 0 0 6px #ff3344 !important;
        }

        .dc-naval-nav-info {
          display: flex;
          flex-direction: column;
          gap: 6px;
          min-width: 130px;
        }

        .dc-telegraph-box {
          display: flex;
          align-items: center;
          gap: 4px;
        }

        .dc-telegraph-step {
          font-size: 10px;
          font-weight: 800;
          color: #64748b;
          background: rgba(255, 255, 255, 0.06);
          padding: 3px 6px;
          border-radius: 2px;
          border: 1px solid rgba(255, 255, 255, 0.1);
        }

        .dc-step-active {
          color: #05141e !important;
          background: #00ffcc !important;
          border-color: #00ffcc !important;
          box-shadow: 0 0 8px rgba(0, 255, 204, 0.5);
        }

        .dc-naval-speed-readout {
          color: #ffffff;
          font-size: 19px;
          font-weight: 800;
          font-family: monospace;
        }

        .dc-rudder-bar-container {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        .dc-rudder-label-row {
          display: flex;
          justify-content: space-between;
          font-size: 9px;
          font-weight: 800;
          color: #94a3b8;
          letter-spacing: 0.5px;
        }

        .dc-rudder-gauge {
          position: relative;
          width: 100%;
          height: 6px;
          background: rgba(255, 255, 255, 0.1);
          border-radius: 3px;
          border: 1px solid rgba(0, 255, 204, 0.2);
        }

        .dc-rudder-needle {
          position: absolute;
          top: -2px;
          width: 4px;
          height: 10px;
          background: #00ffcc;
          box-shadow: 0 0 4px #00ffcc;
          transform: translateX(-50%);
          left: 50%;
        }

        /* 8. Naval Bottom-Center Ammo Hotbar */
        .dc-naval-ammo-hotbar {
          position: absolute;
          bottom: 24px;
          left: 50%;
          transform: translateX(-50%);
          display: none;
          flex-direction: column;
          align-items: center;
          gap: 6px;
          background: rgba(8, 16, 26, 0.88);
          border: 1px solid rgba(0, 255, 204, 0.35);
          box-shadow: 0 4px 24px rgba(0, 0, 0, 0.8);
          backdrop-filter: blur(8px);
          padding: 8px 16px;
          border-radius: 8px;
        }

        .dc-turrets-status-row {
          display: flex;
          align-items: center;
          gap: 20px;
        }

        .dc-turret-indicator {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 11px;
          font-weight: 700;
          color: #94a3b8;
        }

        .dc-turret-dot {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          background: #00ffcc;
          box-shadow: 0 0 6px #00ffcc;
        }

        .dc-dot-blocked {
          background: #ff3344 !important;
          box-shadow: 0 0 6px #ff3344 !important;
        }

        .dc-dot-reloading {
          background: #ffb300 !important;
          box-shadow: 0 0 6px #ffb300 !important;
        }

        .dc-shells-row {
          display: flex;
          gap: 8px;
        }

        .dc-shell-card {
          display: flex;
          align-items: center;
          gap: 8px;
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.15);
          padding: 4px 10px;
          border-radius: 4px;
        }

        .dc-shell-active {
          border-color: #00ffcc !important;
          background: rgba(0, 255, 204, 0.15) !important;
          box-shadow: 0 0 10px rgba(0, 255, 204, 0.3);
        }

        .dc-shell-key {
          font-size: 11px;
          font-weight: 800;
          color: #00ffcc;
          background: rgba(0, 255, 204, 0.2);
          padding: 1px 5px;
          border-radius: 2px;
        }

        .dc-shell-name {
          font-size: 12px;
          font-weight: 700;
          color: #ffffff;
        }

        .dc-shell-dmg {
          font-size: 10px;
          color: #94a3b8;
          font-family: monospace;
        }

        /* 8b. Universal Weapon Selector Hotbar (Stage 5A) */
        .dc-weapon-hotbar {
          position: absolute;
          bottom: 24px;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          align-items: center;
          gap: 8px;
          background: rgba(8, 16, 26, 0.92);
          border: 1px solid rgba(0, 255, 204, 0.4);
          box-shadow: 0 4px 24px rgba(0, 0, 0, 0.85);
          backdrop-filter: blur(10px);
          padding: 8px 14px;
          border-radius: 8px;
          z-index: 50;
          pointer-events: auto;
        }

        .dc-weapon-card {
          display: flex;
          flex-direction: column;
          gap: 3px;
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.16);
          padding: 6px 10px;
          border-radius: 5px;
          min-width: 95px;
          cursor: pointer;
          transition: all 0.15s ease;
        }

        .dc-weapon-card:hover {
          background: rgba(0, 255, 204, 0.1);
          border-color: rgba(0, 255, 204, 0.6);
        }

        .dc-weapon-card.dc-weapon-active {
          border-color: #00ffcc !important;
          background: rgba(0, 255, 204, 0.22) !important;
          box-shadow: 0 0 14px rgba(0, 255, 204, 0.45);
        }

        .dc-weapon-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
        }

        .dc-wpn-key {
          font-size: 11px;
          font-weight: 800;
          color: #00ffcc;
          background: rgba(0, 255, 204, 0.25);
          padding: 1px 5px;
          border-radius: 2px;
          font-family: monospace;
        }

        .dc-wpn-type-badge {
          font-size: 9px;
          font-weight: 800;
          letter-spacing: 0.5px;
          padding: 1px 4px;
          border-radius: 2px;
          text-transform: uppercase;
        }
        .dc-badge-heat { background: rgba(255, 87, 34, 0.3); color: #ff8a65; border: 1px solid #ff5722; }
        .dc-badge-radar { background: rgba(33, 150, 243, 0.3); color: #64b5f6; border: 1px solid #2196f3; }
        .dc-badge-none { background: rgba(148, 163, 184, 0.2); color: #cbd5e1; }

        .dc-wpn-name {
          font-size: 11px;
          font-weight: 700;
          color: #ffffff;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          max-width: 120px;
        }

        .dc-wpn-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 10px;
          font-family: monospace;
        }

        .dc-wpn-ammo {
          font-weight: 800;
          color: #e0f2fe;
        }

        .dc-wpn-status {
          font-weight: 700;
          font-size: 9px;
          letter-spacing: 0.5px;
        }
        .dc-status-ready { color: #00ffcc; }
        .dc-status-reload { color: #ffb300; }
        .dc-status-locking { color: #ffb300; animation: pulse-locking 0.5s infinite alternate; }
        .dc-status-locked { color: #ff1744; font-weight: 900; animation: pulse-locked 0.3s infinite alternate; }
        .dc-status-empty { color: #ef4444; }

        @keyframes pulse-locking { 0% { opacity: 0.6; } 100% { opacity: 1; } }
        @keyframes pulse-locked { 0% { opacity: 0.7; transform: scale(0.98); } 100% { opacity: 1; transform: scale(1.04); } }

        .dc-wpn-bar-wrap {
          width: 100%;
          height: 3px;
          background: rgba(255, 255, 255, 0.15);
          border-radius: 1.5px;
          overflow: hidden;
          margin-top: 2px;
        }

        .dc-wpn-bar-fill {
          height: 100%;
          width: 100%;
          background: #00ffcc;
          transition: width 0.08s linear;
        }

        /* Sight Mode Overlay */
        .dc-sight-overlay {
          position: absolute;
          inset: 0;
          display: none;
          align-items: center;
          justify-content: center;
          background: radial-gradient(circle at center, transparent 32%, rgba(4, 10, 16, 0.92) 80%);
        }

        .dc-sight-vignette {
          position: absolute;
          width: 620px;
          height: 620px;
          border: 2px solid rgba(0, 255, 204, 0.4);
          border-radius: 50%;
          box-shadow: 0 0 50px rgba(0, 0, 0, 0.95) inset;
        }

        .dc-sight-crosshair {
          position: absolute;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -50%);
          width: 260px;
          height: 260px;
        }

        .dc-sight-range-readout {
          position: absolute;
          top: calc(50% + 40px);
          left: 50%;
          transform: translateX(-50%);
          font-size: 16px;
          font-weight: 800;
          font-family: monospace;
          color: #00ffcc;
          text-shadow: 0 0 10px #00ffcc;
          background: rgba(5, 12, 20, 0.85);
          padding: 4px 14px;
          border-radius: 4px;
          border: 1px solid rgba(0, 255, 204, 0.4);
        }

        /* Floating 3D Name Tags */
        .dc-floating-tags-container {
          position: absolute;
          inset: 0;
          pointer-events: none;
        }

        .dc-unit-tag {
          position: absolute;
          transform: translate(-50%, -100%);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 2px;
          pointer-events: none;
          transition: opacity 0.15s ease;
        }

        .dc-tag-label {
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.5px;
          padding: 1px 6px;
          border-radius: 2px;
          text-transform: uppercase;
        }

        .dc-tag-enemy {
          color: #ff5252;
          background: rgba(26, 8, 10, 0.85);
          border: 1px solid rgba(255, 82, 82, 0.6);
        }

        .dc-tag-friendly {
          color: #40c4ff;
          background: rgba(8, 20, 32, 0.85);
          border: 1px solid rgba(64, 196, 255, 0.6);
        }

        .dc-tag-hp-bar {
          width: 48px;
          height: 4px;
          background: rgba(0, 0, 0, 0.6);
          border-radius: 2px;
          overflow: hidden;
        }

        .dc-tag-hp-fill {
          height: 100%;
          width: 100%;
        }

        .dc-hp-enemy { background: #ff5252; }
        .dc-hp-friendly { background: #40c4ff; }

        /* 11. Fighter & Bomber Aviation Flight Telemetry Panel (Top-Left, non-overlapping) */
        .dc-flight-telemetry {
          position: absolute;
          top: 165px;
          left: 14px;
          background: rgba(8, 16, 26, 0.90);
          border: 1px solid rgba(0, 255, 204, 0.35);
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.8);
          backdrop-filter: blur(8px);
          padding: 8px 14px;
          border-radius: 4px;
          display: none;
          flex-direction: column;
          gap: 5px;
          min-width: 175px;
          z-index: 20;
          transition: top 0.15s ease-out;
        }

        .dc-telemetry-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-family: monospace;
          font-size: 13px;
        }

        .dc-telem-label {
          color: #94a3b8;
          font-weight: 700;
          letter-spacing: 1px;
          font-size: 11px;
        }

        .dc-telem-val {
          color: #ffffff;
          font-weight: 800;
          font-size: 14px;
        }

        .dc-wep-badge {
          color: #ff3344;
          font-weight: 800;
          background: rgba(255, 51, 68, 0.2);
          border: 1px solid #ff3344;
          padding: 1px 6px;
          border-radius: 2px;
          animation: pulse-wep 0.6s infinite alternate;
        }

        @keyframes pulse-wep {
          0% { opacity: 0.7; }
          100% { opacity: 1; text-shadow: 0 0 8px #ff3344; }
        }

        .dc-heat-bar-wrap {
          width: 100%;
          height: 6px;
          background: rgba(255, 255, 255, 0.1);
          border-radius: 3px;
          overflow: hidden;
          margin-top: 2px;
          border: 1px solid rgba(0, 255, 204, 0.2);
        }

        .dc-heat-fill {
          height: 100%;
          width: 0%;
          background: #00ffcc;
          transition: width 0.08s linear, background 0.15s ease;
        }

        .dc-heat-jammed {
          background: #ff1744 !important;
          animation: pulse-wep 0.3s infinite alternate;
        }

        /* 12. Fighter Attitude Indicator (Artificial Horizon, Bottom-Left) */
        .dc-attitude-widget {
          position: absolute;
          bottom: 24px;
          left: 24px;
          width: 140px;
          height: 140px;
          border-radius: 50%;
          background: rgba(6, 14, 24, 0.9);
          border: 2px solid rgba(0, 255, 204, 0.4);
          box-shadow: 0 4px 24px rgba(0, 0, 0, 0.8), 0 0 16px rgba(0, 255, 204, 0.2);
          overflow: hidden;
          display: none;
          align-items: center;
          justify-content: center;
        }

        .dc-horizon-disk {
          position: absolute;
          width: 220px;
          height: 220px;
          border-radius: 50%;
          transform-origin: center center;
          transition: transform 0.05s linear;
        }

        .dc-horizon-sky {
          width: 100%;
          height: 50%;
          background: linear-gradient(180deg, #1e3a8a 0%, #0284c7 100%);
          border-bottom: 2px solid #ffffff;
        }

        .dc-horizon-ground {
          width: 100%;
          height: 50%;
          background: linear-gradient(180deg, #78350f 0%, #3f1d0b 100%);
        }

        .dc-attitude-plane-symbol {
          position: absolute;
          width: 60px;
          height: 20px;
          pointer-events: none;
        }

        /* 13. Stall Warning Banner */
        .dc-stall-banner {
          position: absolute;
          top: 100px;
          left: 50%;
          transform: translateX(-50%);
          background: rgba(220, 38, 38, 0.92);
          color: #ffffff;
          border: 2px solid #fecaca;
          box-shadow: 0 0 25px rgba(239, 68, 68, 0.8);
          padding: 8px 24px;
          border-radius: 4px;
          font-size: 14px;
          font-weight: 800;
          letter-spacing: 2px;
          text-transform: uppercase;
          display: none;
          animation: pulse-stall 0.4s infinite alternate;
          z-index: 50;
        }

        /* 13b. Gear Overspeed Warning Banner */
        .dc-gear-overspeed-banner {
          position: absolute;
          top: 145px;
          left: 50%;
          transform: translateX(-50%);
          background: rgba(234, 88, 12, 0.95);
          color: #ffffff;
          border: 2px solid #fed7aa;
          box-shadow: 0 0 25px rgba(249, 115, 22, 0.8);
          padding: 8px 24px;
          border-radius: 4px;
          font-size: 13px;
          font-weight: 800;
          letter-spacing: 2px;
          text-transform: uppercase;
          display: none;
          animation: pulse-stall 0.4s infinite alternate;
          z-index: 50;
        }

        /* 13c. Low Altitude / Terrain Warning Banner */
        .dc-terrain-warning-banner {
          position: absolute;
          top: 190px;
          left: 50%;
          transform: translateX(-50%);
          background: rgba(220, 38, 38, 0.95);
          color: #ffffff;
          border: 2px solid #fecaca;
          box-shadow: 0 0 25px rgba(239, 68, 68, 0.85);
          padding: 8px 24px;
          border-radius: 4px;
          font-size: 13px;
          font-weight: 800;
          letter-spacing: 2px;
          text-transform: uppercase;
          display: none;
          animation: pulse-stall 0.4s infinite alternate;
          z-index: 50;
        }

        /* 13e. Ship Grounded / Collision Warning Banner */
        .dc-grounded-banner {
          position: absolute;
          top: 190px;
          left: 50%;
          transform: translateX(-50%);
          background: rgba(185, 28, 28, 0.95);
          color: #ffffff;
          border: 2px solid #f87171;
          box-shadow: 0 0 30px rgba(239, 68, 68, 0.9);
          padding: 10px 28px;
          border-radius: 4px;
          font-size: 14px;
          font-weight: 800;
          letter-spacing: 2px;
          text-transform: uppercase;
          display: none;
          animation: pulse-stall 0.35s infinite alternate;
          z-index: 55;
        }

        @keyframes pulse-stall {
          0% { transform: translateX(-50%) scale(0.98); opacity: 0.8; }
          100% { transform: translateX(-50%) scale(1.02); opacity: 1; }
        }

        /* 14. Lead Indicator Reticle */
        .dc-lead-marker {
          position: absolute;
          width: 28px;
          height: 28px;
          transform: translate(-50%, -50%);
          display: none;
          pointer-events: none;
          z-index: 45;
        }

        .dc-lead-circle {
          width: 100%;
          height: 100%;
          border: 2px dashed #ffb300;
          border-radius: 50%;
          box-shadow: 0 0 10px rgba(255, 179, 0, 0.7);
          box-sizing: border-box;
          animation: rotate-lead 8s linear infinite;
        }

        @keyframes rotate-lead {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }

        .dc-lead-dot {
          position: absolute;
          top: 50%;
          left: 50%;
          width: 4px;
          height: 4px;
          background: #ffb300;
          border-radius: 50%;
          transform: translate(-50%, -50%);
        }

        .dc-lead-text {
          position: absolute;
          top: 30px;
          left: 50%;
          transform: translateX(-50%);
          font-size: 10px;
          font-weight: 800;
          color: #ffb300;
          white-space: nowrap;
          text-shadow: 0 1px 3px rgba(0,0,0,0.9);
          font-family: monospace;
        }

        /* 14b. CCIP Bomb Pipper & Cluster Spread Ring (Stage 100) */
        @keyframes ccipPulse {
          0% {
            transform: translate(-50%, -50%) scale(1.0);
            filter: drop-shadow(0 0 8px rgba(255, 61, 0, 0.8)) brightness(1.0);
          }
          50% {
            transform: translate(-50%, -50%) scale(1.08);
            filter: drop-shadow(0 0 20px rgba(255, 61, 0, 1.0)) brightness(1.3);
          }
          100% {
            transform: translate(-50%, -50%) scale(1.0);
            filter: drop-shadow(0 0 8px rgba(255, 61, 0, 0.8)) brightness(1.0);
          }
        }

        .dc-ccip-marker {
          position: absolute;
          width: 68px;
          height: 68px;
          min-width: 68px;
          min-height: 68px;
          transform: translate(-50%, -50%);
          display: none;
          pointer-events: none;
          z-index: 45;
          animation: ccipPulse 1.2s infinite ease-in-out;
        }

        .dc-ccip-circle {
          width: 100%;
          height: 100%;
          border: 3px solid #ff3d00;
          border-radius: 50%;
          box-shadow: 0 0 16px rgba(255, 61, 0, 0.9), inset 0 0 8px rgba(255, 61, 0, 0.4);
          box-sizing: border-box;
        }

        .dc-ccip-cross-v {
          position: absolute;
          left: 50%;
          top: -12px;
          width: 3px;
          height: 92px;
          background: #ff3d00;
          box-shadow: 0 0 8px #ff3d00;
          transform: translateX(-50%);
        }

        .dc-ccip-cross-h {
          position: absolute;
          top: 50%;
          left: -12px;
          width: 92px;
          height: 3px;
          background: #ff3d00;
          box-shadow: 0 0 8px #ff3d00;
          transform: translateY(-50%);
        }

        .dc-ccip-dot {
          position: absolute;
          top: 50%;
          left: 50%;
          width: 8px;
          height: 8px;
          background: #ffff00;
          border-radius: 50%;
          box-shadow: 0 0 10px #ffff00, 0 0 4px #ff3d00;
          transform: translate(-50%, -50%);
        }

        .dc-ccip-arrow {
          position: absolute;
          top: 50%;
          left: 50%;
          width: 0;
          height: 0;
          border-left: 18px solid #ff3d00;
          border-top: 10px solid transparent;
          border-bottom: 10px solid transparent;
          transform-origin: 0 0;
          filter: drop-shadow(0 0 8px #ff3d00);
          display: none;
        }

        .dc-ccip-marker.dc-ccip-clamped .dc-ccip-circle {
          border-color: #ffaa00;
          box-shadow: 0 0 16px rgba(255, 170, 0, 0.9), inset 0 0 8px rgba(255, 170, 0, 0.5);
        }

        .dc-ccip-spread-ring {
          position: absolute;
          top: 50%;
          left: 50%;
          width: 124px;
          height: 124px;
          border: 2px dashed rgba(255, 170, 0, 0.75);
          border-radius: 50%;
          transform: translate(-50%, -50%);
          box-shadow: 0 0 12px rgba(255, 170, 0, 0.4);
          pointer-events: none;
        }

        .dc-ccip-text {
          position: absolute;
          top: 76px;
          left: 50%;
          transform: translateX(-50%);
          font-size: 13px;
          font-weight: 800;
          color: #ffaa00;
          font-family: monospace;
          white-space: nowrap;
          text-shadow: 0 2px 6px rgba(0,0,0,0.95), 0 0 10px rgba(255, 61, 0, 0.8);
          background: rgba(0, 0, 0, 0.7);
          padding: 3px 10px;
          border-radius: 4px;
          border: 1px solid rgba(255, 61, 0, 0.5);
        }

        /* 14c. Missile Seeker FOV & Lock Ring (Stage 5B) */
        .dc-seeker-circle {
          position: absolute;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -50%);
          width: 210px;
          height: 210px;
          border: 2px dashed rgba(255, 179, 0, 0.75);
          border-radius: 50%;
          display: none;
          align-items: center;
          justify-content: center;
          pointer-events: none;
          z-index: 44;
          box-sizing: border-box;
          transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }

        .dc-seeker-locked {
          border-color: #ff1744 !important;
          border-style: solid !important;
          border-width: 2.5px !important;
          box-shadow: 0 0 18px rgba(255, 23, 68, 0.7) !important;
          animation: pulse-locked 0.25s infinite alternate;
        }

        .dc-seeker-status {
          position: absolute;
          bottom: -24px;
          left: 50%;
          transform: translateX(-50%);
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 1.5px;
          font-family: monospace;
          color: #ffb300;
          background: rgba(10, 18, 28, 0.85);
          padding: 2px 8px;
          border-radius: 3px;
          white-space: nowrap;
        }

        /* 15. Off-Screen Threat Indicator Arrows */
        .dc-threat-arrow {
          position: absolute;
          transform: translate(-50%, -50%);
          display: flex;
          align-items: center;
          gap: 4px;
          pointer-events: none;
          z-index: 45;
        }

        .dc-threat-chevron {
          width: 0;
          height: 0;
          border-left: 10px solid #ff1744;
          border-top: 6px solid transparent;
          border-bottom: 6px solid transparent;
          filter: drop-shadow(0 0 5px #ff1744);
        }

        .dc-threat-label {
          background: rgba(15, 23, 42, 0.85);
          border: 1px solid rgba(255, 23, 68, 0.6);
          padding: 1px 5px;
          border-radius: 2px;
          color: #ff5252;
          font-size: 10px;
          font-weight: 800;
          white-space: nowrap;
          font-family: monospace;
        }

        /* 16. Match Ticket Bar (Top Center) */
        .dc-ticket-container {
          position: absolute;
          top: 10px;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          align-items: center;
          gap: 12px;
          width: 520px;
          z-index: 45;
          pointer-events: auto;
        }

        .dc-ticket-team {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 3px;
        }

        .dc-ticket-info {
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 1px;
          text-shadow: 0 1px 3px rgba(0, 0, 0, 0.9);
        }

        .dc-team-blue .dc-team-name { color: #38bdf8; }
        .dc-team-blue .dc-ticket-val { color: #e0f2fe; font-family: monospace; }
        .dc-team-red .dc-team-name { color: #f87171; }
        .dc-team-red .dc-ticket-val { color: #fee2e2; font-family: monospace; }

        .dc-ticket-bar-track {
          width: 100%;
          height: 8px;
          background: rgba(15, 23, 42, 0.85);
          border: 1px solid rgba(255, 255, 255, 0.2);
          border-radius: 4px;
          overflow: hidden;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.6);
        }

        .dc-fill-blue {
          height: 100%;
          background: linear-gradient(90deg, #0284c7 0%, #38bdf8 100%);
          box-shadow: 0 0 10px rgba(56, 189, 248, 0.6);
          transition: width 0.3s ease-out;
        }

        .dc-fill-red {
          height: 100%;
          background: linear-gradient(90deg, #f87171 0%, #dc2626 100%);
          box-shadow: 0 0 10px rgba(239, 68, 68, 0.6);
          transition: width 0.3s ease-out;
          margin-left: auto;
        }

        .dc-ticket-vs {
          font-size: 11px;
          font-weight: 900;
          color: #94a3b8;
          background: rgba(15, 23, 42, 0.85);
          border: 1px solid rgba(255, 255, 255, 0.15);
          padding: 2px 6px;
          border-radius: 3px;
        }

        /* 20. SAM Operator Radar Scope (Stage 5C-2) */
        .dc-sam-operator-widget {
          position: absolute;
          bottom: 24px;
          left: 24px;
          display: flex;
          gap: 16px;
          align-items: flex-end;
          z-index: 45;
          pointer-events: none;
        }

        .dc-sam-scope-panel {
          position: relative;
          width: 240px;
          height: 240px;
          background: radial-gradient(circle, rgba(6, 28, 24, 0.94) 0%, rgba(2, 14, 12, 0.98) 100%);
          border: 2px solid rgba(0, 255, 170, 0.65);
          box-shadow: 0 0 24px rgba(0, 255, 170, 0.25), inset 0 0 20px rgba(0, 255, 170, 0.15);
          border-radius: 50%;
          overflow: hidden;
        }

        .dc-sam-scope-canvas {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
        }

        .dc-sam-telemetry-panel {
          display: flex;
          flex-direction: column;
          gap: 10px;
          background: rgba(8, 20, 26, 0.92);
          border: 1px solid rgba(0, 255, 170, 0.45);
          box-shadow: 0 0 16px rgba(0, 0, 0, 0.7);
          backdrop-filter: blur(8px);
          padding: 12px 16px;
          border-radius: 6px;
          width: 250px;
        }

        .dc-sam-sys-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          border-bottom: 1px solid rgba(0, 255, 170, 0.25);
          padding-bottom: 6px;
        }

        .dc-sam-sys-name {
          font-size: 13px;
          font-weight: 800;
          color: #00ffaa;
          letter-spacing: 1.5px;
        }

        .dc-sam-sys-badge {
          font-size: 10px;
          font-weight: 800;
          padding: 2px 6px;
          border-radius: 2px;
          background: rgba(0, 255, 170, 0.2);
          color: #00ffaa;
          border: 1px solid rgba(0, 255, 170, 0.4);
        }

        .dc-sam-status-box {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .dc-sam-status-row {
          display: flex;
          justify-content: space-between;
          font-size: 11px;
          font-weight: 700;
        }

        .dc-sam-status-label { color: #94a3b8; }
        .dc-sam-status-val { font-family: monospace; letter-spacing: 0.5px; }

        .dc-sam-canisters-grid {
          display: flex;
          gap: 6px;
          margin-top: 4px;
        }

        .dc-sam-tube-card {
          flex: 1;
          height: 38px;
          background: rgba(15, 23, 42, 0.85);
          border: 1px solid rgba(0, 255, 170, 0.4);
          border-radius: 3px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 2px;
          font-size: 9px;
          font-weight: 800;
        }

        .dc-tube-ready {
          border-color: #00ffaa;
          color: #00ffaa;
          box-shadow: 0 0 6px rgba(0, 255, 170, 0.3);
        }

        .dc-tube-fired {
          border-color: rgba(255, 255, 255, 0.15);
          color: #64748b;
          background: rgba(10, 15, 20, 0.6);
        }

        .dc-sam-fire-prompt {
          font-size: 12px;
          font-weight: 800;
          text-align: center;
          padding: 6px;
          border-radius: 4px;
          letter-spacing: 1px;
        }

        .dc-prompt-locked {
          background: rgba(255, 23, 68, 0.25);
          border: 1px solid #ff1744;
          color: #ff1744;
          animation: dc-pulse-fast 0.6s infinite alternate;
        }

        .dc-prompt-blind {
          background: rgba(255, 179, 0, 0.2);
          border: 1px solid #ffb300;
          color: #ffb300;
        }

        .dc-prompt-searching {
          background: rgba(0, 255, 170, 0.1);
          border: 1px solid rgba(0, 255, 170, 0.3);
          color: #00ffaa;
        }

        /* 21. Fighter RWR (Radar Warning Receiver) Overlay */
        .dc-rwr-banner {
          position: absolute;
          top: 110px;
          left: 50%;
          transform: translateX(-50%);
          background: rgba(220, 38, 38, 0.92);
          border: 2px solid #ffffff;
          box-shadow: 0 0 30px rgba(239, 68, 68, 0.85);
          color: #ffffff;
          font-size: 14px;
          font-weight: 900;
          letter-spacing: 2px;
          padding: 8px 24px;
          border-radius: 4px;
          display: none;
          z-index: 50;
          animation: dc-rwr-flash 0.35s infinite alternate;
        }

        @keyframes dc-rwr-flash {
          0% { background: rgba(220, 38, 38, 0.95); opacity: 1.0; }
          100% { background: rgba(153, 27, 27, 0.7); opacity: 0.85; }
        }

        .dc-rwr-gauge-panel {
          position: absolute;
          top: 140px;
          left: 32px;
          width: 130px;
          height: 130px;
          background: radial-gradient(circle, rgba(20, 10, 12, 0.88) 0%, rgba(10, 5, 8, 0.95) 100%);
          border: 2px solid rgba(255, 50, 70, 0.75);
          box-shadow: 0 0 16px rgba(255, 23, 68, 0.4);
          border-radius: 50%;
          display: none;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          z-index: 45;
        }

        .dc-rwr-scope-canvas {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
        }

        .dc-rwr-center-plane {
          position: absolute;
          width: 18px;
          height: 18px;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -50%);
          fill: #00ffcc;
        }

        .dc-rwr-readout {
          position: absolute;
          bottom: -24px;
          left: 50%;
          transform: translateX(-50%);
          white-space: nowrap;
          font-size: 11px;
          font-weight: 800;
          color: #ff3344;
          letter-spacing: 1px;
          text-shadow: 0 1px 4px rgba(0,0,0,0.9);
        }

        /* 17. FX Quality Toggle Pill */
        .dc-fx-quality-pill {
          position: absolute;
          top: 14px;
          right: 175px;
          background: rgba(15, 23, 42, 0.85);
          border: 1px solid rgba(0, 255, 204, 0.4);
          color: #00ffcc;
          font-size: 11px;
          font-weight: 800;
          padding: 3px 10px;
          border-radius: 4px;
          cursor: pointer;
          pointer-events: auto;
          user-select: none;
          z-index: 45;
        }

        .dc-fx-quality-pill:hover {
          background: rgba(0, 255, 204, 0.15);
          box-shadow: 0 0 8px rgba(0, 255, 204, 0.4);
        }

        /* 17b. Sensor Suite Diagnostics Overlay */
        .dc-sensor-debug-panel {
          position: absolute;
          top: 80px;
          right: 20px;
          width: 300px;
          background: rgba(10, 18, 30, 0.94);
          border: 1px solid rgba(0, 230, 255, 0.5);
          box-shadow: 0 0 18px rgba(0, 230, 255, 0.25);
          color: #cceeff;
          font-family: 'Rajdhani', monospace, sans-serif;
          font-size: 12px;
          padding: 12px 14px;
          border-radius: 4px;
          pointer-events: none;
          z-index: 55;
          backdrop-filter: blur(8px);
        }
        .dc-sensor-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          border-bottom: 1px solid rgba(0, 230, 255, 0.3);
          padding-bottom: 5px;
          margin-bottom: 8px;
          font-weight: 800;
          letter-spacing: 1px;
          color: #00e6ff;
        }
        .dc-sensor-badge {
          background: rgba(0, 230, 255, 0.2);
          border: 1px solid rgba(0, 230, 255, 0.4);
          color: #00e6ff;
          padding: 1px 6px;
          border-radius: 2px;
          font-size: 10px;
          font-weight: 900;
        }
        .dc-sensor-stat {
          display: flex;
          justify-content: space-between;
          margin-bottom: 4px;
          font-size: 11px;
        }
        .dc-sensor-tracks-list {
          margin-top: 8px;
          border-top: 1px dashed rgba(255, 255, 255, 0.2);
          padding-top: 6px;
          max-height: 120px;
          overflow-y: hidden;
        }

        /* 18. Respawn Modal */
        .dc-respawn-modal {
          position: absolute;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -50%);
          background: rgba(10, 18, 28, 0.95);
          border: 1px solid rgba(0, 255, 204, 0.5);
          box-shadow: 0 0 40px rgba(0, 0, 0, 0.9), 0 0 20px rgba(0, 255, 204, 0.2);
          backdrop-filter: blur(12px);
          padding: 24px 32px;
          border-radius: 8px;
          display: none;
          flex-direction: column;
          align-items: center;
          gap: 18px;
          z-index: 60;
          pointer-events: auto;
          width: 520px;
        }

        .dc-respawn-header {
          font-size: 16px;
          font-weight: 800;
          letter-spacing: 2px;
          color: #00ffcc;
          text-transform: uppercase;
        }

        .dc-respawn-options {
          display: flex;
          gap: 14px;
          width: 100%;
        }

        .dc-respawn-card {
          flex: 1;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.15);
          padding: 14px 10px;
          border-radius: 6px;
          cursor: pointer;
          transition: all 0.2s ease;
          text-align: center;
        }

        .dc-respawn-card:hover {
          background: rgba(0, 255, 204, 0.15);
          border-color: #00ffcc;
          transform: translateY(-2px);
          box-shadow: 0 4px 16px rgba(0, 255, 204, 0.3);
        }

        .dc-respawn-icon { font-size: 28px; }
        .dc-respawn-title { font-size: 12px; font-weight: 800; color: #ffffff; letter-spacing: 1px; }
        .dc-respawn-desc { font-size: 10px; color: #94a3b8; line-height: 1.3; }

        .dc-respawn-status-msg {
          font-size: 12px;
          font-weight: 700;
          color: #f59e0b;
          letter-spacing: 1px;
        }

        /* 19. Results Screen Dashboard */
        .dc-results-modal {
          position: absolute;
          inset: 0;
          background: rgba(6, 12, 20, 0.94);
          backdrop-filter: blur(12px);
          display: none;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 24px;
          z-index: 70;
          pointer-events: auto;
        }

        .dc-results-card {
          width: 560px;
          background: rgba(12, 22, 34, 0.95);
          border: 1px solid rgba(0, 255, 204, 0.4);
          border-radius: 8px;
          box-shadow: 0 0 50px rgba(0, 0, 0, 0.9);
          padding: 28px 36px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 20px;
        }

        .dc-results-banner {
          font-size: 32px;
          font-weight: 900;
          letter-spacing: 4px;
          text-transform: uppercase;
        }

        .dc-banner-victory {
          color: #00ffcc;
          text-shadow: 0 0 24px rgba(0, 255, 204, 0.7);
        }

        .dc-banner-defeat {
          color: #ff3344;
          text-shadow: 0 0 24px rgba(255, 51, 68, 0.7);
        }

        .dc-results-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px 24px;
          width: 100%;
          border-top: 1px solid rgba(255, 255, 255, 0.1);
          border-bottom: 1px solid rgba(255, 255, 255, 0.1);
          padding: 16px 0;
        }

        .dc-stat-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 13px;
        }

        .dc-stat-label {
          color: #94a3b8;
          font-weight: 600;
          letter-spacing: 0.5px;
        }

        .dc-stat-value {
          color: #ffffff;
          font-weight: 800;
          font-family: monospace;
          font-size: 15px;
        }

        .dc-total-score-badge {
          display: flex;
          align-items: baseline;
          gap: 10px;
          background: rgba(0, 255, 204, 0.12);
          border: 1px solid rgba(0, 255, 204, 0.4);
          padding: 6px 18px;
          border-radius: 4px;
        }

        .dc-score-label { font-size: 12px; font-weight: 700; color: #94a3b8; letter-spacing: 1px; }
        .dc-score-num { font-size: 22px; font-weight: 900; color: #00ffcc; font-family: monospace; }

        .dc-results-actions {
          display: flex;
          gap: 16px;
          width: 100%;
        }

        .dc-btn-action {
          flex: 1;
          padding: 10px 18px;
          font-size: 13px;
          font-weight: 800;
          letter-spacing: 1px;
          border-radius: 4px;
          cursor: pointer;
          border: none;
          transition: all 0.2s ease;
          text-align: center;
        }

        .dc-btn-play-again {
          background: #00ffcc;
          color: #05141e;
        }

        .dc-btn-play-again:hover {
          background: #33ffd6;
          box-shadow: 0 0 16px rgba(0, 255, 204, 0.6);
        }

        .dc-btn-menu {
          background: rgba(255, 255, 255, 0.1);
          color: #e2e8f0;
          border: 1px solid rgba(255, 255, 255, 0.2);
        }

        .dc-btn-menu:hover {
          background: rgba(255, 255, 255, 0.2);
        }
      </style>

      <!-- 1. Top Mode Tag -->
      <div class="dc-mode-tag">
        <span class="dc-mode-pill">PILOT</span>
        <span id="dc-vehicle-title">VESSEL</span>
        <span class="dc-hint" id="dc-controls-hint">[W/S: TELEGRAPH | A/D: RUDDER | 1-3: SHELLS | RMB: SIGHT]</span>
        <button id="dc-btn-map-toggle" title="Toggle Tactical Map [TAB]" style="pointer-events: auto; cursor: pointer; background: rgba(0, 255, 204, 0.15); border: 1px solid #00ffcc; color: #00ffcc; font-size: 11px; font-weight: 700; border-radius: 3px; padding: 2px 8px; margin-left: 8px;">🗺️ MAP [TAB]</button>
      </div>

      <!-- 2. Naval Compass Strip -->
      <div class="dc-compass-strip-container" id="dc-naval-compass">
        <div class="dc-compass-caret"></div>
        <div class="dc-compass-ticks" id="dc-compass-text">145 • 150 • 155 • [160] • 165 • 170 • 175</div>
      </div>

      <!-- 3. Dual Reticles -->
      <div class="dc-aim-marker" id="dc-aim-marker">
        <div class="dc-aim-circle"></div>
        <div class="dc-aim-dot"></div>
        <div class="dc-hit-marker-x" id="dc-hit-marker">✕</div>
        <div class="dc-range-box" id="dc-range-readout">000 m</div>
      </div>

      <!-- Hit Feedback Banner -->
      <div class="dc-hit-banner" id="dc-hit-banner">HIT • BOILER ROOM</div>

      <!-- Gun Marker (Barrel Lag) -->
      <div class="dc-gun-marker" id="dc-gun-marker">
        <div class="dc-gun-ring"></div>
        <div class="dc-gun-chevron dc-gun-c-top"></div>
        <div class="dc-gun-chevron dc-gun-c-bottom"></div>
        <div class="dc-gun-chevron dc-gun-c-left"></div>
        <div class="dc-gun-chevron dc-gun-c-right"></div>
      </div>

      <!-- 4. Tank Bottom-Left Dial Widget -->
      <div class="dc-bottom-left-widget" id="dc-dial-widget">
        <div class="dc-dial-canvas-box">
          <svg class="dc-dial-compass-svg" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(0,255,204,0.3)" stroke-width="1.5" stroke-dasharray="3, 5" />
            <line x1="50" y1="4" x2="50" y2="10" stroke="#00ffcc" stroke-width="2" />
            <line x1="50" y1="90" x2="50" y2="96" stroke="#00ffcc" stroke-width="1.5" />
            <line x1="4" y1="50" x2="10" y2="50" stroke="#00ffcc" stroke-width="1.5" />
            <line x1="90" y1="50" x2="96" y2="50" stroke="#00ffcc" stroke-width="1.5" />
          </svg>

          <svg class="dc-hull-icon" id="dc-hull-svg" viewBox="0 0 40 60">
            <rect x="2" y="2" width="7" height="56" rx="2" fill="#1e293b" stroke="#00ffcc" stroke-width="1" />
            <rect x="31" y="2" width="7" height="56" rx="2" fill="#1e293b" stroke="#00ffcc" stroke-width="1" />
            <rect x="10" y="8" width="20" height="44" rx="3" fill="#334155" stroke="#94a3b8" stroke-width="1" />
            <line x1="13" y1="46" x2="27" y2="46" stroke="#00ffcc" stroke-width="1" />
            <line x1="13" y1="49" x2="27" y2="49" stroke="#00ffcc" stroke-width="1" />
          </svg>

          <div class="dc-turret-line" id="dc-turret-line"></div>
        </div>

        <div class="dc-telemetry-panel">
          <div class="dc-gear-row">
            <span class="dc-gear-label">GEAR</span>
            <span class="dc-gear-val" id="dc-gear-val">N</span>
          </div>
          <div class="dc-speed-row" id="dc-speed-val">0 km/h</div>
          <div class="dc-rpm-row" id="dc-rpm-val">800 RPM</div>
          <div class="dc-brake-badge" id="dc-brake-badge" style="display: none;">BRAKE</div>
          <div class="dc-tank-subsystems-panel" id="dc-tank-subsystems">
            <span class="dc-subsys-tag dc-subsys-nominal" id="dc-subsys-eng">ENG 100%</span>
            <span class="dc-subsys-tag dc-subsys-nominal" id="dc-subsys-tur">TUR 100%</span>
            <span class="dc-subsys-tag dc-subsys-nominal" id="dc-subsys-trk">TRK 100%</span>
            <span class="dc-subsys-tag dc-subsys-nominal" id="dc-subsys-crw">CRW 100%</span>
          </div>
        </div>
      </div>

      <!-- Red Directional Hit Vignette (Stage 5D) -->
      <div class="dc-hit-vignette" id="dc-hit-vignette"></div>

      <!-- 5. Tank Bottom-Center Single Ammo Slot -->
      <div class="dc-bottom-center-widget" id="dc-ammo-widget">
        <svg class="dc-shell-icon" viewBox="0 0 30 45">
          <path d="M15,2 C18,10 22,18 22,24 L8,24 C8,18 12,10 15,2 Z" fill="#ffb703" stroke="#fb8500" stroke-width="1" />
          <rect x="8" y="24" width="14" height="15" fill="#d4af37" stroke="#b08d24" stroke-width="1" />
          <rect x="6" y="39" width="18" height="4" rx="1" fill="#8d6e63" />
        </svg>

        <div class="dc-ammo-info">
          <div class="dc-ammo-count" id="dc-ammo-count">36 / 36</div>
          <div class="dc-ammo-type">APCBC SHELL</div>
        </div>

        <div class="dc-reload-bar-container">
          <div class="dc-reload-bar-bg">
            <div class="dc-reload-bar-fill" id="dc-reload-fill"></div>
          </div>
          <div class="dc-reload-status" id="dc-reload-status">READY</div>
        </div>
      </div>

      <!-- 6. Naval Top-Right Damage Panel (X-Ray Silhouette) -->
      <div class="dc-naval-damage-panel" id="dc-naval-damage-panel">
        <div class="dc-damage-header">
          <span>DAMAGE CONTROL</span>
          <span class="dc-damage-status-tag" id="dc-nav-status-text">NOMINAL</span>
        </div>

        <!-- Warship Profile Silhouette (Original SVG) -->
        <svg class="dc-ship-xray-svg" viewBox="0 0 200 45">
          <!-- Waterline line -->
          <line x1="0" y1="36" x2="200" y2="36" stroke="rgba(0,255,204,0.3)" stroke-dasharray="2,3" />
          <!-- Hull profile -->
          <path id="dc-xray-hull" d="M10,35 L25,18 L160,18 L190,26 L192,35 Z" fill="rgba(0, 255, 204, 0.25)" stroke="#00ffcc" stroke-width="1.2" />
          <!-- Engine Room / Boiler -->
          <rect id="dc-xray-engine" x="85" y="20" width="35" height="13" rx="1" fill="rgba(0, 255, 204, 0.4)" stroke="#00ffcc" stroke-width="1" />
          <!-- Ammunition Magazine -->
          <rect id="dc-xray-magazine" x="45" y="22" width="22" height="11" rx="1" fill="rgba(0, 255, 204, 0.4)" stroke="#00ffcc" stroke-width="1" />
          <!-- Rudder / Steering -->
          <polygon id="dc-xray-rudder" points="175,28 188,28 185,34 172,34" fill="rgba(0, 255, 204, 0.4)" stroke="#00ffcc" stroke-width="1" />
          <!-- Bridge Tower Silhouette -->
          <rect x="70" y="8" width="18" height="10" fill="rgba(100, 116, 139, 0.6)" />
          <!-- Mast lines -->
          <line x1="79" y1="2" x2="79" y2="8" stroke="#94a3b8" stroke-width="1.5" />
          <line x1="130" y1="6" x2="130" y2="18" stroke="#94a3b8" stroke-width="1" />
        </svg>

        <div class="dc-compartment-list" id="dc-compartment-list">
          <div class="dc-comp-badge dc-comp-nominal" id="badge-hull">HULL: 100%</div>
          <div class="dc-comp-badge dc-comp-nominal" id="badge-engine">ENGINE: 100%</div>
          <div class="dc-comp-badge dc-comp-nominal" id="badge-rudder">RUDDER: 100%</div>
          <div class="dc-comp-badge dc-comp-nominal" id="badge-magazine">MAGAZINE: 100%</div>
        </div>
      </div>

      <!-- 7. Naval Bottom-Left Navigation & Telegraph -->
      <div class="dc-naval-nav-widget" id="dc-naval-nav-widget">
        <div class="dc-ship-topdown-box">
          <!-- Top-down Ship SVG -->
          <svg class="dc-ship-hull-topdown" viewBox="0 0 40 120">
            <!-- Hull Shape -->
            <path d="M20,2 C34,22 34,95 28,118 L12,118 C6,95 6,22 20,2 Z" fill="#1e293b" stroke="#00ffcc" stroke-width="1.5" />
            <!-- Deckhouse -->
            <rect x="13" y="42" width="14" height="36" rx="2" fill="#334155" stroke="#64748b" stroke-width="1" />
            <!-- Forward Turret Base -->
            <circle cx="20" cy="24" r="5" fill="#0f172a" stroke="#00ffcc" stroke-width="1" />
            <!-- Aft Turret Base -->
            <circle cx="20" cy="96" r="5" fill="#0f172a" stroke="#00ffcc" stroke-width="1" />
          </svg>

          <!-- Dynamic Turret Line Indicators -->
          <div class="dc-turret-line-fwd" id="dc-turret-fwd"></div>
          <div class="dc-turret-line-aft" id="dc-turret-aft"></div>
        </div>

        <div class="dc-naval-nav-info">
          <!-- Speed Telegraph Steps -->
          <div class="dc-telegraph-box">
            <span class="dc-telegraph-step" id="step-REV">REV</span>
            <span class="dc-telegraph-step dc-step-active" id="step-STOP">STOP</span>
            <span class="dc-telegraph-step" id="step-SLOW">SLOW</span>
            <span class="dc-telegraph-step" id="step-HALF">HALF</span>
            <span class="dc-telegraph-step" id="step-FULL">FULL</span>
          </div>

          <div class="dc-naval-speed-readout" id="dc-naval-speed-val">STOP • 0.0 kt</div>

          <div class="dc-rudder-bar-container">
            <div class="dc-rudder-label-row">
              <span>PORT</span>
              <span>RUDDER</span>
              <span>STBD</span>
            </div>
            <div class="dc-rudder-gauge">
              <div class="dc-rudder-needle" id="dc-rudder-needle"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- 8. Naval Bottom-Center Ammo Hotbar -->
      <div class="dc-naval-ammo-hotbar" id="dc-naval-ammo-hotbar">
        <!-- Turrets Readiness -->
        <div class="dc-turrets-status-row">
          <div class="dc-turret-indicator">
            <div class="dc-turret-dot" id="dot-turret-fwd"></div>
            <span>FWD BATTERY</span>
          </div>
          <div class="dc-turret-indicator">
            <div class="dc-turret-dot" id="dot-turret-aft"></div>
            <span>AFT BATTERY</span>
          </div>
          <div class="dc-ammo-count" id="dc-naval-ammo-count">120 / 120</div>
        </div>

        <!-- Shell Selection Cards -->
        <div class="dc-shells-row">
          <div class="dc-shell-card dc-shell-active" id="card-shell-1">
            <span class="dc-shell-key">1</span>
            <div>
              <div class="dc-shell-name">128mm HE</div>
              <div class="dc-shell-dmg">35 DMG • SPLASH</div>
            </div>
          </div>
          <div class="dc-shell-card" id="card-shell-2">
            <span class="dc-shell-key">2</span>
            <div>
              <div class="dc-shell-name">128mm AP</div>
              <div class="dc-shell-dmg">52 DMG • PENETRATE</div>
            </div>
          </div>
          <div class="dc-shell-card" id="card-shell-3">
            <span class="dc-shell-key">3</span>
            <div>
              <div class="dc-shell-name">128mm SAP</div>
              <div class="dc-shell-dmg">42 DMG • BALANCED</div>
            </div>
          </div>
        </div>
      </div>

      <!-- 8c. Universal Weapon Selector Hotbar (Stage 5A) -->
      <div class="dc-weapon-hotbar" id="dc-weapon-hotbar" style="display: none;"></div>

      <!-- 9. Sight Mode Gunsight View -->
      <div class="dc-sight-overlay" id="dc-sight">
        <div class="dc-sight-vignette"></div>
        <svg class="dc-sight-crosshair" viewBox="0 0 260 260">
          <line x1="0" y1="130" x2="105" y2="130" stroke="#00ffcc" stroke-width="1.5" opacity="0.85" />
          <line x1="155" y1="130" x2="260" y2="130" stroke="#00ffcc" stroke-width="1.5" opacity="0.85" />
          <line x1="130" y1="0" x2="130" y2="105" stroke="#00ffcc" stroke-width="1.5" opacity="0.85" />
          <line x1="130" y1="155" x2="130" y2="260" stroke="#00ffcc" stroke-width="1.5" opacity="0.85" />
          <line x1="120" y1="145" x2="140" y2="145" stroke="#00ffcc" stroke-width="1.5" opacity="0.8" />
          <line x1="123" y1="165" x2="137" y2="165" stroke="#00ffcc" stroke-width="1.5" opacity="0.8" />
          <line x1="118" y1="185" x2="142" y2="185" stroke="#00ffcc" stroke-width="1.5" opacity="0.8" />
          <line x1="123" y1="205" x2="137" y2="205" stroke="#00ffcc" stroke-width="1.5" opacity="0.8" />
          <line x1="116" y1="225" x2="144" y2="225" stroke="#00ffcc" stroke-width="1.5" opacity="0.8" />
          <circle cx="130" cy="130" r="3.5" fill="#ff3344" />
        </svg>
        <div class="dc-sight-range-readout" id="dc-sight-range">RANGE: 000 m</div>
      </div>

      <!-- 10. Floating 3D World Name Tags Container -->
      <div class="dc-floating-tags-container" id="dc-floating-tags"></div>

      <!-- 11. Fighter Aviation Telemetry -->
      <div class="dc-flight-telemetry" id="dc-aviation-telemetry">
        <div class="dc-telemetry-row">
          <span class="dc-telem-label">THR</span>
          <span class="dc-telem-val" id="dc-air-thr">100%</span>
        </div>
        <div class="dc-telemetry-row">
          <span class="dc-telem-label">SPD</span>
          <span class="dc-telem-val" id="dc-air-spd">115 km/h</span>
        </div>
        <div class="dc-telemetry-row">
          <span class="dc-telem-label">ALT</span>
          <span class="dc-telem-val" id="dc-air-alt">18 m</span>
        </div>
        <div class="dc-telemetry-row" id="dc-air-ammo-row">
          <span class="dc-telem-label">AMMO</span>
          <span class="dc-telem-val" id="dc-air-ammo">400</span>
        </div>
        <div class="dc-telemetry-row" id="dc-air-bombs-row" style="display: none;">
          <span class="dc-telem-label">BOMBS</span>
          <span class="dc-telem-val" id="dc-air-bombs">8</span>
        </div>
        <div class="dc-telemetry-row">
          <span class="dc-telem-label">FLARES [X]</span>
          <span class="dc-telem-val" id="dc-air-flares">16</span>
        </div>
        <div class="dc-telemetry-row">
          <span class="dc-telem-label">GEAR [G]</span>
          <span class="dc-telem-val" id="dc-air-gear">UP</span>
        </div>
        <div id="dc-gun-heat-section">
          <div class="dc-telemetry-row" style="margin-top: 2px;">
            <span class="dc-telem-label" id="dc-gun-label">GUN TEMP</span>
            <span class="dc-telem-val" id="dc-gun-heat-val" style="font-size: 11px;">READY</span>
          </div>
          <div class="dc-heat-bar-wrap">
            <div class="dc-heat-fill" id="dc-gun-heat-fill"></div>
          </div>
        </div>
      </div>

      <!-- 12. Fighter Attitude Indicator (Artificial Horizon) -->
      <div class="dc-attitude-widget" id="dc-attitude-widget">
        <div class="dc-horizon-disk" id="dc-horizon-disk">
          <div class="dc-horizon-sky"></div>
          <div class="dc-horizon-ground"></div>
        </div>
        <svg class="dc-attitude-plane-symbol" viewBox="0 0 60 20">
          <line x1="5" y1="10" x2="22" y2="10" stroke="#f59e0b" stroke-width="2.5" />
          <line x1="22" y1="10" x2="22" y2="15" stroke="#f59e0b" stroke-width="2.5" />
          <circle cx="30" cy="10" r="2.5" fill="#f59e0b" />
          <line x1="38" y1="15" x2="38" y2="10" stroke="#f59e0b" stroke-width="2.5" />
          <line x1="38" y1="10" x2="55" y2="10" stroke="#f59e0b" stroke-width="2.5" />
        </svg>
      </div>

      <!-- 13. Stall Warning Banner -->
      <div class="dc-stall-banner" id="dc-stall-banner">⚠️ STALL - PULL DOWN NOSE</div>

      <!-- 13b. Gear Overspeed Warning Banner -->
      <div class="dc-gear-overspeed-banner" id="dc-gear-overspeed-banner">⚠️ GEAR OVERSPEED - RETRACT GEAR [G]</div>

      <!-- 13d. No Gear Model Notice Banner -->
      <div class="dc-gear-overspeed-banner" id="dc-no-gear-banner" style="display: none; background: rgba(30, 41, 59, 0.85); border-color: #64748b; color: #cbd5e1; font-size: 13px;">ℹ️ NO GEAR MODEL (Original 3D mesh has no separable landing gear)</div>

      <!-- 13c. Low Altitude Terrain Warning Banner -->
      <div class="dc-terrain-warning-banner" id="dc-terrain-warning">⚠️ LOW ALTITUDE - PULL UP</div>

      <!-- 13e. Ship Grounded Warning Banner -->
      <div class="dc-grounded-banner" id="dc-grounded-banner">⚠️ GROUNDED! HULL IMPACT DAMAGE: -25 HP</div>

      <!-- 14. Lead Indicator Reticle -->
      <div class="dc-lead-marker" id="dc-lead-marker">
        <div class="dc-lead-circle"></div>
        <div class="dc-lead-dot"></div>
        <div class="dc-lead-text" id="dc-lead-text">LEAD • 240m</div>
      </div>

      <!-- 14b. CCIP Bomb Pipper & Cluster Spread Ring (Stage 100) -->
      <div class="dc-ccip-marker" id="dc-ccip-marker">
        <div class="dc-ccip-arrow" id="dc-ccip-arrow"></div>
        <div class="dc-ccip-spread-ring"></div>
        <div class="dc-ccip-cross-v"></div>
        <div class="dc-ccip-cross-h"></div>
        <div class="dc-ccip-circle"></div>
        <div class="dc-ccip-dot"></div>
        <div class="dc-ccip-text" id="dc-ccip-text">CCIP • 420m</div>
      </div>

      <!-- 14c. Air-to-Air Missile Seeker FOV (Stage 5B) -->
      <div class="dc-seeker-circle" id="dc-seeker-circle">
        <div class="dc-seeker-status" id="dc-seeker-status">IR SEARCH</div>
      </div>

      <!-- 14d. Fighter RWR (Radar Warning Receiver) Overlay (Stage 5C-2) -->
      <div class="dc-rwr-banner" id="dc-rwr-banner">⚠️ WARNING: MISSILE LAUNCH DETECTED • RADAR LOCK</div>
      <div class="dc-rwr-gauge-panel" id="dc-rwr-gauge">
        <canvas class="dc-rwr-scope-canvas" id="dc-rwr-canvas" width="130" height="130"></canvas>
        <svg class="dc-rwr-center-plane" viewBox="0 0 24 24">
          <path d="M12 2 L14 9 L22 13 L22 15 L14 13 L14 19 L17 21 L17 22 L12 21 L7 22 L7 21 L10 19 L10 13 L2 15 L2 13 L10 9 Z" />
        </svg>
        <div class="dc-rwr-readout" id="dc-rwr-text">RWR CLEAR</div>
      </div>

      <!-- 14e. SAM Operator Radar Scope (Stage 5C-2) -->
      <div class="dc-sam-operator-widget" id="dc-sam-widget" style="display: none;">
        <div class="dc-sam-scope-panel">
          <canvas class="dc-sam-scope-canvas" id="dc-sam-canvas" width="240" height="240"></canvas>
        </div>
        <div class="dc-sam-telemetry-panel">
          <div class="dc-sam-sys-header">
            <span class="dc-sam-sys-name" id="dc-sam-sys-name">S-400 TEL OPERATOR</span>
            <span class="dc-sam-sys-badge" id="dc-sam-sys-badge">RADAR ACQUISITION</span>
          </div>
          <div class="dc-sam-status-box">
            <div class="dc-sam-status-row">
              <span class="dc-sam-status-label">RADAR STATE:</span>
              <span class="dc-sam-status-val" id="dc-sam-radar-state">SEARCHING</span>
            </div>
            <div class="dc-sam-status-row">
              <span class="dc-sam-status-label">LOCK TIME:</span>
              <span class="dc-sam-status-val" id="dc-sam-lock-time">0.0s / 2.5s</span>
            </div>
            <div class="dc-sam-status-row">
              <span class="dc-sam-status-label">BLIND ZONE:</span>
              <span class="dc-sam-status-val" id="dc-sam-blind-zone">&lt; 25m</span>
            </div>
            <div class="dc-sam-status-row">
              <span class="dc-sam-status-label">TUBE ELEVATION:</span>
              <span class="dc-sam-status-val" id="dc-sam-elev-val">0° (TRAVEL)</span>
            </div>
          </div>
          <div class="dc-sam-canisters-grid" id="dc-sam-canisters">
            <div class="dc-sam-tube-card dc-tube-ready" id="tube-1">TUBE 1<span>READY</span></div>
            <div class="dc-sam-tube-card dc-tube-ready" id="tube-2">TUBE 2<span>READY</span></div>
            <div class="dc-sam-tube-card dc-tube-ready" id="tube-3">TUBE 3<span>READY</span></div>
            <div class="dc-sam-tube-card dc-tube-ready" id="tube-4">TUBE 4<span>READY</span></div>
          </div>
          <div class="dc-sam-fire-prompt dc-prompt-searching" id="dc-sam-fire-prompt">SEARCHING AIRSPACE...</div>
        </div>
      </div>

      <!-- 15. Off-Screen Threat Arrows Container -->
      <div id="dc-threats-container"></div>

      <!-- 16. Match Ticket Bar (Top Center) -->
      <div class="dc-ticket-container" id="dc-ticket-container">
        <div class="dc-ticket-team dc-team-blue">
          <div class="dc-ticket-info">
            <span class="dc-team-name">ALLIED FORCES</span>
            <span class="dc-ticket-val" id="dc-player-tickets">2000</span>
          </div>
          <div class="dc-ticket-bar-track">
            <div class="dc-ticket-bar-fill dc-fill-blue" id="dc-fill-player" style="width: 100%;"></div>
          </div>
        </div>
        <div class="dc-ticket-vs">VS</div>
        <div class="dc-ticket-team dc-team-red">
          <div class="dc-ticket-info">
            <span class="dc-ticket-val" id="dc-enemy-tickets">2000</span>
            <span class="dc-team-name">OPFOR FORCES</span>
          </div>
          <div class="dc-ticket-bar-track">
            <div class="dc-ticket-bar-fill dc-fill-red" id="dc-fill-enemy" style="width: 100%;"></div>
          </div>
        </div>
      </div>

      <!-- 17. FX Quality Pill -->
      <div class="dc-fx-quality-pill" id="dc-fx-quality-btn">FX: HIGH</div>

      <!-- 17b. Sensor Suite Diagnostics Overlay -->
      <div class="dc-sensor-debug-panel" id="dc-sensor-debug" style="display: none;">
        <div class="dc-sensor-header">
          <span>📡 SENSOR SUITE DIAGNOSTICS</span>
          <span class="dc-sensor-badge" id="dc-sensor-mode-badge">SEARCH</span>
        </div>
        <div class="dc-sensor-content">
          <div class="dc-sensor-stat"><span>RADAR MODEL:</span><b id="dc-sensor-name">N/A</b></div>
          <div class="dc-sensor-stat"><span>RF EMISSION:</span><b id="dc-sensor-emission">SILENT</b></div>
          <div class="dc-sensor-stat"><span>OWN RCS:</span><b id="dc-sensor-rcs">1.0 m²</b></div>
          <div class="dc-sensor-stat"><span>LOCK STATE:</span><b id="dc-sensor-lock-state">NONE</b></div>
          <div class="dc-sensor-stat"><span>RADAR TRACKS:</span><b id="dc-sensor-track-count">0</b></div>
          <div class="dc-sensor-stat"><span>RWR CONTACTS:</span><b id="dc-sensor-rwr-count">0</b></div>
        </div>
        <div class="dc-sensor-tracks-list" id="dc-sensor-tracks-list"></div>
      </div>

      <!-- 18. Respawn Modal -->
      <div class="dc-respawn-modal" id="dc-respawn-modal">
        <div class="dc-respawn-header">TACTICAL RESPAWN • CHOOSE VEHICLE</div>
        <div class="dc-respawn-options">
          <div class="dc-respawn-card" id="btn-respawn-fighter" data-type="fighter">
            <div class="dc-respawn-icon">✈️</div>
            <div class="dc-respawn-title">FIGHTER</div>
            <div class="dc-respawn-desc">Air Superiority • 20mm Cannon</div>
          </div>
          <div class="dc-respawn-card" id="btn-respawn-tank" data-type="tank">
            <div class="dc-respawn-icon">🛡️</div>
            <div class="dc-respawn-title">BATTLE TANK</div>
            <div class="dc-respawn-desc">Heavy Armor • 75mm Ballistics</div>
          </div>
          <div class="dc-respawn-card" id="btn-respawn-ship" data-type="ship">
            <div class="dc-respawn-icon">🚢</div>
            <div class="dc-respawn-title">FRIGATE</div>
            <div class="dc-respawn-desc">Dual Turrets • Damage Control</div>
          </div>
          <div class="dc-respawn-card" id="btn-respawn-sam-medium" data-type="sam_medium">
            <div class="dc-respawn-icon">📡</div>
            <div class="dc-respawn-title">PATRIOT SAM</div>
            <div class="dc-respawn-desc">Medium Range • Fast Acquisition</div>
          </div>
          <div class="dc-respawn-card" id="btn-respawn-sam-long" data-type="sam_long">
            <div class="dc-respawn-icon">🚀</div>
            <div class="dc-respawn-title">S-400 SAM</div>
            <div class="dc-respawn-desc">Strategic Umbrella • Long Range</div>
          </div>
        </div>
        <div class="dc-respawn-status-msg" id="dc-respawn-status-msg">SELECT TO DEPLOY IMMEDIATELY</div>
      </div>

      <!-- 19. Results Screen Dashboard -->
      <div class="dc-results-modal" id="dc-results-modal">
        <div class="dc-results-card">
          <div class="dc-results-banner dc-banner-victory" id="dc-results-banner">VICTORY</div>
          <div class="dc-total-score-badge">
            <span class="dc-score-label">FINAL BATTLE SCORE:</span>
            <span class="dc-score-num" id="dc-score-val">0 PTS</span>
          </div>
          <div class="dc-results-grid">
            <div class="dc-stat-row">
              <span class="dc-stat-label">✈️ AIR TARGETS DESTROYED</span>
              <span class="dc-stat-value" id="dc-stat-air">0</span>
            </div>
            <div class="dc-stat-row">
              <span class="dc-stat-label">🛡️ GROUND TARGETS DESTROYED</span>
              <span class="dc-stat-value" id="dc-stat-ground">0</span>
            </div>
            <div class="dc-stat-row">
              <span class="dc-stat-label">🚢 NAVAL TARGETS DESTROYED</span>
              <span class="dc-stat-value" id="dc-stat-sea">0</span>
            </div>
            <div class="dc-stat-row">
              <span class="dc-stat-label">🏅 SQUADRON RANK</span>
              <span class="dc-stat-value" id="dc-stat-rank">#1 COMBINED ARMS ACE</span>
            </div>
            <div class="dc-stat-row">
              <span class="dc-stat-label">💥 VEHICLES LOST</span>
              <span class="dc-stat-value" id="dc-stat-lost">0</span>
            </div>
            <div class="dc-stat-row">
              <span class="dc-stat-label">⏱️ BATTLE DURATION</span>
              <span class="dc-stat-value" id="dc-stat-time">00:00</span>
            </div>
          </div>
          <div class="dc-results-actions">
            <button class="dc-btn-action dc-btn-play-again" id="dc-btn-play-again">⚔️ PLAY AGAIN</button>
            <button class="dc-btn-action dc-btn-menu" id="dc-btn-menu">🏠 MAIN MENU</button>
          </div>
        </div>
      </div>

      <!-- FLIR / Targeting Pod Overlay (Reference Tactical Frame) -->
      <div id="dc-pod-overlay" style="display: none; position: absolute; inset: 0; pointer-events: none; z-index: 45; background: radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,0.40) 75%, rgba(0,0,0,0.85) 100%); cursor: crosshair;">
        <!-- Subtle Scanline / Noise Texture -->
        <div style="position: absolute; inset: 0; background-image: repeating-linear-gradient(0deg, rgba(0,0,0,0.14) 0px, rgba(0,0,0,0.14) 1px, transparent 1px, transparent 3px); pointer-events: none;"></div>

        <!-- Ground Target Silhouettes & TGT LOCK Brackets Layer -->
        <div id="dc-pod-targets-container" style="position: absolute; inset: 0; pointer-events: none; overflow: hidden;"></div>

        <!-- High-Visibility Custom FLIR Mouse Cursor / Reticle -->
        <div id="dc-pod-mouse-cursor" style="position: absolute; left: -100px; top: -100px; transform: translate(-50%, -50%); width: 34px; height: 34px; pointer-events: none; z-index: 100;">
          <div style="position: absolute; inset: 0; border: 1.5px solid #00ffcc; border-radius: 50%; box-shadow: 0 0 8px rgba(0, 255, 204, 0.7);"></div>
          <div style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 4px; height: 4px; background: #ffffff; border-radius: 50%; box-shadow: 0 0 6px #ffffff;"></div>
          <div style="position: absolute; top: -5px; left: 50%; transform: translateX(-50%); width: 1.5px; height: 6px; background: #00ffcc;"></div>
          <div style="position: absolute; bottom: -5px; left: 50%; transform: translateX(-50%); width: 1.5px; height: 6px; background: #00ffcc;"></div>
          <div style="position: absolute; left: -5px; top: 50%; transform: translateY(-50%); width: 6px; height: 1.5px; background: #00ffcc;"></div>
          <div style="position: absolute; right: -5px; top: 50%; transform: translateY(-50%); width: 6px; height: 1.5px; background: #00ffcc;"></div>
        </div>

        <!-- Pod Framing Border & Corner Ticks -->
        <div style="position: absolute; inset: 28px 42px; border: 1.5px solid rgba(255, 255, 255, 0.35); box-sizing: border-box;">
          <!-- 1. Top Center: Zoom Label (1.0X, 2.0X, 4.0X, 8.0X) -->
          <div id="dc-pod-zoom-center" style="position: absolute; top: 16px; left: 50%; transform: translateX(-50%); font-family: 'Share Tech Mono', monospace, sans-serif; font-size: 20px; font-weight: 800; color: #ffffff; letter-spacing: 2px; text-shadow: 0 0 10px rgba(255,255,255,0.9);">1.0X</div>

          <!-- 2. Left: Altitude / Range Readout (28K style altitude or target slant range) -->
          <div id="dc-pod-left-readout" style="position: absolute; top: 50%; left: 24px; transform: translateY(-50%); font-family: 'Share Tech Mono', monospace, sans-serif; color: #ffffff; line-height: 1.5; text-shadow: 0 0 8px rgba(0,0,0,0.9);">
            <div id="dc-pod-alt-val" style="font-size: 26px; font-weight: 900; letter-spacing: 2px;">28K</div>
            <div id="dc-pod-range-val" style="font-size: 14px; font-weight: 700; color: #cbd5e1; letter-spacing: 1px;">RNG: ----</div>
            <div id="dc-pod-laser-status" style="font-size: 11px; font-weight: 700; color: #34d399; letter-spacing: 1px; margin-top: 4px;">LSR DESIG: ARMED</div>
          </div>

          <!-- 3. Top Right: Small Compass / Heading Indicator -->
          <div id="dc-pod-compass-tag" style="position: absolute; top: 16px; right: 24px; font-family: 'Share Tech Mono', monospace, sans-serif; font-size: 16px; font-weight: 800; color: #ffffff; letter-spacing: 1.5px; text-shadow: 0 0 8px rgba(255,255,255,0.8);">HDG: 000°</div>

          <!-- 4. Center Crosshair with Gap and Square Corner Brackets Target Box -->
          <div id="dc-pod-center-reticle" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 160px; height: 160px;">
            <!-- Crosshair Arms leaving 56px central gap -->
            <div style="position: absolute; top: 0; left: 50%; width: 1.5px; height: 52px; background: rgba(255, 255, 255, 0.85); transform: translateX(-50%);"></div>
            <div style="position: absolute; bottom: 0; left: 50%; width: 1.5px; height: 52px; background: rgba(255, 255, 255, 0.85); transform: translateX(-50%);"></div>
            <div style="position: absolute; left: 0; top: 50%; width: 52px; height: 1.5px; background: rgba(255, 255, 255, 0.85); transform: translateY(-50%);"></div>
            <div style="position: absolute; right: 0; top: 50%; width: 52px; height: 1.5px; background: rgba(255, 255, 255, 0.85); transform: translateY(-50%);"></div>

            <!-- Square Corner Brackets Target Box (52px x 52px centered) -->
            <div style="position: absolute; top: 54px; left: 54px; width: 12px; height: 12px; border-top: 2px solid #ffffff; border-left: 2px solid #ffffff; box-shadow: 0 0 6px rgba(255,255,255,0.7);"></div>
            <div style="position: absolute; top: 54px; right: 54px; width: 12px; height: 12px; border-top: 2px solid #ffffff; border-right: 2px solid #ffffff; box-shadow: 0 0 6px rgba(255,255,255,0.7);"></div>
            <div style="position: absolute; bottom: 54px; left: 54px; width: 12px; height: 12px; border-bottom: 2px solid #ffffff; border-left: 2px solid #ffffff; box-shadow: 0 0 6px rgba(255,255,255,0.7);"></div>
            <div style="position: absolute; bottom: 54px; right: 54px; width: 12px; height: 12px; border-bottom: 2px solid #ffffff; border-right: 2px solid #ffffff; box-shadow: 0 0 6px rgba(255,255,255,0.7);"></div>

            <!-- Center Laser Dot -->
            <div style="position: absolute; top: 50%; left: 50%; width: 4px; height: 4px; background: #ff3344; border-radius: 50%; transform: translate(-50%, -50%); box-shadow: 0 0 6px #ff3344;"></div>

            <!-- Status / Guidance Badge -->
            <div id="dc-pod-status-box" style="position: absolute; top: 122px; left: 50%; transform: translateX(-50%); font-size: 11px; font-weight: 800; color: #ffffff; background: rgba(0,0,0,0.8); border: 1px solid rgba(255,255,255,0.5); padding: 3px 12px; border-radius: 3px; white-space: nowrap; letter-spacing: 1px; font-family: monospace;">
              STANDBY [CLICK TARGET]
            </div>
          </div>

          <!-- 5. Bottom Center: Small Mode Letter (W / B / TV) -->
          <div id="dc-pod-mode-letter" style="position: absolute; bottom: 20px; left: 50%; transform: translateX(-50%); font-family: 'Share Tech Mono', monospace, sans-serif; font-size: 26px; font-weight: 900; color: #ffffff; letter-spacing: 4px; text-shadow: 0 0 12px rgba(255,255,255,0.95);">W</div>

          <!-- Bottom Telemetry & Controls Hint -->
          <div style="position: absolute; bottom: 18px; right: 24px; font-size: 12px; font-weight: 700; color: #e2e8f0; text-align: right; font-family: monospace;">
            <div id="dc-pod-telemetry-tag">IAS: 240 km/h | ALT: 850m</div>
            <div id="dc-pod-gimbal-tag" style="color: #94a3b8; font-size: 11px;">AZ: 0°  EL: -15°</div>
          </div>

          <div style="position: absolute; bottom: -22px; left: 50%; transform: translateX(-50%); font-size: 11px; color: #cbd5e1; background: rgba(8, 16, 26, 0.92); border: 1px solid rgba(255, 255, 255, 0.3); padding: 4px 18px; border-radius: 4px; letter-spacing: 1px; white-space: nowrap;">
            [TAB] EXIT POD &bull; [CLICK] DESIGNATE TARGET &bull; [W/B] WHITE/BLACK-HOT &bull; [WHEEL / +/-] ZOOM &bull; [SPACE] GUIDED BOMB SALVO
          </div>
        </div>
      </div>
    `;

    this.container.appendChild(this.wrapper);

    // Cache elements
    this.vehicleTitleEl = this.wrapper.querySelector('#dc-vehicle-title');
    this.controlsHintEl = this.wrapper.querySelector('#dc-controls-hint');
    this.btnMapToggle = this.wrapper.querySelector('#dc-btn-map-toggle');
    if (this.btnMapToggle) {
      this.btnMapToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.tacticalMap) {
          this.tacticalMap.toggle(this.lastGameState, this.lastUnit);
        } else if (typeof window !== 'undefined' && window.tacticalMap) {
          window.tacticalMap.toggle(this.lastGameState, this.lastUnit);
        }
      });
    }
    this.rangeEl = this.wrapper.querySelector('#dc-range-readout');
    this.hitMarkerEl = this.wrapper.querySelector('#dc-hit-marker');
    this.hitBannerEl = this.wrapper.querySelector('#dc-hit-banner');
    this.sightOverlayEl = this.wrapper.querySelector('#dc-sight');
    this.sightRangeEl = this.wrapper.querySelector('#dc-sight-range');
    this.gunMarkerEl = this.wrapper.querySelector('#dc-gun-marker');

    // Aviation widgets
    this.flightTelemetry = this.wrapper.querySelector('#dc-aviation-telemetry');
    this.airThrEl = this.wrapper.querySelector('#dc-air-thr');
    this.airSpdEl = this.wrapper.querySelector('#dc-air-spd');
    this.airAltEl = this.wrapper.querySelector('#dc-air-alt');
    this.airAmmoRowEl = this.wrapper.querySelector('#dc-air-ammo-row');
    this.airAmmoEl = this.wrapper.querySelector('#dc-air-ammo');
    this.airBombsRowEl = this.wrapper.querySelector('#dc-air-bombs-row');
    this.airBombsEl = this.wrapper.querySelector('#dc-air-bombs');
    this.airFlaresEl = this.wrapper.querySelector('#dc-air-flares');
    this.airGearEl = this.wrapper.querySelector('#dc-air-gear');
    this.gunHeatSectionEl = this.wrapper.querySelector('#dc-gun-heat-section');
    this.gunHeatFillEl = this.wrapper.querySelector('#dc-gun-heat-fill');
    this.gunHeatValEl = this.wrapper.querySelector('#dc-gun-heat-val');
    this.attitudeWidget = this.wrapper.querySelector('#dc-attitude-widget');
    this.horizonDiskEl = this.wrapper.querySelector('#dc-horizon-disk');
    this.stallBannerEl = this.wrapper.querySelector('#dc-stall-banner');
    this.gearOverspeedBannerEl = this.wrapper.querySelector('#dc-gear-overspeed-banner');
    this.noGearBannerEl = this.wrapper.querySelector('#dc-no-gear-banner');
    this.terrainWarningEl = this.wrapper.querySelector('#dc-terrain-warning');
    this.groundedBannerEl = this.wrapper.querySelector('#dc-grounded-banner');
    this.leadMarkerEl = this.wrapper.querySelector('#dc-lead-marker');
    this.leadTextEl = this.wrapper.querySelector('#dc-lead-text');
    this.ccipMarkerEl = this.wrapper.querySelector('#dc-ccip-marker');
    this.ccipTextEl = this.wrapper.querySelector('#dc-ccip-text');
    this.ccipArrowEl = this.wrapper.querySelector('#dc-ccip-arrow');
    this.seekerCircleEl = this.wrapper.querySelector('#dc-seeker-circle');
    this.seekerStatusEl = this.wrapper.querySelector('#dc-seeker-status');
    this.threatsContainer = this.wrapper.querySelector('#dc-threats-container');
    this.threatArrowPool = new Map();

    // Stage 5C-2 Widgets: SAM Operator & Fighter RWR
    this.rwrBannerEl = this.wrapper.querySelector('#dc-rwr-banner');
    this.rwrGaugeEl = this.wrapper.querySelector('#dc-rwr-gauge');
    this.rwrCanvasEl = this.wrapper.querySelector('#dc-rwr-canvas');
    this.rwrTextEl = this.wrapper.querySelector('#dc-rwr-text');

    this.samWidgetEl = this.wrapper.querySelector('#dc-sam-widget');
    this.samCanvasEl = this.wrapper.querySelector('#dc-sam-canvas');
    this.samSysNameEl = this.wrapper.querySelector('#dc-sam-sys-name');
    this.samSysBadgeEl = this.wrapper.querySelector('#dc-sam-sys-badge');
    this.samRadarStateEl = this.wrapper.querySelector('#dc-sam-radar-state');
    this.samLockTimeEl = this.wrapper.querySelector('#dc-sam-lock-time');

    // FLIR / Targeting Pod Overlay Elements (Stage 100 Reference Tactical Frame)
    this.podOverlayEl = this.wrapper.querySelector('#dc-pod-overlay');
    this.podZoomCenterEl = this.wrapper.querySelector('#dc-pod-zoom-center');
    this.podAltValEl = this.wrapper.querySelector('#dc-pod-alt-val');
    this.podRangeValEl = this.wrapper.querySelector('#dc-pod-range-val');
    this.podCompassTagEl = this.wrapper.querySelector('#dc-pod-compass-tag');
    this.podModeLetterEl = this.wrapper.querySelector('#dc-pod-mode-letter');
    this.podTargetsContainerEl = this.wrapper.querySelector('#dc-pod-targets-container');
    this.podMouseCursorEl = this.wrapper.querySelector('#dc-pod-mouse-cursor');
    this.podStatusBoxEl = this.wrapper.querySelector('#dc-pod-status-box');
    this.podLaserStatusEl = this.wrapper.querySelector('#dc-pod-laser-status');
    this.podTelemetryTagEl = this.wrapper.querySelector('#dc-pod-telemetry-tag');
    this.podGimbalTagEl = this.wrapper.querySelector('#dc-pod-gimbal-tag');
    // Fallback aliases for existing test suites
    this.podModeTagEl = this.podModeLetterEl;
    this.podFovTagEl = this.podZoomCenterEl;
    this.podRangeTagEl = this.podRangeValEl;
    this.samBlindZoneEl = this.wrapper.querySelector('#dc-sam-blind-zone');
    this.samElevValEl = this.wrapper.querySelector('#dc-sam-elev-val');
    this.samFirePromptEl = this.wrapper.querySelector('#dc-sam-fire-prompt');
    this.samCanistersGrid = this.wrapper.querySelector('#dc-sam-canisters');

    // Stage 8E Widgets: Ticket Bar, Respawn, Results, FX Quality
    this.ticketContainer = this.wrapper.querySelector('#dc-ticket-container');
    this.playerTicketsEl = this.wrapper.querySelector('#dc-player-tickets');
    this.enemyTicketsEl = this.wrapper.querySelector('#dc-enemy-tickets');
    this.fillPlayerEl = this.wrapper.querySelector('#dc-fill-player');
    this.fillEnemyEl = this.wrapper.querySelector('#dc-fill-enemy');

    this.fxQualityBtn = this.wrapper.querySelector('#dc-fx-quality-btn');
    this.respawnModal = this.wrapper.querySelector('#dc-respawn-modal');
    this.respawnStatusMsg = this.wrapper.querySelector('#dc-respawn-status-msg');

    this.resultsModal = this.wrapper.querySelector('#dc-results-modal');
    this.resultsBannerEl = this.wrapper.querySelector('#dc-results-banner');
    this.scoreValEl = this.wrapper.querySelector('#dc-score-val');
    this.statAirEl = this.wrapper.querySelector('#dc-stat-air');
    this.statGroundEl = this.wrapper.querySelector('#dc-stat-ground');
    this.statSeaEl = this.wrapper.querySelector('#dc-stat-sea');
    this.statLostEl = this.wrapper.querySelector('#dc-stat-lost');
    this.statTimeEl = this.wrapper.querySelector('#dc-stat-time');

    // Stage 8 Sensor Suite Diagnostics Overlay
    this.sensorDebugEl = this.wrapper.querySelector('#dc-sensor-debug');
    this.sensorModeBadgeEl = this.wrapper.querySelector('#dc-sensor-mode-badge');
    this.sensorNameEl = this.wrapper.querySelector('#dc-sensor-name');
    this.sensorEmissionEl = this.wrapper.querySelector('#dc-sensor-emission');
    this.sensorRcsEl = this.wrapper.querySelector('#dc-sensor-rcs');
    this.sensorLockStateEl = this.wrapper.querySelector('#dc-sensor-lock-state');
    this.sensorTrackCountEl = this.wrapper.querySelector('#dc-sensor-track-count');
    this.sensorRwrCountEl = this.wrapper.querySelector('#dc-sensor-rwr-count');
    this.sensorTracksListEl = this.wrapper.querySelector('#dc-sensor-tracks-list');
    this.sensorDebugVisible = false;

    this._bindStage8eEvents();

    // Tank widgets
    this.dialWidget = this.wrapper.querySelector('#dc-dial-widget');
    this.hullSvg = this.wrapper.querySelector('#dc-hull-svg');
    this.turretLine = this.wrapper.querySelector('#dc-turret-line');
    this.gearValEl = this.wrapper.querySelector('#dc-gear-val');
    this.speedValEl = this.wrapper.querySelector('#dc-speed-val');
    this.rpmValEl = this.wrapper.querySelector('#dc-rpm-val');
    this.brakeBadgeEl = this.wrapper.querySelector('#dc-brake-badge');
    this.hitVignetteEl = this.wrapper.querySelector('#dc-hit-vignette');
    this.subsysEngEl = this.wrapper.querySelector('#dc-subsys-eng');
    this.subsysTurEl = this.wrapper.querySelector('#dc-subsys-tur');
    this.subsysTrkEl = this.wrapper.querySelector('#dc-subsys-trk');
    this.subsysCrwEl = this.wrapper.querySelector('#dc-subsys-crw');

    this.tankAmmoWidget = this.wrapper.querySelector('#dc-ammo-widget');
    this.ammoCountEl = this.wrapper.querySelector('#dc-ammo-count');
    this.reloadFillEl = this.wrapper.querySelector('#dc-reload-fill');
    this.reloadStatusEl = this.wrapper.querySelector('#dc-reload-status');

    // Naval widgets
    this.compassContainer = this.wrapper.querySelector('#dc-naval-compass');
    this.compassTextEl = this.wrapper.querySelector('#dc-compass-text');
    this.damagePanel = this.wrapper.querySelector('#dc-naval-damage-panel');
    this.navStatusTextEl = this.wrapper.querySelector('#dc-nav-status-text');
    this.navalNavWidget = this.wrapper.querySelector('#dc-naval-nav-widget');
    this.turretLineFwd = this.wrapper.querySelector('#dc-turret-fwd');
    this.turretLineAft = this.wrapper.querySelector('#dc-turret-aft');
    this.navalSpeedValEl = this.wrapper.querySelector('#dc-naval-speed-val');
    this.rudderNeedleEl = this.wrapper.querySelector('#dc-rudder-needle');
    this.navalAmmoHotbar = this.wrapper.querySelector('#dc-naval-ammo-hotbar');
    this.navalAmmoCountEl = this.wrapper.querySelector('#dc-naval-ammo-count');
    this.dotTurretFwd = this.wrapper.querySelector('#dot-turret-fwd');
    this.dotTurretAft = this.wrapper.querySelector('#dot-turret-aft');

    this.floatingTagsContainer = this.wrapper.querySelector('#dc-floating-tags');
    this.unitTagPool = new Map();

    // Universal Weapon Selector Hotbar (Stage 5A)
    this.weaponHotbar = this.wrapper.querySelector('#dc-weapon-hotbar');
    this.weaponCardPool = [];
  }

  _bindStage8eEvents() {
    const respawnButtons = this.wrapper.querySelectorAll('.dc-respawn-card');
    respawnButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const unitType = btn.getAttribute('data-type');
        if (window.__ironHorizon && typeof window.__ironHorizon.respawnPlayer === 'function') {
          window.__ironHorizon.respawnPlayer(unitType);
        }
        if (this.respawnModal) {
          this.respawnModal.style.display = 'none';
        }
      });
    });

    if (this.fxQualityBtn) {
      this.effectsQuality = (typeof localStorage !== 'undefined' ? localStorage.getItem('iron_horizon_fx_quality') : null) || 'high';
      this.fxQualityBtn.textContent = `FX: ${this.effectsQuality.toUpperCase()}`;
      this.fxQualityBtn.addEventListener('click', () => {
        this.effectsQuality = (this.effectsQuality === 'high') ? 'low' : 'high';
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('iron_horizon_fx_quality', this.effectsQuality);
        }
        this.fxQualityBtn.textContent = `FX: ${this.effectsQuality.toUpperCase()}`;
        if (window.__ironHorizon && typeof window.__ironHorizon.setEffectsQuality === 'function') {
          window.__ironHorizon.setEffectsQuality(this.effectsQuality);
        }
      });
    }

    const btnPlayAgain = this.wrapper.querySelector('#dc-btn-play-again');
    if (btnPlayAgain) {
      btnPlayAgain.addEventListener('click', () => {
        if (window.__ironHorizon && window.__ironHorizon.menuManager) {
          window.__ironHorizon.menuManager.restartGame();
        } else {
          location.reload();
        }
      });
    }

    const btnMenu = this.wrapper.querySelector('#dc-btn-menu');
    if (btnMenu) {
      btnMenu.addEventListener('click', () => {
        if (window.__ironHorizon && window.__ironHorizon.menuManager) {
          window.__ironHorizon.menuManager.quitToMenu();
        } else {
          location.reload();
        }
      });
    }

    // Toggle Sensor Suite Diagnostics Overlay with [O]
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyO' && !e.repeat && this.visible) {
        this.toggleSensorDebugOverlay();
      }
    });
  }

  toggleSensorDebugOverlay() {
    this.sensorDebugVisible = !this.sensorDebugVisible;
    if (this.sensorDebugEl) {
      this.sensorDebugEl.style.display = this.sensorDebugVisible ? 'block' : 'none';
    }
  }

  setSensorDebugVisible(visible) {
    this.sensorDebugVisible = Boolean(visible);
    if (this.sensorDebugEl) {
      this.sensorDebugEl.style.display = this.sensorDebugVisible ? 'block' : 'none';
    }
  }

  reset() {
    if (this.floatingTagsContainer) this.floatingTagsContainer.innerHTML = '';
    if (this.unitTagPool) this.unitTagPool.clear();
    if (this.threatsContainer) {
      this.threatsContainer.innerHTML = '';
      if (this.threatArrowPool) this.threatArrowPool.clear();
    }
    this.measuringTimer = 0;
    this.measuredRange = null;
    if (this.respawnModal) this.respawnModal.style.display = 'none';
    if (this.resultsModal) this.resultsModal.style.display = 'none';
    if (this.hitBannerEl) this.hitBannerEl.style.display = 'none';
  }

  setVisible(visible) {
    this.visible = Boolean(visible);
    this.wrapper.style.display = this.visible ? 'block' : 'none';
    if (!this.visible) {
      this.floatingTagsContainer.innerHTML = '';
      this.unitTagPool.clear();
      if (this.threatsContainer) {
        this.threatsContainer.innerHTML = '';
        this.threatArrowPool.clear();
      }
      this.measuringTimer = 0;
      this.measuredRange = null;
    }
  }

  setModalOpen(isOpen) {
    this.isModalOpen = Boolean(isOpen);
  }

  _getControlsHintText(unit, isFa) {
    if (!unit) return '';
    const isBomber = (unit.baseClass === 'bomber' || unit.type === 'bomber');
    const isFighter = (unit.baseClass === 'fighter' || (unit.domain === 'air' && !isBomber));
    const isShip = (unit.domain === 'sea' || unit.baseClass === 'ship' || unit.type === 'ship');
    const isSam = Boolean(unit.isSam || unit.baseClass === 'sam_long' || unit.baseClass === 'sam_medium' || unit.type === 'sam_long' || unit.type === 'sam_medium');

    if (isBomber) {
      return isFa
        ? '[W: پرواز در راستای دید سه‌بعدی دوربین (شیرجه/اوج‌گیری) و شتاب | A/D: حرکت به چپ/راست دید دوربین | S: کاهش سرعت | ماوس: چرخش ۳۶۰ درجه دوربین | فلش‌ها: زاویه پرواز | چرخ ماوس: سلاح | +/-: فاصله دوربین | کلیک/Space/B: بمب | Tab: نقشه تاکتیکی | V: پاد هدف‌گیری | G: چرخ]'
        : '[W: FLY TO 3D CAM VIEW (DIVE/CLIMB) & THRUST | A/D: MOVE LEFT/RIGHT OF CAM | S: SLOW DOWN | MOUSE: 360° ORBIT CAM | ARROWS: ATTITUDE | WHEEL: WPN | +/-: CAM DIST | LMB/SPACE/B: BOMBS | TAB: TAC MAP | V: POD | G: GEAR]';
    }
    if (isFighter) {
      return isFa
        ? '[W: پرواز در راستای دید سه‌بعدی دوربین (شیرجه/اوج‌گیری) و پس‌سوز | A/D: حرکت به چپ/راست دید دوربین | S: کاهش سرعت | ماوس: چرخش ۳۶۰ درجه دوربین | فلش‌ها: زاویه پرواز | چرخ ماوس: سلاح | +/-: فاصله دوربین | کلیک: توپ | Space: موشک | G: چرخ | Shift: دوربین سلاح]'
        : '[W: FLY TO 3D CAM VIEW (DIVE/CLIMB) & AB | A/D: MOVE LEFT/RIGHT OF CAM | S: SLOW DOWN | MOUSE: 360° ORBIT CAM | ARROWS: ATTITUDE | WHEEL: WPN | +/-: CAM DIST | LMB: CANNON | SPACE: AAM | G: GEAR | SHIFT: WPN CAM]';
    }
    if (isShip) {
      return isFa
        ? '[W: حرکت به جلو | S: ترمز/دنده عقب | A: گردش به چپ | D: گردش به راست (کنترل بدنه) | ماوس: چرخش ۳۶۰ درجه دوربین و هدف‌گیری برجک‌ها | C: بازنشانی دوربین | چرخ ماوس: تعویض سلاح | کلیک: توپ | Space: موشک | Tab: نقشه تاکتیکی]'
        : '[W: AHEAD | S: BRAKE/REV | A: STEER LEFT | D: STEER RIGHT (HULL-RELATIVE) | MOUSE: 360° ORBIT CAM & AIM TURRETS | C: RECENTER | WHEEL: WPN | LMB: GUN | SPACE: VLS | TAB: TAC MAP]';
    }
    if (isSam) {
      return isFa
        ? '[W: حرکت به جلو | S: ترمز/دنده عقب | A: فرمان چپ | D: فرمان راست (کنترل شاسی) | ماوس: چرخش ۳۶۰ درجه دوربین و هدایت پرتابگر | C: بازنشانی دوربین | چرخ ماوس: سلاح | کلیک/Space: شلیک سام | کلیک راست: رادار | Tab: نقشه تاکتیکی]'
        : '[W: FORWARD | S: BRAKE/REV | A: STEER LEFT | D: STEER RIGHT (HULL-RELATIVE) | MOUSE: 360° ORBIT CAM & AIM LAUNCHER | C: RECENTER | WHEEL: WPN | LMB/SPACE: SAM | RMB: RADAR | TAB: TAC MAP]';
    }
    return isFa
      ? '[W: حرکت به جلو | S: ترمز/دنده عقب | A: گردش چپ | D: گردش راست (کنترل شاسی تانک) | ماوس: چرخش ۳۶۰ درجه دوربین و برجک تانک | C: بازنشانی دوربین | چرخ ماوس: تعویض گلوله | کلیک: توپ اصلی | کلیک راست: دید زوم | Tab: نقشه تاکتیکی]'
      : '[W: DRIVE FORWARD | S: BRAKE/REV | A: STEER LEFT | D: STEER RIGHT (HULL-RELATIVE) | MOUSE: 360° ORBIT CAM & AIM TURRET | C: RECENTER | WHEEL: SHELL | LMB: GUN | RMB: SIGHT | TAB: TAC MAP]';
  }

  update(unit, aimInfo, isSightMode, gunScreenPos = null, visibleUnitScreenPositions = [], latestImpactHit = null, leadInfo = null, offScreenThreats = [], gameState = null, bombImpact = null, podInfo = null) {
    if (!this.visible) return;
    this.lastGameState = gameState;
    this.lastUnit = unit;

    // Match loop updates (Ticket bar, Wreck cam countdown, Respawn modal, End screen)
    if (gameState) {
      // 1. Tickets
      const maxTickets = 2000;
      const playerTix = Math.max(0, Math.round(gameState.teamTickets ? gameState.teamTickets.player : maxTickets));
      const enemyTix = Math.max(0, Math.round(gameState.teamTickets ? gameState.teamTickets.enemy : maxTickets));

      if (this.playerTicketsEl) this.playerTicketsEl.textContent = playerTix;
      if (this.enemyTicketsEl) this.enemyTicketsEl.textContent = enemyTix;

      if (this.fillPlayerEl) {
        this.fillPlayerEl.style.width = `${Math.min(100, Math.max(0, (playerTix / maxTickets) * 100))}%`;
      }
      if (this.fillEnemyEl) {
        this.fillEnemyEl.style.width = `${Math.min(100, Math.max(0, (enemyTix / maxTickets) * 100))}%`;
      }

      // 2. Player Wreck State (Delegates full UI modal to MenuManager)
      if (gameState.playerWreckState) {
        if (this.respawnModal) this.respawnModal.style.display = 'none';
        if (!gameState.playerWreckState.canRespawn) {
          const remaining = Math.max(0, (gameState.playerWreckState.wreckDuration - (gameState.time - gameState.playerWreckState.wreckStartTime))).toFixed(1);
          if (this.hitBannerEl) {
            this.hitBannerEl.style.display = 'block';
            this.hitBannerEl.textContent = `💥 VEHICLE DESTROYED • RESPAWN IN ${remaining}s`;
          }
        } else {
          if (this.hitBannerEl) this.hitBannerEl.style.display = 'none';
        }
      } else {
        if (this.respawnModal) this.respawnModal.style.display = 'none';
      }

      // 3. Match Results Screen (Delegated to authoritative MenuManager #screen-end-modal)
      if (this.resultsModal) {
        this.resultsModal.style.display = 'none';
      }
    }

    if (!unit || unit.health <= 0) {
      if (this.sightOverlayEl) this.sightOverlayEl.style.display = 'none';
      if (this.gunMarkerEl) this.gunMarkerEl.style.display = 'none';
      if (this.flightTelemetry) this.flightTelemetry.style.display = 'none';
      if (this.attitudeWidget) this.attitudeWidget.style.display = 'none';
      if (this.dialWidget) this.dialWidget.style.display = 'none';
      if (this.tankAmmoWidget) this.tankAmmoWidget.style.display = 'none';
      if (this.compassContainer) this.compassContainer.style.display = 'none';
      if (this.damagePanel) this.damagePanel.style.display = 'none';
      if (this.navalNavWidget) this.navalNavWidget.style.display = 'none';
      if (this.navalAmmoHotbar) this.navalAmmoHotbar.style.display = 'none';
      if (this.stallBannerEl) this.stallBannerEl.style.display = 'none';
      if (this.gearOverspeedBannerEl) this.gearOverspeedBannerEl.style.display = 'none';
      if (this.noGearBannerEl) this.noGearBannerEl.style.display = 'none';
      if (this.leadMarkerEl) this.leadMarkerEl.style.display = 'none';
      return;
    }

    this.isSightMode = Boolean(isSightMode);
    this.sightOverlayEl.style.display = this.isSightMode ? 'flex' : 'none';

    // 1. Vehicle Title & Hint
    const isBomber = (unit.baseClass === 'bomber' || unit.type === 'bomber');
    const isAir = (unit.domain === 'air' || unit.type === 'fighter' || unit.type === 'bomber' || unit.baseClass === 'fighter' || isBomber);
    const isShip = (unit.domain === 'sea' || unit.baseClass === 'ship' || unit.type === 'ship');
    const isSam = Boolean(unit.isSam || unit.type === 'sam_long' || unit.type === 'sam_medium' || unit.baseClass === 'sam_long' || unit.baseClass === 'sam_medium');

    if (this.vehicleTitleEl) {
      this.vehicleTitleEl.textContent = `${unit.name.toUpperCase()} (P${unit.slotId || 1})`;
    }
    if (this.controlsHintEl) {
      const isFa = (i18n.lang === 'fa');
      this.controlsHintEl.textContent = this._getControlsHintText(unit, isFa);
    }

    // 2. Mode Switching: Toggle Tank vs Naval vs Air vs SAM widgets
    if (isAir) {
      this.flightTelemetry.style.display = 'flex';
      // Anchor flight telemetry cleanly below #ai-match-panel without overlap
      const aiPanel = document.getElementById('ai-match-panel');
      if (aiPanel && !aiPanel.classList.contains('hidden') && aiPanel.offsetHeight > 0) {
        const targetTop = aiPanel.offsetTop + aiPanel.offsetHeight + 8;
        if (Math.abs(parseFloat(this.flightTelemetry.style.top || '0') - targetTop) > 2) {
          this.flightTelemetry.style.top = `${targetTop}px`;
        }
      } else {
        this.flightTelemetry.style.top = '14px';
      }
      this.attitudeWidget.style.display = 'flex';
      if (this.samWidgetEl) this.samWidgetEl.style.display = 'none';
      this.dialWidget.style.display = 'none';
      this.tankAmmoWidget.style.display = 'none';
      this.damagePanel.style.display = 'none';
      this.navalNavWidget.style.display = 'none';
      this.navalAmmoHotbar.style.display = 'none';
    } else if (isShip) {
      this.flightTelemetry.style.display = 'none';
      this.attitudeWidget.style.display = 'none';
      if (this.samWidgetEl) this.samWidgetEl.style.display = 'none';
      if (this.rwrBannerEl) this.rwrBannerEl.style.display = 'none';
      if (this.rwrGaugeEl) this.rwrGaugeEl.style.display = 'none';
      if (this.stallBannerEl) this.stallBannerEl.style.display = 'none';
      if (this.gearOverspeedBannerEl) this.gearOverspeedBannerEl.style.display = 'none';
      if (this.noGearBannerEl) this.noGearBannerEl.style.display = 'none';
      if (this.leadMarkerEl) this.leadMarkerEl.style.display = 'none';
      if (this.threatsContainer) this.threatsContainer.innerHTML = '';
      this.dialWidget.style.display = 'none';
      this.tankAmmoWidget.style.display = 'none';
      this.damagePanel.style.display = 'flex';
      this.navalNavWidget.style.display = 'flex';
      this.navalAmmoHotbar.style.display = 'none'; // Replaced by universal dc-weapon-hotbar
    } else if (isSam) {
      this.flightTelemetry.style.display = 'none';
      this.attitudeWidget.style.display = 'none';
      if (this.rwrBannerEl) this.rwrBannerEl.style.display = 'none';
      if (this.rwrGaugeEl) this.rwrGaugeEl.style.display = 'none';
      if (this.stallBannerEl) this.stallBannerEl.style.display = 'none';
      if (this.gearOverspeedBannerEl) this.gearOverspeedBannerEl.style.display = 'none';
      if (this.noGearBannerEl) this.noGearBannerEl.style.display = 'none';
      if (this.leadMarkerEl) this.leadMarkerEl.style.display = 'none';
      if (this.threatsContainer) this.threatsContainer.innerHTML = '';
      this.dialWidget.style.display = 'none';
      this.tankAmmoWidget.style.display = 'none';
      this.damagePanel.style.display = 'none';
      this.navalNavWidget.style.display = 'none';
      this.navalAmmoHotbar.style.display = 'none';
      if (this.samWidgetEl) this.samWidgetEl.style.display = 'flex';
    } else {
      this.flightTelemetry.style.display = 'none';
      this.attitudeWidget.style.display = 'none';
      if (this.samWidgetEl) this.samWidgetEl.style.display = 'none';
      if (this.rwrBannerEl) this.rwrBannerEl.style.display = 'none';
      if (this.rwrGaugeEl) this.rwrGaugeEl.style.display = 'none';
      if (this.stallBannerEl) this.stallBannerEl.style.display = 'none';
      if (this.gearOverspeedBannerEl) this.gearOverspeedBannerEl.style.display = 'none';
      if (this.noGearBannerEl) this.noGearBannerEl.style.display = 'none';
      if (this.leadMarkerEl) this.leadMarkerEl.style.display = 'none';
      if (this.threatsContainer) this.threatsContainer.innerHTML = '';
      this.dialWidget.style.display = 'flex';
      this.tankAmmoWidget.style.display = 'none'; // Replaced by universal dc-weapon-hotbar
      this.damagePanel.style.display = 'none';
      this.navalNavWidget.style.display = 'none';
      this.navalAmmoHotbar.style.display = 'none';
    }

    // 3. Rangefinder & "Measuring Range" delay logic
    const currentDist = aimInfo ? Math.round(aimInfo.distance || 0) : 0;
    if (currentDist > 5) {
      if (Math.abs(currentDist - this.lastAimDistance) > 15) {
        this.measuringTimer = performance.now();
        this.lastAimDistance = currentDist;
      }
      const elapsedSec = (performance.now() - this.measuringTimer) / 1000;
      const delay = (unit.directControlConfig && unit.directControlConfig.rangefinderDelay) || 1.2;

      if (elapsedSec < delay) {
        if (this.rangeEl) {
          this.rangeEl.textContent = 'Measuring range...';
          this.rangeEl.className = 'dc-range-box dc-measuring-pill';
        }
        if (this.sightRangeEl) {
          this.sightRangeEl.textContent = 'MEASURING RANGE...';
        }
      } else {
        if (this.rangeEl) {
          this.rangeEl.textContent = `${currentDist} m`;
          this.rangeEl.className = 'dc-range-box';
        }
        if (this.sightRangeEl) {
          this.sightRangeEl.textContent = `RANGE: ${currentDist} m`;
        }
      }
    } else {
      if (this.rangeEl) {
        this.rangeEl.textContent = '000 m';
        this.rangeEl.className = 'dc-range-box';
      }
      if (this.sightRangeEl) {
        this.sightRangeEl.textContent = 'RANGE: 000 m';
      }
    }

    // 4. Hit Feedback Banner & Crosshair Flash (Stage 5D)
    if (latestImpactHit && latestImpactHit.timestamp && (latestImpactHit.timestamp > this.lastProcessedHitTime)) {
      this.lastProcessedHitTime = latestImpactHit.timestamp;
      this.hitBannerTimer = performance.now();
      const det = latestImpactHit.hitDetails || {};

      if (latestImpactHit.hitUnitId === unit.id) {
        // Player's vehicle took hit: flash red screen vignette!
        if (this.hitVignetteEl) {
          this.hitVignetteEl.style.opacity = '1';
          setTimeout(() => { if (this.hitVignetteEl) this.hitVignetteEl.style.opacity = '0'; }, 350);
        }
      }

      if (det.hasDetonated) {
        this.hitBannerText = 'CRITICAL HIT • MAGAZINE DETONATION!';
      } else if (det.isRicochet) {
        this.hitBannerText = 'RICOCHET • GLANCING ARMOR HIT!';
      } else if (det.isBomb) {
        this.hitBannerText = `CRITICAL HIT • BOMB STRIKE! (-${det.damageDealt || 120} HP)`;
      } else if (det.hitZone === 'rear') {
        this.hitBannerText = `CRITICAL HIT • REAR ARMOR BREACH! (-${det.damageDealt || 40} HP)`;
      } else if (det.damagedSubsystem) {
        this.hitBannerText = `HIT • ${det.damagedSubsystem.toUpperCase()} DAMAGED (-${det.damageDealt || 25} HP)`;
      } else if (det.damagedCompartment) {
        this.hitBannerText = `HIT • ${det.damagedCompartment.toUpperCase()} (-${det.damageDealt || 30} HP)`;
      } else {
        this.hitBannerText = `HIT (-${det.damageDealt || 25} HP)`;
      }
    }

    if (performance.now() - this.hitBannerTimer < 1400) {
      this.hitBannerEl.style.display = 'block';
      this.hitBannerEl.textContent = this.hitBannerText;
      this.hitMarkerEl.style.display = 'flex';
    } else {
      this.hitBannerEl.style.display = 'none';
      this.hitMarkerEl.style.display = 'none';
    }

    // 5. Dual Reticle: Gun Marker Screen Position
    if (this.gunMarkerEl) {
      if (gunScreenPos && !gunScreenPos.isBehind) {
        this.gunMarkerEl.style.display = 'block';
        this.gunMarkerEl.style.left = `${gunScreenPos.x}px`;
        this.gunMarkerEl.style.top = `${gunScreenPos.y}px`;
      } else {
        this.gunMarkerEl.style.display = 'none';
      }
    }

    // 6. Mode Specific Updates
    if (isAir) {
      this._updateAviationHud(unit, leadInfo, offScreenThreats, bombImpact);
    } else if (isShip) {
      if (this.ccipMarkerEl) this.ccipMarkerEl.style.display = 'none';
      this._updateNavalHud(unit, gameState, offScreenThreats);
    } else if (isSam) {
      soundManager.stopRwrTone();
      soundManager.stopSeekerGrowl();
      soundManager.stopLockTone();
      if (this.seekerCircleEl) this.seekerCircleEl.style.display = 'none';
      if (this.ccipMarkerEl) this.ccipMarkerEl.style.display = 'none';
      this._updateSamHud(unit, aimInfo, gameState);
    } else {
      soundManager.stopRwrTone();
      soundManager.stopSeekerGrowl();
      soundManager.stopLockTone();
      if (this.seekerCircleEl) this.seekerCircleEl.style.display = 'none';
      if (this.ccipMarkerEl) this.ccipMarkerEl.style.display = 'none';
      this._updateTankHud(unit);
    }

    // 7. Top Military Compass Strip (All vehicles)
    this._updateCompassStrip(unit);

    // 8. Universal Weapon Selector Hotbar (Stage 5A)
    this._updateWeaponHotbar(unit);

    // 9. Floating 3D Name Tags
    this._updateFloatingTags(unit, visibleUnitScreenPositions);

    // 10. Sensor Diagnostics Overlay (Stage 8)
    this._updateSensorDebugOverlay(unit, gameState);

    // 11. FLIR / Targeting Pod Overlay Update (Stage 100)
    this._updatePodHud(unit, podInfo, visibleUnitScreenPositions, gameState);
  }

  _updateSensorDebugOverlay(unit, gameState) {
    if (!this.sensorDebugEl || !this.sensorDebugVisible) return;
    if (!unit) {
      this.sensorDebugEl.style.display = 'none';
      return;
    }

    const sensor = unit.sensor || null;
    if (this.sensorNameEl) {
      this.sensorNameEl.textContent = sensor?.displayName || unit.sensorId || 'None';
    }
    if (this.sensorEmissionEl) {
      this.sensorEmissionEl.textContent = unit.isRadarEmitting ? 'ACTIVE RF' : 'SILENT';
      this.sensorEmissionEl.style.color = unit.isRadarEmitting ? '#00ffcc' : '#94a3b8';
    }
    if (this.sensorModeBadgeEl) {
      this.sensorModeBadgeEl.textContent = (unit.lockState || 'SEARCH').toUpperCase();
    }
    if (this.sensorRcsEl) {
      const isStealth = (unit.rcs !== undefined && unit.rcs < 0.1);
      this.sensorRcsEl.textContent = `${unit.rcs !== undefined ? unit.rcs : 1.0} m² ${isStealth ? '★ STEALTH' : ''}`;
      this.sensorRcsEl.style.color = isStealth ? '#38bdf8' : '#e0f2fe';
    }
    if (this.sensorLockStateEl) {
      const tgtInfo = unit.lockedTargetId ? ` (#${unit.lockedTargetId})` : (unit.potentialTargetId ? ` (ACQ #${unit.potentialTargetId} ${Math.round((unit.lockProgress||0)*100)}%)` : '');
      this.sensorLockStateEl.textContent = `${(unit.lockState || 'NONE').toUpperCase()}${tgtInfo}`;
    }

    const tracks = unit.radarTracks || [];
    if (this.sensorTrackCountEl) {
      this.sensorTrackCountEl.textContent = `${tracks.length}`;
    }

    const rwr = unit.rwrContacts || [];
    if (this.sensorRwrCountEl) {
      this.sensorRwrCountEl.textContent = `${rwr.length}${unit.rwrLockWarning ? ' ⚠️ LOCKED' : (unit.rwrThreatWarning ? ' ⚠️ PAINTED' : '')}`;
      this.sensorRwrCountEl.style.color = unit.rwrLockWarning ? '#ff1744' : (unit.rwrThreatWarning ? '#ffb300' : '#e0f2fe');
    }

    if (this.sensorTracksListEl) {
      if (tracks.length === 0) {
        this.sensorTracksListEl.innerHTML = '<span style="color: #64748b;">No active radar contacts</span>';
      } else {
        this.sensorTracksListEl.innerHTML = tracks.slice(0, 5).map(t => `
          <div style="display:flex; justify-content:space-between; margin-bottom:2px; font-size:10px;">
            <span>[#${t.id}] ${t.type}${t.isStealth ? ' [STEALTH]' : ''}</span>
            <span>${t.distance}m BRG:${t.bearingDeg}°</span>
          </div>
        `).join('');
      }
    }
  }

  _updateTankHud(unit) {
    const hullDeg = ((unit.heading || 0) * 180) / Math.PI;
    this.hullSvg.style.transform = `rotate(${hullDeg}deg)`;
    const turretDeg = (((unit.turretYaw !== undefined ? unit.turretYaw : unit.heading) || 0) * 180) / Math.PI;
    this.turretLine.style.transform = `rotate(${turretDeg}deg)`;

    this.gearValEl.textContent = unit.currentGear || 'N';
    const kmh = getSpeedKmh(unit.speed, 'land', unit.baseClass || 'tank');
    this.speedValEl.textContent = `${kmh} km/h`;
    this.rpmValEl.textContent = `${unit.currentRpm || 800} RPM`;
    this.brakeBadgeEl.style.display = unit.isBraking ? 'inline-block' : 'none';

    // Subsystems condition display (Stage 5D & 5E)
    if (this.subsysEngEl && unit.subsystems) {
      const isFa = (i18n.lang === 'fa');
      const updateBadge = (el, label, val) => {
        if (!el) return;
        el.textContent = `${label} ${Math.round(val)}%`;
        if (val <= 0) {
          el.className = 'dc-subsys-tag dc-subsys-destroyed';
        } else if (val < 50) {
          el.className = 'dc-subsys-tag dc-subsys-damaged';
        } else {
          el.className = 'dc-subsys-tag dc-subsys-nominal';
        }
      };
      updateBadge(this.subsysEngEl, isFa ? 'موتور' : 'ENG', unit.subsystems.engine);
      updateBadge(this.subsysTurEl, isFa ? 'برجک' : 'TUR', unit.subsystems.turret);
      updateBadge(this.subsysTrkEl, isFa ? 'شنی' : 'TRK', unit.subsystems.tracks);
      updateBadge(this.subsysCrwEl, isFa ? 'خدمه' : 'CRW', unit.subsystems.crew);
    }

    this.ammoCountEl.textContent = `${unit.ammo !== undefined ? unit.ammo : 36} / ${unit.maxAmmo || 36}`;
    const cfg = unit.directControlConfig || {};
    const reloadTotal = cfg.reloadTime || unit.attackCooldown || 3.2;
    const cooldownRemaining = unit.attackCooldownTimer || 0;

    if (cooldownRemaining > 0) {
      const progress = Math.max(0, Math.min(1, 1 - (cooldownRemaining / reloadTotal)));
      this.reloadFillEl.style.width = `${Math.round(progress * 100)}%`;
      this.reloadFillEl.style.background = '#ffb300';
      this.reloadStatusEl.textContent = `RELOADING ${cooldownRemaining.toFixed(1)}s`;
      this.reloadStatusEl.style.color = '#ffb300';
    } else {
      this.reloadFillEl.style.width = '100%';
      this.reloadFillEl.style.background = '#00ffcc';
      this.reloadStatusEl.textContent = 'READY';
      this.reloadStatusEl.style.color = '#00ffcc';
    }
  }

  _updatePodHud(unit, podInfo, visibleUnitScreenPositions = [], gameState = null) {
    if (!this.podOverlayEl) return;

    if (podInfo && podInfo.isPodView) {
      this.podOverlayEl.style.display = 'block';

      // 1. Top Center: Zoom Readout (1.0X, 2.0X, 4.0X, 8.0X)
      const zoomText = podInfo.zoomLevel ? String(podInfo.zoomLevel) : '1.0X';
      const formattedZoom = zoomText.toUpperCase().includes('X') ? zoomText.toUpperCase() : `${zoomText}X`;
      if (this.podZoomCenterEl) {
        this.podZoomCenterEl.textContent = formattedZoom;
      } else if (this.podFovTagEl) {
        this.podFovTagEl.textContent = formattedZoom;
      }

      // 2. Left: Altitude (28K style) & Range Readout
      const altM = unit ? getAltitudeM(unit.position.y) : 0;
      const altK = Math.round(altM / 100);
      const altStr = `${altK < 10 ? '0' + altK : altK}K`;
      if (this.podAltValEl) {
        this.podAltValEl.textContent = altStr;
      }

      const gStatus = (unit && typeof unit.getGuidedBombStatus === 'function')
        ? unit.getGuidedBombStatus(gameState || this.lastGameState)
        : null;

      let rangeText = 'RNG: ----';
      if (gStatus && gStatus.distMeters) {
        rangeText = `RNG: ${gStatus.distMeters}m`;
      } else if (podInfo.slantRange > 0) {
        rangeText = `RNG: ${podInfo.slantRange}m`;
      }
      if (this.podRangeValEl) {
        this.podRangeValEl.textContent = rangeText;
      } else if (this.podRangeTagEl) {
        this.podRangeTagEl.textContent = rangeText;
      }

      // 3. Top Right: Heading Indicator
      const hdgDeg = unit ? Math.round(((unit.heading * 180 / Math.PI) % 360 + 360) % 360) : 0;
      if (this.podCompassTagEl) {
        this.podCompassTagEl.textContent = `HDG: ${String(hdgDeg).padStart(3, '0')}°`;
      }

      // 4. Bottom Center: Thermal Mode Letter (W / B / TV)
      const modeLetter = podInfo.thermalMode === 'black_hot' ? 'B' : (podInfo.thermalMode === 'white_hot' ? 'W' : 'TV');
      if (this.podModeLetterEl) {
        this.podModeLetterEl.textContent = modeLetter;
      }
      if (this.podModeTagEl && this.podModeTagEl !== this.podModeLetterEl) {
        this.podModeTagEl.textContent = `FLIR ${modeLetter}-HOT`;
      }

      // Status Badge
      if (this.podStatusBoxEl) {
        if (podInfo.gimbalLimit) {
          this.podStatusBoxEl.textContent = 'GIMBAL LIMIT';
          this.podStatusBoxEl.style.color = '#ef4444';
          this.podStatusBoxEl.style.borderColor = '#ef4444';
        } else if (gStatus) {
          this.podStatusBoxEl.textContent = gStatus.message;
          if (gStatus.status === 'VALID') {
            this.podStatusBoxEl.style.color = '#34d399';
            this.podStatusBoxEl.style.borderColor = '#34d399';
          } else if (gStatus.status === 'OUT_OF_RANGE') {
            this.podStatusBoxEl.style.color = '#ffb300';
            this.podStatusBoxEl.style.borderColor = '#ffb300';
          } else {
            this.podStatusBoxEl.style.color = '#ef4444';
            this.podStatusBoxEl.style.borderColor = '#ef4444';
          }
        } else if (podInfo.isLocked) {
          this.podStatusBoxEl.textContent = podInfo.lockedTargetId ? 'TRK POINT [LOCKED]' : 'TRK AREA [LOCKED]';
          this.podStatusBoxEl.style.color = '#34d399';
          this.podStatusBoxEl.style.borderColor = '#34d399';
        } else {
          this.podStatusBoxEl.textContent = 'STANDBY [CLICK TARGET]';
          this.podStatusBoxEl.style.color = '#cbd5e1';
          this.podStatusBoxEl.style.borderColor = 'rgba(255, 255, 255, 0.4)';
        }
      }

      if (this.podLaserStatusEl) {
        this.podLaserStatusEl.textContent = podInfo.isLocked ? 'LSR DESIG: ACTIVE' : 'LSR DESIG: ARMED';
        this.podLaserStatusEl.style.color = podInfo.isLocked ? '#34d399' : '#94a3b8';
      }

      if (this.podTelemetryTagEl && unit) {
        const isBomber = (unit.baseClass === 'bomber' || unit.type === 'bomber');
        const ias = getSpeedKmh(unit.speed, 'air', isBomber ? 'bomber' : 'fighter');
        const alt = getAltitudeM(unit.position.y);
        this.podTelemetryTagEl.textContent = `IAS: ${ias} km/h | ALT: ${alt}m`;
      }

      if (this.podGimbalTagEl) {
        this.podGimbalTagEl.textContent = `AZ: ${podInfo.gimbalYawDeg || 0}°  EL: ${podInfo.gimbalPitchDeg || 0}°`;
      }

      // 5. Ground Targets (Units, Vehicles, Ships, Structures) Silhouette & TGT LOCK Brackets
      if (this.podTargetsContainerEl) {
        let html = '';
        const targets = visibleUnitScreenPositions || [];
        const selectedTargets = (unit && unit.selectedGroundTargets) ? unit.selectedGroundTargets : [];
        const hoveredId = unit ? unit._hoveredPodTargetId : null;
        const lockedId = podInfo.lockedTargetId || (unit ? unit.designatedGroundTargetId : null);

        const winW = (typeof window !== 'undefined') ? window.innerWidth : 1280;
        const winH = (typeof window !== 'undefined') ? window.innerHeight : 720;

        for (const t of targets) {
          if (unit && t.id === unit.id) continue;
          if (unit && t.team === unit.team) continue;
          if (t.type === 'fighter' || t.type === 'bomber') continue;

          const sx = t.screenX;
          const sy = t.screenY;
          if (sx < -40 || sx > winW + 40 || sy < -40 || sy > winH + 40) continue;

          const isSelected = selectedTargets.includes(t.id) || (lockedId === t.id);
          const isHovered = (hoveredId === t.id);

          if (isSelected) {
            html += `
              <div style="position: absolute; left: ${sx}px; top: ${sy}px; transform: translate(-50%, -50%); width: 46px; height: 46px; pointer-events: none;">
                <div style="position: absolute; top: 0; left: 0; width: 12px; height: 12px; border-top: 2.5px solid #fbbf24; border-left: 2.5px solid #fbbf24; box-shadow: 0 0 8px rgba(251, 191, 36, 0.7);"></div>
                <div style="position: absolute; top: 0; right: 0; width: 12px; height: 12px; border-top: 2.5px solid #fbbf24; border-right: 2.5px solid #fbbf24; box-shadow: 0 0 8px rgba(251, 191, 36, 0.7);"></div>
                <div style="position: absolute; bottom: 0; left: 0; width: 12px; height: 12px; border-bottom: 2.5px solid #fbbf24; border-left: 2.5px solid #fbbf24; box-shadow: 0 0 8px rgba(251, 191, 36, 0.7);"></div>
                <div style="position: absolute; bottom: 0; right: 0; width: 12px; height: 12px; border-bottom: 2.5px solid #fbbf24; border-right: 2.5px solid #fbbf24; box-shadow: 0 0 8px rgba(251, 191, 36, 0.7);"></div>
                <div class="dc-pod-designated-marker" style="position: absolute; top: -20px; left: 50%; transform: translateX(-50%); font-family: 'Share Tech Mono', monospace, sans-serif; font-size: 10px; font-weight: 800; color: #021a14; background: #fbbf24; padding: 1px 6px; border-radius: 2px; white-space: nowrap; letter-spacing: 1px; box-shadow: 0 0 8px rgba(251, 191, 36, 0.8);">DESIGNATED</div>
                <div style="position: absolute; bottom: -18px; left: 50%; transform: translateX(-50%); font-family: monospace; font-size: 10px; font-weight: 700; color: #fbbf24; white-space: nowrap;">${t.distance || ''}m</div>
              </div>
            `;
          } else if (isHovered) {
            html += `
              <div style="position: absolute; left: ${sx}px; top: ${sy}px; transform: translate(-50%, -50%); width: 36px; height: 36px; border: 1.5px solid #ffffff; background: rgba(255,255,255,0.18); box-shadow: 0 0 8px rgba(255,255,255,0.6); pointer-events: none;">
                <div style="position: absolute; top: -16px; left: 50%; transform: translateX(-50%); font-family: monospace; font-size: 9px; font-weight: 700; color: #ffffff; background: rgba(0,0,0,0.65); padding: 1px 3px; white-space: nowrap;">TARGET</div>
              </div>
            `;
          } else {
            html += `
              <div style="position: absolute; left: ${sx}px; top: ${sy}px; transform: translate(-50%, -50%); width: 16px; height: 16px; border: 1px solid rgba(255,255,255,0.65); background: rgba(255,255,255,0.12); pointer-events: none;">
              </div>
            `;
          }
        }
        // Projected DESIGNATED ground coordinate marker (if designated ground coordinates exist)
        if (unit && unit.designatedGroundPos && !lockedId) {
          const cam = (typeof window !== 'undefined' && window.__ironHorizon?.renderer?.camera) ? window.__ironHorizon.renderer.camera : null;
          if (cam && typeof THREE !== 'undefined') {
            const v = new THREE.Vector3(unit.designatedGroundPos.x, unit.designatedGroundPos.y, unit.designatedGroundPos.z);
            v.project(cam);
            if (v.z >= -1 && v.z <= 1) {
              const gx = (v.x * 0.5 + 0.5) * winW;
              const gy = (-v.y * 0.5 + 0.5) * winH;
              const dM = Math.round(Math.hypot(unit.designatedGroundPos.x - unit.position.x, unit.designatedGroundPos.z - unit.position.z));
              html += `
                <div class="dc-pod-designated-marker" style="position: absolute; left: ${gx}px; top: ${gy}px; transform: translate(-50%, -50%); pointer-events: none;">
                  <div style="width: 22px; height: 22px; border: 2px solid #fbbf24; transform: rotate(45deg); box-shadow: 0 0 10px rgba(251, 191, 36, 0.8);"></div>
                  <div style="position: absolute; top: -22px; left: 50%; transform: translateX(-50%); font-family: 'Share Tech Mono', monospace, sans-serif; font-size: 10px; font-weight: 800; color: #021a14; background: #fbbf24; padding: 1px 6px; border-radius: 2px; white-space: nowrap; letter-spacing: 1px;">DESIGNATED</div>
                  <div style="position: absolute; bottom: -18px; left: 50%; transform: translateX(-50%); font-family: monospace; font-size: 10px; font-weight: 700; color: #fbbf24; white-space: nowrap;">${dM}m</div>
                </div>
              `;
            }
          }
        }
        this.podTargetsContainerEl.innerHTML = html;
      }

      // Update High-Visibility Custom Mouse Cursor Reticle Position
      if (this.podMouseCursorEl) {
        const mx = (typeof window !== 'undefined' && window.__ironHorizon?.directInput?.mouseClientX !== undefined)
          ? window.__ironHorizon.directInput.mouseClientX
          : (this._lastMouseScreenX !== undefined ? this._lastMouseScreenX : (winW * 0.5));
        const my = (typeof window !== 'undefined' && window.__ironHorizon?.directInput?.mouseClientY !== undefined)
          ? window.__ironHorizon.directInput.mouseClientY
          : (this._lastMouseScreenY !== undefined ? this._lastMouseScreenY : (winH * 0.5));
        this.podMouseCursorEl.style.left = `${mx}px`;
        this.podMouseCursorEl.style.top = `${my}px`;
      }
    } else {
      this.podOverlayEl.style.display = 'none';
      if (this.podTargetsContainerEl) {
        this.podTargetsContainerEl.innerHTML = '';
      }
    }
  }

  _updateAviationHud(unit, leadInfo, offScreenThreats, bombImpact = null) {
    const isBomber = (unit.baseClass === 'bomber' || unit.type === 'bomber');

    // 1. Throttle / WEP
    const thr = Math.round(unit.throttlePercent !== undefined ? unit.throttlePercent : 100);
    if (unit.isWepActive) {
      this.airThrEl.innerHTML = `<span class="dc-wep-badge">WEP ${thr}%</span>`;
    } else {
      this.airThrEl.textContent = `${thr}%`;
    }

    // 2. Airspeed (km/h) & Mach
    const spdKmh = getSpeedKmh(unit.speed, 'air', isBomber ? 'bomber' : 'fighter');
    const mach = getMachNumber(spdKmh);
    this.airSpdEl.textContent = `${spdKmh} km/h (M ${mach.toFixed(2)})`;

    // 3. Altitude (m)
    const altM = getAltitudeM(unit.position.y);
    this.airAltEl.textContent = `${altM} m`;

    // 4. Armament Telemetry: Bombers show ONLY bombs; Fighters show Cannon Ammo
    if (isBomber) {
      if (this.gunHeatSectionEl) this.gunHeatSectionEl.style.display = 'none';
      if (this.airAmmoRowEl) this.airAmmoRowEl.style.display = 'none';
      if (this.airBombsRowEl) this.airBombsRowEl.style.display = 'flex';

      let totalBombs = 0;
      if (unit.weapons && unit.weapons.length > 0) {
        unit.weapons.forEach(w => {
          if (w.category === 'free-fall bomb' || w.category === 'guided bomb' || w.type === 'bomb') {
            totalBombs += (w.currentAmmo || 0);
          }
        });
      } else {
        totalBombs = unit.ammo || 8;
      }
      if (this.airBombsEl) this.airBombsEl.textContent = `${totalBombs}`;

      // Bombers don't have dogfight nose cannon lead reticle
      if (this.leadMarkerEl) this.leadMarkerEl.style.display = 'none';
    } else {
      if (this.gunHeatSectionEl) this.gunHeatSectionEl.style.display = 'block';
      if (this.airAmmoRowEl) this.airAmmoRowEl.style.display = 'flex';
      if (this.airBombsRowEl) this.airBombsRowEl.style.display = 'none';
      this.airAmmoEl.textContent = `${unit.ammo !== undefined ? unit.ammo : 400}`;

      const heat = Math.min(1, Math.max(0, unit.gunHeat || 0));
      const heatPct = Math.round(heat * 100);
      this.gunHeatFillEl.style.width = `${heatPct}%`;

      if (unit.isGunJammed) {
        this.gunHeatFillEl.classList.add('dc-heat-jammed');
        this.gunHeatValEl.textContent = 'GUN JAMMED';
        this.gunHeatValEl.style.color = '#ff1744';
      } else {
        this.gunHeatFillEl.classList.remove('dc-heat-jammed');
        if (heat > 0.75) {
          this.gunHeatFillEl.style.background = '#ff3344';
          this.gunHeatValEl.textContent = 'OVERHEATING';
          this.gunHeatValEl.style.color = '#ff3344';
        } else if (heat > 0.4) {
          this.gunHeatFillEl.style.background = '#ffb300';
          this.gunHeatValEl.textContent = `${heatPct}%`;
          this.gunHeatValEl.style.color = '#ffb300';
        } else {
          this.gunHeatFillEl.style.background = '#00ffcc';
          this.gunHeatValEl.textContent = 'READY';
          this.gunHeatValEl.style.color = '#00ffcc';
        }
      }
    }

    // 4b. Countermeasure Flares
    if (this.airFlaresEl) {
      this.airFlaresEl.textContent = `${unit.flares !== undefined ? unit.flares : 16}`;
    }

    // 4c. Landing Gear State
    if (this.airGearEl) {
      if (unit.hasGearModel === false || unit.gearNodesCount === 0) {
        if (unit.noGearNoticeTimer > 0) {
          this.airGearEl.textContent = 'NO GEAR MODEL';
          this.airGearEl.style.color = '#f59e0b';
        } else {
          this.airGearEl.textContent = 'N/A';
          this.airGearEl.style.color = '#94a3b8';
        }
      } else {
        const gState = unit.gearState || 'UP';
        this.airGearEl.textContent = gState;
        if (gState === 'DOWN') {
          this.airGearEl.style.color = '#22c55e';
        } else if (gState === 'RETRACTING' || gState === 'EXTENDING') {
          this.airGearEl.style.color = '#f59e0b';
        } else {
          this.airGearEl.style.color = '#00ffcc';
        }
      }
    }

    // 4d. Gear Overspeed / No Gear Model Warning Banners
    if (this.gearOverspeedBannerEl) {
      this.gearOverspeedBannerEl.style.display = (unit.gearOverspeed && unit.hasGearModel !== false) ? 'block' : 'none';
    }
    if (this.noGearBannerEl) {
      this.noGearBannerEl.style.display = (unit.noGearNoticeTimer > 0) ? 'block' : 'none';
    }

    // 4e. Low Altitude / Terrain Warning Banner
    const terrainH = getTerrainHeight(unit.position.x, unit.position.z) || 0;
    const clearance = Math.max(0, unit.position.y - terrainH);
    const isLowAlt = (clearance < 25.0 && !unit.isTakeoffPhase && unit.gearState !== 'DOWN');
    if (this.terrainWarningEl) {
      this.terrainWarningEl.style.display = isLowAlt ? 'block' : 'none';
      if (isLowAlt) {
        this.terrainWarningEl.textContent = (i18n.lang === 'fa')
          ? '⚠️ اخطار: ارتفاع بسیار کم • صعود کنید'
          : '⚠️ LOW ALTITUDE - PULL UP';
      }
    }

    // 4f. Ship Grounded / Collision Warning Banner
    if (this.groundedBannerEl) {
      if (unit.groundedTimer > 0) {
        this.groundedBannerEl.style.display = 'block';
        if (i18n.lang === 'fa') {
          this.groundedBannerEl.textContent = unit.groundedMessage
            ? unit.groundedMessage.replace('GROUNDED! HULL IMPACT DAMAGE:', 'به گل نشستید! خسارت بدنه:')
            : '⚠️ به گل نشستید! دنده عقب [S] برای رهایی شناور';
        } else {
          this.groundedBannerEl.textContent = unit.groundedMessage || '⚠️ GROUNDED! REVERSE ENGINE [S] TO FREE SHIP';
        }
      } else {
        this.groundedBannerEl.style.display = 'none';
      }
    }

    // 6. Stall Warning Banner
    if (this.stallBannerEl) {
      this.stallBannerEl.style.display = unit.isStalled ? 'block' : 'none';
    }

    // 7. Artificial Horizon Attitude Widget
    if (this.horizonDiskEl) {
      const rollDeg = ((unit.roll || 0) * 180) / Math.PI;
      const pitchPx = (unit.pitch || 0) * 45;
      this.horizonDiskEl.style.transform = `rotate(${-rollDeg}deg) translateY(${pitchPx}px)`;
    }

    // 8. Lead Indicator Pip (Cannon)
    const activeWpn = (unit.getActiveWeapon && typeof unit.getActiveWeapon === 'function')
      ? unit.getActiveWeapon()
      : ((unit.weapons && unit.weapons.length > 0) ? unit.weapons[unit.selectedWeaponIndex || 0] : null);

    if (leadInfo && leadInfo.visible && (!activeWpn || activeWpn.type === 'bullet')) {
      this.leadMarkerEl.style.display = 'block';
      this.leadMarkerEl.style.left = `${leadInfo.x}px`;
      this.leadMarkerEl.style.top = `${leadInfo.y}px`;
      if (this.leadTextEl) {
        this.leadTextEl.textContent = `LEAD • ${formatDistance(leadInfo.distance)}`;
      }
    } else {
      this.leadMarkerEl.style.display = 'none';
    }

    // 8b. CCIP Bomb Pipper & Guided Bomb Glide Footprint
    const isBombWpn = activeWpn && (activeWpn.type === 'bomb' || activeWpn.category?.includes('bomb'));
    if (isBombWpn && bombImpact && bombImpact.visible) {
      if (this.ccipMarkerEl) {
        this.ccipMarkerEl.style.display = 'block';
        this.ccipMarkerEl.style.left = `${bombImpact.x}px`;
        this.ccipMarkerEl.style.top = `${bombImpact.y}px`;

        if (bombImpact.isClamped) {
          this.ccipMarkerEl.classList.add('dc-ccip-clamped');
          if (this.ccipArrowEl) {
            this.ccipArrowEl.style.display = 'block';
            this.ccipArrowEl.style.transform = `translate(-50%, -50%) rotate(${bombImpact.clampAngle}deg)`;
          }
        } else {
          this.ccipMarkerEl.classList.remove('dc-ccip-clamped');
          if (this.ccipArrowEl) {
            this.ccipArrowEl.style.display = 'none';
          }
        }
      }
      if (this.ccipTextEl) {
        if (bombImpact.isGuided) {
          this.ccipTextEl.textContent = `GLIDE BASKET • R:${formatDistance(bombImpact.footprintRadius || 0)} (${bombImpact.timeToImpact}s)`;
        } else if (bombImpact.isClamped) {
          this.ccipTextEl.textContent = `CCIP • ${formatDistance(bombImpact.distance)} [OFF-SCREEN]`;
        } else {
          this.ccipTextEl.textContent = `CCIP • ${formatDistance(bombImpact.distance)} (${bombImpact.timeToImpact}s)`;
        }
      }
    } else {
      if (this.ccipMarkerEl) {
        this.ccipMarkerEl.style.display = 'none';
      }
    }

    // 8c. Missile Seeker Cone & Radar Lock Ring / Ground Designation
    const hasLockCapability = (activeWpn && (
      activeWpn.guidance === 'heat' || 
      activeWpn.guidance === 'radar' || 
      activeWpn.guidance === 'laser' || 
      activeWpn.guidance === 'gps' || 
      activeWpn.guidance === 'flir-tv'
    )) || (unit.sensor && unit.sensor.canLock) || (unit.type === 'bomber');

    if (hasLockCapability) {
      if (this.seekerCircleEl) {
        this.seekerCircleEl.style.display = 'flex';
        const fov = (activeWpn && activeWpn.seekerFov) ? activeWpn.seekerFov : (unit.sensor?.scanCone ? Math.min(60, unit.sensor.scanCone * 0.4) : 35);
        const pxSize = Math.round(fov * 5.5);
        this.seekerCircleEl.style.width = `${pxSize}px`;
        this.seekerCircleEl.style.height = `${pxSize}px`;

        const isBomber = (unit.type === 'bomber');
        const lockKeyLabel = 'T'; // Rebindable key prompt

        let rangeLabel = '';
        const tgtId = unit.lockedTargetId || unit.potentialTargetId;
        if (tgtId && this.lastGameState && this.lastGameState.getUnitById) {
          const tgtUnit = this.lastGameState.getUnitById(tgtId);
          if (tgtUnit) {
            const dMeters = Math.round(Math.hypot(tgtUnit.position.x - unit.position.x, tgtUnit.position.y - unit.position.y, tgtUnit.position.z - unit.position.z) * 10);
            const tgtName = (tgtUnit.name || tgtUnit.displayName || tgtUnit.type || 'TARGET').toUpperCase();
            rangeLabel = ` • ${dMeters}m [${tgtName}]`;
          }
        }

        if (unit.lockState === 'locked') {
          this.seekerCircleEl.classList.add('dc-seeker-locked');
          if (this.seekerStatusEl) {
            const tgtInfo = unit.lockedTargetId ? ` #${unit.lockedTargetId}` : '';
            if (isBomber || unit.designatedGroundTargetId) {
              this.seekerStatusEl.textContent = `GROUND TGT${tgtInfo} DESIGNATED${rangeLabel}`;
              this.seekerStatusEl.style.color = '#ff1744';
            } else {
              this.seekerStatusEl.textContent = (activeWpn?.guidance === 'heat' ? `IR LOCKED${tgtInfo}${rangeLabel}` : `RADAR LOCKED${tgtInfo}${rangeLabel}`);
              this.seekerStatusEl.style.color = '#ff1744';
            }
          }
          soundManager.startLockTone();
          soundManager.stopSeekerGrowl();
        } else if (unit.lockState === 'locking') {
          this.seekerCircleEl.classList.remove('dc-seeker-locked');
          if (this.seekerStatusEl) {
            const pct = Math.round((unit.lockProgress || 0) * 100);
            this.seekerStatusEl.textContent = `ACQUIRING: ${pct}%${rangeLabel} [${lockKeyLabel}]`;
            this.seekerStatusEl.style.color = '#ffb300';
          }
          soundManager.startSeekerGrowl();
          soundManager.stopLockTone();
        } else if (unit.designatedGroundTargetId) {
          this.seekerCircleEl.classList.remove('dc-seeker-locked');
          if (this.seekerStatusEl) {
            this.seekerStatusEl.textContent = `GROUND TGT #${unit.designatedGroundTargetId} DESIGNATED [B: DROP]`;
            this.seekerStatusEl.style.color = '#00e6ff';
          }
          soundManager.stopSeekerGrowl();
          soundManager.stopLockTone();
        } else {
          this.seekerCircleEl.classList.remove('dc-seeker-locked');
          if (this.seekerStatusEl) {
            if (isBomber) {
              const count = unit.radarTracks ? unit.radarTracks.length : 0;
              this.seekerStatusEl.textContent = `GND RADAR: ${count} TGTS [${lockKeyLabel}: LOCK]`;
            } else {
              this.seekerStatusEl.textContent = (activeWpn?.guidance === 'heat' ? 'IR SEARCH' : `RADAR SEARCH [${lockKeyLabel}]`);
            }
            this.seekerStatusEl.style.color = '#ffb300';
          }
          soundManager.startSeekerGrowl();
          soundManager.stopLockTone();
        }
      }
    } else {
      if (this.seekerCircleEl) {
        this.seekerCircleEl.style.display = 'none';
      }
      soundManager.stopSeekerGrowl();
      soundManager.stopLockTone();
    }

    // 8d. Audio trigger for weapons fire and flare deployment
    if (unit.directCommand) {
      if (unit.directCommand.fire && !this._lastFireState) {
        if (activeWpn) {
          if (activeWpn.type === 'missile') soundManager.playMissileLaunch();
          else if (activeWpn.type === 'rocket') soundManager.playRocketFire();
          else if (activeWpn.type === 'bomb') soundManager.playBombDrop();
        }
      }
      if (unit.directCommand.deployFlares && !this._lastFlareState) {
        soundManager.playFlareLaunch();
      }
      this._lastFireState = unit.directCommand.fire;
      this._lastFlareState = unit.directCommand.deployFlares;
    }

    // 8e. Incoming SAM / Missile RWR Threat Warning & Radar Lock Alert
    const incoming = unit.incomingMissiles || [];
    const locks = unit.radarLocks || [];
    const isFa = (i18n.lang === 'fa');

    if (incoming.length > 0) {
      const closest = incoming[0];
      if (this.rwrBannerEl) {
        this.rwrBannerEl.style.display = 'block';
        this.rwrBannerEl.textContent = isFa
          ? `⚠️ هشدار موشک شلیک‌شده! • قفل راداری فعال • رسیدن ${closest.eta.toFixed(1)} ثانیه • [X] پرتاب فلر!`
          : `⚠️ INCOMING MISSILE • RADAR LOCK • ETA ${closest.eta.toFixed(1)}s • [X] FLARES!`;
      }
      if (this.rwrGaugeEl) {
        this.rwrGaugeEl.style.display = 'flex';
        this._renderRwrScope(unit, incoming, locks);
      }
      soundManager.startRwrTone();
    } else if (locks.length > 0) {
      const primaryLock = locks[0];
      if (this.rwrBannerEl) {
        this.rwrBannerEl.style.display = 'block';
        const samTag = primaryLock.isSam ? (isFa ? 'سامانه پدافندی SAM' : 'SAM BATTERY') : (isFa ? 'جنگنده دشمن' : 'HOSTILE FIGHTER');
        this.rwrBannerEl.textContent = isFa
          ? `⚠️ قفل راداری فعال [${samTag}] • فاصله ${primaryLock.distance} متر • مانور فرار!`
          : `⚠️ RADAR LOCK DETECTED [${samTag}] • DIST ${primaryLock.distance}m • EVADE!`;
      }
      if (this.rwrGaugeEl) {
        this.rwrGaugeEl.style.display = 'flex';
        this._renderRwrScope(unit, [], locks);
      }
      soundManager.startRwrTone();
    } else {
      if (this.rwrBannerEl) this.rwrBannerEl.style.display = 'none';
      if (this.rwrGaugeEl) this.rwrGaugeEl.style.display = 'none';
      soundManager.stopRwrTone();
    }

    // 9. Off-Screen Threat Arrows
    this._updateThreatArrows(offScreenThreats);
  }

  _renderRwrScope(unit, incoming = [], locks = []) {
    if (!this.rwrCanvasEl) return;
    const ctx = this.rwrCanvasEl.getContext('2d');
    if (!ctx) return;
    const w = this.rwrCanvasEl.width;
    const h = this.rwrCanvasEl.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const r = cx - 8;

    ctx.clearRect(0, 0, w, h);

    // Outer threat ring
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = (incoming.length > 0) ? 'rgba(255, 50, 70, 0.65)' : 'rgba(255, 179, 0, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Inner danger zone
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2);
    ctx.strokeStyle = (incoming.length > 0) ? 'rgba(255, 50, 70, 0.35)' : 'rgba(255, 179, 0, 0.25)';
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    // 12 Azimuth ticks (clock positions)
    ctx.strokeStyle = 'rgba(255, 100, 120, 0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const x1 = cx + Math.sin(a) * (r - 4);
      const y1 = cy - Math.cos(a) * (r - 4);
      const x2 = cx + Math.sin(a) * r;
      const y2 = cy - Math.cos(a) * r;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // 1. Radar Locks (tracking prior to missile launch)
    for (const lk of locks) {
      const angle = (lk.relBearingRad !== undefined) ? lk.relBearingRad : ((lk.bearingDeg || 0) * Math.PI) / 180;
      const distRatio = Math.max(0.25, Math.min(1.0, (lk.distance || 100) / 160));
      const tr = r * distRatio;
      const lx = cx + Math.sin(angle) * tr;
      const ly = cy - Math.cos(angle) * tr;

      // Dashed amber lock vector
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(lx, ly);
      ctx.strokeStyle = 'rgba(255, 179, 0, 0.6)';
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Lock square box & directional arrow
      ctx.strokeStyle = '#ffb300';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(lx - 5, ly - 5, 10, 10);

      // Threat arrow head pointing at aircraft center
      const arrLen = 8;
      const arrAngle = angle + Math.PI;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + Math.sin(arrAngle - 0.45) * arrLen, ly - Math.cos(arrAngle - 0.45) * arrLen);
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + Math.sin(arrAngle + 0.45) * arrLen, ly - Math.cos(arrAngle + 0.45) * arrLen);
      ctx.stroke();
    }

    // 2. Active Incoming Missile Threats
    for (const m of incoming) {
      const angle = m.relBearingRad || 0;
      const distRatio = Math.max(0.2, Math.min(1.0, m.distance / 160));
      const tr = r * distRatio;
      const mx = cx + Math.sin(angle) * tr;
      const my = cy - Math.cos(angle) * tr;

      // Solid red attack vector line
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(mx, my);
      ctx.strokeStyle = 'rgba(255, 23, 68, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([2, 2]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Threat diamond
      ctx.fillStyle = '#ff1744';
      ctx.beginPath();
      ctx.moveTo(mx, my - 7);
      ctx.lineTo(mx + 7, my);
      ctx.lineTo(mx, my + 7);
      ctx.lineTo(mx - 7, my);
      ctx.closePath();
      ctx.fill();

      // White outline
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    if (this.rwrTextEl) {
      if (incoming.length > 0) {
        this.rwrTextEl.textContent = `DIST: ${Math.round(incoming[0].distance)}m • ETA: ${incoming[0].eta.toFixed(1)}s`;
        this.rwrTextEl.style.color = '#ff1744';
      } else if (locks.length > 0) {
        this.rwrTextEl.textContent = `LOCK: ${locks[0].isSam ? 'SAM' : 'RDR'} • DIST: ${Math.round(locks[0].distance)}m`;
        this.rwrTextEl.style.color = '#ffb300';
      }
    }
  }

  _updateSamHud(unit, aimInfo, gameState) {
    if (!this.samCanvasEl) return;
    const ctx = this.samCanvasEl.getContext('2d');
    if (!ctx) return;

    const w = this.samCanvasEl.width;
    const h = this.samCanvasEl.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const maxR = cx - 12;

    ctx.clearRect(0, 0, w, h);

    // 1. Radar PPI Grid & Background Rings
    const detRange = unit.radarDetectionRange || 160;
    const blindRange = unit.minEngagementRange || 25;

    // Outer range border
    ctx.beginPath();
    ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 255, 170, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Mid range ring (50%)
    ctx.beginPath();
    ctx.arc(cx, cy, maxR * 0.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 255, 170, 0.25)';
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Red Blind Zone Inner Circle
    const blindR = Math.max(12, (blindRange / detRange) * maxR);
    ctx.beginPath();
    ctx.arc(cx, cy, blindR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 23, 68, 0.18)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 23, 68, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Crosshairs
    ctx.strokeStyle = 'rgba(0, 255, 170, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, cy - maxR);
    ctx.lineTo(cx, cy + maxR);
    ctx.moveTo(cx - maxR, cy);
    ctx.lineTo(cx + maxR, cy);
    ctx.stroke();

    // Cardinal Labels
    ctx.fillStyle = 'rgba(0, 255, 170, 0.75)';
    ctx.font = '9px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', cx, cy - maxR + 8);
    ctx.fillText('S', cx, cy + maxR - 8);
    ctx.fillText('W', cx - maxR + 8, cy);
    ctx.fillText('E', cx + maxR - 8, cy);

    // 2. Rotating Radar Sweep Line with phosphor fade trail
    const sweep = unit.radarSweepAngle || 0;
    const trailGrad = ctx.createRadialGradient(cx, cy, 5, cx, cy, maxR);
    trailGrad.addColorStop(0, 'rgba(0, 255, 170, 0.35)');
    trailGrad.addColorStop(1, 'rgba(0, 255, 170, 0.05)');

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, maxR, sweep - 0.45, sweep);
    ctx.closePath();
    ctx.fillStyle = trailGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(sweep) * maxR, cy + Math.sin(sweep) * maxR);
    ctx.strokeStyle = '#00ffaa';
    ctx.lineWidth = 1.8;
    ctx.shadowColor = '#00ffaa';
    ctx.shadowBlur = 6;
    ctx.stroke();
    ctx.restore();

    // 3. Aerial Contacts on Radar
    const units = (gameState && gameState.getUnits) ? gameState.getUnits() : [];
    const airContacts = units.filter(u => u.health > 0 && u.domain === 'air');

    for (const contact of airContacts) {
      const dx = contact.position.x - unit.position.x;
      const dy = contact.position.y - unit.position.y;
      const dz = contact.position.z - unit.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist <= detRange) {
        // Polar coordinates relative to SAM unit orientation
        const bearing = Math.atan2(dx, dz) - (unit.turretYaw !== undefined ? unit.turretYaw : unit.heading);
        const contactR = (dist / detRange) * maxR;
        const px = cx + Math.sin(bearing) * contactR;
        const py = cy - Math.cos(bearing) * contactR;

        const isHostile = (contact.team !== unit.team);
        const isTargeted = (contact.id === unit.targetEnemyId || contact.id === unit.radarTargetId);
        const inBlind = (dist < blindRange);

        if (isHostile) {
          // Hostile Diamond
          ctx.fillStyle = inBlind ? '#ffb300' : '#ff1744';
          ctx.beginPath();
          ctx.moveTo(px, py - 4);
          ctx.lineTo(px + 4, py);
          ctx.lineTo(px, py + 4);
          ctx.lineTo(px - 4, py);
          ctx.closePath();
          ctx.fill();

          if (isTargeted) {
            // Target acquisition / lock box
            ctx.strokeStyle = unit.lockState === 'locked' ? '#ff1744' : '#ffb300';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(px - 8, py - 8, 16, 16);

            // Strobe dashed line to center
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(px, py);
            ctx.strokeStyle = unit.lockState === 'locked' ? 'rgba(255, 23, 68, 0.65)' : 'rgba(255, 179, 0, 0.45)';
            ctx.setLineDash([3, 3]);
            ctx.stroke();
            ctx.setLineDash([]);
          }

          // Contact Altitude & Range Tag
          ctx.fillStyle = inBlind ? '#ffb300' : '#ffffff';
          ctx.font = '8px monospace';
          ctx.textAlign = 'left';
          ctx.fillText(`${Math.round(dist)}m`, px + 6, py - 2);
          ctx.fillText(`A:${Math.round(contact.position.y)}`, px + 6, py + 7);
        } else {
          // Friendly Cyan Dot
          ctx.fillStyle = '#00e5ff';
          ctx.beginPath();
          ctx.arc(px, py, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 4. Update Telemetry Panels
    const isLong = (unit.type === 'sam_long');
    if (this.samSysNameEl) {
      this.samSysNameEl.textContent = isLong ? 'S-400 TRIUMF TEL' : 'PATRIOT PAC-2 BATTERY';
    }
    if (this.samSysBadgeEl) {
      this.samSysBadgeEl.textContent = isLong ? 'LONG-RANGE VLS' : 'MED-RANGE TRAILER';
    }

    const state = unit.lockState || 'searching';
    if (this.samRadarStateEl) {
      if (state === 'locked') {
        this.samRadarStateEl.textContent = 'RADAR LOCKED • READY';
        this.samRadarStateEl.style.color = '#ff1744';
      } else if (state === 'locking') {
        this.samRadarStateEl.textContent = 'ACQUIRING TARGET...';
        this.samRadarStateEl.style.color = '#ffb300';
      } else if (state === 'blind_zone') {
        this.samRadarStateEl.textContent = 'TARGET IN BLIND ZONE';
        this.samRadarStateEl.style.color = '#ffb300';
      } else {
        this.samRadarStateEl.textContent = 'SEARCHING AIRSPACE';
        this.samRadarStateEl.style.color = '#00ffaa';
      }
    }

    if (this.samLockTimeEl) {
      const curLock = (unit.lockTimer || 0).toFixed(1);
      const reqLock = (unit.radarLockTime || 2.5).toFixed(1);
      this.samLockTimeEl.textContent = `${curLock}s / ${reqLock}s`;
      this.samLockTimeEl.style.color = state === 'locked' ? '#ff1744' : (state === 'locking' ? '#ffb300' : '#94a3b8');
    }

    if (this.samBlindZoneEl) {
      this.samBlindZoneEl.textContent = `< ${blindRange}m (${state === 'blind_zone' ? 'WARNING' : 'CLEAR'})`;
      this.samBlindZoneEl.style.color = state === 'blind_zone' ? '#ff1744' : '#94a3b8';
    }

    if (this.samElevValEl) {
      const maxElevDeg = isLong ? 90 : 49;
      const deg = Math.round((unit.launcherElevation || 0) * maxElevDeg);
      this.samElevValEl.textContent = `${deg}° (${deg >= (maxElevDeg - 2) ? 'ELEVATED' : 'TRAVEL'})`;
    }

    if (this.samFirePromptEl) {
      const curDict = translations[i18n.lang] || translations.en;
      const hudDict = curDict.hud || {};
      if (unit.noTargetWarningTimer > 0) {
        this.samFirePromptEl.className = 'dc-sam-fire-prompt dc-prompt-blind';
        this.samFirePromptEl.textContent = (i18n.lang === 'fa') ? '⚠️ هدفی انتخاب نشده است (NO TARGET)' : '⚠️ NO TARGET (RADAR LOCK OR TAB REQUIRED)';
        if (this.seekerStatusEl) {
          this.seekerStatusEl.textContent = 'NO TARGET';
          this.seekerStatusEl.style.color = '#ef4444';
        }
      } else if (state === 'locked') {
        this.samFirePromptEl.className = 'dc-sam-fire-prompt dc-prompt-locked';
        this.samFirePromptEl.textContent = hudDict.fireSam || '[LMB / SPACE] FIRE SAM MISSILE!';
      } else if (unit.designatedGroundPos || unit.designatedGroundTargetId) {
        this.samFirePromptEl.className = 'dc-sam-fire-prompt dc-prompt-locked';
        this.samFirePromptEl.textContent = (i18n.lang === 'fa') ? '🎯 شلیک به هدف سطحی [LMB / SPACE]' : '🎯 [LMB / SPACE] FIRE SURFACE STRIKE';
        if (this.seekerStatusEl) {
          this.seekerStatusEl.textContent = 'SURFACE TARGET DESIGNATED [SPACE / LMB]';
          this.seekerStatusEl.style.color = '#00ffcc';
        }
      } else if (state === 'locking') {
        this.samFirePromptEl.className = 'dc-sam-fire-prompt dc-prompt-searching';
        this.samFirePromptEl.textContent = hudDict.radarLocking || 'RADAR LOCKING TARGET...';
      } else if (state === 'blind_zone') {
        this.samFirePromptEl.className = 'dc-sam-fire-prompt dc-prompt-blind';
        this.samFirePromptEl.textContent = `${hudDict.targetInBlindZone || 'TARGET IN BLIND ZONE'} (< ${blindRange}m)`;
      } else {
        this.samFirePromptEl.className = 'dc-sam-fire-prompt dc-prompt-searching';
        this.samFirePromptEl.textContent = `${hudDict.searchingAirspace || 'SEARCHING AIRSPACE'}...`;
      }
    }

    // Canister Tube status cards
    const activeW = unit.getActiveWeapon ? unit.getActiveWeapon() : null;
    const ammo = activeW ? activeW.currentAmmo : unit.ammo;

    for (let i = 1; i <= 4; i++) {
      const card = this.wrapper.querySelector(`#tube-${i}`);
      if (card) {
        if (ammo >= i) {
          card.className = 'dc-sam-tube-card dc-tube-ready';
          card.innerHTML = `TUBE ${i}<span>READY</span>`;
        } else if (activeW && activeW.reloadTimer > 0 && i === ammo + 1) {
          card.className = 'dc-sam-tube-card dc-tube-ready';
          card.innerHTML = `TUBE ${i}<span>${activeW.reloadTimer.toFixed(1)}s</span>`;
        } else {
          card.className = 'dc-sam-tube-card dc-tube-fired';
          card.innerHTML = `TUBE ${i}<span>EMPTY</span>`;
        }
      }
    }

    // Audio triggers
    if (unit.directCommand) {
      if (unit.directCommand.fire && !this._lastSamFireState) {
        soundManager.playSamLaunch();
      }
      this._lastSamFireState = unit.directCommand.fire;
    }

    if (state === 'locked' && this._lastSamLockState !== 'locked') {
      soundManager.playRadarLockPing();
    }
    this._lastSamLockState = state;
  }

  _updateThreatArrows(threats = []) {
    if (!this.threatsContainer) return;
    const activeIds = new Set();

    for (const t of threats) {
      activeIds.add(t.id);
      let el = this.threatArrowPool.get(t.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'dc-threat-arrow';
        el.innerHTML = `
          <div class="dc-threat-chevron"></div>
          <div class="dc-threat-label"></div>
        `;
        this.threatsContainer.appendChild(el);
        this.threatArrowPool.set(t.id, el);
      }

      el.style.left = `${t.screenX}px`;
      el.style.top = `${t.screenY}px`;

      const chevron = el.querySelector('.dc-threat-chevron');
      if (chevron) {
        const deg = (t.angle * 180) / Math.PI;
        chevron.style.transform = `rotate(${deg}deg)`;
      }

      const label = el.querySelector('.dc-threat-label');
      if (label) {
        label.textContent = `${t.name.toUpperCase()} (${t.distance}m)`;
      }
    }

    for (const [id, el] of this.threatArrowPool.entries()) {
      if (!activeIds.has(id)) {
        if (el.parentNode) el.parentNode.removeChild(el);
        this.threatArrowPool.delete(id);
      }
    }
  }

  _updateCompassStrip(unit) {
    if (!this.compassContainer || !this.compassTextEl) return;
    this.compassContainer.style.display = 'flex';
    const headingDeg = Math.round((((unit.heading || 0) * 180) / Math.PI + 360) % 360);
    const step = 5;
    const center = Math.round(headingDeg / step) * step;

    function formatBearing(deg) {
      const d = (deg + 360) % 360;
      if (d === 0 || d === 360) return 'N';
      if (d === 45) return 'NE';
      if (d === 90) return 'E';
      if (d === 135) return 'SE';
      if (d === 180) return 'S';
      if (d === 225) return 'SW';
      if (d === 270) return 'W';
      if (d === 315) return 'NW';
      return `${d}°`;
    }

    const b1 = formatBearing(center - 15);
    const b2 = formatBearing(center - 10);
    const b3 = formatBearing(center - 5);
    const b4 = formatBearing(center);
    const b5 = formatBearing(center + 5);
    const b6 = formatBearing(center + 10);
    const b7 = formatBearing(center + 15);
    this.compassTextEl.textContent = `${b1}   ${b2}   ${b3}   [ ${b4} ]   ${b5}   ${b6}   ${b7}`;
  }

  _updateNavalHud(unit, gameState = null, offScreenThreats = []) {
    // A. Naval Navigation & Telegraph
    const steps = ['REV', 'STOP', 'SLOW', 'HALF', 'FULL'];
    const activeStep = unit.currentTelegraph || 'STOP';
    steps.forEach(s => {
      const el = this.wrapper.querySelector(`#step-${s}`);
      if (el) {
        if (s === activeStep) el.classList.add('dc-step-active');
        else el.classList.remove('dc-step-active');
      }
    });

    const kmh = getSpeedKmh(unit.speed, 'sea', unit.baseClass || 'ship');
    const knots = getKnots(kmh);
    this.navalSpeedValEl.textContent = `${activeStep} • ${knots.toFixed(1)} kt (${kmh} km/h)`;

    // Rudder needle position
    const maxRudder = (unit.directControlConfig && unit.directControlConfig.maxRudderAngle) || 0.60;
    const rudderRatio = Math.max(-1, Math.min(1, (unit.rudderAngle || 0) / maxRudder));
    const needlePct = 50 + rudderRatio * 46;
    this.rudderNeedleEl.style.left = `${needlePct}%`;

    // Turret lines & Blocked Arcs
    if (unit.shipTurrets && unit.shipTurrets.length >= 2) {
      const tFwd = unit.shipTurrets[0];
      const tAft = unit.shipTurrets[1];

      const degFwd = (((tFwd.yaw - unit.heading) * 180) / Math.PI);
      const degAft = (((tAft.yaw - unit.heading) * 180) / Math.PI);

      this.turretLineFwd.style.transform = `rotate(${degFwd}deg)`;
      this.turretLineAft.style.transform = `rotate(${degAft}deg)`;

      if (tFwd.isBlocked) {
        this.turretLineFwd.classList.add('dc-turret-blocked');
        this.dotTurretFwd.classList.add('dc-dot-blocked');
      } else {
        this.turretLineFwd.classList.remove('dc-turret-blocked');
        this.dotTurretFwd.classList.remove('dc-dot-blocked');
      }

      if (tAft.isBlocked) {
        this.turretLineAft.classList.add('dc-turret-blocked');
        this.dotTurretAft.classList.add('dc-dot-blocked');
      } else {
        this.turretLineAft.classList.remove('dc-turret-blocked');
        this.dotTurretAft.classList.remove('dc-dot-blocked');
      }
    }

    // C. Ammo & Hotbar
    this.navalAmmoCountEl.textContent = `${unit.ammo !== undefined ? unit.ammo : 120} / ${unit.maxAmmo || 120}`;
    const selIdx = unit.selectedShellIndex || 1;
    [1, 2, 3].forEach(idx => {
      const card = this.wrapper.querySelector(`#card-shell-${idx}`);
      if (card) {
        if (idx === selIdx) card.classList.add('dc-shell-active');
        else card.classList.remove('dc-shell-active');
      }
    });

    // D. Damage Panel & Compartment Status
    if (unit.compartments) {
      let destroyedCount = 0;
      let damagedCount = 0;

      for (const comp of unit.compartments) {
        const badge = this.wrapper.querySelector(`#badge-${comp.id}`);
        const xrayPart = this.wrapper.querySelector(`#dc-xray-${comp.id}`);
        const pct = Math.round((comp.currentHp / comp.maxHp) * 100);

        if (badge) {
          const curDict = translations[i18n.lang] || translations.en;
          const compDict = curDict.compartments || {};
          const cName = compDict[comp.id] || comp.name.toUpperCase();
          badge.textContent = `${cName}: ${pct}%`;
          badge.className = 'dc-comp-badge';
          if (comp.currentHp <= 0) {
            badge.classList.add('dc-comp-destroyed');
            destroyedCount++;
          } else if (comp.currentHp < comp.maxHp * 0.5) {
            badge.classList.add('dc-comp-damaged');
            damagedCount++;
          } else {
            badge.classList.add('dc-comp-nominal');
          }
        }

        if (xrayPart) {
          if (comp.currentHp <= 0) {
            xrayPart.setAttribute('fill', 'rgba(255, 23, 68, 0.75)');
            xrayPart.setAttribute('stroke', '#ff1744');
          } else if (comp.currentHp < comp.maxHp * 0.5) {
            xrayPart.setAttribute('fill', 'rgba(255, 179, 0, 0.65)');
            xrayPart.setAttribute('stroke', '#ffb300');
          } else {
            xrayPart.setAttribute('fill', 'rgba(0, 255, 204, 0.3)');
            xrayPart.setAttribute('stroke', '#00ffcc');
          }
        }
      }

      if (destroyedCount > 0) {
        this.navStatusTextEl.textContent = 'CRITICAL DAMAGE';
        this.navStatusTextEl.style.color = '#ff1744';
      } else if (damagedCount > 0) {
        this.navStatusTextEl.textContent = 'DAMAGED';
        this.navStatusTextEl.style.color = '#ffb300';
      } else {
        this.navStatusTextEl.textContent = 'NOMINAL';
        this.navStatusTextEl.style.color = '#00ffcc';
      }
    }

    // E. Naval SAM Radar Lock & Target Acquisition
    const lockInfo = unit.lockState;
    const isLocked = (lockInfo === 'locked');
    const isLocking = (lockInfo === 'locking');
    const samWpn = (unit.weapons && unit.weapons.find(w => w.id === 'sm_2' || w.id === 'ship_sam' || w.category === 'SAM' || w.category?.includes('SAM') || w.category === 'surface-to-air missile')) || null;

    if (isLocked && unit.lockedTargetId) {
      const lockedTarget = (gameState && gameState.getUnitById) ? gameState.getUnitById(unit.lockedTargetId) : null;
      const dist = lockedTarget ? Math.round(Math.hypot(lockedTarget.position.x - unit.position.x, lockedTarget.position.y - unit.position.y, lockedTarget.position.z - unit.position.z)) : 0;
      const targetName = (lockedTarget?.name || 'AIRCRAFT').toUpperCase();

      if (this.seekerCircleEl) {
        this.seekerCircleEl.style.display = 'block';
        this.seekerCircleEl.classList.add('dc-seeker-locked');
      }
      if (this.seekerStatusEl) {
        this.seekerStatusEl.textContent = `SAM RADAR LOCKED • ${dist}m [${targetName}]`;
        this.seekerStatusEl.style.color = '#ff1744';
      }
      soundManager.startLockTone();
      soundManager.stopSeekerGrowl();
    } else if (isLocking && unit.potentialTargetId) {
      const lockedTarget = (gameState && gameState.getUnitById) ? gameState.getUnitById(unit.potentialTargetId) : null;
      const dist = lockedTarget ? Math.round(Math.hypot(lockedTarget.position.x - unit.position.x, lockedTarget.position.y - unit.position.y, lockedTarget.position.z - unit.position.z)) : 0;
      const pct = Math.round((unit.lockProgress || 0) * 100);

      if (this.seekerCircleEl) {
        this.seekerCircleEl.style.display = 'block';
        this.seekerCircleEl.classList.remove('dc-seeker-locked');
      }
      if (this.seekerStatusEl) {
        this.seekerStatusEl.textContent = `SAM ACQUIRING: ${pct}% • ${dist}m [KEY T: LOCK]`;
        this.seekerStatusEl.style.color = '#ffb300';
      }
      soundManager.startSeekerGrowl();
      soundManager.stopLockTone();
    } else {
      soundManager.stopSeekerGrowl();
      soundManager.stopLockTone();
      const tracks = unit.radarTracks || [];
      const airTracks = tracks.filter(t => t.domain === 'air');
      if (airTracks.length > 0 && samWpn) {
        if (this.seekerCircleEl) {
          this.seekerCircleEl.style.display = 'block';
          this.seekerCircleEl.classList.remove('dc-seeker-locked');
        }
        if (this.seekerStatusEl) {
          this.seekerStatusEl.textContent = `SAM RADAR: ${airTracks.length} AIR CONTACTS [KEY T: LOCK]`;
          this.seekerStatusEl.style.color = '#38bdf8';
        }
      } else {
        if (this.seekerCircleEl) {
          this.seekerCircleEl.style.display = 'none';
        }
      }
    }

    // F. Naval RWR (Radar Warning Receiver)
    const incoming = unit.incomingMissiles || [];
    const locks = unit.radarLocks || [];
    const rwrContacts = unit.rwrContacts || [];
    const isFa = (i18n.lang === 'fa');

    if (incoming.length > 0) {
      const closest = incoming[0];
      if (this.rwrBannerEl) {
        this.rwrBannerEl.style.display = 'block';
        this.rwrBannerEl.textContent = isFa
          ? `⚠️ هشدار موشک شلیک‌شده! • قفل راداری فعال • رسیدن ${closest.eta.toFixed(1)} ثانیه • [X] پرتاب چاف/فلر!`
          : `⚠️ INCOMING MISSILE • RADAR LOCK • ETA ${closest.eta.toFixed(1)}s • [X] CHAFF/DECOYS!`;
      }
      if (this.rwrGaugeEl) {
        this.rwrGaugeEl.style.display = 'flex';
        this._renderRwrScope(unit, incoming, locks);
      }
      soundManager.startRwrTone();
    } else if (locks.length > 0 || unit.rwrLockWarning || (rwrContacts.length > 0 && rwrContacts.some(c => c.isLocking))) {
      const primaryLock = locks.length > 0 ? locks[0] : (rwrContacts.find(c => c.isLocking) || rwrContacts[0]);
      if (this.rwrBannerEl) {
        this.rwrBannerEl.style.display = 'block';
        const hostTag = primaryLock?.isSam ? (isFa ? 'سامانه پدافندی SAM' : 'SAM BATTERY') : (isFa ? 'جنگنده/بمب‌افکن دشمن' : 'HOSTILE AIRCRAFT');
        const lockDist = primaryLock?.distance || 0;
        this.rwrBannerEl.textContent = isFa
          ? `⚠️ قفل راداری دشمن [${hostTag}] • فاصله ${lockDist} متر • آماده‌سازی پدافند!`
          : `⚠️ RADAR LOCK DETECTED [${hostTag}] • DIST ${lockDist}m • EVADE / COUNTERMEASURES!`;
      }
      if (this.rwrGaugeEl) {
        this.rwrGaugeEl.style.display = 'flex';
        this._renderRwrScope(unit, [], locks.length > 0 ? locks : rwrContacts);
      }
      soundManager.startRwrTone();
    } else {
      if (this.rwrBannerEl) this.rwrBannerEl.style.display = 'none';
      if (this.rwrGaugeEl) this.rwrGaugeEl.style.display = 'none';
      soundManager.stopRwrTone();
    }
  }

  _updateFloatingTags(playerUnit, visibleUnits) {
    const activeIds = new Set();

    for (const u of visibleUnits) {
      if (u.id === playerUnit.id) continue;
      activeIds.add(u.id);

      let el = this.unitTagPool.get(u.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'dc-unit-tag';
        const isEnemy = u.team === 'enemy';
        const uName = (u.name || u.type || 'UNIT').toUpperCase();
        el.innerHTML = `
          <div class="dc-tag-label ${isEnemy ? 'dc-tag-enemy' : 'dc-tag-friendly'}">
            ${isEnemy ? '🔴 ' : '🔵 '}${uName} (${u.distance}m)
          </div>
          <div class="dc-tag-hp-bar">
            <div class="dc-tag-hp-fill ${isEnemy ? 'dc-hp-enemy' : 'dc-hp-friendly'}" style="width: ${u.hpPct}%;"></div>
          </div>
        `;
        this.floatingTagsContainer.appendChild(el);
        this.unitTagPool.set(u.id, el);
      }

      const isEnemy = u.team === 'enemy';
      el.style.left = `${u.screenX}px`;
      el.style.top = `${u.screenY}px`;
      const label = el.querySelector('.dc-tag-label');
      if (label) {
        const uName = (u.name || u.type || 'UNIT').toUpperCase();
        label.textContent = `${isEnemy ? '🔴 ' : '🔵 '}${uName} (${u.distance}m)`;
      }
      const hpFill = el.querySelector('.dc-tag-hp-fill');
      if (hpFill) {
        hpFill.style.width = `${u.hpPct}%`;
      }
    }

    for (const [id, el] of this.unitTagPool.entries()) {
      if (!activeIds.has(id)) {
        if (el.parentNode) el.parentNode.removeChild(el);
        this.unitTagPool.delete(id);
      }
    }
  }

  _updateWeaponHotbar(unit) {
    if (!this.weaponHotbar) return;
    const weapons = unit.getWeapons ? unit.getWeapons() : (unit.weapons || []);
    if (!weapons || weapons.length === 0) {
      this.weaponHotbar.style.display = 'none';
      return;
    }
    this.weaponHotbar.style.display = 'flex';

    // Synchronize card count
    let cardIterA = 0;
    while (this.weaponCardPool.length < weapons.length && cardIterA++ < 20) {
      const idx = this.weaponCardPool.length;
      const card = document.createElement('div');
      card.className = 'dc-weapon-card';
      card.addEventListener('click', () => {
        if (unit.selectWeapon) unit.selectWeapon(idx);
      });
      this.weaponHotbar.appendChild(card);
      this.weaponCardPool.push(card);
    }
    let cardIterB = 0;
    while (this.weaponCardPool.length > weapons.length && cardIterB++ < 20) {
      const card = this.weaponCardPool.pop();
      if (card.parentNode) card.parentNode.removeChild(card);
    }

    const selIndex = unit.selectedWeaponIndex || 0;

    weapons.forEach((w, idx) => {
      const card = this.weaponCardPool[idx];
      const isActive = (idx === selIndex);
      if (isActive) {
        card.classList.add('dc-weapon-active');
      } else {
        card.classList.remove('dc-weapon-active');
      }

      // Guidance badge class
      let badgeClass = 'dc-badge-none';
      let badgeLabel = w.category ? w.category.toUpperCase() : (w.type ? w.type.toUpperCase() : 'WPN');
      if (w.guidance === 'heat' || w.guidance === 'IR') {
        badgeClass = 'dc-badge-heat';
        badgeLabel = 'IR';
      } else if (w.guidance === 'radar' || w.guidance === 'semi-active') {
        badgeClass = 'dc-badge-radar';
        badgeLabel = 'RADAR';
      } else if (w.guidance === 'laser') {
        badgeClass = 'dc-badge-radar';
        badgeLabel = 'LASER';
      } else if (w.guidance === 'GPS') {
        badgeClass = 'dc-badge-radar';
        badgeLabel = 'GPS';
      } else if (w.guidance === 'inertial+terminal') {
        badgeClass = 'dc-badge-radar';
        badgeLabel = 'INS';
      }

      // Status text & bar fill
      let statusText = 'READY';
      let statusClass = 'dc-status-ready';
      let fillPct = 100;

      if (w.state === 'RELOADING' || w.reloadTimer > 0) {
        statusText = w.reloadTimer > 0 ? `${w.reloadTimer.toFixed(1)}s` : 'RELOAD';
        statusClass = 'dc-status-reload';
        const total = w.reloadTime || 1;
        fillPct = Math.max(0, Math.min(100, Math.round(((total - w.reloadTimer) / total) * 100)));
      } else if (w.state === 'RESUPPLY') {
        statusText = 'RESUPPLY';
        statusClass = 'dc-status-reload';
        fillPct = 50;
      } else if (w.state === 'FIRING') {
        statusText = 'CYCLING';
        statusClass = 'dc-status-ready';
      } else if (w.hasLock) {
        statusText = 'LOCKED';
        statusClass = 'dc-status-locked';
      } else if (w.isLocking) {
        statusText = 'LOCKING';
        statusClass = 'dc-status-locking';
      } else if (w.currentAmmo === 0 || w.state === 'EMPTY') {
        statusText = 'EMPTY';
        statusClass = 'dc-status-empty';
        fillPct = 0;
      }

      const curDict = translations[i18n.lang] || translations.en;
      const wpnDict = curDict.weapons || {};
      const hudDict = curDict.hud || {};
      const localizedName = wpnDict[w.id] || w.displayName || w.name;

      let displayStatus = statusText;
      if (statusText === 'READY') displayStatus = hudDict.ready || 'READY';
      else if (statusText === 'EMPTY') displayStatus = hudDict.empty || 'EMPTY';
      else if (statusText === 'RESUPPLY') displayStatus = (i18n.lang === 'fa' ? 'تجهیز مجدد' : 'RESUPPLY');

      const ammoText = w.currentAmmo === -1 ? 'INF' : (w.reserveAmmo !== undefined && w.reserveAmmo !== 0 ? `${w.currentAmmo} / ${w.reserveAmmo === -1 ? '∞' : w.reserveAmmo}` : `${w.currentAmmo}`);

      card.innerHTML = `
        <div class="dc-weapon-header">
          <span class="dc-wpn-key">${idx + 1}</span>
          <span class="dc-wpn-type-badge ${badgeClass}">${badgeLabel}</span>
        </div>
        <div class="dc-wpn-name" title="${localizedName}">${localizedName}</div>
        <div class="dc-wpn-footer">
          <span class="dc-wpn-ammo">${ammoText}</span>
          <span class="dc-wpn-status ${statusClass}">${displayStatus}</span>
        </div>
        <div class="dc-wpn-bar-wrap">
          <div class="dc-wpn-bar-fill" style="width: ${fillPct}%; background: ${w.reloadTimer > 0 ? '#ffb300' : (w.hasLock ? '#ff1744' : '#00ffcc')}"></div>
        </div>
      `;
    });
  }

  destroy() {
    if (this.wrapper && this.wrapper.parentNode) {
      this.wrapper.parentNode.removeChild(this.wrapper);
    }
  }
}
