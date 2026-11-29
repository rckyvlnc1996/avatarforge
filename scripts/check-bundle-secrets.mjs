// Fails the build if anything secret-looking ended up in the shipped app (spec §13: no service-role keys,
// secret keys or AI provider keys in frontend code). Run after `vite build`: `npm run check:secrets`.
// Public values are fine: the Supabase URL and the anon / publishable key are meant to be in the app.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? 'dist';
const PATTERNS = [
  { name: 'Supabase secret key', re: /sb_secret_[A-Za-z0-9_-]{10,}/ },
  { name: 'service_role mention', re: /service_role/ },
  { name: 'Anthropic API key', re: /sk-ant-[A-Za-z0-9_-]{10,}/ },
  { name: 'OpenAI-style API key', re: /\bsk-(proj-)?[A-Za-z0-9]{20,}/ },
  { name: 'GitHub token', re: /\b(ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{20,}/ },
  { name: 'Private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

/** Legacy Supabase keys are JWTs: decode any JWT and reject one whose role is service_role. */
function serviceRoleJwt(text) {
  for (const m of text.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g)) {
    try {
      const payload = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
      if (payload.role === 'service_role') return true;
    } catch {
      // Not a JWT after all.
    }
  }
  return false;
}

const problems = [];
for (const file of files(root)) {
  if (!/\.(js|mjs|css|html|json|webmanifest|map|txt)$/.test(file)) continue;
  const text = readFileSync(file, 'utf8');
  for (const { name, re } of PATTERNS) if (re.test(text)) problems.push(`${file}: ${name}`);
  if (serviceRoleJwt(text)) problems.push(`${file}: service_role JWT`);
}

if (problems.length) {
  console.error('Secret-looking values found in the built app:\n' + problems.map((p) => `  - ${p}`).join('\n'));
  process.exit(1);
}
console.log(`No secrets found in ${root}/.`);
