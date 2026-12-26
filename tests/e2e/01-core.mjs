/** First launch to on-slide teaching, with the real app, database and importer. */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fixture, Key, launch, runner } from "./harness.mjs";
import { startMockAi } from "./mock-ai.mjs";

const data = mkdtempSync(path.join(tmpdir(), "swm-"));
const ai = await startMockAi();
let app = await launch(data);
const step = runner("core", () => app, () => ai.close());

await step("welcome screen", async () => { await app.text("Your study space, made a little friendlier."); await app.shot("01-welcome"); await app.click("Get started"); });
await step("semester and course", async () => {
  const i = await app.css('input[placeholder="Cryptography"]');
  await i.sendKeys("Cryptography", Key.ENTER, "Networks", Key.ENTER);
  await app.text("Networks");
  await app.wait(300);
  await app.shot("02-semester");
  await app.click("Next");
});
await step("drop files during onboarding", async () => {
  await app.text("Got any slides handy?");
  await app.drop(fixture("Ch03_Public-Key Cryptography.pptx"), fixture("Lecture 4 - Hash Functions.pdf"), fixture("damaged.pdf"), fixture("damaged.pptx"), fixture("notes.txt"));
  await app.text("5 ready to add");
  await app.shot("03-slides");
  await app.click("Next");
});
await step("skip AI setup", async () => { await app.text("Want to switch me on?"); await app.wait(300); await app.shot("04-ai"); await app.click("I'll do this later"); });
await step("import a PowerPoint and a PDF; report the bad files", async () => {
  await app.button("Add 4 files");
  assert.equal(await (await app.css('input[aria-label="Chapter"]')).getAttribute("value"), "Chapter 3: Public-Key Cryptography");
  await app.shot("05-import");
  await app.click("Add 4 files");
  await app.wait(700);
  await app.shot("06-importing");
  await app.button("Open the first one", 90_000);
  assert(await app.hasText("animations"), "should disclose animations");
  assert(await app.hasText("It may be damaged"), "should explain the damaged file");
  await app.shot("07-imported");
});
await step("open the PowerPoint in the reader", async () => {
  await app.click("Open the first one");
  await app.ready(1);
  await app.wait(400);
  await app.shot("08-reader");
});
await step("navigate by keyboard to the diagram", async () => {
  await app.keys(Key.ARROW_RIGHT); await app.keys(Key.ARROW_RIGHT);
  await app.ready(3);
  assert.equal(await app.slide(), 3);
  await app.wait(300);
});
await step("menu opens from Nib; asking without a key opens setup", async () => {
  await (await app.css('[data-testid="nib"]')).click();
  await app.text("Explain an area");
  await app.wait(300);
  await app.shot("09-menu");
  await app.click("Teach this slide");
  await app.text("Connect Nib");
  await app.shot("10-setup");
});
await step("connect a service through the wizard", async () => {
  await app.click("Another service");
  const f = await app.css('[role="dialog"] input.field');
  await f.clear(); await f.sendKeys(ai.url);
  await app.click("Connect");
  await app.text("Nib is connected");
  await app.wait(500);
  await app.shot("11-connected");
  await app.click("Great");
});
await step("select an area and consent once", async () => {
  await app.wait(400);
  await app.keys("e");
  const layer = await app.css('[data-testid="select-layer"]');
  await app.shot("12-select");
  await app.drag(layer, [0.05, 0.18], [0.85, 0.6]);
  await app.text("Send this slide to Another service?");
  await app.wait(300);
  await app.shot("13-consent");
  assert.equal(ai.state.requests.length, 1, "nothing may be sent before consent");
  await app.click("That's fine");
});
await step("lesson starts, draws and stays aligned", async () => {
  await app.until(() => app.has('[data-testid="lesson"][data-status="playing"]'), "lesson never played");
  await app.until(() => app.has('[data-testid="lesson-ink"] path.stroke:not(.casing)'), "the circle was never drawn");
  await app.click("Pause");
  await app.wait(900);
  await app.shot("14-step1");
  const req = ai.state.requests.at(-1);
  assert.equal(req.images.length, 2, "full slide plus close-up");
  assert.match(req.text, /The student selected the area/);
  assert.match(req.text, /Public key \(e, n\)/);
  // The words "Public key (e, n)" are centred at 0.392, 0.263 of this slide. The circle must stay on them at any window size.
  const probe = () => app.js(`const s = document.querySelector('[data-testid=slide]').getBoundingClientRect(), c = document.querySelector('[data-testid=lesson-ink] path.stroke:not(.casing)').getBoundingClientRect(); return [(c.x + c.width/2 - s.x)/s.width, (c.y + c.height/2 - s.y)/s.height]`);
  const before = await probe();
  assert(Math.abs(before[0] - 0.392) < 0.01 && Math.abs(before[1] - 0.263) < 0.015, `circle is at ${before}`);
  await app.d.manage().window().setRect({ width: 1000, height: 700 });
  await app.wait(700);
  const after = await probe();
  assert(Math.abs(after[0] - before[0]) < 0.006 && Math.abs(after[1] - before[1]) < 0.006, `moved from ${before} to ${after}`);
  await app.shot("15-small-window");
  await app.d.manage().window().setRect({ width: 1280, height: 820 });
});
const lesson = (a) => app.css('[data-testid="lesson"]').then((e) => e.getAttribute(`data-${a}`));
await step("pause, next, previous, repeat", async () => {
  assert.equal(await lesson("status"), "paused");
  const at = await lesson("step"); await app.wait(1500); assert.equal(await lesson("step"), at);
  await (await app.css('[aria-label="Next step"]')).click();
  await app.until(async () => Number(await lesson("step")) === Number(at) + 1, "next did not move");
  await app.wait(5200); await app.shot("16-step2");
  await app.until(async () => (await lesson("step")) === "2", "did not reach step 3 by itself", 20_000);
  await app.wait(6500); await app.shot("17-step3");
  await app.until(async () => (await lesson("status")) === "finished", "did not finish", 25_000);
  await app.text("Want me to show you an example?");
  await app.shot("18-finished");
  await app.click("Yes, please");
  await app.text("Think of an open padlock");
  assert.match(ai.state.requests.at(-1).text, /Yes, please/);
  assert.equal(ai.state.requests.at(-1).turns, 4, "Nib must see its own question");
  await app.keys(Key.ESCAPE);
  await app.click("Previous step"); await app.until(async () => (await lesson("step")) === "1", "previous");
  await app.click("Keep drawings"); await app.text("Drawings kept on this slide.");
});
await step("ask a follow-up", async () => {
  await app.click("Ask");
  await (await app.css('textarea[aria-label="Message Nib"]')).sendKeys("Can you give me an easier example?", Key.ENTER);
  await app.text("Think of an open padlock");
  await app.button("Show me on the slide");
  await app.shot("19-chat");
  await app.until(() => ai.state.requests.at(-1).turns === 6, "the follow-up should carry the conversation so far");
});
await step("close mid-session and come back to the same slide", async () => {
  await app.quit();
  app = await launch(data);
  await app.text("Continue studying");
  await app.text("Slide 3 of 5");
  await app.wait(400);
  await app.shot("20-library");
  await (await app.css('[data-testid="continue"]')).click();
  await app.ready(3);
  await app.text("Welcome back! We left off at slide 3.");
  assert(await app.has('[data-testid="saved-drawing"]'), "kept drawings should be back");
  await app.wait(400);
  await app.shot("21-back");
});
await app.quit();
ai.close();
console.log("core flow passed");
