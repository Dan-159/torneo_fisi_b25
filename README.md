# Torneo UNMSM — Liga Deportiva + Predicciones con Saldo Virtual

Aplicación web deportiva recreativa (sin dinero real) y 100 % offline en el frontend (sin CDNs externos, fuente Inter local e íconos/escudos SVG inline), diseñada con interfaz estilo sportsbook web y móvil.

## Arranque rápido en local

1. Crea un entorno virtual e instala dependencias:
   ```bash
   python -m venv venv
   pip install -r requirements.txt
   ```
2. Configura las variables de entorno usando `.env.example` como referencia (`ADMIN_EMAIL`, `ADMIN_NAME` y `ADMIN_PASSWORD`). Si no defines `ADMIN_PASSWORD` al crear la base inicial, se generará una contraseña temporal aleatoria y se imprimirá una vez en consola.
3. Inicia el servidor:
   ```bash
   uvicorn backend.main:app --host 127.0.0.1 --port 8030 --reload
   ```
4. Abre `http://localhost:8030`.

## Verificación por correo (`@unmsm.edu.pe`)

- En local (sin variables SMTP y sin `TORNEO_ENV=prod`): el código OTP de 6 dígitos se muestra en consola y en pantalla para pruebas rápidas.
- En producción (`TORNEO_ENV=prod`): define `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` y `SMTP_FROM` en tu archivo de entorno privado para enviar correos reales de verificación.

## Funcionalidades principales

- Interfaz sportsbook de 3 columnas con Bet Builder (combinadas del mismo partido) y Solver 6D de factibilidad e irredundancia estricta.
- 13 mercados completos: 1X2, Doble Oportunidad, Primero en Marcar, Total de Goles, Goles por Equipo, Ambos Anotan, Par/Impar, Autogol, 1er Tiempo, 2do Tiempo, Marcador Exacto (17 opciones) y Anotador en cualquier momento.
- Motor Poisson + overround con recálculo automático dinámico por tabla de posiciones, goles y goleadores al liquidar cada partido.
- Panel Admin completo para gestionar torneo, bonos, equipos, jugadores, fixture, cuotas y liquidación atómica.
