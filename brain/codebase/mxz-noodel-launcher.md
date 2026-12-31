# mxz_noodel launcher

`pnpm build` embeds the UI once. The executable name selects CLI behavior. Bare `mxz_noodel` opens the paused workspace, while bare `noodle` shows help. Keep the installed filename when moving the standalone binary.

`pnpm install:mxz` replaces the personal copy in the user's `.local/bin` so it survives worktree removal. The project lock and runtime directory are shared with upstream. Test startup in a disposable Git repository.

See [[codebase/paused-workspace-and-manual-orders]] and [[codebase/root-tests-require-ui-dist-assets]].
