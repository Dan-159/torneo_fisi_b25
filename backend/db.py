"""Base de datos SQLite (WAL) y sembrado demo editable para TorneoUNMSM."""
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
CREATE TABLE IF NOT EXISTS torneo_config (
    id                  INTEGER PRIMARY KEY CHECK (id = 1),
    nombre              TEXT NOT NULL DEFAULT 'Liga CS UNMSM 2026',
    subtitulo           TEXT NOT NULL DEFAULT 'Torneo de Facultad · Predicciones con saldo virtual',
    saldo_inicial       REAL NOT NULL DEFAULT 100.0,
    dominio_permitido   TEXT NOT NULL DEFAULT '@unmsm.edu.pe',
    solo_dominio        INTEGER NOT NULL DEFAULT 1,
    registros_abiertos  INTEGER NOT NULL DEFAULT 1,
    cupos_clasificacion INTEGER NOT NULL DEFAULT 4,
    margen_casa         REAL NOT NULL DEFAULT 0.06,
    auth_secret         TEXT NOT NULL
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
    equipo_id   INTEGER NOT NULL REFERENCES equipos(id) ON DELETE CASCADE,
    nombre      TEXT NOT NULL,
    posicion    TEXT NOT NULL DEFAULT 'Mediocampista', -- Delantero | Mediocampista | Defensa | Arquero
    cuota_base  REAL NOT NULL DEFAULT 3.0
);

CREATE TABLE IF NOT EXISTS partidos (
    id                  INTEGER PRIMARY KEY,
    fase                TEXT NOT NULL DEFAULT 'Fecha 1',
    jornada             INTEGER NOT NULL DEFAULT 1,
    local_id            INTEGER NOT NULL REFERENCES equipos(id) ON DELETE CASCADE,
    visitante_id        INTEGER NOT NULL REFERENCES equipos(id) ON DELETE CASCADE,
    fecha_hora          TEXT NOT NULL,
    cancha              TEXT NOT NULL DEFAULT 'Cancha FISI UNMSM',
    estado              TEXT NOT NULL DEFAULT 'Abierto', -- Abierto | En vivo | Finalizado | Anulado
    minuto              TEXT DEFAULT '',
    goles_1t_local      INTEGER,
    goles_1t_visitante  INTEGER,
    goles_local         INTEGER,
    goles_visitante     INTEGER,
    autogoles_local     INTEGER NOT NULL DEFAULT 0,
    autogoles_visitante INTEGER NOT NULL DEFAULT 0,
    primer_gol          TEXT,
    cuotas_json         TEXT NOT NULL DEFAULT '{}',
    cuotas_manuales     INTEGER NOT NULL DEFAULT 0,
    liquidado           INTEGER NOT NULL DEFAULT 0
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

CREATE INDEX IF NOT EXISTS ix_tickets_user ON tickets(user_id);
CREATE INDEX IF NOT EXISTS ix_piernas_partido ON ticket_piernas(partido_id);
CREATE INDEX IF NOT EXISTS ix_piernas_ticket ON ticket_piernas(ticket_id);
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


def init_db() -> None:
    conn0 = connect()
    try:
        conn0.executescript(SCHEMA)
    finally:
        conn0.close()
    with get_conn(immediate=True) as conn:
        cols_p = {r["name"] for r in conn.execute("PRAGMA table_info(partidos)")}
        if "autogoles_local" not in cols_p:
            conn.execute("ALTER TABLE partidos ADD COLUMN autogoles_local INTEGER NOT NULL DEFAULT 0")
        if "autogoles_visitante" not in cols_p:
            conn.execute("ALTER TABLE partidos ADD COLUMN autogoles_visitante INTEGER NOT NULL DEFAULT 0")
        if "primer_gol" not in cols_p:
            conn.execute("ALTER TABLE partidos ADD COLUMN primer_gol TEXT")
        if "cuotas_manuales" not in cols_p:
            conn.execute("ALTER TABLE partidos ADD COLUMN cuotas_manuales INTEGER NOT NULL DEFAULT 0")
        if not conn.execute("SELECT 1 FROM torneo_config WHERE id=1").fetchone():
            conn.execute(
                "INSERT INTO torneo_config (id, auth_secret) VALUES (1, ?)",
                (secrets.token_urlsafe(48),),
            )
        if conn.execute("SELECT COUNT(*) FROM usuarios").fetchone()[0] == 0:
            sembrar_demo(conn)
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
    """Siembra cuenta Admin desde variables de entorno + 6 equipos editables con jugadores y fechas de muestra."""
    # Admin principal (leído desde variables de entorno; nunca hardcodeado en el repositorio)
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
    # 4 usuarios demo para visualizar podio y ranking desde el inicio
    demos = [
        ("mateo.quispe@unmsm.edu.pe", "Mateo Quispe", 148.50),
        ("valeria.rojas@unmsm.edu.pe", "Valeria Rojas", 124.20),
        ("diego.huaman@unmsm.edu.pe", "Diego Huamán", 112.00),
        ("sofia.paredes@unmsm.edu.pe", "Sofía Paredes", 84.50),
    ]
    for correo, nom, saldo in demos:
        s = secrets.token_hex(16)
        conn.execute(
            "INSERT OR IGNORE INTO usuarios (correo, nombre, password_hash, salt, rol, verificado, saldo) VALUES (?,?,?,?, 'usuario', 1, ?)",
            (correo, nom, hash_password(secrets.token_urlsafe(12), s), s, saldo),
        )

    if conn.execute("SELECT COUNT(*) FROM equipos").fetchone()[0] > 0:
        return

    equipos_demo = [
        ("Base 24 FC", "B24", "#ff5a00", [
            ("Sebastián Ruiz", "Delantero"), ("Aldair Mendoza", "Mediocampista"),
            ("Bruno Chávez", "Defensa"), ("Kevin Salazar", "Arquero"),
        ]),
        ("Algoritmos United", "ALG", "#2563eb", [
            ("Rodrigo Vera", "Delantero"), ("Nicolás Prado", "Mediocampista"),
            ("Matías León", "Defensa"), ("Fabián Soto", "Arquero"),
        ]),
        ("San Marcos Cyber", "CYB", "#10b981", [
            ("Ángel Flores", "Delantero"), ("Cristian Díaz", "Mediocampista"),
            ("Jair Paredes", "Defensa"), ("Óscar Cruz", "Arquero"),
        ]),
        ("Compiladores SC", "CMP", "#f59e0b", [
            ("Gael Castillo", "Delantero"), ("Piero Torres", "Mediocampista"),
            ("Renzo Silva", "Defensa"), ("Hugo Campos", "Arquero"),
        ]),
        ("Sistemas Athletic", "SIS", "#9333ea", [
            ("Enzo Vargas", "Delantero"), ("Joaquín Ramos", "Mediocampista"),
            ("César Ortiz", "Defensa"), ("Luis Peña", "Arquero"),
        ]),
        ("Binarios Club", "BIN", "#e11d48", [
            ("Iker Navarro", "Delantero"), ("Thiago Reyes", "Mediocampista"),
            ("Marco Aguilar", "Defensa"), ("Paolo Vega", "Arquero"),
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
        for jnom, jpos in jugs:
            cbase = motor_cuotas.CUOTA_BASE_POSICION.get(jpos, 3.0)
            jc = conn.execute(
                "INSERT INTO jugadores (equipo_id, nombre, posicion, cuota_base) VALUES (?,?,?,?)",
                (eid, jnom, jpos, cbase),
            )
            jug_por_eq[eid].append({"id": jc.lastrowid, "nombre": jnom, "posicion": jpos, "cuota_base": cbase})

    hoy = dt.date.today()
    ayer = (hoy - dt.timedelta(days=2)).isoformat()
    manana = (hoy + dt.timedelta(days=1)).isoformat()
    prox = (hoy + dt.timedelta(days=4)).isoformat()

    # Fecha 1 (Finalizada para poblar Tabla, Goleadores y Fixture)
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
                goles_1t_local, goles_1t_visitante, goles_local, goles_visitante, cuotas_json, liquidado)
               VALUES ('Fecha 1', 1, ?, ?, ?, ?, 'Finalizado', ?, ?, ?, ?, ?, 1)""",
            (h_id, a_id, fh, cancha, g1h, g1a, gfh, gfa, json.dumps(cuotas)),
        )
        pid = pc.lastrowid
        for eq_idx, jug_idx, cant in goles:
            jid = jug_por_eq[eq_ids[eq_idx]][jug_idx]["id"]
            conn.execute("INSERT INTO goles_partido (partido_id, jugador_id, cantidad) VALUES (?,?,?)", (pid, jid, cant))

    # Fecha 2 (1 partido En vivo hoy + 2 Abiertos listos para probar simples y combinadas!)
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

    # Fecha 3 (Próxima jornada abierta)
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
