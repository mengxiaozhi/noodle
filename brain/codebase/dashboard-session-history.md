# Dashboard session history

The snapshot builds recent sessions from mise history. Map DurationS to DurationSeconds. A historical record lacks host, model and cost, so display missing details as an em dash. Only count successful terminal states as completed.

Resolve reviews by matching pending_reviews.session_id, then navigate with the matching order ID. A completed session without a pending review has its own actor history. Key feedback state by order ID so a refresh cannot move a draft to another review.

See [[codebase/paused-workspace-and-manual-orders]] and [[codebase/sidebar-stage-list-labels-and-visibility]].
