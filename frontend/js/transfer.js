/* Kchorros FC · Portal Gateway (Base 25 FISI) + TransferKchorros (Estilo Transfermarkt) */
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

function esRutaTransfer(r) {
  return ['transfer', 'clubes', 'jugadores', 'jugador', 'mercado', 'ofertas'].includes(r);
}

function esRutaHub(r) {
  return !r || r === 'inicio';
}

/* ================================================================ PANTALLA 0: PORTAL GATEWAY KCHORROS FC */
async function renderHubKchorros() {
  const d = state.data;
  const u = d.usuario;
  const rol = etiquetaRolUsuario();

  if (!state.transferData) {
    try {
      const q = state.torneoId ? `?torneo_id=${state.torneoId}` : '';
      state.transferData = await api('/transferkchorros' + q);
    } catch {}
  }
  const td = state.transferData || {};
  const topVal = (td.top_valiosos || [])[0];
  const prox = td.proximo_partido;
  const clubesCnt = (td.clubes || []).length;
  const jugsCnt = (td.top_valiosos || []).length;

  $('#view').innerHTML = `
    <section class="hub-stage">
      <div class="hub-top">
        <div>
          <h1 class="hub-h1">Kchorros FC · Base 25 FISI</h1>
          <p class="hub-sub">Un solo acceso para toda la promoción. Consulta plantillas, valores y fichajes en TransferKchorros o pronostica cada torneo en BetKchorros.</p>
        </div>
        ${u ? `
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <span class="kfc-role-pill"><span class="kfc-role-dot ${rol.cls}"></span>${esc(u.nombre)} · ${esc(rol.txt)}</span>
            <span class="bal-pill num">${fmtMoney(u.saldo)}</span>
          </div>` : ''}
      </div>

      ${!u ? `
        <form id="f-hub-login" class="hub-auth-bar">
          <div class="hub-auth-inline">
            <input name="correo" type="email" class="hub-auth-inp" placeholder="Correo institucional (${esc(d.torneo?.dominio_permitido || '@unmsm.edu.pe')})" required />
            <input name="password" type="password" class="hub-auth-inp" placeholder="Contraseña" required />
            <button type="submit" class="btn btn-sky">Iniciar sesión</button>
            <button type="button" id="btn-hub-reg" class="btn btn-card" style="background:rgba(255,255,255,.12);color:#fff;border-color:rgba(255,255,255,.22)">Crear cuenta</button>
          </div>
        </form>` : ''}

      <div class="hub-cards">
        <div class="hub-portal-card hub-card-transfer" id="go-portal-transfer" role="button" tabindex="0">
          <div>
            <h2 class="hub-card-title">TransferKchorros</h2>
            <p class="hub-card-desc">Clubes de la Base 25, fichas de jugadores con valor de mercado, cláusulas negociables, estadísticas históricas y mercado de fichajes con doble aprobación.</p>
          </div>
          <div class="hub-preview-box">
            <div>
              <div style="font-size:12.5px;color:rgba(255,255,255,.72)">${clubesCnt} clubes · ${jugsCnt} jugadores registrados</div>
              <div style="font-weight:700;font-size:14px;margin-top:2px">${topVal ? `Más valioso: ${esc(topVal.nombre)} (${esc(topVal.equipo_nombre)})` : 'Base de datos de Kchorros FC'}</div>
            </div>
            ${topVal ? `<span class="tm-val-pill sky num">${fmtValorK(topVal.valor_mercado)}</span>` : ''}
          </div>
          <span class="hub-cta-transfer">Entrar a TransferKchorros ${svgIcon('chevronRight', 'ic-sm')}</span>
        </div>

        <div class="hub-portal-card hub-card-bet" id="go-portal-bet" role="button" tabindex="0">
          <div>
            <h2 class="hub-card-title">BetKchorros</h2>
            <p class="hub-card-desc">Casa de predicciones con saldo virtual por torneo, cuotas automáticas, tabla de posiciones, ronda eliminatoria y ranking de pronosticadores.</p>
          </div>
          <div class="hub-preview-box">
            ${prox ? `
              <div>
                <div style="font-size:12.5px;color:#FF9A62;font-weight:700">${esc(prox.fase)} · ${esc(d.torneo?.nombre || '')}</div>
                <div style="font-weight:700;font-size:14px;margin-top:2px">${esc(prox.local.nombre)} vs ${esc(prox.visitante.nombre)}</div>
              </div>
              <div class="num" style="font-weight:800;font-size:13px;color:#FFD0B5">
                ${fmtOdd(prox.cuotas?.['1x2']?.['1'])} / ${fmtOdd(prox.cuotas?.['1x2']?.['X'])} / ${fmtOdd(prox.cuotas?.['1x2']?.['2'])}
              </div>` : `
              <div>
                <div style="font-size:12.5px;color:#FF9A62;font-weight:700">${esc(d.torneo?.nombre || 'Torneo activo')}</div>
                <div style="font-weight:700;font-size:14px;margin-top:2px">Explora resultados, tabla y llaves eliminatorias</div>
              </div>`}
          </div>
          <span class="hub-cta-bet">Entrar a BetKchorros ${svgIcon('chevronRight', 'ic-sm')}</span>
        </div>
      </div>
    </section>`;

  const goT = () => { state.route = 'transfer'; location.hash = '#/transfer'; renderView(); };
  const goB = () => { state.route = 'partidos'; location.hash = '#/partidos'; renderView(); };
  $('#go-portal-transfer').onclick = goT;
  $('#go-portal-bet').onclick = goB;
  $('#go-portal-transfer').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goT(); } };
  $('#go-portal-bet').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goB(); } };

  const fLog = $('#f-hub-login');
  if (fLog) {
    fLog.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('/auth/login', {
          method: 'POST',
          body: { correo: fLog.correo.value.trim(), password: fLog.password.value },
        });
        toast('Sesión iniciada en Kchorros FC');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  }
  const btnReg = $('#btn-hub-reg');
  if (btnReg) btnReg.onclick = () => abrirModalAuth('registro');
}

/* ================================================================ PORTAL 1: TRANSFERKCHORROS INICIO */
async function cargarTransferHub() {
  const q = state.torneoId ? `?torneo_id=${state.torneoId}` : '';
  state.transferData = await api('/transferkchorros' + q);
  return state.transferData;
}

async function renderTransferHome() {
  try {
    await cargarTransferHub();
  } catch (ex) {
    $('#view').innerHTML = `<div class="alert err">${esc(ex.message)}</div>`;
    return;
  }
  const td = state.transferData;
  const clubes = td.clubes || [];
  const topVal = (td.top_valiosos || []).slice(0, 10);
  const movs = (td.movimientos || []).slice(0, 8);
  const negs = (td.negociaciones || []).slice(0, 5);
  const mkt = td.mercado || {};
  const prox = td.proximo_partido;
  const pj = state.data?.perfil_jugador || {};
  const esAdmin = state.data?.usuario?.rol === 'admin';
  const puedeMercado = Boolean(pj.es_capitan || esAdmin);

  const estadoNegBadge = (o) => {
    if (o.estado === 'Pendiente_Club') return '<span class="tm-status club">Esperando club</span>';
    if (o.aprobacion_club === 'clausula') return '<span class="tm-status pending">Cláusula · Decide jugador</span>';
    return '<span class="tm-status pending">Decide jugador</span>';
  };

  $('#view').innerHTML = `
    <div class="tm-grid">
      <div class="tm-main">
        <section class="tm-box">
          <div class="tm-box-hdr">
            <h1 class="tm-box-title">Clubes de la Base 25 FISI</h1>
            <button type="button" class="tm-box-link" data-tr-go="clubes">Ver plantillas completas ›</button>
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

        <section class="tm-box">
          <div class="tm-box-hdr">
            <h2 class="tm-box-title">Jugadores más valiosos</h2>
            <button type="button" class="tm-box-link" data-tr-go="jugadores">Ver ranking completo ›</button>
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
                  <th style="text-align:right">Valor de mercado</th>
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

        <section class="tm-box">
          <div class="tm-box-hdr">
            <h2 class="tm-box-title">Últimos fichajes y negociaciones</h2>
            ${puedeMercado ? `<button type="button" class="tm-box-link" data-tr-go="mercado">Ir al mercado ›</button>` : ''}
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
                    <td style="text-align:right">${estadoNegBadge(o)}</td>
                  </tr>`).join('')}
                ${movs.map((m) => `
                  <tr class="clickable" data-open-jugador="${m.jugador_id}">
                    <td class="fw-700">${esc(m.jugador_nombre)}</td>
                    <td>${esc(m.de_equipo_nombre)} → <strong>${esc(m.a_equipo_nombre)}</strong></td>
                    <td class="num fw-700" style="text-align:right">${fmtValorK(m.precio)}</td>
                    <td style="text-align:right"><span class="tm-status ${m.revertido ? 'pending' : 'done'}">${m.revertido ? 'Revertido' : 'Completado'}</span></td>
                  </tr>`).join('')}
                ${(!negs.length && !movs.length) ? '<tr><td colspan="4" class="empty-state">Aún no se registran traspasos ni negociaciones activas.</td></tr>' : ''}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <aside class="tm-rail">
        <section class="tm-box">
          <div class="tm-box-hdr">
            <h2 class="tm-box-title">Mercado de fichajes</h2>
          </div>
          <div class="tm-box-body stack" style="gap:12px">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span class="tm-status ${mkt.abierto ? 'done' : 'pending'}">${mkt.abierto ? 'Mercado abierto' : 'Mercado cerrado'}</span>
              <span style="font-size:12.5px;color:var(--kfc-muted)">Cupo ${mkt.plantilla_min} a ${mkt.plantilla_max}</span>
            </div>
            <p style="margin:0;font-size:13px;color:var(--kfc-muted);line-height:1.45">
              Precios y cláusulas negociables libremente. Jugadores con club requieren aprobación de su capitán actual y del jugador; agentes libres deciden directo.
            </p>
            ${puedeMercado ? `
              <button type="button" class="btn btn-navy" style="width:100%" data-tr-go="mercado">
                Gestionar ofertas y cláusulas${pj.ofertas_club_pendientes > 0 ? ` (${pj.ofertas_club_pendientes})` : ''}
              </button>` : ''}
            ${state.data?.usuario ? `
              <button type="button" class="btn btn-card" style="width:100%" data-tr-go="ofertas">
                Mis ofertas y avisos${pj.ofertas_pendientes > 0 ? ` (${pj.ofertas_pendientes})` : ''}
              </button>` : `
              <button type="button" id="btn-tr-login" class="btn btn-sky" style="width:100%">Iniciar sesión con tu cuenta FISI</button>`}
          </div>
        </section>

        <section class="tm-bet-card">
          <div class="tm-box-hdr" style="background:rgba(0,0,0,.35)">
            <h2 class="tm-box-title">Acceso rápido a BetKchorros</h2>
          </div>
          <div class="tm-box-body">
            ${prox ? `
              <div style="font-size:12px;color:#FF9A62;font-weight:700">${esc(prox.fase)} · ${fmtFechaHora(prox.fecha_hora)}</div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px">
                <div style="display:flex;align-items:center;gap:6px;min-width:0">${escudoSVG(prox.local)}<strong style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(prox.local.nombre)}</strong></div>
                <span style="font-size:12px;color:rgba(255,255,255,.6)">vs</span>
                <div style="display:flex;align-items:center;gap:6px;min-width:0">${escudoSVG(prox.visitante)}<strong style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(prox.visitante.nombre)}</strong></div>
              </div>
              <div class="tm-bet-odds num">
                <div class="tm-bet-odd-pill"><span>1</span><span>${fmtOdd(prox.cuotas?.['1x2']?.['1'])}</span></div>
                <div class="tm-bet-odd-pill"><span>X</span><span>${fmtOdd(prox.cuotas?.['1x2']?.['X'])}</span></div>
                <div class="tm-bet-odd-pill"><span>2</span><span>${fmtOdd(prox.cuotas?.['1x2']?.['2'])}</span></div>
              </div>` : `<p style="margin:0 0 12px;font-size:13px;color:rgba(255,255,255,.78)">Revisa la tabla de posiciones, las semifinales y el ranking de pronosticadores.</p>`}
            <button type="button" id="btn-rail-bet" class="btn btn-orange" style="width:100%">Ir a apostar en BetKchorros</button>
          </div>
        </section>

        <section class="tm-box">
          <div class="tm-box-hdr">
            <h2 class="tm-box-title">Goleadores históricos</h2>
          </div>
          <div class="tm-box-body stack" style="gap:8px">
            ${(td.goleadores_historicos || []).slice(0, 6).map((g) => `
              <button type="button" class="player-row" data-open-jugador="${g.jugador_id}" style="padding:8px">
                <div style="display:flex;align-items:center;gap:8px;min-width:0">
                  <span class="num fw-700" style="color:var(--kfc-sky)">${g.pos}</span>
                  <div style="min-width:0">
                    <div class="fw-700" style="font-size:13px">${esc(g.nombre)}</div>
                    <div style="font-size:11.5px;color:var(--kfc-muted)">${esc(g.equipo)}</div>
                  </div>
                </div>
                <span class="num fw-700" style="color:var(--kfc-navy)">${g.goles}</span>
              </button>`).join('') || '<div style="font-size:13px;color:var(--kfc-muted)">Los goles oficiales aparecerán aquí al registrar goleadores en los torneos.</div>'}
          </div>
        </section>
      </aside>
    </div>`;

  $$('[data-tr-go]').forEach((b) => {
    b.onclick = () => { state.route = b.dataset.trGo; location.hash = `#/${b.dataset.trGo}`; renderView(); };
  });
  $$('[data-open-club]').forEach((b) => {
    b.onclick = () => {
      state.clubFilter = Number(b.dataset.openClub);
      state.route = 'clubes';
      location.hash = '#/clubes';
      renderView();
    };
  });
  $$('[data-open-jugador]').forEach((el) => {
    el.onclick = () => abrirPaginaJugador(Number(el.dataset.openJugador));
  });
  if ($('#btn-rail-bet')) $('#btn-rail-bet').onclick = () => { state.route = 'partidos'; location.hash = '#/partidos'; renderView(); };
  if ($('#btn-tr-login')) $('#btn-tr-login').onclick = () => abrirModalAuth('login');
}

/* ================================================================ PORTAL 1: CLUBES Y PLANTILLAS */
async function renderTransferClubes() {
  try {
    await cargarTransferHub();
  } catch (ex) {
    $('#view').innerHTML = `<div class="alert err">${esc(ex.message)}</div>`;
    return;
  }
  const td = state.transferData;
  const clubes = td.clubes || [];
  const libres = td.agentes_libres || [];
  const selClub = state.clubFilter ? clubes.find((c) => c.id === state.clubFilter) : null;
  const listaMostrar = selClub ? [selClub] : clubes;

  $('#view').innerHTML = `
    <div class="stack" style="gap:18px">
      <section class="tm-box">
        <div class="tm-box-hdr">
          <h1 class="tm-box-title">Clubes y Plantillas · Kchorros FC</h1>
          ${selClub ? `<button type="button" id="btn-all-clubs" class="tm-box-link">Ver todos los clubes</button>` : ''}
        </div>
        <div class="tm-filter-bar">
          <button type="button" class="chip ${!selClub ? 'active' : ''}" data-sel-club="">Todos (${clubes.length})</button>
          ${clubes.map((c) => `
            <button type="button" class="chip ${selClub?.id === c.id ? 'active' : ''}" data-sel-club="${c.id}">
              ${esc(c.abreviatura)} · ${esc(c.nombre)}
            </button>`).join('')}
        </div>
      </section>

      ${listaMostrar.map((c) => `
        <section class="tm-box">
          <div class="tm-box-hdr">
            <div style="display:flex;align-items:center;gap:10px">
              ${escudoSVG(c)}
              <div>
                <h2 class="tm-box-title">${esc(c.nombre)}</h2>
                <div style="font-size:12px;color:rgba(255,255,255,.78)">
                  ${c.capitan ? `Capitán: ${esc(c.capitan.nombre)}` : 'Sin capitán asignado'} · ${c.cantidad} jugadores${c.titulos > 0 ? ` · ${c.titulos} título(s)` : ''}
                </div>
              </div>
            </div>
            <span class="tm-val-pill sky num">Valor total: ${fmtValorK(c.valor_plantilla, '$ 0K')}</span>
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
        <section class="tm-box">
          <div class="tm-box-hdr">
            <h2 class="tm-box-title">Agentes libres (${libres.length})</h2>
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
        </section>` : ''}
    </div>`;

  if ($('#btn-all-clubs')) $('#btn-all-clubs').onclick = () => { state.clubFilter = null; renderTransferClubes(); };
  $$('[data-sel-club]').forEach((b) => {
    b.onclick = () => { state.clubFilter = b.dataset.selClub ? Number(b.dataset.selClub) : null; renderTransferClubes(); };
  });
  $$('[data-open-jugador]').forEach((tr) => {
    tr.onclick = () => abrirPaginaJugador(Number(tr.dataset.openJugador));
  });
}

/* ================================================================ PORTAL 1: BASE DE JUGADORES */
async function renderTransferJugadores() {
  if (!state.transferData) {
    try { await cargarTransferHub(); } catch (ex) { $('#view').innerHTML = `<div class="alert err">${esc(ex.message)}</div>`; return; }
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

  $('#view').innerHTML = `
    <section class="tm-box">
      <div class="tm-box-hdr">
        <h1 class="tm-box-title">Base de datos de jugadores (${filtrados.length})</h1>
      </div>
      <div class="tm-filter-bar">
        <input id="tr-jug-q" type="search" class="input" style="max-width:260px" placeholder="Buscar por nombre o club..." value="${esc(state.jugQuery || '')}" />
        <select id="tr-jug-club" class="select" style="width:auto">
          <option value="">Todos los clubes</option>
          <option value="LIBRE" ${eqF === 'LIBRE' ? 'selected' : ''}>Agentes libres</option>
          ${clubes.map((c) => `<option value="${c.id}" ${eqF === String(c.id) ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}
        </select>
        <select id="tr-jug-pos" class="select" style="width:auto">
          ${['Todas', 'Delantero', 'Mediocampista', 'Defensa', 'Arquero'].map((p) => `<option ${posF === p ? 'selected' : ''}>${p}</option>`).join('')}
        </select>
      </div>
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

  const inpQ = $('#tr-jug-q');
  inpQ.oninput = () => {
    state.jugQuery = inpQ.value;
    const pos = inpQ.selectionStart;
    renderTransferJugadores().then(() => {
      const n = $('#tr-jug-q');
      if (n) { n.focus(); n.setSelectionRange(pos, pos); }
    });
  };
  $('#tr-jug-club').onchange = (e) => { state.jugClubFilter = e.target.value; renderTransferJugadores(); };
  $('#tr-jug-pos').onchange = (e) => { state.jugPosFilter = e.target.value; renderTransferJugadores(); };
  $$('[data-open-jugador]').forEach((tr) => {
    tr.onclick = () => abrirPaginaJugador(Number(tr.dataset.openJugador));
  });
}

/* ================================================================ PERFIL DE JUGADOR (ESTILO TRANSFERMARKT) */
function abrirPaginaJugador(jugadorId) {
  state.activePlayerId = Number(jugadorId);
  state.route = 'jugador';
  location.hash = `#/jugador`;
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
    $('#view').innerHTML = `<div class="alert err">${esc(ex.message)}</div>`;
    return;
  }

  const eq = p.equipo;
  const esAdmin = state.data?.usuario?.rol === 'admin';
  const puedeClausula = Boolean(p.puede_editar_clausula || esAdmin);

  $('#view').innerHTML = `
    <div class="stack" style="gap:18px">
      <div>
        <button type="button" id="btn-back-transfer" class="btn btn-sm btn-card">${svgIcon('chevronLeft', 'ic-sm')}<span>Volver a TransferKchorros</span></button>
      </div>

      <section class="tm-profile-hero">
        <div class="tm-profile-left">
          <div class="tm-avatar-lg">${esc(inicialesJugador(p.nombre))}</div>
          <div>
            <h1 class="tm-profile-name">${esc(p.nombre)}</h1>
            <div style="display:flex;align-items:center;gap:10px;margin-top:8px;flex-wrap:wrap;font-size:14px">
              ${eq ? `<span style="display:inline-flex;align-items:center;gap:6px;font-weight:700">${escudoSVG(eq)} ${esc(eq.nombre)}</span>` : '<span class="pill-free">Agente libre</span>'}
              <span>· ${esc(p.posicion)}</span>
              ${p.es_capitan ? '<span class="pill-cap">Capitán</span>' : ''}
              ${p.clausula > 0 ? `<span>· Cláusula: <strong class="num">${fmtValorK(p.clausula)}</strong></span>` : '<span>· Cláusula: Negociable</span>'}
            </div>
            ${p.bio ? `<p style="margin:8px 0 0;font-size:13.5px;color:rgba(255,255,255,.82)">${esc(p.bio)}</p>` : ''}
          </div>
        </div>
        <div class="tm-mv-card">
          <div class="tm-mv-label">Valor de mercado</div>
          <div class="tm-mv-num num">${fmtValorK(p.valor_mercado)}</div>
          <div style="font-size:12px;opacity:.88;margin-top:4px">${p.goles} ${p.goles === 1 ? 'gol histórico' : 'goles históricos'}</div>
        </div>
      </section>

      <div class="tm-grid">
        <div class="tm-main">
          <section class="tm-box">
            <div class="tm-box-hdr"><h2 class="tm-box-title">Estadísticas por torneo</h2></div>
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

          <section class="tm-box">
            <div class="tm-box-hdr"><h2 class="tm-box-title">Historial de fichajes</h2></div>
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

        <aside class="tm-rail">
          ${p.viewer_es_capitan && p.viewer_equipo_id !== (eq?.id || -1) ? `
            <section class="tm-box">
              <div class="tm-box-hdr"><h2 class="tm-box-title">Enviar oferta de fichaje</h2></div>
              <div class="tm-box-body">
                ${p.puede_ofrecer ? `
                  <form id="f-perfil-offer" class="stack">
                    <div class="field">
                      <label class="label" for="po-precio">Precio ofertado (en $ K, 0 = libre)</label>
                      <input id="po-precio" name="precio_ofertado" type="number" step="5" min="0" max="99999" class="input num" value="${p.clausula > 0 ? p.clausula : p.valor_mercado}" />
                    </div>
                    <div class="field">
                      <label class="label" for="po-clausula">Cláusula propuesta al fichar ($ K, opcional)</label>
                      <input id="po-clausula" name="clausula_propuesta" type="number" step="5" min="0" max="99999" class="input num" value="${p.valor_mercado ? Math.round(p.valor_mercado * 1.2) : 0}" />
                    </div>
                    <div class="field">
                      <label class="label" for="po-msg">Mensaje para el club y el jugador</label>
                      <textarea id="po-msg" name="mensaje" maxlength="140" rows="3" class="input" style="min-height:72px;padding:8px 10px" placeholder="Ej. Te queremos de titular en el próximo torneo"></textarea>
                    </div>
                    <div style="font-size:12px;color:var(--kfc-muted);line-height:1.4">
                      ${!eq
                        ? 'Al ser agente libre, esta oferta llega directo al jugador.'
                        : (p.clausula > 0
                          ? `Si ofertas ${fmtValorK(p.clausula)} o más, activas su cláusula y pasa directo al jugador; con un monto menor requiere aprobación de su capitán actual.`
                          : 'Al tener club actual, primero debe aprobar la oferta su capitán y luego decide el jugador.')}
                    </div>
                    <button type="submit" class="btn btn-sky" style="width:100%">Enviar oferta</button>
                  </form>` : `<div class="alert err" style="margin:0">${esc(p.razon_bloqueo || 'No disponible para oferta en este momento.')}</div>`}
              </div>
            </section>` : ''}

          ${puedeClausula ? `
            <section class="tm-box">
              <div class="tm-box-hdr"><h2 class="tm-box-title">Cláusula de rescisión</h2></div>
              <form id="f-edit-clausula" class="tm-box-body stack">
                <div class="field">
                  <label class="label" for="cl-inp">Monto en $ K (0 = sin cláusula fija)</label>
                  <input id="cl-inp" name="clausula" type="number" step="5" min="0" max="99999" class="input num" value="${p.clausula || 0}" />
                </div>
                <button type="submit" class="btn btn-navy" style="width:100%">Guardar cláusula</button>
              </form>
            </section>` : ''}

          <section class="tm-box">
            <div class="tm-box-hdr"><h2 class="tm-box-title">Ficha del club y mercado</h2></div>
            <div class="tm-box-body stack" style="gap:10px;font-size:13px">
              <div style="display:flex;justify-content:space-between;gap:8px">
                <span class="t-muted">Club actual</span>
                <strong>${eq ? esc(eq.nombre) : 'Agente libre'}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;gap:8px">
                <span class="t-muted">Posición</span>
                <strong>${esc(p.posicion)}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;gap:8px">
                <span class="t-muted">Cláusula</span>
                <strong class="num">${p.clausula > 0 ? fmtValorK(p.clausula) : 'Negociable'}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;gap:8px">
                <span class="t-muted">Cuenta FISI</span>
                <strong>${p.tiene_cuenta ? 'Verificada' : 'Sin vincular'}</strong>
              </div>
              ${eq ? `<button type="button" id="btn-prof-club" class="btn btn-card btn-sm" style="width:100%">Ver plantilla de ${esc(eq.nombre)}</button>` : ''}
            </div>
          </section>
        </aside>
      </div>
    </div>`;

  $('#btn-back-transfer').onclick = () => { state.route = 'transfer'; location.hash = '#/transfer'; renderView(); };
  if ($('#btn-prof-club') && eq) {
    $('#btn-prof-club').onclick = () => { state.clubFilter = eq.id; state.route = 'clubes'; location.hash = '#/clubes'; renderView(); };
  }

  const fOf = $('#f-perfil-offer');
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
        toast(r.estado === 'Pendiente_Club'
          ? 'Oferta enviada al capitán del club actual para su aprobación'
          : 'Oferta enviada directamente al jugador');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  }

  const fCl = $('#f-edit-clausula');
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
}

/* ================================================================ MODAL OFERTA CON PRECIO Y CLÁUSULA */
async function abrirModalOfertaTransfer(cand, mercadoInfo) {
  let md = mercadoInfo;
  if (!md || !md.mi_equipo) {
    try { md = await api('/mercado'); state.mercadoData = md; } catch (ex) { toast(ex.message, 'err'); return; }
  }
  if (!md.mi_equipo) {
    toast('Tu cuenta no está asignada como capitán de ningún equipo.', 'err');
    return;
  }
  const esLibre = !cand.equipo_id;
  const cl = Number(cand.clausula || 0);
  const vm = Number(cand.valor_mercado || 50);

  const m = openModal({
    title: `Ofertar fichaje · ${esc(cand.nombre)}`,
    body: `
      <form id="f-tr-offer" class="stack">
        <div style="border:1px solid var(--kfc-border);border-radius:10px;padding:12px;background:var(--kfc-surface-alt);font-size:13px">
          <div style="display:flex;justify-content:space-between;margin-bottom:5px"><span class="t-muted">Club actual</span><strong>${esc(cand.equipo_nombre || 'Agente libre')}</strong></div>
          <div style="display:flex;justify-content:space-between;margin-bottom:5px"><span class="t-muted">Valor de mercado</span><strong class="num">${fmtValorK(vm)}</strong></div>
          <div style="display:flex;justify-content:space-between"><span class="t-muted">Cláusula actual</span><strong class="num">${cl > 0 ? fmtValorK(cl) : 'Negociable'}</strong></div>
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
        <div style="font-size:12px;color:var(--kfc-muted)">
          ${esLibre
            ? 'Al ser agente libre, la oferta va directo al jugador.'
            : (cl > 0
              ? `Si igualas o superas ${fmtValorK(cl)}, activas su cláusula y decide el jugador directo. Con menos, aprueba primero su capitán.`
              : 'Requiere aprobación primero del capitán de su club actual y luego del jugador.')}
        </div>
      </form>`,
    footer: `<button type="button" class="btn btn-card" data-close>Cancelar</button><button type="button" id="btn-tr-send-of" class="btn btn-sky">Enviar oferta</button>`,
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
      toast(r.estado === 'Pendiente_Club' ? 'Oferta enviada al club actual para aprobación' : 'Oferta enviada al jugador');
      state.mercadoData = null;
      state.transferData = null;
      await cargarTodo();
    } catch (ex) { toast(ex.message, 'err'); }
  };
}

/* ================================================================ PORTAL 1: MERCADO DE FICHAJES (CAPITÁN / ADMIN) */
async function renderMercadoTransfer() {
  if (!state.data?.usuario) {
    $('#view').innerHTML = `
      <div class="tm-box"><div class="tm-box-hdr"><h1 class="tm-box-title">Mercado de fichajes</h1></div>
      <div class="tm-box-body empty-state">
        <p style="margin:0 0 12px">Inicia sesión como capitán o administrador para negociar ofertas y cláusulas.</p>
        <button type="button" id="btn-mk-log" class="btn btn-sky">Ingresar</button>
      </div></div>`;
    $('#btn-mk-log').onclick = () => abrirModalAuth('login');
    return;
  }

  let md;
  try {
    md = await api('/mercado');
    state.mercadoData = md;
  } catch (ex) {
    $('#view').innerHTML = `<div class="tm-box"><div class="tm-box-hdr"><h1 class="tm-box-title">Mercado de fichajes</h1></div><div class="tm-box-body empty-state">${esc(ex.message)}</div></div>`;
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
    { id: 'Clausulas', lbl: `Mi plantilla (${miPlan.length})` },
    { id: 'Enviadas', lbl: `Enviadas (${env.length})` },
    { id: 'Historial', lbl: `Historial (${hist.length})` },
  ];
  if (!tabs.some((t) => t.id === state.mercadoTab)) state.mercadoTab = entClub.length ? 'Entrantes' : 'Buscar';

  let contenido = '';
  if (state.mercadoTab === 'Entrantes') {
    contenido = entClub.length ? `
      <div class="tm-box-body stack">
        ${entClub.map((o) => `
          <div style="border:1px solid var(--kfc-border);border-radius:10px;padding:14px;background:var(--kfc-surface-alt)">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
              <div>
                <div class="fw-700" style="font-size:15px">${esc(o.equipo_ofertante_nombre)} quiere fichar a ${esc(o.jugador_nombre)}</div>
                <div style="font-size:12.5px;color:var(--kfc-muted)">Capitán ofertante: ${esc(o.capitan_nombre)} · Expira en ${esc(o.tiempo_restante)}</div>
              </div>
              <span class="tm-val-pill sky num">Oferta: ${fmtValorK(o.precio_ofertado)}</span>
            </div>
            ${o.mensaje ? `<div style="margin-top:8px;font-size:13px;font-style:italic">«${esc(o.mensaje)}»</div>` : ''}
            <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
              <button type="button" class="btn btn-green btn-sm" data-club-ok="${o.id}">Aprobar por el club (pasa al jugador)</button>
              <button type="button" class="btn btn-red btn-sm" data-club-no="${o.id}">Rechazar oferta</button>
            </div>
          </div>`).join('')}
      </div>` : `<div class="tm-box-body empty-state">No tienes ofertas de otros clubes pendientes de aprobación.</div>`;
  } else if (state.mercadoTab === 'Buscar') {
    const q = (state.mercadoQuery || '').trim().toLowerCase();
    const lista = (md.candidatos || []).filter((c) => {
      if (state.mercadoFilter === 'Libres' && c.equipo_id !== null) return false;
      if (state.mercadoFilter === 'Otros' && c.equipo_id === null) return false;
      if (q && !c.nombre.toLowerCase().includes(q) && !c.equipo_nombre.toLowerCase().includes(q)) return false;
      return true;
    });
    contenido = `
      <div class="tm-filter-bar">
        <input id="mk-q" type="search" class="input" style="max-width:250px" placeholder="Buscar jugador o club..." value="${esc(state.mercadoQuery || '')}" />
        <button type="button" class="chip ${state.mercadoFilter === 'Todos' ? 'active' : ''}" data-mkf="Todos">Todos</button>
        <button type="button" class="chip ${state.mercadoFilter === 'Libres' ? 'active' : ''}" data-mkf="Libres">Agentes libres</button>
        <button type="button" class="chip ${state.mercadoFilter === 'Otros' ? 'active' : ''}" data-mkf="Otros">Con club</button>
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
                  <button type="button" class="tm-box-link" style="color:var(--kfc-ink);font-weight:700" data-open-jugador="${c.id}">${esc(c.nombre)}</button>
                  <div style="font-size:12px;color:var(--kfc-muted)">${esc(c.posicion)}</div>
                </td>
                <td>${esc(c.equipo_nombre)}</td>
                <td class="num fw-700" style="text-align:right">${fmtValorK(c.valor_mercado)}</td>
                <td class="num" style="text-align:right;color:var(--kfc-muted)">${c.clausula > 0 ? fmtValorK(c.clausula) : 'Negociable'}</td>
                <td style="text-align:right">
                  ${c.puede_ofrecer
                    ? `<button type="button" class="btn btn-sky btn-sm" data-of-cand="${c.id}">Ofertar</button>`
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
                  <button type="button" class="btn btn-navy btn-sm" data-cl-save="${j.id}">Guardar</button>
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
          <thead><tr><th>Jugador</th><th>Origen</th><th style="text-align:right">Precio</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            ${arr.map((o) => `
              <tr>
                <td class="fw-700">${esc(o.jugador_nombre)}</td>
                <td>${esc(o.equipo_origen_nombre)}</td>
                <td class="num fw-700" style="text-align:right">${fmtValorK(o.precio_ofertado)}</td>
                <td><span class="tm-status ${o.estado === 'Aceptada' ? 'done' : (o.estado === 'Pendiente_Club' ? 'club' : 'pending')}">${esc(o.estado === 'Pendiente_Club' ? 'Esperando club' : (o.estado === 'Rechazada_Club' ? 'Rechazada por club' : o.estado))}</span></td>
                <td style="text-align:right">
                  ${(o.estado === 'Pendiente' || o.estado === 'Pendiente_Club') ? `<button type="button" class="btn btn-red btn-sm" data-cancel-of="${o.id}">Cancelar</button>` : ''}
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>` : `<div class="tm-box-body empty-state">Sin ofertas en esta pestaña.</div>`;
  }

  $('#view').innerHTML = `
    <section class="tm-box">
      <div class="tm-box-hdr">
        <div>
          <h1 class="tm-box-title">Mercado de fichajes${md.mi_equipo ? ` · ${esc(md.mi_equipo.nombre)}` : ''}</h1>
          <div style="font-size:12px;color:rgba(255,255,255,.78)">${mkt.abierto ? 'Ventana abierta' : 'Ventana cerrada'} · Plantilla ${md.mi_cantidad}/${mkt.plantilla_max}</div>
        </div>
      </div>
      <div class="tm-filter-bar">
        ${tabs.map((t) => `<button type="button" class="chip ${state.mercadoTab === t.id ? 'active' : ''}" data-mktab="${t.id}">${esc(t.lbl)}</button>`).join('')}
      </div>
      ${contenido}
    </section>`;

  $$('[data-mktab]').forEach((b) => { b.onclick = () => { state.mercadoTab = b.dataset.mktab; renderMercadoTransfer(); }; });
  $$('[data-open-jugador]').forEach((b) => { b.onclick = () => abrirPaginaJugador(Number(b.dataset.openJugador)); });

  const inpQ = $('#mk-q');
  if (inpQ) {
    inpQ.oninput = () => {
      state.mercadoQuery = inpQ.value;
      const pos = inpQ.selectionStart;
      renderMercadoTransfer().then(() => { const n = $('#mk-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } });
    };
  }
  $$('[data-mkf]').forEach((b) => { b.onclick = () => { state.mercadoFilter = b.dataset.mkf; renderMercadoTransfer(); }; });
  $$('[data-of-cand]').forEach((b) => {
    b.onclick = () => {
      const c = (md.candidatos || []).find((x) => x.id === Number(b.dataset.ofCand));
      if (c) abrirModalOfertaTransfer(c, md);
    };
  });
  $$('[data-club-ok]').forEach((b) => {
    b.onclick = async () => {
      try {
        await api(`/mercado/ofertas/${b.dataset.clubOk}/aprobar-club`, { method: 'POST' });
        toast('Oferta aprobada por el club · Ahora el jugador decide');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  });
  $$('[data-club-no]').forEach((b) => {
    b.onclick = async () => {
      const motivo = prompt('Motivo opcional del rechazo por parte del club:') || '';
      try {
        await api(`/mercado/ofertas/${b.dataset.clubNo}/rechazar-club`, { method: 'POST', body: { motivo } });
        toast('Oferta rechazada por el club');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  });
  $$('[data-cl-save]').forEach((b) => {
    b.onclick = async () => {
      const jid = Number(b.dataset.clSave);
      const inp = $(`[data-cl-inp="${jid}"]`);
      try {
        await api(`/mercado/jugadores/${jid}/clausula`, { method: 'PUT', body: { clausula: Number(inp?.value) || 0 } });
        toast('Cláusula guardada');
        state.transferData = null;
      } catch (ex) { toast(ex.message, 'err'); }
    };
  });
  $$('[data-cancel-of]').forEach((b) => {
    b.onclick = async () => {
      try {
        await api(`/mercado/ofertas/${b.dataset.cancelOf}/cancelar`, { method: 'POST' });
        toast('Oferta cancelada');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  });
}

/* ================================================================ PORTAL 1: OFERTAS DEL JUGADOR Y AVISOS */
async function renderOfertasTransfer() {
  if (!state.data?.usuario) {
    $('#view').innerHTML = `<div class="tm-box"><div class="tm-box-hdr"><h1 class="tm-box-title">Mis ofertas y avisos</h1></div><div class="tm-box-body empty-state"><button type="button" id="btn-of-log" class="btn btn-sky">Ingresar</button></div></div>`;
    $('#btn-of-log').onclick = () => abrirModalAuth('login');
    return;
  }
  let od;
  try {
    od = await api('/mis-ofertas');
    state.ofertasData = od;
  } catch (ex) {
    $('#view').innerHTML = `<div class="alert err">${esc(ex.message)}</div>`;
    return;
  }

  const pends = od.pendientes || [];
  const negClub = od.en_negociacion_club || [];
  const notifs = od.notificaciones || [];

  $('#view').innerHTML = `
    <div class="tm-grid">
      <div class="tm-main">
        <section class="tm-box">
          <div class="tm-box-hdr"><h1 class="tm-box-title">Ofertas listas para tu decisión (${pends.length})</h1></div>
          <div class="tm-box-body stack">
            ${pends.map((o) => `
              <div style="border:1px solid var(--kfc-border);border-radius:10px;padding:14px;background:var(--kfc-surface-alt)">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
                  <div style="display:flex;align-items:center;gap:8px">
                    ${escudoSVG({ abreviatura: o.equipo_ofertante_abrev, color: o.equipo_ofertante_color })}
                    <div>
                      <div class="fw-700">${esc(o.equipo_ofertante_nombre)}</div>
                      <div style="font-size:12px;color:var(--kfc-muted)">Cap. ${esc(o.capitan_nombre)} · Expira en ${esc(o.tiempo_restante)}</div>
                    </div>
                  </div>
                  <span class="tm-val-pill sky num">${fmtValorK(o.precio_ofertado)}</span>
                </div>
                ${o.mensaje ? `<div style="margin-top:8px;font-size:13px">«${esc(o.mensaje)}»</div>` : ''}
                <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
                  ${o.puede_aceptar
                    ? `<button type="button" class="btn btn-green btn-sm" data-acc-of="${o.id}">Aceptar fichaje</button>`
                    : `<span style="font-size:12.5px;color:var(--kfc-muted)">${esc(o.motivo_bloqueo)}</span>`}
                  <button type="button" class="btn btn-red btn-sm" data-rej-of="${o.id}">Rechazar</button>
                </div>
              </div>`).join('') || '<div class="empty-state">No tienes ofertas pendientes de aceptar ahora.</div>'}
          </div>
        </section>

        ${negClub.length ? `
          <section class="tm-box">
            <div class="tm-box-hdr"><h2 class="tm-box-title">Ofertas esperando aprobación de tu club (${negClub.length})</h2></div>
            <div class="tm-box-body stack">
              ${negClub.map((o) => `
                <div style="border:1px solid var(--kfc-border);border-radius:10px;padding:12px;display:flex;justify-content:space-between;align-items:center;gap:10px">
                  <div>
                    <div class="fw-700">${esc(o.equipo_ofertante_nombre)} presentó oferta por ti</div>
                    <div style="font-size:12px;color:var(--kfc-muted)">Tu capitán actual debe aprobarla primero para que puedas decidir.</div>
                  </div>
                  <span class="tm-val-pill num">${fmtValorK(o.precio_ofertado)}</span>
                </div>`).join('')}
            </div>
          </section>` : ''}
      </div>

      <aside class="tm-rail">
        <section class="tm-box">
          <div class="tm-box-hdr">
            <h2 class="tm-box-title">Notificaciones</h2>
            ${notifs.some((n) => !n.leida) ? `<button type="button" id="btn-read-notifs" class="tm-box-link">Marcar leídas</button>` : ''}
          </div>
          <div class="tm-box-body stack" style="gap:8px">
            ${notifs.map((n) => `
              <div style="padding:10px;border-radius:8px;border:1px solid var(--kfc-border);background:${n.leida ? 'transparent' : 'var(--kfc-sky-bg)'}">
                <div style="font-size:13px">${esc(n.mensaje)}</div>
                <div style="font-size:11.5px;color:var(--kfc-muted);margin-top:3px" class="num">${fmtFechaHora(n.fecha)}</div>
              </div>`).join('') || '<div class="empty-state">Sin notificaciones.</div>'}
          </div>
        </section>
      </aside>
    </div>`;

  $$('[data-acc-of]').forEach((b) => {
    b.onclick = async () => {
      try {
        const r = await api(`/mis-ofertas/${b.dataset.accOf}/aceptar`, { method: 'POST' });
        toast(r.mensaje || 'Fichaje completado');
        state.transferData = null;
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  });
  $$('[data-rej-of]').forEach((b) => {
    b.onclick = async () => {
      const motivo = prompt('Motivo opcional del rechazo:') || '';
      try {
        await api(`/mis-ofertas/${b.dataset.rejOf}/rechazar`, { method: 'POST', body: { motivo } });
        toast('Oferta rechazada');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  });
  if ($('#btn-read-notifs')) {
    $('#btn-read-notifs').onclick = async () => {
      await api('/notificaciones/leer', { method: 'POST' });
      await cargarTodo();
    };
  }
}
