// MyEden SD@CMS · phase 1: students, families, registrations, documents, forms with letterheads, import review, access requests.
(function () {
  'use strict';
  const STATUS = { enquiry: 'Enquiry', enrolled: 'Enrolled', on_hold: 'On hold', withdrawn: 'Withdrawn', transferred: 'Transferred', graduated: 'Graduated' };
  const REL = { father: 'Father', mother: 'Mother', guardian: 'Guardian', grandparent: 'Grandparent', other: 'Other' };
  const DOCS = { mykid: 'MyKid', birth_cert: 'Birth certificate', ic_father: "Father's IC", ic_mother: "Mother's IC", ic_guardian: "Guardian's IC",
    photo_child: 'Photo of child', photo_father: 'Photo of father', photo_mother: 'Photo of mother', photo_guardian: 'Photo of guardian',
    custody_order: 'Custody / court order', medical: 'Medical document', signed_forms: 'Signed forms (PDF)', other: 'Other' };
  const REG = { draft: 'Draft', submitted: 'Waiting for review', changes_requested: 'Changes requested', approved: 'Approved', rejected: 'Rejected' };
  const LIBS = {
    xlsx: 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
    html2canvas: 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js',
    jspdf: 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
  };
  const loaded = {};
  function lib(name) {
    if (loaded[name]) return loaded[name];
    loaded[name] = new Promise((ok, bad) => { const s = document.createElement('script'); s.src = LIBS[name]; s.onload = ok; s.onerror = () => bad(new Error('Could not load ' + name)); document.head.appendChild(s); });
    return loaded[name];
  }

  // ---------------------------------------------------------------- small helpers
  const iso = (d) => (d ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) : '');
  const today = () => iso(new Date());
  const fmtD = (s) => (s ? new Date(s + (String(s).length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
  function ageText(dob, at) {
    if (!dob) return '';
    const a = new Date(dob + 'T00:00:00'), b = at ? new Date(at + 'T00:00:00') : new Date();
    let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()); if (b.getDate() < a.getDate()) m -= 1;
    if (m < 0) return '';
    return m < 24 ? `${m} mo` : `${Math.floor(m / 12)} y ${m % 12} mo`;
  }
  function ageMonths(dob, at) {
    if (!dob) return null; const a = new Date(dob + 'T00:00:00'), b = at ? new Date(at + 'T00:00:00') : new Date();
    let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()); if (b.getDate() < a.getDate()) m -= 1; return m;
  }
  function fill(text, vars) { return String(text || '').replace(/\{\{(\w+)\}\}/g, (m, k) => (vars[k] != null ? vars[k] : '')); }
  async function signedUrl(sd, path) { if (!path) return ''; const { data } = await sd.storage.from('sd-docs').createSignedUrl(path, 600); return data ? data.signedUrl : ''; }
  async function shrink(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    try {
      const img = await createImageBitmap(file); const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      if (k === 1 && file.size < 1200000) return file;
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
      return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
    } catch (e) { return file; }
  }
  async function upload(sd, path, file) {
    const { error } = await sd.storage.from('sd-docs').upload(path, file, { upsert: true, contentType: file.type || 'application/octet-stream' });
    if (error) throw error; return path;
  }
  const ext = (f) => ((f.name.match(/\.(\w+)$/) || [])[1] || (f.type === 'application/pdf' ? 'pdf' : 'jpg')).toLowerCase();
  function csv(rows) { return rows.map((r) => r.map((v) => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n'); }
  function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' })); a.download = name; a.click(); }

  let cache = null;   // centres, levels, programmes
  async function ref(c) {
    if (cache) return cache;
    const sd = c.sd();
    const [centres, levels, programmes, companies] = await Promise.all([
      c.q(sd.from('sd_centres').select('*').order('name')), c.q(sd.from('sd_levels').select('*').order('sort')),
      c.q(sd.from('sd_programmes').select('*').order('sort')), c.q(sd.from('sd_companies').select('*').order('name'))]);
    cache = { centres, levels, programmes, companies, centre: Object.fromEntries(centres.map((x) => [x.id, x])), level: Object.fromEntries(levels.map((x) => [x.code, x])) };
    return cache;
  }
  const editCentres = (c, R) => R.centres.filter((x) => c.isHQ() || (c.me().roles || []).some((r) => ['centre_manager', 'office'].includes(r.role) && r.centre_id === x.id));
  const canEdit = (c, centreId) => c.isHQ() || (c.me().roles || []).some((r) => ['centre_manager', 'office'].includes(r.role) && r.centre_id === centreId);
  const isTeacherOnly = (c, centreId) => !canEdit(c, centreId);

  // ---------------------------------------------------------------- form rendering (letterhead + filled template)
  function formVars(centre, d) {
    const g = (d.guardians || []).find((x) => x.is_primary) || (d.guardians || [])[0] || {};
    const ch = d.child || {};
    const em = (d.emergency || []).filter((x) => x.full_name);
    return {
      centre_name: centre.name, CENTRE_NAME: centre.name.toUpperCase(), centre_word: centre.centre_word || 'Centre',
      hours: centre.hours || '____________', guardian_name: g.full_name || '____________', guardian_ic: g.ic_passport || '',
      child_names: [ch.full_name, ch.name_zh].filter(Boolean).join(' ') || '____________',
      children_table: `孩童姓名 Minor's Name: ${ch.full_name || ''}${ch.name_zh ? ' (' + ch.name_zh + ')' : ''}    身份证 / 报生纸 MyKid / Birth Cert.: ${ch.mykid_no || ch.birth_cert_no || ''}    出生日期 D.O.B: ${fmtD(ch.dob)}`,
      emergency_contacts: em.length ? em.map((x, i) => `${i + 1}. Name: ${x.full_name}    Contact No.: ${x.phone}`).join('\n') : '1. Name: ____________    Contact No.: ____________',
      media_choice: d.consents && d.consents.media === true
        ? '[X] 我身为以上孩子的家长/监护人在此同意让伊甸园集团及其旗下所有公司发布和共享有关以上孩子（们）以其名字和姓氏的印刷媒体和数码媒体图像及录像。\nI, as parent / guardian hereby freely give my consent for prints and digital medias of the above child / children to be published with their first name(s) and last initial.\n[  ] I, as parent / guardian do not give my consent.'
        : '[  ] I, as parent / guardian hereby freely give my consent for prints and digital medias of the above child / children to be published with their first name(s) and last initial.\n[X] 我身为以上孩子的家长 / 监护人並不同意。（本院将尽力避开/删除，并要求有关学生离开照相和录像现场。）\nI, as parent / guardian do not give my consent. (We will at our best effort avoid / delete and ask related child to stay away from any photos taking and recordings.)',
      date: fmtD(today()),
    };
  }
  function formHtml(c, centre, tpl, vars, sig) {
    const body = c.esc(fill(tpl.body, vars)).trim().split('\n').map((l) => (l.trim() ? `<p>${l}</p>` : '<br>')).join('');
    return `<div class="sheet">${centre.letterhead ? `<img class="lh" src="${c.esc(centre.letterhead)}" alt="">` : `<h2>${c.esc(centre.name)}</h2>`}
      <h3 class="ft">${c.esc(fill(tpl.title, vars))}</h3><div class="fb">${body}</div>
      <div class="sig">${sig && sig.img ? `<img src="${sig.img}" alt="signature">` : '<div class="sigline"></div>'}
        <div>Signature of father / mother / legal guardian</div><div>Name: ${c.esc(sig && sig.name || vars.guardian_name)}</div>
        ${vars.guardian_ic ? `<div>I/C No.: ${c.esc(vars.guardian_ic)}</div>` : ''}<div>Date: ${c.esc(sig && sig.date || vars.date)}</div></div>
      <div class="tiny muted ver">${c.esc(tpl.code)} v${c.esc(tpl.version)}</div></div>`;
  }
  async function makePdf(htmls) {
    await lib('html2canvas'); await lib('jspdf');
    const { jsPDF } = window.jspdf; const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
    const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight();
    const host = document.createElement('div'); host.className = 'pdfhost'; document.body.appendChild(host);
    let first = true;
    try {
      for (const h of htmls) {
        host.innerHTML = h; await Promise.all(Array.from(host.querySelectorAll('img')).map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = r; i.onerror = r; }))));
        const canvas = await window.html2canvas(host.firstElementChild, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
        const pageH = Math.floor(canvas.width * (H / W));
        for (let y = 0; y < canvas.height; y += pageH) {
          const part = document.createElement('canvas'); part.width = canvas.width; part.height = Math.min(pageH, canvas.height - y);
          part.getContext('2d').drawImage(canvas, 0, y, canvas.width, part.height, 0, 0, canvas.width, part.height);
          if (!first) pdf.addPage(); first = false;
          pdf.addImage(part.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, W, part.height * (W / canvas.width));
        }
      }
    } finally { host.remove(); }
    return pdf.output('blob');
  }
  async function templates(c) {
    const rows = await c.q(c.sd().from('sd_form_templates').select('*').eq('status', 'published').order('created_at', { ascending: false }));
    const pick = (code) => rows.find((t) => t.code === code);
    return { tnc: pick('tnc'), indemnity: pick('indemnity'), media_consent: pick('media_consent') };
  }

  // ---------------------------------------------------------------- signature pad
  function sigPad(canvas) {
    const g = canvas.getContext('2d'); let down = false, dirty = false, last = null;
    const fit = () => { const r = canvas.getBoundingClientRect(); canvas.width = r.width * 2; canvas.height = r.height * 2; g.scale(2, 2); g.lineWidth = 2.2; g.lineCap = 'round'; g.strokeStyle = '#0f1d36'; };
    fit();
    const pt = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.onpointerdown = (e) => { down = true; last = pt(e); canvas.setPointerCapture(e.pointerId); };
    canvas.onpointermove = (e) => { if (!down) return; const p = pt(e); g.beginPath(); g.moveTo(...last); g.lineTo(...p); g.stroke(); last = p; dirty = true; };
    canvas.onpointerup = () => { down = false; };
    return { clear: () => { g.clearRect(0, 0, canvas.width, canvas.height); dirty = false; }, empty: () => !dirty, png: () => canvas.toDataURL('image/png') };
  }

  // ---------------------------------------------------------------- registration form (parent online, or office entry)
  function personRow(c, kind, p, i) {
    const e = c.esc; p = p || {};
    if (kind === 'guardian') return `<div class="sub" data-g="${i}"><div class="row">
      <label>Relationship<select name="relationship">${Object.entries(REL).map(([k, l]) => `<option value="${k}" ${p.relationship === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Full name (as in IC)<input name="full_name" value="${e(p.full_name)}"></label><label>IC / passport no.<input name="ic_passport" value="${e(p.ic_passport)}"></label></div>
      <div class="row"><label>Mobile<input name="phone" inputmode="tel" value="${e(p.phone)}"></label><label>Email<input name="email" type="email" value="${e(p.email)}"></label>
      <label>Occupation<input name="occupation" value="${e(p.occupation)}"></label></div>
      <div class="row"><label class="check"><input type="checkbox" name="is_primary" ${p.is_primary ? 'checked' : ''}><span>Main contact (receives fees and notices)</span></label>
      <label class="check"><input type="checkbox" name="can_pickup" ${p.can_pickup !== false ? 'checked' : ''}><span>May collect the child</span></label>
      <button type="button" class="btn small danger rm">Remove</button></div></div>`;
    if (kind === 'pickup') return `<div class="sub" data-p="${i}"><div class="row"><label>Full name<input name="full_name" value="${e(p.full_name)}"></label>
      <label>Relationship<input name="relationship" value="${e(p.relationship)}"></label><label>Mobile<input name="phone" value="${e(p.phone)}"></label>
      <label>IC (last 4 digits)<input name="ic_last4" maxlength="4" inputmode="numeric" value="${e(p.ic_last4)}"></label><button type="button" class="btn small danger rm">Remove</button></div></div>`;
    return `<div class="sub" data-e="${i}"><div class="row"><label>Full name<input name="full_name" value="${e(p.full_name)}"></label>
      <label>Relationship<input name="relationship" value="${e(p.relationship)}"></label><label>Contact no.<input name="phone" value="${e(p.phone)}"></label>
      <button type="button" class="btn small danger rm">Remove</button></div></div>`;
  }
  const DOC_SLOTS = [['photo_child', 'Photo of child', 'user'], ['mykid', 'MyKid or birth certificate', 'environment'], ['ic_father', "Father's IC", 'environment'],
    ['ic_mother', "Mother's IC", 'environment'], ['ic_guardian', "Guardian's IC (if any)", 'environment'], ['photo_father', 'Photo of father', 'user'],
    ['photo_mother', 'Photo of mother', 'user'], ['photo_guardian', 'Photo of guardian (if any)', 'user'], ['custody_order', 'Custody / court order (if any)', 'environment']];
  const REQUIRED_DOCS = ['photo_child', 'mykid'];

  async function registrationForm(c, opts) {
    const sd = c.sd(), R = await ref(c), esc = c.esc, staff = c.mode() === 'staff';
    const reg = opts.reg || null; const d = reg ? JSON.parse(JSON.stringify(reg.data || {})) : { child: {}, guardians: [{ relationship: 'father', is_primary: true }, { relationship: 'mother' }], pickups: [], emergency: [{}, {}], consents: {} };
    const centres = staff ? editCentres(c, R) : R.centres.filter((x) => x.active);
    const T = await templates(c);
    const files = {};
    c.main().innerHTML = `<h1>${reg ? 'Registration' : staff ? 'New registration (office)' : 'Register a child'}</h1>
      ${reg && reg.status === 'changes_requested' ? `<div class="card warn"><b>Changes requested:</b> ${esc(reg.review_note)}</div>` : ''}
      <form id="rg" class="stack">
      <div class="card"><h3>1. Centre</h3><div class="row"><label>Centre<select name="centre_id" required>${centres.map((x) => `<option value="${x.id}" ${reg && reg.centre_id === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        <label>Level<select name="level_code"><option value="">—</option>${R.levels.filter((l) => l.active).map((l) => `<option value="${l.code}" ${d.child.level_code === l.code ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
        <label>Start date<input type="date" name="enrolled_on" value="${esc(d.child.enrolled_on || '')}"></label></div>
        <div class="checks">${R.programmes.filter((p) => p.active).map((p) => `<label class="check"><input type="checkbox" name="prog" value="${p.code}" ${(d.child.programme_codes || []).includes(p.code) ? 'checked' : ''}><span>${esc(p.name)}</span></label>`).join('')}</div></div>
      <div class="card"><h3>2. Child</h3><div class="row"><label>Full name (as in MyKid)<input name="full_name" required value="${esc(d.child.full_name)}"></label><label>Chinese name<input name="name_zh" value="${esc(d.child.name_zh)}"></label>
        <label>Gender<select name="gender"><option value="">—</option><option value="male" ${d.child.gender === 'male' ? 'selected' : ''}>Male</option><option value="female" ${d.child.gender === 'female' ? 'selected' : ''}>Female</option></select></label></div>
        <div class="row"><label>Date of birth<input type="date" name="dob" required value="${esc(d.child.dob)}"></label><label>MyKid no.<input name="mykid_no" value="${esc(d.child.mykid_no)}"></label>
        <label>Birth certificate no.<input name="birth_cert_no" value="${esc(d.child.birth_cert_no)}"></label><label>Nationality<input name="nationality" value="${esc(d.child.nationality || 'Malaysian')}"></label></div>
        <div class="row"><label>Home address<input name="address" value="${esc(d.child.address)}"></label><label>Postcode<input name="postcode" value="${esc(d.child.postcode)}"></label><label>State<input name="state" value="${esc(d.child.state || 'Johor')}"></label></div>
        <div class="row"><label>Home language<input name="home_language" value="${esc(d.child.home_language)}"></label><label>Current school (if any)<input name="school" value="${esc(d.child.school)}"></label></div></div>
      <div class="card"><h3>3. Health</h3><div class="row"><label>Medical conditions<textarea name="medical_notes" rows="2">${esc(d.child.medical_notes)}</textarea></label>
        <label>Allergies (food, medicine)<textarea name="allergies" rows="2">${esc(d.child.allergies)}</textarea></label><label>Special needs<textarea name="special_needs" rows="2">${esc(d.child.special_needs)}</textarea></label></div></div>
      <div class="card"><h3>4. Parents / guardians</h3><div id="gl">${d.guardians.map((g, i) => personRow(c, 'guardian', g, i)).join('')}</div><button type="button" class="btn small" id="ga">+ Add guardian</button></div>
      <div class="card"><h3>5. Other people who may collect the child</h3><div id="pl">${d.pickups.map((g, i) => personRow(c, 'pickup', g, i)).join('')}</div><button type="button" class="btn small" id="pa">+ Add person</button>
        <p class="muted small">Anyone not listed here needs written approval with a photo before collecting the child.</p></div>
      <div class="card"><h3>6. Emergency contacts</h3><div id="el">${d.emergency.map((g, i) => personRow(c, 'emergency', g, i)).join('')}</div><button type="button" class="btn small" id="ea">+ Add contact</button></div>
      <div class="card"><h3>7. Documents and photos</h3><p class="muted small">Take a photo with your phone camera or choose a file. ${REQUIRED_DOCS.map((k) => DOCS[k]).join(' and ')} are required.</p>
        <div class="docs">${DOC_SLOTS.map(([k, l, cap]) => `<label class="doc">${esc(l)}${REQUIRED_DOCS.includes(k) ? ' <b class="req">required</b>' : ''}<input type="file" accept="image/*,application/pdf" capture="${cap}" data-doc="${k}"><span class="tiny muted" data-st="${k}">${(opts.existing || []).some((x) => x.kind === k) ? 'Uploaded' : ''}</span></label>`).join('')}</div></div>
      <div class="card"><h3>8. Photo and media consent</h3>
        <label class="check"><input type="radio" name="media" value="yes" ${d.consents.media === true ? 'checked' : ''} required><span>I give my consent for photos and videos of my child to be published with first name and last initial.</span></label>
        <label class="check"><input type="radio" name="media" value="no" ${d.consents.media === false ? 'checked' : ''}><span>I do not give my consent.</span></label></div>
      <div class="card"><h3>9. Forms and signature</h3><p class="muted small">Read the forms below for the chosen centre. They are printed on the centre's letterhead with your signature.</p>
        <div class="row"><button type="button" class="btn" data-show="tnc">Terms and Conditions</button><button type="button" class="btn" data-show="indemnity">Indemnity Letter</button><button type="button" class="btn" data-show="media_consent">Media consent</button></div>
        <div id="fv" class="formview hide"></div>
        ${staff ? `<label class="check"><input type="checkbox" name="paper"><span>Parent signed the forms on paper (upload the scanned forms below instead of signing here)</span></label>
          <label class="doc">Scanned signed forms (PDF or photo)<input type="file" accept="image/*,application/pdf" data-doc="signed_forms"></label>` : ''}
        <label class="check"><input type="checkbox" name="agree" ${staff ? '' : 'required'}><span>I have read and agree to the Terms and Conditions and the Indemnity Letter of the chosen centre, and the privacy notice.</span></label>
        <div class="row"><label>Signed by (full name)<input name="signed_name" value="${esc(reg ? reg.signed_name : '')}"></label></div>
        <div class="sigwrap"><canvas id="sig"></canvas><button type="button" class="btn small" id="sigc">Clear</button></div></div>
      <div class="row end"><button type="button" class="btn" id="back">Cancel</button><button class="btn primary" id="go">${staff ? 'Save and submit for review' : 'Submit registration'}</button></div>
      </form>`;
    const f = $('#rg'); const pad = sigPad($('#sig'));
    $('#sigc').onclick = () => pad.clear();
    $('#back').onclick = () => c.go(staff ? 'registrations' : 'children');
    const wire = () => $$('.rm', f).forEach((b) => b.onclick = () => b.closest('.sub').remove());
    $('#ga').onclick = () => { $('#gl').insertAdjacentHTML('beforeend', personRow(c, 'guardian', { relationship: 'guardian' }, Date.now())); wire(); };
    $('#pa').onclick = () => { $('#pl').insertAdjacentHTML('beforeend', personRow(c, 'pickup', {}, Date.now())); wire(); };
    $('#ea').onclick = () => { $('#el').insertAdjacentHTML('beforeend', personRow(c, 'emergency', {}, Date.now())); wire(); };
    wire();
    $$('[data-doc]', f).forEach((i) => i.onchange = () => { files[i.dataset.doc] = i.files[0]; const st = $(`[data-st="${i.dataset.doc}"]`); if (st) st.textContent = i.files[0] ? i.files[0].name : ''; });
    const collect = () => {
      const v = (n) => (f[n] ? f[n].value.trim() : '');
      const rows = (sel, keys) => $$(sel, f).map((r) => Object.fromEntries(keys.map((k) => { const el = $(`[name="${k}"]`, r); return [k, el.type === 'checkbox' ? el.checked : el.value.trim()]; }))).filter((x) => x.full_name);
      return {
        centre_id: v('centre_id'),
        data: {
          child: { full_name: v('full_name'), name_zh: v('name_zh'), gender: v('gender'), dob: v('dob'), mykid_no: v('mykid_no'), birth_cert_no: v('birth_cert_no'),
            nationality: v('nationality'), address: v('address'), postcode: v('postcode'), state: v('state'), home_language: v('home_language'), school: v('school'),
            medical_notes: v('medical_notes'), allergies: v('allergies'), special_needs: v('special_needs'), level_code: v('level_code'), enrolled_on: v('enrolled_on'),
            programme_codes: $$('[name="prog"]:checked', f).map((x) => x.value) },
          guardians: rows('[data-g]', ['relationship', 'full_name', 'ic_passport', 'phone', 'email', 'occupation', 'is_primary', 'can_pickup']),
          pickups: rows('[data-p]', ['full_name', 'relationship', 'phone', 'ic_last4']),
          emergency: rows('[data-e]', ['full_name', 'relationship', 'phone']),
          consents: { media: f.media.value === 'yes' ? true : f.media.value === 'no' ? false : null },
        },
      };
    };
    $$('[data-show]', f).forEach((b) => b.onclick = () => {
      const x = collect(); const centre = R.centre[x.centre_id]; const t = T[b.dataset.show];
      const fv = $('#fv'); fv.classList.remove('hide'); fv.innerHTML = t ? formHtml(c, centre, t, formVars(centre, x.data), null) : '<p>This form is not published yet.</p>';
    });
    f.onsubmit = async (e) => {
      e.preventDefault(); const x = collect(); const paper = staff && f.paper && f.paper.checked;
      if (!x.data.guardians.length) return c.toast('Add at least one parent or guardian.', true);
      if (!x.data.emergency.length) return c.toast('Add at least one emergency contact.', true);
      const have = (k) => files[k] || (opts.existing || []).some((d0) => d0.kind === k);
      if (!staff) { const miss = REQUIRED_DOCS.filter((k) => !have(k)); if (miss.length) return c.toast('Please add: ' + miss.map((k) => DOCS[k]).join(', '), true); }
      if (!paper && (!f.agree.checked || pad.empty() || !f.signed_name.value.trim())) return c.toast('Please tick the agreement, type your name and sign.', true);
      if (paper && !files.signed_forms && !(opts.existing || []).some((d0) => d0.kind === 'signed_forms')) return c.toast('Upload the scanned signed forms.', true);
      const btn = $('#go'); btn.disabled = true; btn.textContent = 'Saving…';
      try {
        let id = reg && reg.id;
        if (!id) {
          const { data, error } = await sd.from('sd_registrations').insert({ centre_id: x.centre_id, data: x.data, submitted_by: c.me().user_id, entered_by_staff: staff, status: 'draft' }).select('id').single();
          if (error) throw error; id = data.id;
        } else {
          const { error } = await sd.from('sd_registrations').update({ centre_id: x.centre_id, data: x.data, updated_at: new Date().toISOString() }).eq('id', id); if (error) throw error;
        }
        for (const [k, file] of Object.entries(files)) {
          if (!file) continue; const fl = await shrink(file); const path = `reg/${id}/${k}-${Date.now()}.${ext(fl)}`;
          btn.textContent = 'Uploading ' + DOCS[k] + '…'; await upload(sd, path, fl);
          const { error } = await sd.from('sd_documents').insert({ registration_id: id, kind: k, storage_path: path, file_name: file.name, uploaded_by: c.me().user_id }); if (error) throw error;
        }
        const patch = { status: 'submitted', submitted_at: new Date().toISOString(), updated_at: new Date().toISOString(),
          templates: Object.fromEntries(Object.entries(T).filter(([, t]) => t).map(([k, t]) => [k, { id: t.id, version: t.version }])) };
        if (!paper) {
          btn.textContent = 'Preparing signed forms…';
          const centre = R.centre[x.centre_id]; const vars = formVars(centre, x.data); const sig = { img: pad.png(), name: f.signed_name.value.trim(), date: fmtD(today()) };
          const blob = await makePdf(['tnc', 'indemnity', 'media_consent'].filter((k) => T[k]).map((k) => formHtml(c, centre, T[k], vars, sig)));
          const sigBlob = await (await fetch(sig.img)).blob();
          const sp = `reg/${id}/signature-${Date.now()}.png`; await upload(sd, sp, new File([sigBlob], 'signature.png', { type: 'image/png' }));
          const pp = `reg/${id}/signed-forms-${Date.now()}.pdf`; await upload(sd, pp, new File([blob], 'signed-forms.pdf', { type: 'application/pdf' }));
          const { error } = await sd.from('sd_documents').insert({ registration_id: id, kind: 'signed_forms', storage_path: pp, file_name: 'signed-forms.pdf', uploaded_by: c.me().user_id }); if (error) throw error;
          Object.assign(patch, { signed_name: sig.name, signed_at: new Date().toISOString(), signature_path: sp, pdf_path: pp });
        }
        const { error } = await sd.from('sd_registrations').update(patch).eq('id', id); if (error) throw error;
        c.toast(staff ? 'Saved. It is now waiting for review.' : 'Thank you. The centre will review your registration.');
        c.go(staff ? 'registrations' : 'children');
      } catch (err) { c.toast(c.friendly(err), true); btn.disabled = false; btn.textContent = 'Try again'; }
    };
  }

  // ---------------------------------------------------------------- import parsing (Excel export from the previous system)
  const KEEP = ['Student Name', 'Gender', 'DOB', 'Identity Card No', 'Birth Cert No', 'Enrollment Date', 'Standard', 'Address', 'Postal Code', 'State', 'School',
    'Medical Condition', 'Course', 'Status', 'Deactivation Date', 'Father Name', 'Father IC No', 'Father Contact', 'Father Email', 'Mother Name', 'Mother IC No',
    'Mother Contact', 'Mother Email', 'Primary Contact Person', 'Reference Source', 'Created Date'];
  function parseDate(v) {
    if (v == null || v === '' || v === '-') return '';
    if (v instanceof Date && !isNaN(v)) return iso(v);
    const s = String(v).trim(); let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    return '';
  }
  function icDate(ic) {
    const d = String(ic || '').replace(/\D/g, ''); if (d.length !== 12) return '';
    const yy = +d.slice(0, 2), mm = +d.slice(2, 4), dd = +d.slice(4, 6); if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return '';
    const cy = new Date().getFullYear() % 100; const y = (yy <= cy ? 2000 : 1900) + yy;
    return `${y}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  }
  function levelFrom(text) {
    const s = String(text || '').toLowerCase(); let m;
    if (/infant/.test(s)) return 'INFANT'; if (/playgroup/.test(s)) return 'PLAYGROUP';
    if ((m = s.match(/nursery\s*(\d)/))) return 'NURSERY' + m[1]; if ((m = s.match(/^k\s*(\d)/))) return 'K' + m[1];
    if ((m = s.match(/standard\s*(\d)/))) return 'STD' + m[1]; if ((m = s.match(/form\s*(\d)/))) return 'FORM' + m[1];
    return '';
  }
  function levelForAge(R, months) { if (months == null) return ''; const l = R.levels.find((x) => months >= x.age_from_months && months < x.age_to_months); return l ? l.code : (months >= 216 ? 'FORM5' : ''); }
  function progsFrom(course) {
    const s = String(course || ''); const out = [];
    if (/full day/i.test(s)) out.push('CC_FULL'); if (/half day/i.test(s)) out.push('CC_HALF'); if (/24 hour/i.test(s)) out.push('CC_24H');
    if (/school holiday/i.test(s)) out.push('SCHOOL_HOLIDAY'); if (/art/i.test(s)) out.push('ENRICH_ART'); if (/taekwondo/i.test(s)) out.push('ENRICH_TKD');
    if (/online tuition/i.test(s)) out.push('TUITION_ONLINE'); else if (/tuition/i.test(s)) out.push('TUITION');
    return out;
  }
  function suggest(R, raw) {
    const flags = []; const code = (c0) => (R.centres.find((x) => x.code === c0) || {}).id || '';
    const dobCol = parseDate(raw['DOB']); const icD = icDate(raw['Identity Card No']);
    const dob = dobCol || icD; if (dobCol && icD && dobCol !== icD) flags.push('Date of birth differs from IC');
    if (!dob) flags.push('No date of birth');
    const enrolled = parseDate(raw['Enrollment Date']) || parseDate(raw['Created Date']);
    const months = ageMonths(dob, enrolled || today());
    const stLevel = levelFrom(raw['Standard']); const ageLevel = levelForAge(R, months);
    if (stLevel && ageLevel) { const a = R.levels.findIndex((l) => l.code === stLevel), b = R.levels.findIndex((l) => l.code === ageLevel); if (Math.abs(a - b) > 1) flags.push('Standard does not match age'); }
    let centre = '';
    if (months != null) {
      if (months < 48) { centre = code('TASKA_GE'); if (enrolled && enrolled < '2025-01-01') { centre = code('EDEN_CC'); flags.push('Under 4 before Taska opened: suggested Eden Childcare'); } }
      else if (months < 84) { const sc = String(raw['School'] || '').toLowerCase(); centre = /dino/.test(sc) ? code('TADIKA_HD') : /genius/.test(sc) ? code('TADIKA_GE') : ''; if (!centre) flags.push('Pick a Tadika'); }
      else centre = code('EDEN_CC');
    }
    const status = /deactivat/i.test(raw['Status'] || '') ? 'withdrawn' : 'enrolled';
    return { flags, suggested: { dob, enrolled_on: enrolled, age_months: months, level_code: stLevel || ageLevel, centre_id: centre, status, left_on: parseDate(raw['Deactivation Date']), programme_codes: progsFrom(raw['Course']) } };
  }
  function importChild(raw, sg) {
    const med = String(raw['Medical Condition'] || '').trim();
    const icDigits = String(raw['Identity Card No'] || '').replace(/\D/g, '');
    return { full_name: String(raw['Student Name'] || '').trim(), gender: /^m/i.test(raw['Gender'] || '') ? 'male' : /^f/i.test(raw['Gender'] || '') ? 'female' : '',
      dob: sg.dob, mykid_no: icDigits.length === 12 ? `${icDigits.slice(0, 6)}-${icDigits.slice(6, 8)}-${icDigits.slice(8)}` : String(raw['Identity Card No'] || '').trim(),
      birth_cert_no: String(raw['Birth Cert No'] || '').replace(/^-$/, '').trim(), address: String(raw['Address'] || '').trim(), postcode: String(raw['Postal Code'] || '').trim(),
      state: String(raw['State'] || '').trim(), school: String(raw['School'] || '').replace(/^-$/, '').trim(),
      medical_notes: /^(no|na|n\/a|nil|none|-|tiada)$/i.test(med) ? '' : med, level_code: sg.level_code, programme_codes: sg.programme_codes,
      enrolled_on: sg.enrolled_on, left_on: sg.status === 'withdrawn' ? sg.left_on : '', left_reason: sg.status === 'withdrawn' ? 'Deactivated in the previous system' : '' };
  }
  function importGuardians(raw) {
    const prim = String(raw['Primary Contact Person'] || '').toLowerCase();
    const g = [];
    [['Father', 'father'], ['Mother', 'mother']].forEach(([p, rel]) => {
      const name = String(raw[p + ' Name'] || '').trim(); if (!name || name === '-') return;
      g.push({ relationship: rel, full_name: name, ic_passport: String(raw[p + ' IC No'] || '').replace(/^-$/, '').trim(), phone: String(raw[p + ' Contact'] || '').replace(/^-$/, '').trim(),
        email: String(raw[p + ' Email'] || '').replace(/^-$/, '').trim(), is_primary: prim.includes(rel) });
    });
    if (g.length && !g.some((x) => x.is_primary)) g[0].is_primary = true;
    return g;
  }

  // ---------------------------------------------------------------- pages
  function pages(c) {
    const esc = c.esc;
    const P = {
      // ------------------------------------------------ students list
      async students() {
        const sd = c.sd(), R = await ref(c);
        const st = (c.arg() && c.arg().filters) || { centre: '', status: 'enrolled', level: '', q: '' };
        const rows = await c.q(sd.from('sd_students').select('id,student_no,full_name,name_zh,gender,dob,status,centre_id,level_code,enrolled_on').order('full_name').limit(5000));
        const list = rows.filter((r) => (!st.centre || r.centre_id === st.centre) && (!st.status || r.status === st.status) && (!st.level || r.level_code === st.level)
          && (!st.q || (r.full_name + ' ' + r.name_zh + ' ' + r.student_no).toLowerCase().includes(st.q.toLowerCase())));
        const editor = editCentres(c, R).length > 0;
        c.main().innerHTML = `<div class="row between"><h1>Students</h1><div>${editor ? '<button class="btn primary" id="nr">New registration</button> ' : ''}<button class="btn" id="ex">Export list</button></div></div>
          <div class="card"><div class="row"><label>Search<input id="fq" value="${esc(st.q)}" placeholder="Name or SID"></label>
            <label>Centre<select id="fc"><option value="">All my centres</option>${R.centres.map((x) => `<option value="${x.id}" ${st.centre === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
            <label>Status<select id="fs"><option value="">All</option>${Object.entries(STATUS).map(([k, l]) => `<option value="${k}" ${st.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
            <label>Level<select id="fl"><option value="">All</option>${R.levels.map((l) => `<option value="${l.code}" ${st.level === l.code ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label></div>
          <p class="muted small">${list.length} of ${rows.length} students</p>
          <table class="tbl click"><thead><tr><th>SID</th><th>Name</th><th>Centre</th><th>Level</th><th>Age</th><th>Status</th></tr></thead><tbody>
          ${list.slice(0, 500).map((r) => `<tr data-id="${r.id}"><td class="tiny">${esc(r.student_no)}</td><td><b>${esc(r.full_name)}</b> ${esc(r.name_zh)}</td><td>${esc((R.centre[r.centre_id] || {}).name || '')}</td>
            <td>${esc((R.level[r.level_code] || {}).name || '')}</td><td>${esc(ageText(r.dob))}</td><td><span class="pill ${r.status}">${esc(STATUS[r.status])}</span></td></tr>`).join('') || '<tr><td colspan="6" class="muted">No students.</td></tr>'}
          </tbody></table>${list.length > 500 ? '<p class="muted small">Showing the first 500; narrow the search.</p>' : ''}</div>`;
        const refilter = () => c.go('students', { filters: { q: $('#fq').value.trim(), centre: $('#fc').value, status: $('#fs').value, level: $('#fl').value } });
        $('#fc').onchange = refilter; $('#fs').onchange = refilter; $('#fl').onchange = refilter; $('#fq').onchange = refilter;
        $$('tr[data-id]').forEach((tr) => tr.onclick = () => c.go('student', { id: tr.dataset.id }));
        const nr = $('#nr'); if (nr) nr.onclick = () => c.go('register');
        $('#ex').onclick = () => download(`students-${today()}.csv`, csv([['SID', 'Name', 'Chinese name', 'Gender', 'Date of birth', 'Centre', 'Level', 'Status', 'Enrolled'],
          ...list.map((r) => [r.student_no, r.full_name, r.name_zh, r.gender, r.dob, (R.centre[r.centre_id] || {}).name, (R.level[r.level_code] || {}).name, STATUS[r.status], r.enrolled_on])]));
      },

      // ------------------------------------------------ student profile
      async student() {
        const sd = c.sd(), R = await ref(c), id = (c.arg() || {}).id; const tab = (c.arg() || {}).tab || 'details';
        const s = (await c.q(sd.from('sd_students').select('*').eq('id', id)))[0]; if (!s) { c.main().innerHTML = '<p>Not found.</p>'; return; }
        const [priv, links, pickups, emerg, custody, docs, hist] = await Promise.all([
          c.q(sd.from('sd_student_private').select('*').eq('student_id', id)), c.q(sd.from('sd_student_guardians').select('*').eq('student_id', id).order('sort')),
          c.q(sd.from('sd_pickup_persons').select('*').eq('student_id', id).order('created_at')), c.q(sd.from('sd_emergency_contacts').select('*').eq('student_id', id).order('sort')),
          c.mode() === 'staff' ? c.q(sd.from('sd_custody_notes').select('*').eq('student_id', id).eq('active', true)) : Promise.resolve([]),
          c.q(sd.from('sd_documents').select('*').eq('student_id', id).order('created_at', { ascending: false })),
          c.q(sd.from('sd_student_history').select('*').eq('student_id', id).order('at', { ascending: false }))]);
        const gids = links.map((l) => l.guardian_id);
        const [gs, gp] = gids.length ? await Promise.all([c.q(sd.from('sd_guardians').select('*').in('id', gids)), c.q(sd.from('sd_guardian_private').select('*').in('guardian_id', gids))]) : [[], []];
        const p = priv[0]; const staff = c.mode() === 'staff'; const edit = staff && canEdit(c, s.centre_id); const seesPrivate = !!p;
        const photo = s.photo_path ? await signedUrl(sd, s.photo_path) : '';   // teachers may see the child's photo (to recognise the child)
        const tabs = [['details', 'Details'], ['family', 'Family'], ['pickup', 'Pick-up & emergency'], ['health', 'Health'], ['documents', 'Documents'], ['history', 'History']];
        let body = '';
        if (tab === 'details') {
          body = edit ? `<form id="df" class="form"><div class="row"><label>Full name<input name="full_name" value="${esc(s.full_name)}"></label><label>Chinese name<input name="name_zh" value="${esc(s.name_zh)}"></label>
              <label>Gender<select name="gender"><option value="">—</option><option value="male" ${s.gender === 'male' ? 'selected' : ''}>Male</option><option value="female" ${s.gender === 'female' ? 'selected' : ''}>Female</option></select></label><label>Date of birth<input type="date" name="dob" value="${esc(s.dob || '')}"></label></div>
            <div class="row"><label>Centre<select name="centre_id">${editCentres(c, R).map((x) => `<option value="${x.id}" ${x.id === s.centre_id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
              <label>Level<select name="level_code"><option value="">—</option>${R.levels.map((l) => `<option value="${l.code}" ${l.code === s.level_code ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
              <label>Status<select name="status">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}" ${k === s.status ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
              <label>Enrolled on<input type="date" name="enrolled_on" value="${esc(s.enrolled_on || '')}"></label><label>Left on<input type="date" name="left_on" value="${esc(s.left_on || '')}"></label></div>
            <div class="row"><label>Reason (status change)<input name="left_reason" value="${esc(s.left_reason)}"></label></div>
            <div class="checks">${R.programmes.map((pr) => `<label class="check"><input type="checkbox" name="prog" value="${pr.code}" ${(s.programme_codes || []).includes(pr.code) ? 'checked' : ''}><span>${esc(pr.name)}</span></label>`).join('')}</div>
            <div class="row"><label>Address<input name="address" value="${esc(s.address)}"></label><label>Postcode<input name="postcode" value="${esc(s.postcode)}"></label><label>State<input name="state" value="${esc(s.state)}"></label></div>
            <div class="row"><label>Home language<input name="home_language" value="${esc(s.home_language)}"></label><label>School<input name="school" value="${esc(s.school)}"></label></div>
            ${seesPrivate ? `<div class="row"><label>MyKid no.<input name="mykid_no" value="${esc(p.mykid_no)}"></label><label>Birth certificate no.<input name="birth_cert_no" value="${esc(p.birth_cert_no)}"></label><label>Nationality<input name="nationality" value="${esc(p.nationality)}"></label></div>` : ''}
            <label class="doc">Change photo<input type="file" accept="image/*" capture="user" id="ph"></label>
            <button class="btn primary">Save</button></form>`
            : `<dl class="dl"><dt>Gender</dt><dd>${esc(s.gender)}</dd><dt>Date of birth</dt><dd>${esc(fmtD(s.dob))} (${esc(ageText(s.dob))})</dd><dt>Level</dt><dd>${esc((R.level[s.level_code] || {}).name || '')}</dd>
              <dt>Programmes</dt><dd>${esc((s.programme_codes || []).map((x) => (R.programmes.find((y) => y.code === x) || {}).name || x).join(', '))}</dd><dt>Enrolled</dt><dd>${esc(fmtD(s.enrolled_on))}</dd>
              ${seesPrivate ? `<dt>MyKid</dt><dd>${esc(p.mykid_no)}</dd><dt>Birth cert.</dt><dd>${esc(p.birth_cert_no)}</dd>` : ''}</dl>`;
        } else if (tab === 'family') {
          body = `<table class="tbl"><thead><tr><th>Name</th><th>Relationship</th><th>Mobile</th><th>Email</th>${seesPrivate ? '<th>IC / passport</th>' : ''}<th>Collects</th><th>App</th></tr></thead><tbody>
            ${links.map((l) => { const g = gs.find((x) => x.id === l.guardian_id) || {}; const gpr = gp.find((x) => x.guardian_id === l.guardian_id);
              return `<tr><td><b>${esc(g.full_name)}</b>${l.is_primary ? ' <span class="pill">main</span>' : ''}</td><td>${esc(REL[l.relationship])}</td><td>${esc(g.phone)}</td><td>${esc(g.email)}</td>
              ${seesPrivate ? `<td>${esc(gpr ? gpr.ic_passport : '')}</td>` : ''}<td>${l.can_pickup ? 'Yes' : 'No'}</td><td>${g.user_id ? 'Linked' : '—'}</td></tr>`; }).join('') || '<tr><td colspan="7" class="muted">No guardians.</td></tr>'}</tbody></table>
            ${edit ? `<h3>Add a guardian</h3><form id="gf" class="form">${personRow(c, 'guardian', { relationship: 'guardian', can_pickup: true }, 0)}<button class="btn primary">Add</button></form>` : ''}`;
        } else if (tab === 'pickup') {
          body = `${custody.length ? `<div class="card warn"><b>Custody notice</b>${custody.map((k) => `<p><b>${esc(k.restricted_person)}</b> ${esc(k.details)}</p>`).join('')}</div>` : ''}
            <h3>Authorised to collect</h3><table class="tbl"><thead><tr><th>Name</th><th>Relationship</th><th>Mobile</th><th>IC last 4</th>${edit ? '<th></th>' : ''}</tr></thead><tbody>
            ${links.filter((l) => l.can_pickup).map((l) => { const g = gs.find((x) => x.id === l.guardian_id) || {}; return `<tr><td>${esc(g.full_name)}</td><td>${esc(REL[l.relationship])}</td><td>${esc(g.phone)}</td><td></td>${edit ? '<td></td>' : ''}</tr>`; }).join('')}
            ${pickups.filter((x) => x.active).map((x) => `<tr><td>${esc(x.full_name)}</td><td>${esc(x.relationship)}</td><td>${esc(x.phone)}</td><td>${esc(x.ic_last4)}</td>${edit ? `<td><button class="btn small danger" data-off="${x.id}">Remove</button></td>` : ''}</tr>`).join('')}</tbody></table>
            ${edit ? `<form id="pf" class="form">${personRow(c, 'pickup', {}, 0)}<button class="btn small primary">Add person</button></form>` : ''}
            <h3>Emergency contacts</h3><table class="tbl"><tbody>${emerg.map((x) => `<tr><td>${esc(x.full_name)}</td><td>${esc(x.relationship)}</td><td>${esc(x.phone)}</td>${edit ? `<td><button class="btn small danger" data-em="${x.id}">Remove</button></td>` : ''}</tr>`).join('') || '<tr><td class="muted">None.</td></tr>'}</tbody></table>
            ${edit ? `<form id="ef" class="form">${personRow(c, 'emergency', {}, 0)}<button class="btn small primary">Add contact</button></form>
              <h3>Custody notice</h3><form id="cf" class="form"><div class="row"><label>Person NOT allowed to collect<input name="restricted_person"></label><label>Details / court order<input name="details" required></label></div><button class="btn small">Add notice</button></form>` : ''}`;
        } else if (tab === 'health') {
          body = edit ? `<form id="hf" class="form"><label>Medical conditions<textarea name="medical_notes" rows="3">${esc(s.medical_notes)}</textarea></label><label>Allergies<textarea name="allergies" rows="2">${esc(s.allergies)}</textarea></label>
            <label>Special needs<textarea name="special_needs" rows="2">${esc(s.special_needs)}</textarea></label><button class="btn primary">Save</button></form>`
            : `<dl class="dl"><dt>Medical</dt><dd>${esc(s.medical_notes || '—')}</dd><dt>Allergies</dt><dd class="${s.allergies ? 'bad' : ''}">${esc(s.allergies || '—')}</dd><dt>Special needs</dt><dd>${esc(s.special_needs || '—')}</dd></dl>`;
        } else if (tab === 'documents') {
          if (!seesPrivate && staff) {
            const mine = await c.q(sd.from('sd_access_requests').select('*').eq('student_id', id).eq('requester_id', c.me().user_id).order('created_at', { ascending: false }));
            body = `<div class="card warn">Documents and identity numbers need approval for teachers. ${mine[0] ? `Your last request: <b>${esc(mine[0].status)}</b>${mine[0].expires_at ? ' until ' + esc(c.fmtDT(mine[0].expires_at)) : ''}.` : ''}</div>
              <form id="arf" class="form"><label>Why do you need access?<input name="reason" required></label><button class="btn primary">Request access</button></form>`;
          } else {
            const urls = await Promise.all(docs.map((x) => signedUrl(sd, x.storage_path)));
            body = `<table class="tbl"><thead><tr><th>Document</th><th>File</th><th>Expires / review</th><th>Added</th></tr></thead><tbody>
              ${docs.map((x, i) => `<tr><td>${esc(DOCS[x.kind])}</td><td><a href="${esc(urls[i])}" target="_blank" rel="noopener">${esc(x.file_name || 'Open')}</a></td>
                <td>${edit ? `<input type="date" class="in" data-exp="${x.id}" value="${esc(x.expires_on || '')}">` : esc(fmtD(x.expires_on))}</td><td>${esc(c.fmtDT(x.created_at))}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No documents.</td></tr>'}</tbody></table>
              ${edit ? `<form id="uf" class="form"><div class="row"><label>Kind<select name="kind">${Object.entries(DOCS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
                <label>File<input type="file" name="file" accept="image/*,application/pdf" required></label><label>Expires on<input type="date" name="expires_on"></label></div><button class="btn primary">Upload</button></form>` : ''}`;
          }
        } else if (tab === 'history') {
          body = `<table class="tbl"><thead><tr><th>When</th><th>Change</th><th>From</th><th>To</th><th>Reason / note</th></tr></thead><tbody>
            ${hist.map((h) => { const nm = (v) => (h.kind === 'centre' ? ((R.centre[v] || {}).name || v) : h.kind === 'level' ? ((R.level[v] || {}).name || v) : h.kind === 'status' ? (STATUS[v] || v) : v);
              return `<tr><td>${esc(c.fmtDT(h.at))}</td><td>${esc(h.kind)}</td><td>${esc(nm(h.from_value))}</td><td>${esc(nm(h.to_value))}</td><td>${esc(h.reason)}</td></tr>`; }).join('') || '<tr><td colspan="5" class="muted">No changes yet.</td></tr>'}</tbody></table>
            ${edit ? '<form id="nf" class="form"><label>Add a note<input name="note" required></label><button class="btn small">Add note</button></form>' : ''}`;
        }
        c.main().innerHTML = `<button class="btn link" id="bk">← ${staff ? 'Students' : 'My children'}</button>
          <div class="card prof">${photo ? `<img class="avatar" src="${esc(photo)}" alt="">` : '<div class="avatar ph"></div>'}<div><h1>${esc(s.full_name)} <span class="muted">${esc(s.name_zh)}</span></h1>
            <div class="muted">${esc(s.student_no)} · ${esc((R.centre[s.centre_id] || {}).name || '')} · ${esc(ageText(s.dob))} · <span class="pill ${s.status}">${esc(STATUS[s.status])}</span></div>
            ${s.allergies ? `<div class="bad small">Allergies: ${esc(s.allergies)}</div>` : ''}${custody.length ? '<div class="bad small">Custody notice on file</div>' : ''}</div></div>
          <div class="tabs left">${tabs.map(([k, l]) => `<button class="tab ${k === tab ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div><div class="card">${body}</div>`;
        $('#bk').onclick = () => c.go(staff ? 'students' : 'children');
        $$('.tab[data-t]').forEach((b) => b.onclick = () => c.go('student', { id, tab: b.dataset.t }));
        const reload = () => c.go('student', { id, tab });
        const save = async (promise, msg) => { const { error } = await promise; if (error) return c.toast(c.friendly(error), true); c.toast(msg || 'Saved.'); reload(); };
        const df = $('#df'); if (df) df.onsubmit = async (e) => {
          e.preventDefault(); const f = e.target; const val = (n) => f[n].value.trim();
          const patch = { full_name: val('full_name'), name_zh: val('name_zh'), gender: val('gender'), dob: val('dob') || null, centre_id: val('centre_id'), level_code: val('level_code') || null,
            status: val('status'), enrolled_on: val('enrolled_on') || null, left_on: val('left_on') || null, left_reason: val('left_reason'), address: val('address'), postcode: val('postcode'),
            state: val('state'), home_language: val('home_language'), school: val('school'), programme_codes: $$('[name="prog"]:checked', f).map((x) => x.value) };
          const fl = $('#ph').files[0];
          if (fl) { const sf = await shrink(fl); patch.photo_path = await upload(sd, `stu/${id}/photo-${Date.now()}.${ext(sf)}`, sf); }
          const { error } = await sd.from('sd_students').update(patch).eq('id', id); if (error) return c.toast(c.friendly(error), true);
          if (seesPrivate) { const r2 = await sd.from('sd_student_private').update({ mykid_no: val('mykid_no'), birth_cert_no: val('birth_cert_no'), nationality: val('nationality'), updated_at: new Date().toISOString() }).eq('student_id', id); if (r2.error) return c.toast(c.friendly(r2.error), true); }
          c.toast('Saved.'); reload();
        };
        const hf = $('#hf'); if (hf) hf.onsubmit = (e) => { e.preventDefault(); save(sd.from('sd_students').update({ medical_notes: e.target.medical_notes.value.trim(), allergies: e.target.allergies.value.trim(), special_needs: e.target.special_needs.value.trim() }).eq('id', id)); };
        const gf = $('#gf'); if (gf) gf.onsubmit = async (e) => {
          e.preventDefault(); const r = $('[data-g]', gf); const v = (n) => { const el = $(`[name="${n}"]`, r); return el.type === 'checkbox' ? el.checked : el.value.trim(); };
          if (!v('full_name')) return c.toast('Enter a name.', true);
          const { data: g, error } = await sd.from('sd_guardians').insert({ full_name: v('full_name'), phone: v('phone'), email: v('email'), occupation: v('occupation') }).select('id').single(); if (error) return c.toast(c.friendly(error), true);
          const a = await sd.from('sd_guardian_private').insert({ guardian_id: g.id, ic_passport: v('ic_passport') }); if (a.error) return c.toast(c.friendly(a.error), true);
          save(sd.from('sd_student_guardians').insert({ student_id: id, guardian_id: g.id, relationship: v('relationship'), is_primary: v('is_primary'), can_pickup: v('can_pickup'), sort: links.length + 1 }), 'Guardian added.');
        };
        const pf = $('#pf'); if (pf) pf.onsubmit = (e) => { e.preventDefault(); const r = $('[data-p]', pf); const v = (n) => $(`[name="${n}"]`, r).value.trim(); if (!v('full_name')) return;
          save(sd.from('sd_pickup_persons').insert({ student_id: id, full_name: v('full_name'), relationship: v('relationship'), phone: v('phone'), ic_last4: v('ic_last4') })); };
        const ef = $('#ef'); if (ef) ef.onsubmit = (e) => { e.preventDefault(); const r = $('[data-e]', ef); const v = (n) => $(`[name="${n}"]`, r).value.trim(); if (!v('full_name') || !v('phone')) return c.toast('Name and number, please.', true);
          save(sd.from('sd_emergency_contacts').insert({ student_id: id, full_name: v('full_name'), relationship: v('relationship'), phone: v('phone'), sort: emerg.length + 1 })); };
        const cf = $('#cf'); if (cf) cf.onsubmit = (e) => { e.preventDefault(); save(sd.from('sd_custody_notes').insert({ student_id: id, restricted_person: e.target.restricted_person.value.trim(), details: e.target.details.value.trim(), created_by: c.me().user_id })); };
        $$('[data-off]').forEach((b) => b.onclick = () => save(sd.from('sd_pickup_persons').update({ active: false }).eq('id', b.dataset.off), 'Removed.'));
        $$('[data-em]').forEach((b) => b.onclick = () => save(sd.from('sd_emergency_contacts').delete().eq('id', b.dataset.em), 'Removed.'));
        $$('[data-exp]').forEach((i) => i.onchange = () => save(sd.from('sd_documents').update({ expires_on: i.value || null }).eq('id', i.dataset.exp)));
        const uf = $('#uf'); if (uf) uf.onsubmit = async (e) => {
          e.preventDefault(); const f = e.target; const fl = await shrink(f.file.files[0]);
          try { const path = await upload(sd, `stu/${id}/${f.kind.value}-${Date.now()}.${ext(fl)}`, fl);
            save(sd.from('sd_documents').insert({ student_id: id, kind: f.kind.value, storage_path: path, file_name: f.file.files[0].name, expires_on: f.expires_on.value || null, uploaded_by: c.me().user_id }), 'Uploaded.');
          } catch (err) { c.toast(c.friendly(err), true); }
        };
        const nf = $('#nf'); if (nf) nf.onsubmit = (e) => { e.preventDefault(); save(sd.from('sd_student_history').insert({ student_id: id, kind: 'note', reason: e.target.note.value.trim(), by_user: c.me().user_id }), 'Note added.'); };
        const arf = $('#arf'); if (arf) arf.onsubmit = (e) => { e.preventDefault(); save(sd.from('sd_access_requests').insert({ student_id: id, requester_id: c.me().user_id, reason: e.target.reason.value.trim() }), 'Request sent to HQ.'); };
      },

      // ------------------------------------------------ registrations queue (staff) and review
      async registrations() {
        const sd = c.sd(), R = await ref(c); const st = (c.arg() || {}).status || 'submitted';
        const rows = await c.q(sd.from('sd_registrations').select('id,centre_id,status,data,submitted_at,created_at,entered_by_staff,review_note,student_id').order('created_at', { ascending: false }).limit(500));
        const list = rows.filter((r) => !st || r.status === st);
        c.main().innerHTML = `<div class="row between"><h1>Registrations</h1><button class="btn primary" id="nr">New registration (office)</button></div>
          <div class="tabs left">${[['submitted', 'Waiting for review'], ['changes_requested', 'Changes requested'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['draft', 'Drafts'], ['', 'All']].map(([k, l]) => `<button class="tab ${k === st ? 'on' : ''}" data-s="${k}">${l} (${rows.filter((r) => !k || r.status === k).length})</button>`).join('')}</div>
          <div class="card"><table class="tbl click"><thead><tr><th>Child</th><th>Centre</th><th>Submitted</th><th>By</th><th>Status</th></tr></thead><tbody>
          ${list.map((r) => `<tr data-id="${r.id}"><td><b>${esc((r.data.child || {}).full_name)}</b></td><td>${esc((R.centre[r.centre_id] || {}).name)}</td><td>${esc(c.fmtDT(r.submitted_at || r.created_at))}</td>
            <td>${r.entered_by_staff ? 'Office' : 'Parent (online)'}</td><td><span class="pill ${r.status}">${esc(REG[r.status])}</span></td></tr>`).join('') || '<tr><td colspan="5" class="muted">None.</td></tr>'}</tbody></table></div>`;
        $$('.tab[data-s]').forEach((b) => b.onclick = () => c.go('registrations', { status: b.dataset.s }));
        $$('tr[data-id]').forEach((tr) => tr.onclick = () => c.go('registration', { id: tr.dataset.id }));
        $('#nr').onclick = () => c.go('register');
      },
      async registration() {
        const sd = c.sd(), R = await ref(c), id = (c.arg() || {}).id;
        const r = (await c.q(sd.from('sd_registrations').select('*').eq('id', id)))[0]; if (!r) { c.main().innerHTML = '<p>Not found.</p>'; return; }
        const docs = await c.q(sd.from('sd_documents').select('*').eq('registration_id', id).order('created_at'));
        const urls = await Promise.all(docs.map((x) => signedUrl(sd, x.storage_path)));
        const d = r.data || {}, ch = d.child || {}; const staff = c.mode() === 'staff'; const can = staff && canEdit(c, r.centre_id);
        const kv = (o, keys) => keys.filter(([k]) => o[k]).map(([k, l]) => `<dt>${l}</dt><dd>${esc(Array.isArray(o[k]) ? o[k].join(', ') : o[k])}</dd>`).join('');
        c.main().innerHTML = `<button class="btn link" id="bk">← ${staff ? 'Registrations' : 'My children'}</button>
          <div class="row between"><h1>${esc(ch.full_name)} <span class="muted">${esc(ch.name_zh)}</span></h1><span class="pill ${r.status}">${esc(REG[r.status])}</span></div>
          ${r.review_note ? `<div class="card warn"><b>Note:</b> ${esc(r.review_note)}</div>` : ''}
          <div class="grid2"><div class="card"><h3>Child · ${esc((R.centre[r.centre_id] || {}).name)}</h3><dl class="dl">${kv(ch, [['dob', 'Date of birth'], ['gender', 'Gender'], ['mykid_no', 'MyKid'], ['birth_cert_no', 'Birth cert.'], ['nationality', 'Nationality'], ['level_code', 'Level'], ['programme_codes', 'Programmes'], ['enrolled_on', 'Start date'], ['address', 'Address'], ['postcode', 'Postcode'], ['state', 'State'], ['home_language', 'Language'], ['school', 'School'], ['medical_notes', 'Medical'], ['allergies', 'Allergies'], ['special_needs', 'Special needs']])}</dl></div>
            <div class="card"><h3>Parents / guardians</h3>${(d.guardians || []).map((g) => `<dl class="dl">${kv({ ...g, relationship: REL[g.relationship] }, [['relationship', 'Relationship'], ['full_name', 'Name'], ['ic_passport', 'IC / passport'], ['phone', 'Mobile'], ['email', 'Email'], ['occupation', 'Occupation']])}<dt>Main / collects</dt><dd>${g.is_primary ? 'Main contact' : '—'} / ${g.can_pickup ? 'Yes' : 'No'}</dd></dl>`).join('<hr>')}</div>
            <div class="card"><h3>Pick-up and emergency</h3>${(d.pickups || []).map((x) => `<div>${esc(x.full_name)} · ${esc(x.relationship)} · ${esc(x.phone)} · IC …${esc(x.ic_last4)}</div>`).join('') || '<div class="muted">No other pick-up persons.</div>'}
              <hr>${(d.emergency || []).map((x) => `<div>${esc(x.full_name)} · ${esc(x.relationship)} · ${esc(x.phone)}</div>`).join('')}<hr><div>Media consent: <b>${d.consents && d.consents.media === true ? 'Given' : d.consents && d.consents.media === false ? 'Not given' : '—'}</b></div></div>
            <div class="card"><h3>Documents</h3>${docs.map((x, i) => `<div><a href="${esc(urls[i])}" target="_blank" rel="noopener">${esc(DOCS[x.kind])}</a> <span class="tiny muted">${esc(x.file_name)}</span></div>`).join('') || '<div class="muted">None.</div>'}
              ${r.signed_name ? `<p class="small">Signed by <b>${esc(r.signed_name)}</b> on ${esc(c.fmtDT(r.signed_at))}</p>` : ''}</div></div>
          ${can && r.status === 'submitted' ? `<div class="card"><h3>Decision</h3><label>Note to the parent (needed for changes or rejection)<input id="nt"></label>
            <div class="row"><button class="btn primary" id="ap">Approve and enrol</button><button class="btn" id="cr">Request changes</button><button class="btn danger" id="rj">Reject</button></div></div>` : ''}
          ${r.student_id ? `<button class="btn" id="os">Open student record</button>` : ''}
          ${!staff && r.status === 'changes_requested' ? '<button class="btn primary" id="ed">Edit and resubmit</button>' : ''}
          ${staff && can && ['draft', 'changes_requested'].includes(r.status) && r.entered_by_staff ? '<button class="btn primary" id="ed">Edit and submit</button>' : ''}`;
        $('#bk').onclick = () => c.go(staff ? 'registrations' : 'children');
        const os = $('#os'); if (os) os.onclick = () => c.go('student', { id: r.student_id });
        const ed = $('#ed'); if (ed) ed.onclick = () => c.go('register', { reg: r, existing: docs });
        const ap = $('#ap'); if (ap) ap.onclick = async () => {
          if (!confirm('Approve this registration and create the student record?')) return;
          const { data, error } = await sd.rpc('sd_approve_registration', { p_reg: id, p_note: $('#nt').value.trim() }); if (error) return c.toast(c.friendly(error), true);
          c.toast('Enrolled.'); c.go('student', { id: data });
        };
        const decide = async (status) => { const note = $('#nt').value.trim(); if (!note) return c.toast('Please write a note for the parent.', true);
          const { error } = await sd.from('sd_registrations').update({ status, review_note: note, reviewed_by: c.me().user_id, reviewed_at: new Date().toISOString() }).eq('id', id);
          if (error) return c.toast(c.friendly(error), true); c.toast('Saved.'); c.go('registrations'); };
        const cr = $('#cr'); if (cr) cr.onclick = () => decide('changes_requested');
        const rj = $('#rj'); if (rj) rj.onclick = () => decide('rejected');
      },
      async register() { const a = c.arg() || {}; await registrationForm(c, { reg: a.reg || null, existing: a.existing || [] }); },

      // ------------------------------------------------ parent: my children
      async children() {
        const sd = c.sd(), R = await ref(c);
        const [kids, regs] = await Promise.all([c.q(sd.from('sd_students').select('id,full_name,name_zh,student_no,centre_id,status,dob').order('full_name')),
          c.q(sd.from('sd_registrations').select('id,centre_id,status,data,review_note,created_at').order('created_at', { ascending: false }))]);
        c.main().innerHTML = `<div class="row between"><h1>My children</h1><button class="btn primary" id="rg">Register a child</button></div>
          <div class="card">${kids.map((k) => `<div class="kid" data-id="${k.id}"><b>${esc(k.full_name)}</b> ${esc(k.name_zh)}<div class="muted small">${esc(k.student_no)} · ${esc((R.centre[k.centre_id] || {}).name)} · ${esc(ageText(k.dob))} · ${esc(STATUS[k.status])}</div></div>`).join('')
            || '<p class="muted">No children linked yet. When the centre records your child with this email address, they appear here. If you gave the centre a different email, please ask the office to update it.</p>'}</div>
          ${regs.length ? `<div class="card"><h3>My registrations</h3><table class="tbl click"><tbody>${regs.map((r) => `<tr data-r="${r.id}"><td>${esc((r.data.child || {}).full_name)}</td><td>${esc((R.centre[r.centre_id] || {}).name)}</td><td><span class="pill ${r.status}">${esc(REG[r.status])}</span></td><td class="small">${esc(r.review_note)}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
        $('#rg').onclick = () => c.go('register');
        $$('.kid').forEach((x) => x.onclick = () => c.go('student', { id: x.dataset.id }));
        $$('tr[data-r]').forEach((x) => x.onclick = () => c.go('registration', { id: x.dataset.r }));
      },

      // ------------------------------------------------ access requests
      async accessreq() {
        const sd = c.sd();
        const [rows, setting] = await Promise.all([c.q(sd.from('sd_access_requests').select('*').order('created_at', { ascending: false }).limit(300)), c.q(sd.from('sd_settings').select('*').in('key', ['access_request_days', 'access_approvers']))]);
        const sids = [...new Set(rows.map((r) => r.student_id))]; const uids = [...new Set(rows.map((r) => r.requester_id))];
        const [studs, users] = await Promise.all([sids.length ? c.q(sd.from('sd_students').select('id,full_name,student_no').in('id', sids)) : [], uids.length ? c.q(sd.from('sd_users').select('id,email').in('id', uids)) : []]);
        const sv = (k) => ((setting.find((x) => x.key === k) || {}).value);
        c.main().innerHTML = `<h1>Document access requests</h1>
          ${c.isHQ() ? `<div class="card"><h3>Rules</h3><form id="rf" class="row"><label>Access lasts (days)<input type="number" min="1" max="90" name="days" value="${esc(sv('access_request_days') || 7)}"></label>
            <label>Who approves<select name="who"><option value="hq" ${sv('access_approvers') === 'hq' ? 'selected' : ''}>HQ only</option><option value="hq_and_managers" ${sv('access_approvers') === 'hq_and_managers' ? 'selected' : ''}>HQ and centre managers</option></select></label><button class="btn">Save</button></form></div>` : ''}
          <div class="card"><table class="tbl"><thead><tr><th>Requested</th><th>Teacher</th><th>Child</th><th>Reason</th><th>Status</th><th></th></tr></thead><tbody>
          ${rows.map((r) => { const s = studs.find((x) => x.id === r.student_id) || {}; const u = users.find((x) => x.id === r.requester_id) || {};
            return `<tr><td>${esc(c.fmtDT(r.created_at))}</td><td>${esc(u.email || 'me')}</td><td>${esc(s.full_name)} <span class="tiny muted">${esc(s.student_no)}</span></td><td>${esc(r.reason)}</td>
            <td><span class="pill ${r.status}">${esc(r.status)}</span>${r.expires_at ? `<div class="tiny muted">until ${esc(c.fmtDT(r.expires_at))}</div>` : ''}</td>
            <td>${r.status === 'pending' && r.requester_id !== c.me().user_id ? `<button class="btn small primary" data-a="${r.id}">Approve</button> <button class="btn small" data-x="${r.id}">Reject</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="6" class="muted">No requests.</td></tr>'}</tbody></table></div>`;
        const go = async (rid, status) => { const { error } = await sd.from('sd_access_requests').update({ status }).eq('id', rid); if (error) return c.toast(c.friendly(error), true); c.render(); };
        $$('[data-a]').forEach((b) => b.onclick = () => go(b.dataset.a, 'approved')); $$('[data-x]').forEach((b) => b.onclick = () => go(b.dataset.x, 'rejected'));
        const rf = $('#rf'); if (rf) rf.onsubmit = async (e) => { e.preventDefault();
          const a = await sd.from('sd_settings').update({ value: Number(e.target.days.value) }).eq('key', 'access_request_days'); const b = await sd.from('sd_settings').update({ value: e.target.who.value }).eq('key', 'access_approvers');
          (a.error || b.error) ? c.toast(c.friendly(a.error || b.error), true) : c.toast('Saved.'); };
      },

      // ------------------------------------------------ import review (HQ)
      async imports() {
        const sd = c.sd(), R = await ref(c); const a = c.arg() || {}; const batch = a.batch || ''; const fil = a.filter || 'pending';
        const batches = await c.q(sd.from('sd_import_rows').select('batch,status').limit(20000));
        const bnames = [...new Set(batches.map((b) => b.batch))].sort().reverse();
        let rows = [];
        if (batch) rows = await c.q(sd.from('sd_import_rows').select('*').eq('batch', batch).order('row_no').limit(5000));
        const shown = rows.filter((r) => (fil === 'flagged' ? r.status === 'pending' && r.flags.length : fil === 'clean' ? r.status === 'pending' && !r.flags.length : !fil || r.status === fil));
        const page = shown.slice(0, 100);
        c.main().innerHTML = `<h1>Import students from Excel</h1>
          <div class="card"><h3>1. Upload</h3><p class="muted small">Upload the student report exported from the previous system. Nothing becomes a student record until you apply each row below.
            Staff names, race and religion columns are not kept.</p><div class="row"><input type="file" id="xf" accept=".xlsx,.xls,.csv"><button class="btn primary" id="xu">Read file</button></div></div>
          <div class="card"><h3>2. Review</h3><div class="row"><label>Batch<select id="bs"><option value="">Choose…</option>${bnames.map((b) => `<option ${b === batch ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>
            <label>Show<select id="bf">${[['pending', 'Waiting'], ['clean', 'Waiting, no flags'], ['flagged', 'Waiting, flagged'], ['applied', 'Applied'], ['skipped', 'Skipped'], ['', 'All']].map(([k, l]) => `<option value="${k}" ${k === fil ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
          ${batch ? `<p class="muted small">${rows.length} rows · ${rows.filter((r) => r.status === 'applied').length} applied · ${rows.filter((r) => r.status === 'skipped').length} skipped · ${shown.length} shown${shown.length > 100 ? ' (first 100)' : ''}</p>
            <table class="tbl imp"><thead><tr><th><input type="checkbox" id="all"></th><th>#</th><th>Student</th><th>Born · age at enrolment</th><th>Standard</th><th>Centre</th><th>Level</th><th>Status</th><th>Flags</th><th></th></tr></thead><tbody>
            ${page.map((r) => { const s = r.suggested || {}; const done = r.status !== 'pending';
              return `<tr data-id="${r.id}" class="${done ? 'done' : ''}"><td>${done ? '' : '<input type="checkbox" class="sel">'}</td><td class="tiny">${r.row_no}</td><td><b>${esc(r.raw['Student Name'])}</b><div class="tiny muted">${esc(r.raw['Status'])} · enrolled ${esc(fmtD(s.enrolled_on))}</div></td>
              <td>${esc(fmtD(s.dob))}<div class="tiny muted">${s.age_months != null ? Math.floor(s.age_months / 12) + ' y ' + (s.age_months % 12) + ' mo' : ''}</div></td><td>${esc(r.raw['Standard'] || '')}</td>
              <td>${done ? esc((R.centre[s.centre_id] || {}).name || '') : `<select class="in c">${['<option value="">Choose…</option>', ...R.centres.map((x) => `<option value="${x.id}" ${x.id === s.centre_id ? 'selected' : ''}>${esc(x.name)}</option>`)].join('')}</select>`}</td>
              <td>${done ? esc(s.level_code || '') : `<select class="in l"><option value="">—</option>${R.levels.map((l) => `<option value="${l.code}" ${l.code === s.level_code ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>`}</td>
              <td>${done ? esc(r.status) : `<select class="in s"><option value="enrolled" ${s.status === 'enrolled' ? 'selected' : ''}>Enrolled</option><option value="withdrawn" ${s.status === 'withdrawn' ? 'selected' : ''}>Withdrawn</option></select>`}</td>
              <td class="small bad">${r.flags.map(esc).join('<br>')}</td><td>${done ? (r.student_id ? '<button class="btn small" data-open="' + r.student_id + '">Open</button>' : '') : '<button class="btn small primary ap">Apply</button> <button class="btn small sk">Skip</button>'}</td></tr>`; }).join('') || '<tr><td colspan="10" class="muted">Nothing to show.</td></tr>'}
            </tbody></table><div class="row"><button class="btn primary" id="aps">Apply ticked rows</button><span class="muted small">Each ticked row is applied with the centre, level and status shown on it.</span></div>` : '<p class="muted">Choose a batch.</p>'}</div>`;
        $('#bs').onchange = () => c.go('imports', { batch: $('#bs').value, filter: fil });
        $('#bf').onchange = () => c.go('imports', { batch, filter: $('#bf').value });
        $('#xu').onclick = async () => {
          const file = $('#xf').files[0]; if (!file) return c.toast('Choose the Excel file first.', true);
          $('#xu').disabled = true; $('#xu').textContent = 'Reading…';
          try {
            await lib('xlsx'); const wb = window.XLSX.read(await file.arrayBuffer(), { cellDates: true });
            const data = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: true });
            const nw = new Date(); const name = 'Import ' + iso(nw) + ' ' + String(nw.getHours()).padStart(2, '0') + ':' + String(nw.getMinutes()).padStart(2, '0');
            const out = data.map((row, i) => { const raw = {}; KEEP.forEach((k) => { const v = row[k]; raw[k] = v instanceof Date ? iso(v) : String(v == null ? '' : v).trim(); });
              const sg = suggest(R, raw); return { batch: name, row_no: i + 1, raw, suggested: sg.suggested, flags: sg.flags, created_by: c.me().user_id }; }).filter((r) => r.raw['Student Name']);
            for (let i = 0; i < out.length; i += 200) { $('#xu').textContent = `Saving ${i}/${out.length}…`; const { error } = await sd.from('sd_import_rows').insert(out.slice(i, i + 200)); if (error) throw error; }
            c.toast(`${out.length} rows ready for review.`); c.go('imports', { batch: name, filter: 'pending' });
          } catch (err) { c.toast(c.friendly(err), true); $('#xu').disabled = false; $('#xu').textContent = 'Read file'; }
        };
        const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
        async function applyRow(tr) {
          const r = byId[tr.dataset.id]; const centre = $('.c', tr).value; if (!centre) throw new Error(`Row ${r.row_no}: choose a centre`);
          const sg = { ...r.suggested, level_code: $('.l', tr).value, status: $('.s', tr).value };
          const { error } = await sd.rpc('sd_apply_import_row', { p_row: r.id, p_centre: centre, p_status: sg.status, p_child: importChild(r.raw, sg), p_guardians: importGuardians(r.raw) });
          if (error) throw error;
        }
        $$('tr[data-id] .ap').forEach((b) => b.onclick = async () => { try { await applyRow(b.closest('tr')); c.toast('Applied.'); c.render(); } catch (e) { c.toast(c.friendly(e), true); } });
        $$('tr[data-id] .sk').forEach((b) => b.onclick = async () => { const { error } = await sd.from('sd_import_rows').update({ status: 'skipped', decided_by: c.me().user_id, decided_at: new Date().toISOString() }).eq('id', b.closest('tr').dataset.id); error ? c.toast(c.friendly(error), true) : c.render(); });
        $$('[data-open]').forEach((b) => b.onclick = () => c.go('student', { id: b.dataset.open }));
        const all = $('#all'); if (all) all.onchange = () => $$('.sel').forEach((x) => { x.checked = all.checked; });
        const aps = $('#aps'); if (aps) aps.onclick = async () => {
          const trs = $$('.sel:checked').map((x) => x.closest('tr')); if (!trs.length) return c.toast('Tick the rows to apply.', true);
          if (!confirm(`Apply ${trs.length} rows and create their student records?`)) return;
          aps.disabled = true; let ok = 0; const errs = [];
          for (const tr of trs) { try { await applyRow(tr); ok += 1; aps.textContent = `Applied ${ok}/${trs.length}…`; } catch (e) { errs.push(c.friendly(e)); } }
          c.toast(`${ok} applied${errs.length ? `, ${errs.length} not applied: ${errs[0]}` : ''}.`, !!errs.length); c.render();
        };
      },

      // ------------------------------------------------ templates (HQ)
      async templates() {
        const sd = c.sd(), R = await ref(c);
        const rows = await c.q(sd.from('sd_form_templates').select('*').order('created_at', { ascending: false }));
        const a = c.arg() || {}; const cur = rows.find((t) => t.id === a.id) || rows.find((t) => t.status === 'published');
        const centre = R.centre[a.centre] || R.centres[0];
        const sample = { child: { full_name: 'Sample Child', name_zh: '样本', dob: '2022-05-01', mykid_no: '220501-01-0000' }, guardians: [{ full_name: 'Sample Parent', ic_passport: '900101-01-0000', is_primary: true }],
          emergency: [{ full_name: 'Sample Contact', phone: '012-000 0000' }], consents: { media: true } };
        c.main().innerHTML = `<h1>Form templates</h1>
          <div class="card"><table class="tbl click"><thead><tr><th>Form</th><th>Version</th><th>Status</th><th>Published</th></tr></thead><tbody>
          ${rows.map((t) => `<tr data-id="${t.id}" class="${cur && t.id === cur.id ? 'sel' : ''}"><td>${esc({ tnc: 'Terms and Conditions', indemnity: 'Indemnity Letter', media_consent: 'Media consent' }[t.code])}</td><td>${esc(t.version)}</td><td><span class="pill ${t.status}">${esc(t.status)}</span></td><td>${esc(c.fmtDT(t.published_at))}</td></tr>`).join('')}</tbody></table></div>
          ${cur ? `<div class="grid2"><div class="card"><h3>Edit (saves a new version)</h3><form id="tf" class="form"><label>Title<input name="title" value="${esc(cur.title)}"></label>
            <label>Text<textarea name="body" rows="24">${esc(cur.body.trim())}</textarea></label>
            <p class="tiny muted">Placeholders: {{centre_name}} {{CENTRE_NAME}} {{centre_word}} {{hours}} {{guardian_name}} {{guardian_ic}} {{child_names}} {{children_table}} {{emergency_contacts}} {{media_choice}} {{date}}</p>
            <div class="row"><button class="btn" name="draft">Save as draft</button><button class="btn primary" name="pub">Save and publish</button></div></form></div>
            <div class="card"><div class="row"><label>Preview on<select id="pc">${R.centres.map((x) => `<option value="${x.id}" ${x.id === centre.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label><button class="btn" id="pdf">Preview PDF</button></div>
            <div class="formview">${formHtml(c, centre, cur, formVars(centre, sample), null)}</div></div></div>` : ''}`;
        $$('tr[data-id]').forEach((tr) => tr.onclick = () => c.go('templates', { id: tr.dataset.id, centre: centre.id }));
        const pc = $('#pc'); if (pc) pc.onchange = () => c.go('templates', { id: cur.id, centre: pc.value });
        const pdf = $('#pdf'); if (pdf) pdf.onclick = async () => { pdf.disabled = true; try { const b = await makePdf([formHtml(c, centre, cur, formVars(centre, sample), null)]); window.open(URL.createObjectURL(b), '_blank'); } catch (e) { c.toast(c.friendly(e), true); } pdf.disabled = false; };
        const tf = $('#tf'); if (tf) { let pub = false; $('[name=pub]', tf).onclick = () => { pub = true; }; $('[name=draft]', tf).onclick = () => { pub = false; };
          tf.onsubmit = async (e) => { e.preventDefault(); const v = new Date(); const ver = `${v.getFullYear()}.${String(v.getMonth() + 1).padStart(2, '0')}.${String(v.getDate()).padStart(2, '0')}-${String(v.getHours()).padStart(2, '0')}${String(v.getMinutes()).padStart(2, '0')}`;
            if (pub && !confirm('Publish this version? New registrations will use it; earlier signed forms keep their version.')) return;
            if (pub) { const r0 = await sd.from('sd_form_templates').update({ status: 'retired' }).eq('code', cur.code).eq('status', 'published'); if (r0.error) return c.toast(c.friendly(r0.error), true); }
            const { data, error } = await sd.from('sd_form_templates').insert({ code: cur.code, version: ver, title: e.target.title.value, body: e.target.body.value, status: pub ? 'published' : 'draft', published_at: pub ? new Date().toISOString() : null, created_by: c.me().user_id }).select('id').single();
            if (error) return c.toast(c.friendly(error), true); c.toast(pub ? 'Published.' : 'Draft saved.'); c.go('templates', { id: data.id, centre: centre.id }); }; }
      },

      // ------------------------------------------------ centres (richer than phase 0) incl. form details
      async centres() {
        const sd = c.sd(); cache = null; const R = await ref(c);
        const hq = c.isHQ();
        c.main().innerHTML = `<h1>Centres</h1>${R.centres.map((x) => `<div class="card"><form class="form cf" data-id="${x.id}">
          <div class="row between"><h3>${esc(x.name)} <span class="tiny muted">${esc(x.code)} · ${esc(c.KIND[x.kind])} · ${esc(x.regulator || '')}</span></h3>${x.letterhead ? `<img class="lhs" src="${esc(x.letterhead)}" alt="">` : ''}</div>
          <div class="row"><label>Name on forms<input name="name" value="${esc(x.name)}" ${hq ? '' : 'disabled'}></label><label>Registered name<input name="legal_name" value="${esc(x.legal_name)}" ${hq ? '' : 'disabled'}></label>
            <label>SSM no.<input name="ssm_no" value="${esc(x.ssm_no)}" ${hq ? '' : 'disabled'}></label><label>${esc(x.regulator || 'JKM / KPM')} registration no.<input name="registration_no" value="${esc(x.registration_no)}" ${hq ? '' : 'disabled'}></label></div>
          <div class="row"><label>Address<input name="address" value="${esc(x.address)}" ${hq ? '' : 'disabled'}></label><label>Phone<input name="phone" value="${esc(x.phone)}" ${hq ? '' : 'disabled'}></label><label>Email<input name="email" value="${esc(x.email)}" ${hq ? '' : 'disabled'}></label></div>
          <div class="row"><label>Operating hours (T&C item 14: "starting …")<input name="hours" value="${esc(x.hours)}" placeholder="from 08:00 a.m. to 06:00 p.m." ${hq ? '' : 'disabled'}></label>
            <label>Forms call it<select name="centre_word" ${hq ? '' : 'disabled'}>${['Daycare Center', 'Kindergarten', 'Centre'].map((w) => `<option ${w === x.centre_word ? 'selected' : ''}>${w}</option>`).join('')}</select></label>
            <label>Fees received by<select name="fee_company_code" ${hq ? '' : 'disabled'}>${R.companies.map((co) => `<option value="${co.code}" ${co.code === x.fee_company_code ? 'selected' : ''}>${esc(co.name)}</option>`).join('')}</select></label>
            <label>Licensed places<input type="number" min="0" name="licensed_capacity" value="${x.licensed_capacity == null ? '' : x.licensed_capacity}" ${hq ? '' : 'disabled'}></label></div>
          ${hq ? '<button class="btn primary small">Save</button>' : ''}</form></div>`).join('')}`;
        $$('.cf').forEach((f) => f.onsubmit = async (e) => { e.preventDefault(); const patch = {};
          ['name', 'legal_name', 'ssm_no', 'registration_no', 'address', 'phone', 'email', 'hours', 'centre_word', 'fee_company_code'].forEach((k) => { patch[k] = f[k].value.trim(); });
          patch.licensed_capacity = f.licensed_capacity.value === '' ? null : Number(f.licensed_capacity.value);
          const { error } = await sd.from('sd_centres').update(patch).eq('id', f.dataset.id); if (error) return c.toast(c.friendly(error), true); cache = null; c.toast('Saved.'); });
      },

      // ------------------------------------------------ levels and programmes (HQ)
      async lists() {
        const sd = c.sd(); cache = null; const R = await ref(c);
        const tbl = (rows, kind) => `<table class="tbl"><thead><tr><th>Code</th><th>Name</th>${kind === 'l' ? '<th>From (months)</th><th>To (months)</th>' : '<th>For</th>'}<th>Active</th><th></th></tr></thead><tbody>
          ${rows.map((r) => `<tr data-k="${kind}" data-code="${esc(r.code)}"><td class="tiny">${esc(r.code)}</td><td><input class="in" name="name" value="${esc(r.name)}"></td>
            ${kind === 'l' ? `<td><input class="in num" type="number" name="age_from_months" value="${r.age_from_months == null ? '' : r.age_from_months}"></td><td><input class="in num" type="number" name="age_to_months" value="${r.age_to_months == null ? '' : r.age_to_months}"></td>` : `<td class="small">${esc(r.centre_kinds.join(', '))}</td>`}
            <td><input type="checkbox" name="active" ${r.active ? 'checked' : ''}></td><td><button class="btn small sv">Save</button></td></tr>`).join('')}</tbody></table>
          <form class="row add" data-k="${kind}"><label>New code<input name="code" placeholder="E.G. ROBOTICS" required></label><label>Name<input name="name" required></label><button class="btn small">Add</button></form>`;
        c.main().innerHTML = `<h1>Levels and programmes</h1><div class="card"><h3>Levels</h3>${tbl(R.levels, 'l')}</div><div class="card"><h3>Programmes</h3>${tbl(R.programmes, 'p')}</div>`;
        const T = { l: 'sd_levels', p: 'sd_programmes' };
        $$('.sv').forEach((b) => b.onclick = async () => { const tr = b.closest('tr'); const patch = { name: $('[name=name]', tr).value.trim(), active: $('[name=active]', tr).checked };
          if (tr.dataset.k === 'l') { patch.age_from_months = Number($('[name=age_from_months]', tr).value) || 0; patch.age_to_months = Number($('[name=age_to_months]', tr).value) || null; }
          const { error } = await sd.from(T[tr.dataset.k]).update(patch).eq('code', tr.dataset.code); error ? c.toast(c.friendly(error), true) : (cache = null, c.toast('Saved.')); });
        $$('form.add').forEach((f) => f.onsubmit = async (e) => { e.preventDefault(); const row = { code: f.code.value.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_'), name: f.name.value.trim(), sort: 999 };
          const { error } = await sd.from(T[f.dataset.k]).insert(row); error ? c.toast(c.friendly(error), true) : (cache = null, c.render()); });
      },

      // ------------------------------------------------ needs-confirmation log (HQ)
      async pending() {
        const sd = c.sd(), R = await ref(c); const showDone = (c.arg() || {}).done;
        const rows = await c.q(sd.from('sd_pending_items').select('*').order('created_at'));
        const list = rows.filter((r) => (showDone ? r.status === 'done' : r.status === 'open'));
        c.main().innerHTML = `<div class="row between"><h1>Needs confirmation</h1><button class="btn" id="tg">${showDone ? 'Show open' : 'Show done'} </button></div>
          <p class="muted">Things still to confirm, change or update. Tick them off as they are settled.</p>
          <div class="card"><table class="tbl"><thead><tr><th>Topic</th><th>Centre</th><th>Detail</th><th>${showDone ? 'Resolution' : ''}</th></tr></thead><tbody>
          ${list.map((r) => `<tr><td><b>${esc(r.topic)}</b></td><td>${esc((R.centre[r.centre_id] || {}).name || 'All')}</td><td class="small">${esc(r.detail)}</td>
            <td>${showDone ? `<span class="small">${esc(r.resolution)}</span><div class="tiny muted">${esc(c.fmtDT(r.resolved_at))}</div>` : `<button class="btn small" data-d="${r.id}">Mark done</button>`}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Nothing here.</td></tr>'}</tbody></table>
          <form id="pf" class="row"><label>New item<input name="topic" required></label><label>Detail<input name="detail"></label><button class="btn small">Add</button></form></div>`;
        $('#tg').onclick = () => c.go('pending', { done: !showDone });
        $$('[data-d]').forEach((b) => b.onclick = async () => { const res = prompt('How was it settled?'); if (res === null) return;
          const { error } = await sd.from('sd_pending_items').update({ status: 'done', resolution: res, resolved_by: c.me().user_id, resolved_at: new Date().toISOString() }).eq('id', b.dataset.d); error ? c.toast(c.friendly(error), true) : c.render(); });
        $('#pf').onsubmit = async (e) => { e.preventDefault(); const { error } = await sd.from('sd_pending_items').insert({ topic: e.target.topic.value.trim(), detail: e.target.detail.value.trim() }); error ? c.toast(c.friendly(error), true) : c.render(); };
      },
    };
    return P;
  }
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));

  window.SD_P1 = {
    pages,
    nav(c) {
      if (c.mode() === 'parent') return [['children', 'My children']];
      const me = c.me(); if (!(me.roles || []).length) return [];
      const items = [['students', 'Students']];
      if (c.isHQ() || c.hasRole('centre_manager', 'office')) items.push(['registrations', 'Registrations']);
      items.push(['accessreq', c.hasRole('teacher') && !c.isHQ() ? 'My access requests' : 'Access requests']);
      if (c.isHQ()) items.push(['imports', 'Import'], ['templates', 'Form templates'], ['lists', 'Levels & programmes'], ['pending', 'Needs confirmation']);
      return items;
    },
    parentOf(p) { return { student: 'students', registration: 'registrations', register: 'registrations' }[p] || null; },
  };
})();
