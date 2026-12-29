// CP-RF07 automatizado: agendar una prueba de manejo (CU-07, RN-06). Mismos escenarios y reglas de la tabla de
// decisión del E2. Fecha del sistema: viernes 30/10/2026 a las 10:00.
const { test, expect } = require('@playwright/test');
const { prepararAmbiente, ir, presionar, iniciarSesion, cerrarSesion, capturar } = require('./ambiente');

test.describe.configure({ mode: 'serial' });

const PROGRAMADA = 'Tu prueba de manejo quedó programada';

test.describe('CP-RF07. Agendar una prueba de manejo', () => {
  const ambiente = prepararAmbiente(test, 'rf07');

  // Desde la ficha: elegir día, bloque y licencia, y ver el resumen
  async function hastaResumen(p, autoId, fecha, hora, licencia) {
    await ir(ambiente, `/autos/${autoId}`, p);
    await presionar(p, p.getByRole('link', { name: 'Agendar prueba de manejo' }));
    await presionar(p, p.locator(`a.dia[href$="fecha=${fecha}"]`));
    await p.locator(`input[name=hora][value="${hora}"]`).check();
    await p.locator('#licencia').fill(licencia);
    await presionar(p, p.getByRole('button', { name: 'Ver resumen' }));
  }

  async function confirmar(p) {
    await presionar(p, p.getByRole('button', { name: 'Confirmar cita' }));
  }

  async function esperarCita(p, codigo) {
    await expect(p.locator('main')).toContainText(PROGRAMADA);
    await expect(p.locator('main')).toContainText(codigo);
  }

  test('CP-RF07-01: una clienta agenda una prueba de manejo en un bloque libre', async ({}, testInfo) => {
    const p = ambiente.pagina;
    await test.step('1. Iniciar sesión, abrir la ficha del auto y presionar "Agendar prueba de manejo"', async () => {
      await iniciarSesion(ambiente, 'cliente4@prueba.pa');
      await ir(ambiente, '/autos/1');
      await presionar(p, p.getByRole('link', { name: 'Agendar prueba de manejo' }));
      const dias = p.locator('a.dia');
      await expect(dias).toHaveCount(12);
      const enlaces = await dias.evaluateAll((a) => a.map((e) => e.getAttribute('href').split('fecha=')[1]));
      expect(enlaces[0]).toBe('2026-10-31');
      expect(enlaces.at(-1)).toBe('2026-11-13');
      expect(enlaces).not.toContain('2026-11-01');
      expect(enlaces).not.toContain('2026-11-08');
    });
    await test.step('2. Elegir el día', async () => {
      await presionar(p, p.locator('a.dia[href$="fecha=2026-11-02"]'));
      await expect(p.locator('label.bloque')).toHaveCount(8);
      await expect(p.locator('label.bloque').first()).toContainText('9:00');
      await expect(p.locator('label.bloque').last()).toContainText('16:00');
      await expect(p.getByText('Ocupado')).toHaveCount(0);
    });
    await test.step('3. Elegir el bloque, escribir el vencimiento de la licencia y presionar "Ver resumen"', async () => {
      await p.locator('input[name=hora][value="10"]').check();
      await p.locator('#licencia').fill('2027-12-31');
      await presionar(p, p.getByRole('button', { name: 'Ver resumen' }));
      const principal = p.locator('main');
      for (const texto of ['Audi A3 Sedán', '02/11/2026', '10:00', 'Vía Ricardo J. Alfaro']) {
        await expect(principal).toContainText(texto);
      }
    });
    await test.step('4. Presionar "Confirmar cita" y luego "Ver mis citas"', async () => {
      await confirmar(p);
      await esperarCita(p, 'PM-0001');
      await presionar(p, p.getByRole('link', { name: 'Ver mis citas' }));
      // Mis citas solo lista las citas programadas y no tiene columna de estado. La plantilla del E2 decía "la
      // lista como Programada"; la primera ejecución automatizada falló aquí y el resultado esperado se precisó.
      const fila = p.locator('section:has(h2:text("Mis citas")) tbody tr').filter({ hasText: 'PM-0001' });
      for (const texto of ['Audi A3 Sedán 2026', 'lunes 02/11/2026', '10:00 a 11:00']) {
        await expect(fila).toContainText(texto);
      }
    });
    await capturar(p, testInfo, 'CP-RF07-01');
  });

  test('CP-RF07-02: propio auto, licencia vencida, bloque repetido y límite de 2 citas', async ({}, testInfo) => {
    const p = ambiente.pagina;
    await test.step('1. Iniciar sesión y escribir la dirección de la prueba de manejo de su propio auto', async () => {
      await cerrarSesion(p);
      await iniciarSesion(ambiente, 'cliente5@prueba.pa');
      await ir(ambiente, '/autos/24/prueba-de-manejo');
      await expect(p.getByRole('alert')).toHaveText('No puedes agendar una prueba de manejo de tu propio auto');
    });
    await test.step('2. Agendar el auto, ver el resumen y presionar "Confirmar cita" (licencia vencida)', async () => {
      await hastaResumen(p, 3, '2026-11-03', 11, '2026-11-02');
      await confirmar(p);
      await expect(p.locator('main')).toContainText('Tu licencia de conducir debe estar vigente el día de la prueba');
      await expect(p.locator('main')).not.toContainText(PROGRAMADA);
    });
    await test.step('3. Cambiar la licencia y confirmar (vence el día de la cita)', async () => {
      await hastaResumen(p, 3, '2026-11-03', 11, '2026-11-03');
      await confirmar(p);
      await esperarCita(p, 'PM-0002');
    });
    await test.step('4. Agendar otro auto en el mismo bloque y confirmar', async () => {
      await hastaResumen(p, 5, '2026-11-03', 11, '2027-12-31');
      await confirmar(p);
      await expect(p.locator('main')).toContainText('Ya tienes una cita a esa hora; elige otro bloque');
    });
    await test.step('5. Elegir otro bloque y confirmar', async () => {
      await hastaResumen(p, 5, '2026-11-03', 12, '2027-12-31');
      await confirmar(p);
      await esperarCita(p, 'PM-0003');
    });
    await test.step('6. Agendar un tercer auto y confirmar', async () => {
      await hastaResumen(p, 7, '2026-11-04', 9, '2027-12-31');
      await confirmar(p);
      await expect(p.locator('main')).toContainText('Ya tienes 2 pruebas de manejo programadas, el máximo permitido');
    });
    await capturar(p, testInfo, 'CP-RF07-02');
  });

  test('CP-RF07-03: dos clientes eligen el mismo bloque y confirman uno después del otro', async ({}, testInfo) => {
    const n1 = ambiente.pagina;
    const n2 = await ambiente.nuevaVentana();
    try {
      await test.step('1. En el navegador 1, iniciar sesión, agendar y presionar "Ver resumen", sin confirmar', async () => {
        await cerrarSesion(n1);
        await iniciarSesion(ambiente, 'cliente6@prueba.pa', n1);
        await hastaResumen(n1, 9, '2026-11-05', 9, '2027-12-31');
        await expect(n1.getByRole('button', { name: 'Confirmar cita' })).toBeVisible();
      });
      await test.step('2. En el navegador 2, iniciar sesión, agendar el mismo bloque y confirmar', async () => {
        await iniciarSesion(ambiente, 'cliente7@prueba.pa', n2);
        await hastaResumen(n2, 9, '2026-11-05', 9, '2027-12-31');
        await confirmar(n2);
        await esperarCita(n2, 'PM-0004');
      });
      await test.step('3. En el navegador 1, presionar "Confirmar cita"', async () => {
        await confirmar(n1);
        await expect(n1.locator('main')).toContainText('Ese horario acaba de ocuparse; elige otro');
        await expect(n1.locator('label.bloque').filter({ hasText: '9:00' })).toContainText('Ocupado');
      });
      await test.step('4. Elegir otro bloque, ver el resumen y confirmar', async () => {
        await n1.locator('input[name=hora][value="10"]').check();
        await n1.locator('#licencia').fill('2027-12-31');
        await presionar(n1, n1.getByRole('button', { name: 'Ver resumen' }));
        await confirmar(n1);
        await esperarCita(n1, 'PM-0005');
      });
      await capturar(n1, testInfo, 'CP-RF07-03');
    } finally {
      await n2.context().close();
    }
  });
});
