# Intern

**by [The Potential Dropout](https://thepotentialdropout.com)** · your own private AI workspace and coding agent, running on your own computer · [♥ Support on Patreon](https://www.patreon.com/cw/ThePotentialDropout)

Intern is a Windows desktop app that brings **chat**, **files** and an **agent that does real work on your computer** into one window, in the style of Claude Code and Codex. The intelligence is a model you run yourself: **gemma4**, **qwen3**, anything you download from **Ollama** or **LM Studio**, or a **model you trained yourself**. Nothing is sent to the cloud.

> **⬇ [Download Intern for Windows](https://the-potential-dropout.github.io/intern/)** · one small installer, no admin rights needed. macOS and Linux versions are planned.
>
> **License:** free for personal, educational and other noncommercial use under the [PolyForm Noncommercial License 1.0.0](LICENSE).
> **Commercial use requires a license.** Email **[thepotentialdropout@gmail.com](mailto:thepotentialdropout@gmail.com)** or visit **[thepotentialdropout.com](https://thepotentialdropout.com)**.

- 💬 **Chat mode.** A clean ChatGPT/Claude-style chat with streaming answers, a thinking view, editing, regenerating and search across your chats.
- 🤖 **Agent mode.** [OpenCode](https://opencode.ai) runs in the background as the agent engine, wired to your local models. Each chat has its own **workspace folder**: the agent reads and edits files, runs commands, plans, and starts **subagents** there, and **nothing outside that folder**.
- 🔐 **Permission modes, like Claude Code** (Shift+Tab to cycle): **Ask** (approve each edit and command: Allow once / Always allow / Deny), **Accept edits**, **Auto**, **Plan** (read-only) and **Bypass**. In every mode, anything aimed outside the chat's folder is refused.
- 📊 **See everything it does.** Live elapsed time, a thinking animation, every tool call with its input and result, the agent's **plan checklist**, and a **session panel** showing what's **running in the background**, **context window fill**, **subagents**, **output files**, **connectors** (Ollama, LM Studio, OpenCode, MCP servers) and the **environment**.
- 📄 **PDFs and files in, as many as you like.** Drag in PDFs, images, Markdown, text or code, attach a **whole folder**, or **send files from your phone** by scanning a QR code (it works over your Wi‑Fi with a one-time link). For PDFs, Intern extracts the text (with Windows' built-in text recognition, so scans work too) **and** renders every page as an image, so a vision model like gemma4 sees charts, tables and layouts.
- 🧩 **Files bigger than the model's memory.** Intern splits them into parts that fit, condenses each part into notes (steered by your question), then merges the notes, repeating until the whole document fits. The model ends up understanding the entire file.
- 📥 **Files out, straight to Downloads.** The model can hand you real files: **HTML**, **PDF**, **Markdown**, **CSV**, **Excel .xlsx** (opens in **Google Sheets** too) and images (**SVG** or **PNG**). Every table has CSV/Excel buttons, every answer can be saved as PDF or `.md`, and saved files open in File Explorer automatically.
- 📈 **Live apps, charts and diagrams in the chat.** HTML answers run as **working apps** right in the conversation (sandboxed), with an **App / Code** toggle, Copy and Download. Charts are drawn by Intern: **bar, line, area, pie, donut, funnel, pyramid, radar (spider), sankey, scatter and gauge**. With the optional Mermaid add-on (one click in the app), you also get **flowcharts, mind maps, sequence, timeline, Gantt, ER, state, quadrant and journey diagrams**. Click any image to open it in a zoom window.
- 🎙️ **Voice.** Talk instead of typing (mic button or Ctrl+M) and hear answers read aloud in natural local voices. **Voice chat** sends what you say and answers out loud. Speech runs on a local model ([lfm3-audio](https://ollama.com/library/lfm3-audio)) and never leaves your computer.
- 🌐 **Web search with sources.** In chat, the AI decides when to search the internet or read a page (tool calls), then answers with clickable sources. The agent can research the web too. **Guardrail:** once a chat has read anything from the web, the agent must ask before running any command, in every mode including Bypass, because web pages can hide instructions.
- 🖼️ **Image generation on your graphics card.** Ask for a picture or use the **Image** button. Z-Image Turbo runs locally through [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp) (fine on a 4 GB GPU).
- 🎬 **Explainer videos.** Your model storyboards an animated, narrated video about anything: equations typeset in LaTeX and derivations revealed step by step, graphs and physics simulations, charts, diagrams, timelines and comparisons, optional generated pictures, in a clean house style with 12 transitions. Choose horizontal 16:9, vertical 9:16 or square 1:1 and 30 s to 5 min. Narration is one narrator or two hosts in any podcast style. Pick a background (solid colours and gradients, or let the AI choose); text and graphics always get contrasting colours. Accessibility options cover colour vision (deuteranopia, protanopia, tritanopia, achromatopsia, high contrast), patterns in charts, larger text, reduced motion and captions, and every MP4 also ships with an .srt subtitle file. Edit every scene in the edit board, then export a 1080p MP4. Podcasts can be turned into videos too, timed to their audio.
- 🎧 **Audiobooks, NotebookLM-style.** Two hosts with different voices talk through any topic, or your chat and files, for 2 to 20 minutes, optionally researched on the web first. Includes a player with a clickable script.
- 🧭 **Smart model routing.** **Auto** picks a model per message (fast for quick questions, vision for images, the strongest for big jobs), and the agent's subagents get their own models only when your RAM and graphics memory can hold them, so nothing gets clogged. A live **Resources** panel shows RAM, GPU and CPU.
- 📏 **Big context.** Choose a context window up to 256K tokens (gemma4's maximum). Beyond that, meaning-based search, condensing and automatic compaction of long chats keep everything usable. Tip: setting the Ollama environment variables `OLLAMA_FLASH_ATTENTION=1` and `OLLAMA_KV_CACHE_TYPE=q8_0` halves the memory the context takes (measured: gemma4 at 256K went from about 27 GB to 24 GB). Above 128K, Intern runs the model on the processor only, because a small graphics card runs out of memory at that size.
- ∑ **Math, like Thetawise.** Paste or attach a photo or screenshot of math (handwritten or typed) and click **To LaTeX**: it becomes editable LaTeX in the message box, with a live preview. A **full-screen editor** (Ctrl+Shift+E) shows your LaTeX and the rendered result side by side, and shrinks back when you send. The **Σ symbol picker** (Ctrl+Shift+S) has 300+ symbols and templates (fractions, roots, matrices, piecewise, integrals with limits; Tab jumps between the empty slots), searchable by name, meaning or what it looks like: "lambda" shows λ, Λ and bold λ; "squiggly line" finds ∫; "sideways 8" finds ∞; "upside down A" finds ∀. Rendering is Intern's own LaTeX→MathML code, so there's **no TeX distribution or LaTeX package to install**.
- 🧩 **Plugins and connectors.** Plugins add AI tools and `/commands` (examples included: `/calc` and `/weather`). Each runs in a sandbox that can't see your files or chats, and can only reach the websites its manifest lists. The contract is written for people and AI alike, so you can vibe-code your own: see [plugins/PLUGINS.md](plugins/PLUGINS.md), or click **Build a plugin with AI** in the app. Agent connectors are MCP servers (GitHub, databases, browsers…) added from the same page.
- 📊 **Models compared honestly.** The **Models** page lists what each model does, what it needs, whether your computer can run it, its speed measured on your computer and its published benchmark scores. The model menu shows every other model's scores **relative to the one you're using**, in % (knowledge: MMLU-Pro, reasoning: GPQA Diamond, coding: LiveCodeBench v6).
- ⚡ **Several things at once, safely.** Chats, podcasts and videos can work at the same time. A resource governor checks free RAM and graphics memory before each one starts, keeps a safety reserve, and shares a loaded model between jobs (two at once each run at about half speed). Anything that doesn't fit waits in a visible queue, so the computer never freezes. Send a message while a chat is busy to **queue** it, or **steer** the reply being written (Alt+Enter): it keeps what's written and continues with your note. Podcasts and videos apply steering to their next writing step. Set how many run at once in **Settings → Simultaneous generations**.
- 💭 **Live thinking with a time estimate.** While a model thinks, the header animates, shows its latest thought, and counts down to the answer ("answer in ~25 s"), with a progress bar. The estimate learns how long each model thinks about questions like yours on your computer, measures the thinking speed live, updates as it goes (longer if it starts double-checking, shorter once it says it's writing the answer), and also covers loading the model and reading your message.
- 🧠 **Memory.** Save things that are always true about you (who you are, your work, how you like answers) in the **Memory** window, or start any message with `remember:`. Intern keeps them in mind in every chat and agent task. Stored locally in `memory.json`.
- 🔌 **Any model, now and later.** Models you download later show up automatically. Agent-capable Ollama models get a 32K-token memory window automatically, with no extra disk space.
- 🔒 **Private.** Chats are plain `.json` files in Intern's `chats` folder (one click opens it). The agent engine is set to local models only.

## Screenshots

![Agent mode: plan, tool calls, permission prompt and the session panel](docs/screenshots/agent.png)

| | |
|---|---|
| ![Chat mode with a condensed 48-page PDF and a downloadable spreadsheet](docs/screenshots/chat.png)<br>**Chat mode.** A 48-page PDF condensed in 4 parts, answered with a table and a downloadable CSV/Excel file. | ![The in-app guide](docs/screenshots/guide.png)<br>**Built-in guide.** A short tour of what Intern does. |
| ![Setup checklist with live status and download links](docs/screenshots/setup.png)<br>**Setup checklist** with live status and direct download links. | ![Charts and a live HTML app in the chat](docs/screenshots/visuals.png)<br>**Charts, diagrams and live apps.** Funnel, sankey, radar, pyramid and more, plus HTML apps that run right in the chat. |

| ![The Paper theme](docs/screenshots/paper.png)<br>**Paper theme.** One of four looks: System, Light, Dark and Paper. | ![Math rendered from LaTeX](docs/screenshots/math.png)<br>**Math.** LaTeX formulas render properly; click one to copy it. Auto routing and live speed shown under each answer. |
| ![The Models page](docs/screenshots/models.png)<br>**Models page.** What each model does, what it needs, whether your computer can run it, its measured speed, published benchmarks, and one-click downloads. | ![Model menu with benchmark comparisons](docs/screenshots/modelmenu.png)<br>**Model menu.** Every model's benchmark scores relative to the one you're using. |
| ![Full-screen math editor with the symbol picker](docs/screenshots/editor.png)<br>**Math editor.** Full-screen LaTeX with a live preview, and the Σ symbol picker searching "squiggly line". | ![Connectors and plugins](docs/screenshots/plugins.png)<br>**Plugins & connectors.** Sandboxed plugins with their permissions shown, plus MCP connectors for the agent. |

<sub>Screenshots use the built-in demo mode, with made-up example data.</sub>

---

## Install

### 1. Install what Intern runs on

| What | Why | Get it |
|---|---|---|
| **Ollama** | Runs the models | [ollama.com/download](https://ollama.com/download) |
| **A model** | The "brain" | In a terminal: `ollama pull qwen3:4b` (8 GB RAM), `ollama pull qwen3:8b` (16 GB), `ollama pull gemma4:26b` (32 GB, also reads images and PDFs). Browse more at [ollama.com/search](https://ollama.com/search). For agent mode, pick a model tagged **tools**. |
| **OpenCode** | The agent engine (agent mode) | `winget install Anomaly.OpenCode`, or see [opencode.ai](https://opencode.ai) |
| **LM Studio** *(optional)* | Another way to get and run models | [lmstudio.ai/download](https://lmstudio.ai/download) |
| **Microsoft Edge** | Intern's window and PDF maker | Already on Windows 10/11 ([download](https://www.microsoft.com/edge/download)) |

You don't need any accounts or API keys. Intern starts OpenCode (and LM Studio's local server) for you and points them at your local models.

### 2. Get Intern

**Easiest:** go to the **[download page](https://the-potential-dropout.github.io/intern/)** and run **Intern-Setup.exe**. It installs the latest version for you only, in `%LOCALAPPDATA%\Programs\Intern`, and adds Start menu and Desktop shortcuts. It needs no admin rights, and you can uninstall it from Settings → Apps (your chats are kept unless you choose to remove them). The installer isn't code-signed yet, so Windows SmartScreen may ask you to click **More info → Run anyway**.

**Portable:** download `Intern.zip` from the [Releases page](../../releases), unzip it anywhere (for example `C:\Users\<you>\Intern`), and run **Intern.exe**.

**Low on disk space?** You can [run Intern and its models from an external SSD](docs/external-ssd.md).

**macOS and Linux:** not available yet. Intern currently relies on Windows' PDF and text-recognition APIs, Microsoft Edge and the built-in C# compiler.

Or build it from source. The C# compiler that ships with Windows is enough, with no Visual Studio needed:

```powershell
git clone https://github.com/the-potential-dropout/intern
cd intern
powershell -ExecutionPolicy Bypass -File build.ps1
.\Intern.exe
```

### 3. Pin it

Right-click **Intern.exe** → **Show more options** → **Pin to taskbar** (and **Send to → Desktop (create shortcut)**).

The first time you open Intern, the **guide** explains everything and checks your setup. Open it again anytime with the **?** button in the sidebar.

## Demo mode

Want to see everything before setting anything up? Open the guide and click **See a live demo**, or go to `http://localhost:47821/#demo` while Intern is running. It loads example sessions (an agent fixing a bug, a chat about a long PDF). Nothing is saved.

## How it works

```
 You ──► Intern window (Edge app window)
           │
           ▼
         Intern.exe  (local server on 127.0.0.1:47821)
           ├── chats\*.json            your conversations
           ├── PDF reader              Windows.Data.Pdf + Windows OCR  ──► page text + page images
           ├── PDF maker               Edge headless print-to-PDF
           ├── OpenCode (headless) ──► agent: files, commands, plan, subagents, MCP
           │       │
           ▼       ▼
         Ollama  /  LM Studio  ──► your local models (gemma4, qwen3, your own…)
```

- **One process, no installs.** `Intern.exe` is a small C# program built with the compiler that comes with Windows. It serves the app, starts **OpenCode** with a config generated from your installed models (local only, sharing disabled, free cloud models turned off), and passes OpenCode's API through to the window. OpenCode's password stays inside Intern.exe.
- **Chat mode** talks straight to Ollama (or to LM Studio through Intern). Ollama chats run on the same 32K "-agent" copy of the model as agent mode, so the model only loads once.
- **Big files:** text and page images go in whole when they fit. If not, they're split into parts of about 40% of the model's memory, each part is condensed into notes focused on your question, and the notes are merged level by level until they fit.
- **Security:** Intern's app and API only listen on `localhost` and only answer its own window, so other websites can't read your chats or drive the agent. HTML previews run in a sandbox. Phone upload is a separate, upload-only server on port 47823, reachable from your Wi‑Fi only with the secret one-time link from the QR code (valid for 30 minutes).
- **Diagrams:** charts are drawn by Intern itself. Mermaid diagrams use the open-source [Mermaid](https://mermaid.js.org) library (MIT), which Intern downloads into its `vendor` folder only when you click **Install diagram support**.

## Using your own models

- **Ollama:** `ollama pull <model>`, then **Refresh models** in Intern's model menu.
- **LM Studio:** download a model in the Discover tab, then refresh.
- **A model you trained or fine-tuned:** export it to **GGUF**, then either load it in LM Studio, or create a `Modelfile` with `FROM ./my-model.gguf` and run `ollama create my-model -f Modelfile`. It shows up in Intern like any other model, and in agent mode too if it supports tool calling.

## Tips

- **Speed** depends on your hardware. On a laptop with a 4 GB GPU, a 26B model runs mostly from system RAM: the first agent step (reading the agent's instructions) can take a few minutes, and later steps are much faster. Smaller models like `qwen3:4b` are far quicker.
- Close heavy apps if a big model stalls while loading. It needs the free RAM.
- Logs: **Settings → Agent engine → Open logs**.

## Support Intern ♥

Intern is free and independently made. If it helps you, please support it on **[Patreon](https://www.patreon.com/cw/ThePotentialDropout)**. It keeps Intern free and funds new features. There's also a **Support** button in the app's sidebar.

## Contributing

Issues and pull requests are welcome. By contributing, you agree that The Potential Dropout may distribute your contribution under this project's license and under commercial licenses.

## License

Copyright © 2026 [The Potential Dropout](https://thepotentialdropout.com).

The source code is public. It is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE).

- ✅ **Free** for personal use, study, research, education, hobby projects, and use by charities and public institutions.
- 💼 **Commercial use** (inside a company, in a paid product or service, or for any commercial advantage) **needs a commercial license.** Email **[thepotentialdropout@gmail.com](mailto:thepotentialdropout@gmail.com)** or visit **[thepotentialdropout.com](https://thepotentialdropout.com)**.

Intern works with [Ollama](https://ollama.com), [LM Studio](https://lmstudio.ai) and [OpenCode](https://opencode.ai). They are separate projects with their own licenses and aren't affiliated with Intern. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for every component, model and service, and their licenses.

## Terms, privacy and disclaimer

- **[Terms of Use & disclaimer](TERMS.md)**: AI output can be wrong and isn't professional advice. The agent acts on your files only where and as far as you allow. Plugins and connectors are third-party code. Disclose AI-generated images and voices where required. Intern is provided as is, with no warranty, and liability is limited.
- **[Privacy notice](PRIVACY.md)**: no accounts, analytics or telemetry. The notice lists exactly what leaves your computer and when (web search, downloads, plugins, connectors).
- **[Third-party notices](THIRD_PARTY_NOTICES.md)**: the licenses of the models, apps and services Intern works with.
- **[Security policy](SECURITY.md)**: how to report a vulnerability privately.

Intern asks you to accept the Terms and Privacy notice on first run, and again if they change. They're always available in **Settings → About & legal**.
