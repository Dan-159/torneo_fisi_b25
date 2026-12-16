"""Torneo FISI — Servidor FastAPI (Torneo de Facultad + Predicciones con saldo virtual) en puerto 8030."""
from __future__ import annotations

import datetime as dt
import json
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import auth, fichajes, logica, motor_cuotas
from .db import BASE_DIR, get_conn, init_db, sembrar_demo

FRONTEND_DIR = BASE_DIR / "frontend"


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    print("  ✔ Kchorros FC (TransferKchorros + BetKchorros) listo en http://localhost:8030")
    yield


app = FastAPI(title="Kchorros FC · TransferKchorros & BetKchorros", lifespan=lifespan, docs_url="/api/docs", redoc_url=None)
app.include_router(auth.router)


@app.middleware("http")
async def cabeceras_seguridad(request: Request, call_next):
    resp = await call_next(request)
    if not request.url.path.startswith("/fonts"):
        resp.headers["Cache-Control"] = "no-store"
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("X-Frame-Options", "DENY")
    resp.headers.setdefault("Referrer-Policy", "same-origin")
    return resp


# ================================================================ Modelos Pydantic
class SeleccionIn(BaseModel):
    partido_id: int
    mercado: str
    eleccion: str
    monto: float | None = Field(None, ge=0)


class TicketIn(BaseModel):
    tipo: Literal["Simple", "Combinada"]
    selecciones: list[SeleccionIn]
    monto: float | None = Field(None, ge=0)


class TorneoConfigIn(BaseModel):
    nombre: str = Field(min_length=2, max_length=100)
    subtitulo: str = Field("", max_length=160)
    saldo_inicial: float = Field(100.0, gt=0, le=100000)
    dominio_permitido: str = Field("@unmsm.edu.pe", max_length=60)
    solo_dominio: bool = True
    registros_abiertos: bool = True
    cupos_clasificacion: int = Field(4, ge=1, le=16)
    margen_casa: float = Field(0.06, ge=0.0, le=0.25)


class EquipoIn(BaseModel):
    nombre: str = Field(min_length=2, max_length=60)
    abreviatura: str = Field(min_length=2, max_length=4)
    color: str = Field("#ff5a00", max_length=20)
    titulos: int = Field(0, ge=0, le=99)
    lema: str = Field("", max_length=120)


class JugadorIn(BaseModel):
    equipo_id: int | None = None
    nombre: str = Field(min_length=2, max_length=70)
    posicion: Literal["Delantero", "Mediocampista", "Defensa", "Arquero"] = "Mediocampista"
    nivel_goleador: Literal["Normal", "Goleador", "Muy goleador"] = "Normal"
    dorsal: int | None = Field(None, ge=1, le=99)
    cuota_base: float | None = Field(None, ge=1.05, le=65.0)
    valor_mercado: float = Field(50.0, ge=0.0, le=99999.0)
    clausula: float = Field(0.0, ge=0.0, le=99999.0)
    bio: str = Field("", max_length=240)


class TorneoCreateIn(BaseModel):
    nombre: str = Field(min_length=2, max_length=100)
    temporada: str = Field("2026", max_length=30)
    estado: Literal["Activo", "Finalizado", "Proximo"] = "Activo"
    cupos_clasificacion: int = Field(4, ge=1, le=16)
    es_actual: bool = True


class PartidoIn(BaseModel):
    torneo_id: int | None = None
    fase: str = Field("Fecha 1", max_length=40)
    jornada: int = Field(1, ge=1, le=50)
    local_id: int
    visitante_id: int
    fecha_hora: str = Field(min_length=10, max_length=32)
    cancha: str = Field("Cancha Principal FISI", max_length=80)
    un_tiempo: bool = False
    cierre_auto: bool = False


class PartidoEditIn(BaseModel):
    fase: str | None = Field(None, max_length=40)
    jornada: int | None = Field(None, ge=1, le=50)
    fecha_hora: str | None = Field(None, min_length=10, max_length=32)
    cancha: str | None = Field(None, max_length=80)
    local_id: int | None = None
    visitante_id: int | None = None
    un_tiempo: bool | None = None
    cierre_auto: bool | None = None
    cuotas: dict | None = None
    mercados_suspendidos: list[str] | None = None


class CierreModoMasivoIn(BaseModel):
    cierre_auto: bool


MERCADOS_VALIDOS = set(motor_cuotas.MERCADOS_OPCION_UNICA) | set(motor_cuotas.MERCADOS_RANGO_GOLES) | {"anotador"}


class GenerarFixtureIn(BaseModel):
    torneo_id: int | None = None
    ida_y_vuelta: bool = False
    fecha_inicio: str | None = None
    cancha: str = "Cancha Principal FISI"
    reemplazar_abiertos: bool = False


class BalancearCuotasIn(BaseModel):
    lado: Literal["1", "X", "2", "parejo"] = "1"
    cuota_fijada: float = Field(2.58, ge=1.05, le=35.0)
    goles_esperados: float = Field(2.7, ge=1.4, le=4.8)


class EnVivoIn(BaseModel):
    minuto: str = Field("1T 1'", max_length=20)
    goles_local: int = Field(0, ge=0, le=30)
    goles_visitante: int = Field(0, ge=0, le=30)


class LiquidarIn(BaseModel):
    goles_1t_local: int = Field(0, ge=0, le=30)
    goles_1t_visitante: int = Field(0, ge=0, le=30)
    goles_local: int = Field(ge=0, le=30)
    goles_visitante: int = Field(ge=0, le=30)
    autogoles_local: int = Field(0, ge=0, le=30)
    autogoles_visitante: int = Field(0, ge=0, le=30)
    primer_gol: Literal["1", "2", "ninguno", "no_registrado"] | None = None
    ganador_penales_id: int | None = None
    goleadores_no_registrados: bool = False
    goles_jugadores: dict[str, int] = Field(default_factory=dict)


class BonoIn(BaseModel):
    alcance: Literal["en_cero", "todos", "usuario"] = "en_cero"
    user_id: int | None = None
    monto: float = Field(gt=0, le=10000)
    motivo: str = Field("Bono de rescate del administrador", max_length=160)


class OfertaCrearIn(BaseModel):
    jugador_id: int
    precio_ofertado: float = Field(0.0, ge=0.0, le=99999.0)
    clausula_propuesta: float = Field(0.0, ge=0.0, le=99999.0)
    mensaje: str = Field("", max_length=140)


class ClausulaIn(BaseModel):
    clausula: float = Field(0.0, ge=0.0, le=99999.0)


class OfertaRechazarIn(BaseModel):
    motivo: str = Field("", max_length=140)


class MercadoConfigIn(BaseModel):
    abierto: bool = False
    cierra_en: str | None = None
    plantilla_min: int = Field(5, ge=1, le=30)
    plantilla_max: int = Field(12, ge=1, le=40)
    expira_horas: int = Field(48, ge=1, le=720)
    enfriamiento_horas: int = Field(24, ge=0, le=720)


class CapitanIn(BaseModel):
    jugador_id: int | None = None


class VincularUsuarioIn(BaseModel):
    usuario_id: int | None = None


class MoverJugadorIn(BaseModel):
    destino_equipo_id: int | None = None
    nota: str = Field("", max_length=140)


class UsuarioAsignacionIn(BaseModel):
    rol_sistema: Literal["usuario", "admin"] = "usuario"
    rol_deportivo: Literal["ninguno", "libre", "jugador", "capitan"] = "ninguno"
    equipo_id: int | None = None
    posicion: Literal["Delantero", "Mediocampista", "Defensa", "Arquero"] = "Mediocampista"
    nivel_goleador: Literal["Normal", "Goleador", "Muy goleador"] = "Normal"
    dorsal: int | None = Field(None, ge=1, le=99)
    jugador_existente_id: int | None = None


# ================================================================ Frontend estático
@app.get("/", include_in_schema=False)
def index():
    return FileResponse(FRONTEND_DIR / "index.html")


app.mount("/css", StaticFiles(directory=FRONTEND_DIR / "css"), name="css")
app.mount("/js", StaticFiles(directory=FRONTEND_DIR / "js"), name="js")
app.mount("/fonts", StaticFiles(directory=FRONTEND_DIR / "fonts"), name="fonts")


# ================================================================ Lecturas públicas / usuario
@app.get("/api/estado")
def estado_general(request: Request, torneo_id: int | None = None):
    u = auth.usuario_opcional(request)
    with get_conn(immediate=True) as conn:
        fichajes.expirar_ofertas_vencidas(conn)
        logica.sincronizar_cierres_automaticos(conn)
        cfg = dict(conn.execute(
            "SELECT nombre, subtitulo, saldo_inicial, dominio_permitido, solo_dominio, registros_abiertos, cupos_clasificacion, margen_casa FROM torneo_config WHERE id=1"
        ).fetchone())
        torneos = logica.listar_torneos(conn)
        tid = logica.resolver_torneo_id(conn, torneo_id)
        t_sel = next((t for t in torneos if t["id"] == tid), None)
        if t_sel:
            cfg["nombre"] = t_sel["nombre"]
            cfg["cupos_clasificacion"] = int(t_sel.get("cupos_clasificacion") or cfg["cupos_clasificacion"])
        partidos = logica.obtener_partidos_enriquecidos(conn, tid)
        tabla = logica.calcular_tabla(conn, tid)
        goleadores = logica.calcular_goleadores(conn, tid)
        ranking = logica.calcular_ranking(conn, u["id"] if u else None)
        perfil_jugador = fichajes.obtener_contexto_usuario_jugador(conn, u["id"] if u else None)
        mercado = fichajes.obtener_mercado_config(conn)
        eliminatoria = logica.obtener_ronda_eliminatoria(conn, partidos, tabla)
    return {
        "usuario": u,
        "perfil_jugador": perfil_jugador,
        "mercado": mercado,
        "torneos": torneos,
        "torneo_actual_id": tid,
        "torneo": cfg,
        "partidos": partidos,
        "tabla": tabla,
        "goleadores": goleadores,
        "ranking": ranking,
        "eliminatoria": eliminatoria,
    }


@app.get("/api/transferkchorros")
def transferkchorros_hub(torneo_id: int | None = None):
    with get_conn(immediate=True) as conn:
        return fichajes.obtener_transferkchorros_hub(conn, torneo_id)


# ================================================================ Plantillas, Mercado de Fichajes y Ofertas
@app.get("/api/plantillas")
def ver_plantillas():
    with get_conn(immediate=True) as conn:
        return fichajes.obtener_plantillas_publicas(conn)


@app.get("/api/jugadores/{jid}/perfil")
def ver_perfil_jugador(jid: int, request: Request):
    u = auth.usuario_opcional(request)
    with get_conn(immediate=True) as conn:
        return fichajes.obtener_perfil_jugador(conn, jid, u["id"] if u else None)


@app.get("/api/mercado")
def ver_mercado(user: dict = Depends(auth.require_user)):
    with get_conn(immediate=True) as conn:
        return fichajes.obtener_mercado_capitan(conn, user)


@app.post("/api/mercado/ofertas", status_code=201)
def crear_oferta(data: OfertaCrearIn, user: dict = Depends(auth.require_user)):
    with get_conn(immediate=True) as conn:
        return fichajes.crear_oferta_atomico(
            conn, user, data.jugador_id, data.mensaje, data.precio_ofertado, data.clausula_propuesta
        )


@app.post("/api/mercado/ofertas/{oid}/aprobar-club")
def aprobar_oferta_club(oid: int, user: dict = Depends(auth.require_user)):
    with get_conn(immediate=True) as conn:
        return fichajes.aprobar_oferta_club_atomico(conn, user, oid)


@app.post("/api/mercado/ofertas/{oid}/rechazar-club")
def rechazar_oferta_club(oid: int, data: OfertaRechazarIn, user: dict = Depends(auth.require_user)):
    with get_conn(immediate=True) as conn:
        return fichajes.rechazar_oferta_club_atomico(conn, user, oid, data.motivo)


@app.put("/api/mercado/jugadores/{jid}/clausula")
def actualizar_clausula_jugador(jid: int, data: ClausulaIn, user: dict = Depends(auth.require_user)):
    with get_conn(immediate=True) as conn:
        return fichajes.actualizar_clausula_jugador_atomico(conn, user, jid, data.clausula)


@app.post("/api/mercado/ofertas/{oid}/cancelar")
def cancelar_oferta(oid: int, user: dict = Depends(auth.require_user)):
    with get_conn(immediate=True) as conn:
        return fichajes.cancelar_oferta_atomico(conn, user, oid)


@app.get("/api/mis-ofertas")
def ver_mis_ofertas(user: dict = Depends(auth.require_user)):
    with get_conn(immediate=True) as conn:
        return fichajes.obtener_ofertas_jugador(conn, user)


@app.post("/api/mis-ofertas/{oid}/aceptar")
def aceptar_oferta(oid: int, user: dict = Depends(auth.require_user)):
    with get_conn(immediate=True) as conn:
        res = fichajes.aceptar_oferta_atomico(conn, user, oid)
    if not res.get("ok"):
        raise HTTPException(int(res.get("status_code", 409)), res.get("detail", "No se pudo aceptar la oferta."))
    return res


@app.post("/api/mis-ofertas/{oid}/rechazar")
def rechazar_oferta(oid: int, data: OfertaRechazarIn, user: dict = Depends(auth.require_user)):
    with get_conn(immediate=True) as conn:
        return fichajes.rechazar_oferta_atomico(conn, user, oid, data.motivo)


@app.post("/api/notificaciones/leer")
def marcar_notificaciones_leidas(user: dict = Depends(auth.require_user)):
    with get_conn(immediate=True) as conn:
        conn.execute("UPDATE notificaciones SET leida=1 WHERE usuario_id=?", (user["id"],))
    return {"ok": True}


@app.get("/api/tickets")
def mis_tickets(user: dict = Depends(auth.require_user)):
    with get_conn() as conn:
        tks = [dict(r) for r in conn.execute("SELECT * FROM tickets WHERE user_id=? ORDER BY id DESC", (user["id"],))]
        if not tks:
            return []
        ids = [t["id"] for t in tks]
        ph = ",".join("?" * len(ids))
        piernas_raw = conn.execute(
            f"""SELECT tp.*, p.fase, p.fecha_hora, el.nombre AS local_nombre, ev.nombre AS visitante_nombre
                FROM ticket_piernas tp
                JOIN partidos p ON p.id = tp.partido_id
                JOIN equipos el ON el.id = p.local_id
                JOIN equipos ev ON ev.id = p.visitante_id
                WHERE tp.ticket_id IN ({ph})
                ORDER BY tp.id ASC""",
            ids,
        ).fetchall()
        por_t: dict[int, list[dict]] = {}
        for pr in piernas_raw:
            por_t.setdefault(pr["ticket_id"], []).append(dict(pr))
        for t in tks:
            t["piernas"] = por_t.get(t["id"], [])
    return tks


@app.post("/api/tickets", status_code=201)
def crear_ticket(data: TicketIn, user: dict = Depends(auth.require_user)):
    with get_conn(immediate=True) as conn:
        return logica.crear_tickets_atomico(
            conn, user["id"], data.tipo, [s.model_dump() for s in data.selecciones], data.monto
        )


# ================================================================ Panel Admin
@app.get("/api/admin/resumen")
def admin_resumen(_: dict = Depends(auth.require_admin)):
    with get_conn() as conn:
        cfg = dict(conn.execute(
            "SELECT nombre, subtitulo, saldo_inicial, dominio_permitido, solo_dominio, registros_abiertos, cupos_clasificacion, margen_casa FROM torneo_config WHERE id=1"
        ).fetchone())
        equipos = [dict(r) for r in conn.execute("SELECT * FROM equipos ORDER BY orden, nombre")]
        jugs = [dict(r) for r in conn.execute("SELECT * FROM jugadores ORDER BY equipo_id, posicion, nombre")]
        by_eq: dict[int | None, list[dict]] = {}
        for j in jugs:
            by_eq.setdefault(j["equipo_id"], []).append(j)
        for e in equipos:
            e["jugadores"] = by_eq.get(e["id"], [])
        agentes_libres = by_eq.get(None, [])
        usuarios = [
            dict(r)
            for r in conn.execute(
                """SELECT u.id, u.nombre, u.correo, u.rol, u.verificado, u.saldo, u.bonos_recibidos, u.creado,
                          j.id AS jugador_id, j.nombre AS jugador_nombre, j.posicion, j.dorsal,
                          j.equipo_id, j.es_capitan, e.nombre AS equipo_nombre, e.abreviatura AS equipo_abrev, e.color AS equipo_color
                   FROM usuarios u
                   LEFT JOIN jugadores j ON j.usuario_id = u.id
                   LEFT JOIN equipos e ON e.id = j.equipo_id
                   ORDER BY (u.rol = 'admin') DESC, u.saldo DESC, u.nombre ASC"""
            )
        ]
        bonos = [dict(r) for r in conn.execute("SELECT * FROM bonos_log ORDER BY id DESC LIMIT 15")]
        torneos = logica.listar_torneos(conn)
    return {
        "torneo": cfg,
        "torneos": torneos,
        "equipos": equipos,
        "agentes_libres": agentes_libres,
        "jugadores_sin_cuenta": [j for j in jugs if not j.get("usuario_id")],
        "usuarios": usuarios,
        "bonos": bonos,
    }


@app.put("/api/admin/torneo")
def admin_editar_torneo(data: TorneoConfigIn, _: dict = Depends(auth.require_admin)):
    dom = data.dominio_permitido.strip().lower()
    if dom and not dom.startswith("@"):
        dom = "@" + dom
    with get_conn(immediate=True) as conn:
        prev = conn.execute("SELECT margen_casa FROM torneo_config WHERE id=1").fetchone()
        prev_m = float(prev["margen_casa"]) if prev else 0.06
        conn.execute(
            """UPDATE torneo_config
               SET nombre=?, subtitulo=?, saldo_inicial=?, dominio_permitido=?, solo_dominio=?,
                   registros_abiertos=?, cupos_clasificacion=?, margen_casa=?
               WHERE id=1""",
            (
                data.nombre.strip(), data.subtitulo.strip(), data.saldo_inicial, dom,
                1 if data.solo_dominio else 0, 1 if data.registros_abiertos else 0,
                data.cupos_clasificacion, data.margen_casa,
            ),
        )
        n_rec = 0
        if abs(prev_m - float(data.margen_casa)) > 1e-6:
            n_rec = logica.recalcular_cuotas_abiertos(conn, forzar_manuales=False)
    return {"ok": True, "partidos_cuotas_recalculadas": n_rec}


@app.post("/api/admin/bonos")
def admin_otorgar_bono(data: BonoIn, admin: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        if data.alcance == "en_cero":
            cur = conn.execute(
                "UPDATE usuarios SET saldo = ROUND(saldo + ?, 2), bonos_recibidos = ROUND(bonos_recibidos + ?, 2) WHERE saldo <= 0.01",
                (data.monto, data.monto),
            )
            dest = f"Usuarios en $0.00 ({cur.rowcount})"
        elif data.alcance == "todos":
            cur = conn.execute(
                "UPDATE usuarios SET saldo = ROUND(saldo + ?, 2), bonos_recibidos = ROUND(bonos_recibidos + ?, 2)",
                (data.monto, data.monto),
            )
            dest = f"Todos los participantes ({cur.rowcount})"
        else:
            if not data.user_id:
                raise HTTPException(400, "Selecciona un usuario destino.")
            u = conn.execute("SELECT nombre FROM usuarios WHERE id=?", (data.user_id,)).fetchone()
            if not u:
                raise HTTPException(404, "Usuario no encontrado.")
            cur = conn.execute(
                "UPDATE usuarios SET saldo = ROUND(saldo + ?, 2), bonos_recibidos = ROUND(bonos_recibidos + ?, 2) WHERE id=?",
                (data.monto, data.monto, data.user_id),
            )
            dest = u["nombre"]

        conn.execute(
            "INSERT INTO bonos_log (admin_id, destino, monto, motivo) VALUES (?,?,?,?)",
            (admin["id"], dest, data.monto, data.motivo.strip()),
        )
    return {"ok": True, "beneficiados": cur.rowcount, "destino": dest}


@app.post("/api/admin/torneos", status_code=201)
def admin_crear_torneo(data: TorneoCreateIn, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        if data.es_actual:
            conn.execute("UPDATE torneos SET es_actual=0")
        cur = conn.execute(
            "INSERT INTO torneos (nombre, temporada, estado, cupos_clasificacion, es_actual) VALUES (?,?,?,?,?)",
            (data.nombre.strip(), data.temporada.strip(), data.estado, data.cupos_clasificacion, 1 if data.es_actual else 0),
        )
        if data.es_actual:
            conn.execute("UPDATE torneo_config SET nombre=?, cupos_clasificacion=? WHERE id=1", (data.nombre.strip(), data.cupos_clasificacion))
        return dict(conn.execute("SELECT * FROM torneos WHERE id=?", (cur.lastrowid,)).fetchone())


@app.put("/api/admin/torneos/{tid}")
def admin_editar_torneo_item(tid: int, data: TorneoCreateIn, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        if not conn.execute("SELECT 1 FROM torneos WHERE id=?", (tid,)).fetchone():
            raise HTTPException(404, "Torneo no encontrado.")
        if data.es_actual:
            conn.execute("UPDATE torneos SET es_actual=0")
            conn.execute("UPDATE torneo_config SET nombre=?, cupos_clasificacion=? WHERE id=1", (data.nombre.strip(), data.cupos_clasificacion))
        conn.execute(
            "UPDATE torneos SET nombre=?, temporada=?, estado=?, cupos_clasificacion=?, es_actual=? WHERE id=?",
            (data.nombre.strip(), data.temporada.strip(), data.estado, data.cupos_clasificacion, 1 if data.es_actual else 0, tid),
        )
        return dict(conn.execute("SELECT * FROM torneos WHERE id=?", (tid,)).fetchone())


@app.post("/api/admin/equipos", status_code=201)
def admin_crear_equipo(data: EquipoIn, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        orden = conn.execute("SELECT COALESCE(MAX(orden),0)+1 FROM equipos").fetchone()[0]
        try:
            cur = conn.execute(
                "INSERT INTO equipos (nombre, abreviatura, color, orden, titulos, lema) VALUES (?,?,?,?,?,?)",
                (data.nombre.strip(), data.abreviatura.strip().upper(), data.color.strip(), orden, data.titulos, data.lema.strip()),
            )
        except Exception:
            raise HTTPException(409, "Ya existe un equipo con ese nombre.")
        return dict(conn.execute("SELECT * FROM equipos WHERE id=?", (cur.lastrowid,)).fetchone())


@app.put("/api/admin/equipos/{eid}")
def admin_editar_equipo(eid: int, data: EquipoIn, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        if not conn.execute("SELECT 1 FROM equipos WHERE id=?", (eid,)).fetchone():
            raise HTTPException(404, "Equipo no encontrado.")
        conn.execute(
            "UPDATE equipos SET nombre=?, abreviatura=?, color=?, titulos=?, lema=? WHERE id=?",
            (data.nombre.strip(), data.abreviatura.strip().upper(), data.color.strip(), data.titulos, data.lema.strip(), eid),
        )
        return dict(conn.execute("SELECT * FROM equipos WHERE id=?", (eid,)).fetchone())


@app.delete("/api/admin/equipos/{eid}")
def admin_eliminar_equipo(eid: int, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        fichajes.admin_preparar_eliminar_equipo(conn, eid)
        conn.execute("DELETE FROM equipos WHERE id=?", (eid,))
        fichajes.sincronizar_anotadores_abiertos(conn)
    return {"ok": True}


@app.post("/api/admin/jugadores", status_code=201)
def admin_crear_jugador(data: JugadorIn, _: dict = Depends(auth.require_admin)):
    cbase = data.cuota_base if data.cuota_base is not None else motor_cuotas.CUOTA_BASE_POSICION.get(data.posicion, 3.0)
    with get_conn(immediate=True) as conn:
        if data.equipo_id is not None and not conn.execute("SELECT 1 FROM equipos WHERE id=?", (data.equipo_id,)).fetchone():
            raise HTTPException(404, "Equipo no encontrado.")
        cur = conn.execute(
            "INSERT INTO jugadores (equipo_id, nombre, posicion, nivel_goleador, dorsal, cuota_base, valor_mercado, clausula, bio) VALUES (?,?,?,?,?,?,?,?,?)",
            (data.equipo_id, data.nombre.strip(), data.posicion, data.nivel_goleador, data.dorsal, round(float(cbase), 2),
             round(float(data.valor_mercado), 1), round(float(data.clausula), 1), data.bio.strip()),
        )
        fichajes.sincronizar_anotadores_abiertos(conn)
        return dict(conn.execute("SELECT * FROM jugadores WHERE id=?", (cur.lastrowid,)).fetchone())


@app.put("/api/admin/jugadores/{jid}")
def admin_editar_jugador(jid: int, data: JugadorIn, _: dict = Depends(auth.require_admin)):
    cbase = data.cuota_base if data.cuota_base is not None else motor_cuotas.CUOTA_BASE_POSICION.get(data.posicion, 3.0)
    with get_conn(immediate=True) as conn:
        prev = conn.execute("SELECT equipo_id FROM jugadores WHERE id=?", (jid,)).fetchone()
        if not prev:
            raise HTTPException(404, "Jugador no encontrado.")
        if data.equipo_id is not None and not conn.execute("SELECT 1 FROM equipos WHERE id=?", (data.equipo_id,)).fetchone():
            raise HTTPException(404, "Equipo no encontrado.")
        reset_cap = ", es_capitan=0" if prev["equipo_id"] != data.equipo_id else ""
        conn.execute(
            f"UPDATE jugadores SET equipo_id=?, nombre=?, posicion=?, nivel_goleador=?, dorsal=?, cuota_base=?, valor_mercado=?, clausula=?, bio=?{reset_cap} WHERE id=?",
            (data.equipo_id, data.nombre.strip(), data.posicion, data.nivel_goleador, data.dorsal, round(float(cbase), 2),
             round(float(data.valor_mercado), 1), round(float(data.clausula), 1), data.bio.strip(), jid),
        )
        logica.recalcular_cuotas_abiertos(conn, forzar_manuales=False)
        return dict(conn.execute("SELECT * FROM jugadores WHERE id=?", (jid,)).fetchone())


@app.delete("/api/admin/jugadores/{jid}")
def admin_eliminar_jugador(jid: int, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        fichajes.admin_preparar_eliminar_jugador(conn, jid)
        conn.execute("DELETE FROM jugadores WHERE id=?", (jid,))
        fichajes.sincronizar_anotadores_abiertos(conn)
    return {"ok": True}


@app.post("/api/admin/fixture/generar")
def admin_generar_fixture(data: GenerarFixtureIn, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        tid = logica.resolver_torneo_id(conn, data.torneo_id)
        cfg = conn.execute("SELECT margen_casa FROM torneo_config WHERE id=1").fetchone()
        margen = float(cfg["margen_casa"])
        equipos = [r["id"] for r in conn.execute("SELECT id FROM equipos ORDER BY orden, id")]
        if data.reemplazar_abiertos:
            conn.execute(
                "DELETE FROM partidos WHERE estado='Abierto' AND COALESCE(torneo_id, 1)=? AND id NOT IN (SELECT DISTINCT partido_id FROM ticket_piernas)",
                (tid,),
            )
        rondas = logica.generar_round_robin(equipos, data.ida_y_vuelta)
        tabla_map = {x["equipo_id"]: x for x in logica.calcular_tabla(conn, tid)}
        jugs = [dict(r) for r in conn.execute("SELECT * FROM jugadores")]
        jugs_eq: dict[int, list[dict]] = {}
        for j in jugs:
            jugs_eq.setdefault(j["equipo_id"], []).append(j)

        f_ini = dt.date.fromisoformat(data.fecha_inicio) if data.fecha_inicio else (dt.date.today() + dt.timedelta(days=2))
        goles_jug_map = logica.obtener_goles_por_jugador(conn, tid)
        hora_idx_por_j: dict[int, int] = {}
        creados = 0
        for jorn, lid, vid in rondas:
            slot = hora_idx_por_j.get(jorn, 0)
            hora_idx_por_j[jorn] = slot + 1
            fecha_p = f_ini + dt.timedelta(days=(jorn - 1) * 7)
            hora = 14 + slot
            fh = f"{fecha_p.isoformat()}T{hora:02d}:00"
            cuotas = motor_cuotas.auto_calcular_desde_tabla(
                tabla_map, lid, vid, jugs_eq.get(lid, []), jugs_eq.get(vid, []), margen,
                goles_por_jugador=goles_jug_map,
            )
            conn.execute(
                "INSERT INTO partidos (torneo_id, fase, jornada, local_id, visitante_id, fecha_hora, cancha, estado, cuotas_json, cuotas_manuales) VALUES (?,?,?,?,?,?,?,'Abierto',?,0)",
                (tid, f"Fecha {jorn}", jorn, lid, vid, fh, data.cancha.strip(), json.dumps(cuotas)),
            )
            creados += 1
    return {"ok": True, "partidos_creados": creados}


@app.post("/api/admin/fixture/recalcular-cuotas")
def admin_recalcular_cuotas_fixture(forzar_manuales: bool = False, torneo_id: int | None = None, _: dict = Depends(auth.require_admin)):
    """Recalcula las cuotas de todos los partidos Abiertos según la tabla actual, goles y goleadores."""
    with get_conn(immediate=True) as conn:
        n = logica.recalcular_cuotas_abiertos(conn, forzar_manuales=forzar_manuales, torneo_id=torneo_id)
    return {"ok": True, "partidos_actualizados": n}


@app.post("/api/admin/partidos", status_code=201)
def admin_crear_partido(data: PartidoIn, _: dict = Depends(auth.require_admin)):
    if data.local_id == data.visitante_id:
        raise HTTPException(400, "Local y visitante deben ser equipos distintos.")
    with get_conn(immediate=True) as conn:
        tid = logica.resolver_torneo_id(conn, data.torneo_id)
        cfg = conn.execute("SELECT margen_casa FROM torneo_config WHERE id=1").fetchone()
        tabla_map = {x["equipo_id"]: x for x in logica.calcular_tabla(conn, tid)}
        goles_jug_map = logica.obtener_goles_por_jugador(conn, tid)
        jh = [dict(r) for r in conn.execute("SELECT * FROM jugadores WHERE equipo_id=?", (data.local_id,))]
        ja = [dict(r) for r in conn.execute("SELECT * FROM jugadores WHERE equipo_id=?", (data.visitante_id,))]
        cuotas = motor_cuotas.auto_calcular_desde_tabla(
            tabla_map, data.local_id, data.visitante_id, jh, ja, float(cfg["margen_casa"]),
            goles_por_jugador=goles_jug_map,
        )
        cur = conn.execute(
            "INSERT INTO partidos (torneo_id, fase, jornada, local_id, visitante_id, fecha_hora, cancha, estado, cuotas_json, cuotas_manuales, un_tiempo, cierre_auto) VALUES (?,?,?,?,?,?,?,'Abierto',?,0,?,?)",
            (tid, data.fase.strip(), data.jornada, data.local_id, data.visitante_id, data.fecha_hora.strip(), data.cancha.strip(), json.dumps(cuotas), 1 if data.un_tiempo else 0, 1 if data.cierre_auto else 0),
        )
        return {"ok": True, "id": cur.lastrowid}


@app.put("/api/admin/partidos/{pid}")
def admin_editar_partido(pid: int, data: PartidoEditIn, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        p = conn.execute("SELECT * FROM partidos WHERE id=?", (pid,)).fetchone()
        if not p:
            raise HTTPException(404, "Partido no encontrado.")

        if data.fecha_hora is not None:
            try:
                dt.datetime.fromisoformat(data.fecha_hora.strip())
            except ValueError:
                raise HTTPException(400, "Fecha y hora inválidas.")

        local_id = data.local_id if data.local_id is not None else p["local_id"]
        vis_id = data.visitante_id if data.visitante_id is not None else p["visitante_id"]
        cuotas_str = p["cuotas_json"]
        manual_flag = int(p["cuotas_manuales"] or 0)

        if (local_id, vis_id) != (p["local_id"], p["visitante_id"]):
            if local_id == vis_id:
                raise HTTPException(400, "Local y visitante deben ser equipos distintos.")
            for eid in (local_id, vis_id):
                if not conn.execute("SELECT 1 FROM equipos WHERE id=?", (eid,)).fetchone():
                    raise HTTPException(404, "Equipo no encontrado.")
            if p["estado"] != "Abierto" or p["liquidado"]:
                raise HTTPException(409, "Solo se pueden cambiar los equipos de partidos Abiertos.")
            if conn.execute("SELECT 1 FROM ticket_piernas WHERE partido_id=? LIMIT 1", (pid,)).fetchone():
                raise HTTPException(409, "El partido ya tiene apuestas. Usa 'Anular partido' y crea uno nuevo.")
            cfg = conn.execute("SELECT margen_casa FROM torneo_config WHERE id=1").fetchone()
            jh = [dict(r) for r in conn.execute("SELECT * FROM jugadores WHERE equipo_id=?", (local_id,))]
            ja = [dict(r) for r in conn.execute("SELECT * FROM jugadores WHERE equipo_id=?", (vis_id,))]
            cuotas_str = json.dumps(motor_cuotas.auto_calcular_desde_tabla(
                {x["equipo_id"]: x for x in logica.calcular_tabla(conn)}, local_id, vis_id, jh, ja,
                float(cfg["margen_casa"]), goles_por_jugador=logica.obtener_goles_por_jugador(conn),
            ))
            manual_flag = 0

        if data.cuotas is not None:
            limpias = {mk: {k: round(max(motor_cuotas.MIN_CUOTA, float(v)), 2) for k, v in mapa.items()}
                       for mk, mapa in data.cuotas.items()}
            nuevo = json.dumps(limpias)
            if nuevo != cuotas_str:
                manual_flag = 1
            cuotas_str = nuevo

        susp_str = p["mercados_suspendidos"] or "[]"
        if data.mercados_suspendidos is not None:
            susp_str = json.dumps(sorted({m for m in data.mercados_suspendidos if m in MERCADOS_VALIDOS}))
        un_t_val = (1 if data.un_tiempo else 0) if data.un_tiempo is not None else int(p["un_tiempo"] or 0)
        cierre_val = (1 if data.cierre_auto else 0) if data.cierre_auto is not None else int(p["cierre_auto"] or 0)

        conn.execute(
            """UPDATE partidos SET fase=?, jornada=?, local_id=?, visitante_id=?, fecha_hora=?, cancha=?,
                      cuotas_json=?, cuotas_manuales=?, mercados_suspendidos=?, un_tiempo=?, cierre_auto=? WHERE id=?""",
            ((data.fase or p["fase"]).strip(),
             data.jornada if data.jornada is not None else p["jornada"],
             local_id, vis_id,
             (data.fecha_hora or p["fecha_hora"]).strip(),
             (data.cancha or p["cancha"]).strip(),
             cuotas_str, manual_flag, susp_str, un_t_val, cierre_val, pid),
        )
        logica.sincronizar_cierres_automaticos(conn)
    return {"ok": True}


@app.post("/api/admin/fixture/cierre-modo")
def admin_cierre_modo_masivo(data: CierreModoMasivoIn, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        cur = conn.execute("UPDATE partidos SET cierre_auto=? WHERE estado='Abierto'", (1 if data.cierre_auto else 0,))
        cerrados = logica.sincronizar_cierres_automaticos(conn) if data.cierre_auto else 0
    return {"ok": True, "actualizados": cur.rowcount, "cerrados_ahora": cerrados}


@app.post("/api/admin/partidos/{pid}/auto-cuotas")
def admin_auto_cuotas(pid: int, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        p = conn.execute("SELECT * FROM partidos WHERE id=?", (pid,)).fetchone()
        if not p:
            raise HTTPException(404, "Partido no encontrado.")
        cfg = conn.execute("SELECT margen_casa FROM torneo_config WHERE id=1").fetchone()
        tabla_map = {x["equipo_id"]: x for x in logica.calcular_tabla(conn)}
        goles_jug_map = logica.obtener_goles_por_jugador(conn)
        jh = [dict(r) for r in conn.execute("SELECT * FROM jugadores WHERE equipo_id=?", (p["local_id"],))]
        ja = [dict(r) for r in conn.execute("SELECT * FROM jugadores WHERE equipo_id=?", (p["visitante_id"],))]
        cuotas = motor_cuotas.auto_calcular_desde_tabla(
            tabla_map, p["local_id"], p["visitante_id"], jh, ja, float(cfg["margen_casa"]),
            goles_por_jugador=goles_jug_map,
        )
        conn.execute("UPDATE partidos SET cuotas_json=?, cuotas_manuales=0 WHERE id=?", (json.dumps(cuotas), pid))
    return {"ok": True, "cuotas": cuotas}


@app.post("/api/admin/partidos/{pid}/balancear-cuotas")
def admin_balancear_cuotas(pid: int, data: BalancearCuotasIn, _: dict = Depends(auth.require_admin)):
    """Dado 1 cuota fija (ej. Local=1.40), aplica overround + Poisson y actualiza todos los mercados coherentemente."""
    with get_conn(immediate=True) as conn:
        p = conn.execute("SELECT * FROM partidos WHERE id=?", (pid,)).fetchone()
        if not p:
            raise HTTPException(404, "Partido no encontrado.")
        cfg = conn.execute("SELECT margen_casa FROM torneo_config WHERE id=1").fetchone()
        jh = [dict(r) for r in conn.execute("SELECT * FROM jugadores WHERE equipo_id=?", (p["local_id"],))]
        ja = [dict(r) for r in conn.execute("SELECT * FROM jugadores WHERE equipo_id=?", (p["visitante_id"],))]
        if data.lado == "parejo":
            lam_eq = max(0.7, data.goles_esperados / 2.0)
            cuotas = motor_cuotas.calcular_cuotas_desde_lambdas(
                lam_eq, lam_eq, jh, ja, float(cfg["margen_casa"])
            )
            manual_flag = 0
        else:
            cuotas = motor_cuotas.balancear_desde_cuota_favorito(
                data.lado, data.cuota_fijada, data.goles_esperados, jh, ja, float(cfg["margen_casa"])
            )
            manual_flag = 1
        conn.execute("UPDATE partidos SET cuotas_json=?, cuotas_manuales=? WHERE id=?", (json.dumps(cuotas), manual_flag, pid))
    return {"ok": True, "cuotas": cuotas}


@app.post("/api/admin/partidos/{pid}/en-vivo")
def admin_partido_en_vivo(pid: int, data: EnVivoIn, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        p = conn.execute("SELECT estado, plantilla_local_json FROM partidos WHERE id=?", (pid,)).fetchone()
        if not p:
            raise HTTPException(404, "Partido no encontrado.")
        # Al cerrar apuestas (iniciar partido), congelar la foto de plantillas de ambos equipos
        if p["estado"] == "Abierto" or not p["plantilla_local_json"]:
            fichajes.congelar_plantillas_partido(conn, pid)
        conn.execute(
            "UPDATE partidos SET estado='En vivo', minuto=?, goles_local=?, goles_visitante=? WHERE id=?",
            (data.minuto.strip(), data.goles_local, data.goles_visitante, pid),
        )
    return {"ok": True}


@app.post("/api/admin/partidos/{pid}/reabrir")
def admin_reabrir_partido(pid: int, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        return logica.reabrir_partido_atomico(conn, pid)


@app.post("/api/admin/partidos/{pid}/liquidar")
def admin_liquidar_partido(pid: int, data: LiquidarIn, _: dict = Depends(auth.require_admin)):
    goles_int = {int(k): int(v) for k, v in data.goles_jugadores.items() if int(v) > 0}
    with get_conn(immediate=True) as conn:
        return logica.liquidar_partido_atomico(
            conn, pid, data.goles_1t_local, data.goles_1t_visitante,
            data.goles_local, data.goles_visitante, goles_int,
            data.autogoles_local, data.autogoles_visitante, data.primer_gol,
            data.ganador_penales_id, data.goleadores_no_registrados,
        )


@app.post("/api/admin/eliminatoria/sincronizar")
def admin_sincronizar_eliminatoria(_: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        return logica.asegurar_ronda_eliminatoria(conn)


@app.post("/api/admin/partidos/{pid}/anular")
def admin_anular_partido(pid: int, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        return logica.anular_partido_atomico(conn, pid)


@app.post("/api/admin/partidos/{pid}/reembolsar-pendientes")
def admin_reembolsar_pendientes_partido(pid: int, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        return logica.reembolsar_tickets_pendientes_partido_atomico(conn, pid)


@app.post("/api/admin/tickets/reembolsar-pendientes")
def admin_reembolsar_todos_pendientes(_: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        return logica.reembolsar_todos_tickets_pendientes_atomico(conn)


@app.delete("/api/admin/partidos/{pid}")
def admin_eliminar_partido(pid: int, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        if conn.execute("SELECT 1 FROM ticket_piernas WHERE partido_id=? LIMIT 1", (pid,)).fetchone():
            raise HTTPException(400, "Ese partido ya tiene tickets asociados. Usa 'Anular partido' para reembolsarlos.")
        conn.execute("DELETE FROM partidos WHERE id=?", (pid,))
    return {"ok": True}


@app.get("/api/admin/fichajes")
def admin_fichajes_resumen(_: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        return fichajes.admin_obtener_resumen_fichajes(conn)


@app.put("/api/admin/mercado/config")
def admin_editar_mercado(data: MercadoConfigIn, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        cfg = fichajes.actualizar_mercado_config(
            conn, data.abierto, data.cierra_en, data.plantilla_min, data.plantilla_max,
            data.expira_horas, data.enfriamiento_horas,
        )
    return {"ok": True, "mercado": cfg}


@app.put("/api/admin/equipos/{eid}/capitan")
def admin_set_capitan(eid: int, data: CapitanIn, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        return fichajes.admin_asignar_capitan(conn, eid, data.jugador_id)


@app.put("/api/admin/jugadores/{jid}/vincular")
def admin_set_vincular(jid: int, data: VincularUsuarioIn, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        return fichajes.admin_vincular_usuario(conn, jid, data.usuario_id)


@app.post("/api/admin/jugadores/{jid}/mover")
def admin_mover_jugador(jid: int, data: MoverJugadorIn, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        return fichajes.admin_mover_jugador_atomico(conn, jid, data.destino_equipo_id, data.nota)


@app.post("/api/admin/ofertas/{oid}/anular")
def admin_anular_oferta(oid: int, admin: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        return fichajes.cancelar_oferta_atomico(conn, admin, oid)


@app.post("/api/admin/movimientos/{mid}/deshacer")
def admin_deshacer_movimiento(mid: int, _: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        return fichajes.admin_deshacer_movimiento_atomico(conn, mid)


@app.put("/api/admin/usuarios/{uid}/asignacion")
def admin_asignar_usuario(uid: int, data: UsuarioAsignacionIn, admin: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        return fichajes.admin_asignar_roles_usuario_atomico(
            conn,
            uid,
            admin["id"],
            data.rol_sistema,
            data.rol_deportivo,
            data.equipo_id,
            data.posicion,
            data.dorsal,
            data.jugador_existente_id,
        )


@app.delete("/api/admin/usuarios/{uid}")
def admin_eliminar_usuario(uid: int, admin: dict = Depends(auth.require_admin)):
    with get_conn(immediate=True) as conn:
        return fichajes.admin_eliminar_usuario_atomico(conn, uid, admin["id"])


@app.post("/api/admin/reiniciar-produccion")
def admin_reiniciar_produccion(_: dict = Depends(auth.require_admin)):
    """Limpia partidos, tickets, fichajes y usuarios demo; restaura el saldo del Admin para empezar el torneo real."""
    with get_conn(immediate=True) as conn:
        cfg = conn.execute("SELECT saldo_inicial FROM torneo_config WHERE id=1").fetchone()
        conn.execute("DELETE FROM ticket_piernas")
        conn.execute("DELETE FROM tickets")
        conn.execute("DELETE FROM goles_partido")
        conn.execute("DELETE FROM partidos")
        conn.execute("DELETE FROM bonos_log")
        conn.execute("DELETE FROM ofertas_fichaje")
        conn.execute("DELETE FROM movimientos_fichaje")
        conn.execute("DELETE FROM notificaciones")
        conn.execute("UPDATE jugadores SET usuario_id=NULL")
        conn.execute("DELETE FROM usuarios WHERE rol != 'admin'")
        conn.execute("UPDATE usuarios SET saldo=?, bonos_recibidos=0 WHERE rol='admin'", (float(cfg["saldo_inicial"]),))
    return {"ok": True}