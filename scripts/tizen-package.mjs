/**
 * Готовит папку `dist-tizen/` с приложением-оболочкой для Samsung TV.
 *
 *   npm run tv:package
 *   TV_APP_URL=http://192.168.1.10:4173/tv/ npm run tv:package   # свой адрес
 *
 * Дальше папку подписывает и устанавливает Tizen Studio CLI — см. docs/TV.md.
 */
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'tizen');
const outDir = join(root, 'dist-tizen');

const DEFAULT_APP_URL = 'https://alibeks.github.io/absolute-cinema/tv/';
const appUrl = (process.env.TV_APP_URL || DEFAULT_APP_URL).trim();

if (!/^https?:\/\/[^/]+\/.*$/.test(appUrl)) {
  console.error(`TV_APP_URL должен быть полным адресом вида https://host/path/, получено: ${appUrl}`);
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
// Tizen принимает версию только из трёх чисел
const version = String(pkg.version || '1.0.0').replace(/[^0-9.]/g, '') || '1.0.0';

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const config = readFileSync(join(srcDir, 'config.xml'), 'utf8').replace('__VERSION__', version);
writeFileSync(join(outDir, 'config.xml'), config);

const shell = readFileSync(join(srcDir, 'shell.js'), 'utf8').replace(
  "'__TV_APP_URL__'",
  JSON.stringify(appUrl).replace(/"/g, "'")
);
writeFileSync(join(outDir, 'shell.js'), shell);

copyFileSync(join(srcDir, 'index.html'), join(outDir, 'index.html'));
copyFileSync(join(srcDir, 'icon.png'), join(outDir, 'icon.png'));

console.log(`Готово: ${outDir}`);
console.log(`Интерфейс будет загружаться с ${appUrl}`);
console.log('Дальше: tizen package -t wgt -s <профиль сертификата> -- dist-tizen  (см. docs/TV.md)');
