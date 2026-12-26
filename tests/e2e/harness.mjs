/** Starts the real desktop app through tauri-driver and gives tests a few plain helpers. */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Builder, By, Capabilities, Key, until } from "selenium-webdriver";

export const root = fileURLToPath(new URL("../..", import.meta.url));
export const artifacts = path.join(root, "tests/e2e/.artifacts");
export const fixture = (n) => path.join(artifacts, "fixtures", n);
export { By, Key, until };
/** Each test file gets its own port so they can run side by side. */
const PORT = Number(process.env.SWM_PORT ?? 4444);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch(dataDir, binary = process.env.SWM_BINARY ?? path.join(root, "src-tauri/target/debug/study-with-me")) {
  mkdirSync(path.join(artifacts, "shots"), { recursive: true });
  const driver = spawn("tauri-driver", ["--port", String(PORT), "--native-port", String(PORT + 1)], { env: { ...process.env, SWM_DATA_DIR: dataDir }, stdio: ["ignore", "ignore", "ignore"], detached: true });
  await wait(900);
  const caps = new Capabilities();
  caps.set("tauri:options", { application: binary });
  caps.setBrowserName("wry");
  const d = await new Builder().withCapabilities(caps).usingServer(`http://127.0.0.1:${PORT}/`).build();
  await d.manage().setTimeouts({ script: 60_000 });
  const app = {
    d, wait,
    css: (s, ms = 12_000) => d.wait(until.elementLocated(By.css(s)), ms, `missing ${s}`),
    text: (t, ms = 12_000) => d.wait(until.elementLocated(By.xpath(`//*[not(self::script) and contains(normalize-space(.), ${JSON.stringify(t)}) and not(*[contains(normalize-space(.), ${JSON.stringify(t)})])]`)), ms, `missing text: ${t}`),
    button: (name, ms = 12_000) => d.wait(until.elementLocated(By.xpath(`//button[@aria-label=${JSON.stringify(name)} or contains(normalize-space(.), ${JSON.stringify(name)})]`)), ms, `missing button: ${name}`),
    async click(name) { const b = await app.button(name); await d.wait(until.elementIsEnabled(b), 12_000); await d.wait(until.elementIsVisible(b), 5000); await wait(260); await b.click(); },
    has: async (s) => (await d.findElements(By.css(s))).length > 0,
    hasText: async (t) => (await d.executeScript("return document.body.innerText")).includes(t),
    until: (fn, message, ms = 15_000) => d.wait(async () => { try { return await fn(); } catch { return false; } }, ms, message),
    js: (code, ...a) => d.executeScript(code, ...a),
    invoke: (cmd, args = {}) => d.executeAsyncScript("const done = arguments[2]; window.__TAURI_INTERNALS__.invoke(arguments[0], arguments[1]).then((v) => done({ v }), (e) => done({ e }))", cmd, args).then((r) => { if (r.e) throw Object.assign(new Error(JSON.stringify(r.e)), r.e); return r.v; }),
    /** Sends the same event the system sends when files are dropped on the window. */
    drop: (...paths) => app.invoke("plugin:event|emit", { event: "tauri://drag-drop", payload: { paths, position: { x: 300, y: 300 } } }),
    keys: (...k) => d.actions().sendKeys(...k).perform(),
    async drag(el, from, to) {
      const r = await el.getRect();
      const at = ([x, y]) => ({ x: Math.round(r.x + r.width * x), y: Math.round(r.y + r.height * y), origin: "viewport" });
      const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
      await d.actions({ async: true }).move({ ...at(from), duration: 60 }).press().move({ ...at(mid), duration: 90 }).move({ ...at(to), duration: 90 }).release().perform();
    },
    async shot(name) { writeFileSync(path.join(artifacts, "shots", `${name}.png`), await d.takeScreenshot(), "base64"); },
    slide: () => d.findElement(By.css('[data-testid="slide"]')).getAttribute("aria-label").then((l) => Number(/Slide (\d+)/.exec(l)[1])),
    ready: (n) => app.until(async () => (await d.findElement(By.css('[data-testid="picture"]')).getAttribute("data-ready")) === String(n), `slide ${n} was not drawn`),
    async quit() { try { await d.quit(); } catch {} try { process.kill(-driver.pid); } catch {} await wait(500); },
  };
  await app.until(() => app.js("return document.readyState === 'complete' && !!document.querySelector('#root > *')"), "the app did not start", 20_000);
  return app;
}

/** Runs named steps and stops with a screenshot at the first failure. */
export function runner(file, getApp, cleanup = () => {}) {
  return async (name, fn) => {
    const t = Date.now();
    try { await fn(); console.log(`ok   ${name} (${Date.now() - t} ms)`); } catch (e) {
      const app = getApp();
      await app.shot(`FAILED-${file}`).catch(() => {});
      console.log(`FAIL ${name}\n${e.stack}`);
      await app.quit();
      cleanup();
      process.exit(1);
    }
  };
}

/** Skips onboarding: one semester, one course, the given files imported through the real dialog, and the first one open. */
export async function seed(app, files, settings = {}) {
  await app.invoke("save_settings", { settings: { onboarded: true, voice: { enabled: false }, farewell: false, ...settings } });
  const semester = await app.invoke("create_item", { kind: "semester", parentId: null, name: "Spring" });
  await app.invoke("create_item", { kind: "course", parentId: semester, name: "Security" });
  await app.js("location.reload()");
  await app.text("Security");
  await app.wait(500);
  await app.drop(...files.map(fixture));
  await app.click(`Add ${files.length} file`);
  await app.click(files.length > 1 ? "Open the first one" : "Open it");
  await app.ready(1);
}
export const connected = (ai) => ({ ai: { provider: "custom", baseUrl: ai.url, models: { custom: "mock-tutor" }, consent: ["custom"] } });
