import { describe, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const STANDALONE_E2E_SCRIPTS = new Set(['electron-launch.test.js']);
const testFiles = fs
  .readdirSync(testDir)
  .filter((file) => file.endsWith('.test.js') && !STANDALONE_E2E_SCRIPTS.has(file))
  .sort();

describe('JBeam Studio Legacy Test Suite', () => {
  for (const file of testFiles) {
    it(`passes ${file}`, async () => {
      const mod = await import(pathToFileURL(path.join(testDir, file)).href);
      const runners = Object.entries(mod).filter(
        ([name, fn]) => typeof fn === 'function' && /^run.*Tests?$/i.test(name)
      );

      if (runners.length === 0) {
        throw new Error(`No exported run*Tests() function found in ${file}`);
      }

      for (const [, runFn] of runners) {
        await runFn();
      }
    });
  }
});
