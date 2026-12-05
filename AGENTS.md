# Rules for AI assistants

Read README.md first. Before any UI change, read DESIGN.md and follow it.

- Cloud model by default. Offline (Mars) mode runs a laptop model through Ollama when the cloud drops (see OFFLINE.md). Keep both paths working.
- The model answers each step's yes/no question. All spoken text comes from `protocol/tourniquet.json`. The one exception is a typed question (`POST /api/ask`): the model may only restate the protocol, and anything it doesn't cover gets the fixed out-of-scope line. Never loosen that prompt. The other exception is a custom injury ("Something else" in intake, `POST /api/protocols`): the model writes the steps, and the app labels them "AI-written · not reviewed" everywhere they show. Keep that label, and keep its rules (no medicines, doses or anything invasive).
- The API key stays in `.env` on the server. Never send it to the browser or commit it.
- Stay in your user's files (see README). Work on a branch, never commit to `main`.
- Keep diffs small. Update the README status when something meaningful changes.
- UI follows DESIGN.md: black and off-white, color only for PASS/FIX/CAN'T TELL, booth-size text, no web fonts.
- Icons come only from `@untitledui/icons`. No emoji as icons, no other icon sets.
- Components come from shadcn/ui, restyled with the DESIGN.md tokens in `web/src/index.css`.
