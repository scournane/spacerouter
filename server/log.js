// Every check is saved: the frame to captures/<step>/ and one row to logs/checks.jsonl.
// "correct" stays null until a human labels it (never at the booth screen).
import fs from 'node:fs/promises';
import path from 'node:path';

export async function logCheck(root, row, jpegB64) {
  const frame = path.join('captures', row.step_id, `${row.check_id}_${row.answer}.jpg`);
  await fs.mkdir(path.join(root, path.dirname(frame)), { recursive: true });
  await fs.writeFile(path.join(root, frame), Buffer.from(jpegB64, 'base64'));
  await fs.mkdir(path.join(root, 'logs'), { recursive: true });
  const line = JSON.stringify({ ...row, frame, correct: null }) + '\n';
  await fs.appendFile(path.join(root, 'logs', 'checks.jsonl'), line);
}
