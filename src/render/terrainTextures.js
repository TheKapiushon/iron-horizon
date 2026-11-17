import * as THREE from 'three';

/**
 * Procedural Seamless Multi-Octave Noise Generator
 * Produces organic, natural micro-detail for terrain without sinusoidal streaks or repetitive artifacts.
 */
function createSeamlessNoiseTable(gridSize = 64) {
  const table = new Float32Array(gridSize * gridSize);
  // High quality pseudo-random white noise
  let seed = 49297;
  function rnd() {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280.0;
  }
  for (let i = 0; i < table.length; i++) {
    table[i] = rnd();
  }
  return {
    sample: (x, y, freq) => {
      const gx = (x * freq) % gridSize;
      const gy = (y * freq) % gridSize;
      const x0 = Math.floor(gx);
      const y0 = Math.floor(gy);
      const x1 = (x0 + 1) % gridSize;
      const y1 = (y0 + 1) % gridSize;
      const fx = gx - x0;
      const fy = gy - y0;

      // Quintic smoothstep for C2 continuity (eliminates faceting in derivative/normals)
      const sx = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0);
      const sy = fy * fy * fy * (fy * (fy * 6.0 - 15.0) + 10.0);

      const v00 = table[y0 * gridSize + x0];
      const v10 = table[y0 * gridSize + x1];
      const v01 = table[y1 * gridSize + x0];
      const v11 = table[y1 * gridSize + x1];

      const v0 = v00 + sx * (v10 - v00);
      const v1 = v01 + sx * (v11 - v01);
      return v0 + sy * (v1 - v0);
    }
  };
}

/**
 * Generates procedural tileable detail textures and normal maps for Sand, Grass, and Rock.
 * Uses fractal multi-octave noise to prevent streaky and faceted artifacts.
 */
export function createTerrainDetailMaps() {
  if (typeof document === 'undefined') {
    return {
      detailTexture: new THREE.Texture(),
      normalTexture: new THREE.Texture()
    };
  }

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  const noise = createSeamlessNoiseTable(64);

  // Height buffer for Sobel normal map generation
  const heightMap = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    for (let x = 0; x < size; x++) {
      const nx = x / size;

      // Octave synthesis (FBM) with seamless wrapping
      // Base frequency = 4.0
      const n1 = noise.sample(nx, ny, 4.0);
      const n2 = noise.sample(nx, ny, 8.0);
      const n3 = noise.sample(nx, ny, 16.0);
      const n4 = noise.sample(nx, ny, 32.0);

      // Sand: smooth, rounded micro-dunes with subtle grain
      const sand = (n1 * 0.50 + n2 * 0.30 + n3 * 0.15 + n4 * 0.05);

      // Grass: soft organic patches with fine fibrous tufts (no linear streaks)
      const g1 = noise.sample(nx + 0.31, ny + 0.77, 6.0);
      const g2 = noise.sample(nx + 0.31, ny + 0.77, 18.0);
      const g3 = noise.sample(nx + 0.31, ny + 0.77, 36.0);
      const grass = (g1 * 0.45 + g2 * 0.35 + g3 * 0.20);

      // Rock: stratified, weathered angular fissures with domain warping
      const warpX = nx + (n2 - 0.5) * 0.08;
      const warpY = ny + (n3 - 0.5) * 0.08;
      const r1 = noise.sample(warpX, warpY, 5.0);
      const r2 = noise.sample(warpX, warpY, 14.0);
      const r3 = noise.sample(warpX, warpY, 28.0);
      // Soft ridge shaping
      const rock = Math.abs(r1 * 0.50 + r2 * 0.35 + r3 * 0.15 - 0.5) * 2.0;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(Math.max(0, Math.min(1, sand)) * 255);
      data[idx + 1] = Math.round(Math.max(0, Math.min(1, grass)) * 255);
      data[idx + 2] = Math.round(Math.max(0, Math.min(1, rock)) * 255);
      data[idx + 3] = 255;

      // Combined composite height for micro-relief
      heightMap[y * size + x] = sand * 0.35 + grass * 0.25 + rock * 0.40;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const detailTexture = new THREE.CanvasTexture(canvas);
  detailTexture.wrapS = THREE.RepeatWrapping;
  detailTexture.wrapT = THREE.RepeatWrapping;
  detailTexture.generateMipmaps = true;

  // Generate Smoothed Normal Map via 3x3 Sobel Filter
  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext('2d');
  const nImgData = nCtx.createImageData(size, size);
  const nData = nImgData.data;

  // Sobel kernel convolution for smooth gradients
  for (let y = 0; y < size; y++) {
    const ym1 = (y - 1 + size) % size;
    const yp1 = (y + 1) % size;

    for (let x = 0; x < size; x++) {
      const xm1 = (x - 1 + size) % size;
      const xp1 = (x + 1) % size;

      // 3x3 neighborhood
      const tl = heightMap[ym1 * size + xm1];
      const tc = heightMap[ym1 * size + x];
      const tr = heightMap[ym1 * size + xp1];

      const ml = heightMap[y * size + xm1];
      const mr = heightMap[y * size + xp1];

      const bl = heightMap[yp1 * size + xm1];
      const bc = heightMap[yp1 * size + x];
      const br = heightMap[yp1 * size + xp1];

      // Sobel gradient horizontal (dX) and vertical (dY)
      const dX = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);
      const dY = (bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr);

      // Scaled for soft, natural bump mapping without harsh facets
      const bumpStrength = 1.2;
      const nx = -dX * bumpStrength;
      const ny = -dY * bumpStrength;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz);

      const idx = (y * size + x) * 4;
      nData[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      nData[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      nData[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      nData[idx + 3] = 255;
    }
  }

  nCtx.putImageData(nImgData, 0, 0);
  const normalTexture = new THREE.CanvasTexture(normCanvas);
  normalTexture.wrapS = THREE.RepeatWrapping;
  normalTexture.wrapT = THREE.RepeatWrapping;
  normalTexture.generateMipmaps = true;

  return { detailTexture, normalTexture };
}
