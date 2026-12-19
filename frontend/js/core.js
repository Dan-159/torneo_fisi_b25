/* Torneo FISI — Núcleo: SVG inline, Escudos con contraste WCAG, compatibilidad Combinada, API y Auth OTP */
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtMoney = (v) => `$ ${Number(v || 0).toFixed(2)}`;
const fmtOdd = (v) => Number(v || 0).toFixed(2);
const fmtFechaHora = (iso) => {
  if (!iso) return 'Por definir';
  const [f, h] = iso.split('T');
  const d = new Date(f + 'T00:00:00');
  const dia = d.toLocaleDateString('es-PE', { weekday: 'short', day: '2-digit', month: 'short' }).replace('.', '');
  return h ? `${dia} · ${h.slice(0, 5)}` : dia;
};

const SVG_PATHS = {
  ball: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5 15.5 10l-1.3 4h-4.4L8.5 10 12 7.5z"/><path d="M12 3v4.5M20.5 9l-5 1M17.5 19l-3.3-5M6.5 19l3.3-5M3.5 9l5 1"/>',
  trophy: '<path d="M6 9H4a2 2 0 0 1-2-2V5h4M18 9h2a2 2 0 0 0 2-2V5h-4"/><path d="M6 4h12v6a6 6 0 0 1-12 0V4z"/><path d="M12 16v4M8 20h8"/>',
  crown: '<path d="M3 18h18l-2-10-4.5 4L12 6l-2.5 6L5 8l-2 10z"/>',
  ticket: '<path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4V7z"/><path d="M12 5v14" stroke-dasharray="2 3"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  bolt: '<path d="M13 2 3 14h8l-1 8 10-12h-8l1-8z"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronUp: '<path d="m18 15-6-6-6 6"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  stats: '<path d="M18 20V10M12 20V4M6 20v-6"/>',
  live: '<circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M7.5 7.5a6.5 6.5 0 0 0 0 9M16.5 7.5a6.5 6.5 0 0 1 0 9"/>',
  builder: '<circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  swap: '<path d="M16 3l4 4-4 4"/><path d="M20 7H4"/><path d="M8 21l-4-4 4-4"/><path d="M4 17h16"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
};

function svgIcon(name, cls = 'ic') {
  return `<svg viewBox="0 0 24 24" class="${cls}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG_PATHS[name] || ''}</svg>`;
}

/** Contraste automático WCAG para la inicial dentro del escudo */
function textoSobreColor(hex) {
  const h = (hex || '#ff5a00').replace('#', '');
  const r = parseInt(h.slice(0, 2) || 'ff', 16) / 255;
  const g = parseInt(h.slice(2, 4) || '5a', 16) / 255;
  const b = parseInt(h.slice(4, 6) || '00', 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.52 ? '#0b111c' : '#ffffff';
}

/** Escudo SVG inline (24x26 en listas, 40x44 en tarjetas grandes) */
function escudoSVG(equipo, grande = false) {
  const w = grande ? 40 : 24;
  const h = grande ? 44 : 26;
  const col = esc(equipo?.color || '#ff5a00');
  const txtCol = textoSobreColor(equipo?.color);
  const ini = esc((equipo?.abreviatura || equipo?.nombre || 'EQ').slice(0, grande ? 3 : 2).toUpperCase());
  const fs = grande ? 12 : 9;
  return `<svg width="${w}" height="${h}" viewBox="0 0 40 44" style="flex-shrink:0" aria-hidden="true">
    <path d="M7 2h26a5 5 0 0 1 5 5v16c0 9.5-7 15.5-18 19C9 38.5 2 32.5 2 23V7a5 5 0 0 1 5-5z" fill="${col}" stroke="rgba(255,255,255,.18)" stroke-width="1.5"/>
    <text x="20" y="25" text-anchor="middle" fill="${txtCol}" font-family="Inter,system-ui,sans-serif" font-weight="800" font-size="${fs}">${ini}</text>
  </svg>`;
}

const state = {
  route: 'login',
  guestMode: (() => { try { return sessionStorage.getItem('kfc_guest') === '1'; } catch { return false; } })(),
  transferDrawerOpen: false,
  inboxFilter: 'Todas',
  inboxQuery: '',
  inboxSelectedKey: null,
  torneoId: null,
  transferData: null,
  clubFilter: null,
  jugQuery: '',
  jugPosFilter: 'Todas',
  jugClubFilter: '',
  activePlayerId: null,
  data: null,
  tickets: [],
  adminData: null,
  matchFilter: 'Todos',
  tablaSub: 'Tabla',
  ticketFilter: 'Pendientes',
  adminSub: 'Torneo',
  transferAdminSub: 'Fichajes',
  adminMatchId: null,
  expanded: new Set(),
  // Plantillas, Mercado de Fichajes y Ofertas
  plantillasData: null,
  plantillasOpen: new Set(),
  mercadoData: null,
  mercadoTab: 'Buscar', // 'Buscar' | 'Enviadas' | 'Historial'
  mercadoFilter: 'Todos', // 'Todos' | 'Libres' | 'Otros'
  mercadoQuery: '',
  ofertasData: null,
  adminFichajesData: null,
  // Vista estilo Betano Web (3 columnas)
  activeMatchId: null, // null = Inicio / Súmate a la Acción | number = Detalle de partido Betano
  marketTab: 'Populares', // 'Populares' | 'Goles' | 'Jugadores' | 'Mitades' | 'Marcador' | 'Todos'
  couponMarket: '1x2',
  phaseFilter: 'Todas',
  teamFilter: null, // equipo_id o null
  rightBetsTab: 'Abiertas', // 'Abiertas' | 'Resueltas'
  statsTab: 'Resumen', // 'Resumen' | 'H2H' | 'Clasificacion'
  collapsedMarkets: new Set(),
  // Cupón deslizable Betano
  slipMode: 'Combinada', // 'Simple' | 'Combinada'
  slip: [], // [{ key, partido_id, partido_txt, mercado, eleccion, etiqueta, cuota, monto }]
  slipStake: '5',
  slipMinimized: false,
  sheetOpen: false,
};

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) throw new Error((data && data.detail) ? (typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail)) : `Error ${res.status}`);
  return data;
}

function toast(msg, tipo = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${tipo}`;
  el.textContent = msg;
  $('#toast-root').appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

/* ================================================================ Modo oscuro */
function aplicarTema(t) {
  document.documentElement.setAttribute('data-theme', t);
  try { localStorage.setItem('torneo_theme', t); } catch (e) {}
  const b = $('#btn-theme');
  if (b) {
    b.innerHTML = svgIcon(t === 'dark' ? 'sun' : 'moon', 'ic-sm');
    b.title = t === 'dark' ? 'Modo claro' : 'Modo oscuro';
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = t === 'dark' ? '#171d26' : '#F04E00';
}

function initTema() {
  aplicarTema(document.documentElement.getAttribute('data-theme') || 'light');
  const b = $('#btn-theme');
  if (b) {
    b.onclick = () => aplicarTema(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  }
}

function openModal({ title, body, footer = '' }) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-overlay';
  wrap.innerHTML = `
    <div class="modal-box" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h2>${title}</h2>
        <button type="button" class="btn btn-sm btn-card" data-close aria-label="Cerrar">${svgIcon('x', 'ic-sm')}</button>
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>`;
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onEsc); };
  const onEsc = (e) => { if (e.key === 'Escape') close(); };
  wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
  $$('[data-close]', wrap).forEach((b) => b.addEventListener('click', close));
  document.addEventListener('keydown', onEsc);
  $('#modal-root').appendChild(wrap);
  return { el: wrap, close };
}

/* ================================================================ Compatibilidad e Irredundancia Combinada N-piernas (Solver 6D) */
function _rangoGoles(el) {
  const map = {
    mas_0_5: [1, 99], menos_0_5: [0, 0],
    mas_1_5: [2, 99], menos_1_5: [0, 1],
    mas_2_5: [3, 99], menos_2_5: [0, 2],
    mas_3_5: [4, 99], menos_3_5: [0, 3],
  };
  return map[el] || [0, 99];
}

const MERCADOS_UNICOS = new Set(['1x2', 'doble_oportunidad', 'primer_gol', 'ambos_anotan', 'par_impar', 'autogol', 'marcador_exacto']);
const MERCADOS_RANGO = new Set(['total_goles', 'goles_1t', 'goles_2t', 'goles_local', 'goles_visitante']);

/** Precalcula el universo de desenlaces 6D [gh, ga, g1, g2, gt, f, ag] */
const UNIVERSO_6D = (() => {
  const u = [];
  for (let g1h = 0; g1h <= 5; g1h++) {
    for (let g2h = 0; g2h <= 5; g2h++) {
      const gh = g1h + g2h;
      for (let g1a = 0; g1a <= 5; g1a++) {
        for (let g2a = 0; g2a <= 5; g2a++) {
          const ga = g1a + g2a;
          const g1 = g1h + g1a;
          const g2 = g2h + g2a;
          const gt = gh + ga;

          let fs;
          if (gt === 0) fs = ['ninguno'];
          else if (g1h > 0 && g1a === 0) fs = ['1'];
          else if (g1a > 0 && g1h === 0) fs = ['2'];
          else if (g1h > 0 && g1a > 0) fs = ['1', '2'];
          else if (g2h > 0 && g2a === 0) fs = ['1'];
          else if (g2a > 0 && g2h === 0) fs = ['2'];
          else fs = ['1', '2'];

          const ags = gt === 0 ? [0] : [0, 1];
          for (const f of fs) {
            for (const ag of ags) {
              u.push([gh, ga, g1, g2, gt, f, ag]);
            }
          }
        }
      }
    }
  }
  return u;
})();

function _cumplePierna6D(m, e, gh, ga, g1, g2, gt, f, ag) {
  if (m === '1x2') {
    const res = gh > ga ? '1' : (gh < ga ? '2' : 'X');
    return e === res;
  }
  if (m === 'doble_oportunidad') {
    const res = gh > ga ? '1' : (gh < ga ? '2' : 'X');
    return e.includes(res);
  }
  if (m === 'primer_gol') {
    return e === f;
  }
  if (m === 'total_goles') {
    const [lo, hi] = _rangoGoles(e);
    return gt >= lo && gt <= hi;
  }
  if (m === 'goles_1t') {
    const [lo, hi] = _rangoGoles(e);
    return g1 >= lo && g1 <= hi;
  }
  if (m === 'goles_2t') {
    const [lo, hi] = _rangoGoles(e);
    return g2 >= lo && g2 <= hi;
  }
  if (m === 'goles_local') {
    const [lo, hi] = _rangoGoles(e);
    return gh >= lo && gh <= hi;
  }
  if (m === 'goles_visitante') {
    const [lo, hi] = _rangoGoles(e);
    return ga >= lo && ga <= hi;
  }
  if (m === 'ambos_anotan') {
    const si = gh >= 1 && ga >= 1;
    return (e === 'si' && si) || (e === 'no' && !si);
  }
  if (m === 'par_impar') {
    const esPar = gt % 2 === 0;
    return (e === 'par' && esPar) || (e === 'impar' && !esPar);
  }
  if (m === 'autogol') {
    return e === 'si' ? ag === 1 : ag === 0;
  }
  if (m === 'marcador_exacto') {
    if (e === 'otro') return gh >= 4 || ga >= 4;
    return e === `${gh}-${ga}`;
  }
  return true;
}

/**
 * Evalúa si un conjunto de selecciones del mismo partido es conjuntamente realizable E IRREDUNDANTE.
 * 1. Permite rangos [Más X.5 + Menos Y.5] (con X < Y) en el mismo mercado de goles.
 * 2. Bloquea contradicciones cruzadas (ej. Menos 2.5 goles + 3 goleadores distintos).
 * 3. Bloquea implicaciones lógicas / redundancias al 100 %: cada selección de marcador/flujo debe
 *    reducir estrictamente los desenlaces posibles respecto a las demás (ej. si tienes Gana Local +
 *    Total Menos 1.5 goles => resultado ya es 1-0 => Visita Menos 0.5 goles, Local Más 0.5 goles,
 *    Ambos Anotan No, Primero en Marcar Local y Marcador 1-0 quedan bloqueados por ser redundantes).
 */
function esConjuntoCompatiblePartido(selecciones, partido) {
  if (!selecciones || selecciones.length <= 1) return true;

  const porMercado = new Map();
  const noAnotadores = [];

  for (const s of selecciones) {
    const m = String(s.mercado || '');
    const e = String(s.eleccion || '');
    if (!porMercado.has(m)) porMercado.set(m, []);
    const arr = porMercado.get(m);
    if (arr.includes(e)) return false;
    arr.push(e);
    if (m !== 'anotador') noAnotadores.push([m, e]);
  }

  for (const [m, els] of porMercado.entries()) {
    if (MERCADOS_UNICOS.has(m) && els.length > 1) return false;
    if (MERCADOS_RANGO.has(m)) {
      const mas = els.filter((x) => x.startsWith('mas_'));
      const menos = els.filter((x) => x.startsWith('menos_'));
      if (mas.length > 1 || menos.length > 1) return false;
    }
  }

  // Reglas explícitas de especificación y no-redundancia directa
  const tieneBttsSi = (porMercado.get('ambos_anotan') || []).includes('si');
  const tiene1t2tU05 = (porMercado.get('goles_1t') || []).includes('menos_0_5') || (porMercado.get('goles_2t') || []).includes('menos_0_5');
  if (tieneBttsSi && tiene1t2tU05) return false;
  if (porMercado.has('1x2') && porMercado.has('doble_oportunidad')) return false;
  if (porMercado.has('marcador_exacto') && (porMercado.has('1x2') || porMercado.has('doble_oportunidad'))) return false;

  const localIds = new Set((partido?.jugadores_local || []).map((j) => String(j.id)));
  const visIds = new Set((partido?.jugadores_visitante || []).map((j) => String(j.id)));
  const anotadores = porMercado.get('anotador') || [];
  let kLocal = 0, kVis = 0, kOtros = 0;
  for (const jid of anotadores) {
    if (localIds.has(jid)) kLocal++;
    else if (visIds.has(jid)) kVis++;
    else kOtros++;
  }
  const kTotJugs = kLocal + kVis + kOtros;

  // Redundancia directa trivial de mercados de mínimo de goles frente a los goleadores elegidos
  for (const [m, e] of noAnotadores) {
    if (m === 'goles_local' && e.startsWith('mas_') && _rangoGoles(e)[0] <= kLocal) return false;
    if (m === 'goles_visitante' && e.startsWith('mas_') && _rangoGoles(e)[0] <= kVis) return false;
    if (m === 'total_goles' && e.startsWith('mas_') && _rangoGoles(e)[0] <= kTotJugs) return false;
    if (m === 'ambos_anotan' && e === 'si' && kLocal >= 1 && kVis >= 1) return false;
  }

  const nNa = noAnotadores.length;
  let nFull = 0;
  const reduceEstricto = new Array(nNa).fill(false);

  for (let uIdx = 0; uIdx < UNIVERSO_6D.length; uIdx++) {
    const [gh, ga, g1, g2, gt, f, ag] = UNIVERSO_6D[uIdx];
    const cumpleJugs = (gh >= kLocal && ga >= kVis && gt >= (kTotJugs + ag));

    let fallos = 0;
    let idxFallo = -1;
    for (let i = 0; i < nNa; i++) {
      const [m, e] = noAnotadores[i];
      if (!_cumplePierna6D(m, e, gh, ga, g1, g2, gt, f, ag)) {
        fallos++;
        if (fallos > 1) break;
        idxFallo = i;
      }
    }

    if (fallos === 0) {
      if (cumpleJugs) nFull++;
    } else if (fallos === 1) {
      reduceEstricto[idxFallo] = true;
    }
  }

  return nFull > 0 && reduceEstricto.every(Boolean);
}

function esIncompatibleConBoleto(partidoId, mercado, eleccion) {
  if (state.slipMode !== 'Combinada') return false;
  const key = `${partidoId}:${mercado}:${eleccion}`;
  if (state.slip.some((s) => s.key === key)) return false; // La misma selección se puede deseleccionar
  const previas = state.slip.filter((s) => s.partido_id === partidoId);
  if (!previas.length) return false;
  const partido = (state.data?.partidos || []).find((p) => p.id === partidoId);
  const candidato = [...previas, { partido_id: partidoId, mercado: String(mercado), eleccion: String(eleccion) }];
  return !esConjuntoCompatiblePartido(candidato, partido);
}

/* ================================================================ Modal Login / Registro OTP */
function abrirModalAuth(modoInicial = 'login') {
  const cfg = state.data?.torneo || {};
  const dom = cfg.dominio_permitido || '@unmsm.edu.pe';
  let modo = modoInicial; // 'login' | 'registro' | 'otp'
  let correoPend = '';
  let devCodigo = '';

  const m = openModal({
    title: 'Ingresar a Kchorros FC · Base 25 FISI',
    body: `<div id="auth-wrap"></div>`,
  });

  const pintar = () => {
    const w = $('#auth-wrap', m.el);
    if (modo === 'login') {
      w.innerHTML = `
        <div class="bs-mode" style="margin-bottom:14px">
          <button type="button" class="bs-mode-btn active" data-am="login">Iniciar sesión</button>
          <button type="button" class="bs-mode-btn" data-am="registro">Crear cuenta</button>
        </div>
        <form id="f-login" class="stack">
          <div class="field">
            <label class="label" for="l-correo">Correo institucional</label>
            <input id="l-correo" name="correo" type="email" class="input" placeholder="nombre${esc(dom)}" required autofocus />
          </div>
          <div class="field">
            <label class="label" for="l-clave">Contraseña</label>
            <input id="l-clave" name="clave" type="password" class="input" placeholder="••••••••" required />
          </div>
          <div id="auth-err" class="alert err hidden"></div>
          <button type="submit" class="btn btn-orange btn-full">Entrar</button>
        </form>`;
    } else if (modo === 'registro') {
      w.innerHTML = `
        <div class="bs-mode" style="margin-bottom:14px">
          <button type="button" class="bs-mode-btn" data-am="login">Iniciar sesión</button>
          <button type="button" class="bs-mode-btn active" data-am="registro">Crear cuenta</button>
        </div>
        <form id="f-reg" class="stack">
          <div class="alert" style="font-size:12px">
            ${cfg.solo_dominio ? `Solo correos <strong>${esc(dom)}</strong>. Te enviaremos un código de 6 dígitos para validar tu cuenta.` : 'Recibirás un código de 6 dígitos en tu correo para activar tu saldo inicial.'}
            Saldo inicial: <strong class="t-green">${fmtMoney(cfg.saldo_inicial || 100)}</strong> (saldo virtual, sin dinero real).
          </div>
          <div class="field">
            <label class="label" for="r-nom">Nombre y apellido</label>
            <input id="r-nom" name="nombre" class="input" placeholder="Ej. Carlos Mendoza" minlength="2" required />
          </div>
          <div class="field">
            <label class="label" for="r-cor">Correo ${cfg.solo_dominio ? esc(dom) : ''}</label>
            <input id="r-cor" name="correo" type="email" class="input" placeholder="tu.nombre${esc(dom)}" required />
          </div>
          <div class="field">
            <label class="label" for="r-clv">Contraseña (mín. 6 caracteres)</label>
            <input id="r-clv" name="clave" type="password" minlength="6" class="input" required />
          </div>
          <div id="auth-err" class="alert err hidden"></div>
          <button type="submit" class="btn btn-orange btn-full">Enviar código de verificación</button>
        </form>`;
    } else {
      w.innerHTML = `
        <form id="f-otp" class="stack">
          <div class="alert ok" style="font-size:12px">
            Código de 6 dígitos generado para <strong>${esc(correoPend)}</strong>.
            ${devCodigo ? `<br><strong>Modo local (sin SMTP):</strong> tu código es <strong class="num" style="font-size:16px">${esc(devCodigo)}</strong>` : 'Revisa tu bandeja de entrada (o Spam).'}
          </div>
          <div class="field">
            <label class="label" for="o-cod">Código de verificación (6 dígitos)</label>
            <input id="o-cod" name="codigo" inputmode="numeric" maxlength="6" class="input num" style="font-size:20px;text-align:center;letter-spacing:6px" placeholder="000000" value="${esc(devCodigo)}" required />
          </div>
          <div id="auth-err" class="alert err hidden"></div>
          <button type="submit" class="btn btn-orange btn-full">Confirmar y recibir ${fmtMoney(cfg.saldo_inicial || 100)}</button>
          <button type="button" class="btn btn-card btn-full" id="btn-back-reg">Volver</button>
        </form>`;
    }

    $$('[data-am]', w).forEach((b) => { b.onclick = () => { modo = b.dataset.am; pintar(); }; });
    if ($('#btn-back-reg', w)) $('#btn-back-reg', w).onclick = () => { modo = 'registro'; pintar(); };

    if ($('#f-login', w)) {
      $('#f-login', w).onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target, err = $('#auth-err', w);
        err.classList.add('hidden');
        try {
          await api('/auth/login', { method: 'POST', body: { correo: f.correo.value, clave: f.clave.value } });
          state.guestMode = false;
          try { sessionStorage.removeItem('kfc_guest'); } catch {}
          if (state.route === 'login') { state.route = 'selector'; location.hash = '#/selector'; }
          m.close();
          toast('Sesión iniciada');
          await cargarTodo();
        } catch (ex) { err.textContent = ex.message; err.classList.remove('hidden'); }
      };
    }
    if ($('#f-reg', w)) {
      $('#f-reg', w).onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target, err = $('#auth-err', w);
        err.classList.add('hidden');
        try {
          const r = await api('/auth/solicitar-codigo', {
            method: 'POST',
            body: { nombre: f.nombre.value, correo: f.correo.value, clave: f.clave.value },
          });
          correoPend = f.correo.value.trim().toLowerCase();
          devCodigo = r.dev_codigo || '';
          modo = 'otp';
          pintar();
        } catch (ex) { err.textContent = ex.message; err.classList.remove('hidden'); }
      };
    }
    if ($('#f-otp', w)) {
      $('#f-otp', w).onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target, err = $('#auth-err', w);
        err.classList.add('hidden');
        try {
          await api('/auth/verificar-registro', { method: 'POST', body: { correo: correoPend, codigo: f.codigo.value } });
          state.guestMode = false;
          try { sessionStorage.removeItem('kfc_guest'); } catch {}
          if (state.route === 'login') { state.route = 'selector'; location.hash = '#/selector'; }
          m.close();
          toast('¡Cuenta verificada y saldo acreditado!');
          await cargarTodo();
        } catch (ex) { err.textContent = ex.message; err.classList.remove('hidden'); }
      };
    }
  };
  pintar();
}