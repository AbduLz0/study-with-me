import { open } from "@tauri-apps/plugin-dialog";
import { ipc } from "@/lib/ipc";
import type { ImportResult } from "@/lib/types";
import { LectureFile, toJpeg } from "./pdf";

export const chooseFiles = async (): Promise<string[]> => {
  const picked = await open({
    multiple: true, title: "Add study materials",
    filters: [{ name: "Slides and PDFs", extensions: ["pdf", "pptx", "ppt", "ppsx", "pps", "odp"] }],
  });
  return picked === null ? [] : Array.isArray(picked) ? picked : [picked];
};

export type Stage = "copying" | "converting" | "checking";

/** Imports one file and opens it once, so only lectures that really work reach the library. */
export async function importLecture(a: { chapterId: number; path: string; title: string; allowDuplicate: boolean }, onStage: (s: Stage) => void): Promise<ImportResult> {
  const result = await ipc.importFile(a, (s) => onStage(s as Stage));
  if (result.status === "duplicate") return result;
  onStage("checking");
  let file: LectureFile | null = null;
  try {
    file = await LectureFile.open(result.id);
    await ipc.finishImport(result.id, file.pageCount, toJpeg(await file.paint(1, 640), 0.82));
    return result;
  } catch (e) {
    await ipc.remove("document", result.id).catch(() => {});
    throw e;
  } finally {
    await file?.close().catch(() => {});
  }
}
