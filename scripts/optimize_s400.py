import os
import struct
import json
import subprocess
from PIL import Image
import io

raw_glb = r'D:\IronHorizon\assets_raw\sam_s400.glb'
temp_uncompressed = r'D:\IronHorizon\temp_s400_downscaled.glb'
final_output = r'D:\IronHorizon\public\models\sam_s400.glb'

with open(raw_glb, 'rb') as f:
    data = f.read()

magic, version, length = struct.unpack('<III', data[:12])
json_len, json_type = struct.unpack('<II', data[12:20])
gltf = json.loads(data[20:20+json_len].decode('utf-8'))

bin_offset = 20 + json_len
bin_len, bin_type = struct.unpack('<II', data[bin_offset:bin_offset+8])
bin_data = bytearray(data[bin_offset+8:bin_offset+8+bin_len])

# Track changes to bufferViews
new_bin_data = bytearray()
buffer_views = gltf['bufferViews']

# Reconstruct buffer views and downscale images
# First, sort bufferViews by byteOffset
bv_map = {}
for i, bv in enumerate(buffer_views):
    offset = bv.get('byteOffset', 0)
    length = bv['byteLength']
    chunk = bin_data[offset:offset+length]
    bv_map[i] = chunk

# For each image, downscale
for img_idx, img in enumerate(gltf['images']):
    bv_idx = img['bufferView']
    orig_bytes = bv_map[bv_idx]
    
    pil_img = Image.open(io.BytesIO(orig_bytes))
    w, h = pil_img.size
    print(f"Downscaling image {img_idx}: {w}x{h} -> {w//2}x{h//2}")
    
    resized = pil_img.resize((w // 2, h // 2), Image.Resampling.LANCZOS)
    out_io = io.BytesIO()
    
    # Check if image has alpha
    if pil_img.mode in ('RGBA', 'LA') or (pil_img.mode == 'P' and 'transparency' in pil_img.info):
        resized.save(out_io, format='PNG', optimize=True)
    else:
        # Save as high-quality JPEG to drastically reduce size while preserving PBR fidelity
        resized.convert('RGB').save(out_io, format='JPEG', quality=88)
        img['mimeType'] = 'image/jpeg'
    
    new_bytes = out_io.getvalue()
    print(f"   Size: {len(orig_bytes)//1024} KB -> {len(new_bytes)//1024} KB")
    bv_map[bv_idx] = new_bytes

# Rebuild bin_data with 4-byte alignment
new_bin = bytearray()
for i, bv in enumerate(buffer_views):
    # align to 4 bytes
    while len(new_bin) % 4 != 0:
        new_bin.append(0)
    new_offset = len(new_bin)
    chunk = bv_map[i]
    new_bin.extend(chunk)
    bv['byteOffset'] = new_offset
    bv['byteLength'] = len(chunk)

# Rebuild GLB
new_json_str = json.dumps(gltf, separators=(',', ':'))
while len(new_json_str) % 4 != 0:
    new_json_str += ' '
new_json_bytes = new_json_str.encode('utf-8')

# align bin to 4 bytes
while len(new_bin) % 4 != 0:
    new_bin.append(0)

total_file_len = 12 + 8 + len(new_json_bytes) + 8 + len(new_bin)
header = struct.pack('<III', 0x46546C67, 2, total_file_len)
json_chunk_hdr = struct.pack('<II', len(new_json_bytes), 0x4E4F534A)
bin_chunk_hdr = struct.pack('<II', len(new_bin), 0x004E4942)

with open(temp_uncompressed, 'wb') as f:
    f.write(header)
    f.write(json_chunk_hdr)
    f.write(new_json_bytes)
    f.write(bin_chunk_hdr)
    f.write(new_bin)

print(f"Created {temp_uncompressed} ({os.path.getsize(temp_uncompressed) // 1024} KB)")

# Now run gltf-pipeline with Draco compression
print("Running gltf-pipeline with Draco compression...")
subprocess.run(['npx.cmd', 'gltf-pipeline', '-i', temp_uncompressed, '-o', final_output, '-d', '-b'], check=True, cwd=r'D:\IronHorizon')

print(f"Successfully generated {final_output} ({os.path.getsize(final_output) // 1024} KB)")

# Clean up temp file
if os.path.exists(temp_uncompressed):
    os.remove(temp_uncompressed)
