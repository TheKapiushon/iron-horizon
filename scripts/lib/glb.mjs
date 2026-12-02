/**
 * Iron Horizon - minimal GLB reader/writer.
 *
 * Used by the repeatable asset pipelines in `scripts/`. No external dependency:
 * a GLB is a 12-byte header followed by JSON and BIN chunks.
 */

const MAGIC = 0x46546c67; // 'glTF'
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

export const COMPONENT = {
  5120: { array: Int8Array, bytes: 1, gltf: 5120 },
  5121: { array: Uint8Array, bytes: 1, gltf: 5121 },
  5122: { array: Int16Array, bytes: 2, gltf: 5122 },
  5123: { array: Uint16Array, bytes: 2, gltf: 5123 },
  5125: { array: Uint32Array, bytes: 4, gltf: 5125 },
  5126: { array: Float32Array, bytes: 4, gltf: 5126 }
};

export const TYPE_COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

export const MODE = { POINTS: 0, LINES: 1, LINE_LOOP: 2, LINE_STRIP: 3, TRIANGLES: 4, TRIANGLE_STRIP: 5, TRIANGLE_FAN: 6 };

/** Parses a .glb buffer into { json, bin } (bin may be null). */
export function parseGlb(buf) {
  if (buf.readUInt32LE(0) !== MAGIC) throw new Error('not a GLB: bad magic');
  const version = buf.readUInt32LE(4);
  const declaredLength = buf.readUInt32LE(8);
  if (declaredLength !== buf.length) {
    throw new Error(`GLB length mismatch: header ${declaredLength}, actual ${buf.length}`);
  }
  let json = null;
  let bin = null;
  let offset = 12;
  while (offset < buf.length) {
    const length = buf.readUInt32LE(offset);
    const type = buf.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (type === CHUNK_JSON) json = JSON.parse(buf.toString('utf8', start, start + length));
    else if (type === CHUNK_BIN) bin = buf.subarray(start, start + length);
    offset = start + length;
  }
  if (!json) throw new Error('GLB has no JSON chunk');
  return { json, bin, version };
}

/** Builds a .glb buffer from { json, bin } chunks, honouring 4-byte chunk padding. */
export function buildGlb(json, bin) {
  const jsonText = JSON.stringify(json);
  const jsonBuf = Buffer.from(jsonText, 'utf8');
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);

  const binBuf = bin ? Buffer.from(bin) : Buffer.alloc(0);
  const binPad = binBuf.length ? (4 - (binBuf.length % 4)) % 4 : 0;
  const binChunk = binBuf.length ? Buffer.concat([binBuf, Buffer.alloc(binPad)]) : null;

  const total = 12 + 8 + jsonChunk.length + (binChunk ? 8 + binChunk.length : 0);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(MAGIC, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.writeUInt32LE(CHUNK_JSON, 4);

  const parts = [header, jsonHeader, jsonChunk];
  if (binChunk) {
    const binHeader = Buffer.alloc(8);
    binHeader.writeUInt32LE(binChunk.length, 0);
    binHeader.writeUInt32LE(CHUNK_BIN, 4);
    parts.push(binHeader, binChunk);
  }
  return Buffer.concat(parts);
}

/** Reads an accessor into a tightly packed typed array (no Draco support here). */
export function readAccessor(json, bin, accessorIndex) {
  const accessor = json.accessors[accessorIndex];
  const view = json.bufferViews[accessor.bufferView];
  const comp = COMPONENT[accessor.componentType];
  if (!comp) throw new Error(`unsupported componentType ${accessor.componentType}`);
  const components = TYPE_COMPONENTS[accessor.type];
  const count = accessor.count;
  const items = count * components;
  const array = new comp.array(items);
  const stride = view.byteStride || comp.bytes * components;
  const base = (view.byteOffset || 0) + (accessor.byteOffset || 0);
  if (stride === comp.bytes * components) {
    const slice = Buffer.from(bin.buffer, bin.byteOffset + base, items * comp.bytes);
    Buffer.from(array.buffer, array.byteOffset, array.byteLength).set(slice);
  } else {
    for (let i = 0; i < count; i++) {
      for (let c = 0; c < components; c++) {
        const at = base + i * stride + c * comp.bytes;
        array[i * components + c] = readComponent(bin, at, comp.array);
      }
    }
  }
  return array;
}

function readComponent(bin, at, ArrayType) {
  switch (ArrayType) {
    case Int8Array: return bin.readInt8(at);
    case Uint8Array: return bin.readUInt8(at);
    case Int16Array: return bin.readInt16LE(at);
    case Uint16Array: return bin.readUInt16LE(at);
    case Uint32Array: return bin.readUInt32LE(at);
    case Float32Array: return bin.readFloatLE(at);
    default: throw new Error('unsupported component read');
  }
}

/** Creates a JSON object holding a single BIN buffer and returns an accessor helper. */
export function makeBufferBuilder() {
  const chunks = [];
  let offset = 0;
  const bufferViews = [];
  return {
    bufferViews,
    addView(data, target) {
      const pad = (4 - (offset % 4)) % 4;
      if (pad) {
        chunks.push(Buffer.alloc(pad));
        offset += pad;
      }
      const buf = Buffer.from(data.buffer ? data.buffer : data, data.byteOffset || 0, data.byteLength || data.length);
      const view = { buffer: 0, byteOffset: offset, byteLength: buf.length };
      if (target !== undefined) view.target = target;
      bufferViews.push(view);
      chunks.push(Buffer.from(buf));
      offset += buf.length;
      return bufferViews.length - 1;
    },
    addAccessor(data, type, componentType, target, minMax = true) {
      const viewIndex = this.addView(data, target);
      const comps = TYPE_COMPONENTS[type];
      const count = data.length / comps;
      const accessor = { bufferView: viewIndex, componentType, count, type };
      if (minMax) {
        const min = new Array(comps).fill(Infinity);
        const max = new Array(comps).fill(-Infinity);
        for (let i = 0; i < count; i++) {
          for (let c = 0; c < comps; c++) {
            const v = data[i * comps + c];
            if (v < min[c]) min[c] = v;
            if (v > max[c]) max[c] = v;
          }
        }
        if (min.every(Number.isFinite)) {
          accessor.min = min.map((v) => +v.toFixed(6));
          accessor.max = max.map((v) => +v.toFixed(6));
        }
      }
      return accessor;
    },
    build() {
      return Buffer.concat(chunks);
    }
  };
}
