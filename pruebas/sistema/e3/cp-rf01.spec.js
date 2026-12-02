// CP-RF01 automatizado: registrar una cuenta de cliente (CU-01, RN-02). Mismos escenarios del E2.
const { test, expect } = require('@playwright/test');
const { prepararAmbiente, ir, presionar, cerrarSesion, capturar } = require('./ambiente');

test.describe.configure({ mode: 'serial' });

test.describe('CP-RF01. Registrar una cuenta de cliente', () => {
  const ambiente = prepararAmbiente(test, 'rf01');

  async function llenar(datos) {
    for (const [campo, valor] of Object.entries(datos)) {
      await ambiente.pagina.locator(`#${campo}`).fill(valor);
    }
  }

  async function registrarme() {
    const p = ambiente.pagina;
    await p.locator('#terminos').check();
    await presionar(p, p.getByRole('button', { name: 'Registrarme' }));
  }

  async function abrirCrearCuenta() {
    const p = ambiente.pagina;
    await cerrarSesion(p);
    await presionar(p, p.getByRole('link', { name: 'Crear cuenta' }));
    await expect(p.getByRole('heading', { name: 'Crear cuenta' })).toBeVisible();
  }

  test('CP-RF01-01: una visitante mayor de edad se registra con datos válidos', async ({}, testInfo) => {
    const p = ambiente.pagina;
    await test.step('1. Abrir Autobahn y presionar "Crear cuenta" en el menú', async () => {
      await ir(ambiente, '/');
      await presionar(p, p.getByRole('link', { name: 'Crear cuenta' }));
      for (const campo of ['Nombre', 'Apellido', 'Cédula', 'Fecha de nacimiento', 'Celular', 'Correo',
        'Confirma la contraseña']) {
        await expect(p.getByLabel(campo, { exact: true })).toBeVisible();
      }
      await expect(p.getByLabel('Contraseña', { exact: true })).toBeVisible();
      await expect(p.getByLabel(/Acepto los términos de uso/)).toBeVisible();
    });
    await test.step('2. Escribir los datos en cada campo', async () => {
      await llenar({
        nombre: 'María', apellido: 'Gómez', cedula: '8-1020-3344', fechaNacimiento: '2000-05-15',
        telefono: '6555-1234', correo: 'maria.gomez@prueba.pa', contrasena: 'Autobahn2026', confirmacion: 'Autobahn2026',
      });
      await expect(p.locator('.campo-error')).toHaveCount(0);
    });
    await test.step('3. Marcar "Acepto los términos de uso" y presionar "Registrarme"', async () => {
      await registrarme();
      await expect(p.getByText('Bienvenido a Autobahn, María')).toBeVisible();
      await expect(p.getByRole('link', { name: 'Mi cuenta' }).first()).toBeVisible();
      await expect(p.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
    });
    await capturar(p, testInfo, 'CP-RF01-01');
  });

  test('CP-RF01-02: quien cumple 18 años mañana no se registra; quien los cumple hoy, sí', async ({}, testInfo) => {
    const p = ambiente.pagina;
    await test.step('1. Cerrar la sesión anterior, abrir "Crear cuenta", escribir los datos y presionar "Registrarme"',
      async () => {
        await abrirCrearCuenta();
        await llenar({
          nombre: 'Andrés', apellido: 'Ortega', cedula: '8-1030-4455', fechaNacimiento: '2008-10-31',
          telefono: '6555-2233', correo: 'andres.ortega@prueba.pa', contrasena: 'Autobahn2026',
          confirmacion: 'Autobahn2026',
        });
        await registrarme();
        await expect(p.locator('#error-fechaNacimiento'))
          .toHaveText('Debes tener 18 años o más para crear una cuenta');
        await expect(p.getByRole('heading', { name: 'Crear cuenta' })).toBeVisible();
      });
    await test.step('2. Cambiar la fecha de nacimiento, volver a escribir la contraseña y presionar "Registrarme"',
      async () => {
        await llenar({ fechaNacimiento: '2008-10-30', contrasena: 'Autobahn2026', confirmacion: 'Autobahn2026' });
        await registrarme();
        await expect(p.getByText('Bienvenido a Autobahn, Andrés')).toBeVisible();
      });
    await capturar(p, testInfo, 'CP-RF01-02');
  });

  test('CP-RF01-03: la cédula y el correo ya registrados se rechazan', async ({}, testInfo) => {
    const p = ambiente.pagina;
    const yaExiste = p.getByRole('alert').filter({ hasText: 'Ya existe una cuenta con esa cédula o ese correo' });
    await test.step('1. Cerrar la sesión anterior, abrir "Crear cuenta", escribir los datos y presionar "Registrarme"',
      async () => {
        await abrirCrearCuenta();
        await llenar({
          nombre: 'Pedro', apellido: 'Vargas', cedula: '8-411-920', fechaNacimiento: '1993-06-20',
          telefono: '6555-4455', correo: 'pedro.vargas@prueba.pa', contrasena: 'Autobahn2026',
          confirmacion: 'Autobahn2026',
        });
        await registrarme();
        await expect(yaExiste).toBeVisible();
        await expect(yaExiste.getByRole('link', { name: 'Iniciar sesión' })).toBeVisible();
      });
    await test.step('2. Cambiar la cédula y el correo, volver a escribir la contraseña y presionar "Registrarme"',
      async () => {
        await llenar({
          cedula: '8-1050-6677', correo: 'cliente2@prueba.pa', contrasena: 'Autobahn2026', confirmacion: 'Autobahn2026',
        });
        await registrarme();
        await expect(yaExiste).toBeVisible();
      });
    await test.step('3. Presionar "Iniciar sesión" e intentar entrar con el correo del primer intento', async () => {
      await presionar(p, yaExiste.getByRole('link', { name: 'Iniciar sesión' }));
      await p.locator('#correo').fill('pedro.vargas@prueba.pa');
      await p.locator('#contrasena').fill('Autobahn2026');
      await presionar(p, p.locator('main button[type=submit]'));
      await expect(p.getByText('Correo o contraseña incorrectos.')).toBeVisible();
    });
    await capturar(p, testInfo, 'CP-RF01-03');
  });
});
