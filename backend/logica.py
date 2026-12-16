"""Lógica de negocio del torneo: tabla con H2H, goleadores, ranking, round-robin, tickets y liquidación atómica."""
from __future__ import annotations

import datetime as dt
import json
import sqlite3
from collections import defaultdict

from fastapi import HTTPException

from . import motor_cuotas


def obtener_torneo_actual_id(conn: sqlite3.Connection) -> int:
    r = conn.execute("SELECT id FROM torneos WHERE es_actual=1 ORDER BY id DESC LIMIT 1").fetchone()
    if r:
        return int(r["id"])
    r2 = conn.execute("SELECT id FROM torneos ORDER BY id DESC LIMIT 1").fetchone()
    return int(r2["id"]) if r2 else 1


def resolver_torneo_id(conn: sqlite3.Connection, torneo_id: int | None = None) -> int:
    if torneo_id is not None:
        ex = conn.execute("SELECT id FROM torneos WHERE id=?", (int(torneo_id),)).fetchone()
        if ex:
            return int(ex["id"])
    return obtener_torneo_actual_id(conn)


def listar_torneos(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute(
        """SELECT t.*,
                  (SELECT COUNT(*) FROM partidos p WHERE COALESCE(p.torneo_id, 1) = t.id) AS total_partidos,
                  (SELECT COUNT(*) FROM partidos p WHERE COALESCE(p.torneo_id, 1) = t.id AND p.estado='Finalizado') AS partidos_finalizados
           FROM torneos t
           ORDER BY t.es_actual DESC, t.id DESC"""
    ).fetchall()
    return [dict(r) for r in rows]


def calcular_tabla(conn: sqlite3.Connection, torneo_id: int | None = None) -> list[dict]:
    """Tabla de posiciones: Pts -> DG -> GF -> Enfrentamiento directo (H2H) + racha V/E/D últimos 5."""
    tid = resolver_torneo_id(conn, torneo_id)
    equipos = [dict(r) for r in conn.execute("SELECT * FROM equipos ORDER BY orden, nombre")]
    stats = {
        e["id"]: {
            "equipo_id": e["id"], "nombre": e["nombre"], "abreviatura": e["abreviatura"], "color": e["color"],
            "fuerza_base": float(e.get("fuerza_base") or 0.0),
            "pj": 0, "g": 0, "e": 0, "p": 0, "gf": 0, "gc": 0, "dg": 0, "pts": 0, "racha": [],
        }
        for e in equipos
    }
    h2h: dict[tuple[int, int], int] = defaultdict(int)  # puntos de A contra B

    partidos = conn.execute(
        """SELECT * FROM partidos
           WHERE estado='Finalizado' AND goles_local IS NOT NULL AND goles_visitante IS NOT NULL
             AND COALESCE(llave_codigo, '') = ''
             AND COALESCE(torneo_id, 1) = ?
           ORDER BY fecha_hora ASC, id ASC""",
        (tid,),
    ).fetchall()
    for p in partidos:
        h, a = p["local_id"], p["visitante_id"]
        if h not in stats or a not in stats:
            continue
        gh, ga = int(p["goles_local"]), int(p["goles_visitante"])
        sh, sa = stats[h], stats[a]
        sh["pj"] += 1; sa["pj"] += 1
        sh["gf"] += gh; sh["gc"] += ga
        sa["gf"] += ga; sa["gc"] += gh
        if gh > ga:
            sh["g"] += 1; sh["pts"] += 3; sh["racha"].append("V")
            sa["p"] += 1; sa["racha"].append("D")
            h2h[(h, a)] += 3
        elif gh < ga:
            sa["g"] += 1; sa["pts"] += 3; sa["racha"].append("V")
            sh["p"] += 1; sh["racha"].append("D")
            h2h[(a, h)] += 3
        else:
            sh["e"] += 1; sh["pts"] += 1; sh["racha"].append("E")
            sa["e"] += 1; sa["pts"] += 1; sa["racha"].append("E")
            h2h[(h, a)] += 1; h2h[(a, h)] += 1

    lista = []
    for st in stats.values():
        st["dg"] = st["gf"] - st["gc"]
        st["racha"] = st["racha"][-5:]
        lista.append(st)

    # Orden base por Pts, DG, GF y luego desempate H2H entre empatados exactamente en (Pts, DG, GF)
    lista.sort(key=lambda x: (-x["pts"], -x["dg"], -x["gf"], x["nombre"].lower()))
    i = 0
    while i < len(lista):
        j = i + 1
        while j < len(lista) and (lista[j]["pts"], lista[j]["dg"], lista[j]["gf"]) == (lista[i]["pts"], lista[i]["dg"], lista[i]["gf"]):
            j += 1
        if j - i > 1:
            grupo = lista[i:j]
            ids = {x["equipo_id"] for x in grupo}
            grupo.sort(
                key=lambda x: (
                    -sum(h2h[(x["equipo_id"], o)] for o in ids if o != x["equipo_id"]),
                    x["nombre"].lower(),
                )
            )
            lista[i:j] = grupo
        i = j

    for pos, st in enumerate(lista, start=1):
        st["pos"] = pos
    return lista


def calcular_goleadores(conn: sqlite3.Connection, torneo_id: int | None = None, todos_torneos: bool = False) -> list[dict]:
    if todos_torneos:
        rows = conn.execute(
            """
            SELECT j.id AS jugador_id, j.nombre, j.posicion, j.equipo_id,
                   COALESCE(j.valor_mercado, 50.0) AS valor_mercado,
                   COALESCE(e.nombre, 'Agente libre') AS equipo,
                   COALESCE(e.abreviatura, 'LIB') AS abreviatura,
                   COALESCE(e.color, '#10b981') AS color,
                   SUM(g.cantidad) AS goles
            FROM goles_partido g
            JOIN partidos p ON p.id = g.partido_id AND p.estado = 'Finalizado'
            JOIN jugadores j ON j.id = g.jugador_id
            LEFT JOIN equipos e ON e.id = j.equipo_id
            WHERE g.cantidad > 0
            GROUP BY j.id
            ORDER BY goles DESC, j.nombre ASC
            """
        ).fetchall()
    else:
        tid = resolver_torneo_id(conn, torneo_id)
        rows = conn.execute(
            """
            SELECT j.id AS jugador_id, j.nombre, j.posicion, j.equipo_id,
                   COALESCE(j.valor_mercado, 50.0) AS valor_mercado,
                   COALESCE(e.nombre, 'Agente libre') AS equipo,
                   COALESCE(e.abreviatura, 'LIB') AS abreviatura,
                   COALESCE(e.color, '#10b981') AS color,
                   SUM(g.cantidad) AS goles
            FROM goles_partido g
            JOIN partidos p ON p.id = g.partido_id AND p.estado = 'Finalizado' AND COALESCE(p.torneo_id, 1) = ?
            JOIN jugadores j ON j.id = g.jugador_id
            LEFT JOIN equipos e ON e.id = j.equipo_id
            WHERE g.cantidad > 0
            GROUP BY j.id
            ORDER BY goles DESC, j.nombre ASC
            """,
            (tid,),
        ).fetchall()
    return [{"pos": idx, **dict(r)} for idx, r in enumerate(rows, start=1)]


def calcular_ranking(conn: sqlite3.Connection, current_user_id: int | None = None) -> list[dict]:
    cfg = conn.execute("SELECT saldo_inicial FROM torneo_config WHERE id=1").fetchone()
    saldo_ini = float(cfg["saldo_inicial"])
    users = conn.execute(
        "SELECT id, nombre, correo, rol, saldo, bonos_recibidos FROM usuarios WHERE verificado=1 ORDER BY saldo DESC, nombre ASC"
    ).fetchall()
    t_stats = {
        r["user_id"]: dict(r)
        for r in conn.execute(
            """
            SELECT user_id,
                   SUM(CASE WHEN estado='Ganado' THEN 1 ELSE 0 END) AS ganados,
                   SUM(CASE WHEN estado='Perdido' THEN 1 ELSE 0 END) AS perdidos,
                   SUM(CASE WHEN estado='Pendiente' THEN 1 ELSE 0 END) AS pendientes,
                   MAX(CASE WHEN estado='Ganado' THEN cuota_total ELSE 0 END) AS mayor_cuota
            FROM tickets
            GROUP BY user_id
            """
        )
    }
    out = []
    for pos, u in enumerate(users, start=1):
        st = t_stats.get(u["id"], {})
        gan = int(st.get("ganados") or 0)
        per = int(st.get("perdidos") or 0)
        resueltos = gan + per
        out.append({
            "pos": pos,
            "user_id": u["id"],
            "nombre": u["nombre"],
            "es_tu": u["id"] == current_user_id,
            "saldo": round(float(u["saldo"]), 2),
            "saldo_inicial": saldo_ini,
            "bonos_recibidos": round(float(u["bonos_recibidos"] or 0), 2),
            "ganados": gan,
            "perdidos": per,
            "resueltos": resueltos,
            "pendientes": int(st.get("pendientes") or 0),
            "pct_acierto": round((gan / resueltos) * 100.0, 1) if resueltos > 0 else 0.0,
            "mayor_cuota": round(float(st.get("mayor_cuota") or 0), 2),
        })
    return out


def obtener_partidos_enriquecidos(conn: sqlite3.Connection, torneo_id: int | None = None) -> list[dict]:
    tid = resolver_torneo_id(conn, torneo_id)
    equipos = {r["id"]: dict(r) for r in conn.execute("SELECT * FROM equipos")}
    jugs_por_eq: dict[int, list[dict]] = defaultdict(list)
    for j in conn.execute(
        """SELECT * FROM jugadores
           WHERE equipo_id IS NOT NULL
           ORDER BY es_capitan DESC,
                    CASE posicion WHEN 'Delantero' THEN 1 WHEN 'Mediocampista' THEN 2 WHEN 'Defensa' THEN 3 ELSE 4 END,
                    nombre"""
    ):
        jugs_por_eq[j["equipo_id"]].append(dict(j))

    goles_por_part: dict[int, list[dict]] = defaultdict(list)
    for g in conn.execute(
        """SELECT g.partido_id, g.jugador_id, g.cantidad, j.nombre, j.equipo_id
           FROM goles_partido g JOIN jugadores j ON j.id = g.jugador_id WHERE g.cantidad > 0"""
    ):
        goles_por_part[g["partido_id"]].append(dict(g))

    partidos = conn.execute(
        "SELECT * FROM partidos WHERE COALESCE(torneo_id, 1)=? ORDER BY jornada ASC, fecha_hora ASC, id ASC",
        (tid,),
    ).fetchall()
    out = []
    for p in partidos:
        h = equipos.get(p["local_id"])
        a = equipos.get(p["visitante_id"])
        if not h or not a:
            continue

        # Si el partido ya inició o finalizó y tiene foto congelada de plantillas, usar esa foto inmutable
        snap_h = None
        snap_a = None
        if p["estado"] in ("En vivo", "Finalizado"):
            if "plantilla_local_json" in p.keys() and p["plantilla_local_json"]:
                try:
                    snap_h = json.loads(p["plantilla_local_json"])
                except Exception:
                    snap_h = None
            if "plantilla_visitante_json" in p.keys() and p["plantilla_visitante_json"]:
                try:
                    snap_a = json.loads(p["plantilla_visitante_json"])
                except Exception:
                    snap_a = None

        jugs_h = snap_h if snap_h is not None else jugs_por_eq[h["id"]]
        jugs_a = snap_a if snap_a is not None else jugs_por_eq[a["id"]]

        try:
            cuotas = json.loads(p["cuotas_json"] or "{}")
        except Exception:
            cuotas = {}
        base_pareja = motor_cuotas.calcular_cuotas_desde_lambdas(1.35, 1.35, jugs_h, jugs_a)
        for mk, mval in base_pareja.items():
            if mk not in cuotas:
                cuotas[mk] = mval

        # En partidos Abiertos, el mercado Anotador refleja estrictamente las plantillas vigentes (sin agentes libres)
        if p["estado"] == "Abierto":
            anot_prev = cuotas.get("anotador") or {}
            anot_vig = {}
            for j in jugs_h + jugs_a:
                jid_s = str(j["id"])
                anot_vig[jid_s] = anot_prev.get(jid_s) or base_pareja["anotador"].get(jid_s) or round(float(j.get("cuota_base") or 3.0), 2)
            cuotas["anotador"] = anot_vig

        try:
            susp = json.loads(p["mercados_suspendidos"] or "[]") if "mercados_suspendidos" in p.keys() else []
        except Exception:
            susp = []
        un_t = bool(p["un_tiempo"]) if "un_tiempo" in p.keys() else False
        if un_t:
            cuotas.pop("goles_1t", None)
            cuotas.pop("goles_2t", None)

        out.append({
            "id": p["id"],
            "torneo_id": int(p["torneo_id"] or 1) if "torneo_id" in p.keys() else 1,
            "fase": p["fase"],
            "jornada": p["jornada"],
            "fecha_hora": p["fecha_hora"],
            "cancha": p["cancha"],
            "estado": p["estado"],
            "minuto": p["minuto"] or "",
            "goles_1t_local": p["goles_1t_local"],
            "goles_1t_visitante": p["goles_1t_visitante"],
            "goles_local": p["goles_local"],
            "goles_visitante": p["goles_visitante"],
            "autogoles_local": int(p["autogoles_local"] or 0) if "autogoles_local" in p.keys() else 0,
            "autogoles_visitante": int(p["autogoles_visitante"] or 0) if "autogoles_visitante" in p.keys() else 0,
            "primer_gol": p["primer_gol"] if "primer_gol" in p.keys() else None,
            "cuotas_manuales": bool(p["cuotas_manuales"]) if "cuotas_manuales" in p.keys() else False,
            "plantilla_congelada": snap_h is not None and snap_a is not None,
            "liquidado": bool(p["liquidado"]),
            "mercados_suspendidos": susp,
            "un_tiempo": un_t,
            "cierre_auto": bool(p["cierre_auto"]) if "cierre_auto" in p.keys() else False,
            "goleadores_no_registrados": bool(p["goleadores_no_registrados"]) if "goleadores_no_registrados" in p.keys() else False,
            "llave_codigo": p["llave_codigo"] if "llave_codigo" in p.keys() else None,
            "ganador_penales_id": p["ganador_penales_id"] if "ganador_penales_id" in p.keys() else None,
            "local": h,
            "visitante": a,
            "jugadores_local": jugs_h,
            "jugadores_visitante": jugs_a,
            "goleadores": goles_por_part[p["id"]],
            "cuotas": cuotas,
        })
    return out


def generar_round_robin(equipo_ids: list[int], ida_y_vuelta: bool = False) -> list[tuple[int, int, int]]:
    """Algoritmo del círculo: devuelve [(jornada, local_id, visitante_id), ...]."""
    ids = list(equipo_ids)
    if len(ids) < 2:
        raise HTTPException(400, "Necesitas al menos 2 equipos para generar el fixture.")
    if len(ids) % 2 == 1:
        ids.append(-1)  # Bye
    n = len(ids)
    rondas = []
    rot = ids[:]
    for j in range(1, n):
        for i in range(n // 2):
            a, b = rot[i], rot[n - 1 - i]
            if a != -1 and b != -1:
                if (j + i) % 2 == 0:
                    rondas.append((j, a, b))
                else:
                    rondas.append((j, b, a))
        rot = [rot[0]] + [rot[-1]] + rot[1:-1]
    if ida_y_vuelta:
        offset = n - 1
        vuelta = [(j + offset, b, a) for (j, a, b) in rondas]
        rondas.extend(vuelta)
    return rondas


def _etiqueta_mercado(mercado: str, eleccion: str, partido: dict, jugadores_map: dict[int, dict]) -> str:
    h, a = partido["local"]["nombre"], partido["visitante"]["nombre"]
    if mercado == "1x2":
        return {"1": f"Gana {h}", "X": "Empate", "2": f"Gana {a}"}[eleccion]
    if mercado == "doble_oportunidad":
        return {"1X": f"{h} o Empate (1X)", "X2": f"Empate o {a} (X2)", "12": f"{h} o {a} (12)"}[eleccion]
    if mercado == "primer_gol":
        return {"1": f"Primero en marcar: {h}", "ninguno": "Primero en marcar: Sin goles", "2": f"Primero en marcar: {a}"}[eleccion]
    mapa_ou = {
        "mas_0_5": "Más de 0.5 goles", "menos_0_5": "Menos de 0.5 goles",
        "mas_1_5": "Más de 1.5 goles", "menos_1_5": "Menos de 1.5 goles",
        "mas_2_5": "Más de 2.5 goles", "menos_2_5": "Menos de 2.5 goles",
        "mas_3_5": "Más de 3.5 goles", "menos_3_5": "Menos de 3.5 goles",
    }
    if mercado == "total_goles":
        return mapa_ou[eleccion]
    if mercado == "goles_local":
        return f"{h}: {mapa_ou[eleccion]}"
    if mercado == "goles_visitante":
        return f"{a}: {mapa_ou[eleccion]}"
    if mercado == "goles_1t":
        return f"1er Tiempo: {mapa_ou[eleccion]}"
    if mercado == "goles_2t":
        return f"2do Tiempo: {mapa_ou[eleccion]}"
    if mercado == "ambos_anotan":
        return "Ambos anotan: Sí" if eleccion == "si" else "Ambos anotan: No"
    if mercado == "par_impar":
        return "Total goles: Par" if eleccion == "par" else "Total goles: Impar"
    if mercado == "autogol":
        return "Habrá autogol: Sí" if eleccion == "si" else "Habrá autogol: No"
    if mercado == "marcador_exacto":
        return "Marcador exacto: Otro resultado" if eleccion == "otro" else f"Marcador exacto: {eleccion}"
    if mercado == "anotador":
        j = jugadores_map.get(int(eleccion))
        return f"Anota gol: {j['nombre']}" if j else f"Anota jugador #{eleccion}"
    return f"{mercado}: {eleccion}"


def sincronizar_cierres_automaticos(conn: sqlite3.Connection, ahora_lima: dt.datetime | None = None) -> int:
    """Cierra apuestas (pasa a En vivo y congela plantillas) de partidos Abiertos con cierre_auto=1 cuya hora de inicio (Lima UTC-5) ya llegó."""
    from . import fichajes

    if ahora_lima is None:
        ahora_lima = dt.datetime.now(dt.timezone(dt.timedelta(hours=-5))).replace(tzinfo=None)

    filas = conn.execute(
        "SELECT id, fecha_hora, plantilla_local_json FROM partidos WHERE estado='Abierto' AND COALESCE(cierre_auto, 0)=1"
    ).fetchall()
    cerrados = 0
    for r in filas:
        fh = (r["fecha_hora"] or "").strip()
        if not fh:
            continue
        try:
            dt_ini = dt.datetime.fromisoformat(fh)
        except ValueError:
            continue
        if ahora_lima >= dt_ini:
            if not r["plantilla_local_json"]:
                fichajes.congelar_plantillas_partido(conn, r["id"])
            conn.execute(
                "UPDATE partidos SET estado='En vivo', minuto='En juego', goles_local=COALESCE(goles_local,0), goles_visitante=COALESCE(goles_visitante,0) WHERE id=?",
                (r["id"],),
            )
            cerrados += 1
    return cerrados


def crear_tickets_atomico(conn: sqlite3.Connection, user_id: int, tipo: str, selecciones: list[dict], monto_combinada: float | None) -> dict:
    """Crea 1 ticket Combinada o N tickets Simples en una transacción BEGIN IMMEDIATE."""
    if tipo == "Simple" and len(selecciones) < 1:
        raise HTTPException(400, "Selecciona al menos 1 opción.")
    if tipo == "Combinada" and len(selecciones) < 2:
        raise HTTPException(400, "Una combinada requiere al menos 2 selecciones.")

    sincronizar_cierres_automaticos(conn)
    # Cargar todos los partidos de todos los torneos para validar selecciones
    torneos_ids = {int(r["torneo_id"] or 1) for r in conn.execute("SELECT DISTINCT COALESCE(torneo_id, 1) AS torneo_id FROM partidos")}
    partidos_map: dict[int, dict] = {}
    for tid_k in torneos_ids:
        for p_enr in obtener_partidos_enriquecidos(conn, tid_k):
            partidos_map[p_enr["id"]] = p_enr
    jugs_map = {r["id"]: dict(r) for r in conn.execute("SELECT * FROM jugadores")}

    # Validar cada selección contra el servidor (estado Abierto + cuota oficial)
    validadas = []
    for s in selecciones:
        pid = int(s["partido_id"])
        p = partidos_map.get(pid)
        if not p:
            raise HTTPException(404, f"Partido #{pid} no encontrado.")
        if p["estado"] != "Abierto":
            raise HTTPException(409, f"El partido {p['local']['nombre']} vs {p['visitante']['nombre']} ya no está abierto ({p['estado']}).")
        m, el = s["mercado"], str(s["eleccion"])
        if p.get("un_tiempo") and m in ("goles_1t", "goles_2t"):
            raise HTTPException(409, "Este partido es de un solo tiempo; los mercados de 1er y 2do tiempo no están disponibles.")
        cuota = (p["cuotas"].get(m) or {}).get(el)
        if m in p["mercados_suspendidos"]:
            raise HTTPException(409, "Ese mercado fue suspendido por el administrador para este partido.")
        if cuota is None or float(cuota) < motor_cuotas.MIN_CUOTA:
            raise HTTPException(400, f"Cuota no disponible para {m} / {el}.")
        validadas.append({
            "partido_id": pid,
            "torneo_id": int(p.get("torneo_id") or 1),
            "mercado": m,
            "eleccion": el,
            "cuota": round(float(cuota), 2),
            "etiqueta": _etiqueta_mercado(m, el, p, jugs_map),
            "monto": float(s.get("monto") or 0),
        })

    # Validar compatibilidad conjunta en Combinada (incluyendo N piernas del mismo partido, rangos y goleadores)
    if tipo == "Combinada":
        por_partido: dict[int, list[dict]] = defaultdict(list)
        for v in validadas:
            por_partido[v["partido_id"]].append(v)
        jug_eq_map = {jid: j["equipo_id"] for jid, j in jugs_map.items()}
        for pid, grupo in por_partido.items():
            if len(grupo) > 1:
                p = partidos_map[pid]
                if not motor_cuotas.es_conjunto_compatible_partido(
                    grupo, p["local"]["id"], p["visitante"]["id"], jug_eq_map
                ):
                    etiquetas = ", ".join(f"'{x['etiqueta']}'" for x in grupo)
                    raise HTTPException(
                        400,
                        f"Combinación contradictoria o redundante en {p['local']['nombre']} vs {p['visitante']['nombre']}: {etiquetas}.",
                    )

    u = conn.execute("SELECT saldo FROM usuarios WHERE id=?", (user_id,)).fetchone()
    saldo_actual = round(float(u["saldo"]), 2)

    if tipo == "Combinada":
        monto_tot = round(float(monto_combinada or 0), 2)
        if monto_tot <= 0:
            raise HTTPException(400, "El monto de la apuesta debe ser mayor a 0.")
        if monto_tot > saldo_actual + 1e-9:
            raise HTTPException(400, f"Saldo insuficiente (disponible: $ {saldo_actual:.2f}).")
        cuota_tot = 1.0
        for v in validadas:
            cuota_tot *= v["cuota"]
        cuota_tot = round(cuota_tot, 2)
        gan_pot = round(monto_tot * cuota_tot, 2)
        tid_t = validadas[0].get("torneo_id", obtener_torneo_actual_id(conn))
        cur = conn.execute(
            "INSERT INTO tickets (user_id, torneo_id, tipo, monto, cuota_total, ganancia_potencial) VALUES (?, ?, 'Combinada', ?, ?, ?)",
            (user_id, tid_t, monto_tot, cuota_tot, gan_pot),
        )
        tid = cur.lastrowid
        for v in validadas:
            conn.execute(
                "INSERT INTO ticket_piernas (ticket_id, partido_id, mercado, eleccion, etiqueta, cuota) VALUES (?,?,?,?,?,?)",
                (tid, v["partido_id"], v["mercado"], v["eleccion"], v["etiqueta"], v["cuota"]),
            )
        creados = [tid]
    else:
        monto_tot = round(sum(round(v["monto"], 2) for v in validadas), 2)
        if any(v["monto"] <= 0 for v in validadas):
            raise HTTPException(400, "Cada apuesta simple debe tener un monto mayor a 0.")
        if monto_tot > saldo_actual + 1e-9:
            raise HTTPException(400, f"Saldo insuficiente (necesitas $ {monto_tot:.2f}, disponible: $ {saldo_actual:.2f}).")
        creados = []
        for v in validadas:
            m_s = round(v["monto"], 2)
            gan_pot = round(m_s * v["cuota"], 2)
            cur = conn.execute(
                "INSERT INTO tickets (user_id, torneo_id, tipo, monto, cuota_total, ganancia_potencial) VALUES (?, ?, 'Simple', ?, ?, ?)",
                (user_id, v.get("torneo_id", obtener_torneo_actual_id(conn)), m_s, v["cuota"], gan_pot),
            )
            tid = cur.lastrowid
            conn.execute(
                "INSERT INTO ticket_piernas (ticket_id, partido_id, mercado, eleccion, etiqueta, cuota) VALUES (?,?,?,?,?,?)",
                (tid, v["partido_id"], v["mercado"], v["eleccion"], v["etiqueta"], v["cuota"]),
            )
            creados.append(tid)

    nuevo_saldo = round(saldo_actual - monto_tot, 2)
    conn.execute("UPDATE usuarios SET saldo=? WHERE id=?", (nuevo_saldo, user_id))
    return {"ok": True, "tickets_ids": creados, "saldo": nuevo_saldo}


def _recalcular_tickets_afectados(conn: sqlite3.Connection, partido_id: int) -> int:
    """Recalcula atómicamente todos los tickets con piernas en partido_id y ajusta saldos por delta exacto."""
    tids = [r[0] for r in conn.execute("SELECT DISTINCT ticket_id FROM ticket_piernas WHERE partido_id=?", (partido_id,))]
    ahora = dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    for tid in tids:
        t = conn.execute("SELECT * FROM tickets WHERE id=?", (tid,)).fetchone()
        piernas = conn.execute("SELECT * FROM ticket_piernas WHERE ticket_id=?", (tid,)).fetchall()
        estados = [p["estado"] for p in piernas]

        if any(e == "Perdida" for e in estados):
            nuevo_est = "Perdido"
            nuevo_cred = 0.0
            cuota_eff = float(t["cuota_total"])
        elif all(e == "Anulada" for e in estados):
            nuevo_est = "Anulado"
            nuevo_cred = round(float(t["monto"]), 2)
            cuota_eff = 1.0
        elif any(e == "Pendiente" for e in estados):
            nuevo_est = "Pendiente"
            nuevo_cred = 0.0
            cuota_eff = float(t["cuota_total"])
        else:
            # Todas Ganada o Anulada (y al menos una Ganada): Anulada cuenta como cuota 1.00
            cuota_eff = 1.0
            for p in piernas:
                if p["estado"] == "Ganada":
                    cuota_eff *= float(p["cuota"])
            cuota_eff = round(cuota_eff, 2)
            nuevo_est = "Ganado"
            nuevo_cred = round(float(t["monto"]) * cuota_eff, 2)

        prev_cred = round(float(t["monto_acreditado"] or 0.0), 2)
        delta = round(nuevo_cred - prev_cred, 2)
        if abs(delta) >= 0.005:
            conn.execute("UPDATE usuarios SET saldo = ROUND(saldo + ?, 2) WHERE id=?", (delta, t["user_id"]))

        gan_final = nuevo_cred if nuevo_est == "Ganado" else 0.0
        liq_en = ahora if nuevo_est != "Pendiente" else None
        conn.execute(
            """UPDATE tickets
               SET estado=?, cuota_total=?, ganancia_final=?, monto_acreditado=?, liquidado_en=?
               WHERE id=?""",
            (nuevo_est, cuota_eff, gan_final, nuevo_cred, liq_en, tid),
        )
    return len(tids)


def liquidar_partido_atomico(
    conn: sqlite3.Connection,
    partido_id: int,
    g1h: int,
    g1a: int,
    gfh: int,
    gfa: int,
    goles_jugadores: dict[int, int],
    autogoles_local: int = 0,
    autogoles_visitante: int = 0,
    primer_gol: str | None = None,
    ganador_penales_id: int | None = None,
    goleadores_no_registrados: bool = False,
) -> dict:
    p = conn.execute("SELECT * FROM partidos WHERE id=?", (partido_id,)).fetchone()
    if not p:
        raise HTTPException(404, "Partido no encontrado.")
    un_t = bool(p["un_tiempo"]) if "un_tiempo" in p.keys() else False
    if un_t:
        g1h_eff, g1a_eff = gfh, gfa
    else:
        if g1h > gfh or g1a > gfa:
            raise HTTPException(400, "Los goles del 1er tiempo no pueden superar a los goles finales.")
        g1h_eff, g1a_eff = g1h, g1a
    if autogoles_local < 0 or autogoles_visitante < 0:
        raise HTTPException(400, "Los autogoles no pueden ser negativos.")

    llave_cod = p["llave_codigo"] if "llave_codigo" in p.keys() else None
    pen_win_eff = None
    if llave_cod and gfh == gfa:
        if ganador_penales_id not in (p["local_id"], p["visitante_id"]):
            raise HTTPException(
                400,
                "En fase eliminatoria empatada debes indicar qué equipo ganó en penales para avanzar en la llave.",
            )
        pen_win_eff = int(ganador_penales_id)

    eq_local = conn.execute("SELECT nombre FROM equipos WHERE id=?", (p["local_id"],)).fetchone()
    eq_vis = conn.execute("SELECT nombre FROM equipos WHERE id=?", (p["visitante_id"],)).fetchone()
    nom_local = eq_local["nombre"] if eq_local else "Local"
    nom_vis = eq_vis["nombre"] if eq_vis else "Visitante"

    # Usar la foto congelada de plantillas del partido si existe; si no, congelarla ahora con las plantillas vigentes
    snap_h_raw = p["plantilla_local_json"] if "plantilla_local_json" in p.keys() else None
    snap_a_raw = p["plantilla_visitante_json"] if "plantilla_visitante_json" in p.keys() else None
    if snap_h_raw and snap_a_raw:
        snap_h = json.loads(snap_h_raw)
        snap_a = json.loads(snap_a_raw)
    else:
        cols_j = "id, equipo_id, nombre, posicion, dorsal, cuota_base, es_capitan"
        snap_h = [dict(r) for r in conn.execute(f"SELECT {cols_j} FROM jugadores WHERE equipo_id=? ORDER BY es_capitan DESC, nombre", (p["local_id"],))]
        snap_a = [dict(r) for r in conn.execute(f"SELECT {cols_j} FROM jugadores WHERE equipo_id=? ORDER BY es_capitan DESC, nombre", (p["visitante_id"],))]
        snap_h_raw = json.dumps(snap_h)
        snap_a_raw = json.dumps(snap_a)

    jug_eq_map: dict[int, int] = {}
    for j in snap_h:
        jug_eq_map[int(j["id"])] = p["local_id"]
    for j in snap_a:
        jug_eq_map[int(j["id"])] = p["visitante_id"]

    sin_gol_reg = bool(goleadores_no_registrados)
    if sin_gol_reg:
        goles_jugadores = {}
        autogoles_local = 0
        autogoles_visitante = 0

    suma_local = 0
    suma_vis = 0
    for jid, cant in goles_jugadores.items():
        c_int = int(cant)
        if c_int < 0:
            raise HTTPException(400, "La cantidad de goles de un jugador no puede ser negativa.")
        if c_int == 0:
            continue
        eq_id = jug_eq_map.get(int(jid))
        if eq_id is None:
            raise HTTPException(400, f"El jugador #{jid} no pertenece a ninguno de los dos equipos del partido.")
        if eq_id == p["local_id"]:
            suma_local += c_int
        else:
            suma_vis += c_int

    total_asignado_local = suma_local + int(autogoles_local)
    total_asignado_vis = suma_vis + int(autogoles_visitante)

    if not sin_gol_reg:
        if total_asignado_local != gfh:
            raise HTTPException(
                400,
                f"Los goles asignados a {nom_local} ({suma_local} de jugadores + {autogoles_local} autogol(es) = {total_asignado_local}) "
                f"no coinciden con sus Goles Finales ({gfh}).",
            )
        if total_asignado_vis != gfa:
            raise HTTPException(
                400,
                f"Los goles asignados a {nom_vis} ({suma_vis} de jugadores + {autogoles_visitante} autogol(es) = {total_asignado_vis}) "
                f"no coinciden con sus Goles Finales ({gfa}).",
            )

    pg_eff = motor_cuotas.inferir_primer_gol(g1h_eff, g1a_eff, gfh, gfa, primer_gol)
    db_g1h = None if un_t else g1h_eff
    db_g1a = None if un_t else g1a_eff

    conn.execute(
        """UPDATE partidos
           SET estado='Finalizado', minuto='FIN',
               goles_1t_local=?, goles_1t_visitante=?, goles_local=?, goles_visitante=?,
               autogoles_local=?, autogoles_visitante=?, primer_gol=?, ganador_penales_id=?,
               goleadores_no_registrados=?,
               plantilla_local_json=?, plantilla_visitante_json=?, liquidado=1
           WHERE id=?""",
        (db_g1h, db_g1a, gfh, gfa, int(autogoles_local), int(autogoles_visitante), pg_eff, pen_win_eff,
         1 if sin_gol_reg else 0, snap_h_raw, snap_a_raw, partido_id),
    )
    conn.execute("DELETE FROM goles_partido WHERE partido_id=?", (partido_id,))
    goleadores_ids: set[int] = set()
    for jid, cant in goles_jugadores.items():
        if int(cant) > 0:
            conn.execute("INSERT INTO goles_partido (partido_id, jugador_id, cantidad) VALUES (?,?,?)", (partido_id, int(jid), int(cant)))
            goleadores_ids.add(int(jid))

    hubo_autogol = (int(autogoles_local) + int(autogoles_visitante)) > 0
    piernas = conn.execute("SELECT id, mercado, eleccion FROM ticket_piernas WHERE partido_id=?", (partido_id,)).fetchall()
    for pr in piernas:
        est_p = motor_cuotas.evaluar_pierna(
            pr["mercado"], pr["eleccion"], g1h_eff, g1a_eff, gfh, gfa, goleadores_ids, hubo_autogol, pg_eff,
            goleadores_no_registrados=sin_gol_reg,
        )
        conn.execute("UPDATE ticket_piernas SET estado=? WHERE id=?", (est_p, pr["id"]))

    p_tid = int(p["torneo_id"] or 1) if "torneo_id" in p.keys() else 1
    n_tickets = _recalcular_tickets_afectados(conn, partido_id)
    ko_info = asegurar_ronda_eliminatoria(conn, p_tid)
    n_recalc = recalcular_cuotas_abiertos(conn, forzar_manuales=False, torneo_id=p_tid)
    return {
        "ok": True,
        "partido_id": partido_id,
        "tickets_actualizados": n_tickets,
        "primer_gol": pg_eff,
        "partidos_cuotas_recalculadas": n_recalc,
        "llaves_generadas": ko_info.get("creados", []),
    }


def anular_partido_atomico(conn: sqlite3.Connection, partido_id: int) -> dict:
    if not conn.execute("SELECT 1 FROM partidos WHERE id=?", (partido_id,)).fetchone():
        raise HTTPException(404, "Partido no encontrado.")
    conn.execute(
        "UPDATE partidos SET estado='Anulado', minuto='', goles_1t_local=NULL, goles_1t_visitante=NULL, goles_local=NULL, goles_visitante=NULL, autogoles_local=0, autogoles_visitante=0, liquidado=1 WHERE id=?",
        (partido_id,),
    )
    conn.execute("DELETE FROM goles_partido WHERE partido_id=?", (partido_id,))
    conn.execute("UPDATE ticket_piernas SET estado='Anulada' WHERE partido_id=?", (partido_id,))
    n_tickets = _recalcular_tickets_afectados(conn, partido_id)
    n_recalc = recalcular_cuotas_abiertos(conn, forzar_manuales=False)
    return {
        "ok": True,
        "partido_id": partido_id,
        "tickets_reembolsados": n_tickets,
        "partidos_cuotas_recalculadas": n_recalc,
    }


def reabrir_partido_atomico(conn: sqlite3.Connection, partido_id: int) -> dict:
    """Reinicia un partido (En vivo, Finalizado o Anulado) a Abierto, revirtiendo goles y tickets a Pendiente."""
    p = conn.execute("SELECT id FROM partidos WHERE id=?", (partido_id,)).fetchone()
    if not p:
        raise HTTPException(404, "Partido no encontrado.")
    conn.execute(
        """UPDATE partidos
           SET estado='Abierto', minuto='', cierre_auto=0,
               goles_1t_local=NULL, goles_1t_visitante=NULL,
               goles_local=NULL, goles_visitante=NULL,
               autogoles_local=0, autogoles_visitante=0,
               primer_gol=NULL, ganador_penales_id=NULL, goleadores_no_registrados=0,
               plantilla_local_json=NULL, plantilla_visitante_json=NULL,
               liquidado=0
           WHERE id=?""",
        (partido_id,),
    )
    conn.execute("DELETE FROM goles_partido WHERE partido_id=?", (partido_id,))
    conn.execute("UPDATE ticket_piernas SET estado='Pendiente' WHERE partido_id=?", (partido_id,))
    n_tickets = _recalcular_tickets_afectados(conn, partido_id)
    n_recalc = recalcular_cuotas_abiertos(conn, forzar_manuales=False)
    return {
        "ok": True,
        "partido_id": partido_id,
        "tickets_revertidos": n_tickets,
        "partidos_cuotas_recalculadas": n_recalc,
    }


def _reembolsar_lista_tickets_pendientes(conn: sqlite3.Connection, tickets_rows: list[sqlite3.Row], motivo_notif: str) -> dict:
    ahora = dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    ahora_iso = dt.datetime.now().strftime("%Y-%m-%dT%H:%M:%S")
    reembolsados = 0
    monto_total = 0.0
    por_usuario: dict[int, tuple[int, float]] = {}

    for t in tickets_rows:
        if t["estado"] != "Pendiente":
            continue
        monto = round(float(t["monto"]), 2)
        prev_cred = round(float(t["monto_acreditado"] or 0.0), 2)
        delta = round(monto - prev_cred, 2)
        if abs(delta) >= 0.005:
            conn.execute("UPDATE usuarios SET saldo = ROUND(saldo + ?, 2) WHERE id=?", (delta, t["user_id"]))
        conn.execute(
            "UPDATE tickets SET estado='Anulado', monto_acreditado=?, ganancia_final=0.0, liquidado_en=? WHERE id=?",
            (monto, ahora, t["id"]),
        )
        conn.execute("UPDATE ticket_piernas SET estado='Anulada' WHERE ticket_id=?", (t["id"],))
        reembolsados += 1
        monto_total = round(monto_total + monto, 2)
        cnt_u, sum_u = por_usuario.get(t["user_id"], (0, 0.0))
        por_usuario[t["user_id"]] = (cnt_u + 1, round(sum_u + monto, 2))

    for uid, (cnt_u, sum_u) in por_usuario.items():
        msg = f"{motivo_notif} Se reembolsaron $ {sum_u:.2f} de {cnt_u} ticket(s) pendiente(s)."
        conn.execute(
            "INSERT INTO notificaciones (usuario_id, tipo, mensaje, referencia, fecha) VALUES (?,?,?,?,?)",
            (uid, "ticket_reembolsado", msg[:260], "reembolso", ahora_iso),
        )

    return {"ok": True, "tickets_reembolsados": reembolsados, "monto_reembolsado": monto_total}


def reembolsar_tickets_pendientes_partido_atomico(conn: sqlite3.Connection, partido_id: int) -> dict:
    """Reembolsa y anula todos los tickets Pendientes que incluyan partido_id sin cambiar el estado del partido."""
    p = conn.execute(
        """SELECT p.id, el.nombre AS h_nom, ev.nombre AS a_nom
           FROM partidos p
           JOIN equipos el ON el.id = p.local_id
           JOIN equipos ev ON ev.id = p.visitante_id
           WHERE p.id=?""",
        (partido_id,),
    ).fetchone()
    if not p:
        raise HTTPException(404, "Partido no encontrado.")
    rows = conn.execute(
        """SELECT DISTINCT t.*
           FROM tickets t
           JOIN ticket_piernas tp ON tp.ticket_id = t.id
           WHERE tp.partido_id=? AND t.estado='Pendiente'""",
        (partido_id,),
    ).fetchall()
    return _reembolsar_lista_tickets_pendientes(
        conn, rows, f"Tickets pendientes de {p['h_nom']} vs {p['a_nom']} revertidos por actualización de cuotas."
    )


def reembolsar_todos_tickets_pendientes_atomico(conn: sqlite3.Connection) -> dict:
    """Reembolsa y anula todos los tickets Pendientes del torneo dejando partidos y usuarios intactos."""
    rows = conn.execute("SELECT * FROM tickets WHERE estado='Pendiente'").fetchall()
    return _reembolsar_lista_tickets_pendientes(
        conn, rows, "Todos los tickets pendientes fueron revertidos por el administrador para volver a apostar."
    )


def obtener_goles_por_jugador(conn: sqlite3.Connection, torneo_id: int | None = None) -> dict[int, int]:
    """Devuelve {jugador_id: goles_totales} acumulados en partidos finalizados del torneo."""
    if torneo_id is None:
        rows = conn.execute(
            """SELECT gp.jugador_id, SUM(gp.cantidad) AS goles
               FROM goles_partido gp
               JOIN partidos p ON p.id = gp.partido_id
               WHERE p.estado = 'Finalizado'
               GROUP BY gp.jugador_id"""
        ).fetchall()
    else:
        rows = conn.execute(
            """SELECT gp.jugador_id, SUM(gp.cantidad) AS goles
               FROM goles_partido gp
               JOIN partidos p ON p.id = gp.partido_id
               WHERE p.estado = 'Finalizado' AND COALESCE(p.torneo_id, 1) = ?
               GROUP BY gp.jugador_id""",
            (int(torneo_id),),
        ).fetchall()
    return {int(r["jugador_id"]): int(r["goles"] or 0) for r in rows}


def recalcular_cuotas_abiertos(conn: sqlite3.Connection, forzar_manuales: bool = False, torneo_id: int | None = None) -> int:
    """Recalcula dinámicamente las cuotas de todos los partidos Abiertos según la tabla actual,
    goles a favor/en contra, puestos y goles individuales de jugadores.

    - Respeta partidos marcados como `cuotas_manuales=1` salvo que `forzar_manuales=True`.
    - Nunca modifica cuotas ya congeladas en tickets emitidos (`ticket_piernas.cuota`).
    """
    tid = resolver_torneo_id(conn, torneo_id)
    cfg = conn.execute("SELECT margen_casa FROM torneo_config WHERE id=1").fetchone()
    margen = float(cfg["margen_casa"]) if cfg else 0.06
    tabla_map = {x["equipo_id"]: x for x in calcular_tabla(conn, tid)}
    goles_jug_map = obtener_goles_por_jugador(conn, tid)

    jugs_por_eq: dict[int, list[dict]] = defaultdict(list)
    for j in conn.execute("SELECT * FROM jugadores WHERE equipo_id IS NOT NULL ORDER BY id"):
        jugs_por_eq[j["equipo_id"]].append(dict(j))

    filtro_manual = "" if forzar_manuales else " AND COALESCE(cuotas_manuales, 0) = 0"
    abiertos = conn.execute(
        f"SELECT id, local_id, visitante_id FROM partidos WHERE estado = 'Abierto' AND COALESCE(torneo_id, 1) = ?{filtro_manual}",
        (tid,),
    ).fetchall()

    actualizados = 0
    for p in abiertos:
        cuotas = motor_cuotas.auto_calcular_desde_tabla(
            tabla_map,
            p["local_id"],
            p["visitante_id"],
            jugs_por_eq[p["local_id"]],
            jugs_por_eq[p["visitante_id"]],
            margen,
            goles_por_jugador=goles_jug_map,
        )
        if forzar_manuales:
            conn.execute(
                "UPDATE partidos SET cuotas_json=?, cuotas_manuales=0 WHERE id=?",
                (json.dumps(cuotas), p["id"]),
            )
        else:
            conn.execute(
                "UPDATE partidos SET cuotas_json=? WHERE id=?",
                (json.dumps(cuotas), p["id"]),
            )
        actualizados += 1
    return actualizados


# ================================================================ Ronda Eliminatoria Automática (Partidos 16, 17, 18 y 19)
LLAVES_META = {
    "SF1": {"numero": 16, "fase": "Semifinal", "jornada": 6, "titulo": "Semifinal 1", "hora": "17:09", "ph_local": "1.º Grupo A", "ph_vis": "4.º Grupo A"},
    "SF2": {"numero": 17, "fase": "Semifinal", "jornada": 6, "titulo": "Semifinal 2", "hora": "17:34", "ph_local": "2.º Grupo A", "ph_vis": "3.º Grupo A"},
    "3P":  {"numero": 18, "fase": "Tercer puesto", "jornada": 7, "titulo": "Juego por el lugar 3", "hora": "17:59", "ph_local": "Perdedor SF 1", "ph_vis": "Perdedor SF 2"},
    "FIN": {"numero": 19, "fase": "Final", "jornada": 8, "titulo": "Final", "hora": "18:24", "ph_local": "Ganador SF 1", "ph_vis": "Ganador SF 2"},
}


def _ganador_y_perdedor(p: dict | sqlite3.Row | None) -> tuple[int | None, int | None]:
    if not p or p["estado"] != "Finalizado" or p["goles_local"] is None or p["goles_visitante"] is None:
        return None, None
    lid, vid = int(p["local_id"]), int(p["visitante_id"])
    gl, gv = int(p["goles_local"]), int(p["goles_visitante"])
    if gl > gv:
        return lid, vid
    if gv > gl:
        return vid, lid
    pen = p["ganador_penales_id"] if "ganador_penales_id" in p.keys() else None
    if pen is not None and int(pen) in (lid, vid):
        g = int(pen)
        return g, (vid if g == lid else lid)
    return None, None


def _upsert_llave_partido(
    conn: sqlite3.Connection,
    codigo: str,
    local_id: int,
    visitante_id: int,
    fecha_base: str,
    tabla_map: dict[int, dict],
    goles_jug_map: dict[int, int],
    margen: float,
    torneo_id: int = 1,
) -> str | None:
    meta = LLAVES_META[codigo]
    fh = f"{fecha_base}T{meta['hora']}"
    ex = conn.execute(
        "SELECT * FROM partidos WHERE llave_codigo=? AND COALESCE(torneo_id, 1)=? LIMIT 1",
        (codigo, torneo_id),
    ).fetchone()
    jh = [dict(r) for r in conn.execute("SELECT * FROM jugadores WHERE equipo_id=?", (local_id,))]
    ja = [dict(r) for r in conn.execute("SELECT * FROM jugadores WHERE equipo_id=?", (visitante_id,))]
    cuotas = motor_cuotas.auto_calcular_desde_tabla(tabla_map, local_id, visitante_id, jh, ja, margen, goles_por_jugador=goles_jug_map)

    if not ex:
        auto_grp = conn.execute(
            "SELECT COUNT(*) FROM partidos WHERE COALESCE(llave_codigo, '') = '' AND COALESCE(torneo_id, 1)=? AND COALESCE(cierre_auto, 0) = 1",
            (torneo_id,),
        ).fetchone()[0]
        ahora_lima = dt.datetime.now(dt.timezone(dt.timedelta(hours=-5))).replace(tzinfo=None)
        try:
            ya_paso = dt.datetime.fromisoformat(fh) <= ahora_lima
        except ValueError:
            ya_paso = False
        cierre_def = 1 if (auto_grp > 0 and not ya_paso) else 0
        conn.execute(
            """INSERT INTO partidos (torneo_id, fase, jornada, local_id, visitante_id, fecha_hora, cancha, estado, cuotas_json, cuotas_manuales, llave_codigo, un_tiempo, cierre_auto)
               VALUES (?, ?, ?, ?, ?, ?, 'Cancha Principal FISI', 'Abierto', ?, 0, ?, 0, ?)""",
            (torneo_id, meta["fase"], meta["jornada"], local_id, visitante_id, fh, json.dumps(cuotas), codigo, cierre_def),
        )
        return codigo

    # Si ya existe pero sigue Abierto sin tickets y cambiaron los clasificados por corrección, actualizarlo
    if ex["estado"] == "Abierto" and (ex["local_id"] != local_id or ex["visitante_id"] != visitante_id):
        tiene_tk = conn.execute("SELECT 1 FROM ticket_piernas WHERE partido_id=? LIMIT 1", (ex["id"],)).fetchone()
        if not tiene_tk:
            conn.execute(
                "UPDATE partidos SET local_id=?, visitante_id=?, cuotas_json=?, cuotas_manuales=0 WHERE id=?",
                (local_id, visitante_id, json.dumps(cuotas), ex["id"]),
            )
            return codigo
    return None


def asegurar_ronda_eliminatoria(conn: sqlite3.Connection, torneo_id: int | None = None) -> dict:
    """Genera automáticamente partidos 16 y 17 tras cerrar la fase de grupos, y 18 y 19 tras cerrar semifinales."""
    tid = resolver_torneo_id(conn, torneo_id)
    grupos = conn.execute(
        "SELECT id, estado, fecha_hora FROM partidos WHERE COALESCE(llave_codigo, '') = '' AND COALESCE(torneo_id, 1)=? AND estado != 'Anulado'",
        (tid,),
    ).fetchall()
    creados: list[str] = []
    if not grupos:
        return {"creados": creados}

    grupos_fin = sum(1 for r in grupos if r["estado"] == "Finalizado")
    grupos_completos = grupos_fin == len(grupos) and len(grupos) > 0
    fecha_base = max((r["fecha_hora"] or "2026-12-14")[:10] for r in grupos)

    cfg = conn.execute("SELECT margen_casa FROM torneo_config WHERE id=1").fetchone()
    margen = float(cfg["margen_casa"]) if cfg else 0.06
    tabla = calcular_tabla(conn, tid)
    tabla_map = {x["equipo_id"]: x for x in tabla}
    goles_jug_map = obtener_goles_por_jugador(conn, tid)

    if grupos_completos and len(tabla) >= 4:
        t1, t2, t3, t4 = tabla[0]["equipo_id"], tabla[1]["equipo_id"], tabla[2]["equipo_id"], tabla[3]["equipo_id"]
        for cod, lid, vid in (("SF1", t1, t4), ("SF2", t2, t3)):
            res = _upsert_llave_partido(conn, cod, lid, vid, fecha_base, tabla_map, goles_jug_map, margen, tid)
            if res:
                creados.append(res)

    sf1 = conn.execute("SELECT * FROM partidos WHERE llave_codigo='SF1' AND COALESCE(torneo_id, 1)=? LIMIT 1", (tid,)).fetchone()
    sf2 = conn.execute("SELECT * FROM partidos WHERE llave_codigo='SF2' AND COALESCE(torneo_id, 1)=? LIMIT 1", (tid,)).fetchone()
    g1, p1 = _ganador_y_perdedor(sf1)
    g2, p2 = _ganador_y_perdedor(sf2)
    if g1 and g2 and p1 and p2:
        for cod, lid, vid in (("3P", p1, p2), ("FIN", g1, g2)):
            res = _upsert_llave_partido(conn, cod, lid, vid, fecha_base, tabla_map, goles_jug_map, margen, tid)
            if res:
                creados.append(res)

    return {"creados": creados}


def obtener_ronda_eliminatoria(conn: sqlite3.Connection, partidos_enr: list[dict], tabla: list[dict]) -> dict:
    """Arma el estado completo del diagrama de llaves (partidos 16, 17, 18 y 19 + clasificación final 1-4)."""
    grupos = [p for p in partidos_enr if not p.get("llave_codigo") and p["estado"] != "Anulado"]
    grupos_fin = sum(1 for p in grupos if p["estado"] == "Finalizado")
    grupos_completos = len(grupos) > 0 and grupos_fin == len(grupos)

    por_llave = {p["llave_codigo"]: p for p in partidos_enr if p.get("llave_codigo")}
    eq_map = {e["equipo_id"]: e for e in tabla}
    llaves = {}
    for cod, meta in LLAVES_META.items():
        p = por_llave.get(cod)
        gan_id = None
        per_id = None
        if p and p["estado"] == "Finalizado" and p["goles_local"] is not None and p["goles_visitante"] is not None:
            gl, gv = int(p["goles_local"]), int(p["goles_visitante"])
            lid, vid = int(p["local"]["id"]), int(p["visitante"]["id"])
            if gl > gv:
                gan_id, per_id = lid, vid
            elif gv > gl:
                gan_id, per_id = vid, lid
            elif p.get("ganador_penales_id") in (lid, vid):
                gan_id = int(p["ganador_penales_id"])
                per_id = vid if gan_id == lid else lid
        llaves[cod] = {
            "codigo": cod,
            "numero": meta["numero"],
            "titulo": meta["titulo"],
            "hora": meta["hora"],
            "placeholder_local": meta["ph_local"],
            "placeholder_visitante": meta["ph_vis"],
            "partido": p,
            "ganador_id": gan_id,
            "perdedor_id": per_id,
        }

    fin = llaves["FIN"]
    ter = llaves["3P"]
    clasificacion = [
        {"puesto": 1, "equipo": eq_map.get(fin["ganador_id"]) if fin["ganador_id"] else None},
        {"puesto": 2, "equipo": eq_map.get(fin["perdedor_id"]) if fin["perdedor_id"] else None},
        {"puesto": 3, "equipo": eq_map.get(ter["ganador_id"]) if ter["ganador_id"] else None},
        {"puesto": 4, "equipo": eq_map.get(ter["perdedor_id"]) if ter["perdedor_id"] else None},
    ]

    return {
        "grupos_total": len(grupos),
        "grupos_finalizados": grupos_fin,
        "grupos_completos": grupos_completos,
        "proyeccion_top4": tabla[:4],
        "llaves": llaves,
        "clasificacion_final": clasificacion,
    }