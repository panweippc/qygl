/**
 * Dependency security audit (npm audit --omit=dev) with baseline-based CI gate (方案A).
 *
 * Usage:
 *   node scripts/security-audit.js                    # scheduled mode: audit + report, always exit 0
 *   node scripts/security-audit.js --gate             # CI gate: block ONLY on NEW high/critical packages
 *                                                     # or severity ESCALATION over audit-baseline.json
 *   node scripts/security-audit.js --refresh-baseline # regenerate baseline from current audit, exit 0
 *
 * Baseline: scripts/audit-baseline.json (committed to repo so CI host shares it).
 *   Existing high/critical packages recorded in the baseline are exempt, so legacy
 *   vulnerabilities never block deployment. Only newly introduced high/critical
 *   dependencies or an escalation (e.g. high -> critical) block the release.
 *   If the baseline is missing/unreadable, gate degrades to warn-only (exit 0)
 *   so deployment can NEVER be blocked by an audit infrastructure problem.
 *
 * Report output: logs/security-audit-report.json (UTF-8 JSON, overwritten each run)
 * Exit codes (gate mode):
 *   0 = no new/escalated high/critical, or degraded (network/baseline issue)
 *   2 = new high/critical package or severity escalation -> block release
 * Note: script is all-ASCII for GBK(936) console compatibility on the deployment host.
 */
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const REPORT_FILE = path.join(root, 'logs', 'security-audit-report.json');
const BASELINE_FILE = path.join(__dirname, 'audit-baseline.json');
const GATE = process.argv.includes('--gate');
const REFRESH = process.argv.includes('--refresh-baseline');

const RANK = { info: 0, low: 1, moderate: 2, high: 3, critical: 4 };

function writeReport(report) {
  try {
    fs.mkdirSync(path.dirname(REPORT_FILE), { recursive: true });
    fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2), 'utf8');
  } catch (e) {
    console.log('[audit] warn: failed to write report: ' + e.message);
  }
}

function parseAuditPayload(raw) {
  const text = String(raw || '').trim();
  const start = text.indexOf('{');
  if (start < 0) return null;
  try {
    return JSON.parse(text.slice(start));
  } catch (_) {
    return null;
  }
}

function loadBaseline() {
  try {
    if (fs.existsSync(BASELINE_FILE)) {
      const b = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8'));
      if (b && b.packages && typeof b.packages === 'object') return b;
    }
  } catch (e) {
    console.log('[audit] warn: baseline load failed: ' + e.message);
  }
  return null;
}

function saveBaseline(packages) {
  const out = {
    _comment: 'Dependency audit baseline for CI gate (方案A). Only NEW high/critical packages or severity ESCALATION over this baseline will block release. Regenerate with: node scripts/security-audit.js --refresh-baseline',
    generatedAt: new Date().toISOString(),
    packages,
  };
  fs.writeFileSync(BASELINE_FILE, JSON.stringify(out, null, 2) + '\n', 'utf8');
}

console.log('=== Dependency Security Audit (' +
  (REFRESH ? 'REFRESH BASELINE' : (GATE ? 'CI GATE' : 'SCHEDULED')) + ') ===');

let data = null;
let execError = null;
try {
  const output = execSync('npm audit --omit=dev --json', {
    cwd: root,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    timeout: 120000,
    windowsHide: true,
  });
  data = parseAuditPayload(output);
} catch (err) {
  // npm audit exits non-zero when vulnerabilities exist, but stdout still carries full JSON (npm 7+)
  execError = err;
  data = parseAuditPayload(err.stdout) || parseAuditPayload(err.stderr);
}

const now = new Date().toISOString();

if (!data || !data.metadata) {
  // Network offline / registry unreachable / npm unavailable -> degrade to warning, never block
  const detail = execError ? String(execError.message || execError).slice(0, 300) : 'empty audit output';
  console.log('[audit] DEGRADED: unable to parse npm audit result (network or npm issue), treat as warning.');
  console.log('[audit] detail: ' + detail.replace(/\s+/g, ' '));
  writeReport({
    time: now, mode: REFRESH ? 'refresh' : (GATE ? 'gate' : 'scheduled'),
    status: 'degraded', exitCode: 0, summary: null,
    criticalHigh: [], newBlocking: [], exemptedCount: 0, error: detail,
  });
  process.exit(0);
}

const meta = data.metadata || {};
const vulns = data.vulnerabilities || {};
const summary = meta.vulnerabilities || { info: 0, low: 0, moderate: 0, high: 0, critical: 0 };
const criticalHigh = Object.entries(vulns)
  .filter(([, v]) => (RANK[v.severity] || 0) >= 3)
  .map(([name, v]) => ({
    name,
    severity: v.severity,
    direct: !!v.isDirect,
    via: (v.via || []).map(x => (typeof x === 'string' ? x : x.title)).filter(Boolean),
  }));

console.log('Production dependency vulnerabilities:');
console.log('  info=' + (summary.info ?? 0) + ' low=' + (summary.low ?? 0) +
  ' moderate=' + (summary.moderate ?? 0) + ' high=' + (summary.high ?? 0) +
  ' critical=' + (summary.critical ?? 0));

// --refresh-baseline: snapshot current high/critical packages and exit 0
if (REFRESH) {
  const baselinePkgs = {};
  for (const v of criticalHigh) baselinePkgs[v.name] = v.severity;
  saveBaseline(baselinePkgs);
  console.log('[audit] baseline refreshed: ' + Object.keys(baselinePkgs).length + ' high/critical packages -> exit 0');
  writeReport({
    time: now, mode: 'refresh', status: 'baseline_refreshed', exitCode: 0,
    summary: {
      info: summary.info ?? 0, low: summary.low ?? 0, moderate: summary.moderate ?? 0,
      high: summary.high ?? 0, critical: summary.critical ?? 0,
    },
    criticalHigh, newBlocking: [], exemptedCount: criticalHigh.length,
  });
  process.exit(0);
}

const baseline = loadBaseline();
let newBlocking = [];
let exemptedCount = 0;

if (GATE) {
  if (!baseline) {
    // Baseline missing/unreadable -> degrade to warn-only, never block release
    console.log('[audit] DEGRADED: baseline missing/unreadable, gate passes without blocking.');
    writeReport({
      time: now, mode: 'gate', status: 'degraded_no_baseline', exitCode: 0,
      summary: {
        info: summary.info ?? 0, low: summary.low ?? 0, moderate: summary.moderate ?? 0,
        high: summary.high ?? 0, critical: summary.critical ?? 0,
      },
      criticalHigh, newBlocking: [], exemptedCount: 0,
      error: 'audit-baseline.json missing or invalid',
    });
    process.exit(0);
  }
  const basePkgs = baseline.packages || {};
  for (const v of criticalHigh) {
    const baseSev = basePkgs[v.name];
    if (!baseSev) {
      newBlocking.push({ ...v, reason: 'new_package' });
    } else if ((RANK[v.severity] || 0) > (RANK[baseSev] || 0)) {
      newBlocking.push({ ...v, reason: 'severity_escalation:' + baseSev + '->' + v.severity });
    } else {
      exemptedCount++;
    }
  }
}

if (newBlocking.length > 0) {
  console.log('[audit] NEW/ESCALATED high/critical (blocking):');
  for (const v of newBlocking) {
    console.log('  - ' + v.name + ' (' + v.severity + ', ' + v.reason + '): ' + v.via.join('; '));
  }
} else if (GATE) {
  console.log('[audit] No new/escalated high/critical beyond baseline (' + exemptedCount + ' exempted).');
} else if (criticalHigh.length > 0) {
  console.log('[audit] ' + criticalHigh.length + ' high/critical present (scheduled mode, no gate).');
} else {
  console.log('[audit] No high/critical vulnerabilities.');
}

const blocked = GATE && newBlocking.length > 0;
const status = blocked ? 'blocked' : (newBlocking.length > 0 ? 'warn' : 'pass');
const exitCode = blocked ? 2 : 0;

writeReport({
  time: now, mode: GATE ? 'gate' : 'scheduled', status, exitCode,
  summary: {
    info: summary.info ?? 0, low: summary.low ?? 0, moderate: summary.moderate ?? 0,
    high: summary.high ?? 0, critical: summary.critical ?? 0,
  },
  criticalHigh, newBlocking, exemptedCount,
  baselineGeneratedAt: baseline ? baseline.generatedAt : null,
});

if (blocked) {
  console.log('[audit] BLOCK: new/escalated high/critical -> exit 2');
} else {
  console.log('[audit] PASS -> exit 0');
}
process.exit(exitCode);
