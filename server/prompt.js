// Prompt + parsing. The model answers ONE narrow yes/no question about the frame.
// It never writes the spoken instruction or correction; those come from the protocol.

export function buildSystemPrompt(protocol) {
  return [
    'You are the visual checker in a hands-on TRAINING simulation (not clinical care).',
    'A trainee is practising on a PROP ARM: ' + protocol.setup.prop,
    'Wound: ' + protocol.setup.wound + ' Tourniquet: ' + protocol.setup.tourniquet,
    '',
    'You get one still camera frame and one yes/no question. Answer ONLY that question.',
    'Do not give medical advice or instructions.',
    'First locate the glove (hand end), the opposite (shoulder) end, the red tape, and the strap.',
    'Judge sides ALONG THE ARM (toward the glove vs away from the glove), never by image left/right/up/down.',
    'The image may be mirrored; that does not change which side the glove is on.',
    'Answer "cant_tell" if the glove, red tape, or strap is out of frame, blurry, or too dark to judge.',
    '',
    'Reply with ONLY this JSON, no markdown:',
    '{"seen": "<one sentence: where the glove, red tape and strap are along the arm>",',
    ' "answer": "yes" | "no" | "cant_tell",',
    ' "reason": "<max 12 words, plain words a trainee understands, e.g. \'Strap is on the glove side of the wound.\'>"}',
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
    return { answer, reason: String(obj.reason || ''), seen: String(obj.seen || '') };
  } catch {
    return { answer: 'cant_tell', reason: 'Model reply was not valid JSON', seen: '' };
  }
}
