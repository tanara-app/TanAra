/*
  «آزمایش خون» in TanAra's MCP server (MCP.md, LABS.md): the member's lab sheets, the newest value of every test with
  the range the app judges it by, a test's values over time, the conditions the numbers point to, and adding a sheet
  the assistant read (from a PDF or a photo the member gave it) or deleting one.

  Lab results are medical data: an assistant reads them only when the member asks about them (the instructions say
  so). Everything is judged with the app's own rules (js/domain/labs.js): guideline ranges for sugar, lipids, uric
  acid, vitamin D and eGFR, else the lab's own, else a usual one; values kept in the unit Iranian labs use most.
  A sheet the assistant adds goes through the same checks as one typed in the app: an impossible number is not
  saved, and numbers that do not add up (cholesterol = LDL + HDL + TG/5, the blood counts) are pointed out.

  The original PDF (2026-12-23) does not go through a tool's arguments: an assistant would have to write the whole
  file out as text. save_lab_sheet and attach_lab_pdf give a link that takes one PUT of the file, straight into the
  member's own folder; attach_lab_pdf then checks that a PDF arrived and ties it to the sheet, so the app never shows
  a download button for a file that is not there. An assistant that cannot reach the link tells the member to add
  the file in the app («برگه‌ها»).
*/
import { TESTS, KEYS, GROUPS, TEXT_FA, normRow, checkSums, toSaved, sheetsOf, series, latest, suggestions, rangeOf } from '../../../js/domain/labs.js';
import { CONDITIONS } from '../../../js/domain/targets.js';
import { faFull } from '../../../js/lib/dates.js';
import { uid, nowIso, fail, dayArg, READ, WRITE, SET, DELETE, ID, DAY } from './common.js';

const GROUP = Object.fromEntries(GROUPS);
const idOf = key => key.replace(/^lab:/, '');
const valueText = x => (x.v != null ? `${x.q || ''}${x.v}` : TEXT_FA[x.t] || x.t || '');
const rangeText = (row, sex) => {
  const g = rangeOf(row.k, sex, row.lo != null || row.hi != null ? [row.lo, row.hi] : null);
  return g ? { low: g.r[0] ?? null, high: g.r[1] ?? null, from: { rule: 'guideline', lab: 'the lab\'s own', def: 'usual' }[g.from] } : null;
};
// Where a sheet's PDF goes (as the app names it), and how to send it there.
const pdfPath = n => `${n.user_id}/${idOf(n.key)}.pdf`;
const HOW = 'Send the original PDF, byte for byte, with one PUT to upload_link (e.g. curl -X PUT -H "Content-Type: application/pdf" --data-binary @sheet.pdf "<upload_link>"; at most 10 MB, valid 2 hours, private: do not show it), then call attach_lab_pdf with this sheet_id to keep it with the sheet. If you cannot send files over the network, do not paste the file as text: tell the member the numbers are saved and that they can add the PDF themselves in the app: «آزمایش خون», the folder icon, the upload icon beside this sheet.';
const uploadFor = async (ctx, n) => ({ upload_link: await ctx.db.uploadUrl('labs', pdfPath(n)), how: HOW });

const STATUS = { low: 'low', high: 'high', ok: 'in range' };

// A saved row as the tools show it.
const rowOut = (row, sex) => ({
  test: TESTS[row.k]?.fa || row.n, key: row.k === 'other' ? null : row.k, name_on_sheet: row.n,
  value: valueText(row), unit: row.u || '', range: rangeText(row, sex),
  ...(row.p != null || row.pt != null ? { previous: valueText({ v: row.p, q: row.pq, t: row.pt }) } : {}),
});

export const HEALTH = [
  {
    name: 'get_labs',
    title: 'Blood test results',
    description: 'The member\'s «آزمایش خون». Medical data: read it only when the member asks about their tests. Without arguments: their lab sheets (id, day, lab), the newest value of every test with its status (low, high, in range), the range it is judged by and the value before, and the conditions of the app\'s list the numbers point to that their profile does not have (a hint to raise with their doctor, never a diagnosis). With `test` (a key like hba1c, ldl, tsh, or a test name): its values over time. With `sheet_id`: every row of that sheet, and with `pdf_link` a 10-minute link to download its original PDF if one was kept (only when the member wants the file: anyone with the link can open it for those 10 minutes).',
    inputSchema: {
      type: 'object',
      properties: {
        test: { type: 'string', maxLength: 60, description: `A test key (${KEYS.join(', ')}) or the test's name.` },
        sheet_id: { type: 'string', maxLength: 80 },
        pdf_link: { type: 'boolean', description: 'With sheet_id: also a 10-minute link to the original PDF.' },
      },
      additionalProperties: false,
    },
    annotations: READ,
    async run(r, a, ctx) {
      const [p, notes] = await Promise.all([r.profile(), r.notesOf('lab')]);
      const sex = p?.sex;
      const sheets = sheetsOf(notes);
      if (a.sheet_id) {
        const s = sheets.find(x => idOf(x.key) === a.sheet_id);
        if (!s) fail(`No lab sheet with id ${a.sheet_id}; call get_labs without arguments for the list.`);
        let pdf = null;
        if (a.pdf_link && s.file && !String(s.file).startsWith('data:') && ctx.db.fileUrl) pdf = await ctx.db.fileUrl('labs', s.file, 600, `آزمایش-${s.day}.pdf`).catch(() => null);
        return {
          id: idOf(s.key), day: s.day, day_fa: faFull(s.day), lab: s.lab || null, ...(s.prevDay ? { previous_day: s.prevDay } : {}),
          rows: (s.rows || []).map(x => rowOut(x, sex)), ...(pdf ? { pdf_link_10_minutes: pdf } : s.file ? { pdf: a.pdf_link ? 'kept in the app' : 'kept; ask with pdf_link for a 10-minute link' } : {}),
        };
      }
      const list = latest(sheets, sex);
      if (a.test) {
        const q = String(a.test).trim().toLowerCase();
        const hit = list.find(l => l.id === q || l.k === q) || list.find(l => String(l.name).toLowerCase() === q) || list.find(l => String(l.name).toLowerCase().includes(q));
        if (!hit) fail(`No results for «${a.test}». Tests on record: ${list.map(l => l.id === l.k ? l.k : l.name).join(', ') || 'none'}.`);
        return {
          test: hit.name, key: hit.k === 'other' ? null : hit.k, unit: hit.u, range: rangeText(hit.last.row, sex),
          values: series(sheets, hit.id).map(x => ({ day: x.day, value: valueText(x), ...(x.prev ? { from_previous_column: true } : {}) })),
        };
      }
      const said = p?.labNo || {};
      return {
        sheets: sheets.map(s => ({ id: idOf(s.key), day: s.day, day_fa: faFull(s.day), lab: s.lab || null, tests: (s.rows || []).length, ...(s.file ? { has_pdf: true } : {}) })),
        latest: list.map(l => ({
          test: l.name, key: l.k === 'other' ? null : l.k, group: GROUP[l.g] || l.g, value: valueText(l.last), unit: l.u, day: l.last.day,
          status: STATUS[l.status] || null, range: rangeText(l.last.row, sex),
          ...(l.before ? { before: valueText(l.before), before_day: l.before.day } : {}),
        })),
        ...(() => {
          const s = suggestions(list, p).filter(x => said[x.cond] !== sheets[0]?.key);
          return s.length ? { conditions_the_numbers_point_to: s.map(x => ({ key: x.cond, label: CONDITIONS[x.cond], because_of: x.keys.map(k => TESTS[k]?.fa || k) })) } : {};
        })(),
      };
    },
  },
  {
    name: 'save_lab_sheet',
    title: 'Add a blood test sheet',
    description: `Adds a lab sheet to «آزمایش خون» from results the member gave you (a PDF, a photo or typed). Give the day the blood was taken and every test as printed: \`value\` and \`unit\` as on the sheet, the lab's \`range\` and the previous result if the sheet prints one. Use a \`key\` from the app's catalog for known tests (${KEYS.map(k => `${k} ${TESTS[k].fa}`).join(', ')}); anything else goes with key "other" and its name. The app converts units, checks every number and saves what is possible: an impossible number comes back in \`not_saved\`, and numbers that do not add up come back in \`check_these\` for you to look at again with the member (fix them by deleting the sheet and adding it again). If the member gave you the sheet as a PDF, set \`has_pdf\`: the answer then has a link to send the original file to, so the app keeps it too. Read the sheet carefully: a wrong number here is a wrong number in their record.`,
    inputSchema: {
      type: 'object',
      properties: {
        day: { ...DAY, description: 'The day the blood was taken (on the sheet), YYYY-MM-DD or Jalali.' },
        lab: { type: 'string', maxLength: 80, description: 'The lab\'s name.' },
        previous_day: { type: 'string', maxLength: 20, description: 'The day of the previous results the sheet prints beside these, if any.' },
        has_pdf: { type: 'boolean', description: 'True when you have the sheet as a PDF file: also returns a link to send the file to.' },
        rows: {
          type: 'array', minItems: 1, maxItems: 100,
          items: {
            type: 'object',
            properties: {
              key: { type: 'string', enum: [...KEYS, 'other'] },
              name: { type: 'string', minLength: 1, maxLength: 80, description: 'The test\'s name as printed.' },
              value: { type: 'string', minLength: 1, maxLength: 40, description: 'As printed, e.g. "112", "<0.5", "Negative", "++".' },
              unit: { type: 'string', maxLength: 30 },
              range: { type: 'string', maxLength: 60, description: 'The lab\'s reference range as printed.' },
              previous: { type: 'string', maxLength: 40, description: 'The previous result as printed, if the sheet has one.' },
            },
            required: ['key', 'name', 'value'], additionalProperties: false,
          },
        },
      },
      required: ['day', 'rows'], additionalProperties: false,
    },
    annotations: WRITE,
    async run(r, a, ctx) {
      const day = await dayArg(r, a.day);
      const prevDay = a.previous_day ? await dayArg(r, a.previous_day) : '';
      if (prevDay && prevDay >= day) fail('previous_day must be before day.');
      const read = a.rows.map(x => ({ ...normRow({ key: x.key, name: x.name, value: x.value, unit: x.unit, range: x.range, prev: x.previous }), from: x }));
      const bad = read.filter(x => x.bad || (x.v == null && x.t == null));
      const good = read.filter(x => !bad.includes(x));
      if (!good.length) fail('None of the results could be saved: every value is impossible for its test or unit. Check the values and units.');
      // the same test twice: the first stays
      const seen = new Set(), twice = [];
      const rows = good.filter(x => { if (x.k === 'other') return true; if (seen.has(x.k)) { twice.push(x); return false; } seen.add(x.k); return true; });
      checkSums(rows);
      const data = toSaved({ day, prevDay, lab: String(a.lab || '').trim(), person: {} }, rows);
      const id = uid();
      const [row] = await ctx.db.upsert('ai_notes', [{ key: `lab:${id}`, kind: 'lab', text: '', data, created_at: nowIso(ctx) }], 'user_id,key');
      const sex = (await r.profile())?.sex;
      // the numbers are saved by now: a storage hiccup must not look like a failed save
      const pdf = a.has_pdf ? await uploadFor(ctx, row).catch(() => ({ failed: 'No upload link right now; call attach_lab_pdf with this sheet_id.' })) : null;
      return {
        saved: { id, day, tests: data.rows.length },
        rows: data.rows.map(x => rowOut(x, sex)),
        ...(bad.length ? { not_saved: bad.map(x => ({ name: x.from.name, value: x.from.value, unit: x.from.unit || '', why: 'impossible for this test in this unit' })) } : {}),
        ...(twice.length ? { left_out_twice: twice.map(x => x.from.name) } : {}),
        ...(rows.some(x => x.why) ? { check_these: rows.filter(x => x.why).map(x => ({ name: x.from.name, value: x.from.value, why: 'does not add up with the other numbers' })) } : {}),
        ...(pdf ? { pdf } : {}),
      };
    },
  },
  {
    name: 'attach_lab_pdf',
    title: 'Keep a blood test\'s PDF',
    description: 'Keeps the original PDF with a lab sheet that has none, so the member can download it in the app. Two steps: the first call returns an upload_link and how to send the file to it; after sending, call it again with the same sheet_id: it checks that a PDF arrived and answers attached: true. Only say the file is kept after that.',
    inputSchema: { type: 'object', properties: { sheet_id: ID }, required: ['sheet_id'], additionalProperties: false },
    annotations: SET,
    async run(r, a, ctx) {
      const n = (await r.notesOf('lab')).find(x => idOf(x.key) === a.sheet_id);
      if (!n) fail(`No lab sheet with id ${a.sheet_id}; call get_labs without arguments for the list.`);
      if (n.data?.file) return { attached: true, already: true, sheet_id: a.sheet_id, day: n.data.day };
      const path = pdfPath(n);
      const start = await ctx.db.fileStart('labs', path);
      if (start === null) return { attached: false, sheet_id: a.sheet_id, ...(await uploadFor(ctx, n)) };
      // the header may come after a few stray bytes, as PDF readers accept
      if (!start.includes('%PDF-')) {
        await ctx.db.removeFile('labs', path);
        return { attached: false, sheet_id: a.sheet_id, problem: 'What was sent is not a PDF, so it was removed. Send the original file itself, not its text or base64.', ...(await uploadFor(ctx, n)) };
      }
      const hit = await ctx.db.update('ai_notes', { key: n.key }, { data: { ...n.data, file: path } });
      if (!hit.length) fail('The sheet was deleted meanwhile.');
      return { attached: true, sheet_id: a.sheet_id, day: n.data.day };
    },
  },
  {
    name: 'delete_lab_sheet',
    title: 'Delete a blood test sheet',
    description: 'Deletes one lab sheet (its id from get_labs) and the PDF kept with it. Ask the member first.',
    inputSchema: { type: 'object', properties: { id: ID }, required: ['id'], additionalProperties: false },
    annotations: DELETE,
    async run(r, a, ctx) {
      const n = (await r.notesOf('lab')).find(x => idOf(x.key) === a.id);
      if (!n) fail(`No lab sheet with id ${a.id}.`);
      await ctx.db.remove('ai_notes', { key: n.key });
      const file = n.data?.file;
      // also one that was sent but never attached
      for (const f of new Set([file, pdfPath(n)])) if (f && !String(f).startsWith('data:')) await ctx.db.removeFile('labs', f).catch(() => {});
      return { deleted: { id: a.id, day: n.data?.day || null, tests: (n.data?.rows || []).length } };
    },
  },
];
