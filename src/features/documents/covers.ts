import { useEffect, useState } from "react";
import { ipc } from "@/lib/ipc";

const covers = new Map<number, Promise<string>>();

/** A small picture of the lecture's first slide, loaded once and kept. */
export function useCover(id: number | undefined) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (id === undefined) return setUrl(undefined);
    let live = true;
    let c = covers.get(id);
    if (!c) covers.set(id, (c = ipc.readCover(id).then((b) => URL.createObjectURL(new Blob([b as BlobPart], { type: "image/jpeg" })))));
    c.then((u) => { if (live) setUrl(u); }, () => covers.delete(id));
    return () => { live = false; };
  }, [id]);
  return url;
}
