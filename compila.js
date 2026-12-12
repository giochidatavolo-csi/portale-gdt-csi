'use strict';
/* Pagina pubblica: la persona completa e firma la pratica (rimborso, ricevuta, fattura) dal link ricevuto via mail.
 * Nessun login: il link (compila.html?t=…) è personale, vale 30 giorni e si usa una volta sola (Pratiche.gs).
 */
const C = window.PORTALE_CONFIG;
const $ = s => document.querySelector(s);
const T = new URLSearchParams(location.search).get('t') || '';
history.replaceState(null, '', location.pathname);           // il link non resta nella barra degli indirizzi né nella cronologia
let P = null, firmaFatta = false;

function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function toast(m, err) { const t = $('#toast'); t.textContent = m; t.className = 'show' + (err ? ' err' : ''); clearTimeout(t._h); t._h = setTimeout(() => t.className = '', 5000); }
const eur = n => (Number(n) || 0).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
const fmt = d => { const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : (d || ''); };
async function api(action, payload) {
  let r;
  try { r = await fetch(C.API_URL, { method: 'POST', body: JSON.stringify(Object.assign({ action: action, t: T }, payload || {})) }); }
  catch (e) { throw new Error('Impossibile contattare il server. Controlla la connessione.'); }
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'Errore');
  return j.data;
}
function inLettere(n) {
  const u = ['', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci', 'undici', 'dodici', 'tredici', 'quattordici', 'quindici', 'sedici', 'diciassette', 'diciotto', 'diciannove'];
  const d = ['', '', 'venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta'];
  const s100 = x => { if (x < 20) return u[x]; let t = d[Math.floor(x / 10)]; const r = x % 10; if (r === 1 || r === 8) t = t.slice(0, -1); return t + (r === 3 ? 'tré' : u[r]); };
  const s1000 = x => { const c = Math.floor(x / 100), r = x % 100; let t = c ? (c === 1 ? 'cento' : u[c] + 'cento') : ''; if (c && Math.floor(r / 10) === 8) t = t.slice(0, -1); return t + s100(r); };
  n = Math.round((Number(n) || 0) * 100) / 100;
  const int = Math.floor(n), cent = Math.round((n - int) * 100);
  const m = Math.floor(int / 1e6), k = Math.floor(int % 1e6 / 1000), h = int % 1000;
  return ((m ? (m === 1 ? 'unmilione' : s1000(m) + 'milioni') : '') + (k ? (k === 1 ? 'mille' : s1000(k) + 'mila') : '') + s1000(h) || 'zero') + '/' + String(cent).padStart(2, '0');
}

/* ===================== AVVIO ===================== */
(async function () {
  if (!T) { $('#main').innerHTML = '<div class="note err">Link incompleto: apri il link esattamente come l\'hai ricevuto nella mail.</div>'; return; }
  try { P = await api('pubblicoPratica'); disegna(); }
  catch (e) { $('#main').innerHTML = `<div class="note err">${esc(e.message)}</div>`; }
})();

const campo = (name, label, val, opt) => {
  opt = opt || {};
  return `<div class="field${opt.full ? ' full' : ''}"><label>${esc(label)}${opt.req ? ' <span class="req">*</span>' : ''}</label>
    <input name="${name}" type="${opt.type || 'text'}" value="${esc(val || '')}" ${opt.ph ? `placeholder="${esc(opt.ph)}"` : ''} ${opt.num ? 'step="0.01" min="0" inputmode="decimal"' : ''} ${opt.ro ? 'readonly' : ''}></div>`;
};
/** Dato riservato già nel registro: si mostra mascherato, si cambia solo scrivendo il nuovo valore. */
const riservato = (name, label, masc, req, ph) => `<div class="field"><label>${esc(label)}${req ? ' <span class="req">*</span>' : ''}</label>
  ${masc ? `<div class="masked">${esc(masc)} <a href="#" onclick="this.parentNode.nextElementSibling.classList.remove('hidden');this.parentNode.classList.add('hidden');return false">cambia</a></div>` : ''}
  <input name="${name}" class="${masc ? 'hidden' : ''}" placeholder="${esc(masc ? 'nuovo valore (lascia vuoto per non cambiare)' : (ph || ''))}" autocomplete="off"></div>`;

function disegna() {
  const tipo = P.tipo, M = P.mascherati, rimb = tipo === 'Rimborso spese', ric = tipo === 'Ricevuta prestazione occasionale', doc = !rimb && !ric;
  const oggi = new Date().toLocaleDateString('it-IT');
  $('#main').innerHTML = `<div class="cbox">
    <h1>${esc(tipo)}</h1>
    <div class="muted">${esc(P.attivita || '')}${P.corso ? ` · ${esc(fmt(P.corso.dataInizio))}${P.corso.luogo ? ' · ' + esc(P.corso.luogo) : ''}` : ''}</div>
    ${P.prestazione && P.prestazione !== P.attivita ? `<p>${esc(P.prestazione)}</p>` : ''}
    ${P.notaPersona ? `<div class="note">${esc(P.notaPersona)}</div>` : ''}
    <div class="muted small">Puoi compilare entro il ${esc(fmt(String(P.scadenza).slice(0, 10)))}. Il link funziona una sola volta: controlla tutto prima di inviare.</div>
    <form id="f" class="form" onsubmit="return false" oninput="calcola()">
      <h3 class="full">I tuoi dati</h3>
      ${campo('r_nome', 'Nome e cognome', P.r_nome, { req: true })}
      ${campo('r_email', 'Email', P.r_email, { type: 'email' })}
      ${rimb || ric ? riservato('r_cf', 'Codice fiscale', M.r_cf, true, 'RSSMRA80A01H501U') : ''}
      ${ric ? campo('p_dataNascita', 'Data di nascita', P.p_dataNascita, { type: 'date', req: true }) + riservato('p_luogoNascita', 'Luogo di nascita', M.p_luogoNascita, true) : ''}
      ${rimb || ric ? riservato('r_indirizzo', 'Indirizzo di residenza', M.r_indirizzo, true, 'via, CAP, città, provincia') : ''}
      ${riservato('r_telefono', 'Telefono', M.r_telefono, false)}
      ${rimb ? campo('r_qualifica', 'Qualifica', P.r_qualifica) + campo('r_tessera', 'N° tessera CSI', P.r_tessera) : ''}
      ${rimb ? `<h3 class="full">Iniziativa</h3>
        <div class="field"><label>Incaricato e autorizzato dal Dirigente</label><select name="r_dirigente">${(P.dirigenti || []).concat(P.r_dirigente && (P.dirigenti || []).indexOf(P.r_dirigente) < 0 ? [P.r_dirigente] : []).map(d => `<option ${d === P.r_dirigente ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select></div>
        ${campo('r_dataIniziativa', 'Data', P.r_dataIniziativa, { type: 'date', req: true })}${campo('r_destinazione', 'Destinazione', P.r_destinazione, { req: true })}${campo('attivita', 'Iniziativa', P.attivita, { req: true })}
        <h3 class="full">Spese</h3>
        ${campo('r_autoDa', 'Viaggio in auto da', '')}${campo('r_autoA', 'a', '')}${campo('r_passeggeri', 'Insieme a (passeggeri)', '', { full: true })}
        ${campo('r_km', 'Km viaggio andata e ritorno', '', { type: 'number', num: true })}${campo('r_kmLoco', 'Km in loco', '', { type: 'number', num: true })}
        <div class="field full muted small">Rimborso auto: € ${String(P.tariffaKm).replace('.', ',')} al km → <b id="c_auto">€ 0,00</b></div>
        ${campo('r_pedAndata', 'Pedaggi andata (€)', '', { type: 'number', num: true })}${campo('r_pedRitorno', 'Pedaggi ritorno (€)', '', { type: 'number', num: true })}
        ${campo('r_trenoDa', 'Bus/treno A/R da', '')}${campo('r_trenoA', 'a', '')}${campo('r_treno', 'Bus/treno (€)', '', { type: 'number', num: true })}
        ${campo('r_aereoDa', 'Aereo A/R da', '')}${campo('r_aereoA', 'a', '')}${campo('r_aereo', 'Aereo (€) – da autorizzare prima', '', { type: 'number', num: true })}
        ${campo('r_alberghi', 'Alberghi, pasti e varie (€)', '', { type: 'number', num: true })}
        <div class="field full ctot">Totale da rimborsare: <b id="c_tot">€ 0,00</b> <span class="muted small" id="c_let"></span></div>
        <div class="field full"><label>Ricevute, scontrini, biglietti, Telepass – <b>un unico file PDF</b></label><input type="file" name="allegato" accept="application/pdf,.pdf"><div class="muted small">Max 8 MB. Obbligatorio se ci sono pedaggi, treni, aerei o alberghi.</div></div>` : ''}
      ${ric ? `<h3 class="full">Compenso</h3><div class="field full"><table class="tbl small"><tr><td>Compenso lordo</td><td class="num">${eur(P.importo)}</td></tr><tr><td>Ritenuta d'acconto ${esc(P.p_ritenuta || P.ritenutaDefault)}%</td><td class="num">− ${eur(P.importo * (P.p_ritenuta || P.ritenutaDefault) / 100)}</td></tr>
        <tr><th style="text-align:left">Netto che ricevi</th><th class="num">${eur(P.importo - P.importo * (P.p_ritenuta || P.ritenutaDefault) / 100)}</th></tr></table>
        <div class="muted small">Firmando dichiari che la prestazione è occasionale, senza vincolo di subordinazione (art. 2222 c.c.) e non soggetta a IVA.${P.importo > P.sogliaBollo ? ' Sopra € 77,47 sull\'originale va la marca da bollo da € 2.' : ''}</div></div>` : ''}
      ${doc ? `<h3 class="full">Documento</h3>${campo('numero', 'Numero', P.numero, { req: true })}${campo('data', 'Data', P.data, { type: 'date', req: true })}${campo('importo', 'Importo totale (€)', P.importo || P.importoPrevisto, { type: 'number', num: true, req: true })}
        <div class="field full"><label>File della fattura (PDF o XML) <span class="req">*</span></label><input type="file" name="allegato" accept=".pdf,.xml,.p7m,application/pdf"></div>` : ''}
      <h3 class="full">Pagamento</h3>
      ${campo('r_intestatario', 'Conto intestato a', P.r_intestatario || P.r_nome)}
      ${riservato('r_iban', 'IBAN', M.r_iban, rimb || ric, 'IT00 A000 0000 0000 0000 0000 000')}
      ${rimb || ric ? `<h3 class="full">Firma</h3>${campo('r_luogoData', 'Luogo e data', '', { req: true, ph: 'es. Modena, ' + oggi })}
        <div class="field full"><label>Firma qui con il dito (o con il mouse) <span class="req">*</span></label><canvas id="firma" class="firmapad"></canvas>
        <div><button type="button" class="btn small" onclick="pulisciFirma()">Cancella firma</button></div></div>` : ''}
    </form>
    <div class="note small">Se cambi dati come IBAN, indirizzo o telefono, li aggiorniamo anche nella nostra anagrafica.</div>
    <div class="actions"><span class="sp"></span><button class="btn primary big" onclick="invia(this)">Invia la pratica</button></div></div>`;
  if (rimb || ric) preparaFirma();
  calcola();
}

/* ===================== CALCOLI ===================== */
const N = n => { const el = $('#f') && $('#f').elements[n]; const x = Number(String(el ? el.value : '').replace(',', '.')); return isNaN(x) ? 0 : x; };
function calcola() {
  if (!P || P.tipo !== 'Rimborso spese') return;
  const auto = (N('r_km') + N('r_kmLoco')) * P.tariffaKm;
  const tot = Math.round((auto + N('r_pedAndata') + N('r_pedRitorno') + N('r_treno') + N('r_aereo') + N('r_alberghi')) * 100) / 100;
  $('#c_auto').textContent = eur(auto); $('#c_tot').textContent = eur(tot); $('#c_let').textContent = tot ? '(' + inLettere(tot) + ' euro)' : '';
  return tot;
}

/* ===================== FIRMA ===================== */
function preparaFirma() {
  const c = $('#firma'), r = window.devicePixelRatio || 1;
  c.width = c.offsetWidth * r; c.height = 180 * r; c.style.height = '180px';
  const g = c.getContext('2d'); g.scale(r, r); g.lineWidth = 2.2; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0b2a55';
  let giu = false, ultimo = null;
  const pos = e => { const b = c.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  c.addEventListener('pointerdown', e => { giu = true; ultimo = pos(e); c.setPointerCapture(e.pointerId); e.preventDefault(); });
  c.addEventListener('pointermove', e => { if (!giu) return; const p = pos(e); g.beginPath(); g.moveTo(ultimo.x, ultimo.y); g.lineTo(p.x, p.y); g.stroke(); ultimo = p; firmaFatta = true; e.preventDefault(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => c.addEventListener(ev, () => { giu = false; }));
}
function pulisciFirma() { const c = $('#firma'); c.getContext('2d').clearRect(0, 0, c.width, c.height); firmaFatta = false; }
/** Firma su sfondo bianco, ritagliata e ridotta: PNG in base64. */
function firmaPng() {
  const c = $('#firma'), o = document.createElement('canvas');
  o.width = Math.min(c.width, 900); o.height = Math.round(c.height * o.width / c.width);
  const g = o.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, o.width, o.height); g.drawImage(c, 0, 0, o.width, o.height);
  return o.toDataURL('image/png').split(',')[1];
}
function leggiFile(file) {
  return new Promise((res, rej) => {
    if (file.size > 8 * 1024 * 1024) return rej(new Error('Il file supera 8 MB: riducilo (es. scansione in bianco e nero) e riprova.'));
    const fr = new FileReader();
    fr.onload = () => res({ name: file.name, mime: file.type || 'application/pdf', data: String(fr.result).split(',')[1] });
    fr.onerror = () => rej(new Error('Impossibile leggere il file.'));
    fr.readAsDataURL(file);
  });
}

/* ===================== INVIO ===================== */
async function invia(btn) {
  const f = $('#f'), d = {};
  [...f.elements].forEach(el => { if (el.name && el.type !== 'file') d[el.name] = el.value.trim(); });
  if (P.tipo === 'Rimborso spese') d.r_totaleLettere = calcola() ? inLettere(calcola()) + ' euro' : '';
  if ($('#firma')) { if (!firmaFatta) return toast('Manca la firma', true); d.firma = firmaPng(); }
  const fi = f.elements.allegato;
  btn.disabled = true; btn.textContent = 'Invio in corso…';
  try {
    if (fi && fi.files[0]) d.allegato = await leggiFile(fi.files[0]);
    const r = await api('pubblicoInvia', { dati: d });
    $('#main').innerHTML = `<div class="cbox ok"><h1>✓ Inviata, grazie!</h1><p>${esc(r.tipo)}${r.importo ? ' – ' + eur(r.importo) : ''}${r.netto ? ' (netto ' + eur(r.netto) + ')' : ''}.</p>
      <p>La commissione la controllerà e la passerà all'amministrazione per il pagamento. Se hai accesso al portale, trovi lo stato in "I miei pagamenti".</p><p class="muted small">Puoi chiudere questa pagina.</p></div>`;
  } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = 'Invia la pratica'; }
}
