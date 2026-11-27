/*
 * Copyright (c) 2026 UWRAM Edu Solutions Private Limited (UWR India). All rights reserved.
 * Proprietary and confidential. This software may not be copied, modified, distributed
 * or used without written permission from UWRAM Edu Solutions Private Limited.
 */
/* Assessment pack reader: turns a scoring workbook (.xlsx) into the questions, scoring rules and report settings of an assessment.
 *
 * The workbook follows one template, whatever the test:
 *   Items            one row per question (section, area, thinking level, question text, options, best option, topic if missed)
 *   Options          one row per option with its points, rating and what it shows
 *   Dimensions_Bands the areas and groups, and the band cut-offs and thresholds
 *   Rules            written rules: pattern flags and data checks (their names, and numbers such as "3 unanswered")
 *   Guidance         what to say and do for each area and band (optional)
 *   Profile_Items    the experience grid rows and the open goal question (optional)
 *   Check_Test*      sample answer sets with the expected results, used for the acceptance test (optional)
 *   Assessment       settings: Title, Description, Duration (minutes), Shuffle options, Result visibility, Join code, Instructions (optional)
 * Anything optional that is missing simply switches that part of the report off.
 */
(function () {
  'use strict';
  const S = (v) => (v === null || v === undefined ? '' : String(v).trim());
  const N = (v) => { const n = parseInt(v, 10); return isNaN(n) ? null : n; };
  const low = (v) => S(v).toLowerCase();

  function rows(XLSX, wb, re) {
    const name = wb.SheetNames.filter((n) => re.test(n))[0];
    if (!name) return null;
    return XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false });
  }
  const headerIndex = (r, must) => r.findIndex((row) => must.every((m) => row.some((c) => low(c).indexOf(m) === 0 || low(c) === m)));
  const colMap = (hdr) => { const m = {}; hdr.forEach((c, i) => { const k = low(c); if (k && m[k] === undefined) m[k] = i; }); return m; };
  const pick = (m, ...names) => { for (const n of names) if (m[n] !== undefined) return m[n]; for (const n of names) { const k = Object.keys(m).filter((x) => x.indexOf(n) === 0)[0]; if (k) return m[k]; } return -1; };
  const range = (txt) => { const nums = String(txt || '').match(/\d+/g) || []; if (/\bto\b|-|–/.test(txt) && nums.length === 2) { const out = []; for (let i = +nums[0]; i <= +nums[1]; i++) out.push(i); return out; } return nums.map(Number); };

  function fromWorkbook(XLSX, wb, fileName) {
    const warnings = [], fail = (m) => { throw new Error(m); };
    const itemsR = rows(XLSX, wb, /^items$/i), optsR = rows(XLSX, wb, /^options$/i), dimR = rows(XLSX, wb, /dimension|bands/i);
    if (!itemsR) fail('This workbook has no "Items" sheet. Use the assessment template.');
    if (!optsR) fail('This workbook has no "Options" sheet. Use the assessment template.');
    if (!dimR) fail('This workbook has no "Dimensions_Bands" sheet. Use the assessment template.');

    // ---- readme: name and version
    const readme = rows(XLSX, wb, /readme/i) || [];
    const first = S((readme[0] || [])[0]);
    const name = (first.split(':')[0] || (fileName || 'Assessment').replace(/\.[^.]+$/, '')).trim();
    let version = '';
    readme.forEach((r) => { const m = /version\s*([\d.]+)/i.exec(r.map(S).join(' ')); if (m && !version) version = m[1]; });

    // ---- areas, groups and thresholds
    const dh = headerIndex(dimR, ['dim', 'dimension', 'group']);
    if (dh < 0) fail('The Dimensions_Bands sheet needs the columns Dim, Dimension, Group, Items.');
    const dm = colMap(dimR[dh]), areas = [];
    for (let i = dh + 1; i < dimR.length; i++) {
      const r = dimR[i];
      if (!S(r[dm['dim']]) || !S(r[dm['dimension']])) break;
      areas.push({ code: S(r[dm['dim']]), name: S(r[dm['dimension']]), group: S(r[dm['group']]), items: range(S(r[pick(dm, 'items')])) });
    }
    if (!areas.length) fail('No areas found on the Dimensions_Bands sheet.');
    const th = { emerging: 40, strong: 70, gap: 11, samePosition: 14, fastMinutes: 15, pvc: 7, nearIdentical: 17, unansweredMax: 3, evenProfile: 1, topicMax: 3, revisitAt: 2 };
    dimR.forEach((r) => {
      const label = low(r[0]), val = [r[1], r[2], r[3], r[4]].map(N).filter((x) => x !== null)[0];
      if (val === undefined) return;
      if (/emerging is below/.test(label)) th.emerging = val; else if (/strong is above/.test(label)) th.strong = val;
      else if (/thinking gap/.test(label)) th.gap = val; else if (/same.position/.test(label)) th.samePosition = val;
      else if (/fast.finish/.test(label)) th.fastMinutes = val; else if (/prompting vs|differ/.test(label)) th.pvc = val;
    });
    const groups = [];
    areas.forEach((a) => {
      let g = groups.filter((x) => x.name === a.group)[0];
      if (!g) { g = { code: 'G' + (groups.length + 1), name: a.group, areas: [] }; groups.push(g); }
      g.areas.push(a.code);
    });

    // ---- rules sheet: flag names and the numbers inside the written data rules
    const rulesR = rows(XLSX, wb, /^rules$/i) || [], flags = {}, pvc = {};
    rulesR.forEach((r) => {
      const id = S(r[0]), rule = S(r[2]), detail = S(r[3]);
      if (/^P\d+$/i.test(id)) flags[id.toUpperCase()] = { name: rule, means: detail, do: '' };
      if (id === 'P8') { const codes = detail.match(/\(([A-Za-z]+\d+)\)/g) || []; if (codes.length >= 2) { pvc.a = codes[0].replace(/[()]/g, ''); pvc.b = codes[1].replace(/[()]/g, ''); } }
      if (id === 'D4') { const m = /(\d+)\s*or more/i.exec(detail); if (m) th.nearIdentical = +m[1]; }
      if (id === 'D1') { const m = /more than\s*(\d+)/i.exec(detail); if (m) th.unansweredMax = +m[1]; }
      if (id === 'C6') { const m = /(\d+)\s*mark or less|(\d+)\s*marks? or less/i.exec(detail); if (m) th.evenProfile = +(m[1] || m[2]); }
      if (id === 'C8') { const m = /scoring\s*(\d+)\s*or less/i.exec(detail); if (m) th.revisitAt = +m[1]; }
    });

    // ---- options
    const oh = headerIndex(optsR, ['item', 'option']), om = colMap(optsR[oh]), opts = {};
    for (let i = oh + 1; i < optsR.length; i++) {
      const r = optsR[i], no = N(r[om['item']]);
      if (no === null) continue;
      (opts[no] = opts[no] || {})[S(r[om['option']]).toUpperCase()] = { text: S(r[pick(om, 'option text')]), points: N(r[om['points']]), rating: S(r[om['rating']]), shows: S(r[pick(om, 'what it shows')]) };
    }

    // ---- items
    const ih = headerIndex(itemsR, ['item', 'stem']), im = colMap(itemsR[ih]);
    const cI = { no: im['item'], dim: im['dim'], dimName: pick(im, 'dimension name'), area: im['area'], section: im['section'], lvl: pick(im, 'thinking level'), bloom: pick(im, 'bloom'),
      type: pick(im, 'item type'), stem: pick(im, 'stem'), best: pick(im, 'best option'), shuf: pick(im, 'shuffle'), time: pick(im, 'time guide'), missed: pick(im, 'topic if missed'), skill: pick(im, 'skill tested') };
    const optCols = ['option a', 'option b', 'option c', 'option d', 'option e', 'option f'].map((k) => im[k]);
    const nameByDim = {};
    areas.forEach((a) => { nameByDim[a.code] = a.name; });
    const questions = [], modelItems = {}, sections = [], profile = [];
    let shufYes = 0, shufAll = 0, totalSeconds = 0, profileRows = [];
    const prof = rows(XLSX, wb, /profile/i) || [];
    prof.forEach((r) => { if (N(r[0]) !== null && S(r[1])) profileRows.push({ label: S(r[1]), area: S(r[2]) }); });

    for (let i = ih + 1; i < itemsR.length; i++) {
      const r = itemsR[i], no = N(r[cI.no]);
      if (no === null) { if (/time guide total/i.test(S(r[0]))) totalSeconds = N(r[cI.time]) || 0; continue; }
      const dim = S(r[cI.dim]), type = low(r[cI.type]), secName = S(r[cI.section]) || 'Questions', areaTxt = S(r[cI.area]);
      let sec = sections.filter((x) => x.name === secName)[0];
      if (!sec) { sec = { name: secName, topics: [] }; sections.push(sec); }
      const bump = (t) => { const e = sec.topics.filter((x) => x[0] === t)[0]; if (e) e[1]++; else sec.topics.push([t, 1]); };
      if (S(r[cI.shuf]) && cI.shuf >= 0) { shufAll++; if (/^y/i.test(S(r[cI.shuf]))) shufYes++; }
      const base = { no: no, id: 'Q' + no, tags: ['set:' + name], difficulty: 'medium', text: S(r[cI.stem]) };
      if (nameByDim[dim] && opts[no]) {   // a scored question: options carry points
        const o = opts[no], keys = Object.keys(o).sort(), best = S(r[cI.best]).toUpperCase(), pts = {};
        keys.forEach((k) => { pts[k] = o[k].points; });
        const max = Math.max.apply(null, keys.map((k) => pts[k]));
        if (keys.some((k) => pts[k] === null)) fail('Question ' + no + ': every option needs points.');
        if (pts[best] !== max) fail('Question ' + no + ': the best option (' + best + ') must be the one with the highest points.');
        const optionTexts = optCols.map((c) => (c === undefined ? '' : S(r[c]))).filter(Boolean);
        keys.forEach((k, ix) => { if (optionTexts[ix] && optionTexts[ix] !== o[k].text) warnings.push('Question ' + no + ' option ' + k + ': the text differs between the Items and Options sheets. The Options sheet is used.'); });
        questions.push(Object.assign(base, { type: 'mcq', topic: nameByDim[dim], marks: max, options: keys.map((k) => o[k].text), answer: [best],
          meta: { no: no, dim: dim, lvl: S(r[cI.lvl]), bloom: S(r[cI.bloom]), topic_missed: S(r[cI.missed]), skill: S(r[cI.skill]), w: pts, notes: keys.reduce((m, k) => { m[k] = { r: o[k].rating, s: o[k].shows }; return m; }, {}) } }));
        modelItems[String(no)] = { no: no, dim: dim, lvl: S(r[cI.lvl]), bloom: S(r[cI.bloom]), topic: S(r[cI.missed]), skill: S(r[cI.skill]), section: secName, max: max };
        bump(nameByDim[dim]);
      } else if (/matrix|grid/.test(type)) {
        questions.push(Object.assign(base, { type: 'matrix', topic: areaTxt || 'Experience and interest', marks: 0, options: [], answer: [], meta: { no: no, rows: profileRows, cols: ['Never', 'A little', 'Many times'], extra: 'Want to learn more' } }));
        bump(areaTxt || 'Experience and interest');
      } else if (/open|text/.test(type)) {
        questions.push(Object.assign(base, { type: 'text', topic: areaTxt || 'Goal', marks: 0, options: [], answer: [], meta: { no: no } }));
        bump(areaTxt || 'Goal');
      } else warnings.push('Question ' + no + ' was skipped: its type "' + S(r[cI.type]) + '" is not understood.');
    }
    if (!questions.some((q) => q.meta && q.meta.w)) fail('No scored questions were found. Check the Items and Options sheets.');
    // every area item must exist
    areas.forEach((a) => a.items.forEach((n) => { if (!modelItems[String(n)]) fail('Area ' + a.code + ' lists question ' + n + ', which is not a scored question.'); }));

    // ---- guidance, themes, tests
    const guid = {};
    (rows(XLSX, wb, /guidance/i) || []).forEach((r, i) => { if (i === 0 || !S(r[0])) return; (guid[S(r[0])] = guid[S(r[0])] || {})[S(r[2])] = { means: S(r[3]), say: S(r[4]), next: S(r[5]), check: S(r[6]) }; });
    const listAfter = (txt, key) => { const i = txt.toLowerCase().indexOf(key); if (i < 0) return null; const m = /\(([^)]*)\)/.exec(txt.slice(i)); return m ? m[1].split(',').map((x) => x.trim()).filter(Boolean) : null; };
    const goalRow = prof.filter((r) => /^q\d+/i.test(S(r[0])))[0], goalTxt = goalRow ? goalRow.map(S).join(' ') : '';
    const themes = listAfter(goalTxt, 'theme') || ['Health', 'Education', 'Environment', 'Safety', 'Inclusion', 'Jobs and money', 'Access to technology', 'Other'];
    const depths = listAfter(goalTxt, 'depth marker') || ['Not yet specific', 'Clear', 'Thoughtful'];

    const tests = [];
    wb.SheetNames.filter((n) => /^check/i.test(n)).forEach((sn) => { const t = parseTest(XLSX, wb, sn); if (t) tests.push(t); });

    const model = { kind: 'readiness', version: version || '1', title: 'My ' + name.replace(/\s*assessment$/i, '').trim() + ' Report', subtitle: '', areas: areas, groups: groups, items: modelItems, profile: profileRows,
      thresholds: th, guidance: guid, flags: flags, themes: themes, depths: depths,
      snapshot: 'This is a snapshot of today. It shows what you can learn next. It is not a pass or fail.', bandNote: 'Emerging = just starting, Developing = growing, Strong = clearly visible.' };
    if (pvc.a) model.pvc = pvc;
    const minutes = totalSeconds ? Math.round(totalSeconds / 60) : 30;
    const out = { pack: { name: name, version: version || '1', questions: questions, model: model, tests: tests,
      assessment: { title: name, duration_min: minutes, shuffle_questions: false, shuffle_options: shufAll ? shufYes * 2 >= shufAll : true, negative_marking: 0, pass_mark: 0, proctoring: 'off', open_enrollment: true, join_code: '',
        result_visibility: 'manual', description: name, instructions: '', sections: sections } }, warnings: warnings };
    applySettings(XLSX, wb, out);
    return out;
  }

  /** The optional Assessment sheet: settings typed into the workbook, so nothing has to be typed in after loading. */
  function applySettings(XLSX, wb, out) {
    const r = rows(XLSX, wb, /^assessment$/i);
    if (!r) return;
    const kv = {};
    r.forEach((row) => { const k = low(row[0]); if (k && row[1] !== null && row[1] !== undefined && S(row[1]) !== '') kv[k] = row[1]; });
    const get = (...names) => { for (const n of names) { const k = Object.keys(kv).filter((x) => x.indexOf(n) === 0)[0]; if (k) return kv[k]; } return undefined; };
    const a = out.pack.assessment, title = get('title'), desc = get('description'), dur = N(get('duration')), shuf = get('shuffle'), vis = low(get('result visibility', 'report visibility', 'visibility')), code = get('join code'), ins = get('instructions');
    if (title) { a.title = S(title); out.pack.name = S(title); }
    if (desc) a.description = S(desc);
    if (dur && dur > 0) a.duration_min = dur;
    if (shuf !== undefined) a.shuffle_options = /^(y|true|1)/i.test(S(shuf));
    if (vis) a.result_visibility = /instant|full/.test(vis) ? 'instant' : /summary|score and level/.test(vis) ? 'summary' : 'manual';
    if (code) a.join_code = S(code).toUpperCase();
    if (ins) a.instructions = String(ins).replace(/\r\n?/g, '\n').trim();
    if (!ins) out.warnings.push('The Assessment sheet has no instructions: type them in after loading.');
  }

  /** One Check_Test sheet: the answers entered, and the result every row is expected to show. */
  function parseTest(XLSX, wb, sheetName) {
    const R = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, raw: true, defval: null, blankrows: true });
    const find = (pred) => R.findIndex((r) => pred(r.map(low)));
    const hi = find((r) => r[0] === 'item' && r.indexOf('option chosen') >= 0);
    if (hi < 0) return null;
    const hr = R[hi].map(low), cOpt = hr.indexOf('option chosen'), cMin = R[hi].map(low).indexOf('time taken (minutes)');
    const answers = {};
    let i = hi + 1;
    for (; i < R.length && N(R[i][0]) !== null; i++) answers[N(R[i][0])] = S(R[i][cOpt]).toUpperCase();
    const minutes = cMin >= 0 ? N(R[hi][cMin + 1]) : null;
    const ah = find((r) => r[0] === 'area' && r.some((c) => c.indexOf('q19') === 0 || c.indexOf('experience') >= 0)), expected = {}, q19 = [];
    if (ah >= 0) {
      const ar = R[ah].map(low), cS = ar.indexOf('score'), cB = ar.indexOf('band'), cE = ar.findIndex((c) => c.indexOf('experience') >= 0), cW = ar.findIndex((c) => c.indexOf('want') >= 0);
      for (let j = ah + 1; j < R.length && S(R[j][0]); j++) { q19.push({ exp: N(R[j][cE]), want: !!N(R[j][cW]) }); expected['area.' + S(R[j][0])] = { score: N(R[j][cS]), band: S(R[j][cB]) }; }
    }
    const rh = find((r) => r[0] === 'result' && r.indexOf('expected') >= 0);
    if (rh >= 0) {
      const rr = R[rh].map(low), cC = rr.indexOf('calculated'), cBd = rr.findIndex((c) => c.indexOf('band') >= 0), cEx = rr.indexOf('expected');
      for (let j = rh + 1; j < R.length; j++) { const lab = S(R[j][0]); if (!lab || /^rows that do not/i.test(lab)) break; expected[lab] = { calc: S(R[j][cC]), band: S(R[j][cBd]), expected: S(R[j][cEx]) }; }
    }
    return { name: S(R[0][0]), answers: answers, q19: q19, minutes: minutes, expected: expected };
  }

  window.PackReader = { fromWorkbook: fromWorkbook };
})();
