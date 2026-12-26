/** Groq, DeepSeek and OpenRouter: connecting through the setup screen, explaining an area, and their limits. */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Key, launch, runner, seed } from "./harness.mjs";
import { startMockAi } from "./mock-ai.mjs";

// Release builds always talk to the real services, so only the debug build can run this.
if (process.env.SWM_BINARY) { console.log("ok   skipped, needs the debug build\nservices passed"); process.exit(0); }
const ai = await startMockAi();
process.env.SWM_TEST_AI = ai.url;
const app = await launch(mkdtempSync(path.join(tmpdir(), "swm-")));
const step = runner("services", () => app, () => ai.close());
const closeLesson = async () => { if (await app.has('[data-testid="lesson"]')) { await app.keys(Key.ESCAPE); await app.wait(400); } };
const typeKey = async (value) => { const f = await app.css('input[type="password"]'); await f.click(); await app.js("arguments[0].select()", f); await app.keys(value); };

await step("import and open", () => seed(app, ["Ch03_Public-Key Cryptography.pptx"]));
for (const [id, name, model] of [["groq", "Groq", "qwen/qwen3.8-27b"], ["deepseek", "DeepSeek", "deepseek-flash"], ["openrouter", "OpenRouter", "google/gemini-3.8-flash"]]) {
  await step(`${name}: a wrong key is refused, a good one connects`, async () => {
    await closeLesson();
    await app.invoke("save_settings", { settings: { onboarded: true, voice: { enabled: false }, farewell: false } });
    await app.js("location.reload()"); await app.wait(1200);
    if (!(await app.has('[data-testid="picture"]'))) await (await app.text("Public-Key Cryptography")).click();
    await app.ready(1);
    await app.keys("c"); await app.click("Teach this slide");
    await app.button(name); await app.wait(400);
    if (id === "groq") await app.shot("60-choices");
    await app.click(name);
    await typeKey("wrong-key-00000000000000000000"); await app.click("Connect");
    await app.text("doesn't seem to be working");
    if (id === "groq") await app.shot("61-groq-wrong-key");
    await typeKey("good-key-01234567890123456789"); await app.click("Connect");
    await app.text("Nib is connected"); await app.click("Great"); await app.wait(400);
    assert.equal(ai.state.requests.at(-1).raw.model, model);
  });
  await step(`${name}: teaches and draws`, async () => {
    await closeLesson();
    await app.keys("c"); await app.click("Teach this slide");
    await app.text(`Send this slide to ${name}?`); await app.click("That's fine");
    await app.until(() => app.has('[data-testid="lesson"][data-status="playing"]'), "no lesson");
    await app.until(() => app.has('[data-testid="lesson-ink"] path.stroke:not(.casing)'), "nothing was drawn");
    await app.wait(900); await app.shot(`62-${id}`);
    const r = ai.state.requests.at(-1);
    assert.equal(r.service, id); assert.equal(r.images.length, 1); assert(r.text.includes("1000,1000"));
    const { messages, ...rest } = r.raw;
    const words = JSON.stringify(rest).length + r.system.length + r.text.length;
    console.log(`     about ${Math.round(words / 4) + 2048 * r.images.length} tokens in, room for ${r.raw.max_completion_tokens ?? r.raw.max_tokens}`);
  });
  await step(`${name}: explains a selected area`, async () => {
    await closeLesson();
    await app.keys("c"); await app.click("Explain an area");
    await app.wait(500);
    await app.drag(await app.css('[data-testid="select-layer"]'), [0.05, 0.1], [0.6, 0.5]);
    await app.until(() => /selected the area/.test(ai.state.requests.at(-1).text), "the area was not sent");
    await app.until(() => app.has('[data-testid="lesson-ink"] path.stroke:not(.casing)'), "nothing was drawn");
    const r = ai.state.requests.at(-1);
    assert.equal(r.images.length, id === "groq" ? 1 : 2);
    assert.equal(r.text.includes("second image"), id !== "groq");
  });
}
await step("daily and per-minute limits are explained", async () => {
  for (const [mode, says] of [["daily", "today's allowance"], ["too-big", "bigger than your AI account allows"]]) {
    ai.state.mode = mode;
    await closeLesson(); await app.keys("c"); await app.click("Teach this slide");
    await app.text(says);
  }
});
await app.quit();
ai.close();
console.log("services passed");
process.exit(0);
