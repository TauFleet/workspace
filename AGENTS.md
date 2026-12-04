- Commit to the dev branch by default; merge it into main only when told
  to explicitly.
- Don't leave co-developed notes in commit message.
- This is the development workspace: the code is in the submodules, each a
  repository of its own with its own CLAUDE.md. Commit in the submodule,
  push it, then commit here with the submodule at it.
- The repositories are separate: nothing in one names where another is
  checked out; they reach each other by package name and version, and
  their docs by URL. This workspace alone resolves them for development.
