'use strict';
/* Portale Giochi da Tavolo – CSI
 * Fatture e Rimborsi (pratiche per persona/ente con semaforo), I miei pagamenti, Bilancio. Dati tramite Pratiche.gs.
 */
const STATI_PR = ['Bozza', 'Da compilare', 'Da approvare', 'Approvata', 'Inviata ad amministrazione', 'Pagata', 'Respinta'];
const ST_CLS = { 'Bozza': 'grigio', 'Da compilare': 'rosso', 'Respinta': 'rosso', 'Da approvare': 'blu', 'Approvata': 'blu', 'Inviata ad amministrazione': 'giallo', 'Pagata': 'verde' };
const ST_TXT = { 'Bozza': 'Bozza (non inviata)', 'Da compilare': 'Non ancora compilato', 'Respinta': 'Respinta', 'Da approvare': 'Da approvare', 'Approvata': 'Approvata', 'Inviata ad amministrazione': 'Inviato ad amministrazione', 'Pagata': 'Pagato' };
const PR = { filtroCorso: '', filtroStato: '', q: '', sel: new Set() };
const statoPill = s => `<span class="sem ${ST_CLS[s] || 'grigio'}">${esc(ST_TXT[s] || s || 'Bozza')}</span>`;
const soloAmm = () => !!S.me && !isAdmin() && !!S.me.amministrazione;
const importoPr = r => r.tipo === 'Ricevuta prestazione occasionale' && r.p_netto ? `${eur(r.importo)} <span class="muted small">netto ${eur(r.p_netto)}</span>` : (r.importo ? eur(r.importo) : '<span class="muted">—</span>');

/* ===================== FATTURE E RIMBORSI ===================== */
async function praticheCarica() { S.data.fatture = await api('praticheElenco'); return S.data.fatture; }
async function renderPratiche(reload) {
  const m = $('#main');
  if (!S.data.fatture || reload) {
    m.innerHTML = '<div class="loading">Caricamento…</div>';
    try { await praticheCarica(); if (isAdmin()) await precarica('operatori'); } catch (e) { m.innerHTML = `<div class="note err">${esc(e.message)}</div>`; return; }
  }
  if (S.tab !== 'fatture') return;
  const corsi = [...new Set(S.data.fatture.map(r => r.corso).filter(Boolean))];
  m.innerHTML = `<div class="toolbar"><div><h2>Fatture e Rimborsi</h2><div class="muted small">${soloAmm() ? 'Pratiche inviate all\'amministrazione: scaricale e segna quelle pagate.' : 'Una riga per persona o ente. Rosso: da compilare · Blu: da approvare/approvata · Giallo: inviata ad amministrazione · Verde: pagata.'}</div></div><div class="sp"></div>
      <input type="search" id="prq" placeholder="Cerca…" value="${esc(PR.q)}">
      <select id="prc"><option value="">Tutti i corsi</option>${corsi.map(id => `<option value="${esc(id)}" ${PR.filtroCorso === id ? 'selected' : ''}>${esc(corsoTitolo(id))}</option>`).join('')}<option value="-" ${PR.filtroCorso === '-' ? 'selected' : ''}>Senza corso</option></select>
      <select id="prs"><option value="">Tutti gli stati</option>${STATI_PR.map(s => `<option value="${esc(s)}" ${PR.filtroStato === s ? 'selected' : ''}>${esc(ST_TXT[s])}</option>`).join('')}</select>
      <button class="btn" title="Aggiorna" onclick="renderPratiche(true)">↻</button>
      ${isAdmin() ? `<button class="btn primary" onclick="praticaNuovaForm()">+ Nuova pratica</button>${S.me.archivio ? `<a class="btn" href="${esc(S.me.archivio)}" target="_blank" rel="noopener">Archivio su Drive</a>` : ''}` : ''}</div>
    <div id="prBar" class="selbar"></div><div id="prList"></div>`;
  $('#prq').addEventListener('input', e => { PR.q = e.target.value; praticheLista(); });
  $('#prc').addEventListener('change', e => { PR.filtroCorso = e.target.value; praticheLista(); });
  $('#prs').addEventListener('change', e => { PR.filtroStato = e.target.value; praticheLista(); });
  praticheLista();
}
function praticheFiltrate() {
  const q = PR.q.trim().toLowerCase();
  return (S.data.fatture || []).filter(r => (!PR.filtroCorso || (PR.filtroCorso === '-' ? !r.corso : r.corso === PR.filtroCorso)) && (!PR.filtroStato || r.stato === PR.filtroStato) &&
    (!q || [r.personaNome, r.tipo, r.attivita, r.corsoTitolo, r.prestazione, r.ente].join(' ').toLowerCase().indexOf(q) >= 0));
}
function praticheLista() {
  const L = praticheFiltrate(), gruppi = {};
  L.forEach(r => { const k = r.persona || ('ente:' + (r.ente || r.personaNome)); (gruppi[k] = gruppi[k] || []).push(r); });
  PR.sel.forEach(id => { if (!L.some(r => r.id === id)) PR.sel.delete(id); });
  $('#prList').innerHTML = Object.keys(gruppi).length ? Object.keys(gruppi).map(k => {
    const G = gruppi[k], p = G[0], tot = G.reduce((s, r) => s + (Number(r.importo) || 0), 0), prev = G.reduce((s, r) => s + (Number(r.importoPrevisto) || 0), 0);
    return `<div class="panel prgrp"><div class="prhead"><label class="chk"><input type="checkbox" onchange="praticheSelGruppo(this,'${esc(k)}')"></label>
        <b>${esc(p.personaNome)}</b>${p.personaEmail ? ` <span class="muted small">${esc(p.personaEmail)}</span>` : ''}${p.ente ? ' <span class="pill b small">ente</span>' : ''}
        <span class="sp"></span><span class="small">${prev ? 'previsto ' + eur(prev) + ' · ' : ''}richiesto <b>${eur(tot)}</b></span>
        ${G.map(r => `<span class="dot ${ST_CLS[r.stato] || 'grigio'}" title="${esc(r.tipo + ': ' + (ST_TXT[r.stato] || r.stato))}"></span>`).join('')}</div>
      <table class="tbl small prtab"><tbody>${G.map(r => `<tr data-g="${esc(k)}">
        <td class="c"><input type="checkbox" class="prsel" value="${esc(r.id)}" ${PR.sel.has(r.id) ? 'checked' : ''} onchange="praticheSel(this)"></td>
        <td><a href="#" onclick="praticaApri('${esc(r.id)}');return false">${esc(r.tipo)}</a>${r.prestazione ? `<div class="muted small">${esc(r.prestazione)}</div>` : ''}</td>
        <td>${r.corso ? esc(corsoBreve(r.corso)) : esc(r.attivita || '')}</td>
        <td class="num">${r.importoPrevisto ? `<span class="muted small">prev. ${eur(r.importoPrevisto)}</span><br>` : ''}${importoPr(r)}</td>
        <td>${statoPill(r.stato)}${r.modificheDati ? `<div class="small warn-t" title="Dati cambiati dalla persona e già aggiornati nel registro">⚠ ${esc(r.modificheDati)}</div>` : ''}</td>
        <td class="small muted">${praticaData(r)}</td>
        <td class="az">${praticaAzioni(r)}</td></tr>`).join('')}</tbody></table></div>`;
  }).join('') : `<div class="note">Nessuna pratica${PR.q || PR.filtroCorso || PR.filtroStato ? ' con questi filtri' : ''}.${isAdmin() ? ' Creale con "+ Nuova pratica" o dalla scheda di un corso.' : ''}</div>`;
  praticheBarra();
}
function praticaData(r) {
  if (r.stato === 'Da compilare') return r.linkAttivo ? 'link valido fino al ' + esc(fmtDate(String(r.linkScadenza).slice(0, 10))) : '<span class="warn-t">link scaduto</span>';
  if (r.stato === 'Pagata') return 'pagata il ' + esc(fmtDate(r.dataPagamento));
  if (r.stato === 'Inviata ad amministrazione') return 'inviata il ' + esc(fmtDate(String(r.inviataAmm).slice(0, 10)));
  if (r.compilatoIl) return 'compilata il ' + esc(fmtDate(String(r.compilatoIl).slice(0, 10)));
  return '';
}
function praticaAzioni(r) {
  const id = esc(r.id), b = [];
  if (S.me.approvatore && r.tipo === 'Altra spesa' && ['Bozza', 'Da compilare'].indexOf(r.stato) >= 0 && Number(r.importo) > 0) b.push(`<button class="btn small ok" onclick="praticaApprova('${id}','Approvata',this)">✓ Approva spesa</button>`);
  if (S.me.approvatore && r.stato === 'Da approvare') b.push(`<button class="btn small ok" onclick="praticaApprova('${id}','Approvata',this)">✓ Approva</button><button class="btn small danger" onclick="praticaApprova('${id}','Respinta',this)" title="Respingi: torna alla persona con un nuovo link">✕</button>`);
  if (isAdmin() && ['Bozza', 'Da compilare', 'Respinta'].indexOf(r.stato) >= 0 && r.personaEmail) b.push(`<button class="btn small" onclick="praticheInviaLink(['${id}'])">${r.stato === 'Bozza' ? '✉ Invia link' : '↻ Reinvia'}</button>`);
  if (['Da approvare', 'Approvata', 'Inviata ad amministrazione', 'Pagata'].indexOf(r.stato) >= 0) b.push(`<button class="btn small" title="Scarica il modulo in PDF" onclick="praticaPdf('${id}',this)">PDF</button>`);
  return b.join(' ');
}
function praticheSel(inp) { if (inp.checked) PR.sel.add(inp.value); else PR.sel.delete(inp.value); praticheBarra(); }
function praticheSelGruppo(inp, g) { document.querySelectorAll(`tr[data-g="${CSS.escape(g)}"] .prsel`).forEach(c => { c.checked = inp.checked; praticheSel(c); }); }
function praticheBarra() {
  const b = $('#prBar'); if (!b) return;
  const L = [...PR.sel].map(id => S.data.fatture.find(r => r.id === id)).filter(Boolean);
  if (!L.length) { b.innerHTML = ''; b.classList.remove('on'); return; }
  const n = s => L.filter(r => s.indexOf(r.stato) >= 0).length;
  const tot = L.reduce((s, r) => s + (Number(r.tipo === 'Ricevuta prestazione occasionale' && r.p_netto ? r.p_netto : r.importo) || 0), 0);
  b.classList.add('on');
  b.innerHTML = `<b>${L.length} selezionate</b> <span class="muted small">da pagare ${eur(tot)}</span><span class="sp"></span>
    ${isAdmin() && n(['Bozza', 'Da compilare', 'Respinta']) ? `<button class="btn small" onclick="praticheInviaLink()">✉ Invia link (${n(['Bozza', 'Da compilare', 'Respinta'])})</button>` : ''}
    ${isAdmin() && n(['Approvata', 'Inviata ad amministrazione']) ? `<button class="btn small primary" onclick="praticheAmm(this)">➜ Invia ad amministrazione (${n(['Approvata', 'Inviata ad amministrazione'])})</button>` : ''}
    ${n(['Da approvare', 'Approvata', 'Inviata ad amministrazione', 'Pagata']) ? `<button class="btn small" onclick="praticheZip(this)">⬇ Scarica ZIP</button>` : ''}
    ${n(soloAmm() ? ['Inviata ad amministrazione'] : ['Approvata', 'Inviata ad amministrazione']) ? `<button class="btn small ok" onclick="prPagate(true,this)">✓ Segna pagato</button>` : ''}
    ${n(['Pagata']) ? `<button class="btn small" onclick="prPagate(false,this)">Annulla pagato</button>` : ''}
    <button class="btn small" onclick="PR.sel.clear();praticheLista()">Deseleziona</button>`;
}
function praticheDopo(r, msg) {
  if (r && r.elenco) S.data.fatture = r.elenco; else if (Array.isArray(r)) S.data.fatture = r;
  if (r && r.mail) mailBar(r.mail);
  if (msg) toast(msg);
  if (S.tab === 'fatture' && $('#prList')) praticheLista();
  if (CORSO.id && $('#corsoPratiche')) corsoPraticheHtml();
}
async function praticaApri(id) {
  const r = S.data.fatture.find(x => x.id === id); if (!r) return;
  if (r.tipo === 'Rimborso spese') return openRimborso(id);
  openForm('fatture', id);
}
async function praticaApprova(id, esito, btn) {
  const r = S.data.fatture.find(x => x.id === id);
  let nota = '';
  if (esito === 'Respinta') { nota = prompt('Motivo (arriva a ' + (r ? r.personaNome : 'la persona') + ' con un nuovo link per correggere):', ''); if (nota === null) return; if (!nota.trim()) return toast('Scrivi il motivo', true); }
  else if (!confirm('Approvi ' + (r ? r.tipo.toLowerCase() + ' di ' + r.personaNome + ' (' + eur(r.importo) + ')' : 'la pratica') + '?')) return;
  if (btn) btn.disabled = true;
  try { praticheDopo(await api('praticaApprova', { id: id, esito: esito, nota: nota }), esito === 'Approvata' ? 'Approvata' : 'Respinta: nuovo link inviato'); closeModal(); }
  catch (e) { toast(e.message, true); if (btn) btn.disabled = false; }
}
async function praticheInviaLink(ids) {
  ids = ids || [...PR.sel].filter(id => { const r = S.data.fatture.find(x => x.id === id); return r && ['Bozza', 'Da compilare', 'Respinta'].indexOf(r.stato) >= 0; });
  if (!ids.length) return;
  const nomi = ids.map(id => (S.data.fatture.find(x => x.id === id) || {}).personaNome).join(', ');
  if (!confirm('Inviare il link di compilazione (valido 30 giorni) a: ' + nomi + '?\nLa nota scritta in ogni pratica arriva nella mail.')) return;
  try { const r = await api('praticheInviaLink', { ids: ids }); PR.sel.clear(); praticheDopo(r, 'Link inviati: ' + r.inviate + (r.saltate ? ' (saltate ' + r.saltate + ' senza email o già compilate)' : '')); }
  catch (e) { toast(e.message, true); }
}
async function praticheAmm(btn) {
  const ids = [...PR.sel].filter(id => { const r = S.data.fatture.find(x => x.id === id); return r && ['Approvata', 'Inviata ad amministrazione'].indexOf(r.stato) >= 0; });
  if (!confirm('Inviare ' + ids.length + ' pratiche all\'amministrazione? Se gli allegati superano 20 MB la mail parte senza allegati e li scaricano dal portale.')) return;
  btn.disabled = true; btn.textContent = 'Invio…';
  try { const r = await api('praticheAmministrazione', { ids: ids }); PR.sel.clear(); praticheDopo(r, 'Inviate ' + r.inviate + ' pratiche' + (r.allegati ? ' con gli allegati (' + (r.mb < 0.1 ? 'meno di 0,1' : String(r.mb).replace('.', ',')) + ' MB)' : ' senza allegati (troppo pesanti: ' + String(r.mb).replace('.', ',') + ' MB): li scaricano dal portale')); }
  catch (e) { toast(e.message, true); btn.disabled = false; }
}
async function praticheZip(btn) {
  const ids = [...PR.sel]; btn.disabled = true; const t = btn.textContent; btn.textContent = 'Preparo lo ZIP…';
  try { scaricaBase64(await api('praticheZip', { ids: ids })); } catch (e) { toast(e.message, true); }
  btn.disabled = false; btn.textContent = t;
}
async function praticaPdf(id, btn) {
  btn.disabled = true;
  try { scaricaBase64(await api('praticaPdf', { id: id })); } catch (e) { toast(e.message, true); }
  btn.disabled = false;
}
async function prPagate(valore, btn) {
  const ids = [...PR.sel];
  if (!confirm(valore ? 'Segnare come pagate le pratiche selezionate?' : 'Togliere "pagato" dalle pratiche selezionate?')) return;
  btn.disabled = true;
  try { const r = await api('pratichePagate', { ids: ids, valore: valore }); PR.sel.clear(); praticheDopo(r, (valore ? 'Segnate pagate: ' : 'Aggiornate: ') + r.aggiornate); }
  catch (e) { toast(e.message, true); btn.disabled = false; }
}

/* ===================== NUOVA PRATICA ===================== */
function tipoDaFiscale(tf) { return /Partita IVA|Associazione/.test(tf || '') ? 'Fattura' : /Volontario/.test(tf || '') ? 'Rimborso spese' : 'Ricevuta prestazione occasionale'; }
async function praticaNuovaForm(idCorso) {
  try { await precarica('operatori'); } catch (e) { return toast(e.message, true); }
  const P = (S.data.operatori || []).slice().sort((a, b) => (a.cognome + a.nome).localeCompare(b.cognome + b.nome));
  const corsi = (S.me.corsi || []);
  openModal(`<div class="head"><h2>Nuova pratica</h2><button class="btn small" onclick="closeModal()">Chiudi</button></div>
    <form id="pnf" class="form" onsubmit="return false">
      <div class="field full"><label>Per chi</label><div class="chks"><label class="chk"><input type="radio" name="chi" value="p" checked onchange="pnfChi()"> Persona del registro</label><label class="chk"><input type="radio" name="chi" value="e" onchange="pnfChi()"> Ente / fornitore (sala, hotel, materiale…)</label></div></div>
      <div class="field full" id="pnfP"><label>Persona</label><input name="persona" list="pnfList" placeholder="Scrivi cognome e nome…" oninput="pnfPersona()"><datalist id="pnfList">${P.map(p => `<option value="${esc((p.cognome + ' ' + p.nome).trim())}${p.email ? ' – ' + esc(p.email) : ''}">`).join('')}</datalist>
        <div class="muted small" id="pnfInfo">I dati della persona (anche IBAN e codice fiscale, se nel registro) vengono copiati nella pratica.</div></div>
      <div class="field hidden" id="pnfE"><label>Ente / fornitore</label><input name="ente"></div>
      <div class="field hidden" id="pnfEm"><label>Email (facoltativa, per mandare il link)</label><input name="email" type="email"></div>
      <div class="field"><label>Tipo</label><select name="tipo">${['Ricevuta prestazione occasionale', 'Rimborso spese', 'Fattura', 'Altra spesa'].map(t => `<option>${t}</option>`).join('')}</select></div>
      <div class="field"><label>Corso</label><select name="corso"><option value="">— nessuno —</option>${corsi.map(c => `<option value="${esc(c.id)}" ${c.id === idCorso ? 'selected' : ''}>${esc(c.titolo)} · ${esc(corsoBreve(c.id))}</option>`).join('')}</select></div>
      <div class="field"><label>Importo previsto da budget (€)</label><input name="importoPrevisto" type="number" step="0.01" min="0"></div>
      <div class="field"><label>Importo effettivo (€) <span class="muted small">solo per "Altra spesa" già nota</span></label><input name="importo" type="number" step="0.01" min="0"></div>
      <div class="field full"><label>Prestazione / spesa</label><input name="prestazione" placeholder="es. Docenza corso L1 – 2 giornate"></div>
      <div class="field full"><label>Nota per la persona (arriva nella mail)</label><textarea name="notaPersona" rows="2" placeholder="Per i rimborsi, se vuota: «Allega ricevute, scontrini, fatture, biglietti, Telepass ecc. in un unico file PDF.»"></textarea></div>
      <div class="field full"><label class="chk"><input type="checkbox" name="invia"> Invia subito il link alla persona</label></div>
    </form>
    <div class="actions"><span class="sp"></span><button class="btn" onclick="closeModal()">Annulla</button><button class="btn primary" onclick="praticaCrea(this)">Crea pratica</button></div>`);
  PR.persone = P;
}
function pnfChi() {
  const e = $('#pnf').elements.chi.value === 'e';
  $('#pnfP').classList.toggle('hidden', e); $('#pnfE').classList.toggle('hidden', !e); $('#pnfEm').classList.toggle('hidden', !e);
  if (e) $('#pnf').elements.tipo.value = 'Altra spesa';
}
function pnfTrova() {
  const v = $('#pnf').elements.persona.value.trim().toLowerCase();
  return (PR.persone || []).find(p => { const n = (p.cognome + ' ' + p.nome).trim().toLowerCase(); return v === n || v.indexOf(n + ' – ') === 0; });
}
function pnfPersona() {
  const p = pnfTrova(), info = $('#pnfInfo'); if (!info) return;
  if (!p) { info.textContent = 'Scegli dall\'elenco una persona del registro.'; return; }
  info.innerHTML = `${esc(p.cognome + ' ' + p.nome)}${p.email ? ' · ' + esc(p.email) : ' · <b>senza email</b>: il link non si può inviare'}${p.qualifica ? ' · ' + esc(p.qualifica) : ''}`;
  if (isAdmin()) api('record', { entity: 'operatori', id: p.id }).then(full => { if (full.tipoFiscale && $('#pnf')) { $('#pnf').elements.tipo.value = tipoDaFiscale(full.tipoFiscale); info.innerHTML += ' · ' + esc(full.tipoFiscale); } }).catch(() => {});
}
async function praticaCrea(btn) {
  const f = $('#pnf').elements, ente = f.chi.value === 'e', p = ente ? null : pnfTrova();
  if (!ente && !p) return toast('Scegli la persona dall\'elenco', true);
  if (ente && !f.ente.value.trim()) return toast('Scrivi l\'ente', true);
  const x = { persona: p ? p.id : '', ente: ente ? f.ente.value.trim() : '', email: ente ? f.email.value.trim() : '', tipo: f.tipo.value, corso: f.corso.value,
    importoPrevisto: f.importoPrevisto.value, importo: f.importo.value, prestazione: f.prestazione.value.trim(), notaPersona: f.notaPersona.value.trim(), invia: f.invia.checked };
  btn.disabled = true;
  try { praticheDopo(await api('praticaNuova', { pratica: x }), x.invia ? 'Pratica creata e link inviato' : 'Pratica creata (bozza)'); closeModal(); }
  catch (e) { toast(e.message, true); btn.disabled = false; }
}

/* ===================== PAGAMENTI DEL CORSO (scheda del corso, solo admin) ===================== */
async function corsoPraticheCarica() {
  const b = $('#corsoPratiche'); if (!b) return;
  try { if (!S.data.fatture) await praticheCarica(); } catch (e) { b.innerHTML = `<div class="note err">${esc(e.message)}</div>`; return; }
  corsoPraticheHtml();
}
function corsoPraticheHtml() {
  const b = $('#corsoPratiche'); if (!b) return;
  const L = (S.data.fatture || []).filter(r => r.corso === CORSO.id);
  const prev = L.reduce((s, r) => s + (Number(r.importoPrevisto || r.importo) || 0), 0), rich = L.filter(r => ['Da approvare', 'Approvata', 'Inviata ad amministrazione', 'Pagata'].indexOf(r.stato) >= 0).reduce((s, r) => s + (Number(r.importo) || 0), 0);
  const bozze = L.filter(r => ['Bozza', 'Respinta'].indexOf(r.stato) >= 0 && r.personaEmail).map(r => r.id);
  b.innerHTML = `<div class="sezione-tit"><h4>Pagamenti del corso (${L.length})</h4><span class="muted small">budget ${eur(prev)} · richiesto ${eur(rich)}</span><span class="sp"></span>
      <button class="btn small" onclick="corsoDaFormatori(this)">+ Pratiche per i formatori</button><button class="btn small" onclick="praticaNuovaForm('${esc(CORSO.id)}')">+ Aggiungi pratica</button>
      ${bozze.length ? `<button class="btn small primary" onclick="praticheInviaLink(${esc(JSON.stringify(bozze))})">✉ Invia link alle bozze (${bozze.length})</button>` : ''}</div>
    ${L.length ? `<div class="tbl-wrap"><table class="tbl small"><thead><tr><th>Persona / ente</th><th>Tipo</th><th class="num">Previsto</th><th class="num">Importo</th><th>Stato</th></tr></thead><tbody>
      ${L.map(r => `<tr class="click" onclick="praticaApri('${esc(r.id)}')"><td>${esc(r.personaNome)}</td><td>${esc(r.tipo)}</td><td class="num">${r.importoPrevisto ? eur(r.importoPrevisto) : ''}</td><td class="num">${importoPr(r)}</td><td>${statoPill(r.stato)}</td></tr>`).join('')}
      </tbody></table></div>` : '<div class="muted small">Nessuna pratica. "Pratiche per i formatori" crea una bozza per ogni formatore del corso (ricevuta, fattura o rimborso secondo il suo inquadramento); poi completi gli importi e invii i link.</div>'}`;
}
async function corsoDaFormatori(btn) {
  btn.disabled = true;
  try { const r = await api('praticheDaFormatori', { corso: CORSO.id }); praticheDopo(r.elenco, r.create ? 'Create ' + r.create + ' bozze: apri ognuna per l\'importo, poi invia i link' : 'Tutti i formatori hanno già una pratica'); }
  catch (e) { toast(e.message, true); }
  btn.disabled = false;
}

/* ===================== I MIEI PAGAMENTI ===================== */
async function renderMiei() {
  const m = $('#main');
  m.innerHTML = '<div class="loading">Caricamento…</div>';
  let L; try { L = await api('mieiPagamenti'); } catch (e) { m.innerHTML = `<div class="note err">${esc(e.message)}</div>`; return; }
  if (S.tab !== 'pagamenti') return;
  m.innerHTML = `<div class="toolbar"><div><h2>I miei pagamenti</h2><div class="muted small">Rimborsi, ricevute e fatture che la commissione ti ha chiesto, e a che punto sono.</div></div></div>
    ${L.length ? `<div class="panel"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Pratica</th><th>Iniziativa</th><th class="num">Importo</th><th>Stato</th><th></th></tr></thead><tbody>
      ${L.map(r => `<tr><td>${esc(r.tipo)}${r.prestazione ? `<div class="muted small">${esc(r.prestazione)}</div>` : ''}</td><td>${esc(r.corso || r.attivita || '')}</td>
        <td class="num">${r.importo ? eur(r.importo) : (r.importoPrevisto ? `<span class="muted">${eur(r.importoPrevisto)}</span>` : '—')}${r.netto ? `<div class="muted small">netto ${eur(r.netto)}</div>` : ''}</td>
        <td>${statoPill(r.stato)}<div class="muted small">${r.stato === 'Pagata' ? 'il ' + esc(fmtDate(r.dataPagamento)) : r.stato === 'Da compilare' && r.linkScadenza ? 'entro il ' + esc(fmtDate(String(r.linkScadenza).slice(0, 10))) : ''}</div></td>
        <td>${['Da compilare', 'Respinta'].indexOf(r.stato) >= 0 ? `<button class="btn small primary" onclick="mioCompila('${esc(r.id)}',this)">Compila ora</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div></div>` : '<div class="note">Non hai pratiche di pagamento.</div>'}`;
}
async function mioCompila(id, btn) {
  btn.disabled = true;
  try { const r = await api('mioLink', { id: id }); location.href = r.url; }
  catch (e) { toast(e.message, true); btn.disabled = false; }
}

/* ===================== BILANCIO ===================== */
async function renderBilancio(reload) {
  const m = $('#main');
  if (!PR.bil || reload) {
    m.innerHTML = '<div class="loading">Calcolo del bilancio…</div>';
    try { PR.bil = await api('bilancio'); } catch (e) { m.innerHTML = `<div class="note err">${esc(e.message)}</div>`; return; }
  }
  if (S.tab !== 'bilancio') return;
  const V = PR.bil.voci, T = k => V.reduce((s, v) => s + (Number(v[k]) || 0), 0);
  const sal = v => `<b class="${v < 0 ? 'ecm-rosso' : 'ecm-verde'}">${eur(v)}</b>`;
  m.innerHTML = `<div class="toolbar"><div><h2>Bilancio</h2><div class="muted small">Introiti = quota × partecipanti (incassati: senza chi ha "non ha pagato") + entrate extra. Spese = pratiche di pagamento (previste da budget, richieste, pagate).</div></div><div class="sp"></div>
      <button class="btn" onclick="renderBilancio(true)">↻</button></div>
    <div class="ecm-kpis">
      <div class="ecm-kpi"><div class="t">Introiti incassati</div><div class="v">${eur(T('introitiIncassati') + T('entrateExtra'))}</div><div class="s">previsti ${eur(T('introitiPrevisti') + T('entrateExtra'))}</div></div>
      <div class="ecm-kpi warn"><div class="t">Spese richieste</div><div class="v">${eur(T('speseRichieste'))}</div><div class="s">budget ${eur(T('spesePreviste'))} · pagate ${eur(T('spesePagate'))}</div></div>
      <div class="ecm-kpi"><div class="t">Da pagare (approvate)</div><div class="v">${eur(T('daPagare'))}</div><div class="s">netto da bonificare</div></div>
      <div class="ecm-kpi ${T('saldoAttuale') < 0 ? 'neg' : 'pos'}"><div class="t">Saldo attuale</div><div class="v">${eur(T('saldoAttuale'))}</div><div class="s">previsto ${eur(T('saldoPrevisto'))}</div></div></div>
    <div class="panel"><div class="tbl-wrap"><table class="tbl small ecm-num"><thead><tr><th>Corso</th><th>Iscritti</th><th>Introiti incassati</th><th>Entrate extra</th><th>Budget spese</th><th>Spese richieste</th><th>Pagate</th><th>Saldo previsto</th><th>Saldo attuale</th></tr></thead><tbody>
      ${V.map(v => `<tr><td>${v.id ? `<a href="#" onclick="go('corsi');setTimeout(()=>openForm('corsi','${esc(v.id)}'),400);return false">${esc(v.titolo)}</a> <span class="muted small">${esc(corsoBreve(v.id))}</span>` : esc(v.titolo)}</td>
        <td>${v.id ? v.paganti + '/' + v.partecipanti : ''}</td><td>${eur(v.introitiIncassati)}${v.introitiPrevisti !== v.introitiIncassati ? `<div class="muted small">su ${eur(v.introitiPrevisti)}</div>` : ''}</td>
        <td>${eur(v.entrateExtra)}</td><td>${eur(v.spesePreviste)}</td><td>${eur(v.speseRichieste)}</td><td>${eur(v.spesePagate)}</td><td>${sal(v.saldoPrevisto)}</td><td>${sal(v.saldoAttuale)}</td></tr>`).join('')}
      <tr class="ecm-tot"><td>Totale</td><td></td><td>${eur(T('introitiIncassati'))}</td><td>${eur(T('entrateExtra'))}</td><td>${eur(T('spesePreviste'))}</td><td>${eur(T('speseRichieste'))}</td><td>${eur(T('spesePagate'))}</td><td>${sal(T('saldoPrevisto'))}</td><td>${sal(T('saldoAttuale'))}</td></tr>
    </tbody></table></div></div>
    <h3 style="margin-top:22px">Entrate extra <span class="muted small">(contributi, sponsor, bandi…)</span></h3>
    <div class="panel"><div class="tbl-wrap"><table class="tbl small"><thead><tr><th>Data</th><th>Descrizione</th><th>Corso</th><th class="num">Importo</th><th></th></tr></thead><tbody>
      ${PR.bil.entrate.map(e => `<tr><td>${esc(fmtDate(e.data))}</td><td>${esc(e.descrizione)}</td><td>${e.corso ? esc(corsoTitolo(e.corso)) : ''}</td><td class="num">${eur(e.importo)}</td><td><button class="icon" onclick="entrataDel('${esc(e.id)}')">✕</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">Nessuna entrata extra.</td></tr>'}
    </tbody></table></div>
    <form id="entf" class="ecm-composer" onsubmit="return false"><div class="row"><input name="descrizione" placeholder="Descrizione (es. Contributo comitato)"><input name="importo" type="number" step="0.01" placeholder="Importo €" style="max-width:130px;flex:none">
      <select name="corso" style="max-width:240px"><option value="">— nessun corso —</option>${(S.me.corsi || []).map(c => `<option value="${esc(c.id)}">${esc(c.titolo)}</option>`).join('')}</select><input name="data" type="date" style="max-width:160px;flex:none">
      <button class="btn primary" onclick="entrataAdd(this)">+ Aggiungi</button></div></form></div>
    <div class="muted small" style="margin-top:8px">Le spese extra (sala, hotel, materiale…) si inseriscono come pratica "Altra spesa" in Fatture e Rimborsi, collegata al corso.</div>`;
}
async function entrataAdd(btn) {
  const f = $('#entf').elements; btn.disabled = true;
  try { PR.bil = await api('bilancioEntrata', { entrata: { descrizione: f.descrizione.value, importo: f.importo.value, corso: f.corso.value, data: f.data.value } }); renderBilancio(); toast('Entrata aggiunta'); }
  catch (e) { toast(e.message, true); btn.disabled = false; }
}
async function entrataDel(id) {
  if (!confirm('Eliminare questa entrata?')) return;
  try { PR.bil = await api('bilancioEntrataDel', { id: id }); renderBilancio(); } catch (e) { toast(e.message, true); }
}
