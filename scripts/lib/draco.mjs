/**
 * Iron Horizon - Draco mesh decoding for the asset pipelines (Node, no browser).
 *
 * The downloaded models are compressed with `KHR_draco_mesh_compression`; the
 * `draco3d` package (already a devdependency of gltf-pipeline) exposes the same
 * decoder the browser uses, so the rebuild can run headless and repeatably.
 */

import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const draco3d = require('draco3d');

let modulePromise = null;

export function getDecoderModule() {
  if (!modulePromise) modulePromise = draco3d.createDecoderModule({});
  return modulePromise;
}

const DT_FLOAT32 = 9;

/**
 * Decodes one glTF primitive compressed with KHR_draco_mesh_compression.
 *
 * @param {Buffer} glbBin the GLB BIN chunk
 * @param {object} json the parsed glTF JSON
 * @param {object} primitive the primitive holding the Draco extension
 * @returns {Promise<{positions: Float32Array, normals: Float32Array|null, uvs: Float32Array|null, indices: Uint32Array}>}
 */
export async function decodeDracoPrimitive(glbBin, json, primitive) {
  const ext = primitive.extensions && primitive.extensions.KHR_draco_mesh_compression;
  if (!ext) throw new Error('primitive has no KHR_draco_mesh_compression extension');
  const view = json.bufferViews[ext.bufferView];
  if (!view) throw new Error('Draco bufferView missing');
  const start = (view.byteOffset || 0);
  const data = new Int8Array(glbBin.buffer, glbBin.byteOffset + start, view.byteLength);

  const mod = await getDecoderModule();
  const decoder = new mod.Decoder();
  const buffer = new mod.DecoderBuffer();
  buffer.Init(data, data.length);

  // draco3d: POINT_CLOUD = 0, TRIANGULAR_MESH = 1 (same constants as three.js).
  const geometryType = decoder.GetEncodedGeometryType(buffer);
  if (geometryType !== 1 /* TRIANGULAR_MESH */) {
    mod.destroy(buffer);
    mod.destroy(decoder);
    throw new Error(`unsupported Draco geometry type ${geometryType} (only triangular meshes)`);
  }

  const geometry = new mod.Mesh();
  const status = decoder.DecodeBufferToMesh(buffer, geometry);
  if (!status.ok() || geometry.ptr === 0) {
    const message = status.error_msg ? status.error_msg() : 'unknown error';
    mod.destroy(geometry);
    mod.destroy(buffer);
    mod.destroy(decoder);
    throw new Error(`Draco decode failed: ${message}`);
  }

  const numPoints = geometry.num_points();
  const result = { positions: null, normals: null, uvs: null, indices: null, numPoints };

  const readAttribute = (uniqueId, components) => {
    const attribute = decoder.GetAttributeByUniqueId(geometry, uniqueId);
    if (!attribute || attribute.ptr === 0) return null;
    const actualComponents = attribute.num_components();
    if (actualComponents !== components) components = actualComponents;
    const numValues = numPoints * components;
    // The Draco API takes the destination size in BYTES (three.js passes the same).
    const byteLength = numValues * 4;
    const ptr = mod._malloc(byteLength);
    decoder.GetAttributeDataArrayForAllPoints(geometry, attribute, DT_FLOAT32, byteLength, ptr);
    const out = new Float32Array(mod.HEAPF32.buffer, ptr, numValues).slice();
    mod._free(ptr);
    return out;
  };

  const attributes = ext.attributes || {};
  if (attributes.POSITION !== undefined) result.positions = readAttribute(attributes.POSITION, 3);
  if (attributes.NORMAL !== undefined) result.normals = readAttribute(attributes.NORMAL, 3);
  if (attributes.TEXCOORD_0 !== undefined) result.uvs = readAttribute(attributes.TEXCOORD_0, 2);

  const numFaces = geometry.num_faces();
  const indexBytes = numFaces * 3 * 4;
  const ptr = mod._malloc(indexBytes);
  decoder.GetTrianglesUInt32Array(geometry, indexBytes, ptr);
  const indices = new Uint32Array(mod.HEAPU32.buffer, ptr, numFaces * 3).slice();
  mod._free(ptr);
  result.indices = indices;

  mod.destroy(geometry);
  mod.destroy(buffer);
  mod.destroy(decoder);

  if (!result.positions) throw new Error('Draco primitive has no POSITION attribute');
  return result;
}
