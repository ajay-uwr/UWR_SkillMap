/*
 * Copyright (c) 2026 UWRAM Edu Solutions Private Limited (UWR India). All rights reserved.
 * Proprietary and confidential. This software may not be copied, modified, distributed
 * or used without written permission from UWRAM Edu Solutions Private Limited.
 */
/* Bulk import of questions from CSV */
(function () {
  const { $, esc, api, toast } = App;

  const HEADERS = ['type', 'topic', 'tags', 'difficulty', 'marks', 'question', 'option_a', 'option_b', 'option_c', 'option_d', 'option_e', 'option_f', 'answer', 'rubric', 'model_answer', 'explanation', 'image_url', 'set'];
  const REQUIRED = ['topic', 'difficulty', 'question']; // type is optional: worked out from the number of correct answers
  // Friendly column names from other spreadsheets
  const ALIAS = {
    level: 'difficulty', section: 'topic', category: 'topic', subject: 'topic', mark: 'marks', question_text: 'question',
    correct_answer: 'answer', correct_answers: 'answer', answer_key: 'answer', correct_option: 'answer', correct_options: 'answer',
    reasoning: 'explanation', rationale: 'explanation', explanation_reasoning: 'explanation',
    a: 'option_a', b: 'option_b', c: 'option_c', d: 'option_d', e: 'option_e', f: 'option_f',
    assessment: 'set', question_set: 'set', exam: 'set',
    option_1: 'option_a', option_2: 'option_b', option_3: 'option_c', option_4: 'option_d'
  };
  const TEMPLATE = [
    HEADERS,
    ['mcq', 'Example topic', 'example-tag', 'Beginner', '1', 'Replace with a single-choice question', 'First option', 'Second option', 'Third option', 'Fourth option', '', '', 'B', '', '', 'Optional explanation', ''],
    ['checkbox', 'Example topic', '', 'Intermediate', '2', 'Replace with a multiple-choice question', 'Option one', 'Option two', 'Option three', 'Option four', '', '', 'A|C', '', '', '', ''],
    ['descriptive', 'Example topic', 'teaching', 'Intermediate', '', 'Replace with a descriptive question', '', '', '', '', '', '', '', 'Explains the concept correctly:3|Gives a relevant example:2', 'Write the ideal answer here', '', ''],
    ['pseudocode', 'Example topic', '', 'Advanced', '', 'Replace with a pseudo-code question', '', '', '', '', '', '', '', 'Correct logic:4|Handles edge cases:2', 'Write the model pseudo-code here', '', '']
  ];

  TEMPLATE.slice(1).forEach((r) => r.push('Example set'));

  const csvCell = (v) => (/[",\n\r]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
  const toCSV = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n');

  function parseCSV(text) {
    text = text.replace(/^\uFEFF/, '');
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; rows.push(row); row = []; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((c) => c.trim() !== ''));
  }

  const S = { rows: null, result: null, fileName: '' };

  const cleanSet = (v) => String(v || '').replace(/[,|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  const defaultSet = () => cleanSet($('#im-set') ? $('#im-set').value : '');
  /** Rows as sent to the server: the set name travels as a "set:Name" tag. */
  const rowsToSend = () => {
    const def = defaultSet();
    return S.rows.map((r) => {
      const set = cleanSet(r.set) || def, o = Object.assign({}, r);
      delete o.set;
      o.tags = [r.tags, set ? 'set:' + set : ''].filter(Boolean).join(',');
      return o;
    });
  };
  const setsInFile = () => Array.from(new Set(S.rows.map((r) => cleanSet(r.set) || defaultSet()).filter(Boolean)));

  function render() {
    S.rows = null; S.result = null;
    $('#view').innerHTML =
      '<div class="page-head"><div><h1>Import questions</h1><p class="muted">Upload a CSV, review the checks, then import the valid rows.</p></div>' +
      '<button class="btn" id="im-tpl">Download template</button></div>' +
      '<div class="panel"><div class="field"><label for="im-set">Question set (optional)</label><input id="im-set" maxlength="60" placeholder="For example: AI Assessment">' +
      '<div class="hint">Groups these questions as one assessment, so its sections can be created in one click. The topic or section column in your file becomes the section names. You can also add a "set" column to put different assessments in one file.</div></div>' +
      '<div class="field"><label for="im-file">CSV file</label><input id="im-file" type="file" accept=".csv,text/csv">' +
      '<div class="hint">Up to 500 rows per file. Level can be Beginner, Intermediate or Advanced. Leave type empty and it is worked out: more than one correct answer means multiple choice. Separate several correct answers with | or a comma (for example A|C). Rubric format: criterion:points|criterion:points.</div></div></div>' +
      '<div id="im-out"></div>';
    $('#im-tpl').onclick = () => App.download('question-template.csv', toCSV(TEMPLATE));
    $('#im-file').onchange = onFile;
  }

  async function onFile(e) {
    const f = e.target.files[0];
    if (!f) return;
    const out = $('#im-out');
    S.fileName = f.name;
    let grid;
    try { grid = parseCSV(await f.text()); } catch (err) { out.innerHTML = '<p class="error">Could not read that file.</p>'; return; }
    if (grid.length < 2) { out.innerHTML = '<p class="error">The file needs a header row and at least one question.</p>'; return; }

    const head = grid[0].map((h) => { const k = h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); return ALIAS[k] || k; });
    const missing = REQUIRED.filter((h) => head.indexOf(h) < 0);
    if (missing.length) { out.innerHTML = '<p class="error">Missing column(s): ' + esc(missing.join(', ')) + '. Download the template to see the expected columns.</p>'; return; }

    S.rows = grid.slice(1).map((r) => {
      const o = {}; head.forEach((h, i) => { o[h] = (r[i] || '').trim(); });
      if (!o.type) { // infer: more than one correct answer = multiple choice
        const n = (o.answer || '').split(/[|,;\s]+/).filter(Boolean).length;
        o.type = o.rubric ? 'descriptive' : n > 1 ? 'checkbox' : 'mcq';
      }
      return o;
    });
    out.innerHTML = '<p class="muted">Checking ' + S.rows.length + ' rows...</p>';
    try {
      S.result = await api('importQuestions', { rows: rowsToSend(), commit: false });
    } catch (err) { out.innerHTML = '<p class="error">' + esc(err.message) + '</p>'; return; }
    drawPreview();
  }

  function drawPreview() {
    const r = S.result, out = $('#im-out');
    const secs = [], seen = {};
    r.results.forEach((x) => {
      if (!x.ok) return;
      const k = x.preview.topic.toLowerCase();
      if (!seen[k]) { seen[k] = { name: x.preview.topic, n: 0 }; secs.push(seen[k]); }
      seen[k].n++;
    });
    const secLine = secs.length ? '<p class="small" style="margin:.6rem 0 0"><strong>Sections found (' + secs.length + '):</strong> ' +
      secs.map((s) => esc(s.name) + ' (' + s.n + ')').join(', ') + '</p>' : '';
    out.innerHTML =
      '<div class="panel"><div class="row"><div class="grow"><h3>' + esc(S.fileName) + '</h3>' +
      '<p style="margin:0"><span class="badge ok">' + r.valid + ' ready</span> <span class="badge ' + (r.invalid ? 'bad' : '') + '">' + r.invalid + ' with errors</span> ' +
      '<span class="muted small">Rows with errors are skipped. Fix them in the file and upload again; rows already imported will show as duplicates.</span></p>' + secLine + '</div></div>' +
      '<div class="row" style="margin-top:.9rem"><label class="check"><input type="checkbox" id="im-approve" checked> Approve questions on import</label><span class="grow"></span>' +
      '<button class="btn primary" id="im-go"' + (r.valid ? '' : ' disabled') + '>Import ' + r.valid + ' question' + (r.valid === 1 ? '' : 's') + '</button></div></div>' +
      '<div class="table-wrap"><table><thead><tr><th>Row</th><th>Result</th><th>Question</th><th>Type</th><th>Topic</th></tr></thead><tbody>' +
      r.results.map((x) => '<tr><td class="mono">' + x.row + '</td><td>' +
        (x.ok ? '<span class="badge ok">Ready</span>' : '<span class="badge bad">Error</span><div class="error small">' + x.errors.map(esc).join('<br>') + '</div>') +
        '</td><td class="text-cell"><div class="clamp">' + esc(x.preview.text) + '</div></td><td>' + esc(x.preview.type) + '</td><td>' + esc(x.preview.topic) + '</td></tr>').join('') +
      '</tbody></table></div>';

    $('#im-go').onclick = (e) => App.busy(e.target, async () => {
      try {
        const sets = setsInFile(), approved = $('#im-approve').checked;
        const res = await api('importQuestions', { rows: rowsToSend(), commit: true, status: approved ? 'approved' : 'draft' });
        toast(res.imported + ' question(s) imported.');
        if (App.views.questions.reset) App.views.questions.reset();
        if (sets.length === 1 && approved && res.imported) {
          App.modal.open({
            title: 'Questions imported',
            body: '<p><strong>' + res.imported + '</strong> questions were added to the set <strong>' + esc(sets[0]) + '</strong>.</p>' +
              '<p>Create a draft assessment with its sections already set up from these questions?</p>',
            actions: [
              { label: 'Not now', onClick: () => { App.modal.close(); location.hash = '#/questions'; } },
              { label: 'Create assessment', kind: 'primary', onClick: () => { App.pendingSet = sets[0]; App.modal.close(); location.hash = '#/assessments/new'; } }
            ]
          });
        } else location.hash = '#/questions';
      } catch (err) { toast(err.message, true); }
    });
  }

  App.views.import = { render: render };
})();
