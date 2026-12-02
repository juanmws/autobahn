// Función de Vercel: Autobahn completo como una sola función de Node.js. vercel.json manda aquí todas
// las rutas que no son archivos de publico/ (esos los sirve la CDN de Vercel).
//
// En Vercel solo /tmp se puede escribir, así que la base de datos y las fotos que suben los clientes
// viven ahí: cada instancia de la función arranca con los datos de prueba, y lo que se crea en ella
// (cuentas, publicaciones, citas, ofertas) dura mientras la instancia siga viva. Es un despliegue de
// demostración; para datos que duren haría falta una base de datos externa.
//
// Variables de entorno (las mismas de src/servidor.js):
//   SESION_SECRETO   secreto de las cookies de sesión (se configura en el proyecto de Vercel)
//   AUTOBAHN_BD      archivo de la base (/tmp/autobahn.db)
//   AUTOBAHN_SUBIDAS carpeta de las fotos que suben los clientes (/tmp/subidas)
//   AUTOBAHN_FECHA   fecha fija del sistema, solo para pruebas

// Las funciones de Vercel corren en UTC; Autobahn calcula el día y las horas de las citas en la hora
// de Panamá (UTC-5, sin horario de verano), como en el equipo donde se desarrolló.
process.env.TZ = 'America/Panama';

const crypto = require('node:crypto');
const { abrirBaseDeDatos } = require('../src/bd/conexion');
const { sembrar } = require('../src/bd/semilla');
const { crearReloj } = require('../src/reloj');
const { crearApp } = require('../src/app');

const db = abrirBaseDeDatos(process.env.AUTOBAHN_BD || '/tmp/autobahn.db');
if (db.prepare('SELECT COUNT(*) AS n FROM usuarios').get().n === 0) {
  sembrar(db);
}

if (!process.env.SESION_SECRETO) {
  console.warn('Falta SESION_SECRETO: cada instancia usará un secreto propio y las sesiones no pasarán de una a otra.');
}

module.exports = crearApp({
  db,
  reloj: crearReloj(process.env.AUTOBAHN_FECHA),
  secretoSesion: process.env.SESION_SECRETO || crypto.randomBytes(32).toString('hex'),
  carpetaSubidas: process.env.AUTOBAHN_SUBIDAS || '/tmp/subidas',
});
