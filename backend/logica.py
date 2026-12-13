"""Lógica de negocio del torneo: tabla con H2H, goleadores, ranking, round-robin, tickets y liquidación atómica."""
from __future__ import annotations

import datetime as dt
import json
import sqlite3
from collections import defaultdict

from fastapi import HTTPException

from . import motor_cuotas


def calcular_tabla(conn: sqlite3.Connection) -> list[dict]:
    """Tabla de posiciones: Pts -> DG -> GF -> Enfrentamiento directo (H2H) + racha V/E/D últimos 5."""
    equipos = [dict(r) for r in conn.execute("SELECT * FROM equipos ORDER BY orden, nombre")]
    stats = {
        e["id"]: {
            "equipo_id": e["id"], "nombre": e["nombre"], "abreviatura": e["abreviatura"], "color": e["color"],
            "pj": 0, "g": 0, "e": 0, "p": 0, "gf": 0, "gc": 0, "dg": 0, "pts": 0, "racha": [],
        }
        for e in equipos
    }
    h2h: dict[tuple[int, int], int] = defaultdict(int)  # puntos de A contra B

    partidos = conn.execute(
        "SELECT * FROM partidos WHERE estado='Finalizado' AND goles_local IS NOT NULL AND goles_visitante IS NOT NULL ORDER BY fecha_hora ASC, id ASC"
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


def calcular_goleadores(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute(
        """
        SELECT j.id AS jugador_id, j.nombre, j.posicion, j.equipo_id,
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


def obtener_partidos_enriquecidos(conn: sqlite3.Connection) -> list[dict]:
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

    partidos = conn.execute("SELECT * FROM partidos ORDER BY jornada ASC, fecha_hora ASC, id ASC").fetchall()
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

        out.append({
            "id": p["id"],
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


def crear_tickets_atomico(conn: sqlite3.Connection, user_id: int, tipo: str, selecciones: list[dict], monto_combinada: float | None) -> dict:
    """Crea 1 ticket Combinada o N tickets Simples en una transacción BEGIN IMMEDIATE."""
    if tipo == "Simple" and len(selecciones) < 1:
        raise HTTPException(400, "Selecciona al menos 1 opción.")
    if tipo == "Combinada" and len(selecciones) < 2:
        raise HTTPException(400, "Una combinada requiere al menos 2 selecciones.")

    partidos_map = {p["id"]: p for p in obtener_partidos_enriquecidos(conn)}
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
        cuota = (p["cuotas"].get(m) or {}).get(el)
        if m in p["mercados_suspendidos"]:
            raise HTTPException(409, "Ese mercado fue suspendido por el administrador para este partido.")
        if cuota is None or float(cuota) < motor_cuotas.MIN_CUOTA:
            raise HTTPException(400, f"Cuota no disponible para {m} / {el}.")
        validadas.append({
            "partido_id": pid,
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
        cur = conn.execute(
            "INSERT INTO tickets (user_id, tipo, monto, cuota_total, ganancia_potencial) VALUES (?, 'Combinada', ?, ?, ?)",
            (user_id, monto_tot, cuota_tot, gan_pot),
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
                "INSERT INTO tickets (user_id, tipo, monto, cuota_total, ganancia_potencial) VALUES (?, 'Simple', ?, ?, ?)",
                (user_id, m_s, v["cuota"], gan_pot),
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
) -> dict:
    p = conn.execute("SELECT * FROM partidos WHERE id=?", (partido_id,)).fetchone()
    if not p:
        raise HTTPException(404, "Partido no encontrado.")
    if g1h > gfh or g1a > gfa:
        raise HTTPException(400, "Los goles del 1er tiempo no pueden superar a los goles finales.")
    if autogoles_local < 0 or autogoles_visitante < 0:
        raise HTTPException(400, "Los autogoles no pueden ser negativos.")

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

    pg_eff = motor_cuotas.inferir_primer_gol(g1h, g1a, gfh, gfa, primer_gol)

    conn.execute(
        """UPDATE partidos
           SET estado='Finalizado', minuto='FIN',
               goles_1t_local=?, goles_1t_visitante=?, goles_local=?, goles_visitante=?,
               autogoles_local=?, autogoles_visitante=?, primer_gol=?,
               plantilla_local_json=?, plantilla_visitante_json=?, liquidado=1
           WHERE id=?""",
        (g1h, g1a, gfh, gfa, int(autogoles_local), int(autogoles_visitante), pg_eff, snap_h_raw, snap_a_raw, partido_id),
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
            pr["mercado"], pr["eleccion"], g1h, g1a, gfh, gfa, goleadores_ids, hubo_autogol, pg_eff
        )
        conn.execute("UPDATE ticket_piernas SET estado=? WHERE id=?", (est_p, pr["id"]))

    n_tickets = _recalcular_tickets_afectados(conn, partido_id)
    n_recalc = recalcular_cuotas_abiertos(conn, forzar_manuales=False)
    return {
        "ok": True,
        "partido_id": partido_id,
        "tickets_actualizados": n_tickets,
        "primer_gol": pg_eff,
        "partidos_cuotas_recalculadas": n_recalc,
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


def obtener_goles_por_jugador(conn: sqlite3.Connection) -> dict[int, int]:
    """Devuelve {jugador_id: goles_totales} acumulados en partidos finalizados del torneo."""
    rows = conn.execute(
        """SELECT gp.jugador_id, SUM(gp.cantidad) AS goles
           FROM goles_partido gp
           JOIN partidos p ON p.id = gp.partido_id
           WHERE p.estado = 'Finalizado'
           GROUP BY gp.jugador_id"""
    ).fetchall()
    return {int(r["jugador_id"]): int(r["goles"] or 0) for r in rows}


def recalcular_cuotas_abiertos(conn: sqlite3.Connection, forzar_manuales: bool = False) -> int:
    """Recalcula dinámicamente las cuotas de todos los partidos Abiertos según la tabla actual,
    goles a favor/en contra, puestos y goles individuales de jugadores.

    - Respeta partidos marcados como `cuotas_manuales=1` salvo que `forzar_manuales=True`.
    - Nunca modifica cuotas ya congeladas en tickets emitidos (`ticket_piernas.cuota`).
    """
    cfg = conn.execute("SELECT margen_casa FROM torneo_config WHERE id=1").fetchone()
    margen = float(cfg["margen_casa"]) if cfg else 0.06
    tabla_map = {x["equipo_id"]: x for x in calcular_tabla(conn)}
    goles_jug_map = obtener_goles_por_jugador(conn)

    jugs_por_eq: dict[int, list[dict]] = defaultdict(list)
    for j in conn.execute("SELECT * FROM jugadores WHERE equipo_id IS NOT NULL ORDER BY id"):
        jugs_por_eq[j["equipo_id"]].append(dict(j))

    filtro_manual = "" if forzar_manuales else " AND COALESCE(cuotas_manuales, 0) = 0"
    abiertos = conn.execute(
        f"SELECT id, local_id, visitante_id FROM partidos WHERE estado = 'Abierto'{filtro_manual}"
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