// Ambiente de las pruebas funcionales automatizadas del E3. Cada archivo automatiza un caso de prueba manual del
// E2 (CP-RF01, CP-RF04, CP-RF05, CP-RF07 y CP-RF08) con los mismos pasos, datos y resultados esperados.
//
// Como en el E2, cada caso empieza con la base de datos de prueba recién cargada y con la fecha del sistema en el
// viernes 30/10/2026 a las 10:00, porque los códigos AU-00xx y PM-00xx, la edad mínima y los días de las citas
// dependen de eso. Por eso cada archivo levanta su propio servidor (base en memoria) para cada navegador, en un
// puerto distinto, y usa una sola ventana para todos sus escenarios, como la persona que los ejecutó a mano.
const path = require('node:path');
const { expect } = require('@playwright/test');
const { levantarServidor } = require('../../servidor-de-prueba');

const FECHA_DEL_SISTEMA = '2026-10-30T10:00:00';
const CLAVE_CLIENTES = 'Prueba#2026';
const ARCHIVOS = path.join(__dirname, 'archivos');
const CASOS = ['rf01', 'rf04', 'rf05', 'rf07', 'rf08'];

// Los casos se definieron en una computadora de escritorio; el celular tiene su propia revisión (RNF-05)
const SOLO_ESCRITORIO = 'Los casos del E2 se definieron para el navegador de escritorio';

function puertoDe(caso, testInfo) {
  const navegador = testInfo.config.projects.findIndex((p) => p.name === testInfo.project.name);
  return 3300 + 10 * (CASOS.indexOf(caso) + 1) + navegador;
}

// Registra en el describe el servidor y la ventana del caso. Devuelve un objeto que se llena en beforeAll.
function prepararAmbiente(test, caso) {
  const ambiente = { base: null, pagina: null, contexto: null, detener: null };

  test.beforeAll(async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name === 'celular', SOLO_ESCRITORIO);
    const puerto = puertoDe(caso, testInfo);
    const servidor = await levantarServidor({
      puerto, fecha: FECHA_DEL_SISTEMA, subidas: `test-results/e3-subidas/${puerto}`,
    });
    ambiente.base = servidor.base;
    ambiente.detener = servidor.detener;
    ambiente.nuevaVentana = async () => {
      const contexto = await browser.newContext({ locale: 'es-PA', viewport: { width: 1280, height: 800 } });
      return contexto.newPage();
    };
    ambiente.pagina = await ambiente.nuevaVentana();
  });

  test.afterAll(async () => {
    await ambiente.pagina?.context().close();
    ambiente.detener?.();
  });

  return ambiente;
}

// Abre una ruta del sistema bajo prueba; devuelve la respuesta para revisar el código HTTP
function ir(ambiente, ruta, pagina = ambiente.pagina) {
  return pagina.goto(`${ambiente.base}${ruta}`);
}

// Presiona un botón o un enlace que carga otra página y espera a que termine de cargar
async function presionar(pagina, localizador) {
  await Promise.all([pagina.waitForEvent('load'), localizador.click()]);
}

async function iniciarSesion(ambiente, correo, pagina = ambiente.pagina, contrasena = CLAVE_CLIENTES) {
  await ir(ambiente, '/iniciar-sesion', pagina);
  await pagina.locator('#correo').fill(correo);
  await pagina.locator('#contrasena').fill(contrasena);
  await presionar(pagina, pagina.locator('main button[type=submit]'));
  await expect(pagina.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
}

async function cerrarSesion(pagina) {
  const boton = pagina.getByRole('button', { name: 'Cerrar sesión' });
  if (await boton.count()) {
    await presionar(pagina, boton);
  }
}

// Captura de la pantalla de resultado de un escenario, adjunta al informe de Playwright
async function capturar(pagina, testInfo, nombre) {
  await testInfo.attach(nombre, { body: await pagina.screenshot({ fullPage: true }), contentType: 'image/png' });
}

// Foto JPG válida (empieza con FF D8 FF) rellenada hasta el tamaño exacto pedido, para los valores límite de 5 MB
function fotoDeTamano(nombre, bytes) {
  const original = require('node:fs').readFileSync(path.join(ARCHIVOS, 'foto-prueba-1.jpg'));
  const buffer = Buffer.alloc(bytes);
  original.copy(buffer);
  return { name: nombre, mimeType: 'image/jpeg', buffer };
}

function archivo(nombre) {
  return path.join(ARCHIVOS, nombre);
}

module.exports = {
  CLAVE_CLIENTES, prepararAmbiente, ir, presionar, iniciarSesion, cerrarSesion, capturar, fotoDeTamano, archivo,
};
