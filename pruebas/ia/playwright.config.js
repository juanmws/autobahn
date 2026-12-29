// E3, pruebas apoyadas con IA: ejecuta tal cual los casos que generó Claude (cp-ia-*.spec.js). Quedan fuera
// de las pruebas de sistema (testDir) porque usan su propia variable BASE. El servidor usa la fecha fija del plan
// de pruebas y una base en memoria. Uso: npm run test:ia
const path = require('node:path');
const { defineConfig, devices } = require('@playwright/test');

const PUERTO = 3400;
const RAIZ = path.join(__dirname, '..', '..');

process.env.BASE = process.env.BASE || `http://localhost:${PUERTO}`;

module.exports = defineConfig({
  testDir: __dirname,
  outputDir: path.join(RAIZ, 'test-results', 'ia'),
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: path.join(RAIZ, 'informes', 'ia') }]],
  // evidencia: una captura al final de cada prueba; el código generado no se modifica
  use: { locale: 'es-PA', screenshot: { mode: 'on', fullPage: true }, viewport: { width: 1280, height: 800 } },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: 'node --disable-warning=ExperimentalWarning src/servidor.js',
    cwd: RAIZ,
    url: `http://localhost:${PUERTO}`,
    reuseExistingServer: false,
    env: {
      PORT: String(PUERTO),
      AUTOBAHN_BD: ':memory:',
      AUTOBAHN_FECHA: '2026-10-30T10:00:00',
      SESION_SECRETO: 'secreto-de-las-pruebas-con-ia',
      AUTOBAHN_SUBIDAS: 'test-results/subidas-ia',
    },
  },
});
