/**
 * Iron Horizon - AI Navigation Grid & Pathfinding System (Stage 7D)
 * ARCHITECTURE RULE: Pure logic only. NEVER import Three.js or src/render here.
 */

import { getTerrainAt, getActiveTerrainMap } from '../core/terrain.js';

export class NavGrid {
  constructor(resolution = 128) {
    this.res = resolution;
    this.cells = null;
    this.activeMapId = null;
    this._rebuildGrid();
  }

  initGrid(mapId = null) {
    this._rebuildGrid();
  }

  rebuildGrid() {
    this._rebuildGrid();
  }

  _rebuildGrid() {
    const mapConfig = getActiveTerrainMap() || {};
    this.activeMapId = mapConfig.id || 'desert_outpost';

    const bounds = mapConfig.playableBounds || {
      minX: -1300, maxX: 1300,
      minZ: -1200, maxZ: 1200
    };

    this.minX = bounds.minX !== undefined ? bounds.minX : -1300;
    this.maxX = bounds.maxX !== undefined ? bounds.maxX : 1300;
    this.minZ = bounds.minZ !== undefined ? bounds.minZ : -1200;
    this.maxZ = bounds.maxZ !== undefined ? bounds.maxZ : 1200;

    this.stepX = (this.maxX - this.minX) / (this.res - 1);
    this.stepZ = (this.maxZ - this.minZ) / (this.res - 1);

    // Precompute navigability for each cell
    const totalCells = this.res * this.res;
    this.tankPassable = new Uint8Array(totalCells);
    this.shipPassable = new Uint8Array(totalCells);
    this.costTank = new Float32Array(totalCells);

    for (let gz = 0; gz < this.res; gz++) {
      const wz = this.minZ + gz * this.stepZ;
      for (let gx = 0; gx < this.res; gx++) {
        const wx = this.minX + gx * this.stepX;
        const idx = gz * this.res + gx;

        const t = getTerrainAt(wx, wz);
        // Tanks: land under maximum slope (default 0.55)
        this.tankPassable[idx] = t.isDrivable ? 1 : 0;
        this.costTank[idx] = 1.0 + t.slope * 3.5;

        // Ships: sea with minimum navigable depth (default 4.0m)
        this.shipPassable[idx] = t.isNavigable ? 1 : 0;
      }
    }
  }

  checkMapUpdate() {
    const mapConfig = getActiveTerrainMap() || {};
    if (mapConfig.id !== this.activeMapId) {
      this._rebuildGrid();
    }
  }

  worldToGrid(x, z) {
    const gx = Math.round((x - this.minX) / this.stepX);
    const gz = Math.round((z - this.minZ) / this.stepZ);
    return {
      gx: Math.max(0, Math.min(this.res - 1, gx)),
      gz: Math.max(0, Math.min(this.res - 1, gz))
    };
  }

  gridToWorld(gx, gz) {
    return {
      x: this.minX + gx * this.stepX,
      z: this.minZ + gz * this.stepZ
    };
  }

  isCellPassable(domain, gx, gz) {
    if (gx < 0 || gx >= this.res || gz < 0 || gz >= this.res) return false;
    const idx = gz * this.res + gx;
    if (domain === 'land') return this.tankPassable[idx] === 1;
    if (domain === 'sea') return this.shipPassable[idx] === 1;
    return true; // Air is always passable
  }

  /**
   * Fast line-of-sight check between two world positions
   */
  isPathClear(domain, x1, z1, x2, z2) {
    if (domain === 'air') return true;

    const dx = x2 - x1;
    const dz = z2 - z1;
    const dist = Math.hypot(dx, dz);
    const stepSize = Math.min(this.stepX, this.stepZ) * 0.8;
    const steps = Math.ceil(dist / stepSize);

    if (steps <= 1) {
      const g = this.worldToGrid(x2, z2);
      return this.isCellPassable(domain, g.gx, g.gz);
    }

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const sx = x1 + dx * t;
      const sz = z1 + dz * t;
      const g = this.worldToGrid(sx, sz);
      if (!this.isCellPassable(domain, g.gx, g.gz)) {
        return false;
      }
    }
    return true;
  }

  /**
   * A* Pathfinding algorithm on the navigation grid
   */
  findPath(domain, startX, startZ, endX, endZ) {
    this.checkMapUpdate();

    // 1. Air units always fly direct line
    if (domain === 'air') {
      return [{ x: endX, z: endZ }];
    }

    // 2. Direct line-of-sight shortcut
    if (this.isPathClear(domain, startX, startZ, endX, endZ)) {
      return [{ x: endX, z: endZ }];
    }

    const start = this.worldToGrid(startX, startZ);
    const goal = this.worldToGrid(endX, endZ);

    let finalStart = start;
    if (!this.isCellPassable(domain, start.gx, start.gz)) {
      let bestDist = Infinity;
      let foundStartNeighbor = null;
      for (let dz = -8; dz <= 8; dz++) {
        for (let dx = -8; dx <= 8; dx++) {
          const nx = start.gx + dx;
          const nz = start.gz + dz;
          if (this.isCellPassable(domain, nx, nz)) {
            const d = Math.hypot(dx, dz);
            if (d < bestDist) {
              bestDist = d;
              foundStartNeighbor = { gx: nx, gz: nz };
            }
          }
        }
      }
      if (foundStartNeighbor) {
        finalStart = foundStartNeighbor;
      } else {
        return [{ x: endX, z: endZ }];
      }
    }

    // If goal is impassable, find nearest passable neighbor
    let finalGoal = goal;
    if (!this.isCellPassable(domain, goal.gx, goal.gz)) {
      let bestDist = Infinity;
      let foundNeighbor = null;
      for (let dz = -8; dz <= 8; dz++) {
        for (let dx = -8; dx <= 8; dx++) {
          const nx = goal.gx + dx;
          const nz = goal.gz + dz;
          if (this.isCellPassable(domain, nx, nz)) {
            const d = Math.hypot(dx, dz);
            if (d < bestDist) {
              bestDist = d;
              foundNeighbor = { gx: nx, gz: nz };
            }
          }
        }
      }
      if (foundNeighbor) finalGoal = foundNeighbor;
    }

    const startKey = finalStart.gz * this.res + finalStart.gx;
    const goalKey = finalGoal.gz * this.res + finalGoal.gx;

    const openSet = new Set([startKey]);
    const cameFrom = new Map();

    const gScore = new Map();
    gScore.set(startKey, 0);

    const fScore = new Map();
    const h0 = Math.hypot(finalStart.gx - finalGoal.gx, finalStart.gz - finalGoal.gz);
    fScore.set(startKey, h0);

    const neighbors = [
      { dx: 1, dz: 0, cost: 1.0 },
      { dx: -1, dz: 0, cost: 1.0 },
      { dx: 0, dz: 1, cost: 1.0 },
      { dx: 0, dz: -1, cost: 1.0 },
      { dx: 1, dz: 1, cost: 1.414 },
      { dx: -1, dz: 1, cost: 1.414 },
      { dx: 1, dz: -1, cost: 1.414 },
      { dx: -1, dz: -1, cost: 1.414 }
    ];

    let iterations = 0;
    const maxIterations = 2000;

    while (openSet.size > 0 && iterations++ < maxIterations) {
      let currentKey = null;
      let lowestF = Infinity;
      for (const k of openSet) {
        const f = fScore.get(k) ?? Infinity;
        if (f < lowestF) {
          lowestF = f;
          currentKey = k;
        }
      }

      if (currentKey === goalKey) {
        // Reconstruct path
        return this._reconstructAndSmoothPath(domain, cameFrom, currentKey, startX, startZ, endX, endZ);
      }

      openSet.delete(currentKey);
      const curGx = currentKey % this.res;
      const curGz = Math.floor(currentKey / this.res);
      const curG = gScore.get(currentKey);

      for (const n of neighbors) {
        const nx = curGx + n.dx;
        const nz = curGz + n.dz;

        if (!this.isCellPassable(domain, nx, nz)) continue;

        const neighborKey = nz * this.res + nx;
        const cellCost = domain === 'land' ? this.costTank[neighborKey] : 1.0;
        const tentativeG = curG + n.cost * cellCost;

        if (tentativeG < (gScore.get(neighborKey) ?? Infinity)) {
          cameFrom.set(neighborKey, currentKey);
          gScore.set(neighborKey, tentativeG);
          const h = Math.hypot(nx - finalGoal.gx, nz - finalGoal.gz);
          fScore.set(neighborKey, tentativeG + h);
          openSet.add(neighborKey);
        }
      }
    }

    // Fallback if full path not reached: reconstruct path to closest explored node toward goal
    if (cameFrom.size > 0) {
      let closestKey = null;
      let minH = Infinity;
      for (const k of cameFrom.keys()) {
        const kx = k % this.res;
        const kz = Math.floor(k / this.res);
        const h = Math.hypot(kx - finalGoal.gx, kz - finalGoal.gz);
        if (h < minH) {
          minH = h;
          closestKey = k;
        }
      }
      if (closestKey !== null) {
        return this._reconstructAndSmoothPath(domain, cameFrom, closestKey, startX, startZ, endX, endZ);
      }
    }
    return [{ x: endX, z: endZ }];
  }

  _reconstructAndSmoothPath(domain, cameFrom, currentKey, startX, startZ, endX, endZ) {
    const rawPath = [];
    let curr = currentKey;
    let pathIter = 0;
    while (cameFrom.has(curr) && pathIter++ < 1000) {
      const gx = curr % this.res;
      const gz = Math.floor(curr / this.res);
      rawPath.unshift(this.gridToWorld(gx, gz));
      curr = cameFrom.get(curr);
    }
    rawPath.push({ x: endX, z: endZ });

    // String-pulling smoothing: skip unnecessary intermediate waypoints
    if (rawPath.length <= 2) return rawPath;

    const smoothed = [];
    let currentPt = { x: startX, z: startZ };
    smoothed.push(rawPath[0]);

    for (let i = 1; i < rawPath.length; i++) {
      if (!this.isPathClear(domain, currentPt.x, currentPt.z, rawPath[i].x, rawPath[i].z)) {
        smoothed.push(rawPath[i - 1]);
        currentPt = rawPath[i - 1];
      }
    }
    smoothed.push({ x: endX, z: endZ });
    return smoothed;
  }
}

export const navGrid = new NavGrid(128);
