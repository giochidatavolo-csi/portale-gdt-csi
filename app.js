'use strict';
/* Portale Giochi da Tavolo – CSI
 * Frontend statico (GitHub Pages). Dati e permessi sono gestiti dall'API Apps Script (Portale.gs).
 */
const C = window.PORTALE_CONFIG;
const S = { token: null, me: null, tab: null, data: {}, q: '', terr: '', bandi: null, bandiFiltro: 'In corso', users: null };
const $ = (s, el) => (el || document).querySelector(s);
const app = () => $('#app');

/* ===================== UTILITÀ ===================== */
function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function toast(msg, err) {
  const t = $('#toast'); t.textContent = msg; t.className = 'show' + (err ? ' err' : '');
  clearTimeout(t._h); t._h = setTimeout(() => { t.className = ''; }, 4000);
}
function fmtDate(v) {
  const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}))?/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` + (m[4] ? ' ' + m[4] : '') : (v || '');
}
function decodeJwt(t) {
  try { return JSON.parse(decodeURIComponent(escape(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))))); }
  catch (e) { return null; }
}
const isAdmin = () => S.me && S.me.user.ruolo === 'admin';
const gestore = () => S.me && (S.me.user.ruolo === 'admin' || S.me.user.ruolo === 'referente');
const RUOLI = { admin: 'Amministratore', referente: 'Referente territoriale', formatore: 'Formatore' };
function ruoloLabel(u) { return RUOLI[u.ruolo] + (u.territorio ? ' – ' + u.territorio : ''); }
function personName(id) { const p = (S.me.directory || []).find(x => x.id === id); return p ? p.nome : id; }

const PILL = {
  'Inviata': 'y', 'Approvata': 'b', 'Pagata': 'g', 'Respinta': 'r',
  'Confermato': 'g', 'Concluso': 'b', 'Annullato': 'r', 'In preparazione': 'y',
  'Programmato': 'y', 'Iscrizioni aperte': 'g', 'In corso': 'g'
};
function displayVal(f, v, short) {
  if (v == null || v === '') return '';
  switch (f.type) {
    case 'date': return esc(fmtDate(v));
    case 'select': return PILL[v] ? `<span class="pill ${PILL[v]}">${esc(v)}</span>` : esc(v);
    case 'persone': return esc(String(v).split(',').filter(Boolean).map(personName).join(', '));
    case 'url': return `<a href="${esc(v)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">apri</a>`;
    case 'email': return `<a href="mailto:${esc(v)}" onclick="event.stopPropagation()">${esc(v)}</a>`;
    case 'textarea': return esc(short && v.length > 80 ? v.slice(0, 80) + '…' : v);
    default: return esc(v);
  }
}

/* ===================== API ===================== */
async function api(action, payload) {
  let res;
  try {
    res = await fetch(C.API_URL, { method: 'POST', body: JSON.stringify(Object.assign({ action: action, idToken: S.token }, payload || {})) });
  } catch (e) { throw new Error('Impossibile contattare il server. Controlla la connessione.'); }
  if (!res.ok) throw new Error('Errore del server (' + res.status + ').');
  const j = await res.json();
  if (!j.ok) {
    const msg = String(j.error || 'Errore').replace(/^(AUTH|NOAUTH): /, '');
    if (/^NOAUTH/.test(j.error)) { logout(msg); throw new Error(msg); }
    if (/^AUTH/.test(j.error)) { logout('Sessione scaduta: accedi di nuovo.'); throw new Error(msg); }
    throw new Error(msg);
  }
  return j.data;
}

/* ===================== LOGIN ===================== */
function whenGis(fn) { if (window.google && google.accounts && google.accounts.id) fn(); else setTimeout(() => whenGis(fn), 100); }
function loginView(msg) {
  app().innerHTML = `<div class="login"><div class="card"><h1>${esc(C.TITOLO)}</h1>
    <p class="muted">Area riservata a formatori, referenti territoriali e amministrazione.<br>Accedi con l'account Google abilitato.</p>
    ${msg ? `<div class="note err">${esc(msg)}</div>` : ''}<div id="gbtn"></div></div></div>`;
  whenGis(() => {
    google.accounts.id.initialize({ client_id: C.GOOGLE_CLIENT_ID, callback: onCredential, auto_select: !msg, cancel_on_tap_outside: false });
    google.accounts.id.renderButton($('#gbtn'), { theme: 'outline', size: 'large', text: 'signin_with', locale: 'it' });
    if (!msg) google.accounts.id.prompt();
  });
}
function onCredential(r) { S.token = r.credential; sessionStorage.setItem('pt', S.token); boot(); }
function logout(msg) {
  sessionStorage.removeItem('pt');
  Object.assign(S, { token: null, me: null, data: {}, bandi: null, users: null });
  closeModal();
  if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
  loginView(typeof msg === 'string' ? msg : '');
}

async function boot() {
  app().innerHTML = '<div class="loading">Accesso in corso…</div>';
  try { S.me = await api('me'); } catch (e) { if (S.token) loginView(e.message); return; }
  shell();
  if (!tabs().length) { $('#main').innerHTML = '<div class="note">Non hai ancora accesso a nessuna scheda. Chiedi all\'amministratore di abilitarti.</div>'; return; }
  go(S.tab && tabs().some(t => t.k === S.tab) ? S.tab : tabs()[0].k);
}

/* ===================== STRUTTURA ===================== */
const ORDINE_SCHEDE = ['anagrafica', 'bandi', 'corsi', 'fatture'];
function tabs() {
  const keys = Object.keys(S.me.entities).concat(S.me.bandi === false ? [] : ['bandi']);
  keys.sort((a, b) => (ORDINE_SCHEDE.indexOf(a) + 1 || 99) - (ORDINE_SCHEDE.indexOf(b) + 1 || 99));
  const t = keys.map(k => ({ k: k, title: k === 'bandi' ? 'Bandi' : S.me.entities[k].title }));
  if (isAdmin()) t.push({ k: 'utenti', title: 'Utenti' });
  return t;
}
function shell() {
  const u = S.me.user;
  app().innerHTML = `<header class="top"><div class="brand">${esc(C.TITOLO)}</div>
    <div class="who"><span>${esc(u.nome || u.email)}</span><span class="role">${esc(ruoloLabel(u))}</span><button class="btn small" onclick="logout()">Esci</button></div></header>
    <nav class="tabs" id="tabs"></nav><main id="main"></main>`;
}
function renderTabs() {
  $('#tabs').innerHTML = tabs().map(t => `<button class="${t.k === S.tab ? 'active' : ''}" onclick="go('${t.k}')">${esc(t.title)}</button>`).join('');
}
function go(k) {
  S.tab = k; S.q = ''; renderTabs();
  if (k === 'bandi') return renderBandi();
  if (k === 'utenti') return renderUsers();
  renderEntity(k);
}

/* ===================== SCHEDE GENERICHE ===================== */
async function renderEntity(k, reload) {
  const E = S.me.entities[k], m = $('#main');
  if (!S.data[k] || reload) {
    m.innerHTML = '<div class="loading">Caricamento…</div>';
    try { S.data[k] = await api('list', { entity: k }); } catch (e) { m.innerHTML = `<div class="note err">${esc(e.message)}</div>`; return; }
  }
  if (S.tab !== k) return;
  const canCreate = E.livello !== 'lettura' && E.creano.indexOf(S.me.user.ruolo) >= 0;
  m.innerHTML = `<div class="toolbar"><div><h2>${esc(E.title)}</h2><div class="muted small">${esc(E.desc || '')}${scopeHint(E)}</div></div><div class="sp"></div>
    <input type="search" id="q" placeholder="Cerca…" value="${esc(S.q)}">
    ${isAdmin() ? `<select id="terr"><option value="">Tutti i territori</option>${territori().map(t => `<option ${t === S.terr ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` : ''}
    <button class="btn" title="Aggiorna" onclick="renderEntity('${k}',true)">↻</button>
    <button class="btn" onclick="exportCsv('${k}')">Esporta CSV</button>
    ${canCreate ? `<button class="btn primary" onclick="openForm('${k}')">+ Nuovo</button>` : ''}</div>
    <div class="panel" id="list"></div>`;
  $('#q').addEventListener('input', e => { S.q = e.target.value; renderList(k); });
  if ($('#terr')) $('#terr').addEventListener('change', e => { S.terr = e.target.value; renderList(k); });
  renderList(k);
}
function scopeHint(E) {
  const r = S.me.user.ruolo;
  if (E.livello === 'lettura') return ' · sola lettura';
  if (r === 'admin') return ' · vedi tutti i territori';
  if (r === 'referente') return ' · vedi il territorio ' + S.me.user.territorio;
  return E.scope === 'own' ? ' · vedi solo i tuoi dati' : ' · vedi il territorio ' + S.me.user.territorio + ' (modifichi solo i tuoi)';
}
function territori() {
  const set = new Set(S.me.territori || []);
  Object.values(S.data).forEach(rows => (rows || []).forEach(r => { if (r.territorio) set.add(r.territorio); }));
  return [...set].sort();
}
function filtered(k) {
  const E = S.me.entities[k], q = S.q.trim().toLowerCase();
  return (S.data[k] || []).filter(r => {
    if (S.terr && isAdmin() && r.territorio !== S.terr) return false;
    if (!q) return true;
    return E.fields.map(f => f.type === 'persone' ? String(r[f.id]).split(',').map(personName).join(' ') : r[f.id])
      .concat([r.territorio]).join(' ').toLowerCase().indexOf(q) >= 0;
  });
}
function renderList(k) {
  const E = S.me.entities[k], rows = filtered(k);
  const cols = E.list.map(id => E.fields.find(f => f.id === id)).filter(Boolean);
  const showTerr = S.me.user.ruolo === 'admin';
  $('#list').innerHTML = `<div class="tbl-wrap"><table class="tbl"><thead><tr>${cols.map(f => `<th>${esc(f.label)}</th>`).join('')}${showTerr ? '<th>Territorio</th>' : ''}<th></th></tr></thead><tbody>
    ${rows.map(r => `<tr class="click" onclick="openForm('${k}','${esc(r.id)}')">${cols.map(f => `<td>${displayVal(f, r[f.id], true)}</td>`).join('')}${showTerr ? `<td>${esc(r.territorio)}</td>` : ''}<td class="lock">${r._canWrite ? '' : 'sola lettura'}</td></tr>`).join('')
    || `<tr><td class="empty" colspan="${cols.length + 2}">Nessun record${S.q ? ' per questa ricerca' : ''}.</td></tr>`}
    </tbody></table></div><div class="count">${rows.length} record</div>`;
}

/* ===================== FORM ===================== */
function openForm(k, id) {
  const E = S.me.entities[k], r = id ? (S.data[k] || []).find(x => x.id === id) : null;
  if (id && !r) return toast('Record non trovato', true);
  const ro = r ? !r._canWrite : false, rec = r || {};
  const terrField = isAdmin()
    ? `<div class="field"><label>Territorio</label><input name="__territorio" list="terrlist" value="${esc(rec.territorio || S.terr || '')}" ${ro ? 'disabled' : ''}><datalist id="terrlist">${territori().map(t => `<option value="${esc(t)}">`).join('')}</datalist></div>`
    : '';
  openModal(`<div class="head"><h2>${r ? esc(E.title) : 'Nuovo – ' + esc(E.title)}</h2><button class="btn small" onclick="closeModal()">Chiudi</button></div>
    ${ro ? '<div class="note">Puoi solo consultare questo record.</div>' : ''}
    <form id="form" class="form" onsubmit="return false">${E.fields.map(f => fieldHtml(f, rec[f.id] || (!r && f.default) || '', ro || (f.gestione && !gestore()))).join('')}${terrField}</form>
    ${r ? `<div class="meta">${r.territorio ? 'Territorio: ' + esc(r.territorio) + ' · ' : ''}Creato da ${esc(r.proprietario)} il ${esc(fmtDate(r.creato))} · ultima modifica ${esc(fmtDate(r.aggiornato))} di ${esc(r.aggiornatoDa)}</div>` : ''}
    <div class="actions">${r && !ro ? `<button class="btn danger" onclick="removeRec('${k}','${esc(r.id)}',this)">Elimina</button>` : ''}<span class="sp"></span>
      <button class="btn" onclick="closeModal()">Annulla</button>${ro ? '' : `<button class="btn primary" onclick="saveRec('${k}',${r ? `'${esc(r.id)}'` : 'null'},this)">Salva</button>`}</div>`);
  const first = $('#form input:not([disabled]), #form select:not([disabled])'); if (first && !r) first.focus();
}
function fieldHtml(f, v, ro) {
  v = v == null ? '' : String(v);
  const dis = ro ? 'disabled' : '', req = f.req ? ' <span class="req">*</span>' : '', name = `name="${f.id}"`;
  let inp;
  if (f.type === 'textarea') inp = `<textarea ${name} rows="3" ${dis}>${esc(v)}</textarea>`;
  else if (f.type === 'select') inp = `<select ${name} ${dis}><option value="">—</option>${f.options.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  else if (f.type === 'persone') {
    const sel = v.split(',').filter(Boolean), dir = S.me.directory || [];
    const extra = sel.filter(id => !dir.some(p => p.id === id)).map(id => ({ id: id, nome: id }));
    const all = dir.concat(extra);
    inp = all.length
      ? `<div class="people" data-persone="${f.id}">${all.map(p => `<label class="${sel.indexOf(p.id) >= 0 ? 'on' : ''}"><input type="checkbox" value="${esc(p.id)}" ${sel.indexOf(p.id) >= 0 ? 'checked' : ''} ${dis} onchange="this.parentNode.classList.toggle('on',this.checked)">${esc(p.nome)}${p.qualifica ? ' <span class="muted small">' + esc(p.qualifica) + '</span>' : ''}</label>`).join('')}</div>`
      : '<div class="muted small">Nessuna persona in anagrafica per il tuo territorio.</div>';
  } else {
    const t = { email: 'email', tel: 'tel', url: 'url', date: 'date', number: 'number' }[f.type] || 'text';
    inp = `<input type="${t}" ${name} value="${esc(v)}" ${dis}>`;
  }
  const full = f.type === 'textarea' || f.type === 'persone';
  return `<div class="field${full ? ' full' : ''}"><label>${esc(f.label)}${req}</label>${inp}</div>`;
}
function readForm(E) {
  const form = $('#form'), rec = {};
  E.fields.forEach(f => {
    if (f.type === 'persone') {
      const box = form.querySelector(`[data-persone="${f.id}"]`);
      rec[f.id] = box ? [...box.querySelectorAll('input:checked')].map(i => i.value).join(',') : '';
    } else rec[f.id] = (form.elements[f.id] && form.elements[f.id].value || '').trim();
  });
  if (form.elements.__territorio) rec.territorio = form.elements.__territorio.value.trim();
  return rec;
}
async function saveRec(k, id, btn) {
  const E = S.me.entities[k], rec = readForm(E);
  const miss = E.fields.filter(f => f.req && !(f.gestione && !gestore()) && !rec[f.id]).map(f => f.label);
  if (miss.length) return toast('Compila: ' + miss.join(', '), true);
  if (id) rec.id = id;
  btn.disabled = true; btn.textContent = 'Salvataggio…';
  try {
    const saved = await api('save', { entity: k, record: rec });
    const list = S.data[k] || (S.data[k] = []), i = list.findIndex(x => x.id === saved.id);
    if (i >= 0) list[i] = saved; else list.unshift(saved);
    closeModal(); renderList(k); toast('Salvato');
    if (k === 'anagrafica') api('me').then(me => { S.me.directory = me.directory; S.me.territori = me.territori; }).catch(() => {});
  } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = 'Salva'; }
}
async function removeRec(k, id, btn) {
  if (!btn.dataset.c) { btn.dataset.c = '1'; btn.textContent = 'Clicca di nuovo per eliminare'; return; }
  btn.disabled = true;
  try {
    await api('remove', { entity: k, id: id });
    S.data[k] = (S.data[k] || []).filter(x => x.id !== id);
    closeModal(); renderList(k); toast('Eliminato');
  } catch (e) { toast(e.message, true); btn.disabled = false; }
}
function exportCsv(k) {
  const E = S.me.entities[k], rows = filtered(k);
  const head = E.fields.map(f => f.label).concat(['Territorio', 'Creato da', 'Aggiornato']);
  const val = (f, r) => f.type === 'persone' ? String(r[f.id]).split(',').filter(Boolean).map(personName).join(', ') : r[f.id];
  const lines = [head].concat(rows.map(r => E.fields.map(f => val(f, r)).concat([r.territorio, r.proprietario, r.aggiornato])))
    .map(l => l.map(c => '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"').join(';'));
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = k + '-' + new Date().toISOString().slice(0, 10) + '.csv'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ===================== MODALE ===================== */
function openModal(html) { const m = $('#modal'); m.innerHTML = `<div class="box">${html}</div>`; m.classList.remove('hidden'); }
function closeModal() { const m = $('#modal'); if (m) { m.classList.add('hidden'); m.innerHTML = ''; } }
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
document.addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

/* ===================== BANDI ===================== */
const FASI = {
  'Precheck GdT': ['In attesa di OK Giochi da Tavolo', 'y'], 'Valutazione Ufficio Bandi': ['In valutazione Ufficio Bandi', 'y'],
  'Bozza': ['Scheda in compilazione', 'b'], 'Inviata': ['In valutazione Amministrazione', 'b'], 'In revisione': ['In valutazione Amministrazione', 'b'],
  'Da rivedere': ['Scheda da correggere', 'y'], 'Approvata': ['Approvato', 'g'], 'Approvata con condizioni': ['Approvato con condizioni', 'g'],
  'Respinta': ['Respinto dall\'Amministrazione', 'r'], 'Non fattibile': ['Non fattibile', 'r']
};
const BANDI_CHIUSI = ['Non finanziato', 'Non presentato'];
async function renderBandi(reload) {
  const m = $('#main');
  if (!S.bandi || reload) {
    m.innerHTML = '<div class="loading">Caricamento dei bandi…</div>';
    try { S.bandi = await api('bandi'); } catch (e) { m.innerHTML = `<div class="note err">${esc(e.message)}</div>`; return; }
  }
  if (S.tab !== 'bandi') return;
  const gruppi = {
    'In corso': x => !x.no && BANDI_CHIUSI.indexOf(x.esitoBando) < 0,
    'Non fattibili': x => !!x.no,
    'Tutti': () => true
  };
  const q = S.q.trim().toLowerCase();
  const L = S.bandi.board.filter(gruppi[S.bandiFiltro])
    .filter(x => !q || [x.titolo, x.codice, x.ente, x.referente].join(' ').toLowerCase().indexOf(q) >= 0);
  m.innerHTML = `<div class="toolbar"><div><h2>Bandi</h2><div class="muted small">Proposte e bandi in corso. In rosso quelli valutati come non fattibili: controllali prima di proporne uno nuovo.</div></div><div class="sp"></div>
    <input type="search" id="q" placeholder="Cerca bando, codice, referente…" value="${esc(S.q)}">
    <button class="btn" title="Aggiorna" onclick="renderBandi(true)">↻</button>
    ${S.bandi.admin ? `<a class="btn" href="${esc(S.bandi.url)}?admin" target="_blank" rel="noopener">Area Amministrazione</a>` : ''}
    <a class="btn primary" href="${esc(S.bandi.url)}" target="_blank" rel="noopener">Proponi un bando</a></div>
    <div class="chips-tabs" style="margin-bottom:12px">${Object.keys(gruppi).map(g => `<button class="chip ${g === S.bandiFiltro ? 'active' : ''}" onclick="S.bandiFiltro='${g}';renderBandi()">${g} (${S.bandi.board.filter(gruppi[g]).length})</button>`).join('')}</div>
    <div class="panel"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Bando</th><th>Chi lo segue</th><th>Stato</th><th>Scadenza</th><th>Proposto il</th></tr></thead><tbody>
    ${L.map(x => {
      const f = FASI[x.stato] || [x.stato, ''];
      return `<tr class="${x.no ? 'no' : ''}"><td><b>${esc(x.titolo || '(senza titolo)')}</b><div class="muted small">${esc([x.codice, x.ente].filter(Boolean).join(' · '))}</div>
        ${x.no ? `<div class="small" style="color:var(--r);margin-top:4px"><b>NO da ${esc(x.no.da)}</b>${x.no.nome ? ' (' + esc(x.no.nome) + ')' : ''}${x.no.nota ? ': ' + esc(x.no.nota) : ''}</div>` : ''}</td>
        <td>${esc(x.referente)}</td><td><span class="pill ${f[1]}">${esc(f[0])}</span>${x.esitoBando ? `<div class="muted small">${esc(x.esitoBando)}</div>` : ''}</td>
        <td>${esc(fmtDate(x.scadenza))}</td><td class="small">${esc(String(x.creata).split(' ')[0])}</td></tr>`;
    }).join('') || '<tr><td class="empty" colspan="5">Nessun bando.</td></tr>'}
    </tbody></table></div></div>`;
  $('#q').addEventListener('input', e => { S.q = e.target.value; clearTimeout(S._bq); S._bq = setTimeout(() => { renderBandi(); const i = $('#q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); });
}

/* ===================== UTENTI (ADMIN) ===================== */
async function renderUsers(reload) {
  const m = $('#main');
  if (!S.users || reload) {
    m.innerHTML = '<div class="loading">Caricamento degli utenti…</div>';
    try { S.users = await api('users'); } catch (e) { m.innerHTML = `<div class="note err">${esc(e.message)}</div>`; return; }
  }
  if (S.tab !== 'utenti') return;
  const q = S.q.trim().toLowerCase();
  const L = S.users.filter(u => !q || [u.email, u.nome, u.territorio, u.ruolo].join(' ').toLowerCase().indexOf(q) >= 0);
  m.innerHTML = `<div class="toolbar"><div><h2>Utenti</h2><div class="muted small">Chi può accedere al portale, con quale ruolo e per quale territorio.</div></div><div class="sp"></div>
    <input type="search" id="q" placeholder="Cerca…" value="${esc(S.q)}"><button class="btn" onclick="renderUsers(true)">↻</button>
    <button class="btn primary" onclick="openUser()">+ Nuovo utente</button></div>
    <div class="panel"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Nome</th><th>Email</th><th>Ruolo</th><th>Territorio</th><th>Schede</th><th>Attivo</th></tr></thead><tbody>
    ${L.map(u => `<tr class="click" onclick="openUser('${esc(u.email)}')"><td>${esc(u.nome)}</td><td>${esc(u.email)}</td><td>${esc(RUOLI[u.ruolo])}</td><td>${esc(u.territorio)}</td><td class="small">${accessoSummary(u)}</td><td>${u.attivo === 'No' ? '<span class="pill r">No</span>' : '<span class="pill g">Sì</span>'}</td></tr>`).join('') || '<tr><td class="empty" colspan="6">Nessun utente.</td></tr>'}
    </tbody></table></div></div>`;
  $('#q').addEventListener('input', e => { S.q = e.target.value; clearTimeout(S._uq); S._uq = setTimeout(() => { renderUsers(); const i = $('#q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); });
}
const LIVELLI = { modifica: 'Modifica', lettura: 'Sola lettura', nascosta: 'Nascosta' };
function accessoSummary(u) {
  if (u.ruolo === 'admin') return '<span class="pill g">Tutte, in modifica</span>';
  const acc = u.accesso || {};
  return (S.me.schede || []).map(s => {
    const l = acc[s.k] || 'modifica';
    return `<span class="pill ${l === 'modifica' ? 'g' : l === 'lettura' ? 'y' : 'r'}" title="${esc(LIVELLI[l])}">${esc(s.title)}${l === 'lettura' ? ' (lettura)' : ''}</span>`;
  }).filter((x, i) => ((u.accesso || {})[S.me.schede[i].k] || 'modifica') !== 'nascosta').join(' ') || '<span class="muted">Nessuna</span>';
}
function accessoHtml(u) {
  const acc = u.accesso || {};
  return `<div class="field full" id="accBox" ${u.ruolo === 'admin' ? 'style="display:none"' : ''}><label>Accesso alle schede</label>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Scheda</th>${Object.keys(LIVELLI).map(l => `<th>${LIVELLI[l]}</th>`).join('')}</tr></thead><tbody>
    ${(S.me.schede || []).map(s => `<tr><td>${esc(s.title)}</td>${Object.keys(LIVELLI).map(l => `<td><input type="radio" name="acc_${s.k}" value="${l}" style="width:auto" ${(acc[s.k] || 'modifica') === l ? 'checked' : ''}></td>`).join('')}</tr>`).join('')}
    </tbody></table></div>
    <div class="muted small">"Modifica" segue le regole del ruolo: il formatore modifica solo i propri dati, il referente quelli del suo territorio.</div></div>
    <div class="field full" id="accAdmin" ${u.ruolo === 'admin' ? '' : 'style="display:none"'}><div class="note">L'amministratore vede e modifica tutte le schede.</div></div>`;
}
function openUser(email) {
  const u = email ? S.users.find(x => x.email === email) : { ruolo: 'formatore', attivo: 'Sì', accesso: {} };
  openModal(`<div class="head"><h2>${email ? 'Modifica utente' : 'Nuovo utente'}</h2><button class="btn small" onclick="closeModal()">Chiudi</button></div>
    <form id="form" class="form" onsubmit="return false">
      <div class="field"><label>Email Google <span class="req">*</span></label><input name="email" type="email" value="${esc(u.email || '')}" ${email ? 'disabled' : ''}></div>
      <div class="field"><label>Nome</label><input name="nome" value="${esc(u.nome || '')}"></div>
      <div class="field"><label>Ruolo <span class="req">*</span></label><select name="ruolo" onchange="$('#accBox').style.display=this.value==='admin'?'none':'';$('#accAdmin').style.display=this.value==='admin'?'':'none'">${Object.keys(RUOLI).map(r => `<option value="${r}" ${r === u.ruolo ? 'selected' : ''}>${RUOLI[r]}</option>`).join('')}</select></div>
      <div class="field"><label>Territorio (obbligatorio per referenti e formatori)</label><input name="territorio" list="terrlist" value="${esc(u.territorio || '')}"><datalist id="terrlist">${territori().map(t => `<option value="${esc(t)}">`).join('')}</datalist></div>
      <div class="field"><label>Attivo</label><select name="attivo">${['Sì', 'No'].map(o => `<option ${o === u.attivo ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
      <div class="field full"><label>Note</label><textarea name="note" rows="2">${esc(u.note || '')}</textarea></div>
      ${accessoHtml(u)}
    </form>
    <div class="actions"><span class="sp"></span><button class="btn" onclick="closeModal()">Annulla</button><button class="btn primary" onclick="saveUser(this)">Salva</button></div>`);
}
async function saveUser(btn) {
  const f = $('#form').elements;
  const accesso = {};
  (S.me.schede || []).forEach(s => { const r = $('#form').querySelector(`input[name="acc_${s.k}"]:checked`); if (r) accesso[s.k] = r.value; });
  const user = { email: f.email.value.trim(), nome: f.nome.value.trim(), ruolo: f.ruolo.value, territorio: f.territorio.value.trim(), attivo: f.attivo.value, note: f.note.value.trim(), accesso: accesso };
  btn.disabled = true;
  try {
    S.users = await api('saveUser', { user: user });
    S.me.territori = [...new Set(S.users.map(u => u.territorio).filter(Boolean))].sort();
    closeModal(); renderUsers(); toast('Utente salvato');
  } catch (e) { toast(e.message, true); btn.disabled = false; }
}

/* ===================== AVVIO ===================== */
(function start() {
  if (!C || /INCOLLA_QUI/.test(C.API_URL + C.GOOGLE_CLIENT_ID)) {
    app().innerHTML = '<div class="login"><div class="card"><h1>Configurazione mancante</h1><p class="muted">Compila API_URL e GOOGLE_CLIENT_ID nel file config.js (vedi README).</p></div></div>';
    return;
  }
  const t = sessionStorage.getItem('pt'), p = t && decodeJwt(t);
  if (p && p.exp * 1000 > Date.now() + 60000) { S.token = t; boot(); } else loginView();
})();
