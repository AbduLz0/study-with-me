/** Runs every end-to-end file side by side, each with its own screen, session and port. */
import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { artifacts } from "./harness.mjs";

const here = import.meta.dirname;
if (!existsSync(path.join(artifacts, "fixtures"))) await new Promise((ok) => spawn("python3", [path.join(here, "make_fixtures.py")], { stdio: "inherit" }).on("exit", ok));
const wanted = process.argv.slice(2);
const files = readdirSync(here).filter((f) => /^\d\d-.*\.mjs$/.test(f) && (!wanted.length || wanted.some((w) => f.includes(w))));
const results = await Promise.all(files.map((f, i) => new Promise((done) => {
  const p = spawn("dbus-run-session", ["--", "xvfb-run", "-a", "-s", "-screen 0 1600x1000x24", process.execPath, path.join(here, f)], { env: { ...process.env, SWM_PORT: String(4444 + i * 10) } });
  let out = "";
  p.stdout.on("data", (d) => (out += d));
  const limit = setTimeout(() => { out += "\nFAIL timed out"; p.kill(); }, 240_000);
  p.on("exit", (code) => { clearTimeout(limit); console.log(`\n${f}\n${out.split("\n").filter((l) => /^(ok|FAIL|     |\s+at .*e2e|\w*Error)|passed$/.test(l)).join("\n")}`); done(code === 0); });
})));
process.exit(results.every(Boolean) ? 0 : 1);
