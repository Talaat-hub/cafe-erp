// Dependency audit gate (CI). Fails on any high or critical advisory, except one listed in
// audit-exceptions.json with a reason and an expiry date (re-reviewed then). Production
// dependencies never get an exception: `npm audit --omit=dev` must be clean on its own.
// Exceptions are approved by the Principal (first one: 2026-11-17).
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const audit = (args) => {
  try {
    return JSON.parse(execSync(`npm audit --json ${args}`, { encoding: 'utf8' }));
  } catch (e) {
    return JSON.parse(e.stdout); // npm audit exits non-zero when it finds anything
  }
};
const severe = (report) =>
  Object.values(report.vulnerabilities ?? {})
    .flatMap((v) => v.via.filter((x) => typeof x === 'object'))
    .filter((a) => a.severity === 'high' || a.severity === 'critical');

const exceptions = JSON.parse(readFileSync(new URL('../audit-exceptions.json', import.meta.url)));
const today = new Date().toISOString().slice(0, 10);
const allowed = new Set(exceptions.filter((x) => x.expires >= today).map((x) => x.advisory));
const blocking = new Map();
for (const a of severe(audit('--omit=dev'))) blocking.set(a.url, { ...a, why: 'production' });
for (const a of severe(audit(''))) {
  if (!allowed.has(a.url)) blocking.set(a.url, { ...a, why: 'no current exception' });
}
for (const a of blocking.values()) {
  console.error(`AUDIT_BLOCKED ${a.severity} ${a.name}: ${a.title} ${a.url} (${a.why})`);
}
if (blocking.size > 0) process.exit(1);
console.log(`Audit clean for high/critical; ${String(allowed.size)} dated dev-only exception(s).`);
