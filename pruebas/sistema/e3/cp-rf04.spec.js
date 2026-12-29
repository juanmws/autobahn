// CP-RF04 automatizado: calcular el financiamiento de un auto (CU-04, RN-05). Mismos escenarios del E2. Los
// resultados esperados se calcularon aparte con Cuota = M × i / (1 - (1 + i)^-n), no con el código del sistema.
const { test, expect } = require('@playwright/test');
const { prepararAmbiente, ir, presionar, capturar } = require('./ambiente');

test.describe.configure({ mode: 'serial' });

test.describe('CP-RF04. Calcular el financiamiento de un auto', () => {
  const ambiente = prepararAmbiente(test, 'rf04');

  async function calcular(abono, plazo) {
    const p = ambiente.pagina;
    await p.locator('#abono').fill(abono);
    await p.locator('#plazo').selectOption(String(plazo));
    await presionar(p, p.getByRole('button', { name: 'Calcular' }));
  }

  async function esperarResultado({ plazo, cuota, monto, intereses, total }) {
    const resultado = ambiente.pagina.locator('.resultado');
    await expect(resultado).toContainText(`${plazo} meses`);
    for (const valor of [cuota, monto, intereses, total]) {
      await expect(resultado).toContainText(valor);
    }
  }

  test('CP-RF04-01: un visitante calcula la cuota de un usado con un abono mayor que el mínimo', async ({}, testInfo) => {
    const p = ambiente.pagina;
    await test.step('1. Abrir la ficha del Porsche Cayenne Diesel 2015 y presionar "Calcular financiamiento"', async () => {
      await ir(ambiente, '/autos/10');
      await presionar(p, p.getByRole('link', { name: 'Calcular financiamiento' }));
      const principal = p.locator('main');
      for (const texto of ['B/. 32,000.00', '8.5 %', 'B/. 6,400.00']) {
        await expect(principal).toContainText(texto);
      }
      await expect(p.locator('#plazo option')).toHaveText(['12', '24', '36', '48', '60', '72'].map(
        (n) => new RegExp(`^${n} meses`)));
    });
    await test.step('2. Escribir el abono', async () => {
      await p.locator('#abono').fill('8000');
      await expect(p.locator('#porcentaje-abono')).toHaveText('25 % del precio');
    });
    await test.step('3. Elegir el plazo y presionar "Calcular"', async () => {
      await p.locator('#plazo').selectOption('48');
      await presionar(p, p.getByRole('button', { name: 'Calcular' }));
      await esperarResultado({
        plazo: 48, cuota: 'B/. 591.56', monto: 'B/. 24,000.00', intereses: 'B/. 4,394.88', total: 'B/. 36,394.88',
      });
      await expect(p.locator('main'))
        .toContainText('Cálculo referencial; no constituye una aprobación de crédito');
    });
    await capturar(p, testInfo, 'CP-RF04-01');
  });

  test('CP-RF04-02: un abono un centavo por debajo del mínimo y luego el mínimo exacto', async ({}, testInfo) => {
    const p = ambiente.pagina;
    await test.step('1. Escribir el abono, elegir el plazo y presionar "Calcular"', async () => {
      await calcular('6399.99', 60);
      await expect(p.locator('#error-abono'))
        .toHaveText('El abono mínimo para este auto es de B/. 6,400.00 (20 % del precio)');
      await expect(p.locator('.resultado')).toHaveCount(0);
    });
    await test.step('2. Cambiar el abono y presionar "Calcular"', async () => {
      await calcular('6400', 60);
      await esperarResultado({
        plazo: 60, cuota: 'B/. 525.22', monto: 'B/. 25,600.00', intereses: 'B/. 5,913.20', total: 'B/. 37,913.20',
      });
    });
    await capturar(p, testInfo, 'CP-RF04-02');
  });

  test('CP-RF04-03: un auto nuevo a 96 meses y el mismo plazo en un usado', async ({}, testInfo) => {
    const p = ambiente.pagina;
    await test.step('1. Abrir la calculadora del Audi A3 Sedán 2026, escribir el abono, elegir el plazo y calcular',
      async () => {
        await ir(ambiente, '/autos/1/financiamiento');
        await expect(p.locator('main')).toContainText('6.5 %');
        await expect(p.locator('main')).toContainText('B/. 4,290.00');
        await expect(p.locator('#plazo option')).toHaveCount(8);
        await calcular('4290', 96);
        await esperarResultado({
          plazo: 96, cuota: 'B/. 516.84', monto: 'B/. 38,610.00', intereses: 'B/. 11,006.64', total: 'B/. 53,906.64',
        });
      });
    await test.step('2. Abrir la calculadora del Cayenne Diesel y desplegar la lista de plazos', async () => {
      await ir(ambiente, '/autos/10/financiamiento');
      await expect(p.locator('#plazo option')).toHaveText(['12', '24', '36', '48', '60', '72'].map(
        (n) => new RegExp(`^${n} meses`)));
    });
    await test.step('3. Escribir en la barra de direcciones el cálculo con 96 meses y presionar Intro', async () => {
      await ir(ambiente, '/autos/10/financiamiento?abono=8000&plazo=96');
      await expect(p.locator('#error-plazo')).toHaveText('Elige uno de los plazos permitidos');
      await expect(p.locator('.resultado')).toHaveCount(0);
    });
    await capturar(p, testInfo, 'CP-RF04-03');
  });
});
