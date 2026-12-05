// Prompt + parsing. The model answers ONE narrow yes/no question about the frame.
// It never writes the spoken instruction or correction; those come from the protocol.

export function buildSystemPrompt(protocol) {
  // Small laptop models "find" whatever the prompt tells them to look for. On 8 photos of a bare
  // arm, the old wording ("first locate the glove, red tape and strap") made qwen3-vl:4b report a
  // glove and red tape on 6 and pass 2 placement checks. Describing the frame first, with
  // explicit not-the-prop rules, got all 8 right. So never name the parts as if they're present.
  return [
    'You are the visual checker in a hands-on TRAINING simulation (not clinical care).',
    'The trainee is supposed to practise on a PROP ARM: ' + protocol.setup.prop,
    'Wound: ' + protocol.setup.wound + ' Tourniquet: ' + protocol.setup.tourniquet,
    'The prop may NOT be in the frame. Never assume it is there because it is described here.',
    '',
    'You get one still camera frame and one yes/no question. Answer ONLY that question.',
    'Do not give medical advice or instructions.',
    'First describe what is really in the frame, then judge.',
    'Bare skin or a bare hand is not the glove. A sleeve or sweater is not the strap. It is the red tape only if you can see a clearly red band or strip.',
    'If something the question needs is not clearly visible, the answer is "no" or "cant_tell", never "yes".',
    'Judge sides ALONG THE ARM (toward the glove vs away from the glove), never by image left/right/up/down.',
    'The image may be mirrored; that does not change which side the glove is on.',
    'Answer "cant_tell" if the frame is blurry or too dark to judge.',
    '',
    'Reply with ONLY this JSON, no markdown:',
    '{"seen": "<one sentence: the objects actually in the frame and their colors. Mention the glove, red tape or strap only if you really see them>",',
    ' "answer": "yes" | "no" | "cant_tell",',
    ' "reason": "<max 12 words, plain words a trainee understands, e.g. \'Strap is on the glove side of the wound.\'>",',
    ' "box": [x1, y1, x2, y2] or null}',
    'box = a tight box around the strap if it is visible, else around the red tape or red marking (the wound). Fractions (0 to 1) of the image width and height, measured from the top-left: x1,y1 is the top-left corner, x2,y2 the bottom-right. Measure carefully; it is drawn on the photo. null if neither is visible.',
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
    // Qwen answers boxes on a 0 to 1000 grid out of habit; scale those down to fractions.
    let b = obj.box;
    if (Array.isArray(b) && b.length === 4 && b.every(n => typeof n === 'number') && Math.max(...b) > 1 && Math.max(...b) <= 1000) b = b.map(n => n / 1000);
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
    'A trainee is practising on a PROP ARM: ' + protocol.setup.prop,
    'Wound: ' + protocol.setup.wound + ' Tourniquet: ' + protocol.setup.tourniquet,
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
