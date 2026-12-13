"""Autenticación con verificación OTP por correo (@unmsm.edu.pe configurable), PBKDF2 y rate limiting."""
from __future__ import annotations

import base64
import hashlib
import hmac
import os
import secrets
import smtplib
import time
from collections import defaultdict
from email.message import EmailMessage

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from .db import get_conn, hash_password

COOKIE_NAME = "torneo_auth_session"
APP_REALM = "torneo-unmsm"
OTP_TTL_SEG = 15 * 60
MAX_INTENTOS_LOGIN = 8
MAX_INTENTOS_OTP = 5
VENTANA_SEG = 60

_login_hits: dict[str, list[float]] = defaultdict(list)
_otp_hits: dict[str, list[float]] = defaultdict(list)

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for")
    return xff.split(",")[0].strip() if xff else ((request.client.host if request.client else None) or "127.0.0.1")


def _rate_check(bucket: dict[str, list[float]], key: str, max_n: int) -> None:
    ahora = time.time()
    bucket[key] = [t for t in bucket[key] if ahora - t < VENTANA_SEG]
    if len(bucket[key]) >= max_n:
        raise HTTPException(429, "Demasiados intentos. Espera 1 minuto e intenta de nuevo.")
    bucket[key].append(ahora)


def _get_secret(conn) -> str:
    row = conn.execute("SELECT auth_secret FROM torneo_config WHERE id=1").fetchone()
    return row["auth_secret"]


def crear_token(user_id: int, secret: str, duracion: int = 14 * 86400) -> str:
    exp = int(time.time()) + duracion
    payload = f"{APP_REALM}|{user_id}|{exp}"
    sig = hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    return base64.urlsafe_b64encode(f"{payload}|{sig}".encode("utf-8")).decode("ascii")


def _set_cookie(resp: JSONResponse, token: str, request: Request) -> None:
    es_https = request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
    resp.set_cookie(
        COOKIE_NAME, token, max_age=14 * 86400,
        httponly=True, samesite="lax", secure=es_https, path="/",
    )


def usuario_opcional(request: Request) -> dict | None:
    tok = request.cookies.get(COOKIE_NAME)
    if not tok:
        return None
    try:
        raw = base64.urlsafe_b64decode(tok.encode("ascii")).decode("utf-8")
        realm, uid_s, exp_s, sig = raw.split("|")
        if realm != APP_REALM or int(exp_s) < int(time.time()):
            return None
        with get_conn() as conn:
            secret = _get_secret(conn)
            esp = hmac.new(secret.encode("utf-8"), f"{realm}|{uid_s}|{exp_s}".encode("utf-8"), hashlib.sha256).hexdigest()
            if not hmac.compare_digest(sig, esp):
                return None
            u = conn.execute(
                "SELECT id, correo, nombre, rol, saldo, bonos_recibidos, creado FROM usuarios WHERE id=? AND verificado=1",
                (int(uid_s),),
            ).fetchone()
            return dict(u) if u else None
    except Exception:
        return None


def require_user(request: Request) -> dict:
    u = usuario_opcional(request)
    if not u:
        raise HTTPException(401, "Debes iniciar sesión para continuar.")
    return u


def require_admin(user: dict = Depends(require_user)) -> dict:
    if user.get("rol") != "admin":
        raise HTTPException(403, "Solo administradores pueden realizar esta acción.")
    return user


def enviar_correo_otp(correo: str, codigo: str, nombre_torneo: str) -> bool:
    """Envía el código OTP vía SMTP (STARTTLS 587 o SSL 465) si está configurado.

    En modo local (ALLOW_DEV_OTP=1 o sin TORNEO_ENV=prod) devuelve False para mostrarlo en dev.
    En producción (TORNEO_ENV=prod) exige SMTP configurado y devuelve error claro si falla el envío.
    """
    host = os.environ.get("SMTP_HOST", "").strip()
    user = os.environ.get("SMTP_USER", "").strip()
    pwd = os.environ.get("SMTP_PASS", "").strip()
    port = int(os.environ.get("SMTP_PORT", "587"))
    es_prod = os.environ.get("TORNEO_ENV", "").strip().lower() == "prod"

    if not (host and user and pwd):
        if es_prod:
            raise HTTPException(
                503,
                "El servicio de envío de correos aún no está configurado en el servidor. Avisa al administrador.",
            )
        print(f"  [OTP LOCAL DEV] Para: {correo} | Código de verificación: {codigo}")
        return False

    msg = EmailMessage()
    msg["Subject"] = f"Código de verificación ({codigo}) · {nombre_torneo}"
    msg["From"] = os.environ.get("SMTP_FROM", user)
    msg["To"] = correo
    msg.set_content(
        f"Hola,\n\nTu código de verificación para {nombre_torneo} es: {codigo}\n\n"
        f"Expira en 15 minutos. Si no solicitaste este registro, ignora este correo."
    )
    try:
        if port == 465:
            with smtplib.SMTP_SSL(host, port, timeout=15) as srv:
                srv.login(user, pwd)
                srv.send_message(msg)
        else:
            with smtplib.SMTP(host, port, timeout=15) as srv:
                srv.ehlo()
                srv.starttls()
                srv.ehlo()
                srv.login(user, pwd)
                srv.send_message(msg)
    except smtplib.SMTPAuthenticationError as exc:
        print(f"  [SMTP AUTH ERROR] {exc}")
        raise HTTPException(502, "No se pudo autenticar el servidor de correo (revisa SMTP_USER/SMTP_PASS).")
    except Exception as exc:
        print(f"  [SMTP ERROR] {exc}")
        raise HTTPException(502, f"No se pudo enviar el correo de verificación en este momento ({exc.__class__.__name__}).")
    return True


class LoginIn(BaseModel):
    correo: str = Field(min_length=4, max_length=120)
    clave: str = Field(min_length=4, max_length=128)


class SolicitarOtpIn(BaseModel):
    correo: str = Field(min_length=4, max_length=120)
    nombre: str = Field(min_length=2, max_length=80)
    clave: str = Field(min_length=6, max_length=128)


class VerificarOtpIn(BaseModel):
    correo: str = Field(min_length=4, max_length=120)
    codigo: str = Field(min_length=6, max_length=6)


@router.get("/me")
def me(request: Request):
    u = usuario_opcional(request)
    with get_conn() as conn:
        cfg = dict(conn.execute(
            "SELECT nombre, subtitulo, saldo_inicial, dominio_permitido, solo_dominio, registros_abiertos, cupos_clasificacion, margen_casa FROM torneo_config WHERE id=1"
        ).fetchone())
    return {"autenticado": bool(u), "usuario": u, "torneo": cfg}


@router.post("/login")
def login(data: LoginIn, request: Request):
    _rate_check(_login_hits, _ip(request), MAX_INTENTOS_LOGIN)
    correo = data.correo.strip().lower()
    with get_conn() as conn:
        u = conn.execute("SELECT * FROM usuarios WHERE lower(correo)=?", (correo,)).fetchone()
        if not u or not hmac.compare_digest(hash_password(data.clave, u["salt"]), u["password_hash"]):
            raise HTTPException(401, "Correo o contraseña incorrectos.")
        tok = crear_token(u["id"], _get_secret(conn))
        user_out = {
            "id": u["id"], "correo": u["correo"], "nombre": u["nombre"],
            "rol": u["rol"], "saldo": round(float(u["saldo"]), 2),
        }
    resp = JSONResponse({"ok": True, "usuario": user_out})
    _set_cookie(resp, tok, request)
    return resp


@router.post("/solicitar-codigo")
def solicitar_codigo(data: SolicitarOtpIn, request: Request):
    _rate_check(_otp_hits, _ip(request), MAX_INTENTOS_OTP)
    correo = data.correo.strip().lower()
    nombre = data.nombre.strip()
    if "@" not in correo or "." not in correo.split("@")[-1]:
        raise HTTPException(422, "Ingresa un correo electrónico válido.")

    with get_conn(immediate=True) as conn:
        cfg = conn.execute("SELECT * FROM torneo_config WHERE id=1").fetchone()
        if not cfg["registros_abiertos"]:
            raise HTTPException(403, "El registro de nuevos participantes está pausado por el administrador.")
        dom = (cfg["dominio_permitido"] or "").strip().lower()
        if cfg["solo_dominio"] and dom:
            if not dom.startswith("@"):
                dom = "@" + dom
            if not correo.endswith(dom):
                raise HTTPException(422, f"Solo se permiten correos institucionales {dom}.")
        if conn.execute("SELECT 1 FROM usuarios WHERE lower(correo)=?", (correo,)).fetchone():
            raise HTTPException(409, "Ese correo ya está registrado. Inicia sesión.")

        codigo = f"{secrets.randbelow(900000) + 100000:06d}"
        salt = secrets.token_hex(16)
        phash = hash_password(data.clave, salt)
        exp = int(time.time()) + OTP_TTL_SEG
        conn.execute("DELETE FROM codigos_otp WHERE lower(correo)=?", (correo,))
        conn.execute(
            "INSERT INTO codigos_otp (correo, nombre, password_hash, salt, codigo, expira_en) VALUES (?,?,?,?,?,?)",
            (correo, nombre, phash, salt, codigo, exp),
        )
        torneo_nom = cfg["nombre"]

    enviado = enviar_correo_otp(correo, codigo, torneo_nom)
    out = {
        "ok": True,
        "enviado_por_correo": enviado,
        "mensaje": f"Código de 6 dígitos enviado a {correo}." if enviado else "Modo local (sin SMTP): usa el código de verificación mostrado abajo.",
    }
    if not enviado:
        out["dev_codigo"] = codigo
    return out


@router.post("/verificar-registro", status_code=201)
def verificar_registro(data: VerificarOtpIn, request: Request):
    _rate_check(_login_hits, _ip(request), MAX_INTENTOS_LOGIN)
    correo = data.correo.strip().lower()
    codigo = data.codigo.strip()
    ahora = int(time.time())

    with get_conn(immediate=True) as conn:
        otp = conn.execute(
            "SELECT * FROM codigos_otp WHERE lower(correo)=? AND usado=0 ORDER BY id DESC LIMIT 1",
            (correo,),
        ).fetchone()
        if not otp or otp["expira_en"] < ahora:
            raise HTTPException(400, "El código expiró o no existe. Solicita uno nuevo.")
        if not hmac.compare_digest(otp["codigo"], codigo):
            raise HTTPException(400, "Código de verificación incorrecto.")
        if conn.execute("SELECT 1 FROM usuarios WHERE lower(correo)=?", (correo,)).fetchone():
            raise HTTPException(409, "Ese correo ya está registrado.")

        cfg = conn.execute("SELECT saldo_inicial, auth_secret FROM torneo_config WHERE id=1").fetchone()
        cur = conn.execute(
            "INSERT INTO usuarios (correo, nombre, password_hash, salt, rol, verificado, saldo) VALUES (?,?,?,?, 'usuario', 1, ?)",
            (correo, otp["nombre"], otp["password_hash"], otp["salt"], float(cfg["saldo_inicial"])),
        )
        uid = cur.lastrowid
        conn.execute("UPDATE codigos_otp SET usado=1 WHERE id=?", (otp["id"],))
        tok = crear_token(uid, cfg["auth_secret"])
        user_out = {
            "id": uid, "correo": correo, "nombre": otp["nombre"],
            "rol": "usuario", "saldo": round(float(cfg["saldo_inicial"]), 2),
        }

    resp = JSONResponse({"ok": True, "usuario": user_out}, status_code=201)
    _set_cookie(resp, tok, request)
    return resp


@router.post("/logout")
def logout():
    resp = JSONResponse({"ok": True})
    resp.delete_cookie(COOKIE_NAME, path="/")
    return resp
