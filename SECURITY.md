# Security policy

## Reporting a vulnerability

Please **don't open a public issue** for security problems. Email **thepotentialdropout@gmail.com** with "Intern security" in the subject. Include:

- what you found and how to reproduce it,
- the Intern version (shown in Settings → About & legal),
- what an attacker could do with it.

We'll acknowledge your report within 7 days, keep you updated, and credit you in the release notes if you'd like.

## Scope

In scope:
- Intern's local server and its API (localhost only; origin and header checks).
- The agent's workspace-folder limits, permission modes and web guardrail.
- The plugin sandbox and its network allowlist.
- The phone upload server.
- The installer and uninstaller.

Out of scope: vulnerabilities in Ollama, OpenCode, LM Studio, models, MCP servers or third-party plugins. Report those to their makers. Also out of scope: attacks that need someone who already controls your Windows account.

## Supported versions

Only the latest release gets security fixes. Update with the installer or by downloading the latest `Intern.zip`.
