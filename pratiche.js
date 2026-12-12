'use strict';
/* Portale Giochi da Tavolo – CSI
 * Fatture e Rimborsi (pratiche per persona/ente con semaforo), I miei pagamenti, Bilancio. Dati tramite Pratiche.gs.
 */
const STATI_PR = ['Bozza', 'Da compilare', 'Da approvare', 'Approvata', 'Inviata ad amministrazione', 'Pagata', 'Rifiutata', 'Respinta'];
const ST_CLS = { 'Bozza': 'grigio', 'Da compilare': 'rosso', 'Respinta': 'rosso', 'Rifiutata': 'viola', 'Da approvare': 'blu', 'Approvata': 'blu', 'Inviata ad amministrazione': 'giallo', 'Pagata': 'verde' };
const ST_TXT = { 'Bozza': 'Bozza (non inviata)', 'Da compilare': 'Non ancora compilato', 'Respinta': 'Respinta', 'Rifiutata': 'Rifiutata', 'Da approvare': 'Da approvare', 'Approvata': 'Approvata', 'Inviata ad amministrazione': 'Inviato ad amministrazione', 'Pagata': 'Pagato' };
const RIFIUTABILI = () => soloAmm() ? ['Inviata ad amministrazione'] : ['Da approvare', 'Approvata', 'Inviata ad amministrazione'];
const LINKABILI = ['Bozza', 'Da compilare', 'Respinta', 'Rifiutata'];
const CESTINO = '__cestino';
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
      <select id="prs"><option value="">Tutti gli stati</option>${STATI_PR.map(s => `<option value="${esc(s)}" ${PR.filtroStato === s ? 'selected' : ''}>${esc(ST_TXT[s])}</option>`).join('')}${isAdmin() ? `<option value="${CESTINO}" ${PR.filtroStato === CESTINO ? 'selected' : ''}>🗑 Cestino (${S.data.fatture.filter(r => r.cestino).length})</option>` : ''}</select>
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
  const cest = PR.filtroStato === CESTINO;
  return (S.data.fatture || []).filter(r => (cest ? !!r.cestino : !r.cestino) && (!PR.filtroCorso || (PR.filtroCorso === '-' ? !r.corso : r.corso === PR.filtroCorso)) && (cest || !PR.filtroStato || r.stato === PR.filtroStato) &&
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
        <td>${r.cestino ? '<span class="sem grigio">Nel cestino</span>' : statoPill(r.stato)}${r.stato === 'Rifiutata' && !r.cestino ? `<div class="small no-t" title="Rifiutata da ${esc(r.rifiutataDa)}">✕ ${esc(r.motivoRifiuto)}${r.rifiutataDa && r.rifiutataDa !== S.me.user.email ? ' <span class="muted">(' + esc(r.rifiutataDa) + ')</span>' : ''}</div>` : ''}${r.modificheDati ? `<div class="small warn-t" title="Dati cambiati dalla persona e già aggiornati nel registro">⚠ ${esc(r.modificheDati)}</div>` : ''}</td>
        <td class="small muted">${praticaData(r)}</td>
        <td class="az">${praticaAzioni(r)}</td></tr>`).join('')}</tbody></table></div>`;
  }).join('') : PR.filtroStato === CESTINO ? '<div class="note">Il cestino è vuoto. Le pratiche eliminate restano qui 30 giorni, poi si cancellano da sole.</div>' : `<div class="note">Nessuna pratica${PR.q || PR.filtroCorso || PR.filtroStato ? ' con questi filtri' : ''}.${isAdmin() ? ' Creale con "+ Nuova pratica" o dalla scheda di un corso.' : ''}</div>`;
  praticheBarra();
}
function praticaData(r) {
  if (r.cestino) { const d = new Date(new Date(r.cestino).getTime() + 30 * 86400000); return 'si cancella il ' + esc(d.toLocaleDateString('it-IT')); }
  if (r.stato === 'Rifiutata') return 'rifiutata il ' + esc(fmtDate(String(r.rifiutataIl).slice(0, 10)));
  if (r.stato === 'Da compilare') return r.linkAttivo ? 'link valido fino al ' + esc(fmtDate(String(r.linkScadenza).slice(0, 10))) : '<span class="warn-t">link scaduto</span>';
  if (r.stato === 'Pagata') return 'pagata il ' + esc(fmtDate(r.dataPagamento));
  if (r.stato === 'Inviata ad amministrazione') return 'inviata il ' + esc(fmtDate(String(r.inviataAmm).slice(0, 10)));
  if (r.compilatoIl) return 'compilata il ' + esc(fmtDate(String(r.compilatoIl).slice(0, 10)));
  return '';
}
function praticaAzioni(r) {
  const id = esc(r.id), b = [];
  if (r.cestino) return isAdmin() ? `<button class="btn small" onclick="praticheCestino(['${id}'],false)">↺ Ripristina</button>` : '';
  const ente = !r.persona && !!r.ente, doc = parseFiles(r.documento).length > 0;
  if (['Fattura', 'Altra spesa'].indexOf(r.tipo) >= 0 && !doc && ['Bozza', 'Da compilare', 'Rifiutata'].indexOf(r.stato) >= 0 && ente) b.push(`<span class="warn-t small" title="Apri la pratica e carica la fattura arrivata per mail">manca la fattura</span>`);
  if (S.me.approvatore && (r.tipo === 'Altra spesa' || ente) && ['Bozza', 'Da compilare'].indexOf(r.stato) >= 0 && Number(r.importo) > 0 && doc) b.push(`<button class="btn small ok" onclick="praticaApprova('${id}','Approvata',this)">✓ Approva</button>`);
  if (S.me.approvatore && ['Da approvare', 'Rifiutata'].indexOf(r.stato) >= 0) b.push(`<button class="btn small ok" onclick="praticaApprova('${id}','Approvata',this)">✓ ${r.stato === 'Rifiutata' ? 'Riapprova' : 'Approva'}</button>`);
  if (RIFIUTABILI().indexOf(r.stato) >= 0) b.push(`<button class="btn small danger" onclick="praticheRifiuta(['${id}'],this)" title="Rifiuta con un commento: la pratica torna all'amministratore">✕ Rifiuta</button>`);
  if (isAdmin() && !ente && ['Bozza', 'Respinta'].indexOf(r.stato) >= 0 && !r.personaEmail && r.tipo !== 'Altra spesa') b.push(`<span class="warn-t small" title="Aggiungi l'email nel Registro persone per poter mandare il link">manca email</span>`);
  if (isAdmin() && !ente && LINKABILI.indexOf(r.stato) >= 0 && r.personaEmail) b.push(r.stato === 'Rifiutata' ? `<button class="btn small" onclick="praticaRimanda('${id}')" title="Nuovo link alla persona con le modifiche da fare">✉ Rimanda alla persona</button>` : `<button class="btn small" onclick="praticheInviaLink(['${id}'])">${r.stato === 'Bozza' ? '✉ Invia link' : '↻ Reinvia'}</button>`);
  if (['Da approvare', 'Approvata', 'Inviata ad amministrazione', 'Pagata', 'Rifiutata'].indexOf(r.stato) >= 0 && r.compilatoIl || ['Approvata', 'Inviata ad amministrazione', 'Pagata'].indexOf(r.stato) >= 0) b.push(`<button class="btn small" title="Scarica il modulo in PDF" onclick="praticaPdf('${id}',this)">PDF</button>`);
  if (isAdmin()) b.push(`<button class="icon" title="Elimina (va nel cestino per 30 giorni)" onclick="praticheCestino(['${id}'],true)">🗑</button>`);
  return b.join(' ');
}
/** Bottoni in fondo alla scheda di una pratica (approva / rifiuta / rimanda). */
function praticaBottoniModale(r) {
  if (r.cestino) return isAdmin() ? `<button class="btn" onclick="praticheCestino(['${esc(r.id)}'],false)">↺ Ripristina dal cestino</button>` : '';
  const id = esc(r.id), b = [];
  if (RIFIUTABILI().indexOf(r.stato) >= 0) b.push(`<button class="btn danger" onclick="praticheRifiuta(['${id}'],this)">✕ Rifiuta</button>`);
  const ente = !r.persona && !!r.ente;
  if (S.me.approvatore && ente && ['Bozza', 'Da compilare'].indexOf(r.stato) >= 0 && Number(r.importo) > 0 && parseFiles(r.documento).length) b.push(`<button class="btn ok" onclick="praticaApprova('${id}','Approvata',this)">✓ Approva</button>`);
  if (isAdmin() && !ente && r.stato === 'Rifiutata' && r.personaEmail) b.push(`<button class="btn" onclick="praticaRimanda('${id}')">✉ Rimanda alla persona</button>`);
  if (S.me.approvatore && ['Da approvare', 'Rifiutata'].indexOf(r.stato) >= 0) b.push(`<button class="btn ok" onclick="praticaApprova('${id}','Approvata',this)">✓ ${r.stato === 'Rifiutata' ? 'Riapprova' : 'Approva'}</button>`);
  return b.join('');
}
async function praticheRifiuta(ids, btn) {
  ids = ids || [...PR.sel].filter(id => { const r = S.data.fatture.find(x => x.id === id); return r && RIFIUTABILI().indexOf(r.stato) >= 0; });
  if (!ids.length) return;
  const nomi = ids.map(id => (S.data.fatture.find(x => x.id === id) || {}).personaNome).join(', ');
  const nota = prompt('Rifiuti ' + (ids.length === 1 ? 'la pratica di ' : ids.length + ' pratiche: ') + nomi + '.\nScrivi il motivo (obbligatorio). La pratica torna all\'amministratore' + (soloAmm() ? ', che riceve una mail.' : ': poi la correggi o la rimandi alla persona.'), '');
  if (nota === null) return;
  if (!nota.trim()) return toast('Scrivi il motivo del rifiuto', true);
  if (btn) btn.disabled = true;
  try { const r = await api('praticheRifiuta', { ids: ids, nota: nota.trim() }); PR.sel.clear(); closeModal(); praticheDopo(r, 'Rifiutate: ' + r.rifiutate); }
  catch (e) { toast(e.message, true); if (btn) btn.disabled = false; }
}
async function praticaRimanda(id) {
  const r = S.data.fatture.find(x => x.id === id); if (!r) return;
  const nota = prompt('Nuovo link a ' + r.personaNome + ' (' + r.personaEmail + ').\nCosa deve correggere? (arriva nella mail)', r.motivoRifiuto || '');
  if (nota === null) return;
  if (!nota.trim()) return toast('Scrivi cosa deve correggere', true);
  try { const x = await api('praticheInviaLink', { ids: [id], nota: nota.trim() }); closeModal(); praticheDopo(x, 'Link inviato a ' + r.personaEmail); }
  catch (e) { toast(e.message, true); }
}
async function praticheCestino(ids, dentro) {
  ids = ids || [...PR.sel];
  if (!ids.length) return;
  if (dentro && !confirm((ids.length === 1 ? 'Eliminare la pratica di ' + ((S.data.fatture.find(x => x.id === ids[0]) || {}).personaNome || '') : 'Eliminare ' + ids.length + ' pratiche') + '?\nVa nel cestino: la puoi ripristinare per 30 giorni, poi si cancella da sola.')) return;
  try { const r = await api(dentro ? 'praticheCestina' : 'praticheRipristina', { ids: ids }); PR.sel.clear(); closeModal(); praticheDopo(r, (dentro ? 'Nel cestino: ' : 'Ripristinate: ') + r.spostate); }
  catch (e) { toast(e.message, true); }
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
    ${PR.filtroStato === CESTINO ? `<button class="btn small" onclick="praticheCestino(null,false)">↺ Ripristina (${L.length})</button>` : ''}
    ${isAdmin() && n(['Bozza', 'Da compilare', 'Respinta']) ? `<button class="btn small" onclick="praticheInviaLink()">✉ Invia link (${n(['Bozza', 'Da compilare', 'Respinta'])})</button>` : ''}
    ${isAdmin() && n(['Approvata', 'Inviata ad amministrazione']) ? `<button class="btn small primary" onclick="praticheAmm(this)">➜ Invia ad amministrazione (${n(['Approvata', 'Inviata ad amministrazione'])})</button>` : ''}
    ${n(['Da approvare', 'Approvata', 'Inviata ad amministrazione', 'Pagata']) ? `<button class="btn small" onclick="praticheZip(this)">⬇ Scarica ZIP</button>` : ''}
    ${n(soloAmm() ? ['Inviata ad amministrazione'] : ['Approvata', 'Inviata ad amministrazione']) ? `<button class="btn small ok" onclick="prPagate(true,this)">✓ Segna pagato</button>` : ''}
    ${n(['Pagata']) ? `<button class="btn small" onclick="prPagate(false,this)">Annulla pagato</button>` : ''}
    ${n(RIFIUTABILI()) ? `<button class="btn small danger" onclick="praticheRifiuta(null,this)">✕ Rifiuta (${n(RIFIUTABILI())})</button>` : ''}
    ${isAdmin() && PR.filtroStato !== CESTINO ? `<button class="btn small" onclick="praticheCestino(null,true)">🗑 Elimina (${L.length})</button>` : ''}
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
  try { praticheDopo(await api('praticaApprova', { id: id, esito: esito, nota: nota }), esito !== 'Approvata' ? 'Respinta: nuovo link inviato' : r && ['Fattura', 'Altra spesa'].indexOf(r.tipo) >= 0 ? 'Approvata: l\'amministrazione la vede già nel portale' : 'Approvata'); closeModal(); }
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
      <div class="field full hidden" id="pnfEm"><label>Fattura di cortesia (PDF o immagine) <span class="muted small">quella che vi è arrivata per mail: resta nella pratica come storico</span></label><input type="file" name="documento" accept=".pdf,.xml,.p7m,.jpg,.jpeg,.png"></div>
      <div class="field hidden" id="pnfNum"><label>Numero fattura</label><input name="numero"></div>
      <div class="field hidden" id="pnfData"><label>Data fattura</label><input name="dataDoc" type="date"></div>
      <div class="field"><label>Tipo</label><select name="tipo">${['Ricevuta prestazione occasionale', 'Rimborso spese', 'Fattura', 'Altra spesa'].map(t => `<option>${t}</option>`).join('')}</select></div>
      <div class="field"><label>Corso</label><select name="corso"><option value="">— nessuno —</option>${corsi.map(c => `<option value="${esc(c.id)}" ${c.id === idCorso ? 'selected' : ''}>${esc(c.titolo)} · ${esc(corsoBreve(c.id))}</option>`).join('')}</select></div>
      <div class="field"><label>Importo previsto da budget (€)</label><input name="importoPrevisto" type="number" step="0.01" min="0"></div>
      <div class="field"><label>Importo effettivo (€) <span class="muted small">per le fatture di enti già arrivate</span></label><input name="importo" type="number" step="0.01" min="0"></div>
      <div class="field full"><label>Prestazione / spesa</label><input name="prestazione" placeholder="es. Docenza corso L1 – 2 giornate"></div>
      <div class="field full"><label>Nota per la persona (arriva nella mail)</label><textarea name="notaPersona" rows="2" placeholder="Per i rimborsi, se vuota: «Allega ricevute, scontrini, fatture, biglietti, Telepass ecc. in un unico file PDF.»"></textarea></div>
      <div class="field full" id="pnfInvia"><label class="chk"><input type="checkbox" name="invia" checked> Invia subito il link alla persona via mail</label></div>
    </form>
    <div class="actions"><span class="sp"></span><button class="btn" onclick="closeModal()">Annulla</button><button class="btn primary" onclick="praticaCrea(this)">Crea pratica</button></div>`);
  PR.persone = P;
}
function pnfChi() {
  const e = $('#pnf').elements.chi.value === 'e';
  $('#pnfP').classList.toggle('hidden', e); ['#pnfE', '#pnfEm', '#pnfNum', '#pnfData'].forEach(id => $(id).classList.toggle('hidden', !e)); $('#pnfInvia').classList.toggle('hidden', e);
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
  const x = { persona: p ? p.id : '', ente: ente ? f.ente.value.trim() : '', tipo: f.tipo.value, corso: f.corso.value,
    importoPrevisto: f.importoPrevisto.value, importo: f.importo.value, prestazione: f.prestazione.value.trim(), notaPersona: f.notaPersona.value.trim(), invia: !ente && f.invia.checked };
  if (ente) { x.numero = f.numero.value.trim(); x.dataDoc = f.dataDoc.value; }
  btn.disabled = true;
  if (ente && f.documento.files[0]) { try { x.documento = await readFile(f.documento.files[0]); } catch (e) { btn.disabled = false; return toast(e.message, true); } }
  try {
    const r = await api('praticaNuova', { pratica: x });
    const msg = r.esito === 'ente' ? (x.documento ? 'Pratica creata con la fattura: approvala e l\'amministrazione la vede' : 'Pratica creata: carica la fattura di cortesia prima di approvarla')
      : r.esito === 'inviato' ? 'Pratica creata e link inviato a ' + r.email
      : r.esito === 'senzaEmail' ? 'Pratica creata, ma il link NON è partito: la persona non ha una email nel registro. Aggiungila e premi «Invia link».'
      : 'Pratica creata come bozza: il link parte quando premi «Invia link».';
    praticheDopo(r); closeModal(); toast(msg, r.esito === 'senzaEmail');
  }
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
  const L = (S.data.fatture || []).filter(r => r.corso === CORSO.id && !r.cestino);
  const prev = L.reduce((s, r) => s + (Number(r.importoPrevisto || r.importo) || 0), 0), rich = L.filter(r => ['Da approvare', 'Approvata', 'Inviata ad amministrazione', 'Pagata'].indexOf(r.stato) >= 0).reduce((s, r) => s + (Number(r.importo) || 0), 0);
  const bozze = L.filter(r => ['Bozza'].indexOf(r.stato) >= 0 && r.personaEmail).map(r => r.id);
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
        <td>${r.stato === 'Rifiutata' ? '<span class="sem blu">In verifica</span>' : statoPill(r.stato)}<div class="muted small">${r.stato === 'Pagata' ? 'il ' + esc(fmtDate(r.dataPagamento)) : r.stato === 'Da compilare' && r.linkScadenza ? 'entro il ' + esc(fmtDate(String(r.linkScadenza).slice(0, 10))) : ''}</div></td>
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
  const B = PR.bil, C = B.cassa || [];
  if (PR.anno === undefined || (PR.anno && !C.some(x => x.anno === PR.anno))) PR.anno = B.annoCorrente || '';
  const A = C.find(x => x.anno === PR.anno);
  const V = B.voci.filter(v => !PR.anno || (v.id ? v.anno === PR.anno : false)), T = k => V.reduce((s, v) => s + (Number(v[k]) || 0), 0);
  const EN = B.entrate.filter(e => !PR.anno || e.anno === PR.anno);
  const sal = v => `<b class="${v < 0 ? 'ecm-rosso' : 'ecm-verde'}">${eur(v)}</b>`;
  const lbl = B.meseInizio === 1 ? 'Anno' : 'Stagione';
  const costi = v => v.costiManuali !== undefined ? `${eur(v.costiManuali)}<div class="muted small">a mano</div>` : eur(v.speseRichieste);
  m.innerHTML = `<div class="toolbar"><div><h2>Bilancio</h2><div class="muted small">Cassa per ${B.meseInizio === 1 ? 'anno solare' : 'stagione (settembre–agosto)'}: ogni corso conta nell'annualità della sua data. Se nel corso scrivi a mano "Introito totale" o "Costi totali", valgono quelli.</div></div><div class="sp"></div>
      <button class="btn" onclick="renderBilancio(true)">↻</button></div>
    <div class="cassa-head"><label class="small muted">${lbl}</label>
      <select onchange="PR.anno=this.value;renderBilancio()">${C.slice().reverse().map(x => `<option value="${esc(x.anno)}" ${x.anno === PR.anno ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}<option value="" ${!PR.anno ? 'selected' : ''}>Tutte</option></select>
      <span class="sp"></span><label class="small muted">Annualità</label>
      <select onchange="cassaMese(this)"><option value="1" ${B.meseInizio === 1 ? 'selected' : ''}>Anno solare (gen–dic)</option><option value="9" ${B.meseInizio === 9 ? 'selected' : ''}>Stagione (set–ago)</option></select></div>
    ${A ? `<div class="ecm-kpis">
      <div class="ecm-kpi"><div class="t">Saldo iniziale ${esc(A.label)}</div><div class="v">${eur(A.saldoIniziale)}</div><div class="s">${A.saldoManuale ? 'scritto a mano' : 'dal saldo finale precedente'} · <a href="#" onclick="cassaSaldo('${esc(A.anno)}');return false">modifica</a></div></div>
      <div class="ecm-kpi pos"><div class="t">Entrate</div><div class="v">${eur(A.entrate)}</div><div class="s">${A.corsi === 1 ? '1 corso' : A.corsi + ' corsi'} + entrate extra</div></div>
      <div class="ecm-kpi warn"><div class="t">Uscite</div><div class="v">${eur(A.uscite)}</div><div class="s">pagate o scritte a mano${A.daPagare ? ' · da pagare ' + eur(A.daPagare) : ''}</div></div>
      <div class="ecm-kpi ${A.saldoFinale < 0 ? 'neg' : 'pos'}"><div class="t">Saldo finale</div><div class="v">${eur(A.saldoFinale)}</div><div class="s">${A.daPagare ? 'dopo i pagamenti in sospeso ' + eur(A.saldoDopoPagamenti) : 'nessun pagamento in sospeso'}</div></div></div>` : ''}
    <h3 style="margin-top:6px">Cassa per ${lbl.toLowerCase()}</h3>
    <div class="panel"><div class="tbl-wrap"><table class="tbl small ecm-num cassa-tab"><thead><tr><th>${lbl}</th><th>Saldo iniziale</th><th>Entrate</th><th>Uscite</th><th>Saldo finale</th><th>Da pagare</th></tr></thead><tbody>
      ${C.slice().reverse().map(x => `<tr class="${x.anno === PR.anno ? 'sel-anno' : ''}" style="cursor:pointer" onclick="PR.anno='${esc(x.anno)}';renderBilancio()"><td>${esc(x.label)}</td><td class="${x.saldoManuale ? 'man' : ''}">${eur(x.saldoIniziale)}</td><td>${eur(x.entrate)}</td><td>${eur(x.uscite)}</td><td>${sal(x.saldoFinale)}</td><td>${x.daPagare ? eur(x.daPagare) : '—'}</td></tr>`).join('')}
    </tbody></table></div></div>
    <h3 style="margin-top:22px">Corsi ${PR.anno && A ? esc(A.label) : '(tutti)'}</h3>
    <div class="panel"><div class="tbl-wrap"><table class="tbl small ecm-num"><thead><tr><th>Corso</th><th>Iscritti</th><th>Introiti</th><th>Entrate extra</th><th>Budget spese</th><th>Costi</th><th>Pagate</th><th>Saldo previsto</th><th>Saldo attuale</th></tr></thead><tbody>
      ${V.map(v => `<tr><td>${v.id ? `<a href="#" onclick="go('corsi');setTimeout(()=>openForm('corsi','${esc(v.id)}'),400);return false">${esc(v.titolo)}</a> <span class="muted small">${esc(corsoBreve(v.id))}</span>` : esc(v.titolo)}</td>
        <td>${v.id && !v.introitoManuale ? v.paganti + '/' + v.partecipanti : ''}</td><td>${eur(v.introitiIncassati)}${v.introitoManuale ? '<div class="muted small">a mano</div>' : v.introitiPrevisti !== v.introitiIncassati ? `<div class="muted small">su ${eur(v.introitiPrevisti)}</div>` : ''}</td>
        <td>${eur(v.entrateExtra)}</td><td>${eur(v.spesePreviste)}</td><td>${costi(v)}</td><td>${eur(v.spesePagate)}</td><td>${sal(v.saldoPrevisto)}</td><td>${sal(v.saldoAttuale)}</td></tr>`).join('') || '<tr><td colspan="9" class="empty">Nessun corso in questa annualità.</td></tr>'}
      ${V.length ? `<tr class="ecm-tot"><td>Totale</td><td></td><td>${eur(T('introitiIncassati'))}</td><td>${eur(T('entrateExtra'))}</td><td>${eur(T('spesePreviste'))}</td><td>${eur(V.reduce((s, v) => s + (v.costiManuali !== undefined ? v.costiManuali : v.speseRichieste), 0))}</td><td>${eur(T('spesePagate'))}</td><td>${sal(T('saldoPrevisto'))}</td><td>${sal(T('saldoAttuale'))}</td></tr>` : ''}
    </tbody></table></div></div>
    <div class="muted small" style="margin-top:6px">Per un corso già fatto apri la scheda del corso e scrivi "Introito totale" e "Costi totali": finiscono nella cassa del suo anno.</div>
    <h3 style="margin-top:22px">Entrate extra <span class="muted small">(contributi, sponsor, bandi…)</span></h3>
    <div class="panel"><div class="tbl-wrap"><table class="tbl small"><thead><tr><th>Data</th><th>Descrizione</th><th>Corso</th><th class="num">Importo</th><th></th></tr></thead><tbody>
      ${EN.map(e => `<tr><td>${esc(fmtDate(e.data))}</td><td>${esc(e.descrizione)}</td><td>${e.corso ? esc(corsoTitolo(e.corso)) : ''}</td><td class="num">${eur(e.importo)}</td><td><button class="icon" onclick="entrataDel('${esc(e.id)}')">✕</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">Nessuna entrata extra.</td></tr>'}
    </tbody></table></div>
    <form id="entf" class="ecm-composer" onsubmit="return false"><div class="row"><input name="descrizione" placeholder="Descrizione (es. Contributo comitato)"><input name="importo" type="number" step="0.01" placeholder="Importo €" style="max-width:130px;flex:none">
      <select name="corso" style="max-width:240px"><option value="">— nessun corso —</option>${(S.me.corsi || []).map(c => `<option value="${esc(c.id)}">${esc(c.titolo)}</option>`).join('')}</select><input name="data" type="date" style="max-width:160px;flex:none">
      <button class="btn primary" onclick="entrataAdd(this)">+ Aggiungi</button></div></form></div>
    <div class="muted small" style="margin-top:8px">Le spese extra (sala, hotel, materiale…) si inseriscono come pratica "Altra spesa" in Fatture e Rimborsi, collegata al corso.</div>`;
}
async function cassaSaldo(anno) {
  const x = (PR.bil.cassa || []).find(c => c.anno === anno);
  const v = prompt('Saldo iniziale di cassa per ' + (x ? x.label : anno) + ' (€).\nLascia vuoto per usare il saldo finale dell\'annualità precedente.', x && x.saldoManuale ? String(x.saldoIniziale) : '');
  if (v === null) return;
  try { PR.bil = await api('cassaImposta', { anno: anno, saldo: v.trim() }); renderBilancio(); toast('Saldo aggiornato'); } catch (e) { toast(e.message, true); }
}
async function cassaMese(sel) {
  if (!confirm('Cambiare l\'annualità della cassa? I saldi iniziali scritti a mano vanno reinseriti.')) { sel.value = String(PR.bil.meseInizio); return; }
  try { PR.bil = await api('cassaImposta', { meseInizio: Number(sel.value) }); PR.anno = undefined; renderBilancio(); } catch (e) { toast(e.message, true); }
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
