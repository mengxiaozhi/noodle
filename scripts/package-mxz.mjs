import { copyFileSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const name = process.platform === "win32" ? "mxz_noodel.exe" : "mxz_noodel";
const install = process.argv[2] === "--install";
const dir = install ? join(homedir(), ".local", "bin") : "bin";
const target = join(dir, name);

// Replace the directory entry atomically, even if it was a symlink to noodle.
mkdirSync(dir, { recursive: true });
const temp = mkdtempSync(join(dir, ".mxz-"));
try {
  const staged = join(temp, name);
  copyFileSync(join("bin", install ? name : "noodle"), staged);
  renameSync(staged, target);
  console.log(target);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
