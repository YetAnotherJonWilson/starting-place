/**
 * Writes `shots/shots.json` when the pictures are done: for each, what it shows, when and at
 * which commit it was tried, and its file at each size or why it could not be taken. A run of
 * some pictures keeps what the record says of the others.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { FOLDER, RECORD, SIZES, fileOf, type ShotsRecord, type Size, type Try } from './folder';
import { SHOTS } from './shots';

const git = (...args: string[]): string => execFileSync('git', args, { cwd: import.meta.dirname, encoding: 'utf8' }).trim();

/** What went wrong, as one line: Playwright's message without its colors and its log of calls. */
function reasonOf(result: TestResult): string {
  const text = (result.error?.message ?? result.status).replace(/\u001b\[[0-9;]*m/g, '');
  const lines = text.split(/\n\s*Call log:/)[0]!.split('\n').map((line) => line.trim()).filter(Boolean);
  return lines.join(' · ').slice(0, 400);
}

function lastRecord(): ShotsRecord {
  try {
    return JSON.parse(readFileSync(RECORD, 'utf8')) as ShotsRecord;
  } catch {
    return { pictures: {} }; // the first run
  }
}

export default class Recorder implements Reporter {
  private readonly tried = new Map<string, Partial<Record<Size, Pick<Try, 'file' | 'problem'>>>>();

  onTestEnd(test: TestCase, result: TestResult): void {
    // Stopped before it was tried: the record keeps what it says.
    if (result.status === 'skipped' || result.status === 'interrupted') return;
    const size = test.parent.title as Size;
    const outcome = result.status === 'passed' ? { file: fileOf(test.title, size) } : { problem: reasonOf(result) };
    this.tried.set(test.title, { ...this.tried.get(test.title), [size]: outcome });
  }

  onEnd(_result: FullResult): void {
    if (this.tried.size === 0) return;
    const last = lastRecord();
    const now = {
      at: new Date().toISOString(),
      commit: git('rev-parse', 'HEAD'),
      changed: git('status', '--porcelain', '--', ':/src', ':/index.html') !== '',
    };
    const pictures: ShotsRecord['pictures'] = {};
    // Only the names on the list: one taken off it leaves the record, and its files go too.
    for (const { name, shows } of SHOTS) {
      const picture = { ...last.pictures[name], shows };
      for (const [size, outcome] of Object.entries(this.tried.get(name) ?? {})) picture[size as Size] = { ...outcome, ...now };
      if (picture.wide || picture.narrow) pictures[name] = picture;
    }
    mkdirSync(FOLDER, { recursive: true });
    const wanted = new Set(SHOTS.flatMap(({ name }) => (Object.keys(SIZES) as Size[]).map((size) => fileOf(name, size))));
    for (const file of readdirSync(FOLDER)) if (file.endsWith('.png') && !wanted.has(file)) rmSync(join(FOLDER, file));
    writeFileSync(RECORD, `${JSON.stringify({ pictures } satisfies ShotsRecord, null, 2)}\n`);
  }

  printsToStdio(): boolean {
    return false;
  }
}
