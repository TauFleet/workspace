# TauFleet workspace

The development workspace of TauFleet's repositories, each a submodule
here, and one pnpm workspace across them, so that each builds on the
others as they are checked out, before any is published:

| Submodule | Repository |
|---|---|
| `tau` | [TauFleet/tau](https://github.com/TauFleet/tau): the TAU format, its spec, the client and backend SDKs, and the `tau` command |
| `fleet` | [TauFleet/fleet](https://github.com/TauFleet/fleet): the gateway, the fleet SDK, and the box runtime |
| `notes` | [TauFleet/notes](https://github.com/TauFleet/notes): fleet-notes, the example service, in a repository of its own |
| `dsh-tau` | [TauFleet/dsh-tau](https://github.com/TauFleet/dsh-tau): tau and fleet in dsh, and fleet-trace |

Each repository builds, tests and installs on its own too; this workspace
is only how they are developed together. What installs from npm is each
repository's own: dsh-tau's docs/install.md installs the whole stack.

## Shared-box integration review

The [review anchor](<docs/shared-box-integration.md>) defines this branch's
minimal scope, pinned combination, reproducible checks and known limitations.
Use this joint workspace for the current unpublished dev-package combination;
the anchor distinguishes published-branch results from private experiments.

## Setting it up

On linux, with Docker and pnpm on the PATH, and dsh installed globally as
dsh-tau's docs/install.md says, or the one dsh-tau pins, run as
`pnpm -C dsh-tau exec dsh` in place of `dsh`:

1. Clone with the submodules, or fetch them in a clone made without:

   ```
   git clone --recursive git@github.com:TauFleet/workspace.git
   git submodule update --init
   ```

2. Install here only, then build every repository, each after what it
   builds on, and pull the gateway's own image:

   ```
   pnpm install
   pnpm build
   docker pull node:26.9.0-trixie
   ```

3. Link the checkout's dsh-tau into a profile:

   ```
   dsh plugin --profile web add ./dsh-tau/packages/dsh-tau
   ```

   Optionally after it, `./dsh-tau/packages/dsh-basic`. dsh then loads
   the checkout's latest build each time it starts.

4. Link the `tau`, `fleet-gateway`, `fleet` and `fleet-notes` commands, which follow the
   checkout's builds, and have `tau` run on dsh-tau's backend by default:

   ```
   pnpm add --global "link:$PWD/tau" "link:$PWD/fleet/packages/fleet-gateway" "link:$PWD/fleet/packages/fleet" "link:$PWD/notes"
   mkdir -p ~/.config/tau && printf 'adaptor: fleet\n' > ~/.config/tau/config.yaml
   ```

5. Run the gateway, the notes service, and dsh, each in a terminal of
   its own:

   ```
   fleet-gateway
   fleet-notes
   dsh web
   ```

## Working here

- `pnpm build`, `pnpm test` and `pnpm lint` here run every repository's;
  a repository's own scripts, such as fleet's and tau's
  `test:node-floor`, or dsh-tau's fleet-trace, run inside it, on what is
  installed here.
- `pnpm try:service` builds and tests a copy of the notes repository on
  its own, from fleet's packages as packed, as a service's author would
  install them once published (scripts/try-service-out-of-tree.mjs).
- An install inside a repository installs it on its own, from its own
  lockfile, until the next install here.
- A change is a commit in a submodule, pushed to its repository, then a
  commit here with the submodules at it, so each commit here names the
  commits that build together. `git submodule update --remote` moves each
  to its repository's `main`.
