// cp-ia-rf04.spec.js
// Caso de prueba CP-IA-RF04: calcular el financiamiento de un auto (RF-04, RN-05, CU-04).
// Ejecución: BASE=http://localhost:3400 npx playwright test cp-ia-rf04.spec.js
const { test, expect } = require('@playwright/test');

const BASE = (process.env.BASE || 'http://localhost:3400').replace(/\/+$/, '');

const NOTA = 'Cálculo referencial; no constituye una aprobación de crédito';
const MSG_ABONO_USADO = 'El abono mínimo para este auto es de B/. 6,400.00 (20 % del precio)';
const MSG_MONTO_MINIMO = 'El monto a financiar debe ser de al menos B/. 1,000.00';

const PLAZOS_NUEVO = ['12 meses', '24 meses', '36 meses', '48 meses', '60 meses', '72 meses', '84 meses', '96 meses'];
const PLAZOS_USADO = ['12 meses', '24 meses', '36 meses', '48 meses', '60 meses', '72 meses'];

// Resultados esperados calculados a mano con el sistema francés (ver la tabla del caso de prueba).
const R1 = { plazo: '60', monto: 'B/. 32,175.00', cuota: 'B/. 629.54', intereses: 'B/. 5,597.40', total: 'B/. 48,497.40' };
const R2 = { plazo: '60', monto: 'B/. 30,030.00', cuota: 'B/. 587.57', intereses: 'B/. 5,224.20', total: 'B/. 48,124.20' };
const R3 = { plazo: '36', monto: 'B/. 22,400.00', cuota: 'B/. 707.11', intereses: 'B/. 3,055.96', total: 'B/. 35,055.96' };
const R4 = { plazo: '72', monto: 'B/. 25,600.00', cuota: 'B/. 455.13', intereses: 'B/. 7,169.36', total: 'B/. 39,169.36' };
const R5 = { plazo: '12', monto: 'B/. 1,000.00', cuota: 'B/. 87.22', intereses: 'B/. 46.64', total: 'B/. 32,046.64' };

// Localizadores de la calculadora.
function calculadora(page) {
  return {
    titulo: page.getByRole('heading', { level: 1, name: 'Calcular el financiamiento' }),
    precio: page.locator('.calculadora-auto .precio'),
    parametros: page.locator('.calculadora-auto ul.parametros > li'),
    abono: page.getByLabel('Abono (B/.)', { exact: true }),
    porcentaje: page.locator('#porcentaje-abono'),
    plazo: page.getByLabel('Plazo', { exact: true }),
    calcular: page.getByRole('button', { name: 'Calcular', exact: true }),
    errores: page.locator('.campo-error'),
    resultado: page.locator('section.resultado'),
  };
}

// Presiona "Calcular" y espera la página generada con ese abono y ese plazo.
async function presionarCalcular(page, abono, plazo) {
  await calculadora(page).calcular.click();
  await page.waitForURL((url) =>
    url.pathname.endsWith('/financiamiento') &&
    url.searchParams.get('abono') === abono &&
    url.searchParams.get('plazo') === plazo);
}

// Escribe el abono, elige el plazo y presiona "Calcular".
async function calcular(page, abono, plazo) {
  const c = calculadora(page);
  await c.abono.fill(abono);
  await c.plazo.selectOption(plazo);
  await presionarCalcular(page, abono, plazo);
}

// Valor (dd) que acompaña a un término (dt) en la lista del resultado.
function valor(page, termino) {
  return calculadora(page).resultado
    .locator('dt', { hasText: termino })
    .locator('xpath=following-sibling::dd[1]');
}

async function verificarResultado(page, esperado) {
  const c = calculadora(page);
  await expect(c.errores).toHaveCount(0);
  await expect(c.resultado).toBeVisible();
  await expect(c.resultado.getByRole('heading', { level: 2 })).toHaveText(`Resultado a ${esperado.plazo} meses`);
  await expect(valor(page, 'Cuota mensual')).toHaveText(esperado.cuota);
  await expect(valor(page, 'Monto a financiar')).toHaveText(esperado.monto);
  await expect(valor(page, 'Total de intereses')).toHaveText(esperado.intereses);
  await expect(valor(page, 'Total a pagar')).toHaveText(esperado.total);
  await expect(c.resultado).toContainText(NOTA);
}

async function verificarSinCalculo(page, mensaje) {
  await expect(page.getByText(mensaje).first()).toBeVisible();
  await expect(calculadora(page).resultado).toBeHidden();
}

test.describe('CP-IA-RF04: calcular el financiamiento de un auto', () => {
  test('CP-IA-RF04-01: flujo básico y recálculo con un auto nuevo (casos de uso)', async ({ page }) => {
    const c = calculadora(page);

    await test.step('1. Abrir la ficha de AU-0001 y presionar "Calcular financiamiento"', async () => {
      await page.goto(`${BASE}/autos/1`);
      await page
        .getByRole('link', { name: 'Calcular financiamiento' })
        .or(page.getByRole('button', { name: 'Calcular financiamiento' }))
        .first()
        .click();
      await expect(page).toHaveURL(/\/autos\/1\/financiamiento$/);
      await expect(c.titulo).toBeVisible();
      await expect(c.precio).toHaveText('B/. 42,900.00');
      await expect(c.parametros).toHaveText([
        'Tasa de interés anual: 6.5 %',
        'Abono mínimo: B/. 4,290.00 (10 % del precio)',
        'Plazos: de 12 a 96 meses',
      ]);
      await expect(c.plazo.locator('option')).toHaveText(PLAZOS_NUEVO);
    });

    await test.step('2. Escribir el abono de 10725 y ver el porcentaje del precio', async () => {
      await c.abono.fill('10725');
      await expect(c.porcentaje).toHaveText('25 % del precio');
    });

    await test.step('3. Elegir 60 meses y presionar "Calcular"', async () => {
      await c.plazo.selectOption('60');
      await presionarCalcular(page, '10725', '60');
      await expect(c.errores).toHaveCount(0);
    });

    await test.step('4. Verificar monto, cuota, intereses, total y nota (R1)', async () => {
      await verificarResultado(page, R1);
    });

    await test.step('5. FA-3: cambiar el abono a 12870 borra el resultado anterior', async () => {
      await c.abono.fill('12870');
      await expect(c.porcentaje).toHaveText('30 % del precio');
      await expect(c.resultado).toBeHidden();
    });

    await test.step('6. Presionar "Calcular" y verificar el nuevo resultado (R2)', async () => {
      await presionarCalcular(page, '12870', '60');
      await verificarResultado(page, R2);
    });

    await test.step('7. FA-3: cambiar el plazo a 72 meses borra el resultado anterior', async () => {
      await c.plazo.selectOption('72');
      await expect(c.resultado).toBeHidden();
    });
  });

  test('CP-IA-RF04-02: clases del abono y del plazo en un auto usado (partición de equivalencia)', async ({ page }) => {
    const c = calculadora(page);

    await test.step('1. Abrir la calculadora de AU-0010 y verificar los parámetros de un usado', async () => {
      await page.goto(`${BASE}/autos/10/financiamiento`);
      await expect(c.titulo).toBeVisible();
      await expect(c.precio).toHaveText('B/. 32,000.00');
      await expect(c.parametros).toHaveText([
        'Tasa de interés anual: 8.5 %',
        'Abono mínimo: B/. 6,400.00 (20 % del precio)',
        'Plazos: de 12 a 72 meses',
      ]);
      await expect(c.plazo.locator('option')).toHaveText(PLAZOS_USADO);
    });

    await test.step('2. Clase inválida: abono de 3200 (10 %, menor que el mínimo de un usado)', async () => {
      await c.abono.fill('3200');
      await expect(c.porcentaje).toHaveText('10 % del precio');
      await c.plazo.selectOption('36');
      await presionarCalcular(page, '3200', '36');
      await verificarSinCalculo(page, MSG_ABONO_USADO);
      await expect(c.abono).toHaveAttribute('aria-invalid', 'true');
    });

    await test.step('3. Clase válida: abono de 9600 (30 %) a 36 meses (R3)', async () => {
      await c.abono.fill('9600');
      await expect(c.porcentaje).toHaveText('30 % del precio');
      await c.plazo.selectOption('36');
      await presionarCalcular(page, '9600', '36');
      await verificarResultado(page, R3);
    });
  });

  test('CP-IA-RF04-03: límites del abono mínimo y del monto a financiar (valores límite)', async ({ page }) => {
    const c = calculadora(page);

    await test.step('1. Abrir la calculadora de AU-0010', async () => {
      await page.goto(`${BASE}/autos/10/financiamiento`);
      await expect(c.titulo).toBeVisible();
      await expect(c.parametros.nth(1)).toHaveText('Abono mínimo: B/. 6,400.00 (20 % del precio)');
    });

    await test.step('2. Abono de 6399.99 (un centavo menos que el mínimo) a 72 meses: se rechaza', async () => {
      await calcular(page, '6399.99', '72');
      await verificarSinCalculo(page, MSG_ABONO_USADO);
    });

    await test.step('3. Abono de 6400 (igual al mínimo) a 72 meses: se calcula (R4)', async () => {
      await calcular(page, '6400', '72');
      await verificarResultado(page, R4);
    });

    await test.step('4. Abono de 31000 (monto de 1,000.00) a 12 meses: se calcula (R5)', async () => {
      await calcular(page, '31000', '12');
      await verificarResultado(page, R5);
    });

    await test.step('5. Abono de 31000.01 (monto de 999.99) a 12 meses: se rechaza', async () => {
      await calcular(page, '31000.01', '12');
      await verificarSinCalculo(page, MSG_MONTO_MINIMO);
    });
  });
});
