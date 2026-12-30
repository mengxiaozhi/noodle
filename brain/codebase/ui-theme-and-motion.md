# UI theme and motion

- Set shared colors in `ui/src/app.css` and interaction timing in `motion.css`. The work surface uses `workspace.css`, followed by dashboard, board and activity styles. The local Git and IDE views load `studio.css`.
- `SelectionMarker` measures the selected sibling inside its positioned parent. Observe every sibling so translations, responsive wrapping and counts cannot displace the highlight.
- The feed virtualizes old rows. Keep the `[data-virtualized]` animation exceptions in `noodle.css` to avoid replaying entrances on scroll.
- Prefer motion driven by state changes. Respect reduced motion in CSS and in the Web Animations API. Exercise both modes with `e2e/ui/motion.spec.ts`, including an actual snapshot change over the test WebSocket.

See [[codebase/dashboard-session-history]].
