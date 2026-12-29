// CP-RF05 automatizado: publicar un auto usado (CU-05, RN-07 y RN-08). Mismos escenarios del E2.
const { test, expect } = require('@playwright/test');
const {
  prepararAmbiente, ir, presionar, iniciarSesion, cerrarSesion, capturar, fotoDeTamano, archivo,
} = require('./ambiente');

test.describe.configure({ mode: 'serial' });

const CINCO_MB = 5 * 1024 * 1024;

test.describe('CP-RF05. Publicar un auto usado', () => {
  const ambiente = prepararAmbiente(test, 'rf05');

  async function llenar(datos) {
    const p = ambiente.pagina;
    for (const [campo, valor] of Object.entries(datos)) {
      const campoHtml = p.locator(`#${campo}`);
      if (await campoHtml.evaluate((el) => el.tagName === 'SELECT')) {
        await campoHtml.selectOption(valor);
      } else {
        await campoHtml.fill(valor);
      }
    }
  }

  async function venderMiAuto(correo) {
    const p = ambiente.pagina;
    await cerrarSesion(p);
    await iniciarSesion(ambiente, correo);
    await presionar(p, p.getByRole('link', { name: 'Vender mi auto' }));
    await expect(p.getByRole('heading', { name: 'Vender mi auto' })).toBeVisible();
  }

  async function enviar() {
    const p = ambiente.pagina;
    await presionar(p, p.getByRole('button', { name: 'Enviar a revisión' }));
  }

  async function esperarPublicada(codigo) {
    const p = ambiente.pagina;
    await expect(p.getByRole('heading', { name: 'Publicación enviada' })).toBeVisible();
    await expect(p.locator('main')).toContainText(codigo);
  }

  test('CP-RF05-01: una clienta con dos publicaciones activas publica su auto', async ({}, testInfo) => {
    const p = ambiente.pagina;
    await test.step('1. Iniciar sesión y presionar "Vender mi auto" en el menú', async () => {
      await venderMiAuto('cliente4@prueba.pa');
      await expect(p.locator('#marca option:not([value=""])'))
        .toHaveText(['Audi', 'BMW', 'Mercedes-Benz', 'Porsche', 'Volkswagen']);
    });
    await test.step('2. Elegir la marca y escribir los datos del auto', async () => {
      await llenar({
        marca: 'Volkswagen', modelo: 'Golf', anio: '2020', kilometraje: '45000', color: 'Gris Platino', precio: '18500',
      });
      await expect(p.locator('.campo-error')).toHaveCount(0);
    });
    await test.step('3. Elegir la transmisión y el combustible y escribir el motor y la descripción', async () => {
      await llenar({
        transmision: 'automatica', combustible: 'gasolina', motor: '1.4 TSI, 150 hp',
        descripcion: 'Golf en excelente estado, con mantenimientos en agencia y llantas nuevas.',
      });
      await expect(p.getByText('73 de 1,000 caracteres (mínimo 20)')).toBeVisible();
    });
    await test.step('4. Adjuntar las fotos', async () => {
      await p.locator('#fotos').setInputFiles([archivo('foto-prueba-1.jpg'), archivo('foto-prueba-2.png')]);
      await expect(p.locator('#miniaturas img')).toHaveCount(2);
    });
    await test.step('5. Presionar "Enviar a revisión"', async () => {
      await enviar();
      await esperarPublicada('AU-0041');
      await expect(p.getByRole('status')).toHaveText('Tu auto fue enviado a revisión. Llévalo al local de Autobahn '
        + 'en la Vía Ricardo J. Alfaro para su inspección.');
    });
    await test.step('6. Presionar "Ver mis publicaciones" y buscar en el catálogo los Volkswagen usados', async () => {
      await presionar(p, p.getByRole('link', { name: 'Ver mis publicaciones' }));
      const fila = p.locator('section:has(h2:text("Mis publicaciones")) tbody tr').filter({ hasText: 'AU-0041' });
      await expect(fila).toContainText('Volkswagen Golf');
      await expect(fila).toContainText('2020');
      await expect(fila).toContainText('En revisión');
      await ir(ambiente, '/catalogo?marca=Volkswagen&condicion=usado');
      const tarjetas = p.locator('.rejilla-autos h3');
      await expect(tarjetas).toHaveCount(4);
      await expect(tarjetas.filter({ hasText: /Golf.*2020|2020.*Golf/ })).toHaveCount(0);
    });
    await capturar(p, testInfo, 'CP-RF05-01');
  });

  test('CP-RF05-02: año, kilometraje y precio justo fuera de sus rangos y luego en sus límites', async ({}, testInfo) => {
    const p = ambiente.pagina;
    await test.step('1. Iniciar sesión, presionar "Vender mi auto", llenar el formulario y presionar "Enviar a revisión"',
      async () => {
        await venderMiAuto('cliente5@prueba.pa');
        await llenar({
          marca: 'Audi', modelo: 'A4', anio: '2010', kilometraje: '300001', color: 'Negro', precio: '1999.99',
          transmision: 'automatica', combustible: 'gasolina',
          descripcion: 'Sedán con mucho uso, ideal para restaurar o para repuestos.',
        });
        await p.locator('#fotos').setInputFiles([archivo('foto-prueba-1.jpg')]);
        await enviar();
        await expect(p.getByRole('alert')).toHaveText('Revisa los campos marcados.');
        await expect(p.locator('#error-anio')).toHaveText('El año debe estar entre 2011 y 2026');
        await expect(p.locator('#error-kilometraje')).toHaveText('El kilometraje debe estar entre 1 y 300,000 km');
        await expect(p.locator('#error-precio'))
          .toHaveText('El precio debe estar entre B/. 2,000.00 y B/. 300,000.00');
      });
    await test.step('2. Corregir los tres datos, volver a adjuntar la foto y presionar "Enviar a revisión"', async () => {
      await llenar({ anio: '2011', kilometraje: '300000', precio: '2000' });
      await p.locator('#fotos').setInputFiles([archivo('foto-prueba-1.jpg')]);
      await enviar();
      await esperarPublicada('AU-0042');
    });
    await capturar(p, testInfo, 'CP-RF05-02');
  });

  test('CP-RF05-03: un PDF, una foto de 5 MB más un byte y una de 5 MB exactos', async ({}, testInfo) => {
    const p = ambiente.pagina;
    await test.step('1. Iniciar sesión, presionar "Vender mi auto", llenar el formulario con el archivo y enviar',
      async () => {
        await venderMiAuto('cliente6@prueba.pa');
        await llenar({
          marca: 'BMW', modelo: '120i', anio: '2020', kilometraje: '41000', color: 'Blanco Alpino', precio: '21000',
          transmision: 'automatica', combustible: 'gasolina',
          descripcion: 'Hatchback deportivo con un solo dueño y la garantía de agencia vigente.',
        });
        await p.locator('#fotos').setInputFiles([archivo('factura.pdf')]);
        await enviar();
        await expect(p.locator('#error-fotos')).toHaveText('La foto factura.pdf no es JPG ni PNG');
      });
    await test.step('2. Adjuntar otra foto y presionar "Enviar a revisión"', async () => {
      await p.locator('#fotos').setInputFiles([fotoDeTamano('foto-5mb-mas-1.jpg', CINCO_MB + 1)]);
      await enviar();
      await expect(p.locator('#error-fotos')).toHaveText('La foto foto-5mb-mas-1.jpg pesa más de 5 MB');
    });
    await test.step('3. Adjuntar otra foto y presionar "Enviar a revisión"', async () => {
      await p.locator('#fotos').setInputFiles([fotoDeTamano('foto-5mb.jpg', CINCO_MB)]);
      await enviar();
      await esperarPublicada('AU-0043');
    });
    await capturar(p, testInfo, 'CP-RF05-03');
  });
});
