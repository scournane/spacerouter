# Flight Surgeon

Flight Surgeon is an AI coach that watches hands-on work through a camera and corrects mistakes
as they happen. Our demo walks a trainee through applying a tourniquet to a prop arm, set on a
Mars mission where a message to Earth takes about 20 minutes, so there is no doctor to call.

This is a training tool, not clinical decision support. It runs on a cloud vision model.

## How it works

The trainee presses **Call Earth**, which starts a 20-minute countdown for a reply from Earth.
The app then reads out the first instruction and shows it as a caption.

After each step, the trainee presses **Check my work**. The browser takes a still photo from the
webcam and sends it to our Node server, which asks the vision model a single yes/no question about
that step. A "yes" shows a green PASS and moves on to the next step. A "no" shows a red FIX with
the reason and reads out the correction. If the same step fails twice, the app tells the trainee
to stop and get help. **Reset** starts over from step 1.

The steps, the questions and everything the app says are written in `protocol/tourniquet.json`.
The model only answers the question, so it never makes up medical instructions. The protocol was
drafted by students and still needs review by someone with medical training.

Every check is logged to `logs/checks.jsonl`, and the photo is saved in `captures/`, so we can
measure how often the model is right.

## Getting started

You need Node.js 22 or later.

1. Copy `.env.example` to `.env` and fill in `PROVIDER`, `API_KEY` and `MODEL`. The team shares
   the key privately. Never commit it.
2. Run `npm run setup` once to install the frontend's packages.
3. Run `npm run models` to list the models your key can use, and pick one that accepts images.
4. Run `npm run build`, then `npm start`, and open http://localhost:3000. The camera only works
   on localhost or HTTPS.

While working on the frontend, keep `npm start` running and run `npm run dev` in a second
terminal. It serves the app at http://localhost:5173 and reloads as you edit.

To check accuracy, put labeled photos in `eval/<step>/yes/` and `eval/<step>/no/` and run
`npm run eval`.

## Project structure

| Path | What it does |
|---|---|
| `server/` | Serves the app, calls the model, logs checks |
| `scripts/` | Accuracy eval and model listing |
| `protocol/tourniquet.json` | Steps, questions and spoken lines |
| `web/` | The frontend: React, Tailwind, shadcn/ui components, Untitled UI icons |
| `web/src/App.tsx` | The step-by-step flow |
| `web/src/components/` | The screen's panels and shadcn components |

The response from `POST /api/check` is shared by the frontend and backend, so add fields to it
but don't rename or remove any.

## Contributing

Work on a branch and merge into `main` through a pull request. Keep branches small and merge
them often so they don't drift apart.

```sh
git switch main && git pull
git switch -c yourname/short-description
# make changes and commit as you go
git pull origin main
git push -u origin HEAD
```

Then open a pull request on GitHub and merge it once the app still runs. Feature freeze is at
3:30 pm. After that, only fixes to the demo go in.

## Status

The booth screen is rebuilt in React in the mission-control style from DESIGN.md: a start screen,
Pass or Fix over the camera, the Earth countdown with the AI's answer time, and a training record
with a photo of every check at the end. The whole flow works against a stand-in model. It hasn't
been tested on the real model yet: we're waiting on the API key (or Ollama for Mars mode), and
the prop arm needs a glove on the hand end. Next up are the logo, the first real model test, a
set of labeled prop photos for the eval, and a timed 60-second demo run.
