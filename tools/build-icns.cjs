'use strict';
// Build a valid multi-resolution macOS .icns container from the lossless PNG
// frames already stored in src-tauri/icons/icon.ico (no external dependencies).
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const icoPath = path.join(root, 'src-tauri', 'icons', 'icon.ico');
const outPath = path.join(root, 'src-tauri', 'icons', 'icon.icns');

const ico = fs.readFileSync(icoPath);
const count = ico.readUInt16LE(4);
const typeBySize = new Map([
  [16, 'icp4'],
  [32, 'icp5'],
  [64, 'icp6'],
  [128, 'ic07'],
  [256, 'ic08'],
  [512, 'ic09'],
  [1024, 'ic10'],
]);

const chunks = [];
for (let i = 0; i < count; i++) {
  const pos = 6 + i * 16;
  const width = ico[pos] || 256;
  const size = ico.readUInt32LE(pos + 8);
  const offset = ico.readUInt32LE(pos + 12);
  const tag = typeBySize.get(width);
  if (!tag) continue;
  const png = ico.subarray(offset, offset + size);
  if (png.toString('ascii', 1, 4) !== 'PNG') continue;
  const header = Buffer.alloc(8);
  header.write(tag, 0, 4, 'ascii');
  header.writeUInt32BE(8 + png.length, 4);
  chunks.push(header, png);
}

const total = 8 + chunks.reduce((sum, b) => sum + b.length, 0);
const fileHeader = Buffer.alloc(8);
fileHeader.write('icns', 0, 4, 'ascii');
fileHeader.writeUInt32BE(total, 4);
fs.writeFileSync(outPath, Buffer.concat([fileHeader, ...chunks]));
console.log('Wrote ' + outPath + ' (' + total + ' bytes)');
