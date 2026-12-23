/**
 * ESPEJO SIN CONEXIÓN de la Intranet 123 (Google Sites) — lo más parecido posible al original.
 *
 * Descarga cada página publicada de https://sites.google.com/view/cpc123/ y la deja funcionando
 * sin Google: mismo diseño (estilos originales de Sites, descargados una sola vez), imágenes
 * (descargadas y comprimidas a WebP), grupos desplegables (con un script propio pequeño),
 * menú superior (reconstruido con la misma jerarquía), enlaces entre páginas (apuntan a la copia),
 * enlaces externos (sin el desvío de google.com/url) y las incrustaciones de código
 * (plantillas, generadores, botones): su código se copia dentro de la página, así que las que
 * no dependen de internet siguen funcionando sin conexión.
 *
 * Además genera "buscar.html" (el buscador de todo el respaldo, con el Excel de Reclamos) usando
 * respaldo/generar-respaldo.js, y lo enlaza con las páginas espejo.
 *
 * Uso (desde la carpeta del proyecto):
 *   node respaldo/construir-espejo.js <Hoja1!A:C.json> <ÍndiceExtra!A:C.json> <Recursos!B:E.json> <Recursos!G:H.json> [carpeta salida] [--solo url1,url2]
 * Requiere: cd herramientas && npm i   (cheerio + sharp)
 *
 * Resultado: <salida>/Intranet123-Respaldo/  →  ABRIR-AQUI.html, paginas/*.html, assets/
 * Para compartir: comprimir esa carpeta en ZIP (el script lo hace con PowerShell al final).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const H = path.join(__dirname, '..', 'herramientas', 'node_modules');
const cheerio = require(path.join(H, 'cheerio'));
const sharp = require(path.join(H, 'sharp'));

const args = process.argv.slice(2);
const soloIdx = args.indexOf('--solo');
const SOLO = soloIdx >= 0 ? args.splice(soloIdx, 2)[1].split(',') : null;
const [fPaginas, fExtra, fRecBE, fRecGH, salidaBase = path.join(__dirname, 'espejo-salida')] = args;
if (!fPaginas) { console.error('Uso: node respaldo/construir-espejo.js <paginas.json> <extra.json> <recBE.json> <recGH.json> [salida] [--solo url,url]'); process.exit(1); }

const SITIO = 'https://sites.google.com/view/cpc123/';
const RAIZ = path.join(salidaBase, 'Intranet123-Respaldo');
const PAG = path.join(RAIZ, 'paginas');
const AS = path.join(RAIZ, 'assets');
const IMG = path.join(AS, 'img');
[RAIZ, PAG, AS, IMG, path.join(AS, 'css'), path.join(AS, 'fonts')].forEach(d => fs.mkdirSync(d, { recursive: true }));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
// Aviso de imágenes que no se pudieron guardar (lo leen los .cmd y la corrida de GitHub); solo existe si falta alguna
const F_FALTAN = path.join(salidaBase, 'FALTAN-IMAGENES.txt');
fs.rmSync(F_FALTAN, { force: true });
const FECHA = new Date().toLocaleString('es-PE', { dateStyle: 'long', timeStyle: 'short' });

// ---------- utilidades ----------
const md5 = b => crypto.createHash('md5').update(b).digest('hex');
const dormir = ms => new Promise(r => setTimeout(r, ms));
/** Ruta del sitio → nombre de archivo local (igual que en generar-respaldo.js). */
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
const normUrl = u => {
  let x = String(u || '').split('#')[0].split('?')[0];
  if (x.startsWith('/view/cpc123')) x = 'https://sites.google.com' + x;
  return x.replace(/\/+$/, '');
};
async function traer(url, tipo = 'text', intentos = 3) {
  for (let i = 0; i < intentos; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'es-PE,es;q=0.9' }, redirect: 'follow' });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      if (tipo === 'text') return await r.text();
      return { buf: Buffer.from(await r.arrayBuffer()), tipo: r.headers.get('content-type') || '' };
    } catch (e) { if (i === intentos - 1) { console.warn('  ✗ ' + url.slice(0, 90) + ' → ' + e.message); return null; } await dormir(1500 * (i + 1)); }
  }
}
/** CSV simple con comillas (el que genera extra/convertir-excel-reclamos.js). */
function leerCSV(s) {
  const filas = []; let fila = [], campo = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { campo += '"'; i++; } else q = false; } else campo += c; }
    else if (c === '"') q = true;
    else if (c === ',') { fila.push(campo); campo = ''; }
    else if (c === '\n') { fila.push(campo); filas.push(fila); fila = []; campo = ''; }
    else if (c !== '\r') campo += c;
  }
  if (campo || fila.length) { fila.push(campo); filas.push(fila); }
  return filas;
}
async function enParalelo(items, n, fn) {
  let i = 0; const out = [];
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

// ---------- imágenes (descarga + dedupe + WebP) ----------
const imgPorMini = {};   // md5 de la miniatura → archivo local
let nImgs = 0, bytesImgs = 0;
async function imagenLocal(src) {
  const base = src.replace(/&amp;/g, '&').replace(/=[whs]\d+[^/]*$/i, '');
  const esSites = /sitesv-images-rt|googleusercontent\.com/.test(base);
  // 1) miniatura (pocos bytes) para reconocer imágenes repetidas sin bajarlas enteras
  let clave = null;
  if (esSites) {
    const mini = await traer(base + '=w48', 'bin', 2);
    if (mini && mini.buf.length) { clave = md5(mini.buf); if (imgPorMini[clave]) return imgPorMini[clave]; }
  }
  // 2) imagen completa (Sites la entrega como máximo a su tamaño original)
  const full = await traer(esSites ? base + '=w1600' : src.replace(/&amp;/g, '&'), 'bin', 3);
  if (!full || !full.buf.length) return null;
  // Miniaturas de Drive sin acceso público: Google responde con su página de inicio de sesión, no con una imagen
  if (/text\/html/i.test(full.tipo)) return null;
  const h = clave || md5(full.buf);
  if (imgPorMini[h]) return imgPorMini[h];
  let nombre, datos;
  try {
    if (/svg/.test(full.tipo)) { nombre = h + '.svg'; datos = full.buf; }
    else {
      const animada = /gif/.test(full.tipo);
      datos = await sharp(full.buf, { animated: animada }).resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
      nombre = h + '.webp';
    }
  } catch (e) { nombre = h + (/png/.test(full.tipo) ? '.png' : /gif/.test(full.tipo) ? '.gif' : '.jpg'); datos = full.buf; }
  fs.writeFileSync(path.join(IMG, nombre), datos);
  nImgs++; bytesImgs += datos.length;
  return (imgPorMini[h] = nombre);
}

// ---------- estilos compartidos ----------
const cssVistos = {};
function cssCompartido(texto) {
  const h = md5(texto).slice(0, 12);
  if (!cssVistos[h]) { fs.writeFileSync(path.join(AS, 'css', h + '.css'), texto); cssVistos[h] = 1; }
  return '../assets/css/' + h + '.css';
}
async function prepararFuentes() {
  // Hoja principal de Google Sites (diseño) y fuentes de Google (Roboto, Google Sans…), descargadas una vez.
  const h = await traer(SITIO + 'home');
  const $ = cheerio.load(h);
  const hojas = [];
  $('link[rel="stylesheet"]').each((_, l) => hojas.push($(l).attr('href')));
  let fuentes = '';
  for (const href of hojas) {
    if (/gstatic\.com\/_\/atari/.test(href)) {
      const css = await traer(href);
      fs.writeFileSync(path.join(AS, 'sitio.css'), css || '');
    } else if (/fonts\.googleapis\.com/.test(href)) {
      const css = await traer(href);
      if (!css) continue;
      // solo los bloques latin / latin-ext (español)
      const bloques = css.split(/(?=\/\*)/).filter(b => /\/\*\s*latin(-ext)?\s*\*\//.test(b) || !/\/\*/.test(b));
      for (let b of bloques) {
        const urls = b.match(/url\((https:[^)]+)\)/g) || [];
        for (const u of urls) {
          const url = u.slice(4, -1);
          const nombre = md5(url).slice(0, 12) + '.woff2';
          if (!fs.existsSync(path.join(AS, 'fonts', nombre))) { const f = await traer(url, 'bin'); if (f) fs.writeFileSync(path.join(AS, 'fonts', nombre), f.buf); }
          b = b.split(url).join('fonts/' + nombre);
        }
        fuentes += b;
      }
    }
  }
  fs.writeFileSync(path.join(AS, 'fuentes.css'), fuentes);
  // Menú: jerarquía real de la barra superior del sitio
  function arbol($ul) {
    const out = [];
    $ul.children('li').each((_, li) => {
      const $li = $(li);
      const $a = $li.children('div').find('a').first();
      const t = $a.text().trim();
      const href = desviar($a.attr('href') || $a.attr('data-url') || '');
      const $sub = $li.children('div[role="group"]').children('ul').first();
      const interno = /^https:\/\/sites\.google\.com\/view\/cpc123/.test(normUrl(href));
      const item = { t, p: href && interno ? slug(normUrl(href)) : '', l: href && !interno ? href : '' };
      if (interno) urlsInternas.push(normUrl(href));
      const hijos = $sub.length ? arbol($sub) : [];
      if (hijos.length) item.h = hijos;
      if (t) out.push(item);
    });
    return out;
  }
  const urlsInternas = [];
  const $nav = $('nav.plFg0c ul').first();
  let menu = $nav.length ? arbol($nav) : [];
  // Google Sites agrega un "Más" de desborde que repite los mismos elementos del menú: se quita
  const titulos = new Set(menu.map(x => x.t));
  menu = menu.filter(x => !(x.h && x.h.length && x.h.every(y => titulos.has(y.t))));
  fs.writeFileSync(path.join(AS, 'menu.js'), 'window.CPC_MENU=' + JSON.stringify(menu) + ';');
  return urlsInternas; // páginas del menú: se copian aunque no estén en el índice de ELIS
}

// ---------- transformar una página ----------
function desviar(u) {
  // https://www.google.com/url?q=DESTINO&sa=… → DESTINO (si Google cae, el desvío tampoco funciona)
  const m = String(u).match(/^https?:\/\/(www\.)?google\.com\/url\?(.*)$/);
  if (!m) return u;
  const q = new URLSearchParams(m[2]).get('q');
  return q || u;
}
async function procesarPagina(url, existentes) {
  const html = await traer(url);
  if (!html) return null;
  const $ = cheerio.load(html, { decodeEntities: false });

  // 1) imágenes: <img src> y background-image en estilos (hay que bajarlas YA: los enlaces vencen en minutos)
  const imgs = [];
  $('img[src]').each((_, el) => { const s = $(el).attr('src'); if (/^https?:/.test(s)) imgs.push({ el, s }); });
  const bgs = [];
  $('[style*="url("]').each((_, el) => {
    const st = $(el).attr('style');
    (st.match(/url\(([^)]+)\)/g) || []).forEach(m => { const s = m.slice(4, -1).replace(/^["']|["']$/g, ''); if (/^https?:/.test(s)) bgs.push({ el, s, m }); });
  });
  let sinImg = 0; // imágenes propias de la intranet que no se guardaron (si la copia se detiene, sus enlaces vencen)
  const anotar = (loc, src) => { if (!loc && /sitesv-images-rt/.test(src)) sinImg++; };
  await enParalelo(imgs, 4, async x => {
    const loc = await imagenLocal(x.s);
    anotar(loc, x.s);
    if (loc) $(x.el).attr('src', '../assets/img/' + loc).removeAttr('srcset').attr('loading', 'lazy');
  });
  await enParalelo(bgs, 3, async x => {
    const loc = await imagenLocal(x.s);
    anotar(loc, x.s);
    if (loc) $(x.el).attr('style', $(x.el).attr('style').split(x.m).join('url(../assets/img/' + loc + ')'));
  });

  // 2) incrustaciones de código: el código se copia dentro de la página (srcdoc) → funciona sin Google
  let nEmb = 0, nEmbUrl = 0;
  $('[data-code]').each((_, el) => {
    const $el = $(el);
    // El valor crudo de data-code ya viene escapado para atributo (&lt; &quot; &amp;): sirve tal cual para srcdoc.
    const codigo = $el.attr('data-code');
    let $if = $el.find('iframe').first();
    if (!$if.length) { const $c = $el.closest('[jscontroller="VYKRW"]'); $if = ($c.length ? $c : $el.parent().parent()).find('iframe').first(); }
    if ($if.length) {
      $if.attr('srcdoc', codigo).removeAttr('src')
        .attr('sandbox', 'allow-scripts allow-popups allow-forms allow-same-origin allow-modals allow-downloads allow-popups-to-escape-sandbox');
      nEmb++;
    }
    // quita el código del contenedor y el "cargando" de Google, pero NO el iframe
    $el.removeAttr('data-code').removeAttr('data-url').children().not('iframe').remove();
  });

  // 2b) incrustaciones por dirección (Armadio, github.io, Lumina…): Sites las carga con un marco intermedio de
  //     gstatic que depende de sus scripts. Se apunta el marco directo a la herramienta (funciona con internet)
  //     y se agrega un enlace visible para abrirla aparte; sin conexión, respaldo.js muestra un aviso en su lugar.
  $('.w536ob[data-url]').each((_, el) => {
    const $el = $(el);
    const dir = desviar($el.attr('data-url') || '');
    if (!/^https?:\/\//.test(dir) || /^https:\/\/sites\.google\.com\/view\/cpc123/.test(normUrl(dir))) return;
    const nombre = (($el.attr('aria-label') || '').split(':').slice(1).join(':').trim()) ||
      (/armadio\./.test(dir) ? 'Plantilla de Armadio' : /lumina/.test(dir) ? 'Lumina' : /github\.io/.test(dir) ? 'Herramienta de GitHub' : 'Herramienta incrustada');
    $el.find('iframe').first().attr('src', dir).attr('data-cpc-externo', dir).attr('data-cpc-nombre', nombre)
      .attr('allow', 'clipboard-write; clipboard-read')
      .attr('sandbox', 'allow-scripts allow-popups allow-forms allow-same-origin allow-modals allow-downloads allow-popups-to-escape-sandbox');
    const dominio = dir.replace(/^https?:\/\//, '').split('/')[0];
    const enGoogle = /(google|gstatic|web\.app|firebaseapp)\./.test(dominio);
    const $caja = $el.closest('.WIdY2d');
    ($caja.length ? $caja : $el).after('<div class="cpc-emb-enlace">🧩 ' + $('<span>').text(nombre).html() +
      ' · <a href="' + dir.replace(/"/g, '&quot;') + '" target="_blank" rel="noopener">Abrir en ventana nueva ↗</a>' +
      '<span class="cpc-emb-nota">' + (enGoogle ? ' · Se carga desde ' + dominio + ' (necesita internet; no abre si Google está caído)' : ' · Se carga desde ' + dominio + ' (necesita internet)') + '</span></div>');
    nEmbUrl++;
  });

  // 3) enlaces: internos → copia local; externos → sin desvío de Google.
  //    En modo rastreo (existentes = null) todos los internos se reescriben y se anotan para copiarlos después.
  const internos = [], enlaces = [];
  $('a[href]').each((_, a) => {
    const $a = $(a);
    let href = desviar($a.attr('href'));
    const ancla = (href.split('#')[1] || '');
    const n = normUrl(href);
    if (/^https:\/\/sites\.google\.com\/view\/cpc123/.test(n)) {
      const s = slug(n);
      if (!existentes || existentes.has(s)) {
        internos.push(n); ORIGINAL[s] = ORIGINAL[s] || n;
        $a.attr('href', s + '.html' + (ancla ? '#' + ancla : '')); $a.removeAttr('target'); return;
      }
    } else if (/^https?:\/\//.test(href)) {
      const e = $a.text().replace(/\s+/g, ' ').trim();
      if (e) enlaces.push({ e, l: href });
    }
    $a.attr('href', href);
  });
  // texto de la página (para el buscador en modo rastreo)
  const titulo = ($('title').text() || '').trim();
  const texto = $('[role="main"]').find('p, h1, h2, h3, h4, h5, li, td').map((_, el) => $(el).text().replace(/\s+/g, ' ').trim()).get()
    .filter((t, i, arr) => t && t !== arr[i - 1]).join('\n');

  // 4) limpiar: sin scripts de Google ni atributos que solo usan esos scripts
  $('script, noscript, link[rel="preload"], link[rel="modulepreload"], link[rel="preconnect"], link[rel="dns-prefetch"], link[rel="manifest"], base').remove();
  $('link[rel="stylesheet"]').remove();
  $('*').each((_, el) => {
    const at = el.attribs || {};
    Object.keys(at).forEach(k => { if (/^(jsaction|jscontroller|jsname|jsmodel|jsdata|jsshadow|jsslot|jsowner|jsrenderer|data-tooltip.*|data-.*-offset|data-enable-interaction|data-is-preview)$/.test(k)) $(el).removeAttr(k); });
  });
  // estilos en línea iguales entre páginas → un solo archivo compartido
  $('style').each((_, st) => { const t = $(st).html() || ''; if (t.length > 2000) $(st).replaceWith('<link rel="stylesheet" href="' + cssCompartido(t) + '">'); });
  $('head').prepend('<meta charset="utf-8"><link rel="stylesheet" href="../assets/fuentes.css"><link rel="stylesheet" href="../assets/sitio.css">');
  $('head').append('<link rel="stylesheet" href="../assets/respaldo.css">');
  $('body').append('<script src="../assets/menu.js"></script><script src="../assets/respaldo.js"></script>');
  $('title').text(($('title').text() || 'ATC 123') + ' · Respaldo');

  const s = slug(url);
  const salida = '<!doctype html>\n<!-- Respaldo sin conexión de la Intranet 123 (ATC 123) · ' + FECHA + ' · original: ' + url + ' -->\n' + $.html().replace(/^<!doctype[^>]*>/i, '');
  fs.writeFileSync(path.join(PAG, s + '.html'), salida);
  return { s, url, bytes: salida.length, imgs: imgs.length + bgs.length, sinImg, emb: nEmb, embUrl: nEmbUrl, internos, titulo, texto, enlaces };
}
const ORIGINAL = {}; // slug → dirección original (para devolver al sitio en línea los enlaces a páginas que no existen)

// ---------- archivos propios del respaldo (estilo, menú, desplegables, aviso) ----------
function escribirPropios() {
  fs.writeFileSync(path.join(AS, 'respaldo.css'), `
/* Respaldo sin conexión: la barra de navegación original depende de scripts de Google; se reemplaza por #cpc-menu */
nav.plFg0c, nav.JzO0Vc, .VLoccc .Mz8gvb, [role="button"][aria-label*="menu" i] { display:none !important; }
.qUO6Ue > .oKdM2c:first-child { cursor:pointer; }
#cpc-menu { display:flex; align-items:center; gap:2px; margin-left:auto; font-family:"Google Sans",Roboto,Arial,sans-serif; position:relative; z-index:50; }
#cpc-menu > .m { position:relative; }
#cpc-menu > .m > a, #cpc-menu > .m > span { display:block; color:#fff; padding:10px 12px; font-size:15px; text-decoration:none; cursor:pointer; white-space:nowrap; border-radius:6px; }
#cpc-menu > .m > a:hover, #cpc-menu > .m > span:hover { background:rgba(255,255,255,.14); }
#cpc-menu .sub { display:none; position:absolute; top:100%; left:0; min-width:240px; max-height:70vh; overflow:auto; background:#fff; border-radius:10px; box-shadow:0 10px 30px rgba(0,0,0,.25); padding:6px 0; }
#cpc-menu .m:hover > .sub, #cpc-menu .m.abierto > .sub { display:block; }
#cpc-menu .sub .sub { position:static; box-shadow:none; max-height:none; padding:0 0 0 12px; display:block; }
#cpc-menu .sub a, #cpc-menu .sub span { display:block; padding:7px 14px; color:#1f2937; font-size:14px; text-decoration:none; }
#cpc-menu .sub a:hover { background:#eff6ff; color:#1d4ed8; }
#cpc-menu .sub span { font-weight:700; color:#0b4f8c; }
#cpc-menu .m:last-child .sub { left:auto; right:0; }
#cpc-burger { display:none; }
@media (max-width: 900px) {
  #cpc-menu { flex-wrap:wrap; }
  #cpc-burger { display:block; color:#fff; background:none; border:1px solid rgba(255,255,255,.5); border-radius:8px; padding:6px 10px; font-size:15px; }
  #cpc-menu > .m { display:none; }
  #cpc-menu.abierto { position:fixed; inset:0; background:#0b3b6f; overflow:auto; padding:60px 14px 20px; flex-direction:column; align-items:stretch; }
  #cpc-menu.abierto > .m { display:block; }
  #cpc-menu.abierto .sub { display:block; position:static; box-shadow:none; max-height:none; }
  #cpc-menu.abierto #cpc-burger { position:fixed; top:12px; right:12px; }
}
.cpc-emb-enlace { margin:8px 0 4px; padding:8px 12px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px; font:13px/1.4 Roboto,Arial,sans-serif; color:#1e3a8a; text-align:center; }
.cpc-emb-enlace a { color:#1d4ed8; font-weight:700; }
.cpc-emb-enlace .cpc-emb-nota { color:#64748b; }
/* sin conexión: el marco (que ocuparía mucho alto en blanco) se oculta y en su lugar va el aviso */
.cpc-desconectado > div:first-child { padding-top:0 !important; }
.cpc-desconectado .YMEQtf, .cpc-desconectado .w536ob { position:static !important; height:auto !important; }
.cpc-desconectado iframe { display:none !important; }
.cpc-sin-red { display:flex; align-items:center; justify-content:center; min-height:140px; margin:6px 0; padding:20px; background:#f8fafc; border:2px dashed #cbd5e1; border-radius:12px; font:15px/1.5 Roboto,Arial,sans-serif; color:#334155; text-align:center; }
.cpc-sin-red a { color:#1d4ed8; font-weight:700; }
#cpc-aviso { position:fixed; left:14px; bottom:14px; z-index:9999; display:flex; gap:8px; align-items:center; background:#0f172a; color:#fff; font:13px/1.2 Roboto,Arial,sans-serif; border-radius:999px; padding:8px 8px 8px 14px; box-shadow:0 6px 20px rgba(0,0,0,.3); }
#cpc-aviso a { background:#facc15; color:#1e293b; font-weight:700; text-decoration:none; border-radius:999px; padding:6px 12px; }
#cpc-aviso .x { background:none; color:#94a3b8; border:0; cursor:pointer; font-size:15px; padding:0 4px; }
`);
  fs.writeFileSync(path.join(AS, 'respaldo.js'), `
(function(){
  // 1) Grupos desplegables (igual que en Sites: la clase vhaaFf = cerrado)
  document.addEventListener('click', function(e){
    var cab = e.target.closest('.qUO6Ue > .oKdM2c:first-child');
    if (!cab || e.target.closest('a')) return;
    cab.parentElement.classList.toggle('vhaaFf');
  });
  // 2) Menú superior reconstruido con la jerarquía real del sitio
  function item(x, nivel){
    var d = document.createElement('div'); d.className = nivel ? '' : 'm';
    var a = document.createElement(x.p || x.l ? 'a' : 'span'); a.textContent = x.t;
    if (x.p) a.href = x.p + '.html'; else if (x.l) { a.href = x.l; a.target = '_blank'; a.rel = 'noopener'; }
    d.appendChild(a);
    if (x.h){ var s = document.createElement('div'); s.className = 'sub'; x.h.forEach(function(y){ s.appendChild(item(y, nivel+1)); }); d.appendChild(s);
      if (!nivel) a.addEventListener('click', function(ev){ if (window.innerWidth > 900 && x.p) return; ev.preventDefault(); d.classList.toggle('abierto'); }); }
    return d;
  }
  var nav = document.querySelector('nav.plFg0c');
  if (window.CPC_MENU && nav && nav.parentElement){
    var m = document.createElement('div'); m.id = 'cpc-menu';
    var b = document.createElement('button'); b.id = 'cpc-burger'; b.textContent = '☰ Menú';
    b.onclick = function(){ m.classList.toggle('abierto'); };
    m.appendChild(b);
    window.CPC_MENU.forEach(function(x){ m.appendChild(item(x, 0)); });
    nav.parentElement.insertBefore(m, nav);
  }
  // 2b) Herramientas incrustadas por dirección (Armadio, github…): sin internet se muestra un aviso en su lugar
  function avisoSinRed(){
    document.querySelectorAll('iframe[data-cpc-externo]').forEach(function(f){
      var caja = f.closest('.WIdY2d') || f.parentElement; if (!caja || caja.querySelector('.cpc-sin-red')) return;
      caja.classList.add('cpc-desconectado');
      var d = document.createElement('div'); d.className = 'cpc-sin-red';
      d.innerHTML = '<div>📴 <b></b> se carga desde internet y ahora no hay conexión.<br>Cuando vuelva la conexión, recarga la página o <a target="_blank" rel="noopener">ábrela aquí</a>.</div>';
      d.querySelector('b').textContent = f.getAttribute('data-cpc-nombre') || 'Esta herramienta';
      d.querySelector('a').href = f.getAttribute('data-cpc-externo');
      caja.appendChild(d);
    });
  }
  if (navigator.onLine === false) avisoSinRed();
  window.addEventListener('offline', avisoSinRed);
  window.addEventListener('online', function(){
    document.querySelectorAll('.cpc-sin-red').forEach(function(d){ var c = d.parentElement, f = c.querySelector('iframe[data-cpc-externo]'); c.classList.remove('cpc-desconectado'); if (f) f.src = f.getAttribute('data-cpc-externo'); d.remove(); });
  });
  // 3) Aviso de respaldo + acceso al buscador
  var av = document.createElement('div'); av.id = 'cpc-aviso';
  av.innerHTML = '📦 Respaldo sin conexión · ${FECHA.replace(/'/g, '')} <a href="buscar.html">🔎 Buscar en todo</a><button class="x" title="Ocultar">✕</button>';
  av.querySelector('.x').onclick = function(){ av.remove(); };
  document.body.appendChild(av);
})();
`);
  fs.writeFileSync(path.join(RAIZ, 'ABRIR-AQUI.html'), `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Intranet 123 · Respaldo sin conexión</title><meta http-equiv="refresh" content="0; url=paginas/home.html">
<style>body{font-family:Segoe UI,Roboto,Arial,sans-serif;background:#0b3b6f;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center}a{color:#facc15;font-weight:700}</style></head>
<body><div><h1>📦 Intranet 123 · Respaldo sin conexión</h1><p>Generado el ${FECHA}.</p><p><a href="paginas/home.html">Abrir la intranet</a> · <a href="paginas/buscar.html">Buscar en todo el respaldo</a></p>
<p style="opacity:.8;font-size:13px;max-width:520px">Copia de contingencia de uso interno de CPC (ATC 123). La versión en línea manda: cuando vuelva el servicio, confirma en la intranet.</p></div></body></html>`);
}

// ---------- principal ----------
(async () => {
  const t0 = Date.now();
  console.log('Preparando estilos, fuentes y menú…');
  const urlsMenu = await prepararFuentes();
  escribirPropios();
  const leer = f => JSON.parse(fs.readFileSync(f, 'utf8')).values.slice(1);
  const RASTREO = fPaginas === '--rastrear';
  let res = [], fallas = [], hechas = 0;
  const avance = total => { if (hechas % 20 === 0) console.log(`  ${hechas}/${total} páginas · ${nImgs} imágenes (${(bytesImgs / 1048576).toFixed(1)} MB) · ${((Date.now() - t0) / 60000).toFixed(1)} min`); };

  // Páginas a las que les faltó alguna imagen: se vuelven a copiar enteras, porque la página trae enlaces nuevos
  const reintentarImagenes = async existentes => {
    for (let v = 1; v <= 2; v++) {
      const mal = res.filter(r => r && r.sinImg);
      if (!mal.length) return;
      console.log(`Faltan ${mal.reduce((a, r) => a + r.sinImg, 0)} imágenes en ${mal.length} páginas: reintento ${v} de 2…`);
      await dormir(v * 5000);
      await enParalelo(mal, 3, async r => { const n = await procesarPagina(r.url, existentes).catch(() => null); if (n) Object.assign(r, n); });
    }
  };

  if (RASTREO) {
    // Sin datos de ELIS: se recorre el sitio desde el inicio y el menú, siguiendo los enlaces internos.
    const vistos = new Set(), cola = [...new Set([SITIO + 'home', ...urlsMenu].map(normUrl))];
    cola.forEach(u => vistos.add(u));
    console.log('Modo rastreo: se recorre la intranet siguiendo el menú y los enlaces…');
    let activos = 0;
    const recorrer = () => new Promise(fin => {
      const siguiente = () => {
        if (!cola.length && !activos) return fin();
        while (cola.length && activos < 3) {
          const u = cola.shift(); activos++;
          procesarPagina(u, null).then(r => {
            hechas++;
            if (r) { res.push(r); r.internos.forEach(n => { if (!vistos.has(n) && vistos.size < 2000) { vistos.add(n); cola.push(n); } }); }
            else fallas.push(u);
            avance(vistos.size);
          }).catch(e => { fallas.push(u); console.warn('  ✗ ' + u + ' → ' + e.message); })
            .finally(() => { activos--; siguiente(); });
        }
      };
      siguiente();
    });
    await recorrer();
    // Una segunda oportunidad para las páginas que no abrieron (corte de internet, PC suspendida…)
    if (fallas.length) { console.log('Reintento de ' + fallas.length + ' página(s) que no abrieron…'); cola.push(...fallas.splice(0)); await recorrer(); }
    await reintentarImagenes(null);
    // enlaces a páginas que no se pudieron copiar → vuelven a la intranet en línea
    const hay = new Set(res.map(r => r.s));
    for (const r of res) {
      const f = path.join(PAG, r.s + '.html');
      const t = fs.readFileSync(f, 'utf8');
      const t2 = t.replace(/href="([a-z0-9_-]+)\.html(#[^"]*)?"/g, (m, s, a) => hay.has(s) || !ORIGINAL[s] ? m : 'href="' + ORIGINAL[s] + (a || '') + '"');
      if (t2 !== t) fs.writeFileSync(f, t2);
    }
  } else {
    let urls = [...new Set(leer(fPaginas).map(r => normUrl(r[0])).filter(u => /\/view\/cpc123/.test(u)))];
    if (!urls.includes(SITIO + 'home')) urls.unshift(SITIO + 'home');
    const delMenu = urlsMenu.filter(u => !urls.includes(u));
    if (delMenu.length) console.log('Páginas del menú que no estaban en el índice (se agregan): ' + delMenu.length);
    urls = urls.concat(delMenu);
    if (SOLO) urls = SOLO.map(normUrl);
    const existentes = new Set(SOLO ? [...urls, ...urlsMenu].map(slug) : urls.map(slug));
    console.log('Páginas a copiar: ' + urls.length);
    res = await enParalelo(urls, 3, async u => {
      const r = await procesarPagina(u, existentes);
      hechas++;
      if (!r) fallas.push(u);
      avance(urls.length);
      return r;
    });
    await reintentarImagenes(existentes);
  }

  // buscador de todo el respaldo (texto + reclamos + herramientas), enlazado a las páginas espejo
  const out = path.join(PAG, 'buscar.html');
  const env = Object.assign({}, process.env, { RESPALDO_ESPEJO: '1' });
  if (!RASTREO && fExtra) {
    execFileSync(process.execPath, [path.join(__dirname, 'generar-respaldo.js'), fPaginas, fExtra, fRecBE || '', fRecGH || '', out].filter(Boolean), { stdio: 'inherit', env });
  } else if (RASTREO) {
    // Arma los mismos datos que daría la hoja de ELIS, pero desde lo recién copiado + el último Excel de Reclamos convertido
    const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'espejo-'));
    const hoja = (nombre, filas) => { const f = path.join(tmp, nombre); fs.writeFileSync(f, JSON.stringify({ values: [['cab']].concat(filas) })); return f; };
    const ok0 = res.filter(Boolean);
    const fP = hoja('paginas.json', ok0.filter(r => r.texto).map(r => [r.url, r.titulo, r.texto]));
    const be = [], gh = [];
    ok0.forEach(r => { const v = {}; r.enlaces.forEach(x => { if (v[x.l]) return; v[x.l] = 1; be.push(['web', x.l, x.e, r.url]); gh.push(['', '']); }); });
    const fBE = hoja('recBE.json', be), fGH = hoja('recGH.json', gh);
    const csvs = fs.readdirSync(path.join(__dirname, '..', 'elis-proyecto', 'extra')).filter(f => /^Conocimiento_extra_Reclamos_V[\d.]+\.csv$/.test(f)).sort();
    const filasRec = csvs.length ? leerCSV(fs.readFileSync(path.join(__dirname, '..', 'elis-proyecto', 'extra', csvs[csvs.length - 1]), 'utf8')).slice(1).map(c => ['', c[0], c[1]]) : [];
    if (csvs.length) console.log('Excel de Reclamos para el buscador: ' + csvs[csvs.length - 1]);
    const fE = hoja('extra.json', filasRec);
    execFileSync(process.execPath, [path.join(__dirname, 'generar-respaldo.js'), fP, fE, fBE, fGH, out], { stdio: 'inherit', env });
  }
  const ok = res.filter(Boolean);
  const totalHtml = ok.reduce((a, r) => a + r.bytes, 0);
  fs.writeFileSync(path.join(RAIZ, 'LEEME.txt'),
    'Respaldo sin conexión de la Intranet 123 (ATC 123)\nGenerado: ' + FECHA + '\n\n' +
    '1. Descomprime esta carpeta (si llegó en ZIP).\n2. Abre ABRIR-AQUI.html con doble clic.\n3. Navega con el menú de arriba o usa "Buscar en todo".\n\n' +
    'Funciona sin Google y sin internet para leer. Los botones que llevan a herramientas externas solo abren si hay internet\n' +
    '(y las alojadas en Google —Drive, Docs, Firebase/web.app— no abren si Google está caído).\n' +
    'Las plantillas y generadores incrustados en la intranet sí funcionan sin conexión.\n');
  console.log(`\nListo en ${((Date.now() - t0) / 60000).toFixed(1)} min: ${ok.length} páginas (${(totalHtml / 1048576).toFixed(1)} MB de HTML), ` +
    `${nImgs} imágenes únicas (${(bytesImgs / 1048576).toFixed(1)} MB), ${ok.reduce((a, r) => a + r.emb, 0)} incrustaciones con código y ${ok.reduce((a, r) => a + (r.embUrl || 0), 0)} por dirección (Armadio, github…). Fallas: ${fallas.length}`);
  if (fallas.length) console.log('No se pudieron copiar:\n  ' + fallas.join('\n  '));
  const conFalta = ok.filter(r => r.sinImg), faltan = conFalta.reduce((a, r) => a + r.sinImg, 0);
  if (faltan) {
    const aviso = `Faltan ${faltan} imágenes en ${conFalta.length} página(s), incluso después de 2 reintentos:\n` + conFalta.map(r => `  ${r.sinImg} en ${r.url}`).join('\n') + '\n';
    fs.writeFileSync(F_FALTAN, aviso);
    console.error('\n⚠ ' + aviso);
  } else console.log('Imágenes de la intranet: no falta ninguna.');
  console.log('Carpeta: ' + RAIZ);
  // ZIP listo para compartir (WhatsApp, correo, USB…)
  // Candado: si la copia salió incompleta (sin internet, Google caído…), no se toca el ZIP bueno anterior
  // (lo normal son ~1570 imágenes: con menos de 1000, Google las está rechazando)
  if (!SOLO && (ok.length < 400 || fallas.length > ok.length * 0.05 || nImgs < 1000 || faltan > ok.reduce((a, r) => a + r.imgs, 0) * 0.1)) {
    console.error(`\n⚠ Copia incompleta (${ok.length} páginas, ${nImgs} imágenes, ${fallas.length} fallas, ${faltan} imágenes sin guardar): NO se generó el ZIP; se conserva el anterior.`);
    process.exit(2);
  }
  // Restos de copias anteriores: páginas ya borradas de la intranet e imágenes que nadie usa
  if (!SOLO) {
    const pagOk = new Set(ok.map(r => r.s + '.html').concat('buscar.html')), imgOk = new Set(Object.values(imgPorMini));
    let nv = 0;
    for (const [d, vale] of [[PAG, pagOk], [IMG, imgOk]]) for (const f of fs.readdirSync(d)) if (!vale.has(f)) { fs.rmSync(path.join(d, f)); nv++; }
    if (nv) console.log('Restos de copias anteriores quitados: ' + nv);
  }
  if (!SOLO && process.platform === 'win32') {
    const zip = RAIZ + '.zip';
    try { if (fs.existsSync(zip)) fs.unlinkSync(zip); } catch (e) {}
    console.log('Comprimiendo en ZIP…');
    execFileSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -Path '${RAIZ.replace(/'/g, "''")}' -DestinationPath '${zip.replace(/'/g, "''")}' -CompressionLevel Optimal`], { stdio: 'inherit' });
    console.log('ZIP: ' + zip + ' (' + (fs.statSync(zip).size / 1048576).toFixed(1) + ' MB)');
  }
})().catch(e => { console.error(e); process.exit(1); });
