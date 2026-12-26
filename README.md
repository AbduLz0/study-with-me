# Study With Me

A desktop study space for your own lecture slides. Open a lecture, click Nib, mark the part that confuses you, and Nib explains it while drawing on the real slide.

## Install

| System | File | Notes |
| --- | --- | --- |
| Ubuntu, Debian, Mint | `Study With Me_0.1.0_amd64.deb` | `sudo apt install "./Study With Me_0.1.0_amd64.deb"` |
| Other Linux | `Study With Me_0.1.0_amd64.AppImage` | Make it executable, then open it |
| Windows 10 or 11 | `Study With Me_0.1.0_x64-setup.exe` | Not tested yet and not signed, so Windows will warn you |

PowerPoint files need [LibreOffice](https://www.libreoffice.org/download/download-libreoffice/). PDFs do not. On Linux, the free offline voice needs `espeak-ng`.

## Connect the AI

Reading, notes, highlights and bookmarks work without any AI. To switch Nib on, open Settings, then AI connection, and follow the steps. You can use Claude, OpenAI, Gemini, Groq (has a free plan), DeepSeek, OpenRouter (one key for many other models), or a server on your own computer such as Ollama. Use of these services is billed by them.

Your key is kept in your computer's password store. If there isn't one, the app keeps the key only until you close it, and tells you so.

## Work on the code

You need Node 22.12 or newer, Rust, and the [Tauri system packages](https://v2.tauri.app/start/prerequisites/).

```sh
npm install
npm run app            # run it
npm run typecheck      # types
npm test               # logic tests
cargo test --manifest-path src-tauri/Cargo.toml
npm run tauri build -- --bundles deb,appimage
```

`npm run test:e2e` drives the real app on Linux. It needs `tauri-driver`, `webkit2gtk-driver`, `xvfb`, LibreOffice, and Python with `python-pptx` and `reportlab`. Build first with `npm run tauri build -- --debug --no-bundle`.

See [PROJECT_STATUS.md](PROJECT_STATUS.md) for what is tested and what isn't, and [DESIGN_HANDOFF.md](DESIGN_HANDOFF.md) before changing how it looks.
