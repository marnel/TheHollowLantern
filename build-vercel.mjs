import { copyFile, mkdir } from 'node:fs/promises';
import { publicFiles } from './game-http.mjs';

for (const path of publicFiles.keys()) {
  const target = new URL(`./public${path}`, import.meta.url);
  await mkdir(new URL('.', target), { recursive: true });
  await copyFile(new URL(`.${path}`, import.meta.url), target);
}
