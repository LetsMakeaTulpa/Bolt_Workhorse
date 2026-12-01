// Shared plumbing for the experiment suites: where to write a bundle, how to build one, and the
// minimum WebSocket supabase-js insists on.
//
// Bundles go inside the repo (`node_modules/.cache/fieldwork`), not the OS temp folder. This file
// used to write to `os.tmpdir()`, which is correct per platform but wrong for this job on Windows:
// it is one folder for the whole machine, so every worktree, every session and every concurrent run
// shared the same fixed bundle names and overwrote each other's builds mid-test. Nothing was ever
// cleaned up either — a week of runs leaves hundreds of `fieldwork-compare-*` folders behind. And
// on a machine where %TEMP% is redirected, full or blocked by policy, every suite failed before its
// first assertion. `node_modules` is already ours, already gitignored, and gets wiped by a fresh
// install, which is the behaviour a build cache should have.
import { execFileSync, spawnSync } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

/** The repo root, taken from this file's location so a suite runs from any working directory. */
const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** Where every bundle and scratch file goes: forward-slashed so it survives flags and URLs. */
export const TMP_ROOT = join(ROOT, 'node_modules', '.cache', 'fieldwork').replaceAll('\\', '/');

/**
 * An absolute path inside the build cache, with the directory created.
 *
 * `tmpPath('dir')` names a directory the suite can fill itself; `tmpPath('x.mjs')` names a file.
 */
export const tmpPath = (name = '') => {
  const full = join(TMP_ROOT, name).replaceAll('\\', '/');
  mkdirSync(name ? dirname(full) : full, { recursive: true });
  return full;
};

/**
 * The esbuild that came with vite.
 *
 * On Linux and macOS npm installs esbuild's *machine* binary at `bin/esbuild`; on Windows it is
 * `esbuild.exe`. Either way it is not JavaScript, so `node bin/esbuild` — which every suite does,
 * and which the README documented — fails with a SyntaxError from node's own parser. The fix is to
 * execute it rather than parse it. `ESBUILD` stays a path node can run (a generated forwarder, so
 * an existing `execFileSync(process.execPath, [ESBUILD, …])` keeps working on every platform), and
 * `bundle`/`bundleSync` call the real binary directly so captured output is unaffected.
 */
const rawEsbuild = fileURLToPath(new URL('../../node_modules/esbuild/bin/esbuild', import.meta.url));

/** true when the file starts with a machine-binary magic number rather than a script's `#!`. */
function isMachineBinary(file) {
  let head;
  try {
    const fd = openSync(file, 'r');
    head = Buffer.alloc(4);
    readSync(fd, head, 0, 4, 0);
    closeSync(fd);
  } catch {
    return false;
  }
  const hex = head.toString('hex');
  // ELF, Mach-O (both byte orders) and PE
  return hex.startsWith('7f454c46') || hex === 'cffaedfe' || hex === 'feedface' || hex === 'feedfacf' || hex === 'cefaedfe' || hex.startsWith('4d5a');
}

const RUNS_NODE = !isMachineBinary(rawEsbuild);

/** A .cjs forwarder node can execute on every platform, written next to the build cache. */
export const ESBUILD = RUNS_NODE
  ? rawEsbuild
  : (() => {
      const forwarder = tmpPath('esbuild-forwarder.cjs');
      writeFileSync(
        forwarder,
        `// generated: runs esbuild's machine binary, since node cannot parse it\n` +
          `const { spawnSync } = require('node:child_process');\n` +
          `const result = spawnSync(${JSON.stringify(rawEsbuild.replaceAll('\\', '/'))}, process.argv.slice(2), { stdio: 'inherit' });\n` +
          `process.exit(typeof result.status === 'number' ? result.status : 1);\n`,
      );
      return forwarder;
    })();

/** The argv prefix that runs esbuild itself, not node parsing it. */
const esbuildCommand = RUNS_NODE ? [process.execPath, rawEsbuild] : [rawEsbuild];

/** Build one entry point to `out`. Throws with the child's stderr rather than an ENOENT. */
export function bundle(entry, out, extra = []) {
  mkdirSync(dirname(out), { recursive: true });
  execFileSync(esbuildCommand[0], [...esbuildCommand.slice(1), entry, '--bundle', '--format=esm', `--outfile=${out}`, '--log-level=error', ...extra], {
    stdio: 'inherit',
  });
  return out;
}

/** Build synchronously and capture the result, for suites that assert on a failure. */
export function bundleSync(entry, out, extra = []) {
  mkdirSync(dirname(out), { recursive: true });
  return spawnSync(
    esbuildCommand[0],
    [...esbuildCommand.slice(1), entry, '--bundle', '--format=esm', `--outfile=${out}`, '--log-level=error', ...extra],
    { encoding: 'utf8' },
  );
}

/** Import a built file by URL, which is what Windows needs for a bare C:/ path. */
export const asUrl = (path) => pathToFileURL(path).href;

/**
 * supabase-js constructs its realtime client on import and throws if WebSocket is undefined.
 * Node 20 has no global WebSocket, so suites that bundle api.ts or the handler need a stand-in
 * that answers the handful of members the client touches without ever opening a connection.
 */
export function installWebSocketStub() {
  if (globalThis.WebSocket) return globalThis.WebSocket;
  class WebSocketStub {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    constructor(url) {
      this.url = url;
      this.readyState = WebSocketStub.CONNECTING;
      this.listeners = new Map();
    }
    addEventListener(type, handler) {
      const list = this.listeners.get(type) ?? [];
      list.push(handler);
      this.listeners.set(type, list);
    }
    removeEventListener(type, handler) {
      this.listeners.set(type, (this.listeners.get(type) ?? []).filter((h) => h !== handler));
    }
    send() {}
    close() {
      this.readyState = WebSocketStub.CLOSED;
    }
  }
  globalThis.WebSocket = WebSocketStub;
  return WebSocketStub;
}
