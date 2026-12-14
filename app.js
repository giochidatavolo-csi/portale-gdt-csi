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
const NAZIONALI = ['referente nazionale', 'dirigente', 'direttore tecnico'];
const nazionale = () => S.me && (isAdmin() || NAZIONALI.indexOf(S.me.user.ruolo) >= 0);   // vede tutti i territori
const gestore = () => S.me && (nazionale() || S.me.user.ruolo === 'referente');
const RUOLI = { admin: 'Amministratore', 'referente nazionale': 'Referente nazionale', dirigente: 'Dirigente', 'direttore tecnico': 'Direttore tecnico', referente: 'Referente territoriale', formatore: 'Formatore', 'formazione ecm': 'Formazione ECM', amministrazione: 'Amministrazione' };
const ruoliDi = u => (u.ruoli && u.ruoli.length ? u.ruoli : [u.ruolo]);
const ruoliLabel = u => ruoliDi(u).map(r => RUOLI[r] || r).join(', ');
function ruoloLabel(u) { return ruoliLabel(u) + (u.territorio ? ' – ' + u.territorio : ''); }
function personName(id) { const p = (S.me.directory || []).find(x => x.id === id); return p ? p.nome : id; }

const PILL = {
  'Inviata': 'y', 'Approvata': 'b', 'Pagata': 'g', 'Respinta': 'r',
  'Confermato': 'g', 'Concluso': 'b', 'Annullato': 'r', 'In preparazione': 'y',
  'Attivo': 'g', 'Inattivo': 'r',
  'Programmato': 'y', 'Iscrizioni aperte': 'g', 'In corso': 'g'
};
function eur(v) { const n = Number(String(v).replace(',', '.')); return isNaN(n) ? esc(v) : n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' }); }
/* ===================== APPROVAZIONE RIMBORSI ===================== */
function cellaApprovazione(r) {
  if (TIPI_RIMB.indexOf(r.tipo) < 0) return '';
  const id = esc(r.id);
  if (S.me.approvatore && (r.stato === 'Inviata' || !r.stato))
    return `<button class="btn small ok" onclick="event.stopPropagation();approva('${id}','Approvata',this)">✓ Approva</button> <button class="btn small danger" onclick="event.stopPropagation();approva('${id}','Respinta',this)">✕</button>`;
  if (S.me.approvatore && r.stato === 'Approvata')
    return `<span class="ok-mark">✓</span> <button class="btn small" onclick="event.stopPropagation();approva('${id}','Pagata',this)">Segna pagato</button>`;
  return { Approvata: '<span class="ok-mark">✓ approvato</span>', Pagata: '<span class="ok-mark">✓ pagato</span>', Respinta: '<span class="no-mark">✕ respinto</span>' }[r.stato] || '<span class="muted small">in attesa</span>';
}
async function approva(id, esito, btn) {
  if (esito === 'Approvata' || esito === 'Respinta') return praticaApprova(id, esito, btn);
  if (esito === 'Pagata') { PR.sel = new Set([id]); closeModal(); return prPagate(true, btn || document.createElement('button')); }
  const r = (S.data.fatture || []).find(x => x.id === id);
  if (!r) return;
  let nota = '';
  if (esito === 'Respinta') {
    nota = prompt('Motivo del rifiuto (lo riceve ' + (r.r_nome || r.proprietario) + ' per email):', '');
    if (nota === null) return;
    if (!nota.trim()) return toast('Scrivi il motivo del rifiuto', true);
  } else if (!confirm((esito === 'Approvata' ? 'Approvi' : esito === 'Pagata' ? 'Confermi il pagamento del' : 'Rimetti in attesa il') + ' rimborso di ' + (r.r_nome || r.proprietario) + ' per ' + eur(r.importo) + '?')) return;
  if (btn) btn.disabled = true;
  try {
    const saved = await api('approva', { id: id, esito: esito, nota: nota });
    const list = S.data.fatture, i = list.findIndex(x => x.id === id);
    if (i >= 0) list[i] = saved;
    if ($('#modal') && !$('#modal').classList.contains('hidden')) closeModal();
    renderList('fatture'); toast('Rimborso ' + esito.toLowerCase());
  } catch (e) { toast(e.message, true); if (btn) btn.disabled = false; }
}
/* ===================== COMUNICAZIONI ===================== */
const COM_RUOLI = [['formatore', 'Formatori'], ['referente', 'Referenti territoriali'], ['referente nazionale', 'Referenti nazionali'], ['dirigente', 'Dirigenti'], ['direttore tecnico', 'Direttori tecnici'], ['formazione ecm', 'Formazione ECM'], ['amministrazione', 'Amministrazione'], ['admin', 'Amministratori']];
function openComunicazione() {
  const terr = [...new Set((S.data.operatori || []).reduce((a, r) => a.concat(terrList(r.territorio)), []).concat(S.me.territori || []).filter(Boolean))].sort();
  const chk = (name, val, label, on) => `<label class="chk"><input type="checkbox" name="${name}" value="${esc(val)}" ${on ? 'checked' : ''}> ${esc(label)}</label>`;
  const dest = S.me.comunicazione.destinatari || [];
  openModal(`<div class="head"><h2>Nuova comunicazione</h2><button class="btn small" onclick="closeModal()">Chiudi</button></div>
    <div class="note">Scegli chi deve ricevere la comunicazione: il portale prepara l'elenco in <b>Excel</b>. Puoi scaricarlo oppure inviarlo, insieme al testo, all'indirizzo che spedirà la comunicazione. Il portale non scrive mai direttamente alle persone dell'elenco.</div>
    <form id="com" class="form" onsubmit="return false" onchange="comConta()">
      <div class="field full"><label>Operatori</label><div class="chks">${chk('liv', 'L0', 'L0', false)}${chk('liv', 'L1', 'L1', true)}${chk('liv', 'L2', 'L2', true)}<span class="sep">|</span>${chk('st', 'Attivo', 'Attivi', true)}${chk('st', 'Inattivo', 'Inattivi', false)}</div>
        <div class="muted small">Togli tutte le spunte di livello per non includere operatori (es. "solo i formatori").</div></div>
      <div class="field full"><label class="chk"><input type="checkbox" name="nonPagato" value="1"> <b>Solo chi deve ancora pagare un corso</b> <span class="muted small">(operatori con "Non ha pagato" in almeno un corso; esclude gli utenti del portale)</span></label></div>
      <div class="field full"><label>Utenti del portale</label><div class="chks">${COM_RUOLI.map(r => chk('ruoli', r[0], r[1], false)).join('')}</div></div>
      ${terr.length ? `<div class="field full"><label>Territori <span class="muted small">(chi non ha territorio, es. i dirigenti nazionali, è sempre incluso)</span></label><div class="chks">${chk('tutti', '1', 'Tutti', true)}<span class="sep">|</span>${terr.map(t => chk('terr', t, t, true)).join('')}</div></div>` : ''}
      <div class="field full"><div id="comConta" class="appbox">Calcolo…</div></div>
      <div class="field full"><label>Oggetto</label><input name="oggetto"></div>
      <div class="field full"><label>Testo della comunicazione</label><textarea name="testo" rows="9"></textarea></div>
      <div class="field full"><label>Allegati da inoltrare con la comunicazione (facoltativi, max 5)</label><input type="file" name="allegati" multiple></div>
      <div class="field"><label>Invia a</label><select name="a">${dest.map(d => `<option>${esc(d)}</option>`).join('')}</select></div>
    </form>
    <div class="actions"><span class="sp"></span><button class="btn" onclick="closeModal()">Annulla</button>
      <button class="btn" onclick="comScarica(this)">⬇ Scarica Excel</button><button class="btn primary" onclick="comInvia(this)">✉ Invia</button></div>`);
  $('#modal .box').classList.add('wide');
  const f = $('#com');
  if (f.elements.tutti) {
    f.elements.tutti.addEventListener('change', e => f.querySelectorAll('input[name="terr"]').forEach(i => i.checked = e.target.checked));
    f.querySelectorAll('input[name="terr"]').forEach(i => i.addEventListener('change', () => { f.elements.tutti.checked = [...f.querySelectorAll('input[name="terr"]')].every(x => x.checked); }));
  }
  comConta();
}
function comParametri() {
  const f = $('#com'), vals = n => [...f.querySelectorAll(`input[name="${n}"]:checked`)].map(i => i.value);
  const tutti = !f.elements.tutti || f.elements.tutti.checked;
  return { filtro: { livelli: vals('liv'), stati: vals('st'), territori: tutti ? null : vals('terr'), nonPagato: !!(f.elements.nonPagato && f.elements.nonPagato.checked) }, ruoli: vals('ruoli') };
}
let comTimer = null;
function comConta() {
  clearTimeout(comTimer);
  comTimer = setTimeout(async () => {
    const box = $('#comConta'); if (!box) return;
    try {
      const r = await api('comunicazione', Object.assign(comParametri(), { modo: 'conta' }));
      if (!$('#comConta')) return;
      box.className = 'appbox ' + (r.persone ? 'si' : 'no');
      box.innerHTML = `${r.persone} persone selezionate <span class="small">(${r.conEmail} con email${r.senzaEmail ? ', ' + r.senzaEmail + ' senza email' : ''})</span>`;
    } catch (e) { box.className = 'appbox no'; box.textContent = e.message; }
  }, 300);
}
function scaricaBase64(f) {
  const bin = atob(f.data), arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([arr], { type: f.mime })); a.download = f.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function comScarica(btn) {
  btn.disabled = true; const t = btn.textContent; btn.textContent = 'Preparo il file…';
  try { scaricaBase64(await api('comunicazione', Object.assign(comParametri(), { modo: 'scarica', oggetto: $('#com').elements.oggetto.value }))); }
  catch (e) { toast(e.message, true); }
  btn.disabled = false; btn.textContent = t;
}
async function comInvia(btn) {
  const f = $('#com'), p = Object.assign(comParametri(), { modo: 'invia', oggetto: f.elements.oggetto.value.trim(), testo: f.elements.testo.value.trim(), a: f.elements.a.value });
  if (!p.oggetto || !p.testo) return toast("Scrivi l'oggetto e il testo", true);
  if (!p.a) return toast('Nessun indirizzo di invio configurato', true);
  if (!confirm('Inviare la comunicazione e l\'elenco Excel a ' + p.a + '?')) return;
  btn.disabled = true; btn.textContent = 'Invio…';
  try {
    p.allegati = await Promise.all([...f.elements.allegati.files].slice(0, 5).map(readFile));
    const r = await api('comunicazione', p);
    closeModal(); toast('Inviata a ' + p.a + ' con l\'elenco di ' + r.persone + ' persone'); mailBar(r.mail);
  } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = '✉ Invia'; }
}
/* ===================== CORSI ↔ OPERATORI ===================== */
const MESI_BREVI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
function corsoInfo(id) { return (S.me.corsi || []).find(c => c.id === id); }
function corsoTitolo(id) { const c = corsoInfo(id); return c ? c.titolo : id; }
function corsoBreve(id) {
  const c = corsoInfo(id); if (!c) return 'corso eliminato';
  const m = String(c.dataInizio || '').match(/^(\d{4})-(\d{2})/);
  return [c.livello, m ? MESI_BREVI[+m[2] - 1] + ' ' + m[1] : '', c.luogo].filter(Boolean).join(' · ');
}
function personByEmail(e) {
  const a = (S.data.operatori || []).find(r => r.proprietario === e || String(r.email).toLowerCase() === e);
  return a ? (a.nome + ' ' + a.cognome).trim() : e;
}
function parseFiles(v) { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function kb(n) { n = Number(n) || 0; return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
function displayVal(f, v, short) {
  if (v == null || v === '') return '';
  if (f.id === 'importo') return eur(v);
  switch (f.type) {
    case 'file': { const n = parseFiles(v).length; return n ? '📎 ' + n : ''; }
    case 'date': return esc(fmtDate(v));
    case 'select': return PILL[v] ? `<span class="pill ${PILL[v]}">${esc(v)}</span>` : esc(v);
    case 'persone': return esc(String(v).split(',').filter(Boolean).map(personName).join(', '));
    case 'corsi': return String(v).split(',').filter(Boolean).map(id => `<span class="pill b small" title="${esc(corsoTitolo(id))}">${esc(corsoBreve(id))}</span>`).join(' ');
    case 'url': return `<a href="${esc(v)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">apri</a>`;
    case 'links': { const n = videoList(v).length; return n ? '▶ ' + n : ''; }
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
    <p class="muted">Area riservata a formatori, referenti territoriali e amministrazione.</p>
    ${msg ? `<div class="note err">${esc(msg)}</div>` : ''}
    <p class="small"><b>Hai un account Google (Gmail o email collegata a Google)?</b></p><div id="gbtn"></div>
    <div class="oppure"><span>oppure</span></div>
    <p class="small"><b>Email di altri servizi (Libero, Hotmail, Yahoo…)</b>: entra con la tua password.</p>
    <form id="otp" class="otp" onsubmit="return false">
      <input type="email" name="email" placeholder="la-tua-email@libero.it" autocomplete="username" value="${esc(localStorage.getItem('pe') || '')}">
      <input type="password" name="password" placeholder="Password" autocomplete="current-password" onkeydown="if(event.key==='Enter')passwordEntra($('#pwBtn'))">
      <button class="btn primary" id="pwBtn" onclick="passwordEntra(this)">Entra</button>
      <p class="small muted" style="margin:6px 0 0">Primo accesso o password dimenticata? Ricevi un codice via email e poi scegli la password.</p>
      <button class="btn" id="otpBtn" onclick="codiceRichiedi(this)">Inviami il codice</button>
      <div id="otpPasso2" class="hidden">
        <p class="small muted" id="otpInfo"></p>
        <input name="codice" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="Codice di 6 cifre">
        <button class="btn primary" onclick="codiceVerifica(this)">Entra</button>
      </div>
    </form></div></div>`;
  whenGis(() => {
    google.accounts.id.initialize({ client_id: C.GOOGLE_CLIENT_ID, callback: onCredential, auto_select: !msg, cancel_on_tap_outside: false });
    google.accounts.id.renderButton($('#gbtn'), { theme: 'outline', size: 'large', text: 'signin_with', locale: 'it' });
    if (!msg) google.accounts.id.prompt();
  });
}
async function apiAperta(action, payload) {
  let res;
  try { res = await fetch(C.API_URL, { method: 'POST', body: JSON.stringify(Object.assign({ action: action }, payload)) }); }
  catch (e) { throw new Error('Impossibile contattare il server. Controlla la connessione.'); }
  const j = await res.json();
  if (!j.ok) throw new Error(String(j.error || 'Errore').replace(/^(AUTH|NOAUTH): /, ''));
  return j.data;
}
async function codiceRichiedi(btn) {
  const f = $('#otp'), email = f.elements.email.value.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast('Scrivi la tua email', true);
  btn.disabled = true; btn.textContent = 'Invio…';
  try {
    const r = await apiAperta('codiceRichiedi', { email: email });
    localStorage.setItem('pe', email);
    $('#otpInfo').textContent = `Se ${email} è abilitata al portale, ti abbiamo inviato un codice (vale ${r.minuti} minuti). Controlla anche lo spam.`;
    $('#otpPasso2').classList.remove('hidden'); f.elements.codice.focus();
    btn.textContent = 'Rimanda il codice';
  } catch (e) { toast(e.message, true); btn.textContent = 'Inviami il codice'; }
  btn.disabled = false;
}
async function passwordEntra(btn) {
  const f = $('#otp'), email = f.elements.email.value.trim().toLowerCase(), pw = f.elements.password.value;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast('Scrivi la tua email', true);
  if (!pw) return toast('Scrivi la password, oppure chiedi un codice via email', true);
  btn.disabled = true; btn.textContent = 'Accesso…';
  try {
    const r = await apiAperta('passwordEntra', { email: email, password: pw });
    localStorage.setItem('pe', email);
    S.token = r.sessione; localStorage.setItem('ps', r.sessione); boot();
  } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = 'Entra'; }
}
/** Chi entra con email e codice (non Google) sceglie o cambia la password del portale. */
function passwordForm(primo) {
  openModal(`<div class="head"><h2>${primo ? 'Scegli una password' : 'Cambia password'}</h2><button class="btn small" onclick="${primo ? 'passwordDopo()' : 'closeModal()'}">${primo ? 'Più tardi' : 'Chiudi'}</button></div>
    ${primo ? '<p class="muted">Così la prossima volta entri con email e password, senza aspettare il codice.</p>' : ''}
    <form id="pwf" class="form" onsubmit="return false">
      <input type="text" name="username" value="${esc(S.me.user.email)}" autocomplete="username" hidden>
      <div class="field full"><label>Nuova password <span class="muted small">(almeno 10 caratteri)</span></label><input type="password" name="p1" autocomplete="new-password"></div>
      <div class="field full"><label>Ripeti la password</label><input type="password" name="p2" autocomplete="new-password"></div>
    </form>
    <div class="actions"><span class="sp"></span><button class="btn primary" onclick="passwordSalva(this)">Salva la password</button></div>`);
}
function passwordDopo() { sessionStorage.setItem('pwdopo', '1'); closeModal(); }
async function passwordSalva(btn) {
  const f = $('#pwf').elements;
  if (f.p1.value.length < 10) return toast('La password deve avere almeno 10 caratteri', true);
  if (f.p1.value !== f.p2.value) return toast('Le due password non coincidono', true);
  btn.disabled = true;
  try { await api('passwordImposta', { password: f.p1.value }); S.me.password = { attiva: true }; closeModal(); toast('Password salvata: la prossima volta entra con email e password'); shell(); renderTabs(); go(S.tab); }
  catch (e) { toast(e.message, true); btn.disabled = false; }
}
async function codiceVerifica(btn) {
  const f = $('#otp');
  btn.disabled = true;
  try {
    const r = await apiAperta('codiceVerifica', { email: f.elements.email.value.trim().toLowerCase(), codice: f.elements.codice.value });
    S.token = r.sessione; localStorage.setItem('ps', r.sessione); boot();
  } catch (e) { toast(e.message, true); btn.disabled = false; }
}
function onCredential(r) { S.token = r.credential; sessionStorage.setItem('pt', S.token); boot(); }
function logout(msg) {
  sessionStorage.removeItem('pt'); localStorage.removeItem('ps');
  Object.assign(S, { token: null, me: null, data: {}, bandi: null, users: null });
  if (S.ecm) { clearInterval(S.ecm.timer); S.ecm.data = null; }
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
  if (S.me.password && !S.me.password.attiva && !sessionStorage.getItem('pwdopo')) setTimeout(() => passwordForm(true), 400);
  // carica in sottofondo le altre schede, così quando le apri sono già pronte
  if (!ecmSolo() && !ammSolo()) setTimeout(() => Object.keys(S.me.entities).forEach(k => { if (k !== S.tab && k !== 'fatture') precarica(k).catch(() => {}); }), 300);
}
const PRE = {};
function precarica(k) {
  if (S.data[k]) return Promise.resolve(S.data[k]);
  if (!PRE[k]) PRE[k] = api('list', { entity: k }).then(d => { S.data[k] = d; return d; }).finally(() => { delete PRE[k]; });
  return PRE[k];
}

/* ===================== STRUTTURA ===================== */
const ORDINE_SCHEDE = ['operatori', 'bandi', 'corsi', 'fatture'];
/** Utente con il solo ruolo Amministrazione: vede Fatture e Rimborsi e i Bandi (se non nascosti nella tabella di accesso). */
const ammSolo = () => !!S.me && !isAdmin() && ruoliDi(S.me.user).every(r => r === 'amministrazione');
function tabs() {
  const keys = Object.keys(S.me.entities).concat(S.me.bandi === false ? [] : ['bandi']);
  keys.sort((a, b) => (ORDINE_SCHEDE.indexOf(a) + 1 || 99) - (ORDINE_SCHEDE.indexOf(b) + 1 || 99));
  if (ammSolo()) return (S.me.entities.fatture ? [{ k: 'fatture', title: 'Fatture e Rimborsi' }] : []).concat(S.me.bandi === false ? [] : [{ k: 'bandi', title: 'Bandi' }], S.me.entities.bibliografia ? [{ k: 'bibliografia', title: 'Documentazione' }] : []);
  const t = ecmSolo() ? [] : keys.map(k => ({ k: k, title: k === 'bandi' ? 'Bandi' : S.me.entities[k].title }));
  if (isAdmin()) t.push({ k: 'bilancio', title: 'Bilancio' });
  if (ecmAccesso()) t.push({ k: 'ecm', title: 'ECM – Formazione' });
  t.push({ k: 'pagamenti', title: 'I miei pagamenti' });
  if (isAdmin()) t.push({ k: 'utenti', title: 'Utenti' });
  return t;
}
function shell() {
  const u = S.me.user;
  app().innerHTML = `<header class="top"><div class="brand">${esc(C.TITOLO)}</div>
    <div class="who"><span>${esc(u.nome || u.email)}</span><span class="role">${esc(ruoloLabel(u))}</span>${S.me.password ? `<button class="btn small" onclick="passwordForm(false)">${S.me.password.attiva ? 'Password' : 'Scegli password'}</button>` : ''}<button class="btn small" onclick="logout()">Esci</button></div></header>
    <nav class="tabs" id="tabs"></nav><main id="main"></main><footer id="mailbar"></footer>`;
  mailBar();
}
function renderTabs() {
  $('#tabs').innerHTML = tabs().map(t => `<button class="${t.k === S.tab ? 'active' : ''}" onclick="go('${t.k}')">${esc(t.title)}</button>`).join('');
}
function go(k) {
  S.tab = k; S.q = ''; renderTabs();
  if (k === 'bandi') return renderBandi();
  if (k === 'utenti') return renderUsers();
  if (k === 'ecm') return renderEcm();
  if (k === 'fatture') return renderPratiche();
  if (k === 'pagamenti') return renderMiei();
  if (k === 'bilancio') return renderBilancio();
  if (k === 'bibliografia') return renderDocumentazione();
  renderEntity(k);
}

/* ===================== SCHEDE GENERICHE ===================== */
async function renderEntity(k, reload) {
  const E = S.me.entities[k], m = $('#main');
  if (!S.data[k] || reload) {
    m.innerHTML = '<div class="loading">Caricamento…</div>';
    if (reload) S.data[k] = null;
    try { await precarica(k); } catch (e) { m.innerHTML = `<div class="note err">${esc(e.message)}</div>`; return; }
  }
  if (S.tab !== k) return;
  const canCreate = E.livello !== 'lettura' && E.creano.indexOf(S.me.user.ruolo) >= 0;
  m.innerHTML = `<div class="toolbar"><div><h2>${esc(E.title)}</h2><div class="muted small">${esc(E.desc || '')}${scopeHint(E)}</div></div><div class="sp"></div>
    <input type="search" id="q" placeholder="Cerca…" value="${esc(S.q)}">
    ${nazionale() && k !== 'anagrafica' ? `<select id="terr"><option value="">Tutti i territori</option>${territori().map(t => `<option ${t === S.terr ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` : ''}
    <button class="btn" title="Aggiorna" onclick="renderEntity('${k}',true)">↻</button>
    <button class="btn" onclick="exportCsv('${k}')">Esporta CSV</button>
    ${canCreate ? (k === 'fatture'
      ? `<button class="btn primary" onclick="openForm('fatture',null,'Fattura')">+ Fattura / ricevuta</button><button class="btn primary" onclick="openRimborso(null)">+ Rimborso spese</button>${S.me.archivio ? `<a class="btn" href="${esc(S.me.archivio)}" target="_blank" rel="noopener">Archivio su Drive</a>` : ''}`
      : `<button class="btn primary" onclick="openForm('${k}')">+ Nuovo</button>`) : ''}${k === 'operatori' && S.me.comunicazione ? '<button class="btn" onclick="openComunicazione()">✉ Comunicazione</button>' : ''}</div>
    <div class="panel" id="list"></div>${k === 'corsi' ? '<div id="dapagare"></div>' : ''}`;
  $('#q').addEventListener('input', e => { S.q = e.target.value; renderList(k); });
  if ($('#terr')) $('#terr').addEventListener('change', e => { S.terr = e.target.value; renderList(k); });
  renderList(k);
  if (k === 'corsi') daPagare();
}
function scopeHint(E) {
  const r = S.me.user.ruolo;
  if (E.livello === 'lettura') return ' · sola lettura';
  if (r === 'admin') return ' · vedi tutti i territori';
  if (E === S.me.entities.anagrafica) return ' · vedi e modifichi solo la tua scheda';
  if (NAZIONALI.indexOf(r) >= 0) return ' · vedi tutti i territori';
  if (r === 'referente') return ' · vedi il territorio ' + S.me.user.territorio;
  return E.scope === 'own' ? ' · vedi solo i tuoi dati' : ' · vedi il territorio ' + S.me.user.territorio + ' (modifichi solo i tuoi)';
}
const terrList = t => String(t || '').split(',').map(x => x.trim()).filter(Boolean);   // un record può avere più territori: "Palermo, Lombardia"
function territori() {
  const set = new Set(S.me.territori || []);
  Object.values(S.data).forEach(rows => (rows || []).forEach(r => terrList(r.territorio).forEach(t => set.add(t))));
  return [...set].sort();
}
function filtered(k) {
  const E = S.me.entities[k], q = S.q.trim().toLowerCase();
  return (S.data[k] || []).filter(r => {
    if (S.terr && nazionale() && k !== 'anagrafica' && terrList(r.territorio).indexOf(S.terr) < 0) return false;
    if (!q) return true;
    return E.fields.map(f => f.type === 'persone' ? String(r[f.id]).split(',').map(personName).join(' ') : f.type === 'corsi' ? String(r[f.id] || '').split(',').filter(Boolean).map(id => corsoTitolo(id) + ' ' + corsoBreve(id)).join(' ') : r[f.id])
      .concat([r.territorio]).join(' ').toLowerCase().indexOf(q) >= 0;
  });
}
function renderList(k) {
  if (k === 'bibliografia') return renderDocumentazione();
  const E = S.me.entities[k], rows = filtered(k);
  const cols = E.list.map(id => E.fields.find(f => f.id === id)).filter(Boolean);
  const showTerr = nazionale() && !(k === 'anagrafica' && !isAdmin());
  const fileCols = E.fields.filter(f => f.type === 'file' && E.list.indexOf(f.id) < 0);
  const showDoc = k === 'fatture' && fileCols.length, showChi = k === 'fatture' && gestore();
  const docs = r => fileCols.map(f => parseFiles(r[f.id]).map(x => `<a href="#" title="${esc(x.name)}" onclick="event.stopPropagation();dl('${k}','${esc(r.id)}','${esc(x.id)}');return false">📎 ${esc(x.name.length > 22 ? x.name.slice(0, 20) + '…' : x.name)}</a>`).join('<br>')).filter(Boolean).join('<br>');
  const chi = r => esc(r.r_nome || personByEmail(r.proprietario));
  const showApp = k === 'fatture';
  $('#list').innerHTML = `<div class="tbl-wrap"><table class="tbl"><thead><tr>${showChi ? '<th>Richiedente</th>' : ''}${cols.map(f => `<th>${esc(f.label)}</th>`).join('')}${showDoc ? '<th>Documenti</th>' : ''}${showApp ? '<th>Approvazione</th>' : ''}${showTerr ? '<th>Territorio</th>' : ''}<th></th></tr></thead><tbody>
    ${rows.map(r => `<tr class="click" onclick="openForm('${k}','${esc(r.id)}')">${showChi ? `<td>${chi(r)}</td>` : ''}${cols.map(f => `<td>${displayVal(f, r[f.id], true)}</td>`).join('')}${showDoc ? `<td class="docs">${docs(r)}</td>` : ''}${showApp ? `<td class="app">${cellaApprovazione(r)}</td>` : ''}${showTerr ? `<td>${esc(r.territorio)}</td>` : ''}<td class="lock">${r._canWrite ? '' : 'sola lettura'}</td></tr>`).join('')
    || `<tr><td class="empty" colspan="${cols.length + 4}">Nessun record${S.q ? ' per questa ricerca' : ''}.</td></tr>`}
    </tbody></table></div><div class="count">${rows.length} record</div>`;
}

/* ===================== FORM ===================== */
const TIPI_RIMB = ['Rimborso spese'];
function attivoPer(f, tipo) { return !f.per || f.per.indexOf(tipo) >= 0; }
/** L'amministratore apre il record completo (con i dati riservati decifrati), gli altri ruoli non li ricevono. */
async function recordCompleto(k, id) {
  const E = S.me.entities[k], list = S.data[k] || [], i = list.findIndex(x => x.id === id);
  if (i < 0 || !isAdmin() || list[i]._completo || !E.fields.some(f => f.sensibile)) return i >= 0 ? list[i] : null;
  const full = await api('record', { entity: k, id: id });
  list[i] = Object.assign({}, list[i], full);
  return list[i];
}
async function openForm(k, id, tipoNuovo) {
  if (id) { try { await recordCompleto(k, id); } catch (e) { return toast(e.message, true); } }
  const E = S.me.entities[k], r = id ? (S.data[k] || []).find(x => x.id === id) : null;
  if (id && !r) return toast('Record non trovato', true);
  if (k === 'fatture' && TIPI_RIMB.indexOf(r ? r.tipo : tipoNuovo) >= 0) return openRimborso(id);
  const ro = r ? !r._canWrite : false, rec = r ? Object.assign({}, r) : (tipoNuovo ? { tipo: tipoNuovo } : {});
  const lockEmail = k === 'anagrafica' && !isAdmin();
  if (lockEmail) rec.email = S.me.user.email;
  const tipo = rec.tipo || '';
  const terrField = (isAdmin() || (nazionale() && k !== 'anagrafica'))
    ? `<div class="field"><label>Territorio</label><input name="__territorio" list="terrlist" value="${esc(rec.territorio || S.terr || '')}" ${ro ? 'disabled' : ''}><datalist id="terrlist">${territori().map(t => `<option value="${esc(t)}">`).join('')}</datalist></div>`
    : '';
  openModal(`<div class="head"><h2>${k === 'fatture' ? (r ? esc(r.tipo) : 'Nuova fattura / ricevuta') : (r ? esc(E.title) : 'Nuovo – ' + esc(E.title))}</h2><button class="btn small" onclick="closeModal()">Chiudi</button></div>
    ${ro ? '<div class="note">Puoi solo consultare questo record.</div>' : ''}
    ${!isAdmin() && E.fields.some(f => f.sensibile) ? `<div class="muted small">${k === 'corsi' ? 'I conti del corso (introiti e costi) li vede e li modifica solo l\'amministratore.' : 'I dati riservati (codice fiscale, IBAN, indirizzo, telefono…) li vede e li modifica solo l\'amministratore.'}</div>` : ''}
    <form id="form" class="form" onsubmit="return false">${E.fields.filter(f => attivoPer(f, tipo) && !f.nascosto && (!f.sensibile || isAdmin()) && !(f.sistema && (!r || !rec[f.id]))).map(f => fieldHtml(f, rec[f.id] || (!r && f.default) || '', ro || f.sistema || (f.gestione && !gestore()) || (lockEmail && f.id === 'email'), k, r ? r.id : '', f.id === 'tipo' && k === 'fatture')).join('')}${terrField}</form>
    ${k === 'corsi' && r ? '<div id="partecipanti"><div class="loading small">Caricamento partecipanti…</div></div>' : ''}
    ${r ? `<div class="meta">${r.territorio ? 'Territorio: ' + esc(r.territorio) + ' · ' : ''}Creato da ${esc(r.proprietario)} il ${esc(fmtDate(r.creato))} · ultima modifica ${esc(fmtDate(r.aggiornato))} di ${esc(r.aggiornatoDa)}</div>` : ''}
    <div class="actions">${r && !ro ? `<button class="btn danger" onclick="removeRec('${k}','${esc(r.id)}',this)">Elimina</button>` : ''}<span class="sp"></span>
      <button class="btn" onclick="closeModal()">Annulla</button>${ro ? '' : `<button class="btn primary" onclick="saveRec('${k}',${r ? `'${esc(r.id)}'` : 'null'},this)">Salva</button>`}</div>`);
  const first = $('#form input:not([disabled]), #form select:not([disabled])'); if (first && !r) first.focus();
  if (k === 'corsi' && r) corsoSezioni(r, true);
  if (k === 'fatture' && r) $('#modal .actions').insertAdjacentHTML('afterbegin', praticaBottoniModale(r));
}
function fileBoxHtml(f, v, ro, k, recId) {
  const files = parseFiles(v);
  return `<div class="files" data-file="${f.id}">${files.map(x => `<div class="fileitem" data-id="${esc(x.id)}"><a href="#" onclick="dl('${k}','${esc(recId)}','${esc(x.id)}');return false">${esc(x.name)}</a> <span class="muted small">${kb(x.size)}</span>${ro ? '' : ` <button type="button" class="icon" title="Rimuovi" onclick="this.parentNode.classList.toggle('del')">✕</button>`}</div>`).join('')}
    ${ro ? (files.length ? '' : '<span class="muted small">Nessun file</span>') : `<input type="file" ${f.multi ? 'multiple' : ''} accept="${esc(f.accept || '')}" data-filein="${f.id}"><div class="muted small">Max 8 MB per file${f.multi ? ', puoi selezionarne più di uno' : ''}.</div>`}</div>`;
}
function fieldHtml(f, v, ro, k, recId, soloDoc) {
  v = v == null ? '' : String(v);
  const dis = ro ? 'disabled' : '', req = f.req ? ' <span class="req">*</span>' : '', name = `name="${f.id}"`;
  let inp;
  if (f.type === 'file') inp = fileBoxHtml(f, v, ro, k, recId);
  else if (f.type === 'textarea') inp = `<textarea ${name} rows="3" ${dis}>${esc(v)}</textarea>`;
  else if (f.type === 'links') inp = `<textarea ${name} rows="3" ${dis} placeholder="Lezione 1 – Introduzione | https://youtu.be/...&#10;Lezione 2 | https://drive.google.com/...">${esc(v)}</textarea>${ro ? videoHtml(v) : ''}`;
  else if (f.type === 'select') inp = `<select ${name} ${dis}><option value="">—</option>${f.options.filter(o => !soloDoc || TIPI_RIMB.indexOf(o) < 0 || o === v).map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  else if (f.type === 'multi') {
    const sel = v.split(',').map(x => x.trim()).filter(Boolean), opts = f.options.concat(sel.filter(x => f.options.indexOf(x) < 0));
    inp = `<div class="people" data-multi="${f.id}">${opts.map(o => `<label class="${sel.indexOf(o) >= 0 ? 'on' : ''}"><input type="checkbox" value="${esc(o)}" ${sel.indexOf(o) >= 0 ? 'checked' : ''} ${dis} onchange="this.parentNode.classList.toggle('on',this.checked)">${esc(o)}</label>`).join('')}</div>`;
  }
  else if (f.type === 'corsi') {
    const sel = v.split(',').filter(Boolean), cs = (S.me.corsi || []).slice();
    sel.filter(id => !cs.some(c => c.id === id)).forEach(id => cs.push({ id: id, titolo: 'corso eliminato' }));
    inp = cs.length
      ? `<div class="people corsi" data-persone="${f.id}">${cs.map(c => `<label class="${sel.indexOf(c.id) >= 0 ? 'on' : ''}" title="${esc(c.titolo)}"><input type="checkbox" value="${esc(c.id)}" ${sel.indexOf(c.id) >= 0 ? 'checked' : ''} ${dis} onchange="this.parentNode.classList.toggle('on',this.checked)">${esc(corsoBreve(c.id))}</label>`).join('')}</div>`
      : '<div class="muted small">Nessun corso in archivio.</div>';
  }
  else if (f.type === 'persone') {
    const sel = v.split(',').filter(Boolean), dir = S.me.directory || [];
    const extra = sel.filter(id => !dir.some(p => p.id === id)).map(id => ({ id: id, nome: id }));
    const all = dir.concat(extra);
    inp = all.length
      ? `<div class="people" data-persone="${f.id}">${all.map(p => `<label class="${sel.indexOf(p.id) >= 0 ? 'on' : ''}"><input type="checkbox" value="${esc(p.id)}" ${sel.indexOf(p.id) >= 0 ? 'checked' : ''} ${dis} onchange="this.parentNode.classList.toggle('on',this.checked)">${esc(p.nome)}${p.qualifica ? ' <span class="muted small">' + esc(p.qualifica) + '</span>' : ''}</label>`).join('')}</div>`
      : '<div class="muted small">Nessuna persona con qualifica nel registro per il tuo territorio.</div>';
  } else {
    const t = { email: 'email', tel: 'tel', url: 'url', date: 'date', number: 'number' }[f.type] || 'text';
    inp = `<input type="${t}" ${name} value="${esc(v)}" ${dis}>`;
  }
  const full = f.type === 'textarea' || f.type === 'links' || f.type === 'persone' || f.type === 'corsi' || f.type === 'file' || f.type === 'multi';
  return `<div class="field${full ? ' full' : ''}"><label>${esc(f.label)}${req}</label>${inp}</div>`;
}
function readFile(file) {
  return new Promise((res, rej) => {
    if (file.size > 8 * 1024 * 1024) return rej(new Error('Il file "' + file.name + '" supera 8 MB.'));
    const fr = new FileReader();
    fr.onload = () => res({ name: file.name, mime: file.type || 'application/octet-stream', data: String(fr.result).split(',')[1] });
    fr.onerror = () => rej(new Error('Impossibile leggere ' + file.name));
    fr.readAsDataURL(file);
  });
}
async function readFiles(form, E) {
  const out = {};
  for (const f of E.fields.filter(x => x.type === 'file')) {
    const box = form.querySelector(`[data-file="${f.id}"]`);
    if (!box) continue;
    const keep = [...box.querySelectorAll('.fileitem:not(.del)')].map(d => d.dataset.id);
    const inp = box.querySelector('input[type=file]');
    const add = inp ? await Promise.all([...inp.files].map(readFile)) : [];
    out[f.id] = { keep: keep, add: add };
  }
  return out;
}
function readForm(E) {
  const form = $('#form'), rec = {};
  E.fields.forEach(f => {
    if (f.type === 'file') return;
    if (f.type === 'multi') {
      const box = form.querySelector(`[data-multi="${f.id}"]`);
      if (box) rec[f.id] = [...box.querySelectorAll('input:checked')].map(i => i.value).join(', ');
    } else if (f.type === 'persone' || f.type === 'corsi') {
      const box = form.querySelector(`[data-persone="${f.id}"]`);
      rec[f.id] = box ? [...box.querySelectorAll('input:checked')].map(i => i.value).join(',') : '';
    } else if (form.elements[f.id]) rec[f.id] = (form.elements[f.id].value || '').trim();   // campo non mostrato (es. riservato): non si manda, il server lo conserva
  });
  if (form.elements.__territorio) rec.territorio = form.elements.__territorio.value.trim();
  return rec;
}
function fileMissing(form, f) {
  const box = form.querySelector(`[data-file="${f.id}"]`);
  if (!box) return false;
  const inp = box.querySelector('input[type=file]');
  return !box.querySelector('.fileitem:not(.del)') && !(inp && inp.files.length);
}
async function saveRec(k, id, btn) {
  const E = S.me.entities[k], form = $('#form'), rec = readForm(E);
  const old = id ? (S.data[k] || []).find(x => x.id === id) : null;
  if (!rec.tipo && old) rec.tipo = old.tipo;
  if (TIPI_RIMB.indexOf(rec.tipo) >= 0) rec.importo = String(rimbCalc());
  const vis = E.fields.filter(f => attivoPer(f, rec.tipo || '') && !(f.gestione && !gestore()) && f.req);
  const miss = vis.filter(f => f.type === 'file' ? fileMissing(form, f) : !rec[f.id]).map(f => f.label);
  if (miss.length) return toast('Compila: ' + miss.join(', '), true);
  if (id) rec.id = id;
  btn.disabled = true; btn.textContent = 'Salvataggio…';
  try {
    Object.assign(rec, await readFiles(form, E));
    const saved = await api('save', { entity: k, record: rec });
    const list = S.data[k] || (S.data[k] = []), i = list.findIndex(x => x.id === saved.id);
    if (i >= 0) list[i] = saved; else list.unshift(saved);
    closeModal(); if (k === 'fatture') { praticheCarica().then(() => praticheDopo()); } else renderList(k); toast('Salvato');
    if (k === 'corsi') { const c = { id: saved.id, titolo: saved.titolo, livello: saved.livello, dataInizio: saved.dataInizio, luogo: saved.luogo, territorio: saved.territorio };
      S.me.corsi = (S.me.corsi || []).filter(x => x.id !== c.id).concat([c]).sort((a, b) => String(b.dataInizio).localeCompare(String(a.dataInizio))); }
    if (k === 'operatori') api('me').then(me => { S.me.directory = me.directory; S.me.territori = me.territori; }).catch(() => {});
  } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = 'Salva'; }
}
async function removeRec(k, id, btn) {
  if (!btn.dataset.c) { btn.dataset.c = '1'; btn.textContent = 'Clicca di nuovo per eliminare'; return; }
  btn.disabled = true;
  try {
    const res = await api('remove', { entity: k, id: id });
    if (k === 'fatture') { closeModal(); return praticheDopo(res, 'Spostata nel cestino: si cancella da sola dopo 30 giorni'); }
    S.data[k] = (S.data[k] || []).filter(x => x.id !== id);
    closeModal(); renderList(k); toast('Eliminato');
  } catch (e) { toast(e.message, true); btn.disabled = false; }
}
async function exportCsv(k) {
  const E = S.me.entities[k];
  let rows = filtered(k);
  if (isAdmin() && E.fields.some(f => f.sensibile) && confirm('Includere nel CSV anche i dati riservati (codice fiscale, IBAN, indirizzo, telefono…)?\nAttenzione: il file non è protetto, conservalo con cura.')) {
    try { const tutti = await api('esporta', { entity: k }), ids = new Set(rows.map(r => r.id)); rows = tutti.filter(r => ids.has(r.id)); }
    catch (e) { return toast(e.message, true); }
  }
  const conRiservati = rows.some(r => r._completo), F = E.fields.filter(f => !f.nascosto && f.type !== 'file' && (!f.sensibile || conRiservati));
  const head = F.map(f => f.label).concat(['Territorio', 'Creato da', 'Aggiornato']);
  const val = (f, r) => f.type === 'persone' ? String(r[f.id]).split(',').filter(Boolean).map(personName).join(', ') : f.type === 'corsi' ? String(r[f.id] || '').split(',').filter(Boolean).map(corsoTitolo).join(' | ') : r[f.id];
  const lines = [head].concat(rows.map(r => F.map(f => val(f, r)).concat([r.territorio, r.proprietario, r.aggiornato])))
    .map(l => l.map(c => '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"').join(';'));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = k + '-' + new Date().toISOString().slice(0, 10) + '.csv'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ===================== ALLEGATI ===================== */
async function dl(k, recId, fileId) {
  toast('Download in corso…');
  try {
    const f = await api('file', { entity: k, id: recId, fileId: fileId });
    const bin = atob(f.data), arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([arr], { type: f.mime }));
    a.download = f.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch (e) { toast(e.message, true); }
}

/* ===================== MODULO RIMBORSO SPESE ===================== */
function inLettere(n) {
  const u = ['', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci', 'undici', 'dodici', 'tredici', 'quattordici', 'quindici', 'sedici', 'diciassette', 'diciotto', 'diciannove'];
  const d = ['', '', 'venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta'];
  const s100 = x => { if (x < 20) return u[x]; let t = d[Math.floor(x / 10)]; const r = x % 10; if (r === 1 || r === 8) t = t.slice(0, -1); return t + (r === 3 ? 'tré' : u[r]); };
  const s1000 = x => { const c = Math.floor(x / 100), r = x % 100; let t = c ? (c === 1 ? 'cento' : u[c] + 'cento') : ''; if (c && Math.floor(r / 10) === 8) t = t.slice(0, -1); return t + s100(r); };
  n = Math.round((Number(n) || 0) * 100) / 100;
  const int = Math.floor(n), cent = Math.round((n - int) * 100);
  const m = Math.floor(int / 1e6), k = Math.floor(int % 1e6 / 1000), h = int % 1000;
  let t = (m ? (m === 1 ? 'unmilione' : s1000(m) + 'milioni') : '') + (k ? (k === 1 ? 'mille' : s1000(k) + 'mila') : '') + s1000(h);
  return (t || 'zero') + '/' + String(cent).padStart(2, '0');
}
const RN = id => { const el = $('#form') && $('#form').elements[id]; const n = Number(String(el ? el.value : '').replace(',', '.')); return isNaN(n) ? 0 : n; };
function rimbCalc() {
  const T = S.me.tariffaKm || 0.27;
  const auto = (RN('r_km') + RN('r_kmLoco')) * T, ped = RN('r_pedAndata') + RN('r_pedRitorno');
  const tot = Math.round((auto + ped + RN('r_treno') + RN('r_aereo') + RN('r_alberghi')) * 100) / 100;
  const set = (id, v) => { const el = $('#' + id); if (el) el.textContent = eur(v); };
  set('c_auto', auto); set('c_ped', ped); set('c_tot', tot);
  const l = $('#form').elements.r_totaleLettere;
  if (l && !l.dataset.manual) l.value = tot ? inLettere(tot) + ' euro' : '';
  return tot;
}
function datiRimborso(a) {
  const nome = [a.nome, a.cognome].filter(Boolean).join(' ');
  return { r_nome: nome, r_cf: a.codiceFiscale || '', r_qualifica: a.qualifica || '', r_tessera: a.tessera || '', r_email: a.email || '',
    r_telefono: a.telefono || '', r_indirizzo: a.indirizzo || '', r_intestatario: nome, r_iban: a.iban || '' };
}
/** Admin: compila il modulo con i dati (completi) di una persona del registro. */
async function compilaDa(id) {
  if (!id) return;
  try {
    const a = await api('record', { entity: 'operatori', id: id }), d = datiRimborso(a), el = $('#form').elements;
    Object.keys(d).forEach(k => { if (el[k]) el[k].value = d[k]; });
    toast('Dati presi dal registro: ' + d.r_nome);
  } catch (e) { toast(e.message, true); }
}
async function openRimborso(id) {
  const k = 'fatture', E = S.me.entities[k];
  if (!id) return praticaNuovaForm();                      // le pratiche nuove si creano da "+ Nuova pratica"
  try { await recordCompleto(k, id); } catch (e) { return toast(e.message, true); }
  const r = (S.data[k] || []).find(x => x.id === id);
  if (!r) return toast('Record non trovato', true);
  const ro = !r._canWrite;
  const v = Object.assign({}, r);
  let profilo = null, elenco = [];
  if (!ro && isAdmin()) { try { elenco = (await precarica('operatori')).slice().sort((x, y) => (x.cognome + x.nome).localeCompare(y.cognome + y.nome)); } catch (e) { elenco = []; } }
  if (!v.r_dirigente) v.r_dirigente = (S.me.dirigenti || [])[0] || '';
  const F = id => E.fields.find(f => f.id === id);
  const dis = ro ? 'disabled' : '';
  const bloccati = [];
  const inp = (id, cls, type, ph) => `<input name="${id}" class="mi ${cls || ''}${bloccati.indexOf(id) >= 0 ? ' locked' : ''}" type="${type || 'text'}" value="${esc(v[id] || '')}" placeholder="${esc(ph || '')}" ${dis}${bloccati.indexOf(id) >= 0 ? ' readonly title="Dato preso dall\'Anagrafica: per cambiarlo modifica la tua scheda"' : ''}>`;
  const num = (id, ph) => `<input name="${id}" class="mi n" type="number" step="0.01" min="0" value="${esc(v[id] || '')}" placeholder="${ph || '0,00'}" ${dis}>`;
  const firma = parseFiles(v.r_firma)[0];
  const gest = E.fields.filter(f => f.gestione);
  openModal(`<div class="head"><h2>${r ? 'Rimborso spese' : 'Nuovo rimborso spese'}</h2><button class="btn small" onclick="closeModal()">Chiudi</button></div>
    <div class="appbox">${statoPill(r.stato)} ${r.modificheDati ? `<span class="warn-t small">⚠ dati cambiati dalla persona: ${esc(r.modificheDati)}</span>` : ''} ${r.stato === 'Da compilare' ? '<span class="muted small">la persona lo sta compilando dal link ricevuto</span>' : ''}</div>
    ${ro ? '<div class="note">Puoi solo consultare questa pratica.</div>' : ''}
    ${elenco.length ? `<div class="mr"><b>Compila con i dati di</b><select class="mi w2" onchange="compilaDa(this.value)"><option value="">— scegli dal registro —</option>${elenco.map(a => `<option value="${esc(a.id)}">${esc((a.cognome + ' ' + a.nome).trim())}${a.territorio ? ' · ' + esc(a.territorio) : ''}</option>`).join('')}</select></div>` : ''}
    <form id="form" class="mod" onsubmit="return false">
      <input type="hidden" name="tipo" value="Rimborso spese"><input type="hidden" name="data" value="${esc(v.data || '')}"><input type="hidden" name="importo" value="${esc(v.importo || '')}">
      <h3 class="mt">MODULO RICHIESTA RIMBORSO SPESE</h3>
      <div class="mr"><b>Il sottoscritto</b>${inp('r_nome', 'w2', 'text', 'Nome e Cognome')}<b>C.F.</b>${inp('r_cf', '', 'text', 'CODICE FISCALE')}</div>
      <div class="mr"><b>Qualifica</b>${inp('r_qualifica', 'w2')}<b>N° Tessera</b>${inp('r_tessera')}</div>
      <div class="mr"><b>Email</b>${inp('r_email', 'w2', 'email')}<b>Telefono</b>${inp('r_telefono', '', 'tel')}</div>
      <div class="mr"><b>Indirizzo di residenza</b>${inp('r_indirizzo', 'w3', 'text', 'via, CAP, città e prov.')}</div>
      <div class="mr"><span>Incaricato e autorizzato dal Dirigente</span><select name="r_dirigente" class="mi w2" ${dis}>${(S.me.dirigenti || []).concat(v.r_dirigente && (S.me.dirigenti || []).indexOf(v.r_dirigente) < 0 ? [v.r_dirigente] : []).map(d => `<option ${d === v.r_dirigente ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select><b>DICHIARA</b><span>di aver partecipato all'iniziativa</span></div>
      <table class="mt-tab"><tr><th>DATA</th><th>DESTINAZIONE</th><th>INIZIATIVA</th></tr>
        <tr><td>${inp('r_dataIniziativa', '', 'date')}</td><td>${inp('r_destinazione')}</td><td><input name="attivita" class="mi" value="${esc(v.attivita || '')}" ${dis}></td></tr></table>
      <p><b>CHIEDE</b><br>al Centro Sportivo Italiano APS – Via della Conciliazione, 1 - 00193 Roma – C.F: 80059280588 il rimborso delle seguenti spese:</p>
      <div class="mr"><b>Viaggio in auto</b><span>insieme a</span>${inp('r_passeggeri', 'w3', 'text', 'nome passeggero/i')}</div>
      <div class="mr"><span>Da</span>${inp('r_autoDa', 'w2')}<span>a</span>${inp('r_autoA', 'w2')}</div>
      <div class="mr"><b>Totale Km Viaggio A/R</b>${num('r_km', '0')}<span>+ Km loco</span>${num('r_kmLoco', '0')}<span>× ${eur(S.me.tariffaKm || 0.27)}</span><span class="tot">€ <b id="c_auto"></b></span></div>
      <div class="mr"><b>Pedaggi: Andata €</b>${num('r_pedAndata')}<span>+ Ritorno €</span>${num('r_pedRitorno')}<span class="tot">€ <b id="c_ped"></b></span></div>
      <div class="mr"><b>Viaggio A/R Bus e/o Treno</b><span>da</span>${inp('r_trenoDa')}<span>a</span>${inp('r_trenoA')}<span class="tot">€ ${num('r_treno')}</span></div>
      <div class="mr"><b>Viaggio A/R Aereo</b><span>da</span>${inp('r_aereoDa')}<span>a</span>${inp('r_aereoA')}<span class="tot">€ ${num('r_aereo')}</span></div>
      <div class="mr"><i class="muted small">(il viaggio aereo deve essere autorizzato preventivamente)</i></div>
      <div class="mr"><b>Alberghi, pasti e varie</b><span class="tot">€ ${num('r_alberghi')}</span></div>
      <div class="mr mtot"><b>TOTALE DA RIMBORSARE</b><span>€ <b id="c_tot"></b></span></div>
      <div class="mr"><i>(totale da rimborsare in lettere)</i>${inp('r_totaleLettere', 'w3', 'text', 'es. duecento/00 euro')}</div>
      <p class="nb">N.B.: verranno rimborsate solo le spese documentate da titoli di viaggio, scontrini, fatture, ricevute. Laddove la documentazione comprovante la spesa dovesse essere smarrita si rende necessaria apposita dichiarazione di smarrimento sotto la responsabilità dell'interessato.</p>
      <div class="mr"><b>Luogo e data</b>${inp('r_luogoData', 'w2', 'text', 'es. Rubiera, ' + new Date().toLocaleDateString('it-IT'))}</div>
      <div class="field full"><label>Firma del richiedente (immagine PNG) <span class="req">*</span></label>
        <div class="files" data-file="r_firma">${firma ? `<div class="fileitem" data-id="${esc(firma.id)}"><img id="firmaPrev" class="firma" alt="firma"> <a href="#" onclick="dl('fatture','${esc(r ? r.id : '')}','${esc(firma.id)}');return false">${esc(firma.name)}</a></div>` : '<img id="firmaPrev" class="firma hidden" alt="firma">'}
        ${ro ? '' : '<input type="file" accept="image/png" data-filein="r_firma" onchange="anteprimaFirma(this)">'}</div></div>
      <div class="field full"><label>${esc(F('allegati').label)}</label>${fileBoxHtml(F('allegati'), v.allegati, ro, k, r ? r.id : '')}</div>
      <h4>Dati per il pagamento</h4>
      <div class="mr"><span>Bonifico su Conto Corrente intestato a:</span>${inp('r_intestatario', 'w3')}</div>
      <div class="mr"><b>IBAN</b>${inp('r_iban', 'w3', 'text', 'IT00 A000 0000 0000 0000 0000 000')}</div>
      ${r.stato === 'Rifiutata' ? `<h4>Rifiuto</h4><div class="appbox no">✕ Rifiutata: ${esc(r.motivoRifiuto)} <span class="muted small">da ${esc(r.rifiutataDa)} il ${esc(fmtDate(String(r.rifiutataIl).slice(0, 10)))}</span></div>` : ''}
      ${r.approvatoDa && r.stato !== 'Rifiutata' ? `<h4>Approvazione</h4><div class="appbox ${r.stato === 'Respinta' ? 'no' : 'si'}">${esc(r.stato === 'Respinta' ? '✕ Respinta' : '✓ Approvata')} <span class="muted small">da ${esc(r.approvatoDa)} il ${esc(fmtDate(r.dataApprovazione))}</span></div>` : ''}
      ${gest.length && (gestore() || S.me.approvatore) && r ? `<h4>Gestione</h4><div class="form">${gest.map(f => fieldHtml(f, v[f.id] || '', ro || (f.id === 'stato' ? !S.me.approvatore : !gestore()), k, r.id)).join('')}</div>` : ''}
    </form>
    ${r ? `<div class="meta">Creato da ${esc(r.proprietario)} il ${esc(fmtDate(r.creato))} · ultima modifica ${esc(fmtDate(r.aggiornato))} di ${esc(r.aggiornatoDa)}</div>` : ''}
    <div class="actions">${r && !ro ? `<button class="btn danger" onclick="removeRec('fatture','${esc(r.id)}',this)">Elimina</button>` : ''}<span class="sp"></span>
      <button class="btn" onclick="stampaRimborso()">Stampa / PDF</button><button class="btn" onclick="closeModal()">Annulla</button>
      ${r ? praticaBottoniModale(r) : ''}
      ${ro ? '' : `<button class="btn primary" onclick="saveRec('fatture','${esc(r.id)}',this)">Salva</button>`}</div>`);
  $('#modal .box').classList.add('wide');
  const form = $('#form');
  form.addEventListener('input', e => { if (e.target.name === 'r_totaleLettere') e.target.dataset.manual = e.target.value ? '1' : ''; rimbCalc(); });
  if (r && r.r_totaleLettere) form.elements.r_totaleLettere.dataset.manual = '1';
  rimbCalc();
  if (firma && r) api('file', { entity: k, id: r.id, fileId: firma.id }).then(f => { const img = $('#firmaPrev'); if (img) img.src = 'data:' + f.mime + ';base64,' + f.data; }).catch(() => {});
}
function anteprimaFirma(inp) {
  const f = inp.files[0], img = $('#firmaPrev');
  if (!f || !img) return;
  if (!/png$/i.test(f.type)) { toast('La firma deve essere un file PNG', true); inp.value = ''; return; }
  const fr = new FileReader(); fr.onload = () => { img.src = fr.result; img.classList.remove('hidden'); }; fr.readAsDataURL(f);
  const old = inp.parentNode.querySelector('.fileitem'); if (old) old.classList.add('del');
}
function stampaRimborso() {
  const el = $('#form').elements, g = id => esc(el[id] ? el[id].value : ''), T = S.me.tariffaKm || 0.27;
  const tot = rimbCalc(), auto = (RN('r_km') + RN('r_kmLoco')) * T, ped = RN('r_pedAndata') + RN('r_pedRitorno');
  const img = $('#firmaPrev'), firma = img && img.src && !img.classList.contains('hidden') ? `<img src="${img.src}" style="max-height:60px">` : '';
  const L = (x, w) => `<span class="l" style="min-width:${w || 120}px">${x || '&nbsp;'}</span>`;
  const e2 = n => n ? n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0,00';
  const html = `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><title>Rimborso spese – ${g('r_nome')}</title><style>
    body{font-family:'Times New Roman',serif;font-size:13px;color:#111;margin:0}.p{max-width:720px;margin:20px auto;padding:10px 24px}
    h1{text-align:center;font-size:17px;letter-spacing:1px;border-bottom:2px solid #111;padding-bottom:6px;margin:10px 0 16px}
    .r{display:flex;gap:8px;align-items:flex-end;margin:7px 0}.l{border-bottom:1px solid #333;flex:1;padding:0 4px;font-family:Arial,sans-serif;font-size:12px}
    .e{margin-left:auto;display:flex;gap:6px;min-width:110px}.e .l{text-align:right;flex:none;min-width:80px}
    table{width:100%;border-collapse:collapse;margin:10px 0}td,th{border:1px solid #333;padding:5px;font-family:Arial,sans-serif;font-size:12px}th{font-family:'Times New Roman',serif}
    .nb{font-style:italic;font-size:11px;border-left:3px solid #999;padding-left:8px;margin:14px 0}.sig{display:flex;justify-content:space-between;gap:40px;margin-top:22px;text-align:center;font-size:12px}
    .sig div{flex:1}.sig .s{border-bottom:1px solid #333;height:64px;display:flex;align-items:flex-end;justify-content:center}.c{text-align:center;font-style:italic;font-size:11px;margin:16px 0}
    @media print{.p{margin:0}button{display:none}}</style></head><body><div class="p">
    <h1>MODULO RICHIESTA RIMBORSO SPESE</h1>
    <div class="r"><b>Il sottoscritto</b>${L(g('r_nome'), 260)}<b>C.F.</b>${L(g('r_cf'), 150)}</div>
    <div class="r"><b>Qualifica</b>${L(g('r_qualifica'), 260)}<b>N° Tessera</b>${L(g('r_tessera'), 120)}</div>
    <div class="r"><b>Email</b>${L(g('r_email'), 260)}<b>Telefono</b>${L(g('r_telefono'), 120)}</div>
    <div class="r"><b>Indirizzo di residenza</b>${L(g('r_indirizzo'))}</div>
    <div class="r">Incaricato e autorizzato dal Dirigente ${L(g('r_dirigente'), 160)} <b>DICHIARA</b> di aver partecipato all'iniziativa</div>
    <table><tr><th>DATA</th><th>DESTINAZIONE</th><th>INIZIATIVA</th></tr><tr><td>${esc(fmtDate(el.r_dataIniziativa.value))}</td><td>${g('r_destinazione')}</td><td>${g('attivita')}</td></tr></table>
    <p><b>CHIEDE</b><br>al Centro Sportivo Italiano APS – Via della Conciliazione, 1 - 00193 Roma – C.F: 80059280588 il rimborso delle seguenti spese:</p>
    <div class="r"><b>Viaggio in auto</b> insieme a ${L(g('r_passeggeri'))}</div>
    <div class="r">Da ${L(g('r_autoDa'))} a ${L(g('r_autoA'))}</div>
    <div class="r"><b>Totale Km Viaggio A/R</b>${L(g('r_km') || '0', 60)} + Km loco ${L(g('r_kmLoco') || '0', 60)} × € ${e2(T)}<span class="e">€ ${L(e2(auto))}</span></div>
    <div class="r"><b>Pedaggi: Andata €</b>${L(g('r_pedAndata') || '0,00', 60)} + Ritorno € ${L(g('r_pedRitorno') || '0,00', 60)}<span class="e">€ ${L(e2(ped))}</span></div>
    <div class="r"><b>Viaggio A/R Bus e/o Treno</b> da ${L(g('r_trenoDa'))} a ${L(g('r_trenoA'))}<span class="e">€ ${L(e2(RN('r_treno')))}</span></div>
    <div class="r"><b>Viaggio A/R Aereo</b> da ${L(g('r_aereoDa'))} a ${L(g('r_aereoA'))}<span class="e">€ ${L(e2(RN('r_aereo')))}</span></div>
    <div class="r"><i style="font-size:11px">(il viaggio aereo deve essere autorizzato preventivamente)</i></div>
    <div class="r"><b>Alberghi, pasti e varie</b><span class="e">€ ${L(e2(RN('r_alberghi')))}</span></div>
    <div class="r" style="margin-top:14px;font-size:15px"><b>TOTALE DA RIMBORSARE</b> € ${L('<b>' + e2(tot) + '</b>', 100)}</div>
    <div class="r"><i>(totale da rimborsare in lettere)</i> ${L(g('r_totaleLettere'))}</div>
    <p class="nb">N.B.: verranno rimborsate solo le spese documentate da titoli di viaggio, scontrini, fatture, ricevute. Laddove la documentazione comprovante la spesa dovesse essere smarrita si rende necessaria apposita dichiarazione di smarrimento sotto la responsabilità dell'interessato.</p>
    <div class="sig"><div><div class="s">${g('r_luogoData')}</div>Luogo e data</div><div><div class="s">${firma}</div>Firma del richiedente</div></div>
    <div class="sig"><div><div class="s"></div>Firma del Dirigente</div><div><div class="s"></div>Firma Coord. Area Amministrazione</div></div>
    <p class="c">"Esente da bollo ai sensi dell'articolo 82 comma 5 del D. Lgs. 117/2017"</p>
    <p><b><u>Dati per il pagamento:</u></b></p>
    <div class="r">Bonifico su Conto Corrente intestato a: ${L(g('r_intestatario'))}</div>
    <div class="r"><b>IBAN</b> ${L(g('r_iban'))}</div>
    <p style="text-align:center"><button onclick="print()">Stampa / Salva PDF</button></p></div>
    <script>setTimeout(function(){print()},400)<\/script></body></html>`;
  const w = window.open('', '_blank');
  if (!w) return toast('Il browser ha bloccato la finestra: consenti i popup per questo sito', true);
  w.document.open(); w.document.write(html); w.document.close();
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
  const L = S.users.filter(u => !q || [u.email, u.nome, u.territorio, ruoliLabel(u)].join(' ').toLowerCase().indexOf(q) >= 0);
  m.innerHTML = `<div class="toolbar"><div><h2>Utenti</h2><div class="muted small">Chi può accedere al portale, con quale ruolo e per quale territorio.</div></div><div class="sp"></div>
    <input type="search" id="q" placeholder="Cerca…" value="${esc(S.q)}"><button class="btn" onclick="renderUsers(true)">↻</button>
    <button class="btn primary" onclick="openUser()">+ Nuovo utente</button></div>
    <div class="panel"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Nome</th><th>Email</th><th>Ruolo</th><th>Territorio</th><th>Schede</th><th>Attivo</th></tr></thead><tbody>
    ${L.map(u => `<tr class="click" onclick="openUser('${esc(u.email)}')"><td>${esc(u.nome)}</td><td>${esc(u.email)}</td><td>${esc(ruoliLabel(u))}${u.riserva ? ' <span class="pill y" title="Entra grazie alla proprietà script PORTALE_ADMIN, non è nel foglio Utenti">di riserva</span>' : ''}</td><td>${esc(u.territorio)}</td><td class="small">${accessoSummary(u)}</td><td>${u.attivo === 'No' ? '<span class="pill r">No</span>' : '<span class="pill g">Sì</span>'}</td></tr>`).join('') || '<tr><td class="empty" colspan="6">Nessun utente.</td></tr>'}
    </tbody></table></div></div>
    <div class="toolbar" style="margin-top:22px"><div><h2>Destinatari comunicazioni</h2><div class="muted small">Gli indirizzi a cui si possono inviare le comunicazioni con l'elenco Excel (menu "Invia a" nella scheda Operatori).</div></div></div>
    <div class="panel"><div id="destList" class="dest"><span class="muted">Caricamento…</span></div>
      <div class="dest-add"><input type="email" id="destNew" placeholder="nuovo@indirizzo.it"><button class="btn primary" onclick="destAggiungi()">+ Aggiungi</button></div></div>`;
  destRender();
  $('#q').addEventListener('input', e => { S.q = e.target.value; clearTimeout(S._uq); S._uq = setTimeout(() => { renderUsers(); const i = $('#q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); });
}
async function destRender(lista) {
  try { if (lista) S.dest = lista; else if (!S.dest) S.dest = await api('destinatari'); } catch (e) { const b = $('#destList'); if (b) b.innerHTML = `<span class="note err">${esc(e.message)}</span>`; return; }
  const box = $('#destList'); if (!box) return;
  box.innerHTML = S.dest.length ? S.dest.map(e => `<span class="dest-item">${esc(e)} <button class="icon" title="Rimuovi" onclick="destRimuovi('${esc(e)}')">✕</button></span>`).join('')
    : '<span class="muted">Nessun indirizzo: nessuno potrà inviare comunicazioni finché non ne aggiungi uno.</span>';
}
async function destSalva(lista) {
  try {
    const out = await api('saveDestinatari', { lista: lista });
    destRender(out);
    if (S.me.comunicazione) S.me.comunicazione.destinatari = out;
    toast('Destinatari aggiornati');
  } catch (e) { toast(e.message, true); }
}
function destAggiungi() {
  const i = $('#destNew'), e = i.value.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return toast('Email non valida', true);
  i.value = ''; destSalva((S.dest || []).concat([e]));
}
function destRimuovi(e) {
  if (!confirm('Togliere ' + e + ' dai destinatari delle comunicazioni?')) return;
  destSalva((S.dest || []).filter(x => x !== e));
}
const LIVELLI = { modifica: 'Modifica', lettura: 'Sola lettura', nascosta: 'Nascosta' };
function accessoSummary(u) {
  if (u.ruolo === 'admin') return '<span class="pill g">Tutte, in modifica</span>';
  const acc = u.accesso || {};
  return (S.me.schede || []).map(s => {
    const l = acc[s.k] || s.predefinito || 'modifica';
    return `<span class="pill ${l === 'modifica' ? 'g' : l === 'lettura' ? 'y' : 'r'}" title="${esc(LIVELLI[l])}">${esc(s.title)}${l === 'lettura' ? ' (lettura)' : ''}</span>`;
  }).filter((x, i) => ((u.accesso || {})[S.me.schede[i].k] || S.me.schede[i].predefinito || 'modifica') !== 'nascosta').join(' ') + (u.comunicazioni === 'Sì' ? ' <span class="pill b">✉ Comunicazioni</span>' : '') || '<span class="muted">Nessuna</span>';
}
function ruoliCambiati() {
  const admin = !!$('#form input[name="ruoli"][value="admin"]:checked');
  $('#accBox').style.display = admin ? 'none' : ''; $('#accAdmin').style.display = admin ? '' : 'none';
}
function accessoHtml(u) {
  const acc = u.accesso || {};
  return `<div class="field full" id="accBox" ${u.ruolo === 'admin' ? 'style="display:none"' : ''}><label>Accesso alle schede</label>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Scheda</th>${Object.keys(LIVELLI).map(l => `<th>${LIVELLI[l]}</th>`).join('')}</tr></thead><tbody>
    ${(S.me.schede || []).map(s => `<tr><td>${esc(s.title)}</td>${Object.keys(LIVELLI).map(l => `<td><input type="radio" name="acc_${s.k}" value="${l}" style="width:auto" ${(acc[s.k] || s.predefinito || 'modifica') === l ? 'checked' : ''}></td>`).join('')}</tr>`).join('')}
    </tbody></table></div>
    <div class="field" style="margin-top:10px"><label class="chk"><input type="checkbox" name="comunicazioni" ${u.comunicazioni === 'Sì' ? 'checked' : ''}> Può preparare e inviare comunicazioni (serve la scheda Operatori visibile)</label></div>
    <div class="muted small">Il Registro persone parte nascosto: abilitalo solo a chi deve vederlo. Il referente vede solo le persone del suo territorio. "Modifica" segue le regole del ruolo: il formatore modifica solo le schede che ha inserito, il referente quelle del suo territorio, referente nazionale, dirigente e direttore tecnico quelle di tutti i territori. I dati riservati (codice fiscale, IBAN, indirizzo, telefono…) li vede solo l'amministratore. Fatture e Rimborsi e Bilancio sono solo per l'amministratore; il ruolo Amministrazione vede le pratiche che gli vengono inviate.</div></div>
    <div class="field full" id="accAdmin" ${u.ruolo === 'admin' ? '' : 'style="display:none"'}><div class="note">L'amministratore vede e modifica tutte le schede.</div></div>`;
}
function openUser(email) {
  const u = email ? S.users.find(x => x.email === email) : { ruolo: 'formatore', attivo: 'Sì', accesso: {} };
  openModal(`<div class="head"><h2>${email ? 'Modifica utente' : 'Nuovo utente'}</h2><button class="btn small" onclick="closeModal()">Chiudi</button></div>
    <form id="form" class="form" onsubmit="return false">
      <div class="field"><label>Email Google <span class="req">*</span></label><input name="email" type="email" value="${esc(u.email || '')}" ${email ? 'disabled' : ''}></div>
      <div class="field"><label>Nome</label><input name="nome" value="${esc(u.nome || '')}"></div>
      <div class="field full"><label>Ruoli <span class="req">*</span> <span class="muted small">(anche più di uno: valgono i permessi del più ampio)</span></label><div class="chks" onchange="ruoliCambiati()">${Object.keys(RUOLI).map(r => `<label class="chk"><input type="checkbox" name="ruoli" value="${r}" ${ruoliDi(u).indexOf(r) >= 0 ? 'checked' : ''}> ${RUOLI[r]}</label>`).join('')}</div></div>
      ${u.riserva ? '<div class="field full"><div class="note">Questo amministratore entra grazie alla proprietà script PORTALE_ADMIN e non è ancora nel foglio Utenti. Salvando, viene aggiunto al foglio.</div></div>' : ''}
      <div class="field"><label>Territorio (obbligatorio per referenti e formatori)</label><div class="muted small">Città, regione o macroarea (es. Genova, Liguria, Nord-ovest). Più di uno separati da virgola. La regione include tutte le sue città.</div><input name="territorio" list="terrlist" value="${esc(u.territorio || '')}"><datalist id="terrlist">${territori().map(t => `<option value="${esc(t)}">`).join('')}</datalist></div>
      <div class="field"><label>Attivo</label><select name="attivo">${['Sì', 'No'].map(o => `<option ${o === u.attivo ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
      <div class="field full"><label>Note</label><textarea name="note" rows="2">${esc(u.note || '')}</textarea></div>
      ${accessoHtml(u)}
    </form>
    <div class="actions">${email ? `<button class="btn" title="Per chi entra con email e password: alla prossima entrata dovrà usare il codice via email e sceglierne una nuova" onclick="passwordAzzera('${esc(email)}',this)">Azzera password</button>` : ''}<span class="sp"></span><button class="btn" onclick="closeModal()">Annulla</button><button class="btn primary" onclick="saveUser(this)">Salva</button></div>`);
}
async function passwordAzzera(email, btn) {
  if (!confirm('Azzerare la password di ' + email + '? Potrà rientrare con il codice via email e sceglierne una nuova.')) return;
  btn.disabled = true;
  try { await api('passwordAzzera', { email: email }); toast('Password azzerata'); } catch (e) { toast(e.message, true); }
  btn.disabled = false;
}
async function saveUser(btn) {
  const f = $('#form').elements;
  const accesso = {};
  (S.me.schede || []).forEach(s => { const r = $('#form').querySelector(`input[name="acc_${s.k}"]:checked`); if (r) accesso[s.k] = r.value; });
  const ruoli = [...$('#form').querySelectorAll('input[name="ruoli"]:checked')].map(i => i.value);
  if (!ruoli.length) return toast('Scegli almeno un ruolo', true);
  const user = { email: f.email.value.trim(), nome: f.nome.value.trim(), ruoli: ruoli, territorio: f.territorio.value.trim(), attivo: f.attivo.value, note: f.note.value.trim(), accesso: accesso, comunicazioni: f.comunicazioni && f.comunicazioni.checked ? 'Sì' : 'No' };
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
  const ps = localStorage.getItem('ps');
  if (ps) { S.token = ps; boot(); return; }                 // accesso con codice via email
  const t = sessionStorage.getItem('pt'), p = t && decodeJwt(t);
  if (p && p.exp * 1000 > Date.now() + 60000) { S.token = t; boot(); } else loginView();
})();
