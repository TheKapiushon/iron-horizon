import { Minimap } from './minimap.js';
import { i18n } from './i18n.js';
import { soundManager } from './audio.js';

/**
 * UI / HUD management for Iron Horizon - Stage 5
 * Includes: Selected unit health, Interactive My Units roster, Minimap radar, Seed and AI Personality.
 */
export class UIOverlay {
  constructor(container) {
    this.container = container;
    this.frameCount = 0;
    this.lastTime = performance.now();
    this.currentFps = 60;
    this.currentFrameTime = 16.6;
    this.visible = false;

    this._createHudElements();

    i18n.onChange(() => {
      this.refreshTexts();
    });
  }

  _createHudElements() {
    this.hudWrapper = document.createElement('div');
    this.hudWrapper.id = 'hud-wrapper';
    this.hudWrapper.className = 'hud-root-layer hidden';

    // 1. Top Bar: FPS & Watermark
    this.fpsElement = document.createElement('div');
    this.fpsElement.id = 'fps-counter';
    this.fpsElement.className = 'hud-corner-element top-right-corner';
    this.fpsElement.innerHTML = `
      <div class="fps-badge">
        <span class="fps-label" data-i18n="fpsLabel">FPS:</span>
        <span class="fps-value" id="fps-val">--</span>
        <span class="fps-ms" id="fps-ms">(-- ms)</span>
      </div>
      <div class="game-watermark" data-i18n="gameTitle">IRON HORIZON</div>
    `;
    this.hudWrapper.appendChild(this.fpsElement);
    this.valSpan = this.fpsElement.querySelector('#fps-val');
    this.msSpan = this.fpsElement.querySelector('#fps-ms');

    // 1b. Network Match Status Badge
    this.netBadge = document.createElement('div');
    this.netBadge.id = 'net-match-badge';
    this.netBadge.className = 'in-game-net-badge hidden';
    this.netBadge.innerHTML = `
      <span class="pulse-dot"></span>
      <span id="net-match-text">ONLINE 20Hz • ROOM: -----</span>
    `;
    this.hudWrapper.appendChild(this.netBadge);
    this.netBadgeText = this.netBadge.querySelector('#net-match-text');

    // 1c. Out of Bounds Combat Zone Warning Banner (Stage 7C)
    this.oobBanner = document.createElement('div');
    this.oobBanner.id = 'oob-warning-banner';
    this.oobBanner.className = 'oob-warning-banner hidden';
    this.oobBanner.innerHTML = `
      <div class="oob-content">
        <span class="oob-icon">⚠️</span>
        <div class="oob-text-group">
          <span class="oob-title" data-i18n="oobWarning">WARNING: COMBAT ZONE BOUNDARY</span>
          <span class="oob-sub" data-i18n="oobReturn">RETURN TO COMBAT ZONE</span>
        </div>
        <span class="oob-timer" id="oob-timer-val">10.0s</span>
      </div>
    `;
    this.hudWrapper.appendChild(this.oobBanner);
    this.oobTimerEl = this.oobBanner.querySelector('#oob-timer-val');

    // 2. AI & Match Info Panel (Top Left)
    this.aiPanel = document.createElement('div');
    this.aiPanel.id = 'ai-match-panel';
    this.aiPanel.className = 'hud-corner-element top-left-corner';
    this.aiPanel.innerHTML = `
      <div class="match-header">
        <span class="match-badge">TACTICAL MATCH</span>
        <span class="seed-badge" id="ai-seed">SEED: #------</span>
      </div>
      <div class="ai-info-row">
        <span class="ai-label" data-i18n="aiPlan">PLAN:</span>
        <span class="ai-name" id="ai-plan" style="color: var(--accent-cyan, #38bdf8);">Blitz Rush</span>
      </div>
      <div class="ai-info-row" style="margin-top: 2px;">
        <span class="ai-label" data-i18n="aiPersonality">AI:</span>
        <span class="ai-name" id="ai-name">Aggressive</span>
      </div>
      <div class="ai-sub-row">
        <span class="ai-tag" id="ai-tag">Blitzkrieg Assault</span>
        <span class="ai-status" id="ai-status">Status: Active</span>
      </div>
      <div class="ai-action-row" style="margin-top: 6px; display: flex; justify-content: flex-end;">
        <button id="ai-debug-btn" class="ai-debug-toggle-btn" data-i18n="aiDebugToggle">AI Debug [U]</button>
      </div>
    `;
    this.hudWrapper.appendChild(this.aiPanel);

    this.aiSeed = this.aiPanel.querySelector('#ai-seed');
    this.aiPlan = this.aiPanel.querySelector('#ai-plan');
    this.aiName = this.aiPanel.querySelector('#ai-name');
    this.aiTag = this.aiPanel.querySelector('#ai-tag');
    this.aiStatus = this.aiPanel.querySelector('#ai-status');
    this.aiDebugBtn = this.aiPanel.querySelector('#ai-debug-btn');

    // 2b. AI Tactical Utility Debug Overlay (Toggle with U key)
    this.debugOverlay = document.createElement('div');
    this.debugOverlay.id = 'ai-debug-overlay';
    this.debugOverlay.className = 'ai-debug-modal hidden';
    this.debugOverlay.innerHTML = `
      <div class="debug-overlay-header">
        <div class="debug-title-group">
          <span class="pulse-indicator"></span>
          <span class="debug-title" data-i18n="aiDebugTitle">AI TACTICAL UTILITY TELEMETRY</span>
        </div>
        <button id="ai-debug-close" class="debug-close-btn">&times;</button>
      </div>
      <div class="debug-meta-bar" id="debug-meta-bar"></div>
      <div class="debug-units-grid" id="debug-units-grid"></div>
    `;
    this.hudWrapper.appendChild(this.debugOverlay);
    this.debugMetaBar = this.debugOverlay.querySelector('#debug-meta-bar');
    this.debugUnitsGrid = this.debugOverlay.querySelector('#debug-units-grid');
    this.debugCloseBtn = this.debugOverlay.querySelector('#ai-debug-close');
    this.debugOverlayVisible = false;

    // 3. Minimap Component (Read-only tactical radar)
    this.minimap = new Minimap(this.hudWrapper);

    this.container.appendChild(this.hudWrapper);

    this._bindInteractions();
    this.refreshTexts();
  }

  _bindInteractions() {
    if (this.aiDebugBtn) {
      this.aiDebugBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        soundManager.playClick();
        this.toggleDebugOverlay();
      });
    }

    if (this.debugCloseBtn) {
      this.debugCloseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.setDebugOverlayVisible(false);
      });
    }

    // AI Debug toggle key (U)
    window.addEventListener('keydown', (e) => {
      if (!this.visible || !window.__ironHorizon) return;
      if (e.key === 'u' || e.key === 'U') {
        soundManager.playClick();
        this.toggleDebugOverlay();
      }
    });
  }

  toggleDebugOverlay() {
    this.setDebugOverlayVisible(!this.debugOverlayVisible);
  }

  setDebugOverlayVisible(show) {
    this.debugOverlayVisible = show;
    if (this.debugOverlay) {
      if (show) {
        this.debugOverlay.classList.remove('hidden');
      } else {
        this.debugOverlay.classList.add('hidden');
      }
    }
  }

  setVisible(show) {
    this.visible = show;
    if (this.hudWrapper) {
      if (show) {
        this.hudWrapper.classList.remove('hidden');
      } else {
        this.hudWrapper.classList.add('hidden');
      }
    }
  }

  refreshTexts() {
    this.hudWrapper.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      el.textContent = i18n.t(key);
    });
  }

  update(gameState, renderer, enemyAI) {
    if (!this.visible) return;

    // 1. Update FPS
    this.frameCount++;
    const now = performance.now();
    const elapsed = now - this.lastTime;

    if (elapsed >= 250) {
      this.currentFps = Math.round((this.frameCount * 1000) / elapsed);
      this.currentFrameTime = (elapsed / this.frameCount).toFixed(1);

      if (this.valSpan) {
        this.valSpan.textContent = this.currentFps;
        this.msSpan.textContent = `(${this.currentFrameTime} ms)`;

        if (this.currentFps >= 50) {
          this.valSpan.style.color = '#34d399';
        } else if (this.currentFps >= 30) {
          this.valSpan.style.color = '#fbbf24';
        } else {
          this.valSpan.style.color = '#f87171';
        }
      }

      this.frameCount = 0;
      this.lastTime = now;
    }

    // Throttle DOM updates (AI match panel, seed, OOB warning) to 10Hz (100ms)
    if (!this.lastHudDomUpdate || (now - this.lastHudDomUpdate) >= 100) {
      this.lastHudDomUpdate = now;

      // 2. Update AI Match Panel
      if (enemyAI && this.aiSeed) {
        const info = enemyAI.getMatchInfo();
        this.aiSeed.textContent = `SEED: #${info.seed}`;
        if (this.aiPlan) this.aiPlan.textContent = info.planName || 'Plan';
        this.aiName.textContent = info.personality;
        this.aiTag.textContent = info.personalityTag;

        if (gameState && this.aiStatus) {
          const enemies = gameState.getUnits().filter(u => u.team === 'enemy' && u.health > 0);
          if (enemies.length === 0) {
            this.aiStatus.textContent = 'Status: Defeated';
            this.aiStatus.style.color = '#34d399';
          } else {
            const retreatingCount = enemies.filter(u => u.aiState === 'retreating').length;
            const flankingCount = enemies.filter(u => u.aiState === 'flanking').length;
            const ambushingCount = enemies.filter(u => u.aiState === 'ambushing').length;
            const baitingCount = enemies.filter(u => u.aiState === 'baiting').length;

            if (retreatingCount > 0) {
              this.aiStatus.textContent = `Status: Retreating (${retreatingCount})`;
              this.aiStatus.style.color = '#f59e0b';
            } else if (baitingCount > 0) {
              this.aiStatus.textContent = `Status: Baiting (${baitingCount})`;
              this.aiStatus.style.color = '#38bdf8';
            } else if (flankingCount > 0) {
              this.aiStatus.textContent = `Status: Pincer Flank (${flankingCount})`;
              this.aiStatus.style.color = '#a855f7';
            } else if (ambushingCount > 0) {
              this.aiStatus.textContent = `Status: In Ambush`;
              this.aiStatus.style.color = '#38bdf8';
            } else if (info.matchTime < info.attackTimingDelay) {
              this.aiStatus.textContent = `Status: Holding (${(info.attackTimingDelay - info.matchTime).toFixed(1)}s)`;
              this.aiStatus.style.color = '#94a3b8';
            } else {
              this.aiStatus.textContent = `Status: Active (${enemies.length} units)`;
              this.aiStatus.style.color = '#ef4444';
            }
          }
        }

        // Update AI Debug Overlay if visible
        if (this.debugOverlayVisible) {
          this._updateAiDebugOverlay(enemyAI, gameState);
        }
      }

      // Update Out of Bounds warning banner (Stage 7C)
      if (gameState && gameState.outOfBoundsState && gameState.outOfBoundsState.warning) {
        if (this.oobBanner) {
          this.oobBanner.classList.remove('hidden');
          const s = gameState.outOfBoundsState;
          const t = Math.max(0, s.timeLeft !== undefined ? s.timeLeft : 10.0).toFixed(1);
          if (this.oobTimerEl) {
            this.oobTimerEl.textContent = `[ ${t}s ]`;
          }
          if (s.out) {
            this.oobBanner.classList.add('critical');
          } else {
            this.oobBanner.classList.remove('critical');
          }
        }
      } else if (this.oobBanner) {
        this.oobBanner.classList.add('hidden');
      }
    }

    // Update Read-Only Minimap
    if (gameState && this.minimap) {
      this.minimap.update(gameState, renderer);
    }
  }

  setLocalSlotId(slotId) {
    this.localSlotId = slotId;
  }

  setNetworkInfo(info) {
    if (!this.netBadge) return;
    if (!info) {
      this.netBadge.classList.add('hidden');
    } else {
      this.netBadge.classList.remove('hidden');
      if (this.netBadgeText) this.netBadgeText.textContent = info;
    }
  }

  _updateAiDebugOverlay(enemyAI, gameState) {
    if (!this.debugOverlayVisible || !this.debugOverlay || !enemyAI) return;
    const telemetry = enemyAI.getDebugTelemetry ? enemyAI.getDebugTelemetry() : null;
    if (!telemetry) return;

    const playerTickets = gameState && gameState.teamTickets ? gameState.teamTickets.player : 2000;
    const enemyTickets = gameState && gameState.teamTickets ? gameState.teamTickets.enemy : 2000;
    const ticketRatio = (enemyTickets / Math.max(1, playerTickets)).toFixed(2);

    this.debugMetaBar.innerHTML = `
      <div class="debug-meta-item"><span class="meta-lbl">${i18n.t('aiPlan')}:</span> <strong class="meta-val highlight">${telemetry.matchPlan}</strong></div>
      <div class="debug-meta-item"><span class="meta-lbl">${i18n.t('aiPersonality')}:</span> <strong class="meta-val">${telemetry.personality}</strong></div>
      <div class="debug-meta-item"><span class="meta-lbl">${i18n.t('difficulty')}:</span> <strong class="meta-val">${telemetry.difficulty}</strong></div>
      <div class="debug-meta-item"><span class="meta-lbl">Tickets Ratio:</span> <strong class="meta-val">${ticketRatio}</strong></div>
      <div class="debug-meta-item"><span class="meta-lbl">Time:</span> <strong class="meta-val">${telemetry.matchTime}s</strong></div>
    `;

    let html = '';
    for (const u of telemetry.units) {
      const topScoresHtml = (u.topScores || []).map(s => {
        const pct = Math.round(s.score * 100);
        return `
          <div class="util-score-row">
            <span class="util-action-name">${s.action}</span>
            <div class="util-bar-bg"><div class="util-bar-fill" style="width: ${Math.min(100, pct)}%"></div></div>
            <span class="util-score-val">${s.score}</span>
          </div>
        `;
      }).join('');

      const perceptionClass = u.perceptionState.startsWith('VIS') ? 'tag-vis' : (u.perceptionState.startsWith('MEM') ? 'tag-mem' : 'tag-none');

      html += `
        <div class="debug-unit-card">
          <div class="debug-unit-header">
            <span class="unit-title">${u.unitType.toUpperCase()} (${u.unitId})</span>
            <span class="unit-hp-badge">${u.hpPct}% HP</span>
          </div>
          <div class="debug-unit-body">
            <div class="debug-field"><span class="lbl">${i18n.t('aiGoal')}:</span> <strong class="val val-goal">${u.goal}</strong></div>
            <div class="debug-field"><span class="lbl">${i18n.t('aiTactic')}:</span> <strong class="val val-tactic">${u.tactic}</strong></div>
            <div class="debug-field"><span class="lbl">${i18n.t('aiPerception')}:</span> <span class="perception-tag ${perceptionClass}">${u.perceptionState}</span></div>
            <div class="debug-scores-section">
              <span class="scores-title">${i18n.t('aiScores')}:</span>
              ${topScoresHtml}
            </div>
          </div>
        </div>
      `;
    }
    this.debugUnitsGrid.innerHTML = html;
  }

  getFps() {
    return this.currentFps;
  }
}
