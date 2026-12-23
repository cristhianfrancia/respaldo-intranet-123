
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
  av.innerHTML = '📦 Respaldo sin conexión · 22 de diciembre de 2026 a las 8:08 p. m. <a href="buscar.html">🔎 Buscar en todo</a><button class="x" title="Ocultar">✕</button>';
  av.querySelector('.x').onclick = function(){ av.remove(); };
  document.body.appendChild(av);
})();
