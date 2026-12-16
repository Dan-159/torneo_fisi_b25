/* Torneo FISI — Interfaz Web estilo Betano + Plantillas y Mercado de Fichajes */
'use strict';

function getRoutes() {
  const esAdmin = state.data?.usuario?.rol === 'admin';
  const base = [
    { id: 'partidos', label: 'Apuestas Deportivas', mob: 'Deportes', ic: 'ball' },
    { id: 'envivo', label: 'Apuestas en Vivo', mob: 'En Vivo', ic: 'live' },
    { id: 'tabla', label: 'Tabla y Fixture', mob: 'Tabla', ic: 'trophy' },
    { id: 'ranking', label: 'Ranking', mob: 'Ranking', ic: 'crown' },
    { id: 'tickets', label: 'Mis Apuestas', mob: 'Apuestas', ic: 'ticket' },
  ];
  if (esAdmin) base.push({ id: 'admin', label: 'Admin', mob: 'Admin', ic: 'settings' });
  return base;
}

const NOMBRES_MERCADO_BETANO = {
  '1x2': 'Resultado del partido',
  doble_oportunidad: 'Doble oportunidad',
  primer_gol: 'Primero en marcar',
  total_goles: 'Goles Totales Más/Menos',
  goles_local: 'Total de Goles Equipo Local',
  goles_visitante: 'Total de Goles Equipo Visitante',
  ambos_anotan: 'Ambos equipos anotan',
  par_impar: 'Total de goles Par/Impar',
  autogol: 'Habrá autogol',
  goles_1t: '1er Tiempo - Goles Totales',
  goles_2t: '2do Tiempo - Goles Totales',
  marcador_exacto: 'Marcador exacto',
  anotador: 'Anotador en cualquier momento',
};

function renderTopAndNav() {
  const d = state.data;
  const u = d.usuario;
  const esAdmin = u?.rol === 'admin';
  const pj = d.perfil_jugador || {};
  const enHub = esRutaHub(state.route);
  const enTransfer = esRutaTransfer(state.route);
  const enBet = !enHub && !enTransfer;

  document.body.classList.toggle('portal-hub', enHub);
  document.body.classList.toggle('portal-transfer', enTransfer);
  document.body.classList.toggle('portal-bet', enBet);

  const wm = $('#brand-wordmark');
  if (wm) {
    if (enTransfer) wm.innerHTML = 'TRANSFER<span class="kfc-wordmark-sub">KCHORROS</span>';
    else if (enBet) wm.innerHTML = 'BET<span class="kfc-wordmark-sub">KCHORROS</span>';
    else wm.innerHTML = 'KCHORROS<span class="kfc-wordmark-sub">FC</span>';
  }

  const brand = $('#brand-home');
  if (brand) {
    brand.onclick = () => {
      state.activeMatchId = null;
      state.route = 'inicio';
      location.hash = '#/inicio';
      renderView();
    };
  }

  const sw = $('#portal-switcher');
  if (sw) {
    sw.innerHTML = `
      <button type="button" class="kfc-sw-btn ${enTransfer ? 'active-transfer' : ''}" data-sw-portal="transfer">TransferKchorros</button>
      <button type="button" class="kfc-sw-btn ${enBet ? 'active-bet' : ''}" data-sw-portal="bet">BetKchorros</button>`;
    $$('[data-sw-portal]', sw).forEach((b) => {
      b.onclick = () => {
        if (b.dataset.swPortal === 'transfer') {
          state.route = 'transfer';
          location.hash = '#/transfer';
        } else {
          state.activeMatchId = null;
          state.route = 'partidos';
          location.hash = '#/partidos';
        }
        renderView();
      };
    });
  }

  const tw = $('#torneo-select-wrap');
  const torneos = d.torneos || [];
  if (tw) {
    if (torneos.length) {
      const selId = Number(state.torneoId || d.torneo_actual_id || torneos[0].id);
      tw.innerHTML = `
        <select id="sel-torneo-global" class="kfc-torneo-select" aria-label="Seleccionar torneo">
          ${torneos.map((t) => `<option value="${t.id}" ${t.id === selId ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}
        </select>`;
      $('#sel-torneo-global').onchange = async (e) => {
        state.torneoId = Number(e.target.value);
        state.transferData = null;
        state.activeMatchId = null;
        state.phaseFilter = 'Todas';
        await cargarTodo();
      };
    } else {
      tw.innerHTML = '';
    }
  }

  if (u) {
    const cntNotif = Number(pj.ofertas_pendientes || 0) + Number(pj.ofertas_club_pendientes || 0) + Number(pj.notificaciones_no_leidas || 0);
    const rol = etiquetaRolUsuario();
    $('#top-user').innerHTML = `
      <button type="button" id="btn-open-ofertas" class="bt-bell-btn" aria-label="Ofertas y notificaciones" title="Ofertas y notificaciones">
        ${svgIcon('bell', 'ic-sm')}
        ${cntNotif > 0 ? `<span class="bt-bell-badge num">${cntNotif}</span>` : ''}
      </button>
      <span class="kfc-role-pill" title="${esc(u.nombre)}"><span class="kfc-role-dot ${rol.cls}"></span>${esc(rol.txt)}</span>
      <span class="bal-pill num" title="Saldo virtual BetKchorros">${fmtMoney(u.saldo)}</span>
      <button type="button" id="btn-logout" class="bt-top-icon-btn kfc-icon-btn" aria-label="Cerrar sesión" title="Cerrar sesión (${esc(u.nombre)})">
        ${svgIcon('logout', 'ic-sm')}
      </button>`;
    $('#btn-open-ofertas').onclick = () => {
      state.route = (pj.es_capitan && pj.ofertas_club_pendientes > 0) ? 'mercado' : 'ofertas';
      location.hash = `#/${state.route}`;
      renderView();
    };
    $('#btn-logout').onclick = async () => {
      await api('/auth/logout', { method: 'POST' });
      state.slip = [];
      state.mercadoData = null;
      state.ofertasData = null;
      state.transferData = null;
      toast('Sesión cerrada');
      await cargarTodo();
    };
  } else {
    $('#top-user').innerHTML = `
      <button type="button" id="btn-open-reg" class="bt-top-btn-outline">Registro</button>
      <button type="button" id="btn-open-login" class="bt-top-btn-green">Ingresar</button>`;
    $('#btn-open-reg').onclick = () => abrirModalAuth('registro');
    $('#btn-open-login').onclick = () => abrirModalAuth('login');
  }

  const abiertasCnt = u ? (state.tickets || []).filter((t) => t.estado === 'Pendiente').length : 0;

  if (enTransfer) {
    const tRoutes = [
      { id: 'transfer', label: 'Inicio', mob: 'Inicio', ic: 'trophy' },
      { id: 'clubes', label: 'Clubes y Plantillas', mob: 'Clubes', ic: 'users' },
      { id: 'jugadores', label: 'Jugadores', mob: 'Jugadores', ic: 'user' },
    ];
    if (pj.es_capitan || esAdmin) {
      tRoutes.push({ id: 'mercado', label: pj.ofertas_club_pendientes > 0 ? `Mercado (${pj.ofertas_club_pendientes})` : 'Mercado de Fichajes', mob: 'Mercado', ic: 'swap' });
    }
    if (u) {
      tRoutes.push({ id: 'ofertas', label: pj.ofertas_pendientes > 0 ? `Mis Ofertas (${pj.ofertas_pendientes})` : 'Mis Ofertas', mob: 'Ofertas', ic: 'bell' });
    }
    if (esAdmin) tRoutes.push({ id: 'admin', label: 'Admin', mob: 'Admin', ic: 'settings' });

    $('#nav-desktop').innerHTML = `<div class="kfc-subnav-in">${tRoutes.map((r) => `
      <a href="#/${r.id}" class="kfc-sub-link ${state.route === r.id || (r.id === 'jugadores' && state.route === 'jugador') ? 'active' : ''}" data-nav-id="${r.id}">${esc(r.label)}</a>`).join('')}
      <a href="#/partidos" class="kfc-sub-link" style="margin-left:auto;color:#FF9A62" data-nav-id="partidos">Ir a BetKchorros ›</a></div>`;
    $('#nav-mobile').innerHTML = tRoutes.slice(0, 5).map((r) => `
      <a href="#/${r.id}" class="nav-m-btn ${state.route === r.id ? 'active' : ''}" data-nav-id="${r.id}">
        <span class="nav-ic-wrap">${svgIcon(r.ic)}</span>
        <span>${esc(r.mob)}</span>
      </a>`).join('');
  } else {
    const routes = getRoutes();
    $('#nav-desktop').innerHTML = `<div class="kfc-subnav-in">${routes.map((r) => `
      <a href="#/${r.id}" class="kfc-sub-link ${state.route === r.id ? 'active' : ''}" data-nav-id="${r.id}">
        <span>${r.label}</span>
        ${r.id === 'tickets' && abiertasCnt > 0 ? `<span class="nav-d-open-badge num" title="${abiertasCnt} ticket(s) abierto(s)">${abiertasCnt}</span>` : ''}
      </a>`).join('')}
      <a href="#/transfer" class="kfc-sub-link" style="margin-left:auto;color:#85BDFF">Ir a TransferKchorros ›</a></div>`;

    $('#nav-mobile').innerHTML = routes.filter((r) => r.id !== 'envivo').map((r) => `
      <a href="#/${r.id}" class="nav-m-btn ${state.route === r.id ? 'active' : ''}" data-nav-id="${r.id}">
        <span class="nav-ic-wrap">
          ${svgIcon(r.ic)}
          ${r.id === 'tickets' && abiertasCnt > 0 ? `<span class="nav-open-badge num" aria-label="${abiertasCnt} apuestas abiertas">${abiertasCnt}</span>` : ''}
        </span>
        <span>${r.mob}</span>
      </a>`).join('');
  }

  $$('[data-nav-id="partidos"]').forEach((a) => {
    a.onclick = () => {
      state.activeMatchId = null;
      state.matchFilter = 'Todos';
      if (state.route === 'partidos') renderView();
    };
  });
  $$('[data-nav-id="envivo"]').forEach((a) => {
    a.onclick = (e) => {
      e.preventDefault();
      state.activeMatchId = null;
      state.matchFilter = 'En vivo';
      state.route = 'envivo';
      location.hash = '#/envivo';
      renderView();
    };
  });
}

/* ================================================================ COLUMNA IZQUIERDA (ESTILO BETANO WEB) */
function renderSidebarLeft() {
  const el = $('#sidebar-left');
  if (!el || !state.data) return;

  const all = state.data.partidos || [];
  const vivos = all.filter((p) => p.estado === 'En vivo').length;
  const tabla = state.data.tabla || [];
  const esAdmin = state.data.usuario?.rol === 'admin';
  const pj = state.data.perfil_jugador || {};
  const mkt = state.data.mercado || {};
  const cntNotif = Number(pj.ofertas_pendientes || 0) + Number(pj.notificaciones_no_leidas || 0);

  // Fases únicas con conteo
  const fasesMap = new Map();
  all.forEach((p) => fasesMap.set(p.fase, (fasesMap.get(p.fase) || 0) + 1));

  const isPartidos = state.route === 'partidos' || state.route === 'envivo';

  el.innerHTML = `
    <div class="bt-side-card">
      <button type="button" class="bt-side-link ${state.route === 'partidos' && state.phaseFilter === 'Todas' && !state.teamFilter && !state.activeMatchId ? 'active' : ''}" data-sl-go="partidos">
        <span class="bt-side-link-in">${svgIcon('calendar', 'ic-sm')}<span>Programación de Apuestas</span></span>
        <span class="bt-side-count num">${all.length}</span>
      </button>
      <button type="button" class="bt-side-link ${state.route === 'envivo' || (isPartidos && state.matchFilter === 'En vivo') ? 'active' : ''}" data-sl-go="envivo">
        <span class="bt-side-link-in">${svgIcon('live', 'ic-sm')}<span>Apuestas en Vivo</span></span>
        ${vivos > 0 ? `<span class="badge b-live num">${vivos}</span>` : `<span class="bt-side-count num">0</span>`}
      </button>
      <button type="button" class="bt-side-link ${state.route === 'tabla' && state.tablaSub === 'Tabla' ? 'active' : ''}" data-sl-go="tabla-pos">
        <span class="bt-side-link-in">${svgIcon('trophy', 'ic-sm')}<span>Tabla de Posiciones</span></span>
      </button>
      <button type="button" class="bt-side-link ${state.route === 'tabla' && state.tablaSub === 'Goleadores' ? 'active' : ''}" data-sl-go="tabla-gol">
        <span class="bt-side-link-in">${svgIcon('bolt', 'ic-sm')}<span>Goleadores del Torneo</span></span>
      </button>
      <button type="button" class="bt-side-link ${state.route === 'tabla' && state.tablaSub === 'Eliminatoria' ? 'active' : ''}" data-sl-go="tabla-ko">
        <span class="bt-side-link-in">${svgIcon('trophy', 'ic-sm')}<span>Ronda Eliminatoria</span></span>
      </button>
      <button type="button" class="bt-side-link ${state.route === 'tabla' && state.tablaSub === 'Plantillas' ? 'active' : ''}" data-sl-go="tabla-plan">
        <span class="bt-side-link-in">${svgIcon('users', 'ic-sm')}<span>Plantillas de Equipos</span></span>
      </button>
      ${(pj.es_capitan || esAdmin) ? `
        <button type="button" class="bt-side-link ${state.route === 'mercado' ? 'active' : ''}" data-sl-go="mercado">
          <span class="bt-side-link-in">${svgIcon('swap', 'ic-sm')}<span>Mercado de Fichajes</span></span>
          <span class="badge ${mkt.abierto ? 'b-fin' : 'b-void'}" style="text-decoration:none">${mkt.abierto ? 'Abierto' : 'Cerrado'}</span>
        </button>` : ''}
      ${state.data.usuario ? `
        <button type="button" class="bt-side-link ${state.route === 'ofertas' ? 'active' : ''}" data-sl-go="ofertas">
          <span class="bt-side-link-in">${svgIcon('bell', 'ic-sm')}<span>Ofertas y Avisos</span></span>
          ${cntNotif > 0 ? `<span class="badge b-tu num">${cntNotif}</span>` : ''}
        </button>` : ''}
      <button type="button" class="bt-side-link ${state.route === 'ranking' ? 'active' : ''}" data-sl-go="ranking">
        <span class="bt-side-link-in">${svgIcon('crown', 'ic-sm')}<span>Ranking de Pronosticadores</span></span>
      </button>
      ${esAdmin ? `
        <button type="button" class="bt-side-link ${state.route === 'admin' ? 'active' : ''}" data-sl-go="admin">
          <span class="bt-side-link-in">${svgIcon('settings', 'ic-sm')}<span>Panel Admin</span></span>
        </button>` : ''}

      <div class="bt-side-sep"></div>
      <div class="bt-side-sec-hdr"><span>Fases del Torneo</span></div>
      <button type="button" class="bt-side-link ${isPartidos && state.phaseFilter === 'Todas' && !state.teamFilter ? 'active' : ''}" data-sl-phase="Todas">
        <span class="bt-side-link-in">${svgIcon('ball', 'ic-sm')}<span>Todas las fechas</span></span>
        <span class="bt-side-count num">${all.length}</span>
      </button>
      ${[...fasesMap.entries()].map(([fase, cnt]) => `
        <button type="button" class="bt-side-link ${isPartidos && state.phaseFilter === fase && !state.teamFilter ? 'active' : ''}" data-sl-phase="${esc(fase)}">
          <span class="bt-side-link-in"><span>${esc(fase)}</span></span>
          <span class="bt-side-count num">${cnt}</span>
        </button>`).join('')}

      ${tabla.length ? `
        <div class="bt-side-sep"></div>
        <div class="bt-side-sec-hdr"><span>Equipos</span></div>
        ${tabla.map((eq) => `
          <button type="button" class="bt-side-link ${isPartidos && state.teamFilter === eq.equipo_id ? 'active' : ''}" data-sl-team="${eq.equipo_id}">
            <span class="bt-side-link-in">${escudoSVG(eq)}<span>${esc(eq.nombre)}</span></span>
            <span class="bt-side-count num">${eq.pts} pts</span>
          </button>`).join('')}` : ''}
    </div>`;

  $$('[data-sl-go]', el).forEach((b) => {
    b.onclick = () => {
      const dest = b.dataset.slGo;
      state.activeMatchId = null;
      state.teamFilter = null;
      if (dest === 'partidos') {
        state.phaseFilter = 'Todas';
        state.matchFilter = 'Todos';
        state.route = 'partidos';
        location.hash = '#/partidos';
      } else if (dest === 'envivo') {
        state.phaseFilter = 'Todas';
        state.matchFilter = 'En vivo';
        state.route = 'envivo';
        location.hash = '#/envivo';
      } else if (dest === 'tabla-pos') {
        state.tablaSub = 'Tabla';
        state.route = 'tabla';
        location.hash = '#/tabla';
      } else if (dest === 'tabla-gol') {
        state.tablaSub = 'Goleadores';
        state.route = 'tabla';
        location.hash = '#/tabla';
      } else if (dest === 'tabla-ko') {
        state.tablaSub = 'Eliminatoria';
        state.route = 'tabla';
        location.hash = '#/tabla';
      } else if (dest === 'tabla-plan') {
        state.tablaSub = 'Plantillas';
        state.route = 'tabla';
        location.hash = '#/tabla';
      } else if (dest === 'mercado') {
        state.route = 'mercado';
        location.hash = '#/mercado';
      } else if (dest === 'ofertas') {
        state.route = 'ofertas';
        location.hash = '#/ofertas';
      } else if (dest === 'ranking') {
        state.route = 'ranking';
        location.hash = '#/ranking';
      } else if (dest === 'admin') {
        state.route = 'admin';
        location.hash = '#/admin';
      }
      renderView();
    };
  });
  $$('[data-sl-phase]', el).forEach((b) => {
    b.onclick = () => {
      state.activeMatchId = null;
      state.teamFilter = null;
      state.phaseFilter = b.dataset.slPhase;
      state.matchFilter = 'Todos';
      state.route = 'partidos';
      location.hash = '#/partidos';
      renderView();
    };
  });
  $$('[data-sl-team]', el).forEach((b) => {
    b.onclick = () => {
      const tid = Number(b.dataset.slTeam);
      state.activeMatchId = null;
      state.phaseFilter = 'Todas';
      state.matchFilter = 'Todos';
      state.teamFilter = state.teamFilter === tid ? null : tid;
      state.route = 'partidos';
      location.hash = '#/partidos';
      renderView();
    };
  });
}

/* ================================================================ COLUMNA DERECHA: MIS APUESTAS + ESTADÍSTICAS */
function renderSidebarRight() {
  const el = $('#sidebar-right');
  if (!el || !state.data) return;

  const u = state.data.usuario;
  const tabB = state.rightBetsTab || 'Abiertas';
  const tks = state.tickets || [];
  const abiertas = tks.filter((t) => t.estado === 'Pendiente');
  const resueltas = tks.filter((t) => t.estado !== 'Pendiente');
  const listaB = tabB === 'Abiertas' ? abiertas : resueltas;

  const misApuestasHtml = `
    <div class="bt-right-panel">
      <div class="bt-right-hdr">Mis Apuestas</div>
      <div class="bt-u-tabs">
        <button type="button" class="bt-u-tab ${tabB === 'Abiertas' ? 'active' : ''}" data-rb-tab="Abiertas">Abiertas (${abiertas.length})</button>
        <button type="button" class="bt-u-tab ${tabB === 'Resueltas' ? 'active' : ''}" data-rb-tab="Resueltas">Resueltas (${resueltas.length})</button>
      </div>
      <div class="bt-right-body">
        ${!u ? `
          <div class="empty-state" style="padding:14px 6px">
            <div style="margin-bottom:8px">Inicia sesión para ver tus apuestas activas y tu historial.</div>
            <button type="button" id="btn-rb-login" class="btn btn-green btn-sm">Ingresar</button>
          </div>` : (listaB.length ? `
          <div class="stack" style="gap:8px;max-height:240px;overflow-y:auto">
            ${listaB.slice(0, 6).map((t) => `
              <div style="border:1px solid var(--border);border-left:3px solid var(--orange);border-radius:6px;padding:8px;font-size:11.5px;background:#fafbfc">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                  <strong>${esc(t.tipo)}${t.piernas.length > 1 ? ` (${t.piernas.length})` : ''}</strong>
                  <span class="badge ${t.estado === 'Ganado' ? 'b-fin' : (t.estado === 'Perdido' ? 'b-void' : 'b-open')}">${esc(t.estado)}</span>
                </div>
                ${(t.piernas || []).slice(0, 3).map((pr) => `<div style="color:var(--text);font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">• ${esc(pr.etiqueta)}</div>`).join('')}
                ${t.piernas.length > 3 ? `<div class="t-muted">+${t.piernas.length - 3} más...</div>` : ''}
                <div style="display:flex;justify-content:space-between;margin-top:5px;padding-top:4px;border-top:1px solid var(--border)" class="num">
                  <span class="t-muted">${fmtMoney(t.monto)} × ${fmtOdd(t.cuota_total)}</span>
                  <strong class="t-green">${fmtMoney(t.estado === 'Ganado' ? t.ganancia_final : t.ganancia_potencial)}</strong>
                </div>
              </div>`).join('')}
          </div>` : `<div class="empty-state" style="padding:16px 6px">No tienes apuestas ${tabB === 'Abiertas' ? 'abiertas' : 'resueltas'} en este momento.</div>`)}
      </div>
    </div>`;

  // Segundo widget: Si está dentro de un partido -> ESTADÍSTICAS DEL PARTIDO (00:14); si no -> TOP RANKING + MINI TABLA
  const all = state.data.partidos || [];
  const pAct = state.activeMatchId !== null ? all.find((x) => x.id === state.activeMatchId) : null;
  const tabla = state.data.tabla || [];
  let widget2Html = '';

  if (pAct) {
    const h = pAct.local, a = pAct.visitante;
    const tH = tabla.find((x) => x.equipo_id === h.id);
    const tA = tabla.find((x) => x.equipo_id === a.id);
    const stTab = state.statsTab || 'Resumen';
    const [fS, hS] = (pAct.fecha_hora || '').split('T');
    const fechaCorta = fS ? `${fS.slice(8, 10)}/${fS.slice(5, 7)}` : '';
    const horaCorta = (hS || '').slice(0, 5);
    const h2h = all.filter((x) => x.estado === 'Finalizado' && ((x.local.id === h.id && x.visitante.id === a.id) || (x.local.id === a.id && x.visitante.id === h.id)));

    let stBody = '';
    if (stTab === 'Resumen') {
      stBody = `
        <div class="stack" style="gap:8px;font-size:12px">
          <div style="font-weight:800;text-align:center;color:var(--text)">Análisis del Torneo</div>
          <div style="background:#f8f9fb;border:1px solid var(--border);border-radius:6px;padding:8px">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">
              <strong style="display:flex;align-items:center;gap:5px">${escudoSVG(h)}${esc(h.abreviatura)}</strong>
              <span class="num t-muted">${tH ? `${tH.pos}º · ${tH.pts} pts · ${tH.gf} GF / ${tH.gc} GC` : 'Sin PJ'}</span>
            </div>
            <div class="racha">${(tH?.racha || []).map((l) => `<span class="r-dot r-${l}">${l}</span>`).join('') || '<span class="t-muted" style="font-size:11px">Sin partidos finalizados aún</span>'}</div>
          </div>
          <div style="background:#f8f9fb;border:1px solid var(--border);border-radius:6px;padding:8px">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">
              <strong style="display:flex;align-items:center;gap:5px">${escudoSVG(a)}${esc(a.abreviatura)}</strong>
              <span class="num t-muted">${tA ? `${tA.pos}º · ${tA.pts} pts · ${tA.gf} GF / ${tA.gc} GC` : 'Sin PJ'}</span>
            </div>
            <div class="racha">${(tA?.racha || []).map((l) => `<span class="r-dot r-${l}">${l}</span>`).join('') || '<span class="t-muted" style="font-size:11px">Sin partidos finalizados aún</span>'}</div>
          </div>
          <div style="font-size:11px;color:var(--muted);line-height:1.4">
            • Promedio de goles en este cruce estimado por el motor: <strong>${pAct.cuotas?.total_goles?.mas_2_5 < pAct.cuotas?.total_goles?.menos_2_5 ? 'Partido abierto (+2.5 favorito)' : 'Partido cerrado (-2.5 favorito)'}</strong>.
          </div>
        </div>`;
    } else if (stTab === 'H2H') {
      stBody = h2h.length ? `
        <div class="stack" style="gap:6px;font-size:12px">
          ${h2h.map((x) => `
            <div style="display:flex;justify-content:space-between;padding:6px 8px;background:#f8f9fb;border:1px solid var(--border);border-radius:6px">
              <span>${esc(x.local.abreviatura)} vs ${esc(x.visitante.abreviatura)}</span>
              <strong class="num">${x.goles_local} - ${x.goles_visitante}</strong>
            </div>`).join('')}
        </div>` : `<div class="empty-state" style="padding:14px 4px">Aún no se han enfrentado en partidos finalizados de esta edición.</div>`;
    } else {
      stBody = `
        <table class="tbl" style="font-size:11.5px">
          <thead><tr><th class="num">#</th><th>Equipo</th><th class="num">PJ</th><th class="num">DG</th><th class="num">Pts</th></tr></thead>
          <tbody>
            ${tabla.map((r) => `
              <tr class="${(r.equipo_id === h.id || r.equipo_id === a.id) ? 'hl-team' : ''}">
                <td class="num">${r.pos}</td>
                <td>${esc(r.abreviatura)}</td>
                <td class="num">${r.pj}</td>
                <td class="num">${r.dg > 0 ? '+' + r.dg : r.dg}</td>
                <td class="num fw-700">${r.pts}</td>
              </tr>`).join('')}
          </tbody>
        </table>`;
    }

    widget2Html = `
      <div class="bt-right-panel">
        <div class="bt-right-hdr" style="font-size:11px;display:flex;align-items:center;justify-content:center;gap:6px">
          ${svgIcon('stats', 'ic-sm')}<span>Estadísticas del Partido</span>
        </div>
        <div class="bt-stat-hero">
          <div style="display:flex;align-items:center;gap:6px;min-width:0">${escudoSVG(h)}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(h.abreviatura)}</span></div>
          <div class="num" style="text-align:center">
            ${pAct.goles_local !== null ? `<div style="font-size:15px">${pAct.goles_local} - ${pAct.goles_visitante}</div>` : `<div>${esc(horaCorta)}</div><div style="font-size:10px;opacity:.75">${esc(fechaCorta)}</div>`}
          </div>
          <div style="display:flex;align-items:center;gap:6px;min-width:0"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a.abreviatura)}</span>${escudoSVG(a)}</div>
        </div>
        <div class="bt-u-tabs t3">
          <button type="button" class="bt-u-tab ${stTab === 'Resumen' ? 'active' : ''}" data-st-tab="Resumen">Resumen</button>
          <button type="button" class="bt-u-tab ${stTab === 'H2H' ? 'active' : ''}" data-st-tab="H2H">Frente a f.</button>
          <button type="button" class="bt-u-tab ${stTab === 'Clasificacion' ? 'active' : ''}" data-st-tab="Clasificacion">Tabla</button>
        </div>
        <div class="bt-right-body">${stBody}</div>
      </div>`;
  } else {
    const rk = (state.data.ranking || []).slice(0, 5);
    widget2Html = `
      <div class="bt-right-panel">
        <div class="bt-right-hdr" style="display:flex;align-items:center;justify-content:center;gap:6px">
          ${svgIcon('crown', 'ic-sm')}<span>Top Pronosticadores</span>
        </div>
        <div class="bt-right-body">
          ${rk.length ? rk.map((r) => `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);font-size:12px">
              <div style="display:flex;align-items:center;gap:7px;min-width:0">
                <strong class="num t-orange" style="min-width:18px">${r.pos}º</strong>
                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:${r.es_tu ? '800' : '600'}">${esc(r.nombre)} ${r.es_tu ? '<span class="badge b-tu">Tú</span>' : ''}</span>
              </div>
              <strong class="num t-green">${fmtMoney(r.saldo)}</strong>
            </div>`).join('') : '<div class="empty-state" style="padding:10px">Sin pronosticadores aún.</div>'}
          <button type="button" id="btn-rb-ranking" class="btn btn-card btn-sm btn-full" style="margin-top:8px">Ver ranking completo</button>
        </div>
      </div>`;
  }

  el.innerHTML = misApuestasHtml + widget2Html;

  $$('[data-rb-tab]', el).forEach((b) => { b.onclick = () => { state.rightBetsTab = b.dataset.rbTab; renderSidebarRight(); }; });
  $$('[data-st-tab]', el).forEach((b) => { b.onclick = () => { state.statsTab = b.dataset.stTab; renderSidebarRight(); }; });
  if ($('#btn-rb-login', el)) $('#btn-rb-login', el).onclick = () => abrirModalAuth('login');
  if ($('#btn-rb-ranking', el)) $('#btn-rb-ranking', el).onclick = () => { state.route = 'ranking'; location.hash = '#/ranking'; renderView(); };
}

/* ================================================================ CUPÓN DESLIZABLE ESTILO BETANO (00:26 - 00:34) */
function toggleSeleccion(partido, mercado, eleccion, etiqueta, cuota) {
  if (partido.estado !== 'Abierto') {
    toast('Las apuestas para este partido están cerradas', 'err');
    return;
  }
  const key = `${partido.id}:${mercado}:${eleccion}`;
  const idx = state.slip.findIndex((s) => s.key === key);
  if (idx >= 0) {
    state.slip.splice(idx, 1);
  } else {
    if (state.slipMode === 'Combinada' && esIncompatibleConBoleto(partido.id, mercado, eleccion)) {
      toast('Selección incompatible o redundante con tus selecciones de este partido', 'err');
      return;
    }
    state.slip.push({
      key,
      partido_id: partido.id,
      partido_txt: `${partido.local.nombre} - ${partido.visitante.nombre}`,
      mercado,
      eleccion: String(eleccion),
      etiqueta,
      cuota: Number(cuota),
      monto: state.slipStake || '5',
    });
    state.slipMinimized = false;
  }
  renderView();
  renderBetslip();
}

function resumenBoleto() {
  if (!state.slip.length) return { cuotaTot: 0, apuestaTot: 0, gananciaPot: 0 };
  if (state.slipMode === 'Combinada') {
    const cuotaTot = Number(state.slip.reduce((a, s) => a * s.cuota, 1).toFixed(2));
    const apuestaTot = Math.max(0, Number(state.slipStake) || 0);
    return { cuotaTot, apuestaTot, gananciaPot: +(apuestaTot * cuotaTot).toFixed(2) };
  }
  let apuestaTot = 0, gananciaPot = 0;
  for (const s of state.slip) {
    const m = Math.max(0, Number(s.monto) || 0);
    apuestaTot += m;
    gananciaPot += m * s.cuota;
  }
  return { cuotaTot: 0, apuestaTot: +apuestaTot.toFixed(2), gananciaPot: +gananciaPot.toFixed(2) };
}

function renderBetslipContenido(esMovil = false) {
  const u = state.data?.usuario;
  const saldo = u ? Number(u.saldo) : 0;
  const { cuotaTot, apuestaTot, gananciaPot } = resumenBoleto();

  const pMap = new Map((state.data?.partidos || []).map((p) => [p.id, p]));
  const cerrados = state.slip.filter((s) => pMap.get(s.partido_id)?.estado !== 'Abierto');

  // Render de las selecciones: en Combinada, agrupa por partido para mostrar el árbol Bet Builder (00:28)
  let legsHtml = '';
  if (state.slipMode === 'Combinada') {
    const grupos = new Map();
    state.slip.forEach((s, idx) => {
      if (!grupos.has(s.partido_id)) grupos.set(s.partido_id, []);
      grupos.get(s.partido_id).push({ s, idx });
    });

    legsHtml = [...grupos.entries()].map(([, items]) => {
      if (items.length >= 2) {
        const cuotaMatch = items.reduce((acc, it) => acc * it.s.cuota, 1);
        return `
          <div class="bt-bb-group">
            <div class="bt-bb-group-hdr">
              <div style="display:flex;align-items:center;gap:6px">
                <span style="color:var(--orange)">${svgIcon('builder', 'ic-sm')}</span>
                <span>Bet Builder <span class="t-muted num" style="font-weight:600">${items.length}/13</span></span>
              </div>
              <strong class="num" style="font-size:13px">${fmtOdd(cuotaMatch)}</strong>
            </div>
            <div style="font-size:11px;color:var(--muted);margin-bottom:7px">${esc(items[0].s.partido_txt)}</div>
            <div class="bt-bb-tree">
              ${items.map(({ s, idx }) => `
                <div class="bt-bb-node">
                  <div style="min-width:0;flex:1">
                    <div class="fw-700" style="font-size:12.5px;color:var(--text)">${esc(s.etiqueta)}</div>
                    <div style="font-size:11px;color:var(--muted)">${esc(NOMBRES_MERCADO_BETANO[s.mercado] || s.mercado)} · <span class="num">${fmtOdd(s.cuota)}</span></div>
                  </div>
                  <button type="button" style="color:var(--muted);padding:2px" data-rm-leg="${idx}" aria-label="Quitar">${svgIcon('x', 'ic-sm')}</button>
                </div>`).join('')}
            </div>
          </div>`;
      }
      const { s, idx } = items[0];
      return `
        <div class="bt-slip-leg">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
            <div style="min-width:0;flex:1">
              <div class="fw-700" style="font-size:12.5px">${esc(s.etiqueta)}</div>
              <div style="font-size:11px;color:var(--muted)">${esc(NOMBRES_MERCADO_BETANO[s.mercado] || s.mercado)}</div>
              <div style="font-size:11px;color:var(--muted)">${esc(s.partido_txt)}</div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
              <strong class="num" style="font-size:13px">${fmtOdd(s.cuota)}</strong>
              <button type="button" style="color:var(--muted);padding:2px" data-rm-leg="${idx}" aria-label="Quitar">${svgIcon('x', 'ic-sm')}</button>
            </div>
          </div>
        </div>`;
    }).join('');
  } else {
    legsHtml = state.slip.map((s, idx) => `
      <div class="bt-slip-leg">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
          <div style="min-width:0;flex:1">
            <div class="fw-700" style="font-size:12.5px">${esc(s.etiqueta)}</div>
            <div style="font-size:11px;color:var(--muted)">${esc(NOMBRES_MERCADO_BETANO[s.mercado] || s.mercado)}</div>
            <div style="font-size:11px;color:var(--muted)">${esc(s.partido_txt)}</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
            <strong class="num" style="font-size:13px">${fmtOdd(s.cuota)}</strong>
            <button type="button" style="color:var(--muted);padding:2px" data-rm-leg="${idx}" aria-label="Quitar">${svgIcon('x', 'ic-sm')}</button>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;margin-top:6px">
          <div class="bt-stake-box" style="max-width:120px;height:32px">
            <span class="bt-stake-sym">$</span>
            <input type="number" step="0.5" min="0" inputmode="decimal" class="bt-stake-inp num" data-leg-stake="${idx}" value="${esc(s.monto)}" placeholder="0.00" />
          </div>
          <span class="num t-green fw-700" style="font-size:11.5px">Gana ${fmtMoney((Number(s.monto) || 0) * s.cuota)}</span>
        </div>
      </div>`).join('');
  }

  const minSelOk = state.slipMode === 'Combinada' ? state.slip.length >= 2 : state.slip.length >= 1;
  const saldoOk = !u || (apuestaTot > 0 && apuestaTot <= saldo + 0.001);
  const puedeApostar = !cerrados.length && minSelOk && (u ? saldoOk : true);

  let aviso = '';
  if (cerrados.length) {
    aviso = `<div class="alert err" style="margin-bottom:8px">Hay ${cerrados.length} selección(es) de partido cerrado. Quítalas para apostar.</div>`;
  } else if (state.slipMode === 'Combinada' && state.slip.length < 2) {
    aviso = `<div class="alert gold" style="margin-bottom:8px">Agrega otra selección para armar tu Combinada (o cambia a <strong>Simples</strong>).</div>`;
  } else if (u && apuestaTot > saldo) {
    aviso = `<div class="alert err" style="margin-bottom:8px">Importe supera tu saldo disponible (${fmtMoney(saldo)}).</div>`;
  }

  const minimizado = !esMovil && state.slipMinimized;

  return `
    <div class="bt-slip-hdr" data-toggle-slip>
      <div class="bt-slip-hdr-l">
        <span class="bt-slip-badge num">${state.slip.length}</span>
        <strong class="num" style="font-size:14px">${state.slipMode === 'Combinada' ? fmtOdd(cuotaTot) : 'Cupón'}</strong>
      </div>
      <div style="display:flex;align-items:center;gap:6px">
        ${esMovil
          ? `<button type="button" style="color:#fff" data-close-sheet aria-label="Cerrar">${svgIcon('x', 'ic-sm')}</button>`
          : `<span style="display:inline-flex;align-items:center">${svgIcon(minimizado ? 'chevronUp' : 'chevronDown', 'ic-sm')}</span>`}
      </div>
    </div>

    ${minimizado ? '' : `
      <div class="bt-slip-sub">
        <span>Cupón de apuestas <span class="t-muted num">${state.slip.length}/20</span></span>
        <button type="button" class="btn btn-sm btn-card" style="min-height:26px;padding:0 8px" data-clear-slip title="Vaciar cupón">
          ${svgIcon('trash', 'ic-sm')}<span>Vaciar</span>
        </button>
      </div>

      <div class="bt-u-tabs">
        <button type="button" class="bt-u-tab ${state.slipMode === 'Simple' ? 'active' : ''}" data-bs-mode="Simple">Simples</button>
        <button type="button" class="bt-u-tab ${state.slipMode === 'Combinada' ? 'active' : ''}" data-bs-mode="Combinada">Combinadas</button>
      </div>

      <div class="bt-slip-scroll">
        ${aviso}
        ${legsHtml}
      </div>

      <div class="bt-slip-foot">
        ${state.slipMode === 'Combinada' ? `
          <div class="bt-stake-row">
            <div class="bt-stake-box">
              <span class="bt-stake-sym">$</span>
              <input id="bs-stake-input" type="number" step="0.5" min="0" inputmode="decimal" class="bt-stake-inp num" value="${esc(state.slipStake)}" placeholder="0.00" />
            </div>
            <button type="button" class="bt-q-chip num" data-qadd="5">+5</button>
            <button type="button" class="bt-q-chip num" data-qadd="20">+20</button>
            <button type="button" class="bt-q-chip num" data-qadd="50">+50</button>
            <button type="button" class="bt-q-chip" data-qadd="MAX">MÁX</button>
          </div>` : `
          <div class="bt-stake-row" style="justify-content:space-between">
            <span class="t-muted" style="font-size:11.5px;font-weight:600">Aplicar a todas:</span>
            <div style="display:flex;gap:5px">
              <button type="button" class="bt-q-chip num" data-qadd="5">$5</button>
              <button type="button" class="bt-q-chip num" data-qadd="20">$20</button>
              <button type="button" class="bt-q-chip" data-qadd="MAX">MÁX</button>
            </div>
          </div>`}

        <button type="button" class="bt-bet-cta" data-confirm-slip ${puedeApostar ? '' : 'disabled'}>
          <span class="bt-bet-cta-main num">${u ? (apuestaTot > 0 ? `APUESTA ${fmtMoney(apuestaTot)}` : 'APUESTA') : 'INGRESAR PARA APOSTAR'}</span>
          ${apuestaTot > 0 ? `<span class="bt-bet-cta-sub num">Ganancias potenciales ${fmtMoney(gananciaPot)}</span>` : ''}
        </button>
      </div>`}`;
}

function enlazarBoleto(root, esMovil = false) {
  const hdr = $('[data-toggle-slip]', root);
  if (hdr && !esMovil) {
    hdr.onclick = () => { state.slipMinimized = !state.slipMinimized; renderBetslip(); };
  }
  $$('[data-close-sheet]', root).forEach((b) => { b.onclick = (e) => { e.stopPropagation(); state.sheetOpen = false; renderBetslip(); }; });
  $$('[data-clear-slip]', root).forEach((b) => { b.onclick = () => { state.slip = []; state.sheetOpen = false; renderView(); renderBetslip(); }; });
  $$('[data-bs-mode]', root).forEach((b) => {
    b.onclick = () => {
      const nuevo = b.dataset.bsMode;
      if (nuevo === 'Combinada') {
        const pMap = new Map((state.data?.partidos || []).map((p) => [p.id, p]));
        const limpias = [];
        for (const s of state.slip) {
          const prevMismo = limpias.filter((prev) => prev.partido_id === s.partido_id);
          if (esConjuntoCompatiblePartido([...prevMismo, s], pMap.get(s.partido_id))) limpias.push(s);
        }
        if (limpias.length < state.slip.length) toast('Se quitaron selecciones incompatibles o redundantes del mismo partido', 'err');
        state.slip = limpias;
      }
      state.slipMode = nuevo;
      renderView();
      renderBetslip();
    };
  });
  $$('[data-rm-leg]', root).forEach((b) => {
    b.onclick = () => {
      state.slip.splice(Number(b.dataset.rmLeg), 1);
      if (!state.slip.length) state.sheetOpen = false;
      renderView();
      renderBetslip();
    };
  });
  const inpComb = $('#bs-stake-input', root);
  if (inpComb) {
    inpComb.oninput = (e) => {
      state.slipStake = e.target.value;
      actualizarResumenBoletoRapido(root);
    };
  }
  $$('[data-leg-stake]', root).forEach((inp) => {
    inp.oninput = (e) => {
      const i = Number(inp.dataset.legStake);
      if (state.slip[i]) state.slip[i].monto = e.target.value;
      actualizarResumenBoletoRapido(root);
    };
  });
  $$('[data-qadd]', root).forEach((b) => {
    b.onclick = () => {
      const saldo = state.data?.usuario ? Number(state.data.usuario.saldo) : 100;
      const act = b.dataset.qadd;
      if (state.slipMode === 'Combinada') {
        if (act === 'MAX') state.slipStake = saldo.toFixed(2);
        else state.slipStake = String(+((Number(state.slipStake) || 0) + Number(act)).toFixed(2));
      } else {
        const val = act === 'MAX' ? (saldo / Math.max(1, state.slip.length)).toFixed(2) : act;
        state.slipStake = val;
        state.slip.forEach((s) => { s.monto = val; });
      }
      renderBetslip();
    };
  });
  const btnOk = $('[data-confirm-slip]', root);
  if (btnOk) {
    btnOk.onclick = async () => {
      if (!state.data?.usuario) { abrirModalAuth('login'); return; }
      btnOk.disabled = true;
      try {
        const body = state.slipMode === 'Combinada'
          ? { tipo: 'Combinada', monto: Number(state.slipStake), selecciones: state.slip.map((s) => ({ partido_id: s.partido_id, mercado: s.mercado, eleccion: s.eleccion })) }
          : { tipo: 'Simple', selecciones: state.slip.map((s) => ({ partido_id: s.partido_id, mercado: s.mercado, eleccion: s.eleccion, monto: Number(s.monto) })) };
        await api('/tickets', { method: 'POST', body });
        state.slip = [];
        state.sheetOpen = false;
        toast('¡Apuesta confirmada! Ya aparece en Mis Apuestas');
        await cargarTodo();
      } catch (ex) {
        toast(ex.message, 'err');
        btnOk.disabled = false;
      }
    };
  }
}

function actualizarResumenBoletoRapido(root) {
  const { apuestaTot, gananciaPot } = resumenBoleto();
  const u = state.data?.usuario;
  const saldo = u ? Number(u.saldo) : 0;
  const btn = $('[data-confirm-slip]', root);
  if (btn) {
    const minOk = state.slipMode === 'Combinada' ? state.slip.length >= 2 : state.slip.length >= 1;
    btn.disabled = u ? !(minOk && apuestaTot > 0 && apuestaTot <= saldo + 0.001) : !minOk;
    btn.innerHTML = `
      <span class="bt-bet-cta-main num">${u ? (apuestaTot > 0 ? `APUESTA ${fmtMoney(apuestaTot)}` : 'APUESTA') : 'INGRESAR PARA APOSTAR'}</span>
      ${apuestaTot > 0 ? `<span class="bt-bet-cta-sub num">Ganancias potenciales ${fmtMoney(gananciaPot)}</span>` : ''}`;
  }
  renderFloatingBar();
}

function renderFloatingBar() {
  const bar = $('#betslip-bar');
  if (!state.slip.length) {
    bar.classList.add('hidden');
    return;
  }
  const { cuotaTot, gananciaPot } = resumenBoleto();
  bar.classList.remove('hidden');
  bar.innerHTML = `
    <span style="display:flex;align-items:center;gap:8px">
      <span class="bt-slip-badge num">${state.slip.length}</span>
      <span>Cupón · ${state.slipMode}</span>
    </span>
    <span class="num" style="font-size:12.5px">
      ${state.slipMode === 'Combinada' ? `Cuota ${fmtOdd(cuotaTot)} · ` : ''}Gana ${fmtMoney(gananciaPot)}
    </span>`;
  bar.onclick = () => { state.sheetOpen = true; renderBetslip(); };
}

function renderBetslip() {
  const dock = $('#betslip-dock');
  if (dock) {
    if (!state.slip.length) {
      dock.classList.add('hidden');
      dock.innerHTML = '';
    } else {
      dock.classList.remove('hidden');
      dock.innerHTML = renderBetslipContenido(false);
      enlazarBoleto(dock, false);
    }
  }

  renderFloatingBar();

  const ov = $('#sheet-overlay');
  const pan = $('#sheet-panel');
  if (state.sheetOpen && state.slip.length) {
    ov.classList.remove('hidden');
    pan.innerHTML = renderBetslipContenido(true);
    enlazarBoleto(pan, true);
    ov.onmousedown = (e) => { if (e.target === ov) { state.sheetOpen = false; renderBetslip(); } };
  } else {
    ov.classList.add('hidden');
  }
}

/* ================================================================ 1. PARTIDOS: INICIO ("SÚMATE A LA ACCIÓN") + DETALLE BETANO */
function badgeEstadoPartido(p) {
  if (p.estado === 'En vivo') return `<span class="badge b-live num">● EN VIVO ${esc(p.minuto)}</span>`;
  if (p.estado === 'Finalizado') return `<span class="badge b-fin">Finalizado</span>`;
  if (p.estado === 'Anulado') return `<span class="badge b-void">Anulado</span>`;
  return `<span class="badge b-open">Abierto</span>`;
}

function botonCuota(p, mercado, eleccion, lbl, etiqueta) {
  const val = (p.cuotas?.[mercado] || {})[eleccion];
  if (!val) return '';
  const key = `${p.id}:${mercado}:${eleccion}`;
  const sel = state.slip.some((s) => s.key === key);
  const inc = esIncompatibleConBoleto(p.id, mercado, String(eleccion));
  const dis = p.estado !== 'Abierto' || inc;
  return `
    <button type="button" class="odd-btn ${sel ? 'selected' : ''} ${inc ? 'incompat' : ''}"
            data-pick="${p.id}" data-m="${esc(mercado)}" data-e="${esc(eleccion)}"
            data-lbl="${esc(etiqueta)}" data-c="${val}"
            ${dis ? 'disabled' : ''} ${inc ? 'title="Incompatible o redundante con tus otras selecciones de este partido en Bet Builder"' : ''}>
      <span class="odd-lbl">${esc(lbl)}</span>
      <span class="odd-val num">${inc ? svgIcon('lock', 'ic-sm') : fmtOdd(val)}</span>
    </button>`;
}

function contarMercadosPartido(p) {
  let tot = 0;
  for (const mapa of Object.values(p.cuotas || {})) tot += Object.keys(mapa || {}).length;
  return tot;
}

function bloqueMercadoBetano(idUnico, titulo, contenidoHtml, extraBadge = '') {
  const cerrado = state.collapsedMarkets.has(idUnico);
  return `
    <section class="bt-mkt-card">
      <button type="button" class="bt-mkt-hdr" data-toggle-mkt="${esc(idUnico)}">
        <div class="bt-mkt-title">
          <span>${esc(titulo)}</span>
          ${extraBadge}
        </div>
        <span style="color:var(--muted)">${svgIcon(cerrado ? 'chevronDown' : 'chevronUp', 'ic-sm')}</span>
      </button>
      ${cerrado ? '' : `<div class="bt-mkt-body">${contenidoHtml}</div>`}
    </section>`;
}

/** Vista de Evento Individual (exacta a 00:11 - 00:25 del video) */
function renderDetallePartidoBetano(p, todosPartidos) {
  const h = p.local, a = p.visitante;
  const abierto = p.estado === 'Abierto';
  const mostrarScore = p.estado === 'En vivo' || p.estado === 'Finalizado';
  const tab = state.marketTab || 'Populares';
  const bbOn = state.slipMode === 'Combinada';

  const tabs = [
    { id: 'Populares', lbl: 'Populares' },
    { id: 'Goles', lbl: 'Goles' },
    { id: 'Jugadores', lbl: 'Jugadores' },
    ...(p.un_tiempo ? [] : [{ id: 'Mitades', lbl: 'Mitades (1T/2T)' }]),
    { id: 'Marcador', lbl: 'Marcador exacto' },
    { id: 'Todos', lbl: 'Todos' },
  ];
  const tabEff = (p.un_tiempo && tab === 'Mitades') ? 'Populares' : tab;
  const mostrarCat = (cats) => tabEff === 'Todos' || cats.includes(tabEff);
  const bbBadge = `<span class="badge b-bb">BB</span>`;

  // Dato estadístico real del equipo en la tabla para replicar el banner de 00:12 / 00:17
  const tH = (state.data.tabla || []).find((x) => x.equipo_id === h.id);
  const tA = (state.data.tabla || []).find((x) => x.equipo_id === a.id);
  const stat1x2 = (tH && tH.pj > 0)
    ? `<div class="bt-stat-banner">${svgIcon('stats', 'ic-sm')}<span>${esc(h.nombre)} suma <strong>${tH.pts} pts</strong> en ${tH.pj} PJ (${tH.g}G-${tH.e}E-${tH.p}P) · ${esc(a.nombre)} suma <strong>${tA?.pts ?? 0} pts</strong>.</span></div>`
    : '';

  const bloques = [];

  // 1. Resultado del partido (00:11)
  if (mostrarCat(['Populares'])) {
    bloques.push(bloqueMercadoBetano(
      '1x2',
      'Resultado del partido',
      `<div class="odds-row odds-3">
        ${botonCuota(p, '1x2', '1', '1', `Gana ${h.nombre}`)}
        ${botonCuota(p, '1x2', 'X', 'X', 'Empate')}
        ${botonCuota(p, '1x2', '2', '2', `Gana ${a.nombre}`)}
      </div>${stat1x2 ? `<div style="margin-top:10px">${stat1x2}</div>` : ''}`,
      bbBadge
    ));
  }

  // 2. Goles Totales Más/Menos (00:18)
  if (mostrarCat(['Populares', 'Goles'])) {
    bloques.push(bloqueMercadoBetano(
      'total_goles',
      'Goles Totales Más/Menos',
      `<div class="odds-row odds-2">
        ${botonCuota(p, 'total_goles', 'mas_1_5', 'Más de 1.5', 'Más de 1.5 goles')}
        ${botonCuota(p, 'total_goles', 'menos_1_5', 'Menos 1.5', 'Menos de 1.5 goles')}
        ${botonCuota(p, 'total_goles', 'mas_2_5', 'Más de 2.5', 'Más de 2.5 goles')}
        ${botonCuota(p, 'total_goles', 'menos_2_5', 'Menos 2.5', 'Menos de 2.5 goles')}
        ${botonCuota(p, 'total_goles', 'mas_3_5', 'Más de 3.5', 'Más de 3.5 goles')}
        ${botonCuota(p, 'total_goles', 'menos_3_5', 'Menos 3.5', 'Menos de 3.5 goles')}
      </div>
      <div style="margin-top:7px;font-size:11px;color:var(--muted)">En Bet Builder puedes combinar un <strong>Más de X.5</strong> + <strong>Menos Y.5</strong> para apostar a un rango exacto de goles.</div>`,
      bbBadge
    ));
  }

  // 3. Doble oportunidad — 3 FILAS ANCHAS APILADAS EXACTAS A 00:22 - 00:25!
  if (mostrarCat(['Populares'])) {
    bloques.push(bloqueMercadoBetano(
      'doble_oportunidad',
      'Doble oportunidad',
      `<div class="bt-dc-stack">
        ${botonCuota(p, 'doble_oportunidad', '1X', `${h.nombre} o Empate`, `${h.nombre} o Empate (1X)`)}
        ${botonCuota(p, 'doble_oportunidad', '12', `${h.nombre} o ${a.nombre}`, `${h.nombre} o ${a.nombre} (12)`)}
        ${botonCuota(p, 'doble_oportunidad', 'X2', `${a.nombre} o Empate`, `Empate o ${a.nombre} (X2)`)}
      </div>`,
      bbBadge
    ));
  }

  // 4. Ambos equipos anotan (00:22)
  if (mostrarCat(['Populares', 'Goles'])) {
    bloques.push(bloqueMercadoBetano(
      'ambos_anotan',
      'Ambos equipos anotan',
      `<div class="odds-row odds-2">
        ${botonCuota(p, 'ambos_anotan', 'si', 'Sí', 'Ambos anotan: Sí')}
        ${botonCuota(p, 'ambos_anotan', 'no', 'No', 'Ambos anotan: No')}
      </div>`,
      bbBadge
    ));
  }

  // 5. Primero en marcar
  if (mostrarCat(['Populares', 'Goles'])) {
    bloques.push(bloqueMercadoBetano(
      'primer_gol',
      'Primero en marcar',
      `<div class="odds-row odds-3">
        ${botonCuota(p, 'primer_gol', '1', h.nombre, `Primero en marcar: ${h.nombre}`)}
        ${botonCuota(p, 'primer_gol', 'ninguno', 'Sin goles', 'Primero en marcar: Sin goles (0-0)')}
        ${botonCuota(p, 'primer_gol', '2', a.nombre, `Primero en marcar: ${a.nombre}`)}
      </div>`,
      bbBadge
    ));
  }

  // 6. Goles por Equipo en Tiempo Completo (+/- 0.5, 1.5, 2.5)
  if (mostrarCat(['Goles'])) {
    bloques.push(bloqueMercadoBetano(
      'goles_local',
      `${h.nombre} - Total de Goles`,
      `<div class="odds-row odds-2">
        ${botonCuota(p, 'goles_local', 'mas_0_5', 'Más de 0.5', `${h.nombre}: Más de 0.5 goles`)}
        ${botonCuota(p, 'goles_local', 'menos_0_5', 'Menos 0.5', `${h.nombre}: Menos de 0.5 goles`)}
        ${botonCuota(p, 'goles_local', 'mas_1_5', 'Más de 1.5', `${h.nombre}: Más de 1.5 goles`)}
        ${botonCuota(p, 'goles_local', 'menos_1_5', 'Menos 1.5', `${h.nombre}: Menos de 1.5 goles`)}
        ${botonCuota(p, 'goles_local', 'mas_2_5', 'Más de 2.5', `${h.nombre}: Más de 2.5 goles`)}
        ${botonCuota(p, 'goles_local', 'menos_2_5', 'Menos 2.5', `${h.nombre}: Menos de 2.5 goles`)}
      </div>`,
      bbBadge
    ));
    bloques.push(bloqueMercadoBetano(
      'goles_visitante',
      `${a.nombre} - Total de Goles`,
      `<div class="odds-row odds-2">
        ${botonCuota(p, 'goles_visitante', 'mas_0_5', 'Más de 0.5', `${a.nombre}: Más de 0.5 goles`)}
        ${botonCuota(p, 'goles_visitante', 'menos_0_5', 'Menos 0.5', `${a.nombre}: Menos de 0.5 goles`)}
        ${botonCuota(p, 'goles_visitante', 'mas_1_5', 'Más de 1.5', `${a.nombre}: Más de 1.5 goles`)}
        ${botonCuota(p, 'goles_visitante', 'menos_1_5', 'Menos 1.5', `${a.nombre}: Menos de 1.5 goles`)}
        ${botonCuota(p, 'goles_visitante', 'mas_2_5', 'Más de 2.5', `${a.nombre}: Más de 2.5 goles`)}
        ${botonCuota(p, 'goles_visitante', 'menos_2_5', 'Menos 2.5', `${a.nombre}: Menos de 2.5 goles`)}
      </div>`,
      bbBadge
    ));
  }

  // 7. Mitades (1er Tiempo y 2do Tiempo — solo en partidos de 2 tiempos)
  if (!p.un_tiempo && mostrarCat(['Mitades', 'Goles'])) {
    bloques.push(bloqueMercadoBetano(
      'goles_1t',
      '1er Tiempo - Goles Totales Más/Menos',
      `<div class="odds-row odds-2">
        ${botonCuota(p, 'goles_1t', 'mas_0_5', 'Más de 0.5', '1T: Más de 0.5 goles')}
        ${botonCuota(p, 'goles_1t', 'menos_0_5', 'Menos 0.5', '1T: Menos de 0.5 goles')}
        ${botonCuota(p, 'goles_1t', 'mas_1_5', 'Más de 1.5', '1T: Más de 1.5 goles')}
        ${botonCuota(p, 'goles_1t', 'menos_1_5', 'Menos 1.5', '1T: Menos de 1.5 goles')}
      </div>`,
      bbBadge
    ));
    bloques.push(bloqueMercadoBetano(
      'goles_2t',
      '2do Tiempo - Goles Totales Más/Menos',
      `<div class="odds-row odds-2">
        ${botonCuota(p, 'goles_2t', 'mas_0_5', 'Más de 0.5', '2T: Más de 0.5 goles')}
        ${botonCuota(p, 'goles_2t', 'menos_0_5', 'Menos 0.5', '2T: Menos de 0.5 goles')}
        ${botonCuota(p, 'goles_2t', 'mas_1_5', 'Más de 1.5', '2T: Más de 1.5 goles')}
        ${botonCuota(p, 'goles_2t', 'menos_1_5', 'Menos 1.5', '2T: Menos de 1.5 goles')}
      </div>`,
      bbBadge
    ));
  }

  // 8. Par/Impar y Habrá autogol
  if (mostrarCat(['Goles'])) {
    bloques.push(bloqueMercadoBetano(
      'par_impar',
      'Total de Goles - Par / Impar',
      `<div class="odds-row odds-2">
        ${botonCuota(p, 'par_impar', 'impar', 'Impar', 'Total goles: Impar')}
        ${botonCuota(p, 'par_impar', 'par', 'Par', 'Total goles: Par')}
      </div>`,
      bbBadge
    ));
    bloques.push(bloqueMercadoBetano(
      'autogol',
      'Habrá autogol',
      `<div class="odds-row odds-2">
        ${botonCuota(p, 'autogol', 'si', 'Sí', 'Habrá autogol: Sí')}
        ${botonCuota(p, 'autogol', 'no', 'No', 'Habrá autogol: No')}
      </div>`,
      bbBadge
    ));
  }

  // 9. Marcador exacto (Matriz 3 columnas + Otro resultado)
  if (mostrarCat(['Marcador', 'Populares'])) {
    const scLocal = ['1-0', '2-0', '2-1', '3-0', '3-1', '3-2'];
    const scEmpate = ['0-0', '1-1', '2-2', '3-3'];
    const scVisita = ['0-1', '0-2', '1-2', '0-3', '1-3', '2-3'];
    bloques.push(bloqueMercadoBetano(
      'marcador_exacto',
      'Marcador exacto',
      `<div class="bt-cs-grid">
        <div class="bt-cs-col">
          <div class="bt-cs-hdr">${esc(h.nombre)}</div>
          ${scLocal.map((sc) => botonCuota(p, 'marcador_exacto', sc, sc, `Marcador exacto: ${sc}`)).join('')}
        </div>
        <div class="bt-cs-col">
          <div class="bt-cs-hdr">Empate</div>
          ${scEmpate.map((sc) => botonCuota(p, 'marcador_exacto', sc, sc, `Marcador exacto: ${sc}`)).join('')}
        </div>
        <div class="bt-cs-col">
          <div class="bt-cs-hdr">${esc(a.nombre)}</div>
          ${scVisita.map((sc) => botonCuota(p, 'marcador_exacto', sc, sc, `Marcador exacto: ${sc}`)).join('')}
        </div>
      </div>
      <div style="margin-top:8px">
        ${botonCuota(p, 'marcador_exacto', 'otro', 'Otro resultado (4+ goles de un equipo)', 'Marcador exacto: Otro resultado (4+ goles)')}
      </div>`,
      bbBadge
    ));
  }

  // 10. Jugadores: Anotador en cualquier momento
  const jugsH = p.jugadores_local || [];
  const jugsA = p.jugadores_visitante || [];
  if (mostrarCat(['Jugadores', 'Populares']) && (jugsH.length || jugsA.length)) {
    const renderJ = (lista) => lista.map((j) => {
      const val = (p.cuotas?.anotador || {})[String(j.id)];
      if (!val) return '';
      const key = `${p.id}:anotador:${j.id}`;
      const sel = state.slip.some((s) => s.key === key);
      const inc = esIncompatibleConBoleto(p.id, 'anotador', String(j.id));
      const dis = !abierto || inc;
      return `
        <button type="button" class="scorer-btn ${sel ? 'selected' : ''}"
                data-pick="${p.id}" data-m="anotador" data-e="${j.id}"
                data-lbl="${esc(`Anota gol: ${j.nombre}`)}" data-c="${val}"
                ${dis ? 'disabled' : ''} ${inc ? 'title="Incompatible o redundante en Bet Builder"' : ''}>
          <div style="min-width:0">
            <div class="fw-700" style="font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(j.nombre)}</div>
            <div class="scorer-sub">${esc(j.posicion)}</div>
          </div>
          <span class="odd-val num">${inc ? svgIcon('lock', 'ic-sm') : fmtOdd(val)}</span>
        </button>`;
    }).join('');

    bloques.push(bloqueMercadoBetano(
      'anotador',
      'Anotador en cualquier momento',
      `<div class="bt-scorers-cols">
        <div>
          <div class="bt-scorer-team-hdr">${escudoSVG(h)}<span>${esc(h.nombre)}</span></div>
          <div class="bt-scorer-list">${renderJ(jugsH) || '<div class="t-muted" style="font-size:11.5px">Sin jugadores</div>'}</div>
        </div>
        <div>
          <div class="bt-scorer-team-hdr">${escudoSVG(a)}<span>${esc(a.nombre)}</span></div>
          <div class="bt-scorer-list">${renderJ(jugsA) || '<div class="t-muted" style="font-size:11.5px">Sin jugadores</div>'}</div>
        </div>
      </div>`,
      bbBadge
    ));
  }

  $('#view').innerHTML = `
    <div class="bt-breadcrumb">
      <div class="bt-crumb-path">
        <span class="bt-crumb-link" id="btn-back-home">Inicio</span>
        <span>›</span>
        <span class="bt-crumb-link" id="btn-back-liga">Fútbol · ${esc(state.data.torneo.nombre)}</span>
        <span>›</span>
        <span>${esc(p.fase)}</span>
        <span>›</span>
        <strong style="color:var(--text)">${esc(h.nombre)} - ${esc(a.nombre)}</strong>
      </div>
      <select id="sel-jump-match" class="select" style="min-height:30px;width:auto;font-size:11.5px">
        ${todosPartidos.map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.fase)}: ${esc(x.local.abreviatura)} vs ${esc(x.visitante.abreviatura)}</option>`).join('')}
      </select>
    </div>

    <div class="bt-event-hero">
      <div class="bt-event-date num">${fmtFechaHora(p.fecha_hora)} · ${esc(p.cancha)}${p.un_tiempo ? ' · 1 tiempo' : ' · 2 tiempos'}</div>
      <div class="bt-scoreboard">
        <div class="bt-sb-side left">
          <span class="bt-sb-team-name">${esc(h.nombre)}</span>
          ${escudoSVG(h, true)}
        </div>
        <div class="bt-sb-mid">
          ${mostrarScore ? `<div class="bt-sb-score num">${p.goles_local ?? 0} - ${p.goles_visitante ?? 0}</div>` : `<div class="bt-sb-vs">VS</div>`}
          ${badgeEstadoPartido(p)}
          ${p.goles_1t_local !== null ? `<span class="num t-muted" style="font-size:10.5px">1T (${p.goles_1t_local}-${p.goles_1t_visitante})</span>` : ''}
        </div>
        <div class="bt-sb-side right">
          ${escudoSVG(a, true)}
          <span class="bt-sb-team-name">${esc(a.nombre)}</span>
        </div>
      </div>
    </div>

    ${abierto ? `
      <div class="bt-mkt-bar">
        <div class="bt-mkt-tabs" role="tablist">
          ${tabs.map((t) => `<button type="button" class="bt-mkt-tab ${tabEff === t.id ? 'active' : ''}" data-mkt-tab="${t.id}">${esc(t.lbl)}</button>`).join('')}
        </div>
        <button type="button" id="btn-bb-switch" class="bt-bb-toggle" title="Activar/Desactivar Bet Builder (Combinada mismo partido)">
          <span style="color:var(--orange)">${svgIcon('builder', 'ic-sm')}</span>
          <span>Bet Builder</span>
          <span class="bt-switch ${bbOn ? 'on' : ''}"></span>
        </button>
      </div>
      <div>${bloques.join('')}</div>
    ` : `<div class="card closed-note" style="padding:22px">Las apuestas para este partido están cerradas (${esc(p.estado)}).</div>`}`;

  const volver = () => { state.activeMatchId = null; renderView(); };
  $('#btn-back-home').onclick = volver;
  $('#btn-back-liga').onclick = volver;
  $('#sel-jump-match').onchange = (e) => { state.activeMatchId = Number(e.target.value); renderView(); };
  $$('[data-mkt-tab]').forEach((b) => { b.onclick = () => { state.marketTab = b.dataset.mktTab; renderView(); }; });
  if ($('#btn-bb-switch')) {
    $('#btn-bb-switch').onclick = () => {
      const nuevo = state.slipMode === 'Combinada' ? 'Simple' : 'Combinada';
      if (nuevo === 'Combinada') {
        const pMap = new Map((state.data?.partidos || []).map((x) => [x.id, x]));
        const limpias = [];
        for (const s of state.slip) {
          const prevM = limpias.filter((prev) => prev.partido_id === s.partido_id);
          if (esConjuntoCompatiblePartido([...prevM, s], pMap.get(s.partido_id))) limpias.push(s);
        }
        state.slip = limpias;
      }
      state.slipMode = nuevo;
      toast(nuevo === 'Combinada' ? 'Bet Builder activado (puedes combinar mercados del mismo partido)' : 'Modo Simple activado');
      renderView();
      renderBetslip();
    };
  }
  $$('[data-toggle-mkt]').forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.toggleMkt;
      if (state.collapsedMarkets.has(id)) state.collapsedMarkets.delete(id);
      else state.collapsedMarkets.add(id);
      renderView();
    };
  });
  $$('[data-pick]').forEach((b) => {
    b.onclick = () => toggleSeleccion(p, b.dataset.m, b.dataset.e, b.dataset.lbl, Number(b.dataset.c));
  });
}

/** Pantalla Principal estilo Betano Web (Carrusel Destacado + SÚMATE A LA ACCIÓN) */
function renderPartidos() {
  const all = state.data.partidos || [];

  if (state.activeMatchId !== null) {
    const pSel = all.find((x) => x.id === state.activeMatchId);
    if (pSel) {
      renderDetallePartidoBetano(pSel, all);
      return;
    }
    state.activeMatchId = null;
  }

  // 1. Carrusel superior de tarjetas destacadas (En vivo primero, luego próximos abiertos — como 00:00!)
  const destacados = [
    ...all.filter((p) => p.estado === 'En vivo'),
    ...all.filter((p) => p.estado === 'Abierto'),
  ].slice(0, 3);

  const carouselHtml = destacados.length ? `
    <div class="bt-carousel">
      ${destacados.map((p) => {
        const h = p.local, a = p.visitante;
        const vivo = p.estado === 'En vivo';
        return `
          <div class="bt-feat-card">
            <div class="bt-feat-top">
              ${vivo ? `<span class="badge b-live num">● EN VIVO ${esc(p.minuto)}</span>` : `<span style="color:#ff9a62;text-transform:uppercase">${esc(p.fase)} · ${fmtFechaHora(p.fecha_hora)}</span>`}
              <button type="button" style="color:rgba(255,255,255,.85);font-size:11px;font-weight:700" data-open-match="${p.id}">+${contarMercadosPartido(p)} ›</button>
            </div>
            <div class="bt-feat-teams" data-open-match="${p.id}">
              <div class="bt-feat-row">
                <span style="display:flex;align-items:center;gap:7px;min-width:0">${escudoSVG(h)}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(h.nombre)}</span></span>
                ${vivo ? `<span class="num">${p.goles_local ?? 0}</span>` : ''}
              </div>
              <div class="bt-feat-row">
                <span style="display:flex;align-items:center;gap:7px;min-width:0">${escudoSVG(a)}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a.nombre)}</span></span>
                ${vivo ? `<span class="num">${p.goles_visitante ?? 0}</span>` : ''}
              </div>
            </div>
            ${p.estado === 'Abierto' ? `
              <div class="bt-feat-odds">
                ${botonCuota(p, '1x2', '1', '1', `Gana ${h.nombre}`)}
                ${botonCuota(p, '1x2', 'X', 'X', 'Empate')}
                ${botonCuota(p, '1x2', '2', '2', `Gana ${a.nombre}`)}
              </div>` : `<div style="font-size:11px;color:rgba(255,255,255,.7);text-align:center">Apuestas cerradas · Partido en juego</div>`}
          </div>`;
      }).join('')}
    </div>` : '';

  // 2. Filtros para "SÚMATE A LA ACCIÓN"
  const fasesUnicas = ['Todas', ...new Set(all.map((p) => p.fase))];
  const mktActual = state.couponMarket || '1x2';

  const filtrados = all.filter((p) => {
    if (state.matchFilter === 'En vivo' && p.estado !== 'En vivo') return false;
    if (state.matchFilter === 'Próximos' && p.estado !== 'Abierto') return false;
    if (state.matchFilter === 'Finalizados' && p.estado !== 'Finalizado') return false;
    if (state.phaseFilter !== 'Todas' && p.fase !== state.phaseFilter) return false;
    if (state.teamFilter && p.local.id !== state.teamFilter && p.visitante.id !== state.teamFilter) return false;
    return true;
  });

  const renderCeldas = (p) => {
    const h = p.local, a = p.visitante;
    if (p.estado !== 'Abierto') {
      return `<div class="closed-note" style="flex:1;padding:7px">Apuestas cerradas · ${esc(p.estado)}</div>`;
    }
    if (mktActual === 'total_goles') {
      return `
        <div class="bt-quick-odds" style="grid-template-columns:repeat(2,minmax(0,1fr))">
          ${botonCuota(p, 'total_goles', 'mas_2_5', 'Más de 2.5', 'Más de 2.5 goles')}
          ${botonCuota(p, 'total_goles', 'menos_2_5', 'Menos 2.5', 'Menos de 2.5 goles')}
        </div>`;
    }
    if (mktActual === 'ambos_anotan') {
      return `
        <div class="bt-quick-odds" style="grid-template-columns:repeat(2,minmax(0,1fr))">
          ${botonCuota(p, 'ambos_anotan', 'si', 'Sí', 'Ambos anotan: Sí')}
          ${botonCuota(p, 'ambos_anotan', 'no', 'No', 'Ambos anotan: No')}
        </div>`;
    }
    if (mktActual === 'doble_oportunidad') {
      return `
        <div class="bt-quick-odds">
          ${botonCuota(p, 'doble_oportunidad', '1X', '1X', `${h.nombre} o Empate (1X)`)}
          ${botonCuota(p, 'doble_oportunidad', '12', '12', `${h.nombre} o ${a.nombre} (12)`)}
          ${botonCuota(p, 'doble_oportunidad', 'X2', 'X2', `Empate o ${a.nombre} (X2)`)}
        </div>`;
    }
    if (mktActual === 'primer_gol') {
      return `
        <div class="bt-quick-odds">
          ${botonCuota(p, 'primer_gol', '1', '1', `Primero en marcar: ${h.nombre}`)}
          ${botonCuota(p, 'primer_gol', 'ninguno', '0-0', 'Primero en marcar: Sin goles (0-0)')}
          ${botonCuota(p, 'primer_gol', '2', '2', `Primero en marcar: ${a.nombre}`)}
        </div>`;
    }
    return `
      <div class="bt-quick-odds">
        ${botonCuota(p, '1x2', '1', '1', `Gana ${h.nombre}`)}
        ${botonCuota(p, '1x2', 'X', 'X', 'Empate')}
        ${botonCuota(p, '1x2', '2', '2', `Gana ${a.nombre}`)}
      </div>`;
  };

  const eqFiltro = state.teamFilter ? (state.data.tabla || []).find((x) => x.equipo_id === state.teamFilter) : null;

  $('#view').innerHTML = `
    ${state.route === 'envivo' ? '' : carouselHtml}

    <section class="bt-action-card">
      <div class="bt-action-head">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <h1 class="bt-action-title">${state.route === 'envivo' ? 'Apuestas en Vivo' : 'Súmate a la Acción'}</h1>
          ${eqFiltro ? `<span class="badge b-tu">${esc(eqFiltro.nombre)} <button type="button" id="btn-clr-team" style="color:#fff;margin-left:4px">×</button></span>` : ''}
        </div>
        <div class="bt-seg-pills">
          ${['Todos', 'En vivo', 'Próximos', 'Finalizados'].map((f) => `
            <button type="button" class="bt-seg-btn ${state.matchFilter === f ? 'active' : ''}" data-mf="${f}">${f}</button>`).join('')}
        </div>
      </div>

      <div class="bt-filter-strip">
        <div class="bt-strip-tabs">
          ${fasesUnicas.map((fs) => `
            <button type="button" class="bt-strip-tab ${state.phaseFilter === fs ? 'active' : ''}" data-pf="${esc(fs)}">${esc(fs)}</button>`).join('')}
        </div>
        <div style="padding-bottom:6px;flex-shrink:0">
          <select id="sel-coupon-mkt" class="select" style="min-height:28px;font-size:11.5px;width:auto">
            <option value="1x2" ${mktActual === '1x2' ? 'selected' : ''}>Resultado (1X2)</option>
            <option value="total_goles" ${mktActual === 'total_goles' ? 'selected' : ''}>Goles (+/- 2.5)</option>
            <option value="ambos_anotan" ${mktActual === 'ambos_anotan' ? 'selected' : ''}>Ambos anotan</option>
            <option value="doble_oportunidad" ${mktActual === 'doble_oportunidad' ? 'selected' : ''}>Doble oportunidad</option>
            <option value="primer_gol" ${mktActual === 'primer_gol' ? 'selected' : ''}>1er Gol</option>
          </select>
        </div>
      </div>

      <div>
        ${filtrados.map((p) => {
          const h = p.local, a = p.visitante;
          const mostrarScore = p.estado === 'En vivo' || p.estado === 'Finalizado';
          const [fStr, hStr] = (p.fecha_hora || '').split('T');
          const diaC = fStr ? `${fStr.slice(8, 10)}/${fStr.slice(5, 7)}` : '';
          const horC = (hStr || '').slice(0, 5);
          const totM = contarMercadosPartido(p);
          const tienePicks = state.slip.some((s) => s.partido_id === p.id);

          return `
            <div class="bt-match-row">
              <div class="bt-match-left" data-open-match="${p.id}" title="Abrir todos los mercados de este partido">
                <div class="bt-match-time num">
                  ${p.estado === 'En vivo'
                    ? `<span class="badge b-live" style="font-size:9px">EN VIVO</span><strong style="color:var(--red);margin-top:2px">${esc(p.minuto)}</strong>`
                    : (p.estado === 'Finalizado'
                      ? `<span class="t-green fw-700">FIN</span><span>${esc(diaC)}</span>`
                      : `<span>${esc(diaC)}</span><strong style="color:var(--text)">${esc(horC)}</strong>`)}
                </div>
                <div class="bt-teams-col">
                  <div class="bt-team-line">
                    <div class="bt-team-name">${escudoSVG(h)}<span>${esc(h.nombre)}</span></div>
                    ${mostrarScore ? `<span class="bt-team-score num">${p.goles_local ?? 0}</span>` : ''}
                  </div>
                  <div class="bt-team-line">
                    <div class="bt-team-name">${escudoSVG(a)}<span>${esc(a.nombre)}</span></div>
                    ${mostrarScore ? `<span class="bt-team-score num">${p.goles_visitante ?? 0}</span>` : ''}
                  </div>
                  <div class="bt-league-sub">${esc(state.data.torneo.nombre)} · ${esc(p.fase)} · ${esc(p.cancha)}</div>
                </div>
              </div>

              <div class="bt-match-right">
                ${renderCeldas(p)}
                <button type="button" class="bt-more-pill num ${tienePicks ? 'active' : ''}" data-open-match="${p.id}" title="Ver todos los mercados">
                  <span>+${totM}</span>${svgIcon('chevronRight', 'ic-sm')}
                </button>
              </div>
            </div>`;
        }).join('') || `<div class="empty-state">No hay partidos en esta selección.</div>`}
      </div>
    </section>`;

  if ($('#btn-clr-team')) $('#btn-clr-team').onclick = () => { state.teamFilter = null; renderView(); };
  $('#sel-coupon-mkt').onchange = (e) => { state.couponMarket = e.target.value; renderView(); };
  $$('[data-mf]').forEach((b) => { b.onclick = () => { state.matchFilter = b.dataset.mf; renderView(); }; });
  $$('[data-pf]').forEach((b) => { b.onclick = () => { state.phaseFilter = b.dataset.pf; renderView(); }; });
  $$('[data-open-match]').forEach((el) => {
    el.onclick = () => {
      state.activeMatchId = Number(el.dataset.openMatch);
      state.marketTab = 'Populares';
      window.scrollTo({ top: 0, behavior: 'smooth' });
      renderView();
    };
  });
  const pMap = new Map(all.map((p) => [p.id, p]));
  $$('[data-pick]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const p = pMap.get(Number(b.dataset.pick));
      if (p) toggleSeleccion(p, b.dataset.m, b.dataset.e, b.dataset.lbl, Number(b.dataset.c));
    };
  });
}

/* ================================================================ 2. TABLA, FIXTURE Y PLANTILLAS */
function labelTipoMovimiento(tipo) {
  const m = { fichaje: 'Fichaje', admin: 'Admin', liberacion: 'Liberación', reversion: 'Reversión' };
  return m[tipo] || tipo;
}

function abrirModalMovimientos(movimientos) {
  const lista = movimientos || [];
  openModal({
    title: `Movimientos recientes (${lista.length})`,
    body: lista.length ? `
      <div class="stack" style="gap:8px">
        ${lista.map((m) => `
          <div style="border:1px solid var(--border);border-radius:10px;padding:10px 12px;background:${m.revertido ? '#f9fafb' : '#fff'}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;flex-wrap:wrap">
              <strong>${esc(m.jugador_nombre)}</strong>
              <div style="display:flex;gap:5px;align-items:center">
                <span class="badge ${m.tipo === 'fichaje' ? 'b-fin' : (m.tipo === 'reversion' ? 'b-void' : 'b-open')}" style="text-decoration:none">${esc(labelTipoMovimiento(m.tipo))}</span>
                ${m.revertido ? '<span class="badge b-void">Revertido</span>' : ''}
              </div>
            </div>
            <div style="font-size:12.5px;color:var(--text)">
              <span class="t-muted">${esc(m.de_equipo_nombre)}</span> → <strong>${esc(m.a_equipo_nombre)}</strong>
            </div>
            ${m.nota ? `<div style="font-size:11.5px;color:var(--muted);margin-top:3px">${esc(m.nota)}</div>` : ''}
            <div style="font-size:11px;color:var(--muted);margin-top:3px" class="num">${fmtFechaHora(m.fecha)}</div>
          </div>`).join('')}
      </div>` : `<div class="empty-state">Aún no se registran movimientos de fichajes en el torneo.</div>`,
    footer: `<button type="button" class="btn btn-card" data-close>Cerrar</button>`,
  });
}

async function abrirModalConfirmarOferta(cand, mercadoInfo) {
  let md = mercadoInfo;
  if (!md || !md.mi_equipo) {
    try {
      md = await api('/mercado');
      state.mercadoData = md;
    } catch (ex) {
      toast(ex.message, 'err');
      return;
    }
  }
  if (!md.mi_equipo) {
    toast('Tu cuenta no está asignada como capitán de ningún equipo.', 'err');
    return;
  }
  const proy = (md.mi_cantidad || 0) + 1;
  const maxP = md.mercado?.plantilla_max || 12;
  const eqActualTxt = cand.equipo_nombre || (cand.equipo ? cand.equipo.nombre : 'Agente libre');

  const m = openModal({
    title: `Ofrecer fichaje a ${esc(cand.nombre)}`,
    body: `
      <form id="f-send-offer" class="stack">
        <div style="border:1px solid var(--border);border-radius:10px;padding:10px 12px;background:#fafbfc;font-size:13px">
          <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:5px">
            <span class="t-muted">Jugador</span>
            <strong>${esc(cand.nombre)}</strong>
          </div>
          <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:5px">
            <span class="t-muted">Equipo actual</span>
            <strong>${esc(eqActualTxt)}</strong>
          </div>
          <div style="display:flex;justify-content:space-between;gap:8px">
            <span class="t-muted">Tu plantilla (${esc(md.mi_equipo.nombre)})</span>
            <strong class="num t-orange">${md.mi_cantidad}/${maxP} → ${proy}/${maxP}</strong>
          </div>
        </div>
        <div class="field">
          <label class="label" for="of-msg">Mensaje opcional para el jugador (máx. 140 caracteres)</label>
          <textarea id="of-msg" name="mensaje" maxlength="140" rows="3" class="input" style="min-height:76px;padding:9px 11px;resize:vertical" placeholder="Ej. Te queremos de titular en la fecha 2"></textarea>
          <div id="of-msg-cnt" class="num" style="font-size:11px;color:var(--muted);text-align:right">0 / 140</div>
        </div>
        <div style="font-size:12px;color:var(--muted)">
          La oferta permanecerá pendiente durante ${md.mercado?.expira_horas || 48} horas o hasta que el jugador responda.
        </div>
      </form>`,
    footer: `<button type="button" class="btn btn-card" data-close>Cancelar</button><button type="button" id="btn-confirm-send-offer" class="btn btn-orange">Enviar oferta</button>`,
  });

  const ta = $('#of-msg', m.el);
  const cnt = $('#of-msg-cnt', m.el);
  ta.oninput = () => { cnt.textContent = `${ta.value.length} / 140`; };

  $('#btn-confirm-send-offer', m.el).onclick = async () => {
    const btn = $('#btn-confirm-send-offer', m.el);
    btn.disabled = true;
    try {
      await api('/mercado/ofertas', {
        method: 'POST',
        body: { jugador_id: cand.id, mensaje: ta.value },
      });
      m.close();
      toast(`Oferta enviada a ${cand.nombre}`);
      state.mercadoData = null;
      state.plantillasData = null;
      await cargarTodo();
    } catch (ex) {
      toast(ex.message, 'err');
      btn.disabled = false;
    }
  };
}

async function abrirModalPerfilJugador(jugadorId) {
  let pf = null;
  try {
    pf = await api(`/jugadores/${jugadorId}/perfil`);
  } catch (ex) {
    toast(ex.message, 'err');
    return;
  }
  const eq = pf.equipo;
  const mostrarBtnOferta = pf.viewer_es_capitan && (!eq || eq.id !== pf.viewer_equipo_id);
  const m = openModal({
    title: esc(pf.nombre),
    body: `
      <div class="stack">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:#fafbfc">
          <div style="display:flex;align-items:center;gap:10px">
            ${eq ? escudoSVG(eq, true) : '<span class="pill-free" style="font-size:12px;padding:4px 10px">Agente libre</span>'}
            <div>
              <div class="fw-700" style="font-size:14px">${eq ? esc(eq.nombre) : 'Sin equipo actual'}</div>
              <div style="font-size:12px;color:var(--muted);display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:2px">
                <span>${esc(pf.posicion)}</span>
                ${pf.es_capitan ? '<span class="pill-cap">C · Capitán</span>' : ''}
              </div>
            </div>
          </div>
          <div style="text-align:right">
            <div class="num fw-700 t-orange" style="font-size:20px">${pf.goles}</div>
            <div style="font-size:11px;color:var(--muted)">Goles torneo</div>
          </div>
        </div>

        ${mostrarBtnOferta ? `
          <div style="display:flex;flex-direction:column;align-items:stretch;gap:4px">
            <button type="button" id="btn-pf-ofrecer" class="btn btn-orange btn-full btn-offer-dis" ${pf.puede_ofrecer ? '' : 'disabled'}>
              ${svgIcon('swap', 'ic-sm')}<span>Ofrecer fichaje</span>
            </button>
            ${!pf.puede_ofrecer && pf.razon_bloqueo ? `<div class="offer-reason" style="text-align:center">${esc(pf.razon_bloqueo)}</div>` : ''}
          </div>` : ''}

        <div>
          <div class="label" style="margin-bottom:6px">Historial de movimientos (${(pf.historial || []).length})</div>
          ${(pf.historial || []).length ? `
            <div class="stack" style="gap:6px">
              ${pf.historial.map((mv) => `
                <div style="border:1px solid var(--border);border-radius:8px;padding:8px 10px;font-size:12px">
                  <div style="display:flex;justify-content:space-between;gap:6px;align-items:center">
                    <span><span class="t-muted">${esc(mv.de_equipo_nombre)}</span> → <strong>${esc(mv.a_equipo_nombre)}</strong></span>
                    <span class="badge ${mv.tipo === 'fichaje' ? 'b-fin' : 'b-open'}" style="text-decoration:none">${esc(labelTipoMovimiento(mv.tipo))}</span>
                  </div>
                  ${mv.nota ? `<div style="font-size:11px;color:var(--muted);margin-top:2px">${esc(mv.nota)}</div>` : ''}
                  <div style="font-size:10.5px;color:var(--muted);margin-top:2px" class="num">${fmtFechaHora(mv.fecha)}</div>
                </div>`).join('')}
            </div>` : `<div style="font-size:12.5px;color:var(--muted);padding:10px;border:1px dashed var(--border);border-radius:8px;text-align:center">Sin movimientos registrados aún.</div>`}
        </div>
      </div>`,
    footer: `<button type="button" class="btn btn-card" data-close>Cerrar</button>`,
  });

  if ($('#btn-pf-ofrecer', m.el) && pf.puede_ofrecer) {
    $('#btn-pf-ofrecer', m.el).onclick = () => {
      m.close();
      abrirModalConfirmarOferta({
        id: pf.id,
        nombre: pf.nombre,
        posicion: pf.posicion,
        equipo_nombre: eq ? eq.nombre : 'Agente libre',
      }, state.mercadoData);
    };
  }
}

async function renderTabla() {
  const subs = [
    { id: 'Tabla', lbl: 'Tabla' },
    { id: 'Goleadores', lbl: 'Goleadores' },
    { id: 'Fixture', lbl: 'Fixture' },
    { id: 'Eliminatoria', lbl: 'Ronda eliminatoria' },
    { id: 'Plantillas', lbl: 'Plantillas' },
  ];
  if (!subs.some((s) => s.id === state.tablaSub)) state.tablaSub = 'Tabla';
  const cupos = Number(state.data.torneo.cupos_clasificacion || 4);
  let body = '';

  if (state.tablaSub === 'Eliminatoria') {
    const ko = state.data.eliminatoria || {};
    const llaves = ko.llaves || {};
    const proy = ko.proyeccion_top4 || [];
    const clasif = ko.clasificacion_final || [];
    const progTxt = `${ko.grupos_finalizados || 0} / ${ko.grupos_total || 15} partidos de grupos finalizados`;

    const renderLlaveCard = (cod, esFinal = false) => {
      const ll = llaves[cod] || { numero: 0, titulo: cod, hora: '', placeholder_local: 'Por definir', placeholder_visitante: 'Por definir', partido: null };
      const p = ll.partido;
      const gId = ll.ganador_id;
      const penId = p?.ganador_penales_id;
      const mostrarScore = p && (p.estado === 'En vivo' || p.estado === 'Finalizado');

      let locEq = p ? p.local : null;
      let visEq = p ? p.visitante : null;
      let locPh = ll.placeholder_local;
      let visPh = ll.placeholder_visitante;
      if (!p && proy.length >= 4 && !ko.grupos_completos) {
        if (cod === 'SF1') { locPh = `1.º Grupo A (${proy[0].abreviatura} hoy)`; visPh = `4.º Grupo A (${proy[3].abreviatura} hoy)`; }
        if (cod === 'SF2') { locPh = `2.º Grupo A (${proy[1].abreviatura} hoy)`; visPh = `3.º Grupo A (${proy[2].abreviatura} hoy)`; }
      }

      const filaEq = (eq, ph, score, esGan, porPen) => `
        <div class="ko-team ${esGan ? 'is-win' : ''} ${!eq ? 'is-tbd' : ''}">
          <div class="ko-team-l">
            ${eq ? escudoSVG(eq) : '<span class="player-dorsal">?</span>'}
            <span class="ko-team-name">${esc(eq ? eq.nombre : ph)}</span>
            ${porPen ? '<span class="badge b-gold">Pen.</span>' : ''}
          </div>
          <span class="ko-score num">${mostrarScore && score !== null && score !== undefined ? score : '-'}</span>
        </div>`;

      return `
        <article class="ko-card ${esFinal ? 'is-final' : ''}">
          <div class="ko-head">
            <span class="num">#${ll.numero}</span>
            <span class="ko-time-pill num">${esc(ll.hora)}</span>
          </div>
          <div class="ko-teams">
            ${filaEq(locEq, locPh, p?.goles_local, gId && locEq && gId === locEq.id, penId && locEq && penId === locEq.id)}
            ${filaEq(visEq, visPh, p?.goles_visitante, gId && visEq && gId === visEq.id, penId && visEq && penId === visEq.id)}
          </div>
          <div class="ko-foot">
            <span>${p ? badgeEstadoPartido(p) : '<span class="badge b-open">En espera</span>'}</span>
            ${p && p.estado === 'Abierto'
              ? `<button type="button" class="btn btn-orange btn-sm" style="min-height:26px;padding:0 9px;font-size:11.5px" data-ko-bet="${p.id}">Apostar ›</button>`
              : `<span class="num" style="font-size:10.5px">${p ? fmtFechaHora(p.fecha_hora) : 'Tras fase anterior'}</span>`}
          </div>
        </article>`;
    };

    const podLbl = ['1.º Campeón', '2.º Subcampeón', '3.º Tercer puesto', '4.º Cuarto puesto'];
    body = `
      <div class="market-banner ${ko.grupos_completos ? '' : 'closed'}">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span class="badge ${ko.grupos_completos ? 'b-fin' : 'b-open'}" style="text-decoration:none">
              ${ko.grupos_completos ? 'Fase eliminatoria activa' : 'Esperando cierre de Fecha 5'}
            </span>
            <span class="num" style="font-size:12px;color:var(--muted)">${esc(progTxt)}</span>
          </div>
          <div style="font-size:12px;color:var(--muted);margin-top:4px">
            Los partidos 16 y 17 se generan solos al liquidar la Fecha 5, y los partidos 18 y 19 al liquidar ambas semifinales.
          </div>
        </div>
      </div>

      <div class="ko-sym-wrap">
        <div class="ko-sym-col ko-sym-left">
          <div class="ko-pill-hdr">SEMIFINAL</div>
          <div class="ko-arm-wrap ko-arm-left">
            ${renderLlaveCard('SF1', false)}
          </div>
        </div>

        <div class="ko-sym-col ko-sym-mid">
          <div class="ko-sym-block">
            <div class="ko-pill-hdr is-main">FINAL</div>
            ${renderLlaveCard('FIN', true)}
          </div>
          <div class="ko-sym-block">
            <div class="ko-pill-hdr is-main">JUEGO POR EL LUGAR 3</div>
            ${renderLlaveCard('3P', false)}
          </div>
        </div>

        <div class="ko-sym-col ko-sym-right">
          <div class="ko-pill-hdr">SEMIFINAL</div>
          <div class="ko-arm-wrap ko-arm-right">
            ${renderLlaveCard('SF2', false)}
          </div>
        </div>
      </div>

      <section class="card stack" style="gap:10px">
        <div style="font-weight:800;font-size:14px">Clasificación Fase Final</div>
        <div class="ko-podium-grid">
          ${[0, 1, 2, 3].map((idx) => {
            const item = clasif[idx] || { puesto: idx + 1, equipo: null };
            const eq = item.equipo;
            return `
              <div class="ko-podium-slot ${idx === 0 ? 'p1' : ''}">
                <span class="num" style="font-size:11px;font-weight:800;color:${idx === 0 ? 'var(--gold)' : 'var(--muted)'}">${podLbl[idx]}</span>
                <div style="display:flex;align-items:center;gap:7px;min-width:0">
                  ${eq ? escudoSVG(eq) : '<span class="player-dorsal">–</span>'}
                  <strong style="font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${eq ? esc(eq.nombre) : 'Por definir'}</strong>
                </div>
              </div>`;
          }).join('')}
        </div>
      </section>`;
  } else if (state.tablaSub === 'Plantillas') {
    try {
      state.plantillasData = await api('/plantillas');
    } catch (ex) {
      $('#view').innerHTML = `<div class="alert err">No se pudieron cargar las plantillas: ${esc(ex.message)}</div>`;
      return;
    }
    const pl = state.plantillasData;
    const mkt = pl.mercado || {};
    const pj = state.data.perfil_jugador || {};
    const puedeVerMercado = pj.es_capitan || state.data.usuario?.rol === 'admin';
    const eqs = pl.equipos || [];
    const libres = pl.agentes_libres || [];
    const movs = pl.movimientos || [];

    body = `
      <div class="market-banner ${mkt.abierto ? '' : 'closed'}">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span class="badge ${mkt.abierto ? 'b-fin' : 'b-void'}" style="text-decoration:none">
              Mercado ${mkt.abierto ? 'Abierto' : 'Cerrado'}
            </span>
            <span class="num" style="font-size:12px;color:var(--muted)">
              Plantilla: ${mkt.plantilla_min}–${mkt.plantilla_max} jugadores
            </span>
          </div>
          <div style="font-size:12px;color:var(--muted);margin-top:4px" class="num">
            ${mkt.abierto && mkt.cierra_en ? `Cierra: ${fmtFechaHora(mkt.cierra_en)}` : (mkt.abierto ? 'Sin fecha límite configurada' : 'El mercado de fichajes se encuentra cerrado actualmente.')}
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button type="button" id="btn-ver-movimientos" class="btn btn-card btn-sm">
            ${svgIcon('swap', 'ic-sm')}<span>Movimientos (${movs.length})</span>
          </button>
          ${puedeVerMercado ? `
            <button type="button" id="btn-ir-mercado" class="btn btn-orange btn-sm">
              <span>Mercado de fichajes</span>${svgIcon('chevronRight', 'ic-sm')}
            </button>` : ''}
        </div>
      </div>

      ${eqs.map((eq) => {
        const abierto = state.plantillasOpen.has(eq.id);
        return `
          <section class="roster-card">
            <button type="button" class="roster-hdr" data-toggle-roster="${eq.id}" aria-expanded="${abierto ? 'true' : 'false'}">
              <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1">
                ${escudoSVG(eq)}
                <div style="min-width:0">
                  <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
                    <strong style="font-size:14px">${esc(eq.nombre)}</strong>
                    <span class="num" style="font-size:12px;font-weight:700;color:var(--muted)">${eq.cantidad}/${mkt.plantilla_max}</span>
                    ${eq.incompleta ? '<span class="pill-warn">Plantilla incompleta</span>' : ''}
                  </div>
                  <div style="font-size:11.5px;color:var(--muted);margin-top:2px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                    ${eq.capitan ? `<span class="pill-cap">C</span><span>${esc(eq.capitan.nombre)}</span>` : '<span>Sin capitán asignado</span>'}
                  </div>
                </div>
              </div>
              <span style="color:var(--muted)">${svgIcon(abierto ? 'chevronUp' : 'chevronDown', 'ic-sm')}</span>
            </button>
            ${abierto ? `
              <div class="roster-body">
                ${(eq.jugadores || []).map((j) => `
                  <button type="button" class="player-row" data-open-player="${j.id}">
                    <div class="player-row-left">
                      <div style="min-width:0">
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                          <span class="fw-700" style="font-size:13px">${esc(j.nombre)}</span>
                          ${j.es_capitan ? '<span class="pill-cap">C</span>' : ''}
                        </div>
                        <div style="font-size:11.5px;color:var(--muted)">${esc(j.posicion)}</div>
                      </div>
                    </div>
                    <div style="display:flex;align-items:center;gap:8px;flex-shrink:0">
                      <span class="num" style="font-size:12px;font-weight:700;color:${j.goles > 0 ? 'var(--orange)' : 'var(--muted)'}">${j.goles} ${j.goles === 1 ? 'gol' : 'goles'}</span>
                      <span style="color:var(--muted)">${svgIcon('chevronRight', 'ic-sm')}</span>
                    </div>
                  </button>`).join('') || '<div class="empty-state" style="padding:12px">Este equipo aún no tiene jugadores.</div>'}
              </div>` : ''}
          </section>`;
      }).join('') || '<div class="card empty-state">Aún no hay equipos registrados.</div>'}

      <section class="roster-card">
        <div class="roster-hdr" style="cursor:default">
          <div style="display:flex;align-items:center;gap:8px">
            <span class="pill-free">Libre</span>
            <strong style="font-size:14px">Agentes libres</strong>
            <span class="num" style="font-size:12px;color:var(--muted)">(${libres.length})</span>
          </div>
          <span style="font-size:11.5px;color:var(--muted)">Jugadores sin equipo actual</span>
        </div>
        <div class="roster-body">
          ${libres.map((j) => `
            <button type="button" class="player-row" data-open-player="${j.id}">
              <div class="player-row-left">
                <div style="min-width:0">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                    <span class="fw-700" style="font-size:13px">${esc(j.nombre)}</span>
                    <span class="pill-free">Libre</span>
                  </div>
                  <div style="font-size:11.5px;color:var(--muted)">${esc(j.posicion)}</div>
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:8px;flex-shrink:0">
                <span class="num" style="font-size:12px;font-weight:700;color:${j.goles > 0 ? 'var(--orange)' : 'var(--muted)'}">${j.goles} ${j.goles === 1 ? 'gol' : 'goles'}</span>
                <span style="color:var(--muted)">${svgIcon('chevronRight', 'ic-sm')}</span>
              </div>
            </button>`).join('') || '<div class="empty-state" style="padding:12px">No hay agentes libres registrados por ahora.</div>'}
        </div>
      </section>`;
  } else if (state.tablaSub === 'Tabla') {
    const rows = state.data.tabla || [];
    body = `
      <div class="card">
        <div class="table-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th class="num">#</th><th>Equipo</th>
                <th class="num">PJ</th><th class="num">G</th><th class="num">E</th><th class="num">P</th>
                <th class="num">GF</th><th class="num">GC</th><th class="num">DG</th><th class="num">Pts</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map((r) => `
                <tr class="${r.pos <= cupos ? 'zone-q' : ''}">
                  <td class="num fw-700">${r.pos}</td>
                  <td>
                    <div style="display:flex;align-items:center;gap:8px">
                      ${escudoSVG(r)}
                      <div>
                        <div class="fw-700">${esc(r.nombre)}</div>
                        <div class="racha">${(r.racha || []).map((l) => `<span class="r-dot r-${l}">${l}</span>`).join('')}</div>
                      </div>
                    </div>
                  </td>
                  <td class="num">${r.pj}</td><td class="num">${r.g}</td><td class="num">${r.e}</td><td class="num">${r.p}</td>
                  <td class="num">${r.gf}</td><td class="num">${r.gc}</td>
                  <td class="num">${r.dg > 0 ? '+' + r.dg : r.dg}</td>
                  <td class="num fw-700">${r.pts}</td>
                </tr>`).join('') || '<tr><td colspan="10" class="empty-state">Aún no hay equipos registrados.</td></tr>'}
            </tbody>
          </table>
        </div>
        <div style="margin-top:10px;font-size:11.5px;color:var(--muted);display:flex;align-items:center;gap:8px">
          <span style="width:12px;height:12px;border-radius:3px;background:var(--green-zone);border:1px solid var(--green);display:inline-block"></span>
          <span>Zona de clasificación (Top ${cupos}) · Desempate: Pts → DG → GF → Enfrentamiento directo</span>
        </div>
      </div>`;
  } else if (state.tablaSub === 'Goleadores') {
    const gols = state.data.goleadores || [];
    body = `
      <div class="card">
        ${gols.length ? `
          <div class="table-wrap">
            <table class="tbl">
              <thead><tr><th class="num">#</th><th>Jugador</th><th>Equipo</th><th class="num">Goles</th></tr></thead>
              <tbody>
                ${gols.map((g) => `
                  <tr>
                    <td class="num fw-700 t-orange">${g.pos}</td>
                    <td><strong>${esc(g.nombre)}</strong><div style="font-size:11px;color:var(--muted)">${esc(g.posicion)}</div></td>
                    <td><div style="display:flex;align-items:center;gap:7px">${escudoSVG(g)}<span>${esc(g.equipo)}</span></div></td>
                    <td class="num fw-700 t-orange" style="font-size:15px">${g.goles}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>` : `<div class="empty-state">Aún no se registran goles en partidos finalizados.</div>`}
      </div>`;
  } else {
    const grupos = new Map();
    (state.data.partidos || []).forEach((p) => {
      if (!grupos.has(p.fase)) grupos.set(p.fase, []);
      grupos.get(p.fase).push(p);
    });
    body = [...grupos.entries()].map(([fase, lista]) => `
      <div class="card">
        <div style="font-weight:800;font-size:13.5px;margin-bottom:8px;color:var(--orange)">${esc(fase)}</div>
        <div class="stack">
          ${lista.map((p) => {
            const gParts = (p.goleadores || []).map((g) => `${esc(g.nombre)}${g.cantidad > 1 ? ` (×${g.cantidad})` : ''}`);
            if (p.autogoles_local > 0) gParts.push(`Autogol a favor de ${esc(p.local.abreviatura)}${p.autogoles_local > 1 ? ` (×${p.autogoles_local})` : ''}`);
            if (p.autogoles_visitante > 0) gParts.push(`Autogol a favor de ${esc(p.visitante.abreviatura)}${p.autogoles_visitante > 1 ? ` (×${p.autogoles_visitante})` : ''}`);
            const gTxt = gParts.join(', ');
            const totalG = (p.goles_local || 0) + (p.goles_visitante || 0);
            const metaLine = [];
            if (p.goles_1t_local !== null) metaLine.push(`1T ${p.goles_1t_local}-${p.goles_1t_visitante}`);
            if (gTxt) metaLine.push(`Goles: ${gTxt}`);
            else if (p.estado === 'Finalizado' && p.goleadores_no_registrados && totalG > 0) metaLine.push('Goleadores: No registrados');
            return `
              <div style="border-top:1px solid var(--border);padding-top:8px">
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--muted);margin-bottom:4px">
                  <span class="num">${fmtFechaHora(p.fecha_hora)} · ${esc(p.cancha)}</span>
                  ${badgeEstadoPartido(p)}
                </div>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                  <div style="display:flex;align-items:center;gap:6px;flex:1;min-width:0">${escudoSVG(p.local)}<span class="fw-700" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.local.nombre)}</span></div>
                  <div class="num fw-700" style="font-size:15px;padding:0 6px">${p.goles_local !== null ? `${p.goles_local} - ${p.goles_visitante}` : 'vs'}</div>
                  <div style="display:flex;align-items:center;gap:6px;flex:1;justify-content:flex-end;min-width:0"><span class="fw-700" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.visitante.nombre)}</span>${escudoSVG(p.visitante)}</div>
                </div>
                ${metaLine.length ? `<div style="font-size:11px;color:var(--muted);margin-top:4px" class="num">${metaLine.join(' · ')}</div>` : ''}
              </div>`;
          }).join('')}
        </div>
      </div>`).join('') || `<div class="card empty-state">Aún no hay partidos programados.</div>`;
  }

  $('#view').innerHTML = `
    <div class="screen-head"><h1 class="screen-title">Tabla y Fixture</h1></div>
    <div class="chips">
      ${subs.map((s) => `<button type="button" class="chip ${state.tablaSub === s.id ? 'active' : ''}" data-tsub="${s.id}">${esc(s.lbl)}</button>`).join('')}
    </div>
    <div class="stack">${body}</div>`;

  $$('[data-tsub]').forEach((b) => { b.onclick = () => { state.tablaSub = b.dataset.tsub; renderView(); }; });

  if (state.tablaSub === 'Eliminatoria') {
    $$('[data-ko-bet]').forEach((b) => {
      b.onclick = () => {
        state.activeMatchId = Number(b.dataset.koBet);
        state.marketTab = 'Populares';
        state.route = 'partidos';
        location.hash = '#/partidos';
        window.scrollTo({ top: 0, behavior: 'smooth' });
        renderView();
      };
    });
  }

  if (state.tablaSub === 'Plantillas') {
    if ($('#btn-ver-movimientos')) {
      $('#btn-ver-movimientos').onclick = () => abrirModalMovimientos(state.plantillasData?.movimientos || []);
    }
    if ($('#btn-ir-mercado')) {
      $('#btn-ir-mercado').onclick = () => {
        state.route = 'mercado';
        location.hash = '#/mercado';
        renderView();
      };
    }
    $$('[data-toggle-roster]').forEach((b) => {
      b.onclick = () => {
        const id = Number(b.dataset.toggleRoster);
        if (state.plantillasOpen.has(id)) state.plantillasOpen.delete(id);
        else state.plantillasOpen.add(id);
        renderTabla();
      };
    });
    $$('[data-open-player]').forEach((b) => {
      b.onclick = () => abrirModalPerfilJugador(Number(b.dataset.openPlayer));
    });
  }
}

/* ================================================================ 2B. MERCADO DE FICHAJES (CAPITANES Y ADMIN) */
async function renderMercado() {
  const u = state.data?.usuario;
  if (!u) {
    $('#view').innerHTML = `
      <div class="screen-head"><h1 class="screen-title">Mercado de fichajes</h1></div>
      <div class="card empty-state">
        <p style="margin:0 0 12px">Inicia sesión con tu cuenta de capitán para buscar jugadores y enviar ofertas.</p>
        <button type="button" id="btn-mkt-login" class="btn btn-green">Ingresar</button>
      </div>`;
    $('#btn-mkt-login').onclick = () => abrirModalAuth('login');
    return;
  }

  try {
    state.mercadoData = await api('/mercado');
  } catch (ex) {
    $('#view').innerHTML = `
      <div class="screen-head"><h1 class="screen-title">Mercado de fichajes</h1></div>
      <div class="alert err">${esc(ex.message)}</div>`;
    return;
  }

  const md = state.mercadoData;
  const mkt = md.mercado || {};
  const tab = state.mercadoTab || 'Buscar';
  const filtro = state.mercadoFilter || 'Todos';
  const q = (state.mercadoQuery || '').trim().toLowerCase();

  let tabBody = '';
  if (tab === 'Buscar') {
    const cands = (md.candidatos || []).filter((c) => {
      if (filtro === 'Libres' && c.equipo_id !== null) return false;
      if (filtro === 'Otros' && c.equipo_id === null) return false;
      if (q && !c.nombre.toLowerCase().includes(q) && !c.equipo_nombre.toLowerCase().includes(q)) return false;
      return true;
    });

    tabBody = `
      <div class="card stack" style="gap:10px">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between">
          <div class="chips" style="margin:0">
            ${[['Todos', 'Todos'], ['Libres', 'Agentes libres'], ['Otros', 'De otros equipos']].map(([id, lbl]) => `
              <button type="button" class="chip ${filtro === id ? 'active' : ''}" data-mkf="${id}">${lbl}</button>`).join('')}
          </div>
          <input id="inp-mercado-q" type="search" class="input" style="max-width:260px;min-height:38px"
                 value="${esc(state.mercadoQuery || '')}" placeholder="Buscar jugador por nombre..." />
        </div>
      </div>

      <div class="stack" style="gap:8px">
        ${cands.map((c) => `
          <div class="offer-card" style="flex-direction:row;align-items:center;justify-content:space-between;gap:12px">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;cursor:pointer" data-mk-profile="${c.id}">
              ${c.equipo_id !== null
                ? escudoSVG({ abreviatura: c.equipo_abrev, color: c.equipo_color })
                : '<span class="pill-free">Libre</span>'}
              <div style="min-width:0">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  <strong style="font-size:13.5px">${esc(c.nombre)}</strong>
                  ${c.es_capitan ? '<span class="pill-cap">C</span>' : ''}
                </div>
                <div style="font-size:12px;color:var(--muted)">
                  ${esc(c.posicion)} · ${esc(c.equipo_nombre)} · <span class="num">${c.goles} ${c.goles === 1 ? 'gol' : 'goles'}</span>
                </div>
              </div>
            </div>
            <div class="offer-action-wrap">
              <button type="button" class="btn btn-orange btn-sm btn-offer-dis" data-mk-offer="${c.id}" ${c.puede_ofrecer ? '' : 'disabled'}>
                Ofrecer
              </button>
              ${!c.puede_ofrecer && c.razon_bloqueo ? `<div class="offer-reason">${esc(c.razon_bloqueo)}</div>` : ''}
            </div>
          </div>`).join('') || '<div class="card empty-state">No se encontraron jugadores con ese filtro.</div>'}
      </div>`;
  } else if (tab === 'Enviadas') {
    const env = md.enviadas || [];
    tabBody = env.length ? `
      <div class="stack" style="gap:8px">
        ${env.map((o) => `
          <div class="offer-card">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap">
              <div>
                <div class="fw-700" style="font-size:14px">${esc(o.jugador_nombre)}</div>
                <div style="font-size:12px;color:var(--muted)">Origen: ${esc(o.equipo_origen_nombre)} · Enviada ${fmtFechaHora(o.creada_en)}</div>
              </div>
              <div style="display:flex;align-items:center;gap:8px">
                <span class="offer-st ${esc(o.estado)}">${esc(o.estado)}</span>
                ${o.tiempo_restante ? `<span class="num" style="font-size:12px;color:var(--orange);font-weight:700">Vence en ${esc(o.tiempo_restante)}</span>` : ''}
              </div>
            </div>
            ${o.mensaje ? `<div style="font-size:12.5px;background:#fafbfc;border:1px solid var(--border);border-radius:8px;padding:8px 10px">«${esc(o.mensaje)}»</div>` : ''}
            <div style="display:flex;justify-content:flex-end">
              <button type="button" class="btn btn-card btn-sm" data-cancel-offer="${o.id}">Cancelar oferta</button>
            </div>
          </div>`).join('')}
      </div>` : `<div class="card empty-state">No tienes ofertas pendientes enviadas en este momento.</div>`;
  } else {
    const hist = md.historial || [];
    tabBody = hist.length ? `
      <div class="stack" style="gap:8px">
        ${hist.map((o) => `
          <div class="offer-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <div>
                <div class="fw-700" style="font-size:13.5px">${esc(o.jugador_nombre)} <span class="t-muted" style="font-weight:500;font-size:12px">(${esc(o.equipo_origen_nombre)})</span></div>
                <div style="font-size:11.5px;color:var(--muted)" class="num">${fmtFechaHora(o.respondida_en || o.creada_en)}</div>
              </div>
              <span class="offer-st ${esc(o.estado)}">${esc(o.estado)}</span>
            </div>
            ${o.motivo_rechazo ? `<div style="font-size:12px;color:#b91c1c;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:7px 10px">Motivo: «${esc(o.motivo_rechazo)}»</div>` : ''}
          </div>`).join('')}
      </div>` : `<div class="card empty-state">Aún no hay ofertas resueltas en tu historial.</div>`;
  }

  $('#view').innerHTML = `
    <div class="screen-head">
      <div>
        <h1 class="screen-title">Mercado de fichajes</h1>
        <p class="screen-sub">Gestiona incorporaciones para tu equipo con validación automática de reglas</p>
      </div>
      <button type="button" id="btn-mkt-back-plan" class="btn btn-card btn-sm">${svgIcon('chevronLeft', 'ic-sm')}<span>Plantillas</span></button>
    </div>

    <div class="market-banner ${mkt.abierto ? '' : 'closed'}" style="margin-bottom:12px">
      <div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="badge ${mkt.abierto ? 'b-fin' : 'b-void'}" style="text-decoration:none">Mercado ${mkt.abierto ? 'Abierto' : 'Cerrado'}</span>
          ${mkt.abierto && mkt.cierra_en ? `<span class="num" style="font-size:12px;color:var(--muted)">Cierra: ${fmtFechaHora(mkt.cierra_en)}</span>` : ''}
        </div>
        ${md.mi_equipo ? `
          <div style="display:flex;align-items:center;gap:8px;margin-top:6px">
            ${escudoSVG(md.mi_equipo)}
            <strong style="font-size:13.5px">${esc(md.mi_equipo.nombre)}</strong>
            <span class="num" style="font-size:12.5px;color:var(--muted)">${md.mi_cantidad}/${mkt.plantilla_max} jugadores</span>
            ${md.mi_cantidad < mkt.plantilla_min ? '<span class="pill-warn">Plantilla incompleta</span>' : ''}
          </div>` : `<div style="font-size:12px;color:var(--muted);margin-top:5px">Vista de administrador · Para movimientos directos usa Admin → Fichajes.</div>`}
      </div>
    </div>

    <div class="chips">
      <button type="button" class="chip ${tab === 'Buscar' ? 'active' : ''}" data-mktab="Buscar">Buscar</button>
      <button type="button" class="chip ${tab === 'Enviadas' ? 'active' : ''}" data-mktab="Enviadas">Enviadas (${(md.enviadas || []).length})</button>
      <button type="button" class="chip ${tab === 'Historial' ? 'active' : ''}" data-mktab="Historial">Historial (${(md.historial || []).length})</button>
    </div>

    <div class="stack">${tabBody}</div>`;

  $('#btn-mkt-back-plan').onclick = () => {
    state.tablaSub = 'Plantillas';
    state.route = 'tabla';
    location.hash = '#/tabla';
    renderView();
  };
  $$('[data-mktab]').forEach((b) => { b.onclick = () => { state.mercadoTab = b.dataset.mktab; renderMercado(); }; });
  $$('[data-mkf]').forEach((b) => { b.onclick = () => { state.mercadoFilter = b.dataset.mkf; renderMercado(); }; });
  const inpQ = $('#inp-mercado-q');
  if (inpQ) {
    inpQ.oninput = (e) => {
      state.mercadoQuery = e.target.value;
      const pos = e.target.selectionStart;
      renderMercado().then(() => {
        const el2 = $('#inp-mercado-q');
        if (el2) { el2.focus(); el2.setSelectionRange(pos, pos); }
      });
    };
  }
  $$('[data-mk-profile]').forEach((el) => {
    el.onclick = () => abrirModalPerfilJugador(Number(el.dataset.mkProfile));
  });
  const candMap = new Map((md.candidatos || []).map((c) => [c.id, c]));
  $$('[data-mk-offer]').forEach((b) => {
    b.onclick = () => {
      const c = candMap.get(Number(b.dataset.mkOffer));
      if (c && c.puede_ofrecer) abrirModalConfirmarOferta(c, md);
    };
  });
  $$('[data-cancel-offer]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('¿Cancelar esta oferta pendiente?')) return;
      try {
        await api(`/mercado/ofertas/${b.dataset.cancelOffer}/cancelar`, { method: 'POST' });
        toast('Oferta cancelada');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  });
}

/* ================================================================ 2C. OFERTAS RECIBIDAS Y NOTIFICACIONES (JUGADORES) */
async function renderOfertas() {
  const u = state.data?.usuario;
  if (!u) {
    $('#view').innerHTML = `
      <div class="screen-head"><h1 class="screen-title">Ofertas y Notificaciones</h1></div>
      <div class="card empty-state">
        <p style="margin:0 0 12px">Inicia sesión para revisar ofertas de fichaje recibidas y tus notificaciones del torneo.</p>
        <button type="button" id="btn-of-login" class="btn btn-green">Ingresar</button>
      </div>`;
    $('#btn-of-login').onclick = () => abrirModalAuth('login');
    return;
  }

  try {
    state.ofertasData = await api('/mis-ofertas');
  } catch (ex) {
    $('#view').innerHTML = `<div class="alert err">${esc(ex.message)}</div>`;
    return;
  }

  const od = state.ofertasData;
  const jug = od.jugador || {};
  const pends = od.pendientes || [];
  const hist = od.historial || [];
  const notifs = od.notificaciones || [];
  const noLeidas = notifs.filter((n) => !n.leida).length;

  $('#view').innerHTML = `
    <div class="screen-head">
      <div>
        <h1 class="screen-title">Ofertas y Notificaciones</h1>
        <p class="screen-sub">
          Rol: <strong>${u.rol === 'admin' ? 'Administrador' : 'Usuario'}</strong>
          ${jug.jugador_id
            ? ` · Jugador: <strong>${esc(jug.jugador_nombre)}</strong> (${jug.equipo_nombre ? esc(jug.equipo_nombre) : 'Agente libre'}${jug.es_capitan ? ' · Capitán' : ''})`
            : ' · Participante sin ficha de jugador (puedes apostar normalmente; el admin puede asignarte equipo si juegas).'}
        </p>
      </div>
      ${jug.es_capitan ? `<button type="button" id="btn-of-go-mkt" class="btn btn-orange btn-sm">Ir al Mercado</button>` : ''}
    </div>

    <div class="stack">
      <section class="card stack" style="gap:10px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <h2 style="margin:0;font-size:15px">Ofertas recibidas pendientes (${pends.length})</h2>
          <span class="badge ${od.mercado?.abierto ? 'b-fin' : 'b-void'}" style="text-decoration:none">
            Mercado ${od.mercado?.abierto ? 'Abierto' : 'Cerrado'}
          </span>
        </div>
        ${pends.length ? pends.map((o) => `
          <div class="offer-card" style="background:#fafbfc">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap">
              <div style="display:flex;align-items:center;gap:10px">
                ${escudoSVG({ abreviatura: o.equipo_ofertante_abrev, color: o.equipo_ofertante_color }, true)}
                <div>
                  <div class="fw-700" style="font-size:14.5px">${esc(o.equipo_ofertante_nombre)}</div>
                  <div style="font-size:12px;color:var(--muted)">Capitán: ${esc(o.capitan_nombre)}</div>
                  <div style="font-size:12px;color:var(--muted)">Tu equipo actual: <strong>${esc(jug.equipo_nombre || 'Agente libre')}</strong></div>
                </div>
              </div>
              <div style="text-align:right">
                <span class="offer-st Pendiente">Pendiente</span>
                ${o.tiempo_restante ? `<div class="num" style="font-size:12px;color:var(--orange);font-weight:700;margin-top:4px">Vence en ${esc(o.tiempo_restante)}</div>` : ''}
              </div>
            </div>
            ${o.mensaje ? `<div style="font-size:13px;background:#fff;border:1px solid var(--border);border-radius:8px;padding:9px 11px">«${esc(o.mensaje)}»</div>` : ''}
            <div style="display:flex;justify-content:flex-end;align-items:flex-start;gap:8px;flex-wrap:wrap">
              <button type="button" class="btn btn-card btn-sm" data-rej-offer="${o.id}">Rechazar</button>
              <div class="offer-action-wrap">
                <button type="button" class="btn btn-green btn-sm btn-offer-dis" data-acc-offer="${o.id}" ${o.puede_aceptar ? '' : 'disabled'}>
                  Aceptar
                </button>
                ${!o.puede_aceptar && o.motivo_bloqueo ? `<div class="offer-reason">${esc(o.motivo_bloqueo)}</div>` : ''}
              </div>
            </div>
          </div>`).join('') : `<div class="empty-state" style="padding:14px">No tienes ofertas de fichaje pendientes.</div>`}
      </section>

      <section class="card stack" style="gap:8px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <h2 style="margin:0;font-size:15px">Notificaciones internas (${notifs.length})</h2>
          ${noLeidas > 0 ? `<button type="button" id="btn-mark-notifs" class="btn btn-card btn-sm">Marcar leídas (${noLeidas})</button>` : ''}
        </div>
        ${notifs.length ? notifs.map((n) => `
          <div class="notif-row ${n.leida ? '' : 'unread'}">
            <div>
              <div>${esc(n.mensaje)}</div>
              <div style="font-size:11px;color:var(--muted);margin-top:2px" class="num">${fmtFechaHora(n.fecha)}</div>
            </div>
            ${n.leida ? '' : '<span class="badge b-tu">Nueva</span>'}
          </div>`).join('') : `<div class="empty-state" style="padding:14px">Sin notificaciones aún.</div>`}
      </section>

      ${hist.length ? `
        <section class="card stack" style="gap:8px">
          <h2 style="margin:0;font-size:15px">Historial de ofertas recibidas (${hist.length})</h2>
          ${hist.map((o) => `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--border);flex-wrap:wrap">
              <div>
                <div class="fw-700" style="font-size:13px">${esc(o.equipo_ofertante_nombre)}</div>
                <div style="font-size:11.5px;color:var(--muted)" class="num">${fmtFechaHora(o.respondida_en || o.creada_en)}</div>
                ${o.motivo_rechazo ? `<div style="font-size:11.5px;color:var(--muted)">Tu motivo: «${esc(o.motivo_rechazo)}»</div>` : ''}
              </div>
              <span class="offer-st ${esc(o.estado)}">${esc(o.estado)}</span>
            </div>`).join('')}
        </section>` : ''}
    </div>`;

  if ($('#btn-of-go-mkt')) {
    $('#btn-of-go-mkt').onclick = () => { state.route = 'mercado'; location.hash = '#/mercado'; renderView(); };
  }
  if ($('#btn-mark-notifs')) {
    $('#btn-mark-notifs').onclick = async () => {
      await api('/notificaciones/leer', { method: 'POST' });
      toast('Notificaciones marcadas como leídas');
      await cargarTodo();
    };
  }

  const pendMap = new Map(pends.map((o) => [o.id, o]));
  $$('[data-acc-offer]').forEach((b) => {
    b.onclick = () => {
      const o = pendMap.get(Number(b.dataset.accOffer));
      if (!o || !o.puede_aceptar) return;
      const textoCambio = jug.equipo_nombre
        ? `Dejarás <strong>${esc(jug.equipo_nombre)}</strong> para unirte a <strong>${esc(o.equipo_ofertante_nombre)}</strong>.`
        : `Te unirás a <strong>${esc(o.equipo_ofertante_nombre)}</strong> como nuevo integrante.`;
      const m = openModal({
        title: 'Confirmar fichaje',
        body: `
          <div class="stack">
            <p style="margin:0;font-size:14px;line-height:1.5">${textoCambio}</p>
            <div class="alert" style="font-size:12px">
              Tus otras ofertas pendientes se anularán automáticamente y el cambio se registrará en Movimientos.
            </div>
          </div>`,
        footer: `<button type="button" class="btn btn-card" data-close>Cancelar</button><button type="button" id="btn-do-acc" class="btn btn-green">Confirmar y aceptar</button>`,
      });
      $('#btn-do-acc', m.el).onclick = async () => {
        const btn = $('#btn-do-acc', m.el);
        btn.disabled = true;
        try {
          const r = await api(`/mis-ofertas/${o.id}/aceptar`, { method: 'POST' });
          m.close();
          toast(r.mensaje || '¡Fichaje completado!');
          await cargarTodo();
        } catch (ex) {
          m.close();
          toast(ex.message, 'err');
          await cargarTodo();
        }
      };
    };
  });

  $$('[data-rej-offer]').forEach((b) => {
    b.onclick = () => {
      const o = pendMap.get(Number(b.dataset.rejOffer));
      if (!o) return;
      const m = openModal({
        title: `Rechazar oferta de ${esc(o.equipo_ofertante_nombre)}`,
        body: `
          <div class="field">
            <label class="label" for="rej-mot">Motivo opcional (máx. 140 caracteres)</label>
            <textarea id="rej-mot" maxlength="140" rows="3" class="input" style="min-height:76px;padding:9px 11px;resize:vertical" placeholder="Ej. Me quedaré en mi equipo actual esta fecha"></textarea>
          </div>`,
        footer: `<button type="button" class="btn btn-card" data-close>Cancelar</button><button type="button" id="btn-do-rej" class="btn btn-red">Rechazar oferta</button>`,
      });
      $('#btn-do-rej', m.el).onclick = async () => {
        const btn = $('#btn-do-rej', m.el);
        btn.disabled = true;
        try {
          await api(`/mis-ofertas/${o.id}/rechazar`, {
            method: 'POST',
            body: { motivo: $('#rej-mot', m.el).value },
          });
          m.close();
          toast('Oferta rechazada');
          await cargarTodo();
        } catch (ex) {
          toast(ex.message, 'err');
          btn.disabled = false;
        }
      };
    };
  });
}

/* ================================================================ 3. RANKING DE PRONOSTICADORES */
function renderRanking() {
  const rk = state.data.ranking || [];
  const top3 = rk.slice(0, 3);
  const ordenPodio = [top3[1], top3[0], top3[2]].filter(Boolean);
  const resto = rk.slice(3);

  const podioHtml = top3.length ? `
    <div class="podium">
      ${ordenPodio.map((u) => `
        <div class="pod-card ${u.pos === 1 ? 'first' : ''}">
          <div class="pod-pos num">${u.pos}º</div>
          <div class="pod-name">${esc(u.nombre)} ${u.es_tu ? '<span class="badge b-tu">Tú</span>' : ''}</div>
          <div class="pod-bal num">${fmtMoney(u.saldo)}</div>
          <div class="pod-meta num">${u.pct_acierto}% · ${u.ganados}/${u.resueltos}</div>
        </div>`).join('')}
    </div>` : '';

  const restoHtml = resto.length ? `
    <div class="card">
      ${resto.map((u) => {
        const balCls = u.saldo > u.saldo_inicial ? 't-green' : (u.saldo < u.saldo_inicial ? 't-red' : '');
        return `
          <div class="rank-row ${u.es_tu ? 'is-me' : ''}">
            <div style="display:flex;align-items:center;gap:10px;min-width:0">
              <span class="num fw-700 t-muted" style="min-width:26px">${u.pos}º</span>
              <div style="min-width:0">
                <div class="fw-700">${esc(u.nombre)} ${u.es_tu ? '<span class="badge b-tu">Tú</span>' : ''}</div>
                <div style="font-size:11px;color:var(--muted)" class="num">
                  ${u.pct_acierto}% acierto · ${u.ganados}/${u.resueltos} tickets${u.mayor_cuota > 0 ? ` · Máx. cuota ${fmtOdd(u.mayor_cuota)}` : ''}
                </div>
              </div>
            </div>
            <div class="num fw-700 ${balCls}" style="font-size:15px">${fmtMoney(u.saldo)}</div>
          </div>`;
      }).join('')}
    </div>` : '';

  $('#view').innerHTML = `
    <div class="screen-head">
      <div>
        <h1 class="screen-title">Ranking de Pronosticadores</h1>
        <p class="screen-sub">Ordenado por saldo virtual acumulado · Saldo inicial: ${fmtMoney(state.data.torneo.saldo_inicial)}</p>
      </div>
    </div>
    ${rk.length ? `${podioHtml}${restoHtml}` : '<div class="card empty-state">Aún no hay pronosticadores registrados.</div>'}`;
}

/* ================================================================ 4. MIS APUESTAS (PÁGINA COMPLETA) */
async function renderTickets() {
  if (!state.data?.usuario) {
    $('#view').innerHTML = `
      <div class="screen-head"><h1 class="screen-title">Mis Apuestas</h1></div>
      <div class="card empty-state">
        <p style="margin:0 0 12px">Inicia sesión con tu correo institucional para ver tu historial de apuestas y saldo virtual.</p>
        <button type="button" id="btn-tk-login" class="btn btn-green">Ingresar / Registrarse</button>
      </div>`;
    $('#btn-tk-login').onclick = () => abrirModalAuth('login');
    return;
  }

  const filtros = [['Pendientes', 'Pendiente'], ['Ganadas', 'Ganado'], ['Perdidas', 'Perdido'], ['Anuladas', 'Anulado']];
  if (!filtros.some((f) => f[0] === state.ticketFilter)) state.ticketFilter = 'Pendientes';
  const estObj = filtros.find((f) => f[0] === state.ticketFilter)?.[1] || 'Pendiente';
  const lista = (state.tickets || []).filter((t) => t.estado === estObj);

  const badgeT = (e) => {
    if (e === 'Ganado' || e === 'Ganada') return `<span class="badge b-fin">${e}</span>`;
    if (e === 'Perdido' || e === 'Perdida') return `<span class="badge b-void" style="text-decoration:none">${e}</span>`;
    if (e === 'Anulado' || e === 'Anulada') return `<span class="badge b-void">${e}</span>`;
    return `<span class="badge b-open">${e}</span>`;
  };

  $('#view').innerHTML = `
    <div class="screen-head"><h1 class="screen-title">Mis Apuestas</h1></div>
    <div class="chips">
      ${filtros.map(([lbl]) => `<button type="button" class="chip ${state.ticketFilter === lbl ? 'active' : ''}" data-tkf="${lbl}">${lbl}</button>`).join('')}
    </div>
    <div class="stack">
      ${lista.map((t) => `
        <article class="card" style="border-left:4px solid var(--orange)">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
            <strong>${esc(t.tipo)}${t.tipo === 'Combinada' ? ` · ${t.piernas.length} selecciones` : ''}</strong>
            ${badgeT(t.estado)}
          </div>
          ${(t.piernas || []).map((pr) => `
            <div class="leg-row">
              <div>
                <div class="fw-700">${esc(pr.etiqueta)}</div>
                <div style="font-size:11px;color:var(--orange)">${esc(NOMBRES_MERCADO_BETANO[pr.mercado] || pr.mercado)}</div>
                <div style="font-size:11px;color:var(--muted)">${esc(pr.local_nombre)} - ${esc(pr.visitante_nombre)}</div>
              </div>
              <div style="text-align:right;flex-shrink:0">
                <div class="num fw-700">${fmtOdd(pr.cuota)}</div>
                <div style="margin-top:3px">${badgeT(pr.estado)}</div>
              </div>
            </div>`).join('')}
          <div class="bs-sum">
            <div class="bs-sum-row"><span class="t-muted">Importe</span><strong class="num">${fmtMoney(t.monto)}</strong></div>
            <div class="bs-sum-row"><span class="t-muted">Cuota Total</span><strong class="num">${fmtOdd(t.cuota_total)}</strong></div>
            <div class="bs-sum-row">
              <span class="t-muted">${t.estado === 'Ganado' ? 'Ganancia Pagada' : 'Ganancias Potenciales'}</span>
              <strong class="num t-green">${fmtMoney(t.estado === 'Ganado' ? t.ganancia_final : t.ganancia_potencial)}</strong>
            </div>
          </div>
        </article>`).join('') || `<div class="card empty-state">No tienes apuestas en "${esc(state.ticketFilter)}".</div>`}
    </div>`;

  $$('[data-tkf]').forEach((b) => { b.onclick = () => { state.ticketFilter = b.dataset.tkf; renderTickets(); }; });
}

/* ================================================================ ROUTER & ARRANQUE */
async function renderView() {
  if (!state.data) return;
  renderTopAndNav();
  if (esRutaHub(state.route)) {
    await renderHubKchorros();
    return;
  }
  if (esRutaTransfer(state.route)) {
    if (state.route === 'transfer') await renderTransferHome();
    else if (state.route === 'clubes') await renderTransferClubes();
    else if (state.route === 'jugadores') await renderTransferJugadores();
    else if (state.route === 'jugador') await renderPerfilJugadorPage();
    else if (state.route === 'mercado') await renderMercadoTransfer();
    else if (state.route === 'ofertas') await renderOfertasTransfer();
    return;
  }
  renderSidebarLeft();
  if (state.route === 'partidos' || state.route === 'envivo') renderPartidos();
  else if (state.route === 'tabla') await renderTabla();
  else if (state.route === 'ranking') renderRanking();
  else if (state.route === 'tickets') await renderTickets();
  else if (state.route === 'admin') await renderAdmin();
  renderSidebarRight();
}

async function cargarTodo() {
  try {
    const q = state.torneoId ? `?torneo_id=${state.torneoId}` : '';
    state.data = await api('/estado' + q);
    if (!state.torneoId && state.data.torneo_actual_id) {
      state.torneoId = state.data.torneo_actual_id;
    }
    if (state.data.usuario) {
      state.tickets = await api('/tickets');
    } else {
      state.tickets = [];
    }
    if (state.data.usuario?.rol === 'admin' && state.route === 'admin') {
      state.adminData = await api('/admin/resumen');
    }
    await renderView();
    renderBetslip();
  } catch (e) {
    $('#view').innerHTML = `<div class="alert err">No se pudo cargar Kchorros FC: ${esc(e.message)}</div>`;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  $$('[data-svg]').forEach((el) => { el.innerHTML = svgIcon(el.dataset.svg); });
  const syncHash = () => {
    const h = (location.hash || '#/inicio').replace(/^#\/?/, '').split('?')[0];
    state.route = h || 'inicio';
    if (state.route === 'envivo') {
      state.matchFilter = 'En vivo';
      state.activeMatchId = null;
    }
    if (state.route === 'admin' && state.data?.usuario?.rol === 'admin') {
      api('/admin/resumen').then((ad) => { state.adminData = ad; renderView(); });
    } else {
      renderView();
    }
  };
  window.addEventListener('hashchange', syncHash);
  const h0 = (location.hash || '#/inicio').replace(/^#\/?/, '').split('?')[0];
  state.route = h0 || 'inicio';
  cargarTodo();
});
