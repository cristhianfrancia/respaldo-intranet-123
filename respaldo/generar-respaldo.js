/**
 * Genera un RESPALDO SIN CONEXIÓN de la Intranet 123 en un solo archivo HTML.
 *
 * Para qué: si Google Sites (o internet) se cae, los asesores igual pueden consultar el contenido
 * abriendo este archivo. Es un .html suelto, no necesita internet ni instalar nada, y se comparte
 * por WhatsApp, correo o USB.
 *
 * Qué trae (en este orden): primero las PÁGINAS de la intranet (en el orden del sitio), cada una con
 * su texto y con sus BOTONES, ENLACES Y HERRAMIENTAS (Armadio, github, hojas, archivos, simuladores…):
 * el enlace para abrirlos si hay internet, y el texto que ELIS ya leyó de ellos para consultarlo
 * incluso sin conexión. Al final, el Excel de Reclamos y las respuestas validadas.
 * No trae imágenes (los enlaces de imagen de Google Sites son temporales y no sirven fuera de línea).
 *
 * De dónde sale (hoja "Índice Asistente 123"):
 *   - "Hoja 1"        → páginas de la intranet (texto)
 *   - "Recursos"      → catálogo de botones/enlaces/herramientas por página (+ su texto leído)
 *   - "Índice extra"  → Excel de Reclamos y respuestas validadas
 *
 * Uso (con los rangos exportados a JSON por la API de Sheets, {range, values:[[...]]}):
 *   node generar-respaldo.js <paginas Hoja1!A:C> <extra ÍndiceExtra!A:C> <recursos Recursos!B:E> <recursos Recursos!G:H> [salida.html]
 * (los dos de Recursos son opcionales: sin ellos no se agregan botones/enlaces).
 *
 * Para regenerarlo sin la PC: función `generarRespaldoIntranet()` en Apps Script (guarda el HTML en Drive).
 */
const fs = require('fs');

const [, , fPaginas, fExtra, fRecBE, fRecGH, fSalida = 'Intranet-123-Respaldo-sin-conexion.html'] = process.argv;
if (!fPaginas || !fExtra) { console.error('Uso: node generar-respaldo.js <paginas.json> <extra.json> [recursosBE.json] [recursosGH.json] [salida.html]'); process.exit(1); }

const ESPEJO = process.env.RESPALDO_ESPEJO === '1'; // generado dentro del espejo: enlaza cada página con su copia
/** Igual que slug() en construir-espejo.js */
function slug(url) {
  let p = String(url).split('#')[0].split('?')[0];
  p = p.replace(/^https?:\/\/sites\.google\.com/, '').replace(/^\/view\/cpc123\/?/, '');
  try { p = decodeURIComponent(p); } catch (e) {}
  p = p.replace(/\/+$/, '') || 'home';
  const s = p.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9/_-]+/g, '-').replace(/\//g, '__');
  // Windows no abre rutas de más de 260 caracteres: los nombres largos se acortan (última parte + huella corta)
  if (s.length <= 80) return s;
  return s.split('__').pop().slice(0, 60).replace(/-+$/, '') + '-' + require('crypto').createHash('md5').update(s).digest('hex').slice(0, 8);
}
const leer = f => JSON.parse(fs.readFileSync(f, 'utf8')).values.slice(1);
const conTexto = f => leer(f).filter(r => r[2]);

function pegar(t1, t2) {
  const max = Math.min(300, t1.length, t2.length);
  for (let n = max; n >= 30; n--) if (t1.slice(-n) === t2.slice(0, n)) return t1 + t2.slice(n);
  return t1 + '\n' + t2;
}
function reunir(filas, clave) {
  const orden = [], grupos = {};
  filas.forEach(r => { const k = clave(r); if (!grupos[k]) { grupos[k] = []; orden.push(k); } grupos[k].push(r); });
  return orden.map(k => { let t = String(grupos[k][0][2]); for (let i = 1; i < grupos[k].length; i++) t = pegar(t, String(grupos[k][i][2])); return { clave: k, filas: grupos[k], texto: t.trim() }; });
}

const bonito = s => { s = String(s).replace(/[-_]/g, ' ').trim(); return s.charAt(0).toUpperCase() + s.slice(1); };
const sinSitio = t => String(t).replace(/^\s*(intranet|atc)\s*123\s*[-–]\s*/i, '').trim();
const TIPO = { web: 'Enlace', boton: 'Botón', incrustado: 'Herramienta', hoja: 'Hoja de cálculo', doc: 'Documento', slides: 'Presentación', archivo: 'Archivo' };

// ---- Recursos por página (botones, enlaces, herramientas; sin imágenes) ----
const recPorPagina = {};
if (fRecBE && fRecGH) {
  const be = leer(fRecBE), gh = leer(fRecGH);
  be.forEach((r, i) => {
    const tipo = r[0], url = r[1], etq = r[2], pag = String(r[3] || '').split('#')[0];
    if (!tipo || tipo === 'imagen' || !/^https?:\/\//.test(url) || !/\/view\/cpc123\//.test(pag)) return;
    const estado = (gh[i] || [])[0], texto = (gh[i] || [])[1] || '';
    (recPorPagina[pag] = recPorPagina[pag] || []).push({
      tp: TIPO[tipo] || 'Enlace', e: sinSitio(etq) || url, l: url,
      c: (estado === 'listo' && texto && texto.length > 20) ? texto : ''
    });
  });
  // quita repetidos (misma etiqueta + enlace en la misma página)
  Object.keys(recPorPagina).forEach(p => {
    const visto = {}; recPorPagina[p] = recPorPagina[p].filter(x => { const k = x.e + '|' + x.l; return !visto[k] && (visto[k] = 1); });
  });
}

// ---- 1) Páginas de la intranet (en el orden del sitio) ----
const docs = [];
reunir(conTexto(fPaginas), r => r[0]).forEach(g => {
  const url = g.clave;
  let partes = [];
  try { partes = decodeURIComponent(url.split('/view/')[1] || '').split('/').slice(1).filter(Boolean); } catch (e) {}
  const seccion = partes.length <= 1 ? 'Inicio' : bonito(partes[0]);
  const titulo = sinSitio(g.filas[0][1]) || (partes.length ? bonito(partes[partes.length - 1]) : 'Inicio');
  const ruta = 'Intranet › ' + (partes.length ? partes.map(bonito).join(' › ') : 'Inicio');
  docs.push({ g: 'Intranet 123', s: seccion, t: titulo, r: ruta, x: g.texto, u: url, rec: recPorPagina[url] || [], p: ESPEJO ? slug(url) : '' });
});

// ---- 2) Respuestas validadas, luego el Excel de Reclamos (al final) ----
const extra = conTexto(fExtra);
reunir(extra.filter(r => /^Respuesta validada/i.test(r[1])), r => r[1]).forEach(g => {
  docs.push({ g: 'Respuestas validadas', s: 'Respuestas validadas por el equipo', t: (sinSitio(g.clave).replace(/^Respuesta validada\s*[-–:]?\s*/i, '') || 'Respuesta validada'), r: 'Respuesta validada', x: g.texto, u: '', rec: [] });
});
reunir(extra.filter(r => /^Excel Reclamos/i.test(r[1])), r => r[1]).forEach(g => {
  const m = String(g.clave).match(/^Excel Reclamos\s+(V[\d.]+)\s*[-–]\s*(.+?)\s*(\(|$)/i);
  const titulo = m ? m[2].trim() : sinSitio(g.clave);
  docs.push({ g: 'Excel de Reclamos', s: 'Reclamos (Excel ' + (m ? m[1] : 'V7.2') + ')', t: titulo, r: 'Excel de Reclamos › ' + titulo, x: g.texto, u: '', rec: [] });
});

// Orden: por grupo (intranet, validadas, reclamos) y, dentro, agrupado por sección en el orden en que aparece.
const gOrden = { 'Intranet 123': 0, 'Respuestas validadas': 1, 'Excel de Reclamos': 2 };
const secOrden = {}; docs.forEach((d, i) => { const k = d.g + '¦' + d.s; if (secOrden[k] === undefined) secOrden[k] = i; });
docs.forEach((d, i) => d._o = i);
docs.sort((a, b) => (gOrden[a.g] - gOrden[b.g]) || (secOrden[a.g + '¦' + a.s] - secOrden[b.g + '¦' + b.s]) || (a._o - b._o));

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fecha = new Date().toLocaleString('es-PE', { dateStyle: 'long', timeStyle: 'short' });
const nRec = docs.reduce((a, d) => a + d.rec.length, 0);
const datos = JSON.stringify(docs.map(d => ({ g: d.g, s: d.s, t: d.t, r: d.r, x: d.x, u: d.u, rec: d.rec, p: d.p || '' })));

const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Intranet 123 (ATC) · Respaldo sin conexión</title>
<style>
  :root{ --azul:#1d4ed8; --azul2:#1e3a8a; --amarillo:#facc15; --fondo:#f1f5f9; --panel:#fff; --borde:#e2e8f0; --texto:#0f172a; --suave:#64748b; }
  *{ box-sizing:border-box; }
  html,body{ margin:0; height:100%; }
  body{ font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif; color:var(--texto); background:var(--fondo); display:flex; flex-direction:column; height:100vh; }
  header{ background:linear-gradient(90deg,var(--azul2),var(--azul)); color:#fff; padding:10px 16px; }
  header h1{ font-size:16px; margin:0; display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
  header h1 .p{ background:var(--amarillo); color:#1e293b; font-size:11px; font-weight:800; border-radius:6px; padding:2px 7px; }
  header .sub{ font-size:12px; opacity:.85; margin-top:3px; }
  .barra{ padding:10px 16px; background:var(--panel); border-bottom:1px solid var(--borde); }
  #q{ width:100%; padding:11px 14px; font-size:15px; border:1px solid #cbd5e1; border-radius:10px; outline:none; }
  #q:focus{ border-color:var(--azul); box-shadow:0 0 0 3px rgba(29,78,216,.15); }
  #cuenta{ font-size:12px; color:var(--suave); margin-top:6px; }
  .cuerpo{ flex:1; display:flex; min-height:0; }
  nav{ width:340px; max-width:42%; overflow:auto; border-right:1px solid var(--borde); background:var(--panel); }
  .sec{ font-size:11px; font-weight:800; text-transform:uppercase; letter-spacing:.04em; color:var(--suave); padding:12px 16px 4px; position:sticky; top:0; background:var(--panel); }
  .it{ display:block; width:100%; text-align:left; border:0; background:none; font:inherit; color:var(--texto); padding:8px 16px; cursor:pointer; border-left:3px solid transparent; line-height:1.3; }
  .it:hover{ background:#f8fafc; }
  .it.sel{ background:#eff6ff; border-left-color:var(--azul); color:var(--azul2); font-weight:600; }
  .it small{ display:block; color:var(--suave); font-weight:400; font-size:11px; }
  .it .n{ color:var(--azul); font-weight:600; }
  main{ flex:1; overflow:auto; padding:22px 26px; }
  main .ruta{ font-size:12px; color:var(--suave); margin-bottom:4px; }
  main h2{ font-size:20px; margin:0 0 14px; color:var(--azul2); }
  main .texto{ white-space:pre-wrap; line-height:1.55; font-size:15px; }
  main mark{ background:var(--amarillo); padding:0 1px; border-radius:2px; }
  .recs{ margin-top:22px; border-top:2px solid var(--borde); padding-top:14px; }
  .recs h3{ font-size:14px; margin:0 0 10px; color:var(--azul2); }
  .rec{ border:1px solid var(--borde); border-radius:10px; padding:10px 12px; margin-bottom:8px; background:#fafcff; }
  .rec .cab{ display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
  .rec .badge{ font-size:10px; font-weight:800; text-transform:uppercase; letter-spacing:.03em; color:#0369a1; background:#e0f2fe; border-radius:5px; padding:2px 7px; }
  .rec .et{ font-weight:600; }
  .rec a{ color:var(--azul); text-decoration:none; font-size:13px; word-break:break-all; }
  .rec a:hover{ text-decoration:underline; }
  .rec details{ margin-top:7px; }
  .rec summary{ cursor:pointer; color:var(--azul); font-size:13px; }
  .rec .cont{ white-space:pre-wrap; font-size:13px; line-height:1.5; color:#334155; margin-top:7px; border-left:3px solid var(--borde); padding-left:10px; }
  .abrir{ display:inline-block; margin:0 0 14px; background:#facc15; color:#1e293b; font-weight:700; text-decoration:none; border-radius:999px; padding:7px 14px; font-size:13px; }
  .vacio{ color:var(--suave); margin-top:40px; text-align:center; }
  .pie{ font-size:11px; color:var(--suave); padding:8px 16px; border-top:1px solid var(--borde); background:var(--panel); }
  @media(max-width:720px){
    nav{ width:100%; max-width:100%; display:block; }
    nav.oculto{ display:none; }
    main{ display:none; } main.activo{ display:block; }
    .volver{ display:inline-block; margin-bottom:12px; color:var(--azul); background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; padding:6px 12px; cursor:pointer; font:inherit; }
  }
  @media(min-width:721px){ .volver{ display:none; } }
</style>
</head>
<body>
<header>
  <h1><span class="p">ATC 123</span> Intranet 123 · Respaldo sin conexión${ESPEJO ? ' <a href="home.html" style="margin-left:auto;color:#facc15;font-size:13px;text-decoration:none">← Volver a la intranet</a>' : ''}</h1>
  <div class="sub">Copia de contingencia · generada el ${esc(fecha)} · ${docs.length} fichas · ${nRec} botones/enlaces · solo texto</div>
</header>
<div class="barra">
  <input id="q" type="search" placeholder="Buscar en toda la intranet (plan, speech, reclamo, proceso, herramienta…)" autocomplete="off">
  <div id="cuenta"></div>
</div>
<div class="cuerpo">
  <nav id="nav"></nav>
  <main id="main"><div class="vacio">Selecciona una página de la lista o usa el buscador.</div></main>
</div>
<div class="pie">Respaldo de uso interno de CPC (ATC 123). Los enlaces solo abren si hay internet; el texto se lee sin conexión. La versión en línea manda: cuando vuelva el servicio, confirma en la intranet. © 2025-2026 Cristhian Francia.</div>
<script>
const DOCS = ${datos};
const nav = document.getElementById('nav'), main = document.getElementById('main'), q = document.getElementById('q'), cuenta = document.getElementById('cuenta');
const norm = s => (s||'').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'');
function hay(d){ return norm(d.t+' '+d.s+' '+d.x+' '+(d.rec||[]).map(r=>r.e+' '+r.c).join(' ')); }
let sel = -1;
function lista(){
  const palabras = norm(q.value.trim()).split(/\\s+/).filter(Boolean);
  const vis = DOCS.map((d,i)=>({d,i})).filter(({d})=>{ if(!palabras.length) return true; const h = hay(d); return palabras.every(p=>h.includes(p)); });
  cuenta.textContent = palabras.length ? (vis.length+' resultado'+(vis.length===1?'':'s')) : (DOCS.length+' fichas en total');
  let html = '', sec = '';
  vis.forEach(({d,i})=>{
    if(d.s!==sec){ sec=d.s; html += '<div class="sec">'+esc(sec)+'</div>'; }
    html += '<button class="it'+(i===sel?' sel':'')+'" data-i="'+i+'">'+esc(d.t)+(d.rec&&d.rec.length?' <span class="n">· '+d.rec.length+' 🔗</span>':'')+'<small>'+esc(d.g)+'</small></button>';
  });
  nav.innerHTML = html || '<div class="vacio" style="padding:20px">Sin resultados.</div>';
}
function esc(s){ return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function resaltar(t){
  t = esc(t);
  norm(q.value).trim().split(/\\s+/).filter(p=>p.length>1).forEach(p=>{ try{ const re = new RegExp('('+p.replace(/[.*+?^\${}()|[\\]\\\\]/g,'\\\\$&')+')','gi'); t = t.replace(re,'<mark>$1</mark>'); }catch(e){} });
  return t;
}
function recursosHTML(rec){
  if(!rec || !rec.length) return '';
  let h = '<div class="recs"><h3>🔧 Botones, enlaces y herramientas de esta página ('+rec.length+')</h3>';
  rec.forEach(r=>{
    h += '<div class="rec"><div class="cab"><span class="badge">'+esc(r.tp)+'</span><span class="et">'+resaltar(r.e)+'</span>'+
      (r.l?' <a href="'+esc(r.l)+'" target="_blank" rel="noopener">abrir ↗</a>':'')+'</div>'+
      (r.c?'<details><summary>Ver lo que contiene (sin conexión)</summary><div class="cont">'+resaltar(r.c)+'</div></details>':'')+'</div>';
  });
  return h+'</div>';
}
function ver(i){
  sel = i; const d = DOCS[i];
  main.innerHTML = '<button class="volver">‹ Volver a la lista</button><div class="ruta">'+esc(d.r)+'</div><h2>'+esc(d.t)+'</h2>'+(d.p?'<a class="abrir" href="'+d.p+'.html">🌐 Abrir la página tal como en la intranet</a>':'')+'<div class="texto">'+resaltar(d.x)+'</div>'+recursosHTML(d.rec);
  main.scrollTop = 0; main.classList.add('activo'); nav.classList.add('oculto');
  main.querySelector('.volver').onclick = ()=>{ main.classList.remove('activo'); nav.classList.remove('oculto'); };
  lista();
}
nav.addEventListener('click', e=>{ const b = e.target.closest('.it'); if(b) ver(+b.dataset.i); });
let t; q.addEventListener('input', ()=>{ clearTimeout(t); t=setTimeout(lista, 120); });
lista();
</script>
</body>
</html>`;

fs.writeFileSync(fSalida, html);
console.log('Listo: ' + fSalida + ' (' + (html.length / 1048576).toFixed(2) + ' MB, ' + docs.length + ' fichas, ' + nRec + ' botones/enlaces: ' +
  docs.filter(d => d.g === 'Intranet 123').length + ' páginas + ' +
  docs.filter(d => d.g === 'Excel de Reclamos').length + ' reclamos + ' +
  docs.filter(d => d.g === 'Respuestas validadas').length + ' validadas)');
