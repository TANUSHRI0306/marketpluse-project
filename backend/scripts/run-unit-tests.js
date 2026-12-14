import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const backendDirectory = resolve(scriptDirectory, '..');
const testDirectory = resolve(backendDirectory, 'test');
const unitFiles = readdirSync(testDirectory)
  .filter((name) => name.endsWith('.test.js'))
  .map((name) => resolve(testDirectory, name));

const result = spawnSync(process.execPath, ['--test', ...unitFiles], {
  cwd: backendDirectory,
  stdio: 'inherit',
  env: process.env,
});

process.exitCode = result.status ?? 1;
