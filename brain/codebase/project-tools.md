# Local project tools

Use the actual project root passed by cmd_start.go. Review diffs compare an order worktree with its base. The Git page uses the current checkout, its own index and HEAD. Use the preview version for single-file mutations and the document version for saves.

Project endpoints are served outside development CORS and require a matching loopback host, browser origin for mutations, and the project request header. Validate them in the embedded app built by pnpm build. Keep file write tests in disposable repositories, including linked worktrees.

A linked checkout can have writable source files and a read-only Git metadata directory. An index.lock permission error in a sandbox can reflect that boundary. Preserve uncommitted work for the authorized integration step.

See [[codebase/worktree-gotchas]] and [[codebase/paused-workspace-and-manual-orders]].
