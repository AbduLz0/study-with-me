/** Quiz, chat, voice choices, settings, themes and organising the library. */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Key, launch, runner, seed, connected } from "./harness.mjs";
import { startMockAi } from "./mock-ai.mjs";

const data = mkdtempSync(path.join(tmpdir(), "swm-"));
const ai = await startMockAi();
let app = await launch(data);
const step = runner("extras", () => app, () => ai.close());

await step("import and open", () => seed(app, ["Ch03_Public-Key Cryptography.pptx", "Lecture 4 - Hash Functions.pdf"], connected(ai)));
await step("choosing an area with the keyboard alone, as a circle", async () => {
  await app.keys(Key.ARROW_RIGHT); await app.keys(Key.ARROW_RIGHT); await app.ready(3);
  await app.keys("e"); await app.css('[data-testid="select-layer"]');
  await app.keys(Key.ESCAPE); await app.until(async () => !(await app.has('[data-testid="select-layer"]')), "Esc should cancel");
  await app.keys("e"); await app.click("Circle");
  await app.js("document.querySelector('[data-testid=select-layer]').focus()");
  await app.keys(Key.ARROW_RIGHT); await app.keys(Key.ARROW_UP); await app.wait(300); await app.shot("50-circle");
  await app.keys(Key.ENTER);
  await app.until(() => app.has('[data-testid="lesson"][data-status="playing"]'), "no lesson");
  await app.keys(" "); await app.until(() => app.has('[data-testid="lesson"][data-status="paused"]'), "space should pause");
  await app.keys(Key.ESCAPE);
  await app.until(async () => !(await app.has('[data-testid="lesson"]')), "Esc should stop");
});
await step("chat, then a quiz it offers", async () => {
  await app.keys("c"); await app.click("Talk to me");
  await app.wait(400); await app.shot("51-chat");
  await (await app.css('textarea[aria-label="Message Nib"]')).sendKeys("Can you quiz me?", Key.ENTER);
  await app.text("Think of an open padlock");
  await app.wait(300); await app.shot("52-chat-reply");
  await app.click("Start the quiz");
});
await step("quiz with both question types", async () => {
  await app.css('[data-testid="quiz"]'); await app.wait(400); await app.shot("53-quiz-start");
  await app.click("Quiz me"); await app.text("Which key encrypts");
  await app.click("Your private key"); await app.text("Not quite"); await app.wait(300); await app.shot("54-quiz-answer");
  await app.click("Next");
  await (await app.css('textarea[aria-label="Your answer"]')).sendKeys("It is only for locking");
  await app.click("Check my answer"); await app.text("Partly there");
  await app.shot("55-quiz-short");
  await app.click("See how it went"); await app.text("0 of 2"); await app.wait(300); await app.shot("56-quiz-end");
  await app.click("Done");
});
await step("every settings section, in both themes", async () => {
  await app.click("Settings"); await app.wait(300);
  for (const [i, s] of ["General", "Study", "Nib", "AI connection", "Voice", "Privacy"].entries()) {
    await (await app.d.findElement({ xpath: `//nav[@aria-label="Settings sections"]//button[normalize-space(.)="${s}"]` })).click();
    await app.wait(350); await app.shot(`6${i}-settings`);
  }
  assert(await app.hasText(data), "should show where data is kept");
  await (await app.d.findElement({ xpath: `//nav[@aria-label="Settings sections"]//button[normalize-space(.)="General"]` })).click();
  await app.click("Evening"); await app.wait(400); await app.shot("66-evening-settings");
  await app.click("Large"); await app.click("Close"); await app.wait(400); await app.shot("67-evening-reader");
});
await step("Arabic voice and right-to-left text setting", async () => {
  await app.click("Settings");
  await (await app.d.findElement({ xpath: `//nav[@aria-label="Settings sections"]//button[normalize-space(.)="Voice"]` })).click();
  await (await app.css('select[aria-label="Explanation language"]')).sendKeys("Arabic");
  await app.until(async () => (await app.invoke("get_settings")).voice.language === "Arabic", "language not saved");
  await app.click("Close");
  await app.keys("c"); await app.click("Teach this slide");
  await app.until(() => app.has('[data-testid="lesson"][data-status="playing"]'), "no lesson");
  assert.match(ai.state.requests.at(-1).system + ai.state.requests.at(-1).text, /Arabic/);
  await app.keys(Key.ESCAPE); await app.wait(300);
});
await step("course settings reach the teaching", async () => {
  await app.click("Back to my courses"); await app.wait(500); await app.shot("68-evening-course");
  await app.click("Course settings"); await app.wait(400); await app.shot("69-course-settings");
  await (await app.d.findElement({ xpath: `//label[contains(., "How are you assessed?")]//select | //*[contains(text(), "How are you assessed?")]/following::select[1]` })).sendKeys("Calculations"); await app.click("Save"); await app.wait(400);
  await (await app.text("Ch03 Public-Key Cryptography")).click(); await app.until(() => app.has('[data-testid="slide"]'), "reader"); await app.ready(await app.slide());
  await app.keys("c"); await app.click("Teach this slide");
  await app.until(() => app.has('[data-testid="lesson"][data-status="playing"]'), "no lesson");
  assert.match(ai.state.requests.at(-1).system + ai.state.requests.at(-1).text, /[Cc]alculation/);
  await app.keys(Key.ESCAPE);
});
await step("search across the library", async () => {
  await app.click("Back to my courses"); await app.click("All courses"); await app.wait(400);
  await (await app.css('input[placeholder="Search slides and notes"]')).sendKeys("private key");
  await app.css('[aria-label="Search results"] button'); await app.wait(300); await app.shot("70-search");
  await (await app.css('[aria-label="Search results"] button')).click();
  await app.until(() => app.has('[data-testid="slide"]'), "reader");
});
await step("closing says goodbye and quits", async () => {
  await app.invoke("save_settings", { settings: { ...(await app.invoke("get_settings")), farewell: true, startup: "resume" } });
  await app.js("window.beforeReload = true; location.reload()");
  await app.until(async () => !(await app.js("return window.beforeReload === true")) && (await app.has('[data-testid="slide"]')), "should open the last lecture");
  await app.ready(await app.slide());
  app.js("window.__TAURI_INTERNALS__.invoke('plugin:window|close', { label: 'main' })").catch(() => {});
  await app.text("I'll keep your place ready."); await app.shot("71-goodbye");
  await app.until(async () => { try { await app.d.getTitle(); return false; } catch { return true; } }, "the app should have closed");
});
await app.quit();
ai.close();
console.log("extras passed");
process.exit(0);
