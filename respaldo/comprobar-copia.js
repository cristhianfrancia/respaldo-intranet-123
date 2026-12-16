// Candado para la corrida en GitHub: compara la copia recién hecha con la que está publicada.
// Si trae menos del 90 % de las páginas o de las imágenes, termina con error y no se publica nada.
//   node respaldo/comprobar-copia.js
const fs = require('fs'), path = require('path');
const REPO = process.env.RESPALDO_REPO || 'cristhianfrancia/respaldo-intranet-123';
const RAIZ = path.join(__dirname, 'espejo-salida', 'Intranet123-Respaldo');
const contar = (d, ext) => fs.existsSync(path.join(RAIZ, d)) ? fs.readdirSync(path.join(RAIZ, d)).filter(f => !ext || f.endsWith(ext)).length : 0;
(async () => {
  const cab = { 'User-Agent': 'respaldo-intranet' };
  if (process.env.GH_TOKEN) cab.Authorization = 'Bearer ' + process.env.GH_TOKEN;
  const r = await fetch(`https://api.github.com/repos/${REPO}/git/trees/main?recursive=1`, { headers: cab });
  if (!r.ok) throw new Error('No se pudo leer la copia publicada: HTTP ' + r.status);
  const arbol = (await r.json()).tree.map(x => x.path);
  const filas = [
    ['Páginas', contar('paginas', '.html'), arbol.filter(p => /^paginas\/.*\.html$/.test(p)).length],
    ['Imágenes', contar('assets/img'), arbol.filter(p => /^assets\/img\//.test(p)).length],
  ];
  let mal = false;
  for (const [que, nueva, publicada] of filas) {
    const bien = nueva >= publicada * 0.9 && nueva > 0;
    if (!bien) mal = true;
    console.log(`${bien ? '✓' : '✗'} ${que}: ${nueva} en la copia nueva, ${publicada} en la publicada`);
  }
  if (mal) { console.error('⚠ La copia nueva salió incompleta: no se publica y se conserva la anterior.'); process.exit(2); }
})().catch(e => { console.error(e.message); process.exit(1); });
