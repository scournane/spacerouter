# Rules for AI assistants

Read README.md first.

- Cloud model only; never build or imply an offline mode.
- The model answers each step's yes/no question. All spoken text comes from `protocol/tourniquet.json`.
- The API key stays in `.env` on the server. Never send it to the browser or commit it.
- Plain HTML/CSS/JS and Node built-ins. No packages, frameworks or build steps.
- Stay in your user's files (see README). Work on a branch, never commit to `main`.
- Keep diffs small. Update the README status when something meaningful changes.
