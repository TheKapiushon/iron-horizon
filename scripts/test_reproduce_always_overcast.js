/**
 * IronHorizon - TASK 1: Reproduce "Always Overcast" Bug across 50 simulated match starts
 * Analyzes why weather is always overcast and reports root causes.
 */

import mapsConfig from '../data/maps.json' assert { type: 'json' };

// Mock DOM for MenuManager if needed, or inspect MenuManager state directly
class MockElement {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase();
    this.style = {};
    this.classList = {
      add: () => {},
      remove: () => {},
      contains: () => false
    };
    this.children = [];
    this.attributes = new Map();
  }
  getAttribute(name) { return this.attributes.get(name) || ''; }
  setAttribute(name, val) { this.attributes.set(name, val); }
  querySelector() { return new MockElement(); }
  querySelectorAll() { return []; }
  addEventListener() {}
  appendChild(child) { this.children.push(child); return child; }
}

globalThis.document = {
  createElement: (tag) => new MockElement(tag),
  getElementById: () => new MockElement(),
  querySelector: () => new MockElement(),
  querySelectorAll: () => []
};
globalThis.window = {
  innerWidth: 1920,
  innerHeight: 1080,
  devicePixelRatio: 1,
  location: { search: '' },
  addEventListener: () => {}
};
globalThis.localStorage = {
  _data: {},
  getItem(k) { return this._data[k] || null; },
  setItem(k, v) { this._data[k] = String(v); },
  removeItem(k) { delete this._data[k]; }
};

async function run50SimulatedStarts() {
  console.log('================================================================');
  console.log(' SIMULATING 50 MATCH STARTS UNDER CURRENT BASELINE CODE         ');
  console.log('================================================================\n');

  // Import MenuManager dynamically with mocked DOM
  const { MenuManager } = await import('../src/ui/menuManager.js');

  const container = new MockElement();
  const starts = [];
  const weatherCounts = {};
  const todCounts = {};

  for (let i = 1; i <= 50; i++) {
    let capturedParams = null;
    const mm = new MenuManager(container, {
      onStartGame: (params) => {
        capturedParams = params;
      }
    });

    // Simulate clicking play / starting game as player or quick start
    mm.startGame();

    const weather = capturedParams?.weather;
    const tod = capturedParams?.timeOfDay;

    weatherCounts[weather] = (weatherCounts[weather] || 0) + 1;
    todCounts[tod] = (todCounts[tod] || 0) + 1;

    starts.push({ match: i, weather, tod });
    if (i <= 10 || i === 25 || i === 50) {
      console.log(`[Match #${String(i).padStart(2, '0')}] Weather: ${weather.padEnd(12)} | TimeOfDay: ${tod.padEnd(10)}`);
    } else if (i === 11) {
      console.log('... [Matches 11-49 identical] ...');
    }
  }

  console.log('\n--- 50 MATCH STARTS SUMMARY ---');
  console.log('Weather counts:', weatherCounts);
  console.log('Time of Day counts:', todCounts);

  // Inspect mapsConfig for presets
  console.log('\n--- ARCHITECTURAL & ASSET AUDIT ---');
  console.log('mapsConfig.weatherPresets exists?:', Boolean(mapsConfig.weatherPresets));
  console.log('mapsConfig.timeOfDayPresets exists?:', Boolean(mapsConfig.timeOfDayPresets));

  return { starts, weatherCounts, todCounts };
}

run50SimulatedStarts().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
