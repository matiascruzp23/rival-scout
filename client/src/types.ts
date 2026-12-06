export type PieHabil = 'Derecho' | 'Izquierdo' | 'Ambidiestro';

// Una fila ya convertida desde una planilla importada (Wyscout u otra),
// antes de confirmarse: el analista puede corregir cualquier campo (sobre
// todo posicion, cuando posicionNecesitaRevision viene en true) antes de
// crear los jugadores de verdad.
export interface ImportedPlayerRow {
  nombre: string;
  dorsal: number | null;
  posicion: string;
  posicionOriginal: string;
  posicionNecesitaRevision: boolean;
  edad: number | null;
  estatura: number | null;
  pie: PieHabil | null;
  sub21: boolean;
  sub19: boolean;
  extranjero: boolean | null;
}

export interface ImportPreviewResult {
  rows: ImportedPlayerRow[];
  columnasReconocidas: string[];
  columnasNoReconocidas: string[];
}

export interface Player {
  id: string;
  rivalId: string;
  nombre: string;
  dorsal: number | null;
  posicion: string;
  // Posición que ocupa cuando el equipo juega con el sistema alternativo del
  // rival (lib/formations.ts); si no está definida, se usa `posicion`.
  posicionAlternativa?: string;
  estatura: number | null;
  pie: PieHabil | null;
  sub21: boolean;
  sub19: boolean;
  extranjero: boolean;
  baja: boolean;
  // Disponibilidad incierta para el próximo partido (ej. duda física), a
  // diferencia de `baja` que es una ausencia confirmada.
  duda: boolean;
  // Convocado actualmente a una selección nacional: algunos torneos reducen
  // el mínimo de Sub-21 exigido por cada jugador en esta condición (ver
  // TorneoRegla.exencionPorSeleccionado).
  enSeleccion: boolean;
  notas?: string;
  // Conducta observable que lo hace un jugador clave del rival (no un
  // adjetivo); aparece en la síntesis del Informe.
  conductaClave?: string;
  // Nombre exacto (columna "Jugador") con el que este jugador se cruza en la
  // planilla individual importada, elegido a mano cuando el cruce automático
  // por nombre no lo encontró — undefined = se sigue cruzando automático.
  wyscoutNombre?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LineupEntry {
  playerId: string;
  posicion: string;
  x?: number;
  y?: number;
}

export interface Substitution {
  id: string;
  minuto: number;
  jugadorSaleId: string;
  jugadorEntraId: string;
  posicionSale: string;
  posicionEntra: string;
  descripcion?: string;
  // Sistema resultante tras el cambio (de la lista de sistemas). Si está
  // vacío, se asume que la sustitución no implicó un cambio de sistema.
  sistemaResultante?: string;
  // Distribución completa de los 11 en cancha inmediatamente después de esta
  // sustitución. Si no se define, se deriva automáticamente reemplazando al
  // jugador que sale por el que entra en la misma coordenada.
  layoutResultante?: LineupEntry[];
}

// Por qué un jugador no fue citado a un partido puntual. "suspension" se
// trata distinto de las demás al proyectar el próximo XI: una suspensión ya
// cumplida no debería seguir excluyendo al jugador, a diferencia de una
// lesión o un motivo desconocido.
export type MotivoBaja = 'lesion' | 'suspension' | 'desconocido' | 'otro';

// Jugador que no fue citado a un partido puntual. Distinto del "baja" del
// perfil del jugador, que refleja su disponibilidad actual.
export interface MatchBaja {
  id: string;
  jugadorId: string;
  tipo: MotivoBaja;
  motivo?: string;
}

export type MatchEventType = 'gol_favor' | 'gol_contra' | 'amarilla' | 'roja';

export interface MatchEvent {
  id: string;
  minuto: number;
  tipo: MatchEventType;
  jugadorId?: string;
  descripcion?: string;
}

export interface MatchCsv {
  fileName: string;
  columns: string[];
  rows: Record<string, string>[];
  importedAt: string;
  excludedCategories: string[];
}

export const NIVELES_OPONENTE = ['Superior', 'Similar', 'Inferior'] as const;
export type NivelOponente = (typeof NIVELES_OPONENTE)[number];

export interface Match {
  id: string;
  rivalId: string;
  fecha: string;
  oponente: string;
  condicion: 'Local' | 'Visitante';
  golesFavor: number | null;
  golesContra: number | null;
  sistema: string;
  // Sistema/formación del oponente (Match.oponente) en este partido puntual,
  // no del rival analizado. Cargado a mano, igual que `sistema`.
  sistemaOponente?: string;
  // Nivel del oponente respecto del rival analizado, para saber en qué
  // contexto se observó cada partido. null/undefined = sin clasificar.
  nivelOponente?: NivelOponente | null;
  duracionMinutos: number;
  competencia: string;
  jornada: string;
  lineup: LineupEntry[];
  substitutions: Substitution[];
  events: MatchEvent[];
  // Suplentes citados (banca) que no llegaron a jugar. Junto con lineup y
  // substitutions.jugadorEntraId define el resto del plantel: quien no está
  // en ninguno de los tres no fue citado a este partido.
  banca: string[];
  bajas: MatchBaja[];
  csv: MatchCsv | null;
  notas?: string;
  // Nota táctica libre sobre este partido puntual (ajustes, lectura del DT).
  notaTactica?: string;
  // Partido que se está cargando en vivo (ver pestaña "En Vivo"): mientras
  // es true, queda excluido de las estadísticas agregadas del rival y la app
  // redirige a la pantalla de carga en vivo en vez de a la ficha normal.
  enVivo: boolean;
  // Cronómetro persistido en el servidor (no en localStorage), para que
  // cualquier usuario en cualquier dispositivo —incluso de solo lectura—
  // vea el mismo tiempo corriendo. null = todavía no se inició.
  // cronometroBaseMs acumula lo corrido en segmentos ya cerrados (pausas
  // por entretiempo); cronometroRunningSince es el inicio del segmento
  // actual (null = pausado).
  cronometroBaseMs?: number | null;
  cronometroRunningSince?: string | null;
  createdAt: string;
  updatedAt: string;
}

// Contexto del próximo partido contra este rival, solo para la portada del
// informe (no es un partido analizado, es información editable a mano).
export interface ProximoPartido {
  competicion: string;
  instancia: string;
  fecha: string;
  estadio: string;
  condicion: 'Local' | 'Visitante' | '';
  // Partido de vuelta de una llave a ida y vuelta (ej. Copa Chile): mismo
  // rival y mismo informe, pero con su propia fecha/estadio/condición —
  // aparece como una segunda entrada en el calendario. null/undefined =
  // partido único (no es una llave doble).
  vuelta?: {
    fecha: string;
    estadio: string;
    condicion: 'Local' | 'Visitante' | '';
  } | null;
}

// Reglas de cupos (extranjeros/formativos) de un torneo puntual, para
// contrastarlas contra el XI estimado del rival en ese torneo. Cada rival
// mantiene su propia lista porque puede competir en más de un torneo con
// reglas distintas (ej. Primera B vs. Copa Chile).
export interface TorneoRegla {
  id: string;
  torneo: string;
  // Máximo de jugadores extranjeros que pueden estar en cancha a la vez. null/undefined = sin tope.
  maxExtranjeros?: number | null;
  // Suma de MINUTOS Sub-21 exigida por partido (ej. Copa Chile: 130').
  // Como un solo jugador no puede sumar eso en un partido de 90', esto en
  // la práctica exige 2+ titulares Sub-21 — el XI estimado calcula ese
  // mínimo efectivo dividiendo por la duración del partido (ver
  // minSub21Efectivo en lib/stats.ts). null/undefined = sin mínimo.
  minMinutosSub21?: number | null;
  // Cuántos MINUTOS reduce el mínimo exigido cada jugador del plantel
  // convocado a una selección nacional (ej. 15 = cada seleccionado resta
  // 15' al total de minutos Sub-21 exigidos, antes de calcular el mínimo
  // efectivo de titulares). null/undefined = sin exención.
  exencionMinutosPorSeleccionado?: number | null;
}

// Bloques del video de análisis del rival, en su orden. "General" agrupa
// lo que no corresponde a un bloque puntual (p. ej. contexto o un jugador).
export const BLOQUES_VIDEO = [
  'Salida',
  'Circulación baja',
  'Circulación media',
  'Circulación alta',
  'Presión fija',
  'Presión alta',
  'Presión media',
  'Presión baja',
  'General',
] as const;
export type BloqueVideo = (typeof BLOQUES_VIDEO)[number];

// Lectura del analista sobre el rival (lo que en la charla se dice de
// palabra), ligada a un bloque del video y opcionalmente a una etiqueta de
// Sportscode para mostrar su frecuencia actualizada.
// Captura de un momento del video para el Informe, guardada en Supabase
// Storage (bucket "capturas") para que la vea cualquier usuario.
export interface CapturaMomento {
  url: string;
  path: string;
  // true = se muestra entera ("Ver completa"); si no, rellena la página.
  completa?: boolean;
}

export interface ClaveRival {
  id: string;
  bloque: BloqueVideo;
  tipo: 'Fortaleza' | 'Debilidad';
  texto: string;
  propuesta?: string;
  etiqueta?: string;
}

export interface Rival {
  id: string;
  nombre: string;
  proximoPartido?: ProximoPartido | null;
  sistemaPrincipal?: string;
  sistemaAlternativo?: string;
  entrenador?: string;
  // Récord del entrenador con este equipo cargado a mano (más allá de los
  // partidos analizados en detalle en el informe).
  entrenadorGanados?: number | null;
  entrenadorEmpatados?: number | null;
  entrenadorPerdidos?: number | null;
  // Notas de contexto sobre el plantel/DT, cargadas a mano, mostradas como
  // viñetas (una por línea) en el informe.
  notasContexto?: string;
  // Nota táctica libre sobre el XI estimado (ej. posibles intercambios de
  // posición entre dos jugadores).
  notaXI?: string;
  reglasTorneo?: TorneoRegla[];
  escudoUrl?: string;
  // Código con el que este rival aparece en la planilla de estadísticas de
  // liga importada (ver LeagueStatsImport), para ubicar su fila ahí.
  codigoLdp?: string;
  // Columnas de la planilla LDP elegidas en el modo "Personalizado" de
  // Gráficos y estadísticas, guardadas para poder mostrar ese mismo radar
  // en el Informe.
  graficoPersonalizado?: string[];
  claves?: ClaveRival[];
  capturas?: Partial<Record<BloqueVideo, CapturaMomento>>;
  // Córners a favor cargados aparte en la pestaña "Balón parado" (ver
  // lib/balonParado.ts). null en un PUT lo borra.
  balonParado?: BalonParadoData | null;
  // XI del próximo partido ajustado a mano cuando el analista no está de
  // acuerdo con el estimado automático (estimateNextXI). Sin definir = usar
  // el estimado; null/[] en un PUT lo borra.
  xiManual?: LineupEntry[] | null;
  // Id (auth.users) de quien creó este rival — siempre puede verlo, incluso
  // si después se restringe con visibleUserIds.
  createdBy?: string;
  // undefined/null = visible para todos. Una lista (incluso vacía = solo el
  // creador) restringe qué otros usuarios además del creador pueden verlo.
  visibleUserIds?: string[] | null;
  createdAt: string;
  updatedAt: string;
}

// Planilla de estadísticas de toda la liga (una fila por equipo + una fila
// "PROMEDIO"), compartida entre todos los rivales — no se guarda por rival.
export interface LeagueStatsImport {
  fileName: string;
  columns: string[];
  rows: Record<string, string | number>[];
  codigoPropio?: string;
  uploadedAt: string;
}

// Planilla de estadísticas INDIVIDUALES de los jugadores de un rival
// puntual (una fila por jugador), a diferencia de LeagueStatsImport que es
// de equipos y compartida entre todos los rivales.
export interface IndividualStatsImport {
  fileName: string;
  columns: string[];
  rows: Record<string, string | number>[];
  uploadedAt: string;
}

export interface AppUser {
  id: string;
  username: string;
}

export interface RivalListItem extends Rival {
  matchCount: number;
  playerCount: number;
}

export interface RivalDetail extends Rival {
  players: Player[];
  matches: Match[];
  individualStats: IndividualStatsImport | null;
}

// --- Balón parado (pestaña "Balón parado", ver lib/balonParado.ts) ---

// Zonas de destino del córner: Corto, 1er palo, Área chica central, 2º palo,
// Punto penal y Rebote. "1er palo" es siempre el palo cercano al lanzamiento.
export type ZonaCorner = 'C' | '1P' | 'ACH' | '2P' | 'PP' | 'R';
// Lado según el equipo que ataca (mirando al arco rival).
export type LadoCorner = 'Izquierda' | 'Derecha';
export type PerfilCorner = 'Abierto' | 'Cerrado';

export interface CornerBP {
  inicio: number; // segundos (Start time del CSV)
  pateador: string;
  zona: ZonaCorner | '';
  // Lo que venía en Notes cuando no es un código reconocido.
  zonaOriginal?: string;
  // Flags tal cual cuando no se pudo leer lado o perfil, y si alguno venía
  // con los dos valores marcados a la vez.
  flagsOriginal?: string;
  ladoDoble?: boolean;
  perfilDoble?: boolean;
  lado: LadoCorner | '';
  perfil: PerfilCorner | '';
  resultado: string;
  // Jugadores que atacaron el área y a qué zona (se cargan a mano en la
  // pestaña Balón parado). Sin definir = todavía no cargado.
  rematadores?: RematadorCorner[];
  // Minuto de juego desde el que rige el tramo del partido (entre cambios)
  // elegido al cargar los rematadores: define quiénes estaban en cancha.
  minutoJuego?: number;
  // Pateador elegido a mano cuando el nombre de Sportscode no coincide con
  // el plantel (p. ej. iniciales "CC"). Tiene prioridad sobre el nombre.
  pateadorId?: string;
}

// Zona a la que ataca el jugador, o 'ATR' si se queda atrás.
export type ZonaRematador = ZonaCorner | 'ATR';

export interface RematadorCorner {
  playerId: string;
  zona: ZonaRematador;
}

export interface BalonParadoArchivo {
  nombre: string; // nombre del archivo subido
  partido: string; // Timeline del CSV (ej. "F27 ULC vs HUA")
  subidoEn: string;
  corners: CornerBP[];
  // Partido cargado al que corresponde, elegido a mano cuando no se pudo
  // deducir solo (ver partidoDeArchivo).
  matchId?: string;
}

export interface BalonParadoData {
  archivos: BalonParadoArchivo[];
}
