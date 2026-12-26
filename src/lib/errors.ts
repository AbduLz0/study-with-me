/** Turns backend error codes into sentences a student can act on. */
export type Recovery = "ai-settings" | "voice-settings" | "get-libreoffice" | "retry" | null;
export interface FriendlyError { code: string; message: string; recovery: Recovery }

const MESSAGES: Record<string, [string, Recovery?]> = {
  key_missing: ["Nib needs an AI connection first. It takes about two minutes to set up.", "ai-settings"],
  key_invalid: ["Your AI key doesn't seem to be working. Open Settings to check it.", "ai-settings"],
  key_malformed: ["That doesn't look like a complete key. Copy it again and paste the whole thing."],
  no_credits: ["Your AI account is out of credit. Add some on the provider's billing page, then try again.", "ai-settings"],
  rate_limited: ["The AI service is asking us to slow down. Wait a minute, then try again.", "retry"],
  daily_limit: ["You've used up today's allowance for this AI service. It comes back later, or you can pick another service in Settings.", "ai-settings"],
  over_allowance: ["This slide is bigger than your AI account allows in one go. Pick another service in Settings, or raise your limit with the provider.", "ai-settings"],
  model_missing: ["Your account can't use this AI model. Pick another one in Settings.", "ai-settings"],
  provider_busy: ["The AI service is having trouble right now. It usually clears up in a few minutes.", "retry"],
  provider_rejected: ["The AI service couldn't handle that request. Try again, or pick another model in Settings.", "ai-settings"],
  too_large: ["That was too much to send at once. Try selecting a smaller area.", "retry"],
  refused: ["The AI service declined to answer that one. Try selecting a different part or asking another way.", "retry"],
  reply_cut: ["The explanation was cut off. Try a smaller area.", "retry"],
  reply_invalid: ["That explanation came back garbled, so I didn't show it. Try again.", "retry"],
  interrupted: ["The connection dropped partway through. Try again.", "retry"],
  timeout: ["The AI service took too long to answer. Try again.", "retry"],
  network: ["You seem to be offline. Your slides and notes still work, and Nib will be back when the internet is.", "retry"],
  bad_address: ["That server address won't work. Use https://, or http://localhost for a server on this computer.", "ai-settings"],
  quiz_no_text: ["These slides have no readable text to quiz you on. Try one slide at a time, so Nib can look at the picture."],
  consent: ["Nib hasn't sent anything. You can turn this on whenever you like."],

  voice_missing: ["This computer has no built-in voice installed. On Linux, install espeak-ng, or pick another voice in Settings.", "voice-settings"],
  voice_key_missing: ["This voice needs its own key. Add it in Settings, or switch to your computer's voice.", "voice-settings"],
  voice_choose: ["Choose a voice in Settings first.", "voice-settings"],
  voice_failed: ["I couldn't speak that one, so I'm showing it as text.", "voice-settings"],

  unsupported_type: ["We can open PDF and PowerPoint files. Try exporting this one as a PDF."],
  damaged: ["We couldn't open this file correctly. It may be damaged. Try importing a PDF version."],
  password: ["This PDF is locked with a password. Save an unlocked copy, then import that."],
  convert_failed: ["We couldn't open this presentation correctly. Try importing a PDF version."],
  convert_timeout: ["This presentation took too long to prepare. Try importing a PDF version."],
  converter_missing: ["PowerPoint files need LibreOffice, a free program, to show your slides exactly as they are. Install it, or import a PDF version.", "get-libreoffice"],
  file_missing: ["We couldn't find that file. It may have been moved or renamed."],
  file_denied: ["We're not allowed to read that file. Check its permissions, or copy it somewhere else first."],
  file_too_large: ["That file is over 1 GB. Try splitting it, or export a smaller PDF."],
  disk_full: ["Your computer is out of space. Free some up, then try again."],
  name_empty: ["Give it a name first."],
  storage: ["We couldn't save that. Check that your disk has space, then try again.", "retry"],
  not_found: ["We couldn't find that anymore. It may have been deleted."],
};

export const errorCode = (e: unknown): string =>
  typeof e === "object" && e && "code" in e && typeof e.code === "string" ? e.code : "unknown";

export function friendly(e: unknown): FriendlyError {
  const code = errorCode(e);
  const [message, recovery] = MESSAGES[code] ?? ["Something went wrong on our side. Try that again.", "retry" as const];
  return { code, message, recovery: recovery ?? null };
}

export const appError = (code: string, detail = "") => Object.assign(new Error(code), { code, detail });
