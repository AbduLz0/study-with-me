<div align="center">

<img src="src-tauri/icons/128x128@2x.png" width="104" alt="Study With Me app icon">

# Study With Me

**A desktop study companion that explains your lecture slides by drawing on them.**

![Version 0.1.0](https://img.shields.io/badge/version-0.1.0-648FE8)
![Linux](https://img.shields.io/badge/Linux-tested-3F9A63)
![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-000000?logo=rust&logoColor=white)

[Features](#features) · [Choose your AI](#choose-your-ai) · [Privacy](#privacy) · [Get started](#get-started) · [Project status](PROJECT_STATUS.md)

</div>

![A lesson in progress: the selected part of a photosynthesis slide is circled, highlighted and labelled while the explanation plays below](docs/images/lesson.png)

Open a lecture, click **Nib**, and mark the part that confuses you. Nib explains it one small step at a time, circling, underlining and labelling the real slide as it talks.

## Features

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/images/chat.png" alt="A chat with Nib beside the slide, giving an everyday example">
<h3>Ask anything about the slide</h3>
Get a simpler example or a different angle. Nib tells you when something isn't on the slide.
</td>
<td width="50%" valign="top">
<img src="docs/images/quiz.png" alt="A multiple-choice question answered correctly, with a short explanation">
<h3>Check that it stuck</h3>
Quick quizzes made from your own slides. Each answer is explained and links back to its slide.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/images/library.png" alt="The library with three courses and a button to continue studying">
<h3>Pick up where you left off</h3>
Lectures are sorted by semester, course and chapter. The app reopens on the slide you were reading.
</td>
<td width="50%" valign="top">
<h3>And while you read</h3>
<ul>
<li>PDF and PowerPoint files, without changing the originals</li>
<li>Notes, highlights and bookmarks on every slide</li>
<li>Spoken explanations with captions, in 12 languages</li>
<li>Search across your slides and notes</li>
<li>Light and Evening appearance</li>
<li>Keyboard shortcuts for reading and for Nib</li>
</ul>
</td>
</tr>
</table>

<sub>These pictures were taken in the running app with a made-up sample lecture and sample AI answers.</sub>

## Choose your AI

Reading, notes, highlights and bookmarks work without any AI. To switch Nib on, open **Settings**, then **AI connection**, and follow the steps.

| Service | Good to know |
| --- | --- |
| Claude, OpenAI, Gemini | Billed by the provider for what you use |
| Groq | Very fast, with a limited free plan |
| DeepSeek | Low price, needs credit first |
| OpenRouter | One key for many other models |
| Ollama, LM Studio and similar | Runs on your own computer |

## Privacy

- Your files, notes and progress stay on your computer. There is no tracking.
- Nib asks before it first sends anything to an AI service. After that, it sends only what your question needs, such as the current slide and a little text around it.
- Your key is kept in your computer's password store. If there isn't one, the app keeps it only until you close it, and tells you so.

## Get started

You need Node 22.12 or newer, Rust, and the [Tauri system packages](https://v2.tauri.app/start/prerequisites/).

```sh
git clone https://github.com/AbduLz0/study-with-me.git
cd study-with-me
npm install
npm run app
```

PowerPoint files also need [LibreOffice](https://www.libreoffice.org/download/download-libreoffice/). On Linux, the free offline voice needs `espeak-ng`.

<details>
<summary><b>Build the installers</b></summary>

```sh
npm run tauri build -- --bundles deb,appimage
```

| System | File | How to install |
| --- | --- | --- |
| Ubuntu, Debian, Mint | `.deb` | `sudo apt install "./Study With Me_0.1.0_amd64.deb"` |
| Other Linux | `.AppImage` | Make it executable, then open it |

There is also a Windows build, but it hasn't been tried on a Windows computer yet.

</details>

<details>
<summary><b>Run the tests</b></summary>

```sh
npm run typecheck
npm test
cargo test --manifest-path src-tauri/Cargo.toml
```

`npm run test:e2e` drives the real app on Linux. It needs `tauri-driver`, `webkit2gtk-driver`, `xvfb`, LibreOffice, and Python with `python-pptx` and `reportlab`. Build first with `npm run tauri build -- --debug --no-bundle`.

</details>

## How it's built

| Folder | What's inside |
| --- | --- |
| [`src/`](src) | The interface, in React and TypeScript, with PDF.js for the slides |
| [`src-tauri/`](src-tauri) | The Rust side: files, SQLite storage, keys, AI and voice services |
| [`tests/`](tests) | Logic tests, and end-to-end tests that drive the real app |

The AI only fills in a fixed form of speech and drawing steps. The app checks every step before showing it, and never runs code from the AI.

This is an early version. [PROJECT_STATUS.md](PROJECT_STATUS.md) lists what is tested and what isn't, and [DESIGN_HANDOFF.md](DESIGN_HANDOFF.md) explains the design.
