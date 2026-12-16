// Cuenta las llegadas a nautiknav.com para el panel privado del dueño (panel.html).
// Una "llegada" es la primera página de cada visita: así siempre se sabe de dónde vino la persona.
// Se manda sin esperar respuesta y nunca da error. No se guarda IP, nombre, correo ni nada que diga quién es.
// No cuenta: la computadora del que programa (localhost), robots, al dueño (cuando entra al panel), ni
// las demás páginas de la misma visita.
(function () {
  var URL_RPC = 'https://koddsyiellxgdfhfmfqz.supabase.co/rest/v1/rpc/registrar_visita';
  // Clave pública a propósito (la misma de comunidad.html): la seguridad la pone la base de datos.
  var CLAVE = 'sb_publishable_j7f-vceUGS36pXBTp8EIHw_sZw7ZB9a';

  // Nombres fáciles para los sitios más comunes (el resto sale con su dominio).
  var NOMBRES = [
    [/(^|\.)instagram\.com$/, 'instagram'],
    [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, 'facebook'],
    [/(^|\.)google\.[a-z.]+$/, 'google'],
    [/(^|\.)bing\.com$/, 'bing'],
    [/(^|\.)duckduckgo\.com$/, 'duckduckgo'],
    [/(^|\.)yahoo\.[a-z.]+$/, 'yahoo'],
    [/^(t\.co|x\.com|twitter\.com|mobile\.twitter\.com)$/, 'x'],
    [/(^|\.)tiktok\.com$/, 'tiktok'],
    [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
    [/(^|\.)(whatsapp\.com|wa\.me)$/, 'whatsapp'],
    [/^apps\.apple\.com$/, 'app store'],
    [/(^|\.)reddit\.com$/, 'reddit'],
  ];

  function parametro(url, nombre) {
    try {
      var v = new URL(url).searchParams.get(nombre);
      return v && v.trim() ? v.trim().toLowerCase() : null;
    } catch (e) {
      return null;
    }
  }

  function fuenteDe(referrer, url) {
    var utm = parametro(url, 'utm_source');
    if (utm) return utm.slice(0, 40);
    var host = '';
    try { host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { host = ''; }
    if (!host || /(^|\.)nautiknav\.com$/.test(host)) return 'directo';
    for (var i = 0; i < NOMBRES.length; i++) if (NOMBRES[i][0].test(host)) return NOMBRES[i][1];
    return host.slice(0, 40);
  }

  function aparatoDe(ancho, tactil) {
    if (tactil && ancho < 768) return 'telefono';
    if (tactil && ancho < 1200) return 'tableta';
    return 'computadora';
  }

  function datosLlegada(o) {
    var pagina = null;
    try { pagina = new URL(o.url).pathname; } catch (e) { pagina = null; }
    var campana = parametro(o.url, 'utm_campaign');
    return {
      origen: 'web',
      pagina: pagina,
      fuente: fuenteDe(o.referrer, o.url),
      campana: campana ? campana.slice(0, 60) : null,
      idioma: o.idioma ? String(o.idioma).slice(0, 12) : null,
      aparato: aparatoDe(o.ancho || 0, !!o.tactil),
      zona: o.zona ? String(o.zona).slice(0, 40) : null,
      nueva: !!o.nueva,
    };
  }

  // Leer y escribir en el almacenamiento del navegador sin fallar si está bloqueado (Safari privado).
  function leer(almacen, clave) {
    try { return almacen.getItem(clave); } catch (e) { return null; }
  }
  function escribir(almacen, clave, valor) {
    try { almacen.setItem(clave, valor); return true; } catch (e) { return false; }
  }

  function contar(g) {
    try {
      if (!/^(www\.)?nautiknav\.com$/.test(g.location.hostname)) return;
      var nav = g.navigator || {};
      if (nav.webdriver || /bot|crawl|spider|preview|lighthouse/i.test(nav.userAgent || '')) return;
      if (leer(g.localStorage, 'nn_no_contar') === '1') return;
      if (leer(g.sessionStorage, 'nn_llegada')) return;
      escribir(g.sessionStorage, 'nn_llegada', '1');
      var nueva = leer(g.localStorage, 'nn_visto') === null && escribir(g.localStorage, 'nn_visto', '1');
      var zona = null;
      try { zona = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { zona = null; }
      var pantalla = g.screen || {};
      var datos = datosLlegada({
        url: g.location.href,
        referrer: (g.document && g.document.referrer) || '',
        idioma: nav.language,
        ancho: Math.min(pantalla.width || 0, pantalla.height || pantalla.width || 0),
        tactil: !!(g.matchMedia && g.matchMedia('(pointer: coarse)').matches),
        zona: zona,
        nueva: nueva,
      });
      g.fetch(URL_RPC, {
        method: 'POST',
        keepalive: true,
        headers: { apikey: CLAVE, 'Content-Type': 'application/json' },
        body: JSON.stringify({ datos: datos }),
      }).catch(function () {});
    } catch (e) {
      // Contar nunca debe romper la página.
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { fuenteDe: fuenteDe, aparatoDe: aparatoDe, datosLlegada: datosLlegada, contar: contar };
  } else if (typeof window !== 'undefined') {
    contar(window);
  }
})();
