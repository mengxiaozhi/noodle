# GUI config editor

- The Settings page reads and saves the exact project-root `.noodle.toml` through `/api/project/config`. This route is inside the loopback, same-origin project API guard, not the public `/api/config` summary endpoint.
- The form patches only edited TOML assignments, preserving other sections and comments. Existing adapters are editable; adding or removing adapters remains available through the built-in IDE.
- The project API performs version checks, uses `os.Root` to reject symlinks, validates the TOML, and writes with an atomic rename. The running loop keeps its startup configuration; restart Noodle after saving.

The editor replaces parsed TOML value ranges and verifies the new value after parsing again. Keep the original document and version together while the form is dirty. A background refresh can reveal a conflict but cannot advance the draft's version. A missing file and an empty file have distinct versions. New configuration files are private to the user.
