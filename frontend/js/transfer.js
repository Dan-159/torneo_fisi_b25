/* Kchorros FC · Login único + Selector de 2 portales + TransferKchorros (Estilo SaaS con barra lateral) */
'use strict';

function fmtValorK(val, siCero = 'Libre') {
  const n = Number(val || 0);
  if (n <= 0) return siCero;
  return Number.isInteger(n) ? `$ ${n}K` : `$ ${n.toFixed(1)}K`;
}

function inicialesJugador(nombre) {
  const p = String(nombre || 'J').trim().split(/\s+/).filter(Boolean);
  if (p.length >= 2) return (p[0][0] + p[1][0]).toUpperCase();
  return (p[0] || 'J').slice(0, 2).toUpperCase();
}

function etiquetaRolUsuario() {
  const u = state.data?.usuario;
  if (!u) return { txt: 'Invitado', cls: '' };
  const pj = state.data?.perfil_jugador || {};
  if (u.rol === 'admin') {
    if (pj.es_capitan && pj.equipo_nombre) return { txt: `Admin · Cap. ${pj.equipo_nombre}`, cls: 'admin' };
    return { txt: 'Admin', cls: 'admin' };
  }
  if (pj.es_capitan && pj.equipo_nombre) return { txt: `Capitán · ${pj.equipo_nombre}`, cls: 'capitan' };
  if (pj.jugador_id) return { txt: pj.equipo_nombre ? `Jugador · ${pj.equipo_nombre}` : 'Agente libre', cls: '' };
  return { txt: 'Usuario · Base 25', cls: '' };
}

function esRutaLogin(r) {
  return r === 'login';
}

function esRutaSelector(r) {
  return !r || r === 'selector' || r === 'inicio';
}

function esRutaTransfer(r) {
  return ['transfer', 'clubes', 'jugadores', 'jugador', 'mercado', 'ofertas', 'admin-transfer'].includes(r);
}

function entrarComoInvitado() {
  state.guestMode = true;
  try { sessionStorage.setItem('kfc_guest', '1'); } catch {}
  state.route = 'selector';
  location.hash = '#/selector';
  renderView();
}

async function salirAlLogin() {
  if (state.data?.usuario) {
    try { await api('/auth/logout', { method: 'POST' }); } catch {}
  }
  state.guestMode = false;
  try { sessionStorage.removeItem('kfc_guest'); } catch {}
  state.slip = [];
  state.mercadoData = null;
  state.ofertasData = null;
  state.transferData = null;
  state.transferDrawerOpen = false;
  state.route = 'login';
  location.hash = '#/login';
  toast(state.data?.usuario ? 'Sesión cerrada' : 'Volviste al acceso principal');
  await cargarTodo();
}

async function cargarTransferHub() {
  const q = state.torneoId ? `?torneo_id=${state.torneoId}` : '';
  state.transferData = await api('/transferkchorros' + q);
  return state.transferData;
}

/* ================================================================ PANTALLA 1: LOGIN ÚNICO CENTRADO */
function renderLoginGate() {
  const cfg = state.data?.torneo || {};
  const dom = cfg.dominio_permitido || '@unmsm.edu.pe';
  let modo = 'login'; // 'login' | 'registro' | 'otp'
  let correoPend = '';
  let devCodigo = '';

  const pintar = () => {
    let formHtml = '';
    if (modo === 'login') {
      formHtml = `
        <div class="ts-seg">
          <button type="button" class="ts-seg-btn active" data-lm="login">Iniciar sesión</button>
          <button type="button" class="ts-seg-btn" data-lm="registro">Crear cuenta</button>
        </div>
        <form id="f-gate-login" class="stack" style="gap:14px">
          <div class="field">
            <label class="label" for="gl-correo">Correo institucional</label>
            <input id="gl-correo" name="correo" type="email" class="input" placeholder="nombre${esc(dom)}" required autofocus />
          </div>
          <div class="field">
            <label class="label" for="gl-clave">Contraseña</label>
            <input id="gl-clave" name="clave" type="password" class="input" placeholder="Ingresa tu contraseña" required />
          </div>
          <div id="gate-err" class="alert err hidden"></div>
          <button type="submit" class="ts-btn-primary" style="width:100%">Ingresar</button>
        </form>`;
    } else if (modo === 'registro') {
      formHtml = `
        <div class="ts-seg">
          <button type="button" class="ts-seg-btn" data-lm="login">Iniciar sesión</button>
          <button type="button" class="ts-seg-btn active" data-lm="registro">Crear cuenta</button>
        </div>
        <form id="f-gate-reg" class="stack" style="gap:13px">
          <div style="padding:10px 12px;border-radius:10px;background:var(--kfc-sky-soft);border:1px solid var(--kfc-sky-border);font-size:12.5px;color:var(--kfc-ink);line-height:1.45">
            ${cfg.solo_dominio ? `Usa tu correo <strong>${esc(dom)}</strong>. ` : ''}Te enviaremos un código de 6 dígitos para activar tu cuenta y tu saldo virtual inicial de <strong class="num">${fmtMoney(cfg.saldo_inicial || 100)}</strong>.
          </div>
          <div class="field">
            <label class="label" for="gr-nom">Nombre y apellido</label>
            <input id="gr-nom" name="nombre" class="input" placeholder="Ej. Carlos Mendoza" minlength="2" required />
          </div>
          <div class="field">
            <label class="label" for="gr-cor">Correo ${cfg.solo_dominio ? esc(dom) : ''}</label>
            <input id="gr-cor" name="correo" type="email" class="input" placeholder="tu.nombre${esc(dom)}" required />
          </div>
          <div class="field">
            <label class="label" for="gr-clv">Contraseña (mín. 6 caracteres)</label>
            <input id="gr-clv" name="clave" type="password" minlength="6" class="input" required />
          </div>
          <div id="gate-err" class="alert err hidden"></div>
          <button type="submit" class="ts-btn-primary" style="width:100%">Enviar código de verificación</button>
        </form>`;
    } else {
      formHtml = `
        <form id="f-gate-otp" class="stack" style="gap:14px">
          <div style="padding:11px 13px;border-radius:10px;background:var(--kfc-green-bg);color:var(--kfc-green);font-size:12.5px;line-height:1.45">
            Código generado para <strong>${esc(correoPend)}</strong>.
            ${devCodigo ? `<br><strong>Modo local:</strong> tu código es <strong class="num" style="font-size:16px">${esc(devCodigo)}</strong>` : 'Revisa tu bandeja de entrada o correo no deseado.'}
          </div>
          <div class="field">
            <label class="label" for="go-cod">Código de 6 dígitos</label>
            <input id="go-cod" name="codigo" inputmode="numeric" maxlength="6" class="input num" style="font-size:20px;text-align:center;letter-spacing:6px" value="${esc(devCodigo)}" placeholder="000000" required />
          </div>
          <div id="gate-err" class="alert err hidden"></div>
          <button type="submit" class="ts-btn-primary" style="width:100%">Confirmar cuenta</button>
          <button type="button" id="btn-gate-back" class="ts-btn-outline" style="width:100%">Volver al registro</button>
        </form>`;
    }

    $('#view').innerHTML = `
      <main class="ts-auth-page">
        <section class="ts-auth-card" aria-label="Acceso Kchorros FC">
          <div class="ts-auth-head">
            <div class="ts-brand-lockup">
              <span class="ts-brand-icon">KFC</span>
              <div>
                <div class="ts-brand-title">Kchorros FC</div>
                <div class="ts-brand-sub">Base 25 FISI · UNMSM</div>
              </div>
            </div>
            <span class="ts-pill-green">Acceso único</span>
          </div>

          ${formHtml}

          <div class="ts-auth-divider">o explora sin cuenta</div>
          <button type="button" id="btn-gate-guest" class="ts-btn-outline" style="width:100%">
            ${svgIcon('users', 'ic-sm')}
            <span>Entrar como invitado</span>
          </button>
          <p class="ts-auth-foot">
            Como invitado puedes consultar clubes, plantillas, estadísticas y cuotas sin apostar ni enviar ofertas.
          </p>
        </section>
      </main>`;

    $$('[data-lm]').forEach((b) => { b.onclick = () => { modo = b.dataset.lm; pintar(); }; });
    if ($('#btn-gate-back')) $('#btn-gate-back').onclick = () => { modo = 'registro'; pintar(); };
    if ($('#btn-gate-guest')) $('#btn-gate-guest').onclick = entrarComoInvitado;

    const fLog = $('#f-gate-login');
    if (fLog) {
      fLog.onsubmit = async (e) => {
        e.preventDefault();
        const err = $('#gate-err');
        err.classList.add('hidden');
        try {
          await api('/auth/login', {
            method: 'POST',
            body: { correo: fLog.correo.value.trim(), clave: fLog.clave.value },
          });
          state.guestMode = false;
          try { sessionStorage.removeItem('kfc_guest'); } catch {}
          state.route = 'selector';
          location.hash = '#/selector';
          toast('Bienvenido a Kchorros FC');
          await cargarTodo();
        } catch (ex) {
          err.textContent = ex.message;
          err.classList.remove('hidden');
        }
      };
    }

    const fReg = $('#f-gate-reg');
    if (fReg) {
      fReg.onsubmit = async (e) => {
        e.preventDefault();
        const err = $('#gate-err');
        err.classList.add('hidden');
        try {
          const r = await api('/auth/solicitar-codigo', {
            method: 'POST',
            body: { nombre: fReg.nombre.value.trim(), correo: fReg.correo.value.trim(), clave: fReg.clave.value },
          });
          correoPend = fReg.correo.value.trim().toLowerCase();
          devCodigo = r.dev_codigo || '';
          modo = 'otp';
          pintar();
        } catch (ex) {
          err.textContent = ex.message;
          err.classList.remove('hidden');
        }
      };
    }

    const fOtp = $('#f-gate-otp');
    if (fOtp) {
      fOtp.onsubmit = async (e) => {
        e.preventDefault();
        const err = $('#gate-err');
        err.classList.add('hidden');
        try {
          await api('/auth/verificar-registro', {
            method: 'POST',
            body: { correo: correoPend, codigo: fOtp.codigo.value.trim() },
          });
          state.guestMode = false;
          try { sessionStorage.removeItem('kfc_guest'); } catch {}
          state.route = 'selector';
          location.hash = '#/selector';
          toast('Cuenta verificada y saldo acreditado');
          await cargarTodo();
        } catch (ex) {
          err.textContent = ex.message;
          err.classList.remove('hidden');
        }
      };
    }
  };

  pintar();
}

/* ================================================================ PANTALLA 2: SELECTOR DE 2 PORTALES */
async function renderPortalSelector() {
  const d = state.data;
  const u = d.usuario;
  const esInvitado = !u;
  const rol = etiquetaRolUsuario();

  if (!state.transferData) {
    try { await cargarTransferHub(); } catch {}
  }
  const td = state.transferData || {};
  const clubesCnt = (td.clubes || []).length;
  const jugsCnt = (td.top_valiosos || []).length;
  const topVal = (td.top_valiosos || [])[0];
  const prox = td.proximo_partido;

  $('#view').innerHTML = `
    <div class="ts-sel-page">
      <header class="ts-sel-bar">
        <div class="ts-brand-lockup">
          <span class="ts-brand-icon">KFC</span>
          <div>
            <div class="ts-brand-title">Kchorros FC</div>
            <div class="ts-brand-sub">Portal unificado · Base 25 FISI</div>
          </div>
        </div>

        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          ${u ? `
            <span class="ts-pill-blue">${esc(u.nombre)} · ${esc(rol.txt)}</span>
            <span class="ts-pill-green num">${fmtMoney(u.saldo)}</span>
          ` : `
            <span class="ts-pill-amber">Modo invitado · Solo lectura</span>
          `}
          <button type="button" id="btn-sel-theme" class="ts-btn-outline" style="padding:7px 10px" title="Cambiar tema">
            ${svgIcon('settings', 'ic-sm')}
          </button>
          <button type="button" id="btn-sel-exit" class="ts-btn-outline" style="padding:7px 12px">
            ${svgIcon(u ? 'logout' : 'user', 'ic-sm')}
            <span>${u ? 'Cerrar sesión' : 'Iniciar sesión'}</span>
          </button>
        </div>
      </header>

      <main class="ts-sel-main">
        <h1 class="ts-sel-h1">${u ? `Hola, ${esc(u.nombre.split(' ')[0])}` : 'Explora Kchorros FC'}</h1>
        <p class="ts-sel-sub">
          ${esInvitado
            ? 'Estás en modo invitado. Elige un portal para consultar plantillas, estadísticas o cuotas sin apostar.'
            : 'Selecciona el portal al que deseas ingresar con tu cuenta verificada.'}
        </p>

        <div class="ts-portal-grid">
          <article class="ts-portal-card" id="card-go-transfer" role="button" tabindex="0">
            <div class="stack" style="gap:12px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
                <span class="ts-pill-blue">Mercado y plantillas</span>
                ${svgIcon('shield', 'ic-sm')}
              </div>
              <div>
                <h2 class="ts-portal-title">TransferKchorros</h2>
                <p class="ts-portal-desc">
                  ${esInvitado
                    ? 'Consulta los 6 clubes de la Base 25, plantillas completas, valores de mercado, historial de traspasos y estadísticas.'
                    : 'Gestiona plantillas, valores de mercado, cláusulas, historial de fichajes y traspasos con aprobación de capitanes y jugador.'}
                </p>
              </div>
            </div>

            <div class="ts-portal-meta">
              <div style="min-width:0">
                <div style="font-size:12px;color:var(--kfc-muted)">${clubesCnt} clubes · ${jugsCnt} jugadores</div>
                <div style="font-weight:700;font-size:13.5px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                  ${topVal ? `Más valioso: ${esc(topVal.nombre)}` : 'Base de datos oficial'}
                </div>
              </div>
              ${topVal ? `<span class="tm-val-pill num">${fmtValorK(topVal.valor_mercado)}</span>` : ''}
            </div>

            <div class="ts-btn-primary" style="width:100%">
              <span>Entrar a TransferKchorros</span>
              ${svgIcon('chevronRight', 'ic-sm')}
            </div>
          </article>

          <article class="ts-portal-card bet" id="card-go-bet" role="button" tabindex="0">
            <div class="stack" style="gap:12px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
                <span class="ts-pill-amber">Predicciones · Saldo virtual</span>
                ${svgIcon('trophy', 'ic-sm')}
              </div>
              <div>
                <h2 class="ts-portal-title">BetKchorros</h2>
                <p class="ts-portal-desc">
                  ${esInvitado
                    ? 'Revisa partidos, cuotas actualizadas, tabla de posiciones, llaves eliminatorias y ranking. Inicia sesión para apostar.'
                    : 'Pronostica cada fecha del torneo con saldo virtual, arma combinadas y compite en el ranking de la Base 25.'}
                </p>
              </div>
            </div>

            <div class="ts-portal-meta">
              ${prox ? `
                <div style="min-width:0">
                  <div style="font-size:12px;color:var(--kfc-orange);font-weight:700">${esc(prox.fase)} · ${esc(d.torneo?.nombre || '')}</div>
                  <div style="font-weight:700;font-size:13.5px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                    ${esc(prox.local.nombre)} vs ${esc(prox.visitante.nombre)}
                  </div>
                </div>
                <span class="tm-val-pill num" style="background:var(--kfc-orange-soft);border-color:rgba(240,78,0,.22);color:var(--kfc-orange)">
                  ${fmtOdd(prox.cuotas?.['1x2']?.['1'])} / ${fmtOdd(prox.cuotas?.['1x2']?.['2'])}
                </span>` : `
                <div>
                  <div style="font-size:12px;color:var(--kfc-orange);font-weight:700">${esc(d.torneo?.nombre || 'Torneo activo')}</div>
                  <div style="font-weight:700;font-size:13.5px;margin-top:2px">Tabla, resultados y llaves eliminatorias</div>
                </div>`}
            </div>

            <div class="ts-btn-orange" style="width:100%">
              <span>Entrar a BetKchorros</span>
              ${svgIcon('chevronRight', 'ic-sm')}
            </div>
          </article>
        </div>
      </main>
    </div>`;

  const goT = () => { state.route = 'transfer'; location.hash = '#/transfer'; renderView(); };
  const goB = () => { state.activeMatchId = null; state.route = 'partidos'; location.hash = '#/partidos'; renderView(); };
  $('#card-go-transfer').onclick = goT;
  $('#card-go-bet').onclick = goB;
  $('#card-go-transfer').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goT(); } };
  $('#card-go-bet').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goB(); } };
  $('#btn-sel-exit').onclick = salirAlLogin;
  $('#btn-sel-theme').onclick = () => { if (window.abrirConfiguracionTema) window.abrirConfiguracionTema(); };
}

/* ================================================================ SHELL BARRA LATERAL TRANSFERKCHORROS */
function renderTransferShell(activeId, mainHtml, onBind) {
  const d = state.data || {};
  const u = d.usuario;
  const esAdmin = u?.rol === 'admin';
  const pj = d.perfil_jugador || {};
  const rol = etiquetaRolUsuario();
  const td = state.transferData || {};
  const clubesCnt = (td.clubes || []).length;
  const jugsCnt = (td.top_valiosos || []).length;
  const torneos = d.torneos || [];
  const selTorneoId = Number(state.torneoId || d.torneo_actual_id || (torneos[0]?.id || 0));

  const cntClubPend = Number(pj.ofertas_club_pendientes || 0);
  const cntOfertas = Number(pj.ofertas_pendientes || 0) + Number(pj.notificaciones_no_leidas || 0);

  const navItems = [
    { id: 'transfer', label: 'Inicio', ic: 'home', count: null },
    { id: 'clubes', label: 'Clubes', ic: 'shield', count: clubesCnt || null },
    { id: 'jugadores', label: 'Jugadores', ic: 'users', count: jugsCnt || null },
  ];
  if (u && (pj.es_capitan || esAdmin)) {
    navItems.push({ id: 'mercado', label: 'Mercado', ic: 'swap', count: cntClubPend > 0 ? cntClubPend : null, alert: cntClubPend > 0 });
  }
  if (u) {
    navItems.push({ id: 'ofertas', label: 'Ofertas y Avisos', ic: 'mail', count: cntOfertas > 0 ? cntOfertas : null, alert: cntOfertas > 0 });
  }
  if (esAdmin) {
    navItems.push({ id: 'admin-transfer', label: 'Panel Admin', ic: 'settings', count: null });
  }

  const drawerOpen = Boolean(state.transferDrawerOpen);

  $('#view').innerHTML = `
    <div class="ts-mob-bar">
      <div style="display:flex;align-items:center;gap:10px;min-width:0">
        <button type="button" id="ts-mob-open" class="ts-btn-outline" style="padding:6px 8px" aria-label="Abrir menú">
          ${svgIcon('menu', 'ic-sm')}
        </button>
        <div class="ts-brand-lockup" style="gap:8px;min-width:0">
          <span class="ts-brand-icon" style="width:30px;height:30px;font-size:13px;border-radius:8px">TK</span>
          <span class="ts-brand-title" style="font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">TransferKchorros</span>
        </div>
      </div>
      <button type="button" id="ts-mob-bet" class="ts-btn-outline" style="padding:6px 10px;font-size:12px">BetKchorros</button>
    </div>

    <div class="ts-drawer-backdrop ${drawerOpen ? 'open' : ''}" id="ts-drawer-bg"></div>

    <div class="ts-shell">
      <aside class="ts-sidebar ${drawerOpen ? 'open' : ''}" id="ts-sidebar">
        <div class="ts-side-top">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <div class="ts-brand-lockup" id="ts-brand-selector" style="cursor:pointer" title="Volver al selector de portales">
              <span class="ts-brand-icon">TK</span>
              <div>
                <div class="ts-brand-title">TransferKchorros</div>
                <div class="ts-brand-sub">Kchorros FC · Base 25</div>
              </div>
            </div>
          </div>

          ${torneos.length ? `
            <div>
              <label class="label" for="ts-sel-torneo" style="font-size:11px;margin-bottom:4px;display:block">Torneo</label>
              <select id="ts-sel-torneo" class="select" style="width:100%;font-size:12.5px;min-height:36px">
                ${torneos.map((t) => `<option value="${t.id}" ${t.id === selTorneoId ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}
              </select>
            </div>` : ''}

          <nav class="ts-side-nav" aria-label="Navegación TransferKchorros">
            ${navItems.map((it) => `
              <button type="button" class="ts-nav-item ${activeId === it.id ? 'active' : ''}" data-ts-nav="${it.id}">
                <span class="ts-nav-left">
                  ${svgIcon(it.ic, 'ic-sm')}
                  <span>${esc(it.label)}</span>
                </span>
                ${it.count !== null ? `<span class="ts-nav-count num ${it.alert ? 'alert' : ''}">${it.count}</span>` : ''}
              </button>`).join('')}
          </nav>
        </div>

        <div class="ts-side-foot">
          <div class="ts-session-box">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
              <strong style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${u ? esc(u.nombre) : 'Modo invitado'}</strong>
              <span class="${u ? 'ts-pill-green' : 'ts-pill-amber'}" style="font-size:11px;padding:2px 8px">${u ? 'Activo' : 'Lectura'}</span>
            </div>
            <div style="font-size:11.5px;color:var(--kfc-muted)">${esc(rol.txt)}</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px">
              <button type="button" id="ts-go-bet" class="ts-btn-outline" style="padding:6px 8px;font-size:12px">BetKchorros</button>
              <button type="button" id="ts-go-sel" class="ts-btn-outline" style="padding:6px 8px;font-size:12px">Portales</button>
            </div>
          </div>

          <div style="display:flex;gap:6px">
            <button type="button" id="ts-btn-theme" class="ts-btn-outline" style="padding:8px 10px" title="Cambiar tema">
              ${svgIcon('settings', 'ic-sm')}
            </button>
            <button type="button" id="ts-btn-logout" class="ts-btn-outline" style="flex:1;padding:8px 10px;font-size:12.5px">
              ${svgIcon(u ? 'logout' : 'user', 'ic-sm')}
              <span>${u ? 'Cerrar sesión' : 'Iniciar sesión'}</span>
            </button>
          </div>
        </div>
      </aside>

      <main class="ts-main" id="ts-main">
        ${mainHtml}
      </main>
    </div>`;

  const setDrawer = (open) => {
    state.transferDrawerOpen = open;
    $('#ts-sidebar')?.classList.toggle('open', open);
    $('#ts-drawer-bg')?.classList.toggle('open', open);
  };
  if ($('#ts-mob-open')) $('#ts-mob-open').onclick = () => setDrawer(!state.transferDrawerOpen);
  if ($('#ts-drawer-bg')) $('#ts-drawer-bg').onclick = () => setDrawer(false);
  if ($('#ts-mob-bet')) $('#ts-mob-bet').onclick = () => { state.activeMatchId = null; state.route = 'partidos'; location.hash = '#/partidos'; renderView(); };

  $$('[data-ts-nav]').forEach((b) => {
    b.onclick = () => {
      state.transferDrawerOpen = false;
      const dest = b.dataset.tsNav;
      state.route = dest;
      location.hash = `#/${dest}`;
      renderView();
    };
  });

  if ($('#ts-brand-selector')) $('#ts-brand-selector').onclick = () => { state.transferDrawerOpen = false; state.route = 'selector'; location.hash = '#/selector'; renderView(); };
  if ($('#ts-go-sel')) $('#ts-go-sel').onclick = () => { state.transferDrawerOpen = false; state.route = 'selector'; location.hash = '#/selector'; renderView(); };
  if ($('#ts-go-bet')) $('#ts-go-bet').onclick = () => { state.transferDrawerOpen = false; state.activeMatchId = null; state.route = 'partidos'; location.hash = '#/partidos'; renderView(); };
  if ($('#ts-btn-logout')) $('#ts-btn-logout').onclick = salirAlLogin;
  if ($('#ts-btn-theme')) $('#ts-btn-theme').onclick = () => { if (window.abrirConfiguracionTema) window.abrirConfiguracionTema(); };

  const selT = $('#ts-sel-torneo');
  if (selT) {
    selT.onchange = async (e) => {
      state.torneoId = Number(e.target.value);
      state.transferData = null;
      state.activeMatchId = null;
      await cargarTodo();
    };
  }

  if (typeof onBind === 'function') onBind($('#ts-main'));
}

/* ================================================================ VISTA 1: TRANSFERKCHORROS INICIO */
async function renderTransferHome() {
  try {
    await cargarTransferHub();
  } catch (ex) {
    renderTransferShell('transfer', `<div class="alert err">${esc(ex.message)}</div>`);
    return;
  }

  const td = state.transferData;
  const u = state.data?.usuario;
  const pj = state.data?.perfil_jugador || {};
  const esAdmin = u?.rol === 'admin';
  const puedeMercado = Boolean(u && (pj.es_capitan || esAdmin));

  const clubes = td.clubes || [];
  const allJugs = td.top_valiosos || [];
  const topVal = allJugs.slice(0, 10);
  const movs = (td.movimientos || []).slice(0, 8);
  const negs = (td.negociaciones || []).slice(0, 6);
  const mkt = td.mercado || {};
  const valorLiga = clubes.reduce((acc, c) => acc + Number(c.valor_plantilla || 0), 0);
  const pendUsuario = Number(pj.ofertas_pendientes || 0) + Number(pj.ofertas_club_pendientes || 0);

  const estadoNegPill = (o) => {
    if (o.estado === 'Pendiente_Club') return '<span class="ts-pill-amber">Esperando club</span>';
    if (o.aprobacion_club === 'clausula') return '<span class="ts-pill-blue">Cláusula · Decide jugador</span>';
    return '<span class="ts-pill-blue">Decide jugador</span>';
  };

  const body = `
    <div class="ts-mod-head">
      <div class="ts-mod-title-wrap">
        <span class="ts-mod-ic">${svgIcon('home', 'ic-sm')}</span>
        <div>
          <h1 class="ts-mod-h1">Inicio</h1>
          <p class="ts-mod-sub">Panorama general de clubes, valores de mercado y movimientos en ${esc(state.data?.torneo?.nombre || 'Kchorros FC')}.</p>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <span class="${mkt.abierto ? 'ts-pill-green' : 'ts-pill-amber'}">${mkt.abierto ? 'Mercado abierto' : 'Mercado cerrado'}</span>
        ${puedeMercado ? `<button type="button" class="ts-btn-primary" style="padding:8px 14px;font-size:13px" data-tr-go="mercado">Gestionar mercado</button>` : ''}
      </div>
    </div>

    <div class="ts-kpi-grid">
      <div class="ts-kpi">
        <div class="ts-kpi-top"><span>Clubes activos</span>${svgIcon('shield', 'ic-sm')}</div>
        <div class="ts-kpi-num">${clubes.length}</div>
        <div class="ts-kpi-sub">Salones Base 25 FISI</div>
      </div>
      <div class="ts-kpi">
        <div class="ts-kpi-top"><span>Jugadores</span>${svgIcon('users', 'ic-sm')}</div>
        <div class="ts-kpi-num">${allJugs.length}</div>
        <div class="ts-kpi-sub">${(td.agentes_libres || []).length} agentes libres</div>
      </div>
      <div class="ts-kpi">
        <div class="ts-kpi-top"><span>Valor total liga</span>${svgIcon('stats', 'ic-sm')}</div>
        <div class="ts-kpi-num">${fmtValorK(valorLiga, '$ 0K')}</div>
        <div class="ts-kpi-sub">Suma de plantillas</div>
      </div>
      <div class="ts-kpi ${pendUsuario > 0 ? 'warm' : ''}">
        <div class="ts-kpi-top"><span>${u ? 'Pendientes por revisar' : 'Traspasos'}</span>${svgIcon('swap', 'ic-sm')}</div>
        <div class="ts-kpi-num">${u ? pendUsuario : (negs.length + movs.length)}</div>
        <div class="ts-kpi-sub">${u ? (pendUsuario > 0 ? 'Ofertas o aprobaciones' : 'Sin acciones pendientes') : 'Movimientos registrados'}</div>
      </div>
    </div>

    <section class="ts-panel">
      <div class="ts-panel-head">
        <h2 class="ts-panel-title">Clubes de la Base 25</h2>
        <button type="button" class="ts-btn-outline" style="padding:5px 11px;font-size:12.5px" data-tr-go="clubes">Ver todas las plantillas</button>
      </div>
      <div class="tm-clubs-grid">
        ${clubes.map((c) => `
          <button type="button" class="tm-club-tile" data-open-club="${c.id}">
            ${escudoSVG(c, true)}
            <div class="tm-club-name">${esc(c.nombre)}</div>
            <div class="tm-club-meta num">${c.cantidad} jug. · ${fmtValorK(c.valor_plantilla, '$ 0K')}</div>
          </button>`).join('')}
      </div>
    </section>

    <section class="ts-panel">
      <div class="ts-panel-head">
        <h2 class="ts-panel-title">Jugadores más valiosos</h2>
        <button type="button" class="ts-btn-outline" style="padding:5px 11px;font-size:12.5px" data-tr-go="jugadores">Ver base completa</button>
      </div>
      <div class="tm-tbl-wrap">
        <table class="tm-tbl">
          <thead>
            <tr>
              <th>#</th>
              <th>Jugador</th>
              <th>Club</th>
              <th style="text-align:right">Goles</th>
              <th style="text-align:right">Cláusula</th>
              <th style="text-align:right">Valor</th>
            </tr>
          </thead>
          <tbody>
            ${topVal.map((j, i) => `
              <tr class="clickable" data-open-jugador="${j.id}">
                <td class="num fw-700">${i + 1}</td>
                <td>
                  <div class="tm-player-cell">
                    <span class="tm-avatar">${esc(inicialesJugador(j.nombre))}</span>
                    <div>
                      <div class="fw-700">${esc(j.nombre)}${j.es_capitan ? ' <span class="pill-cap">C</span>' : ''}</div>
                      <div style="font-size:12px;color:var(--kfc-muted)">${esc(j.posicion)}</div>
                    </div>
                  </div>
                </td>
                <td>
                  <div style="display:flex;align-items:center;gap:7px">
                    ${j.equipo_id ? escudoSVG({ abreviatura: j.equipo_abrev, color: j.equipo_color }) : '<span class="pill-free">LIB</span>'}
                    <span>${esc(j.equipo_nombre)}</span>
                  </div>
                </td>
                <td class="num fw-700" style="text-align:right">${j.goles}</td>
                <td class="num" style="text-align:right;color:var(--kfc-muted)">${j.clausula > 0 ? fmtValorK(j.clausula) : 'Negociable'}</td>
                <td style="text-align:right"><span class="tm-val-pill num">${fmtValorK(j.valor_mercado)}</span></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="ts-panel">
      <div class="ts-panel-head">
        <h2 class="ts-panel-title">Últimos fichajes y negociaciones</h2>
        <span style="font-size:12px;color:var(--kfc-muted)">Flujo: Capitán ofertante · Capitán club actual · Jugador</span>
      </div>
      <div class="tm-tbl-wrap">
        <table class="tm-tbl">
          <thead>
            <tr>
              <th>Jugador</th>
              <th>Operación</th>
              <th style="text-align:right">Precio</th>
              <th style="text-align:right">Estado</th>
            </tr>
          </thead>
          <tbody>
            ${negs.map((o) => `
              <tr class="clickable" data-open-jugador="${o.jugador_id}">
                <td class="fw-700">${esc(o.jugador_nombre)}</td>
                <td>${esc(o.equipo_origen_nombre)} → <strong>${esc(o.equipo_ofertante_nombre)}</strong></td>
                <td class="num fw-700" style="text-align:right">${fmtValorK(o.precio_ofertado)}</td>
                <td style="text-align:right">${estadoNegPill(o)}</td>
              </tr>`).join('')}
            ${movs.map((m) => `
              <tr class="clickable" data-open-jugador="${m.jugador_id}">
                <td class="fw-700">${esc(m.jugador_nombre)}</td>
                <td>${esc(m.de_equipo_nombre)} → <strong>${esc(m.a_equipo_nombre)}</strong></td>
                <td class="num fw-700" style="text-align:right">${fmtValorK(m.precio)}</td>
                <td style="text-align:right"><span class="${m.revertido ? 'ts-pill-amber' : 'ts-pill-green'}">${m.revertido ? 'Revertido' : 'Completado'}</span></td>
              </tr>`).join('')}
            ${(!negs.length && !movs.length) ? '<tr><td colspan="4" class="empty-state">Aún no se registran traspasos ni negociaciones activas.</td></tr>' : ''}
          </tbody>
        </table>
      </div>
    </section>`;

  renderTransferShell('transfer', body, (root) => {
    $$('[data-tr-go]', root).forEach((b) => {
      b.onclick = () => { state.route = b.dataset.trGo; location.hash = `#/${b.dataset.trGo}`; renderView(); };
    });
    $$('[data-open-club]', root).forEach((b) => {
      b.onclick = () => { state.clubFilter = Number(b.dataset.openClub); state.route = 'clubes'; location.hash = '#/clubes'; renderView(); };
    });
    $$('[data-open-jugador]', root).forEach((el) => {
      el.onclick = () => abrirPaginaJugador(Number(el.dataset.openJugador));
    });
  });
}

/* ================================================================ VISTA 2: CLUBES Y PLANTILLAS */
async function renderTransferClubes() {
  try {
    await cargarTransferHub();
  } catch (ex) {
    renderTransferShell('clubes', `<div class="alert err">${esc(ex.message)}</div>`);
    return;
  }
  const td = state.transferData;
  const clubes = td.clubes || [];
  const libres = td.agentes_libres || [];
  const selClub = state.clubFilter ? clubes.find((c) => c.id === state.clubFilter) : null;
  const listaMostrar = selClub ? [selClub] : clubes;

  const body = `
    <div class="ts-mod-head">
      <div class="ts-mod-title-wrap">
        <span class="ts-mod-ic">${svgIcon('shield', 'ic-sm')}</span>
        <div>
          <h1 class="ts-mod-h1">Clubes y plantillas</h1>
          <p class="ts-mod-sub">Selecciona un club o haz clic en cualquier jugador para abrir su ficha completa.</p>
        </div>
      </div>
    </div>

    <div class="ts-toolbar">
      <div class="ts-pills">
        <button type="button" class="ts-pill-tab ${!selClub ? 'active' : ''}" data-sel-club="">Todos (${clubes.length})</button>
        ${clubes.map((c) => `
          <button type="button" class="ts-pill-tab ${selClub?.id === c.id ? 'active' : ''}" data-sel-club="${c.id}">
            ${esc(c.abreviatura)} · ${esc(c.nombre)}
          </button>`).join('')}
      </div>
    </div>

    ${listaMostrar.map((c) => `
      <section class="ts-panel">
        <div class="ts-panel-head">
          <div style="display:flex;align-items:center;gap:10px">
            ${escudoSVG(c)}
            <div>
              <h2 class="ts-panel-title">${esc(c.nombre)}</h2>
              <div style="font-size:12px;color:var(--kfc-muted)">
                ${c.capitan ? `Capitán: ${esc(c.capitan.nombre)}` : 'Sin capitán asignado'} · ${c.cantidad} jugadores${c.titulos > 0 ? ` · ${c.titulos} título(s)` : ''}
              </div>
            </div>
          </div>
          <span class="tm-val-pill solid num">Plantilla: ${fmtValorK(c.valor_plantilla, '$ 0K')}</span>
        </div>
        <div class="tm-tbl-wrap">
          <table class="tm-tbl">
            <thead>
              <tr>
                <th>Jugador</th>
                <th>Posición</th>
                <th style="text-align:right">Goles</th>
                <th style="text-align:right">Cláusula</th>
                <th style="text-align:right">Valor de mercado</th>
              </tr>
            </thead>
            <tbody>
              ${(c.jugadores || []).map((j) => `
                <tr class="clickable" data-open-jugador="${j.id}">
                  <td>
                    <div class="tm-player-cell">
                      <span class="tm-avatar">${esc(inicialesJugador(j.nombre))}</span>
                      <div>
                        <div class="fw-700">${esc(j.nombre)}${j.es_capitan ? ' <span class="pill-cap">C</span>' : ''}</div>
                        <div style="font-size:12px;color:var(--kfc-muted)">${j.tiene_cuenta ? 'Cuenta vinculada' : 'Sin cuenta vinculada'}</div>
                      </div>
                    </div>
                  </td>
                  <td>${esc(j.posicion)}</td>
                  <td class="num fw-700" style="text-align:right">${j.goles}</td>
                  <td class="num" style="text-align:right;color:var(--kfc-muted)">${j.clausula > 0 ? fmtValorK(j.clausula) : 'Negociable'}</td>
                  <td style="text-align:right"><span class="tm-val-pill num">${fmtValorK(j.valor_mercado)}</span></td>
                </tr>`).join('') || '<tr><td colspan="5" class="empty-state">Este club no tiene jugadores registrados.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>`).join('')}

    ${!selClub ? `
      <section class="ts-panel">
        <div class="ts-panel-head">
          <h2 class="ts-panel-title">Agentes libres (${libres.length})</h2>
        </div>
        <div class="tm-tbl-wrap">
          <table class="tm-tbl">
            <thead>
              <tr><th>Jugador</th><th>Posición</th><th style="text-align:right">Goles</th><th style="text-align:right">Valor de mercado</th></tr>
            </thead>
            <tbody>
              ${libres.map((j) => `
                <tr class="clickable" data-open-jugador="${j.id}">
                  <td class="fw-700">${esc(j.nombre)} <span class="pill-free">Libre</span></td>
                  <td>${esc(j.posicion)}</td>
                  <td class="num fw-700" style="text-align:right">${j.goles}</td>
                  <td style="text-align:right"><span class="tm-val-pill num">${fmtValorK(j.valor_mercado)}</span></td>
                </tr>`).join('') || '<tr><td colspan="4" class="empty-state">No hay agentes libres actualmente.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>` : ''}`;

  renderTransferShell('clubes', body, (root) => {
    $$('[data-sel-club]', root).forEach((b) => {
      b.onclick = () => { state.clubFilter = b.dataset.selClub ? Number(b.dataset.selClub) : null; renderTransferClubes(); };
    });
    $$('[data-open-jugador]', root).forEach((tr) => {
      tr.onclick = () => abrirPaginaJugador(Number(tr.dataset.openJugador));
    });
  });
}

/* ================================================================ VISTA 3: BASE DE JUGADORES */
async function renderTransferJugadores() {
  if (!state.transferData) {
    try { await cargarTransferHub(); } catch (ex) { renderTransferShell('jugadores', `<div class="alert err">${esc(ex.message)}</div>`); return; }
  }
  const td = state.transferData;
  const clubes = td.clubes || [];
  const q = (state.jugQuery || '').trim().toLowerCase();
  const posF = state.jugPosFilter || 'Todas';
  const eqF = state.jugClubFilter || '';

  const filtrados = (td.top_valiosos || []).filter((j) => {
    if (q && !j.nombre.toLowerCase().includes(q) && !j.equipo_nombre.toLowerCase().includes(q)) return false;
    if (posF !== 'Todas' && j.posicion !== posF) return false;
    if (eqF === 'LIBRE' && j.equipo_id !== null) return false;
    if (eqF && eqF !== 'LIBRE' && String(j.equipo_id) !== eqF) return false;
    return true;
  });

  const body = `
    <div class="ts-mod-head">
      <div class="ts-mod-title-wrap">
        <span class="ts-mod-ic">${svgIcon('users', 'ic-sm')}</span>
        <div>
          <h1 class="ts-mod-h1">Jugadores (${filtrados.length})</h1>
          <p class="ts-mod-sub">Directorio ordenado por valor de mercado, goles históricos y cláusulas.</p>
        </div>
      </div>
    </div>

    <div class="ts-toolbar">
      <div class="ts-pills">
        ${['Todas', 'Delantero', 'Mediocampista', 'Defensa', 'Arquero'].map((p) => `
          <button type="button" class="ts-pill-tab ${posF === p ? 'active' : ''}" data-jpos="${p}">${p}</button>`).join('')}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <select id="tr-jug-club" class="select" style="width:auto;min-height:38px">
          <option value="">Todos los clubes</option>
          <option value="LIBRE" ${eqF === 'LIBRE' ? 'selected' : ''}>Agentes libres</option>
          ${clubes.map((c) => `<option value="${c.id}" ${eqF === String(c.id) ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}
        </select>
        <input id="tr-jug-q" type="search" class="input" style="width:220px;min-height:38px" placeholder="Buscar nombre o club..." value="${esc(state.jugQuery || '')}" />
      </div>
    </div>

    <section class="ts-panel">
      <div class="tm-tbl-wrap">
        <table class="tm-tbl">
          <thead>
            <tr>
              <th>#</th>
              <th>Jugador</th>
              <th>Posición</th>
              <th>Club</th>
              <th style="text-align:right">Goles</th>
              <th style="text-align:right">Cláusula</th>
              <th style="text-align:right">Valor de mercado</th>
            </tr>
          </thead>
          <tbody>
            ${filtrados.map((j, i) => `
              <tr class="clickable" data-open-jugador="${j.id}">
                <td class="num fw-700">${i + 1}</td>
                <td>
                  <div class="tm-player-cell">
                    <span class="tm-avatar">${esc(inicialesJugador(j.nombre))}</span>
                    <div class="fw-700">${esc(j.nombre)}${j.es_capitan ? ' <span class="pill-cap">C</span>' : ''}</div>
                  </div>
                </td>
                <td>${esc(j.posicion)}</td>
                <td>
                  <div style="display:flex;align-items:center;gap:7px">
                    ${j.equipo_id ? escudoSVG({ abreviatura: j.equipo_abrev, color: j.equipo_color }) : '<span class="pill-free">LIB</span>'}
                    <span>${esc(j.equipo_nombre)}</span>
                  </div>
                </td>
                <td class="num fw-700" style="text-align:right">${j.goles}</td>
                <td class="num" style="text-align:right;color:var(--kfc-muted)">${j.clausula > 0 ? fmtValorK(j.clausula) : 'Negociable'}</td>
                <td style="text-align:right"><span class="tm-val-pill num">${fmtValorK(j.valor_mercado)}</span></td>
              </tr>`).join('') || '<tr><td colspan="7" class="empty-state">No se encontraron jugadores con esos filtros.</td></tr>'}
          </tbody>
        </table>
      </div>
    </section>`;

  renderTransferShell('jugadores', body, (root) => {
    const inpQ = $('#tr-jug-q', root);
    if (inpQ) {
      inpQ.oninput = () => {
        state.jugQuery = inpQ.value;
        const pos = inpQ.selectionStart;
        renderTransferJugadores().then(() => {
          const n = $('#tr-jug-q');
          if (n) { n.focus(); n.setSelectionRange(pos, pos); }
        });
      };
    }
    if ($('#tr-jug-club', root)) $('#tr-jug-club', root).onchange = (e) => { state.jugClubFilter = e.target.value; renderTransferJugadores(); };
    $$('[data-jpos]', root).forEach((b) => { b.onclick = () => { state.jugPosFilter = b.dataset.jpos; renderTransferJugadores(); }; });
    $$('[data-open-jugador]', root).forEach((tr) => { tr.onclick = () => abrirPaginaJugador(Number(tr.dataset.openJugador)); });
  });
}

/* ================================================================ VISTA 4: PERFIL DE JUGADOR */
function abrirPaginaJugador(jugadorId) {
  state.activePlayerId = Number(jugadorId);
  state.route = 'jugador';
  location.hash = '#/jugador';
  window.scrollTo({ top: 0, behavior: 'smooth' });
  renderView();
}

async function renderPerfilJugadorPage() {
  if (!state.activePlayerId) {
    state.route = 'jugadores';
    location.hash = '#/jugadores';
    return renderTransferJugadores();
  }
  let p;
  try {
    p = await api(`/jugadores/${state.activePlayerId}/perfil`);
  } catch (ex) {
    renderTransferShell('jugadores', `<div class="alert err">${esc(ex.message)}</div>`);
    return;
  }

  const u = state.data?.usuario;
  const eq = p.equipo;
  const esAdmin = u?.rol === 'admin';
  const puedeOfertarPanel = Boolean(u && p.viewer_es_capitan && p.viewer_equipo_id !== (eq?.id || -1));
  const puedeClausula = Boolean(u && (p.puede_editar_clausula || esAdmin));

  const body = `
    <div style="margin-bottom:14px">
      <button type="button" id="btn-back-jugs" class="ts-btn-outline" style="padding:7px 12px;font-size:13px">
        ${svgIcon('chevronLeft', 'ic-sm')}
        <span>Volver a Jugadores</span>
      </button>
    </div>

    <section class="ts-profile-banner">
      <div style="display:flex;align-items:center;gap:16px;min-width:0">
        <div class="tm-avatar" style="width:64px;height:64px;font-size:24px">${esc(inicialesJugador(p.nombre))}</div>
        <div style="min-width:0">
          <h1 style="margin:0;font-size:24px;font-weight:800;letter-spacing:-0.02em">${esc(p.nombre)}</h1>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:6px;font-size:13.5px;color:var(--kfc-muted)">
            ${eq ? `<span style="display:inline-flex;align-items:center;gap:6px;color:var(--kfc-ink);font-weight:700">${escudoSVG(eq)} ${esc(eq.nombre)}</span>` : '<span class="pill-free">Agente libre</span>'}
            <span>· ${esc(p.posicion)}</span>
            ${p.es_capitan ? '<span class="pill-cap">Capitán</span>' : ''}
          </div>
          ${p.bio ? `<p style="margin:8px 0 0;font-size:13px;color:var(--kfc-muted)">${esc(p.bio)}</p>` : ''}
        </div>
      </div>

      <div style="display:flex;gap:12px;flex-wrap:wrap">
        <div class="ts-kpi" style="min-width:138px;padding:12px 14px">
          <div class="ts-kpi-top"><span>Valor de mercado</span></div>
          <div class="ts-kpi-num" style="font-size:22px;color:var(--kfc-navy)">${fmtValorK(p.valor_mercado)}</div>
          <div class="ts-kpi-sub">${p.goles} ${p.goles === 1 ? 'gol' : 'goles'} totales</div>
        </div>
        <div class="ts-kpi" style="min-width:138px;padding:12px 14px">
          <div class="ts-kpi-top"><span>Cláusula</span></div>
          <div class="ts-kpi-num" style="font-size:22px">${p.clausula > 0 ? fmtValorK(p.clausula) : 'Libre'}</div>
          <div class="ts-kpi-sub">${p.clausula > 0 ? 'Rescisión fijada' : 'Monto negociable'}</div>
        </div>
      </div>
    </section>

    <div class="ts-profile-grid">
      <div>
        <section class="ts-panel">
          <div class="ts-panel-head"><h2 class="ts-panel-title">Estadísticas por torneo</h2></div>
          <div class="tm-tbl-wrap">
            <table class="tm-tbl">
              <thead>
                <tr><th>Torneo</th><th>Temporada</th><th>Estado</th><th style="text-align:right">PJ club</th><th style="text-align:right">Goles</th></tr>
              </thead>
              <tbody>
                ${(p.estadisticas_por_torneo || []).map((st) => `
                  <tr>
                    <td class="fw-700">${esc(st.torneo_nombre)}</td>
                    <td class="num">${esc(st.temporada)}</td>
                    <td>${esc(st.estado)}</td>
                    <td class="num" style="text-align:right">${st.pj_equipo}</td>
                    <td class="num fw-700" style="text-align:right">${st.goles}</td>
                  </tr>`).join('') || '<tr><td colspan="5" class="empty-state">Sin participación registrada aún.</td></tr>'}
              </tbody>
            </table>
          </div>
        </section>

        <section class="ts-panel">
          <div class="ts-panel-head"><h2 class="ts-panel-title">Historial de fichajes</h2></div>
          <div class="tm-tbl-wrap">
            <table class="tm-tbl">
              <thead>
                <tr><th>Fecha</th><th>Movimiento</th><th style="text-align:right">Precio</th><th>Detalle</th></tr>
              </thead>
              <tbody>
                ${(p.historial || []).map((h) => `
                  <tr>
                    <td class="num" style="white-space:nowrap">${fmtFechaHora(h.fecha)}</td>
                    <td>${esc(h.de_equipo_nombre)} → <strong>${esc(h.a_equipo_nombre)}</strong></td>
                    <td class="num fw-700" style="text-align:right">${fmtValorK(h.precio)}</td>
                    <td style="font-size:12.5px;color:var(--kfc-muted)">${esc(h.nota || h.tipo)}</td>
                  </tr>`).join('') || '<tr><td colspan="4" class="empty-state">Sin transferencias previas registradas.</td></tr>'}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div>
        ${puedeOfertarPanel ? `
          <section class="ts-panel">
            <div class="ts-panel-head"><h2 class="ts-panel-title">Enviar oferta de fichaje</h2></div>
            <div style="padding:16px 18px">
              ${p.puede_ofrecer ? `
                <form id="f-perfil-offer" class="stack" style="gap:12px">
                  <div class="field">
                    <label class="label" for="po-precio">Precio ofertado ($ K, 0 = libre)</label>
                    <input id="po-precio" name="precio_ofertado" type="number" step="5" min="0" max="99999" class="input num" value="${p.clausula > 0 ? p.clausula : p.valor_mercado}" />
                  </div>
                  <div class="field">
                    <label class="label" for="po-clausula">Nueva cláusula propuesta ($ K)</label>
                    <input id="po-clausula" name="clausula_propuesta" type="number" step="5" min="0" max="99999" class="input num" value="${p.valor_mercado ? Math.round(p.valor_mercado * 1.2) : 0}" />
                  </div>
                  <div class="field">
                    <label class="label" for="po-msg">Mensaje</label>
                    <textarea id="po-msg" name="mensaje" maxlength="140" rows="3" class="input" style="min-height:70px;padding:8px 10px" placeholder="Propuesta deportiva o condiciones"></textarea>
                  </div>
                  <div style="font-size:12px;color:var(--kfc-muted);line-height:1.45">
                    ${!eq
                      ? 'Al ser agente libre, la oferta llega directo al jugador.'
                      : (p.clausula > 0
                        ? `Ofertar ${fmtValorK(p.clausula)} o más activa su cláusula y pasa directo al jugador; con menos aprueba primero su capitán actual.`
                        : 'Al pertenecer a un club, primero debe aprobar su capitán actual y luego decide el jugador.')}
                  </div>
                  <button type="submit" class="ts-btn-primary" style="width:100%">Enviar oferta</button>
                </form>` : `<div class="alert err" style="margin:0">${esc(p.razon_bloqueo || 'No disponible para oferta en este momento.')}</div>`}
            </div>
          </section>` : ''}

        ${puedeClausula ? `
          <section class="ts-panel">
            <div class="ts-panel-head"><h2 class="ts-panel-title">Editar cláusula de rescisión</h2></div>
            <form id="f-edit-clausula" class="stack" style="padding:16px 18px;gap:12px">
              <div class="field">
                <label class="label" for="cl-inp">Monto en $ K (0 = negociable)</label>
                <input id="cl-inp" name="clausula" type="number" step="5" min="0" max="99999" class="input num" value="${p.clausula || 0}" />
              </div>
              <button type="submit" class="ts-btn-primary" style="width:100%">Guardar cláusula</button>
            </form>
          </section>` : ''}

        <section class="ts-panel">
          <div class="ts-panel-head"><h2 class="ts-panel-title">Ficha del jugador</h2></div>
          <div class="stack" style="padding:16px 18px;gap:10px;font-size:13.5px">
            <div style="display:flex;justify-content:space-between;gap:8px"><span style="color:var(--kfc-muted)">Club actual</span><strong>${eq ? esc(eq.nombre) : 'Agente libre'}</strong></div>
            <div style="display:flex;justify-content:space-between;gap:8px"><span style="color:var(--kfc-muted)">Posición</span><strong>${esc(p.posicion)}</strong></div>
            <div style="display:flex;justify-content:space-between;gap:8px"><span style="color:var(--kfc-muted)">Cuenta FISI</span><strong>${p.tiene_cuenta ? 'Verificada' : 'Sin vincular'}</strong></div>
            ${eq ? `<button type="button" id="btn-prof-club" class="ts-btn-outline" style="width:100%;margin-top:4px">Ver plantilla de ${esc(eq.nombre)}</button>` : ''}
          </div>
        </section>
      </div>
    </div>`;

  renderTransferShell('jugadores', body, (root) => {
    $('#btn-back-jugs', root).onclick = () => { state.route = 'jugadores'; location.hash = '#/jugadores'; renderView(); };
    if ($('#btn-prof-club', root) && eq) {
      $('#btn-prof-club', root).onclick = () => { state.clubFilter = eq.id; state.route = 'clubes'; location.hash = '#/clubes'; renderView(); };
    }
    const fOf = $('#f-perfil-offer', root);
    if (fOf) {
      fOf.onsubmit = async (e) => {
        e.preventDefault();
        try {
          const r = await api('/mercado/ofertas', {
            method: 'POST',
            body: {
              jugador_id: p.id,
              precio_ofertado: Number(fOf.precio_ofertado.value) || 0,
              clausula_propuesta: Number(fOf.clausula_propuesta.value) || 0,
              mensaje: fOf.mensaje.value.trim(),
            },
          });
          toast(r.estado === 'Pendiente_Club' ? 'Oferta enviada al capitán del club actual' : 'Oferta enviada directo al jugador');
          state.transferData = null;
          await cargarTodo();
        } catch (ex) { toast(ex.message, 'err'); }
      };
    }
    const fCl = $('#f-edit-clausula', root);
    if (fCl) {
      fCl.onsubmit = async (e) => {
        e.preventDefault();
        try {
          await api(`/mercado/jugadores/${p.id}/clausula`, {
            method: 'PUT',
            body: { clausula: Number(fCl.clausula.value) || 0 },
          });
          toast('Cláusula actualizada');
          state.transferData = null;
          await renderPerfilJugadorPage();
        } catch (ex) { toast(ex.message, 'err'); }
      };
    }
  });
}

/* ================================================================ MODAL OFERTA DE FICHAJE */
async function abrirModalOfertaTransfer(cand, mercadoInfo) {
  let md = mercadoInfo;
  if (!md || !md.mi_equipo) {
    try { md = await api('/mercado'); state.mercadoData = md; } catch (ex) { toast(ex.message, 'err'); return; }
  }
  if (!md.mi_equipo) {
    toast('Tu cuenta no está asignada como capitán de ningún club.', 'err');
    return;
  }
  const esLibre = !cand.equipo_id;
  const cl = Number(cand.clausula || 0);
  const vm = Number(cand.valor_mercado || 50);

  const m = openModal({
    title: `Ofertar fichaje · ${esc(cand.nombre)}`,
    body: `
      <form id="f-tr-offer" class="stack" style="gap:12px">
        <div style="border:1px solid var(--kfc-border);border-radius:10px;padding:12px;background:var(--kfc-surface-alt);font-size:13px">
          <div style="display:flex;justify-content:space-between;margin-bottom:5px"><span style="color:var(--kfc-muted)">Club actual</span><strong>${esc(cand.equipo_nombre || 'Agente libre')}</strong></div>
          <div style="display:flex;justify-content:space-between;margin-bottom:5px"><span style="color:var(--kfc-muted)">Valor de mercado</span><strong class="num">${fmtValorK(vm)}</strong></div>
          <div style="display:flex;justify-content:space-between"><span style="color:var(--kfc-muted)">Cláusula actual</span><strong class="num">${cl > 0 ? fmtValorK(cl) : 'Negociable'}</strong></div>
        </div>
        <div class="grid-2">
          <div class="field">
            <label class="label" for="tr-of-pr">Precio ofertado ($ K)</label>
            <input id="tr-of-pr" name="precio_ofertado" type="number" step="5" min="0" max="99999" class="input num" value="${esLibre ? 0 : (cl > 0 ? cl : vm)}" />
          </div>
          <div class="field">
            <label class="label" for="tr-of-cl">Nueva cláusula ($ K)</label>
            <input id="tr-of-cl" name="clausula_propuesta" type="number" step="5" min="0" max="99999" class="input num" value="${Math.round(vm * 1.2)}" />
          </div>
        </div>
        <div class="field">
          <label class="label" for="tr-of-msg">Mensaje (máx. 140 caracteres)</label>
          <textarea id="tr-of-msg" name="mensaje" maxlength="140" rows="3" class="input" style="min-height:70px;padding:8px 10px" placeholder="Propuesta deportiva o condiciones"></textarea>
        </div>
        <div style="font-size:12px;color:var(--kfc-muted);line-height:1.45">
          ${esLibre
            ? 'Al ser agente libre, la oferta va directo al jugador.'
            : (cl > 0
              ? `Si igualas o superas ${fmtValorK(cl)}, activas su cláusula y pasa directo al jugador. Con un monto menor aprueba primero su capitán.`
              : 'Requiere aprobación del capitán de su club actual y luego confirmación del jugador.')}
        </div>
      </form>`,
    footer: `<button type="button" class="ts-btn-outline" data-close>Cancelar</button><button type="button" id="btn-tr-send-of" class="ts-btn-primary">Enviar oferta</button>`,
  });

  $('#btn-tr-send-of', m.el).onclick = async () => {
    const f = $('#f-tr-offer', m.el);
    try {
      const r = await api('/mercado/ofertas', {
        method: 'POST',
        body: {
          jugador_id: cand.id,
          precio_ofertado: Number(f.precio_ofertado.value) || 0,
          clausula_propuesta: Number(f.clausula_propuesta.value) || 0,
          mensaje: f.mensaje.value.trim(),
        },
      });
      m.close();
      toast(r.estado === 'Pendiente_Club' ? 'Oferta enviada al capitán del club actual' : 'Oferta enviada directo al jugador');
      state.mercadoData = null;
      state.transferData = null;
      await cargarTodo();
    } catch (ex) { toast(ex.message, 'err'); }
  };
}

/* ================================================================ VISTA 5: MERCADO DE FICHAJES (CAPITANES Y ADMIN) */
async function renderMercadoTransfer() {
  const u = state.data?.usuario;
  const pj = state.data?.perfil_jugador || {};
  const esAdmin = u?.rol === 'admin';

  if (!u || (!pj.es_capitan && !esAdmin)) {
    const guardHtml = `
      <div class="ts-mod-head">
        <div class="ts-mod-title-wrap">
          <span class="ts-mod-ic">${svgIcon('swap', 'ic-sm')}</span>
          <div>
            <h1 class="ts-mod-h1">Mercado de fichajes</h1>
            <p class="ts-mod-sub">Módulo reservado para capitanes de club y administradores.</p>
          </div>
        </div>
      </div>
      <section class="ts-panel" style="padding:36px 24px;text-align:center">
        <p style="margin:0 0 14px;color:var(--kfc-muted)">
          ${!u
            ? 'Estás navegando como invitado. Inicia sesión con una cuenta de capitán o administrador para negociar traspasos.'
            : 'Tu cuenta actual no tiene permisos de capitán para enviar o aprobar ofertas de club.'}
        </p>
        <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap">
          ${!u ? `<button type="button" id="btn-mk-login" class="ts-btn-primary">Iniciar sesión</button>` : ''}
          <button type="button" id="btn-mk-home" class="ts-btn-outline">Volver al inicio</button>
        </div>
      </section>`;
    renderTransferShell('mercado', guardHtml, (root) => {
      if ($('#btn-mk-login', root)) $('#btn-mk-login', root).onclick = salirAlLogin;
      if ($('#btn-mk-home', root)) $('#btn-mk-home', root).onclick = () => { state.route = 'transfer'; location.hash = '#/transfer'; renderView(); };
    });
    return;
  }

  let md;
  try {
    md = await api('/mercado');
    state.mercadoData = md;
  } catch (ex) {
    renderTransferShell('mercado', `<div class="alert err">${esc(ex.message)}</div>`);
    return;
  }

  const mkt = md.mercado || {};
  const entClub = md.entrantes_club || [];
  const env = md.enviadas || [];
  const hist = md.historial || [];
  const miPlan = md.mi_plantilla || [];

  const tabs = [
    { id: 'Entrantes', lbl: `Por aprobar club (${entClub.length})` },
    { id: 'Buscar', lbl: 'Buscar y ofertar' },
    { id: 'Clausulas', lbl: `Cláusulas (${miPlan.length})` },
    { id: 'Enviadas', lbl: `Enviadas (${env.length})` },
    { id: 'Historial', lbl: `Historial (${hist.length})` },
  ];
  if (!tabs.some((t) => t.id === state.mercadoTab)) state.mercadoTab = entClub.length ? 'Entrantes' : 'Buscar';

  let contenido = '';
  if (state.mercadoTab === 'Entrantes') {
    contenido = entClub.length ? `
      <div class="stack" style="padding:16px 18px;gap:12px">
        ${entClub.map((o) => `
          <div style="border:1px solid var(--kfc-border);border-radius:12px;padding:15px;background:var(--kfc-surface-alt)">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
              <div>
                <div class="fw-700" style="font-size:15px">${esc(o.equipo_ofertante_nombre)} quiere fichar a ${esc(o.jugador_nombre)}</div>
                <div style="font-size:12.5px;color:var(--kfc-muted)">Capitán ofertante: ${esc(o.capitan_nombre)} · Expira en ${esc(o.tiempo_restante)}</div>
              </div>
              <span class="tm-val-pill solid num">Oferta: ${fmtValorK(o.precio_ofertado)}</span>
            </div>
            ${o.mensaje ? `<div style="margin-top:8px;font-size:13px;color:var(--kfc-ink)">«${esc(o.mensaje)}»</div>` : ''}
            <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
              <button type="button" class="ts-btn-primary" style="padding:7px 13px;font-size:13px" data-club-ok="${o.id}">Aprobar por el club</button>
              <button type="button" class="ts-btn-outline" style="padding:7px 13px;font-size:13px;color:var(--kfc-red);border-color:rgba(200,30,30,.3)" data-club-no="${o.id}">Rechazar</button>
            </div>
          </div>`).join('')}
      </div>` : `<div class="empty-state" style="padding:28px 18px">No tienes ofertas de otros clubes pendientes de aprobación.</div>`;
  } else if (state.mercadoTab === 'Buscar') {
    const q = (state.mercadoQuery || '').trim().toLowerCase();
    const lista = (md.candidatos || []).filter((c) => {
      if (state.mercadoFilter === 'Libres' && c.equipo_id !== null) return false;
      if (state.mercadoFilter === 'Otros' && c.equipo_id === null) return false;
      if (q && !c.nombre.toLowerCase().includes(q) && !c.equipo_nombre.toLowerCase().includes(q)) return false;
      return true;
    });
    contenido = `
      <div class="ts-panel-head" style="background:var(--kfc-surface-alt)">
        <div class="ts-pills">
          <button type="button" class="ts-pill-tab ${state.mercadoFilter === 'Todos' ? 'active' : ''}" data-mkf="Todos">Todos</button>
          <button type="button" class="ts-pill-tab ${state.mercadoFilter === 'Libres' ? 'active' : ''}" data-mkf="Libres">Agentes libres</button>
          <button type="button" class="ts-pill-tab ${state.mercadoFilter === 'Otros' ? 'active' : ''}" data-mkf="Otros">Con club</button>
        </div>
        <input id="mk-q" type="search" class="input" style="width:230px;min-height:36px" placeholder="Buscar jugador o club..." value="${esc(state.mercadoQuery || '')}" />
      </div>
      <div class="tm-tbl-wrap">
        <table class="tm-tbl">
          <thead>
            <tr><th>Jugador</th><th>Club</th><th style="text-align:right">Valor</th><th style="text-align:right">Cláusula</th><th style="text-align:right">Acción</th></tr>
          </thead>
          <tbody>
            ${lista.map((c) => `
              <tr>
                <td>
                  <button type="button" style="background:none;border:0;padding:0;cursor:pointer;font-weight:700;color:var(--kfc-ink);text-align:left" data-open-jugador="${c.id}">${esc(c.nombre)}</button>
                  <div style="font-size:12px;color:var(--kfc-muted)">${esc(c.posicion)}</div>
                </td>
                <td>${esc(c.equipo_nombre)}</td>
                <td class="num fw-700" style="text-align:right">${fmtValorK(c.valor_mercado)}</td>
                <td class="num" style="text-align:right;color:var(--kfc-muted)">${c.clausula > 0 ? fmtValorK(c.clausula) : 'Negociable'}</td>
                <td style="text-align:right">
                  ${c.puede_ofrecer
                    ? `<button type="button" class="ts-btn-primary" style="padding:6px 12px;font-size:12.5px" data-of-cand="${c.id}">Ofertar</button>`
                    : `<span style="font-size:12px;color:var(--kfc-muted)">${esc(c.razon_bloqueo || 'No disponible')}</span>`}
                </td>
              </tr>`).join('') || '<tr><td colspan="5" class="empty-state">No hay candidatos con ese filtro.</td></tr>'}
          </tbody>
        </table>
      </div>`;
  } else if (state.mercadoTab === 'Clausulas') {
    contenido = `
      <div class="tm-tbl-wrap">
        <table class="tm-tbl">
          <thead><tr><th>Jugador de mi club</th><th>Posición</th><th style="text-align:right">Valor</th><th style="text-align:right">Cláusula ($ K)</th><th></th></tr></thead>
          <tbody>
            ${miPlan.map((j) => `
              <tr>
                <td class="fw-700">${esc(j.nombre)}${j.es_capitan ? ' <span class="pill-cap">C</span>' : ''}</td>
                <td>${esc(j.posicion)}</td>
                <td class="num fw-700" style="text-align:right">${fmtValorK(j.valor_mercado)}</td>
                <td style="text-align:right">
                  <input type="number" step="5" min="0" max="99999" class="input num" style="width:96px;min-height:34px;text-align:right;display:inline-block" data-cl-inp="${j.id}" value="${j.clausula || 0}" />
                </td>
                <td style="text-align:right">
                  <button type="button" class="ts-btn-primary" style="padding:6px 12px;font-size:12.5px" data-cl-save="${j.id}">Guardar</button>
                </td>
              </tr>`).join('') || '<tr><td colspan="5" class="empty-state">Asigna tu cuenta como capitán de un club para gestionar cláusulas.</td></tr>'}
          </tbody>
        </table>
      </div>`;
  } else {
    const arr = state.mercadoTab === 'Enviadas' ? env : hist;
    contenido = arr.length ? `
      <div class="tm-tbl-wrap">
        <table class="tm-tbl">
          <thead><tr><th>Jugador</th><th>Club origen</th><th style="text-align:right">Precio</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            ${arr.map((o) => `
              <tr>
                <td class="fw-700">${esc(o.jugador_nombre)}</td>
                <td>${esc(o.equipo_origen_nombre)}</td>
                <td class="num fw-700" style="text-align:right">${fmtValorK(o.precio_ofertado)}</td>
                <td><span class="${o.estado === 'Aceptada' ? 'ts-pill-green' : (o.estado === 'Pendiente_Club' ? 'ts-pill-amber' : 'ts-pill-blue')}">${esc(o.estado === 'Pendiente_Club' ? 'Esperando club' : (o.estado === 'Rechazada_Club' ? 'Rechazada por club' : o.estado))}</span></td>
                <td style="text-align:right">
                  ${(o.estado === 'Pendiente' || o.estado === 'Pendiente_Club') ? `<button type="button" class="ts-btn-outline" style="padding:5px 10px;font-size:12px;color:var(--kfc-red)" data-cancel-of="${o.id}">Cancelar</button>` : ''}
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>` : `<div class="empty-state" style="padding:28px 18px">Sin ofertas en esta pestaña.</div>`;
  }

  const body = `
    <div class="ts-mod-head">
      <div class="ts-mod-title-wrap">
        <span class="ts-mod-ic">${svgIcon('swap', 'ic-sm')}</span>
        <div>
          <h1 class="ts-mod-h1">Mercado de fichajes${md.mi_equipo ? ` · ${esc(md.mi_equipo.nombre)}` : ''}</h1>
          <p class="ts-mod-sub">Negociación libre de precios y cláusulas con aprobación del capitán actual y del jugador.</p>
        </div>
      </div>
      <span class="${mkt.abierto ? 'ts-pill-green' : 'ts-pill-amber'}">${mkt.abierto ? 'Ventana abierta' : 'Ventana cerrada'}</span>
    </div>

    <div class="ts-kpi-grid">
      <div class="ts-kpi ${entClub.length ? 'warm' : ''}">
        <div class="ts-kpi-top"><span>Por aprobar club</span>${svgIcon('bell', 'ic-sm')}</div>
        <div class="ts-kpi-num">${entClub.length}</div>
        <div class="ts-kpi-sub">Ofertas por tus jugadores</div>
      </div>
      <div class="ts-kpi">
        <div class="ts-kpi-top"><span>Mi plantilla</span>${svgIcon('users', 'ic-sm')}</div>
        <div class="ts-kpi-num">${md.mi_cantidad || 0}/${mkt.plantilla_max || 14}</div>
        <div class="ts-kpi-sub">Mínimo ${mkt.plantilla_min || 5} jugadores</div>
      </div>
      <div class="ts-kpi">
        <div class="ts-kpi-top"><span>Enviadas</span>${svgIcon('swap', 'ic-sm')}</div>
        <div class="ts-kpi-num">${env.length}</div>
        <div class="ts-kpi-sub">Negociaciones activas</div>
      </div>
      <div class="ts-kpi">
        <div class="ts-kpi-top"><span>Historial</span>${svgIcon('calendar', 'ic-sm')}</div>
        <div class="ts-kpi-num">${hist.length}</div>
        <div class="ts-kpi-sub">Operaciones cerradas</div>
      </div>
    </div>

    <div class="ts-toolbar">
      <div class="ts-pills">
        ${tabs.map((t) => `<button type="button" class="ts-pill-tab ${state.mercadoTab === t.id ? 'active' : ''}" data-mktab="${t.id}">${esc(t.lbl)}</button>`).join('')}
      </div>
    </div>

    <section class="ts-panel">
      ${contenido}
    </section>`;

  renderTransferShell('mercado', body, (root) => {
    $$('[data-mktab]', root).forEach((b) => { b.onclick = () => { state.mercadoTab = b.dataset.mktab; renderMercadoTransfer(); }; });
    $$('[data-open-jugador]', root).forEach((b) => { b.onclick = () => abrirPaginaJugador(Number(b.dataset.openJugador)); });
    const inpQ = $('#mk-q', root);
    if (inpQ) {
      inpQ.oninput = () => {
        state.mercadoQuery = inpQ.value;
        const pos = inpQ.selectionStart;
        renderMercadoTransfer().then(() => { const n = $('#mk-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } });
      };
    }
    $$('[data-mkf]', root).forEach((b) => { b.onclick = () => { state.mercadoFilter = b.dataset.mkf; renderMercadoTransfer(); }; });
    $$('[data-of-cand]', root).forEach((b) => {
      b.onclick = () => {
        const c = (md.candidatos || []).find((x) => x.id === Number(b.dataset.ofCand));
        if (c) abrirModalOfertaTransfer(c, md);
      };
    });
    $$('[data-club-ok]', root).forEach((b) => {
      b.onclick = async () => {
        try {
          await api(`/mercado/ofertas/${b.dataset.clubOk}/aprobar-club`, { method: 'POST' });
          toast('Oferta aprobada por el club · Ahora decide el jugador');
          await cargarTodo();
        } catch (ex) { toast(ex.message, 'err'); }
      };
    });
    $$('[data-club-no]', root).forEach((b) => {
      b.onclick = async () => {
        const motivo = prompt('Motivo opcional del rechazo por parte del club:') || '';
        try {
          await api(`/mercado/ofertas/${b.dataset.clubNo}/rechazar-club`, { method: 'POST', body: { motivo } });
          toast('Oferta rechazada por el club');
          await cargarTodo();
        } catch (ex) { toast(ex.message, 'err'); }
      };
    });
    $$('[data-cl-save]', root).forEach((b) => {
      b.onclick = async () => {
        const jid = Number(b.dataset.clSave);
        const inp = $(`[data-cl-inp="${jid}"]`, root);
        try {
          await api(`/mercado/jugadores/${jid}/clausula`, { method: 'PUT', body: { clausula: Number(inp?.value) || 0 } });
          toast('Cláusula guardada');
          state.transferData = null;
        } catch (ex) { toast(ex.message, 'err'); }
      };
    });
    $$('[data-cancel-of]', root).forEach((b) => {
      b.onclick = async () => {
        try {
          await api(`/mercado/ofertas/${b.dataset.cancelOf}/cancelar`, { method: 'POST' });
          toast('Oferta cancelada');
          await cargarTodo();
        } catch (ex) { toast(ex.message, 'err'); }
      };
    });
  });
}

/* ================================================================ VISTA 6: OFERTAS Y AVISOS (BUZÓN DIVIDIDO) */
async function renderOfertasTransfer() {
  const u = state.data?.usuario;
  if (!u) {
    const guardHtml = `
      <div class="ts-mod-head">
        <div class="ts-mod-title-wrap">
          <span class="ts-mod-ic">${svgIcon('mail', 'ic-sm')}</span>
          <div>
            <h1 class="ts-mod-h1">Ofertas y avisos</h1>
            <p class="ts-mod-sub">Bandeja personal de ofertas de fichaje y notificaciones.</p>
          </div>
        </div>
      </div>
      <section class="ts-panel" style="padding:36px 24px;text-align:center">
        <p style="margin:0 0 14px;color:var(--kfc-muted)">Inicia sesión con tu cuenta institucional para recibir ofertas de clubes y ver tus avisos.</p>
        <button type="button" id="btn-of-login" class="ts-btn-primary">Iniciar sesión</button>
      </section>`;
    renderTransferShell('ofertas', guardHtml, (root) => {
      if ($('#btn-of-login', root)) $('#btn-of-login', root).onclick = salirAlLogin;
    });
    return;
  }

  let od;
  try {
    od = await api('/mis-ofertas');
    state.ofertasData = od;
  } catch (ex) {
    renderTransferShell('ofertas', `<div class="alert err">${esc(ex.message)}</div>`);
    return;
  }

  const pends = od.pendientes || [];
  const negClub = od.en_negociacion_club || [];
  const notifs = od.notificaciones || [];
  const noLeidas = notifs.filter((n) => !n.leida).length;

  const items = [
    ...pends.map((o) => ({
      key: `of-${o.id}`,
      tipo: 'Oferta',
      titulo: `Oferta de ${o.equipo_ofertante_nombre}`,
      sub: `Cap. ${o.capitan_nombre} · ${fmtValorK(o.precio_ofertado)}`,
      fecha: `Expira en ${o.tiempo_restante}`,
      badge: 'Decide jugador',
      badgeCls: 'ts-pill-green',
      data: o,
    })),
    ...negClub.map((o) => ({
      key: `club-${o.id}`,
      tipo: 'En club',
      titulo: `${o.equipo_ofertante_nombre} ofertó por ti`,
      sub: `Precio: ${fmtValorK(o.precio_ofertado)} · Esperando a tu capitán`,
      fecha: 'En revisión',
      badge: 'Esperando club',
      badgeCls: 'ts-pill-amber',
      data: o,
    })),
    ...notifs.map((n) => ({
      key: `nt-${n.id}`,
      tipo: 'Aviso',
      titulo: n.leida ? 'Notificación del mercado' : 'Nuevo aviso del mercado',
      sub: n.mensaje,
      fecha: fmtFechaHora(n.fecha),
      badge: n.leida ? 'Leído' : 'Sin leer',
      badgeCls: n.leida ? 'ts-pill-blue' : 'ts-pill-amber',
      data: n,
    })),
  ];

  const fTipo = state.inboxFilter || 'Todas';
  const q = (state.inboxQuery || '').trim().toLowerCase();
  const filtrados = items.filter((it) => {
    if (fTipo === 'Ofertas' && it.tipo !== 'Oferta') return false;
    if (fTipo === 'En club' && it.tipo !== 'En club') return false;
    if (fTipo === 'Avisos' && it.tipo !== 'Aviso') return false;
    if (q && !it.titulo.toLowerCase().includes(q) && !it.sub.toLowerCase().includes(q)) return false;
    return true;
  });

  if (!filtrados.some((it) => it.key === state.inboxSelectedKey)) {
    state.inboxSelectedKey = filtrados[0]?.key || null;
  }
  const sel = filtrados.find((it) => it.key === state.inboxSelectedKey) || null;

  let detailHtml = `
    <div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:40px 16px;color:var(--kfc-muted)">
      ${svgIcon('mail', 'ic-lg')}
      <div style="font-weight:700;color:var(--kfc-ink);margin-top:10px">Selecciona un elemento</div>
      <div style="font-size:13px;margin-top:4px">Aquí verás el detalle de cada oferta de fichaje o aviso del mercado.</div>
    </div>`;

  if (sel && sel.tipo === 'Oferta') {
    const o = sel.data;
    detailHtml = `
      <div class="stack" style="gap:16px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:10px">
            ${escudoSVG({ abreviatura: o.equipo_ofertante_abrev, color: o.equipo_ofertante_color }, true)}
            <div>
              <h2 style="margin:0;font-size:18px;font-weight:800">${esc(o.equipo_ofertante_nombre)}</h2>
              <div style="font-size:12.5px;color:var(--kfc-muted)">Capitán ofertante: ${esc(o.capitan_nombre)}</div>
            </div>
          </div>
          <span class="ts-pill-green">Lista para tu decisión</span>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="ts-kpi" style="padding:12px">
            <div class="ts-kpi-top"><span>Precio ofertado</span></div>
            <div class="ts-kpi-num" style="font-size:20px">${fmtValorK(o.precio_ofertado)}</div>
          </div>
          <div class="ts-kpi" style="padding:12px">
            <div class="ts-kpi-top"><span>Tiempo restante</span></div>
            <div class="ts-kpi-num" style="font-size:18px">${esc(o.tiempo_restante)}</div>
          </div>
        </div>

        ${o.mensaje ? `
          <div style="padding:12px 14px;border-radius:10px;background:var(--kfc-surface-alt);border:1px solid var(--kfc-border);font-size:13.5px;line-height:1.5">
            «${esc(o.mensaje)}»
          </div>` : ''}

        <div style="display:flex;gap:10px;flex-wrap:wrap;padding-top:6px;border-top:1px solid var(--kfc-border)">
          ${o.puede_aceptar
            ? `<button type="button" class="ts-btn-primary" data-acc-of="${o.id}">Aceptar fichaje</button>`
            : `<span style="font-size:12.5px;color:var(--kfc-muted)">${esc(o.motivo_bloqueo)}</span>`}
          <button type="button" class="ts-btn-outline" style="color:var(--kfc-red);border-color:rgba(200,30,30,.3)" data-rej-of="${o.id}">Rechazar oferta</button>
        </div>
      </div>`;
  } else if (sel && sel.tipo === 'En club') {
    const o = sel.data;
    detailHtml = `
      <div class="stack" style="gap:14px">
        <span class="ts-pill-amber" style="width:fit-content">Paso 2 de 3 · Esperando a tu capitán</span>
        <h2 style="margin:0;font-size:18px;font-weight:800">${esc(o.equipo_ofertante_nombre)} presentó una oferta por ti</h2>
        <div class="ts-kpi" style="padding:12px;max-width:220px">
          <div class="ts-kpi-top"><span>Monto ofrecido</span></div>
          <div class="ts-kpi-num" style="font-size:20px">${fmtValorK(o.precio_ofertado)}</div>
        </div>
        <p style="margin:0;font-size:13.5px;color:var(--kfc-muted);line-height:1.5">
          El capitán de tu club actual debe aprobar esta oferta primero. En cuanto la apruebe, podrás aceptarla o rechazarla desde esta bandeja.
        </p>
      </div>`;
  } else if (sel && sel.tipo === 'Aviso') {
    const n = sel.data;
    detailHtml = `
      <div class="stack" style="gap:12px">
        <span class="${n.leida ? 'ts-pill-blue' : 'ts-pill-amber'}" style="width:fit-content">${n.leida ? 'Aviso leído' : 'Aviso sin leer'}</span>
        <h2 style="margin:0;font-size:17px;font-weight:800">Notificación de TransferKchorros</h2>
        <div style="font-size:12px;color:var(--kfc-muted)" class="num">${fmtFechaHora(n.fecha)}</div>
        <p style="margin:4px 0 0;font-size:14px;line-height:1.55">${esc(n.mensaje)}</p>
      </div>`;
  }

  const body = `
    <div class="ts-mod-head">
      <div class="ts-mod-title-wrap">
        <span class="ts-mod-ic">${svgIcon('mail', 'ic-sm')}</span>
        <div>
          <h1 class="ts-mod-h1">Ofertas y avisos</h1>
          <p class="ts-mod-sub">Bandeja personal de traspasos recibidos y notificaciones del mercado.</p>
        </div>
      </div>
      ${noLeidas > 0 ? `<button type="button" id="btn-read-notifs" class="ts-btn-outline">Marcar avisos como leídos</button>` : ''}
    </div>

    <div class="ts-kpi-grid">
      <div class="ts-kpi ${pends.length ? 'warm' : ''}">
        <div class="ts-kpi-top"><span>Por decidir</span>${svgIcon('check', 'ic-sm')}</div>
        <div class="ts-kpi-num">${pends.length}</div>
        <div class="ts-kpi-sub">Ofertas listas para aceptar</div>
      </div>
      <div class="ts-kpi">
        <div class="ts-kpi-top"><span>En revisión club</span>${svgIcon('shield', 'ic-sm')}</div>
        <div class="ts-kpi-num">${negClub.length}</div>
        <div class="ts-kpi-sub">Esperando a tu capitán</div>
      </div>
      <div class="ts-kpi">
        <div class="ts-kpi-top"><span>Avisos sin leer</span>${svgIcon('bell', 'ic-sm')}</div>
        <div class="ts-kpi-num">${noLeidas}</div>
        <div class="ts-kpi-sub">De ${notifs.length} notificaciones</div>
      </div>
      <div class="ts-kpi">
        <div class="ts-kpi-top"><span>Total en bandeja</span>${svgIcon('mail', 'ic-sm')}</div>
        <div class="ts-kpi-num">${items.length}</div>
        <div class="ts-kpi-sub">Historial reciente</div>
      </div>
    </div>

    <div class="ts-toolbar">
      <div class="ts-pills">
        ${['Todas', 'Ofertas', 'En club', 'Avisos'].map((t) => `
          <button type="button" class="ts-pill-tab ${fTipo === t ? 'active' : ''}" data-ibf="${t}">${t}</button>`).join('')}
      </div>
      <input id="ib-q" type="search" class="input" style="width:230px;min-height:38px" placeholder="Buscar en tu bandeja..." value="${esc(state.inboxQuery || '')}" />
    </div>

    <div class="ts-inbox-grid">
      <div class="ts-inbox-list">
        ${filtrados.map((it) => `
          <button type="button" class="ts-inbox-row ${sel?.key === it.key ? 'active' : ''}" data-ib-sel="${esc(it.key)}">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px">
              <strong style="font-size:13.5px;color:var(--kfc-ink)">${esc(it.titulo)}</strong>
              <span class="${it.badgeCls}" style="font-size:11px;padding:2px 8px">${esc(it.badge)}</span>
            </div>
            <div style="font-size:12.5px;color:var(--kfc-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.sub)}</div>
            <div style="font-size:11.5px;color:var(--kfc-muted);margin-top:6px" class="num">${esc(it.fecha)}</div>
          </button>`).join('') || '<div class="ts-panel empty-state" style="padding:28px 18px">No hay mensajes ni ofertas con ese filtro.</div>'}
      </div>

      <div class="ts-inbox-detail">
        ${detailHtml}
      </div>
    </div>`;

  renderTransferShell('ofertas', body, (root) => {
    $$('[data-ibf]', root).forEach((b) => { b.onclick = () => { state.inboxFilter = b.dataset.ibf; renderOfertasTransfer(); }; });
    $$('[data-ib-sel]', root).forEach((b) => { b.onclick = () => { state.inboxSelectedKey = b.dataset.ibSel; renderOfertasTransfer(); }; });
    const inpQ = $('#ib-q', root);
    if (inpQ) {
      inpQ.oninput = () => {
        state.inboxQuery = inpQ.value;
        const pos = inpQ.selectionStart;
        renderOfertasTransfer().then(() => { const n = $('#ib-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } });
      };
    }
    $$('[data-acc-of]', root).forEach((b) => {
      b.onclick = async () => {
        try {
          const r = await api(`/mis-ofertas/${b.dataset.accOf}/aceptar`, { method: 'POST' });
          toast(r.mensaje || 'Fichaje completado');
          state.transferData = null;
          await cargarTodo();
        } catch (ex) { toast(ex.message, 'err'); }
      };
    });
    $$('[data-rej-of]', root).forEach((b) => {
      b.onclick = async () => {
        const motivo = prompt('Motivo opcional del rechazo:') || '';
        try {
          await api(`/mis-ofertas/${b.dataset.rejOf}/rechazar`, { method: 'POST', body: { motivo } });
          toast('Oferta rechazada');
          await cargarTodo();
        } catch (ex) { toast(ex.message, 'err'); }
      };
    });
    if ($('#btn-read-notifs', root)) {
      $('#btn-read-notifs', root).onclick = async () => {
        await api('/notificaciones/leer', { method: 'POST' });
        await cargarTodo();
      };
    }
  });
}

/* ================================================================ VISTA 7: PANEL ADMIN EXCLUSIVO DE TRANSFERKCHORROS */
async function renderAdminTransfer() {
  const u = state.data?.usuario;
  if (u?.rol !== 'admin') {
    const guardHtml = `
      <div class="ts-mod-head">
        <div class="ts-mod-title-wrap">
          <span class="ts-mod-ic">${svgIcon('settings', 'ic-sm')}</span>
          <div>
            <h1 class="ts-mod-h1">Panel Admin · TransferKchorros</h1>
            <p class="ts-mod-sub">Acceso restringido a administradores.</p>
          </div>
        </div>
      </div>
      <section class="ts-panel" style="padding:32px 24px;text-align:center">
        <p style="margin:0 0 14px;color:var(--kfc-muted)">Necesitas permisos de administrador para gestionar fichajes, usuarios y roles.</p>
        <button type="button" id="btn-ta-back" class="ts-btn-outline">Volver al inicio</button>
      </section>`;
    renderTransferShell('admin-transfer', guardHtml, (root) => {
      if ($('#btn-ta-back', root)) $('#btn-ta-back', root).onclick = () => { state.route = 'transfer'; location.hash = '#/transfer'; renderView(); };
    });
    return;
  }

  let fd;
  try {
    const [ad, fich] = await Promise.all([
      state.adminData ? Promise.resolve(state.adminData) : api('/admin/resumen'),
      api('/admin/fichajes'),
    ]);
    state.adminData = ad;
    state.adminFichajesData = fich;
    fd = fich;
  } catch (ex) {
    renderTransferShell('admin-transfer', `<div class="alert err">${esc(ex.message)}</div>`);
    return;
  }

  const mkt = fd.mercado || {};
  const eqs = state.adminData?.equipos || fd.equipos || [];
  const libres = state.adminData?.agentes_libres || [];
  const usrs = state.adminData?.usuarios || fd.usuarios || [];
  const jugs = fd.jugadores || [];
  const ofs = fd.ofertas || [];
  const movs = fd.movimientos || [];
  const eqMap = new Map(eqs.map((e) => [e.id, e]));

  const adminsCnt = usrs.filter((x) => x.rol === 'admin').length;
  const capsCnt = usrs.filter((x) => x.es_capitan).length;
  const vinculadosCnt = jugs.filter((j) => j.usuario_id).length;
  const ofsActivas = ofs.filter((o) => o.estado === 'Pendiente' || o.estado === 'Pendiente_Club').length;

  const sub = ['Fichajes', 'Usuarios', 'Clubes'].includes(state.transferAdminSub) ? state.transferAdminSub : 'Fichajes';
  const cierraVal = (mkt.cierra_en || '').slice(0, 16);

  let tabHtml = '';

  if (sub === 'Fichajes') {
    tabHtml = `
      <form id="f-ta-mkt" class="ts-panel">
        <div class="ts-panel-head">
          <div>
            <h2 class="ts-panel-title">Reglas del mercado de fichajes</h2>
            <div style="font-size:12px;color:var(--kfc-muted)">Controla la apertura, topes de plantilla, vigencia de ofertas y enfriamiento tras rechazo.</div>
          </div>
          <span class="${mkt.abierto ? 'ts-pill-green' : 'ts-pill-amber'}">${mkt.abierto ? 'Abierto ahora' : 'Cerrado'}</span>
        </div>
        <div class="stack" style="padding:16px 18px;gap:14px">
          <div class="grid-2">
            <label style="display:flex;align-items:center;gap:9px;font-size:13.5px;font-weight:700;cursor:pointer;padding:10px 12px;border:1px solid var(--kfc-border);border-radius:10px;background:var(--kfc-surface-alt)">
              <input type="checkbox" name="abierto" ${mkt.abierto_manual ? 'checked' : ''} />
              <span>Mercado de fichajes abierto</span>
            </label>
            <div class="field">
              <label class="label" for="ta-cierra">Cierre programado (opcional)</label>
              <input id="ta-cierra" name="cierra_en" type="datetime-local" class="input num" value="${esc(cierraVal)}" />
            </div>
          </div>
          <div class="grid-2">
            <div class="field"><label class="label" for="ta-min">Plantilla mínima</label><input id="ta-min" name="plantilla_min" type="number" min="1" max="30" class="input num" value="${mkt.plantilla_min ?? 5}" required /></div>
            <div class="field"><label class="label" for="ta-max">Plantilla máxima</label><input id="ta-max" name="plantilla_max" type="number" min="1" max="40" class="input num" value="${mkt.plantilla_max ?? 12}" required /></div>
          </div>
          <div class="grid-2">
            <div class="field"><label class="label" for="ta-exp">Vigencia de oferta (horas)</label><input id="ta-exp" name="expira_horas" type="number" min="1" max="720" class="input num" value="${mkt.expira_horas ?? 48}" required /></div>
            <div class="field"><label class="label" for="ta-enf">Enfriamiento tras rechazo (horas)</label><input id="ta-enf" name="enfriamiento_horas" type="number" min="0" max="720" class="input num" value="${mkt.enfriamiento_horas ?? 24}" required /></div>
          </div>
          <div><button type="submit" class="ts-btn-primary">Guardar reglas del mercado</button></div>
        </div>
      </form>

      <section class="ts-panel">
        <div class="ts-panel-head">
          <div>
            <h2 class="ts-panel-title">Capitanes por club</h2>
            <div style="font-size:12px;color:var(--kfc-muted)">Un capitán por equipo. Solo los capitanes con cuenta vinculada pueden negociar y aprobar traspasos.</div>
          </div>
        </div>
        <div class="tm-tbl-wrap">
          <table class="tm-tbl">
            <thead>
              <tr><th>Club</th><th>Plantilla</th><th>Capitán asignado</th><th style="text-align:right">Acción</th></tr>
            </thead>
            <tbody>
              ${eqs.map((e) => {
                const jEq = jugs.filter((j) => j.equipo_id === e.id);
                const cap = jEq.find((j) => j.es_capitan);
                return `
                  <tr>
                    <td>
                      <div style="display:flex;align-items:center;gap:8px">
                        ${escudoSVG(e)}
                        <strong>${esc(e.nombre)}</strong>
                      </div>
                    </td>
                    <td class="num" style="color:var(--kfc-muted)">${jEq.length}/${mkt.plantilla_max ?? 12}</td>
                    <td>
                      <select class="select" style="min-width:210px;min-height:36px" data-ta-cap-sel="${e.id}">
                        <option value="">Sin capitán</option>
                        ${jEq.map((j) => `<option value="${j.id}" ${cap?.id === j.id ? 'selected' : ''}>${esc(j.nombre)}${j.usuario_id ? '' : ' (sin cuenta)'}</option>`).join('')}
                      </select>
                    </td>
                    <td style="text-align:right">
                      <button type="button" class="ts-btn-primary" style="padding:6px 12px;font-size:12.5px" data-ta-cap-save="${e.id}">Guardar</button>
                    </td>
                  </tr>`;
              }).join('') || '<tr><td colspan="4" class="empty-state">No hay clubes registrados.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>

      <section class="ts-panel">
        <div class="ts-panel-head">
          <div>
            <h2 class="ts-panel-title">Jugadores: vincular cuenta y traspaso directo (${jugs.length})</h2>
            <div style="font-size:12px;color:var(--kfc-muted)">Vincula cada ficha con una cuenta FISI o mueve jugadores manualmente entre clubes.</div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <input id="ta-jug-q" type="search" class="input" style="width:210px;min-height:36px" placeholder="Filtrar jugador..." />
            <button type="button" id="ta-new-free" class="ts-btn-primary" style="padding:7px 12px;font-size:12.5px">${svgIcon('plus', 'ic-sm')}<span>Agente libre</span></button>
          </div>
        </div>
        <div class="stack" style="padding:14px 18px;gap:10px" id="ta-jug-list">
          ${jugs.map((j) => {
            const eq = j.equipo_id ? eqMap.get(j.equipo_id) : null;
            return `
              <div class="ta-jug-item" data-jname="${esc(j.nombre.toLowerCase())}" style="border:1px solid var(--kfc-border);border-radius:12px;padding:12px 14px;background:var(--kfc-surface-alt);display:flex;flex-direction:column;gap:10px">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                    <strong>${esc(j.nombre)}</strong>
                    <span class="ts-pill-blue" style="font-size:11px;padding:2px 8px">${esc(j.posicion)}</span>
                    ${j.es_capitan ? '<span class="pill-cap">C</span>' : ''}
                    ${eq ? `<span style="font-size:12.5px;color:var(--kfc-muted)">· ${esc(eq.nombre)}</span>` : '<span class="pill-free">Libre</span>'}
                    <span class="num" style="font-size:12px;color:var(--kfc-muted)">· Valor ${fmtValorK(j.valor_mercado)}${j.clausula > 0 ? ` · Cláusula ${fmtValorK(j.clausula)}` : ''}</span>
                  </div>
                  <div style="display:flex;gap:6px">
                    <button type="button" class="ts-btn-outline" style="padding:5px 9px;font-size:12px" data-ta-edit-j="${j.id}" title="Editar ficha">${svgIcon('edit', 'ic-sm')}</button>
                    <button type="button" class="ts-btn-outline" style="padding:5px 9px;font-size:12px;color:var(--kfc-red);border-color:rgba(200,30,30,.28)" data-ta-del-j="${j.id}" data-jnom="${esc(j.nombre)}" title="Eliminar">${svgIcon('trash', 'ic-sm')}</button>
                  </div>
                </div>
                <div class="grid-2" style="gap:8px">
                  <div style="display:flex;gap:6px;align-items:center">
                    <select class="select" style="min-height:36px;font-size:12.5px" data-ta-link-sel="${j.id}">
                      <option value="">Sin cuenta vinculada</option>
                      ${usrs.map((us) => `<option value="${us.id}" ${j.usuario_id === us.id ? 'selected' : ''}>${esc(us.nombre)} (${esc(us.correo)})</option>`).join('')}
                    </select>
                    <button type="button" class="ts-btn-outline" style="padding:6px 11px;font-size:12px;white-space:nowrap" data-ta-link-save="${j.id}">Vincular</button>
                  </div>
                  <div style="display:flex;gap:6px;align-items:center">
                    <select class="select" style="min-height:36px;font-size:12.5px" data-ta-move-sel="${j.id}">
                      <option value="" ${j.equipo_id === null ? 'selected' : ''}>Agente libre</option>
                      ${eqs.map((e) => `<option value="${e.id}" ${j.equipo_id === e.id ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}
                    </select>
                    <button type="button" class="ts-btn-primary" style="padding:6px 11px;font-size:12px;white-space:nowrap" data-ta-move-save="${j.id}">Mover</button>
                  </div>
                </div>
              </div>`;
          }).join('') || '<div class="empty-state">No hay jugadores registrados.</div>'}
        </div>
      </section>

      <section class="ts-panel">
        <div class="ts-panel-head">
          <h2 class="ts-panel-title">Todas las ofertas (${ofs.length})</h2>
        </div>
        <div class="tm-tbl-wrap">
          <table class="tm-tbl">
            <thead>
              <tr><th>Operación</th><th>Origen / Capitán</th><th style="text-align:right">Precio</th><th>Estado</th><th style="text-align:right">Acción</th></tr>
            </thead>
            <tbody>
              ${ofs.map((o) => `
                <tr>
                  <td>
                    <div class="fw-700">${esc(o.equipo_ofertante_nombre)} → ${esc(o.jugador_nombre)}</div>
                    ${o.mensaje ? `<div style="font-size:12px;color:var(--kfc-muted)">«${esc(o.mensaje)}»</div>` : ''}
                    ${o.motivo_rechazo ? `<div style="font-size:12px;color:var(--kfc-red)">Rechazo: «${esc(o.motivo_rechazo)}»</div>` : ''}
                  </td>
                  <td style="font-size:12.5px;color:var(--kfc-muted)">
                    ${esc(o.equipo_origen_nombre)} · Cap. ${esc(o.capitan_nombre)}
                    <div class="num" style="font-size:11.5px">${fmtFechaHora(o.creada_en)}</div>
                  </td>
                  <td class="num fw-700" style="text-align:right">${fmtValorK(o.precio_ofertado)}</td>
                  <td><span class="${o.estado === 'Aceptada' ? 'ts-pill-green' : (o.estado === 'Pendiente_Club' ? 'ts-pill-amber' : 'ts-pill-blue')}">${esc(o.estado === 'Pendiente_Club' ? 'Esperando club' : o.estado)}</span></td>
                  <td style="text-align:right">
                    ${(o.estado === 'Pendiente' || o.estado === 'Pendiente_Club')
                      ? `<button type="button" class="ts-btn-outline" style="padding:5px 10px;font-size:12px;color:var(--kfc-red)" data-ta-annul="${o.id}">Anular</button>`
                      : ''}
                  </td>
                </tr>`).join('') || '<tr><td colspan="5" class="empty-state">Aún no se han enviado ofertas de fichaje.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>

      <section class="ts-panel">
        <div class="ts-panel-head">
          <div>
            <h2 class="ts-panel-title">Movimientos registrados (${movs.length})</h2>
            <div style="font-size:12px;color:var(--kfc-muted)">Puedes revertir un traspaso para devolver al jugador a su club anterior.</div>
          </div>
        </div>
        <div class="tm-tbl-wrap">
          <table class="tm-tbl">
            <thead>
              <tr><th>Jugador</th><th>Movimiento</th><th style="text-align:right">Precio</th><th>Fecha</th><th style="text-align:right">Acción</th></tr>
            </thead>
            <tbody>
              ${movs.map((m) => `
                <tr>
                  <td class="fw-700">${esc(m.jugador_nombre)}</td>
                  <td>
                    <span>${esc(m.de_equipo_nombre)} → <strong>${esc(m.a_equipo_nombre)}</strong></span>
                    <div style="font-size:11.5px;color:var(--kfc-muted)">${esc(labelTipoMovimiento(m.tipo))}${m.nota ? ` · ${esc(m.nota)}` : ''}</div>
                  </td>
                  <td class="num fw-700" style="text-align:right">${fmtValorK(m.precio)}</td>
                  <td class="num" style="font-size:12px;color:var(--kfc-muted);white-space:nowrap">${fmtFechaHora(m.fecha)}</td>
                  <td style="text-align:right">
                    ${m.revertido
                      ? '<span class="ts-pill-amber">Revertido</span>'
                      : (m.tipo !== 'reversion'
                        ? `<button type="button" class="ts-btn-outline" style="padding:5px 10px;font-size:12px" data-ta-undo="${m.id}">${svgIcon('undo', 'ic-sm')}<span>Deshacer</span></button>`
                        : '<span class="ts-pill-blue">Reversión</span>')}
                  </td>
                </tr>`).join('') || '<tr><td colspan="5" class="empty-state">Sin movimientos registrados aún.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>`;
  } else if (sub === 'Usuarios') {
    tabHtml = `
      <section class="ts-panel">
        <div class="ts-panel-head">
          <div>
            <h2 class="ts-panel-title">Usuarios registrados y roles (${usrs.length})</h2>
            <div style="font-size:12px;color:var(--kfc-muted)">Asigna administradores, capitanes, jugadores o agentes libres. Los cambios aplican en ambos portales.</div>
          </div>
          <input id="ta-usr-q" type="search" class="input" style="width:240px;min-height:36px" placeholder="Buscar nombre o correo..." />
        </div>
        <div class="tm-tbl-wrap">
          <table class="tm-tbl">
            <thead>
              <tr><th>Usuario</th><th>Rol sistema</th><th>Rol deportivo</th><th style="text-align:right">Saldo virtual</th><th style="text-align:right">Acciones</th></tr>
            </thead>
            <tbody>
              ${usrs.map((us) => {
                const esYo = us.id === u.id;
                let depPill = '<span class="ts-pill-blue" style="background:var(--kfc-surface-alt);color:var(--kfc-muted)">Solo participante</span>';
                if (us.jugador_id) {
                  if (us.equipo_id) {
                    depPill = us.es_capitan
                      ? `<span class="pill-cap">C · ${esc(us.equipo_nombre)}</span>`
                      : `<span class="ts-pill-green">${esc(us.equipo_nombre)}</span>`;
                  } else {
                    depPill = '<span class="pill-free">Agente libre</span>';
                  }
                }
                return `
                  <tr class="ta-usr-row" data-usearch="${esc((us.nombre + ' ' + us.correo).toLowerCase())}">
                    <td>
                      <div class="fw-700">${esc(us.nombre)} ${esYo ? '<span class="ts-pill-blue" style="font-size:11px;padding:1px 7px">Tú</span>' : ''}</div>
                      <div style="font-size:12px;color:var(--kfc-muted)">${esc(us.correo)}</div>
                    </td>
                    <td><span class="${us.rol === 'admin' ? 'ts-pill-amber' : 'ts-pill-blue'}">${us.rol === 'admin' ? 'Administrador' : 'Usuario'}</span></td>
                    <td>
                      ${depPill}
                      ${us.jugador_id && us.posicion ? `<div style="font-size:11.5px;color:var(--kfc-muted);margin-top:2px">${esc(us.posicion)}</div>` : ''}
                    </td>
                    <td class="num fw-700" style="text-align:right;color:var(--kfc-green)">${fmtMoney(us.saldo)}</td>
                    <td style="text-align:right;white-space:nowrap">
                      <div style="display:inline-flex;gap:6px">
                        <button type="button" class="ts-btn-primary" style="padding:6px 11px;font-size:12px" data-ta-urol="${us.id}">Designar roles</button>
                        ${!esYo ? `<button type="button" class="ts-btn-outline" style="padding:6px 9px;font-size:12px;color:var(--kfc-red);border-color:rgba(200,30,30,.28)" data-ta-del-usr="${us.id}" data-unom="${esc(us.nombre)}" title="Eliminar usuario">${svgIcon('trash', 'ic-sm')}</button>` : ''}
                      </div>
                    </td>
                  </tr>`;
              }).join('') || '<tr><td colspan="5" class="empty-state">Aún no hay usuarios registrados.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>`;
  } else {
    tabHtml = `
      <div class="ts-toolbar">
        <div style="font-size:13px;color:var(--kfc-muted)">Edita clubes, valores de mercado, cláusulas y bios. Las plantillas se sincronizan automáticamente con BetKchorros.</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" id="ta-add-free-club" class="ts-btn-outline" style="padding:7px 12px;font-size:12.5px">${svgIcon('plus', 'ic-sm')}<span>Agente libre</span></button>
          <button type="button" id="ta-new-eq" class="ts-btn-primary" style="padding:7px 12px;font-size:12.5px">${svgIcon('plus', 'ic-sm')}<span>Nuevo club</span></button>
        </div>
      </div>

      ${eqs.map((e) => `
        <section class="ts-panel">
          <div class="ts-panel-head">
            <div style="display:flex;align-items:center;gap:10px">
              ${escudoSVG(e)}
              <div>
                <h2 class="ts-panel-title">${esc(e.nombre)}</h2>
                <div style="font-size:12px;color:var(--kfc-muted)">${esc(e.abreviatura)} · ${(e.jugadores || []).length} jugadores${e.titulos > 0 ? ` · ${e.titulos} título(s)` : ''}</div>
              </div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="ts-btn-primary" style="padding:6px 11px;font-size:12px" data-ta-add-jug="${e.id}">${svgIcon('plus', 'ic-sm')}<span>Jugador</span></button>
              <button type="button" class="ts-btn-outline" style="padding:6px 10px;font-size:12px" data-ta-edit-eq="${e.id}" title="Editar club">${svgIcon('edit', 'ic-sm')}</button>
              <button type="button" class="ts-btn-outline" style="padding:6px 10px;font-size:12px;color:var(--kfc-red);border-color:rgba(200,30,30,.28)" data-ta-del-eq="${e.id}" title="Eliminar club">${svgIcon('trash', 'ic-sm')}</button>
            </div>
          </div>
          <div class="tm-tbl-wrap">
            <table class="tm-tbl">
              <thead>
                <tr><th>Jugador</th><th>Posición</th><th style="text-align:right">Valor</th><th style="text-align:right">Cláusula</th><th style="text-align:right">Acciones</th></tr>
              </thead>
              <tbody>
                ${(e.jugadores || []).map((j) => `
                  <tr>
                    <td class="fw-700">${esc(j.nombre)}${j.es_capitan ? ' <span class="pill-cap">C</span>' : ''}</td>
                    <td>${esc(j.posicion)}</td>
                    <td class="num fw-700" style="text-align:right">${fmtValorK(j.valor_mercado)}</td>
                    <td class="num" style="text-align:right;color:var(--kfc-muted)">${j.clausula > 0 ? fmtValorK(j.clausula) : 'Negociable'}</td>
                    <td style="text-align:right;white-space:nowrap">
                      <div style="display:inline-flex;gap:6px">
                        <button type="button" class="ts-btn-outline" style="padding:5px 9px;font-size:12px" data-ta-edit-cj="${j.id}" data-eid="${e.id}" title="Editar">${svgIcon('edit', 'ic-sm')}</button>
                        <button type="button" class="ts-btn-outline" style="padding:5px 9px;font-size:12px;color:var(--kfc-red);border-color:rgba(200,30,30,.28)" data-ta-del-j="${j.id}" data-jnom="${esc(j.nombre)}" title="Eliminar">${svgIcon('trash', 'ic-sm')}</button>
                      </div>
                    </td>
                  </tr>`).join('') || '<tr><td colspan="5" class="empty-state">Sin jugadores registrados.</td></tr>'}
              </tbody>
            </table>
          </div>
        </section>`).join('')}

      ${libres.length ? `
        <section class="ts-panel">
          <div class="ts-panel-head"><h2 class="ts-panel-title">Agentes libres (${libres.length})</h2></div>
          <div class="tm-tbl-wrap">
            <table class="tm-tbl">
              <thead><tr><th>Jugador</th><th>Posición</th><th style="text-align:right">Valor</th><th style="text-align:right">Acciones</th></tr></thead>
              <tbody>
                ${libres.map((j) => `
                  <tr>
                    <td class="fw-700">${esc(j.nombre)} <span class="pill-free">Libre</span></td>
                    <td>${esc(j.posicion)}</td>
                    <td class="num fw-700" style="text-align:right">${fmtValorK(j.valor_mercado)}</td>
                    <td style="text-align:right;white-space:nowrap">
                      <div style="display:inline-flex;gap:6px">
                        <button type="button" class="ts-btn-outline" style="padding:5px 9px;font-size:12px" data-ta-edit-free="${j.id}" title="Editar">${svgIcon('edit', 'ic-sm')}</button>
                        <button type="button" class="ts-btn-outline" style="padding:5px 9px;font-size:12px;color:var(--kfc-red);border-color:rgba(200,30,30,.28)" data-ta-del-j="${j.id}" data-jnom="${esc(j.nombre)}" title="Eliminar">${svgIcon('trash', 'ic-sm')}</button>
                      </div>
                    </td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </section>` : ''}`;
  }

  const body = `
    <div class="ts-mod-head">
      <div class="ts-mod-title-wrap">
        <span class="ts-mod-ic">${svgIcon('settings', 'ic-sm')}</span>
        <div>
          <h1 class="ts-mod-h1">Panel Admin · TransferKchorros</h1>
          <p class="ts-mod-sub">Administración de fichajes, capitanes, usuarios, roles y valores de mercado.</p>
        </div>
      </div>
      <button type="button" id="ta-go-bet-admin" class="ts-btn-outline" style="padding:8px 13px;font-size:13px">
        <span>Admin de BetKchorros</span>
        ${svgIcon('chevronRight', 'ic-sm')}
      </button>
    </div>

    <div class="ts-kpi-grid">
      <div class="ts-kpi">
        <div class="ts-kpi-top"><span>Mercado</span>${svgIcon('swap', 'ic-sm')}</div>
        <div class="ts-kpi-num" style="font-size:21px;color:${mkt.abierto ? 'var(--kfc-green)' : 'var(--kfc-amber)'}">${mkt.abierto ? 'Abierto' : 'Cerrado'}</div>
        <div class="ts-kpi-sub">Cupo ${mkt.plantilla_min ?? 5} a ${mkt.plantilla_max ?? 12} jug.</div>
      </div>
      <div class="ts-kpi">
        <div class="ts-kpi-top"><span>Usuarios y roles</span>${svgIcon('users', 'ic-sm')}</div>
        <div class="ts-kpi-num">${usrs.length}</div>
        <div class="ts-kpi-sub">${adminsCnt} admin · ${capsCnt} capitanes</div>
      </div>
      <div class="ts-kpi">
        <div class="ts-kpi-top"><span>Fichas vinculadas</span>${svgIcon('user', 'ic-sm')}</div>
        <div class="ts-kpi-num">${vinculadosCnt}/${jugs.length}</div>
        <div class="ts-kpi-sub">Cuentas ligadas a jugador</div>
      </div>
      <div class="ts-kpi ${ofsActivas > 0 ? 'warm' : ''}">
        <div class="ts-kpi-top"><span>Ofertas y movimientos</span>${svgIcon('mail', 'ic-sm')}</div>
        <div class="ts-kpi-num">${ofs.length + movs.length}</div>
        <div class="ts-kpi-sub">${ofsActivas} negociación(es) activa(s)</div>
      </div>
    </div>

    <div class="ts-toolbar">
      <div class="ts-pills">
        <button type="button" class="ts-pill-tab ${sub === 'Fichajes' ? 'active' : ''}" data-ta-sub="Fichajes">Fichajes y Mercado</button>
        <button type="button" class="ts-pill-tab ${sub === 'Usuarios' ? 'active' : ''}" data-ta-sub="Usuarios">Usuarios y Roles (${usrs.length})</button>
        <button type="button" class="ts-pill-tab ${sub === 'Clubes' ? 'active' : ''}" data-ta-sub="Clubes">Clubes y Plantillas (${eqs.length})</button>
      </div>
    </div>

    ${tabHtml}`;

  renderTransferShell('admin-transfer', body, (root) => {
    const jugsMap = new Map(jugs.map((j) => [j.id, j]));
    const uMap = new Map(usrs.map((x) => [x.id, x]));

    if ($('#ta-go-bet-admin', root)) {
      $('#ta-go-bet-admin', root).onclick = () => { state.route = 'admin'; location.hash = '#/admin'; renderView(); };
    }
    $$('[data-ta-sub]', root).forEach((b) => {
      b.onclick = () => { state.transferAdminSub = b.dataset.taSub; renderAdminTransfer(); };
    });

    const fMkt = $('#f-ta-mkt', root);
    if (fMkt) {
      fMkt.onsubmit = async (e) => {
        e.preventDefault();
        try {
          await api('/admin/mercado/config', {
            method: 'PUT',
            body: {
              abierto: fMkt.abierto.checked,
              cierra_en: fMkt.cierra_en.value || null,
              plantilla_min: Number(fMkt.plantilla_min.value),
              plantilla_max: Number(fMkt.plantilla_max.value),
              expira_horas: Number(fMkt.expira_horas.value),
              enfriamiento_horas: Number(fMkt.enfriamiento_horas.value),
            },
          });
          state.transferData = null;
          toast('Reglas del mercado actualizadas');
          await cargarTodo();
        } catch (ex) { toast(ex.message, 'err'); }
      };
    }

    $$('[data-ta-cap-save]', root).forEach((b) => {
      b.onclick = async () => {
        const eid = Number(b.dataset.taCapSave);
        const sel = $(`[data-ta-cap-sel="${eid}"]`, root);
        const jid = sel.value === '' ? null : Number(sel.value);
        try {
          await api(`/admin/equipos/${eid}/capitan`, { method: 'PUT', body: { jugador_id: jid } });
          state.transferData = null;
          state.adminData = await api('/admin/resumen');
          toast('Capitán actualizado');
          await cargarTodo();
        } catch (ex) { toast(ex.message, 'err'); }
      };
    });

    if ($('#ta-jug-q', root)) {
      $('#ta-jug-q', root).oninput = (e) => {
        const q = e.target.value.trim().toLowerCase();
        $$('.ta-jug-item', root).forEach((it) => {
          it.classList.toggle('hidden', q !== '' && !(it.dataset.jname || '').includes(q));
        });
      };
    }

    if ($('#ta-new-free', root)) $('#ta-new-free', root).onclick = () => abrirModalJugador(null, null);
    if ($('#ta-add-free-club', root)) $('#ta-add-free-club', root).onclick = () => abrirModalJugador(null, null);
    if ($('#ta-new-eq', root)) $('#ta-new-eq', root).onclick = () => abrirModalEquipo(null);

    $$('[data-ta-edit-eq]', root).forEach((b) => {
      b.onclick = () => abrirModalEquipo(eqs.find((x) => x.id === Number(b.dataset.taEditEq)));
    });
    $$('[data-ta-del-eq]', root).forEach((b) => {
      b.onclick = async () => {
        if (!confirm('¿Eliminar este club? Sus jugadores pasarán a Agente libre y sus ofertas pendientes se anularán.')) return;
        try {
          await api(`/admin/equipos/${b.dataset.taDelEq}`, { method: 'DELETE' });
          state.transferData = null;
          state.adminData = await api('/admin/resumen');
          toast('Club eliminado');
          await cargarTodo();
        } catch (ex) { toast(ex.message, 'err'); }
      };
    });

    $$('[data-ta-add-jug]', root).forEach((b) => { b.onclick = () => abrirModalJugador(Number(b.dataset.taAddJug), null); });
    $$('[data-ta-edit-j]', root).forEach((b) => {
      b.onclick = () => { const j = jugsMap.get(Number(b.dataset.taEditJ)); if (j) abrirModalJugador(j.equipo_id, j); };
    });
    $$('[data-ta-edit-cj]', root).forEach((b) => {
      b.onclick = () => {
        const eq = eqs.find((x) => x.id === Number(b.dataset.eid));
        const j = eq?.jugadores?.find((x) => x.id === Number(b.dataset.taEditCj));
        if (j) abrirModalJugador(eq.id, j);
      };
    });
    $$('[data-ta-edit-free]', root).forEach((b) => {
      b.onclick = () => { const j = libres.find((x) => x.id === Number(b.dataset.taEditFree)); if (j) abrirModalJugador(null, j); };
    });

    $$('[data-ta-del-j]', root).forEach((b) => {
      b.onclick = async () => {
        const nom = b.dataset.jnom || 'este jugador';
        if (!confirm(`¿Eliminar permanentemente a ${nom}? Sus ofertas pendientes se anularán.`)) return;
        try {
          await api(`/admin/jugadores/${b.dataset.taDelJ}`, { method: 'DELETE' });
          state.transferData = null;
          state.adminData = await api('/admin/resumen');
          toast('Jugador eliminado');
          await cargarTodo();
        } catch (ex) { toast(ex.message, 'err'); }
      };
    });

    $$('[data-ta-link-save]', root).forEach((b) => {
      b.onclick = async () => {
        const jid = Number(b.dataset.taLinkSave);
        const sel = $(`[data-ta-link-sel="${jid}"]`, root);
        const uid = sel.value === '' ? null : Number(sel.value);
        try {
          await api(`/admin/jugadores/${jid}/vincular`, { method: 'PUT', body: { usuario_id: uid } });
          state.transferData = null;
          state.adminData = await api('/admin/resumen');
          toast(uid ? 'Cuenta vinculada al jugador' : 'Cuenta desvinculada');
          await cargarTodo();
        } catch (ex) { toast(ex.message, 'err'); }
      };
    });

    $$('[data-ta-move-save]', root).forEach((b) => {
      b.onclick = async () => {
        const jid = Number(b.dataset.taMoveSave);
        const sel = $(`[data-ta-move-sel="${jid}"]`, root);
        const dest = sel.value === '' ? null : Number(sel.value);
        try {
          await api(`/admin/jugadores/${jid}/mover`, { method: 'POST', body: { destino_equipo_id: dest, nota: '' } });
          state.transferData = null;
          state.adminData = await api('/admin/resumen');
          toast(dest === null ? 'Jugador liberado como agente libre' : 'Jugador movido de club');
          await cargarTodo();
        } catch (ex) { toast(ex.message, 'err'); }
      };
    });

    $$('[data-ta-annul]', root).forEach((b) => {
      b.onclick = async () => {
        if (!confirm('¿Anular esta oferta pendiente?')) return;
        try {
          await api(`/admin/ofertas/${b.dataset.taAnnul}/anular`, { method: 'POST' });
          state.transferData = null;
          toast('Oferta anulada');
          await cargarTodo();
        } catch (ex) { toast(ex.message, 'err'); }
      };
    });

    $$('[data-ta-undo]', root).forEach((b) => {
      b.onclick = async () => {
        if (!confirm('¿Deshacer este fichaje y devolver al jugador a su club anterior?')) return;
        try {
          await api(`/admin/movimientos/${b.dataset.taUndo}/deshacer`, { method: 'POST' });
          state.transferData = null;
          state.adminData = await api('/admin/resumen');
          toast('Fichaje revertido');
          await cargarTodo();
        } catch (ex) { toast(ex.message, 'err'); }
      };
    });

    if ($('#ta-usr-q', root)) {
      $('#ta-usr-q', root).oninput = (e) => {
        const q = e.target.value.trim().toLowerCase();
        $$('.ta-usr-row', root).forEach((row) => {
          row.classList.toggle('hidden', q !== '' && !(row.dataset.usearch || '').includes(q));
        });
      };
    }

    $$('[data-ta-urol]', root).forEach((b) => {
      b.onclick = () => {
        const usr = uMap.get(Number(b.dataset.taUrol));
        if (usr) abrirModalRolesUsuario(usr);
      };
    });

    $$('[data-ta-del-usr]', root).forEach((b) => {
      b.onclick = async () => {
        const nom = b.dataset.unom || 'este usuario';
        if (!confirm(`¿Eliminar permanentemente la cuenta de ${nom} y sus tickets? Esta acción no se puede deshacer.`)) return;
        try {
          await api(`/admin/usuarios/${b.dataset.taDelUsr}`, { method: 'DELETE' });
          state.transferData = null;
          state.adminData = await api('/admin/resumen');
          toast('Usuario eliminado');
          await cargarTodo();
        } catch (ex) { toast(ex.message, 'err'); }
      };
    });
  });
}
