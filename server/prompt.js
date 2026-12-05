// Prompt + parsing. The model answers ONE narrow yes/no question about the frame.
// It never writes the spoken instruction or correction; those come from the protocol.

export function buildSystemPrompt(protocol) {
  if (protocol.custom) return buildCustomSystemPrompt(protocol);
  // Small laptop models "find" whatever the prompt tells them to look for. On 8 photos of a bare
  // arm, the old wording ("first locate the glove, red tape and strap") made qwen3-vl:4b report a
  // glove and red tape on 6 and pass 2 placement checks. Describing the frame first, with
  // explicit not-the-prop rules, got all 8 right. So never name the parts as if they're present.
  return [
    'You are the visual checker in a hands-on TRAINING simulation (not clinical care).',
    'The trainee is supposed to practise on a PROP ARM: ' + protocol.setup.prop,
    'Wound: ' + protocol.setup.wound + ' Tourniquet: ' + protocol.setup.tourniquet,
    'The prop may NOT be in the frame. Never assume it is there because it is described here.',
    'A photo or picture of the scene (printed, or on a phone or screen held up to the camera) counts exactly like the real scene: judge what the picture shows.',
    '',
    'You get one still camera frame and one yes/no question. Answer ONLY that question.',
    'Do not give medical advice or instructions.',
    'First describe what is really in the frame, then judge.',
    'A sweater sleeve is not the band, but white paper or a paper towel on the arm is. Flushed skin or lips are not the wound. It is the wound only if you can see a clearly red band, strip or marking on the arm.',
    'If something the question needs is not clearly visible, the answer is "no" or "cant_tell", never "yes".',
    'Judge sides ALONG THE ARM (toward the hand vs away from the hand), never by image left/right/up/down.',
    'The image may be mirrored; that does not change which side the hand is on.',
    'Answer "cant_tell" if the frame is blurry or too dark to judge.',
    '',
    'Reply with ONLY this JSON, no markdown:',
    '{"seen": "<one sentence: the objects actually in the frame and their colors. Mention the hand, the red wound or the strap only if you really see them>",',
    ' "answer": "yes" | "no" | "cant_tell",',
    ' "reason": "<max 12 words, plain words a trainee understands, e.g. \'Strap is on the hand side of the wound.\'>",',
    ' "box": [x1, y1, x2, y2] or null}',
    'box = a tight box around the strap if it is visible, else around the red tape or red marking (the wound). Fractions (0 to 1) of the image width and height, measured from the top-left: x1,y1 is the top-left corner, x2,y2 the bottom-right. All four numbers are fractions between 0 and 1, e.g. [0.42, 0.31, 0.66, 0.55]. Measure carefully; it is drawn on the photo. null if neither is visible.',
  ].join('\n');
}

export function buildQuestionPrompt(step) {
  return `QUESTION: ${step.question}\nLook at the frame and answer.`;
}

// Tolerant parse: grab the outermost {...}; anything odd becomes cant_tell.
export function parseAnswer(text) {
  try {
    const obj = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    const answer = ['yes', 'no', 'cant_tell'].includes(obj.answer) ? obj.answer : 'cant_tell';
    const inRange = (a, len) => Array.isArray(a) && a.length === len && a.every(n => typeof n === 'number' && n >= 0 && n <= 1);
    // Models don't always answer in fractions: Qwen uses a 0 to 1000 grid, and Grok sometimes mixes
    // fractions with percentages in one box. Scale any number above 1 down to a fraction.
    let b = obj.box;
    if (Array.isArray(b) && b.length === 4 && b.every(n => typeof n === 'number') && Math.max(...b) > 1 && Math.max(...b) <= 1000) {
      const scale = Math.max(...b) > 100 ? 1000 : 100;
      b = b.map(n => (n > 1 ? n / scale : n));
    }
    const box = inRange(b, 4) && b[2] > b[0] && b[3] > b[1] ? b : null;
    // point (where the AI looked) is the box center; older replies may still send a point.
    const point = box ? [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] : inRange(obj.point, 2) ? obj.point : null;
    return { answer, reason: String(obj.reason || ''), seen: String(obj.seen || ''), point, box };
  } catch {
    return { answer: 'cant_tell', reason: 'Model reply was not valid JSON', seen: '' };
  }
}

// Typed questions ("type to the coach"). The answer may only restate the protocol; anything
// it doesn't cover gets the fixed out-of-scope line, so the model never invents medical steps.
export const OUT_OF_SCOPE = "That's outside this training step. Ask the flight surgeon on Earth.";

export function buildAskPrompt(protocol, step) {
  const steps = protocol.steps
    .map((s, i) => `${i + 1}. ${s.title}. Do: ${s.say} If it's wrong: ${s.fix}`)
    .join('\n');
  return [
    'You are the coach in a hands-on TRAINING simulation (not clinical care).',
    ...(protocol.custom
      ? [`The trainee is practising care for: ${protocol.setup.wound}.`]
      : ['A trainee is practising on a PROP ARM: ' + protocol.setup.prop, 'Wound: ' + protocol.setup.wound + ' Tourniquet: ' + protocol.setup.tourniquet]),
    '',
    "Answer the trainee's typed question using ONLY the protocol below. Add no facts it does not state.",
    'Never give doses, times, medications, or steps that are not in it.',
    `If the protocol does not answer the question, reply with exactly: ${OUT_OF_SCOPE}`,
    'Reply in one or two short sentences of plain words that sound natural read aloud. No lists, no markdown.',
    '',
    'PROTOCOL',
    steps,
    'When every step passes: ' + protocol.done.say,
    '',
    step ? `The trainee is on the step "${step.title}".` : 'The trainee has finished every step.',
  ].join('\n');
}

export function cleanReply(text) {
  return String(text || '')
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/[*_#`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---- Custom injuries: steps written by the model (NOT reviewed) ----
// The team's rule is that spoken text comes from a reviewed protocol. Custom injuries are the
// deliberate exception: the app labels them "AI-written, not reviewed" everywhere they show.

export function buildProtocolPrompt() {
  return [
    'You write short step-by-step protocols for a hands-on first aid TRAINING simulation (not clinical care).',
    'A trainee practises on a prop, a volunteer or their own body while a camera checks each step.',
    "A separate model looks at one photo per step and answers that step's yes/no question.",
    '',
    'Rules:',
    '- 3 to 5 steps of basic first aid a layperson can do with common supplies (gloves, gauze, bandages, clean water, cold packs, splints, slings, blankets).',
    '- Serious injuries still get steps: the first aid a layperson gives until help arrives (pressure, covering, supporting, keeping still, calling for help).',
    '- Never include medicines, doses, needles, cutting, stitches, or anything invasive.',
    '- Step 1 is always showing the injured area clearly to the camera.',
    '- If it could be serious, an early step tells them to call for help (the medical officer, or Earth).',
    '- Every step must be checkable from ONE camera photo. Its question asks about something a photo shows (where hands, coverings and objects are), never about pain or feelings, is answerable yes or no, and "yes" means the step was done right.',
    '- Plain, short sentences that sound natural read aloud. Talk to the trainee as "you".',
    '- Only if the description is not a physical injury at all, reply only {"error": "<one short sentence why>"}.',
    '',
    'Reply with ONLY this JSON, no markdown:',
    '{"title": "<short name, e.g. Burn on the hand>",',
    ' "steps": [{"title": "<2 to 4 words>", "say": "<the instruction, one or two sentences>", "show": "<what the camera should see, lowercase, e.g. the hand under running water>", "question": "<yes/no question about the photo>", "fix": "<what to change if the answer is no, one sentence>", "pass": "<short praise, e.g. Good, that\'s cooling.>"}],',
    ' "done": "<one or two sentences for when every step passes>"}',
  ].join('\n');
}

export function parseProtocol(text, description) {
  let obj;
  try {
    obj = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  } catch {
    return { error: "The AI's reply wasn't usable. Try describing the injury another way." };
  }
  if (obj.error) return { error: String(obj.error).slice(0, 200) };
  const str = (v, max = 300) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const steps = (Array.isArray(obj.steps) ? obj.steps : [])
    .slice(0, 6)
    .map((s, i) => ({
      id: `s${i + 1}`,
      phase: i === 0 ? 'assess' : 'treat',
      title: str(s.title, 40),
      say: str(s.say),
      show: str(s.show, 120).replace(/^show\s+/i, ''),
      question: str(s.question),
      fix: str(s.fix),
      pass: str(s.pass, 120) || 'Good.',
    }))
    .filter(s => s.title && s.say && s.question && s.fix);
  if (steps.length < 2) return { error: "The AI couldn't write usable steps for that. Try describing it another way." };
  return {
    protocol: {
      title: str(obj.title, 60) || description,
      custom: true,
      review_status: 'AI-WRITTEN, NOT REVIEWED',
      setup: { prop: 'Whatever the trainee is practising on: a prop, a volunteer or their own body.', wound: description, tourniquet: '', colors: { hand: null } },
      intake: [],
      intake_stop: '',
      steps,
      done: { say: str(obj.done) || 'All steps are done. Keep watching for changes and update Earth.', after_care: [] },
      get_help: 'Stop. Two checks failed on this step. Get help from someone trained before continuing.',
      cant_tell: "I can't see clearly. Show me that part again, closer and in good light.",
      // Same shape as the reviewed protocol, so the app can treat both alike.
      earth: { intake: "Earth has the intake. Replies take 20 minutes, so I'll coach you through this now.", report: 'The full report reaches Earth in 20 minutes.' },
      overlay: { timer_step: '', timer: '', applied_at: 'Care finished at', wound: 'Injury', hand: '', frame_hint: 'Move the injury into view' },
    },
  };
}

// The check prompt for AI-written steps: no prop arm, glove or tape to look for.
export function buildCustomSystemPrompt(protocol) {
  return [
    'You are the visual checker in a hands-on first aid TRAINING simulation (not clinical care).',
    `The trainee is practising care for: ${protocol.setup.wound}. They may use a prop, a volunteer or their own body.`,
    'A photo or picture of the scene (printed, or on a phone or screen held up to the camera) counts exactly like the real scene: judge what the picture shows.',
    '',
    'You get one still camera frame and one yes/no question about it. Answer ONLY that question.',
    'Do not give medical advice or instructions.',
    'First describe what is really in the frame, then judge. Never assume something is there because the question mentions it.',
    'If something the question needs is not clearly visible, the answer is "no" or "cant_tell", never "yes".',
    'Answer "cant_tell" if the frame is blurry or too dark to judge.',
    '',
    'Reply with ONLY this JSON, no markdown:',
    '{"seen": "<one sentence: the objects actually in the frame and their colors>",',
    ' "answer": "yes" | "no" | "cant_tell",',
    ' "reason": "<max 12 words, plain words a trainee understands>",',
    ' "box": [x1, y1, x2, y2] or null}',
    'box = a tight box around the part of the frame the question is about, as fractions (0 to 1) of the image width and height from the top-left. null if it is not visible.',
  ].join('\n');
}
