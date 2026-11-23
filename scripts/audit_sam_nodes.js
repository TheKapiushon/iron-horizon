import fs from 'fs';

function inspectGltf(filePath) {
  const buf = fs.readFileSync(filePath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  console.log('====================================================');
  console.log('FILE:', filePath);
  console.log('====================================================');
  const rootScene = gltf.scenes ? gltf.scenes[gltf.scene || 0] : null;
  console.log('Root nodes:', rootScene?.nodes);
  
  gltf.nodes.forEach((n, idx) => {
    const meshInfo = n.mesh !== undefined ? `[Mesh ${n.mesh}: ${gltf.meshes[n.mesh]?.name || 'unnamed'}]` : '[GROUP/EMPTY]';
    const childrenInfo = n.children ? `children: [${n.children.join(', ')}]` : '';
    const trans = n.translation ? `trans: [${n.translation.map(v => v.toFixed(2)).join(',')}]` : '';
    const rot = n.rotation ? `rot: [${n.rotation.map(v => v.toFixed(2)).join(',')}]` : '';
    const scale = n.scale ? `scale: [${n.scale.map(v => v.toFixed(2)).join(',')}]` : '';
    console.log(`Node ${idx}: "${n.name}" ${meshInfo} ${childrenInfo} ${trans} ${rot} ${scale}`);
  });

  if (gltf.animations && gltf.animations.length > 0) {
    console.log('Animations:', gltf.animations.map(a => a.name));
  } else {
    console.log('Animations: NONE');
  }
}

inspectGltf('D:/IronHorizon/assets/models/Russia/Russia-AntiAirs/s-400.glb');
inspectGltf('D:/IronHorizon/assets/models/USA/USA-AntiAirs/Patriot.glb');
