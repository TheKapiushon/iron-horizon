/**
 * Iron Horizon - Weapon Visuals & Hardpoint Mounting System
 * 
 * ARCHITECTURE & SCALING INVARIANT:
 * All weapon visuals are scaled according to data/weapon_dimensions.json using
 * the metersToLocal(meters, modelScale) helper, ensuring that weapon lengths
 * in world space (e.g. AIM-9 2.9m, AIM-120 3.7m, Mk 84 3.8m, Hydra pod 2.2m)
 * are ALWAYS physically exact, regardless of the aircraft model scale factor.
 */

import * as THREE from 'three';
import { metersToLocal, weaponDimensionsCatalog } from './modelConfig.js';
import { STORE_MAP, buildLoadoutMap } from './aircraftQA.mjs';

const weaponsData = weaponDimensionsCatalog?.weapons || {
  aim9: { length: 2.9, diameter: 0.127, span: 0.45 },
  aim120: { length: 3.7, diameter: 0.178, span: 0.53 },
  gbu12: { length: 3.3, diameter: 0.27, span: 0.46 },
  gbu31: { length: 3.8, diameter: 0.45, span: 0.64 },
  mk82: { length: 2.2, diameter: 0.27, span: 0.38 },
  mk84: { length: 3.8, diameter: 0.46, span: 0.64 },
  hydra70: { length: 2.2, diameter: 0.40, span: 0.40 },
  tomahawk: { length: 5.6, diameter: 0.52, span: 2.67 },
  harpoon: { length: 4.6, diameter: 0.34, span: 0.91 }
};

// Shared high-performance PBR materials for weapons and pylons
const pylonMat = new THREE.MeshStandardMaterial({
  color: 0x2e3846,
  roughness: 0.65,
  metalness: 0.35
});
const missileMat = new THREE.MeshStandardMaterial({
  color: 0xf1f5f9,
  roughness: 0.35,
  metalness: 0.25
});
const finMat = new THREE.MeshStandardMaterial({
  color: 0x334155,
  roughness: 0.5,
  metalness: 0.4
});
const yellowMat = new THREE.MeshStandardMaterial({
  color: 0xf59e0b,
  roughness: 0.4
});
const bombMat = new THREE.MeshStandardMaterial({
  color: 0x3d4a2d,
  roughness: 0.65,
  metalness: 0.2
});
const podMat = new THREE.MeshStandardMaterial({
  color: 0x475569,
  roughness: 0.45,
  metalness: 0.5
});
const tubeMat = new THREE.MeshBasicMaterial({
  color: 0x0f172a
});

/**
 * 1. AIM-9 Sidewinder (Heat-Seeking Short-Range AAM)
 * Real Dimensions: Length 2.9m, Diameter 0.127m (r=0.0635m), Fin Span 0.45m
 */
export function createAim9Mesh(modelScale = 1.0) {
  const m = new THREE.Group();
  m.name = 'mesh_aim9';
  const data = weaponsData.aim9 || { length: 2.9, diameter: 0.127, span: 0.45 };
  const length = data.length;
  const radius = data.diameter * 0.5;
  const span = data.span;

  // Missile Body Cylinder
  const bodyGeo = new THREE.CylinderGeometry(radius, radius, length * 0.88, 12);
  bodyGeo.rotateX(Math.PI * 0.5);
  const body = new THREE.Mesh(bodyGeo, missileMat);
  body.castShadow = true;
  m.add(body);

  // Optical Seeker Dome at Nose
  const noseGeo = new THREE.SphereGeometry(radius * 0.98, 10, 8);
  const noseMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.85 });
  const nose = new THREE.Mesh(noseGeo, noseMat);
  nose.position.set(0, 0, length * 0.44 + radius * 0.9);
  m.add(nose);

  // Yellow High-Explosive Warhead Identifier Band
  const bandGeo = new THREE.CylinderGeometry(radius * 1.02, radius * 1.02, 0.12, 12);
  bandGeo.rotateX(Math.PI * 0.5);
  const band = new THREE.Mesh(bandGeo, yellowMat);
  band.position.set(0, 0, length * 0.28);
  m.add(band);

  // Forward Steering Canards (4 crucifix fins)
  const canardW = span * 0.65;
  const c1 = new THREE.Mesh(new THREE.BoxGeometry(canardW, 0.012, 0.22), finMat);
  c1.position.set(0, 0, length * 0.32);
  m.add(c1);
  const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.012, canardW, 0.22), finMat);
  c2.position.set(0, 0, length * 0.32);
  m.add(c2);

  // Rear Stabilizer Wings with Rollerons (4 crucifix fins)
  const f1 = new THREE.Mesh(new THREE.BoxGeometry(span, 0.015, 0.38), finMat);
  f1.position.set(0, 0, -length * 0.34);
  m.add(f1);
  const f2 = new THREE.Mesh(new THREE.BoxGeometry(0.015, span, 0.38), finMat);
  f2.position.set(0, 0, -length * 0.34);
  m.add(f2);

  // Scale by metersToLocal so world length is exactly data.length meters
  m.scale.setScalar(metersToLocal(1.0, modelScale));
  m.userData = { weaponId: 'aim9', length, radius };
  return m;
}

/**
 * 2. AIM-120 AMRAAM (Active Radar Medium-Range AAM)
 * Real Dimensions: Length 3.7m, Diameter 0.178m (r=0.089m), Wing Span 0.53m
 */
export function createAim120Mesh(modelScale = 1.0) {
  const m = new THREE.Group();
  m.name = 'mesh_aim120';
  const data = weaponsData.aim120 || { length: 3.7, diameter: 0.178, span: 0.53 };
  const length = data.length;
  const radius = data.diameter * 0.5;
  const span = data.span;

  // Missile Body Cylinder
  const bodyGeo = new THREE.CylinderGeometry(radius, radius, length * 0.85, 12);
  bodyGeo.rotateX(Math.PI * 0.5);
  const body = new THREE.Mesh(bodyGeo, missileMat);
  body.castShadow = true;
  m.add(body);

  // Pointed Ceramic Radar Radome Nose
  const radomeLen = 0.55;
  const noseGeo = new THREE.ConeGeometry(radius, radomeLen, 12);
  noseGeo.rotateX(Math.PI * 0.5);
  const nose = new THREE.Mesh(noseGeo, missileMat);
  nose.position.set(0, 0, length * 0.425 + radomeLen * 0.5);
  m.add(nose);

  // Warhead Band
  const bandGeo = new THREE.CylinderGeometry(radius * 1.02, radius * 1.02, 0.14, 12);
  bandGeo.rotateX(Math.PI * 0.5);
  const band = new THREE.Mesh(bandGeo, yellowMat);
  band.position.set(0, 0, length * 0.22);
  m.add(band);

  // Mid-Body Cropped Delta Wings (4 crucifix wings)
  const mf1 = new THREE.Mesh(new THREE.BoxGeometry(span, 0.015, 0.48), finMat);
  mf1.position.set(0, 0, 0.05);
  m.add(mf1);
  const mf2 = new THREE.Mesh(new THREE.BoxGeometry(0.015, span, 0.48), finMat);
  mf2.position.set(0, 0, 0.05);
  m.add(mf2);

  // Tail Control Fins
  const tailSpan = span * 0.85;
  const tf1 = new THREE.Mesh(new THREE.BoxGeometry(tailSpan, 0.015, 0.35), finMat);
  tf1.position.set(0, 0, -length * 0.38);
  m.add(tf1);
  const tf2 = new THREE.Mesh(new THREE.BoxGeometry(0.015, tailSpan, 0.35), finMat);
  tf2.position.set(0, 0, -length * 0.38);
  m.add(tf2);

  m.scale.setScalar(metersToLocal(1.0, modelScale));
  m.userData = { weaponId: 'aim120', length, radius };
  return m;
}

/**
 * 3. Mk 84 2000lb Heavy Bomb / GBU-31 JDAM
 * Real Dimensions: Length 3.8m, Diameter 0.46m (r=0.23m), Tail Fin Span 0.64m
 */
export function createBomb2000Mesh(modelScale = 1.0) {
  const b = new THREE.Group();
  b.name = 'mesh_bomb_2000lb';
  const data = weaponsData.mk84 || { length: 3.8, diameter: 0.46, span: 0.64 };
  const length = data.length;
  const radius = data.diameter * 0.5;
  const span = data.span;

  // Streamlined Heavy Bomb Body
  const bodyGeo = new THREE.CylinderGeometry(radius, radius * 0.92, length * 0.72, 14);
  bodyGeo.rotateX(Math.PI * 0.5);
  const body = new THREE.Mesh(bodyGeo, bombMat);
  body.castShadow = true;
  b.add(body);

  // Ogive Nose
  const noseGeo = new THREE.SphereGeometry(radius, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  noseGeo.rotateX(Math.PI * 0.5);
  const nose = new THREE.Mesh(noseGeo, bombMat);
  nose.position.set(0, 0, length * 0.36);
  b.add(nose);

  // Mechanical Nose Fuze
  const fuzeGeo = new THREE.ConeGeometry(0.06, 0.18, 8);
  fuzeGeo.rotateX(Math.PI * 0.5);
  const fuze = new THREE.Mesh(fuzeGeo, finMat);
  fuze.position.set(0, 0, length * 0.36 + radius + 0.09);
  b.add(fuze);

  // High-Explosive Yellow Identification Band
  const bandGeo = new THREE.TorusGeometry(radius * 0.98, 0.025, 6, 16);
  const band = new THREE.Mesh(bandGeo, yellowMat);
  band.position.set(0, 0, length * 0.25);
  b.add(band);

  // Box Tail Fins (Cruciform)
  const f1 = new THREE.Mesh(new THREE.BoxGeometry(span, 0.02, 0.65), finMat);
  f1.position.set(0, 0, -length * 0.36);
  b.add(f1);
  const f2 = new THREE.Mesh(new THREE.BoxGeometry(0.02, span, 0.65), finMat);
  f2.position.set(0, 0, -length * 0.36);
  b.add(f2);

  b.scale.setScalar(metersToLocal(1.0, modelScale));
  b.userData = { weaponId: 'mk84', length, radius };
  return b;
}

/**
 * 4. Mk 82 500lb General Purpose Bomb / GBU-12 Paveway
 * Real Dimensions: Length 2.2m, Diameter 0.27m (r=0.135m), Fin Span 0.38m
 */
export function createBomb500Mesh(modelScale = 1.0) {
  const b = new THREE.Group();
  b.name = 'mesh_bomb_500lb';
  const data = weaponsData.mk82 || { length: 2.2, diameter: 0.27, span: 0.38 };
  const length = data.length;
  const radius = data.diameter * 0.5;
  const span = data.span;

  const bodyGeo = new THREE.CylinderGeometry(radius, radius * 0.90, length * 0.70, 12);
  bodyGeo.rotateX(Math.PI * 0.5);
  const body = new THREE.Mesh(bodyGeo, bombMat);
  body.castShadow = true;
  b.add(body);

  const noseGeo = new THREE.SphereGeometry(radius, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
  noseGeo.rotateX(Math.PI * 0.5);
  const nose = new THREE.Mesh(noseGeo, bombMat);
  nose.position.set(0, 0, length * 0.35);
  b.add(nose);

  const fuzeGeo = new THREE.ConeGeometry(0.04, 0.14, 8);
  fuzeGeo.rotateX(Math.PI * 0.5);
  const fuze = new THREE.Mesh(fuzeGeo, finMat);
  fuze.position.set(0, 0, length * 0.35 + radius + 0.07);
  b.add(fuze);

  const bandGeo = new THREE.TorusGeometry(radius * 0.98, 0.018, 6, 14);
  const band = new THREE.Mesh(bandGeo, yellowMat);
  band.position.set(0, 0, length * 0.22);
  b.add(band);

  const f1 = new THREE.Mesh(new THREE.BoxGeometry(span, 0.016, 0.45), finMat);
  f1.position.set(0, 0, -length * 0.35);
  b.add(f1);
  const f2 = new THREE.Mesh(new THREE.BoxGeometry(0.016, span, 0.45), finMat);
  f2.position.set(0, 0, -length * 0.35);
  b.add(f2);

  b.scale.setScalar(metersToLocal(1.0, modelScale));
  b.userData = { weaponId: 'mk82', length, radius };
  return b;
}

/**
 * 5. Hydra 70 19-Tube Rocket Pod
 * Real Dimensions: Length 2.2m, Diameter 0.40m (r=0.20m)
 */
export function createRocketPodMesh(modelScale = 1.0) {
  const pod = new THREE.Group();
  pod.name = 'mesh_rocket_pod';
  const data = weaponsData.hydra70 || { length: 2.2, diameter: 0.40, span: 0.40 };
  const length = data.length;
  const radius = data.diameter * 0.5;

  // Cylindrical Launcher Pod Body
  const bodyGeo = new THREE.CylinderGeometry(radius, radius, length * 0.85, 14);
  bodyGeo.rotateX(Math.PI * 0.5);
  const body = new THREE.Mesh(bodyGeo, podMat);
  body.castShadow = true;
  pod.add(body);

  // Front Faceplate with Tube Openings
  const faceGeo = new THREE.CircleGeometry(radius * 0.98, 14);
  faceGeo.rotateY(Math.PI);
  const faceMesh = new THREE.Mesh(faceGeo, tubeMat);
  faceMesh.position.set(0, 0, length * 0.425 + 0.005);
  pod.add(faceMesh);

  // Front Aerodynamic Bezel Ring
  const ringGeo = new THREE.TorusGeometry(radius * 0.96, 0.025, 6, 16);
  const ring = new THREE.Mesh(ringGeo, finMat);
  ring.position.set(0, 0, length * 0.425);
  pod.add(ring);

  // Rear Aerodynamic Tapered Cone
  const tailGeo = new THREE.ConeGeometry(radius, length * 0.15, 14);
  tailGeo.rotateX(-Math.PI * 0.5);
  const tail = new THREE.Mesh(tailGeo, podMat);
  tail.position.set(0, 0, -length * 0.425 - length * 0.075);
  pod.add(tail);

  pod.scale.setScalar(metersToLocal(1.0, modelScale));
  pod.userData = { weaponId: 'hydra70', length, radius };
  return pod;
}

/**
 * 6. Cruise Missile (Tomahawk BGM-109 / Kalibr)
 * Real Dimensions: Length 5.6m, Diameter 0.52m (r=0.26m), Wing Span 2.67m
 */
export function createTomahawkMesh(modelScale = 1.0) {
  const m = new THREE.Group();
  m.name = 'mesh_tomahawk';
  const data = weaponsData.tomahawk || { length: 5.6, diameter: 0.52, span: 2.67 };
  const length = data.length;
  const radius = data.diameter * 0.5;
  const span = data.span;

  // Slender Cruise Missile Fuselage
  const bodyGeo = new THREE.CylinderGeometry(radius, radius, length * 0.82, 14);
  bodyGeo.rotateX(Math.PI * 0.5);
  const body = new THREE.Mesh(bodyGeo, missileMat);
  body.castShadow = true;
  m.add(body);

  // Rounded Nose Radome
  const noseGeo = new THREE.SphereGeometry(radius, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
  noseGeo.rotateX(Math.PI * 0.5);
  const nose = new THREE.Mesh(noseGeo, missileMat);
  nose.position.set(0, 0, length * 0.41);
  m.add(nose);

  // Deployed Straight High-Aspect Cruise Wings
  const wingGeo = new THREE.BoxGeometry(span, 0.03, 0.45);
  const wing = new THREE.Mesh(wingGeo, finMat);
  wing.position.set(0, radius * 0.25, 0.1);
  m.add(wing);

  // Tail Control Fins
  const tf1 = new THREE.Mesh(new THREE.BoxGeometry(radius * 3.2, 0.025, 0.55), finMat);
  tf1.position.set(0, 0, -length * 0.38);
  m.add(tf1);
  const tf2 = new THREE.Mesh(new THREE.BoxGeometry(0.025, radius * 3.2, 0.55), finMat);
  tf2.position.set(0, 0, -length * 0.38);
  m.add(tf2);

  m.scale.setScalar(metersToLocal(1.0, modelScale));
  m.userData = { weaponId: 'tomahawk', length, radius };
  return m;
}

/**
 * 7. Anti-Ship Missile (Harpoon RGM-84 / Kh-35)
 * Real Dimensions: Length 4.6m, Diameter 0.34m (r=0.17m), Wing Span 0.91m
 */
export function createHarpoonMesh(modelScale = 1.0) {
  const m = new THREE.Group();
  m.name = 'mesh_harpoon';
  const data = weaponsData.harpoon || { length: 4.6, diameter: 0.34, span: 0.91 };
  const length = data.length;
  const radius = data.diameter * 0.5;
  const span = data.span;

  const bodyGeo = new THREE.CylinderGeometry(radius, radius, length * 0.80, 14);
  bodyGeo.rotateX(Math.PI * 0.5);
  const body = new THREE.Mesh(bodyGeo, missileMat);
  body.castShadow = true;
  m.add(body);

  const noseGeo = new THREE.ConeGeometry(radius, 0.65, 12);
  noseGeo.rotateX(Math.PI * 0.5);
  const nose = new THREE.Mesh(noseGeo, missileMat);
  nose.position.set(0, 0, length * 0.40 + 0.325);
  m.add(nose);

  const wf1 = new THREE.Mesh(new THREE.BoxGeometry(span, 0.02, 0.50), finMat);
  wf1.position.set(0, 0, 0.15);
  m.add(wf1);
  const wf2 = new THREE.Mesh(new THREE.BoxGeometry(0.02, span, 0.50), finMat);
  wf2.position.set(0, 0, 0.15);
  m.add(wf2);

  const tf1 = new THREE.Mesh(new THREE.BoxGeometry(span * 0.75, 0.02, 0.40), finMat);
  tf1.position.set(0, 0, -length * 0.38);
  m.add(tf1);
  const tf2 = new THREE.Mesh(new THREE.BoxGeometry(0.02, span * 0.75, 0.40), finMat);
  tf2.position.set(0, 0, -length * 0.38);
  m.add(tf2);

  m.scale.setScalar(metersToLocal(1.0, modelScale));
  m.userData = { weaponId: 'harpoon', length, radius };
  return m;
}

/**
 * Creates visual pylons and mounted weapons for aircraft.
 * Hierarchy:
 *   fighterHardpoints (scaled model space)
 *     ├── hardpointNode (e.g. hp_wing_l_out, positioned at metersToLocal(offset))
 *     │     ├── pylonMesh (pylon bracket flush under surface)
 *     │     └── weaponMesh (scaled via metersToLocal(1.0, modelScale))
 *
 * @param {Object} [unitSpec]
 * @param {number} [modelScale=1.0]
 * @returns {THREE.Group}
 */
/**
 * 8. R-73 Archer (Short-Range Infrared AAM - Russian)
 * Real Dimensions: Length 2.9m, Diameter 0.17m, Fin Span 0.51m
 */
export function createR73Mesh(modelScale = 1.0) {
  const m = new THREE.Group();
  m.name = 'mesh_r73';
  const data = weaponsData.r73 || { length: 2.9, diameter: 0.17, span: 0.51 };
  const length = data.length;
  const radius = data.diameter * 0.5;
  const span = data.span;

  // Missile Body Cylinder
  const bodyGeo = new THREE.CylinderGeometry(radius, radius, length * 0.88, 12);
  bodyGeo.rotateX(Math.PI * 0.5);
  const body = new THREE.Mesh(bodyGeo, missileMat);
  body.castShadow = true;
  m.add(body);

  // Seeker Dome
  const noseGeo = new THREE.SphereGeometry(radius * 0.98, 10, 8);
  const nose = new THREE.Mesh(noseGeo, finMat);
  nose.position.set(0, 0, length * 0.44);
  m.add(nose);

  // Forward canards
  const canardGeo = new THREE.BoxGeometry(span * 0.55, 0.015, 0.22);
  const c1 = new THREE.Mesh(canardGeo, finMat);
  c1.position.set(0, 0, length * 0.32);
  m.add(c1);
  const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.015, span * 0.55, 0.22), finMat);
  c2.position.set(0, 0, length * 0.32);
  m.add(c2);

  // Rear control fins
  const finGeoX = new THREE.BoxGeometry(span, 0.02, 0.42);
  const f1 = new THREE.Mesh(finGeoX, finMat);
  f1.position.set(0, 0, -length * 0.38);
  m.add(f1);
  const finGeoY = new THREE.BoxGeometry(0.02, span, 0.42);
  const f2 = new THREE.Mesh(finGeoY, finMat);
  f2.position.set(0, 0, -length * 0.38);
  m.add(f2);

  m.scale.setScalar(metersToLocal(1.0, modelScale));
  m.userData = { weaponId: 'r73', length, radius };
  return m;
}

/**
 * 9. R-77 Adder (Medium-Range Active Radar AAM - Russian)
 * Real Dimensions: Length 3.6m, Diameter 0.20m, Grid Fin Span 0.42m
 */
export function createR77Mesh(modelScale = 1.0) {
  const m = new THREE.Group();
  m.name = 'mesh_r77';
  const data = weaponsData.r77 || { length: 3.6, diameter: 0.20, span: 0.42 };
  const length = data.length;
  const radius = data.diameter * 0.5;
  const span = data.span;

  // Main Cylinder
  const bodyGeo = new THREE.CylinderGeometry(radius, radius, length * 0.88, 12);
  bodyGeo.rotateX(Math.PI * 0.5);
  const body = new THREE.Mesh(bodyGeo, missileMat);
  body.castShadow = true;
  m.add(body);

  // Radome Conical Nose
  const noseGeo = new THREE.ConeGeometry(radius, 0.45, 12);
  noseGeo.rotateX(Math.PI * 0.5);
  const nose = new THREE.Mesh(noseGeo, finMat);
  nose.position.set(0, 0, length * 0.44 + 0.225);
  m.add(nose);

  // Mid-body strakes
  const midFin1 = new THREE.Mesh(new THREE.BoxGeometry(span * 0.5, 0.015, 0.85), finMat);
  midFin1.position.set(0, 0, 0.15);
  m.add(midFin1);
  const midFin2 = new THREE.Mesh(new THREE.BoxGeometry(0.015, span * 0.5, 0.85), finMat);
  midFin2.position.set(0, 0, 0.15);
  m.add(midFin2);

  // Rear Grid Fins
  const gridMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 });
  const rearFin1 = new THREE.Mesh(new THREE.BoxGeometry(span, 0.04, 0.28), gridMat);
  rearFin1.position.set(0, 0, -length * 0.40);
  m.add(rearFin1);
  const rearFin2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, span, 0.28), gridMat);
  rearFin2.position.set(0, 0, -length * 0.40);
  m.add(rearFin2);

  m.scale.setScalar(metersToLocal(1.0, modelScale));
  m.userData = { weaponId: 'r77', length, radius };
  return m;
}

/**
 * 10. Heavy SAM / Naval Surface-to-Air Missile (S-400 48N6 / MIM-104 Patriot)
 * Real Dimensions: Length 7.5m, Diameter 0.52m
 */
export function createSamMissileMesh(modelScale = 1.0) {
  const m = new THREE.Group();
  m.name = 'mesh_sam_missile';
  const length = 7.5;
  const radius = 0.26;
  const span = 0.85;

  const bodyGeo = new THREE.CylinderGeometry(radius, radius, length * 0.88, 12);
  bodyGeo.rotateX(Math.PI * 0.5);
  const body = new THREE.Mesh(bodyGeo, missileMat);
  body.castShadow = true;
  m.add(body);

  const noseGeo = new THREE.ConeGeometry(radius, 0.85, 12);
  noseGeo.rotateX(Math.PI * 0.5);
  const nose = new THREE.Mesh(noseGeo, finMat);
  nose.position.set(0, 0, length * 0.44 + 0.425);
  m.add(nose);

  const finX = new THREE.Mesh(new THREE.BoxGeometry(span, 0.03, 0.75), finMat);
  finX.position.set(0, 0, -length * 0.40);
  m.add(finX);
  const finY = new THREE.Mesh(new THREE.BoxGeometry(0.03, span, 0.75), finMat);
  finY.position.set(0, 0, -length * 0.40);
  m.add(finY);

  m.scale.setScalar(metersToLocal(1.0, modelScale));
  m.userData = { weaponId: 'sam_missile', length, radius };
  return m;
}

/**
 * Store family -> concrete mesh factory. Every family is built at its real size
 * (metersToLocal(1.0, modelScale)) so the mounted store is always life-size.
 */
const STORE_VISUALS = {
  aam_short: (modelScale, isRussian) => (isRussian ? createR73Mesh(modelScale) : createAim9Mesh(modelScale)),
  aam_medium: (modelScale, isRussian) => (isRussian ? createR77Mesh(modelScale) : createAim120Mesh(modelScale)),
  rocket_pod: (modelScale) => createRocketPodMesh(modelScale),
  bomb_500: (modelScale) => createBomb500Mesh(modelScale),
  bomb_2000: (modelScale) => createBomb2000Mesh(modelScale),
  cruise: (modelScale) => createTomahawkMesh(modelScale),
  anti_ship: (modelScale) => createHarpoonMesh(modelScale)
};

/**
 * Builds the mesh for the store id selected in the loadout (data/weapons.json),
 * with the real radius taken from weapon_dimensions.json so the store rests on
 * its pylon instead of floating or sinking into it.
 * Returns null when the store family has no visual (AA gun, ECM pod, or unknown id)
 * so the caller can fall back to the station classification.
 */
function createStoreVisual(weaponId, modelScale, isRussian) {
  if (!weaponId) return null;
  const entry = STORE_MAP[weaponId];
  const factory = entry && STORE_VISUALS[entry.store];
  if (!factory) return null;
  const mesh = factory(modelScale, isRussian);
  if (!mesh) return null;
  const dims = entry.dims ? weaponDimensionsCatalog?.weapons?.[entry.dims] : null;
  const radius = dims && dims.diameter ? dims.diameter * 0.5 : 0.09;
  return { mesh, radius, store: entry.store };
}

/**
 * Creates visual pylons, internal bays, and mounted weapons for aircraft, ships, tanks, and SAMs.
 * 
 * INVARIANT RULES:
 * 1. Hardpoints are positioned in model-local coordinates via metersToLocal.
 * 2. Weapon visuals are children of their hardpoint and scaled via metersToLocal(1.0, modelScale).
 * 3. Empty hardpoints show NOTHING (weaponVisual = null).
 * 4. Internal bays (B-52, B-2, B-1B, Tu-160, F-22, F-35) have no external pylon and are
 *    hidden inside until bay doors open. Bombers carry only bombs.
 * 5. Ships have deck missile cells; tanks have gun muzzle; SAMs have launcher tubes.
 *
 * @param {Object} [unitSpec]
 * @param {number} [modelScale=1.0]
 * @param {Object} [options={}]
 * @returns {THREE.Group}
 */
export function createFighterHardpointsVisual(unitSpec = null, modelScale = 1.0, options = {}) {
  const hpGroup = new THREE.Group();
  hpGroup.name = 'fighterHardpoints';

  const hardpoints = (options.hardpoints && options.hardpoints.length > 0)
    ? options.hardpoints
    : ((unitSpec && unitSpec.hardpoints) || []);

  if (hardpoints.length === 0) return hpGroup;

  const loadoutMode = options.loadoutMode || 'full'; // 'full', 'partial', 'empty'
  // The loadout the player selected decides WHICH store sits on each station.
  const loadoutMap = options.loadoutMap || (options.loadoutMode ? null : buildLoadoutMap(unitSpec));
  const isRussianAirframe = Boolean(unitSpec && (unitSpec.country === 'Russia' || unitSpec.faction === 'russia' ||
    (unitSpec.id && (unitSpec.id.includes('su-') || unitSpec.id.includes('mig-') || unitSpec.id.includes('tu-')))));
  const isBomber = (unitSpec && (unitSpec.category === 'bomber' || unitSpec.type === 'bomber' || (unitSpec.id && unitSpec.id.includes('b-')) || (unitSpec.id && unitSpec.id.includes('tu-'))));
  const isStealth = (unitSpec && (unitSpec.id === 'f-22' || unitSpec.id === 'f-35' || unitSpec.id === 'su-57' || unitSpec.id === 'b-2'));

  for (const hp of hardpoints) {
    const mountType = hp.mountType || (hp.type === 'gun' ? 'turret' : (hp.type === 'bay' ? 'internal_bay' : 'external_pylon'));

    // Gun / Turret mount (internal gun, tank muzzle, naval main gun)
    if (mountType === 'turret' || hp.type === 'gun' || hp.id === 'hp_internal_gun' || hp.id === 'gun_main') {
      const gunNode = new THREE.Group();
      gunNode.name = hp.id;
      gunNode.userData = { hardpoint: hp, mountType: 'turret' };
      const ox = (hp.localPosition ? hp.localPosition.x : (hp.offset ? hp.offset.x : 0));
      const oy = (hp.localPosition ? hp.localPosition.y : (hp.offset ? hp.offset.y : 0));
      const oz = (hp.localPosition ? hp.localPosition.z : (hp.offset ? hp.offset.z : 0));
      gunNode.position.set(
        metersToLocal(ox, modelScale),
        metersToLocal(oy, modelScale),
        metersToLocal(oz, modelScale)
      );
      if (hp.localOrientation || hp.rotation) {
        const rot = hp.localOrientation || hp.rotation;
        gunNode.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
      }

      const gunAnchor = new THREE.Group();
      gunAnchor.name = `weapon_${hp.id}`;
      gunNode.add(gunAnchor);
      hpGroup.add(gunNode);
      continue;
    }

    const ox = (hp.localPosition ? hp.localPosition.x : (hp.offset ? hp.offset.x : 0));
    const oy = (hp.localPosition ? hp.localPosition.y : (hp.offset ? hp.offset.y : 0));
    const oz = (hp.localPosition ? hp.localPosition.z : (hp.offset ? hp.offset.z : 0));
    const pylonH = hp.pylonHeight !== undefined ? hp.pylonHeight : 0.12;

    const hpNode = new THREE.Group();
    hpNode.name = hp.id;
    hpNode.userData = { hardpoint: hp, mountType };
    hpNode.position.set(
      metersToLocal(ox, modelScale),
      metersToLocal(oy, modelScale),
      metersToLocal(oz, modelScale)
    );
    if (hp.localOrientation || hp.rotation) {
      const rot = hp.localOrientation || hp.rotation;
      hpNode.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
    }

    const isCenterline = hp.id === 'hp_fuselage_c' || hp.id.includes('fuselage') || hp.id.includes('belly') || hp.id.includes('bay');
    const isOutboard = hp.id.includes('outboard') || hp.id.includes('tip') || hp.id.endsWith('_out') || hp.id.includes('_out_') || hp.id.includes('station_1') || hp.id.includes('station_9') || hp.id.includes('station_12');
    const isInboard = !isOutboard && (hp.id.includes('inboard') || hp.id.endsWith('_in') || hp.id.includes('_in_') || hp.id.includes('station_3') || hp.id.includes('station_7') || hp.id.includes('station_10'));

    // 1. Aerodynamic mounting pylon bracket (ONLY for external pylons!)
    if (mountType === 'external_pylon') {
      const pylonW = isCenterline ? 0.12 : (isOutboard ? 0.05 : 0.08);
      const pylonL = isCenterline ? 1.6 : (isOutboard ? 0.95 : 1.3);

      const pylonGeo = new THREE.BoxGeometry(pylonW, pylonH, pylonL);
      const pylonMesh = new THREE.Mesh(pylonGeo, pylonMat);
      pylonMesh.name = `pylon_${hp.id}`;
      pylonMesh.scale.setScalar(metersToLocal(1.0, modelScale));
      pylonMesh.position.set(0, metersToLocal(-pylonH * 0.5, modelScale), 0);
      pylonMesh.castShadow = true;
      hpNode.add(pylonMesh);
    } else if (mountType === 'vls_cell') {
      // Flush VLS armored hatch collar on deck
      const collarGeo = new THREE.BoxGeometry(1.4, 0.12, 1.4);
      const collarMesh = new THREE.Mesh(collarGeo, pylonMat);
      collarMesh.name = `collar_${hp.id}`;
      collarMesh.scale.setScalar(metersToLocal(1.0, modelScale));
      hpNode.add(collarMesh);
    } else if (mountType === 'launcher_tube') {
      // SAM missile launch canister tube: Authentic canisters are part of the model mesh.
      // Zero procedural cylinders are created to prevent duplicate overlapping objects.
    }

    // 2. Determine whether this hardpoint is loaded with a weapon
    let isLoaded = false;
    let assignedWeaponType = null;

    if (loadoutMap && loadoutMap[hp.id] !== undefined) {
      if (loadoutMap[hp.id] !== null && loadoutMap[hp.id] !== 'empty') {
        isLoaded = true;
        assignedWeaponType = loadoutMap[hp.id];
      }
    } else if (loadoutMode === 'full') {
      isLoaded = true;
    } else if (loadoutMode === 'partial') {
      // Partial loadout rules:
      // Fighters: wingtips only; inboard and belly are clean/empty
      // Stealth: internal bay only; external ferry pylons are clean/empty
      // Bombers: forward internal bay only; aft bay and external wings are empty
      if (isBomber) {
        isLoaded = (hp.id === 'hp_bay_fwd' || hp.id === 'hp_bay_l' || hp.id === 'hp_bay_mid');
      } else if (isStealth) {
        isLoaded = (mountType === 'internal_bay' && (hp.id === 'hp_fuselage_c' || hp.id.includes('bay')));
      } else {
        isLoaded = isOutboard;
      }
    } else if (loadoutMode === 'empty') {
      isLoaded = false;
    }

    // 3. Attach Weapon Visual (if loaded). Empty hardpoints show NOTHING!
    if (isLoaded) {
      let weaponVisual = null;
      let weaponRadius = 0.08;

      if (mountType === 'internal_bay') {
        // Bombers carry ONLY bombs
        const bayGroup = new THREE.Group();
        bayGroup.name = `weapon_${hp.id}`;
        bayGroup.userData = { isInternalBay: true, hasAmmo: true };

        const b2000 = createBomb2000Mesh(modelScale);
        b2000.position.set(0, 0, 0);
        bayGroup.add(b2000);
        weaponVisual = bayGroup;
        weaponRadius = 0.23;

        // Internal bay weapons are concealed inside fuselage until doors open
        weaponVisual.visible = (options.doorsOpen === true);
      } else if (mountType === 'vls_cell') {
        // Naval VLS missile (Tomahawk or Harpoon)
        const isCruise = hp.id.includes('bow') || hp.id.includes('vls');
        weaponVisual = isCruise ? createTomahawkMesh(modelScale) : createHarpoonMesh(modelScale);
        weaponVisual.userData = { isVls: true, hasAmmo: true };
        weaponRadius = 0.26;
      } else if (mountType === 'launcher_tube') {
        // SAM missile slots: In accordance with authentic missile doctrine, sealed canisters
        // (S-400, Patriot) do not display exposed missile meshes at rest.
        // The missile appears only when it emerges from the canister tube mouth upon launch.
        weaponVisual = null;
      } else {
        // External Pylon Stations — mount the store the loadout selected.
        const store = createStoreVisual(assignedWeaponType, modelScale, isRussianAirframe);
        if (store) {
          weaponVisual = store.mesh;
          weaponRadius = store.radius;
        } else if (isOutboard) {
          // Outboard rail: AIM-9 or R-73
          weaponVisual = isRussianAirframe ? createR73Mesh(modelScale) : createAim9Mesh(modelScale);
          weaponRadius = 0.0635;
        } else if (isInboard) {
          // Inboard pylon: AIM-120 or R-77
          weaponVisual = isRussianAirframe ? createR77Mesh(modelScale) : createAim120Mesh(modelScale);
          weaponRadius = 0.089;
        } else if (isCenterline) {
          const bellyGroup = new THREE.Group();
          bellyGroup.name = `weapon_${hp.id}`;
          const b2000 = createBomb2000Mesh(modelScale);
          b2000.position.set(0, metersToLocal(-0.23, modelScale), 0);
          bellyGroup.add(b2000);
          weaponVisual = bellyGroup;
          weaponRadius = 0.23;
        }
      }

      if (weaponVisual) {
        weaponVisual.name = `weapon_${hp.id}`;
        if (mountType === 'external_pylon') {
          weaponVisual.position.set(0, metersToLocal(-pylonH - weaponRadius, modelScale), 0);
        } else {
          weaponVisual.position.set(0, 0, 0);
        }
        hpNode.add(weaponVisual);
      }
    }

    hpGroup.add(hpNode);
  }

  return hpGroup;
}
