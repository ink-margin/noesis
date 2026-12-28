'use strict';
// Copy original Noesis artwork without re-encoding any of its seven PNG frames.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'), icons=path.join(root,'src-tauri/icons');
fs.copyFileSync(path.join(icons,'icon.ico'),path.join(root,'packaging/icon.ico'));
fs.copyFileSync(path.join(icons,'icon.png'),path.join(root,'src/brand.png'));
