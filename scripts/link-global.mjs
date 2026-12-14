#!/usr/bin/env node
// Installs commands from this checkout globally, each linked, so that it
// follows the checkout's builds: installs the workspace, builds each named
// package and what it builds on, then links each into pnpm's global
// packages. `pnpm link:global <name> …`, a name of COMMANDS.
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';

const root = join(import.meta.dirname, '..');

// Each command's package, by the command's name, and its folder here.
const COMMANDS = {
  'fleet-gateway': ['@sleepymug/fleet-gateway', 'fleet/packages/fleet-gateway'],
  fleet: ['@sleepymug/fleet', 'fleet/packages/fleet'],
  tau: ['@sleepymug/tau', 'tau'],
  'fleet-notes': ['@sleepymug/fleet-notes', 'notes'],
};

const names = process.argv.slice(2);
const unknown = names.filter(name => !Object.hasOwn(COMMANDS, name));
if (names.length === 0 || unknown.length > 0) {
  console.error(
    `${unknown.length > 0 ? `no command ${unknown.join(', ')}\n` : ''}usage: pnpm link:global <name> …, of ${Object.keys(COMMANDS).join(', ')}`,
  );
  process.exit(2);
}

const run = (...args) => {
  console.log(`== pnpm ${args.join(' ')}`);
  execFileSync('pnpm', args, {cwd: root, stdio: 'inherit'});
};

run('install');
run(...names.flatMap(name => ['--filter', `${COMMANDS[name][0]}...`]), 'build');
run(
  'add',
  '--global',
  ...names.map(name => `link:${join(root, COMMANDS[name][1])}`),
);
