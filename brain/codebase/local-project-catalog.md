# Local Project Catalog

The multi-project view uses one record per canonical project path under the user's Noodle config directory. `NOODLE_PROJECTS_DIR` can redirect the catalog for tests. Each `noodle start` registers its own project and, once the web server listens, records its loopback URL.

The URL is a last-known address, not proof that the project is running. The projects API probes `/api/projects/self` and verifies the returned project identity before showing an online workspace or forwarding pause/resume. Do not clear the URL during shutdown: the previous server's cleanup can race a replacement server's registration and erase its new URL. A failed probe already marks the project offline.

The receiving project verifies the selected ID on every forwarded action. Both the catalog and the project editor use loopback and same-origin guards outside the dev CORS middleware. The catalog resolves aliases by file identity and counts scheduler-only orders using the sidebar's bootstrap rule. Set `NOODLE_PROJECTS_DIR` to a temporary location for tests that start a server or run a scheduling cycle.
