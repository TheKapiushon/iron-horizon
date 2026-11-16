import * as THREE from 'three';

/**
 * Generates procedural tileable detail textures and normal maps for Sand, Grass, and Rock.
 */
export function createTerrainDetailMaps() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  // We pack Sand (R channel), Grass (G channel), Rock (B channel) detail noise
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 4;
      const v = (y / size) * Math.PI * 4;

      // Sand micro-grain
      const sand = (Math.sin(u * 12 + v * 8) * Math.cos(u * 7 - v * 11) * 0.5 + 0.5) * 0.4 +
                   (Math.random() * 0.3 + 0.5) * 0.6;

      // Grass fibrous texture
      const grass = (Math.sin(u * 16) * Math.cos(v * 16) * 0.5 + 0.5) * 0.5 +
                    (Math.sin(u * 32 + v * 28) * 0.5 + 0.5) * 0.5;

      // Rock angular fissures & cracks
      const rock = (Math.abs(Math.sin(u * 6 + Math.cos(v * 8) * 2.0)) * 0.6) +
                   (Math.sin(u * 14 - v * 12) * Math.cos(u * 10 + v * 14) * 0.5 + 0.5) * 0.4;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(sand * 255);
      data[idx + 1] = Math.round(grass * 255);
      data[idx + 2] = Math.round(rock * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const detailTexture = new THREE.CanvasTexture(canvas);
  detailTexture.wrapS = THREE.RepeatWrapping;
  detailTexture.wrapT = THREE.RepeatWrapping;
  detailTexture.generateMipmaps = true;

  // Generate Normal Map for micro-relief (Rock cracks, grass blades, sand ripples)
  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext('2d');
  const nImgData = nCtx.createImageData(size, size);
  const nData = nImgData.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;

      // Combine channels for relief
      const hL = data[(y * size + xm) * 4 + 2] * 0.6 + data[(y * size + xm) * 4 + 1] * 0.4;
      const hR = data[(y * size + xp) * 4 + 2] * 0.6 + data[(y * size + xp) * 4 + 1] * 0.4;
      const hD = data[(ym * size + x) * 4 + 2] * 0.6 + data[(ym * size + x) * 4 + 1] * 0.4;
      const hU = data[(yp * size + x) * 4 + 2] * 0.6 + data[(yp * size + x) * 4 + 1] * 0.4;

      const dx = (hR - hL) / 255.0 * 2.5;
      const dy = (hU - hD) / 255.0 * 2.5;
      const len = Math.hypot(dx, dy, 1.0);

      const idx = (y * size + x) * 4;
      nData[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      nData[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      nData[idx + 2] = Math.round(((1.0 / len) * 0.5 + 0.5) * 255);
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
