/** A computer without LibreOffice: PDFs still work and PowerPoint files explain what is missing. run.mjs hides LibreOffice from this file only. */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fixture, launch, runner, seed } from "./harness.mjs";

const app = await launch(mkdtempSync(path.join(tmpdir(), "swm-")));
const step = runner("no-libreoffice", () => app);
await step("a PDF still opens", () => seed(app, ["Lecture 4 - Hash Functions.pdf"]));
await step("a PowerPoint explains what is needed", async () => {
  await app.click("Back to my courses"); await app.wait(400);
  await app.drop(fixture("Ch03_Public-Key Cryptography.pptx"));
  await app.click("Add 1 file");
  await app.text("PowerPoint files need LibreOffice");
  await app.button("Get LibreOffice");
  await app.wait(300); await app.shot("80-no-libreoffice");
});
await app.quit();
console.log("no-libreoffice passed");
process.exit(0);
