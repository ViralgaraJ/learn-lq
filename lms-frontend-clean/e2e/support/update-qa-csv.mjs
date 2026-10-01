#!/usr/bin/env node
/**
 * Copies Playwright results into the manual QA spreadsheet.
 *
 *   node e2e/support/update-qa-csv.mjs [e2e-results.json] [../qa-report/full_e2e_manual_test_cases.csv]
 *
 * A test whose title starts with a spreadsheet ID ("AUTH-014 ...") sets that row's
 * Status (Pass / Fail / Not Executed), Actual Result and an "[auto] ..." note in
 * Comments. Rows without a matching test are left as they are. A skipped test's reason
 * becomes the note, so cases that can only be run by hand say why. A passing test's
 * 'note' annotations are added to Actual Result.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';

const [resultsPath = 'e2e-results.json', csvPath = '../qa-report/full_e2e_manual_test_cases.csv'] = process.argv.slice(2);
const ID = /^([A-Z0-9]+-\d{3})\b/;
const today = new Date().toISOString().slice(0, 10);

// ─── Results ─────────────────────────────────────────────────────────────────
const results = JSON.parse(readFileSync(resultsPath, 'utf8'));
/** id → { status, actual, note } */
const outcome = new Map();

function firstLine(s) {
  // eslint-disable-next-line no-control-regex
  return String(s ?? '').replace(/\u001b\[[0-9;]*m/g, '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 3).join(' ').slice(0, 400);
}

function record(spec, file) {
  const m = spec.title.match(ID);
  if (!m) return;
  const id = m[1];
  for (const t of spec.tests) {
    const skip = t.annotations?.find((a) => a.type === 'skip');
    let next;
    if (t.status === 'skipped') {
      next = { status: 'Not Executed', actual: '', note: `[auto] Not run: ${skip?.description ?? 'skipped'} (${file})` };
    } else if (t.status === 'unexpected') {
      const err = t.results.map((r) => r.error?.message).find(Boolean);
      next = { status: 'Fail', actual: `Automated run ${today}: ${firstLine(err)}`, note: `[auto] ${file}; screenshot/trace in e2e-results/` };
    } else {
      const flaky = t.status === 'flaky' ? ' (passed on retry)' : '';
      // test.info().annotations.push({ type: 'note', description }): worth knowing, but not a failure.
      const notes = (t.annotations ?? []).filter((a) => a.type === 'note').map((a) => ` Note: ${a.description}`).join('');
      next = { status: 'Pass', actual: `As expected. Automated run ${today}${flaky}.${notes}`, note: `[auto] ${file}` };
    }
    // Same case in several projects: any failure wins, then any pass.
    const prev = outcome.get(id);
    const rank = { Fail: 3, Pass: 2, 'Not Executed': 1 };
    if (!prev || rank[next.status] > rank[prev.status]) outcome.set(id, next);
  }
}

function walk(suite, file) {
  const f = suite.file ? suite.file.replace(/\\/g, '/') : file;
  for (const spec of suite.specs ?? []) record(spec, `e2e/${f}`);
  for (const child of suite.suites ?? []) walk(child, f);
}
for (const s of results.suites ?? []) walk(s, s.file);

// ─── CSV (all fields quoted, CRLF rows, \n inside cells, UTF-8 BOM) ──────────
function parse(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}
const quote = (v) => `"${String(v).replace(/"/g, '""')}"`;

const raw = readFileSync(csvPath, 'utf8').replace(/^﻿/, '');
const rows = parse(raw);
const head = rows[0];
const col = (name) => {
  const i = head.indexOf(name);
  if (i < 0) throw new Error(`column "${name}" not found`);
  return i;
};
const [cId, cStatus, cActual, cComments] = ['Test Case ID', 'Status', 'Actual Result', 'Comments'].map(col);

const counts = { Pass: 0, Fail: 0, 'Not Executed': 0 };
for (const row of rows.slice(1)) {
  const o = outcome.get(row[cId]);
  if (!o) continue;
  row[cStatus] = o.status;
  row[cActual] = o.actual;
  const kept = row[cComments].split(' | ').filter((p) => p && !p.startsWith('[auto]'));
  row[cComments] = [...kept, o.note].join(' | ');
  counts[o.status]++;
}

writeFileSync(csvPath, '﻿' + rows.map((r) => r.map(quote).join(',')).join('\r\n') + '\r\n', 'utf8');
const total = rows.length - 1;
const updated = counts.Pass + counts.Fail + counts['Not Executed'];
console.log(`${relative(process.cwd(), csvPath)}: ${updated} of ${total} cases updated — ${counts.Pass} pass, ${counts.Fail} fail, ${counts['Not Executed']} not executed`);
