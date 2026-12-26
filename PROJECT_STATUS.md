# Project status

Version 0.1.0, 26 December 2026.

## Works and tested in the real app

These were driven end to end on Linux in the installed desktop app, with real PowerPoint and PDF files. The AI answers came from a stand-in server (see "Not tested").

- First launch: semester, courses, dropping files, skipping AI setup.
- Library: semesters, courses, chapters, search, resume, duplicate detection.
- Import: PDF, and PowerPoint through LibreOffice. Animations, video, hidden slides, embedded objects and missing fonts are reported to the student. Damaged and unsupported files are explained.
- Reader: mouse wheel, keyboard, slide number, zoom, fit to width, all slides, find in lecture, focus mode, bookmarks, notes, highlights.
- Nib: menu, dragging, remembered position, moods.
- Selecting an area with the mouse, or with the keyboard alone, as a rectangle or circle.
- Lessons: spoken steps with captions, drawings on the slide, pause, continue, repeat, previous, next, stop, mute, asking a question, keeping drawings. Drawings stay on the right words when the window or zoom changes.
- Chat, and quizzes with multiple choice and short answers.
- Nothing is sent before the student agrees, once per service.
- AI failures: wrong key, too many requests, no credit, garbled answer, dropped connection, offline.
- Closing, reopening and a forced crash: slide, notes, bookmarks, highlights and kept drawings come back.
- Keys: saved in the system password store and still there after a restart. Without a password store they last until the app closes. They are never written to the data folder.
- A 400-page PDF opened in about 0.6 seconds, and jumping to the last page took about 0.2 seconds on the test machine.
- A computer without LibreOffice.
- Light and Evening appearance.

## Partly done

- **Drawing in time with speech.** Each step's drawings appear near the matching words. The timing is estimated from the text, so it can be off by a moment.
- **Search across lectures** finds slide text only after a lecture has been opened once.
- **Chapter quizzes** use the first three lectures of a chapter.
- **PowerPoint animations** appear in their final state. Exact looks depend on LibreOffice and on having the same fonts.
- **Languages.** Nib can explain and speak in 12 languages. The app's own buttons are in English.
- **Groq, DeepSeek and OpenRouter only offer models that can see pictures**, because Nib reads the slide as an image. Groq's free plan allows 8,000 tokens a minute, so Nib sends one picture and asks for shorter lessons there, and a very dense slide may still be too big. Vision on Groq is a preview model that Groq may change.
- **OpenAI voice is left out on purpose.** OpenAI is shutting down its speech models on 6 January 2027. OpenAI still works for explanations. Use the computer's voice, Gemini or ElevenLabs for speech.

## Not tested

- **Real AI accounts.** No Claude, OpenAI, Gemini, Groq, DeepSeek, OpenRouter or ElevenLabs key was available. Request formats follow each provider's current documentation and are tested against local servers that imitate them. How good the explanations are, and how well a real model places its drawings, still needs a try with a real key.
- **Windows.** The installer was built on Linux and has never been run. It is not signed.
- **macOS.** Never built.
- LibreOffice installed as a snap or flatpak. There is code for both.
- Screen readers, touch screens and more than one monitor.

## Known issues

None known that stop studying. When a side panel opens, Nib crosses it for a moment while moving out of the way.

## Build

See [README.md](README.md). Data lives in the system's app data folder, shown in Settings under Privacy. Set `SWM_DATA_DIR` to use another folder.

## What to do next

1. Try real lectures with a real key and tune `src/features/ai/prompts.ts`.
2. Run the Windows installer, then sign it.
3. Read slide text in the background at import, so search covers everything at once.
4. Use word timings from voices that provide them.
5. Translate the interface.

## Privacy notes for whoever maintains this

- With Claude, requests turn on Anthropic's automatic fallback: if the chosen model declines a slide, another Claude model may answer. Claude Opus 5.6 requires Anthropic to keep requests for 30 days.
- There is no analytics or tracking. The only network calls go to the AI and voice services the student connected.
- AI replies are treated as data. They are checked against a fixed list of drawing types and never run as code.
