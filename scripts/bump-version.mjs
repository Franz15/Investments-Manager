// Sube la versión en todos los package.json (y sus lockfiles) y escribe su entrada en CHANGELOG.md
// con los commits desde la anterior. Uso: npm run version:bump -- 0.5.0 (función nueva) o 0.4.1
// (arreglo). Después, repasar la entrada y hacer el commit «version X.Y.Z».
// El frontend muestra frontend/package.json (barra lateral y login).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { addEntry, changelogEntry } from './changelog.mjs';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version || '')) {
  console.error('Uso: npm run version:bump -- X.Y.Z');
  process.exit(1);
}

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
if (git('branch', '--show-current') !== 'develop') {
  console.error('La versión se sube en develop, no en la rama de un cambio');
  process.exit(1);
}
if (git('status', '--porcelain', 'package.json', 'CHANGELOG.md')) {
  console.error('Hay una versión a medias: haz commit o deshaz package.json y CHANGELOG.md');
  process.exit(1);
}

const CHANGELOG = 'CHANGELOG.md';
const changelog = existsSync(CHANGELOG)
  ? readFileSync(CHANGELOG, 'utf8').replaceAll('\r\n', '\n')
  : '';
if (changelog.includes(`## ${version} (`)) {
  console.error(`La ${version} ya está en ${CHANGELOG}`);
  process.exit(1);
}

const files = [
  'package.json',
  'backend/package.json',
  'backend/package-lock.json',
  'frontend/package.json',
  'frontend/package-lock.json',
];

for (const file of files) {
  if (!existsSync(file)) continue;
  const json = JSON.parse(readFileSync(file, 'utf8'));
  json.version = version;
  if (json.packages?.['']) json.packages[''].version = version;
  writeFileSync(file, JSON.stringify(json, null, 2) + '\n');
  console.log(`${file} -> ${version}`);
}

// El último commit de develop que cambió el número, se llame como se llame
const last = git(
  'log',
  '-1',
  '--first-parent',
  '--format=%H',
  '-G^  "version":',
  '--',
  'package.json'
);
const subjects = git('log', '--reverse', '--no-merges', '--format=%s', `${last}..HEAD`).split('\n');
const today = new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD en hora local
writeFileSync(CHANGELOG, addEntry(changelog, changelogEntry(version, today, subjects)));
console.log(`${CHANGELOG} -> ${version}`);
