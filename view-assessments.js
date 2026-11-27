/*
 * Copyright (c) 2026 UWRAM Edu Solutions Private Limited (UWR India). All rights reserved.
 * Proprietary and confidential. This software may not be copied, modified, distributed
 * or used without written permission from UWRAM Edu Solutions Private Limited.
 */
/* Assessments: list + builder */
(function () {
  const { $, $$, esc, api, toast, badge, fmtDate } = App;
  const TYPES = App.QTYPES;
  let E = null, topicList = [], tagList = [], attTimer = null, repTimer = null, bank = [], R = null, repFilter = '', repStatus = '';

  const DEFAULT_REPORT = () => ({
    title: 'AI Skill Readiness Report', subtitle: '', footer: 'Prepared by Unique World Robotics.',
    bands: { strong: 70, developing: 40 },
    levels: [
      { min: 0, label: 'Explorer', message: 'You are at an early stage with AI. The basics are the best place to start.', next: 'Try a beginner AI or coding workshop. Look at how the apps you use every day make decisions with AI. Build a small project with a team.' },
      { min: 40, label: 'Builder', message: 'You know the main ideas of AI and can start building with them.', next: 'Build a small AI project and show it to others. Work on the skills listed under Skills to build next. Try a team competition.' },
      { min: 70, label: 'Innovator', message: 'You have a strong grasp of AI and can apply it to real problems.', next: 'Take on a bigger project, enter a national or international competition, and keep your work in a portfolio.' }
    ]
  });
  const blank = () => ({
    id: null, status: 'draft', title: '', description: '', instructions: '',
    start_time: 0, end_time: 0, duration_min: 60, pass_mark: 50, negative_marking: 0,
    shuffle_questions: true, shuffle_options: true, max_violations: 3, ai_grading: true, human_review_all: false,
    open_enrollment: true, join_code: '', proctoring: 'on', result_visibility: 'manual', report: DEFAULT_REPORT(),
    sections: [{ name: 'Section 1', rules: [newRule()] }]
  });
  function newRule() { return { type: 'mcq', topic: '', tag: '', difficulty: 'any', count: 5 }; }

  /** The address reports go to. Students have an internal id as their email, so show the parent's address. */
  const mailOf = (s) => s.contact || s.email;
  const isReadiness = () => !!(E && E.report_model && E.report_model.kind === 'readiness');
  function fromServer(a) {
    const e = Object.assign(blank(), a);
    e.sections = a.sections.length ? a.sections : [];
    return e;
  }

  function render(arg) { return arg ? editorView(arg) : listView(); }

  // ---------- list ----------
  async function listView() {
    const v = $('#view');
    v.innerHTML = '<p class="muted">Loading assessments...</p>';
    let list;
    try { list = await api('listAssessments'); } catch (e) { v.innerHTML = '<p class="error">' + esc(e.message) + '</p>'; return; }
    v.innerHTML = '<div class="page-head"><div><h1>Assessments</h1><p class="muted">Each assessment has its own sections, question rules and candidates.</p></div>' +
      '<div class="row"><label class="btn" style="cursor:pointer">Import assessment (xlsx)<input type="file" id="pk-file" accept=".xlsx,.json,application/json" hidden></label><a class="btn primary" href="#/assessments/new">New assessment</a></div></div>' +
      (list.length ? '<div class="table-wrap"><table><thead><tr><th>Title</th><th>Status</th><th>Window</th><th>Duration</th><th>Sections</th><th>Participants</th></tr></thead><tbody>' +
        list.map((a) => '<tr class="click" data-id="' + esc(a.id) + '"><td><strong>' + esc(a.title) + '</strong></td><td>' + badge(a.status) + '</td>' +
          '<td>' + (a.start_time ? esc(fmtDate(a.start_time)) + '<div class="muted small">to ' + esc(fmtDate(a.end_time)) + '</div>' : '<span class="muted">Not set</span>') + '</td>' +
          '<td class="mono">' + a.duration_min + ' min</td><td class="mono">' + a.section_count + '</td><td class="mono">' + (a.open_enrollment ? 'Open to all' + (a.assigned_count ? ' + ' + a.assigned_count : '') : a.assigned_count) + '</td></tr>').join('') +
        '</tbody></table></div>'
        : '<div class="panel empty"><p>No assessments yet.</p><a class="btn primary" href="#/assessments/new">Create the first one</a></div>');
    $$('#view tr.click').forEach((tr) => (tr.onclick = () => (location.hash = '#/assessments/' + tr.dataset.id)));
    $('#pk-file').onchange = (e) => importPack(e.target);
  }

  const loadScript = (src) => new Promise((ok, no) => {
    if (document.querySelector('script[data-lib="' + src + '"]')) return ok();
    const el = document.createElement('script'); el.src = src; el.dataset.lib = src; el.onload = ok; el.onerror = () => no(new Error('Could not load ' + src));
    document.head.appendChild(el);
  });

  /** Loads an assessment from its scoring workbook (.xlsx, the assessment template) or from a saved pack (.json). */
  async function importPack(input) {
    const f = input.files && input.files[0];
    if (!f) return;
    let pack, warnings = [];
    try {
      if (/\.json$/i.test(f.name)) pack = JSON.parse(await f.text());
      else {
        await loadScript('xlsx.full.min.js'); await loadScript('pack.js');
        const wb = window.XLSX.read(await f.arrayBuffer());
        const r = window.PackReader.fromWorkbook(window.XLSX, wb, f.name);
        pack = r.pack; warnings = r.warnings;
      }
    } catch (e) { input.value = ''; return toast(e.message || 'That file could not be read.', true); }
    const qn = pack.questions.length, scored = pack.questions.filter((q) => q.meta && q.meta.w).length, m = pack.model || {};
    App.modal.open({
      title: 'Load this assessment?',
      body: '<p><strong>' + esc(pack.name) + '</strong>' + (pack.version ? ' (version ' + esc(pack.version) + ')' : '') + '</p>' +
        '<ul class="small"><li>' + qn + ' questions: ' + scored + ' scored with points for each option' + (qn - scored ? ', ' + (qn - scored) + ' not scored (experience grid or open answer)' : '') + '</li>' +
        '<li>' + (pack.assessment.sections || []).length + ' sections, ' + pack.assessment.duration_min + ' minutes</li>' +
        (m.areas ? '<li>' + m.areas.length + ' areas in ' + (m.groups || []).length + ' groups, bands: Emerging below ' + m.thresholds.emerging + '%, Strong above ' + m.thresholds.strong + '%</li>' : '') +
        '<li>' + Object.keys(m.guidance || {}).length + ' areas with guidance text, ' + Object.keys(m.flags || {}).length + ' pattern flags, ' + (pack.tests || []).length + ' acceptance tests</li></ul>' +
        (warnings.length ? '<div class="section-box small"><strong>Please check</strong><ul style="margin:.3rem 0 0;padding-left:1.1rem">' + warnings.slice(0, 6).map((w) => '<li>' + esc(w) + '</li>').join('') + '</ul></div>' : '') +
        '<p>Questions already in the bank are reused, not copied. A <strong>draft</strong> assessment is created. Nothing is published until you do it.</p>',
      actions: [
        { label: 'Cancel', onClick: () => { input.value = ''; App.modal.close(); } },
        { label: 'Load', kind: 'primary', onClick: (b) => App.busy(b, async () => {
          try {
            const r = await api('importPack', { pack: pack });
            App.modal.close(); toast(r.questions_added + ' questions added, ' + r.questions_reused + ' reused. Draft created: set the dates, add instructions, run the acceptance test, then publish.');
            location.hash = '#/assessments/' + r.assessment_id;
          } catch (e) { App.modal.close(); toast(e.message, true); }
          input.value = '';
        }) }
      ]
    });
  }

  // ---------- editor ----------
  async function editorView(arg) {
    const v = $('#view');
    v.innerHTML = '<p class="muted">Loading...</p>';
    try {
      const qs = await api('listQuestions');
      bank = qs;
      const live = qs.filter((q) => q.status !== 'archived');
      topicList = Array.from(new Set(live.map((q) => q.topic))).sort();
      tagList = Array.from(new Set([].concat.apply([], live.map((q) => q.tags)))).sort();
      E = arg === 'new' ? blank() : fromServer(await api('getAssessment', { id: arg }));
      if (arg === 'new' && App.pendingSet !== undefined) { // arrived from an import: set the sections up now
        const plan = planFromBank(App.pendingSet, true);
        if (plan.length) { E.sections = plan.map((p) => ({ name: p.name, rules: p.rules })); E.title = E.title || App.pendingSet; }
        App.pendingSet = undefined;
        if (plan.length) toast(plan.length + ' section' + (plan.length === 1 ? '' : 's') + ' created from your questions. Check the counts, then set the schedule.');
      }
    } catch (e) { v.innerHTML = '<p class="error">' + esc(e.message) + '</p>'; return; }
    draw();
  }

  const fld = (label, inner, hint) => '<div class="field"><label>' + label + '</label>' + inner + (hint ? '<div class="hint">' + hint + '</div>' : '') + '</div>';
  const chk = (k, label) => '<label class="check" style="margin-bottom:.6rem"><input type="checkbox" data-k="' + k + '"' + (E[k] ? ' checked' : '') + '> ' + label + '</label>';

  function draw() {
    const v = $('#view'), locked = E.status !== 'draft', tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const negOpts = [['0', 'No negative marking'], ['0.25', 'Deduct 1/4 of the marks'], ['0.3333', 'Deduct 1/3 of the marks'], ['0.5', 'Deduct 1/2 of the marks']];
    let actions = '';
    if (E.status === 'draft') actions = '<button class="btn" id="a-save">Save draft</button><button class="btn primary" id="a-publish">Publish</button>';
    if (E.status === 'published') actions = '<button class="btn" data-st="draft">Move back to draft</button><button class="btn" data-st="closed">Close</button>';
    if (E.status === 'closed') actions = '<button class="btn" data-st="published">Reopen</button><button class="btn" data-st="archived">Archive</button>';
    if (E.status === 'archived') actions = '<button class="btn" data-st="closed">Unarchive</button>';
    if (E.status === 'draft' && E.id) actions += '<button class="btn ghost danger" data-st="archived">Archive</button>';
    if (E.status === 'published' || E.status === 'closed') actions = '<button class="btn" id="a-dur">Change duration</button>' + actions;

    v.innerHTML =
      '<div class="page-head"><div><p class="small"><a href="#/assessments">All assessments</a></p><h1>' + esc(E.id ? E.title || 'Assessment' : 'New assessment') + '</h1>' +
      (E.id ? '<p>' + badge(E.status) + ' <span class="muted small">' + esc(E.id) + '</span></p>' : '') + '</div><div class="row">' + actions + '</div></div>' +
      '<p id="as-err" class="error" role="alert" hidden></p>' +
      (locked ? '<div class="panel"><strong>This assessment is ' + esc(E.status) + '.</strong> Settings are locked. Move it back to draft to edit (only possible before anyone has started).</div>' : '') +
      '<div id="as-form"><fieldset ' + (locked ? 'disabled' : '') + '>' +
      '<div class="panel"><h3>Basics</h3>' +
      fld('Title', '<input data-k="title" value="' + esc(E.title) + '" placeholder="e.g. Trainer assessment, August batch">') +
      fld('Description (internal)', '<textarea data-k="description" rows="2">' + esc(E.description) + '</textarea>') +
      fld('Instructions for candidates', '<textarea data-k="instructions" rows="5">' + esc(E.instructions) + '</textarea>', 'Shown on the start screen before the exam begins.') + '</div>' +

      '<div class="panel"><h3>Schedule</h3><div class="grid3">' +
      fld('Window opens', '<input type="datetime-local" data-k="start_time" data-t="dt" value="' + App.toLocalInput(E.start_time) + '">', 'Time zone: ' + esc(tz)) +
      fld('Window closes', '<input type="datetime-local" data-k="end_time" data-t="dt" value="' + App.toLocalInput(E.end_time) + '">', 'Participants can begin between these two times.') +
      fld('Duration (minutes)', '<input type="number" min="1" max="300" data-k="duration_min" value="' + esc(E.duration_min) + '">', 'Total time for the whole exam, not per question. The window must be at least this long.') + '</div></div>' +

      '<div class="panel"><h3>Scoring and exam rules</h3><div class="grid3">' +
      fld('Pass mark (%)', '<input type="number" min="0" max="100" data-k="pass_mark" value="' + esc(E.pass_mark) + '">') +
      fld('Negative marking', '<select data-k="negative_marking">' + negOpts.map((o) => '<option value="' + o[0] + '"' + (Number(E.negative_marking) === Number(o[0]) ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>', 'Applies to wrong single and multiple choice answers.') +
      fld('Auto-submit after violations', '<input type="number" min="0" max="20" data-k="max_violations" value="' + esc(E.max_violations) + '">', 'Tab switches and fullscreen exits. 0 means never auto-submit. Only used with strict exam rules.') + '</div>' +
      '<div class="grid3">' + fld('Exam rules', '<select data-k="proctoring"><option value="on"' + (E.proctoring !== 'off' ? ' selected' : '') + '>Strict: full screen, tab-switch detection, copy and paste blocked</option><option value="off"' + (E.proctoring === 'off' ? ' selected' : '') + '>Relaxed: none of these (for supervised rooms)</option></select>', 'Relaxed suits a lab where an invigilator is present. Answers are still saved and timed the same way.') + '</div>' +
      chk('shuffle_questions', 'Shuffle question order within each section') + chk('shuffle_options', 'Shuffle answer options') + '</div>' +

      '<div class="panel"><h3>Grading</h3>' +
      chk('ai_grading', 'Grade descriptive and pseudo-code answers with AI first') +
      chk('human_review_all', 'Send every written answer to a human reviewer, not only doubtful ones') +
      '<p class="muted small" style="margin:.4rem 0 0">Who sees results, and when, is set in the Student report panel further down.</p></div>' +

      '<div class="panel"><div class="row"><h3 class="grow" style="margin:0">Sections and question rules</h3>' +
      '<button class="btn small" data-act="auto-sec">Create sections from question bank</button></div>' +
      '<p class="muted small">Each rule draws random approved questions from the bank. Leave topic or tag empty to match anything.</p>' +
      '<datalist id="dl-topics">' + topicList.map((t) => '<option value="' + esc(t) + '">').join('') + '</datalist>' +
      '<datalist id="dl-tags">' + tagList.map((t) => '<option value="' + esc(t) + '">').join('') + '</datalist>' +
      '<div id="sec-box"></div><button class="btn small" data-act="add-sec">Add section</button></div>' +
      '</fieldset></div>' +

      '<div class="panel"><div class="row"><button class="btn" id="a-check">Check question availability</button><button class="btn" id="a-preview">Preview a sample paper</button></div><div id="check-out" style="margin-top:.9rem"></div></div>' +

      '<div class="panel"><fieldset ' + (locked ? 'disabled' : '') + ' style="border:0;padding:0;margin:0"><h3>Participant access</h3>' +
      '<p class="muted small" style="margin-top:0">Participants need no account and there is no list to maintain. On the first screen they enter the student\'s name, a parent\'s email address and mobile number, school and class, and the join code. Entering the same details again resumes the same student. Each student gets one attempt.</p>' +
      '<div class="grid3">' + fld('Join code (optional)', '<div class="row"><input data-k="join_code" id="a-code" maxlength="20" style="text-transform:uppercase" value="' + esc(E.join_code) + '" placeholder="e.g. UWR26"><button type="button" class="btn small" id="a-gencode">Make one</button></div>',
        'Show this code on the screen or board. Students need it to enter, so only people in your room can start.') + '</div></fieldset></div>' +
      '<div class="panel" id="vis-panel"></div>' +
      (E.id && (E.status === 'published' || E.status === 'closed') ? '<div class="panel" id="att-panel"><p class="muted">Loading attempts...</p></div><div class="panel" id="rep-panel"><p class="muted">Loading reports...</p></div>' : '');

    drawSections();
    drawVisibility();
    bindEditor();
    clearInterval(attTimer); clearInterval(repTimer);
    if (E.id && (E.status === 'published' || E.status === 'closed')) {
      loadAttempts();
      loadReports();
      attTimer = setInterval(loadAttempts, 20000);
      repTimer = setInterval(() => { if ($('#modal').hidden) loadReports(); }, 30000);
    }
  }

  function drawSections() {
    const box = $('#sec-box');
    const opt = (o, cur) => o.map((x) => '<option value="' + x[0] + '"' + (String(cur) === x[0] ? ' selected' : '') + '>' + esc(x[1]) + '</option>').join('');
    const typeOpts = [['any', 'Any type']].concat(Object.entries(TYPES));
    const diffOpts = [['any', 'Any level'], ['easy', 'Beginner'], ['medium', 'Intermediate'], ['hard', 'Advanced']];
    box.innerHTML = E.sections.map((s, i) =>
      '<div class="section-box"><div class="row"><div class="grow"><label>Section name</label><input data-sk data-s="' + i + '" value="' + esc(s.name) + '"></div>' +
      '<button class="btn small ghost" data-act="up-sec" data-s="' + i + '"' + (i === 0 ? ' disabled' : '') + ' aria-label="Move section up">Up</button>' +
      '<button class="btn small ghost" data-act="down-sec" data-s="' + i + '"' + (i === E.sections.length - 1 ? ' disabled' : '') + ' aria-label="Move section down">Down</button>' +
      '<button class="btn small ghost danger" data-act="rm-sec" data-s="' + i + '">Remove section</button></div>' +
      s.rules.map((r, j) =>
        '<div class="rule"><div><label>Type</label><select data-rk="type" data-s="' + i + '" data-r="' + j + '">' + opt(typeOpts, r.type) + '</select></div>' +
        '<div><label>Topic</label><input list="dl-topics" data-rk="topic" data-s="' + i + '" data-r="' + j + '" value="' + esc(r.topic) + '" placeholder="Any topic"></div>' +
        '<div><label>Tag</label><input list="dl-tags" data-rk="tag" data-s="' + i + '" data-r="' + j + '" value="' + esc(r.tag) + '" placeholder="Any tag"></div>' +
        '<div><label>Level</label><select data-rk="difficulty" data-s="' + i + '" data-r="' + j + '">' + opt(diffOpts, r.difficulty) + '</select></div>' +
        '<div><label>Count</label><input type="number" min="1" max="100" data-rk="count" data-s="' + i + '" data-r="' + j + '" value="' + esc(r.count) + '"></div>' +
        '<button class="btn small ghost" data-act="rm-rule" data-s="' + i + '" data-r="' + j + '" aria-label="Remove rule">Remove</button></div>').join('') +
      '<button class="btn small" data-act="add-rule" data-s="' + i + '">Add rule</button></div>').join('') ||
      '<p class="muted">No sections yet.</p>';
  }

  function bindEditor() {
    const form = $('#as-form');
    const onField = (e) => {
      const el = e.target;
      if (el.dataset.k) {
        E[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.dataset.t === 'dt' ? App.fromLocalInput(el.value) : el.value;
      } else if (el.hasAttribute('data-sk')) E.sections[+el.dataset.s].name = el.value;
      else if (el.dataset.rk) E.sections[+el.dataset.s].rules[+el.dataset.r][el.dataset.rk] = el.value;
    };
    form.addEventListener('input', onField);
    form.addEventListener('change', onField);
    const access = $('#a-code') && $('#a-code').closest('.panel');
    if (access) { access.addEventListener('input', onField); access.addEventListener('change', onField); }
    form.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.dataset.act === 'auto-sec') { openAutoSections(); return; }
      const s = +b.dataset.s, r = +b.dataset.r, secs = E.sections;
      switch (b.dataset.act) {
        case 'add-sec': secs.push({ name: 'Section ' + (secs.length + 1), rules: [newRule()] }); break;
        case 'rm-sec': secs.splice(s, 1); break;
        case 'up-sec': secs.splice(s - 1, 0, secs.splice(s, 1)[0]); break;
        case 'down-sec': secs.splice(s + 1, 0, secs.splice(s, 1)[0]); break;
        case 'add-rule': secs[s].rules.push(newRule()); break;
        case 'rm-rule': secs[s].rules.splice(r, 1); break;
      }
      drawSections();
    });

    $$('[data-st]').forEach((b) => (b.onclick = () => changeStatus(b.dataset.st, b)));
    const dur = $('#a-dur'); if (dur) dur.onclick = () => changeDuration();
    const gen = $('#a-gencode'); if (gen) gen.onclick = () => {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = '';
      for (let i = 0; i < 6; i++) c += chars[Math.floor(Math.random() * chars.length)];
      E.join_code = c; $('#a-code').value = c;
    };
    const save = $('#a-save'); if (save) save.onclick = () => App.busy(save, () => saveAll().then((ok) => ok && toast('Draft saved.')));
    const pub = $('#a-publish'); if (pub) pub.onclick = () => confirmPublish();
    $('#a-check').onclick = (e) => App.busy(e.target, checkRules);
    $('#a-preview').onclick = (e) => App.busy(e.target, preview);
  }

  function changeDuration() {
    const body = App.modal.open({
      title: 'Change exam duration',
      body: '<p>This is the total time for the whole exam. Anyone who starts from now gets the new time. People already taking the exam are given any extra time, and never less than they have.</p>' +
        '<div class="field"><label for="dur-in">Duration (minutes)</label><input id="dur-in" type="number" min="1" max="300"></div>' +
        '<p id="dur-err" class="error" role="alert" hidden></p>',
      actions: [
        { label: 'Cancel', onClick: () => App.modal.close() },
        { label: 'Save', kind: 'primary', onClick: (b) => App.busy(b, async () => {
          try {
            const r = await api('setDuration', { assessment_id: E.id, duration_min: Number($('#dur-in', body).value) });
            App.modal.close();
            toast('Duration is now ' + r.duration_min + ' minutes' + (r.extended ? '. ' + r.extended + ' running attempt(s) extended.' : '.'));
            await editorView(E.id);
          } catch (e) { const el = $('#dur-err', body); el.textContent = e.message; el.hidden = false; }
        }) }
      ]
    });
    $('#dur-in', body).value = E.duration_min;
  }

  const sectionsPayload = () => E.sections.map((s) => ({ name: s.name, rules: s.rules.map((r) => Object.assign({}, r, { count: Number(r.count) })) }));

  function showError(msg) {
    const el = $('#as-err');
    if (!el) return toast(msg, true);
    el.textContent = msg; el.hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  const clearError = () => { const el = $('#as-err'); if (el) el.hidden = true; };

  /** Saves settings and sections. Returns true on success. */
  async function saveAll() {
    clearError();
    const payload = {
      id: E.id || undefined, title: E.title, description: E.description, instructions: E.instructions,
      start_time: E.start_time || 0, end_time: E.end_time || 0, duration_min: Number(E.duration_min),
      pass_mark: Number(E.pass_mark), negative_marking: Number(E.negative_marking),
      shuffle_questions: E.shuffle_questions, shuffle_options: E.shuffle_options, max_violations: Number(E.max_violations),
      ai_grading: E.ai_grading, human_review_all: E.human_review_all, sections: sectionsPayload(),
      open_enrollment: true, join_code: String(E.join_code || '').trim().toUpperCase(),
      proctoring: E.proctoring === 'off' ? 'off' : 'on', result_visibility: E.result_visibility || 'manual'
    };
    try {
      const hadId = !!E.id;
      const r = await api('saveAssessment', payload);
      E.id = r.id;
      if (!hadId) { location.hash = '#/assessments/' + E.id; } else { await editorView(E.id); }
      return true;
    } catch (e) { showError(e.message); return false; }
  }

  function confirmPublish() {
    App.modal.open({
      title: 'Publish this assessment?',
      body: '<p>Anyone with the link (and the join code, if you set one) can enter their details and start between <strong>' + esc(fmtDate(E.start_time)) + '</strong> and <strong>' + esc(fmtDate(E.end_time)) + '</strong>. Settings and question rules are locked once published.</p>',
      actions: [
        { label: 'Cancel', onClick: () => App.modal.close() },
        { label: 'Publish', kind: 'primary', onClick: (b) => App.busy(b, async () => { App.modal.close(); await changeStatus('published', b, true); }) }
      ]
    });
  }

  async function changeStatus(status, btn, saveFirst) {
    const run = async () => {
      clearError();
      try {
        if (saveFirst || (E.status === 'draft' && status === 'published')) { if (!(await saveAll())) return; }
        await api('setAssessmentStatus', { id: E.id, status: status });
        toast(status === 'published' ? 'Published.' : status === 'archived' ? 'Archived.' : status === 'closed' ? 'Closed.' : 'Moved to ' + status + '.');
        if (status === 'archived') location.hash = '#/assessments'; else await editorView(E.id);
      } catch (e) { showError(e.message); }
    };
    return btn ? App.busy(btn, run) : run();
  }

  // ---------- sections from the question bank ----------
  const LEVEL_ORDER = ['easy', 'medium', 'hard'];
  const setsInBank = () => {
    const names = {};
    bank.forEach((q) => q.tags.forEach((t) => { if (t.indexOf('set:') === 0) names[t.slice(4)] = true; }));
    return Object.keys(names).sort();
  };

  /** One section per topic (in import order); a rule per level, or one rule for the whole topic. */
  function planFromBank(setName, split) {
    const tag = setName ? 'set:' + setName : '';
    const pool = bank.filter((q) => q.status === 'approved' && (!tag || q.tags.indexOf(tag) >= 0));
    const order = [], by = {};
    pool.forEach((q) => {
      const k = q.topic.toLowerCase();
      if (!by[k]) { by[k] = { name: q.topic, qs: [] }; order.push(k); }
      by[k].qs.push(q);
    });
    return order.map((k) => {
      const g = by[k], counts = { easy: 0, medium: 0, hard: 0 };
      g.qs.forEach((q) => { counts[q.difficulty] = (counts[q.difficulty] || 0) + 1; });
      const rules = split
        ? LEVEL_ORDER.filter((l) => counts[l]).map((l) => ({ type: 'any', topic: g.name, tag: tag, difficulty: l, count: Math.min(counts[l], 100) }))
        : [{ type: 'any', topic: g.name, tag: tag, difficulty: 'any', count: Math.min(g.qs.length, 100) }];
      return { name: g.name, rules: rules, counts: counts, total: g.qs.length };
    });
  }

  function openAutoSections() {
    const sets = setsInBank();
    const body = App.modal.open({
      title: 'Create sections from the question bank', wide: true,
      body: '<p>Makes one section per topic, in the order the questions were imported, using every approved question it finds. Everyone then gets the same questions. You can lower the counts afterwards. This replaces the sections already below.</p>' +
        '<div class="grid2"><div class="field"><label for="as-set">Question set</label><select id="as-set"><option value="">Whole question bank</option>' +
        sets.map((s) => '<option value="' + esc(s) + '">' + esc(s) + '</option>').join('') + '</select>' +
        (sets.length ? '' : '<div class="hint">No sets yet. Give a set name when you import questions to keep assessments apart.</div>') + '</div>' +
        '<div class="field"><label>&nbsp;</label><label class="check"><input type="checkbox" id="as-split" checked> A separate rule for each level</label></div></div>' +
        '<div id="as-prev"></div>',
      actions: [
        { label: 'Cancel', onClick: () => App.modal.close() },
        { label: 'Create sections', kind: 'primary', onClick: () => {
          const plan = planFromBank($('#as-set', body).value, $('#as-split', body).checked);
          if (!plan.length) return;
          E.sections = plan.map((p) => ({ name: p.name, rules: p.rules }));
          if (!E.title && $('#as-set', body).value) E.title = $('#as-set', body).value;
          App.modal.close(); draw();
          toast(plan.length + ' section' + (plan.length === 1 ? '' : 's') + ' created. Check the counts below.');
        } }
      ]
    });
    const refresh = () => {
      const plan = planFromBank($('#as-set', body).value, true);
      $('#as-prev', body).innerHTML = plan.length
        ? '<div class="table-wrap"><table><thead><tr><th>Section</th><th>Beginner</th><th>Intermediate</th><th>Advanced</th><th>Total</th></tr></thead><tbody>' +
          plan.map((p) => '<tr><td>' + esc(p.name) + '</td><td class="mono">' + p.counts.easy + '</td><td class="mono">' + p.counts.medium + '</td><td class="mono">' + p.counts.hard + '</td><td class="mono"><strong>' + p.total + '</strong></td></tr>').join('') +
          '</tbody></table></div><p class="muted small">' + plan.length + ' section' + (plan.length === 1 ? '' : 's') + ' found.</p>'
        : '<p class="error">No approved questions found for this choice. Import some, or approve them in the question bank.</p>';
    };
    $('#as-set', body).onchange = refresh; refresh();
  }

  // ---------- live attempts ----------
  const ST = {
    not_started: ['Not started', ''], in_progress: ['In progress', 'warn'], submitted: ['Submitted', 'info'],
    pending_review: ['Needs review', 'warn'], graded: ['Auto-graded', 'ok']
  };
  const REASON = { candidate: 'by candidate', time: 'time up', violations: 'too many violations' };

  async function loadAttempts() {
    const box = $('#att-panel');
    if (!box) { clearInterval(attTimer); return; }
    try { drawAttempts(await api('listAttempts', { assessment_id: E.id })); }
    catch (e) { box.innerHTML = '<p class="error">' + esc(e.message) + '</p>'; }
  }

  function drawAttempts(r) {
    const box = $('#att-panel');
    if (!box) return;
    const c = {};
    r.rows.forEach((x) => { c[x.status] = (c[x.status] || 0) + 1; });
    const link = new URL('exam.html', location.href).href;
    box.innerHTML =
      '<div class="row"><h3 class="grow" style="margin:0">Participants and attempts</h3>' +
      '<button class="btn small" id="att-refresh">Refresh</button><button class="btn small primary" id="att-process">Process submissions now</button></div>' +
      '<div class="row" style="margin-top:.6rem"><button class="btn small" id="att-exp-scores">Download scores (CSV)</button><button class="btn small" id="att-exp-questions">Download question-wise marks (CSV)</button><button class="btn small" id="att-exp-written">Download written answers (CSV)</button></div>' +
      '<p class="small muted" style="margin:.5rem 0">Candidate page: <a href="' + esc(link) + '" target="_blank" rel="noopener">' + esc(link) + '</a> &middot; refreshes every 20 seconds</p>' +
      '<p>' + Object.keys(ST).map((k) => '<span class="badge ' + ST[k][1] + '">' + ST[k][0] + ': ' + (c[k] || 0) + '</span>').join(' ') + '</p>' +
      (r.rows.length ? '<div class="table-wrap"><table><thead><tr><th>Candidate</th><th>Status</th><th>Violations</th><th>Other flags</th><th>Started</th><th>Submitted</th><th>Auto score</th></tr></thead><tbody>' +
        r.rows.map((x) => {
          const st = ST[x.status] || [x.status, ''];
          const other = Object.keys(x.flags).filter((k) => ['tab_hidden', 'window_blur', 'fullscreen_exit'].indexOf(k) < 0)
            .map((k) => k.replace(/_/g, ' ') + ' x' + x.flags[k]).join(', ');
          return '<tr><td>' + esc(x.name || x.email) + '<div class="muted small">' + esc([x.designation, x.name ? x.email : ''].filter(Boolean).join(' | ')) + '</div></td>' +
            '<td><span class="badge ' + st[1] + '">' + st[0] + '</span>' + (x.online ? ' <span class="badge ok">online</span>' : '') +
            (x.reason ? '<div class="muted small">' + esc(REASON[x.reason] || x.reason) + '</div>' : '') + '</td>' +
            '<td class="mono">' + (x.violations ? '<strong class="error">' + x.violations + '</strong>' : '0') + '</td>' +
            '<td class="small">' + esc(other || '-') + '</td>' +
            '<td>' + (x.started ? esc(App.fmtDate(x.started)) : '-') + '</td><td>' + (x.submitted ? esc(App.fmtDate(x.submitted)) : '-') + '</td>' +
            '<td class="mono">' + (x.auto_max === null ? '-' : x.auto_score + ' / ' + x.auto_max) + (x.sections && x.sections.length ? '<div class="muted small">' + x.sections.map((s) => esc(s.name) + ' ' + s.score + '/' + s.max).join(' &middot; ') + '</div>' : '') +
            (x.written_count ? '<div class="muted small">+ ' + x.written_count + ' written</div>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div>'
        : '<p class="muted">No candidates assigned.</p>') +
      '<p class="muted small" style="margin-top:.6rem">Auto score covers single and multiple choice only. Written answers are graded in the next phase. What students see is set in the Student report panel.</p>';
    $('#att-refresh').onclick = (e) => App.busy(e.target, loadAttempts);
    $('#att-exp-scores').onclick = (e) => App.busy(e.target, () => exportCsv('scores'));
    $('#att-exp-questions').onclick = (e) => App.busy(e.target, () => exportCsv('questions'));
    $('#att-exp-written').onclick = (e) => App.busy(e.target, () => exportCsv('written'));
    $('#att-process').onclick = (e) => App.busy(e.target, async () => {
      try {
        const res = await api('processSubmissions', { assessment_id: E.id });
        toast(res.finalized + ' expired attempt(s) closed, ' + res.graded + ' graded.');
        await loadAttempts(); await loadReports();
      } catch (err) { toast(err.message, true); }
    });
  }

  // ---------- student report: who sees what, and when ----------
  const MODES = [
    ['manual', 'Hidden until I release it', 'Students only see "Submitted". You release reports one at a time or all together.'],
    ['summary', 'Score and level straight away', 'Students see their score and level right after submitting. The full report, with skill areas and next steps, appears when you release it.'],
    ['instant', 'Full report straight away', 'Students see the whole report as soon as it is marked.']
  ];
  const MODE_NAME = { manual: 'Hidden until released', summary: 'Score and level only, full report on release', instant: 'Full report at once' };

  function drawVisibility() {
    const box = $('#vis-panel');
    if (!box) return;
    const off = E.status === 'archived';
    const rd = isReadiness();
    box.innerHTML = '<h3>Student report</h3>' +
      (rd ? '<p class="muted small" style="margin-top:0">Each student gets an AI readiness report: bands for three groups and six areas, how they think, topics to revisit, their interests and goal, and the action plan and note the guide writes. Reports stay hidden until you release them, so the guide can review each one first. You can change this at any time.</p>'
          : '<p class="muted small" style="margin-top:0">Each student gets a readiness report: an overall level, a score for each section (skill area) and suggested next steps. You can change when they see it at any time, even while the assessment is running.</p>') +
      MODES.map((m) => '<label class="check" style="display:block;margin-bottom:.55rem"><input type="radio" name="vis" value="' + m[0] + '"' + (E.result_visibility === m[0] ? ' checked' : '') + (off ? ' disabled' : '') + '> <strong>' + esc(m[1]) + '</strong><div class="muted small" style="margin:.1rem 0 0 1.5rem">' + esc(m[2]) + '</div></label>').join('') +
      (rd ? (E.report_model.tests && E.report_model.tests.length
            ? '<div class="row" style="margin-top:.8rem"><button type="button" class="btn small primary" id="rs-accept"' + (E.id ? '' : ' disabled') + '>Run the acceptance test</button>' +
              '<span class="muted small">Checks the scoring against the ' + E.report_model.tests.length + ' sample answer sets in the assessment file. Run it before the first session.</span></div>'
            : '<p class="muted small" style="margin-top:.8rem">This assessment file has no sample answer sets (Check_Test sheets), so there is no acceptance test for it. Nothing is wrong. Add Check_Test sheets to the workbook if you want one.</p>')
        : '<div class="row" style="margin-top:.8rem"><button type="button" class="btn small" id="rs-edit"' + (E.id && !off ? '' : ' disabled') + '>Edit report wording and levels</button>' +
          '<button type="button" class="btn small" id="rs-prev">Preview a sample report</button>' +
          (E.id ? '' : '<span class="muted small">Save the draft first to edit the wording.</span>') + '</div>');
    $$('input[name="vis"]', box).forEach((r) => (r.onchange = async () => {
      E.result_visibility = r.value;
      if (!E.id) return;
      try {
        await api('setResultVisibility', { assessment_id: E.id, mode: r.value });
        toast('Students will now see: ' + MODE_NAME[r.value] + '.');
        if ($('#rep-panel')) loadReports();
      } catch (e) { toast(e.message, true); }
    }));
    if (rd) { if ($('#rs-accept')) $('#rs-accept').onclick = () => acceptanceModal(); return; }
    $('#rs-edit').onclick = () => reportSettings(JSON.parse(JSON.stringify(E.report || { title: '', subtitle: '', footer: '', bands: { strong: 70, developing: 40 }, levels: [] })));
    $('#rs-prev').onclick = () => previewSample(E.report, null);
  }

  /** Sample data, so the wording and levels can be checked before anyone sits the assessment. */
  function sampleReport(c) {
    const fallback = ['Skill area one', 'Skill area two', 'Skill area three', 'Skill area four'];
    const names = E.sections.map((s) => s.name).filter(Boolean).slice(0, 6);
    const secNames = names.length ? names : fallback, vals = [88, 52, 34, 70, 45, 60];
    const b = c.bands || { strong: 70, developing: 40 };
    const levels = (c.levels || []).slice().sort((x, y) => x.min - y.min);
    const sections = secNames.map((n, i) => {
      const pct = vals[i % vals.length], band = pct >= b.strong ? 'strong' : pct >= b.developing ? 'developing' : 'focus';
      return { name: n, score: Math.round(pct / 5), max: 20, pct: pct, band: band, band_text: { strong: 'Strong area', developing: 'Growing', focus: 'Focus area' }[band] };
    });
    const pct = Math.round(sections.reduce((t, x) => t + x.pct, 0) / sections.length);
    let level = levels[0] || { label: 'Level', message: '', next: '' };
    levels.forEach((l) => { if (pct >= l.min) level = l; });
    return {
      title: c.title || 'AI Skill Readiness Report', subtitle: c.subtitle || E.title || 'Assessment', footer: c.footer || '',
      assessment_title: E.title, student: { name: 'Sample Student', email: '', school: 'Sample School', grade: '9', designation: '' },
      submitted_at: Date.now(), score: sections.reduce((t, x) => t + x.score, 0), max: sections.length * 20, pct: pct,
      level: { label: level.label, message: level.message, next: level.next }, bands: b, sections: sections,
      strengths: sections.filter((x) => x.band === 'strong').map((x) => x.name).slice(0, 3),
      focus: sections.filter((x) => x.band === 'focus').map((x) => x.name).slice(0, 3)
    };
  }

  function previewSample(cfg, back) {
    window.Report.ensureStyle();
    const rep = sampleReport(cfg || E.report || {});
    App.modal.open({
      title: 'Sample report', wide: true, body: window.Report.html(rep),
      actions: (back ? [{ label: 'Back to wording', onClick: () => back() }] : []).concat([
        { label: 'Close', kind: back ? '' : 'primary', onClick: () => App.modal.close() }
      ])
    });
  }

  function reportSettings(c) {
    const lvl = (l, i, n) => '<div class="section-box" style="margin-bottom:.7rem"><div class="grid3">' +
      '<div class="field"><label>Starts at (%)</label><input type="number" min="0" max="100" data-lk="min" data-li="' + i + '" value="' + esc(l.min) + '"' + (i === 0 ? ' readonly title="The lowest level always starts at 0"' : '') + '></div>' +
      '<div class="field" style="grid-column:span 2"><label>Level name</label><input data-lk="label" data-li="' + i + '" maxlength="40" value="' + esc(l.label) + '"></div></div>' +
      '<div class="field"><label>What this level means (shown to the student)</label><textarea data-lk="message" data-li="' + i + '" rows="2" maxlength="600">' + esc(l.message) + '</textarea></div>' +
      '<div class="field"><label>What to do next (shown on the full report)</label><textarea data-lk="next" data-li="' + i + '" rows="3" maxlength="1200">' + esc(l.next) + '</textarea></div>' +
      (n > 1 ? '<button type="button" class="btn small ghost danger" data-rm="' + i + '">Remove this level</button>' : '') + '</div>';
    const draw = () => {
      if (!c.levels.length) c.levels = [{ min: 0, label: 'Explorer', message: '', next: '' }];
      const body = App.modal.open({
        title: 'Report wording and levels', wide: true,
        body: '<p class="muted small" style="margin-top:0">Leave the title, the line under the logo or the closing note empty to use the standard ones. Changes apply to every report straight away, including ones already marked.</p>' +
          '<div class="grid2"><div class="field"><label>Report title</label><input data-ck="title" maxlength="80" value="' + esc(c.title) + '" placeholder="AI Skill Readiness Report"></div>' +
          '<div class="field"><label>Line under the logo (optional)</label><input data-ck="subtitle" maxlength="120" value="' + esc(c.subtitle) + '" placeholder="' + esc(E.title || 'Assessment title') + '"></div></div>' +
          '<div class="field"><label>Closing note</label><textarea data-ck="footer" rows="2" maxlength="400">' + esc(c.footer) + '</textarea></div>' +
          '<h3 style="margin:1rem 0 .3rem">Skill area bands</h3><div class="grid3">' +
          '<div class="field"><label>"Growing" starts at (%)</label><input type="number" min="0" max="99" data-bk="developing" value="' + esc(c.bands.developing) + '"></div>' +
          '<div class="field"><label>"Strong" starts at (%)</label><input type="number" min="1" max="100" data-bk="strong" value="' + esc(c.bands.strong) + '"></div></div>' +
          '<h3 style="margin:1rem 0 .3rem">Readiness levels</h3><p class="muted small" style="margin-top:0">A student lands in the highest level their overall percentage reaches.</p>' +
          c.levels.map((l, i) => lvl(l, i, c.levels.length)).join('') +
          (c.levels.length < 6 ? '<button type="button" class="btn small" id="rs-add">Add a level</button>' : '') +
          '<p id="rs-err" class="error" role="alert" hidden></p>',
        actions: [
          { label: 'Cancel', onClick: () => App.modal.close() },
          { label: 'Preview', onClick: () => previewSample(c, () => reportSettings(c)) },
          { label: 'Save', kind: 'primary', onClick: (b) => App.busy(b, async () => {
            try {
              const r = await api('saveReportConfig', { assessment_id: E.id, report_config: c });
              E.report = r.config; App.modal.close(); toast('Report wording saved.');
              if ($('#rep-panel')) loadReports();
            } catch (e) { const el = $('#rs-err', body); el.textContent = e.message; el.hidden = false; }
          }) }
        ]
      });
      body.addEventListener('input', (e) => {
        const t = e.target;
        if (t.dataset.ck) c[t.dataset.ck] = t.value;
        else if (t.dataset.bk) c.bands[t.dataset.bk] = t.value === '' ? '' : Number(t.value);
        else if (t.dataset.lk) c.levels[+t.dataset.li][t.dataset.lk] = t.dataset.lk === 'min' ? (t.value === '' ? '' : Number(t.value)) : t.value;
      });
      body.addEventListener('click', (e) => {
        const rm = e.target.closest('[data-rm]');
        if (rm) { c.levels.splice(+rm.dataset.rm, 1); draw(); }
        if (e.target.id === 'rs-add') { c.levels.push({ min: Math.min(100, (c.levels[c.levels.length - 1] || { min: 0 }).min + 20), label: '', message: '', next: '' }); draw(); }
      });
    };
    draw();
  }

  // ---------- student reports: table, release, downloads ----------
  async function loadReports() {
    const box = $('#rep-panel');
    if (!box) { clearInterval(repTimer); return; }
    if (document.activeElement && document.activeElement.id === 'rp-filter') return; // don't steal focus while typing
    try { R = await api('listReports', { assessment_id: E.id }); drawReports(); }
    catch (e) { if (!R) box.innerHTML = '<p class="error">' + esc(e.message) + '</p>'; }
  }

  const visBadge = (r) => {
    if (r.released) return '<span class="badge ok">Released</span>';
    const m = E.result_visibility;
    return m === 'instant' ? '<span class="badge ok">Visible</span>' : m === 'summary' ? '<span class="badge info">Summary only</span>' : '<span class="badge">Hidden</span>';
  };

  function filteredRows() {
    const q = repFilter.trim().toLowerCase();
    if (!R) return [];
    return R.rows.filter((r) => {
      if (q && [r.student.name, mailOf(r.student), r.student.school, r.student.grade, r.parent_phone, r.level.label].join(' ').toLowerCase().indexOf(q) < 0) return false;
      if (R.readiness && repStatus) {
        const g = r.guide_summary || {};
        if (repStatus === 'open') return !g.reviewed;
        return g.status === repStatus;
      }
      return true;
    });
  }

  function drawReports() {
    const box = $('#rep-panel');
    if (!box || !R) return;
    const mode = E.result_visibility;
    box.innerHTML =
      '<div class="row"><h3 class="grow" style="margin:0">Student reports</h3><button class="btn small" id="rp-refresh">Refresh</button></div>' +
      '<p class="small muted" style="margin:.4rem 0">Students currently see: <strong>' + esc(MODE_NAME[mode]) + '</strong>. Change this in the Student report panel above. ' +
      R.rows.length + ' report' + (R.rows.length === 1 ? '' : 's') + ' ready' + (R.in_progress ? ', ' + R.in_progress + ' still taking the assessment' : '') + '.</p>' +
      (R.waiting ? '<p class="small" style="color:var(--warn)">' + R.waiting + ' submitted attempt' + (R.waiting === 1 ? ' is' : 's are') + ' still being marked. Press Process submissions above, or refresh in a minute.</p>' : '') +
      '<div class="section-box" style="margin:.7rem 0"><label class="check"><input type="checkbox" id="em-auto"' + (R.auto_email ? ' checked' : '') + (R.email_quota === null && !R.auto_email ? ' disabled' : '') + '> <strong>Email each report automatically as soon as it is ready</strong></label>' +
      '<p class="muted small" style="margin:.35rem 0 0 1.6rem">When on, every participant gets their report by email within about a minute of it being marked, with nobody pressing a button. When off, you send reports yourself with Email reports below.</p>' +
      '<p class="small" id="em-auto-status" style="margin:.35rem 0 .2rem 1.6rem"></p>' +
      '<div style="margin-left:1.6rem"><button class="btn small ghost" id="em-msg-edit">Edit opening message</button></div></div>' +
      '<div class="row" style="margin:.5rem 0"><button class="btn small primary" id="rp-relall"' + (R.rows.length ? '' : ' disabled') + '>Release all to students</button>' +
      '<button class="btn small" id="rp-hideall"' + (R.rows.length ? '' : ' disabled') + '>Hide all again</button>' +
      '<button class="btn small" id="rp-csv"' + (R.rows.length ? '' : ' disabled') + '>Download summary (CSV)</button>' +
      '<button class="btn small" id="rp-pdf"' + (R.rows.length ? '' : ' disabled') + '>Download all reports (PDF)</button>' +
      '<button class="btn small primary" id="rp-mail"' + (R.rows.length ? '' : ' disabled') + '>Email reports</button></div>' +
      (R.readiness ? readinessCounts() : '') +
      '<div class="row"><div class="field" style="max-width:20rem;flex:1"><input id="rp-filter" type="search" placeholder="Find a student, school or band" value="' + esc(repFilter) + '" aria-label="Find a student"></div>' +
      (R.readiness ? '<div class="field" style="max-width:16rem"><select id="rp-status" aria-label="Filter by status">' + [['', 'All students'], ['Reliable', 'Reliable'], ['Provisional', 'Provisional'], ['Not issued', 'Not issued'], ['open', 'Guide has not reviewed']].map((o) => '<option value="' + o[0] + '"' + (repStatus === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></div>' : '') + '</div>' +
      '<div id="rp-table"></div>' +
      '<p class="muted small" style="margin-top:.6rem">Reports are built from the auto-marked questions. For a PDF, the print window opens: choose "Save as PDF" as the destination.</p>';

    $('#rp-refresh').onclick = (e) => App.busy(e.target, loadReports);
    $('#rp-csv').onclick = () => downloadSummary();
    $('#rp-pdf').onclick = () => {
      const rows = filteredRows().filter((r) => r.issued !== false);   // a report held for review is never printed
      if (!rows.length) return toast('Nothing to print.', true);
      if (rows.length > 40) toast('Preparing ' + rows.length + ' pages. The print window may take a moment.');
      window.Report.ensureStyle();
      window.Report.print(rows, (R.assessment.title || 'Assessment') + ' - reports');
    };
    $('#rp-mail').onclick = () => emailModal(null);
    drawAutoStatus();
    $('#em-auto').onchange = (e) => toggleAuto(e.target);
    $('#em-msg-edit').onclick = () => editEmailMessage();
    $('#rp-relall').onclick = () => confirmRelease(null, true);
    $('#rp-hideall').onclick = () => confirmRelease(null, false);
    $('#rp-filter').oninput = (e) => { repFilter = e.target.value; drawReportRows(); };
    if ($('#rp-status')) $('#rp-status').onchange = (e) => { repStatus = e.target.value; drawReportRows(); };
    drawReportRows();
  }

  /** The line of counts above the readiness table. */
  function readinessCounts() {
    const c = { Reliable: 0, Provisional: 0, 'Not issued': 0, open: 0 };
    R.rows.forEach((r) => { const g = r.guide_summary || {}; c[g.status] = (c[g.status] || 0) + 1; if (!g.reviewed) c.open++; });
    return '<p class="small" style="margin:.4rem 0">' + statusBadge('Reliable') + ' ' + c.Reliable + ' &nbsp; ' + statusBadge('Provisional') + ' ' + c.Provisional + ' &nbsp; ' + statusBadge('Not issued') + ' ' + c['Not issued'] +
      ' &nbsp; <span class="muted">Guide has not reviewed: ' + c.open + '</span></p>';
  }

  function drawReportRows() {
    const rows = filteredRows(), el = $('#rp-table');
    if (!el) return;
    const where = (s) => [s.grade ? (/^\d+$/.test(s.grade) ? 'Class ' + s.grade : s.grade) : '', s.school, s.designation].filter(Boolean).join(', ');
    const emailCell = (r) => '<td class="small" style="white-space:nowrap">' + (r.emailed_at ? '<span class="badge ok">Sent</span><div class="muted small">' + esc(fmtDate(r.emailed_at)) + '</div>' : r.email_error ? '<span class="badge bad">Failed</span><div class="muted small" style="white-space:normal;max-width:12rem">' + esc(r.email_error) + (r.email_tries >= (R.email_max_tries || 3) ? ' (stopped trying; use Email to retry)' : '') + '</div>' : '<span class="muted">-</span>') + '</td>';
    let html;
    if (!rows.length) html = '<p class="muted">' + (R.rows.length ? 'No student matches that search.' : 'No finished attempts yet. Reports appear here as students submit.') + '</p>';
    else if (R.readiness) {
      html = '<div class="table-wrap"><table><thead><tr><th>Student</th><th>Overall</th><th>Status</th><th>Areas</th><th>Progress</th><th>Actions</th></tr></thead><tbody>' +
        rows.map((r) => {
          const s = r.student, g = r.guide_summary || {};
          return '<tr><td><strong>' + esc(s.name || mailOf(s)) + '</strong><div class="muted small">' + esc(s.name ? mailOf(s) : '') + '</div><div class="small">' + esc(where(s) || '-') + '</div><div class="mono small muted">' + esc(r.parent_phone || '') + '</div></td>' +
            '<td style="white-space:nowrap"><strong style="font-size:1.1rem">' + r.pct + '%</strong><div>' + bandBadge(r.level.label) + '</div></td>' +
            '<td style="min-width:11rem">' + statusBadge(g.status || 'Reliable') + (g.reasons && g.reasons[0] ? '<div class="muted small" style="white-space:normal">' + esc(g.reasons[0]) + (g.reasons.length > 1 ? ' (+' + (g.reasons.length - 1) + ' more)' : '') + '</div>' : '') + (g.flags ? '<div class="muted small">' + g.flags + ' pattern flag' + (g.flags === 1 ? '' : 's') + '</div>' : '') + '</td>' +
            '<td class="small"><div style="display:grid;grid-template-columns:repeat(3,max-content);gap:.25rem .3rem">' + (r.sections.length ? r.sections.map((x) => '<span class="badge ' + (x.unreliable ? '' : x.band === 'strong' ? 'ok' : x.band === 'developing' ? 'info' : 'warn') + '" title="' + esc(x.name + ': ' + x.band_text) + '">' + esc(x.code) + ' ' + (x.unreliable ? '?' : x.pct + '%') + '</span>').join('') : '<span class="muted">-</span>') + '</div></td>' +
            '<td class="small"><div style="display:grid;gap:.25rem;justify-items:start"><span>Guide: ' + (g.reviewed ? '<span class="badge ok">Reviewed</span>' : '<span class="badge warn">Open</span>') + '</span><span>Student sees: ' + visBadge(r) + '</span><span>Email: ' +
              (r.emailed_at ? '<span class="badge ok">Sent</span>' : r.email_error ? '<span class="badge bad" title="' + esc(r.email_error) + '">Failed</span>' : '<span class="muted">not sent</span>') + '</span></div></td>' +
            '<td><div style="display:flex;flex-wrap:wrap;gap:.3rem;min-width:8.5rem"><button class="btn small primary" data-guide="' + esc(r.attempt_id) + '">Guide view</button><button class="btn small" data-view="' + esc(r.attempt_id) + '">Report</button>' +
            '<button class="btn small" data-mail="' + esc(r.attempt_id) + '">Email</button><button class="btn small" data-rel="' + esc(r.attempt_id) + '" data-to="' + (r.released ? 'hide' : 'show') + '">' + (r.released ? 'Hide' : 'Release') + '</button></div></td></tr>';
        }).join('') + '</tbody></table></div>';
    } else {
      html = '<div class="table-wrap"><table><thead><tr><th>Student</th><th>School, class</th><th>Parent mobile</th><th>Score</th><th>Level</th><th>Skill areas</th><th>Student sees</th><th>Emailed</th><th></th></tr></thead><tbody>' +
        rows.map((r) => {
          const s = r.student;
          return '<tr><td>' + esc(s.name || mailOf(s)) + '<div class="muted small">' + esc(s.name ? mailOf(s) : '') + '</div></td><td>' + esc(where(s) || '-') + '</td><td class="mono" style="white-space:nowrap">' + esc(r.parent_phone || '-') + '</td>' +
            '<td class="mono" style="white-space:nowrap">' + (Math.round(r.score * 100) / 100) + ' / ' + esc(r.max) + '<div class="muted small">' + r.pct + '%</div></td>' +
            '<td><strong>' + esc(r.level.label) + '</strong></td>' +
            '<td class="small">' + r.sections.map((x) => '<div style="white-space:nowrap">' + esc(x.name) + ' <strong>' + x.pct + '%</strong></div>').join('') + '</td>' +
            '<td>' + visBadge(r) + '</td>' + emailCell(r) +
            '<td style="white-space:nowrap"><button class="btn small" data-view="' + esc(r.attempt_id) + '">View</button> <button class="btn small" data-mail="' + esc(r.attempt_id) + '">Email</button> ' +
            '<button class="btn small" data-rel="' + esc(r.attempt_id) + '" data-to="' + (r.released ? 'hide' : 'show') + '">' + (r.released ? 'Hide' : 'Release') + '</button></td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    el.innerHTML = html;
    $$('[data-guide]', el).forEach((b) => (b.onclick = () => guideModal(b.dataset.guide)));
    $$('[data-view]', el).forEach((b) => (b.onclick = () => viewReport(R.rows.find((r) => r.attempt_id === b.dataset.view))));
    $$('[data-rel]', el).forEach((b) => (b.onclick = () => App.busy(b, () => setReleased([b.dataset.rel], b.dataset.to === 'show'))));
    $$('[data-mail]', el).forEach((b) => (b.onclick = () => emailModal([b.dataset.mail])));
  }

  async function setReleased(ids, released) {
    try {
      const r = await api('releaseReports', { assessment_id: E.id, attempt_ids: ids || [], released: released });
      toast(r.updated + ' report' + (r.updated === 1 ? '' : 's') + (released ? ' released to students.' : ' hidden again.'));
      await loadReports();
      return true;
    } catch (e) { toast(e.message, true); return false; }
  }

  function confirmRelease(ids, released) {
    const n = R ? R.rows.length : 0;
    App.modal.open({
      title: released ? 'Release all reports?' : 'Hide all reports?',
      body: released
        ? '<p>Every finished student (' + n + ') will be able to open their full report from their assessments list.</p>'
        : '<p>Reports that were released go back to being governed by the setting above (' + esc(MODE_NAME[E.result_visibility]) + ').</p>',
      actions: [
        { label: 'Cancel', onClick: () => App.modal.close() },
        { label: released ? 'Release all' : 'Hide all', kind: 'primary', onClick: (b) => App.busy(b, async () => { if (await setReleased(ids, released)) App.modal.close(); }) }
      ]
    });
  }

  // ---------- emailing reports ----------
  const MAIL_DEFAULT = 'Thank you for taking part in the AI Skill Assessment. Here is the report for {name}.';

  /** The one-line status under the automatic emailing switch. */
  function drawAutoStatus() {
    const el = $('#em-auto-status');
    if (!el) return;
    const q = R.email_quota, pend = R.email_pending || 0, auto = R.auto_email;
    const stuck = R.rows.filter((r) => !r.emailed_at && r.email_tries >= (R.email_max_tries || 3)).length;
    let t = '', bad = false;
    if (q === null) { t = 'Email is not set up yet. In the Apps Script editor, run the authorize function once, then press Refresh.'; bad = true; }
    else if (auto) {
      if (!pend) t = 'On. Every finished report has been emailed. New ones go out within about a minute of being marked.';
      else if (q <= 0) t = 'On. Today\'s daily limit is used up. ' + pend + ' report' + (pend === 1 ? ' is' : 's are') + ' waiting and will go out automatically after the limit resets.';
      else t = 'On. ' + pend + ' report' + (pend === 1 ? ' is' : 's are') + ' waiting and being sent now (up to 15 a minute).' + (pend > q ? ' The daily limit allows ' + q + ' more today; the other ' + (pend - q) + ' will follow automatically after it resets.' : '');
    } else {
      t = pend ? 'Off. ' + pend + ' report' + (pend === 1 ? ' is' : 's are') + ' not emailed yet. Use Email reports to send ' + (pend === 1 ? 'it' : 'them') + '.' + (q !== null && pend > q ? ' The daily limit allows ' + q + ' more today.' : '') : 'Off. Every finished report has been emailed.';
    }
    if (stuck) t += ' ' + stuck + ' could not be emailed after several tries (see the Emailed column).';
    el.textContent = t; el.style.color = bad ? 'var(--bad)' : '';
  }

  /** Switch automatic emailing on (after a confirmation) or off. */
  function toggleAuto(box) {
    const want = box.checked;
    const apply = async (b) => {
      try {
        const r = await api('setAutoEmail', { assessment_id: E.id, enabled: want });
        R.auto_email = r.auto_email; R.email_quota = r.quota;
        toast(want ? 'Automatic emailing is on.' + (r.sent_now ? ' ' + r.sent_now + ' sent so far.' : '') : 'Automatic emailing is off.');
      } catch (e) { box.checked = !want; toast(e.message, true); }
      await loadReports();
    };
    if (!want) { apply(); return; }
    const pend = R.email_pending || 0, q = R.email_quota;
    box.checked = false;   // only tick it once the admin confirms
    App.modal.open({
      title: 'Turn on automatic emailing?',
      body: '<p>Every participant\'s report will be emailed as soon as it has been marked, to the parent\'s email address typed at the start, from the account that runs this system. Nobody has to press a button.</p>' +
        '<p>' + (pend ? '<strong>' + pend + ' finished report' + (pend === 1 ? ' has' : 's have') + ' not been emailed yet</strong> and will be sent now (up to 15 a minute).' : 'No finished report is waiting right now.') + '</p>' +
        (q !== null && pend > q ? '<p style="color:var(--warn)">Google\'s daily limit leaves room for ' + q + ' more today. The other ' + (pend - q) + ' will wait and go out automatically after the limit resets.</p>' : '') +
        '<p class="muted small">Emails cannot be taken back. You can switch this off at any time, and send a test to yourself first from Email reports.</p>',
      actions: [
        { label: 'Cancel', onClick: () => App.modal.close() },
        { label: 'Turn on', kind: 'primary', onClick: (b) => App.busy(b, async () => { box.checked = true; await apply(); App.modal.close(); }) }
      ]
    });
  }

  /** Edit the opening message used by automatic emails (and offered when sending by hand). */
  function editEmailMessage() {
    const body = App.modal.open({
      title: 'Opening message',
      body: '<p class="muted small" style="margin-top:0">This appears at the top of every report email. {name}, {class} and {school} are filled in for each student.</p>' +
        '<div class="field"><textarea id="em-text" rows="4" maxlength="600">' + esc(R.email_message || MAIL_DEFAULT) + '</textarea></div><p id="em-text-err" class="error" role="alert" hidden></p>',
      actions: [
        { label: 'Cancel', onClick: () => App.modal.close() },
        { label: 'Use the standard message', onClick: (b) => App.busy(b, async () => { try { await api('setAutoEmail', { assessment_id: E.id, message: '' }); R.email_message = ''; toast('Standard message restored.'); App.modal.close(); } catch (e) { const x = $('#em-text-err', body); x.textContent = e.message; x.hidden = false; } }) },
        { label: 'Save', kind: 'primary', onClick: (b) => App.busy(b, async () => {
          try { const r = await api('setAutoEmail', { assessment_id: E.id, message: $('#em-text', body).value }); R.email_message = r.email_message; toast('Opening message saved.'); App.modal.close(); }
          catch (e) { const x = $('#em-text-err', body); x.textContent = e.message; x.hidden = false; }
        }) }
      ]
    });
  }

  /** ids: attempt ids to email, or null to choose from the options in the window. */
  function emailModal(only) {
    if (!R) return;
    const rows = R.rows, unsent = rows.filter((r) => !r.emailed_at), shown = filteredRows(), quota = R.email_quota;
    const options = only
      ? [['ids', only.length === 1 ? 'This report only' : only.length + ' selected reports']]
      : [['unsent', 'Reports not emailed yet (' + unsent.length + ')'], ['all', 'Every report (' + rows.length + '), including ones already emailed']]
        .concat(repFilter.trim() ? [['shown', 'Students shown in the table (' + shown.length + ')']] : []);
    let armed = false, done = false;
    const pick = () => {
      const v = ($('input[name=em-who]:checked', body) || {}).value;
      const list = v === 'ids' ? rows.filter((r) => only.indexOf(r.attempt_id) >= 0) : v === 'all' ? rows : v === 'shown' ? shown : unsent;
      return list.slice().sort((x, y) => (x.submitted_at || 0) - (y.submitted_at || 0)).map((r) => r.attempt_id);   // earliest finishers first
    };
    const quotaLine = quota === null
      ? '<p class="error small">Email is not set up yet. In the Apps Script editor, run the <strong>authorize</strong> function once, then reopen this window.</p>'
      : '<p class="muted small">This account can still send <strong>' + quota + '</strong> emails today (Google\'s daily limit).</p>';
    const body = App.modal.open({
      title: 'Email reports', wide: true,
      body: (R.auto_email ? '<p class="small" style="margin-top:0"><span class="badge info">Automatic emailing is on</span> New reports go out by themselves. Use this window to resend a report or to send to particular people.</p>' : '') +
        '<p class="muted small" style="margin-top:0">Each student\'s report goes to the parent\'s email address typed at the start, with the student\'s name and their own report. The parent mobile number is never included. Replies go to your address.</p>' +
        '<div class="field"><label>Send to</label>' + options.map((o, i) => '<label class="check" style="margin-bottom:.35rem"><input type="radio" name="em-who" value="' + o[0] + '"' + (i === 0 ? ' checked' : '') + '> ' + esc(o[1]) + '</label>').join('') + '</div>' +
        '<div class="field"><label for="em-msg">Opening message</label><textarea id="em-msg" rows="3" maxlength="600">' + esc(R.email_message || MAIL_DEFAULT) + '</textarea>' +
        '<p class="hint">{name}, {class} and {school} are filled in for each student. Leave it empty to use the standard message.</p></div>' +
        quotaLine + '<p id="em-note" class="small" style="color:var(--warn)"></p><p id="em-status" class="small" role="status" aria-live="polite"></p><div id="em-fail"></div>',
      actions: [
        { label: 'Close', onClick: () => App.modal.close() },
        { label: 'Send a test to me', onClick: (b) => App.busy(b, async () => {
          if (done) return say('Close this window and open it again to send more.', true);
          const ids = pick(); if (!ids.length) return say('Nothing to send.', true);
          try { const r = await api('emailReports', { assessment_id: E.id, attempt_ids: ids.slice(0, 1), message: $('#em-msg', body).value, test: true });
            R.email_quota = r.quota_left; say(r.sent ? 'Test email sent to ' + (App.user.email || 'you') + '. Check your inbox (and spam).' : 'The test email could not be sent: ' + (r.failed[0] ? r.failed[0].error : 'unknown error'), !r.sent);
          } catch (e) { say(e.message, true); }
        }) },
        { label: 'Send emails', kind: 'primary', onClick: (b) => App.busy(b, async () => {
          if (done) return say('Close this window and open it again to send more.', true);
          let ids = pick(), n = ids.length, later = 0;
          const cap = R.email_quota;
          if (!n) return say('There is nobody to send to.', true);
          if (cap !== null && cap <= 0) return say('No emails are left today for this account. Reports that are not emailed yet stay in the list: send them after the daily limit resets, or turn on automatic emailing and they will go out by themselves.', true);
          if (cap !== null && n > cap) { later = n - cap; ids = ids.slice(0, cap); n = cap; }   // send what the limit allows, leave the rest unsent
          if (!armed) {
            armed = true;
            return say('This will send ' + n + ' email' + (n === 1 ? '' : 's') + (later ? '. Google\'s daily limit leaves room for ' + cap + ' today, so the other ' + later + ' stay under "not emailed yet" and can be sent after the limit resets' : '') + '. Press "Send emails" again to confirm. Sent emails cannot be taken back.');
          }
          armed = false; let sent = 0, failed = [];
          try {
            for (let i = 0; i < ids.length; i += 25) {
              say('Sending ' + Math.min(i + 25, n) + ' of ' + n + '...');
              const r = await api('emailReports', { assessment_id: E.id, attempt_ids: ids.slice(i, i + 25), message: $('#em-msg', body).value });
              sent += r.sent; failed = failed.concat(r.failed); R.email_quota = r.quota_left;
            }
          } catch (e) { failed.push({ email: '', error: e.message }); }
          say('Sent ' + sent + ' of ' + n + (failed.length ? '. ' + failed.length + ' could not be sent.' : '.') + ' To send to anyone else, close this window and open it again.', failed.length > 0);
          // the counts above are out of date now, so lock the send buttons rather than risk emailing someone twice
          done = true;
          setTimeout(() => $$('#modal-foot button', document).forEach((x, i) => { if (i > 0) x.disabled = true; }), 60);
          if (failed.length) $('#em-fail', body).innerHTML = '<div class="table-wrap"><table><thead><tr><th>Email</th><th>Problem</th></tr></thead><tbody>' + failed.map((f) => '<tr><td>' + esc(f.email || '-') + '</td><td>' + esc(f.error) + '</td></tr>').join('') + '</tbody></table></div>';
          loadReports();
        }) }
      ]
    });
    const say = (m, bad) => { const el = $('#em-status', body); el.textContent = m; el.className = 'small' + (bad ? ' error' : ''); };
    // tell the admin before they press anything when the choice is bigger than today's limit
    const note = () => {
      const n = pick().length, cap = R.email_quota, el = $('#em-note', body);
      el.textContent = cap !== null && n > cap ? (cap > 0 ? 'You chose ' + n + ' but the daily limit allows ' + cap + ' more today. The first ' + cap + ' to finish will be sent; the other ' + (n - cap) + ' will wait.' : 'The daily limit is used up. Nothing more can be sent until it resets.') : '';
    };
    note(); body.addEventListener('change', note);
    body.addEventListener('change', () => { armed = false; });
    body.addEventListener('input', () => { armed = false; });
    if (quota === null) $$('#modal-foot button.primary, #modal-foot button:nth-child(2)').forEach((x) => (x.disabled = true));
  }

  // ---------- AI readiness: guide view, status, acceptance test ----------
  const bandBadge = (band, unreliable) => '<span class="badge ' + (unreliable ? '' : band === 'Strong' ? 'ok' : band === 'Developing' ? 'info' : 'warn') + '">' + esc(unreliable ? '?' : band) + '</span>';
  const statusBadge = (st) => '<span class="badge ' + (st === 'Reliable' ? 'ok' : st === 'Provisional' ? 'warn' : 'bad') + '">' + esc(st) + '</span>';

  /** One student's guide view: every result, flag and answer, and the guide's own plan and note. */
  async function guideModal(attemptId) {
    let g;
    try { g = await api('getGuideView', { assessment_id: E.id, attempt_id: attemptId }); } catch (e) { return toast(e.message, true); }
    const s = g.student, where = [s.grade ? (/^\d+$/.test(s.grade) ? 'Class ' + s.grade : s.grade) : '', s.school].filter(Boolean).join(', ');
    const sv = g.guide || {};
    const topicsPicked = (sv.topics && sv.topics.length ? sv.topics : g.auto_topics.map((t) => t.no));
    const rowT = (label, o, cls) => '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + label + '</td><td class="mono">' + o.score + ' / ' + o.max + '</td><td class="mono">' + o.pct + '%</td><td>' + bandBadge(o.band, o.unreliable) + '</td></tr>';
    const byCode = {};
    g.areas.forEach((a) => { byCode[a.code] = a; });
    const resultRows = rowT('<strong>Overall AI readiness</strong>', g.overall) + g.groups.map((gr) => rowT('<strong>' + esc(gr.name) + '</strong>', gr) +
      gr.areas.map((c) => rowT('&nbsp;&nbsp;&nbsp;' + esc(byCode[c].name) + (byCode[c].unreliable ? ' <span class="muted small">(unanswered items)</span>' : ''), byCode[c])).join('')).join('') +
      (g.core ? rowT('Core reasoning', g.core) + rowT('Advanced reasoning', g.adv) : '');
    const ck = g.checks;
    const flagList = [];
    const F = g.flags, FT = g.flagText || {};
    const addFlag = (code, extra) => flagList.push('<li><strong>' + code + ' ' + esc((FT[code] || {}).name || '') + '</strong>' + (extra ? ': ' + esc(extra) : '') + '<div class="muted small">' + esc((FT[code] || {}).means || '') + ' <em>What to do:</em> ' + esc((FT[code] || {}).do || '') + '</div></li>');
    if (F.P1) addFlag('P1', 'Core ahead of Advanced by ' + g.gap); if (F.P2) addFlag('P2', 'Advanced ahead of Core by ' + (-g.gap));
    if (F.P3.length) addFlag('P3', F.P3.join(', ')); if (F.P4.length) addFlag('P4', F.P4.join(', ')); if (F.P5.length) addFlag('P5', F.P5.join(', ')); if (F.P6.length) addFlag('P6', F.P6.join(', '));
    if (F.P7 !== 'None') addFlag('P7', F.P7); if (F.P8 !== 'No') addFlag('P8', F.P8);
    const guidance = Object.keys(g.guidance || {}).map((c) => { const x = g.guidance[c]; return '<details style="margin:.3rem 0"><summary><strong>' + esc(x.name) + '</strong> ' + bandBadge(x.band) + '</summary>' + (x.text ?
      '<p class="small"><strong>What it may mean:</strong> ' + esc(x.text.means) + '</p><p class="small"><strong>What to say:</strong> ' + esc(x.text.say) + '</p><p class="small"><strong>Recommended next steps:</strong> ' + esc(x.text.next) + '</p><p class="small"><strong>Check the questions:</strong> ' + esc(x.text.check) + '</p>' : '') + '</details>'; }).join('');
    const sugg = (label, items) => items.length ? '<div class="small muted" style="margin:.1rem 0 .5rem">Suggestions: ' + items.map((t, i) => '<button type="button" class="btn small ghost" data-use="' + label + '" data-i="' + i + '" title="' + esc(t) + '">Use: ' + esc(t.length > 48 ? t.slice(0, 46) + '...' : t) + '</button>').join(' ') + '</div>' : '';
    const needsCode = g.areas.filter((a) => g.ranking.needs.indexOf(a.name) >= 0).map((a) => a.code), strongCode = g.areas.filter((a) => g.ranking.strongest.indexOf(a.name) >= 0).map((a) => a.code);
    // suggestions come from the guideline's own "recommended next steps" for the student's band in each area
    const stepsFor = (codes) => codes.map((c) => g.guidance[c] && g.guidance[c].text && g.guidance[c].text.next).filter(Boolean);
    const monthSug = stepsFor(needsCode), stretchSug = stepsFor(strongCode);
    const ta = (id, label, v, sg, hint) => '<div class="field"><label for="' + id + '">' + label + '</label><textarea id="' + id + '" rows="2" maxlength="600">' + esc(v || '') + '</textarea>' + (hint ? '<p class="hint">' + hint + '</p>' : '') + sg + '</div>';

    const body = App.modal.open({
      title: 'Guide view: ' + (s.name || mailOf(s)), wide: true,
      body: '<div class="row" style="margin-bottom:.3rem"><div class="grow"><strong>' + esc(s.name || mailOf(s)) + '</strong> <span class="muted small">' + esc(where) + '</span></div>' + statusBadge(g.status) + '</div>' +
        '<p class="small muted" style="margin:.1rem 0 .4rem">Time taken ' + (g.minutes === null ? 'unknown' : g.minutes + ' min') + '. Items answered ' + g.position.answered + ' of ' + g.answers.length + '. Most-used on-screen position: ' + g.position.mostUsed + ' of ' + g.position.answered + '.</p>' +
        (g.reasons.length ? '<div class="section-box" style="margin-bottom:.6rem"><strong class="small">Why the status is ' + esc(g.status) + '</strong><ul class="small" style="margin:.3rem 0 0;padding-left:1.1rem">' + g.reasons.map((x) => '<li>' + esc(x) + '</li>').join('') +
          (g.similar && g.similar.length ? '<li>Similar answers to: ' + g.similar.map((x) => esc(x.with) + ' (' + x.same + ' of ' + g.answers.length + ' the same)').join(', ') + '. Do not accuse anyone: ask each student to explain two answers.</li>' : '') + '</ul></div>' : '') +
        '<h3 style="margin:.8rem 0 .3rem">Results</h3><div class="table-wrap"><table><thead><tr><th>Area</th><th>Score</th><th>%</th><th>Band</th></tr></thead><tbody>' + resultRows + '</tbody></table></div>' +
        '<p class="small muted" style="margin:.4rem 0">Consistency checks: items added one by one ' + ck.a + ', three groups ' + ck.b + ', Core + Advanced ' + ck.c + '. ' + (ck.ok ? 'All equal.' : '<strong class="error">They differ: the report is not issued.</strong>') + (g.core ? ' Thinking gap (Core minus Advanced): ' + g.gap + ', ' + esc(g.gapLabel) + '.' : '') + '</p>' +
        '<p class="small" style="margin:.2rem 0"><strong>Strongest:</strong> ' + (g.ranking.even ? 'Even profile (no ranking)' : esc(g.ranking.strongest.join(', ') || 'Not ranked')) + '. <strong>Needs most support:</strong> ' + (g.ranking.even ? 'Even profile' : esc(g.ranking.needs.join(', ') || 'Not ranked')) + '.</p>' +
        '<h3 style="margin:.8rem 0 .3rem">Pattern flags</h3>' + (flagList.length ? '<ul class="small" style="margin:0;padding-left:1.1rem">' + flagList.join('') + '</ul><p class="small muted">Use patterns as questions ("I noticed... is that how it feels?"), never as labels. Flags are for the guide only.</p>' : '<p class="small muted">None apply.</p>') +
        '<h3 style="margin:.8rem 0 .3rem">Topics to revisit <span class="muted small">(items scoring 2 or less). Pick up to 3 for the student report.</span></h3>' +
        (g.revisit.length ? g.revisit.map((t) => '<label class="check" style="margin-bottom:.25rem"><input type="checkbox" class="gv-topic" value="' + t.no + '"' + (topicsPicked.indexOf(t.no) >= 0 ? ' checked' : '') + '> <span><strong>Q' + t.no + '</strong> ' + esc(t.topic) + ' <span class="muted small">(' + esc(t.area) + ', scored ' + t.score + ')</span></span></label>').join('') +
          (sv.topics && sv.topics.length ? '' : '<p class="hint">Ticked by default: two from the area that needs the most support, then one from a stated interest. Change them if you like.</p>') : '<p class="small muted">Nothing scored 2 or less.</p>') +
        '<h3 style="margin:.8rem 0 .3rem">Experience and interest (Q19) and goal (Q20)</h3><div class="table-wrap"><table><thead><tr><th>Activity</th><th>Area</th><th>Experience</th><th>Wants to learn more</th></tr></thead><tbody>' +
        g.q19.map((q) => '<tr><td>' + esc(q.label) + '</td><td>' + esc(q.area) + '</td><td>' + (q.known ? ['Never (0)', 'A little (1)', 'Many times (2)'][q.exp] : '<span class="muted">Not known</span>') + '</td><td>' + (q.want ? 'Yes' : 'No') + '</td></tr>').join('') + '</tbody></table></div>' +
        '<p class="small" style="margin:.5rem 0 .2rem"><strong>Goal as typed:</strong> ' + (g.q20.trim() ? esc(g.q20) : '<span class="muted">Blank. Use Q19 and the conversation instead.</span>') + '</p>' +
        '<div class="grid2"><div class="field"><label for="gv-theme">Goal theme</label><select id="gv-theme"><option value="">Not set</option>' + g.themes.map((t) => '<option' + (sv.theme === t ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select></div>' +
        '<div class="field"><label for="gv-depth">Depth</label><select id="gv-depth"><option value="">Not set</option>' + g.depths.map((t) => '<option' + (sv.depth === t ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select></div></div>' +
        (guidance ? '<h3 style="margin:.8rem 0 .3rem">Guidance for the areas to talk about</h3>' + guidance : '') +
        '<h3 style="margin:.8rem 0 .3rem">Action plan and note (shown to the student)</h3>' +
        ta('gv-month', 'This month', sv.plan && sv.plan.month, sugg('month', monthSug), 'One small, doable action.') + ta('gv-stretch', 'Stretch goal', sv.plan && sv.plan.stretch, sugg('stretch', stretchSug)) +
        ta('gv-habit', 'Habit', sv.plan && sv.plan.habit, '') +
        '<div class="field"><label for="gv-note">Guide\'s note</label><textarea id="gv-note" rows="3" maxlength="1200">' + esc(sv.note || '') + '</textarea><p class="hint">Start with a real strength. Never say "weak", "low" or "failed". Do not compare the student with others.</p></div>' +
        '<details style="margin-top:.6rem"><summary><strong>Every answer</strong> <span class="muted small">(option chosen, points, what it shows)</span></summary><div class="table-wrap" style="margin-top:.4rem"><table><thead><tr><th>Q</th><th>Area</th><th>Level</th><th>Option chosen</th><th>Pts</th><th>Rating</th><th>What it shows</th></tr></thead><tbody>' +
        g.answers.map((a) => '<tr><td>' + a.no + '</td><td>' + esc(a.dim) + '</td><td>' + esc(a.lvl || '') + '</td><td>' + (a.answered ? esc((a.chosen || '') + ') ' + a.option) + '<div class="muted small">on screen position ' + a.pos + '</div>' : '<span class="muted">Unanswered</span>') + '</td><td class="mono">' + a.score + '</td><td>' + esc(a.rating) + '</td><td class="small">' + esc(a.shows) + '</td></tr>').join('') + '</tbody></table></div></details>' +
        (sv.at ? '<p class="small muted" style="margin-top:.6rem">Last saved ' + esc(fmtDate(sv.at)) + (sv.by ? ' by ' + esc(sv.by) : '') + (sv.reviewed ? '. Marked as reviewed.' : '.') + '</p>' : '') + '<p id="gv-err" class="error" role="alert" hidden></p>',
      actions: [
        { label: 'Close', onClick: () => App.modal.close() },
        { label: 'Save', onClick: (b) => App.busy(b, () => saveGuide(false)) },
        { label: 'Save and mark reviewed', kind: 'primary', onClick: (b) => App.busy(b, () => saveGuide(true)) }
      ]
    });
    const picks = () => $$('.gv-topic', body).filter((x) => x.checked).map((x) => +x.value);
    $$('.gv-topic', body).forEach((c) => (c.onchange = () => { if (picks().length > 3) { c.checked = false; toast('Pick at most 3 topics.', true); } }));
    $$('[data-use]', body).forEach((b) => (b.onclick = () => { const list = b.dataset.use === 'month' ? monthSug : stretchSug, t = $(b.dataset.use === 'month' ? '#gv-month' : '#gv-stretch', body); t.value = list[+b.dataset.i]; }));
    async function saveGuide(reviewed) {
      const err = $('#gv-err', body); err.hidden = true;
      try {
        await api('saveGuideData', { assessment_id: E.id, attempt_id: attemptId, topics: picks(), theme: $('#gv-theme', body).value, depth: $('#gv-depth', body).value,
          plan: { month: $('#gv-month', body).value, stretch: $('#gv-stretch', body).value, habit: $('#gv-habit', body).value }, note: $('#gv-note', body).value, reviewed: reviewed });
        toast(reviewed ? 'Saved and marked as reviewed.' : 'Saved.'); App.modal.close(); loadReports();
      } catch (e) { err.textContent = e.message; err.hidden = false; }
    }
  }

  /** Runs the pack's three acceptance tests and shows every check next to its expected value. */
  async function acceptanceModal() {
    App.modal.open({ title: 'Acceptance test', wide: true, body: '<p class="muted">Running the three tests from the assessment pack on the questions this assessment uses...</p>', actions: [{ label: 'Close', onClick: () => App.modal.close() }] });
    let r;
    try { r = await api('runAcceptance', { assessment_id: E.id }); } catch (e) { $('#modal-body').innerHTML = '<p class="error">' + esc(e.message) + '</p>'; return; }
    const total = r.tests.reduce((n, t) => n + t.rows.length, 0);
    $('#modal-body').innerHTML = '<p>' + (r.ok ? '<span class="badge ok">All ' + total + ' checks match</span> The scoring gives exactly the results the pack expects. It is safe to run the session.'
        : '<span class="badge bad">' + r.mismatches + ' check' + (r.mismatches === 1 ? '' : 's') + ' differ</span> <strong>Do not run a session until this is fixed.</strong> Check that the questions and their points have not been changed.') + '</p>' +
      r.tests.map((t) => '<details' + (t.rows.some((x) => !x.ok) ? ' open' : '') + ' style="margin:.4rem 0"><summary><strong>' + esc(t.name) + '</strong> ' + (t.rows.every((x) => x.ok) ? '<span class="badge ok">' + t.rows.length + ' of ' + t.rows.length + ' OK</span>' : '<span class="badge bad">' + t.rows.filter((x) => !x.ok).length + ' differ</span>') + '</summary>' +
        '<div class="table-wrap"><table><thead><tr><th>Check</th><th>Platform result</th><th>Pack expects</th><th></th></tr></thead><tbody>' + t.rows.map((x) => '<tr><td>' + esc(x.check) + '</td><td>' + esc(x.got) + '</td><td>' + esc(x.expected) + '</td><td>' + (x.ok ? '<span class="badge ok">OK</span>' : '<span class="badge bad">Differs</span>') + '</td></tr>').join('') + '</tbody></table></div></details>').join('');
  }

  function viewReport(r) {
    if (!r) return;
    window.Report.ensureStyle();
    App.modal.open({
      title: (r.student.name || mailOf(r.student)), wide: true, body: window.Report.html(r),
      actions: [
        { label: 'Close', onClick: () => App.modal.close() },
        { label: r.released ? 'Hide from student' : 'Release to student', onClick: (b) => App.busy(b, async () => { if (await setReleased([r.attempt_id], !r.released)) App.modal.close(); }) },
        { label: 'Download as PDF', kind: 'primary', onClick: () => window.Report.print([r], (r.student.name || 'Student') + ' - report') }
      ]
    });
  }

  function downloadReadinessSummary(rows) {
    const areaNames = [];
    rows.forEach((r) => r.sections.forEach((x) => { if (areaNames.indexOf(x.name) < 0) areaNames.push(x.name); }));
    const cols = [['name', 'Name'], ['email', 'Email'], ['school', 'School'], ['grade', 'Class'], ['parent_phone', 'Parent mobile'], ['pct', 'Overall %'], ['band', 'Overall band'], ['status', 'Result status'], ['reasons', 'Status reasons']]
      .concat([['g0', 'Understanding AI %'], ['g1', 'Working with AI %'], ['g2', 'Applying AI Responsibly %']]).concat(areaNames.map((n, i) => ['a' + i, n + ' %']).concat(areaNames.map((n, i) => ['b' + i, n + ' band'])))
      .concat([['core', 'Core reasoning %'], ['adv', 'Advanced reasoning %'], ['gap', 'Thinking gap'], ['strong', 'Strongest'], ['needs', 'Needs most support'], ['flags', 'Pattern flags'], ['reviewed', 'Guide reviewed'], ['visible', 'Released to student'], ['emailed', 'Emailed']]);
    const data = rows.map((r) => {
      const g = r.guide_summary || {}, o = { name: r.student.name, email: mailOf(r.student), school: r.student.school, grade: r.student.grade, parent_phone: r.parent_phone || '', pct: r.pct, band: r.level.label,
        status: g.status, reasons: (g.reasons || []).join('; '), core: r.reasoning ? r.reasoning.core.pct : '', adv: r.reasoning ? r.reasoning.adv.pct : '', gap: r.reasoning ? r.reasoning.label : '', strong: r.strengths.join('; '), needs: r.focus.join('; '),
        flags: g.flags || 0, reviewed: g.reviewed ? 'Yes' : 'No', visible: r.released ? 'Yes' : 'No', emailed: r.emailed_at ? new Date(r.emailed_at).toISOString().slice(0, 16).replace('T', ' ') : '' };
      (r.groups || []).forEach((gr, i) => { o['g' + i] = gr.pct; });
      r.sections.forEach((x) => { const i = areaNames.indexOf(x.name); o['a' + i] = x.unreliable ? '' : x.pct; o['b' + i] = x.band_text; });
      return o;
    });
    const slug = (R.assessment.title || 'assessment').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
    App.download(slug + '-readiness-summary.csv', toCsv(cols, data));
  }

  function downloadSummary() {
    const rows = filteredRows();
    if (!rows.length) return toast('No reports yet.', true);
    if (R.readiness) return downloadReadinessSummary(rows);
    const names = [];
    rows.forEach((r) => r.sections.forEach((s) => { if (names.indexOf(s.name) < 0) names.push(s.name); }));
    const cols = [['name', 'Name'], ['email', 'Email'], ['school', 'School'], ['grade', 'Class'], ['parent_phone', 'Parent mobile'], ['score', 'Score'], ['max', 'Out of'], ['pct', 'Percent'], ['level', 'Readiness level']]
      .concat(names.map((n, i) => ['s' + i, n + ' %'])).concat([['strengths', 'Strengths'], ['focus', 'Skills to build'], ['visible', 'Released to student'], ['emailed', 'Emailed'], ['email_error', 'Email problem']]);
    const data = rows.map((r) => {
      const o = { name: r.student.name, email: mailOf(r.student), school: r.student.school, grade: r.student.grade || r.student.designation, parent_phone: r.parent_phone || '', score: Math.round(r.score * 100) / 100, max: r.max, pct: r.pct, level: r.level.label,
        strengths: r.strengths.join('; '), focus: r.focus.join('; '), visible: r.released ? 'Yes' : 'No', emailed: r.emailed_at ? new Date(r.emailed_at).toISOString().slice(0, 16).replace('T', ' ') : '', email_error: r.emailed_at ? '' : (r.email_error || '') };
      r.sections.forEach((s) => { o['s' + names.indexOf(s.name)] = s.pct; });
      return o;
    });
    const slug = (R.assessment.title || 'assessment').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
    App.download(slug + '-readiness-summary.csv', toCsv(cols, data));
  }

  // ---------- CSV export ----------
  const csvCell = (v) => {
    if (typeof v === 'number') return String(v);
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop Excel treating text as a formula
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const toCsv = (cols, rows) => '\uFEFF' + [cols.map((c) => c[1]).join(',')].concat(
    rows.map((r) => cols.map((c) => csvCell(r[c[0]])).join(','))).join('\r\n');

  async function exportCsv(kind) {
    try {
      const r = await api('exportResults', { assessment_id: E.id, kind: kind === 'questions' ? 'questions' : 'all' });
      const slug = (r.title || 'assessment').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
      const when = (ms) => (ms ? new Date(ms).toLocaleString() : '');
      const pct = (s, m) => (m > 0 ? Math.round(s / m * 1000) / 10 : '');
      const who = [['email', 'Email'], ['name', 'Name'], ['school', 'School'], ['grade', 'Class'], ['parent_phone', 'Parent mobile'], ['designation', 'Designation'], ['attempt_no', 'Attempt']];
      if (kind === 'scores') {
        if (!r.scores.length) return toast('No attempts yet.', true);
        // one block of columns per section, plus one per level, built from whatever the papers contain
        const names = [];
        r.scores.forEach((x) => (x.sections || []).forEach((s) => { if (names.indexOf(s.name) < 0) names.push(s.name); }));
        const secCols = [];
        names.forEach((n, i) => secCols.push(['s' + i + '_score', n + ' score'], ['s' + i + '_max', n + ' out of'], ['s' + i + '_pct', n + ' %']));
        const lvlCols = [];
        ['easy', 'medium', 'hard'].forEach((l) => lvlCols.push(['l_' + l + '_score', App.levelName(l) + ' score'], ['l_' + l + '_max', App.levelName(l) + ' out of']));
        const rows = r.scores.map((x) => {
          const o = Object.assign({}, x, { started: when(x.started), submitted: when(x.submitted) });
          (x.sections || []).forEach((s) => {
            const i = names.indexOf(s.name);
            o['s' + i + '_score'] = s.score; o['s' + i + '_max'] = s.max; o['s' + i + '_pct'] = pct(s.score, s.max);
          });
          if (x.levels) ['easy', 'medium', 'hard'].forEach((l) => { o['l_' + l + '_score'] = x.levels[l].score; o['l_' + l + '_max'] = x.levels[l].max; });
          return o;
        });
        App.download(slug + '-scores.csv', toCsv(who.concat([
          ['status', 'Status'], ['submit_reason', 'Submitted by'], ['started', 'Started'], ['submitted', 'Submitted at'],
          ['violations', 'Violations'], ['flags', 'Flags'],
          ['auto_score', 'MCQ total score'], ['auto_max', 'MCQ total out of'], ['auto_percent', 'MCQ total %']
        ], secCols, lvlCols, [['total_marks', 'Marks in whole paper'], ['written_questions', 'Written questions']]), rows));
      } else if (kind === 'questions') {
        if (!r.questions.length) return toast('No submitted attempts yet.', true);
        App.download(slug + '-question-wise-marks.csv', toCsv(who.concat([
          ['section', 'Section'], ['question_id', 'Question ID'], ['level', 'Level'], ['marks', 'Marks'], ['question', 'Question'],
          ['given', 'Answer given'], ['given_text', 'Answer given (text)'], ['correct', 'Correct answer'], ['correct_text', 'Correct answer (text)'],
          ['result', 'Result'], ['score', 'Marks earned'], ['reasoning', 'Reasoning']
        ]), r.questions.map((x) => Object.assign({}, x, { level: App.levelName(x.level) }))));
      } else {
        if (!r.written.length) return toast('No written answers yet.', true);
        App.download(slug + '-written-answers.csv', toCsv(who.concat([
          ['section', 'Section'], ['question_id', 'Question ID'],
          ['type', 'Type'], ['topic', 'Topic'], ['difficulty', 'Level'], ['marks', 'Max marks'], ['question', 'Question'],
          ['rubric', 'Rubric'], ['model_answer', 'Model answer'], ['answer', 'Candidate answer']
        ]), r.written.map((x) => Object.assign({}, x, { difficulty: App.levelName(x.difficulty) }))));
      }
    } catch (e) { toast(e.message, true); }
  }

  // ---------- rule check and preview ----------
  const ruleText = (r) => r.count + ' x ' + (r.type === 'any' ? 'any type' : TYPES[r.type]) + (r.topic ? ' in ' + r.topic : '') +
    (r.tag ? ', tagged ' + r.tag : '') + (r.difficulty !== 'any' ? ', ' + App.levelName(r.difficulty) : '');

  async function checkRules() {
    clearError();
    try {
      const r = await api('checkRules', { sections: sectionsPayload() });
      $('#check-out').innerHTML =
        '<p>' + (r.ok ? '<span class="badge ok">Every rule can be filled</span>' : '<span class="badge bad">Some rules cannot be filled</span>') +
        ' A sample paper has <strong>' + r.totalQuestions + '</strong> questions and <strong>' + r.totalMarks + '</strong> marks.</p>' +
        (r.sections.some((s) => s.rules.some((x) => x.marks_vary))
          ? '<p class="small" style="color:var(--warn)"><strong>Marks can differ between candidates in the sections marked below.</strong> Those rules pick fewer questions than are available, and the questions carry different marks. To give everyone the same total, use every question in that section (set the count to the number available).</p>'
          : '<p class="muted small">Every candidate gets the same marks in each section.</p>') +
        r.sections.map((s) => '<h3 style="margin-top:.8rem">' + esc(s.name) + ' <span class="muted small" style="font-weight:500">' + s.questions + ' question' + (s.questions === 1 ? '' : 's') + ', ' + s.marks + ' marks' +
          (s.rules.some((x) => x.marks_vary) ? ' (varies)' : '') + '</span></h3>' + s.rules.map((rule) => {
          const why = rule.ok ? rule.matching + ' approved questions match'
            : rule.matching < rule.needed ? 'only ' + rule.matching + ' approved questions match'
              : 'matches overlap with other rules, only ' + rule.drawn + ' could be drawn';
          return '<div class="check-result ' + (rule.ok ? 'ok' : 'bad') + '">' + esc(ruleText(rule)) + ' <span class="muted">(' + why + ')</span></div>';
        }).join('')).join('');
    } catch (e) { showError(e.message); }
  }

  async function preview() {
    clearError();
    try {
      const r = await api('previewPaper', { sections: sectionsPayload() });
      const body = '<p>' + (r.ok ? '' : '<span class="badge bad">Some rules could not be filled</span> ') +
        r.totalQuestions + ' questions, ' + r.totalMarks + ' marks. <span class="muted">This is one random draw. Each candidate gets their own.</span></p>' +
        r.sections.map((s) => '<h3>' + esc(s.name) + ' <span class="muted small" style="font-weight:500">' + s.questions.length + ' questions, ' + Math.round(s.questions.reduce((t, q) => t + q.marks, 0) * 100) / 100 + ' marks</span></h3><div class="table-wrap" style="margin-bottom:1rem"><table><thead><tr><th>Type</th><th>Topic</th><th>Level</th><th>Marks</th><th>Question</th></tr></thead><tbody>' +
          (s.questions.map((q) => '<tr><td>' + esc(TYPES[q.type]) + '</td><td>' + esc(q.topic) + '</td><td>' + esc(App.levelName(q.difficulty)) + '</td><td class="mono">' + q.marks + '</td><td class="text-cell"><div class="clamp">' + esc(q.text) + '</div></td></tr>').join('') ||
            '<tr><td colspan="5" class="muted">No questions drawn.</td></tr>') + '</tbody></table></div>').join('');
      App.modal.open({ title: 'Sample paper', wide: true, body: body, actions: [{ label: 'Close', kind: 'primary', onClick: () => App.modal.close() }] });
    } catch (e) { showError(e.message); }
  }

  App.views.assessments = { render: render };
})();
