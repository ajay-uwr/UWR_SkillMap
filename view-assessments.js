/* Assessments: list + builder */
(function () {
  const { $, $$, esc, api, toast, badge, fmtDate } = App;
  const TYPES = App.QTYPES;
  let E = null, topicList = [], tagList = [], attTimer = null, repTimer = null, bank = [], R = null, repFilter = '';

  const DEFAULT_REPORT = () => ({
    title: 'AI Skill Readiness Report', subtitle: '', footer: 'Your expert will go through this report with you and help you plan your next steps.',
    bands: { strong: 70, developing: 40 },
    levels: [
      { min: 0, label: 'Explorer', message: 'You are at the start of your AI journey, and that is a great place to be. You have the curiosity. Now it is about building the basics.', next: 'Try beginner-friendly AI and coding activities. Explore how everyday apps use AI. Join a guided workshop where you build a small project with a team.' },
      { min: 40, label: 'Builder', message: 'You understand the core ideas of AI and you are ready to start building with them.', next: 'Build a small AI project of your own and share it. Work on the skills listed under "Skills to build next". Look at student competitions you could enter with a team.' },
      { min: 70, label: 'Innovator', message: 'You show strong AI readiness. You can connect what you know to real problems and create solutions.', next: 'Take on an advanced project, enter national or international competitions, and start building a portfolio that shows your work.' }
    ]
  });
  const blank = () => ({
    id: null, status: 'draft', title: '', description: '', instructions: '',
    start_time: 0, end_time: 0, duration_min: 60, pass_mark: 50, negative_marking: 0,
    shuffle_questions: true, shuffle_options: true, max_violations: 3, ai_grading: true, human_review_all: false,
    open_enrollment: false, join_code: '', proctoring: 'on', result_visibility: 'manual', report: DEFAULT_REPORT(),
    sections: [{ name: 'Section 1', rules: [newRule()] }], emails: '', attempts_allowed: 1
  });
  function newRule() { return { type: 'mcq', topic: '', tag: '', difficulty: 'any', count: 5 }; }

  function fromServer(a) {
    const e = Object.assign(blank(), a);
    e.sections = a.sections.length ? a.sections : [];
    e.emails = a.assigned.map((x) => x.email).join('\n');
    e.attempts_allowed = a.assigned.length ? a.assigned[0].attempts_allowed : 1;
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
      '<a class="btn primary" href="#/assessments/new">New assessment</a></div>' +
      (list.length ? '<div class="table-wrap"><table><thead><tr><th>Title</th><th>Status</th><th>Window</th><th>Duration</th><th>Sections</th><th>Candidates</th></tr></thead><tbody>' +
        list.map((a) => '<tr class="click" data-id="' + esc(a.id) + '"><td><strong>' + esc(a.title) + '</strong></td><td>' + badge(a.status) + '</td>' +
          '<td>' + (a.start_time ? esc(fmtDate(a.start_time)) + '<div class="muted small">to ' + esc(fmtDate(a.end_time)) + '</div>' : '<span class="muted">Not set</span>') + '</td>' +
          '<td class="mono">' + a.duration_min + ' min</td><td class="mono">' + a.section_count + '</td><td class="mono">' + (a.open_enrollment ? 'Open to all' + (a.assigned_count ? ' + ' + a.assigned_count : '') : a.assigned_count) + '</td></tr>').join('') +
        '</tbody></table></div>'
        : '<div class="panel empty"><p>No assessments yet.</p><a class="btn primary" href="#/assessments/new">Create the first one</a></div>');
    $$('#view tr.click').forEach((tr) => (tr.onclick = () => (location.hash = '#/assessments/' + tr.dataset.id)));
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
      fld('Window closes', '<input type="datetime-local" data-k="end_time" data-t="dt" value="' + App.toLocalInput(E.end_time) + '">', 'Candidates can begin between these two times.') +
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

      '<div class="panel"><fieldset ' + (locked ? 'disabled' : '') + ' style="border:0;padding:0;margin:0"><h3>Open enrollment</h3>' +
      chk('open_enrollment', 'Anyone who signs in with a Google account can take this assessment (no list of emails needed)') +
      '<div class="grid3">' + fld('Join code (optional)', '<div class="row"><input data-k="join_code" id="a-code" maxlength="20" style="text-transform:uppercase" value="' + esc(E.join_code) + '" placeholder="e.g. RYLA26"><button type="button" class="btn small" id="a-gencode">Make one</button></div>',
        'Show this code on the screen or board. Students need it to begin, so only people in your room can start.') + '</div>' +
      '<p class="muted small" style="margin:.2rem 0 0">Students sign in with any Gmail or school account, then enter their name, school and grade once. Each student gets one attempt.</p></fieldset></div>' +

      '<div class="panel"><h3>Candidates</h3><div class="grid2">' +
      fld('Email addresses', '<textarea id="a-emails" rows="6" placeholder="one per line">' + esc(E.emails) + '</textarea>', 'Only @' + esc(App.cfg.ALLOWED_DOMAIN) + ' accounts. People not yet in the system are added as candidates. Not needed when open enrollment is on.') +
      fld('Attempts allowed each', '<input type="number" id="a-attempts" min="1" max="5" value="' + esc(E.attempts_allowed) + '">', 'You can grant a retake later.') + '</div>' +
      '<button class="btn" id="a-savecand"' + (E.id && E.status !== 'archived' ? '' : ' disabled') + '>Save candidates</button>' +
      (E.id ? '' : ' <span class="muted small">Save the draft first.</span>') + '</div>' +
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
    $('#a-emails').oninput = (e) => { E.emails = e.target.value; };
    $('#a-attempts').oninput = (e) => { E.attempts_allowed = e.target.value; };
    const sc = $('#a-savecand'); sc.onclick = () => App.busy(sc, saveCandidates);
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

  const emailList = () => E.emails.split(/[\s,;]+/).filter(Boolean);
  const sectionsPayload = () => E.sections.map((s) => ({ name: s.name, rules: s.rules.map((r) => Object.assign({}, r, { count: Number(r.count) })) }));

  function showError(msg) {
    const el = $('#as-err');
    if (!el) return toast(msg, true);
    el.textContent = msg; el.hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  const clearError = () => { const el = $('#as-err'); if (el) el.hidden = true; };

  /** Saves settings + sections (+ candidates). Returns true on success. */
  async function saveAll() {
    clearError();
    const payload = {
      id: E.id || undefined, title: E.title, description: E.description, instructions: E.instructions,
      start_time: E.start_time || 0, end_time: E.end_time || 0, duration_min: Number(E.duration_min),
      pass_mark: Number(E.pass_mark), negative_marking: Number(E.negative_marking),
      shuffle_questions: E.shuffle_questions, shuffle_options: E.shuffle_options, max_violations: Number(E.max_violations),
      ai_grading: E.ai_grading, human_review_all: E.human_review_all, sections: sectionsPayload(),
      open_enrollment: !!E.open_enrollment, join_code: String(E.join_code || '').trim().toUpperCase(),
      proctoring: E.proctoring === 'off' ? 'off' : 'on', result_visibility: E.result_visibility || 'manual'
    };
    try {
      const hadId = !!E.id;
      const r = await api('saveAssessment', payload);
      E.id = r.id;
      if (hadId || emailList().length) {
        await api('setAssigned', { assessment_id: E.id, emails: emailList(), attempts_allowed: Number(E.attempts_allowed) });
      }
      if (!hadId) { location.hash = '#/assessments/' + E.id; } else { await editorView(E.id); }
      return true;
    } catch (e) { showError(e.message); return false; }
  }

  async function saveCandidates() {
    clearError();
    try {
      const r = await api('setAssigned', { assessment_id: E.id, emails: emailList(), attempts_allowed: Number(E.attempts_allowed) });
      toast(r.total + ' candidate(s) saved' + (r.new_users ? ', ' + r.new_users + ' new account(s) added.' : '.'));
    } catch (e) { showError(e.message); }
  }

  function confirmPublish() {
    App.modal.open({
      title: 'Publish this assessment?',
      body: '<p>Candidates on the list can start between <strong>' + esc(fmtDate(E.start_time)) + '</strong> and <strong>' + esc(fmtDate(E.end_time)) + '</strong>. Settings and question rules are locked once published.</p>',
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
      '<div class="row"><h3 class="grow" style="margin:0">Candidates and attempts</h3>' +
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
    ['manual', 'Hidden until I release it', 'Students only see "Submitted". You release reports one by one (for example during the 1-to-1 session) or all at once.'],
    ['summary', 'Score and level straight away', 'Students see their score and level right after submitting. The full report, with skill areas and next steps, appears when you release it.'],
    ['instant', 'Full report straight away', 'Students see the whole report as soon as it is marked, a few seconds after they submit.']
  ];
  const MODE_NAME = { manual: 'Hidden until released', summary: 'Score and level only, full report on release', instant: 'Full report at once' };

  function drawVisibility() {
    const box = $('#vis-panel');
    if (!box) return;
    const off = E.status === 'archived';
    box.innerHTML = '<h3>Student report</h3>' +
      '<p class="muted small" style="margin-top:0">Each student gets a readiness report: an overall level, a score for each section (skill area) and suggested next steps. You can change when they see it at any time, even while the assessment is running.</p>' +
      MODES.map((m) => '<label class="check" style="display:block;margin-bottom:.55rem"><input type="radio" name="vis" value="' + m[0] + '"' + (E.result_visibility === m[0] ? ' checked' : '') + (off ? ' disabled' : '') + '> <strong>' + esc(m[1]) + '</strong><div class="muted small" style="margin:.1rem 0 0 1.5rem">' + esc(m[2]) + '</div></label>').join('') +
      '<div class="row" style="margin-top:.8rem"><button type="button" class="btn small" id="rs-edit"' + (E.id && !off ? '' : ' disabled') + '>Edit report wording and levels</button>' +
      '<button type="button" class="btn small" id="rs-prev">Preview a sample report</button>' +
      (E.id ? '' : '<span class="muted small">Save the draft first to edit the wording.</span>') + '</div>';
    $$('input[name="vis"]', box).forEach((r) => (r.onchange = async () => {
      E.result_visibility = r.value;
      if (!E.id) return;
      try {
        await api('setResultVisibility', { assessment_id: E.id, mode: r.value });
        toast('Students will now see: ' + MODE_NAME[r.value] + '.');
        if ($('#rep-panel')) loadReports();
      } catch (e) { toast(e.message, true); }
    }));
    $('#rs-edit').onclick = () => reportSettings(JSON.parse(JSON.stringify(E.report || { title: '', subtitle: '', footer: '', bands: { strong: 70, developing: 40 }, levels: [] })));
    $('#rs-prev').onclick = () => previewSample(E.report, null);
  }

  /** A made-up student, so the wording and levels can be judged before anyone sits the assessment. */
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
      title: 'Sample report (made-up student)', wide: true, body: window.Report.html(rep),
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
    return !q ? R.rows : R.rows.filter((r) => [r.student.name, r.student.email, r.student.school, r.student.grade, r.level.label].join(' ').toLowerCase().indexOf(q) >= 0);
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
      '<div class="row" style="margin:.5rem 0"><button class="btn small primary" id="rp-relall"' + (R.rows.length ? '' : ' disabled') + '>Release all to students</button>' +
      '<button class="btn small" id="rp-hideall"' + (R.rows.length ? '' : ' disabled') + '>Hide all again</button>' +
      '<button class="btn small" id="rp-csv"' + (R.rows.length ? '' : ' disabled') + '>Download summary (CSV)</button>' +
      '<button class="btn small" id="rp-pdf"' + (R.rows.length ? '' : ' disabled') + '>Download all reports (PDF)</button></div>' +
      '<div class="field" style="max-width:20rem"><input id="rp-filter" type="search" placeholder="Find a student, school or level" value="' + esc(repFilter) + '" aria-label="Find a student"></div>' +
      '<div id="rp-table"></div>' +
      '<p class="muted small" style="margin-top:.6rem">Reports are built from the auto-marked questions. For a PDF, the print window opens: choose "Save as PDF" as the destination.</p>';

    $('#rp-refresh').onclick = (e) => App.busy(e.target, loadReports);
    $('#rp-csv').onclick = () => downloadSummary();
    $('#rp-pdf').onclick = () => {
      const rows = filteredRows();
      if (!rows.length) return toast('Nothing to print.', true);
      if (rows.length > 40) toast('Preparing ' + rows.length + ' pages. The print window may take a moment.');
      window.Report.ensureStyle();
      window.Report.print(rows, (R.assessment.title || 'Assessment') + ' - reports');
    };
    $('#rp-relall').onclick = () => confirmRelease(null, true);
    $('#rp-hideall').onclick = () => confirmRelease(null, false);
    $('#rp-filter').oninput = (e) => { repFilter = e.target.value; drawReportRows(); };
    drawReportRows();
  }

  function drawReportRows() {
    const rows = filteredRows(), el = $('#rp-table');
    if (!el) return;
    el.innerHTML = rows.length
      ? '<div class="table-wrap"><table><thead><tr><th>Student</th><th>School, grade</th><th>Score</th><th>Level</th><th>Skill areas</th><th>Student sees</th><th></th></tr></thead><tbody>' +
        rows.map((r) => {
          const s = r.student, where = [s.grade ? (/^\d+$/.test(s.grade) ? 'Grade ' + s.grade : s.grade) : '', s.school, s.designation].filter(Boolean).join(', ');
          return '<tr><td>' + esc(s.name || s.email) + '<div class="muted small">' + esc(s.name ? s.email : '') + '</div></td><td>' + esc(where || '-') + '</td>' +
            '<td class="mono" style="white-space:nowrap">' + (Math.round(r.score * 100) / 100) + ' / ' + esc(r.max) + '<div class="muted small">' + r.pct + '%</div></td>' +
            '<td><strong>' + esc(r.level.label) + '</strong></td>' +
            '<td class="small">' + r.sections.map((x) => '<div style="white-space:nowrap">' + esc(x.name) + ' <strong>' + x.pct + '%</strong></div>').join('') + '</td>' +
            '<td>' + visBadge(r) + '</td>' +
            '<td style="white-space:nowrap"><button class="btn small" data-view="' + esc(r.attempt_id) + '">View</button> ' +
            '<button class="btn small" data-rel="' + esc(r.attempt_id) + '" data-to="' + (r.released ? 'hide' : 'show') + '">' + (r.released ? 'Hide' : 'Release') + '</button></td></tr>';
        }).join('') + '</tbody></table></div>'
      : '<p class="muted">' + (R.rows.length ? 'No student matches that search.' : 'No finished attempts yet. Reports appear here as students submit.') + '</p>';
    $$('[data-view]', el).forEach((b) => (b.onclick = () => viewReport(R.rows.find((r) => r.attempt_id === b.dataset.view))));
    $$('[data-rel]', el).forEach((b) => (b.onclick = () => App.busy(b, () => setReleased([b.dataset.rel], b.dataset.to === 'show'))));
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

  function viewReport(r) {
    if (!r) return;
    window.Report.ensureStyle();
    App.modal.open({
      title: (r.student.name || r.student.email), wide: true, body: window.Report.html(r),
      actions: [
        { label: 'Close', onClick: () => App.modal.close() },
        { label: r.released ? 'Hide from student' : 'Release to student', onClick: (b) => App.busy(b, async () => { if (await setReleased([r.attempt_id], !r.released)) App.modal.close(); }) },
        { label: 'Download as PDF', kind: 'primary', onClick: () => window.Report.print([r], (r.student.name || 'Student') + ' - report') }
      ]
    });
  }

  function downloadSummary() {
    const rows = filteredRows();
    if (!rows.length) return toast('No reports yet.', true);
    const names = [];
    rows.forEach((r) => r.sections.forEach((s) => { if (names.indexOf(s.name) < 0) names.push(s.name); }));
    const cols = [['name', 'Name'], ['email', 'Email'], ['school', 'School'], ['grade', 'Grade'], ['score', 'Score'], ['max', 'Out of'], ['pct', 'Percent'], ['level', 'Readiness level']]
      .concat(names.map((n, i) => ['s' + i, n + ' %'])).concat([['strengths', 'Strengths'], ['focus', 'Skills to build'], ['visible', 'Released to student']]);
    const data = rows.map((r) => {
      const o = { name: r.student.name, email: r.student.email, school: r.student.school, grade: r.student.grade || r.student.designation, score: Math.round(r.score * 100) / 100, max: r.max, pct: r.pct, level: r.level.label,
        strengths: r.strengths.join('; '), focus: r.focus.join('; '), visible: r.released ? 'Yes' : 'No' };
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
      const who = [['email', 'Email'], ['name', 'Name'], ['school', 'School'], ['grade', 'Grade'], ['designation', 'Designation'], ['attempt_no', 'Attempt']];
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
