// CU-04, FA-3 (DEF-002): si el usuario cambia el abono o el plazo después de calcular, el resultado anterior se
// borra, porque ya no corresponde a lo que dice el formulario. El nuevo resultado aparece al presionar "Calcular".
// Va en un bloque propio: porcentaje.js también declara "formulario" en el ámbito global de la página.
{
  const resultado = document.querySelector('.resultado');
  const formulario = document.querySelector('form[data-precio-centavos]');

  if (resultado && formulario) {
    const borrar = () => resultado.remove();
    formulario.querySelector('#abono')?.addEventListener('input', borrar);
    formulario.querySelector('#plazo')?.addEventListener('change', borrar);
  }
}
