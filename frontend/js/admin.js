/* TorneoUNMSM — Panel Admin 100 % configurable: Torneo + Bonos, Equipos/Jugadores, Fixture/Cuotas y En Vivo/Liquidación */
'use strict';

async function renderAdmin() {
  if (state.data?.usuario?.rol !== 'admin') {
    $('#view').innerHTML = '<div class="alert err">Acceso restringido a administradores.</div>';
    return;
  }
  if (!state.adminData) state.adminData = await api('/admin/resumen');
  const subs = ['Torneo', 'Equipos', 'Fixture', 'En vivo'];

  let body = '';
  if (state.adminSub === 'Torneo') body = htmlAdminTorneo();
  else if (state.adminSub === 'Equipos') body = htmlAdminEquipos();
  else if (state.adminSub === 'Fixture') body = htmlAdminFixture();
  else body = htmlAdminEnVivo();

  $('#view').innerHTML = `
    <div class="screen-head">
      <div>
        <h1 class="screen-title">Panel Admin</h1>
        <p class="screen-sub">Todo editable sin tocar código · Cambios aplicados al instante</p>
      </div>
    </div>
    <div class="chips">
      ${subs.map((s) => `<button type="button" class="chip ${state.adminSub === s ? 'active' : ''}" data-asub="${s}">${s}</button>`).join('')}
    </div>
    <div class="stack">${body}</div>`;

  $$('[data-asub]').forEach((b) => { b.onclick = () => { state.adminSub = b.dataset.asub; renderAdmin(); }; });

  if (state.adminSub === 'Torneo') enlazarAdminTorneo();
  else if (state.adminSub === 'Equipos') enlazarAdminEquipos();
  else if (state.adminSub === 'Fixture') enlazarAdminFixture();
  else enlazarAdminEnVivo();
}

/* ==================== 1. TORNEO Y BONOS ==================== */
function htmlAdminTorneo() {
  const t = state.adminData.torneo;
  const users = state.adminData.usuarios || [];
  const bonos = state.adminData.bonos || [];
  const enCero = users.filter((u) => Number(u.saldo) <= 0.01).length;

  return `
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
                <div>
                  <span class="fw-600">${esc(j.nombre)}</span>
                  <span class="badge b-open" style="margin-left:6px">${esc(j.posicion)}</span>
                </div>
                <div style="display:flex;align-items:center;gap:6px">
                  <span class="num t-gold" style="font-size:12px">Base ${fmtOdd(j.cuota_base)}</span>
                  <button type="button" class="btn btn-sm btn-card" data-edit-jug="${j.id}" data-eid="${e.id}" aria-label="Editar jugador">${svgIcon('edit', 'ic-sm')}</button>
                  <button type="button" class="btn btn-sm btn-red" data-del-jug="${j.id}" aria-label="Eliminar jugador">${svgIcon('trash', 'ic-sm')}</button>
                </div>
              </div>`).join('') || '<div style="font-size:12px;color:var(--muted)">Sin jugadores aún.</div>'}
          </div>
        </div>
      </div>`).join('')}`;
}

function enlazarAdminEquipos() {
  const eqs = state.adminData.equipos || [];
  $('#btn-new-eq').onclick = () => abrirModalEquipo(null);
  $$('[data-edit-eq]').forEach((b) => { b.onclick = () => abrirModalEquipo(eqs.find((x) => x.id === Number(b.dataset.editEq))); });
  $$('[data-del-eq]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('¿Eliminar este equipo y sus jugadores/partidos asociados?')) return;
      await api(`/admin/equipos/${b.dataset.delEq}`, { method: 'DELETE' });
      toast('Equipo eliminado');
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
  $$('[data-del-jug]').forEach((b) => {
    b.onclick = async () => {
      await api(`/admin/jugadores/${b.dataset.delJug}`, { method: 'DELETE' });
      toast('Jugador eliminado');
      state.adminData = await api('/admin/resumen');
      await cargarTodo();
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
        body: { nombre: f.nombre.value, abreviatura: f.abreviatura.value, color: f.color.value },
      });
      m.close();
      toast('Equipo guardado');
      state.adminData = await api('/admin/resumen');
      await cargarTodo();
    } catch (ex) { toast(ex.message, 'err'); }
  };
}

function abrirModalJugador(equipoId, jug) {
  const sugPos = { Delantero: 2.20, Mediocampista: 3.10, Defensa: 5.50, Arquero: 18.00 };
  const m = openModal({
    title: jug ? 'Editar jugador' : 'Nuevo jugador',
    body: `
      <form id="f-jug" class="stack">
        <div class="field"><label class="label" for="j-nom">Nombre completo</label><input id="j-nom" name="nombre" class="input" required value="${esc(jug?.nombre || '')}" placeholder="Ej. Luis Ramírez" /></div>
        <div class="grid-2">
          <div class="field">
            <label class="label" for="j-pos">Posición</label>
            <select id="j-pos" name="posicion" class="select">
              ${['Delantero', 'Mediocampista', 'Defensa', 'Arquero'].map((p) => `<option ${jug?.posicion === p ? 'selected' : ''}>${p}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label class="label" for="j-cuo">Cuota base sugerida (editable)</label>
            <input id="j-cuo" name="cuota_base" type="number" step="0.05" min="1.05" max="35" class="input num" value="${jug?.cuota_base ?? 3.10}" />
          </div>
        </div>
      </form>`,
    footer: `<button type="button" class="btn btn-card" data-close>Cancelar</button><button type="button" id="btn-save-jug" class="btn btn-orange">Guardar</button>`,
  });
  const f = $('#f-jug', m.el);
  f.posicion.onchange = () => { f.cuota_base.value = sugPos[f.posicion.value] || 3.00; };
  $('#btn-save-jug', m.el).onclick = async () => {
    if (!f.reportValidity()) return;
    try {
      await api(jug ? `/admin/jugadores/${jug.id}` : '/admin/jugadores', {
        method: jug ? 'PUT' : 'POST',
        body: { equipo_id: equipoId, nombre: f.nombre.value, posicion: f.posicion.value, cuota_base: Number(f.cuota_base.value) },
      });
      m.close();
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
        <button type="button" id="btn-recalc-all" class="btn btn-sm btn-card">Recalcular todos los abiertos por tabla</button>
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
        <div class="grid-2">
          <div><div class="mkt-title">1er Tiempo</div>
            <div class="grid-2">${inpO('goles_1t', 'mas_0_5', '1T Más 0.5')}${inpO('goles_1t', 'menos_0_5', '1T Menos 0.5')}${inpO('goles_1t', 'mas_1_5', '1T Más 1.5')}${inpO('goles_1t', 'menos_1_5', '1T Menos 1.5')}</div>
          </div>
          <div><div class="mkt-title">2do Tiempo</div>
            <div class="grid-2">${inpO('goles_2t', 'mas_0_5', '2T Más 0.5')}${inpO('goles_2t', 'menos_0_5', '2T Menos 0.5')}${inpO('goles_2t', 'mas_1_5', '2T Más 1.5')}${inpO('goles_2t', 'menos_1_5', '2T Menos 1.5')}</div>
          </div>
        </div>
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
        body: { fecha_hora: $('#ed-fh', m.el).value, cancha: $('#ed-can', m.el).value, cuotas: nuevas },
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
          <div class="field"><label class="label" for="lv-min">Minuto / Tiempo</label><input id="lv-min" class="input" value="${esc(p.minuto || "1T 1'")}" /></div>
          <div class="field"><label class="label" for="lv-gl">${esc(p.local.abreviatura)}</label><input id="lv-gl" type="number" min="0" class="input num" value="${p.goles_local ?? 0}" /></div>
          <div class="field"><label class="label" for="lv-gv">${esc(p.visitante.abreviatura)}</label><input id="lv-gv" type="number" min="0" class="input num" value="${p.goles_visitante ?? 0}" /></div>
        </div>
        <div class="grid-2" style="margin-top:8px">
          <button type="button" id="btn-cerrar-live" class="btn btn-orange">Cerrar apuestas (Poner EN VIVO)</button>
          ${p.estado === 'En vivo' ? '<button type="button" id="btn-reabrir" class="btn btn-card">Reabrir apuestas</button>' : ''}
        </div>
      </div>

      <form id="f-liquidar" class="card stack" style="background:var(--bg)">
        <div class="fw-700" style="font-size:13px">3. Resultado final, goleadores y liquidación atómica</div>
        <div class="grid-2">
          <div class="field"><label class="label" for="lq-1l">Goles 1T · ${esc(p.local.nombre)}</label><input id="lq-1l" name="g1l" type="number" min="0" class="input num" value="${p.goles_1t_local ?? 0}" required /></div>
          <div class="field"><label class="label" for="lq-1v">Goles 1T · ${esc(p.visitante.nombre)}</label><input id="lq-1v" name="g1v" type="number" min="0" class="input num" value="${p.goles_1t_visitante ?? 0}" required /></div>
        </div>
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
          </select>
          <div id="lq-pg-hint" style="font-size:11px;color:var(--muted);margin-top:3px"></div>
        </div>

        <div>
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

      <button type="button" id="btn-anular-part" class="btn btn-red">Anular partido (reembolsar tickets afectados)</button>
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
      try {
        await api(`/admin/partidos/${pid}/reabrir`, { method: 'POST' });
        toast('Apuestas reabiertas');
        await cargarTodo();
      } catch (ex) { toast(ex.message, 'err'); }
    };
  }

  const f = $('#f-liquidar');
  const validarGolesUI = (forzarCeroSiEquipoCero = false) => {
    const g1l = Math.max(0, Number(f.g1l.value) || 0);
    const g1v = Math.max(0, Number(f.g1v.value) || 0);
    const gfl = Math.max(0, Number(f.gfl.value) || 0);
    const gfv = Math.max(0, Number(f.gfv.value) || 0);

    // Deducción automática o selección manual de "Primero en marcar"
    const selPg = $('#lq-pg', f);
    const hintPg = $('#lq-pg-hint', f);
    if (selPg && hintPg) {
      const opt1 = selPg.querySelector('option[value="1"]');
      const opt2 = selPg.querySelector('option[value="2"]');
      const optN = selPg.querySelector('option[value="ninguno"]');
      if (gfl === 0 && gfv === 0) {
        if (opt1) opt1.disabled = true;
        if (opt2) opt2.disabled = true;
        if (optN) optN.disabled = false;
        selPg.value = 'ninguno';
        selPg.disabled = true;
        hintPg.textContent = 'Deducido automáticamente del 0-0 → Sin goles.';
      } else if (gfl > 0 && gfv === 0) {
        if (opt1) opt1.disabled = false;
        if (opt2) opt2.disabled = true;
        if (optN) optN.disabled = true;
        selPg.value = '1';
        selPg.disabled = true;
        hintPg.textContent = `Deducido automáticamente: solo anotó ${p?.local?.nombre || 'Local'}.`;
      } else if (gfv > 0 && gfl === 0) {
        if (opt1) opt1.disabled = true;
        if (opt2) opt2.disabled = false;
        if (optN) optN.disabled = true;
        selPg.value = '2';
        selPg.disabled = true;
        hintPg.textContent = `Deducido automáticamente: solo anotó ${p?.visitante?.nombre || 'Visitante'}.`;
      } else if (g1l > 0 && g1v === 0) {
        if (opt1) opt1.disabled = false;
        if (opt2) opt2.disabled = true;
        if (optN) optN.disabled = true;
        selPg.value = '1';
        selPg.disabled = true;
        hintPg.textContent = `Deducido automáticamente del 1T (${g1l}-${g1v}): abrió el marcador ${p?.local?.nombre || 'Local'}.`;
      } else if (g1v > 0 && g1l === 0) {
        if (opt1) opt1.disabled = true;
        if (opt2) opt2.disabled = false;
        if (optN) optN.disabled = true;
        selPg.value = '2';
        selPg.disabled = true;
        hintPg.textContent = `Deducido automáticamente del 1T (${g1l}-${g1v}): abrió el marcador ${p?.visitante?.nombre || 'Visitante'}.`;
      } else {
        if (opt1) opt1.disabled = false;
        if (opt2) opt2.disabled = false;
        if (optN) optN.disabled = true;
        selPg.disabled = false;
        if (selPg.value === 'ninguno') selPg.value = '1';
        hintPg.textContent = 'Ambos equipos anotaron en el mismo tiempo inicial: selecciona quién metió el primer gol.';
      }
    }

    const actualizarLado = (lado, metaFinal) => {
      const inpsJ = $$(`[data-gol-j][data-lado="${lado}"]`, f);
      const inpAg = $(`[data-ag-lado="${lado}"]`, f);
      if (metaFinal === 0 && forzarCeroSiEquipoCero) {
        inpsJ.forEach((i) => { i.value = '0'; });
        if (inpAg) inpAg.value = '0';
      }
      inpsJ.forEach((i) => {
        i.disabled = metaFinal === 0;
        if (metaFinal === 0) i.value = '0';
      });
      if (inpAg) {
        inpAg.disabled = metaFinal === 0;
        if (metaFinal === 0) inpAg.value = '0';
      }
      const sumJ = inpsJ.reduce((acc, i) => acc + (Math.max(0, Number(i.value) || 0)), 0);
      const ag = inpAg ? Math.max(0, Number(inpAg.value) || 0) : 0;
      const tot = sumJ + ag;
      const badge = $(`#badge-sum-${lado}`, f);
      if (badge) {
        badge.textContent = `Asignados: ${tot} / ${metaFinal}`;
        badge.className = `badge num ${tot === metaFinal ? 'b-fin' : 'b-void'}`;
        badge.style.textDecoration = 'none';
      }
      return tot;
    };

    const totL = actualizarLado('local', gfl);
    const totV = actualizarLado('visitante', gfv);

    const errs = [];
    if (g1l > gfl || g1v > gfv) {
      errs.push('Los goles del 1er tiempo no pueden ser mayores que los Goles Finales.');
    }
    if (totL !== gfl) {
      errs.push(`${p?.local?.nombre || 'Local'}: asignaste ${totL} gol(es) entre jugadores/autogoles, pero el marcador final dice ${gfl}.`);
    }
    if (totV !== gfv) {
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
  validarGolesUI(true);

  f.onsubmit = async (e) => {
    e.preventDefault();
    validarGolesUI(false);
    if ($('#btn-submit-liquidar', f).disabled) return;
    const goles_jugadores = {};
    $$('[data-gol-j]', f).forEach((inp) => {
      const v = Number(inp.value) || 0;
      if (v > 0) goles_jugadores[inp.dataset.golJ] = v;
    });
    const agL = Number($('[data-ag-lado="local"]', f)?.value) || 0;
    const agV = Number($('[data-ag-lado="visitante"]', f)?.value) || 0;
    const pgVal = $('#lq-pg', f)?.value || null;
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
          goles_jugadores,
        },
      });
      const extraRecalc = r.partidos_cuotas_recalculadas ? ` · ${r.partidos_cuotas_recalculadas} partido(s) futuros reajustados por tabla` : '';
      toast(`Partido liquidado · ${r.tickets_actualizados} ticket(s) actualizados${extraRecalc}`);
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
