"""Motor de cuotas (Poisson bivariado + overround casa de apuestas), compatibilidad conjunta 4D y liquidación."""
from __future__ import annotations

import math

MIN_CUOTA = 1.05
MAX_CUOTA = 65.0

MARCADORES_EXACTOS_LISTA = (
    "1-0", "2-0", "2-1", "3-0", "3-1", "3-2",
    "0-0", "1-1", "2-2", "3-3",
    "0-1", "0-2", "1-2", "0-3", "1-3", "2-3",
)

PESO_POSICION = {
    "Delantero": 0.34,
    "Mediocampista": 0.21,
    "Defensa": 0.09,
    "Arquero": 0.015,
    "Muy goleador": 0.38,
    "Goleador": 0.25,
    "Normal": 0.13,
}

MULT_NIVEL_GOLEADOR = {
    "Normal": 1.00,
    "Goleador": 1.25,
    "Muy goleador": 1.50,
}

PISO_NIVEL_GOLEADOR = {
    "Normal": 0.0,
    "Goleador": 0.17,
    "Muy goleador": 0.25,
}

CUOTA_BASE_POSICION = {
    "Delantero": 2.40,
    "Mediocampista": 3.50,
    "Defensa": 6.50,
    "Arquero": 22.00,
    "Muy goleador": 2.15,
    "Goleador": 2.85,
    "Normal": 4.40,
}


def _poisson_pmf(k: int, lam: float) -> float:
    lam = max(0.05, lam)
    return math.exp(-lam) * (lam ** k) / math.factorial(k)


def _a_cuota(prob: float, margen: float = 0.06, max_c: float = MAX_CUOTA) -> float:
    p = min(max(prob, 1e-4), 0.995)
    raw = 1.0 / (p * (1.0 + margen))
    return round(min(max_c, max(MIN_CUOTA, raw)), 2)


def _matriz_poisson(lam_h: float, lam_a: float, n: int = 10) -> list[list[float]]:
    ph = [_poisson_pmf(i, lam_h) for i in range(n + 1)]
    pa = [_poisson_pmf(j, lam_a) for j in range(n + 1)]
    return [[ph[i] * pa[j] for j in range(n + 1)] for i in range(n + 1)]


def _probs_1x2(lam_h: float, lam_a: float) -> tuple[float, float, float]:
    mat = _matriz_poisson(lam_h, lam_a)
    p1 = sum(mat[i][j] for i in range(11) for j in range(11) if i > j)
    px = sum(mat[i][i] for i in range(11))
    p2 = sum(mat[i][j] for i in range(11) for j in range(11) if i < j)
    s = p1 + px + p2
    return p1 / s, px / s, p2 / s


def cuota_sugerida_jugador(
    posicion: str,
    lam_equipo: float = 1.35,
    margen: float = 0.07,
    goles_torneo: int = 0,
    pj_equipo: int = 0,
    nivel_goleador: str = "Normal",
) -> float:
    base_share = PESO_POSICION.get(posicion, 0.20)
    mult = MULT_NIVEL_GOLEADOR.get(nivel_goleador or "Normal", 1.00)
    piso = PISO_NIVEL_GOLEADOR.get(nivel_goleador or "Normal", 0.0)
    share = min(0.58, max(base_share * mult, piso if posicion != "Arquero" else base_share * mult))
    lam_base = max(0.02, lam_equipo * share)
    if pj_equipo > 0:
        prior_pj = 4.0
        lam_obs = (max(0, int(goles_torneo)) + prior_pj * lam_base) / (pj_equipo + prior_pj)
        lam_j = max(lam_base * 0.72, min(lam_base * 1.65, lam_obs))
    else:
        lam_j = lam_base
    prob = 1.0 - math.exp(-lam_j)
    return _a_cuota(prob, margen)


def calcular_cuotas_desde_lambdas(
    lam_h: float,
    lam_a: float,
    jugadores_h: list[dict] | None = None,
    jugadores_a: list[dict] | None = None,
    margen: float = 0.06,
    goles_por_jugador: dict[int, int] | None = None,
    pj_h: int = 0,
    pj_a: int = 0,
) -> dict:
    """Genera cuotas coherentes para todos los mercados usando Poisson bivariado + margen de casa."""
    mat = _matriz_poisson(lam_h, lam_a)
    tot_prob = sum(sum(row) for row in mat)

    def prob_cond(fn) -> float:
        return sum(mat[i][j] for i in range(11) for j in range(11) if fn(i, j)) / tot_prob

    p1 = prob_cond(lambda i, j: i > j)
    px = prob_cond(lambda i, j: i == j)
    p2 = prob_cond(lambda i, j: i < j)

    # Primero en marcar (proceso de Poisson competidor: tasa lam_h vs lam_a)
    p_00 = mat[0][0] / tot_prob
    p_algun_gol = max(1e-6, 1.0 - p_00)
    suma_lam = max(1e-6, lam_h + lam_a)
    p_primero_1 = p_algun_gol * (lam_h / suma_lam)
    p_primero_2 = p_algun_gol * (lam_a / suma_lam)

    # Goles por equipo en tiempo completo (+/- 0.5, 1.5, 2.5)
    ph_o05 = prob_cond(lambda i, j: i >= 1)
    ph_o15 = prob_cond(lambda i, j: i >= 2)
    ph_o25 = prob_cond(lambda i, j: i >= 3)

    pa_o05 = prob_cond(lambda i, j: j >= 1)
    pa_o15 = prob_cond(lambda i, j: j >= 2)
    pa_o25 = prob_cond(lambda i, j: j >= 3)

    # 1er Tiempo (~45% de los goles) y 2do Tiempo (~55% de los goles)
    m1t = _matriz_poisson(lam_h * 0.45, lam_a * 0.45, 8)
    s1t = sum(sum(r) for r in m1t)
    p1t_o05 = sum(m1t[i][j] for i in range(9) for j in range(9) if i + j >= 1) / s1t
    p1t_o15 = sum(m1t[i][j] for i in range(9) for j in range(9) if i + j >= 2) / s1t

    m2t = _matriz_poisson(lam_h * 0.55, lam_a * 0.55, 8)
    s2t = sum(sum(r) for r in m2t)
    p2t_o05 = sum(m2t[i][j] for i in range(9) for j in range(9) if i + j >= 1) / s2t
    p2t_o15 = sum(m2t[i][j] for i in range(9) for j in range(9) if i + j >= 2) / s2t

    p_o15 = prob_cond(lambda i, j: i + j >= 2)
    p_o25 = prob_cond(lambda i, j: i + j >= 3)
    p_o35 = prob_cond(lambda i, j: i + j >= 4)
    p_btts = prob_cond(lambda i, j: i >= 1 and j >= 1)
    p_par = prob_cond(lambda i, j: (i + j) % 2 == 0)
    p_autogol = (1.0 - p_00) * (1.0 - math.exp(-0.042 * (lam_h + lam_a)))

    # Marcador exacto (16 resultados + "otro")
    marcador_exacto = {}
    prob_listados = 0.0
    margen_cs = margen + 0.04  # Margen típico de marcador exacto
    for sc in MARCADORES_EXACTOS_LISTA:
        sh, sa = (int(x) for x in sc.split("-"))
        p_sc = mat[sh][sa] / tot_prob
        prob_listados += p_sc
        marcador_exacto[sc] = _a_cuota(p_sc, margen_cs, max_c=65.0)
    p_otro = max(0.015, 1.0 - prob_listados)
    marcador_exacto["otro"] = _a_cuota(p_otro, margen_cs, max_c=50.0)

    g_map = goles_por_jugador or {}
    anotadores = {}
    for j in (jugadores_h or []):
        jid = int(j["id"])
        anotadores[str(jid)] = cuota_sugerida_jugador(
            j.get("posicion", "Mediocampista"), lam_h, margen + 0.01, g_map.get(jid, 0), pj_h,
            nivel_goleador=j.get("nivel_goleador", "Normal"),
        )
    for j in (jugadores_a or []):
        jid = int(j["id"])
        anotadores[str(jid)] = cuota_sugerida_jugador(
            j.get("posicion", "Mediocampista"), lam_a, margen + 0.01, g_map.get(jid, 0), pj_a,
            nivel_goleador=j.get("nivel_goleador", "Normal"),
        )

    return {
        "1x2": {
            "1": _a_cuota(p1, margen),
            "X": _a_cuota(px, margen),
            "2": _a_cuota(p2, margen),
        },
        "doble_oportunidad": {
            "1X": _a_cuota(p1 + px, margen),
            "X2": _a_cuota(px + p2, margen),
            "12": _a_cuota(p1 + p2, margen),
        },
        "primer_gol": {
            "1": _a_cuota(p_primero_1, margen),
            "ninguno": _a_cuota(p_00, margen + 0.02),
            "2": _a_cuota(p_primero_2, margen),
        },
        "total_goles": {
            "mas_1_5": _a_cuota(p_o15, margen),
            "menos_1_5": _a_cuota(1.0 - p_o15, margen),
            "mas_2_5": _a_cuota(p_o25, margen),
            "menos_2_5": _a_cuota(1.0 - p_o25, margen),
            "mas_3_5": _a_cuota(p_o35, margen),
            "menos_3_5": _a_cuota(1.0 - p_o35, margen),
        },
        "goles_local": {
            "mas_0_5": _a_cuota(ph_o05, margen),
            "menos_0_5": _a_cuota(1.0 - ph_o05, margen),
            "mas_1_5": _a_cuota(ph_o15, margen),
            "menos_1_5": _a_cuota(1.0 - ph_o15, margen),
            "mas_2_5": _a_cuota(ph_o25, margen),
            "menos_2_5": _a_cuota(1.0 - ph_o25, margen),
        },
        "goles_visitante": {
            "mas_0_5": _a_cuota(pa_o05, margen),
            "menos_0_5": _a_cuota(1.0 - pa_o05, margen),
            "mas_1_5": _a_cuota(pa_o15, margen),
            "menos_1_5": _a_cuota(1.0 - pa_o15, margen),
            "mas_2_5": _a_cuota(pa_o25, margen),
            "menos_2_5": _a_cuota(1.0 - pa_o25, margen),
        },
        "ambos_anotan": {
            "si": _a_cuota(p_btts, margen),
            "no": _a_cuota(1.0 - p_btts, margen),
        },
        "par_impar": {
            "par": _a_cuota(p_par, margen),
            "impar": _a_cuota(1.0 - p_par, margen),
        },
        "autogol": {
            "si": _a_cuota(p_autogol, margen + 0.02),
            "no": _a_cuota(1.0 - p_autogol, margen),
        },
        "goles_1t": {
            "mas_0_5": _a_cuota(p1t_o05, margen),
            "menos_0_5": _a_cuota(1.0 - p1t_o05, margen),
            "mas_1_5": _a_cuota(p1t_o15, margen),
            "menos_1_5": _a_cuota(1.0 - p1t_o15, margen),
        },
        "goles_2t": {
            "mas_0_5": _a_cuota(p2t_o05, margen),
            "menos_0_5": _a_cuota(1.0 - p2t_o05, margen),
            "mas_1_5": _a_cuota(p2t_o15, margen),
            "menos_1_5": _a_cuota(1.0 - p2t_o15, margen),
        },
        "marcador_exacto": marcador_exacto,
        "anotador": anotadores,
    }


def auto_calcular_desde_tabla(
    stats_por_equipo: dict[int, dict],
    local_id: int,
    visitante_id: int,
    jugadores_h: list[dict],
    jugadores_a: list[dict],
    margen: float = 0.06,
    goles_por_jugador: dict[int, int] | None = None,
) -> dict:
    """Estima lambdas combinando:
    1) Base pareja (1.35 goles) en Fecha 1 cuando todos tienen PJ = 0.
    2) Ataque y defensa por goles (GF / GC por partido con suavizado bayesiano).
    3) Puesto y puntos por partido en la tabla (Pts/PJ y posición relativa).
    4) Goles individuales acumulados de cada jugador para ajustar cuotas de Anotador.
    """
    base = 1.35
    total_eq = max(2, len(stats_por_equipo))

    def perfil(eid: int) -> tuple[float, float, float, float, int]:
        st = stats_por_equipo.get(eid)
        fb = max(-0.25, min(0.25, float((st or {}).get("fuerza_base") or 0.0)))
        base_atk = base * (1.0 + 0.5 * fb)
        base_def = base * (1.0 - 0.5 * fb)
        if not st or st["pj"] == 0:
            return base_atk, base_def, 1.35, 0.0, 0
        pj = int(st["pj"])
        k_gol = 5.5
        atk = (st["gf"] + k_gol * base_atk) / (pj + k_gol)
        df = (st["gc"] + k_gol * base_def) / (pj + k_gol)
        ppg = (st["pts"] + 3.5 * 1.35) / (pj + 3.5)
        pos = int(st.get("pos") or ((total_eq + 1) // 2))
        pos_norm = (total_eq + 1 - 2 * pos) / max(1, total_eq - 1)
        conf = pj / (pj + 3.5)
        return atk, df, ppg, pos_norm * conf, pj

    atk_h, def_h, ppg_h, rank_h, pj_h = perfil(local_id)
    atk_a, def_a, ppg_a, rank_a, pj_a = perfil(visitante_id)

    shift = 1.0 + 0.06 * (ppg_h - ppg_a) + 0.04 * (rank_h - rank_a)
    shift = max(0.80, min(1.25, shift))
    lam_h = max(0.55, min(3.2, ((atk_h * def_a) / base) * shift))
    lam_a = max(0.55, min(3.2, ((atk_a * def_h) / base) / shift))

    return calcular_cuotas_desde_lambdas(
        lam_h, lam_a, jugadores_h, jugadores_a, margen,
        goles_por_jugador=goles_por_jugador, pj_h=pj_h, pj_a=pj_a,
    )


def balancear_desde_cuota_favorito(
    lado: str,
    cuota_fijada: float,
    goles_esperados: float,
    jugadores_h: list[dict],
    jugadores_a: list[dict],
    margen: float = 0.06,
) -> dict:
    """Dada una cuota fija de 1, X o 2 (ej. Local=1.50), calcula lambdas coherentes y balancea TODOS los mercados."""
    cuota_fijada = max(MIN_CUOTA, min(MAX_CUOTA, float(cuota_fijada)))
    tot_lam = max(1.4, min(4.8, float(goles_esperados or 2.7)))
    p_obj = min(0.92, max(0.04, (1.0 / cuota_fijada) / (1.0 + margen)))

    if lado == "X":
        best = (tot_lam / 2, tot_lam / 2)
        best_err = 99.0
        for t in [x * 0.1 for x in range(12, 48)]:
            _, px, _ = _probs_1x2(t / 2, t / 2)
            if abs(px - p_obj) < best_err:
                best_err = abs(px - p_obj)
                best = (t / 2, t / 2)
        lam_h, lam_a = best
    else:
        lo, hi = 0.06, 0.94
        for _ in range(32):
            mid = (lo + hi) / 2
            lh, la = tot_lam * mid, tot_lam * (1.0 - mid)
            p1, _, p2 = _probs_1x2(lh, la)
            p_cur = p1 if lado == "1" else p2
            if lado == "1":
                if p_cur < p_obj:
                    lo = mid
                else:
                    hi = mid
            else:
                if p_cur < p_obj:
                    hi = mid
                else:
                    lo = mid
        r = (lo + hi) / 2
        lam_h, lam_a = tot_lam * r, tot_lam * (1.0 - r)

    cuotas = calcular_cuotas_desde_lambdas(lam_h, lam_a, jugadores_h, jugadores_a, margen)
    p1, px, p2 = _probs_1x2(lam_h, lam_a)
    overround = 1.0 + margen
    imp_fija = 1.0 / cuota_fijada
    resto_imp = max(0.08, overround - imp_fija)
    if lado == "1":
        s = max(1e-6, px + p2)
        cuotas["1x2"]["1"] = round(cuota_fijada, 2)
        cuotas["1x2"]["X"] = round(max(MIN_CUOTA, 1.0 / (resto_imp * (px / s))), 2)
        cuotas["1x2"]["2"] = round(max(MIN_CUOTA, 1.0 / (resto_imp * (p2 / s))), 2)
    elif lado == "2":
        s = max(1e-6, px + p1)
        cuotas["1x2"]["2"] = round(cuota_fijada, 2)
        cuotas["1x2"]["X"] = round(max(MIN_CUOTA, 1.0 / (resto_imp * (px / s))), 2)
        cuotas["1x2"]["1"] = round(max(MIN_CUOTA, 1.0 / (resto_imp * (p1 / s))), 2)
    else:
        s = max(1e-6, p1 + p2)
        cuotas["1x2"]["X"] = round(cuota_fijada, 2)
        cuotas["1x2"]["1"] = round(max(MIN_CUOTA, 1.0 / (resto_imp * (p1 / s))), 2)
        cuotas["1x2"]["2"] = round(max(MIN_CUOTA, 1.0 / (resto_imp * (p2 / s))), 2)
    return cuotas


# ================================================================ Compatibilidad Conjunta 4D en Combinada
MERCADOS_OPCION_UNICA = {
    "1x2", "doble_oportunidad", "primer_gol", "ambos_anotan",
    "par_impar", "autogol", "marcador_exacto",
}
MERCADOS_RANGO_GOLES = {
    "total_goles", "goles_1t", "goles_2t", "goles_local", "goles_visitante",
}


def _rango_goles(eleccion: str) -> tuple[int, int]:
    """Devuelve rango inclusivo (min_goles, max_goles) para un mercado de más/menos."""
    if eleccion == "mas_0_5":
        return (1, 99)
    if eleccion == "menos_0_5":
        return (0, 0)
    if eleccion == "mas_1_5":
        return (2, 99)
    if eleccion == "menos_1_5":
        return (0, 1)
    if eleccion == "mas_2_5":
        return (3, 99)
    if eleccion == "menos_2_5":
        return (0, 2)
    if eleccion == "mas_3_5":
        return (4, 99)
    if eleccion == "menos_3_5":
        return (0, 3)
    return (0, 99)


def _construir_universo_6d() -> list[tuple[int, int, int, int, int, int, int, int, int, str, int]]:
    """Precalcula el espacio universal de desenlaces 6D (g1h, g2h, g1a, g2a, gh, ga, t1, t2, tot, f, ag)."""
    univ: list[tuple[int, int, int, int, int, int, int, int, int, str, int]] = []
    for g1h in range(6):
        for g2h in range(6):
            gh = g1h + g2h
            for g1a in range(6):
                for g2a in range(6):
                    ga = g1a + g2a
                    t1 = g1h + g1a
                    t2 = g2h + g2a
                    tot = gh + ga

                    if tot == 0:
                        fs = ("ninguno",)
                    elif g1h > 0 and g1a == 0:
                        fs = ("1",)
                    elif g1a > 0 and g1h == 0:
                        fs = ("2",)
                    elif g1h > 0 and g1a > 0:
                        fs = ("1", "2")
                    elif g2h > 0 and g2a == 0:
                        fs = ("1",)
                    elif g2a > 0 and g2h == 0:
                        fs = ("2",)
                    else:
                        fs = ("1", "2")

                    ags = (0,) if tot == 0 else (0, 1)
                    for f in fs:
                        for ag in ags:
                            univ.append((g1h, g2h, g1a, g2a, gh, ga, t1, t2, tot, f, ag))
    return univ


_UNIVERSO_6D = _construir_universo_6d()


def _cumple_seleccion_6d(
    m: str, el: str, gh: int, ga: int, t1: int, t2: int, tot: int, f: str, ag: int
) -> bool:
    if m == "1x2":
        return (el == "1" and gh > ga) or (el == "X" and gh == ga) or (el == "2" and gh < ga)
    if m == "doble_oportunidad":
        return (el == "1X" and gh >= ga) or (el == "X2" and ga >= gh) or (el == "12" and gh != ga)
    if m == "primer_gol":
        return el == f
    if m == "total_goles":
        lo, hi = _rango_goles(el)
        return lo <= tot <= hi
    if m == "goles_1t":
        lo, hi = _rango_goles(el)
        return lo <= t1 <= hi
    if m == "goles_2t":
        lo, hi = _rango_goles(el)
        return lo <= t2 <= hi
    if m == "goles_local":
        lo, hi = _rango_goles(el)
        return lo <= gh <= hi
    if m == "goles_visitante":
        lo, hi = _rango_goles(el)
        return lo <= ga <= hi
    if m == "ambos_anotan":
        btts = gh >= 1 and ga >= 1
        return btts if el == "si" else (not btts)
    if m == "par_impar":
        es_par = (tot % 2) == 0
        return es_par if el == "par" else (not es_par)
    if m == "autogol":
        return (ag == 1) if el == "si" else (ag == 0)
    if m == "marcador_exacto":
        if el == "otro":
            return gh >= 4 or ga >= 4
        try:
            sh, sa = (int(x) for x in el.split("-"))
            return gh == sh and ga == sa
        except Exception:
            return False
    return True


def es_conjunto_compatible_partido(
    selecciones: list[dict],
    local_id: int | None = None,
    visitante_id: int | None = None,
    jug_equipo_map: dict[int, int] | None = None,
) -> bool:
    """Evalúa si un conjunto de N selecciones del mismo partido es compatible e IRREDUNDANTE en Combinada.

    1. Factibilidad Conjunta (Intersección no vacía): debe existir al menos un desenlace real 6D
       (g1h, g2h, g1a, g2a, primer_gol, autogol) que satisfaga simultáneamente todas las selecciones
       y las cotas inferiores de goles por equipo impuestas por los goleadores ('anotador').
    2. Irredundancia Lógica Estricta (Prohibición de subconjuntos/implicaciones 100 %):
       Cada selección de marcador/flujo s_i debe restringir estrictamente el conjunto de desenlaces
       posibles respecto de las demás selecciones S \\ {s_i}. Si las selecciones previas ya implican
       al 100 % la selección nueva (ej. Gana Local + Menos 1.5 goles => resultado 1-0 => Visita Menos 0.5 goles
       ya es seguro), o si la selección nueva vuelve redundante a una previa, se bloquea.
    """
    if len(selecciones) <= 1:
        return True

    # 1. Reglas de cardinalidad y no-redundancia por mercado
    vistos_unica: set[str] = set()
    dir_rango: dict[str, set[str]] = {}
    anotadores_vistos: set[str] = set()
    tiene_btts_si = False
    tiene_1t_2t_u05 = False

    k_local = 0
    k_vis = 0
    k_total_jugs = 0

    no_anotadores: list[tuple[str, str]] = []

    for s in selecciones:
        m = s["mercado"]
        el = str(s["eleccion"])

        if m in MERCADOS_OPCION_UNICA:
            if m in vistos_unica:
                return False
            vistos_unica.add(m)
            no_anotadores.append((m, el))
        elif m in MERCADOS_RANGO_GOLES:
            d = "mas" if el.startswith("mas_") else "menos"
            dirs = dir_rango.setdefault(m, set())
            if d in dirs:
                return False
            dirs.add(d)
            no_anotadores.append((m, el))
        elif m == "anotador":
            if el in anotadores_vistos:
                return False
            anotadores_vistos.add(el)
            k_total_jugs += 1
            if jug_equipo_map and local_id is not None and visitante_id is not None:
                try:
                    eq = jug_equipo_map.get(int(el))
                    if eq is None:
                        eq = jug_equipo_map.get(str(el))  # type: ignore[arg-type]
                    if eq == local_id:
                        k_local += 1
                    elif eq == visitante_id:
                        k_vis += 1
                except ValueError:
                    pass
        else:
            no_anotadores.append((m, el))

        if m == "ambos_anotan" and el == "si":
            tiene_btts_si = True
        if m in ("goles_1t", "goles_2t") and el == "menos_0_5":
            tiene_1t_2t_u05 = True

    if tiene_btts_si and tiene_1t_2t_u05:
        return False

    if "1x2" in vistos_unica and "doble_oportunidad" in vistos_unica:
        return False
    if "marcador_exacto" in vistos_unica and ("1x2" in vistos_unica or "doble_oportunidad" in vistos_unica):
        return False

    # 1b. Redundancia directa trivial de mercados de mínimo de goles frente a los goleadores elegidos
    # (ej. si eliges 1 goleador del Local, Local Más 0.5 es redundante; si eliges 1 de cada equipo, Ambos Anotan Sí es redundante).
    for m, el in no_anotadores:
        if m == "goles_local" and el.startswith("mas_") and _rango_goles(el)[0] <= k_local:
            return False
        if m == "goles_visitante" and el.startswith("mas_") and _rango_goles(el)[0] <= k_vis:
            return False
        if m == "total_goles" and el.startswith("mas_") and _rango_goles(el)[0] <= k_total_jugs:
            return False
        if m == "ambos_anotan" and el == "si" and k_local >= 1 and k_vis >= 1:
            return False

    # 2. Evaluación en una sola pasada sobre el Universo 6D:
    # - n_full verifica factibilidad conjunta de TODOS los mercados + cotas de goleadores y autogoles.
    # - reduce_estricto verifica que ningún mercado de marcador/flujo sea redundante respecto a los otros mercados de marcador/flujo.
    #   (De este modo, en un 1-1 inferido como Empate + Menos 2.5 + 1er Gol Equipo B, se permite elegir 1 goleador
    #    del Equipo A y/o 1 goleador del Equipo B, pero sigue bloqueando un 2do goleador del mismo equipo o mercados implícitos.)
    n_na = len(no_anotadores)
    n_full = 0
    reduce_estricto = [False] * n_na

    for _, _, _, _, gh, ga, t1, t2, tot, f, ag in _UNIVERSO_6D:
        cumple_jugs = (gh >= k_local and ga >= k_vis and tot >= (k_total_jugs + ag))

        fallos = 0
        idx_fallo = -1
        for idx, (m, el) in enumerate(no_anotadores):
            if not _cumple_seleccion_6d(m, el, gh, ga, t1, t2, tot, f, ag):
                fallos += 1
                if fallos > 1:
                    break
                idx_fallo = idx

        if fallos == 0:
            if cumple_jugs:
                n_full += 1
        elif fallos == 1:
            reduce_estricto[idx_fallo] = True

    return n_full > 0 and all(reduce_estricto)


def son_compatibles_mismo_partido(m1: str, e1: str, m2: str, e2: str) -> bool:
    """Wrapper de compatibilidad para 2 selecciones del mismo partido."""
    return es_conjunto_compatible_partido([
        {"mercado": m1, "eleccion": str(e1)},
        {"mercado": m2, "eleccion": str(e2)},
    ])


def inferir_primer_gol(g1h: int, g1a: int, gfh: int, gfa: int, preferido: str | None = None) -> str:
    """Infiere o valida qué equipo marcó primero según los goles de 1T y Final."""
    if gfh == 0 and gfa == 0:
        return "ninguno"
    if gfh > 0 and gfa == 0:
        return "1"
    if gfh == 0 and gfa > 0:
        return "2"
    if g1h > 0 and g1a == 0:
        return "1"
    if g1h == 0 and g1a > 0:
        return "2"
    # Ambos equipos anotaron en el mismo tiempo que abrió el marcador
    if preferido in ("1", "2", "no_registrado"):
        return preferido
    return "1"


def evaluar_pierna(
    mercado: str,
    eleccion: str,
    g1h: int,
    g1a: int,
    gfh: int,
    gfa: int,
    goleadores_ids: set[int],
    hubo_autogol: bool = False,
    primer_gol: str | None = None,
    goleadores_no_registrados: bool = False,
) -> str:
    """Evalúa una selección contra el resultado real. Devuelve 'Ganada', 'Perdida' o 'Anulada'."""
    g2h = gfh - g1h
    g2a = gfa - g1a
    tot = gfh + gfa
    t1 = g1h + g1a
    t2 = g2h + g2a
    pg = inferir_primer_gol(g1h, g1a, gfh, gfa, primer_gol)

    gana = False
    if mercado == "1x2":
        gana = (eleccion == "1" and gfh > gfa) or (eleccion == "X" and gfh == gfa) or (eleccion == "2" and gfh < gfa)
    elif mercado == "doble_oportunidad":
        gana = (eleccion == "1X" and gfh >= gfa) or (eleccion == "X2" and gfa >= gfh) or (eleccion == "12" and gfh != gfa)
    elif mercado == "primer_gol":
        if pg == "no_registrado":
            return "Anulada"
        gana = eleccion == pg
    elif mercado == "total_goles":
        lo, hi = _rango_goles(eleccion)
        gana = lo <= tot <= hi
    elif mercado == "goles_local":
        lo, hi = _rango_goles(eleccion)
        gana = lo <= gfh <= hi
    elif mercado == "goles_visitante":
        lo, hi = _rango_goles(eleccion)
        gana = lo <= gfa <= hi
    elif mercado == "ambos_anotan":
        ambos = gfh >= 1 and gfa >= 1
        gana = ambos if eleccion == "si" else (not ambos)
    elif mercado == "par_impar":
        es_par = (tot % 2) == 0
        gana = es_par if eleccion == "par" else (not es_par)
    elif mercado == "autogol":
        if tot == 0:
            gana = eleccion == "no"
        elif goleadores_no_registrados and not hubo_autogol:
            return "Anulada"
        else:
            gana = hubo_autogol if eleccion == "si" else (not hubo_autogol)
    elif mercado == "goles_1t":
        lo, hi = _rango_goles(eleccion)
        gana = lo <= t1 <= hi
    elif mercado == "goles_2t":
        lo, hi = _rango_goles(eleccion)
        gana = lo <= t2 <= hi
    elif mercado == "marcador_exacto":
        sc = f"{gfh}-{gfa}"
        if eleccion == "otro":
            gana = sc not in MARCADORES_EXACTOS_LISTA
        else:
            gana = eleccion == sc
    elif mercado == "anotador":
        if tot == 0:
            gana = False
        elif goleadores_no_registrados:
            return "Anulada"
        else:
            try:
                gana = int(eleccion) in goleadores_ids
            except ValueError:
                gana = False
    return "Ganada" if gana else "Perdida"
