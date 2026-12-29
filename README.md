# Autobahn

Marketplace web de autos nuevos y usados de marcas alemanas (Audi, BMW, Mercedes-Benz, Porsche y
Volkswagen) en Panamá, con local en la Vía Ricardo J. Alfaro, al lado de la UTP. Es el sistema
que se prueba en el proyecto final de Ingeniería de Software Aplicada III (grupo 1GS134).

El plan de esta base está en `docs/plan-base.md`.

## Capturas

### Catálogo

![Catálogo con los filtros de búsqueda y las tarjetas de los autos](docs/capturas/catalogo.jpg)

### Ficha del auto

![Ficha de un auto con su foto, precio y especificaciones](docs/capturas/ficha.jpg)

### Calculadora de financiamiento

![Calculadora con el abono, el plazo y la cuota mensual resultante](docs/capturas/calculadora.jpg)

## Instalación

Requiere Node.js 22.13 o superior (la base de datos usa `node:sqlite`, que viene con Node; no hay
que instalar ningún servidor de base de datos).

```sh
npm install
npm start          # http://localhost:3000
```

La primera vez se crea `datos/autobahn.db` con los datos de prueba. Para volver a empezar:
`npm run bd:reiniciar`.

## Usuarios de prueba

| Rol | Correo | Contraseña |
|:--|:--|:--|
| Administrador | admin@autobahn.pa | Autobahn#2026 |
| Clientes | cliente1@prueba.pa a cliente8@prueba.pa | Prueba#2026 |

Los datos de prueba tienen 40 autos: 20 nuevos del inventario y 20 usados de los clientes
(16 Disponible, 3 En revisión y 1 Rechazada). El cliente 1 ya tiene 3 publicaciones activas, el
máximo de la RN-07, y el cliente 5 tiene una rechazada.

Cada auto tiene una foto real de referencia del modelo (no del auto exacto), tomada de Wikimedia
Commons con licencia libre. La ficha muestra el autor, la licencia y el enlace a la foto original;
la lista completa está en `docs/creditos-fotos.md`. Si una foto se cambia, hay que actualizar
`src/bd/fotos-semilla.js` y ese documento.

## Comandos

| Comando | Qué hace |
|:--|:--|
| `npm start` | Levanta el sistema en el puerto 3000 |
| `npm test` | Pruebas unitarias y de integración (Jest y Supertest) |
| `npm run test:cobertura` | Lo mismo, con el reporte de cobertura en `coverage/` |
| `npm run test:sistema` | Pruebas de sistema en el navegador (Playwright): Chromium, Firefox, WebKit y celular |
| `npm run test:sistema:sin-firefox` | Las mismas, sin Firefox (ver nota) |
| `npm run test:accesibilidad` | RNF-03: Lighthouse (Accesibilidad) en las 16 páginas, también las del cliente y del administrador; informes en `informes/lighthouse/` |
| `npm run test:carga` | RNF-01: prueba de carga con k6 en Docker, 500 autos y 20 usuarios simultáneos; resumen en `informes/carga/` |
| `npm run test:mutacion` | Pruebas de mutación con StrykerJS sobre `src/reglas/financiamiento.js` (RF-04) y `src/reglas/citas.js` (RF-07); informe en `informes/mutacion/` |
| `npm run test:ia` | Pruebas generadas con Claude en el E3 (`pruebas/ia/`), tal como las entregó la IA: RF-04 y RNF-03 (accesibilidad); servidor propio en el puerto 3400 |
| `npm run bd:reiniciar` | Borra la base local y las fotos que subieron los clientes, y crea la base de nuevo con los datos de prueba |

Las pruebas de sistema incluyen, en `pruebas/sistema/e3/`, los cinco casos del E2 automatizados en el E3
(CP-RF01, CP-RF04, CP-RF05, CP-RF07 y CP-RF08), con los mismos escenarios, datos y resultados esperados.
Cada caso levanta su propio servidor con la base de prueba en memoria y la fecha fija del 30/10/2026 a las
10:00. Son de escritorio: en el proyecto celular se omiten.

La primera vez que se usan las pruebas de sistema hay que descargar los navegadores:
`npx playwright install`.

**Nota sobre Firefox en macOS 27.** El Firefox que descarga Playwright 1.64 no arranca en macOS 27
("Could not find profile folder"), aunque Chromium y WebKit sí. En GitHub Actions las pruebas
corren en Ubuntu, donde Firefox funciona. En una Mac con macOS 27 se usa `test:sistema:sin-firefox`.

## Variables de entorno

| Variable | Uso | Valor por defecto |
|:--|:--|:--|
| `PORT` | Puerto del servidor | 3000 |
| `AUTOBAHN_BD` | Archivo de la base de datos; `:memory:` para una base temporal | `datos/autobahn.db` |
| `AUTOBAHN_FECHA` | Fecha fija del sistema, `AAAA-MM-DDTHH:MM:SS` | la fecha real |
| `SESION_SECRETO` | Secreto de las cookies de sesión | uno nuevo en cada arranque |
| `AUTOBAHN_SUBIDAS` | Carpeta de las fotos que suben los clientes (fuera de git) | `datos/subidas` |

Las pruebas fijan la fecha en el 20/10/2026 a las 10:00, porque las citas y el año de los autos
dependen del día.

## Estructura

```
src/
  app.js              crearApp({ db, reloj, secretoSesion }): la aplicación Express
  servidor.js         punto de entrada (npm start)
  reloj.js            fecha del sistema, fijable en las pruebas
  formato.js          precios B/., kilometraje y fechas dd/mm/aaaa (RNF-09)
  bd/                 esquema SQL, conexión y datos de prueba
  consultas/          consultas a la base de datos
  middleware/         sesión y control de acceso por rol (RNF-04)
  rutas/              páginas públicas, sesión, Mi cuenta y panel del administrador
  vistas/             plantillas EJS
publico/              hoja de estilos con la paleta (RNF-08) e imágenes
pruebas/
  unitarias/          Jest: reglas de negocio, formatos, reloj, base de datos y paleta (RNF-08)
  integracion/        Jest y Supertest: rutas con la base de datos
  sistema/            Playwright: prueba de humo y ancho de pantalla
.github/workflows/    integración continua
docs/                 plan de la base
```

## Estado de las funcionalidades

La base incluye lo que necesitan todas las funcionalidades: catálogo de solo lectura con
paginación, ficha del auto, inicio y cierre de sesión, Mis publicaciones, panel del administrador
y control de acceso por rol. Sobre ella se agregaron las ocho funcionalidades una por una, cada
una con sus pruebas y en su propio pull request, en el orden de prioridad del plan de pruebas
(Tabla 4 del E1). Las ocho están listas:

| Orden | Funcionalidad | Estado |
|:--|:--|:--|
| 1 | RF-04. Calcular el financiamiento de un auto | Lista: `/autos/:id/financiamiento`, regla en `src/reglas/financiamiento.js` |
| 2 | RF-07. Agendar una prueba de manejo | Lista: `/autos/:id/prueba-de-manejo`, regla en `src/reglas/citas.js`, Mis citas en Mi cuenta |
| 3 | RF-05. Publicar un auto usado | Lista: `/vender`, reglas en `src/reglas/publicacion.js`; queda En revisión hasta el RF-06 |
| 4 | RF-01. Registrar una cuenta de cliente | Lista: `/crear-cuenta`, reglas en `src/reglas/registro.js` |
| 5 | RF-06. Revisar una publicación de auto usado | Lista: `/admin/publicaciones`, reglas en `src/reglas/revision.js` |
| 6 | RF-08. Hacer una oferta por un auto usado | Lista: `/autos/:id/oferta`, reglas en `src/reglas/ofertas.js`, Mis ofertas y Ofertas recibidas en Mi cuenta |
| 7 | RF-02. Buscar autos con filtros | Lista: filtros y orden en `/catalogo`, reglas en `src/reglas/busqueda.js`, consulta en `construirConsulta` de `src/consultas/autos.js` |
| 8 | RF-03. Comparar autos | Lista: "Comparar" en las tarjetas y la ficha, tabla en `/comparacion`, reglas en `src/reglas/comparacion.js`; la lista vive en la sesión |

## Cambios a los requisitos

Cambios aprobados después del E1. Cada uno se refleja en el código, en sus pruebas y en el siguiente
entregable.

| Fecha | Requisito | Antes (E1) | Ahora |
|:--|:--|:--|:--|
| 27/10/2026 | RNF-08. Identidad visual | Paleta de Color Hunt: crema #F7F1DE, salvia #B0BA99, cobre #9D6638 y café #4E220F | Paleta de Coolors (https://coolors.co/palette/cfdbd5-e8eddf-f5cb5c-242423-333533): alabastro #E8EDDF para el fondo, platino #CFDBD5 para superficies secundarias, asfalto #242423 para el texto, la cabecera y los botones, grafito #333533 para el letrero y el pie, y azafrán #F5CB5C para el logotipo y los acentos. El azafrán sobre los fondos claros da 1.30:1, así que nunca es texto ahí; lo comprueba `pruebas/unitarias/paleta.test.js` |

## Defectos

Defectos que encontraron las pruebas automatizadas del E3, registrados como issues con sus pasos, evidencia
(`docs/defectos/`), severidad y prioridad. Los tres se corrigieron en el PR #15 y quedan cubiertos por pruebas
de regresión.

| ID | Issue | Defecto | Encontrado por | Corrección | Prueba que lo cubre |
|:--|:--|:--|:--|:--|:--|
| DEF-001 | #16 | La redirección después de iniciar sesión copiaba el parámetro `volver` (vulnerabilidad S5146 de SonarQube Cloud, seguridad E; RNF-04 y RNF-06) | SonarQube Cloud | ef6395d y 23ac082: la dirección de vuelta se rearma con datos validados | `pruebas/integracion/sesion.test.js` |
| DEF-002 | #17 | La calculadora no borraba el resultado al cambiar el abono o el plazo (CU-04, FA-3) | `pruebas/ia/cp-ia-rf04.spec.js` (Claude) | 15660e9: `publico/js/recalcular.js` | `pruebas/sistema/financiamiento.spec.js` |
| DEF-003 | #18 | Texto de ejemplo de los campos con contraste de 3.86:1 (RNF-03) | `pruebas/ia/cp-ia-rnf03.spec.js` (Claude) | 95fee64: `::placeholder` en grafito (10.37:1) | `pruebas/unitarias/paleta.test.js` |

## GitHub y SonarQube Cloud

1. Subir el repositorio a GitHub. Para usar SonarQube Cloud gratis, el repositorio debe ser público.
2. El workflow `.github/workflows/pruebas.yml` corre las pruebas en cada pull request y en cada
   cambio de `main`, en dos trabajos: Jest con SonarQube Cloud, y Playwright dentro de la imagen
   oficial de Playwright. Si se actualiza `@playwright/test`, hay que cambiar la versión de esa imagen.
3. En https://sonarcloud.io, importar el repositorio con la cuenta de GitHub, desactivar el
   análisis automático (Administration, Analysis Method) y copiar el token.
4. En GitHub, guardar el token como secreto del repositorio con el nombre `SONAR_TOKEN`.
5. Confirmar que `sonar.organization` y `sonar.projectKey` de `sonar-project.properties`
   coinciden con los que muestra SonarQube Cloud.

## Despliegue en Vercel

Hay una versión de demostración en https://autobahn-gules.vercel.app (proyecto `autobahn` de Vercel). El
proyecto no está conectado con GitHub: se despliega con la CLI de Vercel desde esta carpeta.

- `api/index.js` arma la aplicación como una sola función de Node.js y `vercel.json` le manda todas las
  rutas. Los archivos de `publico/` los sirve la CDN de Vercel.
- En Vercel solo se puede escribir en `/tmp`, así que la base SQLite y las fotos que suben los clientes viven
  ahí. Cada instancia de la función arranca con los datos de prueba. Lo que se crea en ella (cuentas,
  publicaciones, citas, ofertas) se pierde cuando la instancia se recicla, y otra instancia no ve esos datos ni
  las sesiones abiertas en la primera. Para que los datos duren haría falta una base de datos externa.
- La función fija la zona horaria de Panamá, porque las funciones de Vercel corren en UTC.
- El proyecto de Vercel tiene la variable `SESION_SECRETO` en producción y en vista previa. Los usuarios de
  prueba de este README también funcionan en la demostración.

Para volver a desplegar (con la CLI de Vercel y la sesión iniciada en la cuenta del proyecto):

```sh
vercel link --project autobahn   # solo la primera vez en esta carpeta
vercel deploy --prod
```
