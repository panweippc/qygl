#!/usr/bin/env node
/*
 * Windows Fail2Ban equivalent: parse nginx JSON access logs, dynamically block
 * abusive IPs via Windows Firewall (netsh advfirewall), auto-unblock after TTL.
 *
 * Why: fail2ban daemon is Linux-only; Windows host needs a native equivalent.
 * Works together with nginx login_limit (429) and IP whitelist (403):
 *   - nginx already limits login bursts and denies non-LAN IPs;
 *   - this script escalates repeated offenders to a real firewall block.
 *
 * Usage:
 *   node scripts/windows-fail2ban.js          # run as resident daemon (30s scan loop)
 *   node scripts/windows-fail2ban.js --once   # single scan, then exit (for verification)
 *
 * State file: logs/fail2ban-state.json (offsets, sliding-window hits, active bans)
 * Alert file: logs/security-alert.log (JSON lines, consumed by /api/security-alerts)
 * Note: all-ASCII output for GBK(936) console compatibility on the deployment host.
 * Requires elevation for netsh advfirewall rule changes; without it, degrades to
 * alert-only logging (never crashes, never blocks the pipeline).
 */
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const NGINX_LOGS = path.join(ROOT, 'nginx-1.22.1', 'logs');
const LOG_FILES = [
  path.join(NGINX_LOGS, 'qygl-access.log'),
  path.join(NGINX_LOGS, 'qygl-mobile-access.log'),
];
const LOGS_DIR = path.join(ROOT, 'logs');
const STATE_FILE = path.join(LOGS_DIR, 'fail2ban-state.json');
const ALERT_FILE = path.join(LOGS_DIR, 'security-alert.log');

const ONCE = process.argv.includes('--once');
const WINDOW_MS = 5 * 60 * 1000;       // sliding window: 5 minutes
const BAN_MS = 15 * 60 * 1000;         // ban duration: 15 minutes
const HITS_BLOCK = 10;                 // 429/403 hits to trigger a ban
const HITS_AUTH = 30;                  // 401 login failures to trigger a ban
const SCAN_INTERVAL_MS = 30 * 1000;    // scan loop interval
const RULE_PREFIX = 'qygl-fail2ban-';

// Loopback is always trusted. LAN IPs are NOT globally whitelisted because the
// intranet itself can be the source of abuse; high thresholds + 15m TTL prevent
// false positives from normal users mistyping passwords (backend locks after 5 tries).
const WHITELIST = new Set(['127.0.0.1', '::1', 'localhost']);

function loadState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const s = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      return {
        offsets: s.offsets || {},
        hits: s.hits || {},
        bans: s.bans || {},
      };
    }
  } catch (e) {
    console.log('[fail2ban] warn: state load failed, starting fresh: ' + e.message);
  }
  return { offsets: {}, hits: {}, bans: {} };
}

function saveState(state) {
  try {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
    // prune old hits outside window to keep state file small
    const now = Date.now();
    for (const ip of Object.keys(state.hits)) {
      state.hits[ip] = (state.hits[ip] || []).filter(h => now - h.t < WINDOW_MS);
      if (!state.hits[ip].length) delete state.hits[ip];
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(state), 'utf8');
  } catch (e) {
    console.log('[fail2ban] warn: state save failed: ' + e.message);
  }
}

function appendAlert(type, level, detail) {
  try {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
    const rec = { time: new Date().toISOString(), level, type, detail };
    fs.appendFileSync(ALERT_FILE, JSON.stringify(rec) + '\n', 'utf8');
  } catch (e) {
    console.log('[fail2ban] warn: alert write failed: ' + e.message);
  }
}

function ruleName(ip) {
  return RULE_PREFIX + ip.replace(/[^0-9a-zA-Z]/g, '_');
}

function firewallAdd(ip) {
  execSync(
    'netsh advfirewall firewall add rule name="' + ruleName(ip) +
    '" dir=in action=block remoteip=' + ip + ' protocol=any enable=yes',
    { windowsHide: true, stdio: 'pipe', timeout: 15000 }
  );
}

function firewallDelete(ip) {
  execSync(
    'netsh advfirewall firewall delete rule name="' + ruleName(ip) + '"',
    { windowsHide: true, stdio: 'pipe', timeout: 15000 }
  );
}

function classify(line) {
  let obj;
  try { obj = JSON.parse(line); } catch { return null; }
  const ip = obj.remote;
  if (!ip || WHITELIST.has(ip)) return null;
  // only IPv4 literal addresses are safe to pass to netsh remoteip
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return null;
  const status = Number(obj.status || 0);
  const req = String(obj.req || '');
  const isLogin = req.indexOf('/api/auth/login') >= 0;
  if (status === 429 || status === 403) return { ip, kind: 'block', isLogin };
  if (status === 401 && isLogin) return { ip, kind: 'auth', isLogin };
  return null;
}

function readNewHits(state, now) {
  const found = [];
  for (const file of LOG_FILES) {
    let size = 0;
    try { size = fs.statSync(file).size; } catch { continue; }
    let offset = Number(state.offsets[file] || 0);
    if (size < offset) offset = 0; // log rotated/truncated
    if (size === offset) continue;
    let buf;
    try {
      buf = Buffer.alloc(size - offset);
      const fd = fs.openSync(file, 'r');
      try { fs.readSync(fd, buf, 0, buf.length, offset); } finally { fs.closeSync(fd); }
    } catch (e) {
      console.log('[fail2ban] warn: read failed ' + file + ': ' + e.message);
      continue;
    }
    const text = buf.toString('utf8');
    const lines = text.split('\n');
    // keep the last (possibly incomplete) line for the next scan
    const complete = lines.slice(0, -1);
    const consumed = Buffer.byteLength(complete.join('\n') + (complete.length ? '\n' : ''), 'utf8');
    state.offsets[file] = offset + consumed;
    for (const line of complete) {
      const hit = classify(line.trim());
      if (hit) found.push({ ...hit, t: now });
    }
  }
  return found;
}

let elevationWarned = false;

function scan() {
  const now = Date.now();
  const state = loadState();

  // 1. read incremental nginx hits
  const hits = readNewHits(state, now);
  for (const h of hits) {
    if (!state.hits[h.ip]) state.hits[h.ip] = [];
    state.hits[h.ip].push({ t: h.t, kind: h.kind });
  }

  // 2. expire finished bans
  let unbanned = 0;
  for (const ip of Object.keys(state.bans)) {
    const b = state.bans[ip];
    if (now < (b.unbanAt || 0)) continue;
    try {
      firewallDelete(ip);
      delete state.bans[ip];
      unbanned++;
      console.log('[fail2ban] UNBAN ' + ip);
      appendAlert('fail2ban', 'info', 'Unblocked IP ' + ip + ' after ban expiry');
    } catch (e) {
      if (!elevationWarned) {
        elevationWarned = true;
        console.log('[fail2ban] warn: firewall delete needs elevation (run as admin): ' + e.message);
      }
      // keep the ban entry so a later elevated run can clear it
    }
  }

  // 3. evaluate thresholds and ban new offenders
  let banned = 0;
  for (const ip of Object.keys(state.hits)) {
    if (state.bans[ip]) continue;
    const recent = (state.hits[ip] || []).filter(h => now - h.t < WINDOW_MS);
    const blockHits = recent.filter(h => h.kind === 'block').length;
    const authHits = recent.filter(h => h.kind === 'auth').length;
    const reason = blockHits >= HITS_BLOCK
      ? 'nginx blocks=' + blockHits + ' in ' + (WINDOW_MS / 60000) + 'm'
      : (authHits >= HITS_AUTH ? 'login failures=' + authHits + ' in ' + (WINDOW_MS / 60000) + 'm' : '');
    if (!reason) continue;
    try {
      firewallAdd(ip);
      state.bans[ip] = { bannedAt: now, unbanAt: now + BAN_MS, reason, hits: recent.length };
      banned++;
      console.log('[fail2ban] BAN ' + ip + ' (' + reason + ') for ' + (BAN_MS / 60000) + 'm');
      appendAlert('fail2ban', 'warn', 'Blocked IP ' + ip + ' (' + reason + ') for ' + (BAN_MS / 60000) + ' minutes');
    } catch (e) {
      if (!elevationWarned) {
        elevationWarned = true;
        console.log('[fail2ban] warn: firewall add needs elevation (run as admin); degraded to alert-only: ' + e.message);
        appendAlert('fail2ban', 'warn', 'Firewall elevation required; could not block ' + ip + ': ' + String(e.message).slice(0, 200));
      }
      // do not record as active ban when firewall rule was not actually created
    }
  }

  saveState(state);
  if (hits.length || banned || unbanned) {
    console.log('[fail2ban] scan: newHits=' + hits.length + ' banned=' + banned +
      ' unbanned=' + unbanned + ' activeBans=' + Object.keys(state.bans).length);
  }
}

console.log('[fail2ban] started (mode=' + (ONCE ? 'once' : 'daemon') +
  ', window=' + (WINDOW_MS / 60000) + 'm, ban=' + (BAN_MS / 60000) + 'm, blockTh=' + HITS_BLOCK +
  ', authTh=' + HITS_AUTH + ')');

scan();
if (!ONCE) {
  setInterval(() => {
    try { scan(); } catch (e) { console.log('[fail2ban] scan error: ' + e.message); }
  }, SCAN_INTERVAL_MS);
}
