# SpaceRouter

SpaceRouter is an AI coach that watches hands-on work through a camera and corrects mistakes
as they happen. Our demo walks a trainee through applying a tourniquet to a prop arm, set on a
Mars mission where a message to Earth takes about 20 minutes, so there is no doctor to call.

This is a training tool, not clinical decision support. It runs on a cloud vision model.

## How it works

The trainee presses **Call Earth**, which starts a 20-minute countdown for a reply from Earth.
The app then reads out the first instruction and shows it in the card at the bottom of the camera.

After each step, the trainee presses **Check my work**. The browser takes a still photo from the
webcam and sends it to our Node server, which asks the vision model a single yes/no question about
that step. A "yes" turns the step card green with a short pass line and moves on to the next step.
A "no" turns it red, swaps the instruction for the correction and reads it out; the model's reason
goes to the chat. If the same step fails twice, the app tells the trainee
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
4. Run `npm run build`, then `npm start`, and open http://localhost:3000. That's the landing
   page; the app itself is at http://localhost:3000/demo. The camera only works on localhost or
   HTTPS.

While working on the frontend, keep `npm start` running and run `npm run dev` in a second
terminal. It serves the landing at http://localhost:5173 and the app at
http://localhost:5173/demo, and reloads as you edit.

To check accuracy, put labeled photos in `eval/<step>/yes/` and `eval/<step>/no/` and run
`npm run eval`.

## Project structure

| Path | What it does |
|---|---|
| `server/` | Serves the app, calls the model, logs checks |
| `scripts/` | Accuracy eval and model listing |
| `protocol/tourniquet.json` | Steps, questions and spoken lines |
| `web/` | The frontend: React, Tailwind, shadcn/ui components, Untitled UI icons |
| `web/src/App.tsx` | The step-by-step flow (served at `/demo`) |
| `web/landing.html`, `web/src/landing/` | The landing page at `/`: scroll story, 3D Mars and ship, Earth link, routing diagram |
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

Hands-free: the crew's hands are on the arm, so a check can start from the button, the Space bar, or by saying "check" with Hands-free on (the step card has the switch). "Repeat" replays the step. Every check counts down 3, 2, 1 ("Hold still") before the photo, so the hands are back in place.

`/` is the SpaceRouter landing page, a scroll story in chapters: Mars (drawn in code with
three.js, no image files, works offline), the crew's ship with how-it-works cards, the ship-to-Earth
link with check cards (step and verdict, like the app's uplink cards) travelling the 20-minute path,
the routing diagram (cloud model, laptop model) as the cloud drops, and a 16:9 slot for product
footage. Mars turns as you scroll; the other visuals still crossfade between chapters. A bar at the top tracks scroll and turns into a green **View demo** link at the end.
The app is at `/demo`.

Custom injuries: picking "Something else" in intake asks the crew to describe the injury, and the AI writes 3 to 5 first-aid steps for it (no medicines or anything invasive), which the camera then checks like the tourniquet steps. Those steps are not reviewed by anyone medical, and the app says so on every step. They're saved in `logs/custom-protocols/`.

Several injuries can run at once: a sidebar lists each one (where, who, which step, last message), **New injury** starts one at intake, and each keeps its own steps, checks and chat. With a single injury the sidebar folds to a slim column with just +. Reset only restarts the one on screen.

The app runs as one flow: a start page with a systems check (camera, network, cloud AI,
on-device AI, Earth link), a short intake survey, then the camera page for Assess and Treat,
and a hand-off record at the end. On the camera page a card at the bottom shows the current
instruction and the Check button. A chat button on the camera page slides out the link to Earth:
what the AI said, what the crew did, and every photo and finding sent to Earth, with a ring
where the AI looked and a 20 minute travel time. The latest coach instruction has a **View details**
button that opens a looping 3D arm showing how to do that step (three.js, bundled, works
offline). In the chat box, the mic dictates a question (Chrome's speech recognition, on-device in Mars mode, with words shown live), and voice mode
(the round button while the box is empty) listens hands-free, sends when you pause, and the coach
answers out loud (see OFFLINE.md). After a check, the same ring is drawn on the live
camera in the verdict color while the verdict is up. When the tighten step passes, a "Tourniquet
on" timer starts at the top left (one per injury) and the time it went on goes into the hand-off record. The
camera page also tracks the red wound by color and marks it with a box. The check's ring snaps to
the red wound the tracker finds, and on Place and Tighten the tracker also checks that the band
(paper or cloth) stays off the wound. `npm test` runs the tracker and mapping tests, and
`npm --prefix web run captures` runs the tracker on the saved check photos. Checks run on xAI
`grok-4.3` (about 10 seconds each; the photo is sent when Check is pressed, so the hold-still
countdown covers part of the wait), and fall back to the laptop model (Mars mode) when the cloud
can't be reached. Set `PROVIDER=xai`, `API_KEY` and `MODEL` in `.env`. The intake screen has an
Extended guidance switch.
