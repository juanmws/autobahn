const express = require('express');
const bcrypt = require('bcryptjs');
const { iniciarSesion } = require('../middleware/autenticacion');

const MENSAJE_FALLIDO = 'Correo o contraseña incorrectos.';

// DEF-001 (SonarQube Cloud, regla S5146): después de iniciar sesión solo se vuelve a una de las páginas que
// piden sesión, y la dirección se rearma con datos validados en lugar de copiar la que llegó. Cualquier otra
// cosa lleva al inicio.
// Origen ficticio, solo para interpretar la ruta con URL; nunca se le hace una solicitud
const ORIGEN = 'https://autobahn.invalid';
const PAGINAS_FIJAS = ['/mi-cuenta', '/vender', '/admin', '/admin/publicaciones'];
const ACCIONES_REVISION = ['aprobar', 'rechazar'];

const dos = (n) => String(n).padStart(2, '0');

function fechaValida(texto) {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto ?? '');
  return partes ? `${Number(partes[1])}-${dos(Number(partes[2]))}-${dos(Number(partes[3]))}` : null;
}

function horaValida(texto) {
  const partes = /^(\d{1,2})$/.exec(texto ?? '');
  return partes ? String(Number(partes[1])) : null;
}

function codigo(prefijo, numero) {
  return `${prefijo}-${String(Number(numero)).padStart(4, '0')}`;
}

function conConsulta(ruta, pares) {
  const consulta = new URLSearchParams(pares.filter(([, valor]) => valor !== null)).toString();
  return consulta ? `${ruta}?${consulta}` : ruta;
}

function destinoSeguro(volver) {
  if (typeof volver !== 'string' || !volver.startsWith('/') || volver.startsWith('//')) {
    return '/';
  }
  let url;
  try {
    url = new URL(volver, ORIGEN);
  } catch {
    return '/';
  }
  if (url.origin !== ORIGEN) {
    return '/';
  }
  const ruta = url.pathname;
  const consulta = url.searchParams;

  const fija = PAGINAS_FIJAS.find((pagina) => pagina === ruta);
  if (fija) {
    return fija;
  }
  let partes = /^\/autos\/(\d{1,9})\/oferta$/.exec(ruta);
  if (partes) {
    return `/autos/${Number(partes[1])}/oferta`;
  }
  partes = /^\/autos\/(\d{1,9})\/prueba-de-manejo$/.exec(ruta);
  if (partes) {
    return conConsulta(`/autos/${Number(partes[1])}/prueba-de-manejo`, [
      ['fecha', fechaValida(consulta.get('fecha'))],
      ['hora', horaValida(consulta.get('hora'))],
      ['licencia', fechaValida(consulta.get('licencia'))],
    ]);
  }
  partes = /^\/publicaciones\/AU-(\d{4,6})$/.exec(ruta);
  if (partes) {
    return `/publicaciones/${codigo('AU', partes[1])}`;
  }
  partes = /^\/admin\/publicaciones\/AU-(\d{4,6})$/.exec(ruta);
  if (partes) {
    const accion = ACCIONES_REVISION.find((nombre) => nombre === consulta.get('accion')) ?? null;
    return conConsulta(`/admin/publicaciones/${codigo('AU', partes[1])}`, [['accion', accion]]);
  }
  partes = /^\/citas\/PM-(\d{4,6})$/.exec(ruta);
  if (partes) {
    return `/citas/${codigo('PM', partes[1])}`;
  }
  return '/';
}

function rutasSesion({ db }) {
  const router = express.Router();
  const buscarPorCorreo = db.prepare('SELECT id, hash_contrasena FROM usuarios WHERE correo = ?');

  router.get('/iniciar-sesion', (req, res) => {
    if (req.usuario) {
      return res.redirect('/');
    }
    res.render('iniciar-sesion', { titulo: 'Iniciar sesión', volver: req.query.volver ?? '', correo: '', error: null });
  });

  router.post('/iniciar-sesion', async (req, res) => {
    const correo = String(req.body.correo ?? '').trim().toLowerCase();
    const contrasena = String(req.body.contrasena ?? '');
    const volver = req.query.volver ?? '';
    const cuenta = buscarPorCorreo.get(correo);

    if (!cuenta || !(await bcrypt.compare(contrasena, cuenta.hash_contrasena))) {
      return res.status(401).render('iniciar-sesion', { titulo: 'Iniciar sesión', volver, correo, error: MENSAJE_FALLIDO });
    }

    await iniciarSesion(req, cuenta.id);
    res.redirect(destinoSeguro(volver));
  });

  router.post('/cerrar-sesion', (req, res, next) => {
    req.session.destroy((error) => {
      if (error) {
        return next(error);
      }
      res.clearCookie('autobahn.sid');
      res.redirect('/');
    });
  });

  return router;
}

module.exports = { rutasSesion, destinoSeguro };
