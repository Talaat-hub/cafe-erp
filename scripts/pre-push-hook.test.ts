import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Exercises .githooks/pre-push against a throwaway bare remote (README §8, C-007).
const HOOKS = resolve(import.meta.dirname, '..', '.githooks');
const ISOLATED = ['-c', 'commit.gpgsign=false', '-c', 'user.name=t', '-c', 'user.email=t@t.test'];

let dir: string;
let work: string;
const git = (...args: string[]) =>
  execFileSync('git', [...ISOLATED, ...args], { cwd: work, stdio: 'pipe', encoding: 'utf8' });
const push = (...args: string[]) =>
  spawnSync('git', [...ISOLATED, 'push', ...args], { cwd: work, encoding: 'utf8' });
const commit = (name: string) => {
  writeFileSync(join(work, name), name);
  git('add', name);
  git('commit', '-q', '-m', name);
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'hook-'));
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', join(dir, 'remote.git')]);
  work = join(dir, 'work');
  execFileSync('git', ['init', '-q', '-b', 'main', work]);
  git('remote', 'add', 'origin', join(dir, 'remote.git'));
  commit('a.txt');
  // Seed the remote's main without the hook; everything after this goes through it.
  git('push', '-q', 'origin', 'main');
  git('config', 'core.hooksPath', HOOKS);
}, 30_000);

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('pre-push hook', { timeout: 30_000 }, () => {
  it('blocks a direct push to main', () => {
    commit('b.txt');
    const r = push('origin', 'main');
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('PUSH_TO_MAIN_BLOCKED');
  });

  it('blocks deleting main', () => {
    const r = push('origin', '--delete', 'main');
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('PUSH_TO_MAIN_BLOCKED');
  });

  it('allows a normal push of a feature branch, and a fast-forward update', () => {
    git('switch', '-q', '-c', 'slice/x');
    commit('c.txt');
    expect(push('origin', 'slice/x').status).toBe(0);
    commit('d.txt');
    expect(push('origin', 'slice/x').status).toBe(0);
  });

  it('blocks a force-push that would drop commits', () => {
    git('switch', '-q', '-c', 'slice/x');
    commit('c.txt');
    expect(push('origin', 'slice/x').status).toBe(0);
    git('commit', '-q', '--amend', '-m', 'rewritten');
    const r = push('--force', 'origin', 'slice/x');
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('FORCE_PUSH_BLOCKED');
  });

  it('allows deleting a non-main branch', () => {
    git('switch', '-q', '-c', 'slice/x');
    expect(push('origin', 'slice/x').status).toBe(0);
    expect(push('origin', '--delete', 'slice/x').status).toBe(0);
  });
});
