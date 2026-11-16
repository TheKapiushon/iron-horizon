import fs from 'fs';

function inspectImages(glbPath) {
  const buf = fs.readFileSync(glbPath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  const binOffset = 20 + jsonLen + 8;

  gltf.images.forEach((img, i) => {
    const bv = gltf.bufferViews[img.bufferView];
    const imgBuf = buf.subarray(binOffset + bv.byteOffset, binOffset + bv.byteOffset + bv.byteLength);

    // Read PNG header for width and height (at offset 16 in PNG: 4 bytes width, 4 bytes height big endian)
    let w = 0, h = 0;
    if (imgBuf[0] === 0x89 && imgBuf[1] === 0x50 && imgBuf[2] === 0x4E && imgBuf[3] === 0x47) {
      w = imgBuf.readUInt32BE(16);
      h = imgBuf.readUInt32BE(20);
    }
    console.log(`Image ${i}: ${img.name || 'unnamed'} - ${w}x${h}, mime: ${img.mimeType}, size: ${(bv.byteLength / 1024).toFixed(1)} KB`);
  });
}

inspectImages('D:/IronHorizon/assets_raw/sam_s400.glb');
