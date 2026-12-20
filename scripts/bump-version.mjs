// Sube la versión en todos los package.json (y sus lockfiles) a la vez.
// Uso: npm run version:bump -- 0.3.5 (o 0.3.5.1 para un arreglo pequeño)
// El frontend muestra frontend/package.json (barra lateral y login).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const version = process.argv[2];
if (!/^\d+(\.\d+){2,3}$/.test(version || '')) {
  console.error('Uso: npm run version:bump -- X.Y.Z o X.Y.Z.W');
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
