# Intern: Privacy notice

**Effective:** December 2, 2026 · **Version:** 1

**Short version:** Intern runs on your computer. It has **no accounts, no analytics, no telemetry and no ads**, and The Potential Dropout never receives your chats, files, prompts or settings. Some features you choose to use connect to the internet. They're listed below so you know exactly what leaves your computer.

## What stays on your computer

Everything below is stored as plain files in Intern's folder, and you can open, back up or delete it anytime:

- Your chats (`chats\`), your Memory (`memory.json`) and your settings (`intern-settings.json`, plus the app window's own storage).
- Files you attach. They're read locally, including PDF text recognition with Windows' built-in OCR.
- Generated images (`images\`), audiobooks (`audiobooks\`) and files saved to your **Downloads** folder.
- AI models. They run locally in Ollama or LM Studio, so prompts and answers go to them over your own computer (`localhost`) only.

Intern's own server only listens on `localhost`, and only answers its own window.

## What can leave your computer, and when

| Feature | What is sent | To whom |
|---|---|---|
| **Web search** (when Web is on and the AI decides to search, or the agent researches) | Your search query | One of the search services OpenCode supports (Exa, Parallel, Tavily, Firecrawl, TinyFish) |
| **Reading a web page** | A request for that page (address, a standard browser-style request) | The website |
| **Plugins** you enable | Whatever the plugin sends | Only the websites listed in that plugin's manifest. For example, Weather sends the city name to Open-Meteo |
| **Agent connectors (MCP servers)** you add | Whatever you and the agent send through them | The service each connector talks to |
| **Downloading models and add-ons** from the Models page | A download request | Ollama's model library, Hugging Face, GitHub, and jsDelivr (for the optional diagram add-on) |
| **Installer and updates** | A download request | GitHub |
| **Install ffmpeg** (for exporting explainer videos, only if you click it) | A download request | GitHub |
| **Send from phone** (QR code) | Files you choose on your phone | Your own computer, over your local Wi-Fi, with a one-time link |

Each of these services has its own privacy policy. Intern sends them nothing beyond what's needed for the request. In particular, it doesn't send your chats unless you or the AI put chat text into a search query or a connector.

**Third-party apps.** Ollama, OpenCode and LM Studio are separate programs with their own privacy policies. Intern starts OpenCode with sharing and automatic updates turned off, and with free cloud models disabled, so the agent only uses your local models.

## Your choices

- Turn **Web** off in the message box to keep chat answers fully offline.
- Disable or delete plugins and connectors on the **Connectors & plugins** page.
- Delete a chat, all chats (**Settings → Delete all chats**), or your Memory anytime. Deleting the files removes them. Intern keeps no other copy.
- Uninstalling can keep or remove your data. You choose.

## Children

Intern isn't directed at children under 13, and it doesn't knowingly collect anyone's data. It doesn't collect data at all.

## Changes and contact

If this notice changes, the version and date above change, and Intern asks you to review it. Questions: **thepotentialdropout@gmail.com**.
