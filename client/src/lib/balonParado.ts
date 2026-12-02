// Balón parado: frecuencia de envíos del rival en córners a favor, a partir
// de CSV de Sportscode cargados aparte (pestaña "Balón parado"), no de los
// CSV de cada partido.
//
// En las filas "DETENIDAS A FAVOR" con "Acciones a balon parado" = Corner,
// el analista etiqueta además:
//   - Ungrouped: pateador (ej. OYARZO).
//   - Notes: zona de destino (códigos de ZONAS_CORNER).
//   - Flags: lado de lanzamiento y perfil (ej. "Izquierda, Cerrado"). El lado
//     es según el equipo que ataca (mirando al arco rival).

import type { BalonParadoArchivo, BalonParadoData, CornerBP, LadoCorner, Match, PerfilCorner, Player, RematadorCorner, ZonaCorner, ZonaRematador } from '../types';
import { positionDef } from './positions';

export const ZONAS_CORNER: { codigo: ZonaCorner; nombre: string }[] = [
  { codigo: 'C', nombre: 'Corto' },
  { codigo: '1P', nombre: '1er palo' },
  { codigo: 'ACH', nombre: 'Área chica' },
  { codigo: '2P', nombre: '2º palo' },
  { codigo: 'PP', nombre: 'Punto penal' },
  { codigo: 'R', nombre: 'Rebote' },
];

const CODIGOS = new Set<string>(ZONAS_CORNER.map((z) => z.codigo));

export function nombreZona(codigo: ZonaCorner): string {
  return ZONAS_CORNER.find((z) => z.codigo === codigo)?.nombre ?? codigo;
}

// Mismo parser que server/src/csv.ts (campos entre comillas con comas
// internas), acá porque esta carga se procesa en el navegador.
export function parseCsv(text: string): Record<string, string>[] {
  const clean = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (inQuotes) {
      if (c === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const nonEmpty = rows.filter((r) => r.some((v) => v.trim() !== ''));
  if (nonEmpty.length === 0) return [];
  const columns = nonEmpty[0].map((c) => c.trim());
  return nonEmpty.slice(1).map((r) => {
    const obj: Record<string, string> = {};
    columns.forEach((col, idx) => (obj[col] = (r[idx] ?? '').trim()));
    return obj;
  });
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

// "OYARZO" / "oyarzo" → "Oyarzo"; "MÉNDEZ" → "Méndez".
function nombrePropio(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/(^|[\s.\-'])(\p{L})/gu, (_m, sep: string, l: string) => sep + l.toUpperCase());
}

// Lee lado y perfil de Flags. Si viene marcado más de un valor del mismo
// grupo (ej. "Abierto, Cerrado"), ese dato queda vacío y se avisa como
// contradictorio en vez de quedarse con el último.
function leerFlags(flags: string): {
  lado: LadoCorner | '';
  perfil: PerfilCorner | '';
  ladoDoble: boolean;
  perfilDoble: boolean;
} {
  const lados = new Set<LadoCorner>();
  const perfiles = new Set<PerfilCorner>();
  for (const parte of flags.split(',').map(norm)) {
    if (parte === 'izquierda') lados.add('Izquierda');
    else if (parte === 'derecha') lados.add('Derecha');
    else if (parte === 'abierto') perfiles.add('Abierto');
    else if (parte === 'cerrado') perfiles.add('Cerrado');
  }
  return {
    lado: lados.size === 1 ? [...lados][0] : '',
    perfil: perfiles.size === 1 ? [...perfiles][0] : '',
    ladoDoble: lados.size > 1,
    perfilDoble: perfiles.size > 1,
  };
}

// Categorías de Sportscode que pueden venir en Row. Cualquier otro valor, en
// un CSV sin Timeline, se toma como el nombre del partido.
const ES_CATEGORIA = /^(salidas?|circulacion|presion|transicion|detenidas?)( |$)|^g$/;

export interface LecturaCsv {
  archivos: BalonParadoArchivo[];
  // Motivo cuando no se leyó ningún córner.
  aviso?: string;
}

// Lee dos formatos:
//   - El de Sportscode: Timeline con el partido y Row = "DETENIDAS A FAVOR".
//   - Planilla de córners de varios partidos: Timeline vacío y Row con el
//     partido (ej. "F28 EVE"); se separa en un archivo por partido.
export function extraerCorners(text: string, nombreArchivo: string): LecturaCsv {
  const rows = parseCsv(text);
  const sinNada = (motivo: string): LecturaCsv => ({ archivos: [], aviso: `${nombreArchivo}: ${motivo}` });
  if (rows.length === 0) return sinNada('el archivo no tiene filas.');

  const colAccion = Object.keys(rows[0]).find((c) => norm(c) === 'acciones a balon parado');
  if (!colAccion) return sinNada('no tiene la columna "Acciones a balon parado".');

  const timeline = rows.find((r) => r['Timeline'])?.['Timeline'];
  const partidoArchivo = timeline || nombreArchivo.replace(/\.csv$/i, '');
  const partidoFila = (r: Record<string, string>) =>
    !timeline && r['Row'] && !ES_CATEGORIA.test(norm(r['Row'])) ? r['Row'] : '';

  const porPartido = new Map<string, CornerBP[]>();
  for (const r of rows) {
    const deFila = partidoFila(r);
    if (norm(r[colAccion] || '') !== 'corner') continue;
    if (!deFila && norm(r['Row'] || '') !== 'detenidas a favor') continue;
    const zonaRaw = (r['Notes'] || '').trim().toUpperCase();
    const flags = (r['Flags'] || '').trim();
    const { lado, perfil, ladoDoble, perfilDoble } = leerFlags(flags);
    const corner: CornerBP = {
      inicio: Number(r['Start time']) || 0,
      pateador: r['Ungrouped'] ? nombrePropio(r['Ungrouped']) : '',
      zona: CODIGOS.has(zonaRaw) ? (zonaRaw as ZonaCorner) : '',
      zonaOriginal: zonaRaw && !CODIGOS.has(zonaRaw) ? zonaRaw : undefined,
      lado,
      perfil,
      // Flags tal cual, solo cuando no se pudo leer lado o perfil (para el aviso).
      flagsOriginal: !lado || !perfil ? flags : undefined,
      ladoDoble: ladoDoble || undefined,
      perfilDoble: perfilDoble || undefined,
      resultado: r['RESULTADO'] || '',
    };
    const partido = deFila || partidoArchivo;
    const lista = porPartido.get(partido);
    if (lista) lista.push(corner);
    else porPartido.set(partido, [corner]);
  }

  const subidoEn = new Date().toISOString();
  if (porPartido.size === 0) {
    if (!rows.some((r) => norm(r['Row'] || '') === 'detenidas a favor'))
      return sinNada('no tiene filas "DETENIDAS A FAVOR" ni córners por partido en Row.');
    // Partido sin córners etiquetados: se guarda igual, pero se avisa.
    return {
      archivos: [{ nombre: nombreArchivo, partido: partidoArchivo, subidoEn, corners: [] }],
      aviso: `${nombreArchivo}: ninguna fila "DETENIDAS A FAVOR" dice "Corner" en "${colAccion}".`,
    };
  }
  return {
    archivos: [...porPartido].map(([partido, corners]) => ({
      nombre: nombreArchivo,
      partido,
      subidoEn,
      corners: corners.sort((a, b) => a.inicio - b.inicio),
    })),
  };
}

export interface CornerConPartido extends CornerBP {
  partido: string;
  // Posición en data.archivos[archivo].corners[indice], para editarlo.
  archivo: number;
  indice: number;
}

export function todosLosCorners(data: BalonParadoData | null | undefined): CornerConPartido[] {
  return (data?.archivos ?? []).flatMap((a, archivo) =>
    a.corners.map((c, indice) => ({ ...c, partido: a.partido, archivo, indice })),
  );
}

// ---------------------------------------------------------------------------
// Ataque al área: quién ataca y a qué zona en cada córner.

// Al volver a cargar el CSV de un partido se conservan los rematadores ya
// cargados: cada córner se reconoce por su tiempo o, si el CSV no trae
// tiempos (planilla de varios partidos), por su orden dentro del partido.
export function conservarRematadores(nuevo: BalonParadoArchivo, viejo: BalonParadoArchivo | undefined): BalonParadoArchivo {
  if (!viejo) return nuevo;
  if (!viejo.corners.some((c) => c.rematadores?.length)) return viejo.matchId ? { ...nuevo, matchId: viejo.matchId } : nuevo;
  const conTiempo = nuevo.corners.every((c) => c.inicio > 0) && viejo.corners.every((c) => c.inicio > 0);
  return {
    ...nuevo,
    corners: nuevo.corners.map((c, i) => {
      const previo = conTiempo ? viejo.corners.find((v) => Math.abs(v.inicio - c.inicio) < 0.5) : viejo.corners[i];
      return previo?.rematadores?.length ? { ...c, rematadores: previo.rematadores, minutoJuego: previo.minutoJuego } : c;
    }),
    matchId: nuevo.matchId ?? viejo.matchId,
  };
}

export function nombreZonaRematador(z: ZonaRematador): string {
  return z === 'ATR' ? 'Atrás' : nombreZona(z);
}

export function conRematadores<T extends CornerBP>(corners: T[]): T[] {
  return corners.filter((c) => c.rematadores?.length);
}

export interface FilaRematador {
  player: Player;
  // Córners con rematadores cargados en que aparece (atacando o atrás): base
  // de los %.
  n: number;
  conteo: ConteoZonas;
  atras: number;
  // Lo más frecuente, contando "Atrás" como una opción más.
  habitual: ZonaRematador;
  pHabitual: number;
  // Zona a la que más ataca (sin contar Atrás); null si nunca sube.
  zonaFrecuente: ZonaCorner | null;
  pFrecuente: number;
  // Opciones ordenadas de más a menos frecuente (solo las usadas).
  opciones: { zona: ZonaRematador; n: number; p: number }[];
}

// Por jugador: a qué zonas atacó (o si se quedó atrás) en los córners con
// rematadores cargados. Los que ya no están en el plantel se omiten.
export function resumenRematadores(corners: CornerBP[], players: Player[]): FilaRematador[] {
  const porId = new Map(players.map((p) => [p.id, p]));
  const acc = new Map<string, Record<ZonaRematador, number>>();
  for (const c of corners) {
    for (const r of c.rematadores ?? []) {
      if (!porId.has(r.playerId)) continue;
      const conteo =
        acc.get(r.playerId) ?? (Object.fromEntries([...ZONAS_CORNER.map((z) => z.codigo), 'ATR'].map((z) => [z, 0])) as Record<ZonaRematador, number>);
      conteo[r.zona]++;
      acc.set(r.playerId, conteo);
    }
  }
  return [...acc]
    .map(([id, todos]) => {
      const n = Object.values(todos).reduce((x, y) => x + y, 0);
      const opciones = ([...ZONAS_CORNER.map((z) => z.codigo), 'ATR'] as ZonaRematador[])
        .map((zona) => ({ zona, n: todos[zona], p: pct(todos[zona], n) }))
        .filter((o) => o.n > 0)
        .sort((x, y) => y.n - x.n);
      const ataque = opciones.filter((o) => o.zona !== 'ATR');
      const { ATR: atras, ...conteo } = todos;
      return {
        player: porId.get(id)!,
        n,
        conteo: conteo as ConteoZonas,
        atras,
        habitual: opciones[0].zona,
        pHabitual: opciones[0].p,
        zonaFrecuente: (ataque[0]?.zona as ZonaCorner) ?? null,
        pFrecuente: ataque[0]?.p ?? 0,
        opciones,
      };
    })
    .sort((x, y) => Number(x.habitual === 'ATR') - Number(y.habitual === 'ATR') || y.n - x.n || x.player.nombre.localeCompare(y.player.nombre, 'es'));
}

// ---------------------------------------------------------------------------
// Cruce con los partidos cargados: quiénes estaban en cancha en cada córner.

// Abreviaturas con que suele aparecer un equipo en el Timeline de Sportscode
// ("U. la Calera" → ULC, "Everton" → EVE, "O'Higgins" → OHI).
function codigosEquipo(nombre: string): Set<string> {
  const palabras = norm(nombre).replace(/['’`]/g, '').split(/[\s.\-]+/).filter(Boolean);
  const out = new Set<string>();
  if (palabras.length > 1) out.add(palabras.map((w) => w[0]).join(''));
  for (const w of palabras) if (w.length >= 3) out.add(w.slice(0, 3));
  if (palabras.length > 1) out.add(palabras[0][0] + palabras[palabras.length - 1].slice(0, 2));
  return out;
}

// Partido cargado al que corresponde un CSV de córners: el elegido a mano, el
// que tiene un CSV de Sportscode con el mismo Timeline, o si no el que mejor
// calza por rival + fecha/ronda + competencia (solo si no hay empate).
export function partidoDeArchivo(a: BalonParadoArchivo, matches: Match[]): Match | null {
  if (a.matchId) return matches.find((m) => m.id === a.matchId) ?? null;
  const exacto = matches.find((m) => m.csv?.rows?.some((r) => r['Timeline'] === a.partido));
  if (exacto) return exacto;

  const texto = norm(a.partido);
  const tokens = new Set(texto.split(/[\s.]+/).filter(Boolean));
  const fecha = texto.match(/(?:^|\s)f\s?(\d+)/)?.[1];
  const ronda = texto.match(/(\d+)\s*°/)?.[1];
  const ida = /\bida\b/.test(texto);
  const vuelta = /\bvuelta\b/.test(texto);
  const copaChile = /c\.?\s?ch\b/.test(texto);
  const copaLiga = /\bcdl\b/.test(texto);

  const puntajes = matches.map((m) => {
    if (![...codigosEquipo(m.oponente)].some((c) => tokens.has(c))) return { m, p: -1 };
    const jornada = norm(m.jornada || '');
    const comp = norm(m.competencia || '');
    let p = 2;
    if (fecha) p += jornada.match(/fecha\s*(\d+)/)?.[1] === fecha ? 3 : -3;
    if (ronda) p += jornada.match(/(\d+)\s*°/)?.[1] === ronda ? 2 : -2;
    if (ida || vuelta) p += /\bida\b/.test(jornada) === ida && /\bvuelta\b/.test(jornada) === vuelta ? 1 : -2;
    if (copaChile) p += comp.includes('copa chile') ? 1 : -1;
    if (copaLiga) p += comp.includes('copa de la liga') ? 1 : -1;
    return { m, p };
  });
  const validos = puntajes.filter((x) => x.p > 0).sort((x, y) => y.p - x.p);
  if (validos.length === 0 || (validos[1] && validos[1].p === validos[0].p)) return null;
  return validos[0].m;
}

export interface TramoPartido {
  desde: number; // minuto de juego
  hasta: number | null; // null = hasta el final
  enCancha: string[]; // playerIds
  // Lo que cambió al empezar este tramo (ej. "entra Pons por Pratto").
  cambios: string[];
}

// Tramos del partido entre cambios y expulsiones, con los 11 (o menos) en
// cancha en cada uno.
export function tramosPartido(m: Match, players: Player[]): TramoPartido[] {
  const nombre = (id: string) => {
    const p = players.find((x) => x.id === id);
    return p ? p.nombre.trim().split(/\s+/).slice(-1)[0] : '¿?';
  };
  const minutos = [
    ...new Set([...m.substitutions.map((s) => s.minuto), ...m.events.filter((e) => e.tipo === 'roja' && e.jugadorId).map((e) => e.minuto)]),
  ].sort((a, b) => a - b);
  let enCancha = m.lineup.map((l) => l.playerId);
  const tramos: TramoPartido[] = [{ desde: 0, hasta: minutos[0] ?? null, enCancha, cambios: [] }];
  minutos.forEach((min, i) => {
    const cambios: string[] = [];
    enCancha = [...enCancha];
    for (const s of m.substitutions.filter((x) => x.minuto === min)) {
      enCancha = enCancha.filter((id) => id !== s.jugadorSaleId);
      if (s.jugadorEntraId) enCancha.push(s.jugadorEntraId);
      cambios.push(`entra ${nombre(s.jugadorEntraId)} por ${nombre(s.jugadorSaleId)}`);
    }
    for (const e of m.events.filter((x) => x.minuto === min && x.tipo === 'roja' && x.jugadorId)) {
      enCancha = enCancha.filter((id) => id !== e.jugadorId);
      cambios.push(`expulsado ${nombre(e.jugadorId!)}`);
    }
    tramos.push({ desde: min, hasta: minutos[i + 1] ?? null, enCancha, cambios });
  });
  return tramos;
}

// Tramo en que ocurrió el córner: el elegido al cargarlo o, si no, el que
// corresponde al minuto del video (aproximado: el video no siempre parte en
// el pitazo inicial y puede incluir el entretiempo).
export function tramoDelCorner(tramos: TramoPartido[], c: CornerBP): { indice: number; estimado: boolean } {
  const minuto = c.minutoJuego ?? (c.inicio > 0 ? c.inicio / 60 : null);
  if (minuto == null) return { indice: 0, estimado: true };
  let indice = 0;
  tramos.forEach((t, i) => {
    if (minuto >= t.desde) indice = i;
  });
  return { indice, estimado: c.minutoJuego == null };
}

// Córners pateados por cada jugador del plantel (cruzando el pateador del
// CSV de Sportscode por nombre).
export function pateosPorJugador(corners: CornerBP[], players: Player[]): Map<string, number> {
  const cache = new Map<string, Player | null>();
  const out = new Map<string, number>();
  for (const c of corners) {
    if (!c.pateador) continue;
    if (!cache.has(c.pateador)) cache.set(c.pateador, jugadorDelPateador(c.pateador, players));
    const p = cache.get(c.pateador);
    if (p) out.set(p.id, (out.get(p.id) ?? 0) + 1);
  }
  return out;
}

// Escenario de córner: quién lo patea, desde qué lado y con qué perfil. Solo
// pateadores del plantel que estén entre los candidatos (el XI).
export interface EscenarioCorner {
  pateador: Player;
  lado: LadoCorner;
  perfil: PerfilCorner | '';
  n: number;
  p: number; // % sobre todos los córners con lado
}

export function escenariosCorner(corners: CornerBP[], players: Player[], candidatos: Set<string>): EscenarioCorner[] {
  const conLado = corners.filter((c) => c.lado);
  const cache = new Map<string, Player | null>();
  const acc = new Map<string, EscenarioCorner>();
  for (const c of conLado) {
    if (!c.pateador) continue;
    if (!cache.has(c.pateador)) cache.set(c.pateador, jugadorDelPateador(c.pateador, players));
    const pl = cache.get(c.pateador);
    if (!pl || !candidatos.has(pl.id)) continue;
    const k = `${pl.id}|${c.lado}|${c.perfil}`;
    const e = acc.get(k) ?? { pateador: pl, lado: c.lado as LadoCorner, perfil: c.perfil, n: 0, p: 0 };
    e.n++;
    acc.set(k, e);
  }
  return [...acc.values()].map((e) => ({ ...e, p: pct(e.n, conLado.length) })).sort((a, b) => b.n - a.n);
}

// Qué hace un jugador en un escenario: su opción más frecuente (zona o
// atrás) en los córners con rematadores de ese lado y perfil; si ahí tiene
// menos de 2 registros, en los del mismo perfil; si no, en todos.
export interface ZonaEscenario {
  zona: ZonaRematador;
  n: number; // veces en esa opción
  total: number; // córners con registro del jugador en el nivel usado
  nivel: 'escenario' | 'perfil' | 'todos';
  atras: number; // veces que se quedó atrás en ese mismo nivel
}

export function zonaEnEscenario(corners: CornerBP[], playerId: string, lado: LadoCorner, perfil: PerfilCorner | ''): ZonaEscenario | null {
  const registros = corners.flatMap((c) =>
    (c.rematadores ?? []).filter((r) => r.playerId === playerId).map((r) => ({ c, zona: r.zona })),
  );
  const niveles: [ZonaEscenario['nivel'], typeof registros][] = [
    ['escenario', registros.filter((r) => r.c.lado === lado && r.c.perfil === perfil)],
    ['perfil', registros.filter((r) => r.c.perfil === perfil)],
    ['todos', registros],
  ];
  const [nivel, usados] = niveles.find(([, rs]) => rs.length >= 2) ?? niveles.find(([, rs]) => rs.length > 0) ?? ['todos', []];
  if (usados.length === 0) return null;
  const conteo = new Map<ZonaRematador, number>();
  for (const r of usados) conteo.set(r.zona, (conteo.get(r.zona) ?? 0) + 1);
  // Empate: primero la zona (en orden C → R) antes que Atrás.
  const orden = [...ZONAS_CORNER.map((z) => z.codigo), 'ATR'] as ZonaRematador[];
  const [zona, n] = [...conteo].sort((a, b) => b[1] - a[1] || orden.indexOf(a[0]) - orden.indexOf(b[0]))[0];
  return { zona, n, total: usados.length, nivel, atras: conteo.get('ATR') ?? 0 };
}

// Cuántos jugadores de campo (sin arquero ni pateador) deja atrás el rival
// normalmente: mediana por córner. Solo cuenta los córners con alguien
// marcado en Atrás (los cargados antes de existir la opción no lo tienen).
// Usa los córners de ese lado y perfil si hay al menos 2; si no, todos.
export function atrasHabituales(
  corners: CornerBP[],
  players: Player[],
  lado: LadoCorner,
  perfil: PerfilCorner | '',
): { k: number; mediana: number; n: number; nivel: 'escenario' | 'todos' } | null {
  const arqueros = new Set(players.filter((p) => positionDef(p.posicion)?.group === 'POR').map((p) => p.id));
  const conAtras = corners.filter((c) => c.rematadores?.some((r) => r.zona === 'ATR'));
  const delEscenario = conAtras.filter((c) => c.lado === lado && c.perfil === perfil);
  const [nivel, usados] = delEscenario.length >= 2 ? (['escenario', delEscenario] as const) : (['todos', conAtras] as const);
  if (usados.length === 0) return null;
  const cuentas = usados
    .map((c) => c.rematadores!.filter((r) => r.zona === 'ATR' && !arqueros.has(r.playerId)).length)
    .sort((a, b) => a - b);
  const m = cuentas.length;
  const mediana = m % 2 ? cuentas[(m - 1) / 2] : (cuentas[m / 2 - 1] + cuentas[m / 2]) / 2;
  // Con mediana x,5 se redondea hacia arriba: mejor sobrar uno atrás que
  // dibujar a todos arriba.
  return { k: Math.round(mediana), mediana, n: m, nivel };
}

// Rematadores del córner cargado más cercano hacia atrás (primero en el mismo
// partido), para partir de esa base: los equipos repiten sus rutinas.
export function rematadoresPrevios(corners: CornerConPartido[], i: number): { rematadores: RematadorCorner[]; desde: CornerConPartido } | null {
  const actual = corners[i];
  const atras = corners.slice(0, i).reverse();
  const desde =
    atras.find((c) => c.partido === actual.partido && c.rematadores?.length) ?? atras.find((c) => c.rematadores?.length);
  return desde ? { rematadores: desde.rematadores!, desde } : null;
}

// Inicio 0 = el CSV no trae el tiempo (planilla de varios partidos).
export function minuto(seg: number): string {
  if (!seg) return '–';
  const m = Math.floor(seg / 60);
  const s = Math.floor(seg % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// Córners a los que les falta algún dato, para avisar que se completen en
// Sportscode y se vuelva a cargar el CSV.
export function cornersIncompletos(
  corners: CornerConPartido[],
): { corner: CornerConPartido; faltan: string[]; nota?: string }[] {
  return corners
    .map((c) => {
      const faltan: string[] = [];
      if (!c.zona) faltan.push(c.zonaOriginal ? `zona (código "${c.zonaOriginal}" no reconocido)` : 'zona');
      if (!c.lado) faltan.push(c.ladoDoble ? 'lado (tiene Izquierda y Derecha a la vez)' : 'lado');
      if (!c.perfil) faltan.push(c.perfilDoble ? 'perfil (tiene Abierto y Cerrado a la vez)' : 'perfil');
      if (!c.pateador) faltan.push('pateador');
      const nota = (!c.lado || !c.perfil) && c.flagsOriginal ? `Flags dice "${c.flagsOriginal}"` : undefined;
      return { corner: c, faltan, nota };
    })
    .filter((x) => x.faltan.length > 0);
}

export interface FiltroCorners {
  lado?: LadoCorner | '';
  pateador?: string;
  perfil?: PerfilCorner | '';
}

export function filtrarCorners<T extends CornerBP>(corners: T[], f: FiltroCorners): T[] {
  return corners.filter(
    (c) => (!f.lado || c.lado === f.lado) && (!f.pateador || c.pateador === f.pateador) && (!f.perfil || c.perfil === f.perfil),
  );
}

export type ConteoZonas = Record<ZonaCorner, number>;

export interface DistribucionZonas {
  conteo: ConteoZonas;
  // Córners con zona válida: base del %.
  total: number;
}

export function distribucionZonas(corners: CornerBP[]): DistribucionZonas {
  const conteo = Object.fromEntries(ZONAS_CORNER.map((z) => [z.codigo, 0])) as ConteoZonas;
  let total = 0;
  for (const c of corners) {
    if (!c.zona) continue;
    conteo[c.zona]++;
    total++;
  }
  return { conteo, total };
}

export function pct(n: number, total: number): number {
  return total > 0 ? Math.round((n / total) * 100) : 0;
}

export interface FilaPateador {
  pateador: string;
  total: number;
  izquierda: number;
  derecha: number;
  abierto: number;
  cerrado: number;
  zonas: DistribucionZonas;
  zonaFrecuente: ZonaCorner | null;
}

export function resumenPorPateador(corners: CornerBP[]): FilaPateador[] {
  const porPateador = new Map<string, CornerBP[]>();
  for (const c of corners) {
    const k = c.pateador || 'Sin pateador';
    porPateador.set(k, [...(porPateador.get(k) ?? []), c]);
  }
  return [...porPateador.entries()]
    .map(([pateador, cs]) => {
      const zonas = distribucionZonas(cs);
      const max = Math.max(0, ...Object.values(zonas.conteo));
      const zonaFrecuente = max > 0 ? ZONAS_CORNER.find((z) => zonas.conteo[z.codigo] === max)!.codigo : null;
      return {
        pateador,
        total: cs.length,
        izquierda: cs.filter((c) => c.lado === 'Izquierda').length,
        derecha: cs.filter((c) => c.lado === 'Derecha').length,
        abierto: cs.filter((c) => c.perfil === 'Abierto').length,
        cerrado: cs.filter((c) => c.perfil === 'Cerrado').length,
        zonas,
        zonaFrecuente,
      };
    })
    .sort((a, b) => b.total - a.total || a.pateador.localeCompare(b.pateador));
}

export function pateadores(corners: CornerBP[]): string[] {
  return resumenPorPateador(corners)
    .map((f) => f.pateador)
    .filter((p) => p !== 'Sin pateador');
}

// Cómo se lee cada zona en una frase ("Abierto al 1er palo").
const FRASE_ZONA: Record<ZonaCorner, string> = {
  C: 'en corto',
  '1P': 'al 1er palo',
  ACH: 'al área chica',
  '2P': 'al 2º palo',
  PP: 'al punto penal',
  R: 'al rebote',
};

export interface Tendencia {
  texto: string;
  // Dato secundario al lado del texto (ej. el pie del pateador).
  detalle?: string;
  n: number;
  // % sobre los córners de la vista.
  p: number;
}

// Combinaciones perfil + zona más repetidas (ej. "Abierto al 1er palo").
// Empates: se respeta el orden de ZONAS_CORNER y Abierto antes que Cerrado.
export function tendenciasPerfilZona(corners: CornerBP[], k = 2): Tendencia[] {
  const out: Tendencia[] = [];
  for (const z of ZONAS_CORNER) {
    for (const perfil of ['Abierto', 'Cerrado'] as const) {
      const n = corners.filter((c) => c.zona === z.codigo && c.perfil === perfil).length;
      if (n > 0) out.push({ texto: `${perfil} ${FRASE_ZONA[z.codigo]}`, n, p: pct(n, corners.length) });
    }
  }
  return out.sort((a, b) => b.n - a.n).slice(0, k);
}

export function pateadoresFrecuentes(corners: CornerBP[], k = 2, pies?: Map<string, PiePateador>): Tendencia[] {
  return resumenPorPateador(corners)
    .filter((f) => f.pateador !== 'Sin pateador')
    .slice(0, k)
    .map((f) => ({ texto: f.pateador, detalle: pies?.get(f.pateador)?.pie ?? undefined, n: f.total, p: pct(f.total, corners.length) }));
}

// --- Pie hábil del pateador ---

export type Pie = 'Diestro' | 'Zurdo' | 'Ambidiestro';

export interface PiePateador {
  pie: Pie | null;
  // Plantel = pie hábil cargado en la ficha del jugador; inferido = deducido
  // del lado y perfil de sus córners.
  fuente: 'plantel' | 'inferido' | null;
  // Explicación corta para mostrar (ej. "inferido 5/6", "plantel").
  detalle: string;
  // El plantel dice una cosa y los córners sugieren otra.
  discrepa?: string;
}

// Pie con que se patea un córner según lado y perfil: desde la izquierda,
// el abierto (se aleja del arco) es de zurdo y el cerrado de diestro; desde
// la derecha, al revés.
export function pieDelCorner(c: CornerBP): 'Diestro' | 'Zurdo' | null {
  if (!c.lado || !c.perfil) return null;
  const zurdo = (c.lado === 'Izquierda') === (c.perfil === 'Abierto');
  return zurdo ? 'Zurdo' : 'Diestro';
}

const PIE_PLANTEL: Record<string, Pie> = { Derecho: 'Diestro', Izquierdo: 'Zurdo', Ambidiestro: 'Ambidiestro' };

// Jugador del plantel que corresponde al nombre del pateador del CSV (suele
// ser solo el apellido): todas sus palabras deben estar en el nombre del
// jugador. Si hay más de uno (ej. dos Gutiérrez), no se asume ninguno.
export function jugadorDelPateador(pateador: string, players: Player[]): Player | null {
  const palabras = (s: string) => norm(s).replace(/[.]/g, ' ').split(/\s+/).filter(Boolean);
  const buscadas = palabras(pateador);
  if (buscadas.length === 0) return null;
  const candidatos = players.filter((p) => {
    const delJugador = palabras(p.nombre);
    return buscadas.every((w) => delJugador.includes(w) || (w.length === 1 && delJugador.some((d) => d.startsWith(w))));
  });
  return candidatos.length === 1 ? candidatos[0] : null;
}

export function piesPateadores(corners: CornerBP[], players: Player[]): Map<string, PiePateador> {
  const out = new Map<string, PiePateador>();
  for (const nombre of pateadores(corners)) {
    const delPateador = corners.filter((c) => c.pateador === nombre);
    const diestro = delPateador.filter((c) => pieDelCorner(c) === 'Diestro').length;
    const zurdo = delPateador.filter((c) => pieDelCorner(c) === 'Zurdo').length;
    const conDato = diestro + zurdo;
    const inferido: Pie | null = conDato === 0 ? null : diestro > 0 && zurdo > 0 ? (diestro === zurdo ? 'Ambidiestro' : diestro > zurdo ? 'Diestro' : 'Zurdo') : diestro > 0 ? 'Diestro' : 'Zurdo';
    const detalleInferido =
      diestro > 0 && zurdo > 0 ? `inferido: ${diestro} de diestro, ${zurdo} de zurdo` : `inferido ${conDato}/${delPateador.length}`;

    const jugador = jugadorDelPateador(nombre, players);
    const delPlantel = jugador?.pie ? PIE_PLANTEL[jugador.pie] : null;
    if (delPlantel) {
      const discrepa =
        inferido && delPlantel !== 'Ambidiestro' && inferido !== delPlantel
          ? `El plantel dice ${delPlantel.toLowerCase()}, pero sus córners sugieren ${inferido.toLowerCase()} (${
              diestro > 0 && zurdo > 0 ? `${diestro} de diestro y ${zurdo} de zurdo` : `${conDato} de ${delPateador.length} córners`
            }).`
          : undefined;
      out.set(nombre, { pie: delPlantel, fuente: 'plantel', detalle: 'plantel', discrepa });
    } else {
      out.set(nombre, { pie: inferido, fuente: inferido ? 'inferido' : null, detalle: inferido ? detalleInferido : 'sin datos' });
    }
  }
  return out;
}
