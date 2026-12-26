/** Everything that can go wrong with the AI, files and storage, and what the student sees. */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fixture, Key, launch, runner, seed, connected } from "./harness.mjs";
import { startMockAi } from "./mock-ai.mjs";

const data = mkdtempSync(path.join(tmpdir(), "swm-"));
const ai = await startMockAi();
let app = await launch(data);
const step = runner("trouble", () => app, () => ai.close());
const teach = async () => { if (await app.has('[data-testid="lesson"]')) { await app.keys(Key.ESCAPE); await app.wait(400); } await app.keys("c"); await app.click("Teach this slide"); };

await step("import and open", () => seed(app, ["Ch03_Public-Key Cryptography.pptx"], connected(ai)));
await step("each AI failure is explained in plain words", async () => {
  for (const [mode, says] of [["401", "doesn't seem to be working"], ["429", "slow down"], ["credits", "out of credit"], ["garbage", "came back garbled"]]) {
    ai.state.mode = mode;
    await teach();
    await app.text(says);
    if (mode === "401") { await app.wait(400); await app.shot("40-bad-key"); }
  }
});
await step("a dropped connection keeps what arrived", async () => {
  ai.state.mode = "drop";
  await teach();
  await app.until(async () => (await app.hasText("The public key")) || (await app.hasText("This is the public key")) || (await app.hasText("connection dropped")), "nothing shown");
  await app.shot("41-dropped");
});
await step("trying again works", async () => {
  ai.state.mode = "ok";
  await teach();
  await app.until(() => app.has('[data-testid="lesson"][data-status="playing"]'), "no lesson");
  await app.keys(Key.ESCAPE);
});
await step("stopping early cancels the request", async () => {
  ai.state.delay = 400;
  await teach(); await app.wait(300);
  await app.click("Stop"); await app.wait(300);
  assert(!(await app.has('[data-testid="lesson"]')));
  ai.state.delay = 12;
});
await step("offline: Nib says so, reading carries on", async () => {
  ai.close();
  await teach();
  await app.text("You seem to be offline");
  await app.shot("42-offline");
  await app.keys(Key.ESCAPE);
  await app.keys(Key.ARROW_RIGHT); await app.ready(2);
});
await step("the same file twice", async () => {
  await app.click("Back to my courses"); await app.wait(400);
  await app.drop(fixture("Ch03_Public-Key Cryptography.pptx"));
  await app.click("Add 1 file");
  await app.text("You already have this one");
  await app.wait(300); await app.shot("43-duplicate");
  await app.click("Add a second copy");
  await app.button("Open it", 60_000);
  await app.click("Done");
});
await step("without a password store the key is only kept for this run", async () => {
  const s = await app.invoke("set_key", { name: "openai", value: "sk-test-0123456789abcdef0123456789" });
  assert.equal(s.present, true);
  console.log(`     persisted: ${s.persisted}`);
  if (process.env.SWM_NO_KEYRING) assert.equal(s.persisted, false);
  assert(!JSON.stringify(s).includes("0123456789abcdef"), "the key must not come back to the page");
});
await step("the key is nowhere in the data folder", async () => {
  const { execSync } = await import("node:child_process");
  assert.equal(execSync(`grep -rl "sk-test-0123" ${data} || true`).toString(), "");
  await app.invoke("delete_key", { name: "openai" });
});
await step("deleting a lecture and moving files leaves the originals alone", async () => {
  const { existsSync } = await import("node:fs");
  await app.invoke("delete_all_materials");
  assert(existsSync(fixture("Ch03_Public-Key Cryptography.pptx")));
});
await app.quit();
console.log("trouble passed");
process.exit(0);
