/** Reading tools, zoom, keyboard and a very long lecture. No AI is connected here. */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { By, Key, launch, runner, seed } from "./harness.mjs";

const data = mkdtempSync(path.join(tmpdir(), "swm-"));
let app = await launch(data);
const step = runner("reader", () => app);
const box = (sel) => app.js("const r = document.querySelector(arguments[0]).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }", sel);

await step("import and open", () => seed(app, ["Lecture 4 - Hash Functions.pdf", "big reader.pdf"]));
await step("keyboard: next, end, home, back", async () => {
  await app.keys(Key.ARROW_RIGHT); await app.ready(2);
  await app.keys(Key.END); await app.ready(8);
  await app.keys(Key.HOME); await app.ready(1);
  await app.keys(" "); await app.ready(2);
  await app.keys(Key.ARROW_LEFT); await app.keys(Key.ARROW_LEFT); await app.ready(1);
});
await step("mouse wheel turns one page per flick", async () => {
  const stage = await app.css('[data-testid="stage"]');
  await app.d.actions().scroll(0, 0, 0, 120, stage).perform();
  await app.ready(2);
});
await step("type a slide number", async () => {
  // Controls fade while reading, so move the mouse as a person would.
  await app.d.actions().move({ x: 600, y: 300 }).move({ x: 620, y: 420, duration: 80 }).perform(); await app.wait(300);
  const i = await app.css('[aria-label="Slide number"]');
  await i.click(); await app.keys("5", Key.ENTER);
  await app.ready(5);
});
await step("bookmark, and a note that saves itself", async () => {
  await app.js("document.activeElement.blur()");
  await app.keys("b");
  await app.button("Remove bookmark");
  await app.keys("n");
  await (await app.css("#note")).sendKeys("Collisions are inevitable");
  await app.text("Saved");
  await app.shot("30-notes");
  await app.keys(Key.ESCAPE);
});
await step("highlight snaps to text and can be removed", async () => {
  await app.keys("h");
  const layer = await app.css('[data-testid="highlight-layer"]');
  await app.drag(layer, [0.05, 0.05], [0.6, 0.4]);
  await app.until(() => app.has('[data-testid="marks"] rect'), "no highlight");
  await app.shot("31-highlight");
  const m = await box('[data-testid="marks"] rect');
  await app.d.actions().move({ x: Math.round(m.x + m.w / 2), y: Math.round(m.y + m.h / 2) }).click().perform();
  await app.until(async () => (await app.d.findElements(By.css('[data-testid="marks"] rect'))).length === 0 || (await box('[data-testid="marks"] rect')).y !== m.y, "highlight not removed");
  await app.drag(layer, [0.05, 0.05], [0.6, 0.4]);
  await app.keys("h");
  await app.wait(300);
});
await step("zoom keeps marks on the words", async () => {
  const rel = async () => { const s = await box('[data-testid="slide"]'), m = await box('[data-testid="marks"] rect'); return [(m.x - s.x) / s.w, (m.y - s.y) / s.h, s.w]; };
  const a = await rel();
  await app.keys("+"); await app.keys("+"); await app.wait(500);
  const b = await rel();
  assert(b[2] > a[2] * 1.3, `zoom did not grow: ${a[2]} to ${b[2]}`);
  assert(Math.abs(a[0] - b[0]) < 0.003 && Math.abs(a[1] - b[1]) < 0.003, `${a} ${b}`);
  await app.shot("32-zoomed");
  await app.keys("0"); await app.wait(300);
  await app.click("Fit to width"); await app.wait(400); await app.shot("33-width");
  await app.click("Fit whole slide");
});
await step("all slides, find in lecture", async () => {
  await app.keys("t"); await app.wait(900); await app.shot("34-slides");
  await app.js(`document.querySelector('button[aria-label="Slide 7"]').scrollIntoView()`); await app.wait(300);
  await (await app.css('button[aria-label="Slide 7"]')).click(); await app.ready(7);
  await app.d.actions().keyDown(Key.CONTROL).sendKeys("f").keyUp(Key.CONTROL).perform();
  await (await app.css('input[type="search"]')).sendKeys("hash", Key.ENTER);
  await app.until(() => app.hasText("16 found"), "search did not finish"); await app.wait(300); await app.shot("35-find");
  await app.keys(Key.ESCAPE);
});
await step("focus mode and leaving it", async () => {
  await app.js("document.activeElement.blur()");
  await app.keys("f"); await app.wait(600); await app.shot("36-focus");
  await app.keys(Key.ESCAPE);
});
await step("Nib can be dragged and hidden", async () => {
  await app.wait(700);
  const nib = await app.css('[data-testid="nib"]');
  const r = await nib.getRect();
  await app.d.actions().move({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }).press().move({ x: 300, y: 600, duration: 250 }).release().perform();
  await app.wait(600);
  const after = await nib.getRect();
  assert(after.x < 420, `Nib is at ${after.x}`);
  assert(!(await app.hasText("Explain an area")), "dragging must not open the menu");
  await app.d.manage().window().setRect({ width: 900, height: 640 }); await app.wait(600);
  const small = await nib.getRect(); const w = await app.js("return [innerWidth, innerHeight]");
  assert(small.x >= 0 && small.x + small.width <= w[0] && small.y + small.height <= w[1], "Nib left the window");
  await app.shot("37-small");
  await app.d.manage().window().setRect({ width: 1280, height: 820 }); await app.wait(300);
});
await step("a crash loses nothing", async () => {
  await app.keys(Key.HOME); for (let i = 0; i < 5; i++) await app.keys(Key.ARROW_RIGHT);
  await app.ready(6); await app.wait(900);
  const { execSync } = await import("node:child_process");
  const pid = execSync(`pgrep -af study-with-me | grep -v pgrep`).toString().split("\n").map((l) => l.split(" ")[0]).filter((p) => { try { return execSync(`tr '\\0' '\\n' < /proc/${p}/environ | grep SWM_DATA_DIR`).toString().includes(data) && execSync(`readlink /proc/${p}/exe`).toString().trim().endsWith("study-with-me"); } catch { return false; } })[0];
  assert(pid, "app process not found");
  process.kill(Number(pid), "SIGKILL");
  await app.quit();
  app = await launch(data);
  await (await app.css('[data-testid="continue"]')).click();
  await app.until(() => app.has('[data-testid="slide"]'), "reader");
  const at = await app.slide();
  assert.equal(at, 6, "should reopen at the slide it crashed on");
  await app.ready(6);
  await app.keys("n");
  await app.text("Notes");
  const [, extras] = await app.invoke("open_document", { id: (await app.invoke("get_library")).flatMap((s) => s.courses).flatMap((c) => c.chapters).flatMap((h) => h.documents).find((d) => d.title.startsWith("Lecture 4")).id });
  assert.equal(extras.notes[0].body, "Collisions are inevitable");
  assert.deepEqual(extras.bookmarks, [5]);
  assert.equal(extras.annotations.length >= 1, true);
});
await step("400 slides stay quick", async () => {
  await app.keys(Key.ESCAPE);
  await app.d.actions().move({ x: 500, y: 300 }).move({ x: 520, y: 200, duration: 100 }).perform(); await app.wait(300);
  await app.click("Back to my courses");
  await app.wait(400);
  const big = (await app.invoke("get_library")).flatMap((s) => s.courses).flatMap((c) => c.chapters).flatMap((h) => h.documents).find((d) => d.title.startsWith("big"));
  const t0 = Date.now();
  if (await app.hasText("Courses")) await (await app.d.findElement(By.xpath("//*[normalize-space(text())=\"Courses\"]/following::*[normalize-space(text())=\"Security\"][1]"))).click();
  await (await app.d.wait(async () => (await app.d.findElements(By.xpath(`//*[normalize-space(text())="${big.title}"]`)))[1], 8000)).click();
  await app.ready(1);
  console.log(`     opened in ${Date.now() - t0} ms`);
  const t = Date.now();
  for (let i = 0; i < 20; i++) await app.keys(Key.ARROW_RIGHT);
  await app.ready(21);
  console.log(`     20 turns in ${Date.now() - t} ms`);
  const j = Date.now(); await app.keys(Key.END); await app.ready(400); console.log(`     jump to 400 in ${Date.now() - j} ms`);
  await app.shot("38-big");
});
await app.quit();
console.log("reader passed");
