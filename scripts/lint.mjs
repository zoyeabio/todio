import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const rootDir = process.cwd();
const ignoredDirs = new Set([
  '.git',
  '.wrangler',
  'node_modules',
  'worker/build',
]);

function walk(dir) {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const absolutePath = join(dir, entry.name);
    const relativePath = absolutePath.slice(rootDir.length + 1);

    if (entry.isDirectory()) {
      if (ignoredDirs.has(relativePath) || ignoredDirs.has(entry.name)) {
        continue;
      }
      files.push(...walk(absolutePath));
      continue;
    }

    files.push(absolutePath);
  }

  return files;
}

function run(command, args, label) {
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: 'utf8',
  });

  if (result.status !== 0) {
    if (result.stdout) {
      process.stdout.write(result.stdout);
    }
    if (result.stderr) {
      process.stderr.write(result.stderr);
    }
    throw new Error(`${label} failed`);
  }
}

function assertJson(filePath) {
  JSON.parse(readFileSync(filePath, 'utf8'));
}

const sourceFiles = walk(rootDir).filter((filePath) =>
  filePath.endsWith('.js') || filePath.endsWith('.mjs')
);

assertJson(join(rootDir, 'package.json'));

for (const filePath of sourceFiles) {
  run(process.execPath, ['--check', filePath], `syntax check for ${filePath}`);
}

console.log(`lint ok: ${sourceFiles.length} JS modules checked`);
