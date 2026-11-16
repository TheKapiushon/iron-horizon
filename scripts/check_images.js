import fs from 'fs';
import path from 'path';

const MODELS_ROOT = 'D:/IronHorizon/assets/models';

function scanDir(dir) {
  const results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...scanDir(fullPath));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.glb')) {
      results.push(fullPath);
    }
  }
  return results;
}

const files = scanDir(MODELS_ROOT);
const imageStats = [];

files.forEach(f => {
  const buf = fs.readFileSync(f);
  let offset = 12;
  let json = null;

  while (offset < buf.length) {
    const chunkLength = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    offset += 8;
    if (chunkType === 0x4E4F534A) {
      json = JSON.parse(buf.toString('utf8', offset, offset + chunkLength));
      break;
    }
    offset += chunkLength;
  }

  const images = json?.images || [];
  const bufferViews = json?.bufferViews || [];
  let totalImgBytes = 0;
  const imgList = [];

  images.forEach((img, i) => {
    let size = 0;
    if (img.bufferView !== undefined && bufferViews[img.bufferView]) {
      size = bufferViews[img.bufferView].byteLength;
      totalImgBytes += size;
      imgList.push({ name: img.name || `img_${i}`, sizeMB: (size / (1024 * 1024)).toFixed(2), mime: img.mimeType });
    }
  });

  imageStats.push({
    file: path.basename(f),
    sizeMB: (buf.length / (1024 * 1024)).toFixed(2),
    imagesCount: images.length,
    totalImgMB: (totalImgBytes / (1024 * 1024)).toFixed(2),
    imgList
  });
});

console.log(JSON.stringify(imageStats.filter(s => s.imagesCount > 0), null, 2));
