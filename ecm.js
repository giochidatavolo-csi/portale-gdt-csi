'use strict';
/* Portale Giochi da Tavolo – CSI
 * Sezione "ECM – Formazione": prospetto economico condiviso, domande aperte, note e documenti.
 * Modificano solo il responsabile scelto da un amministratore; le note le scrivono tutti.
 * Dati su Fogli Google tramite Ecm.gs. Si aggiorna da solo ogni 20 secondi.
 */
const ECM_RUOLO = 'formazione ecm';
const ECM_SCEN = ['Contenuto', 'Medio', 'Pieno'];
const ECM_SUB = [['panoramica', 'Panoramica'], ['parametri', 'Parametri'], ['rischio', 'Rischio e scenari'], ['domande', 'Domande aperte'], ['note', 'Note'], ['documenti', 'Documenti'], ['registro', 'Registro modifiche']];
const ECM_POLL = 20000;
S.ecm = { data: null, sub: 'panoramica', filtroNote: '', filtroDomande: '', timer: null, busy: false, sporco: false };

function ecmAccesso() { return !!S.me && (isAdmin() || ruoliDi(S.me.user).indexOf(ECM_RUOLO) >= 0); }
const ecmEdit = () => !!(S.ecm.data && S.ecm.data.puoModificare);
/** Utente con il solo ruolo Formazione ECM: vede solo questa sezione. */
function ecmSolo() { return !!S.me && !isAdmin() && ruoliDi(S.me.user).every(r => r === ECM_RUOLO); }

/* ===================== DATI E CALCOLI ===================== */
function ecmP(k) { const p = S.ecm.data.params[k]; return p ? p.v : (S.ecm.data.def.find(d => d.k === k) || {}).def; }
function ecmVal(k, s) { const v = ecmP(k); return Array.isArray(v) ? Number(v[s]) || 0 : Number(v) || 0; }
function ecmCalc(s, n) {
  const g = k => ecmVal(k, s);
  if (n == null) n = g('iscritti');
  const oreOnline = g('oreFad') + g('oreProgettazione') + g('oreProjectWork') + g('oreDebriefing');
  const giornate = Math.ceil(g('orePresenza') / (g('oreGiorno') || 8));
  const formatori = Math.max(g('formatoriMin'), Math.ceil(n / (g('capacita') || 1)));
  const c = {
    n: n, formatori: formatori, giornate: giornate, oreOnline: oreOnline, oreTot: oreOnline + g('orePresenza'),
    incassi: n * g('prezzo'),
    costoFormatori: formatori * g('compensoPresenza') + oreOnline * g('tariffa') * g('formatoriOnline'),
    trasferta: formatori * g('trasferta'),
    hinovia: g('hinovia'),
    cancelleria: n * g('cancelleria'),
    varie: g('varie'),
    sede: (n + formatori) * (giornate * g('pacchetto') + g('cena')) + g('allestimento'),
    promo: g('promo')
  };
  c.costi = c.costoFormatori + c.trasferta + c.hinovia + c.cancelleria + c.varie + c.sede + c.promo;
  c.utile = c.incassi - c.costi;
  c.margine = c.incassi ? c.utile / c.incassi : 0;
  c.quotaPareggio = n ? c.costi / n : 0;
  c.anticipo = g('anticipoPct') * c.hinovia;
  c.perditaAnticipo = c.anticipo * g('nonRestituito');
  c.perditaPromo = c.promo * g('promoSpesa');
  c.perditaSede = c.sede * g('caparra');
  c.altre = g('altreSpese');
  c.esposizione = c.perditaAnticipo + c.perditaPromo + c.perditaSede + c.altre;
  return c;
}
function ecmPareggio(s) {
  for (let n = 1; n <= 200; n++) if (ecmCalc(s, n).utile >= 0) return n;
  return null;
}
const ecmEur = v => (Number(v) || 0).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const ecmPct = v => Math.round((Number(v) || 0) * 100) + '%';
function ecmQuando(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  return m ? `${m[3]}/${m[2]} ${m[4]}:${m[5]}` : '';
}
function ecmGiorni(data) {
  if (!data) return null;
  const d = new Date(data + 'T23:59:59'); return Math.ceil((d - new Date()) / 86400000);
}

/* ===================== CARICAMENTO E SINCRONIZZAZIONE ===================== */
async function renderEcm(reload) {
  const m = $('#main');
  if (!S.ecm.data || reload) {
    if (!S.ecm.data) m.innerHTML = '<div class="loading">Caricamento della sezione ECM…</div>';
    try { S.ecm.data = await api('ecmLoad'); } catch (e) { m.innerHTML = `<div class="note err">${esc(e.message)}</div>`; return; }
  }
  if (S.tab !== 'ecm') return;
  ecmDraw();
  ecmAvviaSync();
}
function ecmAvviaSync() {
  clearInterval(S.ecm.timer);
  S.ecm.timer = setInterval(ecmSync, ECM_POLL);
}
/** Ricarica i dati; ridisegna solo se nessuno sta scrivendo in questo momento. */
async function ecmSync() {
  if (!S.me || S.tab !== 'ecm') { clearInterval(S.ecm.timer); return; }
  if (document.hidden || S.ecm.busy) return;
  try {
    const d = await api('ecmLoad');
    if (S.tab !== 'ecm') return;
    const prima = S.ecm.data;
    S.ecm.data = d;
    const cambiato = JSON.stringify([prima.params, prima.domande, prima.note, prima.doc]) !== JSON.stringify([d.params, d.domande, d.note, d.doc]);
    if (ecmStaScrivendo()) { if (cambiato) S.ecm.sporco = true; return; }
    if (cambiato || S.ecm.sporco) {
      S.ecm.sporco = false;
      const y = window.scrollY; ecmDraw(); window.scrollTo(0, y);
    } else ecmDrawStato();
  } catch (e) { /* riprova al prossimo giro */ }
}
function ecmStaScrivendo() {
  const a = document.activeElement, box = $('#ecm');
  if (!$('#modal').classList.contains('hidden')) return true;
  if (!box || !a || !box.contains(a) || !/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return false;
  return a.type !== 'button';
}
function ecmDrawStato() {
  const b = $('#ecmSync'); if (b) b.textContent = 'Aggiornato alle ' + ecmQuando(S.ecm.data.ora).split(' ')[1];
}

/* ===================== STRUTTURA ===================== */
function ecmDraw() {
  const D = S.ecm.data, sub = S.ecm.sub;
  const aperte = D.domande.filter(d => d.stato !== 'Risolta').length;
  const gg = ecmGiorni(ecmP('scadenzaHinovia'));
  const badge = { domande: aperte, note: D.note.length, documenti: D.doc.length };
  $('#main').innerHTML = `<div id="ecm">
    <div class="toolbar"><div><h2>${esc(ecmP('titolo'))}</h2>
      <div class="muted small">Provider ${esc(ecmP('provider'))} · ${displayVal({ type: 'select' }, ecmP('stato'))}${gg != null ? ` · risposta a Hinovia entro il ${esc(fmtDate(ecmP('scadenzaHinovia')))} <b class="${gg <= 7 ? 'ecm-rosso' : ''}">(${gg >= 0 ? (gg === 0 ? 'oggi' : 'tra ' + gg + ' giorni') : 'scaduta'})</b>` : ''}</div></div>
      <div class="sp"></div><span class="muted small" id="ecmSync"></span><button class="btn" title="Aggiorna" onclick="renderEcm(true)">↻</button></div>
    <div class="chips-tabs ecm-sub">${ECM_SUB.map(([k, t]) => `<button class="chip ${k === sub ? 'active' : ''}" onclick="ecmGo('${k}')">${esc(t)}${badge[k] ? ` <span class="ecm-badge">${badge[k]}</span>` : ''}</button>`).join('')}</div>
    ${ecmBanner()}
    <div id="ecmBody">${({ panoramica: ecmPanoramica, parametri: ecmParametri, rischio: ecmRischio, domande: ecmDomande, note: ecmNote, documenti: ecmDocumenti, registro: ecmRegistro }[sub])()}</div></div>`;
  ecmDrawStato();
}
function ecmGo(k) { S.ecm.sub = k; ecmDraw(); }
function ecmBanner() {
  const D = S.ecm.data, ed = D.editor;
  const scelta = D.admin ? `<select id="ecmEd" onchange="ecmSetEditor(this.value)"><option value="">— nessuno —</option>${(D.candidati || []).map(c => `<option value="${esc(c.email)}" ${ed && ed.email === c.email ? 'selected' : ''}>${esc(c.nome)} (${esc(c.email)})</option>`).join('')}</select>` : '';
  if (!ed) return `<div class="note warn ecm-ban"><span><b>Nessun responsabile delle modifiche.</b> ${D.admin ? 'Scegli chi può modificare parametri, domande e documenti:' : 'Finché un amministratore non lo sceglie, la sezione è in sola lettura (le note si possono scrivere).'}</span>${scelta}</div>`;
  const testo = D.puoModificare ? '<b>Sei il responsabile delle modifiche</b>: parametri, domande e documenti li modifichi solo tu. Gli altri li vedono e possono scrivere note.'
    : `<b>Sola lettura</b>: le modifiche le fa ${esc(ed.nome)}. Per proporre un cambiamento scrivi una <a href="#" onclick="ecmGo('note');return false">nota</a>.`;
  return `<div class="note ecm-ban"><span>${testo}</span>${D.admin ? `<span class="ecm-ed">Responsabile: ${scelta}</span>` : ''}</div>`;
}
async function ecmSetEditor(email) {
  const D = S.ecm.data, c = (D.candidati || []).find(x => x.email === email);
  if (!confirm(email ? 'Da ora solo ' + (c ? c.nome : email) + ' potrà modificare parametri, domande e documenti. Confermi?' : 'Togliere il responsabile? La sezione resterà in sola lettura per tutti.')) { ecmDraw(); return; }
  try { S.ecm.data = await api('ecmEditor', { email: email }); ecmDraw(); toast('Responsabile aggiornato'); }
  catch (e) { toast(e.message, true); ecmDraw(); }
}

/* ===================== PANORAMICA ===================== */
function ecmPanoramica() {
  const D = S.ecm.data, C = [0, 1, 2].map(s => ecmCalc(s)), P = [0, 1, 2].map(ecmPareggio);
  const aperte = D.domande.filter(d => d.stato !== 'Risolta').length;
  const righe = [
    ['Incassi', 'incassi'], ['Formatori (presenza + online/FAD)', 'costoFormatori'], ['Trasferta formatori', 'trasferta'], ['Provider Hinovia', 'hinovia'],
    ['Cancelleria e gadget', 'cancelleria'], ['Varie ed eventuali', 'varie'], ['Sede (corsisti + formatori)', 'sede'], ['Promozione', 'promo']
  ];
  const kpi = (t, v, sub, cls) => `<div class="ecm-kpi ${cls || ''}"><div class="t">${t}</div><div class="v">${v}</div><div class="s">${sub || ''}</div></div>`;
  return `<div class="ecm-kpis">
      ${kpi('Utile CSI – scenario medio', ecmEur(C[1].utile), ecmPct(C[1].margine) + ' degli incassi', C[1].utile < 0 ? 'neg' : 'pos')}
      ${kpi('Iscritti per andare in pari', P[1] || '> 200', 'scenario medio · contenuto ' + (P[0] || '–') + ', pieno ' + (P[2] || '–'))}
      ${kpi('Iscritti previsti', ecmVal('iscritti', 1), 'a ' + ecmEur(ecmVal('prezzo', 1)) + ' ciascuno')}
      ${kpi('Perdita se si annulla', ecmEur(C[1].esposizione), 'scenario medio · pieno ' + ecmEur(C[2].esposizione), 'warn')}
      ${kpi('Domande aperte', aperte, 'su ' + D.domande.length, aperte ? 'warn' : 'pos')}
    </div>
    <div class="panel"><div class="tbl-wrap"><table class="tbl ecm-num"><thead><tr><th>Conto economico (${C[1].n} iscritti, ${C[1].oreTot} ore, ${C[1].formatori} formatori in presenza)</th>${ECM_SCEN.map(s => `<th>${s}</th>`).join('')}</tr></thead><tbody>
      ${righe.map(([t, k], i) => `<tr${i === 0 ? ' class="ecm-tot"' : ''}><td>${t}</td>${C.map(c => `<td>${ecmEur(c[k])}</td>`).join('')}</tr>`).join('')}
      <tr class="ecm-tot"><td>Costi totali</td>${C.map(c => `<td>${ecmEur(c.costi)}</td>`).join('')}</tr>
      <tr class="ecm-tot"><td>Utile / perdita CSI</td>${C.map(c => `<td class="${c.utile < 0 ? 'ecm-rosso' : 'ecm-verde'}">${ecmEur(c.utile)}</td>`).join('')}</tr>
      <tr><td>Quota minima per andare in pari con ${C[1].n} iscritti</td>${C.map(c => `<td>${ecmEur(c.quotaPareggio)}</td>`).join('')}</tr>
    </tbody></table></div></div>
    <div class="muted small" style="margin:8px 2px 18px">Gli scenari cambiano solo sede e promozione (e le ipotesi di rischio). Tutto il resto è uguale: modificalo in <a href="#" onclick="ecmGo('parametri');return false">Parametri</a>.</div>
    <div class="ecm-2col">
      <div><h3>Ultime note</h3>${D.note.slice(0, 4).map(ecmNotaHtml).join('') || '<div class="muted">Nessuna nota.</div>'}<a href="#" onclick="ecmGo('note');return false">Tutte le note →</a></div>
      <div><h3>Ultime modifiche</h3>${ecmLogHtml(D.log.slice(0, 8))}<a href="#" onclick="ecmGo('registro');return false">Tutto il registro →</a></div>
    </div>`;
}

/* ===================== PARAMETRI ===================== */
function ecmParametri() {
  const D = S.ecm.data, gruppi = [...new Set(D.def.map(d => d.g))];
  return `${ecmEdit() ? '<div class="muted small" style="margin-bottom:10px">Ogni campo si salva appena lo cambi ed esci dal campo.</div>' : ''}
    ${gruppi.map(g => {
      const L = D.def.filter(d => d.g === g), scen = L.some(d => d.scen);
      return `<div class="panel ecm-gruppo"><div class="ecm-gtit">${esc(g)}</div>
        ${scen ? `<div class="ecm-prow head"><div></div>${ECM_SCEN.map(s => `<div>${s}</div>`).join('')}</div>` : ''}
        ${L.map(ecmParamHtml).join('')}</div>`;
    }).join('')}`;
}
function ecmParamHtml(d) {
  const p = S.ecm.data.params[d.k] || {}, v = p.v === undefined ? d.def : p.v;
  const inp = (val, i) => {
    const id = `ecm_${d.k}${i == null ? '' : '_' + i}`, on = ecmEdit() ? `onchange="ecmSalvaParam('${d.k}')"` : 'disabled';
    if (d.tipo === 'select') return `<select id="${id}" ${on}>${d.opt.map(o => `<option ${o === val ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    if (d.tipo === 'text') return `<input id="${id}" value="${esc(val)}" ${on}>`;
    if (d.tipo === 'date') return `<input id="${id}" type="date" value="${esc(val)}" ${on}>`;
    const shown = d.tipo === 'pct' ? Math.round(Number(val) * 1000) / 10 : val;
    return `<div class="ecm-unit"><input id="${id}" type="number" step="${d.tipo === 'int' ? 1 : 'any'}" min="0" ${d.tipo === 'pct' ? 'max="100"' : ''} value="${esc(shown)}" ${on}><span>${d.tipo === 'pct' ? '%' : d.tipo === 'eur' ? '€' : ''}</span></div>`;
  };
  const chi = p.by && p.by !== 'valore iniziale' ? `<div class="muted small">${esc(p.by)} · ${esc(ecmQuando(p.at))}</div>` : '';
  return d.scen
    ? `<div class="ecm-prow"><div><label for="ecm_${d.k}_0">${esc(d.label)}</label>${chi}</div>${[0, 1, 2].map(i => `<div>${inp(v[i], i)}</div>`).join('')}</div>`
    : `<div class="ecm-prow single"><div><label for="ecm_${d.k}">${esc(d.label)}</label>${chi}</div><div>${inp(v)}</div></div>`;
}
function ecmLeggi(d) {
  const one = id => {
    const el = $('#' + id); if (!el) return '';
    if (d.tipo === 'pct') return (Number(el.value) || 0) / 100;
    if (/^(int|num|eur)$/.test(d.tipo)) return Number(el.value) || 0;
    return el.value;
  };
  return d.scen ? [0, 1, 2].map(i => one(`ecm_${d.k}_${i}`)) : one(`ecm_${d.k}`);
}
async function ecmSalvaParam(k) {
  const d = S.ecm.data.def.find(x => x.k === k), prima = (S.ecm.data.params[k] || {}).v, valore = ecmLeggi(d);
  S.ecm.busy = true;
  try {
    const r = await api('ecmParam', { k: k, valore: valore, prima: prima === undefined ? d.def : prima });
    S.ecm.data.params[k] = { v: r.v, at: r.at, by: r.by };
    if (r.conflitto) {
      alert(`${r.by} ha modificato "${d.label}" mentre lo stavi cambiando.\nOra il valore è quello salvato da ${r.by}: se vuoi rimettere il tuo, cambialo di nuovo.`);
      ecmDraw();
    } else {
      toast('Salvato: ' + d.label);
      const box = $('#ecm_' + k + (d.scen ? '_0' : '')); const riga = box && box.closest('.ecm-prow');
      if (riga) { riga.outerHTML = ecmParamHtml(d); }
      if (['titolo', 'stato', 'scadenzaHinovia', 'provider'].indexOf(k) >= 0) ecmDraw();
    }
  } catch (e) { toast(e.message, true); }
  S.ecm.busy = false;
}

/* ===================== RISCHIO E SCENARI ===================== */
function ecmRischio() {
  const C = [0, 1, 2].map(s => ecmCalc(s));
  const righe = [['Anticipo a Hinovia alla firma', 'anticipo'], ['Anticipo non restituito', 'perditaAnticipo'], ['Promozione già spesa', 'perditaPromo'], ['Caparra sede', 'perditaSede'], ['Altre spese già sostenute', 'altre']];
  const N = []; for (let n = 8; n <= 22; n++) N.push(n);
  const att = ecmVal('iscritti', 1);
  return `<div class="panel"><div class="tbl-wrap"><table class="tbl ecm-num"><thead><tr><th>Se l'evento si annulla per pochi iscritti</th>${ECM_SCEN.map(s => `<th>${s}</th>`).join('')}</tr></thead><tbody>
      ${righe.map(([t, k], i) => `<tr${i === 0 ? ' class="muted"' : ''}><td>${t}</td>${C.map(c => `<td>${ecmEur(c[k])}</td>`).join('')}</tr>`).join('')}
      <tr class="ecm-tot"><td>Perdita massima per il CSI</td>${C.map(c => `<td class="ecm-rosso">${ecmEur(c.esposizione)}</td>`).join('')}</tr>
    </tbody></table></div></div>
    <h3 style="margin-top:22px">Utile o perdita al variare degli iscritti</h3>
    <div class="panel"><div class="tbl-wrap"><table class="tbl ecm-num small"><thead><tr><th>Iscritti</th><th>Formatori</th><th>Incassi</th>${ECM_SCEN.map(s => `<th>${s}</th>`).join('')}</tr></thead><tbody>
      ${N.map(n => { const c = [0, 1, 2].map(s => ecmCalc(s, n)); return `<tr class="${n === att ? 'ecm-att' : ''}"><td>${n}${n === att ? ' ◂' : ''}</td><td>${c[0].formatori}</td><td>${ecmEur(c[0].incassi)}</td>${c.map(x => `<td class="${x.utile < 0 ? 'ecm-neg' : 'ecm-pos'}">${ecmEur(x.utile)}</td>`).join('')}</tr>`; }).join('')}
    </tbody></table></div></div>
    <div class="muted small" style="margin-top:8px">La riga evidenziata è il numero di iscritti previsto. Oltre ${ecmVal('formatoriMin', 1) * ecmVal('capacita', 1)} iscritti serve un formatore in più in presenza.</div>`;
}

/* ===================== DOMANDE ===================== */
function ecmDomande() {
  const D = S.ecm.data, f = S.ecm.filtroDomande;
  const L = D.domande.filter(d => !f || (f === 'aperte' ? d.stato !== 'Risolta' : d.stato === f));
  const gruppi = [...new Set(L.map(d => d.gruppo))];
  return `<div class="toolbar"><div class="chips-tabs">${[['', 'Tutte'], ['aperte', 'Da chiudere'], ['Risolta', 'Risolte']].map(([k, t]) => `<button class="chip ${f === k ? 'active' : ''}" onclick="S.ecm.filtroDomande='${k}';ecmDraw()">${t}</button>`).join('')}</div><div class="sp"></div>
      ${ecmEdit() ? '<button class="btn primary" onclick="ecmDomandaForm()">+ Nuova domanda</button>' : ''}</div>
    ${gruppi.map(g => `<h3>${esc(g)}</h3>${L.filter(d => d.gruppo === g).map(ecmDomandaHtml).join('')}`).join('') || '<div class="note">Nessuna domanda.</div>'}`;
}
function ecmDomandaHtml(d) {
  const n = S.ecm.data.domande.indexOf(d) + 1, cls = { 'Risolta': 'g', 'In discussione': 'b' }[d.stato] || 'y';
  return `<div class="panel ecm-dom" onclick="ecmDomandaForm('${esc(d.id)}')">
    <div class="q"><span class="n">${n}</span><div>${esc(d.domanda)}</div><span class="pill ${cls}">${esc(d.stato)}</span></div>
    ${d.risposta ? `<div class="r">${esc(d.risposta)}</div>` : '<div class="r muted">Nessuna risposta ancora.</div>'}
    <div class="muted small">${d.referente ? 'Chi risponde: ' + esc(d.referente) + ' · ' : ''}${d.aggiornatoDa && d.aggiornatoDa !== 'iniziale' ? 'ultima modifica di ' + esc(d.aggiornatoDa) + ', ' + esc(ecmQuando(d.aggiornato)) : ''}</div></div>`;
}
function ecmDomandaForm(id) {
  const D = S.ecm.data, d = id ? D.domande.find(x => x.id === id) : { gruppo: '', domanda: '', risposta: '', stato: 'Aperta', referente: '' };
  if (!d) return toast('Domanda non trovata', true);
  const gruppi = [...new Set(D.domande.map(x => x.gruppo))], ro = ecmEdit() ? '' : 'disabled';
  openModal(`<div class="head"><h2>${id ? 'Domanda' : 'Nuova domanda'}</h2><button class="btn small" onclick="closeModal()">Chiudi</button></div>
    <form id="ecmDf" class="form" onsubmit="return false">
      <div class="field"><label>Argomento</label><input name="gruppo" list="ecmGr" ${ro} value="${esc(d.gruppo)}"><datalist id="ecmGr">${gruppi.map(g => `<option value="${esc(g)}">`).join('')}</datalist></div>
      <div class="field"><label>Stato</label><select name="stato" ${ro}>${D.stati.map(s => `<option ${s === d.stato ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
      <div class="field full"><label>Domanda <span class="req">*</span></label><textarea name="domanda" rows="3" ${ro}>${esc(d.domanda)}</textarea></div>
      <div class="field full"><label>Risposta / decisione</label><textarea name="risposta" rows="5" ${ro}>${esc(d.risposta)}</textarea></div>
      <div class="field full"><label>Chi risponde</label><input name="referente" ${ro} value="${esc(d.referente)}" placeholder="es. Amministrazione, Alessandra, Hinovia…"></div>
    </form>
    ${id && d.aggiornatoDa !== 'iniziale' ? `<div class="meta">Ultima modifica di ${esc(d.aggiornatoDa)}, ${esc(ecmQuando(d.aggiornato))}</div>` : ''}
    ${ro ? '<div class="note">Sola lettura: per proporre una risposta scrivi una nota nella sezione "Domande".</div><div class="actions"><span class="sp"></span><button class="btn" onclick="closeModal()">Chiudi</button></div>' : `<div class="actions">${id ? `<button class="btn danger" onclick="ecmDomandaDel('${esc(id)}')">Elimina</button>` : ''}<span class="sp"></span>
      <button class="btn" onclick="closeModal()">Annulla</button><button class="btn primary" onclick="ecmDomandaSalva('${id ? esc(id) : ''}',this)">Salva</button></div>`}`);
}
async function ecmDomandaSalva(id, btn) {
  const f = $('#ecmDf').elements, d = id ? S.ecm.data.domande.find(x => x.id === id) : null;
  const domanda = { id: id || '', gruppo: f.gruppo.value, stato: f.stato.value, domanda: f.domanda.value, risposta: f.risposta.value, referente: f.referente.value };
  if (!domanda.domanda.trim()) return toast('Scrivi la domanda', true);
  btn.disabled = true;
  try {
    S.ecm.data = await api('ecmDomanda', { domanda: domanda, aggiornato: d ? d.aggiornato : '' });
    closeModal(); ecmDraw(); toast('Domanda salvata');
  } catch (e) {
    btn.disabled = false;
    if (/CONFLITTO/.test(e.message)) {
      alert(e.message.replace('CONFLITTO: ', '') + '\nIl tuo testo è stato copiato negli appunti, se serve.');
      try { navigator.clipboard.writeText(domanda.risposta); } catch (x) { /* niente */ }
      closeModal(); renderEcm(true);
    } else toast(e.message, true);
  }
}
async function ecmDomandaDel(id) {
  if (!confirm('Eliminare questa domanda per tutti?')) return;
  try { S.ecm.data = await api('ecmDomandaDel', { id: id }); closeModal(); ecmDraw(); toast('Domanda eliminata'); }
  catch (e) { toast(e.message, true); }
}

/* ===================== NOTE ===================== */
function ecmNotaHtml(n) {
  const mia = n.autore === S.me.user.email || isAdmin();
  return `<div class="ecm-nota" id="nota_${esc(n.id)}"><div class="h"><b>${esc(n.nome || n.autore)}</b> <span class="pill b small">${esc(n.sezione)}</span> <span class="muted small">${esc(ecmQuando(n.creato))}${n.modificato ? ' · modificata ' + esc(ecmQuando(n.modificato)) : ''}</span>
    ${mia ? `<span class="sp"></span><button class="icon" title="Modifica" onclick="ecmNotaEdit('${esc(n.id)}')">✎</button><button class="icon" title="Elimina" onclick="ecmNotaDel('${esc(n.id)}')">✕</button>` : ''}</div>
    <div class="t">${esc(n.testo)}</div></div>`;
}
function ecmNote() {
  const D = S.ecm.data, f = S.ecm.filtroNote, L = D.note.filter(n => !f || n.sezione === f);
  return `<div class="panel ecm-composer"><form id="ecmNf" onsubmit="return false">
      <textarea name="testo" rows="3" placeholder="Scrivi una nota per il gruppo… (la vedono tutti quelli che lavorano al progetto)"></textarea>
      <div class="row"><select name="sezione">${D.sezioni.map(s => `<option ${s === (f || 'Generale') ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select><span class="sp"></span>
      <button class="btn primary" onclick="ecmNotaSalva(this)">Aggiungi nota</button></div></form></div>
    <div class="chips-tabs" style="margin:14px 0">${[''].concat(D.sezioni).map(s => `<button class="chip ${f === s ? 'active' : ''}" onclick="S.ecm.filtroNote='${esc(s)}';ecmDraw()">${s ? esc(s) : 'Tutte'} <span class="ecm-badge">${D.note.filter(n => !s || n.sezione === s).length}</span></button>`).join('')}</div>
    ${L.map(ecmNotaHtml).join('') || '<div class="muted">Nessuna nota in questa sezione.</div>'}`;
}
async function ecmNotaSalva(btn) {
  const f = $('#ecmNf').elements;
  if (!f.testo.value.trim()) return toast('La nota è vuota', true);
  btn.disabled = true;
  try { S.ecm.data = await api('ecmNota', { nota: { sezione: f.sezione.value, testo: f.testo.value } }); f.testo.value = ''; ecmDraw(); toast('Nota aggiunta'); }
  catch (e) { toast(e.message, true); btn.disabled = false; }
}
function ecmNotaEdit(id) {
  const n = S.ecm.data.note.find(x => x.id === id); if (!n) return;
  openModal(`<div class="head"><h2>Modifica nota</h2><button class="btn small" onclick="closeModal()">Chiudi</button></div>
    <form id="ecmNe" class="form" onsubmit="return false">
      <div class="field"><label>Sezione</label><select name="sezione">${S.ecm.data.sezioni.map(s => `<option ${s === n.sezione ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
      <div class="field full"><label>Testo</label><textarea name="testo" rows="6">${esc(n.testo)}</textarea></div></form>
    <div class="actions"><span class="sp"></span><button class="btn" onclick="closeModal()">Annulla</button><button class="btn primary" onclick="ecmNotaModifica('${esc(id)}',this)">Salva</button></div>`);
}
async function ecmNotaModifica(id, btn) {
  const f = $('#ecmNe').elements; btn.disabled = true;
  try { S.ecm.data = await api('ecmNota', { nota: { id: id, sezione: f.sezione.value, testo: f.testo.value } }); closeModal(); ecmDraw(); toast('Nota aggiornata'); }
  catch (e) { toast(e.message, true); btn.disabled = false; }
}
async function ecmNotaDel(id) {
  if (!confirm('Eliminare questa nota?')) return;
  try { S.ecm.data = await api('ecmNotaDel', { id: id }); ecmDraw(); toast('Nota eliminata'); }
  catch (e) { toast(e.message, true); }
}

/* ===================== DOCUMENTI E REGISTRO ===================== */
function ecmDocumenti() {
  const D = S.ecm.data;
  return `<div class="panel"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Documento</th><th>Aggiunto da</th><th></th></tr></thead><tbody>
      ${D.doc.map(d => `<tr><td><a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.titolo)}</a></td><td class="muted small">${esc(d.da)} · ${esc(ecmQuando(d.creato))}</td><td>${ecmEdit() ? `<button class="icon" title="Elimina" onclick="ecmDocDel('${esc(d.id)}')">✕</button>` : ''}</td></tr>`).join('') || '<tr><td class="empty" colspan="3">Nessun documento.</td></tr>'}
    </tbody></table></div></div>
    ${ecmEdit() ? `<form id="ecmDocF" class="panel ecm-composer" onsubmit="return false"><div class="row">
      <input name="titolo" placeholder="Titolo (es. Preventivo Hinovia)"><input name="url" type="url" placeholder="https://… (link Drive o altro)">
      <button class="btn primary" onclick="ecmDocSalva(this)">+ Aggiungi</button></div>
      <div class="muted small">Carica il file su Drive e incolla qui il link: chi apre il link deve avere i permessi sul file.</div></form>` : ''}`;
}
async function ecmDocSalva(btn) {
  const f = $('#ecmDocF').elements; btn.disabled = true;
  try { S.ecm.data = await api('ecmDoc', { doc: { titolo: f.titolo.value, url: f.url.value.trim() } }); ecmDraw(); toast('Documento aggiunto'); }
  catch (e) { toast(e.message, true); btn.disabled = false; }
}
async function ecmDocDel(id) {
  if (!confirm('Togliere questo link dall\'elenco? Il file su Drive non viene toccato.')) return;
  try { S.ecm.data = await api('ecmDocDel', { id: id }); ecmDraw(); }
  catch (e) { toast(e.message, true); }
}
function ecmLogHtml(L) {
  return L.length ? `<div class="ecm-log">${L.map(l => `<div><span class="muted small">${esc(ecmQuando(l.quando))}</span> <b>${esc(l.nome)}</b> ${esc(l.testo)}</div>`).join('')}</div>` : '<div class="muted">Nessuna modifica.</div>';
}
function ecmRegistro() {
  return `<div class="panel" style="padding:12px 16px">${ecmLogHtml(S.ecm.data.log)}</div><div class="muted small" style="margin-top:8px">Ultime 40 modifiche. Lo storico completo (ultime 500) è nel foglio ECM_Registro.</div>`;
}
