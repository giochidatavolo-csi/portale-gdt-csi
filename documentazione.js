/* =====================================================================
 * Portale GdT CSI – sezione DOCUMENTAZIONE
 * Sottosezione Bibliografia: i dati sono nella scheda "bibliografia" (foglio P_Bibliografia).
 * La leggono tutti; aggiungono titoli, correggono e scrivono note i formatori (e l'amministratore).
 * ===================================================================== */
const DOC_SEZIONI = [{ k: 'bibliografia', title: 'Bibliografia' }];
const DOC = { sez: 'bibliografia', q: '' };

async function renderDocumentazione(reload) {
  const m = $('#main'), E = S.me.entities.bibliografia;
  if (!E) { m.innerHTML = '<div class="note">Non hai accesso a questa sezione.</div>'; return; }
  if (!S.data.bibliografia || reload) {
    m.innerHTML = '<div class="loading">Caricamento della bibliografia…</div>';
    try { S.data.bibliografia = await api('list', { entity: 'bibliografia' }); } catch (e) { m.innerHTML = `<div class="note err">${esc(e.message)}</div>`; return; }
  }
  if (S.tab !== 'bibliografia') return;
  m.innerHTML = `<div class="toolbar"><div><h2>Documentazione</h2><div class="muted small">Materiali di riferimento per formatori e operatori.${E.puoiCreare ? ' Puoi aggiungere titoli e note: clicca su un titolo per modificarlo.' : ''}</div></div><div class="sp"></div>
      <input type="search" id="docq" placeholder="Cerca autore, titolo, nota…" value="${esc(DOC.q)}">
      <button class="btn" title="Aggiorna" onclick="renderDocumentazione(true)">↻</button>
      ${E.puoiCreare ? `<button class="btn primary" onclick="openForm('bibliografia')">+ Aggiungi titolo</button>` : ''}</div>
    <div class="chips-tabs" style="margin-bottom:14px">${DOC_SEZIONI.map(s => `<button class="chip ${s.k === DOC.sez ? 'active' : ''}" onclick="DOC.sez='${s.k}';renderDocumentazione()">${esc(s.title)}</button>`).join('')}</div>
    <div id="docbody"></div>`;
  $('#docq').addEventListener('input', e => { DOC.q = e.target.value; docLista(); });
  docLista();
}

/** Chiave per l'ordine alfabetico: AA.VV. prima, poi per autore (senza accenti), poi per anno. */
function docChiave(a) { return a.trim().toUpperCase() === 'AA.VV.' ? ' ' : a.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase(); }

function docLista() {
  const q = DOC.q.trim().toLowerCase();
  const righe = (S.data.bibliografia || []).filter(r => !q || [r.autore, r.anno, r.titolo, r.dettagli, r.note].join(' ').toLowerCase().indexOf(q) >= 0);
  const gruppi = {};
  righe.forEach(r => { const k = (r.autore || '').trim(); (gruppi[k] = gruppi[k] || []).push(r); });
  const autori = Object.keys(gruppi).sort((a, b) => docChiave(a).localeCompare(docChiave(b), 'it'));
  const n = righe.length;
  $('#docbody').innerHTML = `<div class="panel bib">
      <h3 class="bib-tit">Bibliografia <span class="muted small">${n} ${n === 1 ? 'titolo' : 'titoli'}${q ? ' trovati' : ''} · in ordine alfabetico per autore</span></h3>
      ${autori.length ? `<div class="bib-col">${autori.map(a => `<div class="bib-aut"><div class="bib-nome">${esc(a)}</div><ul>${gruppi[a]
        .sort((x, y) => String(x.anno).localeCompare(String(y.anno)) || String(x.titolo).localeCompare(String(y.titolo)))
        .map(docVoce).join('')}</ul></div>`).join('')}</div>`
        : `<div class="empty">${q ? 'Nessun titolo con questa ricerca.' : 'La bibliografia è vuota.'}</div>`}
    </div>`;
}
function docVoce(r) {
  const tit = `<i>${esc(r.titolo)}</i>`, link = /^https?:\/\//i.test(r.link || '') ? ` · <a href="${esc(r.link)}" target="_blank" rel="noopener">link</a>` : '';
  return `<li>${r.anno ? `<span class="bib-anno">${esc(r.anno)}</span> ` : ''}${r._canWrite ? `<a href="#" class="bib-edit" title="Modifica o aggiungi una nota" onclick="openForm('bibliografia','${esc(r.id)}');return false">${tit}</a>` : tit}${r.dettagli ? ', ' + esc(r.dettagli) : ''}${link}
    ${r.note ? `<div class="bib-nota">📝 ${esc(r.note)}</div>` : ''}</li>`;
}
