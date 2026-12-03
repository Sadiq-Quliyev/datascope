// Saytın build-ini (../dist) proqramın içinə (app/) köçürür
const fs = require('node:fs');
const path = require('node:path');
const from = path.join(__dirname, '..', 'dist');
const to = path.join(__dirname, 'app');
if (!fs.existsSync(path.join(from, 'index.html'))) throw new Error('../dist tapılmadı: əvvəlcə "npm run build"');
fs.rmSync(to, { recursive: true, force: true });
fs.cpSync(from, to, { recursive: true });
fs.copyFileSync(path.join(__dirname, '..', 'public', 'icon-512.png'), path.join(__dirname, 'icon.png'));
console.log('Sayt app/ qovluğuna köçürüldü');
