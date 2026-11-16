/**
 * FreezeBlackBox - Real-Time Crash/Freeze Flight Data Recorder
 *
 * ARCHITECTURAL DESIGN:
 * 1. Operates a lightweight dedicated Web Worker heartbeat thread that monitors the main loop.
 * 2. If the main thread stalls for > 2000ms, the worker persists the last 200 telemetry & input events to IndexedDB.
 * 3. On page load, checks IndexedDB and renders a dismissible diagnostics card with a 1-click clipboard exporter.
 * 4. Integrates PerformanceObserver ('longtask') to capture and correlate UI/render hiccups > 100ms.
 */

const DB_NAME = 'IronHorizonBlackBoxDB';
const DB_VERSION = 1;
const STORE_NAME = 'freeze_reports';
const MAX_EVENTS = 200;

class FreezeBlackBox {
  constructor() {
    this.events = [];
    this.currentPhase = 'INIT';
    this.worker = null;
    this.isWorkerSupported = typeof Worker !== 'undefined' && typeof Blob !== 'undefined';
    this.lastFrameTime = performance.now();
    this.perfObserver = null;
    this.isMonitoring = false;
    this.latestTelemetry = {};
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;

    this._initWorker();
    this._initPerformanceObserver();
    this._checkPreviousSessionFreeze();
  }

  _initWorker() {
    if (!this.isWorkerSupported) return;

    // Inline worker script so no bundler or asset path issues occur
    const workerScript = `
      let lastHeartbeat = Date.now();
      let isFrozenLogged = false;
      let cachedReport = null;
      let active = false;

      function openDB() {
        return new Promise((resolve, reject) => {
          const req = indexedDB.open('${DB_NAME}', ${DB_VERSION});
          req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains('${STORE_NAME}')) {
              db.createObjectStore('${STORE_NAME}', { keyPath: 'id' });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
      }

      async function saveFreezeReport(report) {
        try {
          const db = await openDB();
          const tx = db.transaction('${STORE_NAME}', 'readwrite');
          const store = tx.objectStore('${STORE_NAME}');
          store.put(report);
          return new Promise(r => { tx.oncomplete = r; });
        } catch (e) {
          // IndexedDB fallback in worker
        }
      }

      // 500ms watchdog pulse
      setInterval(async () => {
        if (!active) return;
        const elapsed = Date.now() - lastHeartbeat;
        if (elapsed >= 2000 && !isFrozenLogged && cachedReport) {
          isFrozenLogged = true;
          const report = {
            id: 'unclean_freeze_session',
            timestamp: Date.now(),
            stallDurationMs: elapsed,
            lastPhase: cachedReport.phase,
            telemetry: cachedReport.telemetry,
            events: cachedReport.events
          };
          await saveFreezeReport(report);
        }
      }, 500);

      self.onmessage = (e) => {
        const msg = e.data;
        if (msg.type === 'HEARTBEAT') {
          active = true;
          lastHeartbeat = Date.now();
          cachedReport = msg.payload;
          isFrozenLogged = false; // Reset if resumed
        } else if (msg.type === 'START') {
          active = true;
          lastHeartbeat = Date.now();
        } else if (msg.type === 'STOP') {
          active = false;
        }
      };
    `;

    try {
      const blob = new Blob([workerScript], { type: 'application/javascript' });
      const workerUrl = URL.createObjectURL(blob);
      this.worker = new Worker(workerUrl);
      this.isMonitoring = true;
      this.worker.postMessage({ type: 'START' });
    } catch (err) {
      console.warn('[FreezeBlackBox] Web Worker init failed, using fallback:', err);
      this.isMonitoring = false;
    }
  }

  _initPerformanceObserver() {
    if (typeof PerformanceObserver === 'undefined') return;
    try {
      const types = PerformanceObserver.supportedEntryTypes || [];
      if (types.includes('longtask')) {
        this.perfObserver = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (entry.duration > 100) {
              console.warn(`[FreezeBlackBox] Long task detected: ${entry.duration.toFixed(1)}ms in phase "${this.currentPhase}"`);
              this.recordEvent({
                type: 'LONGTASK',
                duration: Math.round(entry.duration),
                phase: this.currentPhase,
                timestamp: Math.round(entry.startTime)
              });
            }
          }
        });
        this.perfObserver.observe({ entryTypes: ['longtask'] });
      }
    } catch (e) {
      // Longtask observer not supported or restricted
    }
  }

  setPhase(phaseName) {
    this.currentPhase = phaseName;
  }

  recordEvent(eventData) {
    const entry = {
      t: Math.round(performance.now()),
      phase: this.currentPhase,
      ...eventData
    };
    this.events.push(entry);
    if (this.events.length > MAX_EVENTS) {
      this.events.shift();
    }
  }

  heartbeat(telemetry = {}) {
    this.latestTelemetry = {
      ...telemetry,
      phase: this.currentPhase,
      fps: telemetry.frameDuration ? Math.round(1000 / Math.max(1, telemetry.frameDuration)) : 60
    };

    if (this.worker && this.isMonitoring) {
      this.worker.postMessage({
        type: 'HEARTBEAT',
        payload: {
          phase: this.currentPhase,
          telemetry: this.latestTelemetry,
          events: this.events.slice(-60) // Send recent slice to worker
        }
      });
    }
  }

  async _checkPreviousSessionFreeze() {
    if (typeof indexedDB === 'undefined') return;

    try {
      const db = await this._openDB();
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get('unclean_freeze_session');

      req.onsuccess = () => {
        const report = req.result;
        if (report) {
          this._renderFreezeNotification(report);
        }
      };
    } catch (e) {
      // Ignore
    }
  }

  _openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async clearStoredFreezeReport() {
    try {
      const db = await this._openDB();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete('unclean_freeze_session');
    } catch (e) {}
  }

  _renderFreezeNotification(report) {
    if (typeof document === 'undefined') return;

    const existing = document.getElementById('iron-freeze-panel');
    if (existing) existing.remove();

    const panel = document.createElement('div');
    panel.id = 'iron-freeze-panel';
    panel.style.cssText = `
      position: fixed;
      bottom: 24px;
      left: 24px;
      width: 360px;
      background: rgba(15, 23, 42, 0.96);
      border: 1px solid #ef4444;
      border-radius: 8px;
      padding: 14px;
      color: #f8fafc;
      font-family: 'Share Tech Mono', monospace, sans-serif;
      font-size: 12px;
      z-index: 10000;
      box-shadow: 0 10px 25px rgba(0,0,0,0.6);
      line-height: 1.5;
    `;

    const lastEventsText = (report.events || []).slice(-8).map(ev => {
      return `• [${ev.phase || 'N/A'}] ${ev.type} ${ev.detail || ''}`;
    }).join('\n');

    panel.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <span style="color:#ef4444; font-weight:bold; font-size:13px;">⚠️ PREVIOUS SESSION FROZE</span>
        <button id="iron-freeze-close" style="background:transparent; border:none; color:#94a3b8; cursor:pointer; font-size:16px;">✕</button>
      </div>
      <div style="margin-bottom:6px; color:#cbd5e1;">
        Last Phase: <b style="color:#38bdf8;">${report.lastPhase || 'UNKNOWN'}</b><br/>
        Stall Detected: <b>${((report.stallDurationMs || 2000) / 1000).toFixed(1)}s</b>
      </div>
      <div style="background:rgba(0,0,0,0.45); border-radius:4px; padding:6px; font-size:11px; max-height:100px; overflow-y:auto; white-space:pre-wrap; margin-bottom:10px; color:#94a3b8;">${lastEventsText || 'No detailed events captured'}</div>
      <div style="display:flex; gap:8px;">
        <button id="iron-freeze-copy" style="flex:1; background:#0284c7; color:#fff; border:none; border-radius:4px; padding:6px; cursor:pointer; font-weight:bold;">📋 Copy Freeze Log</button>
        <button id="iron-freeze-dismiss" style="background:#334155; color:#cbd5e1; border:none; border-radius:4px; padding:6px 12px; cursor:pointer;">Dismiss</button>
      </div>
    `;

    document.body.appendChild(panel);

    const fullReportJson = JSON.stringify(report, null, 2);

    const copyBtn = panel.querySelector('#iron-freeze-copy');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(fullReportJson).then(() => {
            copyBtn.textContent = '✓ Copied to Clipboard!';
            setTimeout(() => { copyBtn.textContent = '📋 Copy Freeze Log'; }, 2500);
          }).catch(() => {
            console.log('Freeze Report JSON:', fullReportJson);
          });
        }
      });
    }

    const dismiss = () => {
      this.clearStoredFreezeReport();
      panel.remove();
    };

    const closeBtn = panel.querySelector('#iron-freeze-close');
    const dismissBtn = panel.querySelector('#iron-freeze-dismiss');
    if (closeBtn) closeBtn.addEventListener('click', dismiss);
    if (dismissBtn) dismissBtn.addEventListener('click', dismiss);
  }
}

export const freezeBlackBox = new FreezeBlackBox();
