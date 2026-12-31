#!/usr/bin/env node
/*
 * Idempotent guardian for the Windows Fail2Ban daemon (scripts/windows-fail2ban.js).
 * Called by Jenkinsfile on every build:
 *   - if pm2 process 'qygl-fail2ban' is online -> skip (do not disturb a running process)
 *   - otherwise (missing / stopped / errored / script mismatch) -> start (re)create it
 *
 * This is the Windows-native replacement for fail2ban (Linux-only), keeping the
 * firewall dynamic-blocking daemon alive across restarts and deployments.
 * Usage: node scripts/ensure-windows-fail2ban.js [--dry-run]
 * Note: all-ASCII for GBK(936) console compatibility on the deployment host.
 */
import { execSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const NAME = 'qygl-fail2ban';
const SCRIPT = ROOT + '/scripts/windows-fail2ban.js';
const DRY_RUN = process.argv.includes('--dry-run');

function run(cmd) {
  try {
    const stdout = execSync(cmd, { encoding: 'utf8', windowsHide: true }).toString();
    return { status: 0, stdout, stderr: '' };
  } catch (e) {
    return {
      status: e.status || 1,
      stdout: e.stdout ? e.stdout.toString() : '',
      stderr: e.stderr ? e.stderr.toString() : (e.message || ''),
    };
  }
}

function normalize(p) {
  return (p || '').toLowerCase().replace(/\\/g, '/');
}

function findProcess() {
  const r = run('pm2 jlist');
  if (r.status === 0 && r.stdout && r.stdout.trim()) {
    try {
      const list = JSON.parse(r.stdout);
      for (const item of list) {
        if (item?.name === NAME) {
          const env = item?.pm2_env || {};
          return {
            status: env?.status || item?.status || 'unknown',
            script: env?.pm_exec_path || '',
          };
        }
      }
      return null;
    } catch (_) {
      // fall through to text scan
    }
  }
  const r2 = run('pm2 list --no-color');
  for (const line of (r2.stdout || '').split('\n')) {
    const m = line.match(/\|\s*\d+\s*\|\s*qygl-fail2ban\s*\|\s*(\w+)\s*\|/);
    if (m) return { status: m[1].toLowerCase(), script: '' };
  }
  return null;
}

const info = findProcess();
const scriptMismatch = info && info.script && normalize(info.script) !== normalize(SCRIPT);

if (info && info.status === 'online' && !scriptMismatch) {
  console.log('[ensure-fail2ban] already running (status=online), skip');
  process.exit(0);
}

console.log('[ensure-fail2ban] ' + (info
  ? 'exists but status=' + info.status + (scriptMismatch ? ' / script mismatch' : '') + ' -> recreate'
  : 'missing -> start'));

if (DRY_RUN) {
  console.log('[ensure-fail2ban] [dry-run] would: pm2 delete ' + NAME + ' & pm2 start ' + SCRIPT + ' --name ' + NAME + ' --cwd ' + ROOT);
  process.exit(0);
}

if (info) {
  run('pm2 delete ' + NAME);
}
const startCmd = 'pm2 start "' + SCRIPT + '" --name ' + NAME + ' --cwd "' + ROOT + '"';
const started = run(startCmd);
if (started.stdout && started.stdout.trim()) console.log(started.stdout.trim());
if (started.stderr && started.stderr.trim()) console.log(started.stderr.trim());
if (started.status === 0) {
  run('pm2 save');
  console.log('[ensure-fail2ban] started and saved: ' + NAME);
  process.exit(0);
} else {
  console.error('[ensure-fail2ban] FAILED to start: ' + NAME);
  process.exit(1);
}
