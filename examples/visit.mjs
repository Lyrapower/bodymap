// Run with Node 22.12+ from any directory. Only bundled fictional records are used.
import assert from 'node:assert/strict';
import records from '../core/fixtures/sample_records.json' with { type: 'json' };
import { doctorView, selfView } from '../core/export/export.mjs';

const locale = process.argv[2] ?? 'en';
if (!['zh', 'en'].includes(locale)) throw new Error('Choose en or zh');
const before = JSON.stringify(records);
const personal = selfView(records, { locale });
const visit = doctorView(records, { locale });
assert.equal(personal.summary.episodes, 4);
assert.equal(visit.window.since_visit, true);
assert.equal(visit.summary.episodes, 3);
assert.deepEqual(personal.gaps.map(gap => gap.days), [8, 14]);
assert.equal(doctorView([], { locale }).summary.episodes, 0);
const noVisits = doctorView(records.filter(r => r.kind !== 'visit'), { locale });
assert.equal(noVisits.window.since_visit, false);
assert.equal(noVisits.summary.episodes, personal.summary.episodes);
assert.equal(JSON.stringify(records), before);

console.log(locale === 'zh' ? '虚构示例 · 全部记录' : 'Fictional example · All episodes', personal.summary.episodes);
console.log(visit.window.label, visit.summary.episodes);
console.log(locale === 'zh' ? '记录间隔（天）' : 'Days between entries (>7)', personal.gaps.map(gap => gap.days).join(', '));
console.log(visit.sections.map(section => section.heading).join(' · '));
