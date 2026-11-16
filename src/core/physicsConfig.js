/**
 * Iron Horizon - Centralized Physics Configuration & Live Tuning Store (Stage 4)
 * Architecture Rule: Pure ES module, usable across Vite client and Headless Node.js simulation.
 * Holds default values from data/physics.json and provides runtime mutable overrides for F4 tuning panel.
 */

import initialPhysicsData from '../../data/physics.json' assert { type: 'json' };

// Deep clone helper
function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

// Active runtime physics configuration (mutable live in-memory)
let activePhysics = deepClone(initialPhysicsData);

// Listeners for live changes
const changeListeners = new Set();

/**
 * Get active physics configuration for a vehicle category or all
 * @param {string} [category] - 'aircraft' | 'fighter' | 'bomber' | 'tank' | 'ship' | 'sam_long' | 'sam_medium'
 * @returns {Object}
 */
export function getPhysicsConfig(category) {
  if (!category) return activePhysics;
  if (category === 'fighter') return activePhysics.aircraft || {};
  if (category === 'bomber') return activePhysics.bomber || {};
  return activePhysics[category] || {};
}

/**
 * Update a specific parameter in the live physics configuration
 * @param {string} category - e.g. 'aircraft', 'tank', 'ship'
 * @param {string} key - e.g. 'maxSpeed', 'acceleration', 'gunElevationLimits.maxPitch'
 * @param {*} value - new numeric or object value
 */
export function updatePhysicsParam(category, key, value) {
  const catKey = (category === 'fighter') ? 'aircraft' : category;
  if (!activePhysics[catKey]) {
    activePhysics[catKey] = {};
  }

  if (key.includes('.')) {
    const parts = key.split('.');
    let cur = activePhysics[catKey];
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]]) cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
  } else {
    activePhysics[catKey][key] = value;
  }

  // Notify listeners
  for (const listener of changeListeners) {
    try {
      listener(catKey, key, value, activePhysics);
    } catch (e) {
      console.warn('Physics listener error:', e);
    }
  }
}

/**
 * Bulk set physics configuration
 * @param {Object} newConfig
 */
export function setFullPhysicsConfig(newConfig) {
  activePhysics = deepClone(newConfig);
  for (const listener of changeListeners) {
    try {
      listener('*', '*', null, activePhysics);
    } catch (e) {
      console.warn('Physics listener error:', e);
    }
  }
}

/**
 * Reset live physics back to initial data/physics.json defaults
 */
export function resetPhysicsToDefaults() {
  activePhysics = deepClone(initialPhysicsData);
  for (const listener of changeListeners) {
    try {
      listener('*', '*', null, activePhysics);
    } catch (e) {
      console.warn('Physics listener error:', e);
    }
  }
  return activePhysics;
}

/**
 * Register a callback when physics parameters change
 * @param {Function} callback
 * @returns {Function} unsubscribe function
 */
export function onPhysicsChange(callback) {
  changeListeners.add(callback);
  return () => changeListeners.delete(callback);
}

/**
 * Export current configuration as JSON string
 */
export function exportPhysicsJson() {
  return JSON.stringify(activePhysics, null, 2);
}
