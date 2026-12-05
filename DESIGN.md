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
| FIX, GET HELP | red `#ff453a` | Verdict fill, fix verdicts and rings, the Restart confirm |
| CAN'T TELL, Mars mode | yellow `#ffd60a` | Verdict fill, warnings, can't-tell verdicts and rings, the Mars mode dot |

## Shape and type

- Radius is 14px (`--radius`). Chat bubbles and uplink cards are 20px, the step card 24px; buttons,
  the chat box and tags are pills.
- System font (`-apple-system`, SF Pro, Segoe UI). No web fonts, so it works offline in Mars mode.
- Labels, tags and buttons are sentence case.
- The camera page is read from about 3 m away, so its text stays large (the instruction card is
  30px). The Earth chat and injuries list use 15px body text and 12 to 14px metadata.

## Camera page

- One filled (off-white) button per screen for the thing to do next, like **Check my work**.
  Choices are outlined.
- The step card shows what to do now: the step title with a quiet "Step 2 of 4", the instruction
  as the headline, and Repeat (an icon) next to Check. It is the only place a verdict shows on the
  camera: a thin top edge and a small tag turn white for the hold-still count and the check, then
  take the status color, and the protocol's pass line, correction or can't-tell line replaces the
  instruction. The model's own reason goes to the chat only. After a failed check, "I did it, next
  step" is a quiet text button.
- For a custom injury, a dashed frame says what the camera needs to see until you check.
- Restart takes a second tap; intake has Back.
- The injuries list on the left is a slim column with just + while there is one injury, and opens
  to show each injury with its step and last message from the second one on.

## Earth chat

- Crew messages: off-white bubbles on the right, only for typed or spoken questions. Coach
  messages: gray bubbles on the left. The latest step instruction has a **View details** pill that
  opens the looping 3D arm for that step.
- Uplinks to Earth are cards: "Sending to Earth" with a short progress bar and minutes left, then
  title and verdict (in the status color), the photo with a ring where the AI looked, and one detail
  sentence. A check's correction shows here once, not again as a coach message. Small metadata
  only where it adds something; checks have none.
- The chat box is a pill with a dictate mic and one round button: voice mode when empty, send
  once you type.

## Motion

- The "Sending to Earth" bar fills white as the message travels, and a fainter fill keeps filling the
  rest of the bar while it is in transit. It stops at "Received on Earth" and is off with reduced motion.
- Nothing pulses. The step card crossfades its text and recolors its tag and edge between states.

## Icons

Untitled UI (`@untitledui/icons`) only, in off-white or the status color.
