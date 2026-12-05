// List the models this key can use (to pick a vision-capable MODEL for .env).
import { config } from '../server/model.js';

if (!config.apiKey) { console.error('Set API_KEY (and PROVIDER) in .env first.'); process.exit(1); }
const headers = { Authorization: `Bearer ${config.apiKey}` };

// xAI exposes input modalities on /language-models; fall back to /models.
for (const ep of ['/language-models', '/models']) {
  const res = await fetch(config.baseUrl + ep, { headers });
  if (!res.ok) { console.log(`${ep}: ${res.status}`); continue; }
  const data = await res.json();
  const list = data.models || data.data || [];
  console.log(`\n${ep} (${list.length})`);
  for (const m of list) {
    const mods = m.input_modalities ? `  input: ${m.input_modalities.join(',')}` : '';
    console.log(`  ${m.id}${mods}`);
  }
  if (ep === '/language-models') break;
}
