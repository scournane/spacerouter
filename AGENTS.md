# Rules for AI assistants

Read README.md first.

- Cloud model only; never build or imply an offline mode.
- The model answers each step's yes/no question. All spoken text comes from `protocol/tourniquet.json`.
- The API key stays in `.env` on the server. Never send it to the browser or commit it.
- Stay in your user's files (see README). Work on a branch, never commit to `main`.
- Keep diffs small. Update the README status when something meaningful changes.

## Design

- Components come from shadcn/ui, styled with our own tokens in `web/src/index.css`. Don't bring back its default theme or font.
- Icons come only from `@untitledui/icons`. No emoji as icons, no other icon sets, no hand-drawn SVGs.
- No gradients, glows, or pulsing or looping animation. No all-caps labels.
- Plain words. At most one line of helper text in a panel.
- The booth screen is read from across a room: big type, strong contrast for Pass and Fix.
- Don't add typefaces or animation without asking. Show options and let the team pick.

