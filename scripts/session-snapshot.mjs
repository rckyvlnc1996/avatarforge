#!/usr/bin/env node
// Session hooks (see .claude/settings.json). No network, no LLM: cheap and deterministic.
//   node scripts/session-snapshot.mjs end    → writes .claude/session-state.md (git state at session end)
//   node scripts/session-snapshot.mjs start  → prints a short context block: HANDOFF "Now" + the last snapshot
// The point: a NEW session gets the current state in a few hundred tokens instead of resuming a long conversation.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.CLAUDE_PROJECT_DIR || join(dirname(fileURLToPath(import.meta.url)), '..');
const statePath = join(root, '.claude', 'session-state.md');
const handoffPath = join(root, 'docs', 'HANDOFF.md');

const git = (...args) => {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', timeout: 10_000 }).trim();
  } catch {
    return '';
  }
};

function snapshot() {
  const status = git('status', '--short');
  const lines = status ? status.split('\n') : [];
  const unpushed = git('log', '--oneline', '@{u}..HEAD');
  return [
    '# Session snapshot (auto, written at session end)',
    '',
    `- Time: ${new Date().toISOString()}`,
    `- Branch/HEAD: ${git('rev-parse', '--abbrev-ref', 'HEAD')} @ ${git('rev-parse', '--short', 'HEAD')}`,
    `- Unpushed commits: ${unpushed ? unpushed.split('\n').length : 0}`,
    `- Uncommitted files: ${lines.length}`,
    ...lines.slice(0, 25).map((l) => `  - ${l}`),
    ...(lines.length > 25 ? [`  - … and ${lines.length - 25} more`] : []),
    '',
    '## Last commits',
    ...git('log', '--format=- %h %ad %s', '--date=format:%m-%d %H:%M', '-8').split('\n').filter(Boolean),
    '',
  ].join('\n');
}

function handoffNow() {
  if (!existsSync(handoffPath)) return '';
  const text = readFileSync(handoffPath, 'utf8');
  const m = /## Now\n([\s\S]*?)(\n## |$)/.exec(text);
  return m ? `## HANDOFF — Now (docs/HANDOFF.md)\n${m[1].trim()}\n` : '';
}

const mode = process.argv[2];
if (mode === 'end') {
  mkdirSync(dirname(statePath), { recursive: true });
  writeFileSync(statePath, snapshot());
} else if (mode === 'start') {
  const last = existsSync(statePath) ? readFileSync(statePath, 'utf8') : '';
  const context = [
    'AvatarForge session context (auto-loaded by a SessionStart hook to save tokens).',
    'Read docs/HANDOFF.md fully only if this is not enough. Check `ps` for other Claude writers before starting workers.',
    '',
    handoffNow(),
    last ? last.split('\n').slice(0, 45).join('\n') : '(no previous snapshot yet)',
  ].join('\n');
  // JSON output so the text is added to Claude's context, not only shown to the user.
  process.stdout.write(
    JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: context } }),
  );
} else {
  console.error('usage: session-snapshot.mjs end|start');
  process.exit(1);
}
