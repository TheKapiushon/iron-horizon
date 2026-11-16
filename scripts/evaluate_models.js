import fs from 'fs';
import path from 'path';

const data = JSON.parse(fs.readFileSync('scripts/detailed_model_audit.json'));

// Real-world military dimensions database (Length x Width x Height in meters)
const realWorldRef = {
  // Aircraft Russia
  'tu-160.glb': { name: 'Tupolev Tu-160 Blackjack', type: 'Bomber', l: 54.1, w: 55.7, h: 13.1 },
  'tu-22.glb': { name: 'Tupolev Tu-22M3 Backfire', type: 'Bomber', l: 42.4, w: 34.28, h: 11.05 },
  'tu-95.glb': { name: 'Tupolev Tu-95 Bear', type: 'Bomber', l: 46.2, w: 50.1, h: 12.12 },
  'mig-21.glb': { name: 'Mikoyan-Gurevich MiG-21 Fishbed', type: 'Fighter', l: 14.1, w: 7.15, h: 4.12 },
  'mig-23.glb': { name: 'Mikoyan-Gurevich MiG-23 Flogger', type: 'Fighter', l: 16.7, w: 13.97, h: 4.82 },
  'Mig-29.glb': { name: 'Mikoyan MiG-29 Fulcrum', type: 'Fighter', l: 17.3, w: 11.36, h: 4.73 },
  'Su-27.glb': { name: 'Sukhoi Su-27 Flanker', type: 'Fighter', l: 21.9, w: 14.7, h: 5.9 },
  'Su-35.glb': { name: 'Sukhoi Su-35 Flanker-E', type: 'Fighter', l: 21.9, w: 15.3, h: 5.9 },
  'Su-57.glb': { name: 'Sukhoi Su-57 Felon', type: 'Fighter', l: 20.1, w: 14.1, h: 4.6 },
  
  // Aircraft USA
  'b-52.glb': { name: 'Boeing B-52 Stratofortress', type: 'Bomber', l: 48.5, w: 56.4, h: 12.4 },
  'B1.glb': { name: 'Rockwell B-1B Lancer', type: 'Bomber', l: 44.5, w: 41.8, h: 10.4 },
  'B2.glb': { name: 'Northrop B-2 Spirit', type: 'Bomber', l: 21.0, w: 52.4, h: 5.18 },
  'F-4.glb': { name: 'McDonnell Douglas F-4 Phantom II', type: 'Fighter', l: 19.2, w: 11.7, h: 5.0 },
  'F-5.glb': { name: 'Northrop F-5 Tiger II', type: 'Fighter', l: 14.4, w: 8.13, h: 4.0 },
  'F-15.glb': { name: 'McDonnell Douglas F-15 Eagle', type: 'Fighter', l: 19.4, w: 13.0, h: 5.6 },
  'F-16.glb': { name: 'General Dynamics F-16 Fighting Falcon', type: 'Fighter', l: 15.0, w: 9.96, h: 4.88 },
  'F-18.glb': { name: 'McDonnell Douglas F/A-18 Hornet', type: 'Fighter', l: 17.1, w: 12.3, h: 4.7 },
  'F-22.glb': { name: 'Lockheed Martin F-22 Raptor', type: 'Fighter', l: 18.9, w: 13.56, h: 5.08 },
  'F-35.glb': { name: 'Lockheed Martin F-35 Lightning II', type: 'Fighter', l: 15.7, w: 10.7, h: 4.38 },

  // Navy Russia
  'charles_de_gaulle_aircraft_carrier.glb': { name: 'Charles de Gaulle Carrier (French - Anomaly)', type: 'Carrier', l: 261.5, w: 64.36, h: 60.0 },
  'kirov-class_cruiser.glb': { name: 'Kirov-class Battlecruiser', type: 'Cruiser', l: 252.0, w: 28.5, h: 59.0 },
  'sovremenny-class_destroyer.glb': { name: 'Sovremenny-class Destroyer', type: 'Destroyer', l: 156.0, w: 17.3, h: 42.0 },
  'steregushchiy_class_corvette.glb': { name: 'Steregushchiy-class Corvette', type: 'Corvette', l: 104.5, w: 13.0, h: 25.0 },

  // Navy USA
  'uss_nimitz_cvn-68_aircraft_carrier.glb': { name: 'USS Nimitz CVN-68 Carrier', type: 'Carrier', l: 332.8, w: 76.8, h: 73.0 },
  'Brandenburg_class_frigate.glb': { name: 'Brandenburg-class Frigate (German - Anomaly)', type: 'Frigate', l: 139.0, w: 16.7, h: 35.0 },
  'Makin-Island.glb': { name: 'USS Makin Island LHD-8', type: 'Amphibious Assault', l: 257.0, w: 32.0, h: 56.0 },
  'Roose-type-054a_class_frigate.glb': { name: 'Type 054A Frigate (Chinese - Anomaly)', type: 'Frigate', l: 134.0, w: 16.0, h: 35.0 },

  // Tanks Russia
  'russian_tank_kv-122_prototype.glb': { name: 'KV-122 Heavy Tank Prototype', type: 'Tank', l: 6.75, w: 3.25, h: 2.7 },
  'russian_tank_kv-1s.glb': { name: 'KV-1S Heavy Tank', type: 'Tank', l: 6.75, w: 3.25, h: 2.64 },
  'russian_tank_kv1_up-_armored.glb': { name: 'KV-1 Ekranami (Up-Armored)', type: 'Tank', l: 6.75, w: 3.32, h: 2.71 },

  // Tanks USA
  'chieftain_mk-5.glb': { name: 'Chieftain Mk 5 (British - Anomaly)', type: 'Tank', l: 7.5, w: 3.5, h: 2.9 },
  'is-7_heavy_tank.glb': { name: 'IS-7 Heavy Tank (Soviet - Anomaly)', type: 'Tank', l: 7.4, w: 3.44, h: 2.48 },
  't29_heavy_tank.glb': { name: 'T29 Heavy Tank', type: 'Tank', l: 7.6, w: 3.8, h: 3.2 },

  // Anti-Air / SAM
  's-400.glb': { name: 'S-400 Triumf TEL (5P85TE2)', type: 'SAM', l: 13.5, w: 3.1, h: 3.8 },
  'Patriot.glb': { name: 'MIM-104 Patriot M901 TEL', type: 'SAM', l: 10.0, w: 2.8, h: 3.6 }
};

// Check axes of each model
function determineAxes(m) {
  const ref = realWorldRef[m.fileName];
  const dims = [
    { axis: 'X', val: m.dimX },
    { axis: 'Y', val: m.dimY },
    { axis: 'Z', val: m.dimZ }
  ].sort((a,b) => b.val - a.val);

  // In standard orientation:
  // For most vehicles, Length is the longest dimension (or Width for B-2 bomber where wingspan is wider than length)
  // Height is usually the smallest dimension (or Y axis).
  let upAxis = '+Y';
  let forwardAxis = '+Z';
  let lengthAxis = 'Z';
  let widthAxis = 'X';
  let heightAxis = 'Y';

  // Let's see which axis is height (typically smallest dimension, unless something is vertical like vertical launch)
  // Check if Y is height
  const isB2 = m.fileName === 'B2.glb';
  
  if (m.dimY < m.dimX && m.dimY < m.dimZ) {
    // Y is smallest -> standard +Y up
    heightAxis = 'Y';
    upAxis = '+Y';
    if (m.dimZ >= m.dimX) {
      lengthAxis = 'Z';
      widthAxis = 'X';
      forwardAxis = '+Z / -Z';
    } else {
      lengthAxis = 'X';
      widthAxis = 'Z';
      forwardAxis = '+X / -X';
    }
  } else if (m.dimZ < m.dimX && m.dimZ < m.dimY) {
    // Z is smallest -> +Z up! (Blender default without glTF Y-up conversion)
    heightAxis = 'Z';
    upAxis = '+Z';
    if (m.dimY >= m.dimX) {
      lengthAxis = 'Y';
      widthAxis = 'X';
      forwardAxis = '+Y / -Y';
    } else {
      lengthAxis = 'X';
      widthAxis = 'Y';
      forwardAxis = '+X / -X';
    }
  } else if (m.dimX < m.dimY && m.dimX < m.dimZ) {
    // X is smallest -> +X is height or width
    heightAxis = 'X';
    upAxis = '+X';
    lengthAxis = m.dimZ >= m.dimY ? 'Z' : 'Y';
    widthAxis = m.dimZ >= m.dimY ? 'Y' : 'Z';
    forwardAxis = lengthAxis === 'Z' ? '+Z / -Z' : '+Y / -Y';
  }

  // Estimated scale factor
  let estimatedScale = 1.0;
  if (ref) {
    let modelLength = m['dim' + lengthAxis];
    if (isB2) {
      // For B2, wingspan is width (52.4m), length is 21.0m
      // In B2, dimZ is 16.23, dimX is 6.66, dimY is 3.0 -> ratio is ~1:3.2
      // So dimZ might be span (52.4) or length
    }
    estimatedScale = modelLength / ref.l;
  }

  return { upAxis, forwardAxis, lengthAxis, widthAxis, heightAxis, estimatedScale };
}

data.forEach(m => {
  const axes = determineAxes(m);
  m.axes = axes;
  m.ref = realWorldRef[m.fileName];
});

fs.writeFileSync('scripts/models_evaluated.json', JSON.stringify(data, null, 2));
console.log('Saved evaluated models to scripts/models_evaluated.json');
