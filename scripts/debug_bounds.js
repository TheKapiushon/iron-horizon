import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

// Read configs
const modelsJson = JSON.parse(fs.readFileSync('D:/IronHorizon/data/models.json', 'utf8'));
const overridesJson = JSON.parse(fs.readFileSync('D:/IronHorizon/data/model_overrides.json', 'utf8'));
const hardpointsJson = JSON.parse(fs.readFileSync('D:/IronHorizon/data/hardpoints.json', 'utf8'));
const enginesJson = JSON.parse(fs.readFileSync('D:/IronHorizon/data/engines.json', 'utf8'));

console.log('Script loaded successfully.');
