# Privacy Policy — AI Council (شورای هوش مصنوعی)

Developer: Jaber Sadeghi — jabersadeghi2026@gmail.com
Version covered: 1.0.0 · Last updated: 1 December 2026

## What the extension does

AI Council ("شورای هوش مصنوعی") lets you send one question to several AI chat websites you are already logged into (ChatGPT, Claude, Gemini, DeepSeek, Grok, Perplexity, Copilot, Meta AI, Mistral, Qwen, Kimi), pass their answers between them for critique rounds, and produce a final synthesis and a Word report.

## Data the extension accesses

- **Your debate prompts and the AI answers.** When you start a debate, the extension types the prompts you wrote into the message boxes of the AI sites you selected, and reads the answers shown on those pages so it can pass them to the other models, show them in its side panel and live monitor, and include them in the Word report you choose to download. This happens only when you start a debate, and only on the AI sites you selected.
- **Your settings.** Scenario settings, language choice, selected models and the synthesiser choice are stored locally in your browser (browser storage). They are never sent anywhere.

## Data the extension does NOT collect

- The extension has **no server** and makes **no network requests of its own** to the developer or to any third party, apart from loading the AI websites you open in your browser. It collects no analytics, shows no ads, and uses no tracking.
- It does **not** collect, store or transmit your passwords, your AI account credentials, your browsing history outside the AI chat pages, or any personal data. Your login sessions stay between you and each AI website.
- The Word report is generated **offline inside the extension** (bundled docx library) and is downloaded only when you click download. Nothing is uploaded.

## Permissions — why each one is needed

- `tabs`, `windows`, `scripting` — to open the selected AI sites as tiled windows and to type prompts and read answers on those pages during a debate you started.
- `storage` — to save your settings and scenarios locally.
- `sidePanel` — to show the debate panel.
- `downloads` — to save the Word report and the error log you choose to download.
- `alarms` — to time answer detection (detecting when a model has finished answering).
- `notifications` — to show a Chrome notification when a debate you started finishes (optional; can be switched off in Output settings).
- Host access is limited to the 11 AI chat sites listed above — not all websites.

## Your choices

You can delete all stored settings from the extension's settings (reset to defaults), and uninstalling the extension removes its locally stored data. The debate history (the last 10 finished debates) lives only in the extension's panel and is cleared from the history view; "New topic" does not clear it.

## Changes and contact

If this policy changes, the new version will be published with the extension update. Questions: Jaber Sadeghi, jabersadeghi2026@gmail.com.
