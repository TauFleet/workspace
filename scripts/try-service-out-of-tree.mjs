#!/usr/bin/env node
// Builds and tests fleet-notes, the example service, out of this workspace,
// as its author would, from fleet's packages and tau, which fleet's gateway
// builds on, as they would be published: each packed with `pnpm pack`, then
// installed, in place of npm's, into a copy of the notes repository, its files as git has them, in a temporary
// folder; there it runs `pnpm gen`, makes src/gen afresh, and `pnpm test`.
// Run by hand, `pnpm try:service`, with `--keep` to leave the folder.
import {execFileSync} from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';

const root = join(import.meta.dirname, '..');
const keep = process.argv.includes('--keep');

// What a service's server, its test and its generation import, and what
// those import of fleet's and tau's: each package's folder.
const PACKAGES = [
  'tau',
  ...[
    'fleet-protocol',
    'fleet-service-client',
    'fleet-box',
    'fleet',
    'fleet-web',
    'fleet-gateway',
  ].map(name => join('fleet', 'packages', name)),
];

const run = (command, args, cwd) => {
  console.log(`== ${command} ${args.join(' ')}`);
  return execFileSync(command, args, {cwd, stdio: 'inherit'});
};

const dir = mkdtempSync(join(tmpdir(), 'fleet-service-'));
try {
  const packed = join(dir, 'packed');
  mkdirSync(packed);
  for (const folder of PACKAGES) {
    run('pnpm', ['pack', '--pack-destination', packed], join(root, folder));
  }
  const tarballs = new Map(
    readdirSync(packed).map(file => [
      `@sleepymug/${/^sleepymug-(.+)-\d+\.\d+\.\d+.*\.tgz$/u.exec(file)[1]}`,
      join(packed, file),
    ]),
  );

  // The notes repository, as git has it.
  const project = join(dir, 'notes');
  const notes = join(root, 'notes');
  const files = execFileSync('git', ['ls-files', '-z'], {cwd: notes})
    .toString()
    .split('\0')
    .filter(file => file !== '');
  for (const file of files) {
    mkdirSync(dirname(join(project, file)), {recursive: true});
    cpSync(join(notes, file), join(project, file));
  }
  // fleet's packages and tau as packed here, wherever the project's tree has
  // them, beside the overrides the project has of its own.
  const settings = join(project, 'pnpm-workspace.yaml');
  const packedHere = [...tarballs].map(
    ([name, tarball]) => `  '${name}': ${JSON.stringify(`file:${tarball}`)}\n`,
  );
  const said = readFileSync(settings, 'utf8');
  const overridden = said.replace(
    /^overrides:\n/mu,
    heading => heading + packedHere.join(''),
  );
  if (overridden === said) throw new Error(`${settings} has no overrides:`);
  writeFileSync(settings, overridden);

  run('pnpm', ['install'], project);
  run('pnpm', ['gen'], project);
  run('pnpm', ['test'], project);
  console.log('== fleet-notes builds and passes its test on its own');
} finally {
  if (keep) {
    console.log(`== left in ${dir}`);
  } else {
    rmSync(dir, {recursive: true, force: true});
  }
}
