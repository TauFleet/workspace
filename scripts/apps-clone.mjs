#!/usr/bin/env node
// Clones the applications developed with the framework into apps/, each a
// repository of its own, with its submodules: those apps.local lists, a
// repository's URL a line, which, as apps/, is this machine's own, not the
// workspace's, so that no repository's name or access is the workspace's
// concern. One cloned already is left as it is. `pnpm apps:clone`, then
// `pnpm install` here, so that each builds on the checkouts of the
// framework, and its packages link them.
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync} from 'node:fs';
import {basename, join} from 'node:path';

const root = join(import.meta.dirname, '..');
const list = join(root, 'apps.local');
if (!existsSync(list)) {
  console.error(
    'no apps.local: list the repositories to clone into apps/, a URL a line',
  );
  process.exit(2);
}
const urls = readFileSync(list, 'utf8')
  .split('\n')
  .map(line => line.replace(/#.*/u, '').trim())
  .filter(line => line !== '');
mkdirSync(join(root, 'apps'), {recursive: true});
for (const url of urls) {
  const dir = join(root, 'apps', basename(url).replace(/\.git$/u, ''));
  if (existsSync(dir)) {
    console.log(`== ${dir}: cloned already`);
    continue;
  }
  console.log(`== git clone --recurse-submodules ${url} ${dir}`);
  execFileSync('git', ['clone', '--recurse-submodules', url, dir], {
    stdio: 'inherit',
  });
}
