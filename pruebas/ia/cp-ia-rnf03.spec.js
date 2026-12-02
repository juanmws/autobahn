// cp-ia-rnf03.spec.js
// CP-IA-RNF03: prueba no funcional de accesibilidad de Autobahn (RNF-03, WCAG 2.1 AA).
//
// Ejecución: BASE=http://localhost:3400 npx playwright test cp-ia-rnf03.spec.js
// Evidencia: npx playwright show-report (cada escenario adjunta un JSON con sus mediciones).
//
// Solo usa @playwright/test. El DOM y los estilos calculados se leen con page.evaluate y
// los nombres accesibles se obtienen con los localizadores por rol de Playwright.

const { test, expect } = require('@playwright/test');

const BASE = (process.env.BASE || 'http://localhost:3400').replace(/\/+$/, '');

const PAGINAS = [
  { nombre: 'Inicio', ruta: '/' },
  { nombre: 'Catálogo', ruta: '/catalogo' },
  { nombre: 'Catálogo de BMW usados', ruta: '/catalogo?marca=BMW&condicion=usado' },
  { nombre: 'Ficha del Porsche Cayenne Diesel', ruta: '/autos/10', fotoDelAuto: /cayenne/i },
  { nombre: 'Calculadora de financiamiento', ruta: '/autos/10/financiamiento?abono=8000&plazo=48', conFormulario: true },
  { nombre: 'Iniciar sesión', ruta: '/iniciar-sesion', conFormulario: true },
  { nombre: 'Crear cuenta', ruta: '/crear-cuenta', conFormulario: true },
];

// Tamaños de pantalla que Lighthouse usa por defecto en móvil y en escritorio.
const VISTAS = [
  { nombre: 'móvil', tamano: { width: 412, height: 823 } },
  { nombre: 'escritorio', tamano: { width: 1350, height: 940 } },
];

// WCAG 2.1, criterio 1.4.3 (AA): texto normal y texto grande.
const MINIMOS = { normal: 4.5, grande: 3 };

/* Utilidades que corren en Node */

/**
 * Abre cada página en cada vista dentro de un test.step y ejecuta la verificación.
 * Los fallos se registran con expect.soft para que una página no oculte los fallos de otra.
 */
async function recorrerPaginas(page, verificar) {
  for (const vista of VISTAS) {
    await page.setViewportSize(vista.tamano);
    for (const pagina of PAGINAS) {
      const donde = `${pagina.ruta} [${vista.nombre}]`;
      await test.step(`${pagina.nombre} (${vista.nombre})`, async () => {
        const respuesta = await page.goto(BASE + pagina.ruta, { waitUntil: 'load' });
        const cargo = Boolean(respuesta && respuesta.ok());
        expect
          .soft(cargo, `${donde}: debe responder 2xx (recibió ${respuesta ? respuesta.status() : 'nada'})`)
          .toBe(true);
        if (!cargo) return;
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        await verificar({ pagina, vista, donde });
      });
    }
  }
}

/**
 * Devuelve los elementos con el rol indicado cuyo nombre accesible está vacío.
 * Marca con un atributo los que sí tienen nombre según Playwright y devuelve el resto.
 * Los elementos ocultos para las tecnologías de apoyo se ignoran.
 */
async function sinNombreAccesible(page, rol) {
  const marca = `data-qa-nombre-${rol}`;
  await page
    .getByRole(rol, { name: /\S/ })
    .evaluateAll((elementos, atributo) => elementos.forEach((e) => e.setAttribute(atributo, '')), marca);
  return page.getByRole(rol).evaluateAll(
    (elementos, atributo) =>
      elementos
        // Playwright puede exponer un <svg> sin role como img; Lighthouse solo exige
        // nombre al svg con role="img" (los íconos decorativos no cuentan).
        .filter((e) => !e.hasAttribute(atributo) && !(e.localName === 'svg' && !e.hasAttribute('role')))
        .map((e) => e.outerHTML.replace(/\s+/g, ' ').slice(0, 160)),
    marca,
  );
}

/** Revisa la etiqueta meta viewport con el mismo criterio de Lighthouse. */
function problemasViewport(contenido) {
  if (!contenido) return [];
  const valores = {};
  for (const parte of contenido.split(/[,;]/)) {
    const [clave, valor = ''] = parte.split('=').map((s) => s.trim().toLowerCase());
    if (clave) valores[clave] = valor;
  }
  const problemas = [];
  if (['no', '0'].includes(valores['user-scalable'])) {
    problemas.push(`user-scalable=${valores['user-scalable']} impide ampliar la página`);
  }
  const escalaMaxima = parseFloat(valores['maximum-scale']);
  if (!Number.isNaN(escalaMaxima) && escalaMaxima < 5) {
    problemas.push(`maximum-scale=${valores['maximum-scale']} limita el zoom (Lighthouse exige 5 o más)`);
  }
  return problemas;
}

async function adjuntar(testInfo, nombre, datos) {
  await testInfo.attach(`${nombre}.json`, {
    body: JSON.stringify(datos, null, 2),
    contentType: 'application/json',
  });
}

/* Funciones que corren dentro de la página (page.evaluate). No usan variables de este archivo. */

function auditarDocumento() {
  const lang = (document.documentElement.getAttribute('lang') || '').trim();
  let idioma = '';
  try {
    idioma = Intl.getCanonicalLocales(lang)[0] || '';
  } catch {
    idioma = '';
  }
  const viewport = document.querySelector('meta[name="viewport"]');
  return {
    lang,
    idioma,
    titulo: document.title.replace(/\s+/g, ' ').trim(),
    viewport: viewport ? viewport.getAttribute('content') || '' : null,
  };
}

/**
 * Mide la razón de contraste de WCAG 2.1 entre cada texto visible y su fondo efectivo.
 * El fondo se obtiene de las capas que hay bajo el texto (document.elementsFromPoint),
 * componiendo los background-color con transparencia hasta llegar a una capa opaca.
 */
function auditarContraste(minimos) {
  const resultado = { textosMedidos: 0, razonMinima: null, fallas: [], revisionManual: [] };
  let minima = Infinity;

  // Convierte cualquier color CSS calculado en { r, g, b, a }.
  const lienzo = document.createElement('canvas');
  lienzo.width = 1;
  lienzo.height = 1;
  const ctx = lienzo.getContext('2d', { willReadFrequently: true });
  const memoria = new Map();
  function aRgba(css) {
    if (memoria.has(css)) return memoria.get(css);
    let color;
    const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/i.exec(css);
    if (m) {
      const alfa = m[4] === undefined ? 1 : Number(m[4]) / (m[5] ? 100 : 1);
      color = { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: alfa };
    } else {
      // Formatos como oklch() o color-mix(): el lienzo los convierte a sRGB.
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = 'rgba(0, 0, 0, 0)';
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      color = { r, g, b, a: a / 255 };
    }
    memoria.set(css, color);
    return color;
  }

  // Composición alfa de "arriba" sobre un color opaco "abajo".
  const sobre = (arriba, abajo) => ({
    r: arriba.r * arriba.a + abajo.r * (1 - arriba.a),
    g: arriba.g * arriba.a + abajo.g * (1 - arriba.a),
    b: arriba.b * arriba.a + abajo.b * (1 - arriba.a),
    a: 1,
  });

  // Luminancia relativa y razón de contraste, tal como las define WCAG 2.1.
  function luminancia({ r, g, b }) {
    const lineal = (v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * lineal(r) + 0.7152 * lineal(g) + 0.0722 * lineal(b);
  }
  function razonDeContraste(c1, c2) {
    const l1 = luminancia(c1);
    const l2 = luminancia(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  const hex = ({ r, g, b }) =>
    '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();

  function describir(el) {
    const partes = [];
    for (let e = el; e && e.localName !== 'body' && partes.length < 3; e = e.parentElement) {
      if (e.id) {
        partes.unshift(`${e.localName}#${e.id}`);
        break;
      }
      partes.unshift(e.localName + [...e.classList].slice(0, 2).map((c) => `.${c}`).join(''));
    }
    return partes.join(' > ') || el.localName;
  }

  function visible(el) {
    if (
      typeof el.checkVisibility === 'function' &&
      !el.checkVisibility({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true })
    ) {
      return false;
    }
    const caja = el.getBoundingClientRect();
    return caja.width > 1 && caja.height > 1; // descarta textos solo para lectores de pantalla
  }
  const enVentana = (r) => r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  // WCAG exime del contraste a los componentes inactivos.
  const inactivo = (el) => el.closest(':disabled, [aria-disabled="true"]') !== null;
  const llevarAVista = (el) => el.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });

  const MEDIOS = new Set(['img', 'picture', 'video', 'canvas', 'svg', 'iframe', 'object', 'embed']);
  function fondoEfectivo(el, x, y) {
    let pila = document.elementsFromPoint(x, y);
    const posicion = pila.indexOf(el);
    if (posicion >= 0) {
      pila = pila.slice(posicion); // el elemento y todo lo que está pintado debajo de él
    } else if (getComputedStyle(el).pointerEvents === 'none') {
      pila = [];
      for (let e = el; e; e = e.parentElement) pila.push(e);
    } else {
      return { oculto: true }; // recortado por un contenedor, por ejemplo un menú cerrado
    }
    const capas = [];
    for (const e of pila) {
      if (e !== el && MEDIOS.has(e.localName)) return { motivo: `texto sobre <${e.localName}>` };
      const estilo = getComputedStyle(e);
      if (estilo.backgroundImage !== 'none') return { motivo: `imagen o degradado de fondo en ${describir(e)}` };
      const color = aRgba(estilo.backgroundColor);
      if (color.a > 0) capas.push(color);
      if (color.a >= 1) break;
    }
    let fondo = { r: 255, g: 255, b: 255, a: 1 }; // lienzo blanco del navegador
    for (const capa of capas.reverse()) fondo = sobre(capa, fondo);
    return { fondo };
  }

  function medir(el, texto, colorCss, estilo, caja, opacidadPropia = 1) {
    const x = Math.min(Math.max(caja.left + caja.width / 2, 0), innerWidth - 1);
    const y = Math.min(Math.max(caja.top + caja.height / 2, 0), innerHeight - 1);
    const capa = fondoEfectivo(el, x, y);
    if (capa.oculto) return;
    const muestra = texto.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (capa.motivo) {
      resultado.revisionManual.push({ elemento: describir(el), texto: muestra, motivo: capa.motivo });
      return;
    }
    let opacidad = opacidadPropia;
    for (let e = el; e; e = e.parentElement) opacidad *= Number(getComputedStyle(e).opacity);
    const color = aRgba(colorCss);
    if (color.a * opacidad === 0) {
      resultado.revisionManual.push({
        elemento: describir(el),
        texto: muestra,
        motivo: 'texto transparente (posible texto con degradado)',
      });
      return;
    }
    const frente = sobre({ ...color, a: color.a * opacidad }, capa.fondo);
    const tamano = parseFloat(estilo.fontSize);
    const peso = parseInt(estilo.fontWeight, 10) || 400;
    const esGrande = tamano >= 24 || (tamano >= 18.66 && peso >= 700);
    const minimo = esGrande ? minimos.grande : minimos.normal;
    const razon = razonDeContraste(frente, capa.fondo);
    resultado.textosMedidos += 1;
    minima = Math.min(minima, razon);
    if (razon < minimo) {
      resultado.fallas.push({
        elemento: describir(el),
        texto: muestra,
        color: hex(frente),
        fondo: hex(capa.fondo),
        razon: Math.floor(razon * 100) / 100,
        minimo,
        letra: `${tamano}px, peso ${peso}`,
      });
    }
  }

  // 1. Texto propio de cada elemento (nodos de texto hijos directos).
  const OMITIR = new Set(['script', 'style', 'noscript', 'template', 'select', 'option', 'optgroup', 'textarea']);
  const rango = document.createRange();
  for (const el of document.body.querySelectorAll('*')) {
    if (OMITIR.has(el.localName) || el.closest('svg') || inactivo(el)) continue;
    const nodos = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.nodeValue.trim() !== '');
    if (nodos.length === 0 || !visible(el)) continue;
    llevarAVista(el);
    let linea;
    for (const n of nodos) {
      rango.selectNodeContents(n);
      linea = [...rango.getClientRects()].find((r) => r.width > 1 && r.height > 1);
      if (linea) break;
    }
    if (!linea || !enVentana(linea)) continue;
    const estilo = getComputedStyle(el);
    const relleno = estilo.getPropertyValue('-webkit-text-fill-color');
    medir(el, nodos.map((n) => n.nodeValue).join(' '), relleno || estilo.color, estilo, linea);
  }

  // 2. Valores de los campos, texto de los input tipo botón y placeholder.
  const CAMPOS_DE_TEXTO = new Set(['text', 'email', 'password', 'search', 'tel', 'url', 'number', 'date', 'datetime-local', 'month', 'time', 'week']);
  const TIPOS_BOTON = new Set(['submit', 'button', 'reset']);
  for (const el of document.body.querySelectorAll('input, select, textarea')) {
    const esInput = el.localName === 'input';
    const esBoton = esInput && TIPOS_BOTON.has(el.type);
    if ((esInput && !esBoton && !CAMPOS_DE_TEXTO.has(el.type)) || inactivo(el) || !visible(el)) continue;
    llevarAVista(el);
    const caja = el.getBoundingClientRect();
    if (!enVentana(caja)) continue;
    const estilo = getComputedStyle(el);
    const valor =
      el.localName === 'select'
        ? el.selectedOptions[0]
          ? el.selectedOptions[0].textContent
          : ''
        : el.value || (esBoton ? el.type : '');
    if (valor.trim()) medir(el, valor, estilo.color, estilo, caja);
    const textoGuia = (el.getAttribute('placeholder') || '').trim();
    if (textoGuia && !el.value && el.localName !== 'select') {
      const guia = getComputedStyle(el, '::placeholder');
      if (guia.color) {
        medir(el, `${textoGuia} (placeholder)`, guia.color, guia, caja, guia.opacity === '' ? 1 : Number(guia.opacity));
      } else {
        resultado.revisionManual.push({
          elemento: describir(el),
          texto: textoGuia,
          motivo: 'el navegador no expone el color del placeholder',
        });
      }
    }
  }

  scrollTo(0, 0);
  resultado.razonMinima = Number.isFinite(minima) ? Math.floor(minima * 100) / 100 : null;
  return resultado;
}

function auditarAlternativos() {
  const normalizar = (s) =>
    (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const ARCHIVO = /\.(avif|bmp|gif|jpe?g|png|svg|webp)$/i;
  const CAMARA = /^(img|dsc|image|foto|photo)[-_ ]?\d+$/i;
  const GENERICAS = new Set([
    'imagen', 'image', 'img', 'foto', 'fotografia', 'photo', 'picture', 'icono', 'icon',
    'logo', 'banner', 'grafico', 'auto', 'carro', 'vehiculo',
  ]);
  const conAlternativo = [];
  const decorativas = [];
  const altInadecuado = [];
  for (const img of document.querySelectorAll('img[alt]')) {
    const archivo = (img.currentSrc || img.src || '').split('?')[0].split('/').pop().slice(0, 80);
    const alt = img.getAttribute('alt').replace(/\s+/g, ' ').trim();
    if (alt === '') {
      decorativas.push(archivo);
      continue;
    }
    conAlternativo.push({ archivo, alt });
    let motivo = null;
    if (ARCHIVO.test(alt) || CAMARA.test(alt) || normalizar(alt) === normalizar(archivo)) {
      motivo = 'es un nombre de archivo';
    } else if (GENERICAS.has(normalizar(alt))) {
      motivo = 'es una palabra genérica';
    } else {
      const contenedor = img.closest('a, button');
      if (contenedor) {
        const copia = contenedor.cloneNode(true);
        copia.querySelectorAll('img').forEach((i) => i.remove());
        if (normalizar(copia.textContent) === normalizar(alt)) {
          motivo = 'repite el texto del enlace o botón (debería ser alt="")';
        }
      }
    }
    if (motivo) altInadecuado.push({ archivo, alt, motivo });
  }
  return { conAlternativo, decorativas, altInadecuado };
}

function auditarEtiquetas() {
  const limpiar = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const textoDeEtiqueta = (label) => {
    const copia = label.cloneNode(true);
    copia.querySelectorAll('input, select, textarea, button').forEach((c) => c.remove());
    return limpiar(copia.textContent);
  };
  const IGNORAR = new Set(['hidden', 'submit', 'button', 'reset', 'image']);
  const campos = [];
  const fallas = [];
  for (const el of document.querySelectorAll('input, select, textarea')) {
    if (el.localName === 'input' && IGNORAR.has(el.type)) continue;
    if (
      typeof el.checkVisibility === 'function' &&
      !el.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true })
    ) {
      continue;
    }
    const fuentes = [];
    const porLabel = [...(el.labels || [])].map(textoDeEtiqueta).filter(Boolean).join(' ');
    if (porLabel) fuentes.push(`label: ${porLabel}`);
    const porReferencia = limpiar(
      (el.getAttribute('aria-labelledby') || '')
        .split(/\s+/)
        .filter(Boolean)
        .map((id) => (document.getElementById(id) || {}).textContent || '')
        .join(' '),
    );
    if (porReferencia) fuentes.push(`aria-labelledby: ${porReferencia}`);
    const ariaLabel = limpiar(el.getAttribute('aria-label'));
    if (ariaLabel) fuentes.push(`aria-label: ${ariaLabel}`);
    const titulo = limpiar(el.getAttribute('title'));
    if (titulo) fuentes.push(`title: ${titulo}`);

    const tipo = el.localName === 'input' ? `[type=${el.type}]` : '';
    const campo = `${el.localName}${tipo}${el.name ? `[name=${el.name}]` : ''}${el.id ? `#${el.id}` : ''}`;
    campos.push({ campo, etiqueta: fuentes[0] || null });
    if (fuentes.length === 0) {
      const placeholder = limpiar(el.getAttribute('placeholder'));
      fallas.push({
        campo,
        motivo: placeholder
          ? `solo tiene placeholder ("${placeholder}"), que no sustituye a la etiqueta`
          : 'no tiene etiqueta',
      });
    }
  }
  return { campos, fallas };
}

function auditarEtiquetaEnNombre() {
  const normalizar = (s) =>
    (s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
      .toLowerCase();
  // Texto que ve una persona: omite aria-hidden, elementos ocultos y textos de 1 px (sr-only).
  function textoVisible(raiz) {
    const partes = [];
    const recorrido = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
    for (let n = recorrido.nextNode(); n; n = recorrido.nextNode()) {
      const padre = n.parentElement;
      if (!padre || padre.closest('[aria-hidden="true"]')) continue;
      if (padre.checkVisibility && !padre.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true })) continue;
      const caja = padre.getBoundingClientRect();
      if (caja.width > 1 && caja.height > 1) partes.push(n.nodeValue);
    }
    return partes.join(' ');
  }
  const selector = [
    'a[href][aria-label]:not([aria-labelledby])',
    'button[aria-label]:not([aria-labelledby])',
    '[role="button"][aria-label]:not([aria-labelledby])',
    '[role="link"][aria-label]:not([aria-labelledby])',
  ].join(', ');
  const fallas = [];
  for (const el of document.querySelectorAll(selector)) {
    if (el.closest('[aria-hidden="true"]') || (el.checkVisibility && !el.checkVisibility())) continue;
    const visible = normalizar(textoVisible(el));
    const nombre = normalizar(el.getAttribute('aria-label'));
    if (visible && !nombre.includes(visible)) {
      fallas.push({
        elemento: el.outerHTML.replace(/\s+/g, ' ').slice(0, 160),
        textoVisible: visible,
        ariaLabel: el.getAttribute('aria-label'),
      });
    }
  }
  return fallas;
}

/* Escenarios */

test.describe('CP-IA-RNF03 Accesibilidad de Autobahn (RNF-03, WCAG 2.1 AA)', () => {
  test.describe.configure({ mode: 'parallel', timeout: 180_000 });
  test.use({ colorScheme: 'light', reducedMotion: 'reduce' });
  test.skip(({ browserName }) => browserName !== 'chromium', 'RNF-03 se mide con Lighthouse, que usa Chromium');

  test('CP-IA-RNF03-01 Idioma, título y zoom del documento', async ({ page }, testInfo) => {
    const evidencia = [];
    await recorrerPaginas(page, async ({ pagina, vista, donde }) => {
      const doc = await page.evaluate(auditarDocumento);
      const zoom = problemasViewport(doc.viewport);
      evidencia.push({ pagina: pagina.ruta, vista: vista.nombre, ...doc, problemasDeZoom: zoom });

      expect.soft(doc.idioma, `${donde}: <html lang="${doc.lang}"> debe tener un código de idioma válido`).not.toBe('');
      if (doc.idioma) {
        expect.soft(doc.idioma.split('-')[0], `${donde}: el idioma principal debe ser español`).toBe('es');
      }
      expect.soft(doc.titulo, `${donde}: <title> no debe estar vacío`).not.toBe('');
      expect.soft(zoom, `${donde}: la etiqueta meta viewport no debe bloquear el zoom`).toEqual([]);
    });
    await adjuntar(testInfo, 'cp-ia-rnf03-01-documento', evidencia);
  });

  test('CP-IA-RNF03-02 Contraste del texto con su fondo', async ({ page }, testInfo) => {
    const evidencia = [];
    await recorrerPaginas(page, async ({ pagina, vista, donde }) => {
      const r = await page.evaluate(auditarContraste, MINIMOS);
      evidencia.push({ pagina: pagina.ruta, vista: vista.nombre, ...r });

      expect.soft(r.textosMedidos, `${donde}: no se pudo medir ningún texto`).toBeGreaterThan(0);
      expect
        .soft(r.fallas, `${donde}: textos con contraste menor a 4.5:1 (normal) o 3:1 (grande)`)
        .toEqual([]);
      if (r.revisionManual.length > 0) {
        testInfo.annotations.push({
          type: 'revisión manual de contraste',
          description: `${donde}: ${r.revisionManual.length} texto(s) sobre imagen, degradado o sin color medible`,
        });
      }
    });
    await adjuntar(testInfo, 'cp-ia-rnf03-02-contraste', evidencia);
  });

  test('CP-IA-RNF03-03 Texto alternativo de las imágenes', async ({ page }, testInfo) => {
    const evidencia = [];
    await recorrerPaginas(page, async ({ pagina, vista, donde }) => {
      const sinAlternativo = await sinNombreAccesible(page, 'img');
      const revision = await page.evaluate(auditarAlternativos);
      evidencia.push({ pagina: pagina.ruta, vista: vista.nombre, sinAlternativo, ...revision });

      expect.soft(sinAlternativo, `${donde}: imágenes sin texto alternativo`).toEqual([]);
      expect.soft(revision.altInadecuado, `${donde}: textos alternativos que no describen la imagen`).toEqual([]);
      if (pagina.fotoDelAuto) {
        const fotos = await page.getByRole('img', { name: pagina.fotoDelAuto }).count();
        expect
          .soft(fotos, `${donde}: ninguna imagen tiene un texto alternativo que identifique el vehículo (${pagina.fotoDelAuto})`)
          .toBeGreaterThan(0);
      }
    });
    await adjuntar(testInfo, 'cp-ia-rnf03-03-imagenes', evidencia);
  });

  test('CP-IA-RNF03-04 Etiquetas de los campos de formulario', async ({ page }, testInfo) => {
    const evidencia = [];
    await recorrerPaginas(page, async ({ pagina, vista, donde }) => {
      const r = await page.evaluate(auditarEtiquetas);
      evidencia.push({ pagina: pagina.ruta, vista: vista.nombre, ...r });

      if (pagina.conFormulario) {
        expect.soft(r.campos.length, `${donde}: se esperaba al menos un campo de formulario`).toBeGreaterThan(0);
      }
      expect.soft(r.fallas, `${donde}: campos sin etiqueta`).toEqual([]);
    });
    await adjuntar(testInfo, 'cp-ia-rnf03-04-formularios', evidencia);
  });

  test('CP-IA-RNF03-05 Nombre accesible de enlaces y botones', async ({ page }, testInfo) => {
    const evidencia = [];
    await recorrerPaginas(page, async ({ pagina, vista, donde }) => {
      const totalEnlaces = await page.getByRole('link').count();
      const totalBotones = await page.getByRole('button').count();
      const enlacesSinNombre = await sinNombreAccesible(page, 'link');
      const botonesSinNombre = await sinNombreAccesible(page, 'button');
      const etiquetaDistinta = await page.evaluate(auditarEtiquetaEnNombre);
      evidencia.push({
        pagina: pagina.ruta,
        vista: vista.nombre,
        totalEnlaces,
        totalBotones,
        enlacesSinNombre,
        botonesSinNombre,
        etiquetaDistinta,
      });

      expect.soft(totalEnlaces, `${donde}: la página debe exponer al menos un enlace`).toBeGreaterThan(0);
      expect.soft(enlacesSinNombre, `${donde}: enlaces sin nombre accesible`).toEqual([]);
      expect.soft(botonesSinNombre, `${donde}: botones sin nombre accesible`).toEqual([]);
      expect.soft(etiquetaDistinta, `${donde}: aria-label que no contiene el texto visible (2.5.3)`).toEqual([]);
    });
    await adjuntar(testInfo, 'cp-ia-rnf03-05-enlaces-botones', evidencia);
  });

  test('CP-IA-RNF03-06 Jerarquía y orden de los títulos', async ({ page }, testInfo) => {
    const evidencia = [];
    await recorrerPaginas(page, async ({ pagina, vista, donde }) => {
      const titulos = await page.getByRole('heading').evaluateAll((elementos) =>
        elementos.map((e) => ({
          nivel:
            Number(e.getAttribute('aria-level')) || Number((/^h([1-6])$/.exec(e.localName) || [])[1]) || 2,
          texto: (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60),
        })),
      );
      const vacios = await sinNombreAccesible(page, 'heading');
      const saltos = [];
      for (let i = 1; i < titulos.length; i += 1) {
        const anterior = titulos[i - 1];
        const actual = titulos[i];
        if (actual.nivel > anterior.nivel + 1) {
          saltos.push(`h${anterior.nivel} "${anterior.texto}" seguido de h${actual.nivel} "${actual.texto}"`);
        }
      }
      const totalH1 = titulos.filter((t) => t.nivel === 1).length;
      evidencia.push({
        pagina: pagina.ruta,
        vista: vista.nombre,
        esquema: titulos.map((t) => `${'  '.repeat(Math.max(t.nivel - 1, 0))}h${t.nivel} ${t.texto}`),
        saltos,
        vacios,
      });

      expect.soft(totalH1, `${donde}: debe haber exactamente un título de nivel 1`).toBe(1);
      expect.soft(saltos, `${donde}: saltos de nivel al descender entre títulos`).toEqual([]);
      expect.soft(vacios, `${donde}: títulos sin texto`).toEqual([]);
    });
    await adjuntar(testInfo, 'cp-ia-rnf03-06-titulos', evidencia);
  });
});
