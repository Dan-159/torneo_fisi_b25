/* Torneo FISI: apartado de configuración (tema claro, oscuro o automático) */
'use strict';

(() => {
  const CLAVE = 'torneo_theme';
  const sistemaOscuro = matchMedia('(prefers-color-scheme: dark)');
  const OPCIONES = [
    { id: 'light', label: 'Claro', ic: 'sun' },
    { id: 'dark', label: 'Oscuro', ic: 'moon' },
    { id: 'auto', label: 'Automático', ic: 'settings' },
  ];

  let preferencia = 'light';
  try {
    const guardado = localStorage.getItem(CLAVE);
    if (OPCIONES.some((o) => o.id === guardado)) preferencia = guardado;
  } catch (e) {}

  function aplicar() {
    const tema = preferencia === 'auto' ? (sistemaOscuro.matches ? 'dark' : 'light') : preferencia;
    document.documentElement.setAttribute('data-theme', tema);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = tema === 'dark' ? '#0B1220' : '#0B356B';
  }

  function elegir(valor) {
    preferencia = valor;
    try { localStorage.setItem(CLAVE, valor); } catch (e) {}
    aplicar();
  }

  function abrirConfiguracion() {
    const m = openModal({
      title: 'Configuración',
      body: `
        <div class="label" style="margin-bottom:8px">Tema</div>
        <div class="cfg-opts">
          ${OPCIONES.map((o) => `
            <button type="button" class="cfg-opt" data-tema="${o.id}" aria-pressed="${o.id === preferencia}">
              ${svgIcon(o.ic)}<span>${o.label}</span>
            </button>`).join('')}
        </div>
        <p class="screen-sub" style="margin-top:10px">Automático sigue el tema de tu dispositivo. Se guarda en este navegador.</p>`,
      footer: '<button type="button" class="btn btn-orange" data-close>Listo</button>',
    });
    $$('[data-tema]', m.el).forEach((b) => {
      b.onclick = () => {
        elegir(b.dataset.tema);
        $$('[data-tema]', m.el).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      };
    });
  }

  window.abrirConfiguracionTema = abrirConfiguracion;
  const boton = $('#btn-config');
  if (boton) {
    boton.innerHTML = svgIcon('settings', 'ic-sm');
    boton.onclick = abrirConfiguracion;
  }
  sistemaOscuro.addEventListener('change', aplicar);
  aplicar();
})();