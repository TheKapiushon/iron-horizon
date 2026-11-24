import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { modelLoader } from './modelLoader.js';
import { MODEL_CONFIG, MODEL_CATALOG } from './modelConfig.js';
import { createUnitMesh, attachFailedModelLabel, createFailedModelLabel, createPlaceholderVisual } from './unitMesh.js';
import { HardpointEditor } from './hardpointEditor.js';
import { OrientationEditor } from './orientationEditor.js';

/**
 * Model Lab for Iron Horizon (?lab=1).
 * Features:
 * - Arranges all 46 catalog models in distinct rows per class (Fighters, Bombers, Tanks, SAMs, Ships).
 * - Real in-game scale on a 10m precision grid with ruler lines and 10-meter reference bars.
 * - Measured dimensions (Length, Wingspan/Width, Height) computed from actual 3D bounding boxes.
 * - Interactive toggles: Bounding Boxes (BoxHelper), Wireframe, Info Cards, Grid & Rulers, Auto-Rotate.
 * - Displays high-contrast status pills (green LOADED vs red MODEL FAILED).
 * - Smooth camera navigation to inspect any individual unit or class row.
 */
export class ModelLab {
  constructor(container) {
    this.container = container;
    this.modelLoader = modelLoader;
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;

    this.modelsGroup = new THREE.Group();
    this.boxHelpersGroup = new THREE.Group();
    this.infoSpritesGroup = new THREE.Group();
    this.rulerGroup = new THREE.Group();

    this.showBoundingBoxes = true;
    this.showWireframe = false;
    this.showInfoCards = true;
    this.showRuler = true;
    this.showOrientationArrows = true;
    this.autoRotate = false;

    this.modelRegistry = new Map(); // id -> { group, boxHelper, sprite, config, status, size, tris }
    this.classRows = {
      fighter: { name: 'Fighters & Strike Aircraft', z: 0, spacing: 22, color: '#38bdf8' },
      bomber: { name: 'Strategic Bombers', z: 65, spacing: 70, color: '#fbbf24' },
      tank: { name: 'Armored Vehicles & Tanks', z: 130, spacing: 16, color: '#4ade80' },
      sam: { name: 'Air Defense & SAM Systems', z: 180, spacing: 22, color: '#f472b6' },
      ship: { name: 'Naval Surface Fleet & Carriers', z: 320, spacing: 180, color: '#818cf8' }
    };

    this.stats = { total: 0, loaded: 0, failed: 0 };
    this.init();
  }

  init() {
    this.container.innerHTML = '';
    const width = window.innerWidth;
    const height = window.innerHeight;

    // 1. Scene setup
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c1017);
    // Showroom scene: crystal-clear visibility without fog obscuring distant rows

    // 2. Camera setup
    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.5, 3000);
    this.camera.position.set(0, 50, -85);

    // 3. WebGL Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.container.appendChild(this.renderer.domElement);

    // 4. Orbit Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.48; // Don't dip below floor
    this.controls.minDistance = 2.0;
    this.controls.maxDistance = 800.0;
    this.controls.target.set(0, 5, 0);

    // 5. Lighting
    this.setupLighting();

    // 6. 10m Grid and Ruler markings
    this.setup10mGridAndRulers();

    // 7. Groups hierarchy
    this.scene.add(this.rulerGroup);
    this.scene.add(this.modelsGroup);
    this.scene.add(this.boxHelpersGroup);
    this.scene.add(this.infoSpritesGroup);

    // 8. Build DOM UI Overlay
    this.buildUIOverlay();

    // 8b. Initialize Hardpoint Editor & Orientation Editor
    this.hardpointEditor = new HardpointEditor(this);
    this.orientationEditor = new OrientationEditor(this);
    window.modelLab = this;

    // 9. Populate Models
    this.loadAllModels();

    // 10. Handle window resize
    window.addEventListener('resize', this.onWindowResize.bind(this));

    // 11. Keyboard shortcuts
    window.addEventListener('keydown', this.onKeyDown.bind(this));

    // 12. Animation loop
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);

    console.log('[ModelLab] Initialized successfully with 10m grid and OrbitControls.');
  }

  setupLighting() {
    const hemiLight = new THREE.HemisphereLight(0xddeeff, 0x111827, 0.9);
    hemiLight.position.set(0, 200, 0);
    this.scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.4);
    dirLight.position.set(120, 180, 100);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 10;
    dirLight.shadow.camera.far = 800;
    const d = 250;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    dirLight.shadow.bias = -0.0005;
    this.scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(0x38bdf8, 0.45);
    fillLight.position.set(-100, 50, -100);
    this.scene.add(fillLight);
  }

  setup10mGridAndRulers() {
    this.rulerGroup.clear();

    // Sub-grid (2m subdivisions, faint)
    const subGrid = new THREE.GridHelper(800, 400, 0x1e293b, 0x141e2e);
    subGrid.position.y = -0.01;
    this.rulerGroup.add(subGrid);

    // Primary 10m Grid (bold cyan/slate lines every 10 meters)
    const mainGrid = new THREE.GridHelper(800, 80, 0x0284c7, 0x334155);
    mainGrid.position.y = 0.0;
    this.rulerGroup.add(mainGrid);

    // Ground plane receiver
    const floorGeo = new THREE.PlaneGeometry(1200, 1200);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x090d14,
      roughness: 0.9,
      metalness: 0.1
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI * 0.5;
    floor.position.y = -0.02;
    floor.receiveShadow = true;
    this.rulerGroup.add(floor);

    // 10-Meter Reference Rulers in front of each row
    Object.entries(this.classRows).forEach(([cat, def]) => {
      const rulerBar = this.create10MeterRulerBar(`10m [${def.name}]`);
      rulerBar.position.set(-15, 0.05, def.z - 12);
      this.rulerGroup.add(rulerBar);

      // Category Row Floor Label
      const labelSprite = this.createCategoryFloorLabel(def.name, def.color);
      labelSprite.position.set(-35, 1.5, def.z - 12);
      this.rulerGroup.add(labelSprite);
    });

    // Metric Axis Tick Mark Badges along Main Axis (every 20 meters from -160 to +160)
    for (let x = -160; x <= 160; x += 20) {
      if (x === 0) continue;
      const tick = this.createMetricAxisBadge(`${x > 0 ? '+' : ''}${x}m`);
      tick.position.set(x, 0.5, -20);
      this.rulerGroup.add(tick);
    }
  }

  create10MeterRulerBar(titleText) {
    const group = new THREE.Group();
    group.name = 'tenMeterRuler';

    // 10 meters long bar, 0.3m wide, 0.15m thick
    // Alternating 1-meter yellow & black safety stripes
    for (let i = 0; i < 10; i++) {
      const geo = new THREE.BoxGeometry(1.0, 0.12, 0.4);
      const isEven = i % 2 === 0;
      const mat = new THREE.MeshStandardMaterial({
        color: isEven ? 0xfacc15 : 0x1f2937,
        roughness: 0.4,
        metalness: 0.2
      });
      const segment = new THREE.Mesh(geo, mat);
      segment.position.set(i + 0.5, 0.06, 0);
      segment.receiveShadow = true;
      group.add(segment);
    }

    // Canvas label badge floating above ruler
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 64);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#facc15';
    ctx.strokeRect(2, 2, 252, 60);

    ctx.font = 'bold 24px monospace';
    ctx.fillStyle = '#facc15';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('◀ 10 METERS ▶', 128, 32);

    const tex = new THREE.CanvasTexture(canvas);
    const spriteMat = new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.set(4.0, 1.0, 1.0);
    sprite.position.set(5.0, 1.0, 0);
    group.add(sprite);

    return group;
  }

  createCategoryFloorLabel(text, colorHex) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    if (ctx.roundRect) ctx.roundRect(6, 6, 500, 84, 12);
    else ctx.fillRect(6, 6, 500, 84);
    ctx.fill();

    ctx.lineWidth = 4;
    ctx.strokeStyle = colorHex;
    ctx.stroke();

    ctx.font = 'bold 30px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = colorHex;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`ROW // ${text.toUpperCase()}`, 256, 48);

    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(10.0, 1.9, 1.0);
    return sprite;
  }

  createMetricAxisBadge(text) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 48;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(2, 132, 199, 0.8)';
    ctx.fillRect(0, 0, 128, 48);
    ctx.font = 'bold 22px monospace';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 64, 24);

    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.0, 0.75, 1.0);
    return sprite;
  }

  async loadAllModels() {
    const catalog = MODEL_CATALOG.models;
    const entries = Object.entries(catalog);
    this.stats.total = entries.length;

    // Group models by category
    const categorized = { fighter: [], bomber: [], tank: [], sam: [], ship: [] };

    entries.forEach(([id, config]) => {
      let cat = (config.category || 'tank').toLowerCase();
      if (cat === 'carrier' || cat === 'cruiser' || cat === 'destroyer' || cat === 'frigate' || cat === 'corvette') {
        cat = 'ship';
      }
      if (!categorized[cat]) categorized[cat] = [];
      categorized[cat].push({ id, config });
    });

    // Populate categories concurrently with Promise.all (each category loads sequentially)
    const catPromises = Object.entries(categorized).map(async ([cat, items]) => {
      const rowDef = this.classRows[cat];
      if (!rowDef) return;

      const count = items.length;
      const totalWidth = (count - 1) * rowDef.spacing;
      const startX = -totalWidth * 0.5;

      for (let i = 0; i < items.length; i++) {
        const { id, config } = items[i];
        const posX = startX + i * rowDef.spacing;
        const posZ = rowDef.z;

        await this.placeModelInLab(id, config, posX, posZ, cat);
        this.updateStatsUI();
      }
    });

    await Promise.all(catPromises);

    // Build the True Scale Comparison Trio (Fighter vs Bomber vs Ship)
    await this.setupScaleComparisonTrio();

    this.isAllLoaded = true;
    this.updateStatsUI();
  }

  async setupScaleComparisonTrio() {
    const trioGroup = new THREE.Group();
    trioGroup.name = 'scaleComparisonTrio';

    // 1. Label on the floor
    const labelSprite = this.createCategoryFloorLabel('True Scale: Fighter (15.7m) vs Bomber (54.1m) vs Warship (252m)', '#a855f7');
    labelSprite.position.set(40, 2.0, -85);
    labelSprite.scale.set(18.0, 3.2, 1.0);
    trioGroup.add(labelSprite);

    // 2. 10m reference ruler
    const ruler = this.create10MeterRulerBar('10m Reference');
    ruler.position.set(-60, 0.05, -85);
    trioGroup.add(ruler);

    // 3. F-35B Fighter (X = -50, Z = -60)
    const fighterInstance = modelLoader.createInstance('f-35', 'player') || modelLoader.createInstance('f-35b', 'player');
    if (fighterInstance) {
      const g = new THREE.Group();
      g.position.set(-50, 0, -60);
      g.add(fighterInstance);
      const b = new THREE.Box3().setFromObject(fighterInstance);
      fighterInstance.position.y -= b.min.y;
      const bHelper = new THREE.BoxHelper(fighterInstance, 0x38bdf8);
      g.add(bHelper);
      const card = this.createTrioCard('F-35B Lightning II', 'FIGHTER // Length: 15.7m, Span: 10.7m', '#38bdf8');
      card.position.set(0, (b.max.y - b.min.y) + 3.0, 0);
      g.add(card);
      trioGroup.add(g);
    }

    // 4. Tu-160 / B-52 Strategic Bomber (X = 0, Z = -60)
    const bomberInstance = modelLoader.createInstance('tu-160', 'player') || modelLoader.createInstance('b-52', 'player');
    if (bomberInstance) {
      const g = new THREE.Group();
      g.position.set(0, 0, -60);
      g.add(bomberInstance);
      const b = new THREE.Box3().setFromObject(bomberInstance);
      bomberInstance.position.y -= b.min.y;
      const bHelper = new THREE.BoxHelper(bomberInstance, 0xfbbf24);
      g.add(bHelper);
      const card = this.createTrioCard('Tu-160 Blackjack', 'BOMBER // Length: 54.1m, Span: 55.7m (>3x Fighter)', '#fbbf24');
      card.position.set(0, (b.max.y - b.min.y) + 4.0, 0);
      g.add(card);
      trioGroup.add(g);
    }

    // 5. Kirov Cruiser (X = 140, Z = -60)
    const shipInstance = modelLoader.createInstance('kirov-class_cruiser', 'player');
    if (shipInstance) {
      const g = new THREE.Group();
      g.position.set(140, 0, -60);
      g.add(shipInstance);
      const b = new THREE.Box3().setFromObject(shipInstance);
      shipInstance.position.y -= (b.min.y + 6.0); // Waterline
      const bHelper = new THREE.BoxHelper(shipInstance, 0x818cf8);
      g.add(bHelper);
      const card = this.createTrioCard('Kirov-class Battlecruiser', 'WARSHIP // Length: 252.0m, Beam: 28.5m (>16x Fighter)', '#818cf8');
      card.position.set(0, (b.max.y - b.min.y) + 5.0, 0);
      g.add(card);
      trioGroup.add(g);
    }

    this.modelsGroup.add(trioGroup);
  }

  createTrioCard(title, subtitle, colorHex) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 140;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(11, 17, 28, 0.94)';
    if (ctx.roundRect) ctx.roundRect(8, 8, 496, 124, 14);
    else ctx.fillRect(8, 8, 496, 124);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = colorHex;
    ctx.stroke();

    ctx.font = 'bold 26px "Segoe UI", Arial, monospace';
    ctx.fillStyle = colorHex;
    ctx.textAlign = 'center';
    ctx.fillText(title, 256, 48);

    ctx.font = '19px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(subtitle, 256, 92);

    const tex = new THREE.CanvasTexture(canvas);
    const spriteMat = new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.set(7.5, 2.0, 1.0);
    return sprite;
  }

  async placeModelInLab(id, config, posX, posZ, cat) {
    const group = new THREE.Group();
    group.name = `lab_unit_${id}`;
    group.position.set(posX, 0, posZ);

    let status = 'LOADING';
    let meshCount = 0;
    let triCount = config.triangles || 0;
    let size = new THREE.Vector3(1, 1, 1);
    let box = new THREE.Box3();
    let modelInstance = null;

    if (config.isPlaceholder) {
      status = 'FAILED';
      this.stats.failed++;
    } else {
      try {
        const template = await modelLoader.loadModel(id);
        if (template) {
          modelInstance = modelLoader.createInstance(id, 'player');
          if (modelInstance) {
            status = 'LOADED';
            this.stats.loaded++;

            if (!triCount) {
              modelInstance.traverse((child) => {
                if (child.isMesh && child.geometry) {
                  const geo = child.geometry;
                  triCount += geo.index ? geo.index.count / 3 : (geo.attributes.position ? geo.attributes.position.count / 3 : 0);
                }
              });
              triCount = Math.round(triCount);
            }
          } else {
            status = 'FAILED';
            this.stats.failed++;
          }
        } else {
          status = 'FAILED';
          this.stats.failed++;
        }
      } catch (e) {
        status = 'FAILED';
        this.stats.failed++;
      }
    }

    // If failed, instantiate procedural placeholder visual with red alert
    if (status === 'FAILED') {
      const dummyUnit = {
        id: `dummy_${id}`,
        type: cat === 'ship' ? 'ship' : (cat === 'sam' ? 'sam' : (cat === 'bomber' ? 'bomber' : (cat === 'fighter' ? 'fighter' : 'tank'))),
        team: 'enemy',
        modelId: id,
        variant: id,
        domain: cat === 'ship' ? 'sea' : (cat === 'fighter' || cat === 'bomber' ? 'air' : 'land')
      };
      modelInstance = new THREE.Group();
      const placeholder = createPlaceholderVisual(dummyUnit);
      modelInstance.add(placeholder);
      attachFailedModelLabel(modelInstance, id);
      triCount = 240;
    }

    group.add(modelInstance);

    // Compute exact world bounding box
    box.setFromObject(modelInstance);
    box.getSize(size);

    // Ground contact adjustment: ensure base touches Y=0, or waterline for ships
    const minY = box.min.y;
    const isShip = (cat === 'ship');
    const waterlineOffset = isShip ? (config.waterlineOffset || 0) : 0;
    modelInstance.position.y -= (minY + waterlineOffset);
    box.setFromObject(modelInstance);
    box.getSize(size);

    // Bounding Box Helper (Cyan if LOADED, Red if FAILED)
    const boxHelper = new THREE.BoxHelper(modelInstance, status === 'LOADED' ? 0x00e5ff : 0xff3344);
    boxHelper.name = `boxHelper_${id}`;
    boxHelper.visible = this.showBoundingBoxes;
    group.add(boxHelper);

    // For aircraft lacking separable gear nodes (F-15, F-16, F-18, etc.), highlight the integrated belly/wheel-well area
    const isAirCategory = (cat === 'fighter' || cat === 'bomber');
    const hasSepGear = Boolean(config.nodeMap?.landingGear && config.nodeMap.landingGear.length > 0);
    if (isAirCategory && !hasSepGear && modelInstance && status === 'LOADED') {
      const bellyHighlight = new THREE.BoxHelper(modelInstance, 0xf59e0b);
      bellyHighlight.name = `gearBellyHighlight_${id}`;
      bellyHighlight.visible = true;
      group.add(bellyHighlight);
    }

    // Floating Info Card Billboard
    const infoSprite = this.createModelInfoSprite(id, config, status, size, triCount);
    infoSprite.position.set(0, box.max.y + 2.8, 0);
    infoSprite.visible = this.showInfoCards;
    group.add(infoSprite);

    // Forward Arrow (+Z Nose Direction, Cyan) & Up Arrow (+Y Vertical, Yellow)
    const arrowLen = Math.max(size.z * 0.45, 4.0);
    const arrowOrigin = new THREE.Vector3(0, Math.max(size.y * 0.5, 1.0), size.z * 0.35);
    const forwardArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, 1),
      arrowOrigin,
      arrowLen,
      0x00ffcc,
      arrowLen * 0.25,
      arrowLen * 0.15
    );
    forwardArrow.name = `forwardArrow_${id}`;
    forwardArrow.visible = this.showOrientationArrows;
    group.add(forwardArrow);

    const upArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      arrowOrigin,
      arrowLen * 0.6,
      0xfacc15,
      arrowLen * 0.18,
      arrowLen * 0.12
    );
    upArrow.name = `upArrow_${id}`;
    upArrow.visible = this.showOrientationArrows;
    group.add(upArrow);

    this.modelsGroup.add(group);
    this.modelRegistry.set(id, {
      id,
      group,
      boxHelper,
      infoSprite,
      forwardArrow,
      upArrow,
      modelInstance,
      config,
      status,
      size,
      triCount,
      cat,
      posX,
      posZ
    });
  }

  createModelInfoSprite(id, config, status, size, triCount) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 200;
    const ctx = canvas.getContext('2d');

    const isLoaded = status === 'LOADED';
    const accentColor = isLoaded ? '#00e5ff' : '#ff4444';
    const statusBg = isLoaded ? 'rgba(0, 200, 80, 0.9)' : 'rgba(220, 20, 20, 0.95)';
    const statusText = isLoaded ? '✓ LOADED' : '✗ 404 NOT FOUND';

    // Background Card
    ctx.fillStyle = 'rgba(11, 17, 28, 0.94)';
    if (ctx.roundRect) ctx.roundRect(8, 8, 496, 184, 16);
    else ctx.fillRect(8, 8, 496, 184);
    ctx.fill();

    ctx.lineWidth = 4;
    ctx.strokeStyle = accentColor;
    ctx.stroke();

    // Top Header: ID & Country
    ctx.font = 'bold 28px "Segoe UI", Arial, monospace';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.fillText(`${id}`, 24, 46);

    // Status Pill
    ctx.fillStyle = statusBg;
    if (ctx.roundRect) ctx.roundRect(330, 20, 158, 36, 10);
    else ctx.fillRect(330, 20, 158, 36);
    ctx.fill();

    ctx.font = 'bold 18px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(statusText, 410, 44);

    // Separator line
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(24, 66);
    ctx.lineTo(488, 66);
    ctx.stroke();

    // Dimensions: Length, Wingspan, Height
    ctx.font = 'bold 22px monospace';
    ctx.fillStyle = '#38bdf8';
    ctx.textAlign = 'left';
    ctx.fillText(`L: ${size.z.toFixed(1)}m   W: ${size.x.toFixed(1)}m   H: ${size.y.toFixed(1)}m`, 24, 102);

    // Details: Class, Country, Triangles
    ctx.font = '19px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`Class: ${(config.category || 'unit').toUpperCase()} | Country: ${config.country || 'N/A'}`, 24, 136);

    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(`Polygons: ${triCount.toLocaleString()} tris | Scale: ${config.scale || 1.0}`, 24, 168);

    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    const spriteMat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
      fog: false
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.name = `infoSprite_${id}`;
    sprite.scale.set(6.4, 2.5, 1.0);
    return sprite;
  }

  buildUIOverlay() {
    const ui = document.createElement('div');
    ui.id = 'model-lab-ui';
    ui.style.cssText = `
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      user-select: none;
      z-index: 1000;
    `;

    ui.innerHTML = `
      <!-- Top Cyber HUD Header -->
      <div style="position: absolute; top: 16px; left: 20px; right: 20px; display: flex; justify-content: space-between; align-items: flex-start;">
        <div style="pointer-events: auto; background: rgba(15, 23, 42, 0.92); border: 1px solid #0284c7; border-radius: 12px; padding: 14px 20px; box-shadow: 0 8px 32px rgba(0, 0, 0, 0.6); backdrop-filter: blur(8px);">
          <div style="display: flex; align-items: center; gap: 12px;">
            <div style="width: 14px; height: 14px; background: #00e5ff; border-radius: 50%; box-shadow: 0 0 10px #00e5ff;"></div>
            <h1 style="margin: 0; font-size: 20px; font-weight: 800; color: #f8fafc; letter-spacing: 1px;">IRON HORIZON // MODEL LAB</h1>
            <span style="background: #0369a1; color: #e0f2fe; padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: bold;">3D ASSET INSPECTOR</span>
          </div>
          <div id="lab-stats-badge" style="margin-top: 8px; font-size: 13px; color: #94a3b8; font-family: monospace;">
            Loading models...
          </div>
        </div>

        <!-- Class Quick Jump Bar -->
        <div style="pointer-events: auto; display: flex; gap: 8px; background: rgba(15, 23, 42, 0.88); border: 1px solid #334155; border-radius: 10px; padding: 8px; backdrop-filter: blur(8px);">
          <button class="lab-nav-btn" data-cat="fighter" style="cursor: pointer; background: #1e293b; color: #38bdf8; border: 1px solid #0284c7; padding: 6px 12px; border-radius: 6px; font-weight: bold; font-size: 13px;">✈️ Fighters</button>
          <button class="lab-nav-btn" data-cat="bomber" style="cursor: pointer; background: #1e293b; color: #fbbf24; border: 1px solid #d97706; padding: 6px 12px; border-radius: 6px; font-weight: bold; font-size: 13px;">🚀 Bombers</button>
          <button class="lab-nav-btn" data-cat="tank" style="cursor: pointer; background: #1e293b; color: #4ade80; border: 1px solid #16a34a; padding: 6px 12px; border-radius: 6px; font-weight: bold; font-size: 13px;">🛡️ Tanks</button>
          <button class="lab-nav-btn" data-cat="sam" style="cursor: pointer; background: #1e293b; color: #f472b6; border: 1px solid #db2777; padding: 6px 12px; border-radius: 6px; font-weight: bold; font-size: 13px;">🎯 SAMs</button>
          <button class="lab-nav-btn" data-cat="ship" style="cursor: pointer; background: #1e293b; color: #818cf8; border: 1px solid #4f46e5; padding: 6px 12px; border-radius: 6px; font-weight: bold; font-size: 13px;">⚓ Navy Fleet</button>
          <button class="lab-nav-btn" data-cat="scale_trio" style="cursor: pointer; background: #6d28d9; color: #ffffff; border: 1px solid #8b5cf6; padding: 6px 14px; border-radius: 6px; font-weight: bold; font-size: 13px;">⚖️ True Scale Trio</button>
          <button id="btn-open-orientation-editor" style="cursor: pointer; background: #0d9488; color: #ffffff; border: 1px solid #14b8a6; padding: 6px 14px; border-radius: 6px; font-weight: bold; font-size: 13px; display: flex; align-items: center; gap: 4px;">🧭 Orientation Fixer</button>
          <button id="btn-open-hardpoint-editor" style="cursor: pointer; background: #0284c7; color: #ffffff; border: 1px solid #0369a1; padding: 6px 14px; border-radius: 6px; font-weight: bold; font-size: 13px; display: flex; align-items: center; gap: 4px;">🎯 Hardpoint Editor</button>
          <a href="/" style="text-decoration: none; background: #dc2626; color: #ffffff; padding: 6px 14px; border-radius: 6px; font-weight: bold; font-size: 13px; display: flex; align-items: center; gap: 4px;">⬅ Return to Battle</a>
        </div>
      </div>

      <!-- Left Tool Controls Dock -->
      <div style="position: absolute; bottom: 24px; left: 20px; pointer-events: auto; background: rgba(15, 23, 42, 0.92); border: 1px solid #334155; border-radius: 12px; padding: 14px 18px; display: flex; flex-direction: column; gap: 10px; box-shadow: 0 8px 32px rgba(0,0,0,0.6); backdrop-filter: blur(8px);">
        <div style="font-size: 12px; font-weight: 700; color: #64748b; letter-spacing: 0.5px;">VIEWPORT TOGGLES</div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button id="toggle-boxes" class="lab-toggle active" style="cursor: pointer; background: #0369a1; color: #ffffff; border: 1px solid #0284c7; padding: 6px 12px; border-radius: 6px; font-size: 13px;">[B] Bounding Box</button>
          <button id="toggle-wireframe" class="lab-toggle" style="cursor: pointer; background: #1e293b; color: #94a3b8; border: 1px solid #334155; padding: 6px 12px; border-radius: 6px; font-size: 13px;">[W] Wireframe</button>
          <button id="toggle-info" class="lab-toggle active" style="cursor: pointer; background: #0369a1; color: #ffffff; border: 1px solid #0284c7; padding: 6px 12px; border-radius: 6px; font-size: 13px;">[I] Info Badges</button>
          <button id="toggle-ruler" class="lab-toggle active" style="cursor: pointer; background: #0369a1; color: #ffffff; border: 1px solid #0284c7; padding: 6px 12px; border-radius: 6px; font-size: 13px;">[R] 10m Rulers</button>
          <button id="toggle-orient-arrows" class="lab-toggle active" style="cursor: pointer; background: #0369a1; color: #ffffff; border: 1px solid #0284c7; padding: 6px 12px; border-radius: 6px; font-size: 13px;">[N] Nose Arrows</button>
          <button id="toggle-rotate" class="lab-toggle" style="cursor: pointer; background: #1e293b; color: #94a3b8; border: 1px solid #334155; padding: 6px 12px; border-radius: 6px; font-size: 13px;">[Space] Rotate</button>
          <button id="toggle-orient-editor" class="lab-toggle" style="cursor: pointer; background: #1e293b; color: #00ffcc; border: 1px solid #0d9488; padding: 6px 12px; border-radius: 6px; font-size: 13px;">[O] Orient Fixer</button>
          <button id="toggle-hp-editor" class="lab-toggle" style="cursor: pointer; background: #1e293b; color: #38bdf8; border: 1px solid #0284c7; padding: 6px 12px; border-radius: 6px; font-size: 13px;">[H] Hardpoints</button>
        </div>

        <!-- Quick Jump to Model Dropdown -->
        <div style="margin-top: 6px; display: flex; align-items: center; gap: 8px;">
          <span style="font-size: 12px; color: #94a3b8; white-space: nowrap;">Focus Model:</span>
          <select id="lab-model-select" style="cursor: pointer; background: #0f172a; color: #e2e8f0; border: 1px solid #334155; padding: 5px 10px; border-radius: 6px; font-size: 13px; width: 100%;">
            <option value="">-- Select Model to Focus --</option>
          </select>
        </div>
      </div>

      <!-- Controls legend bottom right -->
      <div style="position: absolute; bottom: 24px; right: 20px; pointer-events: auto; background: rgba(15, 23, 42, 0.85); border: 1px solid #1e293b; border-radius: 10px; padding: 10px 14px; color: #94a3b8; font-size: 12px; line-height: 1.6;">
        <div><b>Left Click + Drag:</b> Orbit Camera</div>
        <div><b>Right Click + Drag:</b> Pan Viewport</div>
        <div><b>Scroll Wheel:</b> Zoom In/Out</div>
      </div>
    `;

    this.container.appendChild(ui);

    // Wire Category Jump Buttons
    ui.querySelectorAll('.lab-nav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const cat = btn.getAttribute('data-cat');
        this.focusCategory(cat);
      });
    });

    // Wire Toggles
    const boxBtn = ui.querySelector('#toggle-boxes');
    boxBtn.addEventListener('click', () => this.setToggleBoundingBoxes(!this.showBoundingBoxes, boxBtn));

    const wireBtn = ui.querySelector('#toggle-wireframe');
    wireBtn.addEventListener('click', () => this.setToggleWireframe(!this.showWireframe, wireBtn));

    const infoBtn = ui.querySelector('#toggle-info');
    infoBtn.addEventListener('click', () => this.setToggleInfoCards(!this.showInfoCards, infoBtn));

    const rulerBtn = ui.querySelector('#toggle-ruler');
    rulerBtn.addEventListener('click', () => this.setToggleRuler(!this.showRuler, rulerBtn));

    const arrowBtn = ui.querySelector('#toggle-orient-arrows');
    arrowBtn.addEventListener('click', () => this.setToggleOrientationArrows(!this.showOrientationArrows, arrowBtn));

    const rotBtn = ui.querySelector('#toggle-rotate');
    rotBtn.addEventListener('click', () => {
      this.autoRotate = !this.autoRotate;
      rotBtn.style.background = this.autoRotate ? '#0369a1' : '#1e293b';
      rotBtn.style.color = this.autoRotate ? '#ffffff' : '#94a3b8';
    });

    // Wire Model Select Dropdown
    const select = ui.querySelector('#lab-model-select');
    select.addEventListener('change', (e) => {
      const modelId = e.target.value;
      if (modelId) this.focusModel(modelId);
    });

    // Wire Orientation Editor Toggle Buttons
    const openOrientBtn = ui.querySelector('#btn-open-orientation-editor');
    const toggleOrientBtn = ui.querySelector('#toggle-orient-editor');
    const toggleOrient = () => {
      const currentSelected = select.value || 'f-35';
      if (this.orientationEditor.isActive) {
        this.orientationEditor.close();
        if (toggleOrientBtn) {
          toggleOrientBtn.style.background = '#1e293b';
          toggleOrientBtn.style.color = '#00ffcc';
        }
      } else {
        this.orientationEditor.open(currentSelected);
        if (toggleOrientBtn) {
          toggleOrientBtn.style.background = '#0d9488';
          toggleOrientBtn.style.color = '#ffffff';
        }
      }
    };
    if (openOrientBtn) openOrientBtn.addEventListener('click', toggleOrient);
    if (toggleOrientBtn) toggleOrientBtn.addEventListener('click', toggleOrient);

    // Wire Hardpoint Editor Toggle Buttons
    const openHpBtn = ui.querySelector('#btn-open-hardpoint-editor');
    const toggleHpBtn = ui.querySelector('#toggle-hp-editor');
    const toggleEditor = () => {
      const currentSelected = select.value || 'f-16';
      if (this.hardpointEditor.isActive) {
        this.hardpointEditor.close();
        if (toggleHpBtn) {
          toggleHpBtn.style.background = '#1e293b';
          toggleHpBtn.style.color = '#38bdf8';
        }
      } else {
        this.hardpointEditor.open(currentSelected);
        if (toggleHpBtn) {
          toggleHpBtn.style.background = '#0284c7';
          toggleHpBtn.style.color = '#ffffff';
        }
      }
    };
    if (openHpBtn) openHpBtn.addEventListener('click', toggleEditor);
    if (toggleHpBtn) toggleHpBtn.addEventListener('click', toggleEditor);
  }

  updateStatsUI() {
    const badge = document.getElementById('lab-stats-badge');
    if (badge) {
      badge.innerHTML = `
        TOTAL: <b style="color: #ffffff;">${this.stats.total}</b> &nbsp;|&nbsp;
        LOADED: <b style="color: #4ade80;">${this.stats.loaded}</b> &nbsp;|&nbsp;
        FAILED: <b style="color: #f87171;">${this.stats.failed}</b> &nbsp;|&nbsp;
        GRID: <b style="color: #38bdf8;">10m UNITS</b>
      `;
    }

    const select = document.getElementById('lab-model-select');
    if (select) {
      select.innerHTML = '<option value="">-- Select Model to Focus --</option>';
      const sortedKeys = Array.from(this.modelRegistry.keys()).sort();
      sortedKeys.forEach(id => {
        const item = this.modelRegistry.get(id);
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = `[${item.status === 'LOADED' ? '✓' : '✗'}] ${id} (${item.cat})`;
        select.appendChild(opt);
      });
    }
  }

  focusCategory(cat) {
    if (cat === 'scale_trio') {
      const targetPos = new THREE.Vector3(45, 18, -60);
      const camPos = new THREE.Vector3(45, 85, -220);
      this.smoothMoveCamera(camPos, targetPos);
      return;
    }

    const rowDef = this.classRows[cat];
    if (!rowDef) return;

    const targetPos = new THREE.Vector3(0, 15, rowDef.z);
    const camPos = new THREE.Vector3(0, 45, rowDef.z - (cat === 'ship' ? 140 : 70));

    this.smoothMoveCamera(camPos, targetPos);
  }

  focusModel(id) {
    const item = this.modelRegistry.get(id);
    if (!item) return;

    const targetPos = new THREE.Vector3(item.posX, item.size.y * 0.5, item.posZ);
    const dist = Math.max(item.size.z, item.size.x, 8) * 2.2;
    const camPos = new THREE.Vector3(item.posX, item.size.y + dist * 0.4, item.posZ - dist);

    this.smoothMoveCamera(camPos, targetPos);

    if (this.hardpointEditor && this.hardpointEditor.isActive) {
      this.hardpointEditor.open(id);
    }
  }

  smoothMoveCamera(targetCamPos, targetFocusPos) {
    const startCam = this.camera.position.clone();
    const startTarget = this.controls.target.clone();
    const duration = 800;
    const startTime = performance.now();

    const step = () => {
      const elapsed = performance.now() - startTime;
      const progress = Math.min(1.0, elapsed / duration);
      const ease = progress < 0.5 ? 2 * progress * progress : -1 + (4 - 2 * progress) * progress;

      this.camera.position.lerpVectors(startCam, targetCamPos, ease);
      this.controls.target.lerpVectors(startTarget, targetFocusPos, ease);

      if (progress < 1.0) {
        requestAnimationFrame(step);
      }
    };
    step();
  }

  setToggleBoundingBoxes(val, btn) {
    this.showBoundingBoxes = val;
    this.modelRegistry.forEach(item => {
      if (item.boxHelper) item.boxHelper.visible = val;
    });
    if (btn) {
      btn.style.background = val ? '#0369a1' : '#1e293b';
      btn.style.color = val ? '#ffffff' : '#94a3b8';
    }
  }

  setToggleWireframe(val, btn) {
    this.showWireframe = val;
    this.modelsGroup.traverse((child) => {
      if (child.isMesh && child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach(m => m.wireframe = val);
        } else {
          child.material.wireframe = val;
        }
      }
    });
    if (btn) {
      btn.style.background = val ? '#0369a1' : '#1e293b';
      btn.style.color = val ? '#ffffff' : '#94a3b8';
    }
  }

  setToggleInfoCards(val, btn) {
    this.showInfoCards = val;
    this.modelRegistry.forEach(item => {
      if (item.infoSprite) item.infoSprite.visible = val;
    });
    if (btn) {
      btn.style.background = val ? '#0369a1' : '#1e293b';
      btn.style.color = val ? '#ffffff' : '#94a3b8';
    }
  }

  setToggleRuler(val, btn) {
    this.showRuler = val;
    this.rulerGroup.visible = val;
    if (btn) {
      btn.style.background = val ? '#0369a1' : '#1e293b';
      btn.style.color = val ? '#ffffff' : '#94a3b8';
    }
  }

  setToggleOrientationArrows(val, btn) {
    this.showOrientationArrows = val;
    this.modelRegistry.forEach(item => {
      if (item.forwardArrow) item.forwardArrow.visible = val;
      if (item.upArrow) item.upArrow.visible = val;
    });
    if (btn) {
      btn.style.background = val ? '#0369a1' : '#1e293b';
      btn.style.color = val ? '#ffffff' : '#94a3b8';
    }
  }

  onKeyDown(e) {
    if (e.key === 'b' || e.key === 'B') {
      const btn = document.getElementById('toggle-boxes');
      this.setToggleBoundingBoxes(!this.showBoundingBoxes, btn);
    } else if (e.key === 'w' || e.key === 'W') {
      const btn = document.getElementById('toggle-wireframe');
      this.setToggleWireframe(!this.showWireframe, btn);
    } else if (e.key === 'i' || e.key === 'I') {
      const btn = document.getElementById('toggle-info');
      this.setToggleInfoCards(!this.showInfoCards, btn);
    } else if (e.key === 'r' || e.key === 'R') {
      const btn = document.getElementById('toggle-ruler');
      this.setToggleRuler(!this.showRuler, btn);
    } else if (e.key === 'n' || e.key === 'N') {
      const btn = document.getElementById('toggle-orient-arrows');
      this.setToggleOrientationArrows(!this.showOrientationArrows, btn);
    } else if (e.key === 'o' || e.key === 'O') {
      const select = document.getElementById('lab-model-select');
      const currentSelected = select?.value || 'f-35';
      const toggleOrientBtn = document.getElementById('toggle-orient-editor');
      if (this.orientationEditor.isActive) {
        this.orientationEditor.close();
        if (toggleOrientBtn) {
          toggleOrientBtn.style.background = '#1e293b';
          toggleOrientBtn.style.color = '#00ffcc';
        }
      } else {
        this.orientationEditor.open(currentSelected);
        if (toggleOrientBtn) {
          toggleOrientBtn.style.background = '#0d9488';
          toggleOrientBtn.style.color = '#ffffff';
        }
      }
    } else if (e.key === 'h' || e.key === 'H') {
      const select = document.getElementById('lab-model-select');
      const currentSelected = select?.value || 'f-16';
      const toggleHpBtn = document.getElementById('toggle-hp-editor');
      if (this.hardpointEditor.isActive) {
        this.hardpointEditor.close();
        if (toggleHpBtn) {
          toggleHpBtn.style.background = '#1e293b';
          toggleHpBtn.style.color = '#38bdf8';
        }
      } else {
        this.hardpointEditor.open(currentSelected);
        if (toggleHpBtn) {
          toggleHpBtn.style.background = '#0284c7';
          toggleHpBtn.style.color = '#ffffff';
        }
      }
    } else if (e.code === 'Space') {
      e.preventDefault();
      const btn = document.getElementById('toggle-rotate');
      this.autoRotate = !this.autoRotate;
      if (btn) {
        btn.style.background = this.autoRotate ? '#0369a1' : '#1e293b';
        btn.style.color = this.autoRotate ? '#ffffff' : '#94a3b8';
      }
    }
  }

  onWindowResize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  animate() {
    requestAnimationFrame(this.animate);

    if (this.autoRotate && this.controls) {
      this.controls.autoRotate = true;
      this.controls.autoRotateSpeed = 1.0;
    } else if (this.controls) {
      this.controls.autoRotate = false;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

/**
 * Global entry point to initialize Model Lab when ?lab=1 is present in URL.
 */
export function initModelLab(container) {
  return new ModelLab(container);
}