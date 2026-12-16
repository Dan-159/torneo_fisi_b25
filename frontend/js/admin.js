/* Torneo FISI — Panel Admin 100 % configurable: Torneo + Bonos, Equipos/Jugadores, Fixture/Cuotas, En Vivo y Fichajes */
'use strict';

async function renderAdmin() {
  if (state.data?.usuario?.rol !== 'admin') {
    $('#view').innerHTML = '<div class="alert err">Acceso restringido a administradores.</div>';
    return;
  }
  if (!state.adminData) state.adminData = await api('/admin/resumen');
  const subs = ['Torneo', 'Equipos', 'Fixture', 'En vivo', 'Fichajes', 'Usuarios'];
  if (!subs.includes(state.adminSub)) state.adminSub = 'Torneo';

  let body = '';
  if (state.adminSub === 'Torneo') body = htmlAdminTorneo();
  else if (state.adminSub === 'Equipos') body = htmlAdminEquipos();
  else if (state.adminSub === 'Fixture') body = htmlAdminFixture();
  else if (state.adminSub === 'Fichajes') {
    state.adminFichajesData = await api('/admin/fichajes');
    body = htmlAdminFichajes();
  } else if (state.adminSub === 'Usuarios') body = htmlAdminUsuarios();
  else body = htmlAdminEnVivo();

  $('#view').innerHTML = `
    <div class="screen-head">
      <div>
        <h1 class="screen-title">Panel Admin</h1>
        <p class="screen-sub">Todo editable sin tocar código · Cambios aplicados al instante</p>
      </div>
    </div>
    <div class="chips">
      ${subs.map((s) => `<button type="button" class="chip ${state.adminSub === s ? 'active' : ''}" data-asub="${s}">${s === 'Usuarios' ? 'Usuarios y Roles' : s}</button>`).join('')}
    </div>
    <div class="stack">${body}</div>`;

  $$('[data-asub]').forEach((b) => { b.onclick = () => { state.adminSub = b.dataset.asub; renderAdmin(); }; });

  if (state.adminSub === 'Torneo') enlazarAdminTorneo();
  else if (state.adminSub === 'Equipos') enlazarAdminEquipos();
  else if (state.adminSub === 'Fixture') enlazarAdminFixture();
  else if (state.adminSub === 'Fichajes') enlazarAdminFichajes();
  else if (state.adminSub === 'Usuarios') enlazarAdminUsuarios();
  else enlazarAdminEnVivo();
}

/* ==================== 1. TORNEO Y BONOS ==================== */
function htmlAdminTorneo() {
  const t = state.adminData.torneo;
  const torneos = state.adminData.torneos || [];
  const users = state.adminData.usuarios || [];
  const bonos = state.adminData.bonos || [];
  const enCero = users.filter((u) => Number(u.saldo) <= 0.01).length;

  return `
    <div class="card stack">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div>
          <h2 style="margin:0;font-size:15px">Torneos de Kchorros FC (${torneos.length})</h2>
          <p class="screen-sub" style="margin:2px 0 0">Crea nuevas ediciones manteniendo intacto el historial y las tablas de torneos pasados.</p>
        </div>
      </div>
      <div class="stack" style="gap:6px">
        ${torneos.map((tr) => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;flex-wrap:wrap">
            <div>
              <strong>${esc(tr.nombre)}</strong>
              <div style="font-size:12px;color:var(--muted)">Temporada ${esc(tr.temporada)} · ${esc(tr.estado)} · ${tr.partidos_finalizados}/${tr.total_partidos} partidos finalizados</div>
            </div>
            <div style="display:flex;gap:6px;align-items:center">
              ${tr.es_actual ? '<span class="badge b-fin">Por defecto</span>' : `<button type="button" class="btn btn-sm btn-card" data-set-torneo-act="${tr.id}">Poner activo</button>`}
            </div>
          </div>`).join('')}
      </div>
      <form id="f-new-torneo" class="grid-3" style="border-top:1px solid var(--border);padding-top:10px;align-items:end">
        <div class="field"><label class="label" for="nt-nom">Nuevo torneo</label><input id="nt-nom" name="nombre" class="input" placeholder="Ej. 4to Torneo Intersecciones" required /></div>
        <div class="field"><label class="label" for="nt-temp">Temporada</label><input id="nt-temp" name="temporada" class="input" value="2027" required /></div>
        <button type="submit" class="btn btn-navy">Crear torneo</button>
      </form>
    </div>

    <form id="f-torneo" class="card stack">
      <h2 style="margin:0;font-size:15px">Configuración del torneo</h2>
      <div class="grid-2">
        <div class="field"><label class="label" for="t-nom">Nombre del torneo</label><input id="t-nom" name="nombre" class="input" value="${esc(t.nombre)}" required /></div>
        <div class="field"><label class="label" for="t-sub">Subtítulo</label><input id="t-sub" name="subtitulo" class="input" value="${esc(t.subtitulo)}" /></div>
      </div>
      <div class="grid-3">
        <div class="field"><label class="label" for="t-sal">Saldo inicial ($)</label><input id="t-sal" name="saldo_inicial" type="number" step="1" min="1" class="input num" value="${t.saldo_inicial}" required /></div>
        <div class="field"><label class="label" for="t-cup">Cupos clasificación</label><input id="t-cup" name="cupos_clasificacion" type="number" min="1" max="16" class="input num" value="${t.cupos_clasificacion}" required /></div>
        <div class="field"><label class="label" for="t-mar">Margen casa (%)</label><input id="t-mar" name="margen_pct" type="number" step="0.5" min="0" max="20" class="input num" value="${(Number(t.margen_casa) * 100).toFixed(1)}" required /></div>
      </div>
      <div class="grid-2">
        <div class="field"><label class="label" for="t-dom">Dominio permitido</label><input id="t-dom" name="dominio_permitido" class="input" value="${esc(t.dominio_permitido)}" /></div>
        <div style="display:flex;flex-direction:column;justify-content:center;gap:8px;padding-top:12px">
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">
            <input type="checkbox" name="solo_dominio" ${t.solo_dominio ? 'checked' : ''} /> Restringir solo a ese dominio
          </label>
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">
            <input type="checkbox" name="registros_abiertos" ${t.registros_abiertos ? 'checked' : ''} /> Permitir nuevos registros
          </label>
        </div>
      </div>
      <button type="submit" class="btn btn-orange">Guardar configuración</button>
    </form>

    <form id="f-bono" class="card stack">
      <h2 style="margin:0;font-size:15px">Otorgar bono de saldo virtual</h2>
      <p class="screen-sub" style="margin:0">Por si alguien se queda en $ 0.00 (actualmente ${enCero} usuario(s) en cero) o quieres dar un bono por fecha especial.</p>
      <div class="grid-2">
        <div class="field">
          <label class="label" for="b-alc">Destinatarios</label>
          <select id="b-alc" name="alcance" class="select">
            <option value="en_cero">Solo usuarios en $ 0.00 (${enCero})</option>
            <option value="todos">Todos los participantes (${users.length})</option>
            <option value="usuario">Un participante específico</option>
          </select>
        </div>
        <div class="field">
          <label class="label" for="b-mon">Monto del bono ($)</label>
          <input id="b-mon" name="monto" type="number" step="1" min="1" class="input num" value="20" required />
        </div>
      </div>
      <div id="b-usr-wrap" class="field hidden">
        <label class="label" for="b-usr">Elegir usuario</label>
        <select id="b-usr" name="user_id" class="select">
          ${users.map((u) => `<option value="${u.id}">${esc(u.nombre)} (${esc(u.correo)} · ${fmtMoney(u.saldo)})</option>`).join('')}
        </select>
      </div>
      <div class="field"><label class="label" for="b-mot">Motivo</label><input id="b-mot" name="motivo" class="input" value="Bono de rescate del administrador" /></div>
      <button type="submit" class="btn btn-green">Acreditar bono ahora</button>
      ${bonos.length ? `
        <div style="font-size:12px;color:var(--muted);border-top:1px solid var(--border);padding-top:8px">
          <strong>Últimos bonos:</strong>
          ${bonos.slice(0, 5).map((b) => `<div class="num">${esc(b.creado)} · +${fmtMoney(b.monto)} → ${esc(b.destino)} (${esc(b.motivo)})</div>`).join('')}
        </div>` : ''}
    </form>

    <div class="card stack">
      <h2 style="margin:0;font-size:15px">Reembolsar tickets pendientes (sin borrar partidos ni usuarios)</h2>
      <p class="screen-sub" style="margin:0">Útil si actualizaste cuotas o reglas antes de iniciar y quieres devolver el saldo de todos los tickets abiertos para que vuelvan a apostar.</p>
      <button type="button" id="btn-refund-all-pend" class="btn btn-card">Reembolsar todos los tickets pendientes</button>
    </div>

    <div class="card stack">
      <h2 style="margin:0;font-size:15px;color:var(--red)">Zona de reinicio (antes de iniciar el torneo real)</h2>
      <p class="screen-sub" style="margin:0">Borra partidos, tickets y usuarios demo, manteniendo tus equipos/jugadores y tu cuenta Admin con saldo inicial.</p>
      <button type="button" id="btn-reset-prod" class="btn btn-red">Reiniciar torneo para producción</button>
    </div>`;
}

function enlazarAdminTorneo() {
  $('#f-torneo').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      await api('/admin/torneo', {
        method: 'PUT',
        body: {
          nombre: f.nombre.value,
          subtitulo: f.subtitulo.value,
          saldo_inicial: Number(f.saldo_inicial.value),
          dominio_permitido: f.dominio_permitido.value,
          solo_dominio: f.solo_dominio.checked,
          registros_abiertos: f.registros_abiertos.checked,
          cupos_clasificacion: Number(f.cupos_clasificacion.value),
          margen_casa: Number(f.margen_pct.value) / 100.0,
        },
      });
      toast('Configuración guardada');
      state.adminData = await api('/admin/resumen');
      await cargarTodo();
    } catch (ex) { toast(ex.message, 'err'); }
  };

  $('#b-alc').onchange = (e) => {
    $('#b-usr-wrap').classList.toggle('hidden', e.target.value !== 'usuario');
  };

  $('#f-bono').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      const r = await api('/admin/bonos', {
        method: 'POST',
        body: {
          alcance: f.alcance.value,
          user_id: f.alcance.value === 'usuario' ? Number(f.user_id.value) : null,
          monto: Number(f.monto.value),
          motivo: f.motivo.value,
        },
      });
      toast(`Bono acreditado a ${r.beneficiados} usuario(s): ${r.destino}`);
      state.adminData = await api('/admin/resumen');
      await cargarTodo();
    } catch (ex) { toast(ex.message, 'err'); }
  };

  const fNt = $('#f-new-torneo');
  if (fNt) {
    fNt.onsubmit = async (e) => {
      e.preventDefault();
      try {
        const nt = await api('/admin/torneos', {
          method: 'POST',
          body: { nombre: fNt.nombre.value.trim(), temporada: fNt.temporada.value.trim(), estado: 'Activo', cupos_clasificacion: 4, es_actual: true },
        });
        state.torneoId = nt.id;
        state.transferData = null;
        toast(`Torneo creado: ${nt.nombre}`);
        state.adminData = await api('/admin/resumen');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  }
  $$('[data-set-torneo-act]').forEach((b) => {
    b.onclick = async () => {
      const tr = (state.adminData.torneos || []).find((x) => x.id === Number(b.dataset.setTorneoAct));
      if (!tr) return;
      try {
        await api(`/admin/torneos/${tr.id}`, {
          method: 'PUT',
          body: { nombre: tr.nombre, temporada: tr.temporada, estado: 'Activo', cupos_clasificacion: tr.cupos_clasificacion || 4, es_actual: true },
        });
        state.torneoId = tr.id;
        state.transferData = null;
        toast(`Torneo activo cambiado a ${tr.nombre}`);
        state.adminData = await api('/admin/resumen');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  });

  $('#btn-refund-all-pend').onclick = async () => {
    if (!confirm('¿Reembolsar TODOS los tickets pendientes del torneo? Cada usuario recibirá de vuelta su saldo apostado y los partidos seguirán abiertos.')) return;
    try {
      const r = await api('/admin/tickets/reembolsar-pendientes', { method: 'POST' });
      toast(`Reembolso completado · ${r.tickets_reembolsados} ticket(s) revertidos (${fmtMoney(r.monto_reembolsado)})`);
      state.adminData = await api('/admin/resumen');
      await cargarTodo();
    } catch (ex) { toast(ex.message, 'err'); }
  };

  $('#btn-reset-prod').onclick = async () => {
    if (!confirm('¿Limpiar todos los partidos, tickets y usuarios demo para empezar el torneo real?')) return;
    await api('/admin/reiniciar-produccion', { method: 'POST' });
    toast('Torneo reiniciado en limpio');
    state.adminData = await api('/admin/resumen');
    await cargarTodo();
  };
}

/* ==================== 2. EQUIPOS Y JUGADORES ==================== */
function htmlAdminEquipos() {
  const eqs = state.adminData.equipos || [];
  return `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div>
          <h2 style="margin:0;font-size:15px">Equipos registrados (${eqs.length})</h2>
          <p class="screen-sub" style="margin:2px 0 0">Puedes armar ligas de 4, 6, 8, 10 o más equipos y definir la posición de cada jugador</p>
        </div>
        <button type="button" id="btn-new-eq" class="btn btn-orange btn-sm">${svgIcon('plus', 'ic-sm')}<span>Nuevo equipo</span></button>
      </div>
    </div>

    ${eqs.map((e) => `
      <div class="card stack">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
          <div style="display:flex;align-items:center;gap:10px">
            ${escudoSVG(e, true)}
            <div>
              <strong>${esc(e.nombre)}</strong>
              <div style="font-size:12px;color:var(--muted)">${esc(e.abreviatura)} · ${(e.jugadores || []).length} jugadores</div>
            </div>
          </div>
          <div style="display:flex;gap:6px">
            <button type="button" class="btn btn-sm btn-card" data-edit-eq="${e.id}" aria-label="Editar equipo">${svgIcon('edit', 'ic-sm')}</button>
            <button type="button" class="btn btn-sm btn-red" data-del-eq="${e.id}" aria-label="Eliminar equipo">${svgIcon('trash', 'ic-sm')}</button>
          </div>
        </div>
        <div style="border-top:1px solid var(--border);padding-top:8px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <span class="label">Jugadores (para mercado Anotador y Goleadores)</span>
            <button type="button" class="btn btn-sm btn-card" data-add-jug="${e.id}">${svgIcon('plus', 'ic-sm')}<span>Jugador</span></button>
          </div>
          <div class="stack" style="gap:6px">
            ${(e.jugadores || []).map((j) => `
              <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 8px;background:var(--bg);border-radius:8px;border:1px solid var(--border)">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  ${j.dorsal ? `<span class="player-dorsal num">#${j.dorsal}</span>` : ''}
                  <span class="fw-600">${esc(j.nombre)}</span>
                  <span class="badge b-open">${esc(j.posicion)}</span>
                  ${j.es_capitan ? '<span class="pill-cap">C</span>' : ''}
                </div>
                <div style="display:flex;align-items:center;gap:6px">
                  <span class="num t-gold" style="font-size:12px">Base ${fmtOdd(j.cuota_base)}</span>
                  <button type="button" class="btn btn-sm btn-card" data-edit-jug="${j.id}" data-eid="${e.id}" aria-label="Editar jugador">${svgIcon('edit', 'ic-sm')}</button>
                  <button type="button" class="btn btn-sm btn-red" data-del-jug="${j.id}" data-jnom="${esc(j.nombre)}" aria-label="Eliminar jugador">${svgIcon('trash', 'ic-sm')}</button>
                </div>
              </div>`).join('') || '<div style="font-size:12px;color:var(--muted)">Sin jugadores aún.</div>'}
          </div>
        </div>
      </div>`).join('')}

    ${(state.adminData.agentes_libres || []).length ? `
      <div class="card stack">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:8px">
            <span class="pill-free">Libre</span>
            <strong>Agentes libres (${state.adminData.agentes_libres.length})</strong>
          </div>
          <button type="button" id="btn-add-free-eq" class="btn btn-sm btn-card">${svgIcon('plus', 'ic-sm')}<span>Agente libre</span></button>
        </div>
        <div class="stack" style="gap:6px">
          ${state.adminData.agentes_libres.map((j) => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 8px;background:var(--bg);border-radius:8px;border:1px solid var(--border)">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                ${j.dorsal ? `<span class="player-dorsal num">#${j.dorsal}</span>` : ''}
                <span class="fw-600">${esc(j.nombre)}</span>
                <span class="badge b-open">${esc(j.posicion)}</span>
              </div>
              <div style="display:flex;align-items:center;gap:6px">
                <button type="button" class="btn btn-sm btn-card" data-edit-free="${j.id}" aria-label="Editar jugador">${svgIcon('edit', 'ic-sm')}</button>
                <button type="button" class="btn btn-sm btn-red" data-del-jug="${j.id}" data-jnom="${esc(j.nombre)}" aria-label="Eliminar jugador">${svgIcon('trash', 'ic-sm')}</button>
              </div>
            </div>`).join('')}
        </div>
      </div>` : ''}`;
}

function enlazarAdminEquipos() {
  const eqs = state.adminData.equipos || [];
  $('#btn-new-eq').onclick = () => abrirModalEquipo(null);
  $$('[data-edit-eq]').forEach((b) => { b.onclick = () => abrirModalEquipo(eqs.find((x) => x.id === Number(b.dataset.editEq))); });
  $$('[data-del-eq]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('¿Eliminar este equipo? Sus jugadores pasarán a Agente libre y sus ofertas pendientes se anularán.')) return;
      await api(`/admin/equipos/${b.dataset.delEq}`, { method: 'DELETE' });
      toast('Equipo eliminado · Jugadores liberados');
      state.adminData = await api('/admin/resumen');
      await cargarTodo();
    };
  });
  $$('[data-add-jug]').forEach((b) => { b.onclick = () => abrirModalJugador(Number(b.dataset.addJug), null); });
  $$('[data-edit-jug]').forEach((b) => {
    b.onclick = () => {
      const e = eqs.find((x) => x.id === Number(b.dataset.eid));
      const j = e?.jugadores.find((x) => x.id === Number(b.dataset.editJug));
      if (j) abrirModalJugador(e.id, j);
    };
  });
  const libres = state.adminData.agentes_libres || [];
  if ($('#btn-add-free-eq')) $('#btn-add-free-eq').onclick = () => abrirModalJugador(null, null);
  $$('[data-edit-free]').forEach((b) => {
    b.onclick = () => {
      const j = libres.find((x) => x.id === Number(b.dataset.editFree));
      if (j) abrirModalJugador(null, j);
    };
  });
  $$('[data-del-jug]').forEach((b) => {
    b.onclick = async () => {
      const nom = b.dataset.jnom || 'este jugador';
      if (!confirm(`¿Eliminar permanentemente a ${nom}? Sus ofertas pendientes se anularán.`)) return;
      try {
        await api(`/admin/jugadores/${b.dataset.delJug}`, { method: 'DELETE' });
        toast('Jugador eliminado');
        state.adminData = await api('/admin/resumen');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  });
}

function abrirModalEquipo(eq) {
  const m = openModal({
    title: eq ? `Editar equipo: ${esc(eq.nombre)}` : 'Nuevo equipo',
    body: `
      <form id="f-eq" class="stack">
        <div style="display:flex;align-items:center;gap:14px">
          <div id="eq-preview">${escudoSVG(eq || { abreviatura: 'EQ', color: '#ff5a00' }, true)}</div>
          <div class="field" style="flex:1">
            <label class="label" for="e-nom">Nombre del equipo</label>
            <input id="e-nom" name="nombre" class="input" required value="${esc(eq?.nombre || '')}" placeholder="Ej. Base 24 FC" />
          </div>
        </div>
        <div class="grid-2">
          <div class="field"><label class="label" for="e-abr">Abreviatura (2–4 letras)</label><input id="e-abr" name="abreviatura" maxlength="4" class="input" required value="${esc(eq?.abreviatura || '')}" placeholder="B24" /></div>
          <div class="field"><label class="label" for="e-col">Color del escudo</label><input id="e-col" name="color" type="color" class="input" style="padding:4px" value="${esc(eq?.color || '#ff5a00')}" /></div>
        </div>
        <div class="grid-2">
          <div class="field"><label class="label" for="e-tit">Títulos ganados</label><input id="e-tit" name="titulos" type="number" min="0" max="99" class="input num" value="${eq?.titulos ?? 0}" /></div>
          <div class="field"><label class="label" for="e-lem">Lema del club (opcional)</label><input id="e-lem" name="lema" maxlength="120" class="input" value="${esc(eq?.lema || '')}" placeholder="Ej. Campeones Base 25" /></div>
        </div>
      </form>`,
    footer: `<button type="button" class="btn btn-card" data-close>Cancelar</button><button type="button" id="btn-save-eq" class="btn btn-orange">Guardar</button>`,
  });
  const f = $('#f-eq', m.el);
  const upPrev = () => { $('#eq-preview', m.el).innerHTML = escudoSVG({ nombre: f.nombre.value, abreviatura: f.abreviatura.value || f.nombre.value.slice(0, 3), color: f.color.value }, true); };
  f.nombre.oninput = upPrev; f.abreviatura.oninput = upPrev; f.color.oninput = upPrev;
  $('#btn-save-eq', m.el).onclick = async () => {
    if (!f.reportValidity()) return;
    try {
      await api(eq ? `/admin/equipos/${eq.id}` : '/admin/equipos', {
        method: eq ? 'PUT' : 'POST',
        body: { nombre: f.nombre.value, abreviatura: f.abreviatura.value, color: f.color.value, titulos: Number(f.titulos.value) || 0, lema: f.lema.value.trim() },
      });
      m.close();
      state.transferData = null;
      toast('Equipo guardado');
      state.adminData = await api('/admin/resumen');
      await cargarTodo();
    } catch (ex) { toast(ex.message, 'err'); }
  };
}

function abrirModalJugador(equipoId, jug) {
  const sugPos = { Delantero: 2.40, Mediocampista: 3.50, Defensa: 6.50, Arquero: 22.00 };
  const eqs = state.adminData?.equipos || state.adminFichajesData?.equipos || [];
  const eqInit = jug ? jug.equipo_id : equipoId;
  const posInit = ['Delantero', 'Mediocampista', 'Defensa', 'Arquero'].includes(jug?.posicion) ? jug.posicion : 'Mediocampista';
  const nivInit = ['Normal', 'Goleador', 'Muy goleador'].includes(jug?.nivel_goleador) ? jug.nivel_goleador : 'Normal';
  const m = openModal({
    title: jug ? 'Editar jugador' : (equipoId === null ? 'Nuevo agente libre' : 'Nuevo jugador'),
    body: `
      <form id="f-jug" class="stack">
        <div class="field"><label class="label" for="j-nom">Nombre completo</label><input id="j-nom" name="nombre" class="input" required value="${esc(jug?.nombre || '')}" placeholder="Ej. Luis Ramírez" /></div>
        <div class="grid-2">
          <div class="field">
            <label class="label" for="j-eq">Equipo</label>
            <select id="j-eq" name="equipo_id" class="select">
              <option value="" ${eqInit === null || eqInit === undefined ? 'selected' : ''}>Agente libre (sin equipo)</option>
              ${eqs.map((e) => `<option value="${e.id}" ${Number(eqInit) === e.id ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label class="label" for="j-pos">Posición (visible)</label>
            <select id="j-pos" name="posicion" class="select">
              ${['Delantero', 'Mediocampista', 'Defensa', 'Arquero'].map((p) => `<option ${posInit === p ? 'selected' : ''}>${p}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="grid-2">
          <div class="field">
            <label class="label" for="j-niv">Perfil goleador (interno, oculto)</label>
            <select id="j-niv" name="nivel_goleador" class="select">
              ${['Normal', 'Goleador', 'Muy goleador'].map((n) => `<option ${nivInit === n ? 'selected' : ''}>${n}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label class="label" for="j-cuo">Cuota base sugerida</label>
            <input id="j-cuo" name="cuota_base" type="number" step="0.05" min="1.05" max="65" class="input num" value="${jug?.cuota_base ?? 3.50}" />
          </div>
        </div>
        <div class="grid-2">
          <div class="field">
            <label class="label" for="j-vm">Valor de mercado ($ K)</label>
            <input id="j-vm" name="valor_mercado" type="number" step="5" min="0" max="99999" class="input num" value="${jug?.valor_mercado ?? 50}" />
          </div>
          <div class="field">
            <label class="label" for="j-cl">Cláusula ($ K, 0 = libre)</label>
            <input id="j-cl" name="clausula" type="number" step="5" min="0" max="99999" class="input num" value="${jug?.clausula ?? 0}" />
          </div>
        </div>
        <div class="field">
          <label class="label" for="j-bio">Perfil / nota deportiva (TransferKchorros)</label>
          <input id="j-bio" name="bio" maxlength="240" class="input" value="${esc(jug?.bio || '')}" placeholder="Ej. Zurdo, especialista en tiros libres" />
        </div>
      </form>`,
    footer: `<button type="button" class="btn btn-card" data-close>Cancelar</button><button type="button" id="btn-save-jug" class="btn btn-orange">Guardar</button>`,
  });
  const f = $('#f-jug', m.el);
  f.posicion.onchange = () => { f.cuota_base.value = sugPos[f.posicion.value] || 3.50; };
  $('#btn-save-jug', m.el).onclick = async () => {
    if (!f.reportValidity()) return;
    const eqVal = f.equipo_id.value === '' ? null : Number(f.equipo_id.value);
    try {
      await api(jug ? `/admin/jugadores/${jug.id}` : '/admin/jugadores', {
        method: jug ? 'PUT' : 'POST',
        body: {
          equipo_id: eqVal,
          nombre: f.nombre.value,
          posicion: f.posicion.value,
          nivel_goleador: f.nivel_goleador.value,
          dorsal: null,
          cuota_base: Number(f.cuota_base.value),
          valor_mercado: Number(f.valor_mercado.value) || 0,
          clausula: Number(f.clausula.value) || 0,
          bio: f.bio.value.trim(),
        },
      });
      m.close();
      state.transferData = null;
      toast('Jugador guardado');
      state.adminData = await api('/admin/resumen');
      await cargarTodo();
    } catch (ex) { toast(ex.message, 'err'); }
  };
}

/* ==================== 3. FIXTURE Y CUOTAS ==================== */
function htmlAdminFixture() {
  const eqs = state.adminData.equipos || [];
  const parts = state.data.partidos || [];
  return `
    <div class="grid-2">
      <form id="f-gen-fix" class="card stack">
        <h2 style="margin:0;font-size:15px">Generador automático Todos contra Todos</h2>
        <div class="field"><label class="label" for="g-ini">Fecha inicio (Jornada 1)</label><input id="g-ini" name="fecha_inicio" type="date" class="input num" value="${new Date().toISOString().slice(0, 10)}" /></div>
        <div class="field"><label class="label" for="g-can">Cancha por defecto</label><input id="g-can" name="cancha" class="input" value="Cancha Principal FISI" /></div>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px"><input type="checkbox" name="ida_y_vuelta" /> Ida y vuelta (doble ronda)</label>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px"><input type="checkbox" name="reemplazar_abiertos" /> Reemplazar partidos abiertos sin tickets</label>
        <button type="submit" class="btn btn-orange">Generar fixture (${eqs.length} equipos)</button>
      </form>

      <form id="f-new-part" class="card stack">
        <h2 style="margin:0;font-size:15px">Crear partido manual (Playoffs / Final)</h2>
        <div class="grid-2">
          <div class="field"><label class="label" for="p-loc">Local</label><select id="p-loc" name="local_id" class="select">${eqs.map((e) => `<option value="${e.id}">${esc(e.nombre)}</option>`).join('')}</select></div>
          <div class="field"><label class="label" for="p-vis">Visitante</label><select id="p-vis" name="visitante_id" class="select">${eqs.map((e, i) => `<option value="${e.id}" ${i === 1 ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></div>
        </div>
        <div class="grid-2">
          <div class="field"><label class="label" for="p-fas">Fase / Jornada</label><input id="p-fas" name="fase" class="input" value="Semifinal" /></div>
          <div class="field"><label class="label" for="p-jor">Nº orden</label><input id="p-jor" name="jornada" type="number" min="1" class="input num" value="10" /></div>
        </div>
        <div class="grid-2">
          <div class="field"><label class="label" for="p-fh">Fecha y hora</label><input id="p-fh" name="fecha_hora" type="datetime-local" class="input num" value="${new Date().toISOString().slice(0, 16)}" /></div>
          <div class="field"><label class="label" for="p-can">Cancha</label><input id="p-can" name="cancha" class="input" value="Cancha Principal FISI" /></div>
        </div>
        <button type="submit" class="btn btn-card">Agregar partido</button>
      </form>
    </div>

    <div class="card stack">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div>
          <h2 style="margin:0;font-size:15px">Partidos y Editor de Cuotas (${parts.length})</h2>
          <p class="screen-sub" style="margin:2px 0 0">Los partidos <strong>Auto-tabla</strong> se actualizan solos cada vez que liquidas un resultado (puestos, goles y goleadores).</p>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" id="btn-cierre-auto-all" class="btn btn-sm btn-card" title="Cerrar automáticamente cada partido al llegar su hora de inicio">Cierre auto por hora (todos)</button>
          <button type="button" id="btn-cierre-man-all" class="btn btn-sm btn-card" title="Solo cerrar manualmente desde En vivo">Cierre manual (todos)</button>
          <button type="button" id="btn-recalc-all" class="btn btn-sm btn-card">Recalcular todos los abiertos por tabla</button>
        </div>
      </div>
      ${parts.map((p) => `
        <div style="border-top:1px solid var(--border);padding-top:10px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <div>
            <div class="fw-600">${esc(p.fase)}: ${esc(p.local.nombre)} vs ${esc(p.visitante.nombre)}</div>
            <div style="font-size:12px;color:var(--muted)" class="num">
              ${fmtFechaHora(p.fecha_hora)} · ${esc(p.cancha)} · 1X2: ${fmtOdd(p.cuotas?.['1x2']?.['1'])} / ${fmtOdd(p.cuotas?.['1x2']?.['X'])} / ${fmtOdd(p.cuotas?.['1x2']?.['2'])}
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            ${p.estado === 'Abierto' ? `<span class="badge ${p.cierre_auto ? 'b-tu' : 'b-open'}">${p.cierre_auto ? 'Auto-hora' : 'Cierre manual'}</span>` : ''}
            ${p.estado === 'Abierto' ? `<span class="badge ${p.cuotas_manuales ? 'b-gold' : 'b-fin'}">${p.cuotas_manuales ? 'Manual' : 'Auto-tabla'}</span>` : ''}
            ${badgeEstadoPartido(p)}
            <button type="button" class="btn btn-sm btn-orange" data-edit-odds="${p.id}">Horario y Cuotas</button>
            <button type="button" class="btn btn-sm btn-red" data-del-part="${p.id}" aria-label="Eliminar partido">${svgIcon('trash', 'ic-sm')}</button>
          </div>
        </div>`).join('') || '<div class="empty-state">No hay partidos creados.</div>'}
    </div>`;
}

function enlazarAdminFixture() {
  $('#f-gen-fix').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      const r = await api('/admin/fixture/generar', {
        method: 'POST',
        body: {
          torneo_id: state.torneoId,
          ida_y_vuelta: f.ida_y_vuelta.checked,
          fecha_inicio: f.fecha_inicio.value || null,
          cancha: f.cancha.value,
          reemplazar_abiertos: f.reemplazar_abiertos.checked,
        },
      });
      toast(`Fixture generado: ${r.partidos_creados} partidos`);
      await cargarTodo();
    } catch (ex) { toast(ex.message, 'err'); }
  };

  $('#f-new-part').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      await api('/admin/partidos', {
        method: 'POST',
        body: {
          torneo_id: state.torneoId,
          local_id: Number(f.local_id.value),
          visitante_id: Number(f.visitante_id.value),
          fase: f.fase.value,
          jornada: Number(f.jornada.value),
          fecha_hora: f.fecha_hora.value,
          cancha: f.cancha.value,
        },
      });
      toast('Partido creado');
      await cargarTodo();
    } catch (ex) { toast(ex.message, 'err'); }
  };

  if ($('#btn-cierre-auto-all')) {
    $('#btn-cierre-auto-all').onclick = async () => {
      try {
        const r = await api('/admin/fixture/cierre-modo', { method: 'POST', body: { cierre_auto: true } });
        toast(`Cierre automático por hora activado en ${r.actualizados} partido(s)${r.cerrados_ahora ? ` · ${r.cerrados_ahora} cerrado(s) ahora` : ''}`);
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  }
  if ($('#btn-cierre-man-all')) {
    $('#btn-cierre-man-all').onclick = async () => {
      try {
        const r = await api('/admin/fixture/cierre-modo', { method: 'POST', body: { cierre_auto: false } });
        toast(`Cierre manual activado en ${r.actualizados} partido(s)`);
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  }
  if ($('#btn-recalc-all')) {
    $('#btn-recalc-all').onclick = async () => {
      try {
        const r = await api('/admin/fixture/recalcular-cuotas?forzar_manuales=true', { method: 'POST' });
        toast(`Cuotas actualizadas por tabla en ${r.partidos_actualizados} partido(s) abierto(s)`);
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  }

  $$('[data-edit-odds]').forEach((b) => {
    b.onclick = () => {
      const p = state.data.partidos.find((x) => x.id === Number(b.dataset.editOdds));
      if (p) abrirModalCuotas(p);
    };
  });

  $$('[data-del-part]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('¿Eliminar este partido?')) return;
      try {
        await api(`/admin/partidos/${b.dataset.delPart}`, { method: 'DELETE' });
        toast('Partido eliminado');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  });
}

function abrirModalCuotas(p) {
  let cuotas = JSON.parse(JSON.stringify(p.cuotas || {}));
  let autoAjustar1x2 = true;
  let unTiempo = Boolean(p.un_tiempo);
  let cierreAuto = Boolean(p.cierre_auto);
  const jugs = [...(p.jugadores_local || []), ...(p.jugadores_visitante || [])];
  const scLista = ['1-0', '2-0', '2-1', '3-0', '3-1', '3-2', '0-0', '1-1', '2-2', '3-3', '0-1', '0-2', '1-2', '0-3', '1-3', '2-3'];

  const m = openModal({
    title: `Cuotas y Horario · ${esc(p.local.abreviatura)} vs ${esc(p.visitante.abreviatura)}`,
    body: `<div id="odds-modal-body"></div>`,
    footer: `<button type="button" class="btn btn-card" data-close>Cerrar</button><button type="button" id="btn-save-odds" class="btn btn-orange">Guardar cambios</button>`,
  });

  const inpO = (mk, k, lbl) => `
    <div class="field">
      <label class="label">${esc(lbl)}</label>
      <input type="number" step="0.01" min="1.05" class="input num" style="min-height:38px"
             data-om="${mk}" data-ok="${k}" value="${fmtOdd((cuotas[mk] || {})[k] || 1.85)}" />
    </div>`;

  const pintar = () => {
    $('#odds-modal-body', m.el).innerHTML = `
      <div class="stack">
        <div class="grid-2">
          <div class="field"><label class="label">Fecha y hora</label><input id="ed-fh" type="datetime-local" class="input num" value="${esc((p.fecha_hora || '').slice(0, 16))}" /></div>
          <div class="field"><label class="label">Cancha</label><input id="ed-can" class="input" value="${esc(p.cancha)}" /></div>
        </div>
        <div class="grid-2">
          <div class="field">
            <label class="label">Formato del partido</label>
            <select id="ed-unt" class="select">
              <option value="0" ${!unTiempo ? 'selected' : ''}>2 tiempos (1T y 2T)</option>
              <option value="1" ${unTiempo ? 'selected' : ''}>1 solo tiempo</option>
            </select>
          </div>
          <div class="field">
            <label class="label">Cierre de apuestas</label>
            <select id="ed-cauto" class="select">
              <option value="0" ${!cierreAuto ? 'selected' : ''}>Manual (botón en En vivo)</option>
              <option value="1" ${cierreAuto ? 'selected' : ''}>Automático al llegar la hora (Lima)</option>
            </select>
          </div>
        </div>

        <div class="card" style="background:var(--bg)">
          <div class="fw-700" style="font-size:13px;margin-bottom:6px">Calculadora rápida estilo casa de apuestas (Margen ${(Number(state.data.torneo.margen_casa) * 100).toFixed(0)}%)</div>
          <p style="margin:0 0 8px;font-size:12px;color:var(--muted)">Base de equipos parejos o favorito: si cambias la cuota de <strong>1</strong>, <strong>X</strong> o <strong>2</strong> abajo (ej. pones Local = 1.50), todas las demás cuotas (+0.5/1.5/2.5 de cada equipo, primero en marcar, marcador exacto y goleadores) se ajustan solas.</p>
          <div class="grid-3">
            <div class="field"><label class="label">Favorito</label>
              <select id="bal-lado" class="select" style="min-height:38px">
                <option value="1">1 (${esc(p.local.abreviatura)})</option>
                <option value="2">2 (${esc(p.visitante.abreviatura)})</option>
                <option value="X">X (Empate)</option>
              </select>
            </div>
            <div class="field"><label class="label">Cuota fija</label><input id="bal-cuo" type="number" step="0.05" min="1.05" class="input num" style="min-height:38px" value="1.50" /></div>
            <div class="field"><label class="label">Goles esp.</label><input id="bal-gol" type="number" step="0.1" min="1.4" max="4.8" class="input num" style="min-height:38px" value="2.7" /></div>
          </div>
          <div class="grid-3" style="margin-top:8px">
            <button type="button" id="btn-balancear" class="btn btn-orange btn-sm">Balancear favorito</button>
            <button type="button" id="btn-parejo" class="btn btn-card btn-sm">Partido parejo (50/50)</button>
            <button type="button" id="btn-auto-tabla" class="btn btn-card btn-sm">Auto por tabla</button>
          </div>
          <label style="display:flex;align-items:center;gap:8px;font-size:12px;margin-top:10px;cursor:pointer">
            <input type="checkbox" id="chk-auto-1x2" ${autoAjustar1x2 ? 'checked' : ''} />
            <span><strong>Auto-ajustar todos los mercados</strong> cuando edite una cuota de 1, X o 2 directamente</span>
          </label>
        </div>

        <div><div class="mkt-title">Ganador (1 / X / 2) — Cambia cualquiera para recalcular todo el partido</div>
          <div class="grid-3">${inpO('1x2', '1', `1 · ${p.local.abreviatura}`)}${inpO('1x2', 'X', 'X · Empate')}${inpO('1x2', '2', `2 · ${p.visitante.abreviatura}`)}</div>
        </div>
        <div class="grid-2">
          <div><div class="mkt-title">Doble oportunidad</div>
            <div class="grid-3">${inpO('doble_oportunidad', '1X', '1X')}${inpO('doble_oportunidad', '12', '12')}${inpO('doble_oportunidad', 'X2', 'X2')}</div>
          </div>
          <div><div class="mkt-title">Primero en marcar</div>
            <div class="grid-3">${inpO('primer_gol', '1', `1 · ${p.local.abreviatura}`)}${inpO('primer_gol', 'ninguno', 'Sin goles')}${inpO('primer_gol', '2', `2 · ${p.visitante.abreviatura}`)}</div>
          </div>
        </div>
        <div><div class="mkt-title">Total de goles</div>
          <div class="grid-2">
            ${inpO('total_goles', 'mas_1_5', 'Más 1.5')}${inpO('total_goles', 'menos_1_5', 'Menos 1.5')}
            ${inpO('total_goles', 'mas_2_5', 'Más 2.5')}${inpO('total_goles', 'menos_2_5', 'Menos 2.5')}
            ${inpO('total_goles', 'mas_3_5', 'Más 3.5')}${inpO('total_goles', 'menos_3_5', 'Menos 3.5')}
          </div>
        </div>
        <div class="grid-2">
          <div><div class="mkt-title">Goles de ${esc(p.local.abreviatura)} (Tiempo completo)</div>
            <div class="grid-2">
              ${inpO('goles_local', 'mas_0_5', 'Más 0.5')}${inpO('goles_local', 'menos_0_5', 'Menos 0.5')}
              ${inpO('goles_local', 'mas_1_5', 'Más 1.5')}${inpO('goles_local', 'menos_1_5', 'Menos 1.5')}
              ${inpO('goles_local', 'mas_2_5', 'Más 2.5')}${inpO('goles_local', 'menos_2_5', 'Menos 2.5')}
            </div>
          </div>
          <div><div class="mkt-title">Goles de ${esc(p.visitante.abreviatura)} (Tiempo completo)</div>
            <div class="grid-2">
              ${inpO('goles_visitante', 'mas_0_5', 'Más 0.5')}${inpO('goles_visitante', 'menos_0_5', 'Menos 0.5')}
              ${inpO('goles_visitante', 'mas_1_5', 'Más 1.5')}${inpO('goles_visitante', 'menos_1_5', 'Menos 1.5')}
              ${inpO('goles_visitante', 'mas_2_5', 'Más 2.5')}${inpO('goles_visitante', 'menos_2_5', 'Menos 2.5')}
            </div>
          </div>
        </div>
        <div class="grid-3">
          <div><div class="mkt-title">Ambos anotan</div><div class="grid-2">${inpO('ambos_anotan', 'si', 'Sí')}${inpO('ambos_anotan', 'no', 'No')}</div></div>
          <div><div class="mkt-title">Par / Impar</div><div class="grid-2">${inpO('par_impar', 'par', 'Par')}${inpO('par_impar', 'impar', 'Impar')}</div></div>
          <div><div class="mkt-title">Habrá autogol</div><div class="grid-2">${inpO('autogol', 'si', 'Sí')}${inpO('autogol', 'no', 'No')}</div></div>
        </div>
        ${!unTiempo ? `
        <div class="grid-2">
          <div><div class="mkt-title">1er Tiempo</div>
            <div class="grid-2">${inpO('goles_1t', 'mas_0_5', '1T Más 0.5')}${inpO('goles_1t', 'menos_0_5', '1T Menos 0.5')}${inpO('goles_1t', 'mas_1_5', '1T Más 1.5')}${inpO('goles_1t', 'menos_1_5', '1T Menos 1.5')}</div>
          </div>
          <div><div class="mkt-title">2do Tiempo</div>
            <div class="grid-2">${inpO('goles_2t', 'mas_0_5', '2T Más 0.5')}${inpO('goles_2t', 'menos_0_5', '2T Menos 0.5')}${inpO('goles_2t', 'mas_1_5', '2T Más 1.5')}${inpO('goles_2t', 'menos_1_5', '2T Menos 1.5')}</div>
          </div>
        </div>` : ''}
        <div><div class="mkt-title">Marcador exacto</div>
          <div class="grid-3">
            ${scLista.map((sc) => inpO('marcador_exacto', sc, `Marcador ${sc}`)).join('')}
            ${inpO('marcador_exacto', 'otro', 'Otro resultado (4+)')}
          </div>
        </div>
        ${jugs.length ? `<div><div class="mkt-title">Anotador en cualquier momento</div>
          <div class="grid-2">${jugs.map((j) => inpO('anotador', String(j.id), `${j.nombre} (${j.posicion})`)).join('')}</div>
        </div>` : ''}
      </div>`;

    $('#chk-auto-1x2', m.el).onchange = (e) => {
      autoAjustar1x2 = e.target.checked;
    };
    $('#ed-unt', m.el).onchange = (e) => {
      unTiempo = e.target.value === '1';
      pintar();
    };
    $('#ed-cauto', m.el).onchange = (e) => {
      cierreAuto = e.target.value === '1';
    };

    $$('[data-om="1x2"]', m.el).forEach((inp) => {
      inp.onchange = async () => {
        if (!autoAjustar1x2) return;
        const lado = inp.dataset.ok;
        const val = Math.max(1.05, Number(inp.value) || 1.5);
        try {
          const r = await api(`/admin/partidos/${p.id}/balancear-cuotas`, {
            method: 'POST',
            body: {
              lado,
              cuota_fijada: val,
              goles_esperados: Number($('#bal-gol', m.el)?.value || 2.7),
            },
          });
          cuotas = r.cuotas;
          toast(`Todos los mercados se ajustaron a ${lado} = ${fmtOdd(val)}`);
          pintar();
        } catch (ex) { toast(ex.message, 'err'); }
      };
    });

    $('#btn-balancear', m.el).onclick = async () => {
      try {
        const r = await api(`/admin/partidos/${p.id}/balancear-cuotas`, {
          method: 'POST',
          body: {
            lado: $('#bal-lado', m.el).value,
            cuota_fijada: Number($('#bal-cuo', m.el).value),
            goles_esperados: Number($('#bal-gol', m.el).value),
          },
        });
        cuotas = r.cuotas;
        toast('Cuotas balanceadas con fórmula de casa de apuestas');
        pintar();
      } catch (ex) { toast(ex.message, 'err'); }
    };

    $('#btn-parejo', m.el).onclick = async () => {
      try {
        const r = await api(`/admin/partidos/${p.id}/balancear-cuotas`, {
          method: 'POST',
          body: {
            lado: 'parejo',
            cuota_fijada: 2.58,
            goles_esperados: Number($('#bal-gol', m.el).value || 2.7),
          },
        });
        cuotas = r.cuotas;
        toast('Cuotas restablecidas a partido parejo (equipos del mismo nivel)');
        pintar();
      } catch (ex) { toast(ex.message, 'err'); }
    };

    $('#btn-auto-tabla', m.el).onclick = async () => {
      try {
        const r = await api(`/admin/partidos/${p.id}/auto-cuotas`, { method: 'POST' });
        cuotas = r.cuotas;
        toast('Cuotas calculadas según tabla y goles');
        pintar();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  };

  pintar();

  $('#btn-save-odds', m.el).onclick = async () => {
    const nuevas = {};
    $$('[data-om]', m.el).forEach((inp) => {
      const mk = inp.dataset.om, k = inp.dataset.ok;
      if (!nuevas[mk]) nuevas[mk] = {};
      nuevas[mk][k] = Math.max(1.05, Number(inp.value) || 1.05);
    });
    try {
      await api(`/admin/partidos/${p.id}`, {
        method: 'PUT',
        body: { fecha_hora: $('#ed-fh', m.el).value, cancha: $('#ed-can', m.el).value, un_tiempo: unTiempo, cierre_auto: cierreAuto, cuotas: nuevas },
      });
      m.close();
      toast('Horario y cuotas actualizados');
      await cargarTodo();
    } catch (ex) { toast(ex.message, 'err'); }
  };
}

/* ==================== 4. EN VIVO Y LIQUIDACIÓN ATÓMICA ==================== */
function htmlAdminEnVivo() {
  const parts = state.data.partidos || [];
  if (!parts.length) return '<div class="card empty-state">No hay partidos en el fixture.</div>';
  if (!state.adminMatchId || !parts.some((x) => x.id === state.adminMatchId)) {
    const first = parts.find((x) => x.estado !== 'Finalizado') || parts[0];
    state.adminMatchId = first.id;
  }
  const p = parts.find((x) => x.id === state.adminMatchId);
  const golesMap = new Map((p.goleadores || []).map((g) => [g.jugador_id, g.cantidad]));
  const jugsLocal = p.jugadores_local || [];
  const jugsVis = p.jugadores_visitante || [];

  const renderCajaGoleadores = (equipo, listaJugs, lado, autogolesVal) => `
    <div class="card stack" style="background:var(--card);gap:8px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:7px">
          ${escudoSVG(equipo)}
          <strong>${esc(equipo.nombre)}</strong>
        </div>
        <span id="badge-sum-${lado}" class="badge b-open num">Asignados: 0 / 0</span>
      </div>
      <div class="stack" style="gap:6px">
        ${listaJugs.map((j) => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;background:var(--bg);border:1px solid var(--border);border-radius:8px">
            <div style="min-width:0">
              <div class="fw-600" style="font-size:12px">${esc(j.nombre)}</div>
              <div style="font-size:11px;color:var(--muted)">${esc(j.posicion)}</div>
            </div>
            <input type="number" min="0" max="15" class="input num" style="width:64px;min-height:36px;text-align:center"
                   data-gol-j="${j.id}" data-lado="${lado}" value="${golesMap.get(j.id) || 0}" aria-label="Goles de ${esc(j.nombre)}" />
          </div>`).join('') || '<div style="font-size:12px;color:var(--muted)">Sin jugadores registrados en este equipo.</div>'}
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;background:var(--card-2);border:1px dashed var(--border);border-radius:8px">
          <div style="min-width:0">
            <div class="fw-600" style="font-size:12px">Autogol a favor de ${esc(equipo.abreviatura)}</div>
            <div style="font-size:11px;color:var(--muted)">Anótalo si el rival metió gol en propia puerta (activa mercado "Habrá autogol: Sí")</div>
          </div>
          <input type="number" min="0" max="10" name="ag_${lado}" class="input num" style="width:64px;min-height:36px;text-align:center"
                 data-ag-lado="${lado}" value="${autogolesVal || 0}" aria-label="Autogoles a favor de ${esc(equipo.nombre)}" />
        </div>
      </div>
    </div>`;

  return `
    <div class="card stack">
      <div class="field">
        <label class="label" for="sel-part-live">1. Seleccionar partido</label>
        <select id="sel-part-live" class="select">
          ${parts.map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.fase)} · ${esc(x.local.nombre)} vs ${esc(x.visitante.nombre)} [${esc(x.estado)}]</option>`).join('')}
        </select>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <span class="fw-700">${esc(p.local.nombre)} vs ${esc(p.visitante.nombre)}</span>
        ${badgeEstadoPartido(p)}
      </div>

      <div class="card" style="background:var(--bg)">
        <div class="fw-700" style="font-size:13px;margin-bottom:8px">2. Control en vivo (cerrar apuestas al iniciar el partido)</div>
        <div class="grid-3">
          <div class="field"><label class="label" for="lv-min">Minuto / Tiempo</label><input id="lv-min" class="input" value="${esc(p.minuto || (p.un_tiempo ? "1'" : "1T 1'"))}" /></div>
          <div class="field"><label class="label" for="lv-gl">${esc(p.local.abreviatura)}</label><input id="lv-gl" type="number" min="0" class="input num" value="${p.goles_local ?? 0}" /></div>
          <div class="field"><label class="label" for="lv-gv">${esc(p.visitante.abreviatura)}</label><input id="lv-gv" type="number" min="0" class="input num" value="${p.goles_visitante ?? 0}" /></div>
        </div>
        <div class="grid-2" style="margin-top:8px">
          <button type="button" id="btn-cerrar-live" class="btn btn-orange">Cerrar apuestas (Poner EN VIVO)</button>
          ${p.estado !== 'Abierto' ? '<button type="button" id="btn-reabrir" class="btn btn-card">Reabrir partido (volver a Abierto)</button>' : ''}
        </div>
      </div>

      <form id="f-liquidar" class="card stack" style="background:var(--bg)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <div class="fw-700" style="font-size:13px">3. Resultado final, goleadores y liquidación atómica</div>
          <span class="badge b-open">${p.un_tiempo ? '1 solo tiempo' : '2 tiempos (1T y 2T)'}</span>
        </div>
        ${p.un_tiempo ? `
          <input type="hidden" name="g1l" value="0" />
          <input type="hidden" name="g1v" value="0" />
        ` : `
          <div class="grid-2">
            <div class="field"><label class="label" for="lq-1l">Goles 1T · ${esc(p.local.nombre)}</label><input id="lq-1l" name="g1l" type="number" min="0" class="input num" value="${p.goles_1t_local ?? 0}" required /></div>
            <div class="field"><label class="label" for="lq-1v">Goles 1T · ${esc(p.visitante.nombre)}</label><input id="lq-1v" name="g1v" type="number" min="0" class="input num" value="${p.goles_1t_visitante ?? 0}" required /></div>
          </div>`}
        <div class="grid-2">
          <div class="field"><label class="label" for="lq-fl">Goles Final · ${esc(p.local.nombre)}</label><input id="lq-fl" name="gfl" type="number" min="0" class="input num" value="${p.goles_local ?? 0}" required /></div>
          <div class="field"><label class="label" for="lq-fv">Goles Final · ${esc(p.visitante.nombre)}</label><input id="lq-fv" name="gfv" type="number" min="0" class="input num" value="${p.goles_visitante ?? 0}" required /></div>
        </div>

        <div class="field">
          <label class="label" for="lq-pg">Primero en marcar (para liquidar mercado "Primero en marcar")</label>
          <select id="lq-pg" name="primer_gol" class="select">
            <option value="1" ${p.primer_gol === '1' ? 'selected' : ''}>1 · ${esc(p.local.nombre)}</option>
            <option value="2" ${p.primer_gol === '2' ? 'selected' : ''}>2 · ${esc(p.visitante.nombre)}</option>
            <option value="ninguno" ${(!p.primer_gol || p.primer_gol === 'ninguno') ? 'selected' : ''}>Sin goles (0-0)</option>
            <option value="no_registrado" ${p.primer_gol === 'no_registrado' ? 'selected' : ''}>No registrado (anular mercado 1er gol)</option>
          </select>
          <div id="lq-pg-hint" style="font-size:11px;color:var(--muted);margin-top:3px"></div>
        </div>

        <label style="display:flex;align-items:flex-start;gap:8px;padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--card);cursor:pointer;font-size:12.5px">
          <input type="checkbox" id="lq-no-gol" name="goleadores_no_registrados" ${p.goleadores_no_registrados ? 'checked' : ''} style="margin-top:2px" />
          <span>
            <strong>Goleadores no registrados</strong>
            <span style="display:block;font-size:11.5px;color:var(--muted);margin-top:2px">Liquida solo con el marcador final. Si hubo goles, los mercados de Anotador y Autogol se anulan (se devuelve el monto o cuota 1.00 en combinadas).</span>
          </span>
        </label>

        ${p.llave_codigo ? `
          <div id="lq-pen-wrap" class="field hidden">
            <label class="label" for="lq-pen">Empate en eliminatoria: ¿quién ganó por penales?</label>
            <select id="lq-pen" name="ganador_penales_id" class="select">
              <option value="${p.local.id}" ${p.ganador_penales_id === p.local.id ? 'selected' : ''}>${esc(p.local.nombre)}</option>
              <option value="${p.visitante.id}" ${p.ganador_penales_id === p.visitante.id ? 'selected' : ''}>${esc(p.visitante.nombre)}</option>
            </select>
            <div style="font-size:11px;color:var(--muted);margin-top:3px">Solo define quién avanza en la llave; las apuestas 1X2 se liquidan por el marcador reglamentario.</div>
          </div>` : ''}

        <div id="lq-goleadores-wrap">
          <div class="label" style="margin-bottom:6px">Desglose de goles por equipo (la suma de jugadores + autogoles debe coincidir con los Goles Finales de cada equipo)</div>
          <div class="grid-2">
            ${renderCajaGoleadores(p.local, jugsLocal, 'local', p.autogoles_local)}
            ${renderCajaGoleadores(p.visitante, jugsVis, 'visitante', p.autogoles_visitante)}
          </div>
        </div>

        <div id="liq-validacion-msg" class="alert err hidden" style="font-size:12px"></div>

        <button type="submit" id="btn-submit-liquidar" class="btn btn-green">
          ${p.liquidado ? 'Corregir resultado y recalcular tickets' : 'Liquidar partido y pagar tickets'}
        </button>
      </form>

      <div class="grid-2">
        <button type="button" id="btn-refund-match-pend" class="btn btn-card">Reembolsar tickets pendientes de este partido</button>
        <button type="button" id="btn-anular-part" class="btn btn-red">Anular partido (reembolsar tickets afectados)</button>
      </div>
    </div>`;
}

function enlazarAdminEnVivo() {
  const sel = $('#sel-part-live');
  if (!sel) return;
  sel.onchange = (e) => { state.adminMatchId = Number(e.target.value); renderAdmin(); };
  const pid = state.adminMatchId;
  const p = (state.data.partidos || []).find((x) => x.id === pid);

  $('#btn-cerrar-live').onclick = async () => {
    try {
      await api(`/admin/partidos/${pid}/en-vivo`, {
        method: 'POST',
        body: { minuto: $('#lv-min').value, goles_local: Number($('#lv-gl').value), goles_visitante: Number($('#lv-gv').value) },
      });
      toast('Partido EN VIVO · Apuestas cerradas');
      await cargarTodo();
    } catch (ex) { toast(ex.message, 'err'); }
  };

  if ($('#btn-reabrir')) {
    $('#btn-reabrir').onclick = async () => {
      if (p?.liquidado && !confirm('¿Reiniciar este partido a Abierto? Se borrará el resultado, se revertirán los tickets a Pendiente y se ajustarán los saldos pagados.')) return;
      try {
        const r = await api(`/admin/partidos/${pid}/reabrir`, { method: 'POST' });
        toast(`Partido reabierto a Abierto${r.tickets_revertidos ? ` · ${r.tickets_revertidos} ticket(s) revertidos` : ''}`);
        state.adminData = await api('/admin/resumen');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  }

  const f = $('#f-liquidar');
  const esUnTiempo = Boolean(p?.un_tiempo);
  const validarGolesUI = (forzarCeroSiEquipoCero = false) => {
    const gfl = Math.max(0, Number(f.gfl.value) || 0);
    const gfv = Math.max(0, Number(f.gfv.value) || 0);
    const g1l = esUnTiempo ? gfl : Math.max(0, Number(f.g1l.value) || 0);
    const g1v = esUnTiempo ? gfv : Math.max(0, Number(f.g1v.value) || 0);

    // Deducción automática o selección manual de "Primero en marcar"
    const sinGoleadores = Boolean($('#lq-no-gol', f)?.checked);
    const selPg = $('#lq-pg', f);
    const hintPg = $('#lq-pg-hint', f);
    if (selPg && hintPg) {
      const opt1 = selPg.querySelector('option[value="1"]');
      const opt2 = selPg.querySelector('option[value="2"]');
      const optN = selPg.querySelector('option[value="ninguno"]');
      const optNR = selPg.querySelector('option[value="no_registrado"]');
      if (gfl === 0 && gfv === 0) {
        if (opt1) opt1.disabled = true;
        if (opt2) opt2.disabled = true;
        if (optN) optN.disabled = false;
        if (optNR) optNR.disabled = true;
        selPg.value = 'ninguno';
        selPg.disabled = true;
        hintPg.textContent = 'Deducido automáticamente del 0-0 → Sin goles.';
      } else if (gfl > 0 && gfv === 0) {
        if (opt1) opt1.disabled = false;
        if (opt2) opt2.disabled = true;
        if (optN) optN.disabled = true;
        if (optNR) optNR.disabled = true;
        selPg.value = '1';
        selPg.disabled = true;
        hintPg.textContent = `Deducido automáticamente: solo anotó ${p?.local?.nombre || 'Local'}.`;
      } else if (gfv > 0 && gfl === 0) {
        if (opt1) opt1.disabled = true;
        if (opt2) opt2.disabled = false;
        if (optN) optN.disabled = true;
        if (optNR) optNR.disabled = true;
        selPg.value = '2';
        selPg.disabled = true;
        hintPg.textContent = `Deducido automáticamente: solo anotó ${p?.visitante?.nombre || 'Visitante'}.`;
      } else if (!esUnTiempo && g1l > 0 && g1v === 0) {
        if (opt1) opt1.disabled = false;
        if (opt2) opt2.disabled = true;
        if (optN) optN.disabled = true;
        if (optNR) optNR.disabled = true;
        selPg.value = '1';
        selPg.disabled = true;
        hintPg.textContent = `Deducido automáticamente del 1T (${g1l}-${g1v}): abrió el marcador ${p?.local?.nombre || 'Local'}.`;
      } else if (!esUnTiempo && g1v > 0 && g1l === 0) {
        if (opt1) opt1.disabled = true;
        if (opt2) opt2.disabled = false;
        if (optN) optN.disabled = true;
        if (optNR) optNR.disabled = true;
        selPg.value = '2';
        selPg.disabled = true;
        hintPg.textContent = `Deducido automáticamente del 1T (${g1l}-${g1v}): abrió el marcador ${p?.visitante?.nombre || 'Visitante'}.`;
      } else {
        if (opt1) opt1.disabled = false;
        if (opt2) opt2.disabled = false;
        if (optN) optN.disabled = true;
        if (optNR) optNR.disabled = false;
        selPg.disabled = false;
        if (selPg.value === 'ninguno') selPg.value = sinGoleadores ? 'no_registrado' : '1';
        hintPg.textContent = esUnTiempo
          ? 'Ambos equipos anotaron: selecciona quién metió el primer gol o marca "No registrado".'
          : 'Ambos equipos anotaron en el mismo tiempo inicial: selecciona quién metió el primer gol o marca "No registrado".';
      }
    }

    const golWrap = $('#lq-goleadores-wrap', f);
    if (golWrap) golWrap.style.opacity = sinGoleadores ? '0.45' : '1';

    const actualizarLado = (lado, metaFinal) => {
      const inpsJ = $$(`[data-gol-j][data-lado="${lado}"]`, f);
      const inpAg = $(`[data-ag-lado="${lado}"]`, f);
      if ((metaFinal === 0 && forzarCeroSiEquipoCero) || sinGoleadores) {
        inpsJ.forEach((i) => { i.value = '0'; });
        if (inpAg) inpAg.value = '0';
      }
      inpsJ.forEach((i) => {
        i.disabled = sinGoleadores || metaFinal === 0;
        if (metaFinal === 0) i.value = '0';
      });
      if (inpAg) {
        inpAg.disabled = sinGoleadores || metaFinal === 0;
        if (metaFinal === 0) inpAg.value = '0';
      }
      const sumJ = inpsJ.reduce((acc, i) => acc + (Math.max(0, Number(i.value) || 0)), 0);
      const ag = inpAg ? Math.max(0, Number(inpAg.value) || 0) : 0;
      const tot = sumJ + ag;
      const badge = $(`#badge-sum-${lado}`, f);
      if (badge) {
        if (sinGoleadores) {
          badge.textContent = 'No registrado';
          badge.className = 'badge b-open';
          badge.style.textDecoration = 'none';
        } else {
          badge.textContent = `Asignados: ${tot} / ${metaFinal}`;
          badge.className = `badge num ${tot === metaFinal ? 'b-fin' : 'b-void'}`;
          badge.style.textDecoration = 'none';
        }
      }
      return tot;
    };

    const totL = actualizarLado('local', gfl);
    const totV = actualizarLado('visitante', gfv);

    const penWrap = $('#lq-pen-wrap', f);
    if (penWrap) penWrap.classList.toggle('hidden', gfl !== gfv);

    const errs = [];
    if (!esUnTiempo && (g1l > gfl || g1v > gfv)) {
      errs.push('Los goles del 1er tiempo no pueden ser mayores que los Goles Finales.');
    }
    if (!sinGoleadores && totL !== gfl) {
      errs.push(`${p?.local?.nombre || 'Local'}: asignaste ${totL} gol(es) entre jugadores/autogoles, pero el marcador final dice ${gfl}.`);
    }
    if (!sinGoleadores && totV !== gfv) {
      errs.push(`${p?.visitante?.nombre || 'Visitante'}: asignaste ${totV} gol(es) entre jugadores/autogoles, pero el marcador final dice ${gfv}.`);
    }

    const msgBox = $('#liq-validacion-msg', f);
    const btnSub = $('#btn-submit-liquidar', f);
    if (errs.length) {
      msgBox.innerHTML = errs.map((e) => `<div>• ${esc(e)}</div>`).join('');
      msgBox.classList.remove('hidden');
      btnSub.disabled = true;
    } else {
      msgBox.classList.add('hidden');
      btnSub.disabled = false;
    }
  };

  f.gfl.addEventListener('input', () => validarGolesUI(true));
  f.gfv.addEventListener('input', () => validarGolesUI(true));
  f.g1l.addEventListener('input', () => validarGolesUI(false));
  f.g1v.addEventListener('input', () => validarGolesUI(false));
  $$('[data-gol-j], [data-ag-lado]', f).forEach((inp) => {
    inp.addEventListener('input', () => validarGolesUI(false));
  });
  const chkNoGol = $('#lq-no-gol', f);
  if (chkNoGol) {
    chkNoGol.addEventListener('change', () => {
      const selPg = $('#lq-pg', f);
      if (chkNoGol.checked && selPg && !selPg.disabled) selPg.value = 'no_registrado';
      validarGolesUI(false);
    });
  }
  validarGolesUI(true);

  f.onsubmit = async (e) => {
    e.preventDefault();
    validarGolesUI(false);
    if ($('#btn-submit-liquidar', f).disabled) return;
    const sinGoleadores = Boolean($('#lq-no-gol', f)?.checked);
    const goles_jugadores = {};
    if (!sinGoleadores) {
      $$('[data-gol-j]', f).forEach((inp) => {
        const v = Number(inp.value) || 0;
        if (v > 0) goles_jugadores[inp.dataset.golJ] = v;
      });
    }
    const agL = sinGoleadores ? 0 : (Number($('[data-ag-lado="local"]', f)?.value) || 0);
    const agV = sinGoleadores ? 0 : (Number($('[data-ag-lado="visitante"]', f)?.value) || 0);
    const pgVal = $('#lq-pg', f)?.value || null;
    const penSel = $('#lq-pen', f);
    const penVal = (p?.llave_codigo && Number(f.gfl.value) === Number(f.gfv.value) && penSel) ? Number(penSel.value) : null;
    try {
      const r = await api(`/admin/partidos/${pid}/liquidar`, {
        method: 'POST',
        body: {
          goles_1t_local: Number(f.g1l.value),
          goles_1t_visitante: Number(f.g1v.value),
          goles_local: Number(f.gfl.value),
          goles_visitante: Number(f.gfv.value),
          autogoles_local: agL,
          autogoles_visitante: agV,
          primer_gol: pgVal,
          ganador_penales_id: penVal,
          goleadores_no_registrados: sinGoleadores,
          goles_jugadores,
        },
      });
      const extraRecalc = r.partidos_cuotas_recalculadas ? ` · ${r.partidos_cuotas_recalculadas} partido(s) futuros reajustados por tabla` : '';
      const extraKo = (r.llaves_generadas && r.llaves_generadas.length) ? ` · Llaves creadas: ${r.llaves_generadas.join(', ')}` : '';
      toast(`Partido liquidado · ${r.tickets_actualizados} ticket(s) actualizados${extraRecalc}${extraKo}`);
      state.adminData = await api('/admin/resumen');
      await cargarTodo();
    } catch (ex) { toast(ex.message, 'err'); }
  };

  $('#btn-refund-match-pend').onclick = async () => {
    if (!confirm('¿Reembolsar todos los tickets pendientes que incluyan este partido? El partido seguirá abierto y los usuarios recibirán su monto apostado.')) return;
    try {
      const r = await api(`/admin/partidos/${pid}/reembolsar-pendientes`, { method: 'POST' });
      toast(`Tickets pendientes revertidos · ${r.tickets_reembolsados} ticket(s) reembolsados (${fmtMoney(r.monto_reembolsado)})`);
      state.adminData = await api('/admin/resumen');
      await cargarTodo();
    } catch (ex) { toast(ex.message, 'err'); }
  };

  $('#btn-anular-part').onclick = async () => {
    if (!confirm('¿Anular este partido? Las apuestas simples se reembolsan y en combinadas esta pierna valdrá cuota 1.00.')) return;
    try {
      const r = await api(`/admin/partidos/${pid}/anular`, { method: 'POST' });
      toast(`Partido anulado · ${r.tickets_reembolsados} ticket(s) recalculados`);
      state.adminData = await api('/admin/resumen');
      await cargarTodo();
    } catch (ex) { toast(ex.message, 'err'); }
  };
}

/* ==================== 5. FICHAJES, CAPITANES, CUENTAS Y REVERSIÓN ==================== */
function htmlAdminFichajes() {
  const fd = state.adminFichajesData || {};
  const mkt = fd.mercado || {};
  const eqs = fd.equipos || [];
  const usrs = fd.usuarios || [];
  const jugs = fd.jugadores || [];
  const ofs = fd.ofertas || [];
  const movs = fd.movimientos || [];
  const eqMap = new Map(eqs.map((e) => [e.id, e]));
  const cierraVal = (mkt.cierra_en || '').slice(0, 16);

  return `
    <form id="f-mkt-cfg" class="card stack">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div>
          <h2 style="margin:0;font-size:15px">Configuración del Mercado de Fichajes</h2>
          <p class="screen-sub" style="margin:2px 0 0">Abre o cierra el mercado y ajusta los límites de plantilla, vigencia y enfriamiento.</p>
        </div>
        <span class="badge ${mkt.abierto ? 'b-fin' : 'b-void'}" style="text-decoration:none">
          ${mkt.abierto ? 'Abierto ahora' : 'Cerrado'}
        </span>
      </div>
      <div class="grid-2">
        <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:700;cursor:pointer;padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:#fafbfc">
          <input type="checkbox" name="abierto" ${mkt.abierto_manual ? 'checked' : ''} />
          <span>Mercado de fichajes abierto</span>
        </label>
        <div class="field">
          <label class="label" for="mc-cierra">Fecha y hora de cierre (opcional)</label>
          <input id="mc-cierra" name="cierra_en" type="datetime-local" class="input num" value="${esc(cierraVal)}" />
        </div>
      </div>
      <div class="grid-2">
        <div class="field">
          <label class="label" for="mc-min">Plantilla mínima</label>
          <input id="mc-min" name="plantilla_min" type="number" min="1" max="30" class="input num" value="${mkt.plantilla_min ?? 5}" required />
        </div>
        <div class="field">
          <label class="label" for="mc-max">Plantilla máxima</label>
          <input id="mc-max" name="plantilla_max" type="number" min="1" max="40" class="input num" value="${mkt.plantilla_max ?? 12}" required />
        </div>
      </div>
      <div class="grid-2">
        <div class="field">
          <label class="label" for="mc-exp">Vigencia de oferta (horas)</label>
          <input id="mc-exp" name="expira_horas" type="number" min="1" max="720" class="input num" value="${mkt.expira_horas ?? 48}" required />
        </div>
        <div class="field">
          <label class="label" for="mc-enf">Enfriamiento tras rechazo (horas)</label>
          <input id="mc-enf" name="enfriamiento_horas" type="number" min="0" max="720" class="input num" value="${mkt.enfriamiento_horas ?? 24}" required />
        </div>
      </div>
      <button type="submit" class="btn btn-orange">Guardar reglas del mercado</button>
    </form>

    <section class="card stack">
      <div>
        <h2 style="margin:0;font-size:15px">Capitanes por equipo (máximo 1 por equipo)</h2>
        <p class="screen-sub" style="margin:2px 0 0">Solo los capitanes con cuenta vinculada pueden enviar ofertas desde el Mercado de fichajes.</p>
      </div>
      <div class="stack" style="gap:8px">
        ${eqs.map((e) => {
          const jEq = jugs.filter((j) => j.equipo_id === e.id);
          const cap = jEq.find((j) => j.es_capitan);
          return `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:#fafbfc">
              <div style="display:flex;align-items:center;gap:8px">
                ${escudoSVG(e)}
                <div>
                  <div class="fw-700" style="font-size:13px">${esc(e.nombre)}</div>
                  <div style="font-size:11.5px;color:var(--muted)" class="num">${jEq.length}/${mkt.plantilla_max ?? 12} jugadores</div>
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <select class="select" style="width:auto;min-width:190px;min-height:38px" data-cap-sel="${e.id}">
                  <option value="">Sin capitán</option>
                  ${jEq.map((j) => `<option value="${j.id}" ${cap?.id === j.id ? 'selected' : ''}>${esc(j.nombre)}${j.usuario_id ? '' : ' (sin cuenta)'}</option>`).join('')}
                </select>
                <button type="button" class="btn btn-sm btn-card" data-cap-save="${e.id}">Guardar</button>
              </div>
            </div>`;
        }).join('') || '<div class="empty-state">No hay equipos registrados.</div>'}
      </div>
    </section>

    <section class="card stack">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div>
          <h2 style="margin:0;font-size:15px">Jugadores: vincular cuenta y mover equipo (${jugs.length})</h2>
          <p class="screen-sub" style="margin:2px 0 0">Vincula cada jugador con su cuenta registrada para recibir ofertas, o muévelo / libéralo directamente.</p>
        </div>
        <button type="button" id="btn-new-free-agent" class="btn btn-orange btn-sm">${svgIcon('plus', 'ic-sm')}<span>Nuevo agente libre</span></button>
      </div>
      <input id="inp-adm-jug-q" type="search" class="input" style="min-height:38px" placeholder="Filtrar jugador por nombre..." />
      <div id="adm-jug-list" class="stack" style="gap:8px">
        ${jugs.map((j) => {
          const eq = j.equipo_id ? eqMap.get(j.equipo_id) : null;
          return `
            <div class="adm-jug-item" data-jname="${esc(j.nombre.toLowerCase())}" style="border:1px solid var(--border);border-radius:10px;padding:10px;background:#fafbfc;display:flex;flex-direction:column;gap:8px">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
                  ${j.dorsal ? `<span class="player-dorsal num">#${j.dorsal}</span>` : ''}
                  <strong>${esc(j.nombre)}</strong>
                  <span class="badge b-open">${esc(j.posicion)}</span>
                  ${j.es_capitan ? '<span class="pill-cap">C</span>' : ''}
                  ${eq ? `<span style="font-size:12px;color:var(--muted)">· ${esc(eq.nombre)}</span>` : '<span class="pill-free">Libre</span>'}
                </div>
                <div style="display:flex;align-items:center;gap:6px">
                  <button type="button" class="btn btn-sm btn-card" data-adm-edit-j="${j.id}" aria-label="Editar jugador">${svgIcon('edit', 'ic-sm')}</button>
                  <button type="button" class="btn btn-sm btn-red" data-adm-del-j="${j.id}" data-jnom="${esc(j.nombre)}" aria-label="Eliminar jugador">${svgIcon('trash', 'ic-sm')}</button>
                </div>
              </div>
              <div class="grid-2" style="gap:8px">
                <div style="display:flex;gap:6px;align-items:center">
                  <select class="select" style="min-height:36px;font-size:12px" data-link-sel="${j.id}">
                    <option value="">Sin cuenta vinculada</option>
                    ${usrs.map((u) => `<option value="${u.id}" ${j.usuario_id === u.id ? 'selected' : ''}>${esc(u.nombre)} (${esc(u.correo)})</option>`).join('')}
                  </select>
                  <button type="button" class="btn btn-sm btn-card" data-link-save="${j.id}">Vincular</button>
                </div>
                <div style="display:flex;gap:6px;align-items:center">
                  <select class="select" style="min-height:36px;font-size:12px" data-move-sel="${j.id}">
                    <option value="" ${j.equipo_id === null ? 'selected' : ''}>Agente libre</option>
                    ${eqs.map((e) => `<option value="${e.id}" ${j.equipo_id === e.id ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}
                  </select>
                  <button type="button" class="btn btn-sm btn-orange" data-move-save="${j.id}">Mover</button>
                </div>
              </div>
            </div>`;
        }).join('') || '<div class="empty-state">No hay jugadores registrados.</div>'}
      </div>
    </section>

    <section class="card stack">
      <h2 style="margin:0;font-size:15px">Todas las ofertas del torneo (${ofs.length})</h2>
      ${ofs.length ? `
        <div class="stack" style="gap:8px">
          ${ofs.map((o) => `
            <div style="border:1px solid var(--border);border-radius:10px;padding:10px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
              <div>
                <div class="fw-700" style="font-size:13px">${esc(o.equipo_ofertante_nombre)} → ${esc(o.jugador_nombre)}</div>
                <div style="font-size:11.5px;color:var(--muted)">Origen: ${esc(o.equipo_origen_nombre)} · Cap. ${esc(o.capitan_nombre)} · <span class="num">${fmtFechaHora(o.creada_en)}</span></div>
                ${o.mensaje ? `<div style="font-size:11.5px;color:var(--text);margin-top:2px">«${esc(o.mensaje)}»</div>` : ''}
                ${o.motivo_rechazo ? `<div style="font-size:11.5px;color:#b91c1c;margin-top:2px">Rechazo: «${esc(o.motivo_rechazo)}»</div>` : ''}
              </div>
              <div style="display:flex;align-items:center;gap:8px">
                <span class="offer-st ${esc(o.estado)}">${esc(o.estado)}</span>
                ${o.estado === 'Pendiente' ? `<button type="button" class="btn btn-sm btn-red" data-adm-annul="${o.id}">Anular</button>` : ''}
              </div>
            </div>`).join('')}
        </div>` : `<div class="empty-state" style="padding:12px">Aún no se han enviado ofertas de fichaje.</div>`}
    </section>

    <section class="card stack">
      <div>
        <h2 style="margin:0;font-size:15px">Movimientos registrados (${movs.length})</h2>
        <p class="screen-sub" style="margin:2px 0 0">Puedes revertir un movimiento con Deshacer fichaje para devolver al jugador a su equipo anterior.</p>
      </div>
      ${movs.length ? `
        <div class="stack" style="gap:8px">
          ${movs.map((m) => `
            <div style="border:1px solid var(--border);border-radius:10px;padding:10px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;background:${m.revertido ? '#f9fafb' : '#fff'}">
              <div>
                <div class="fw-700" style="font-size:13px">${esc(m.jugador_nombre)}: <span class="t-muted">${esc(m.de_equipo_nombre)}</span> → ${esc(m.a_equipo_nombre)}</div>
                <div style="font-size:11.5px;color:var(--muted)" class="num">${esc(labelTipoMovimiento(m.tipo))} · ${fmtFechaHora(m.fecha)}${m.nota ? ` · ${esc(m.nota)}` : ''}</div>
              </div>
              <div style="display:flex;align-items:center;gap:6px">
                ${m.revertido ? '<span class="badge b-void">Revertido</span>' : ''}
                ${!m.revertido && m.tipo !== 'reversion' ? `
                  <button type="button" class="btn btn-sm btn-card" data-adm-undo="${m.id}">
                    ${svgIcon('undo', 'ic-sm')}<span>Deshacer fichaje</span>
                  </button>` : ''}
              </div>
            </div>`).join('')}
        </div>` : `<div class="empty-state" style="padding:12px">Sin movimientos registrados aún.</div>`}
    </section>`;
}

function enlazarAdminFichajes() {
  const fd = state.adminFichajesData || {};
  const jugsMap = new Map((fd.jugadores || []).map((j) => [j.id, j]));

  $('#f-mkt-cfg').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      await api('/admin/mercado/config', {
        method: 'PUT',
        body: {
          abierto: f.abierto.checked,
          cierra_en: f.cierra_en.value || null,
          plantilla_min: Number(f.plantilla_min.value),
          plantilla_max: Number(f.plantilla_max.value),
          expira_horas: Number(f.expira_horas.value),
          enfriamiento_horas: Number(f.enfriamiento_horas.value),
        },
      });
      toast('Reglas del mercado actualizadas');
      await cargarTodo();
    } catch (ex) { toast(ex.message, 'err'); }
  };

  $$('[data-cap-save]').forEach((b) => {
    b.onclick = async () => {
      const eid = Number(b.dataset.capSave);
      const sel = $(`[data-cap-sel="${eid}"]`);
      const jid = sel.value === '' ? null : Number(sel.value);
      try {
        await api(`/admin/equipos/${eid}/capitan`, { method: 'PUT', body: { jugador_id: jid } });
        toast('Capitán actualizado');
        state.adminData = await api('/admin/resumen');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  });

  if ($('#btn-new-free-agent')) {
    $('#btn-new-free-agent').onclick = () => abrirModalJugador(null, null);
  }

  if ($('#inp-adm-jug-q')) {
    $('#inp-adm-jug-q').oninput = (e) => {
      const q = e.target.value.trim().toLowerCase();
      $$('.adm-jug-item').forEach((it) => {
        it.classList.toggle('hidden', q !== '' && !(it.dataset.jname || '').includes(q));
      });
    };
  }

  $$('[data-adm-edit-j]').forEach((b) => {
    b.onclick = () => {
      const j = jugsMap.get(Number(b.dataset.admEditJ));
      if (j) abrirModalJugador(j.equipo_id, j);
    };
  });

  $$('[data-adm-del-j]').forEach((b) => {
    b.onclick = async () => {
      const nom = b.dataset.jnom || 'este jugador';
      if (!confirm(`¿Eliminar permanentemente a ${nom}? Sus ofertas pendientes se anularán.`)) return;
      try {
        await api(`/admin/jugadores/${b.dataset.admDelJ}`, { method: 'DELETE' });
        toast('Jugador eliminado');
        state.adminData = await api('/admin/resumen');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  });

  $$('[data-link-save]').forEach((b) => {
    b.onclick = async () => {
      const jid = Number(b.dataset.linkSave);
      const sel = $(`[data-link-sel="${jid}"]`);
      const uid = sel.value === '' ? null : Number(sel.value);
      try {
        await api(`/admin/jugadores/${jid}/vincular`, { method: 'PUT', body: { usuario_id: uid } });
        toast(uid ? 'Cuenta vinculada al jugador' : 'Cuenta desvinculada');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  });

  $$('[data-move-save]').forEach((b) => {
    b.onclick = async () => {
      const jid = Number(b.dataset.moveSave);
      const sel = $(`[data-move-sel="${jid}"]`);
      const dest = sel.value === '' ? null : Number(sel.value);
      try {
        await api(`/admin/jugadores/${jid}/mover`, {
          method: 'POST',
          body: { destino_equipo_id: dest, nota: '' },
        });
        toast(dest === null ? 'Jugador liberado como Agente libre' : 'Jugador movido de equipo');
        state.adminData = await api('/admin/resumen');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  });

  $$('[data-adm-annul]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('¿Anular esta oferta pendiente?')) return;
      try {
        await api(`/admin/ofertas/${b.dataset.admAnnul}/anular`, { method: 'POST' });
        toast('Oferta anulada');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  });

  $$('[data-adm-undo]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('¿Deshacer este fichaje y devolver al jugador a su equipo anterior?')) return;
      try {
        await api(`/admin/movimientos/${b.dataset.admUndo}/deshacer`, { method: 'POST' });
        toast('Fichaje revertido');
        state.adminData = await api('/admin/resumen');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  });
}

/* ==================== 6. USUARIOS Y ROLES ==================== */
function htmlAdminUsuarios() {
  const users = state.adminData?.usuarios || [];
  const adminsCnt = users.filter((u) => u.rol === 'admin').length;
  const capsCnt = users.filter((u) => u.es_capitan).length;
  const jugsCnt = users.filter((u) => u.jugador_id).length;

  return `
    <section class="card stack">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div>
          <h2 style="margin:0;font-size:15px">Usuarios registrados y asignación de roles (${users.length})</h2>
          <p class="screen-sub" style="margin:2px 0 0">
            Cada registro inicia como <strong>Usuario</strong> con ${fmtMoney(state.adminData?.torneo?.saldo_inicial || 100)} para apostar. Desde aquí designas administradores, capitanes o jugadores de equipo.
          </p>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <span class="badge b-tu num">${adminsCnt} Admin</span>
          <span class="pill-cap num">${capsCnt} Capitán(es)</span>
          <span class="badge b-fin num" style="text-decoration:none">${jugsCnt} Con ficha</span>
        </div>
      </div>

      <input id="inp-usr-search" type="search" class="input" style="min-height:38px" placeholder="Buscar por nombre o correo..." />

      <div class="stack" style="gap:8px">
        ${users.map((u) => {
          const esYo = u.id === state.data?.usuario?.id;
          let depBadge = '<span class="badge b-open">Solo participante</span>';
          if (u.jugador_id) {
            if (u.equipo_id) {
              depBadge = u.es_capitan
                ? `<span class="pill-cap">C · Capitán de ${esc(u.equipo_nombre)}</span>`
                : `<span class="badge b-fin" style="text-decoration:none">Jugador · ${esc(u.equipo_nombre)}</span>`;
            } else {
              depBadge = '<span class="pill-free">Agente libre</span>';
            }
          }
          return `
            <div class="adm-usr-row" data-usearch="${esc((u.nombre + ' ' + u.correo).toLowerCase())}"
                 style="border:1px solid var(--border);border-radius:10px;padding:10px 12px;background:#fafbfc;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
              <div style="min-width:0;flex:1">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  <strong style="font-size:13.5px">${esc(u.nombre)}</strong>
                  ${esYo ? '<span class="badge b-tu">Tú</span>' : ''}
                  <span class="badge ${u.rol === 'admin' ? 'b-gold' : 'b-open'}">${u.rol === 'admin' ? 'Administrador' : 'Usuario'}</span>
                  ${depBadge}
                </div>
                <div style="font-size:12px;color:var(--muted);margin-top:3px" class="num">
                  ${esc(u.correo)} · Saldo: <strong class="t-green">${fmtMoney(u.saldo)}</strong>
                  ${u.jugador_id ? ` · ${esc(u.posicion || '')}${u.dorsal ? ` #${u.dorsal}` : ''}` : ''}
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <button type="button" class="btn btn-sm btn-orange" data-edit-urol="${u.id}">Designar roles</button>
                ${!esYo ? `<button type="button" class="btn btn-sm btn-red" data-del-usr="${u.id}" data-unom="${esc(u.nombre)}" aria-label="Eliminar usuario">${svgIcon('trash', 'ic-sm')}<span>Eliminar</span></button>` : ''}
              </div>
            </div>`;
        }).join('') || '<div class="empty-state">Aún no hay usuarios registrados.</div>'}
      </div>
    </section>`;
}

function enlazarAdminUsuarios() {
  const users = state.adminData?.usuarios || [];
  const uMap = new Map(users.map((u) => [u.id, u]));

  if ($('#inp-usr-search')) {
    $('#inp-usr-search').oninput = (e) => {
      const q = e.target.value.trim().toLowerCase();
      $$('.adm-usr-row').forEach((row) => {
        row.classList.toggle('hidden', q !== '' && !(row.dataset.usearch || '').includes(q));
      });
    };
  }

  $$('[data-edit-urol]').forEach((b) => {
    b.onclick = () => {
      const u = uMap.get(Number(b.dataset.editUrol));
      if (u) abrirModalRolesUsuario(u);
    };
  });

  $$('[data-del-usr]').forEach((b) => {
    b.onclick = async () => {
      const nom = b.dataset.unom || 'este usuario';
      if (!confirm(`¿Eliminar permanentemente la cuenta de ${nom} y sus tickets? Esta acción no se puede deshacer.`)) return;
      try {
        await api(`/admin/usuarios/${b.dataset.delUsr}`, { method: 'DELETE' });
        toast('Usuario eliminado');
        state.adminData = await api('/admin/resumen');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  });
}

function abrirModalRolesUsuario(u) {
  const eqs = state.adminData?.equipos || [];
  const sinCuenta = state.adminData?.jugadores_sin_cuenta || [];
  const eqMap = new Map(eqs.map((e) => [e.id, e]));
  const esYo = u.id === state.data?.usuario?.id;

  let depInicial = 'ninguno';
  if (u.jugador_id) {
    if (u.equipo_id === null) depInicial = 'libre';
    else depInicial = u.es_capitan ? 'capitan' : 'jugador';
  }

  const m = openModal({
    title: `Designar roles · ${esc(u.nombre)}`,
    body: `
      <form id="f-urol" class="stack">
        <div style="font-size:12px;color:var(--muted);padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:#fafbfc">
          <div><strong>${esc(u.correo)}</strong> · Saldo: <strong class="t-green num">${fmtMoney(u.saldo)}</strong></div>
          <div style="margin-top:2px">Todos los usuarios (incluso administradores, capitanes y jugadores) pueden seguir apostando normalmente.</div>
        </div>

        <div class="field">
          <label class="label" for="ur-sis">1. Rol en la plataforma</label>
          <select id="ur-sis" name="rol_sistema" class="select" ${esYo ? 'disabled' : ''}>
            <option value="usuario" ${u.rol !== 'admin' ? 'selected' : ''}>Usuario (participa y apuesta)</option>
            <option value="admin" ${u.rol === 'admin' ? 'selected' : ''}>Administrador (puede confirmar resultados, fixture y roles)</option>
          </select>
          ${esYo ? '<div style="font-size:11px;color:var(--muted)">Tu propia cuenta mantiene Administrador para evitar bloqueo accidental.</div>' : ''}
        </div>

        <div class="field">
          <label class="label" for="ur-dep">2. Rol deportivo en el torneo</label>
          <select id="ur-dep" name="rol_deportivo" class="select">
            <option value="ninguno" ${depInicial === 'ninguno' ? 'selected' : ''}>Solo participante (sin ficha de jugador)</option>
            <option value="jugador" ${depInicial === 'jugador' ? 'selected' : ''}>Jugador de un equipo</option>
            <option value="capitan" ${depInicial === 'capitan' ? 'selected' : ''}>Capitán de un equipo (acceso a Mercado de fichajes)</option>
            <option value="libre" ${depInicial === 'libre' ? 'selected' : ''}>Agente libre (disponible para fichar)</option>
          </select>
        </div>

        <div id="ur-dep-fields" class="stack" style="gap:8px">
          <div id="ur-eq-wrap" class="field">
            <label class="label" for="ur-eq">Equipo</label>
            <select id="ur-eq" name="equipo_id" class="select">
              ${eqs.map((e) => `<option value="${e.id}" ${u.equipo_id === e.id ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label class="label" for="ur-pos">Posición</label>
            <select id="ur-pos" name="posicion" class="select">
              ${['Delantero', 'Mediocampista', 'Defensa', 'Arquero'].map((p) => `<option ${(u.posicion === p || (!['Delantero', 'Mediocampista', 'Defensa', 'Arquero'].includes(u.posicion) && p === 'Mediocampista')) ? 'selected' : ''}>${p}</option>`).join('')}
            </select>
          </div>
          ${(!u.jugador_id && sinCuenta.length) ? `
            <div class="field">
              <label class="label" for="ur-exj">Ficha de jugador a vincular</label>
              <select id="ur-exj" name="jugador_existente_id" class="select">
                <option value="">Crear nueva ficha con el nombre «${esc(u.nombre)}»</option>
                ${sinCuenta.map((j) => {
                  const eqNom = j.equipo_id ? (eqMap.get(j.equipo_id)?.nombre || 'Equipo') : 'Agente libre';
                  return `<option value="${j.id}">Vincular a: ${esc(j.nombre)} (${esc(eqNom)})</option>`;
                }).join('')}
              </select>
            </div>` : ''}
        </div>
      </form>`,
    footer: `<button type="button" class="btn btn-card" data-close>Cancelar</button><button type="button" id="btn-save-urol" class="btn btn-orange">Guardar roles</button>`,
  });

  const f = $('#f-urol', m.el);
  const sinMapa = new Map(sinCuenta.map((j) => [j.id, j]));
  const refrescar = () => {
    const dep = f.rol_deportivo.value;
    $('#ur-dep-fields', m.el).classList.toggle('hidden', dep === 'ninguno');
    $('#ur-eq-wrap', m.el).classList.toggle('hidden', dep === 'ninguno' || dep === 'libre');
  };
  f.rol_deportivo.onchange = refrescar;
  if ($('#ur-exj', m.el)) {
    $('#ur-exj', m.el).onchange = (e) => {
      const j = sinMapa.get(Number(e.target.value));
      if (j) {
        if (['Muy goleador', 'Goleador', 'Normal'].includes(j.posicion)) f.posicion.value = j.posicion;
        if (j.equipo_id) f.equipo_id.value = String(j.equipo_id);
      }
    };
  }
  refrescar();

  $('#btn-save-urol', m.el).onclick = async () => {
    const dep = f.rol_deportivo.value;
    const body = {
      rol_sistema: esYo ? 'admin' : f.rol_sistema.value,
      rol_deportivo: dep,
      equipo_id: (dep === 'jugador' || dep === 'capitan') ? Number(f.equipo_id.value) : null,
      posicion: f.posicion.value,
      dorsal: null,
      jugador_existente_id: $('#ur-exj', m.el)?.value ? Number($('#ur-exj', m.el).value) : null,
    };
    const btn = $('#btn-save-urol', m.el);
    btn.disabled = true;
    try {
      await api(`/admin/usuarios/${u.id}/asignacion`, { method: 'PUT', body });
      m.close();
      toast(`Roles actualizados para ${u.nombre}`);
      state.adminData = await api('/admin/resumen');
      await cargarTodo();
    } catch (ex) {
      toast(ex.message, 'err');
      btn.disabled = false;
    }
  };
}
