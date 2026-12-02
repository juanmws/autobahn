// CP-RF08 automatizado: hacer una oferta por un auto usado (CU-08, RN-10). Mismos escenarios y reglas de la tabla
// de decisión del E2.
const { test, expect } = require('@playwright/test');
const { prepararAmbiente, ir, presionar, iniciarSesion, cerrarSesion, capturar } = require('./ambiente');

test.describe.configure({ mode: 'serial' });

test.describe('CP-RF08. Hacer una oferta por un auto usado', () => {
  const ambiente = prepararAmbiente(test, 'rf08');

  async function abrirOferta(autoId) {
    const p = ambiente.pagina;
    await ir(ambiente, `/autos/${autoId}`);
    await presionar(p, p.getByRole('link', { name: 'Hacer oferta' }));
  }

  async function ofertar(monto) {
    const p = ambiente.pagina;
    await p.locator('#monto').fill(monto);
    await presionar(p, p.getByRole('button', { name: 'Enviar oferta' }));
  }

  async function esperarEnviada(monto) {
    await expect(ambiente.pagina.getByRole('status')).toHaveText(`Tu oferta de ${monto} fue enviada al vendedor.`);
  }

  test('CP-RF08-01: una clienta ofrece por un usado de otro cliente y el vendedor ve la oferta', async ({}, testInfo) => {
    const p = ambiente.pagina;
    const mensaje = '¿Acepta que lo revise mi mecánico antes de cerrar el trato?';
    await test.step('1. Iniciar sesión, abrir la ficha del auto y presionar "Hacer oferta"', async () => {
      await iniciarSesion(ambiente, 'cliente4@prueba.pa');
      await abrirOferta(16);
      const principal = p.locator('main');
      for (const texto of ['B/. 26,900.00', 'B/. 21,520.00']) {
        await expect(principal).toContainText(texto);
      }
    });
    await test.step('2. Escribir el monto', async () => {
      await p.locator('#monto').fill('25000');
      await expect(p.getByText('92.9 % del precio')).toBeVisible();
    });
    await test.step('3. Escribir el mensaje y presionar "Enviar oferta"', async () => {
      await p.locator('#mensaje').fill(mensaje);
      await presionar(p, p.getByRole('button', { name: 'Enviar oferta' }));
      await esperarEnviada('B/. 25,000.00');
      const fila = p.locator('section:has(h2:text("Mis ofertas")) tbody tr, h2:text("Mis ofertas") ~ * tbody tr')
        .filter({ hasText: 'B/. 25,000.00' });
      await expect(fila).toContainText('Pendiente');
    });
    await test.step('4. Cerrar sesión, iniciar sesión con el vendedor y abrir Mi cuenta', async () => {
      await cerrarSesion(p);
      await iniciarSesion(ambiente, 'cliente3@prueba.pa');
      await presionar(p, p.getByRole('link', { name: 'Mi cuenta' }).first());
      const recibidas = p.locator('h2:text("Ofertas recibidas") ~ *, h3:text("Ofertas recibidas") ~ *');
      await expect(recibidas.filter({ hasText: 'B/. 25,000.00' }).first()).toContainText('Rosa C.');
      await expect(recibidas.filter({ hasText: mensaje }).first()).toBeVisible();
    });
    await capturar(p, testInfo, 'CP-RF08-01');
  });

  test('CP-RF08-02: un centavo por debajo del 80 %, uno por encima del 100 %, el 80 % y el 100 %', async ({}, testInfo) => {
    const p = ambiente.pagina;
    const fueraDeRango = 'La oferta debe estar entre B/. 12,400.00 y B/. 15,500.00';
    await test.step('1. Iniciar sesión, en "Hacer oferta" del auto escribir el monto y enviar', async () => {
      await cerrarSesion(p);
      await iniciarSesion(ambiente, 'cliente5@prueba.pa');
      await abrirOferta(8);
      await ofertar('12399.99');
      await expect(p.locator('#error-monto')).toHaveText(fueraDeRango);
    });
    await test.step('2. Cambiar el monto y enviar', async () => {
      await ofertar('15500.01');
      await expect(p.locator('#error-monto')).toHaveText(fueraDeRango);
    });
    await test.step('3. Cambiar el monto y enviar', async () => {
      await ofertar('12400');
      await esperarEnviada('B/. 12,400.00');
    });
    await test.step('4. Cerrar sesión, iniciar sesión con otra clienta y ofertar por el mismo auto', async () => {
      await cerrarSesion(p);
      await iniciarSesion(ambiente, 'cliente6@prueba.pa');
      await abrirOferta(8);
      await ofertar('15500');
      await esperarEnviada('B/. 15,500.00');
    });
    await capturar(p, testInfo, 'CP-RF08-02');
  });

  test('CP-RF08-03: auto nuevo, auto propio, oferta repetida y mensaje de 301 caracteres', async ({}, testInfo) => {
    const p = ambiente.pagina;
    await test.step('1. Iniciar sesión, abrir la ficha del auto nuevo y escribir la dirección de su oferta', async () => {
      await cerrarSesion(p);
      await iniciarSesion(ambiente, 'cliente4@prueba.pa');
      await ir(ambiente, '/autos/1');
      await expect(p.getByRole('link', { name: 'Hacer oferta' })).toHaveCount(0);
      const respuesta = await ir(ambiente, '/autos/1/oferta');
      expect(respuesta.status()).toBe(404);
    });
    await test.step('2. Escribir la dirección de la oferta de su propio auto', async () => {
      await ir(ambiente, '/autos/20/oferta');
      await expect(p.getByRole('alert')).toHaveText('No puedes hacer una oferta por tu propio auto.');
    });
    await test.step('3. Abrir "Hacer oferta" del auto por el que ya ofertó', async () => {
      await abrirOferta(16);
      await expect(p.getByRole('alert')).toHaveText('Ya tienes una oferta pendiente por este auto, de B/. 25,000.00.');
      await expect(p.locator('#monto')).toHaveCount(0);
    });
    await test.step('4. En "Hacer oferta" de otro auto, escribir el monto, pegar el mensaje y enviar', async () => {
      await abrirOferta(34);
      await p.locator('#monto').fill('70000');
      const largo = 'Me interesa mucho este 911. '.repeat(11).slice(0, 300) + 'X';
      expect(largo).toHaveLength(301);
      await p.locator('#mensaje').focus();
      await p.keyboard.insertText(largo);
      await expect(p.locator('#mensaje')).toHaveValue(largo.slice(0, 300));
      await presionar(p, p.getByRole('button', { name: 'Enviar oferta' }));
      await esperarEnviada('B/. 70,000.00');
    });
    await capturar(p, testInfo, 'CP-RF08-03');
  });
});
