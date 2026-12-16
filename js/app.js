// MyEden SD@CMS · app shell (phase 0, v2026.12.16)
// Faces: Office / HQ and Teacher (staff, signed in with the CMS login), Parent (phone + SMS code), Student (later).
(function () {
  'use strict';
  const SD = window.SD_CONFIG, CMS = window.CMS_CONFIG;
  const root = document.getElementById('root');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
  const fmtDT = (s) => (s ? new Date(s).toLocaleString('en-MY', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
  const ROLE = { hq_admin: 'HQ admin', centre_manager: 'Centre manager', teacher: 'Teacher', office: 'Office' };
  const KIND = { taska: 'TASKA', tadika: 'TADIKA', childcare: 'Childcare', tuition: 'Tuition' };

  let cms = null;      // CMS client (staff sign-in, shares the CMS session on this origin)
  let sd = null;       // this app's database client
  let me = null;       // result of sd_whoami
  let mode = null;     // 'staff' | 'parent'

  function toast(msg, bad) {
    const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 3800);
  }
  const friendly = (e) => { const m = (e && (e.message || e.error_description)) || String(e); return m.replace(/^.*?: /, '') || 'Something went wrong.'; };

  // ------------------------------------------------------------ clients
  function makeClients() {
    if (!window.supabase) throw new Error('Could not load the sign-in library. Check the internet connection.');
    if (CMS && CMS.url) {
      cms = window.supabase.createClient(CMS.url, CMS.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: SD.cmsStorageKey } });
    }
  }
  function staffClient() {
    return window.supabase.createClient(SD.url, SD.key, {
      accessToken: async () => { const { data } = await cms.auth.getSession(); return data.session ? data.session.access_token : null; },
    });
  }
  function parentClient() {
    return window.supabase.createClient(SD.url, SD.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'sdcms.auth' } });
  }

  // ------------------------------------------------------------ start
  async function start() {
    try { makeClients(); } catch (e) { return fatal(friendly(e)); }
    const cmsSession = cms ? (await cms.auth.getSession()).data.session : null;
    if (cmsSession) { mode = 'staff'; sd = staffClient(); return enter(); }
    const p = parentClient(); const ps = (await p.auth.getSession()).data.session;
    if (ps) { mode = 'parent'; sd = p; return enter(); }
    signInScreen();
  }
  async function enter() {
    const { data, error } = await sd.rpc('sd_whoami');
    if (error) {
      if (mode === 'staff') return fatal('Your CMS sign-in was not accepted by MyEden SD@CMS: ' + friendly(error) + '. Try signing out and in again.', true);
      return fatal(friendly(error), true);
    }
    me = data;
    if (!me.active) return fatal('This account has been switched off. Please contact the centre office.', true);
    if (mode === 'parent' && me.consents_needed && me.consents_needed.length) return consentScreen();
    shell();
  }
  async function signOut() {
    if (mode === 'staff') {
      if (!confirm('Signing out here also signs you out of the CMS on this browser. Continue?')) return;
      await cms.auth.signOut();
    } else if (sd) { await sd.auth.signOut(); }
    location.reload();
  }
  function fatal(msg, withSignOut) {
    root.innerHTML = `<div class="center"><div class="card narrow">${brand()}<p>${esc(msg)}</p>
      ${withSignOut ? '<button class="btn" id="so">Sign out</button>' : '<button class="btn" onclick="location.reload()">Try again</button>'}</div></div>`;
    const b = $('#so'); if (b) b.onclick = signOut;
  }
  const brand = () => `<div class="brand"><img src="assets/icons/icon-192.png" alt=""><div><b>MyEden SD@CMS</b>
    <span>Student Database &amp; Central Management System</span></div></div>`;

  // ------------------------------------------------------------ sign in
  function signInScreen() {
    root.innerHTML = `<div class="center"><div class="card narrow">${brand()}
      <div class="tabs" role="tablist"><button class="tab on" data-t="parent">Parent / guardian</button><button class="tab" data-t="staff">MyEden staff</button></div>
      <form id="f-parent" class="form">
        <label>Mobile number<input name="phone" inputmode="tel" autocomplete="tel" placeholder="012-345 6789" required></label>
        <button class="btn primary">Send me a code</button>
        <p class="muted small">We send a one-time code by SMS. No password needed.</p>
      </form>
      <form id="f-code" class="form hide">
        <label>Code sent to <b id="ph"></b><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label>
        <button class="btn primary">Sign in</button> <button type="button" class="btn link" id="back">Use another number</button>
      </form>
      <form id="f-staff" class="form hide">
        <p class="muted small">Use your MyEden Group CMS login. If you are already signed in to the CMS on this browser, you are signed in here too.</p>
        <label>Email<input name="email" type="email" autocomplete="username" required></label>
        <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
        <button class="btn primary">Sign in</button>
        <a class="small" href="${esc(SD.cmsUrl)}">Open the CMS</a>
      </form>
      <p class="muted tiny">${esc(window.SD_VERSION || '')}</p></div></div>`;
    $$('.tab').forEach((t) => t.onclick = () => {
      $$('.tab').forEach((x) => x.classList.toggle('on', x === t));
      $('#f-parent').classList.toggle('hide', t.dataset.t !== 'parent'); $('#f-code').classList.add('hide');
      $('#f-staff').classList.toggle('hide', t.dataset.t !== 'staff');
    });
    let phone = '';
    $('#f-parent').onsubmit = async (e) => {
      e.preventDefault(); phone = normPhone(e.target.phone.value);
      if (!phone) return toast('Please enter a Malaysian mobile number.', true);
      const p = parentClient(); const { error } = await p.auth.signInWithOtp({ phone });
      if (error) return toast('Could not send the code: ' + friendly(error), true);
      $('#ph').textContent = '+' + phone; $('#f-parent').classList.add('hide'); $('#f-code').classList.remove('hide'); $('#f-code').code.focus();
    };
    $('#back').onclick = () => { $('#f-code').classList.add('hide'); $('#f-parent').classList.remove('hide'); };
    $('#f-code').onsubmit = async (e) => {
      e.preventDefault(); const p = parentClient();
      const { error } = await p.auth.verifyOtp({ phone, token: e.target.code.value.trim(), type: 'sms' });
      if (error) return toast('That code did not work: ' + friendly(error), true);
      mode = 'parent'; sd = p; enter();
    };
    $('#f-staff').onsubmit = async (e) => {
      e.preventDefault();
      if (!cms) return toast('The CMS settings could not be loaded.', true);
      const { error } = await cms.auth.signInWithPassword({ email: e.target.email.value.trim(), password: e.target.password.value });
      if (error) return toast(friendly(error), true);
      mode = 'staff'; sd = staffClient(); enter();
    };
  }
  function normPhone(v) {
    let d = String(v).replace(/\D/g, '');
    if (d.startsWith('0')) d = '6' + d; else if (!d.startsWith('60')) d = '60' + d;
    return /^601\d{8,9}$/.test(d) ? d : '';
  }

  // ------------------------------------------------------------ parent consent
  async function consentScreen() {
    const [{ data: notices }, { data: types }] = await Promise.all([
      sd.from('sd_privacy_notices').select('*').eq('status', 'published').eq('lang', 'en').order('published_at', { ascending: false }).limit(1),
      sd.from('sd_consent_types').select('*').eq('active', true).order('sort'),
    ]);
    const n = (notices || [])[0];
    if (!n) return fatal('The privacy notice is not published yet, so the parent app cannot be used yet. Please check back soon.', true);
    root.innerHTML = `<div class="center"><div class="card wide">${brand()}
      <h2>${esc(n.title)} <span class="muted small">version ${esc(n.version)}</span></h2>
      <div class="notice">${esc(n.body).replace(/\n/g, '<br>')}</div>
      <form id="cf" class="form">${(types || []).map((t) => `<label class="check"><input type="checkbox" name="${esc(t.code)}" ${t.required ? 'required' : ''}>
        <span>${esc(t.name_en)}${t.required ? ' <b class="req">required</b>' : ''}</span></label>`).join('')}
        <button class="btn primary">Continue</button></form></div></div>`;
    $('#cf').onsubmit = async (e) => {
      e.preventDefault();
      const rows = (types || []).map((t) => ({ user_id: me.user_id, consent_type: t.code, notice_id: n.id, granted: e.target[t.code].checked, method: 'app' }));
      const { error } = await sd.from('sd_consents').insert(rows);
      if (error) return toast(friendly(error), true);
      enter();
    };
  }

  // ------------------------------------------------------------ shell
  let page = 'home';
  function isHQ() { return (me.roles || []).some((r) => r.role === 'hq_admin'); }
  function hasRole(...roles) { return (me.roles || []).some((r) => roles.includes(r.role)); }
  let pageArg = null;
  function navItems() {
    const extra = window.SD_P1 ? window.SD_P1.nav(ctx) : [];
    if (mode === 'parent') return [['home', 'Home'], ...extra, ['consents', 'My consents'], ['requests', 'My data requests']];
    if (!(me.roles || []).length) return [['home', 'Home']];
    const items = [['home', 'Home'], ...extra, ['centres', 'Centres']];
    if (hasRole('hq_admin', 'centre_manager')) items.push(['access', 'Staff access']);
    if (isHQ()) items.push(['privacy', 'Privacy & consent'], ['breaches', 'Breach log'], ['requests', 'Data requests'], ['audit', 'Audit trail'], ['settings', 'Settings']);
    return items;
  }
  // shared helpers for the phase modules (js/p1.js)
  const ctx = {
    esc, $, $$, fmtDT, toast, friendly, ROLE, KIND,
    sd: () => sd, me: () => me, mode: () => mode, main: () => main(),
    isHQ: () => isHQ(), hasRole: (...r) => hasRole(...r),
    q: (p) => q(p), render: () => render(), arg: () => pageArg,
    go: (p, arg) => { page = p; pageArg = arg === undefined ? null : arg; shell(); window.scrollTo(0, 0); },
  };
  function shell() {
    const who = mode === 'parent' ? (me.phone ? '+' + me.phone : 'Parent') : (me.email || 'Staff');
    const face = mode === 'parent' ? 'Parent' : isHQ() ? 'HQ' : hasRole('centre_manager', 'office') ? 'Office' : hasRole('teacher') ? 'Teacher' : 'Staff';
    root.innerHTML = `<div class="app"><aside class="side">${brand()}
      <nav>${navItems().map(([k, l]) => `<button class="nav ${k === page || (window.SD_P1 && window.SD_P1.parentOf(page) === k) ? 'on' : ''}" data-p="${k}">${esc(l)}</button>`).join('')}</nav>
      <div class="me"><span class="pill">${esc(face)}</span><div class="small">${esc(who)}</div><button class="btn link small" id="so">Sign out</button>
      <div class="tiny muted">${esc(window.SD_VERSION || '')}</div></div></aside>
      <main id="main" class="main"></main></div>`;
    $$('.nav').forEach((b) => b.onclick = () => { page = b.dataset.p; pageArg = null; shell(); });
    $('#so').onclick = signOut;
    render();
  }
  const main = () => $('#main');
  async function render() {
    main().innerHTML = '<div class="muted">Loading…</div>';
    if (window.SD_P1 && !PAGES.__merged) { Object.assign(PAGES, window.SD_P1.pages(ctx)); PAGES.__merged = true; }
    try { await (PAGES[page] || PAGES.home)(); } catch (e) { main().innerHTML = `<div class="card"><p>${esc(friendly(e))}</p></div>`; }
  }
  async function q(promise) { const { data, error } = await promise; if (error) throw error; return data; }

  const PAGES = {
    async home() {
      if (mode === 'parent') {
        main().innerHTML = `<h1>Welcome</h1><div class="card"><p>Your children will appear here once the centre links them to your account.</p>
          <p class="muted small">Coming next: your child's day, attendance, photos, messages and fees.</p></div>`;
        return;
      }
      if (!(me.roles || []).length) {
        main().innerHTML = `<h1>Welcome</h1><div class="card"><p>You are signed in with your CMS login (${esc(me.email)}), but you have not been given access to any centre yet.</p>
          <p class="muted">Ask HQ or your centre manager to give you a role in <b>Staff access</b>.</p></div>`;
        return;
      }
      main().innerHTML = `<h1>Home</h1><div class="card"><h3>Your access</h3><ul>${me.roles.map((r) => `<li><b>${esc(ROLE[r.role])}</b> · ${esc(r.centre || 'All centres')}</li>`).join('')}</ul>
        <p class="muted small">Phase 0 is the foundation. Students, families, attendance and the parent app arrive in the next phases.</p></div>`;
    },

    async centres() {
      const [centres, companies] = await Promise.all([q(sd.from('sd_centres').select('*').order('name')), q(sd.from('sd_companies').select('*').order('name'))]);
      const co = Object.fromEntries(companies.map((c) => [c.code, c.name]));
      main().innerHTML = `<h1>Centres</h1><div class="card"><table class="tbl"><thead><tr><th>Centre</th><th>Type</th><th>Regulator</th><th>Registration no.</th><th>Fees received by</th><th>Licensed places</th>${isHQ() ? '<th></th>' : ''}</tr></thead><tbody>
        ${centres.map((c) => `<tr data-id="${c.id}"><td><b>${esc(c.name)}</b><div class="tiny muted">${esc(c.code)}</div></td><td>${esc(KIND[c.kind])}</td><td>${esc(c.regulator || '—')}</td>
          <td>${isHQ() ? `<input class="in" data-f="registration_no" value="${esc(c.registration_no)}">` : esc(c.registration_no || '—')}</td>
          <td>${isHQ() ? `<select class="in" data-f="fee_company_code">${companies.map((x) => `<option value="${esc(x.code)}" ${x.code === c.fee_company_code ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : esc(co[c.fee_company_code])}</td>
          <td>${isHQ() ? `<input class="in num" type="number" min="0" data-f="licensed_capacity" value="${c.licensed_capacity == null ? '' : c.licensed_capacity}">` : (c.licensed_capacity == null ? '—' : c.licensed_capacity)}</td>
          ${isHQ() ? '<td><button class="btn small save">Save</button></td>' : ''}</tr>`).join('')}</tbody></table></div>`;
      $$('.save').forEach((b) => b.onclick = async () => {
        const tr = b.closest('tr'); const patch = {};
        $$('[data-f]', tr).forEach((i) => { patch[i.dataset.f] = i.type === 'number' ? (i.value === '' ? null : Number(i.value)) : i.value.trim(); });
        const { error } = await sd.from('sd_centres').update(patch).eq('id', tr.dataset.id);
        error ? toast(friendly(error), true) : toast('Saved.');
      });
    },

    async access() {
      const [users, mems, centres] = await Promise.all([
        q(sd.from('sd_users').select('id,email,display_name,kind,last_seen_at,active').eq('kind', 'staff').order('email')),
        q(sd.from('sd_memberships').select('*').is('revoked_at', null)),
        q(sd.from('sd_centres').select('id,name').order('name')),
      ]);
      const cName = Object.fromEntries(centres.map((c) => [c.id, c.name]));
      const myCentres = isHQ() ? centres : centres.filter((c) => (me.roles || []).some((r) => r.role === 'centre_manager' && r.centre_id === c.id));
      const roleOpts = isHQ() ? ['hq_admin', 'centre_manager', 'office', 'teacher'] : ['office', 'teacher'];
      main().innerHTML = `<h1>Staff access</h1>
        <div class="card"><h3>Give a role</h3><p class="muted small">Staff appear here after they open MyEden SD@CMS once with their CMS login.</p>
          <div class="row"><select id="g-user" class="in">${users.map((u) => `<option value="${u.id}">${esc(u.email || u.id)}</option>`).join('')}</select>
          <select id="g-role" class="in">${roleOpts.map((r) => `<option value="${r}">${esc(ROLE[r])}</option>`).join('')}</select>
          <select id="g-centre" class="in">${myCentres.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
          <button class="btn primary" id="g-go">Give role</button></div></div>
        <div class="card"><h3>Current roles</h3><table class="tbl"><thead><tr><th>Staff</th><th>Role</th><th>Centre</th><th>Since</th><th></th></tr></thead><tbody>
          ${mems.map((m) => { const u = users.find((x) => x.id === m.user_id) || {}; return `<tr><td>${esc(u.email || m.user_id)}</td><td>${esc(ROLE[m.role])}</td><td>${esc(m.centre_id ? cName[m.centre_id] : 'All centres')}</td>
            <td>${esc(fmtDT(m.granted_at))}</td><td>${m.user_id === me.user_id ? '' : `<button class="btn small danger" data-rev="${m.id}">Remove</button>`}</td></tr>`; }).join('') || '<tr><td colspan="5" class="muted">No roles yet.</td></tr>'}
        </tbody></table></div>`;
      const sync = () => { $('#g-centre').disabled = $('#g-role').value === 'hq_admin'; };
      $('#g-role').onchange = sync; sync();
      $('#g-go').onclick = async () => {
        const role = $('#g-role').value;
        const row = { user_id: $('#g-user').value, role, centre_id: role === 'hq_admin' ? null : $('#g-centre').value, granted_by: me.user_id };
        if (!row.user_id) return toast('Pick a staff member.', true);
        const { error } = await sd.from('sd_memberships').insert(row);
        error ? toast(friendly(error), true) : (toast('Role given.'), render());
      };
      $$('[data-rev]').forEach((b) => b.onclick = async () => {
        if (!confirm('Remove this role?')) return;
        const { error } = await sd.from('sd_memberships').update({ revoked_at: new Date().toISOString() }).eq('id', b.dataset.rev);
        error ? toast(friendly(error), true) : (toast('Removed.'), render());
      });
    },

    async privacy() {
      const [notices, types, consents] = await Promise.all([
        q(sd.from('sd_privacy_notices').select('id,version,lang,title,status,effective_from,published_at').order('created_at', { ascending: false })),
        q(sd.from('sd_consent_types').select('*').order('sort')),
        q(sd.from('sd_consents').select('consent_type,granted,withdrawn_at')),
      ]);
      const count = (c) => consents.filter((k) => k.consent_type === c && k.granted && !k.withdrawn_at).length;
      main().innerHTML = `<h1>Privacy &amp; consent</h1>
        <div class="card"><h3>Privacy notices</h3><table class="tbl"><thead><tr><th>Version</th><th>Language</th><th>Title</th><th>Status</th><th>Published</th><th></th></tr></thead><tbody>
        ${notices.map((n) => `<tr><td>${esc(n.version)}</td><td>${esc(n.lang.toUpperCase())}</td><td>${esc(n.title)}</td><td><span class="pill ${n.status}">${esc(n.status)}</span></td><td>${esc(fmtDT(n.published_at))}</td>
          <td>${n.status === 'draft' ? `<button class="btn small" data-pub="${n.id}">Publish</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No notice yet.</td></tr>'}</tbody></table>
          <p class="muted small">Publishing makes the notice the one parents must accept. Publish only after the DPO contact is filled in.</p></div>
        <div class="card"><h3>Consents</h3><table class="tbl"><thead><tr><th>Consent</th><th>Required</th><th>Parents who agreed</th></tr></thead><tbody>
        ${types.map((t) => `<tr><td>${esc(t.name_en)}</td><td>${t.required ? 'Yes' : 'No'}</td><td>${count(t.code)}</td></tr>`).join('')}</tbody></table></div>`;
      $$('[data-pub]').forEach((b) => b.onclick = async () => {
        if (!confirm('Publish this notice? Parents will be asked to accept it.')) return;
        const { error } = await sd.from('sd_privacy_notices').update({ status: 'published', published_at: new Date().toISOString(), published_by: me.user_id, effective_from: new Date().toISOString().slice(0, 10) }).eq('id', b.dataset.pub);
        error ? toast(friendly(error), true) : (toast('Published.'), render());
      });
    },

    async breaches() {
      const rows = await q(sd.from('sd_breaches').select('*').order('discovered_at', { ascending: false }));
      const now = Date.now();
      main().innerHTML = `<h1>Breach log</h1>
        <div class="card"><h3>Record a breach</h3><form id="bf" class="form">
          <label>What happened<textarea name="summary" required rows="2"></textarea></label>
          <label>What data was involved<input name="data_affected"></label>
          <div class="row"><label>People affected (estimate)<input name="people_affected" type="number" min="0"></label>
          <label>Discovered at<input name="discovered_at" type="datetime-local"></label></div>
          <button class="btn primary">Record</button><p class="muted small">The Commissioner must be told within 72 hours of discovery if the breach is likely to cause significant harm or is of significant scale.</p></form></div>
        <div class="card"><table class="tbl"><thead><tr><th>Discovered</th><th>Summary</th><th>Notify Commissioner by</th><th>Status</th><th></th></tr></thead><tbody>
        ${rows.map((r) => { const due = new Date(r.commissioner_due_at).getTime(); const late = !r.commissioner_notified_at && r.status === 'open' && due < now;
          return `<tr><td>${esc(fmtDT(r.discovered_at))}</td><td>${esc(r.summary)}</td><td class="${late ? 'bad' : ''}">${esc(fmtDT(r.commissioner_due_at))}${r.commissioner_notified_at ? `<div class="tiny muted">notified ${esc(fmtDT(r.commissioner_notified_at))}</div>` : ''}</td>
          <td><span class="pill ${r.status}">${esc(r.status)}</span></td><td>${r.status === 'open' ? `<button class="btn small" data-n="${r.id}">Mark notified</button>` : ''} ${r.status !== 'closed' ? `<button class="btn small" data-c="${r.id}">Close</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="5" class="muted">No breaches recorded.</td></tr>'}
        </tbody></table></div>`;
      $('#bf').onsubmit = async (e) => {
        e.preventDefault(); const f = e.target;
        const row = { summary: f.summary.value.trim(), data_affected: f.data_affected.value.trim(), created_by: me.user_id,
          people_affected: f.people_affected.value === '' ? null : Number(f.people_affected.value) };
        if (f.discovered_at.value) row.discovered_at = new Date(f.discovered_at.value).toISOString();
        const { error } = await sd.from('sd_breaches').insert(row);
        error ? toast(friendly(error), true) : (toast('Recorded.'), render());
      };
      $$('[data-n]').forEach((b) => b.onclick = async () => { const { error } = await sd.from('sd_breaches').update({ status: 'notified', commissioner_notified_at: new Date().toISOString() }).eq('id', b.dataset.n); error ? toast(friendly(error), true) : render(); });
      $$('[data-c]').forEach((b) => b.onclick = async () => { const { error } = await sd.from('sd_breaches').update({ status: 'closed' }).eq('id', b.dataset.c); error ? toast(friendly(error), true) : render(); });
    },

    async requests() {
      const rows = await q(sd.from('sd_data_requests').select('*').order('received_at', { ascending: false }));
      const KINDS = { access: 'See my data', correction: 'Correct my data', portability: 'Copy of my data', withdraw_consent: 'Withdraw a consent', other: 'Other' };
      const staff = mode === 'staff';
      main().innerHTML = `<h1>${staff ? 'Data requests' : 'My data requests'}</h1>
        ${staff ? '' : `<div class="card"><h3>Make a request</h3><form id="rf" class="form"><label>Request<select name="kind">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></label>
          <label>Details<textarea name="details" rows="3"></textarea></label><button class="btn primary">Send</button><p class="muted small">We reply within 21 days.</p></form></div>`}
        <div class="card"><table class="tbl"><thead><tr><th>Received</th><th>Request</th><th>Details</th><th>Due</th><th>Status</th>${staff ? '<th></th>' : ''}</tr></thead><tbody>
        ${rows.map((r) => `<tr><td>${esc(fmtDT(r.received_at))}</td><td>${esc(KINDS[r.kind])}</td><td>${esc(r.details)}</td><td>${esc(fmtDT(r.due_at))}</td><td><span class="pill ${r.status}">${esc(r.status.replace('_', ' '))}</span></td>
          ${staff ? `<td>${r.status === 'received' ? `<button class="btn small" data-s="${r.id}" data-v="in_progress">Start</button>` : ''} ${r.status !== 'done' ? `<button class="btn small" data-s="${r.id}" data-v="done">Done</button>` : ''}</td>` : ''}</tr>`).join('') || `<tr><td colspan="${staff ? 6 : 5}" class="muted">No requests.</td></tr>`}
        </tbody></table></div>`;
      const rf = $('#rf'); if (rf) rf.onsubmit = async (e) => {
        e.preventDefault(); const { error } = await sd.from('sd_data_requests').insert({ requester_id: me.user_id, kind: e.target.kind.value, details: e.target.details.value.trim() });
        error ? toast(friendly(error), true) : (toast('Sent.'), render());
      };
      $$('[data-s]').forEach((b) => b.onclick = async () => {
        const patch = { status: b.dataset.v, handled_by: me.user_id }; if (b.dataset.v === 'done') patch.closed_at = new Date().toISOString();
        const { error } = await sd.from('sd_data_requests').update(patch).eq('id', b.dataset.s); error ? toast(friendly(error), true) : render();
      });
    },

    async consents() {
      const [types, mine] = await Promise.all([q(sd.from('sd_consent_types').select('*').eq('active', true).order('sort')),
        q(sd.from('sd_consents').select('*').eq('user_id', me.user_id).is('withdrawn_at', null).order('recorded_at', { ascending: false }))]);
      const cur = (c) => mine.find((k) => k.consent_type === c);
      main().innerHTML = `<h1>My consents</h1><div class="card"><table class="tbl"><thead><tr><th>Consent</th><th>Your choice</th><th>Since</th><th></th></tr></thead><tbody>
        ${types.map((t) => { const k = cur(t.code); const on = k && k.granted; return `<tr><td>${esc(t.name_en)}${t.required ? ' <b class="req">required</b>' : ''}</td><td>${on ? 'Agreed' : 'Not agreed'}</td><td>${esc(fmtDT(k && k.recorded_at))}</td>
          <td>${t.required && on ? '<span class="tiny muted">Ask the office to withdraw</span>' : `<button class="btn small" data-t="${esc(t.code)}" data-on="${on ? 1 : 0}">${on ? 'Withdraw' : 'Agree'}</button>`}</td></tr>`; }).join('')}
        </tbody></table></div>`;
      $$('[data-t]').forEach((b) => b.onclick = async () => {
        const code = b.dataset.t; const k = cur(code);
        if (k) { const { error } = await sd.from('sd_consents').update({ withdrawn_at: new Date().toISOString() }).eq('id', k.id); if (error) return toast(friendly(error), true); }
        if (b.dataset.on === '0') { const { error } = await sd.from('sd_consents').insert({ user_id: me.user_id, consent_type: code, granted: true, method: 'app' }); if (error) return toast(friendly(error), true); }
        render();
      });
    },

    async audit() {
      const rows = await q(sd.from('sd_audit_log').select('*').order('at', { ascending: false }).limit(200));
      const users = await q(sd.from('sd_users').select('id,email,phone'));
      const who = (id) => { const u = users.find((x) => x.id === id); return u ? (u.email || ('+' + u.phone)) : (id ? id.slice(0, 8) : 'system'); };
      main().innerHTML = `<h1>Audit trail</h1><p class="muted">Latest 200 changes.</p><div class="card"><table class="tbl"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td>${esc(fmtDT(r.at))}</td><td>${esc(who(r.actor_user_id))}</td><td>${esc(r.action)}</td><td>${esc(r.table_name.replace(/^sd_/, ''))}<div class="tiny muted">${esc(r.row_id || '')}</div></td></tr>`).join('') || '<tr><td colspan="4" class="muted">Nothing yet.</td></tr>'}
        </tbody></table></div>`;
    },

    async settings() {
      const rows = await q(sd.from('sd_settings').select('*'));
      const dpo = (rows.find((r) => r.key === 'dpo') || {}).value || {};
      main().innerHTML = `<h1>Settings</h1><div class="card"><h3>Data Protection Officer</h3><form id="df" class="form">
        <div class="row"><label>Name<input name="name" value="${esc(dpo.name)}"></label><label>Role<input name="role" value="${esc(dpo.role)}"></label></div>
        <div class="row"><label>Email<input name="email" type="email" value="${esc(dpo.email)}"></label><label>Phone<input name="phone" value="${esc(dpo.phone)}"></label></div>
        <button class="btn primary">Save</button></form></div>`;
      $('#df').onsubmit = async (e) => {
        e.preventDefault(); const f = e.target;
        const value = { name: f.name.value.trim(), role: f.role.value.trim(), email: f.email.value.trim(), phone: f.phone.value.trim() };
        const { error } = await sd.from('sd_settings').update({ value, updated_at: new Date().toISOString(), updated_by: me.user_id }).eq('key', 'dpo');
        error ? toast(friendly(error), true) : toast('Saved.');
      };
    },
  };

  start().catch((e) => fatal(friendly(e)));
})();
