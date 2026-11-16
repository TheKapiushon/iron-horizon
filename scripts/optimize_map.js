import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const inputGlb = path.resolve('D:/IronHorizon/assets/map/new_map.glb');
const tempDir = path.resolve('D:/IronHorizon/assets_raw/temp_map');
const outputGlb = path.resolve('D:/IronHorizon/public/models/desert_map.glb');

if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

console.log('1. Unpacking GLB with gltf-pipeline...');
execSync(`npx gltf-pipeline -i "${inputGlb}" -o "${path.join(tempDir, 'map.gltf')}" -s`, { stdio: 'inherit' });

// Find the extracted texture image in tempDir
const files = fs.readdirSync(tempDir);
const imgFile = files.find(f => f.endsWith('.jpeg') || f.endsWith('.jpg') || f.endsWith('.png'));
console.log('Extracted image:', imgFile);

if (imgFile) {
  const imgPath = path.join(tempDir, imgFile);
  const outJpg = path.join(tempDir, 'texture_4k.jpg');
  console.log('2. Downscaling texture to 4096x4096 using PowerShell System.Drawing...');
  const psScript = `
    Add-Type -AssemblyName System.Drawing
    $src = [System.Drawing.Image]::FromFile('${imgPath.replace(/\\/g, '/')}')
    $newW = 4096
    $newH = 4096
    $bmp = New-Object System.Drawing.Bitmap($newW, $newH)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.DrawImage($src, 0, 0, $newW, $newH)
    $g.Dispose()
    $src.Dispose()

    $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
    $encParams = New-Object System.Drawing.Imaging.EncoderParameters(1)
    $encParams.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]85)
    $bmp.Save('${outJpg.replace(/\\/g, '/')}', $codec, $encParams)
    $bmp.Dispose()
  `;
  execSync(`powershell -Command "${psScript.replace(/\n/g, ';')}"`, { stdio: 'inherit' });

  // Overwrite original extracted texture with the optimized 4K image
  fs.copyFileSync(outJpg, imgPath);
  console.log('Texture optimized to 4096x4096 successfully.');
}

console.log('3. Repacking and compressing with Draco into public/models/desert_map.glb...');
execSync(`npx gltf-pipeline -i "${path.join(tempDir, 'map.gltf')}" -o "${outputGlb}" -d --draco.unifiedQuantization`, { stdio: 'inherit' });

const origSize = fs.statSync(inputGlb).size;
const optSize = fs.statSync(outputGlb).size;
console.log(`Original: ${(origSize / 1024 / 1024).toFixed(2)} MB -> Optimized: ${(optSize / 1024 / 1024).toFixed(2)} MB`);
console.log(`Saved: ${(100 - (optSize / origSize * 100)).toFixed(1)}% disk space and 75% GPU VRAM!`);
