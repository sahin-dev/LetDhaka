// Runs every end-to-end suite: `npm run test:e2e` while `npm run dev` is running.
// The suites create their own records in the local database and remove them afterwards. Never point them at real data.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

try {
  const res = await fetch(`${process.env.E2E_BASE || "http://localhost:3000"}/api/health`);
  if (!res.ok) throw new Error(`health check returned ${res.status}`);
} catch (err) {
  console.error(`Start the app with "npm run dev" first (${err.message}).`);
  process.exit(1);
}

const failed = [];
for (const name of ["modes", "visits", "lifecycle", "rent", "admin", "agents"]) {
  console.log(`\n== ${name}`);
  const run = spawnSync(process.execPath, [fileURLToPath(new URL(`./${name}.mjs`, import.meta.url))], { stdio: "inherit" });
  if (run.status !== 0) failed.push(name);
}
console.log(failed.length ? `\nFailed suites: ${failed.join(", ")}` : "\nAll suites passed.");
process.exit(failed.length ? 1 : 0);
