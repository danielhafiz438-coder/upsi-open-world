// Deploy the production build to the gh-pages branch of the GitHub repo.
// Usage: node scripts/deploy_pages.mjs   (requires git auth for the origin remote, e.g. `gh auth login`)
// Steps: npm run build -> copy dist to a temp dir -> orphan commit -> force-push to gh-pages.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit' });
const out = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: 'utf8' }).trim();

const remote = out('git', ['remote', 'get-url', 'origin'], root);
const dist = path.join(root, 'dist');
if (!existsSync(path.join(dist, 'index.html'))) {
  console.log('dist/ missing — running build first');
  run('npm', ['run', 'build'], root);
}

const tmp = mkdtempSync(path.join(os.tmpdir(), 'upsi-pages-'));
try {
  cpSync(dist, tmp, { recursive: true });
  writeFileSync(path.join(tmp, '.nojekyll'), '');
  run('git', ['init', '-q', '-b', 'gh-pages'], tmp);
  run('git', ['config', 'user.name', 'UPSI Open World deploy'], tmp);
  run('git', ['config', 'user.email', 'deploy@upsi-open-world.invalid'], tmp);
  run('git', ['add', '-A'], tmp);
  run('git', ['commit', '-q', '-m', `Deploy ${new Date().toISOString()}`], tmp);
  run('git', ['remote', 'add', 'origin', remote], tmp);
  run('git', ['push', '-q', '-f', 'origin', 'gh-pages'], tmp);
  console.log('Pushed dist/ to gh-pages on', remote);
  console.log('Live: https://danielhafiz438-coder.github.io/upsi-open-world/');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
