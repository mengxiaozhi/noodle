# Adapters

This is not part of Noodle itself. These are the Noodle project's own backlog adapters — the scripts that Noodle uses to manage its own `brain/todos.md` backlog when running Noodle on itself. The default for new projects is `todos.md` (see `defaults/adapters/`).

Other projects using Noodle write their own adapters (conventionally at `adapters/`).

For a focused run, set `NOODLE_TODO_IDS=120,121` when starting this project's loop. The sync adapter reads only those IDs from the same backlog in file order. Leaving the variable unset includes all items. This filter affects backlog discovery only. Existing orders, manual requests and scheduler guidance are separate.
