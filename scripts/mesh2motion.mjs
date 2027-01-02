import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const toolsDir = resolve(process.cwd(), '.tools');
const appDir = resolve(toolsDir, 'mesh2motion');
const repo = 'https://github.com/Mesh2Motion/mesh2motion-app.git';

function run(cmd, args, cwd) {
  const result = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!existsSync(appDir)) {
  mkdirSync(toolsDir, { recursive: true });
  console.log(`Cloning Mesh2Motion (MIT/CC0) into ${appDir}...`);
  run('git', ['clone', '--depth', '1', repo, appDir], toolsDir);
  console.log('Installing Mesh2Motion dependencies...');
  run('npm', ['install'], appDir);
}

console.log('Starting local Mesh2Motion server (no GPU required)...');
run('npm', ['run', 'dev'], appDir);
