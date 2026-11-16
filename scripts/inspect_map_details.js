import fs from 'fs';
import path from 'path';

const glbPath = path.resolve('D:/IronHorizon/assets/map/new_map.glb');
const buf = fs.readFileSync(glbPath);

const jsonChunkLength = buf.readUInt32LE(12);
const jsonString = buf.toString('utf8', 20, 20 + jsonChunkLength);
const gltf = JSON.parse(jsonString);

const binChunkOffset = 20 + jsonChunkLength;
const binChunkLength = buf.readUInt32LE(binChunkOffset);
const binDataOffset = binChunkOffset + 8;

console.log('=== Detailed Node Transforms ===');
gltf.nodes.forEach((n, idx) => {
  console.log(`Node [${idx}] "${n.name}":`);
  if (n.matrix) console.log('  matrix:', n.matrix);
  if (n.translation) console.log('  translation:', n.translation);
  if (n.rotation) console.log('  rotation (quaternion [x,y,z,w]):', n.rotation);
  if (n.scale) console.log('  scale:', n.scale);
  if (n.mesh !== undefined) console.log('  mesh index:', n.mesh);
  if (n.children) console.log('  children:', n.children);
});

console.log('\n=== Image Details ===');
gltf.images.forEach((img, idx) => {
  const bv = gltf.bufferViews[img.bufferView];
  const imgBuf = buf.subarray(binDataOffset + bv.byteOffset, binDataOffset + bv.byteOffset + bv.byteLength);
  console.log(`Image [${idx}]: byteLength=${bv.byteLength} (${(bv.byteLength / 1024 / 1024).toFixed(2)} MB), mimeType=${img.mimeType}`);
  
  // Parse JPEG header for width and height
  let offset = 0;
  if (imgBuf[0] === 0xFF && imgBuf[1] === 0xD8) {
    offset = 2;
    while (offset < imgBuf.length) {
      if (imgBuf[offset] !== 0xFF) { offset++; continue; }
      const marker = imgBuf[offset + 1];
      if (marker === 0xC0 || marker === 0xC2) { // SOF0 or SOF2
        const h = imgBuf.readUInt16BE(offset + 5);
        const w = imgBuf.readUInt16BE(offset + 7);
        console.log(`  JPEG Resolution: ${w} x ${h} px`);
        break;
      }
      const len = imgBuf.readUInt16BE(offset + 2);
      offset += 2 + len;
    }
  }
});
