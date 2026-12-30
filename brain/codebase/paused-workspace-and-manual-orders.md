# Paused workspace and manual orders

`start --paused` processes controls while skipping the scheduling brief and new dispatches. Reconciliation can still insert an internal schedule order. Use `orderVisibility(snapshot)` when displaying order counts, progress, and topology.

The AI connections form queues a single stage with an explicit provider, model, and skill. A scheduler steer on a non-steerable CLI refreshes the schedule entry and must preserve other orders. The web acknowledgement covers receipt of the command. Check the resulting snapshot for actual queued work.

All writers to `control.ndjson` must take `control.lock` through `loop.AppendControlCommand`. The loop holds this lock across reading, applying and truncating commands. Writing an empty queue back to disk generates another control event.

See [[codebase/scheduler-steer-alias-prefers-live-session]] and [[codebase/sidebar-stage-list-labels-and-visibility]].
