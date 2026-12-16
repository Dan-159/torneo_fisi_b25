"""Base de datos SQLite (WAL) y sembrado demo editable para Torneo FISI."""
from __future__ import annotations

import base64
import datetime as dt
import hashlib
import json
import os
import secrets
import sqlite3
from contextlib import contextmanager
from pathlib import Path

from . import motor_cuotas

BASE_DIR = Path(__file__).resolve().parent.parent
DB_DIR = BASE_DIR / "database"
DB_PATH = DB_DIR / "torneo.db"
BACKUP_DIR = BASE_DIR / "backups"

SCHEMA = """
CREATE TABLE IF NOT EXISTS torneos (
    id                  INTEGER PRIMARY KEY,
    nombre              TEXT NOT NULL,
    temporada           TEXT NOT NULL DEFAULT '2026',
    estado              TEXT NOT NULL DEFAULT 'Activo', -- Activo | Finalizado | Proximo
    cupos_clasificacion INTEGER NOT NULL DEFAULT 4,
    es_actual           INTEGER NOT NULL DEFAULT 0,
    creado              TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS torneo_config (
    id                  INTEGER PRIMARY KEY CHECK (id = 1),
    nombre              TEXT NOT NULL DEFAULT 'Torneo FISI 2026',
    subtitulo           TEXT NOT NULL DEFAULT 'Torneo de Facultad · Predicciones con saldo virtual',
    saldo_inicial       REAL NOT NULL DEFAULT 100.0,
    dominio_permitido   TEXT NOT NULL DEFAULT '@unmsm.edu.pe',
    solo_dominio        INTEGER NOT NULL DEFAULT 1,
    registros_abiertos  INTEGER NOT NULL DEFAULT 1,
    cupos_clasificacion INTEGER NOT NULL DEFAULT 4,
    margen_casa         REAL NOT NULL DEFAULT 0.06,
    auth_secret         TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mercado_config (
    id                  INTEGER PRIMARY KEY CHECK (id = 1),
    abierto             INTEGER NOT NULL DEFAULT 0,
    cierra_en           TEXT,
    plantilla_min       INTEGER NOT NULL DEFAULT 5,
    plantilla_max       INTEGER NOT NULL DEFAULT 12,
    expira_horas        INTEGER NOT NULL DEFAULT 48,
    enfriamiento_horas  INTEGER NOT NULL DEFAULT 24
);

CREATE TABLE IF NOT EXISTS usuarios (
    id              INTEGER PRIMARY KEY,
    correo          TEXT NOT NULL UNIQUE COLLATE NOCASE,
    nombre          TEXT NOT NULL,
    password_hash   TEXT NOT NULL,
    salt            TEXT NOT NULL,
    rol             TEXT NOT NULL DEFAULT 'usuario', -- 'admin' | 'usuario'
    verificado      INTEGER NOT NULL DEFAULT 1,
    saldo           REAL NOT NULL DEFAULT 100.0,
    bonos_recibidos REAL NOT NULL DEFAULT 0.0,
    creado          TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS codigos_otp (
    id          INTEGER PRIMARY KEY,
    correo      TEXT NOT NULL COLLATE NOCASE,
    nombre      TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    salt        TEXT NOT NULL,
    codigo      TEXT NOT NULL,
    expira_en   INTEGER NOT NULL,
    usado       INTEGER NOT NULL DEFAULT 0,
    creado      TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS equipos (
    id          INTEGER PRIMARY KEY,
    nombre      TEXT NOT NULL UNIQUE COLLATE NOCASE,
    abreviatura TEXT NOT NULL,
    color       TEXT NOT NULL DEFAULT '#ff5a00',
    orden       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS jugadores (
    id          INTEGER PRIMARY KEY,
    equipo_id   INTEGER REFERENCES equipos(id) ON DELETE SET NULL,
    nombre      TEXT NOT NULL,
    posicion    TEXT NOT NULL DEFAULT 'Mediocampista', -- Delantero | Mediocampista | Defensa | Arquero
    dorsal      INTEGER,
    cuota_base  REAL NOT NULL DEFAULT 3.0,
    es_capitan  INTEGER NOT NULL DEFAULT 0,
    usuario_id  INTEGER REFERENCES usuarios(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS partidos (
    id                      INTEGER PRIMARY KEY,
    fase                    TEXT NOT NULL DEFAULT 'Fecha 1',
    jornada                 INTEGER NOT NULL DEFAULT 1,
    local_id                INTEGER NOT NULL REFERENCES equipos(id) ON DELETE CASCADE,
    visitante_id            INTEGER NOT NULL REFERENCES equipos(id) ON DELETE CASCADE,
    fecha_hora              TEXT NOT NULL,
    cancha                  TEXT NOT NULL DEFAULT 'Cancha Principal FISI',
    estado                  TEXT NOT NULL DEFAULT 'Abierto', -- Abierto | En vivo | Finalizado | Anulado
    minuto                  TEXT DEFAULT '',
    goles_1t_local          INTEGER,
    goles_1t_visitante      INTEGER,
    goles_local             INTEGER,
    goles_visitante         INTEGER,
    autogoles_local         INTEGER NOT NULL DEFAULT 0,
    autogoles_visitante     INTEGER NOT NULL DEFAULT 0,
    primer_gol              TEXT,
    cuotas_json             TEXT NOT NULL DEFAULT '{}',
    cuotas_manuales         INTEGER NOT NULL DEFAULT 0,
    plantilla_local_json    TEXT,
    plantilla_visitante_json TEXT,
    liquidado               INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS goles_partido (
    partido_id  INTEGER NOT NULL REFERENCES partidos(id) ON DELETE CASCADE,
    jugador_id  INTEGER NOT NULL REFERENCES jugadores(id) ON DELETE CASCADE,
    cantidad    INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (partido_id, jugador_id)
);

CREATE TABLE IF NOT EXISTS tickets (
    id                  INTEGER PRIMARY KEY,
    user_id             INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    tipo                TEXT NOT NULL, -- 'Simple' | 'Combinada'
    monto               REAL NOT NULL,
    cuota_total         REAL NOT NULL,
    ganancia_potencial  REAL NOT NULL,
    ganancia_final      REAL NOT NULL DEFAULT 0.0,
    estado              TEXT NOT NULL DEFAULT 'Pendiente', -- Pendiente | Ganado | Perdido | Anulado
    monto_acreditado    REAL NOT NULL DEFAULT 0.0,
    creado              TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    liquidado_en        TEXT
);

CREATE TABLE IF NOT EXISTS ticket_piernas (
    id          INTEGER PRIMARY KEY,
    ticket_id   INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    partido_id  INTEGER NOT NULL REFERENCES partidos(id) ON DELETE CASCADE,
    mercado     TEXT NOT NULL,
    eleccion    TEXT NOT NULL,
    etiqueta    TEXT NOT NULL,
    cuota       REAL NOT NULL,
    estado      TEXT NOT NULL DEFAULT 'Pendiente' -- Pendiente | Ganada | Perdida | Anulada
);

CREATE TABLE IF NOT EXISTS bonos_log (
    id          INTEGER PRIMARY KEY,
    admin_id    INTEGER NOT NULL,
    destino     TEXT NOT NULL,
    monto       REAL NOT NULL,
    motivo      TEXT NOT NULL,
    creado      TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS ofertas_fichaje (
    id                  INTEGER PRIMARY KEY,
    equipo_ofertante_id INTEGER NOT NULL REFERENCES equipos(id) ON DELETE CASCADE,
    capitan_id          INTEGER NOT NULL REFERENCES jugadores(id) ON DELETE CASCADE,
    jugador_id          INTEGER NOT NULL REFERENCES jugadores(id) ON DELETE CASCADE,
    equipo_origen_id    INTEGER REFERENCES equipos(id) ON DELETE SET NULL,
    estado              TEXT NOT NULL DEFAULT 'Pendiente', -- Pendiente | Aceptada | Rechazada | Cancelada | Expirada | Anulada
    mensaje             TEXT NOT NULL DEFAULT '',
    motivo_rechazo      TEXT NOT NULL DEFAULT '',
    creada_en           TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    vence_en            TEXT NOT NULL,
    respondida_en       TEXT
);

CREATE TABLE IF NOT EXISTS movimientos_fichaje (
    id              INTEGER PRIMARY KEY,
    jugador_id      INTEGER NOT NULL REFERENCES jugadores(id) ON DELETE CASCADE,
    de_equipo_id    INTEGER REFERENCES equipos(id) ON DELETE SET NULL,
    a_equipo_id     INTEGER REFERENCES equipos(id) ON DELETE SET NULL,
    tipo            TEXT NOT NULL, -- fichaje | admin | liberacion | reversion
    fecha           TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    oferta_id       INTEGER REFERENCES ofertas_fichaje(id) ON DELETE SET NULL,
    nota            TEXT NOT NULL DEFAULT '',
    revertido       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS notificaciones (
    id          INTEGER PRIMARY KEY,
    usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    tipo        TEXT NOT NULL,
    mensaje     TEXT NOT NULL,
    referencia  TEXT NOT NULL DEFAULT '',
    leida       INTEGER NOT NULL DEFAULT 0,
    fecha       TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS ix_tickets_user ON tickets(user_id);
CREATE INDEX IF NOT EXISTS ix_piernas_partido ON ticket_piernas(partido_id);
CREATE INDEX IF NOT EXISTS ix_piernas_ticket ON ticket_piernas(ticket_id);
CREATE INDEX IF NOT EXISTS ix_ofertas_jugador ON ofertas_fichaje(jugador_id, estado);
CREATE INDEX IF NOT EXISTS ix_ofertas_equipo ON ofertas_fichaje(equipo_ofertante_id, estado);
CREATE INDEX IF NOT EXISTS ix_movimientos_fecha ON movimientos_fichaje(id DESC);
CREATE INDEX IF NOT EXISTS ix_notif_user ON notificaciones(usuario_id, leida, id DESC);
"""


def hash_password(clave: str, salt: str) -> str:
    dk = hashlib.pbkdf2_hmac("sha256", clave.encode("utf-8"), salt.encode("utf-8"), 200_000)
    return base64.urlsafe_b64encode(dk).decode("ascii")


def connect() -> sqlite3.Connection:
    DB_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=20, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA busy_timeout = 10000")
    return conn


@contextmanager
def get_conn(immediate: bool = False):
    conn = connect()
    try:
        conn.execute("BEGIN IMMEDIATE" if immediate else "BEGIN")
        yield conn
        if conn.in_transaction:
            conn.execute("COMMIT")
    except Exception:
        if conn.in_transaction:
            conn.execute("ROLLBACK")
        raise
    finally:
        conn.close()


def _migrar_jugadores_si_requiere(conn: sqlite3.Connection) -> None:
    """Migra tabla jugadores antigua (equipo_id NOT NULL / sin es_capitan, usuario_id, dorsal) de forma segura."""
    info = {r["name"]: dict(r) for r in conn.execute("PRAGMA table_info(jugadores)")}
    necesita_rebuild = (
        ("equipo_id" in info and int(info["equipo_id"].get("notnull", 0)) == 1)
        or "es_capitan" not in info
        or "usuario_id" not in info
        or "dorsal" not in info
    )
    if not necesita_rebuild:
        return

    conn.execute("PRAGMA foreign_keys = OFF")
    conn.execute("BEGIN IMMEDIATE")
    try:
        conn.execute(
            """CREATE TABLE jugadores_mig (
                id          INTEGER PRIMARY KEY,
                equipo_id   INTEGER REFERENCES equipos(id) ON DELETE SET NULL,
                nombre      TEXT NOT NULL,
                posicion    TEXT NOT NULL DEFAULT 'Mediocampista',
                dorsal      INTEGER,
                cuota_base  REAL NOT NULL DEFAULT 3.0,
                es_capitan  INTEGER NOT NULL DEFAULT 0,
                usuario_id  INTEGER REFERENCES usuarios(id) ON DELETE SET NULL
            )"""
        )
        sel_dorsal = "dorsal" if "dorsal" in info else "NULL"
        sel_cap = "es_capitan" if "es_capitan" in info else "0"
        sel_usr = "usuario_id" if "usuario_id" in info else "NULL"
        conn.execute(
            f"""INSERT INTO jugadores_mig (id, equipo_id, nombre, posicion, dorsal, cuota_base, es_capitan, usuario_id)
                SELECT id, equipo_id, nombre, posicion, {sel_dorsal}, cuota_base, {sel_cap}, {sel_usr}
                FROM jugadores"""
        )
        conn.execute("DROP TABLE jugadores")
        conn.execute("ALTER TABLE jugadores_mig RENAME TO jugadores")
        conn.execute("COMMIT")
    except Exception:
        if conn.in_transaction:
            conn.execute("ROLLBACK")
        raise
    finally:
        conn.execute("PRAGMA foreign_keys = ON")


def init_db() -> None:
    conn0 = connect()
    try:
        conn0.executescript(SCHEMA)
        _migrar_jugadores_si_requiere(conn0)
        conn0.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS ix_jugadores_usuario ON jugadores(usuario_id) WHERE usuario_id IS NOT NULL"
        )
        conn0.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS ix_un_capitan_por_equipo ON jugadores(equipo_id) WHERE es_capitan = 1 AND equipo_id IS NOT NULL"
        )
    finally:
        conn0.close()

    with get_conn(immediate=True) as conn:
        cols_e = {r["name"] for r in conn.execute("PRAGMA table_info(equipos)")}
        if "fuerza_base" not in cols_e:
            conn.execute("ALTER TABLE equipos ADD COLUMN fuerza_base REAL NOT NULL DEFAULT 0.0")
        if "titulos" not in cols_e:
            conn.execute("ALTER TABLE equipos ADD COLUMN titulos INTEGER NOT NULL DEFAULT 0")
        if "lema" not in cols_e:
            conn.execute("ALTER TABLE equipos ADD COLUMN lema TEXT NOT NULL DEFAULT ''")

        cols_j = {r["name"] for r in conn.execute("PRAGMA table_info(jugadores)")}
        if "nivel_goleador" not in cols_j:
            conn.execute("ALTER TABLE jugadores ADD COLUMN nivel_goleador TEXT NOT NULL DEFAULT 'Normal'")
        valor_recien_creado = False
        if "valor_mercado" not in cols_j:
            conn.execute("ALTER TABLE jugadores ADD COLUMN valor_mercado REAL NOT NULL DEFAULT 50.0")
            valor_recien_creado = True
        if "clausula" not in cols_j:
            conn.execute("ALTER TABLE jugadores ADD COLUMN clausula REAL NOT NULL DEFAULT 0.0")
        if "bio" not in cols_j:
            conn.execute("ALTER TABLE jugadores ADD COLUMN bio TEXT NOT NULL DEFAULT ''")

        cols_o = {r["name"] for r in conn.execute("PRAGMA table_info(ofertas_fichaje)")}
        if "precio_ofertado" not in cols_o:
            conn.execute("ALTER TABLE ofertas_fichaje ADD COLUMN precio_ofertado REAL NOT NULL DEFAULT 0.0")
        if "clausula_propuesta" not in cols_o:
            conn.execute("ALTER TABLE ofertas_fichaje ADD COLUMN clausula_propuesta REAL NOT NULL DEFAULT 0.0")
        if "aprobacion_club" not in cols_o:
            conn.execute("ALTER TABLE ofertas_fichaje ADD COLUMN aprobacion_club TEXT NOT NULL DEFAULT 'no_requerida'")
        if "respondida_club_en" not in cols_o:
            conn.execute("ALTER TABLE ofertas_fichaje ADD COLUMN respondida_club_en TEXT")

        cols_m = {r["name"] for r in conn.execute("PRAGMA table_info(movimientos_fichaje)")}
        if "precio" not in cols_m:
            conn.execute("ALTER TABLE movimientos_fichaje ADD COLUMN precio REAL NOT NULL DEFAULT 0.0")

        cols_p = {r["name"] for r in conn.execute("PRAGMA table_info(partidos)")}
        if "torneo_id" not in cols_p:
            conn.execute("ALTER TABLE partidos ADD COLUMN torneo_id INTEGER NOT NULL DEFAULT 1")
        if "autogoles_local" not in cols_p:
            conn.execute("ALTER TABLE partidos ADD COLUMN autogoles_local INTEGER NOT NULL DEFAULT 0")
        if "autogoles_visitante" not in cols_p:
            conn.execute("ALTER TABLE partidos ADD COLUMN autogoles_visitante INTEGER NOT NULL DEFAULT 0")
        if "primer_gol" not in cols_p:
            conn.execute("ALTER TABLE partidos ADD COLUMN primer_gol TEXT")
        if "cuotas_manuales" not in cols_p:
            conn.execute("ALTER TABLE partidos ADD COLUMN cuotas_manuales INTEGER NOT NULL DEFAULT 0")
        if "plantilla_local_json" not in cols_p:
            conn.execute("ALTER TABLE partidos ADD COLUMN plantilla_local_json TEXT")
        if "plantilla_visitante_json" not in cols_p:
            conn.execute("ALTER TABLE partidos ADD COLUMN plantilla_visitante_json TEXT")
        if "mercados_suspendidos" not in cols_p:
            conn.execute("ALTER TABLE partidos ADD COLUMN mercados_suspendidos TEXT NOT NULL DEFAULT '[]'")
        if "llave_codigo" not in cols_p:
            conn.execute("ALTER TABLE partidos ADD COLUMN llave_codigo TEXT")
        if "ganador_penales_id" not in cols_p:
            conn.execute("ALTER TABLE partidos ADD COLUMN ganador_penales_id INTEGER REFERENCES equipos(id) ON DELETE SET NULL")
        if "un_tiempo" not in cols_p:
            conn.execute("ALTER TABLE partidos ADD COLUMN un_tiempo INTEGER NOT NULL DEFAULT 0")
        if "cierre_auto" not in cols_p:
            conn.execute("ALTER TABLE partidos ADD COLUMN cierre_auto INTEGER NOT NULL DEFAULT 0")
        if "goleadores_no_registrados" not in cols_p:
            conn.execute("ALTER TABLE partidos ADD COLUMN goleadores_no_registrados INTEGER NOT NULL DEFAULT 0")

        cols_t = {r["name"] for r in conn.execute("PRAGMA table_info(tickets)")}
        if "torneo_id" not in cols_t:
            conn.execute("ALTER TABLE tickets ADD COLUMN torneo_id INTEGER NOT NULL DEFAULT 1")

        conn.execute("CREATE INDEX IF NOT EXISTS ix_partidos_torneo ON partidos(torneo_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS ix_tickets_torneo ON tickets(torneo_id)")

        if not conn.execute("SELECT 1 FROM torneo_config WHERE id=1").fetchone():
            conn.execute(
                "INSERT INTO torneo_config (id, nombre, auth_secret) VALUES (1, 'Torneo FISI 2026', ?)",
                (secrets.token_urlsafe(48),),
            )
        else:
            # Migrar nombre por defecto antiguo a Torneo FISI 2026 sin tocar nombres personalizados
            conn.execute(
                "UPDATE torneo_config SET nombre='Torneo FISI 2026' WHERE id=1 AND nombre IN ('Liga CS UNMSM 2026', 'Torneo UNMSM 2026')"
            )

        if not conn.execute("SELECT 1 FROM mercado_config WHERE id=1").fetchone():
            conn.execute(
                "INSERT INTO mercado_config (id, abierto, plantilla_min, plantilla_max, expira_horas, enfriamiento_horas) VALUES (1, 0, 5, 12, 48, 24)"
            )

        if conn.execute("SELECT COUNT(*) FROM torneos").fetchone()[0] == 0:
            t_cfg = conn.execute("SELECT nombre, cupos_clasificacion FROM torneo_config WHERE id=1").fetchone()
            t_nom = t_cfg["nombre"] if t_cfg else "3ER TORNEO DE INTERSECCIONES B25 2026"
            t_cup = int(t_cfg["cupos_clasificacion"]) if t_cfg else 4
            conn.execute(
                "INSERT INTO torneos (id, nombre, temporada, estado, cupos_clasificacion, es_actual) VALUES (1, ?, '2026', 'Activo', ?, 1)",
                (t_nom, t_cup),
            )

        if conn.execute("SELECT COUNT(*) FROM usuarios").fetchone()[0] == 0:
            sembrar_demo(conn)

        if valor_recien_creado:
            base_val = {
                ("Muy goleador", "Delantero"): 120.0,
                ("Muy goleador", "Mediocampista"): 105.0,
                ("Muy goleador", "Defensa"): 90.0,
                ("Goleador", "Delantero"): 85.0,
                ("Goleador", "Mediocampista"): 75.0,
                ("Goleador", "Defensa"): 65.0,
                ("Normal", "Delantero"): 55.0,
                ("Normal", "Mediocampista"): 45.0,
                ("Normal", "Defensa"): 40.0,
                ("Normal", "Arquero"): 50.0,
            }
            goles_hist = {
                int(r["jugador_id"]): int(r["goles"] or 0)
                for r in conn.execute("SELECT jugador_id, SUM(cantidad) AS goles FROM goles_partido GROUP BY jugador_id")
            }
            for jr in conn.execute("SELECT id, posicion, nivel_goleador, es_capitan FROM jugadores").fetchall():
                v = base_val.get((jr["nivel_goleador"] or "Normal", jr["posicion"] or "Mediocampista"), 45.0)
                if jr["es_capitan"]:
                    v += 10.0
                v += goles_hist.get(int(jr["id"]), 0) * 10.0
                conn.execute("UPDATE jugadores SET valor_mercado=? WHERE id=?", (round(v, 1), jr["id"]))

        # Asegurar que todos los partidos existentes tengan todos los mercados nuevos en cuotas_json
        base_pareja = motor_cuotas.calcular_cuotas_desde_lambdas(1.35, 1.35, [], [])
        for p in conn.execute("SELECT id, cuotas_json FROM partidos").fetchall():
            try:
                c = json.loads(p["cuotas_json"] or "{}")
            except Exception:
                c = {}
            changed = False
            for mk, mval in base_pareja.items():
                if mk != "anotador" and mk not in c:
                    c[mk] = mval
                    changed = True
            if changed:
                conn.execute("UPDATE partidos SET cuotas_json=? WHERE id=?", (json.dumps(c), p["id"]))


def sembrar_demo(conn: sqlite3.Connection) -> None:
    """Siembra cuenta Admin desde variables de entorno + 6 equipos editables con jugadores, capitanes y agentes libres."""
    admin_email = os.environ.get("ADMIN_EMAIL", "admin@unmsm.edu.pe").strip().lower()
    admin_name = os.environ.get("ADMIN_NAME", "Administrador").strip() or "Administrador"
    admin_pass = os.environ.get("ADMIN_PASSWORD", "").strip()
    if not admin_pass:
        admin_pass = secrets.token_urlsafe(12)
        print(f"  [INIT] Admin creado: {admin_email} | Contraseña temporal generada: {admin_pass}")
        print("  [INIT] Define ADMIN_EMAIL y ADMIN_PASSWORD en tus variables de entorno para fijar el acceso.")

    salt = secrets.token_hex(16)
    conn.execute(
        "INSERT OR IGNORE INTO usuarios (correo, nombre, password_hash, salt, rol, verificado, saldo) VALUES (?,?,?,?, 'admin', 1, 100.0)",
        (admin_email, admin_name, hash_password(admin_pass, salt), salt),
    )

    demos = [
        ("mateo.quispe@unmsm.edu.pe", "Mateo Quispe", 148.50),
        ("valeria.rojas@unmsm.edu.pe", "Valeria Rojas", 124.20),
        ("diego.huaman@unmsm.edu.pe", "Diego Huamán", 112.00),
        ("sofia.paredes@unmsm.edu.pe", "Sofía Paredes", 84.50),
    ]
    demo_user_ids: list[int] = []
    for correo, nom, saldo in demos:
        s = secrets.token_hex(16)
        cur = conn.execute(
            "INSERT OR IGNORE INTO usuarios (correo, nombre, password_hash, salt, rol, verificado, saldo) VALUES (?,?,?,?, 'usuario', 1, ?)",
            (correo, nom, hash_password(secrets.token_urlsafe(12), s), s, saldo),
        )
        if cur.lastrowid:
            demo_user_ids.append(cur.lastrowid)

    if conn.execute("SELECT COUNT(*) FROM equipos").fetchone()[0] > 0:
        return

    equipos_demo = [
        ("Base 24 FC", "B24", "#ff5a00", [
            ("Sebastián Ruiz", "Delantero", 9), ("Aldair Mendoza", "Mediocampista", 10),
            ("Bruno Chávez", "Defensa", 4), ("Kevin Salazar", "Arquero", 1),
        ]),
        ("Algoritmos United", "ALG", "#2563eb", [
            ("Rodrigo Vera", "Delantero", 9), ("Nicolás Prado", "Mediocampista", 8),
            ("Matías León", "Defensa", 5), ("Fabián Soto", "Arquero", 1),
        ]),
        ("FISI Cyber FC", "CYB", "#10b981", [
            ("Ángel Flores", "Delantero", 11), ("Cristian Díaz", "Mediocampista", 10),
            ("Jair Paredes", "Defensa", 3), ("Óscar Cruz", "Arquero", 1),
        ]),
        ("Compiladores SC", "CMP", "#f59e0b", [
            ("Gael Castillo", "Delantero", 7), ("Piero Torres", "Mediocampista", 6),
            ("Renzo Silva", "Defensa", 2), ("Hugo Campos", "Arquero", 1),
        ]),
        ("Sistemas Athletic", "SIS", "#9333ea", [
            ("Enzo Vargas", "Delantero", 9), ("Joaquín Ramos", "Mediocampista", 10),
            ("César Ortiz", "Defensa", 4), ("Luis Peña", "Arquero", 1),
        ]),
        ("Binarios Club", "BIN", "#e11d48", [
            ("Iker Navarro", "Delantero", 9), ("Thiago Reyes", "Mediocampista", 8),
            ("Marco Aguilar", "Defensa", 5), ("Paolo Vega", "Arquero", 1),
        ]),
    ]

    eq_ids: list[int] = []
    jug_por_eq: dict[int, list[dict]] = {}
    for orden, (nom, abrev, color, jugs) in enumerate(equipos_demo, start=1):
        cur = conn.execute(
            "INSERT INTO equipos (nombre, abreviatura, color, orden) VALUES (?,?,?,?)",
            (nom, abrev, color, orden),
        )
        eid = cur.lastrowid
        eq_ids.append(eid)
        jug_por_eq[eid] = []
        for idx_j, (jnom, jpos, dorsal) in enumerate(jugs):
            cbase = motor_cuotas.CUOTA_BASE_POSICION.get(jpos, 3.0)
            es_cap = 1 if idx_j == 0 else 0
            uid_vinc = demo_user_ids[orden - 1] if (idx_j == 1 and orden - 1 < len(demo_user_ids)) else None
            jc = conn.execute(
                "INSERT INTO jugadores (equipo_id, nombre, posicion, dorsal, cuota_base, es_capitan, usuario_id) VALUES (?,?,?,?,?,?,?)",
                (eid, jnom, jpos, dorsal, cbase, es_cap, uid_vinc),
            )
            jug_por_eq[eid].append({
                "id": jc.lastrowid, "equipo_id": eid, "nombre": jnom,
                "posicion": jpos, "dorsal": dorsal, "cuota_base": cbase, "es_capitan": es_cap,
            })

    # Sembrar 2 agentes libres de muestra
    for lnom, lpos, ldorsal in [("Gabriel Lozano", "Delantero", 19), ("Adrián Morales", "Mediocampista", 14)]:
        cbase = motor_cuotas.CUOTA_BASE_POSICION.get(lpos, 3.0)
        conn.execute(
            "INSERT INTO jugadores (equipo_id, nombre, posicion, dorsal, cuota_base, es_capitan, usuario_id) VALUES (NULL,?,?,?,?,0,NULL)",
            (lnom, lpos, ldorsal, cbase),
        )

    hoy = dt.date.today()
    ayer = (hoy - dt.timedelta(days=2)).isoformat()
    manana = (hoy + dt.timedelta(days=1)).isoformat()
    prox = (hoy + dt.timedelta(days=4)).isoformat()

    f1 = [
        (eq_ids[0], eq_ids[1], f"{ayer}T15:00", "Cancha Principal FISI", 1, 0, 2, 1, [(0, 0, 2), (1, 0, 1)]),
        (eq_ids[2], eq_ids[3], f"{ayer}T16:15", "Cancha Principal FISI", 1, 1, 1, 1, [(2, 0, 1), (3, 1, 1)]),
        (eq_ids[4], eq_ids[5], f"{ayer}T17:30", "Cancha Principal FISI", 0, 1, 0, 2, [(5, 0, 1), (5, 1, 1)]),
    ]
    for h_id, a_id, fh, cancha, g1h, g1a, gfh, gfa, goles in f1:
        cuotas = motor_cuotas.calcular_cuotas_desde_lambdas(1.35, 1.35, jug_por_eq[h_id], jug_por_eq[a_id])
        pc = conn.execute(
            """INSERT INTO partidos
               (fase, jornada, local_id, visitante_id, fecha_hora, cancha, estado,
                goles_1t_local, goles_1t_visitante, goles_local, goles_visitante, cuotas_json,
                plantilla_local_json, plantilla_visitante_json, liquidado)
               VALUES ('Fecha 1', 1, ?, ?, ?, ?, 'Finalizado', ?, ?, ?, ?, ?, ?, ?, 1)""",
            (h_id, a_id, fh, cancha, g1h, g1a, gfh, gfa, json.dumps(cuotas),
             json.dumps(jug_por_eq[h_id]), json.dumps(jug_por_eq[a_id])),
        )
        pid = pc.lastrowid
        for eq_idx, jug_idx, cant in goles:
            jid = jug_por_eq[eq_ids[eq_idx]][jug_idx]["id"]
            conn.execute("INSERT INTO goles_partido (partido_id, jugador_id, cantidad) VALUES (?,?,?)", (pid, jid, cant))

    f2_abiertos = [
        (eq_ids[0], eq_ids[2], f"{hoy.isoformat()}T16:00", "Cancha Principal FISI", "Abierto", "", 1.45, 1.25),
        (eq_ids[1], eq_ids[4], f"{manana}T15:00", "Cancha Principal FISI", "Abierto", "", 1.35, 1.30),
        (eq_ids[3], eq_ids[5], f"{manana}T16:30", "Cancha Principal FISI", "Abierto", "", 1.20, 1.50),
    ]
    for h_id, a_id, fh, cancha, est, minu, lh, la in f2_abiertos:
        cuotas = motor_cuotas.calcular_cuotas_desde_lambdas(lh, la, jug_por_eq[h_id], jug_por_eq[a_id])
        conn.execute(
            """INSERT INTO partidos
               (fase, jornada, local_id, visitante_id, fecha_hora, cancha, estado, minuto, cuotas_json)
               VALUES ('Fecha 2', 2, ?, ?, ?, ?, ?, ?, ?)""",
            (h_id, a_id, fh, cancha, est, minu, json.dumps(cuotas)),
        )

    f3 = [
        (eq_ids[0], eq_ids[3], f"{prox}T15:00"),
        (eq_ids[2], eq_ids[4], f"{prox}T16:15"),
        (eq_ids[1], eq_ids[5], f"{prox}T17:30"),
    ]
    for h_id, a_id, fh in f3:
        cuotas = motor_cuotas.calcular_cuotas_desde_lambdas(1.35, 1.35, jug_por_eq[h_id], jug_por_eq[a_id])
        conn.execute(
            """INSERT INTO partidos
               (fase, jornada, local_id, visitante_id, fecha_hora, cancha, estado, cuotas_json)
               VALUES ('Fecha 3', 3, ?, ?, ?, 'Cancha Principal FISI', 'Abierto', ?)""",
            (h_id, a_id, fh, json.dumps(cuotas)),
        )