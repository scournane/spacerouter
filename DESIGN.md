# Design guide

Every UI change follows this file. The look is a soft dark theme, like a dark-mode messaging app:
near-black background, gray rounded surfaces, off-white text in the system font. The tokens live
in `web/src/index.css`; use them instead of raw colors.

## Colors

| Token | Value | Use |
| --- | --- | --- |
| `--background` | `#0b0b0c` | Page |
| `--foreground` | `#f5f5f7` | Text, icons, crew chat bubbles, main buttons |
| `--card` | `#161618` | Earth uplink cards, the injuries list |
| `--muted` | `#1f1f22` | Coach chat bubbles, the chat box |
| `--accent`, `--border` | `#2a2a2d` | Hover fills, small buttons, outlines |
| `--muted-foreground` | `#98989f` | Secondary text and metadata |
| `--faint` | `#5a5a60` | Disabled and upcoming items |

**Color means status, nothing else.** The only hues are the three verdict colors, and they keep
their meaning everywhere:

| State | Color | Where |
| --- | --- | --- |
| PASS, step done | green `#30d158` | Verdict fill, done steps, pass verdicts and rings |
| FIX, GET HELP, Mars mode | red `#ff453a` | Verdict fill, Mars mode badge, fix verdicts and rings |
| CAN'T TELL | yellow `#ffd60a` | Verdict fill, warnings, can't-tell verdicts and rings |

## Shape and type

- Radius is 14px (`--radius`). Chat bubbles and uplink cards are 20px; the chat box, small
  buttons and tags are pills.
- System font (`-apple-system`, SF Pro, Segoe UI). No web fonts, so it works offline in Mars mode.
- Labels, tags and buttons are sentence case.
- The camera page is read from about 3 m away, so its text stays large (the instruction card is
  30px). The Earth chat and injuries list use 15px body text and 12 to 14px metadata.

## Earth chat

- Crew messages: off-white bubbles on the right. Coach messages: gray bubbles on the left, with a
  **View details** pill that opens the looping 3D arm for that step.
- Uplinks to Earth are cards: "Sending to Earth" with a short progress bar and minutes left, then
  title and verdict (in the status color), the photo with a ring where the AI looked, one detail
  sentence and small metadata.
- The chat box is a pill with a dictate mic and one round button: voice mode when empty, send
  once you type.

## Motion

- One thin line sweeps along the "Sending to Earth" bar while a message is in transit. It stops at
  "Received on Earth" and is off with reduced motion.
- The mic and voice button pulse while listening, and "Thinking…" pulses while the coach answers.

## Icons

Untitled UI (`@untitledui/icons`) only, in off-white or the status color.
