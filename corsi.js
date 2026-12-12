'use strict';
/* Portale Giochi da Tavolo – CSI
 * Corsi di Formazione: video, partecipanti (superato / non ha pagato), import dei discenti da Excel, mail ai partecipanti,
 * elenco di chi deve pagare. Contatore delle mail inviate oggi in fondo alla pagina.
 * Dati tramite Corsi.gs (azioni "corso…").
 */
const XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
const XLSX_SRI = 'sha384-vtjasyidUo0kW94K5MXDXntzOJpQgBKXmE7e2Ga4LG0skTTLeBi97eFAXsqewJjw';   // controllo di integrità: se il file sul CDN cambia, il browser non lo esegue
const CORSO = { id: null, det: null, imp: null };

/* ===================== VIDEO ===================== */
function videoList(v) {
  return String(v || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    const m = l.match(/^(.*?)\s*[|–-]?\s*(https?:\/\/\S+)\s*$/);
    return m ? { titolo: m[1].replace(/[|–\-:\s]+$/, '').trim(), url: m[2] } : null;
  }).filter(Boolean);
}
function videoHtml(v) {
  const L = videoList(v);
  return L.length ? `<ul class="videos">${L.map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">▶ ${esc(x.titolo || x.url)}</a></li>`).join('')}</ul>` : '';
}

/* ===================== CONTATORE MAIL ===================== */
function mailBar(m) {
  if (m) S.me.mail = m;
  const b = $('#mailbar'); if (!b || !S.me) return;
  const x = S.me.mail || {};
  b.innerHTML = `✉ Mail inviate oggi dal portale: <b>${Number(x.oggi) || 0}</b>${x.rimanenti != null ? ` · ancora disponibili oggi: <b>${x.rimanenti}</b>` : ''}`;
}

/* ===================== SCHEDA DEL CORSO ===================== */
async function corsoSezioni(r, reload) {
  CORSO.id = r.id;
  const box = $('#partecipanti'); if (!box) return;
  if (!CORSO.det || reload || CORSO.det._id !== r.id) {
    try { CORSO.det = await api('corsoDettaglio', { id: r.id }); CORSO.det._id = r.id; mailBar(CORSO.det.mail); }
    catch (e) { box.innerHTML = `<div class="note err">${esc(e.message)}</div>`; return; }
  }
  if (CORSO.id !== r.id || !$('#partecipanti')) return;
  corsoDisegna(r);
}
function corsoRec() { return (S.data.corsi || []).find(x => x.id === CORSO.id) || { id: CORSO.id }; }
function corsoDisegna(r) {
  r = r || corsoRec();
  const d = CORSO.det, w = d.puoScrivere, P = d.partecipanti;
  const superati = P.filter(p => p.superato).length, np = P.filter(p => p.nonPagato).length;
  const target = { L1: 'L1', L2: 'L2' }[r.livello];
  $('#partecipanti').innerHTML = `
    ${videoList(r.video).length ? `<h4>Video del corso</h4>${videoHtml(r.video)}` : ''}
    <div class="sezione-tit"><h4>Partecipanti (${P.length})</h4><span class="muted small">${superati} superato · ${np} non ha pagato</span><span class="sp"></span>
      ${w ? `<button class="btn small" onclick="importaApri()">⬆ Importa discenti da Excel</button>` : ''}</div>
    <div id="importBox"></div>
    ${P.length ? `<div class="tbl-wrap"><table class="tbl small part"><thead><tr>
        <th title="Seleziona per la mail"><input type="checkbox" onclick="document.querySelectorAll('.selop').forEach(i=>i.checked=this.checked);mailConta()"></th>
        <th>Cognome e nome</th><th>Livello</th><th>Email</th><th>Territorio</th>
        <th title="${target ? 'Spuntando, la persona passa a ' + target + ' nel Registro Operatori' : ''}">Superato</th><th>Non ha pagato</th>${w ? '<th></th>' : ''}</tr></thead><tbody>
      ${P.map(p => `<tr class="${p.nonPagato ? 'np' : ''}">
        <td><input type="checkbox" class="selop" value="${esc(p.id)}" onchange="mailConta()"></td>
        <td><a href="#" onclick="apriOperatore('${esc(p.id)}');return false">${esc(p.cognome + ' ' + p.nome)}</a></td>
        <td>${esc(p.livello || 'L0')}</td><td>${p.email ? esc(p.email) : '<span class="muted">—</span>'}</td>
        <td>${esc(p.territorio || '')}${p.verifica ? ' <span class="pill y small" title="Territorio preso dal luogo del corso: manca la provincia di residenza">da verificare</span>' : ''}</td>
        <td class="c"><input type="checkbox" ${p.superato ? 'checked' : ''} ${w ? '' : 'disabled'} onchange="corsoFlag('${esc(p.id)}','superato',this)" title="${p.dataSuperamento ? 'dal ' + esc(fmtDate(p.dataSuperamento)) : ''}"></td>
        <td class="c"><input type="checkbox" ${p.nonPagato ? 'checked' : ''} ${w ? '' : 'disabled'} onchange="corsoFlag('${esc(p.id)}','nonPagato',this)"></td>
        ${w ? `<td><button class="icon" title="Togli dal corso (resta nel Registro Operatori)" onclick="corsoTogli('${esc(p.id)}')">✕</button></td>` : ''}</tr>`).join('')}
      </tbody></table></div>
      ${target ? `<div class="muted small">Spuntando "Superato" la persona passa a <b>${target}</b> nel Registro Operatori; togliendo la spunta torna al livello di prima.</div>` : ''}`
    : `<div class="muted small">Nessun partecipante. ${w ? 'Importali dall\'Excel dell\'Area Formazione, oppure collegali dalla scheda Operatori (campo "Corsi frequentati").' : ''}</div>`}
    ${d.formatori.length ? `<div class="muted small" style="margin-top:6px">Formatori: ${d.formatori.map(f => esc(f.nome) + (f.email ? '' : ' (senza email)')).join(', ')}</div>` : ''}
    ${w ? mailHtml(r) : ''}
    ${isAdmin() ? '<div id="corsoPratiche" class="mailbox"><div class="loading small">Caricamento pagamenti…</div></div>' : ''}`;
  if (w) mailConta();
  if (isAdmin()) corsoPraticheCarica();
}
function apriOperatore(id) {
  precarica('operatori').then(() => openForm('operatori', id)).catch(e => toast(e.message, true));
}
async function corsoFlag(idOp, campo, inp) {
  inp.disabled = true;
  try {
    CORSO.det = Object.assign(await api('corsoFlag', { id: CORSO.id, op: idOp, campo: campo, valore: inp.checked }), { _id: CORSO.id });
    corsoDisegna(); daPagare();
    if (CORSO.det.cambiato) { toast(CORSO.det.cambiato); S.data.operatori = null; }
  } catch (e) { toast(e.message, true); inp.checked = !inp.checked; inp.disabled = false; }
}
async function corsoTogli(idOp) {
  const p = CORSO.det.partecipanti.find(x => x.id === idOp);
  if (!confirm('Togliere ' + (p ? p.cognome + ' ' + p.nome : 'questa persona') + ' dal corso? Resta nel Registro Operatori.')) return;
  try { CORSO.det = Object.assign(await api('corsoTogli', { id: CORSO.id, op: idOp }), { _id: CORSO.id }); S.data.operatori = null; corsoDisegna(); }
  catch (e) { toast(e.message, true); }
}

/* ===================== MAIL AI PARTECIPANTI ===================== */
function mailHtml(r) {
  const d = CORSO.det, dest = (d.destinatari || []).slice();
  if (dest.indexOf(S.me.user.email) < 0) dest.push(S.me.user.email);
  return `<div class="mailbox"><h4>Scrivi ai partecipanti</h4>
    <form id="cmail" class="form" onsubmit="return false" onchange="mailConta()">
      <div class="field full"><label>A chi</label><div class="chks">
        <label class="chk"><input type="radio" name="chi" value="tutti" checked> Tutti i partecipanti + formatori</label>
        <label class="chk"><input type="radio" name="chi" value="selezionati"> Solo i partecipanti spuntati nella tabella</label></div></div>
      <div class="field full"><label>Oggetto</label><input name="oggetto" value="${esc(r.titolo ? r.titolo + ' – ' : '')}"></div>
      <div class="field full"><label>Testo</label><textarea name="testo" rows="6"></textarea></div>
      ${videoList(r.video).length ? `<div class="field full"><label class="chk"><input type="checkbox" name="video" checked> Aggiungi in fondo i link ai video del corso (${videoList(r.video).length})</label></div>` : ''}
      <div class="field full"><label>Come inviare</label><div class="chks">
        <label class="chk"><input type="radio" name="modo" value="una" checked> Manda a una mail: testo e indirizzi da mettere in Ccn arrivano a</label>
        <select name="a" style="width:auto">${dest.map(x => `<option>${esc(x)}</option>`).join('')}</select></div>
        <div class="chks"><label class="chk"><input type="radio" name="modo" value="tutti"> Manda a tutti: il portale scrive direttamente a ogni destinatario (risposte a te)</label></div></div>
      <div class="field full"><div id="cmailConta" class="appbox">Calcolo…</div></div>
    </form>
    <div class="actions"><span class="sp"></span><button class="btn primary" onclick="mailInvia(this)">✉ Invia</button></div></div>`;
}
function mailParam() {
  const f = $('#cmail'); if (!f) return null;
  return { id: CORSO.id, chi: f.elements.chi.value, ops: [...document.querySelectorAll('.selop:checked')].map(i => i.value),
    oggetto: f.elements.oggetto.value.trim(), testo: f.elements.testo.value.trim(), video: !!(f.elements.video && f.elements.video.checked),
    modo: f.elements.modo.value, a: f.elements.a.value };
}
let mailTimer = null;
function mailConta() {
  clearTimeout(mailTimer);
  mailTimer = setTimeout(async () => {
    const p = mailParam(), box = $('#cmailConta'); if (!p || !box) return;
    try {
      const r = await api('corsoMail', Object.assign({}, p, { modo: 'conta' }));
      if (!$('#cmailConta')) return;
      mailBar(r.mail);
      const troppe = p.modo === 'tutti' && r.mail.rimanenti != null && r.conEmail > r.mail.rimanenti;
      box.className = 'appbox ' + (r.conEmail && !troppe ? 'si' : 'no');
      box.innerHTML = `${r.conEmail} destinatari con email${r.senzaEmail ? ` <span class="small">(${r.senzaEmail} senza email, non riceveranno nulla)</span>` : ''}` +
        (p.modo === 'tutti' ? `<br><span class="small">${r.conEmail} mail, una per persona${r.mail.rimanenti != null ? ` · oggi Google ne permette ancora ${r.mail.rimanenti}` : ''}${troppe ? ' — <b>non bastano</b>: usa "Manda a una mail"' : ''}</span>` : '<br><span class="small">1 mail all\'indirizzo scelto</span>');
    } catch (e) { box.className = 'appbox no'; box.textContent = e.message; }
  }, 300);
}
async function mailInvia(btn) {
  const p = mailParam();
  if (!p.oggetto || !p.testo) return toast("Scrivi l'oggetto e il testo", true);
  if (p.chi === 'selezionati' && !p.ops.length) return toast('Spunta almeno un partecipante nella tabella', true);
  if (!confirm(p.modo === 'tutti' ? 'Il portale scriverà direttamente a ogni destinatario. Procedere?' : 'Inviare testo e indirizzi a ' + p.a + '?')) return;
  btn.disabled = true; btn.textContent = 'Invio…';
  try {
    const r = await api('corsoMail', p);
    mailBar(r.mail);
    toast(p.modo === 'tutti' ? 'Inviate ' + r.inviate + ' mail' : 'Inviata a ' + p.a + ' con ' + r.destinatari + ' indirizzi');
    $('#cmail').elements.testo.value = '';
  } catch (e) { toast(e.message, true); }
  btn.disabled = false; btn.textContent = '✉ Invia';
}

/* ===================== IMPORT DA EXCEL ===================== */
const IMP_CAMPI = [
  ['cognome', 'Cognome', ['cognome', 'surname']],
  ['nome', 'Nome', ['nome', 'name', 'first name']],
  ['nominativo', 'Cognome e nome (in una colonna)', ['cognome e nome', 'cognome nome', 'nominativo', 'nome e cognome', 'partecipante', 'discente']],
  ['email', 'Email', ['email', 'e mail', 'mail', 'indirizzo email', 'posta elettronica']],
  ['telefono', 'Telefono', ['telefono', 'cellulare', 'cell', 'tel', 'recapito telefonico', 'numero di telefono']],
  ['codiceFiscale', 'Codice fiscale', ['codice fiscale', 'cf', 'c f', 'cod fiscale', 'cod fisc']],
  ['dataNascita', 'Data di nascita', ['data di nascita', 'data nascita', 'nato il', 'nata il', 'nascita']],
  ['luogoNascita', 'Luogo di nascita', ['luogo di nascita', 'luogo nascita', 'comune di nascita', 'nato a', 'nata a']],
  ['indirizzo', 'Indirizzo', ['indirizzo', 'via', 'indirizzo di residenza', 'residenza indirizzo']],
  ['comune', 'Comune di residenza', ['comune', 'comune di residenza', 'citta', 'citta di residenza', 'residenza', 'localita']],
  ['provincia', 'Provincia di residenza', ['provincia', 'prov', 'pr', 'provincia di residenza', 'sigla provincia']],
  ['tessera', 'N. tessera CSI', ['tessera', 'n tessera', 'numero tessera', 'tessera csi']],
  ['societa', 'Società / associazione', ['societa', 'associazione', 'societa sportiva', 'societa di appartenenza']]
];
const normH = v => String(v == null ? '' : v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function caricaXlsx() {
  if (window.XLSX) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = XLSX_URL; s.integrity = XLSX_SRI; s.crossOrigin = 'anonymous'; s.onload = res; s.onerror = () => rej(new Error('Impossibile caricare il lettore Excel: controlla la connessione.')); document.head.appendChild(s); });
}
function importaApri() {
  const b = $('#importBox'); if (!b) return;
  if (b.innerHTML) { b.innerHTML = ''; return; }
  b.innerHTML = `<div class="importbox"><div class="muted small">Carica l'Excel dell'Area Formazione (.xlsx, .xls o .csv). Prima di importare vedi l'anteprima e puoi correggere le colonne.</div>
    <input type="file" accept=".xlsx,.xls,.csv" onchange="importaFile(this)"><div id="impPrev"></div></div>`;
}
async function importaFile(inp) {
  const file = inp.files[0], prev = $('#impPrev'); if (!file) return;
  prev.innerHTML = '<div class="loading small">Lettura del file…</div>';
  try {
    await caricaXlsx();
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }).filter(r => r.some(c => String(c).trim() !== ''));
    if (!rows.length) throw new Error('Il file è vuoto.');
    // riga di intestazione: la prima (tra le prime 10) in cui si riconoscono almeno 2 colonne
    let hi = 0, best = -1;
    rows.slice(0, 10).forEach((r, i) => { const n = Object.keys(importaMappa(r)).length; if (n > best) { best = n; hi = i; } });
    CORSO.imp = { head: rows[hi].map(String), dati: rows.slice(hi + 1), map: importaMappa(rows[hi]) };
    importaAnteprima();
  } catch (e) { prev.innerHTML = `<div class="note err">${esc(e.message)}</div>`; }
}
/** Abbina le intestazioni del file ai campi: prima corrispondenze esatte, poi "inizia con". */
function importaMappa(head) {
  const H = head.map(normH), map = {}, usate = {};
  [true, false].forEach(esatta => IMP_CAMPI.forEach(([k, , sin]) => {
    if (map[k] != null) return;
    const j = H.findIndex((h, i) => h && !usate[i] && sin.some(s => esatta ? h === s : (h.indexOf(s + ' ') === 0 && !(k === 'nome' && /^nome e cognome/.test(h)))));
    if (j >= 0) { map[k] = j; usate[j] = 1; }
  }));
  if (map.nominativo != null && map.cognome != null && map.nome != null) delete map.nominativo;
  return map;
}
function importaCella(v) {
  if (v instanceof Date) return v.getFullYear() + '-' + ('0' + (v.getMonth() + 1)).slice(-2) + '-' + ('0' + v.getDate()).slice(-2);
  return String(v == null ? '' : v).trim();
}
function importaRighe() {
  const I = CORSO.imp, m = I.map;
  return I.dati.map(r => {
    const o = {};
    IMP_CAMPI.forEach(([k]) => { if (m[k] != null) o[k] = importaCella(r[m[k]]); });
    if (o.nominativo && !(o.cognome && o.nome)) { const t = o.nominativo.split(/\s+/); o.cognome = o.cognome || t[0] || ''; o.nome = o.nome || t.slice(1).join(' '); }
    delete o.nominativo;
    return o;
  }).filter(o => o.cognome || o.nome);
}
function importaAnteprima() {
  const I = CORSO.imp, R = importaRighe(), r = corsoRec();
  const sel = k => `<select onchange="CORSO.imp.map['${k}']=this.value===''?null:Number(this.value);importaAnteprima()"><option value="">— non presente —</option>${I.head.map((h, j) => `<option value="${j}" ${I.map[k] === j ? 'selected' : ''}>${esc(h || 'colonna ' + (j + 1))}</option>`).join('')}</select>`;
  const vis = IMP_CAMPI.filter(([k]) => I.map[k] != null && k !== 'nominativo').map(c => c[0]).concat(I.map.nominativo != null ? ['cognome', 'nome'] : []);
  const cols = [...new Set(vis)];
  $('#impPrev').innerHTML = `<details class="impmap" ${I.map.cognome == null && I.map.nominativo == null ? 'open' : ''}><summary>Colonne riconosciute (${Object.keys(I.map).filter(k => I.map[k] != null).length}) – clicca per correggere</summary>
      <div class="form">${IMP_CAMPI.map(([k, label]) => `<div class="field"><label>${esc(label)}</label>${sel(k)}</div>`).join('')}</div>
      ${I.map.nominativo != null ? '<div class="muted small">Con "Cognome e nome" in una colonna, la prima parola diventa il cognome: controlla i cognomi doppi dopo l\'import.</div>' : ''}</details>
    <div class="muted small">${R.length} persone trovate${I.map.provincia == null ? ' · <b>manca la provincia</b>: il territorio sarà il comune (se capoluogo) o quello del corso, segnato "da verificare"' : ''}. Anteprima delle prime 5:</div>
    <div class="tbl-wrap"><table class="tbl small"><thead><tr>${cols.map(k => `<th>${esc(IMP_CAMPI.find(c => c[0] === k)[1])}</th>`).join('')}</tr></thead><tbody>
      ${R.slice(0, 5).map(o => `<tr>${cols.map(k => `<td>${esc(o[k] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${{ L1: 1, L2: 1 }[r.livello] ? `<label class="chk"><input type="checkbox" id="impSup"> Hanno già superato il corso (passano subito a ${esc(r.livello)})</label>` : ''}
    <div class="actions"><span class="sp"></span><button class="btn" onclick="$('#importBox').innerHTML=''">Annulla</button>
      <button class="btn primary" ${R.length ? '' : 'disabled'} onclick="importaConferma(this)">Importa ${R.length} persone</button></div>`;
}
async function importaConferma(btn) {
  const R = importaRighe(); if (!R.length) return;
  const sup = !!($('#impSup') && $('#impSup').checked);
  btn.disabled = true; btn.textContent = 'Importazione…';
  try {
    const d = await api('corsoImporta', { id: CORSO.id, righe: R, superato: sup });
    CORSO.det = Object.assign(d, { _id: CORSO.id }); S.data.operatori = null;
    const x = d.importazione;
    corsoDisegna(); daPagare();
    alert(`Importazione completata.\n\nNuovi nel Registro Operatori: ${x.nuovi}\nGià presenti, collegati al corso: ${x.aggiornati}\nGià nel corso: ${x.giaNelCorso}` +
      (x.daVerificare ? `\nSenza provincia di residenza (da verificare): ${x.daVerificare}` : '') +
      (x.scartati.length ? `\nRighe scartate: ${x.scartati.map(s => s.riga + ' (' + s.motivo + ')').join(', ')}` : ''));
  } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = 'Importa ' + R.length + ' persone'; }
}

/* ===================== CHI DEVE PAGARE (in fondo alla scheda Corsi) ===================== */
async function daPagare() {
  const b = $('#dapagare'); if (!b) return;
  let L; try { L = await api('corsoDaPagare'); } catch (e) { b.innerHTML = ''; return; }
  if (!$('#dapagare')) return;
  b.innerHTML = `<h3>Chi deve ancora pagare (${L.length})</h3>` + (L.length ? `<div class="panel"><div class="tbl-wrap"><table class="tbl small"><thead><tr><th>Cognome e nome</th><th>Corso</th><th>Quota</th><th>Email</th>${isAdmin() ? '<th>Telefono</th>' : ''}<th></th></tr></thead><tbody>
    ${L.map(x => `<tr><td>${esc(x.cognome + ' ' + x.nome)}</td><td><a href="#" onclick="openForm('corsi','${esc(x.corso)}');return false">${esc(x.titolo)}</a> <span class="muted small">${esc(corsoBreve(x.corso))}</span></td>
      <td>${x.quota ? eur(x.quota) : ''}</td><td>${x.email ? `<a href="mailto:${esc(x.email)}">${esc(x.email)}</a>` : ''}</td>${isAdmin() ? `<td>${esc(x.telefono || '')}</td>` : ''}
      <td>${x.puoScrivere ? `<button class="btn small" onclick="segnaPagato('${esc(x.corso)}','${esc(x.op)}',this)">✓ Ha pagato</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div></div><div class="muted small">Per un sollecito a tutti: scheda Operatori → ✉ Comunicazione → "Solo chi deve ancora pagare un corso".</div>`
    : '<div class="muted small">Nessuno: tutti in regola.</div>');
}
async function segnaPagato(idCorso, idOp, btn) {
  btn.disabled = true;
  try { await api('corsoFlag', { id: idCorso, op: idOp, campo: 'nonPagato', valore: false }); toast('Segnato come pagato'); daPagare(); }
  catch (e) { toast(e.message, true); btn.disabled = false; }
}
