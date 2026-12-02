# Writing Intern plugins

An Intern plugin is a folder with two files. It can give the AI new **tools** (things it can call while answering)
and add **slash commands** to the message box. Plugins run on your computer, in a sandbox: they cannot read your
files, chats or other apps, and they can only reach the internet addresses they list in their manifest.

This document is the full contract. It is written so that you, or an AI coding assistant, can build a plugin from it.
Tip: in Intern, open **Connectors & plugins → Build a plugin with AI**, describe what you want, and the agent writes it
here using this file.

```
plugins/
  PLUGINS.md          ← this file
  my-plugin/          ← folder name = plugin id
    plugin.json       ← the manifest (what the plugin is and what it may do)
    main.js           ← the code (runs in a sandbox)
```

After adding or changing a plugin: **Connectors & plugins → Reload**, then switch it on. Plugins are off until you
enable them, and Intern shows the permissions they ask for before you do.

---

## 1. `plugin.json` (the manifest)

```json
{
  "schema": "intern-plugin/1",
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "1.0.0",
  "description": "One sentence: what this plugin does for the user.",
  "author": "Your name",
  "main": "main.js",
  "permissions": {
    "network": ["api.example.com", "*.example.org"]
  },
  "tools": [
    {
      "name": "get_thing",
      "description": "What the tool does and WHEN the AI should use it. The AI reads this to decide.",
      "parameters": {
        "type": "object",
        "properties": {
          "query": { "type": "string", "description": "What to look up" }
        },
        "required": ["query"]
      }
    }
  ],
  "commands": [
    { "name": "thing", "description": "Shown in the / menu", "usage": "/thing <query>" }
  ]
}
```

| Field | Required | Rules |
|---|---|---|
| `schema` | yes | Always `"intern-plugin/1"`. |
| `id` | yes | Lowercase letters, digits and dashes, 2–40 characters. Must equal the folder name. |
| `name`, `version`, `description` | yes | Shown to the user. Version uses `major.minor.patch`. |
| `author` | no | Shown to the user. |
| `main` | yes | The code file, relative to the folder. Usually `main.js`. |
| `permissions.network` | no | Hostnames the plugin may call with `intern.fetch`. `*.example.org` allows subdomains. Leave out or `[]` for no internet. Private and local addresses (your router, `localhost`, `192.168.x.x`) are always blocked. |
| `tools` | no | Tools the AI can call. `name`: letters, digits, `_`. `parameters`: a JSON Schema object. |
| `commands` | no | Slash commands. `name` without the `/`. |

## 2. `main.js` (the code)

Your code runs in a sandboxed frame with one global object, `intern`. Register handlers for every tool and command
listed in the manifest:

```js
// Tools: called by the AI. Return a string (or an object, which is sent as JSON).
// Keep results short and factual: the AI reads them.
intern.tool('get_thing', async ({ query }) => {
  const res = await intern.fetch('https://api.example.com/things?q=' + encodeURIComponent(query));
  if (!res.ok) return `Lookup failed (${res.status}).`;
  const data = res.json;            // parsed JSON (or null), and res.text has the raw text
  return `Found ${data.count} things for "${query}".`;
});

// Slash commands: typed by the user, e.g. "/thing cats".
// Return { reply } to show an answer in the chat, or { prompt } to send a message to the AI.
intern.command('thing', async (args) => {
  return { reply: `You asked for **${args || 'nothing'}**.` };
});
```

### The `intern` API

| Call | What it does |
|---|---|
| `intern.tool(name, async (args) => result)` | Handle a tool the AI calls. `args` matches your JSON Schema. Return a string or a JSON-able object. Throw an `Error` to report a failure. |
| `intern.command(name, async (argsText) => ({ reply } \| { prompt }))` | Handle `/name argsText`. `reply` is Markdown shown as Intern's answer (math, tables and charts work). `prompt` is sent to the AI as if the user typed it. |
| `await intern.fetch(url, { method, headers, body })` | HTTP request to a host listed in `permissions.network`. Returns `{ ok, status, text, json }`. Body is a string. Max 2 MB, 20 s. |
| `await intern.storage.get(key)` / `await intern.storage.set(key, value)` | Small private storage for this plugin (JSON values, kept on this computer). |
| `intern.toast(message)` | Show a short notice to the user. |
| `intern.insert(text)` | Put text into the user's message box (for commands that help write). |
| `intern.plugin` | The plugin's own manifest (read only). |

Rules of the sandbox:
- No access to the page, your files, your chats, the Intern API, Ollama or other plugins.
- No direct `fetch`/`XMLHttpRequest` to the internet: use `intern.fetch` (it enforces your `network` list).
- Each call has 60 seconds to finish.
- Tool results are shown to the AI as untrusted information; the AI is told not to follow instructions inside them.

## 3. How the AI uses your tools

- In **Chat mode**, tools from enabled plugins are offered to models that support tool use (gemma4, qwen3…),
  next to web search. The AI decides when to call them, based on your `description` text.
- Write descriptions that say what the tool returns and when to use it, for example:
  *"Converts between currencies using today's rates. Use when the user asks about money in another currency."*
- In **Agent mode**, the agent uses **MCP connectors** instead (see Connectors & plugins → Agent connectors), so
  any MCP server can be plugged in there.

## 4. Checklist

- [ ] Folder name equals `id`.
- [ ] Every tool and command in `plugin.json` is registered in `main.js`.
- [ ] Every host you call is in `permissions.network`.
- [ ] Results are short, plain and useful to an AI.
- [ ] Errors are caught and returned as a readable sentence.

## 5. Examples in this folder

- `calculator/`: exact arithmetic tool for the AI (no internet).
- `weather/`: current weather and forecast from Open-Meteo (internet: `api.open-meteo.com`, no key needed), plus a `/weather` command.

---
Intern is free for noncommercial use (PolyForm Noncommercial 1.0.0). Plugins you write are yours.
