#!/usr/bin/env node
// Checks what the framework's repositories would publish, before any of it
// is: `pnpm release:check`. Each package the workspace's repositories publish,
// every one not private, built here, is packed as `npm publish` packs it, its
// `workspace:` dependencies the versions they name, and compared with the same
// version on npm: as published; new, a version npm has not, to publish; or
// changed, which fails, as a version npm has stands for what it was published
// with, so a package whose code, or whose dependencies' versions, changed
// takes a version of its own; one whose docs alone changed is said, and
// passes. Then what a person installs, once the new ones
// are published, is installed outside the workspace, the new ones from their
// tarballs and every other version from npm, and each package's modules are
// imported and its commands run with --help: a module or an export one needs
// that what it depends on does not have fails, as a link error. Last, the new
// ones, in the order to publish them: each after what it depends on.
// `--no-build` packs what is built already; `--leave <name>`, once for each,
// leaves a package out of the release: npm's version of it stands, and it is
// not checked.
import {spawnSync} from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, relative} from 'node:path';

const root = join(import.meta.dirname, '..');
const build = !process.argv.includes('--no-build');
const leftOut = new Set(
  process.argv.flatMap((arg, index, args) =>
    arg === '--leave' && args[index + 1] !== undefined ? [args[index + 1]] : [],
  ),
);

/** What a link error says: a module, or an export, not there. */
const LINK_ERROR =
  /SyntaxError|ERR_MODULE_NOT_FOUND|ERR_PACKAGE_PATH_NOT_EXPORTED|Cannot find (module|package)|does not provide an export named/u;

/** A file of a package's that only says what it is: its docs and license. */
const DOCS = /^(?:README|LICENSE|CHANGELOG)(?:\.md)?$|\.md$/iu;

/** Run `command`, failing as it fails; its output, if asked. */
function run(command, args, {cwd = root, quiet = false} = {}) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: quiet ? 'pipe' : 'inherit',
  });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} failed${quiet ? `:\n${result.stderr}` : ''}`,
    );
  }
  return result.stdout ?? '';
}

/** The framework's folders, as pnpm-workspace.yaml lists them, but apps/. */
function memberFolders() {
  const lines = readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8').split(
    '\n',
  );
  const folders = [];
  let inPackages = false;
  for (const line of lines) {
    if (/^packages:/u.test(line)) {
      inPackages = true;
      continue;
    }
    if (inPackages && /^\S/u.test(line)) break;
    const glob = /^\s+-\s+(\S+)/u.exec(line)?.[1];
    if (!inPackages || glob === undefined || glob.startsWith('apps/')) continue;
    if (glob.endsWith('/*')) {
      const parent = join(root, glob.slice(0, -2));
      for (const name of readdirSync(parent).sort()) {
        folders.push(join(parent, name));
      }
    } else {
      folders.push(join(root, glob));
    }
  }
  return folders;
}

/** Each package the repositories publish: its folder and manifest. */
function publishable() {
  return memberFolders()
    .filter(dir => existsSync(join(dir, 'package.json')))
    .map(dir => ({
      dir,
      manifest: JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')),
    }))
    .filter(({manifest}) => manifest.private !== true && manifest.name)
    .filter(({manifest}) => !leftOut.has(manifest.name));
}

/** The file `pnpm pack` makes of a package. */
function tarballName({name, version}) {
  return `${name.replace(/^@/u, '').replace('/', '-')}-${version}.tgz`;
}

/** Every file under `dir`, `/`-separated, relative to it. */
function filesUnder(dir, base = dir) {
  return readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const path = join(dir, entry.name);
    return entry.isDirectory()
      ? filesUnder(path, base)
      : [relative(base, path).split('\\').join('/')];
  });
}

/** The files that differ between two unpacked packages. */
function differences(a, b) {
  const left = new Set(filesUnder(a));
  const right = new Set(filesUnder(b));
  const all = [...new Set([...left, ...right])].sort();
  return all.filter(
    file =>
      !left.has(file) ||
      !right.has(file) ||
      !readFileSync(join(a, file)).equals(readFileSync(join(b, file))),
  );
}

/** The tarball's URL of `name@version` on npm; none if npm has it not. */
function publishedTarball(name, version, cwd) {
  const result = spawnSync('pnpm', ['view', `${name}@${version}`, 'dist.tarball'], {
    cwd,
    encoding: 'utf8',
  });
  const url = result.stdout.trim();
  return result.status === 0 && url !== '' ? url : undefined;
}

/** The framework's packages `manifest` depends on, by name. */
function internalDependencies(manifest, names) {
  return Object.keys({
    ...manifest.dependencies,
    ...manifest.optionalDependencies,
    ...manifest.peerDependencies,
  }).filter(name => names.has(name));
}

const work = mkdtempSync(join(tmpdir(), 'release-check-'));
let failed = false;
try {
  if (build) run('pnpm', ['build']);

  // Pack, unpack, and compare with npm's.
  const tarballs = join(work, 'tgz');
  mkdirSync(tarballs);
  const packages = [];
  for (const {dir, manifest} of publishable()) {
    run('pnpm', ['pack', '--pack-destination', tarballs], {cwd: dir, quiet: true});
    const tarball = join(tarballs, tarballName(manifest));
    const local = join(work, 'local', manifest.name);
    mkdirSync(local, {recursive: true});
    run('tar', ['-xzf', tarball, '-C', local]);
    const packed = JSON.parse(
      readFileSync(join(local, 'package', 'package.json'), 'utf8'),
    );
    const url = publishedTarball(manifest.name, manifest.version, work);
    let status = 'new';
    let changed = [];
    if (url !== undefined) {
      const remote = join(work, 'remote', manifest.name);
      mkdirSync(remote, {recursive: true});
      const archive = join(remote, 'published.tgz');
      writeFileSync(archive, Buffer.from(await (await fetch(url)).arrayBuffer()));
      run('tar', ['-xzf', archive, '-C', remote]);
      changed = differences(join(local, 'package'), join(remote, 'package'));
      status =
        changed.length === 0
          ? 'published'
          : changed.every(file => DOCS.test(file))
            ? 'docs'
            : 'changed';
    }
    packages.push({manifest: packed, tarball, status, changed});
  }
  const names = new Set(packages.map(({manifest}) => manifest.name));

  console.log('\n== Versions');
  for (const name of leftOut) console.log(`   ${name}: left out, as npm has it`);
  for (const {manifest, status, changed} of packages) {
    const id = `${manifest.name}@${manifest.version}`;
    if (status === 'published') console.log(`   ${id}: as published`);
    if (status === 'new') console.log(`   ${id}: new, to publish`);
    if (status === 'docs') {
      console.log(
        `   ${id}: as published but for its docs (${changed.join(', ')}), which npm shows as published until a version of its own`,
      );
    }
    if (status === 'changed') {
      failed = true;
      console.log(
        `   ${id}: CHANGED since it was published; give it a version of its own (${changed.slice(0, 5).join(', ')}${changed.length > 5 ? ', …' : ''})`,
      );
    }
  }

  // What a person installs once the new ones are published: each package in
  // a project of its own, as it is installed, its peers with it, the new ones
  // from their tarballs, every other version from npm.
  const fresh = packages.filter(({status}) => status === 'new');
  const allowBuilds = /^allowBuilds:\n(?:[ #].*\n)*/mu.exec(
    readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8'),
  )?.[0];
  const settings = [
    'minimumReleaseAge: 0',
    allowBuilds ?? '',
    'overrides:',
    ...fresh.map(
      ({manifest, tarball}) =>
        `  '${manifest.name}@${manifest.version}': 'file:${tarball}'`,
    ),
    fresh.length === 0 ? '  {}' : '',
    '',
  ].join('\n');
  const home = join(work, 'home');
  mkdirSync(home);
  console.log('\n== Installing each as a person would, outside the workspace');
  let checked = 0;
  for (const {manifest: packed} of packages) {
    const install = join(work, 'install', packed.name);
    mkdirSync(install, {recursive: true});
    // With its optional peers, as one who uses what needs them installs them.
    const optional = Object.fromEntries(
      Object.entries(packed.peerDependenciesMeta ?? {})
        .filter(([, {optional}]) => optional === true)
        .map(([name]) => [name, packed.peerDependencies?.[name]])
        .filter(([, range]) => range !== undefined),
    );
    writeFileSync(
      join(install, 'package.json'),
      `${JSON.stringify({name: 'release-check', private: true, type: 'module', dependencies: {[packed.name]: packed.version, ...optional}}, null, 2)}\n`,
    );
    // A workspace of its own, outside this one: its settings are its own.
    writeFileSync(join(install, 'pnpm-workspace.yaml'), settings);
    run('pnpm', ['install'], {cwd: install, quiet: true});
    // What is installed, which is npm's for a version it has.
    const manifest = JSON.parse(
      readFileSync(
        join(install, 'node_modules', packed.name, 'package.json'),
        'utf8',
      ),
    );
    // Each module, imported, and each command, run with --help, each in a
    // process of its own: only a link error fails.
    const smoke = [];
    for (const [key, target] of Object.entries(manifest.exports ?? {})) {
      if (key === './package.json' || key.includes('*') || key === './client') {
        continue;
      }
      if (typeof target === 'string' && !/\.m?js$/u.test(target)) continue;
      const spec =
        key === '.' ? manifest.name : `${manifest.name}${key.slice(1)}`;
      smoke.push({
        what: `import ${spec}`,
        args: ['--input-type=module', '-e', `await import(${JSON.stringify(spec)})`],
      });
    }
    const bins =
      typeof manifest.bin === 'string'
        ? {[manifest.name.split('/').pop()]: manifest.bin}
        : (manifest.bin ?? {});
    for (const [bin, path] of Object.entries(bins)) {
      smoke.push({
        what: `${bin} --help`,
        args: [join(install, 'node_modules', manifest.name, path), '--help'],
      });
    }
    for (const {what, args} of smoke) {
      checked += 1;
      const result = spawnSync(process.execPath, args, {
        cwd: install,
        encoding: 'utf8',
        timeout: 20_000,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          HOME: home,
          XDG_CONFIG_HOME: join(home, '.config'),
          FLEET_HOME: join(home, '.fleet'),
        },
      });
      const output = `${result.stdout}${result.stderr}`;
      if (!LINK_ERROR.test(output)) continue;
      failed = true;
      const lines = output.split('\n');
      const line =
        lines.find(text => /^\w*Error\b|^Error \[/u.test(text.trim())) ??
        lines.find(text => LINK_ERROR.test(text));
      console.log(`   ${manifest.name}@${manifest.version}: ${what}: ${line?.trim()}`);
    }
  }
  console.log(`   ${checked} imports and commands tried, in ${packages.length} installs`);

  // The order to publish the new ones in.
  if (fresh.length > 0) {
    const order = [];
    const placed = new Set();
    const visit = name => {
      if (placed.has(name)) return;
      placed.add(name);
      const entry = fresh.find(({manifest}) => manifest.name === name);
      if (entry === undefined) return;
      for (const dependency of internalDependencies(entry.manifest, names)) {
        visit(dependency);
      }
      order.push(`${name}@${entry.manifest.version}`);
    };
    for (const {manifest} of fresh) visit(manifest.name);
    console.log(`\n== To publish, in this order\n   ${order.join('\n   ')}`);
  }
  console.log(failed ? '\nrelease check: FAILED' : '\nrelease check: ok');
} finally {
  rmSync(work, {recursive: true, force: true});
}
process.exit(failed ? 1 : 0);
