#!/bin/sh
# cspell:ignore toplevel
# Stackra file contract:
# Purpose: finds this repository's own lefthook for the git hooks and runs it, or stops with one clear message.
#          `lefthook install` writes hook scripts into .git/hooks that call the command named by the `lefthook:` key
#          of lefthook.yml, which is this script. Without that key the hook scripts fall back to a long chain of
#          guesses (any `lefthook` on PATH, then `pnpm`, `swift`, `mint`, `uv` and more), so in a git worktree with
#          no node_modules a hook could run an unrelated program of the same or a similar name that happened to be
#          installed (a "mint" docs CLI once ran in place of the hooks). This script looks in exactly two
#          places, both owned by the repository:
#            1. the workspace install, `<worktree>/node_modules/.bin/lefthook` (the `release` catalog version);
#            2. the version mise.toml pins (`"npm:lefthook"`), found with `mise which`, which only ever answers
#               with a tool mise manages for this folder; mise installs it first when it is missing.
#          It never looks lefthook up on PATH. When neither place has it, the hook exits with status 1 and says
#          which tool is missing and how to get it.
# Boundary: resolves and execs one binary with the arguments git's hook script passed (`run <hook> <git args>`);
#           reads no secret and writes nothing but mise's own tool cache. The `LEFTHOOK_BIN` variable, which the
#           generated hook scripts read before this one, still wins: setting it is an explicit choice of binary.
#           .github/scripts/__tests__/lefthook-resolve.test.mjs runs it with a decoy `lefthook` and `mint` on PATH.
# Runtime: POSIX sh (git runs hooks with sh, from the top of the worktree)
# Governing contract: Stackra ADR 0027 (one pinned toolchain for editor, hooks and CI)

# The worktree the hook runs in. Git starts hooks at the top of the worktree, so `.` is the fallback when
# `git rev-parse` cannot answer (it always can inside a hook; the fallback keeps a direct call working).
top="$(git rev-parse --show-toplevel 2>/dev/null)" || top="."

# 1. The workspace install of this worktree: the version the `release` catalog of pnpm-workspace.yaml pins.
installed="$top/node_modules/.bin/lefthook"
if [ -x "$installed" ]; then
  exec "$installed" "$@"
fi

# 2. The version mise.toml pins. `mise which` names the binary of a tool mise manages for this folder and fails
#    for anything else, so a lefthook found on PATH is never the answer. When the pin is not installed yet, mise
#    installs that one tool (its output goes to stderr, so the hook's own output stays clean) and is asked again.
if command -v mise >/dev/null 2>&1 && grep -qs '^"npm:lefthook"' "$top/mise.toml"; then
  pinned="$(cd "$top" && mise which lefthook 2>/dev/null)"
  if [ -z "$pinned" ]; then
    (cd "$top" && mise install npm:lefthook >&2) && pinned="$(cd "$top" && mise which lefthook 2>/dev/null)"
  fi
  if [ -n "$pinned" ] && [ -x "$pinned" ]; then
    exec "$pinned" "$@"
  fi
fi

# Neither place has it: stop the hook with one message that names the tool and the fix, never guess further.
echo "git hook stopped: this repository's lefthook was not found (no $installed, and no lefthook pinned by mise.toml that mise could install). Run \`pnpm install\` in this worktree, or install mise and run \`mise trust && mise install\` here, then try again." >&2
exit 1
