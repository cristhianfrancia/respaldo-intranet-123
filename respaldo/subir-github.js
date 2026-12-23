// Sube el espejo de la intranet a GitHub Pages (repositorio aparte, sin historial: solo la última versión).
//   node respaldo/subir-github.js            → prepara y sube
//   node respaldo/subir-github.js --sin-subir → solo prepara la copia local (prueba)
// No crea el repositorio: si no existe, avisa y termina sin hacer nada. Crearlo es decisión del usuario.
// Sin dependencias: usa git y el CLI de GitHub (gh) con la sesión ya iniciada en esta PC.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');

const REPO = process.env.RESPALDO_REPO || 'cristhianfrancia/respaldo-intranet-123';
const RAIZ = path.join(__dirname, 'espejo-salida');
const ORIGEN = path.join(RAIZ, 'Intranet123-Respaldo');
const DEST = path.join(RAIZ, 'github');
const SIN_SUBIR = process.argv.includes('--sin-subir');
const GH = ['C:/Program Files/GitHub CLI/gh.exe'].find(p => fs.existsSync(p)) || 'gh';
const [dueno, nombre] = REPO.split('/');
const URL_PAGINA = `https://${dueno}.github.io/${nombre}/`;

const git = (...a) => execFileSync('git', ['-C', DEST, ...a], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const gh = (...a) => execFileSync(GH, a, { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

// 1) Candado: solo se sube un respaldo completo
const paginas = fs.existsSync(path.join(ORIGEN, 'paginas')) ? fs.readdirSync(path.join(ORIGEN, 'paginas')).filter(f => f.endsWith('.html')) : [];
if (paginas.length < 400) { console.error(`⚠ El respaldo local tiene ${paginas.length} páginas: no se sube nada.`); process.exit(2); }

// 2) El repositorio debe existir (lo crea el usuario)
// La sesión de gh no se ve desde la tarea programada ni desde la terminal de la app (5 dic 2026);
// la credencial de Git de Windows (Git Credential Manager) sí. Se usa gh si hay sesión y, si no, Git.
let ghOk = false;
try { gh('auth', 'status'); ghOk = true; } catch (e) {}
const ENV_GIT = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' };
if (!SIN_SUBIR) {
  // El repositorio es público: se consulta sin credenciales
  try { execFileSync('git', ['ls-remote', `https://github.com/${REPO}.git`], { stdio: ['ignore', 'pipe', 'pipe'], env: ENV_GIT }); }
  catch (e) {
    const msg = String((e.stderr || '') + e.message);
    if (/not found|Repository not found|could not read Username|Authentication failed/i.test(msg)) {
      console.log(`GitHub: el repositorio ${REPO} no existe todavía; no se sube nada (el respaldo local sí quedó listo).`);
      process.exit(0);
    }
    console.error('GitHub: no se pudo consultar el repositorio (¿sin internet?): ' + msg.split('\n')[0]);
    process.exit(3);
  }
}

// 3) Copia limpia + ajustes para la web
fs.rmSync(DEST, { recursive: true, force: true });
fs.cpSync(ORIGEN, DEST, { recursive: true });
const META = '<meta name="robots" content="noindex, nofollow, noarchive">';
let n = 0;
(function recorrer(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) { recorrer(p); continue; }
    if (!f.name.endsWith('.html')) continue;
    const h = fs.readFileSync(p, 'utf8');
    const i = h.search(/<head[^>]*>/i);
    if (i < 0 || h.includes('name="robots"')) continue;
    const fin = h.indexOf('>', i) + 1;
    fs.writeFileSync(p, h.slice(0, fin) + META + h.slice(fin));
    n++;
  }
})(DEST);
// Portada de GitHub Pages (index.html) = ABRIR-AQUI.html
fs.copyFileSync(path.join(DEST, 'ABRIR-AQUI.html'), path.join(DEST, 'index.html'));
fs.writeFileSync(path.join(DEST, '.nojekyll'), '');
const fecha = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'long', timeStyle: 'short' });
fs.writeFileSync(path.join(DEST, 'README.md'),
  `# Respaldo de contingencia · Intranet 123 (ATC 123)\n\nCopia de **uso interno de CPC** para cuando la intranet de Google Sites no está disponible. ` +
  `La versión en línea manda: cuando vuelva el servicio, confirma en la intranet.\n\n- Abrir: ${URL_PAGINA}\n- Última actualización: ${fecha}\n` +
  `- Se regenera solo cada lunes. Para generar uno nuevo ahora: https://github.com/${REPO}/actions/workflows/respaldo.yml → **Run workflow**.\n`);
console.log(`Copia para GitHub lista: ${paginas.length} páginas, ${n} archivos HTML con "noindex".`);
if (SIN_SUBIR) { console.log('Prueba: no se subió nada. Carpeta: ' + DEST); process.exit(0); }

// 4) Un solo commit sin historial y subida forzada (el repositorio no crece semana a semana)
git('init', '-q', '-b', 'main');
git('config', 'core.autocrlf', 'false');
// Autor con el correo "noreply" de GitHub: el repositorio es público y no debe mostrar el correo personal
git('config', 'user.name', 'Respaldo automático');
git('config', 'user.email', (process.env.RESPALDO_GH_ID || '219076568') + '+' + dueno + '@users.noreply.github.com');
git('add', '-A');
git('commit', '-q', '-m', 'Respaldo del ' + fecha);
const ayudante = ghOk ? ['-c', 'credential.helper=', '-c', `credential.helper=!"${GH}" auth git-credential`] : [];
// Son ~70 MB en un solo envío: si la red se corta (pasó el 14 dic 2026, "the remote end hung up unexpectedly"), se reintenta
const RED = ['-c', 'http.version=HTTP/1.1', '-c', 'http.postBuffer=209715200'];
const ESPERAS = [60, 180, 300]; // segundos antes del 2.º, 3.er y 4.º intento
for (let intento = 1; ; intento++) {
  try {
    execFileSync('git', ['-C', DEST, ...RED, ...ayudante, 'push', '-q', '--force', `https://github.com/${REPO}.git`, 'main'],
      { stdio: ['ignore', 'inherit', 'pipe'], env: ENV_GIT });
    if (intento > 1) console.log(`GitHub: subió en el intento ${intento}.`);
    if (!fs.existsSync(path.join(__dirname, 'espejo-salida', 'FALTAN-IMAGENES.txt'))) fs.rmSync(path.join(__dirname, 'ATENCION-respaldo-con-problemas.txt'), { force: true }); // ya no hay problema pendiente
    break;
  } catch (e) {
    const detalle = String(e.stderr || e.message).trim().split(/\r?\n/).filter(Boolean).join(' / ').slice(0, 400);
    const espera = ESPERAS[intento - 1];
    const acceso = /Authentication failed|could not read Username|403|Permission/i.test(detalle);
    if (espera && !acceso) {
      console.error(`GitHub: falló el intento ${intento} (${detalle}). Se reintenta en ${espera} s.`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, espera * 1000);
      continue;
    }
    console.error(`GitHub: NO se pudo subir después de ${intento} intento(s) (${detalle}). El enlace sigue con la copia anterior. ` +
      (acceso ? 'Es un problema de acceso: abre una ventana normal de PowerShell y ejecuta "gh auth login" una vez.'
        : 'Vuelve a intentarlo con: node respaldo\\subir-github.js'));
    process.exit(3);
  }
}

// 5) Activar GitHub Pages la primera vez (solo con sesión de gh; ya quedó activado el 5 dic 2026)
if (ghOk) {
  try { gh('api', `repos/${REPO}/pages`); }
  catch (e) {
    try { gh('api', '-X', 'POST', `repos/${REPO}/pages`, '-f', 'source[branch]=main', '-f', 'source[path]=/'); console.log('GitHub Pages activado.'); }
    catch (e2) { console.log('No se pudo activar GitHub Pages solo: actívalo en Settings → Pages (rama main, carpeta /).'); }
  }
}
fs.rmSync(DEST, { recursive: true, force: true }); // la copia ya está en GitHub; no duplicar 140 MB en disco
console.log('GitHub: subido. Enlace (tarda 1–3 min en actualizarse): ' + URL_PAGINA);
