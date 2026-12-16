# TauFleet workspace

The development workspace of TauFleet's repositories, each a submodule
here, and one pnpm workspace across them, so that each builds on the
others as they are checked out, before any is published:

| Submodule | Repository |
|---|---|
| `arun` | [TauFleet/arun](https://github.com/TauFleet/arun): arun's API, calling agents with files and JSON: its spec, the adaptor, the rpc and loopback adaptors, and the backend's helpers |
| `tau` | [TauFleet/tau](https://github.com/TauFleet/tau): on arun, the client SDK and the `tau` command, calling agents by name or as TAUs; the TAU format, its spec, and the runner's helpers |
| `fleet` | [TauFleet/fleet](https://github.com/TauFleet/fleet): the gateway, which calls agents through its own service `arun`, on arun's router, and models through pi-ai, keeping its users' credentials; the fleet SDK, and the box runtime |
| `notes` | [TauFleet/notes](https://github.com/TauFleet/notes): fleet-notes, the example service, in a repository of its own |
| `dsh-arun` | [TauFleet/dsh-arun](https://github.com/TauFleet/dsh-arun): agents run as dsh sessions in the gateway's boxes, served as arun backends, which a harness is built on |
| `dsh-tau` | [TauFleet/dsh-tau](https://github.com/TauFleet/dsh-tau): the TAU runner, a harness on dsh-arun, served as the service `tau`; dsh-basic; and fleet-trace |

Each repository builds, tests and installs on its own too; this workspace
is only how they are developed together. What installs from npm is each
repository's own: dsh-tau's docs/deploy.md deploys the whole stack.

## Setting it up

On linux, with Docker and pnpm on the PATH, and dsh installed globally as
dsh-tau's docs/deploy.md says, or the one dsh-tau pins, run as
`pnpm -C dsh-tau exec dsh` in place of `dsh`:

1. Clone with the submodules, or fetch them in a clone made without:

   ```
   git clone --recursive https://github.com/TauFleet/workspace.git
   git submodule update --init
   ```

2. Install here only, then build every repository, each after what it
   builds on, and pull the gateway's own image:

   ```
   pnpm install
   pnpm build
   docker pull node:26.9.0-trixie
   ```

3. Link the checkout's dsh-arun and dsh-tau into a profile, in this order:

   ```
   dsh plugin --profile web add ./dsh-arun ./dsh-tau/packages/dsh-tau
   ```

   Optionally after it, `./dsh-tau/packages/dsh-basic`. dsh then loads
   the checkout's latest build each time it starts.

4. Install the commands from the checkout, each linked, so that it follows
   the checkout's builds: `pnpm link:global <name> …` installs the
   workspace, builds each and what it builds on, and links it globally, of
   `fleet-gateway`, `fleet`, `tau` and `fleet-notes`
   (scripts/link-global.mjs). Then make this machine's user the gateway's
   first admin, with a client config reaching it as that admin, and have
   `tau` call agents through the gateway by default:

   ```
   pnpm link:global fleet-gateway fleet tau fleet-notes
   fleet-gateway init
   tau config adaptor fleet
   ```

5. Run the gateway, the notes service, and dsh, each in a terminal of
   its own:

   ```
   fleet-gateway
   fleet-notes
   dsh web
   ```

6. Sign in to a model provider on the gateway, whose models runs' sessions
   use through dsh-arun's route `fleet` (fleet's
   docs/fleet-gateway/models.md):

   ```
   fleet models login <provider>
   ```

## Working here

- `pnpm build`, `pnpm test` and `pnpm lint` here run every repository's;
  a repository's own scripts, such as fleet's and tau's
  `test:node-floor`, or dsh-tau's fleet-trace, run inside it, on what is
  installed here.
- `pnpm try:service` builds and tests a copy of the notes repository on
  its own, from fleet's packages as packed, as a service's author would
  install them once published (scripts/try-service-out-of-tree.mjs).
- `pnpm release:check` checks what the repositories would publish, before
  any of it is: each package not private, built and packed as `npm publish`
  packs it, compared with the same version on npm, a package changed under a
  version npm has failing, as it needs a version of its own, one whose docs
  alone changed said; then each installed as a person installs it, in a
  project of its own outside the workspace, the new versions from their
  tarballs and every other from npm, its modules imported and its commands
  run with `--help`, a missing module or export failing; and the new ones
  in the order to publish them (scripts/release-check.mjs); `--leave
  <name>` leaves a package out of a release, npm's version of it standing.
- An install inside a repository installs it on its own, from its own
  lockfile, until the next install here.
- A change is a commit in a submodule, pushed to its repository, then a
  commit here with the submodules at it, so each commit here names the
  commits that build together. `git submodule update --remote` moves each
  to its repository's `main`.

## Applications

An application built on the framework, such as a harness on dsh-arun, is a
repository of its own, developed on its own on what npm has, as its README
says. It is developed here only beside a change to a framework package it
builds on, before that is published: cloned into `apps/`, which, like the
list of what to clone, `apps.local`, is this machine's own, not the
workspace's, so that no application's name or access is the workspace's
concern.

```
echo <an application's repository URL> >> apps.local
pnpm apps:clone              # each into apps/<name>, with its submodules
pnpm install                 # here, as for the framework's own repositories
pnpm build                   # the framework's checkouts it builds on
cd apps/<name>
pnpm test                    # and its own scripts, as its README says, on what is installed here
```

- **Its dependencies are the checkouts here.** Each package under `apps/` is
  one of this pnpm workspace's (`apps/*`), and pnpm-workspace.yaml overrides
  each of the framework's published packages with its checkout, at whatever
  version, wherever it is depended on: the application's package.json keeps
  pinning published versions, as it does on its own, and changes for none
  of this.
- **Its scripts run inside it**, on what is installed here, its
  `verifyDepsBeforeRun: false` keeping them from installing it on its own;
  `pnpm build`, `pnpm test` and `pnpm lint` here are the framework's alone.
- **A change is a commit in each repository**, the framework's pushed and
  pinned here as any is, the application's pushed to its own repository,
  with nothing to commit here.
- **To release it,** the framework's packages it needs go first: `pnpm
  release:check`, then each published, in the order it says. The
  application then pins their new versions, as it would on its own, and an
  image of it, or a checkout of its own, installs them from npm.
