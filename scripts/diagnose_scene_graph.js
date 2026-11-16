import http from 'http';
const WebSocketClient = globalThis.WebSocket;

async function getWsUrl() {
  return new Promise((resolve, reject) => {
    http.get('http://127.0.0.1:9222/json', (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const list = JSON.parse(data);
          const page = list.find(p => p.type === 'page');
          if (page) resolve(page.webSocketDebuggerUrl);
          else reject(new Error('No page found'));
        } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

function sendCommand(ws, method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 1000000);
    const handler = (evt) => {
      const data = JSON.parse(evt.data);
      if (data.id === id) {
        ws.removeEventListener('message', handler);
        if (data.error) reject(data.error);
        else resolve(data.result);
      }
    };
    ws.addEventListener('message', handler);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function run() {
  const wsUrl = await getWsUrl();
  const ws = new WebSocketClient(wsUrl);
  await new Promise(r => {
    ws.onopen = r;
  });

  console.log('Connected to Chrome CDP');

  // Let's run evaluation in the page
  const evalRes = await sendCommand(ws, 'Runtime.evaluate', {
    expression: `(async () => {
      // Import Three and modules
      const { createUnitMesh } = await import('/src/render/unitMesh.js');
      const { modelLoader } = await import('/src/render/modelLoader.js');
      const { VehiclePreview } = await import('/src/ui/vehiclePreview.js');
      const unitsConfig = (await import('/data/units.json', { assert: { type: 'json' } })).default;
      const THREE = (await import('three'));

      const testKeys = ['f-16', 'f-22', 'f-5', 'b-52'];
      const results = {};

      for (const key of testKeys) {
        // Load model
        await modelLoader.loadModel(key);

        const allUnits = unitsConfig.units || {};
        const unitSpec = allUnits[key] || {};
        const mockUnit = {
          id: 'preview_' + key,
          type: unitSpec.baseClass || key,
          variant: key,
          modelId: unitSpec.modelId || key,
          team: 'player',
          faction: 'usa',
          domain: unitSpec.domain || 'air',
          baseClass: unitSpec.baseClass || 'fighter',
          health: 100,
          maxHp: 100,
          speed: 0,
          spec: unitSpec
        };

        const mesh = createUnitMesh(mockUnit);
        // Wait for modelInstance to attach
        await new Promise(r => setTimeout(r, 100));
        mesh.updateMatrixWorld(true);

        function dumpNode(node, depth = 0) {
          node.updateMatrixWorld(true);
          const worldPos = new THREE.Vector3();
          const worldScale = new THREE.Vector3();
          node.getWorldPosition(worldPos);
          node.getWorldScale(worldScale);

          const info = {
            name: node.name || '<unnamed>',
            type: node.type,
            parent: node.parent ? (node.parent.name || '<unnamed parent>') : 'null',
            localPosition: [Number(node.position.x.toFixed(3)), Number(node.position.y.toFixed(3)), Number(node.position.z.toFixed(3))],
            localScale: [Number(node.scale.x.toFixed(3)), Number(node.scale.y.toFixed(3)), Number(node.scale.z.toFixed(3))],
            worldPosition: [Number(worldPos.x.toFixed(3)), Number(worldPos.y.toFixed(3)), Number(worldPos.z.toFixed(3))],
            worldScale: [Number(worldScale.x.toFixed(3)), Number(worldScale.y.toFixed(3)), Number(worldScale.z.toFixed(3))],
            visible: node.visible
          };

          const children = [];
          for (const c of node.children) {
            // Filter deep GLTF meshes to keep dump concise, but keep key nodes
            if (c.name.startsWith('pylon') || c.name.startsWith('weapon') || c.name === 'fighterHardpoints' ||
                c.name === 'unitModelMesh' || c.name === 'innerModelTransform' || c.name === 'afterburner' ||
                c.name.includes('template') || depth < 2) {
              children.push(dumpNode(c, depth + 1));
            }
          }
          if (children.length > 0) info.children = children;
          return info;
        }

        results[key] = dumpNode(mesh);
      }

      return results;
    })()`,
    awaitPromise: true,
    returnByValue: true
  });

  console.log('Result:', JSON.stringify(evalRes.result.value, null, 2));
  ws.close();
}

run().catch(console.error);
