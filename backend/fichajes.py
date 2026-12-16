"""Plantillas de equipos, Mercado de fichajes, Ofertas, Movimientos, Notificaciones y Fotos de plantilla."""
from __future__ import annotations

import datetime as dt
import json
import sqlite3
from collections import defaultdict

from fastapi import HTTPException

from . import motor_cuotas

FMT_ISO = "%Y-%m-%dT%H:%M:%S"


def _ahora() -> dt.datetime:
    return dt.datetime.now().replace(microsecond=0)


def _ahora_str() -> str:
    return _ahora().strftime(FMT_ISO)


def _parse_dt(val: str | None) -> dt.datetime | None:
    if not val:
        return None
    s = val.strip().replace(" ", "T")
    for fmt in (FMT_ISO, "%Y-%m-%dT%H:%M", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
        try:
            return dt.datetime.strptime(s[:len(fmt) + 2], fmt)
        except ValueError:
            pass
    try:
        return dt.datetime.fromisoformat(s)
    except Exception:
        return None


def _tiempo_restante_texto(vence_en: str | None) -> str:
    dt_v = _parse_dt(vence_en)
    if not dt_v:
        return ""
    diff = int((dt_v - _ahora()).total_seconds())
    if diff <= 0:
        return "Expirada"
    horas = diff // 3600
    mins = (diff % 3600) // 60
    if horas >= 24:
        dias = horas // 24
        rem_h = horas % 24
        return f"{dias}d {rem_h}h"
    if horas > 0:
        return f"{horas}h {mins}m"
    return f"{max(1, mins)}m"


def obtener_mercado_config(conn: sqlite3.Connection) -> dict:
    row = conn.execute("SELECT * FROM mercado_config WHERE id=1").fetchone()
    if not row:
        return {
            "abierto": False,
            "abierto_manual": False,
            "cierra_en": None,
            "plantilla_min": 5,
            "plantilla_max": 12,
            "expira_horas": 48,
            "enfriamiento_horas": 24,
        }
    cfg = dict(row)
    abierto_manual = bool(cfg["abierto"])
    cierra_dt = _parse_dt(cfg.get("cierra_en"))
    abierto_eff = abierto_manual and (cierra_dt is None or _ahora() < cierra_dt)
    return {
        "abierto": abierto_eff,
        "abierto_manual": abierto_manual,
        "cierra_en": cfg.get("cierra_en") or None,
        "plantilla_min": int(cfg["plantilla_min"]),
        "plantilla_max": int(cfg["plantilla_max"]),
        "expira_horas": int(cfg["expira_horas"]),
        "enfriamiento_horas": int(cfg["enfriamiento_horas"]),
    }


def expirar_ofertas_vencidas(conn: sqlite3.Connection) -> int:
    """Marca como Expirada toda oferta activa (Pendiente o Pendiente_Club) cuyo vence_en ya pasó."""
    ahora_s = _ahora_str()
    vencidas = conn.execute(
        "SELECT id FROM ofertas_fichaje WHERE estado IN ('Pendiente', 'Pendiente_Club') AND vence_en <= ?",
        (ahora_s,),
    ).fetchall()
    if not vencidas:
        return 0
    for r in vencidas:
        conn.execute(
            "UPDATE ofertas_fichaje SET estado='Expirada', respondida_en=? WHERE id=?",
            (ahora_s, r["id"]),
        )
    return len(vencidas)


def crear_notificacion(
    conn: sqlite3.Connection,
    usuario_id: int | None,
    tipo: str,
    mensaje: str,
    referencia: str = "",
) -> None:
    if not usuario_id:
        return
    conn.execute(
        "INSERT INTO notificaciones (usuario_id, tipo, mensaje, referencia, fecha) VALUES (?,?,?,?,?)",
        (int(usuario_id), tipo, mensaje[:260], referencia[:80], _ahora_str()),
    )


def _capitan_usuario_de_equipo(conn: sqlite3.Connection, equipo_id: int | None) -> int | None:
    if not equipo_id:
        return None
    r = conn.execute(
        "SELECT usuario_id FROM jugadores WHERE equipo_id=? AND es_capitan=1 AND usuario_id IS NOT NULL LIMIT 1",
        (int(equipo_id),),
    ).fetchone()
    return int(r["usuario_id"]) if r else None


def _equipo_tiene_partido_en_vivo(conn: sqlite3.Connection, equipo_id: int | None, jugador_id: int | None = None) -> bool:
    if equipo_id is not None:
        r = conn.execute(
            "SELECT 1 FROM partidos WHERE estado='En vivo' AND (local_id=? OR visitante_id=?) LIMIT 1",
            (int(equipo_id), int(equipo_id)),
        ).fetchone()
        if r:
            return True
    if jugador_id is not None:
        vivos = conn.execute(
            "SELECT plantilla_local_json, plantilla_visitante_json FROM partidos WHERE estado='En vivo'"
        ).fetchall()
        for pv in vivos:
            for col in ("plantilla_local_json", "plantilla_visitante_json"):
                if not pv[col]:
                    continue
                try:
                    snap = json.loads(pv[col])
                    if any(int(j.get("id", -1)) == int(jugador_id) for j in snap):
                        return True
                except Exception:
                    pass
    return False


def _goles_por_jugador(conn: sqlite3.Connection) -> dict[int, int]:
    rows = conn.execute(
        """SELECT gp.jugador_id, SUM(gp.cantidad) AS goles
           FROM goles_partido gp
           JOIN partidos p ON p.id = gp.partido_id
           WHERE p.estado = 'Finalizado'
           GROUP BY gp.jugador_id"""
    ).fetchall()
    return {int(r["jugador_id"]): int(r["goles"] or 0) for r in rows}


def obtener_contexto_usuario_jugador(conn: sqlite3.Connection, user_id: int | None) -> dict:
    """Devuelve datos de rol de jugador/capitán y contadores de ofertas/notificaciones para el encabezado."""
    if not user_id:
        return {
            "jugador_id": None,
            "jugador_nombre": None,
            "equipo_id": None,
            "equipo_nombre": None,
            "es_capitan": False,
            "ofertas_pendientes": 0,
            "notificaciones_no_leidas": 0,
        }
    j = conn.execute(
        """SELECT j.id, j.nombre, j.equipo_id, j.es_capitan, e.nombre AS equipo_nombre
           FROM jugadores j
           LEFT JOIN equipos e ON e.id = j.equipo_id
           WHERE j.usuario_id=? LIMIT 1""",
        (int(user_id),),
    ).fetchone()
    ofertas_pend = 0
    ofertas_club_pend = 0
    if j:
        ofertas_pend = conn.execute(
            "SELECT COUNT(*) FROM ofertas_fichaje WHERE jugador_id=? AND estado='Pendiente'",
            (j["id"],),
        ).fetchone()[0]
        if j["es_capitan"] and j["equipo_id"] is not None:
            ofertas_club_pend = conn.execute(
                "SELECT COUNT(*) FROM ofertas_fichaje WHERE equipo_origen_id=? AND estado='Pendiente_Club'",
                (j["equipo_id"],),
            ).fetchone()[0]
    notifs_no_leidas = conn.execute(
        "SELECT COUNT(*) FROM notificaciones WHERE usuario_id=? AND leida=0",
        (int(user_id),),
    ).fetchone()[0]
    return {
        "jugador_id": j["id"] if j else None,
        "jugador_nombre": j["nombre"] if j else None,
        "equipo_id": j["equipo_id"] if j else None,
        "equipo_nombre": j["equipo_nombre"] if j else None,
        "es_capitan": bool(j["es_capitan"]) if (j and j["equipo_id"] is not None) else False,
        "ofertas_pendientes": int(ofertas_pend),
        "ofertas_club_pendientes": int(ofertas_club_pend),
        "notificaciones_no_leidas": int(notifs_no_leidas),
    }


def _evaluar_razon_bloqueo(
    conn: sqlite3.Connection,
    cfg: dict,
    equipo_capitan_id: int,
    conteo_equipo_capitan: int,
    jug: dict,
) -> str | None:
    """Devuelve la razón textual exacta (12px en UI) si no se puede ofrecer al jugador, o None si está disponible."""
    if not cfg["abierto"]:
        return "Mercado cerrado"
    if jug["equipo_id"] == equipo_capitan_id:
        return "Ya pertenece a tu equipo"
    if conteo_equipo_capitan >= cfg["plantilla_max"]:
        return "Plantilla llena"
    if jug["es_capitan"]:
        return "Es capitán"
    if not jug["usuario_id"]:
        return "Sin cuenta"

    pend = conn.execute(
        "SELECT 1 FROM ofertas_fichaje WHERE equipo_ofertante_id=? AND jugador_id=? AND estado IN ('Pendiente', 'Pendiente_Club') LIMIT 1",
        (equipo_capitan_id, jug["id"]),
    ).fetchone()
    if pend:
        return "Oferta ya enviada"

    # Enfriamiento tras rechazo (jugador o club)
    ult_rech = conn.execute(
        """SELECT respondida_en FROM ofertas_fichaje
           WHERE equipo_ofertante_id=? AND jugador_id=? AND estado IN ('Rechazada', 'Rechazada_Club')
           ORDER BY id DESC LIMIT 1""",
        (equipo_capitan_id, jug["id"]),
    ).fetchone()
    if ult_rech and ult_rech["respondida_en"]:
        dt_r = _parse_dt(ult_rech["respondida_en"])
        if dt_r and (_ahora() - dt_r) < dt.timedelta(hours=cfg["enfriamiento_horas"]):
            return "En enfriamiento"
    return None


def _formatear_movimiento(r: sqlite3.Row, eq_map: dict[int, dict]) -> dict:
    de_eq = eq_map.get(r["de_equipo_id"]) if r["de_equipo_id"] else None
    a_eq = eq_map.get(r["a_equipo_id"]) if r["a_equipo_id"] else None
    return {
        "id": r["id"],
        "jugador_id": r["jugador_id"],
        "jugador_nombre": r["jugador_nombre"],
        "de_equipo_id": r["de_equipo_id"],
        "de_equipo_nombre": de_eq["nombre"] if de_eq else "Agente libre",
        "de_equipo_abrev": de_eq["abreviatura"] if de_eq else "LIB",
        "de_equipo_color": de_eq["color"] if de_eq else "#10b981",
        "a_equipo_id": r["a_equipo_id"],
        "a_equipo_nombre": a_eq["nombre"] if a_eq else "Agente libre",
        "a_equipo_abrev": a_eq["abreviatura"] if a_eq else "LIB",
        "a_equipo_color": a_eq["color"] if a_eq else "#10b981",
        "tipo": r["tipo"],
        "fecha": r["fecha"],
        "oferta_id": r["oferta_id"],
        "precio": round(float(r["precio"] or 0.0), 1) if "precio" in r.keys() else 0.0,
        "nota": r["nota"] or "",
        "revertido": bool(r["revertido"]),
    }


def obtener_plantillas_publicas(conn: sqlite3.Connection) -> dict:
    """Devuelve plantillas de todos los equipos, agentes libres, movimientos públicos y estado del mercado."""
    expirar_ofertas_vencidas(conn)
    cfg = obtener_mercado_config(conn)
    goles_map = _goles_por_jugador(conn)
    equipos = [dict(r) for r in conn.execute("SELECT * FROM equipos ORDER BY orden, nombre")]
    eq_map = {e["id"]: e for e in equipos}

    jugs = [
        dict(r)
        for r in conn.execute(
            """SELECT j.*, u.correo AS usuario_correo, u.nombre AS usuario_nombre
               FROM jugadores j
               LEFT JOIN usuarios u ON u.id = j.usuario_id
               ORDER BY j.es_capitan DESC,
                        CASE j.posicion WHEN 'Delantero' THEN 1 WHEN 'Mediocampista' THEN 2 WHEN 'Defensa' THEN 3 ELSE 4 END,
                        j.nombre ASC"""
        )
    ]

    por_eq: dict[int, list[dict]] = defaultdict(list)
    agentes_libres: list[dict] = []
    for j in jugs:
        item = {
            "id": j["id"],
            "equipo_id": j["equipo_id"],
            "nombre": j["nombre"],
            "posicion": j["posicion"],
            "dorsal": j["dorsal"],
            "cuota_base": j["cuota_base"],
            "valor_mercado": round(float(j.get("valor_mercado") or 50.0), 1),
            "clausula": round(float(j.get("clausula") or 0.0), 1),
            "bio": j.get("bio") or "",
            "es_capitan": bool(j["es_capitan"]),
            "usuario_id": j["usuario_id"],
            "tiene_cuenta": bool(j["usuario_id"]),
            "goles": goles_map.get(j["id"], 0),
        }
        if j["equipo_id"] is None:
            agentes_libres.append(item)
        else:
            por_eq[j["equipo_id"]].append(item)

    plantillas_eq = []
    for e in equipos:
        lista = por_eq[e["id"]]
        cap = next((x for x in lista if x["es_capitan"]), None)
        val_tot = round(sum(float(x["valor_mercado"]) for x in lista), 1)
        plantillas_eq.append({
            **e,
            "jugadores": lista,
            "cantidad": len(lista),
            "valor_plantilla": val_tot,
            "capitan": cap,
            "incompleta": len(lista) < cfg["plantilla_min"],
            "llena": len(lista) >= cfg["plantilla_max"],
        })

    mov_rows = conn.execute(
        """SELECT m.*, j.nombre AS jugador_nombre
           FROM movimientos_fichaje m
           JOIN jugadores j ON j.id = m.jugador_id
           ORDER BY m.id DESC LIMIT 60"""
    ).fetchall()
    movimientos = [_formatear_movimiento(r, eq_map) for r in mov_rows]

    return {
        "mercado": cfg,
        "equipos": plantillas_eq,
        "agentes_libres": agentes_libres,
        "movimientos": movimientos,
    }


def obtener_perfil_jugador(conn: sqlite3.Connection, jugador_id: int, viewer_user_id: int | None = None) -> dict:
    expirar_ofertas_vencidas(conn)
    cfg = obtener_mercado_config(conn)
    goles_map = _goles_por_jugador(conn)
    j = conn.execute("SELECT * FROM jugadores WHERE id=?", (int(jugador_id),)).fetchone()
    if not j:
        raise HTTPException(404, "Jugador no encontrado.")
    jd = dict(j)
    equipos = {r["id"]: dict(r) for r in conn.execute("SELECT * FROM equipos")}
    eq_act = equipos.get(jd["equipo_id"]) if jd["equipo_id"] else None

    mov_rows = conn.execute(
        """SELECT m.*, j.nombre AS jugador_nombre
           FROM movimientos_fichaje m
           JOIN jugadores j ON j.id = m.jugador_id
           WHERE m.jugador_id=?
           ORDER BY m.id DESC""",
        (int(jugador_id),),
    ).fetchall()
    historial = [_formatear_movimiento(r, equipos) for r in mov_rows]

    # Estadísticas por torneo para la ficha estilo Transfermarkt
    torneos_rows = conn.execute("SELECT id, nombre, temporada, estado FROM torneos ORDER BY id DESC").fetchall()
    goles_por_torneo = {
        int(r["tid"]): int(r["goles"] or 0)
        for r in conn.execute(
            """SELECT COALESCE(p.torneo_id, 1) AS tid, SUM(g.cantidad) AS goles
               FROM goles_partido g
               JOIN partidos p ON p.id = g.partido_id AND p.estado='Finalizado'
               WHERE g.jugador_id=?
               GROUP BY COALESCE(p.torneo_id, 1)""",
            (int(jugador_id),),
        )
    }
    stats_torneos = []
    for tr in torneos_rows:
        tid = int(tr["id"])
        pj_eq = 0
        if jd["equipo_id"]:
            pj_eq = conn.execute(
                """SELECT COUNT(*) FROM partidos
                   WHERE COALESCE(torneo_id, 1)=? AND estado='Finalizado'
                     AND (local_id=? OR visitante_id=?)""",
                (tid, jd["equipo_id"], jd["equipo_id"]),
            ).fetchone()[0]
        g_t = goles_por_torneo.get(tid, 0)
        if pj_eq > 0 or g_t > 0 or tid == int(torneos_rows[0]["id"]):
            stats_torneos.append({
                "torneo_id": tid,
                "torneo_nombre": tr["nombre"],
                "temporada": tr["temporada"],
                "estado": tr["estado"],
                "pj_equipo": int(pj_eq),
                "goles": g_t,
            })

    puede_ofrecer = False
    razon_bloqueo = None
    cap_ctx = obtener_contexto_usuario_jugador(conn, viewer_user_id)
    if cap_ctx["es_capitan"] and cap_ctx["equipo_id"] and jd["equipo_id"] != cap_ctx["equipo_id"]:
        cnt = conn.execute("SELECT COUNT(*) FROM jugadores WHERE equipo_id=?", (cap_ctx["equipo_id"],)).fetchone()[0]
        razon_bloqueo = _evaluar_razon_bloqueo(conn, cfg, cap_ctx["equipo_id"], cnt, jd)
        puede_ofrecer = razon_bloqueo is None

    return {
        "id": jd["id"],
        "nombre": jd["nombre"],
        "posicion": jd["posicion"],
        "dorsal": jd["dorsal"],
        "valor_mercado": round(float(jd.get("valor_mercado") or 50.0), 1),
        "clausula": round(float(jd.get("clausula") or 0.0), 1),
        "bio": jd.get("bio") or "",
        "es_capitan": bool(jd["es_capitan"]),
        "tiene_cuenta": bool(jd["usuario_id"]),
        "equipo": eq_act,
        "goles": goles_map.get(jd["id"], 0),
        "estadisticas_por_torneo": stats_torneos,
        "historial": historial,
        "viewer_es_capitan": cap_ctx["es_capitan"],
        "viewer_equipo_id": cap_ctx["equipo_id"],
        "puede_editar_clausula": bool(cap_ctx["es_capitan"] and cap_ctx["equipo_id"] and jd["equipo_id"] == cap_ctx["equipo_id"]),
        "puede_ofrecer": puede_ofrecer,
        "razon_bloqueo": razon_bloqueo,
        "mercado": cfg,
    }


def _formatear_oferta(r: sqlite3.Row, eq_map: dict[int, dict]) -> dict:
    eo = eq_map.get(r["equipo_ofertante_id"])
    eorig = eq_map.get(r["equipo_origen_id"]) if r["equipo_origen_id"] else None
    return {
        "id": r["id"],
        "equipo_ofertante_id": r["equipo_ofertante_id"],
        "equipo_ofertante_nombre": eo["nombre"] if eo else "Equipo",
        "equipo_ofertante_abrev": eo["abreviatura"] if eo else "EQ",
        "equipo_ofertante_color": eo["color"] if eo else "#ff5a00",
        "capitan_id": r["capitan_id"],
        "capitan_nombre": r["capitan_nombre"],
        "jugador_id": r["jugador_id"],
        "jugador_nombre": r["jugador_nombre"],
        "jugador_posicion": r["jugador_posicion"],
        "equipo_origen_id": r["equipo_origen_id"],
        "equipo_origen_nombre": eorig["nombre"] if eorig else "Agente libre",
        "equipo_origen_abrev": eorig["abreviatura"] if eorig else "LIB",
        "equipo_origen_color": eorig["color"] if eorig else "#10b981",
        "estado": r["estado"],
        "precio_ofertado": round(float(r["precio_ofertado"] or 0.0), 1) if "precio_ofertado" in r.keys() else 0.0,
        "clausula_propuesta": round(float(r["clausula_propuesta"] or 0.0), 1) if "clausula_propuesta" in r.keys() else 0.0,
        "aprobacion_club": r["aprobacion_club"] if "aprobacion_club" in r.keys() else "no_requerida",
        "respondida_club_en": r["respondida_club_en"] if "respondida_club_en" in r.keys() else None,
        "mensaje": r["mensaje"] or "",
        "motivo_rechazo": r["motivo_rechazo"] or "",
        "creada_en": r["creada_en"],
        "vence_en": r["vence_en"],
        "respondida_en": r["respondida_en"],
        "tiempo_restante": _tiempo_restante_texto(r["vence_en"]) if r["estado"] in ("Pendiente", "Pendiente_Club") else "",
    }


def obtener_mercado_capitan(conn: sqlite3.Connection, user: dict) -> dict:
    """Vista 5.2 Mercado de fichajes para capitanes (y vista de lectura/gestión para admin)."""
    expirar_ofertas_vencidas(conn)
    cfg = obtener_mercado_config(conn)
    ctx = obtener_contexto_usuario_jugador(conn, user["id"])
    es_admin = user.get("rol") == "admin"
    if not ctx["es_capitan"] and not es_admin:
        raise HTTPException(403, "Solo capitanes de equipo o administradores pueden acceder al Mercado de fichajes.")

    equipos = {r["id"]: dict(r) for r in conn.execute("SELECT * FROM equipos ORDER BY orden, nombre")}
    goles_map = _goles_por_jugador(conn)
    eq_cap_id = ctx["equipo_id"]
    mi_eq = equipos.get(eq_cap_id) if eq_cap_id else None
    mi_cantidad = (
        conn.execute("SELECT COUNT(*) FROM jugadores WHERE equipo_id=?", (eq_cap_id,)).fetchone()[0]
        if eq_cap_id else 0
    )

    # Candidatos: jugadores que NO pertenecen al equipo del capitán
    jugs = [dict(r) for r in conn.execute("SELECT * FROM jugadores ORDER BY equipo_id IS NOT NULL, nombre ASC")]
    candidatos = []
    for j in jugs:
        if eq_cap_id and j["equipo_id"] == eq_cap_id:
            continue
        eq_j = equipos.get(j["equipo_id"]) if j["equipo_id"] else None
        if eq_cap_id:
            razon = _evaluar_razon_bloqueo(conn, cfg, eq_cap_id, mi_cantidad, j)
        else:
            razon = "Asigna tu cuenta como capitán de un equipo o usa Admin → Fichajes"
        candidatos.append({
            "id": j["id"],
            "nombre": j["nombre"],
            "posicion": j["posicion"],
            "dorsal": j["dorsal"],
            "valor_mercado": round(float(j.get("valor_mercado") or 50.0), 1),
            "clausula": round(float(j.get("clausula") or 0.0), 1),
            "es_capitan": bool(j["es_capitan"]),
            "tiene_cuenta": bool(j["usuario_id"]),
            "equipo_id": j["equipo_id"],
            "equipo_nombre": eq_j["nombre"] if eq_j else "Agente libre",
            "equipo_abrev": eq_j["abreviatura"] if eq_j else "LIB",
            "equipo_color": eq_j["color"] if eq_j else "#10b981",
            "goles": goles_map.get(j["id"], 0),
            "puede_ofrecer": razon is None,
            "razon_bloqueo": razon,
        })

    ofertas_env = []
    ofertas_hist = []
    entrantes_club = []
    mi_plantilla = []
    if eq_cap_id:
        for j in jugs:
            if j["equipo_id"] == eq_cap_id:
                mi_plantilla.append({
                    "id": j["id"],
                    "nombre": j["nombre"],
                    "posicion": j["posicion"],
                    "dorsal": j["dorsal"],
                    "es_capitan": bool(j["es_capitan"]),
                    "valor_mercado": round(float(j.get("valor_mercado") or 50.0), 1),
                    "clausula": round(float(j.get("clausula") or 0.0), 1),
                    "goles": goles_map.get(j["id"], 0),
                })

        rows = conn.execute(
            """SELECT o.*, jc.nombre AS capitan_nombre, jt.nombre AS jugador_nombre, jt.posicion AS jugador_posicion
               FROM ofertas_fichaje o
               JOIN jugadores jc ON jc.id = o.capitan_id
               JOIN jugadores jt ON jt.id = o.jugador_id
               WHERE o.equipo_ofertante_id=?
               ORDER BY o.id DESC""",
            (eq_cap_id,),
        ).fetchall()
        for r in rows:
            f = _formatear_oferta(r, equipos)
            if f["estado"] in ("Pendiente", "Pendiente_Club"):
                ofertas_env.append(f)
            else:
                ofertas_hist.append(f)

        rows_in = conn.execute(
            """SELECT o.*, jc.nombre AS capitan_nombre, jt.nombre AS jugador_nombre, jt.posicion AS jugador_posicion
               FROM ofertas_fichaje o
               JOIN jugadores jc ON jc.id = o.capitan_id
               JOIN jugadores jt ON jt.id = o.jugador_id
               WHERE o.equipo_origen_id=? AND o.estado='Pendiente_Club'
               ORDER BY o.id DESC""",
            (eq_cap_id,),
        ).fetchall()
        entrantes_club = [_formatear_oferta(r, equipos) for r in rows_in]

    return {
        "mercado": cfg,
        "es_capitan": ctx["es_capitan"],
        "mi_equipo": mi_eq,
        "mi_cantidad": int(mi_cantidad),
        "mi_plantilla": mi_plantilla,
        "candidatos": candidatos,
        "enviadas": ofertas_env,
        "entrantes_club": entrantes_club,
        "historial": ofertas_hist,
    }


def obtener_ofertas_jugador(conn: sqlite3.Connection, user: dict) -> dict:
    """Vista 5.3 Ofertas recibidas + notificaciones internas para el jugador autenticado."""
    expirar_ofertas_vencidas(conn)
    cfg = obtener_mercado_config(conn)
    ctx = obtener_contexto_usuario_jugador(conn, user["id"])
    equipos = {r["id"]: dict(r) for r in conn.execute("SELECT * FROM equipos")}

    pendientes = []
    en_negociacion_club = []
    historial = []
    en_vivo_bloqueo = False
    if ctx["jugador_id"]:
        en_vivo_bloqueo = _equipo_tiene_partido_en_vivo(conn, ctx["equipo_id"], ctx["jugador_id"])
        rows = conn.execute(
            """SELECT o.*, jc.nombre AS capitan_nombre, jt.nombre AS jugador_nombre, jt.posicion AS jugador_posicion
               FROM ofertas_fichaje o
               JOIN jugadores jc ON jc.id = o.capitan_id
               JOIN jugadores jt ON jt.id = o.jugador_id
               WHERE o.jugador_id=?
               ORDER BY o.id DESC""",
            (ctx["jugador_id"],),
        ).fetchall()
        for r in rows:
            f = _formatear_oferta(r, equipos)
            if f["estado"] == "Pendiente":
                if not cfg["abierto"]:
                    f["puede_aceptar"] = False
                    f["motivo_bloqueo"] = "Mercado cerrado"
                elif en_vivo_bloqueo:
                    f["puede_aceptar"] = False
                    f["motivo_bloqueo"] = "Disponible al terminar el partido"
                elif ctx["es_capitan"]:
                    f["puede_aceptar"] = False
                    f["motivo_bloqueo"] = "Eres capitán actual de tu equipo"
                else:
                    f["puede_aceptar"] = True
                    f["motivo_bloqueo"] = None
                pendientes.append(f)
            elif f["estado"] == "Pendiente_Club":
                en_negociacion_club.append(f)
            else:
                historial.append(f)

    notifs = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM notificaciones WHERE usuario_id=? ORDER BY id DESC LIMIT 40",
            (user["id"],),
        )
    ]
    return {
        "mercado": cfg,
        "jugador": ctx,
        "en_vivo_bloqueo": en_vivo_bloqueo,
        "pendientes": pendientes,
        "en_negociacion_club": en_negociacion_club,
        "historial": historial,
        "notificaciones": notifs,
    }


def _fmt_precio_k(val: float) -> str:
    v = round(float(val or 0.0), 1)
    if v <= 0:
        return "Pase libre"
    return f"$ {int(v)}K" if v == int(v) else f"$ {v:.1f}K"


def crear_oferta_atomico(
    conn: sqlite3.Connection,
    user: dict,
    jugador_id: int,
    mensaje: str = "",
    precio_ofertado: float = 0.0,
    clausula_propuesta: float = 0.0,
) -> dict:
    expirar_ofertas_vencidas(conn)
    cfg = obtener_mercado_config(conn)
    ctx = obtener_contexto_usuario_jugador(conn, user["id"])
    if not ctx["es_capitan"] or not ctx["equipo_id"]:
        raise HTTPException(403, "Solo el capitán asignado de un equipo puede enviar ofertas de fichaje.")

    jug_row = conn.execute("SELECT * FROM jugadores WHERE id=?", (int(jugador_id),)).fetchone()
    if not jug_row:
        raise HTTPException(404, "Jugador no encontrado.")
    jug = dict(jug_row)

    mi_cnt = conn.execute("SELECT COUNT(*) FROM jugadores WHERE equipo_id=?", (ctx["equipo_id"],)).fetchone()[0]
    razon = _evaluar_razon_bloqueo(conn, cfg, ctx["equipo_id"], mi_cnt, jug)
    if razon:
        raise HTTPException(400, f"No se puede enviar la oferta: {razon}.")

    precio_clean = round(max(0.0, float(precio_ofertado or 0.0)), 1)
    clausula_clean = round(max(0.0, float(clausula_propuesta or 0.0)), 1)
    msg_clean = (mensaje or "").strip()[:140]
    ahora = _ahora()
    vence = ahora + dt.timedelta(hours=cfg["expira_horas"])

    # Regla de doble aprobación:
    # - Agentes libres deciden solos -> estado 'Pendiente'
    # - Jugadores con club: si se iguala/supera su cláusula (>0), pasa directo al jugador ('clausula');
    #   de lo contrario requiere aprobación previa del capitán del club actual ('Pendiente_Club').
    clausula_act = float(jug.get("clausula") or 0.0)
    if jug["equipo_id"] is None:
        estado_ini = "Pendiente"
        aprob_club = "no_requerida"
    elif clausula_act > 0 and precio_clean >= clausula_act:
        estado_ini = "Pendiente"
        aprob_club = "clausula"
    else:
        estado_ini = "Pendiente_Club"
        aprob_club = "pendiente"

    cur = conn.execute(
        """INSERT INTO ofertas_fichaje
           (equipo_ofertante_id, capitan_id, jugador_id, equipo_origen_id, estado,
            precio_ofertado, clausula_propuesta, aprobacion_club, mensaje, creada_en, vence_en)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
        (
            ctx["equipo_id"],
            ctx["jugador_id"],
            jug["id"],
            jug["equipo_id"],
            estado_ini,
            precio_clean,
            clausula_clean,
            aprob_club,
            msg_clean,
            ahora.strftime(FMT_ISO),
            vence.strftime(FMT_ISO),
        ),
    )
    oferta_id = cur.lastrowid
    p_txt = _fmt_precio_k(precio_clean)

    if estado_ini == "Pendiente_Club":
        cap_orig_uid = _capitan_usuario_de_equipo(conn, jug["equipo_id"])
        crear_notificacion(
            conn,
            cap_orig_uid,
            "oferta_club_recibida",
            f"{ctx['equipo_nombre']} ofertó {p_txt} por {jug['nombre']}. Aprueba o rechaza como capitán del club.",
            f"oferta:{oferta_id}",
        )
        crear_notificacion(
            conn,
            jug["usuario_id"],
            "oferta_en_negociacion",
            f"{ctx['equipo_nombre']} presentó una oferta ({p_txt}) por ti. Aguarda aprobación de tu capitán.",
            f"oferta:{oferta_id}",
        )
    elif aprob_club == "clausula":
        cap_orig_uid = _capitan_usuario_de_equipo(conn, jug["equipo_id"])
        crear_notificacion(
            conn,
            cap_orig_uid,
            "clausula_activada",
            f"{ctx['equipo_nombre']} igualó la cláusula ({p_txt}) de {jug['nombre']}. El jugador ahora decide.",
            f"oferta:{oferta_id}",
        )
        crear_notificacion(
            conn,
            jug["usuario_id"],
            "oferta_recibida",
            f"{ctx['equipo_nombre']} activó tu cláusula ({p_txt}) y te envió oferta de fichaje.",
            f"oferta:{oferta_id}",
        )
    else:
        crear_notificacion(
            conn,
            jug["usuario_id"],
            "oferta_recibida",
            f"{ctx['equipo_nombre']} (Cap. {ctx['jugador_nombre']}) te envió una oferta de fichaje ({p_txt}).",
            f"oferta:{oferta_id}",
        )

    return {"ok": True, "oferta_id": oferta_id, "estado": estado_ini, "aprobacion_club": aprob_club}


def aprobar_oferta_club_atomico(conn: sqlite3.Connection, user: dict, oferta_id: int) -> dict:
    """Paso 1 de doble aprobación: el capitán del club origen (o admin) aprueba el monto para que decida el jugador."""
    expirar_ofertas_vencidas(conn)
    cfg = obtener_mercado_config(conn)
    if not cfg["abierto"]:
        raise HTTPException(400, "El mercado de fichajes está cerrado.")

    of = conn.execute("SELECT * FROM ofertas_fichaje WHERE id=?", (int(oferta_id),)).fetchone()
    if not of:
        raise HTTPException(404, "Oferta no encontrada.")
    if of["estado"] != "Pendiente_Club":
        raise HTTPException(400, f"Esta oferta no está esperando aprobación de club (estado: {of['estado']}).")

    es_admin = user.get("rol") == "admin"
    ctx = obtener_contexto_usuario_jugador(conn, user["id"])
    if not es_admin and not (ctx["es_capitan"] and ctx["equipo_id"] == of["equipo_origen_id"]):
        raise HTTPException(403, "Solo el capitán del club actual del jugador o un administrador puede aprobar esta oferta.")

    jug = conn.execute("SELECT id, nombre, usuario_id FROM jugadores WHERE id=?", (of["jugador_id"],)).fetchone()
    eq_dest = conn.execute("SELECT nombre FROM equipos WHERE id=?", (of["equipo_ofertante_id"],)).fetchone()
    ahora_s = _ahora_str()
    conn.execute(
        "UPDATE ofertas_fichaje SET estado='Pendiente', aprobacion_club='aprobada', respondida_club_en=? WHERE id=?",
        (ahora_s, of["id"]),
    )

    p_txt = _fmt_precio_k(of["precio_ofertado"])
    if jug:
        crear_notificacion(
            conn,
            jug["usuario_id"],
            "oferta_recibida",
            f"Tu club aprobó la oferta de {eq_dest['nombre'] if eq_dest else 'un club'} ({p_txt}). Ahora tú decides si aceptas.",
            f"oferta:{of['id']}",
        )
    cap_dest_uid = _capitan_usuario_de_equipo(conn, of["equipo_ofertante_id"])
    crear_notificacion(
        conn,
        cap_dest_uid,
        "oferta_club_aprobada",
        f"El club aceptó tu oferta ({p_txt}) por {jug['nombre'] if jug else 'el jugador'}. Falta la decisión del jugador.",
        f"oferta:{of['id']}",
    )
    return {"ok": True}


def rechazar_oferta_club_atomico(conn: sqlite3.Connection, user: dict, oferta_id: int, motivo: str = "") -> dict:
    """Paso 1 de doble aprobación: el capitán del club origen (o admin) rechaza la oferta."""
    expirar_ofertas_vencidas(conn)
    of = conn.execute("SELECT * FROM ofertas_fichaje WHERE id=?", (int(oferta_id),)).fetchone()
    if not of:
        raise HTTPException(404, "Oferta no encontrada.")
    if of["estado"] != "Pendiente_Club":
        raise HTTPException(400, f"Esta oferta no está esperando aprobación de club ({of['estado']}).")

    es_admin = user.get("rol") == "admin"
    ctx = obtener_contexto_usuario_jugador(conn, user["id"])
    if not es_admin and not (ctx["es_capitan"] and ctx["equipo_id"] == of["equipo_origen_id"]):
        raise HTTPException(403, "Solo el capitán del club actual del jugador o un administrador puede rechazar esta oferta.")

    motivo_clean = (motivo or "").strip()[:140]
    ahora_s = _ahora_str()
    conn.execute(
        """UPDATE ofertas_fichaje
           SET estado='Rechazada_Club', aprobacion_club='rechazada', motivo_rechazo=?, respondida_club_en=?, respondida_en=?
           WHERE id=?""",
        (motivo_clean, ahora_s, ahora_s, of["id"]),
    )
    jug = conn.execute("SELECT nombre FROM jugadores WHERE id=?", (of["jugador_id"],)).fetchone()
    cap_dest_uid = _capitan_usuario_de_equipo(conn, of["equipo_ofertante_id"])
    suf = f" Motivo: «{motivo_clean}»" if motivo_clean else ""
    crear_notificacion(
        conn,
        cap_dest_uid,
        "oferta_rechazada",
        f"El club actual rechazó tu oferta por {jug['nombre'] if jug else 'el jugador'}.{suf}",
        f"oferta:{of['id']}",
    )
    return {"ok": True}


def actualizar_clausula_jugador_atomico(conn: sqlite3.Connection, user: dict, jugador_id: int, clausula: float) -> dict:
    """Permite al capitán del club actual del jugador (o admin) fijar o quitar la cláusula de rescisión."""
    jug = conn.execute("SELECT id, equipo_id, nombre FROM jugadores WHERE id=?", (int(jugador_id),)).fetchone()
    if not jug:
        raise HTTPException(404, "Jugador no encontrado.")
    es_admin = user.get("rol") == "admin"
    ctx = obtener_contexto_usuario_jugador(conn, user["id"])
    if not es_admin and not (ctx["es_capitan"] and ctx["equipo_id"] and ctx["equipo_id"] == jug["equipo_id"]):
        raise HTTPException(403, "Solo el capitán del club de este jugador o el administrador puede editar su cláusula.")
    cl_clean = round(max(0.0, float(clausula or 0.0)), 1)
    conn.execute("UPDATE jugadores SET clausula=? WHERE id=?", (cl_clean, jug["id"]))
    return {"ok": True, "jugador_id": jug["id"], "clausula": cl_clean}


def aceptar_oferta_atomico(conn: sqlite3.Connection, user: dict, oferta_id: int) -> dict:
    """Acepta una oferta de fichaje en una sola transacción atómica.

    Si la plantilla del ofertante se llenó entretanto, marca la oferta como Anulada (persistiéndola)
    y devuelve ok=False para que la ruta responda HTTP 409 tras el COMMIT.
    """
    expirar_ofertas_vencidas(conn)
    cfg = obtener_mercado_config(conn)
    ctx = obtener_contexto_usuario_jugador(conn, user["id"])
    if not ctx["jugador_id"]:
        raise HTTPException(403, "Tu cuenta no está vinculada a ningún jugador.")

    of_row = conn.execute("SELECT * FROM ofertas_fichaje WHERE id=?", (int(oferta_id),)).fetchone()
    if not of_row:
        raise HTTPException(404, "Oferta no encontrada.")
    of = dict(of_row)
    if of["jugador_id"] != ctx["jugador_id"]:
        raise HTTPException(403, "Esta oferta no corresponde a tu jugador.")
    if of["estado"] != "Pendiente":
        raise HTTPException(400, f"La oferta ya no está pendiente (estado actual: {of['estado']}).")
    if not cfg["abierto"]:
        raise HTTPException(400, "El mercado de fichajes está cerrado.")
    if ctx["es_capitan"]:
        raise HTTPException(400, "Un capitán no puede ser fichado. El admin debe reasignar primero la capitanía.")

    jug = dict(conn.execute("SELECT * FROM jugadores WHERE id=?", (ctx["jugador_id"],)).fetchone())
    if _equipo_tiene_partido_en_vivo(conn, jug["equipo_id"], jug["id"]):
        raise HTTPException(409, "Disponible al terminar el partido: tu equipo tiene un partido En vivo.")

    eq_dest = conn.execute("SELECT * FROM equipos WHERE id=?", (of["equipo_ofertante_id"],)).fetchone()
    if not eq_dest:
        raise HTTPException(404, "El equipo ofertante ya no existe.")
    eq_orig = conn.execute("SELECT * FROM equipos WHERE id=?", (jug["equipo_id"],)).fetchone() if jug["equipo_id"] else None

    ahora_s = _ahora_str()
    # Revalidar cupo máximo del equipo ofertante (Caso límite #2)
    cnt_dest = conn.execute("SELECT COUNT(*) FROM jugadores WHERE equipo_id=?", (of["equipo_ofertante_id"],)).fetchone()[0]
    if cnt_dest >= cfg["plantilla_max"]:
        conn.execute(
            "UPDATE ofertas_fichaje SET estado='Anulada', respondida_en=? WHERE id=?",
            (ahora_s, of["id"]),
        )
        cap_dest_uid = _capitan_usuario_de_equipo(conn, of["equipo_ofertante_id"])
        crear_notificacion(
            conn,
            cap_dest_uid,
            "oferta_anulada",
            f"La oferta por {jug['nombre']} fue anulada porque tu plantilla alcanzó el máximo ({cfg['plantilla_max']}).",
            f"oferta:{of['id']}",
        )
        return {
            "ok": False,
            "status_code": 409,
            "detail": f"La plantilla de {eq_dest['nombre']} ya alcanzó el máximo ({cfg['plantilla_max']}). La oferta pasó a Anulada.",
        }

    # Ejecutar fichaje atómicamente (Regla 6) + actualizar valor de mercado/cláusula si corresponde
    origen_id = jug["equipo_id"]
    precio_tr = round(float(of.get("precio_ofertado") or 0.0), 1)
    cl_nueva = round(float(of.get("clausula_propuesta") or 0.0), 1)
    val_act = round(float(jug.get("valor_mercado") or 50.0), 1)
    nuevo_val = max(val_act, precio_tr) if precio_tr > 0 else val_act
    conn.execute(
        "UPDATE jugadores SET equipo_id=?, es_capitan=0, valor_mercado=?, clausula=? WHERE id=?",
        (of["equipo_ofertante_id"], nuevo_val, cl_nueva, jug["id"]),
    )
    conn.execute(
        "UPDATE ofertas_fichaje SET estado='Aceptada', equipo_origen_id=?, respondida_en=? WHERE id=?",
        (origen_id, ahora_s, of["id"]),
    )

    # Anular otras ofertas activas del mismo jugador y notificar a esos capitanes (Regla 5)
    otras = conn.execute(
        "SELECT id, equipo_ofertante_id FROM ofertas_fichaje WHERE jugador_id=? AND estado IN ('Pendiente', 'Pendiente_Club') AND id!=?",
        (jug["id"], of["id"]),
    ).fetchall()
    for ot in otras:
        conn.execute(
            "UPDATE ofertas_fichaje SET estado='Anulada', respondida_en=? WHERE id=?",
            (ahora_s, ot["id"]),
        )
        cap_ot_uid = _capitan_usuario_de_equipo(conn, ot["equipo_ofertante_id"])
        crear_notificacion(
            conn,
            cap_ot_uid,
            "oferta_anulada",
            f"Tu oferta por {jug['nombre']} fue anulada porque fichó por {eq_dest['nombre']}.",
            f"oferta:{ot['id']}",
        )

    # Registrar movimiento público con precio pactado
    nota_mov = "Cláusula activada y aceptada por el jugador" if of.get("aprobacion_club") == "clausula" else "Fichaje completado"
    conn.execute(
        """INSERT INTO movimientos_fichaje (jugador_id, de_equipo_id, a_equipo_id, tipo, fecha, oferta_id, precio, nota)
           VALUES (?,?,?,'fichaje',?,?,?,?)""",
        (jug["id"], origen_id, of["equipo_ofertante_id"], ahora_s, of["id"], precio_tr, nota_mov),
    )

    # Notificar al capitán que lo recibe y al capitán que lo pierde
    cap_dest_uid = _capitan_usuario_de_equipo(conn, of["equipo_ofertante_id"])
    crear_notificacion(
        conn,
        cap_dest_uid,
        "oferta_aceptada",
        f"{jug['nombre']} aceptó tu oferta y se unió a {eq_dest['nombre']}.",
        f"oferta:{of['id']}",
    )
    if origen_id and origen_id != of["equipo_ofertante_id"]:
        cap_orig_uid = _capitan_usuario_de_equipo(conn, origen_id)
        crear_notificacion(
            conn,
            cap_orig_uid,
            "jugador_perdido",
            f"{jug['nombre']} dejó {eq_orig['nombre'] if eq_orig else 'tu equipo'} para fichar por {eq_dest['nombre']}.",
            f"oferta:{of['id']}",
        )

    sincronizar_anotadores_abiertos(conn)
    return {
        "ok": True,
        "mensaje": f"¡Fichaje completado! Ahora perteneces a {eq_dest['nombre']}.",
    }


def rechazar_oferta_atomico(conn: sqlite3.Connection, user: dict, oferta_id: int, motivo: str = "") -> dict:
    expirar_ofertas_vencidas(conn)
    ctx = obtener_contexto_usuario_jugador(conn, user["id"])
    if not ctx["jugador_id"]:
        raise HTTPException(403, "Tu cuenta no está vinculada a ningún jugador.")

    of = conn.execute("SELECT * FROM ofertas_fichaje WHERE id=?", (int(oferta_id),)).fetchone()
    if not of:
        raise HTTPException(404, "Oferta no encontrada.")
    if of["jugador_id"] != ctx["jugador_id"]:
        raise HTTPException(403, "Esta oferta no corresponde a tu jugador.")
    if of["estado"] != "Pendiente":
        raise HTTPException(400, f"La oferta ya no está pendiente ({of['estado']}).")

    motivo_clean = (motivo or "").strip()[:140]
    ahora_s = _ahora_str()
    conn.execute(
        "UPDATE ofertas_fichaje SET estado='Rechazada', motivo_rechazo=?, respondida_en=? WHERE id=?",
        (motivo_clean, ahora_s, of["id"]),
    )

    cap_uid = _capitan_usuario_de_equipo(conn, of["equipo_ofertante_id"])
    suf = f" Motivo: «{motivo_clean}»" if motivo_clean else ""
    crear_notificacion(
        conn,
        cap_uid,
        "oferta_rechazada",
        f"{ctx['jugador_nombre']} rechazó tu oferta de fichaje.{suf}",
        f"oferta:{of['id']}",
    )
    return {"ok": True}


def cancelar_oferta_atomico(conn: sqlite3.Connection, user: dict, oferta_id: int) -> dict:
    expirar_ofertas_vencidas(conn)
    of = conn.execute("SELECT * FROM ofertas_fichaje WHERE id=?", (int(oferta_id),)).fetchone()
    if not of:
        raise HTTPException(404, "Oferta no encontrada.")
    if of["estado"] not in ("Pendiente", "Pendiente_Club"):
        raise HTTPException(400, f"La oferta ya no está activa ({of['estado']}).")

    es_admin = user.get("rol") == "admin"
    ctx = obtener_contexto_usuario_jugador(conn, user["id"])
    if not es_admin and not (ctx["es_capitan"] and ctx["equipo_id"] == of["equipo_ofertante_id"]):
        raise HTTPException(403, "Solo el capitán del equipo ofertante puede cancelar esta oferta.")

    estado_dest = "Anulada" if es_admin and not (ctx["es_capitan"] and ctx["equipo_id"] == of["equipo_ofertante_id"]) else "Cancelada"
    conn.execute(
        "UPDATE ofertas_fichaje SET estado=?, respondida_en=? WHERE id=?",
        (estado_dest, _ahora_str(), of["id"]),
    )
    return {"ok": True, "estado": estado_dest}


def obtener_transferkchorros_hub(conn: sqlite3.Connection, torneo_id: int | None = None) -> dict:
    """Payload editorial completo para la portada y vistas de TransferKchorros."""
    from . import logica

    pub = obtener_plantillas_publicas(conn)
    equipos = pub["equipos"]
    eq_map = {e["id"]: e for e in equipos}
    torneos = logica.listar_torneos(conn)
    tid = logica.resolver_torneo_id(conn, torneo_id)

    # Ranking de jugadores más valiosos (todos los jugadores)
    todos_jugs = []
    for e in equipos:
        for j in e["jugadores"]:
            todos_jugs.append({
                **j,
                "equipo_nombre": e["nombre"],
                "equipo_abrev": e["abreviatura"],
                "equipo_color": e["color"],
            })
    for j in pub["agentes_libres"]:
        todos_jugs.append({
            **j,
            "equipo_nombre": "Agente libre",
            "equipo_abrev": "LIB",
            "equipo_color": "#10b981",
        })
    todos_jugs.sort(key=lambda x: (-float(x["valor_mercado"]), -int(x["goles"]), x["nombre"].lower()))

    # Negociaciones activas (en curso) para mezclar en el feed de Últimos Fichajes y Negociaciones
    neg_rows = conn.execute(
        """SELECT o.*, jc.nombre AS capitan_nombre, jt.nombre AS jugador_nombre, jt.posicion AS jugador_posicion
           FROM ofertas_fichaje o
           JOIN jugadores jc ON jc.id = o.capitan_id
           JOIN jugadores jt ON jt.id = o.jugador_id
           WHERE o.estado IN ('Pendiente_Club', 'Pendiente')
           ORDER BY o.id DESC LIMIT 20"""
    ).fetchall()
    negociaciones = [_formatear_oferta(r, eq_map) for r in neg_rows]

    # Próximo partido abierto o en vivo del torneo actual para el acceso rápido a BetKchorros
    partidos = logica.obtener_partidos_enriquecidos(conn, tid)
    proximo = next((p for p in partidos if p["estado"] == "En vivo"), None) or next(
        (p for p in partidos if p["estado"] == "Abierto"), None
    )

    return {
        "mercado": pub["mercado"],
        "torneos": torneos,
        "torneo_actual_id": tid,
        "clubes": equipos,
        "agentes_libres": pub["agentes_libres"],
        "top_valiosos": todos_jugs,
        "goleadores_historicos": logica.calcular_goleadores(conn, todos_torneos=True),
        "movimientos": pub["movimientos"],
        "negociaciones": negociaciones,
        "proximo_partido": proximo,
    }


# ================================================================ Fotos de plantilla y sincronización de cuotas
def congelar_plantillas_partido(conn: sqlite3.Connection, partido_id: int) -> None:
    """Guarda la foto inmutable de las plantillas de ambos equipos al iniciar el partido (Cerrar apuestas)."""
    p = conn.execute("SELECT local_id, visitante_id FROM partidos WHERE id=?", (int(partido_id),)).fetchone()
    if not p:
        return
    cols = "id, equipo_id, nombre, posicion, dorsal, cuota_base, es_capitan"
    jh = [dict(r) for r in conn.execute(f"SELECT {cols} FROM jugadores WHERE equipo_id=? ORDER BY es_capitan DESC, nombre", (p["local_id"],))]
    ja = [dict(r) for r in conn.execute(f"SELECT {cols} FROM jugadores WHERE equipo_id=? ORDER BY es_capitan DESC, nombre", (p["visitante_id"],))]
    conn.execute(
        "UPDATE partidos SET plantilla_local_json=?, plantilla_visitante_json=? WHERE id=?",
        (json.dumps(jh), json.dumps(ja), int(partido_id)),
    )


def limpiar_foto_plantillas_partido(conn: sqlite3.Connection, partido_id: int) -> None:
    conn.execute(
        "UPDATE partidos SET plantilla_local_json=NULL, plantilla_visitante_json=NULL WHERE id=?",
        (int(partido_id),),
    )


def sincronizar_anotadores_abiertos(conn: sqlite3.Connection) -> None:
    """Actualiza el mercado 'anotador' de partidos Abiertos con las plantillas vigentes (sin agentes libres)."""
    cfg = conn.execute("SELECT margen_casa FROM torneo_config WHERE id=1").fetchone()
    margen = float(cfg["margen_casa"]) if cfg else 0.06
    goles_map = _goles_por_jugador(conn)
    jugs_por_eq: dict[int, list[dict]] = defaultdict(list)
    for j in conn.execute("SELECT * FROM jugadores WHERE equipo_id IS NOT NULL ORDER BY id"):
        jugs_por_eq[j["equipo_id"]].append(dict(j))

    abiertos = conn.execute("SELECT id, local_id, visitante_id, cuotas_json FROM partidos WHERE estado='Abierto'").fetchall()
    for p in abiertos:
        try:
            cuotas = json.loads(p["cuotas_json"] or "{}")
        except Exception:
            cuotas = {}
        prev_anot = cuotas.get("anotador") or {}
        nuevo_anot = {}
        for j in jugs_por_eq[p["local_id"]] + jugs_por_eq[p["visitante_id"]]:
            jid_s = str(j["id"])
            if jid_s in prev_anot:
                nuevo_anot[jid_s] = prev_anot[jid_s]
            else:
                nuevo_anot[jid_s] = motor_cuotas.cuota_sugerida_jugador(
                    j.get("posicion", "Mediocampista"), 1.35, margen + 0.01, goles_map.get(j["id"], 0), 0,
                    nivel_goleador=j.get("nivel_goleador", "Normal"),
                )
        cuotas["anotador"] = nuevo_anot
        conn.execute("UPDATE partidos SET cuotas_json=? WHERE id=?", (json.dumps(cuotas), p["id"]))


# ================================================================ Acciones de Administrador (5.4 + Regla 12 + Caso límite 4)
def actualizar_mercado_config(
    conn: sqlite3.Connection,
    abierto: bool,
    cierra_en: str | None,
    plantilla_min: int,
    plantilla_max: int,
    expira_horas: int,
    enfriamiento_horas: int,
) -> dict:
    if plantilla_min > plantilla_max:
        raise HTTPException(400, "El mínimo de plantilla no puede ser mayor que el máximo.")
    cierra_clean = (cierra_en or "").strip() or None
    conn.execute(
        """UPDATE mercado_config
           SET abierto=?, cierra_en=?, plantilla_min=?, plantilla_max=?, expira_horas=?, enfriamiento_horas=?
           WHERE id=1""",
        (1 if abierto else 0, cierra_clean, plantilla_min, plantilla_max, expira_horas, enfriamiento_horas),
    )
    return obtener_mercado_config(conn)


def admin_asignar_capitan(conn: sqlite3.Connection, equipo_id: int, jugador_id: int | None) -> dict:
    if not conn.execute("SELECT 1 FROM equipos WHERE id=?", (int(equipo_id),)).fetchone():
        raise HTTPException(404, "Equipo no encontrado.")
    conn.execute("UPDATE jugadores SET es_capitan=0 WHERE equipo_id=?", (int(equipo_id),))
    if jugador_id is not None:
        j = conn.execute("SELECT id, equipo_id, nombre FROM jugadores WHERE id=?", (int(jugador_id),)).fetchone()
        if not j or j["equipo_id"] != int(equipo_id):
            raise HTTPException(400, "El jugador elegido no pertenece a ese equipo.")
        conn.execute("UPDATE jugadores SET es_capitan=1 WHERE id=?", (int(jugador_id),))
        # Regla 9: un capitán no puede ser fichado -> anular ofertas pendientes dirigidas a él
        pends = conn.execute(
            "SELECT id, equipo_ofertante_id FROM ofertas_fichaje WHERE jugador_id=? AND estado IN ('Pendiente', 'Pendiente_Club')",
            (int(jugador_id),),
        ).fetchall()
        ahora_s = _ahora_str()
        for of in pends:
            conn.execute("UPDATE ofertas_fichaje SET estado='Anulada', respondida_en=? WHERE id=?", (ahora_s, of["id"]))
            cap_uid = _capitan_usuario_de_equipo(conn, of["equipo_ofertante_id"])
            crear_notificacion(
                conn,
                cap_uid,
                "oferta_anulada",
                f"Tu oferta por {j['nombre']} fue anulada porque fue nombrado capitán de su equipo.",
                f"oferta:{of['id']}",
            )
    return {"ok": True}


def admin_vincular_usuario(conn: sqlite3.Connection, jugador_id: int, usuario_id: int | None) -> dict:
    if not conn.execute("SELECT 1 FROM jugadores WHERE id=?", (int(jugador_id),)).fetchone():
        raise HTTPException(404, "Jugador no encontrado.")
    if usuario_id is not None:
        if not conn.execute("SELECT 1 FROM usuarios WHERE id=?", (int(usuario_id),)).fetchone():
            raise HTTPException(404, "Cuenta de usuario no encontrada.")
        # Desvincular de cualquier otro jugador previo para mantener relación 1-a-1 limpia
        conn.execute("UPDATE jugadores SET usuario_id=NULL WHERE usuario_id=? AND id!=?", (int(usuario_id), int(jugador_id)))
    conn.execute("UPDATE jugadores SET usuario_id=? WHERE id=?", (int(usuario_id) if usuario_id else None, int(jugador_id)))
    return {"ok": True}


def admin_mover_jugador_atomico(
    conn: sqlite3.Connection,
    jugador_id: int,
    destino_equipo_id: int | None,
    nota: str = "",
) -> dict:
    expirar_ofertas_vencidas(conn)
    j = conn.execute("SELECT * FROM jugadores WHERE id=?", (int(jugador_id),)).fetchone()
    if not j:
        raise HTTPException(404, "Jugador no encontrado.")
    origen_id = j["equipo_id"]
    if origen_id == destino_equipo_id:
        raise HTTPException(400, "El jugador ya se encuentra en ese estado/equipo.")

    eq_dest = None
    if destino_equipo_id is not None:
        eq_dest = conn.execute("SELECT * FROM equipos WHERE id=?", (int(destino_equipo_id),)).fetchone()
        if not eq_dest:
            raise HTTPException(404, "Equipo destino no encontrado.")

    ahora_s = _ahora_str()
    conn.execute(
        "UPDATE jugadores SET equipo_id=?, es_capitan=0 WHERE id=?",
        (destino_equipo_id, int(jugador_id)),
    )

    # Anular ofertas pendientes hacia el mismo destino (o si era capitán que salía, cancelar ofertas)
    if destino_equipo_id is not None:
        conn.execute(
            "UPDATE ofertas_fichaje SET estado='Anulada', respondida_en=? WHERE jugador_id=? AND equipo_ofertante_id=? AND estado IN ('Pendiente', 'Pendiente_Club')",
            (ahora_s, int(jugador_id), destino_equipo_id),
        )
    if j["es_capitan"]:
        conn.execute(
            "UPDATE ofertas_fichaje SET estado='Anulada', respondida_en=? WHERE capitan_id=? AND estado IN ('Pendiente', 'Pendiente_Club')",
            (ahora_s, int(jugador_id)),
        )

    tipo_mov = "liberacion" if destino_equipo_id is None else "admin"
    nota_clean = (nota or "").strip()[:140] or ("Liberado por el administrador" if destino_equipo_id is None else "Movimiento directo del administrador")
    cur = conn.execute(
        """INSERT INTO movimientos_fichaje (jugador_id, de_equipo_id, a_equipo_id, tipo, fecha, nota)
           VALUES (?,?,?,?,?,?)""",
        (int(jugador_id), origen_id, destino_equipo_id, tipo_mov, ahora_s, nota_clean),
    )

    dest_txt = eq_dest["nombre"] if eq_dest else "Agente libre"
    crear_notificacion(conn, j["usuario_id"], "fichaje_admin", f"El administrador actualizó tu equipo a: {dest_txt}.", f"mov:{cur.lastrowid}")
    sincronizar_anotadores_abiertos(conn)
    return {"ok": True, "movimiento_id": cur.lastrowid}


def admin_deshacer_movimiento_atomico(conn: sqlite3.Connection, movimiento_id: int) -> dict:
    """Revierte un movimiento de fichaje, devuelve al jugador a su equipo anterior y deja registro de reversión."""
    mov = conn.execute("SELECT * FROM movimientos_fichaje WHERE id=?", (int(movimiento_id),)).fetchone()
    if not mov:
        raise HTTPException(404, "Movimiento no encontrado.")
    if mov["revertido"]:
        raise HTTPException(400, "Este movimiento ya fue revertido anteriormente.")
    if mov["tipo"] == "reversion":
        raise HTTPException(400, "No se puede revertir una reversión.")

    j = conn.execute("SELECT * FROM jugadores WHERE id=?", (mov["jugador_id"],)).fetchone()
    if not j:
        raise HTTPException(404, "El jugador asociado ya no existe.")

    de_antes = mov["de_equipo_id"]
    if de_antes is not None and not conn.execute("SELECT 1 FROM equipos WHERE id=?", (de_antes,)).fetchone():
        de_antes = None  # Si el equipo original fue eliminado, vuelve como Agente libre

    ahora_s = _ahora_str()
    eq_actual = j["equipo_id"]
    conn.execute("UPDATE jugadores SET equipo_id=?, es_capitan=0 WHERE id=?", (de_antes, j["id"]))
    conn.execute("UPDATE movimientos_fichaje SET revertido=1 WHERE id=?", (mov["id"],))
    if mov["oferta_id"]:
        conn.execute(
            "UPDATE ofertas_fichaje SET estado='Anulada', respondida_en=? WHERE id=?",
            (ahora_s, mov["oferta_id"]),
        )

    cur = conn.execute(
        """INSERT INTO movimientos_fichaje (jugador_id, de_equipo_id, a_equipo_id, tipo, fecha, oferta_id, nota)
           VALUES (?,?,?,'reversion',?,?,?)""",
        (j["id"], eq_actual, de_antes, ahora_s, mov["oferta_id"], f"Reversión del movimiento #{mov['id']} por administrador"),
    )

    eq_prev = conn.execute("SELECT nombre FROM equipos WHERE id=?", (de_antes,)).fetchone() if de_antes else None
    dest_txt = eq_prev["nombre"] if eq_prev else "Agente libre"
    crear_notificacion(conn, j["usuario_id"], "fichaje_revertido", f"El administrador revirtió tu último fichaje. Volviste a: {dest_txt}.", f"mov:{cur.lastrowid}")
    if eq_actual:
        crear_notificacion(conn, _capitan_usuario_de_equipo(conn, eq_actual), "fichaje_revertido", f"Se revirtió el fichaje de {j['nombre']}.", f"mov:{cur.lastrowid}")
    if de_antes:
        crear_notificacion(conn, _capitan_usuario_de_equipo(conn, de_antes), "fichaje_revertido", f"{j['nombre']} regresó a tu plantilla por reversión de admin.", f"mov:{cur.lastrowid}")

    sincronizar_anotadores_abiertos(conn)
    return {"ok": True, "reversion_id": cur.lastrowid}


def admin_preparar_eliminar_equipo(conn: sqlite3.Connection, equipo_id: int) -> None:
    """Regla 12: al eliminar un equipo, sus jugadores pasan a Agente libre y sus ofertas pendientes a Anulada."""
    ahora_s = _ahora_str()
    pends = conn.execute(
        "SELECT id, equipo_ofertante_id, jugador_id FROM ofertas_fichaje WHERE estado IN ('Pendiente', 'Pendiente_Club') AND (equipo_ofertante_id=? OR equipo_origen_id=?)",
        (int(equipo_id), int(equipo_id)),
    ).fetchall()
    for of in pends:
        conn.execute("UPDATE ofertas_fichaje SET estado='Anulada', respondida_en=? WHERE id=?", (ahora_s, of["id"]))
        if of["equipo_ofertante_id"] != int(equipo_id):
            cap_uid = _capitan_usuario_de_equipo(conn, of["equipo_ofertante_id"])
            crear_notificacion(conn, cap_uid, "oferta_anulada", "Una oferta pendiente fue anulada porque el equipo involucrado fue eliminado.", f"oferta:{of['id']}")

    jugs = conn.execute("SELECT id, usuario_id FROM jugadores WHERE equipo_id=?", (int(equipo_id),)).fetchall()
    conn.execute("UPDATE jugadores SET equipo_id=NULL, es_capitan=0 WHERE equipo_id=?", (int(equipo_id),))
    for j in jugs:
        conn.execute(
            "INSERT INTO movimientos_fichaje (jugador_id, de_equipo_id, a_equipo_id, tipo, fecha, nota) VALUES (?,NULL,NULL,'liberacion',?,'Equipo eliminado por administrador')",
            (j["id"], ahora_s),
        )
        crear_notificacion(conn, j["usuario_id"], "fichaje_admin", "Tu equipo fue eliminado y ahora eres Agente libre.")


def admin_preparar_eliminar_jugador(conn: sqlite3.Connection, jugador_id: int) -> None:
    """Caso límite 4: al eliminar un jugador, sus ofertas pendientes pasan a Anulada y se notifica."""
    ahora_s = _ahora_str()
    j = conn.execute("SELECT nombre FROM jugadores WHERE id=?", (int(jugador_id),)).fetchone()
    jnom = j["nombre"] if j else f"Jugador #{jugador_id}"
    pends = conn.execute(
        "SELECT id, equipo_ofertante_id FROM ofertas_fichaje WHERE estado IN ('Pendiente', 'Pendiente_Club') AND (jugador_id=? OR capitan_id=?)",
        (int(jugador_id), int(jugador_id)),
    ).fetchall()
    for of in pends:
        conn.execute("UPDATE ofertas_fichaje SET estado='Anulada', respondida_en=? WHERE id=?", (ahora_s, of["id"]))
        cap_uid = _capitan_usuario_de_equipo(conn, of["equipo_ofertante_id"])
        crear_notificacion(conn, cap_uid, "oferta_anulada", f"Oferta anulada porque {jnom} fue eliminado del torneo.", f"oferta:{of['id']}")


def admin_obtener_resumen_fichajes(conn: sqlite3.Connection) -> dict:
    expirar_ofertas_vencidas(conn)
    cfg = obtener_mercado_config(conn)
    equipos = [dict(r) for r in conn.execute("SELECT * FROM equipos ORDER BY orden, nombre")]
    eq_map = {e["id"]: e for e in equipos}
    usuarios = [dict(r) for r in conn.execute("SELECT id, nombre, correo, rol FROM usuarios WHERE verificado=1 ORDER BY nombre ASC")]
    jugadores = [
        dict(r)
        for r in conn.execute(
            """SELECT j.*, u.correo AS usuario_correo, u.nombre AS usuario_nombre
               FROM jugadores j
               LEFT JOIN usuarios u ON u.id = j.usuario_id
               ORDER BY j.equipo_id IS NULL, j.equipo_id, j.es_capitan DESC, j.nombre ASC"""
        )
    ]
    ofertas_rows = conn.execute(
        """SELECT o.*, jc.nombre AS capitan_nombre, jt.nombre AS jugador_nombre, jt.posicion AS jugador_posicion
           FROM ofertas_fichaje o
           JOIN jugadores jc ON jc.id = o.capitan_id
           JOIN jugadores jt ON jt.id = o.jugador_id
           ORDER BY o.id DESC LIMIT 100"""
    ).fetchall()
    mov_rows = conn.execute(
        """SELECT m.*, j.nombre AS jugador_nombre
           FROM movimientos_fichaje m
           JOIN jugadores j ON j.id = m.jugador_id
           ORDER BY m.id DESC LIMIT 80"""
    ).fetchall()

    return {
        "mercado": cfg,
        "equipos": equipos,
        "usuarios": usuarios,
        "jugadores": jugadores,
        "ofertas": [_formatear_oferta(r, eq_map) for r in ofertas_rows],
        "movimientos": [_formatear_movimiento(r, eq_map) for r in mov_rows],
    }


def admin_asignar_roles_usuario_atomico(
    conn: sqlite3.Connection,
    target_user_id: int,
    actor_admin_id: int,
    rol_sistema: str,
    rol_deportivo: str,
    equipo_id: int | None = None,
    posicion: str = "Mediocampista",
    dorsal: int | None = None,
    jugador_existente_id: int | None = None,
) -> dict:
    """Designa en un solo paso el permiso de sistema (usuario/admin) y el rol deportivo (ninguno/libre/jugador/capitan)."""
    u_row = conn.execute("SELECT * FROM usuarios WHERE id=?", (int(target_user_id),)).fetchone()
    if not u_row:
        raise HTTPException(404, "Usuario no encontrado.")
    u = dict(u_row)

    # 1. Validación y cambio de rol del sistema ('usuario' | 'admin')
    if u["id"] == int(actor_admin_id) and rol_sistema != "admin":
        raise HTTPException(400, "No puedes quitarte tu propio permiso de administrador.")
    if u["rol"] == "admin" and rol_sistema != "admin":
        otros_admins = conn.execute(
            "SELECT COUNT(*) FROM usuarios WHERE rol='admin' AND verificado=1 AND id!=?",
            (u["id"],),
        ).fetchone()[0]
        if otros_admins == 0:
            raise HTTPException(400, "Debe quedar al menos otro administrador activo en el torneo.")

    if u["rol"] != rol_sistema:
        conn.execute("UPDATE usuarios SET rol=? WHERE id=?", (rol_sistema, u["id"]))
        if rol_sistema == "admin":
            crear_notificacion(
                conn,
                u["id"],
                "rol_admin",
                "El administrador te otorgó permisos de Administrador para gestionar partidos y resultados.",
                f"user:{u['id']}",
            )
        else:
            crear_notificacion(
                conn,
                u["id"],
                "rol_usuario",
                "Tu cuenta pasó a rol Usuario estándar.",
                f"user:{u['id']}",
            )

    # 2. Validación y cambio de rol deportivo ('ninguno' | 'libre' | 'jugador' | 'capitan')
    expirar_ofertas_vencidas(conn)
    if rol_deportivo in ("jugador", "capitan"):
        if not equipo_id or not conn.execute("SELECT 1 FROM equipos WHERE id=?", (int(equipo_id),)).fetchone():
            raise HTTPException(400, "Selecciona un equipo válido para asignar jugador o capitán.")

    j_act_row = conn.execute("SELECT * FROM jugadores WHERE usuario_id=? LIMIT 1", (u["id"],)).fetchone()
    j_act = dict(j_act_row) if j_act_row else None

    if rol_deportivo == "ninguno":
        if j_act:
            ahora_s = _ahora_str()
            conn.execute(
                "UPDATE ofertas_fichaje SET estado='Anulada', respondida_en=? WHERE estado IN ('Pendiente', 'Pendiente_Club') AND (jugador_id=? OR capitan_id=?)",
                (ahora_s, j_act["id"], j_act["id"]),
            )
            conn.execute(
                "UPDATE jugadores SET usuario_id=NULL, es_capitan=0 WHERE id=?",
                (j_act["id"],),
            )
            crear_notificacion(
                conn,
                u["id"],
                "rol_deportivo",
                "Tu cuenta quedó configurada únicamente como participante (sin ficha de jugador).",
                f"user:{u['id']}",
            )
        sincronizar_anotadores_abiertos(conn)
        return {"ok": True}

    dest_eq_id = None if rol_deportivo == "libre" else int(equipo_id)

    # Resolver qué ficha de jugador quedará vinculada a este usuario
    if jugador_existente_id is not None:
        j_ex = conn.execute("SELECT * FROM jugadores WHERE id=?", (int(jugador_existente_id),)).fetchone()
        if not j_ex:
            raise HTTPException(404, "La ficha de jugador seleccionada no existe.")
        if j_act and j_act["id"] != j_ex["id"]:
            conn.execute("UPDATE jugadores SET usuario_id=NULL, es_capitan=0 WHERE id=?", (j_act["id"],))
        admin_vincular_usuario(conn, j_ex["id"], u["id"])
        j_target = dict(conn.execute("SELECT * FROM jugadores WHERE id=?", (j_ex["id"],)).fetchone())
    elif j_act is not None:
        j_target = j_act
    else:
        cbase = motor_cuotas.CUOTA_BASE_POSICION.get(posicion, 3.0)
        cur = conn.execute(
            "INSERT INTO jugadores (equipo_id, nombre, posicion, dorsal, cuota_base, es_capitan, usuario_id) VALUES (?,?,?,?,?,0,?)",
            (dest_eq_id, u["nombre"], posicion, dorsal, round(float(cbase), 2), u["id"]),
        )
        j_target = dict(conn.execute("SELECT * FROM jugadores WHERE id=?", (cur.lastrowid,)).fetchone())
        if dest_eq_id is not None:
            eq_row = conn.execute("SELECT nombre FROM equipos WHERE id=?", (dest_eq_id,)).fetchone()
            conn.execute(
                "INSERT INTO movimientos_fichaje (jugador_id, de_equipo_id, a_equipo_id, tipo, fecha, nota) VALUES (?,NULL,?,'admin',?,?)",
                (j_target["id"], dest_eq_id, _ahora_str(), "Alta directa desde Usuarios y Roles"),
            )
            crear_notificacion(
                conn,
                u["id"],
                "fichaje_admin",
                f"Fuiste designado {rol_deportivo} en {eq_row['nombre'] if eq_row else 'tu equipo'}.",
                f"jug:{j_target['id']}",
            )
        else:
            crear_notificacion(
                conn,
                u["id"],
                "fichaje_admin",
                "Tu cuenta fue registrada como Agente libre para recibir ofertas de equipos.",
                f"jug:{j_target['id']}",
            )
        if rol_deportivo == "capitan":
            admin_asignar_capitan(conn, dest_eq_id, j_target["id"])
        sincronizar_anotadores_abiertos(conn)
        return {"ok": True, "jugador_id": j_target["id"]}

    # Actualizar posición y dorsal si el jugador ya existía
    cbase_upd = j_target["cuota_base"]
    if j_target["posicion"] != posicion:
        cbase_upd = motor_cuotas.CUOTA_BASE_POSICION.get(posicion, 3.0)
    conn.execute(
        "UPDATE jugadores SET posicion=?, dorsal=?, cuota_base=? WHERE id=?",
        (posicion, dorsal, round(float(cbase_upd), 2), j_target["id"]),
    )

    if j_target["equipo_id"] != dest_eq_id:
        admin_mover_jugador_atomico(conn, j_target["id"], dest_eq_id, "Asignación desde Usuarios y Roles")
        j_target = dict(conn.execute("SELECT * FROM jugadores WHERE id=?", (j_target["id"],)).fetchone())

    if rol_deportivo == "capitan":
        if not j_target["es_capitan"]:
            admin_asignar_capitan(conn, dest_eq_id, j_target["id"])
            eq_row = conn.execute("SELECT nombre FROM equipos WHERE id=?", (dest_eq_id,)).fetchone()
            crear_notificacion(
                conn,
                u["id"],
                "capitan_asignado",
                f"Fuiste designado capitán de {eq_row['nombre'] if eq_row else 'tu equipo'}.",
                f"jug:{j_target['id']}",
            )
    else:
        if j_target["es_capitan"]:
            conn.execute("UPDATE jugadores SET es_capitan=0 WHERE id=?", (j_target["id"],))
            conn.execute(
                "UPDATE ofertas_fichaje SET estado='Anulada', respondida_en=? WHERE capitan_id=? AND estado IN ('Pendiente', 'Pendiente_Club')",
                (_ahora_str(), j_target["id"]),
            )

    sincronizar_anotadores_abiertos(conn)
    return {"ok": True, "jugador_id": j_target["id"]}


def admin_eliminar_usuario_atomico(conn: sqlite3.Connection, target_user_id: int, actor_admin_id: int) -> dict:
    """Elimina una cuenta de usuario, desvincula su ficha de jugador si tenía una y anula ofertas pendientes."""
    u = conn.execute("SELECT id, rol FROM usuarios WHERE id=?", (int(target_user_id),)).fetchone()
    if not u:
        raise HTTPException(404, "Usuario no encontrado.")
    if u["id"] == int(actor_admin_id):
        raise HTTPException(400, "No puedes eliminar tu propia cuenta de administrador.")
    if u["rol"] == "admin":
        otros = conn.execute(
            "SELECT COUNT(*) FROM usuarios WHERE rol='admin' AND verificado=1 AND id!=?",
            (u["id"],),
        ).fetchone()[0]
        if otros == 0:
            raise HTTPException(400, "Debe quedar al menos otro administrador activo.")

    j = conn.execute("SELECT id FROM jugadores WHERE usuario_id=?", (u["id"],)).fetchone()
    if j:
        ahora_s = _ahora_str()
        conn.execute(
            "UPDATE ofertas_fichaje SET estado='Anulada', respondida_en=? WHERE estado IN ('Pendiente', 'Pendiente_Club') AND (jugador_id=? OR capitan_id=?)",
            (ahora_s, j["id"], j["id"]),
        )
        conn.execute("UPDATE jugadores SET usuario_id=NULL, es_capitan=0 WHERE id=?", (j["id"],))

    conn.execute("DELETE FROM usuarios WHERE id=?", (u["id"],))
    return {"ok": True}
