// Panel privado de visitas (panel.html). Se entra con correo + código; solo el correo apuntado en
// Supabase (tabla panel_duenos, ver supabase/visitas.sql en la app) recibe datos.
// OJO: los nombres de sitios, páginas y campañas los puede mandar cualquiera, así que TODO texto que viene
// de la base de datos pasa por esc() antes de pintarse.
(function () {
  'use strict';
  var raiz = document.getElementById('panel');
  if (!window.supabase) {
    raiz.innerHTML = '<p class="error">No se pudo cargar. Revisa la conexión y recarga la página.</p>';
    return;
  }
  var sb = window.supabase.createClient('https://koddsyiellxgdfhfmfqz.supabase.co', 'sb_publishable_j7f-vceUGS36pXBTp8EIHw_sZw7ZB9a');
  var dias = 30;
  var ultimo = null; // último resumen pintado (para redibujar el gráfico al girar el teléfono)
  var activo = -1;   // día señalado en el gráfico

  var numero = new Intl.NumberFormat('es-US');
  function n(x) { return numero.format(Number(x) || 0); }
  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---------- Nombres fáciles ----------
  var FUENTES = {
    directo: 'Directo (sin sitio de origen)', instagram: 'Instagram', facebook: 'Facebook', google: 'Google',
    bing: 'Bing', duckduckgo: 'DuckDuckGo', yahoo: 'Yahoo', x: 'X (Twitter)', tiktok: 'TikTok',
    youtube: 'YouTube', whatsapp: 'WhatsApp', 'app store': 'App Store', reddit: 'Reddit',
  };
  var PAGINAS = {
    '/': 'Portada', '/index.html': 'Portada', '/bote.html': 'QR del letrero', '/comunidad.html': 'Comunidad',
    '/vivo.html': 'Posición en vivo', '/soporte.html': 'Soporte', '/privacidad.html': 'Privacidad',
  };
  var ZONAS = {
    'America/New_York': 'EE. UU. Este', 'America/Detroit': 'EE. UU. Este', 'America/Chicago': 'EE. UU. Centro',
    'America/Denver': 'EE. UU. Montaña', 'America/Phoenix': 'Arizona', 'America/Los_Angeles': 'EE. UU. Pacífico',
    'America/Anchorage': 'Alaska', 'Pacific/Honolulu': 'Hawái', 'America/Puerto_Rico': 'Puerto Rico',
  };
  var APARATOS = { telefono: 'Teléfono', tableta: 'Tableta', computadora: 'Computadora' };
  var SIN = '(sin dato)';

  function nombreFuente(f, origen) {
    if (f === SIN) return origen === 'app' ? 'Abrieron la app directo' : 'Sin dato';
    return FUENTES[f] || f;
  }
  function nombreZona(z) {
    if (z === SIN) return 'Sin dato';
    return ZONAS[z] || String(z).split('/').pop().replace(/_/g, ' ');
  }
  function nombrePais(c) {
    if (c === SIN) return 'Sin dato';
    if (c === 'US') return 'EE. UU.';
    try { return new Intl.DisplayNames(['es'], { type: 'region' }).of(c) || c; } catch (e) { return c; }
  }
  function nombreIdioma(i) {
    if (i === SIN) return 'Sin dato';
    var base = String(i).slice(0, 2).toLowerCase();
    var nombre = base === 'es' ? 'Español' : base === 'en' ? 'Inglés' : null;
    if (!nombre) { try { nombre = new Intl.DisplayNames(['es'], { type: 'language' }).of(base); } catch (e) { nombre = null; } }
    return (nombre ? nombre + ' · ' : '') + i;
  }
  function nombreDia(d, corto) {
    var p = String(d).split('-').map(Number);
    var f = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    return f.toLocaleDateString('es-US', corto
      ? { day: 'numeric', month: 'short', timeZone: 'UTC' }
      : { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  }

  // ---------- Pantallas ----------
  function cabecera(conSalir) {
    return '<div class="cab"><div><h1>Panel de visitas</h1><small>NautikNav · solo tú lo ves</small></div>' +
      (conSalir ? '<button class="boton secundario" id="salir" type="button" style="min-height:44px">Salir</button>' : '') +
      '</div>';
  }
  function ponerSalir() {
    var b = document.getElementById('salir');
    if (b) b.addEventListener('click', async function () { await sb.auth.signOut(); pantallaEntrar(); });
  }

  function pantallaEntrar(mensaje) {
    raiz.innerHTML = cabecera(false) +
      '<div class="caja rejilla" style="max-width:460px"><h2>Entrar</h2>' +
      '<p class="aviso">Te mandamos un código a tu correo.</p>' +
      '<form id="f-correo" class="rejilla" novalidate><div class="campo"><label for="correo">Tu correo</label>' +
      '<input id="correo" type="email" autocomplete="email" inputmode="email" required></div>' +
      '<button class="boton" type="submit">Mandarme un código</button></form>' +
      (mensaje ? '<p class="error">' + esc(mensaje) + '</p>' : '') + '</div>';
    document.getElementById('f-correo').addEventListener('submit', async function (e) {
      e.preventDefault();
      var correo = document.getElementById('correo').value.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) { pantallaEntrar('Escribe un correo completo, por ejemplo nombre@correo.com.'); return; }
      var boton = this.querySelector('button');
      boton.disabled = true; boton.textContent = 'Mandando…';
      var r = await sb.auth.signInWithOtp({ email: correo, options: { shouldCreateUser: true } });
      if (r.error) { pantallaEntrar('No se pudo mandar el código: ' + r.error.message); return; }
      pantallaCodigo(correo);
    });
  }

  function pantallaCodigo(correo, mensaje) {
    raiz.innerHTML = cabecera(false) +
      '<div class="caja rejilla" style="max-width:460px"><h2>Escribe el código</h2>' +
      '<p class="aviso">Lo mandamos a ' + esc(correo) + '. Mira también en correo no deseado.</p>' +
      '<form id="f-codigo" class="rejilla" novalidate><div class="campo"><label for="codigo">Código</label>' +
      '<input id="codigo" autocomplete="one-time-code" inputmode="numeric" required></div>' +
      '<button class="boton" type="submit">Entrar</button>' +
      '<button class="boton secundario" type="button" id="otro">Usar otro correo</button></form>' +
      (mensaje ? '<p class="error">' + esc(mensaje) + '</p>' : '') + '</div>';
    document.getElementById('otro').addEventListener('click', function () { pantallaEntrar(); });
    document.getElementById('f-codigo').addEventListener('submit', async function (e) {
      e.preventDefault();
      var boton = this.querySelector('button[type="submit"]');
      boton.disabled = true; boton.textContent = 'Entrando…';
      var r = await sb.auth.verifyOtp({ email: correo, token: document.getElementById('codigo').value.trim(), type: 'email' });
      if (r.error) { pantallaCodigo(correo, 'Ese código no sirve o ya caducó. Pide otro si hace falta.'); return; }
      cargar();
    });
  }

  function pantallaMensaje(titulo, texto, conReintentar) {
    raiz.innerHTML = cabecera(true) + '<div class="caja rejilla" style="max-width:520px"><h2>' + esc(titulo) + '</h2>' +
      '<p class="aviso">' + esc(texto) + '</p>' +
      (conReintentar ? '<button class="boton" type="button" id="reintentar">Reintentar</button>' : '') + '</div>';
    ponerSalir();
    var b = document.getElementById('reintentar');
    if (b) b.addEventListener('click', cargar);
  }

  async function cargar() {
    var hueco = document.getElementById('contenido');
    if (hueco) hueco.setAttribute('aria-busy', 'true');
    else raiz.innerHTML = cabecera(true) + '<p class="aviso">Cargando…</p>';
    var r = await sb.rpc('panel_visitas', { dias: dias });
    if (r.error) {
      var m = String(r.error.message || '');
      if (r.error.code === '42501' || /no_autorizado/.test(m)) {
        pantallaMensaje('Sin permiso', 'Este correo no tiene permiso para ver el panel. Entra con el correo que pusiste en visitas.sql.', false);
      } else if (r.error.code === 'PGRST202' || /could not find the function/i.test(m)) {
        pantallaMensaje('Falta un paso', 'Todavía no se ha corrido visitas.sql en Supabase. Córrelo y vuelve a esta página.', true);
      } else {
        pantallaMensaje('No se pudo cargar', 'Revisa la conexión y toca Reintentar.', true);
      }
      return;
    }
    try { localStorage.setItem('nn_no_contar', '1'); } catch (e) { /* sin almacenamiento: no pasa nada */ }
    pintarPanel(r.data);
  }

  // ---------- El panel ----------
  function pildoras() {
    return '<div class="pildoras" role="group" aria-label="Días">' + [7, 30, 90].map(function (d) {
      return '<button class="pildora" type="button" data-dias="' + d + '" aria-pressed="' + (d === dias) + '">' + d + ' días</button>';
    }).join('') + '</div>';
  }

  function cifra(color, rotulo, total, nuevas, textoNuevas) {
    return '<div class="cifra"><div class="rotulo"><i class="punto" aria-hidden="true" style="background:var(' + color + ')"></i>' +
      rotulo + '</div><div class="num">' + n(total) + '</div><div class="sub">' + n(nuevas) + ' ' + textoNuevas + '</div></div>';
  }

  function lista(titulo, nota, filas, etiqueta, color) {
    var max = filas.reduce(function (m, f) { return Math.max(m, Number(f.n) || 0); }, 0) || 1;
    var cuerpo = filas.length
      ? '<ul class="barras" aria-label="' + esc(titulo) + '">' + filas.map(function (f) {
          var nombre = etiqueta(f);
          return '<li><span class="nombre" title="' + esc(nombre) + '">' + esc(nombre) + '</span><span class="valor">' + n(f.n) + '</span>' +
            '<span class="pista" aria-hidden="true"><span class="lleno" style="display:block;width:' + ((Number(f.n) || 0) / max * 100).toFixed(1) +
            '%;background:var(' + color + ')"></span></span></li>';
        }).join('') + '</ul>'
      : '<p class="vacio">Sin datos en estos días.</p>';
    return '<section class="caja"><h2>' + esc(titulo) + '</h2>' + (nota ? '<p class="nota">' + esc(nota) + '</p>' : '') + cuerpo + '</section>';
  }

  function pintarPanel(r) {
    ultimo = r;
    activo = -1;
    var total = r.total || { web: 0, app: 0 };
    var nuevas = r.nuevas || { web: 0, app: 0 };
    var vacio = (Number(total.web) || 0) + (Number(total.app) || 0) === 0;
    var fuentes = r.fuentes || [];
    var porDia = r.por_dia || [];

    var html = cabecera(true) + pildoras() + '<div class="rejilla" id="contenido">' +
      '<section class="caja cifras" aria-label="Totales de ' + n(r.dias) + ' días">' +
      cifra('--web', 'Web · visitas', total.web, nuevas.web, 'nuevas') +
      cifra('--app', 'App · aperturas', total.app, nuevas.app, 'por primera vez') + '</section>';

    if (vacio) {
      html += '<section class="caja"><p class="vacio">Aún no hay visitas en estos días.</p></section>';
    } else {
      html += '<section class="caja"><h2>Cada día</h2><p class="nota">Toca o pasa el dedo por el gráfico para ver cada día.</p>' +
        '<div class="leyenda"><span><i class="punto" aria-hidden="true" style="background:var(--web)"></i>Web</span>' +
        '<span><i class="punto" aria-hidden="true" style="background:var(--app)"></i>App</span></div>' +
        '<div class="grafico" id="grafico" tabindex="0" role="img" aria-label="Visitas por día, últimos ' + n(r.dias) +
        ' días: web ' + n(total.web) + ', app ' + n(total.app) + '. Usa las flechas para recorrer los días."></div>' +
        '<details><summary>Ver como tabla</summary><table><thead><tr><th>Día</th><th>Web</th><th>App</th></tr></thead><tbody>' +
        porDia.slice().reverse().map(function (d) {
          return '<tr><td>' + esc(nombreDia(d.dia)) + '</td><td>' + n(d.web) + '</td><td>' + n(d.app) + '</td></tr>';
        }).join('') + '</tbody></table></details></section>';

      html += '<div class="rejilla dos">' +
        lista('De dónde vienen · web', 'El sitio o anuncio que trajo cada visita.',
          fuentes.filter(function (f) { return f.origen === 'web'; }), function (f) { return nombreFuente(f.fuente, 'web'); }, '--web') +
        lista('De dónde vienen · app', 'Solo se sabe si la abrieron desde un enlace con utm_source.',
          fuentes.filter(function (f) { return f.origen === 'app'; }), function (f) { return nombreFuente(f.fuente, 'app'); }, '--app') +
        ((r.campanas || []).length ? lista('Campañas', 'Enlaces con utm_campaign, por ejemplo tus anuncios.', r.campanas, function (f) { return f.campana; }, '--web') : '') +
        lista('Zona', 'Aproximada, por la hora del teléfono o la computadora.', r.zonas || [], function (f) { return nombreZona(f.zona); }, '--mixto') +
        lista('País · app', 'El país puesto en el teléfono.', r.paises || [], function (f) { return nombrePais(f.pais); }, '--app') +
        lista('Aparato · web', '', r.aparatos || [], function (f) { return APARATOS[f.aparato] || f.aparato; }, '--web') +
        lista('Página de llegada · web', '', r.paginas || [], function (f) { return PAGINAS[f.pagina] || f.pagina; }, '--web') +
        lista('Idioma', '', r.idiomas || [], function (f) { return nombreIdioma(f.idioma); }, '--mixto') +
        lista('Versión de la app', '', r.versiones || [], function (f) { return f.version === SIN ? 'Sin dato' : f.version; }, '--app') +
        '</div>';
    }

    html += '<section class="caja"><h2>Descargas de la app</h2><p class="nota">Cuánta gente la bajó y desde dónde ' +
      '(búsqueda en la App Store, páginas web u otras apps) lo muestra Apple.</p>' +
      '<a class="enlace" href="https://appstoreconnect.apple.com/analytics" target="_blank" rel="noopener">Abrir App Store Connect → Analíticas</a></section>' +
      '<p class="aviso">Los días se cuentan con la hora de Florida. Las visitas desde este navegador no se cuentan.</p></div>';

    raiz.innerHTML = html;
    ponerSalir();
    raiz.querySelectorAll('.pildora').forEach(function (b) {
      b.addEventListener('click', function () { dias = Number(b.dataset.dias); cargar(); });
    });
    if (!vacio) prepararGrafico(porDia);
  }

  // ---------- Gráfico de cada día: columnas apiladas (web abajo, app arriba) ----------
  var NS = 'http://www.w3.org/2000/svg';
  var IZQ = 36, ABAJO = 22, ARRIBA = 8, ALTO = 200;

  function tope(max) {
    if (max <= 4) return 4;
    var p = Math.pow(10, Math.floor(Math.log10(max)));
    var pasos = [1, 2, 2.5, 5, 10];
    for (var i = 0; i < pasos.length; i++) if (pasos[i] * p >= max) return pasos[i] * p;
    return 10 * p;
  }
  // Rectángulo con las esquinas de arriba redondeadas (el extremo de la columna).
  function puntaRedonda(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h));
    return 'M' + x + ',' + (y + h) + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y +
      'H' + (x + w - r) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + (y + h) + 'Z';
  }
  function el(nombre, atributos, texto) {
    var e = document.createElementNS(NS, nombre);
    for (var k in atributos) e.setAttribute(k, atributos[k]);
    if (texto != null) e.textContent = texto;
    return e;
  }

  function prepararGrafico(porDia) {
    var caja = document.getElementById('grafico');
    if (!caja || !porDia.length) return;
    dibujar(caja, porDia);
    var medida = function (ev) {
      var g = caja._g;
      var x = ev.clientX - caja.getBoundingClientRect().left;
      var i = Math.floor((x - IZQ) / g.paso);
      señalar(caja, porDia, Math.max(0, Math.min(porDia.length - 1, i)));
    };
    caja.addEventListener('pointermove', medida);
    caja.addEventListener('pointerdown', medida);
    caja.addEventListener('pointerleave', function (ev) { if (ev.pointerType === 'mouse') señalar(caja, porDia, -1); });
    caja.addEventListener('focus', function () { if (activo < 0) señalar(caja, porDia, porDia.length - 1); });
    caja.addEventListener('blur', function () { señalar(caja, porDia, -1); });
    caja.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
        ev.preventDefault();
        var i = activo < 0 ? porDia.length - 1 : activo + (ev.key === 'ArrowLeft' ? -1 : 1);
        señalar(caja, porDia, Math.max(0, Math.min(porDia.length - 1, i)));
      }
    });
  }

  function dibujar(caja, porDia) {
    var ancho = caja.clientWidth || 320;
    var plotW = ancho - IZQ - 4, plotH = ALTO - ARRIBA - ABAJO, base = ARRIBA + plotH;
    var max = tope(porDia.reduce(function (m, d) { return Math.max(m, (Number(d.web) || 0) + (Number(d.app) || 0)); }, 0));
    var paso = plotW / porDia.length;
    var hueco = paso >= 6 ? 2 : paso >= 3 ? 1 : 0;
    var bw = Math.max(1, paso - hueco);
    caja._g = { paso: paso, bw: bw, ancho: ancho };

    var svg = el('svg', { viewBox: '0 0 ' + ancho + ' ' + ALTO, 'aria-hidden': 'true' });
    var banda = el('rect', { y: ARRIBA, width: paso, height: plotH, fill: 'rgba(255,255,255,0.07)', visibility: 'hidden', id: 'banda' });
    svg.appendChild(banda);
    [0, max / 2, max].forEach(function (v) {
      var y = base - (v / max) * plotH;
      svg.appendChild(el('line', { x1: IZQ, x2: ancho - 4, y1: y, y2: y, stroke: 'rgba(255,255,255,0.12)', 'stroke-width': 1 }));
      svg.appendChild(el('text', { x: IZQ - 6, y: y + 4, 'text-anchor': 'end', fill: 'var(--t2)', 'font-size': 11 }, n(v)));
    });
    porDia.forEach(function (d, i) {
      var x = IZQ + i * paso + hueco / 2;
      var web = Number(d.web) || 0, app = Number(d.app) || 0;
      var hw = web / max * plotH, ha = app / max * plotH;
      if (web > 0) {
        var arribaWeb = app === 0;
        svg.appendChild(el('path', { d: arribaWeb ? puntaRedonda(x, base - hw, bw, hw, 4) : 'M' + x + ',' + base + 'V' + (base - hw) + 'H' + (x + bw) + 'V' + base + 'Z', fill: 'var(--web)' }));
      }
      if (app > 0) {
        var separa = web > 0 ? 2 : 0;
        var alto = Math.max(1, ha - separa);
        svg.appendChild(el('path', { d: puntaRedonda(x, base - hw - separa - alto, bw, alto, 4), fill: 'var(--app)' }));
      }
    });
    var medio = Math.floor((porDia.length - 1) / 2);
    [[0, 'start'], [medio, 'middle'], [porDia.length - 1, 'end']].forEach(function (p, k, todos) {
      if (k > 0 && p[0] === todos[k - 1][0]) return;
      var x = IZQ + p[0] * paso + paso / 2;
      if (p[1] === 'start') x = IZQ; else if (p[1] === 'end') x = ancho - 4;
      svg.appendChild(el('text', { x: x, y: ALTO - 6, 'text-anchor': p[1], fill: 'var(--t2)', 'font-size': 11 }, nombreDia(porDia[p[0]].dia, true)));
    });
    var globo = document.createElement('div');
    globo.className = 'globo'; globo.id = 'globo'; globo.hidden = true;
    caja.replaceChildren(svg, globo);
    if (activo >= 0) señalar(caja, porDia, activo);
  }

  function señalar(caja, porDia, i) {
    activo = i;
    var banda = caja.querySelector('#banda'), globo = caja.querySelector('#globo'), g = caja._g;
    if (!banda || !globo) return;
    if (i < 0) { banda.setAttribute('visibility', 'hidden'); globo.hidden = true; return; }
    var d = porDia[i];
    banda.setAttribute('x', IZQ + i * g.paso);
    banda.setAttribute('visibility', 'visible');
    globo.innerHTML = '<b>' + esc(nombreDia(d.dia)) + '</b>Web ' + n(d.web) + ' · App ' + n(d.app);
    globo.hidden = false;
    var centro = IZQ + i * g.paso + g.paso / 2;
    var w = globo.offsetWidth;
    globo.style.left = Math.max(0, Math.min(g.ancho - w, centro - w / 2)) + 'px';
  }

  var espera = null;
  window.addEventListener('resize', function () {
    clearTimeout(espera);
    espera = setTimeout(function () {
      var caja = document.getElementById('grafico');
      if (caja && ultimo) dibujar(caja, ultimo.por_dia || []);
    }, 150);
  });

  // Para revisar el diseño con datos de ejemplo desde las herramientas del navegador.
  window.pintarPanel = pintarPanel;

  sb.auth.getSession().then(function (r) {
    if (r.data && r.data.session) cargar(); else pantallaEntrar();
  }, function () { pantallaEntrar(); });
})();
