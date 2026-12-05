# Flight Surgeon

An AI coach that watches hands-on work through a camera and corrects it in real time.
The demo: talking someone through a tourniquet on a prop arm, "on Mars," where Earth is 20 minutes away.
Training only, not clinical decision support. Runs on a cloud vision model.

## How it works

1. **Call Earth** starts a 20-minute reply countdown and reads out step 1 (every spoken line is also a caption).
2. **Check my work** sends one webcam still to our server, which asks the model one yes/no question for that step.
3. yes → green **PASS**, next step. no → red **FIX** + correction. Two FIXes on one step → **GET HELP**.
4. **Reset** returns to step 1. Every check is logged to `logs/checks.jsonl` with its frame in `captures/`.

Steps, questions and every spoken line live in `protocol/tourniquet.json` (**needs medical review**).
The model only answers the question; it never writes instructions.

## Run

    cp .env.example .env    # PROVIDER, API_KEY, MODEL (key shared privately, never committed)
    npm run models          # list models; pick one with image input
    npm start               # http://localhost:3000
    npm run eval            # accuracy on photos in eval/<step>/<yes|no>/

## Who owns what

- **Backend:** `server/`, `scripts/`
- **Middle:** `public/app.js` (flow), `protocol/tourniquet.json`, demo laptop
- **Frontend:** `public/index.html`, `style.css`, `ui.js`, `earth.js`, `camera.js`, `voice.js`

Don't rename fields in `POST /api/check` → `{answer: yes|no|cant_tell, reason, ms, ...}`; adding is fine.

## Git

    git switch main && git pull
    git switch -c yourrole/task          # work, commit often
    git pull origin main                 # pick up others' work
    git push -u origin HEAD              # then open a PR on GitHub and merge it

Nobody commits to `main` directly. Merge small PRs often. Feature freeze at 3:30.

## Status

- **Works:** full flow against a fake model (PASS / FIX / GET HELP, captions, countdown, reset, logging)
- **Blocked:** API key; prop arm (needs a glove on the hand end)
- **Next:** first real model test, then prop photos + `npm run eval`, then a timed 60-second run
