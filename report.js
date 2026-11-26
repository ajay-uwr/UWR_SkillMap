/* Readiness report: one renderer used by the student page and the admin page.
 * Report.html(rep)      -> markup for one report (on screen)
 * Report.print(reps)    -> opens the browser's print dialog with one A4 page per report (choose "Save as PDF")
 * Report.ensureStyle()  -> adds the report styles to the current page once
 */
(function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const CSS = `
.rpt{--navy:#1c2f5a;--orange:#e8731a;--ink:#1d2433;--mute:#5b6577;--line:#dfe3ea;--ok:#1f7a4d;--mid:#a86a00;--low:#b3402a;
  font-family:'Instrument Sans',system-ui,-apple-system,'Segoe UI',Arial,sans-serif;color:var(--ink);background:#fff;
  border:1px solid var(--line);border-radius:14px;padding:28px 30px;max-width:820px;margin:0 auto;line-height:1.45;box-sizing:border-box}
.rpt *{box-sizing:border-box}
.rpt-head{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid var(--orange);padding-bottom:10px;margin-bottom:16px}
.rpt-brand{font-weight:700;letter-spacing:.12em;font-size:12px;color:var(--navy)}
.rpt-kicker{font-size:12px;color:var(--mute);text-align:right}
.rpt h1{font-size:26px;line-height:1.15;margin:0 0 12px;color:var(--navy)}
.rpt h2{font-size:14px;text-transform:uppercase;letter-spacing:.08em;color:var(--navy);margin:22px 0 8px}
.rpt-who{display:flex;flex-wrap:wrap;gap:4px 18px;align-items:baseline;margin-bottom:18px}
.rpt-who strong{font-size:19px}
.rpt-who span{color:var(--mute);font-size:14px}
.rpt-overall{display:flex;gap:22px;align-items:center;background:#f5f7fb;border-radius:12px;padding:18px 20px}
.rpt-ring{flex:0 0 auto;width:120px;height:120px;position:relative}
.rpt-ring svg{width:120px;height:120px;transform:rotate(-90deg)}
.rpt-ring .t{stroke:#e2e6ee}.rpt-ring .v{stroke:var(--orange);stroke-linecap:round}
.rpt-ring b{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:28px;color:var(--navy);line-height:1}
.rpt-ring b small{font-size:11px;font-weight:600;color:var(--mute);margin-top:4px}
.rpt-level{display:inline-block;background:var(--navy);color:#fff;font-weight:700;font-size:15px;padding:4px 14px;border-radius:999px;margin-bottom:8px}
.rpt-overall p{margin:0 0 4px}
.rpt-overall .sc{color:var(--mute);font-size:13px}
.rpt-bar{display:grid;grid-template-columns:minmax(120px,210px) 1fr 118px;gap:12px;align-items:center;margin:9px 0;font-size:14px}
.rpt-track{position:relative;height:14px;background:#e9edf3;border-radius:7px;overflow:visible}
.rpt-fill{height:100%;border-radius:7px}
.rpt-fill.strong{background:var(--ok)}.rpt-fill.developing{background:var(--mid)}.rpt-fill.focus{background:var(--low)}
.rpt-tick{position:absolute;top:-3px;bottom:-3px;width:1px;background:#8a93a5}
.rpt-val{font-size:13px;white-space:nowrap}
.rpt-val b{display:inline-block;min-width:36px}
.rpt-band{font-size:12px;font-weight:700}
.rpt-band.strong{color:var(--ok)}.rpt-band.developing{color:var(--mid)}.rpt-band.focus{color:var(--low)}
.rpt-legend{font-size:11.5px;color:var(--mute);margin:6px 0 0}
.rpt-two{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.rpt-box{border:1px solid var(--line);border-radius:10px;padding:12px 14px}
.rpt-box h3{margin:0 0 6px;font-size:13px;text-transform:uppercase;letter-spacing:.06em}
.rpt-box.s h3{color:var(--ok)}.rpt-box.f h3{color:var(--low)}
.rpt-box ul{margin:0;padding-left:18px}.rpt-box li{margin:2px 0}
.rpt-next p{margin:0 0 6px}
.rpt-note{background:#fff7ee;border:1px solid #f3d3b3;border-radius:10px;padding:12px 14px;margin-top:16px;font-size:14px}
.rpt-foot{margin-top:22px;border-top:1px solid var(--line);padding-top:10px;font-size:12px;color:var(--mute)}
@media(max-width:560px){.rpt{padding:18px 16px}.rpt-overall{flex-direction:column;text-align:center}.rpt-bar{grid-template-columns:1fr;gap:4px}.rpt-two{grid-template-columns:1fr}}
`;

  const PRINT_CSS = `
@page{size:A4;margin:12mm}
html,body{margin:0;background:#fff}
.rpt{border:0;border-radius:0;padding:0;max-width:none;page-break-after:always;break-after:page}
.rpt:last-child{page-break-after:auto;break-after:auto}
.rpt-ring .v,.rpt-fill,.rpt-level,.rpt-head,.rpt-overall{-webkit-print-color-adjust:exact;print-color-adjust:exact}
`;

  const paras = (t) => String(t || '').split(/\n+/).map((x) => x.trim()).filter(Boolean).map((x) => '<p>' + esc(x) + '</p>').join('');
  const fmtDate = (ms) => (ms ? new Date(Number(ms)).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' }) : '');

  function ring(pct) {
    const r = 52, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
    return '<div class="rpt-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="t" cx="60" cy="60" r="' + r + '" fill="none" stroke-width="12"/>' +
      '<circle class="v" cx="60" cy="60" r="' + r + '" fill="none" stroke-width="12" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '"/></svg>' +
      '<b>' + pct + '%<small>overall</small></b></div>';
  }

  function html(rep) {
    const s = rep.student || {};
    const who = [s.grade ? (/^\d+$/.test(s.grade) ? 'Grade ' + s.grade : s.grade) : '', s.school, s.designation].filter(Boolean).join(', ');
    const full = rep.sections && rep.sections.length;
    const b = rep.bands || { strong: 70, developing: 40 };
    let h = '<article class="rpt">' +
      '<div class="rpt-head"><div class="rpt-brand">UNIQUE WORLD ROBOTICS &middot; UWR INDIA</div><div class="rpt-kicker">' + esc(rep.subtitle || rep.assessment_title) + '</div></div>' +
      '<h1>' + esc(rep.title) + '</h1>' +
      '<div class="rpt-who"><strong>' + esc(s.name || s.email) + '</strong>' + (who ? '<span>' + esc(who) + '</span>' : '') +
      (rep.submitted_at ? '<span>' + esc(fmtDate(rep.submitted_at)) + '</span>' : '') + '</div>' +
      '<section class="rpt-overall">' + ring(rep.pct) + '<div><span class="rpt-level">' + esc(rep.level.label) + '</span>' +
      '<p>' + esc(rep.level.message) + '</p><p class="sc">Score: ' + esc(rep.score) + ' out of ' + esc(rep.max) + '</p></div></section>';

    if (full) {
      h += '<h2>Your skill areas</h2>' + rep.sections.map((x) =>
        '<div class="rpt-bar"><div>' + esc(x.name) + '</div>' +
        '<div class="rpt-track" role="img" aria-label="' + esc(x.name + ' ' + x.pct + ' percent') + '"><div class="rpt-fill ' + esc(x.band) + '" style="width:' + x.pct + '%"></div>' +
        '<span class="rpt-tick" style="left:' + b.developing + '%"></span><span class="rpt-tick" style="left:' + b.strong + '%"></span></div>' +
        '<div class="rpt-val"><b>' + x.pct + '%</b> <span class="rpt-band ' + esc(x.band) + '">' + esc(x.band_text) + '</span></div></div>').join('') +
        '<p class="rpt-legend">Marks on the bar show the "growing" (' + b.developing + '%) and "strong" (' + b.strong + '%) levels.</p>';
      if ((rep.strengths && rep.strengths.length) || (rep.focus && rep.focus.length)) {
        h += '<div class="rpt-two" style="margin-top:16px">' +
          '<div class="rpt-box s"><h3>Your strengths</h3>' + (rep.strengths.length ? '<ul>' + rep.strengths.map((n) => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '<p style="margin:0">Keep building. Strengths show up with practice.</p>') + '</div>' +
          '<div class="rpt-box f"><h3>Skills to build next</h3>' + (rep.focus.length ? '<ul>' + rep.focus.map((n) => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '<p style="margin:0">No weak spots. Aim higher in every area.</p>') + '</div></div>';
      }
      if (rep.level.next) h += '<h2>What to do next</h2><div class="rpt-next">' + paras(rep.level.next) + '</div>';
    } else {
      h += '<div class="rpt-note">Your full report, with your skill areas and what to do next, will be shared with you by your expert.</div>';
    }
    h += '<div class="rpt-foot">' + esc(rep.footer || '') + '</div></article>';
    return h;
  }

  function ensureStyle() {
    if (document.getElementById('rpt-style')) return;
    const st = document.createElement('style');
    st.id = 'rpt-style'; st.textContent = CSS;
    document.head.appendChild(st);
  }

  /** One A4 page per report. Uses a hidden frame, so no pop-up blocker gets in the way. */
  function print(reps, title) {
    reps = [].concat(reps || []);
    if (!reps.length) return false;
    const fr = document.createElement('iframe');
    fr.setAttribute('aria-hidden', 'true');
    fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(fr);
    const doc = fr.contentWindow.document;
    doc.open();
    doc.write('<!doctype html><html><head><meta charset="utf-8"><title>' + esc(title || 'Readiness report') + '</title>' +
      '<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">' +
      '<style>' + CSS + PRINT_CSS + '</style></head><body>' + reps.map(html).join('') + '</body></html>');
    doc.close();
    const go = () => {
      try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { /* ignore */ }
      setTimeout(() => fr.remove(), 60000);
    };
    // give the font a moment so the PDF matches the screen; print anyway if it is slow
    let done = false;
    const once = () => { if (!done) { done = true; go(); } };
    if (fr.contentDocument && fr.contentDocument.fonts && fr.contentDocument.fonts.ready) fr.contentDocument.fonts.ready.then(() => setTimeout(once, 150));
    setTimeout(once, 1500);
    return true;
  }

  window.Report = { html: html, print: print, ensureStyle: ensureStyle, esc: esc };
})();
