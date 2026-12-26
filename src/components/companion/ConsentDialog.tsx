import { Button, Dialog } from "@/components/ui";
import { useApp } from "@/stores/app";

/** Shown once per AI service, before anything is sent to it. */
export function ConsentDialog() {
  const ask = useApp((s) => s.consentAsk)!;
  return (
    <Dialog title={`Send this slide to ${ask.provider}?`} width={500} onClose={() => ask.answer(false)} footer={<><Button onClick={() => ask.answer(false)}>Not now</Button><Button tone="primary" data-autofocus onClick={() => ask.answer(true)}>That's fine</Button></>}>
      <p className="mb-4 text-ink-2">To explain something, Nib needs to show it to the AI service you connected. When you ask for help, this is what gets sent:</p>
      <ul className="mb-4 grid gap-2 rounded-2xl bg-surface-2 px-5 py-4 text-[0.93rem]">
        <li>A picture and the text of the slide you're on</li><li>The area you select</li><li>A little text from the slides on either side</li><li>Your question, and your last few messages</li><li>Course and chapter names, and your teaching preferences</li>
      </ul>
      <p className="text-ink-2">A quiz sends the text of the slides it covers. Your files, notes and everything else stay on this computer. We'll only ask once.</p>
    </Dialog>
  );
}
