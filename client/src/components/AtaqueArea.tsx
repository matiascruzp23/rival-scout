import { useMemo, useState } from 'react';
import type { BalonParadoArchivo, CornerBP, LadoCorner, Match, PerfilCorner, Player, RematadorCorner, ZonaCorner, ZonaRematador } from '../types';
import { Modal } from './Modal';
import { RematadoresPitch, type FichaZona } from './RematadoresPitch';
import {
  ZONAS_CORNER,
  conRematadores,
  pateosPorJugador,
  resumenRematadores,
  jugadorDelPateador,
  pateadorDelCorner,
  zonaEnEscenario,
  atrasHabituales,
  minuto,
  nombreZona,
  nombreZonaRematador,
  partidoDeArchivo,
  rematadoresPrevios,
  tramoDelCorner,
  tramosPartido,
  type CornerConPartido,
  type FilaRematador,
} from '../lib/balonParado';
import { positionDef, positionOrderIndex } from '../lib/positions';

const OPCIONES: { zona: ZonaRematador; corto: string; nombre: string }[] = [
  ...ZONAS_CORNER.map((z) => ({ zona: z.codigo as ZonaRematador, corto: z.codigo, nombre: z.nombre })),
  { zona: 'ATR', corto: 'Atrás', nombre: 'Se queda atrás' },
];

function describirCorner(c: CornerConPartido) {
  return [
    c.partido,
    minuto(c.inicio) === '–' ? null : `${minuto(c.inicio)} del video`,
    c.pateador || null,
    [c.lado, c.perfil?.toLowerCase()].filter(Boolean).join(' ') || null,
    c.zona ? `envío al ${nombreZona(c.zona).toLowerCase()}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

const esArquero = (p: Player) => positionDef(p.posicion)?.group === 'POR';
const ordenPosicion = (a: Player, b: Player) =>
  positionOrderIndex(a.posicion) - positionOrderIndex(b.posicion) || a.nombre.localeCompare(b.nombre, 'es');

export interface ExtraGuardado {
  matchId?: string; // partido elegido a mano para el archivo del córner
  minutoJuego?: number; // inicio del tramo elegido
  // Pateador elegido a mano ('' = volver al del CSV). Se aplica a todos los
  // córners con el mismo nombre de Sportscode.
  pateadorId?: string;
}

// Editor de rematadores, córner por córner. Cruza el córner con el partido
// cargado para mostrar primero a los que estaban en cancha (según el tramo
// entre cambios). Cada córner sin cargar parte del anterior (las rutinas se
// repiten), sin los que ya no están en cancha.
export function RematadoresModal({
  corners,
  archivos,
  matches,
  inicial,
  players,
  onGuardar,
  onClose,
}: {
  corners: CornerConPartido[];
  archivos: BalonParadoArchivo[];
  matches: Match[];
  inicial: number;
  players: Player[];
  onGuardar: (corner: CornerConPartido, rematadores: RematadorCorner[], extra: ExtraGuardado) => Promise<void>;
  onClose: () => void;
}) {
  // Partido elegido a mano en esta sesión del editor, por archivo (todavía no
  // guardado hasta que se guarda un córner de ese archivo).
  const [matchElegido, setMatchElegido] = useState<Record<number, string>>({});
  const contexto = (j: number, tramoForzado?: number) => {
    const c = corners[j];
    const archivo = archivos[c.archivo];
    const elegido = matchElegido[c.archivo];
    const match = elegido ? matches.find((m) => m.id === elegido) ?? null : archivo ? partidoDeArchivo(archivo, matches) : null;
    const tramos = match ? tramosPartido(match, players) : [];
    const auto = match ? tramoDelCorner(tramos, c) : { indice: 0, estimado: true };
    const tramo = tramoForzado ?? auto.indice;
    return { match, tramos, tramo, estimado: tramoForzado == null && auto.estimado, enCancha: new Set(tramos[tramo]?.enCancha ?? []) };
  };
  const draftInicial = (j: number, recienGuardados?: RematadorCorner[]) => {
    const c = corners[j];
    if (c.rematadores?.length) return new Map(c.rematadores.map((r) => [r.playerId, r.zona]));
    const base = recienGuardados?.length && j === i + 1 ? recienGuardados : rematadoresPrevios(corners, j)?.rematadores ?? [];
    const { match, enCancha } = contexto(j);
    const pateador = pateadorDe(j);
    // Sin los que no estaban en cancha en este córner ni el que lo patea.
    return new Map(
      base.filter((r) => (!match || enCancha.has(r.playerId)) && r.playerId !== pateador?.id).map((r) => [r.playerId, r.zona]),
    );
  };

  // Pateadores elegidos a mano en esta sesión del editor, por nombre de
  // Sportscode (los córners que llegan por props no se refrescan hasta
  // cerrar). Clave '#índice' para córners sin nombre.
  const [asignados, setAsignados] = useState<Record<string, string>>({});
  const claveNombre = (j: number) => corners[j].pateador || `#${j}`;
  const pateadorDe = (j: number) => {
    const elegido = asignados[claveNombre(j)];
    if (elegido != null) return elegido ? players.find((p) => p.id === elegido) ?? null : jugadorDelPateador(corners[j].pateador, players);
    return pateadorDelCorner(players)(corners[j]);
  };
  const [i, setI] = useState(inicial);
  const [tramoForzado, setTramoForzado] = useState<number | undefined>(undefined);
  const corner = corners[i];
  const pateador = pateadorDe(i);
  const ctx = contexto(i, tramoForzado);
  const previo = useMemo(() => rematadoresPrevios(corners, i), [corners, i]);
  const copiado = !corner.rematadores?.length && !!previo;
  const [draft, setDraft] = useState<Map<string, ZonaRematador>>(() => draftInicial(inicial));
  const [buscar, setBuscar] = useState('');
  const [verResto, setVerResto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const irA = (j: number, recienGuardados?: RematadorCorner[]) => {
    setDraft(draftInicial(j, recienGuardados));
    setTramoForzado(undefined);
    setI(j);
    setError('');
    setBuscar('');
  };

  const q = buscar.trim().toLowerCase();
  const coincide = (p: Player) => !q || p.nombre.toLowerCase().includes(q) || String(p.dorsal ?? '') === q;
  const enCancha = ctx.match ? players.filter((p) => ctx.enCancha.has(p.id)).sort(ordenPosicion) : [];
  const resto = players.filter((p) => !ctx.enCancha.has(p.id)).sort(ordenPosicion);
  // El resto del plantel se muestra si no hay partido, al buscar, si se pidió
  // o si hay alguien marcado que no estaba en cancha.
  const mostrarResto = !ctx.match || !!q || verResto || resto.some((p) => draft.has(p.id));

  const fichas: FichaZona[] = [...draft]
    .filter(([, zona]) => zona !== 'ATR')
    .map(([id, zona]) => ({ player: players.find((p) => p.id === id)!, zona: zona as ZonaCorner }))
    .filter((f) => f.player);
  const suben = fichas.length;
  const atras = [...draft.values()].filter((z) => z === 'ATR').length;

  const toggle = (id: string, zona: ZonaRematador) =>
    setDraft((d) => {
      const n = new Map(d);
      if (n.get(id) === zona) n.delete(id);
      else n.set(id, zona);
      return n;
    });
  const restoAtras = () =>
    setDraft((d) => {
      const n = new Map(d);
      for (const p of enCancha) if (!n.has(p.id) && !esArquero(p) && p.id !== pateador?.id) n.set(p.id, 'ATR');
      return n;
    });

  async function guardar(siguiente: boolean) {
    setGuardando(true);
    setError('');
    try {
      const lista = [...draft].map(([playerId, zona]) => ({ playerId, zona }));
      await onGuardar(corner, lista, {
        pateadorId: asignados[claveNombre(i)],
        matchId: matchElegido[corner.archivo],
        minutoJuego: ctx.match && !ctx.estimado ? ctx.tramos[ctx.tramo].desde : corner.minutoJuego,
      });
      if (siguiente && i < corners.length - 1) irA(i + 1, lista);
      else if (siguiente) onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  }

  const cargados = corners.filter((c) => c.rematadores?.length).length;

  const filaJugador = (p: Player) => {
    const zona = draft.get(p.id);
    const patea = p.id === pateador?.id;
    return (
      <tr key={p.id} className={patea ? 'bg-amber-50' : zona ? (zona === 'ATR' ? 'bg-slate-50' : 'bg-emerald-50') : ''}>
        <td className="w-8 text-right text-slate-500">{p.dorsal ?? ''}</td>
        <td>
          {p.nombre}
          <span className="block sm:inline text-xs text-slate-400 sm:ml-1.5">
            {p.posicion}
            {p.estatura ? ` · ${p.estatura.toFixed(2).replace('.', ',')} m` : ''}
          </span>
        </td>
        <td className="text-right whitespace-nowrap w-0">
          {patea ? (
            <span className="badge bg-amber-100 text-amber-800">Patea el córner</span>
          ) : (
            OPCIONES.map((o) => (
            <button
              key={o.zona}
              type="button"
              title={o.nombre}
              onClick={() => toggle(p.id, o.zona)}
              className={`ml-1 px-1.5 py-0.5 text-xs rounded border ${o.zona === 'ATR' ? 'ml-2' : ''} ${
                zona === o.zona
                  ? o.zona === 'ATR'
                    ? 'bg-slate-600 border-slate-600 text-white'
                    : 'bg-emerald-700 border-emerald-700 text-white'
                  : 'border-slate-200 text-slate-500 hover:bg-slate-100'
              }`}
            >
              {o.corto}
            </button>
          ))
          )}
        </td>
      </tr>
    );
  };

  return (
    <Modal title="Rematadores del córner" onClose={onClose} wide>
      <div className="flex items-baseline justify-between gap-3 mb-1">
        <p className="text-sm font-medium text-slate-800">{describirCorner(corner)}</p>
        <span className="text-xs text-slate-500 whitespace-nowrap">
          Córner {i + 1} de {corners.length} · {cargados} cargados
        </span>
      </div>
      {copiado ? (
        <p className="text-xs text-amber-700 mb-2">
          Sin cargar: se copiaron los rematadores de {previo!.desde.partido}
          {minuto(previo!.desde.inicio) === '–' ? '' : ` · ${minuto(previo!.desde.inicio)}`}
          {ctx.match ? ' (sin los que no estaban en cancha)' : ''}. Ajusta lo que cambió y guarda.
        </p>
      ) : (
        <p className="text-xs text-slate-400 mb-2">
          {corner.rematadores?.length ? 'Ya cargado.' : 'Sin cargar.'} Click en la zona de cada jugador (otro click la quita).
        </p>
      )}

      {(() => {
        const automatico = corner.pateador ? jugadorDelPateador(corner.pateador, players) : null;
        const manual = asignados[claveNombre(i)] ?? corner.pateadorId ?? '';
        const sinCoincidir = !automatico;
        return (
          <div className={`flex flex-wrap items-center gap-2 mb-2 text-sm ${sinCoincidir && !manual ? 'text-amber-700' : 'text-slate-600'}`}>
            <span>
              Pateador{corner.pateador ? ` en Sportscode: "${corner.pateador}"` : ': sin dato en Sportscode'}
              {sinCoincidir && !manual ? ' (no coincide con el plantel) →' : ' →'}
            </span>
            <select
              className="input w-auto py-1"
              value={manual}
              onChange={(e) => {
                const id = e.target.value;
                setAsignados((a) => ({ ...a, [claveNombre(i)]: id }));
                setDraft((d) => {
                  const n = new Map(d);
                  if (id) n.delete(id);
                  return n;
                });
              }}
            >
              <option value="">{automatico ? `${automatico.nombre} (según Sportscode)` : 'Elegir pateador…'}</option>
              {[...players].sort(ordenPosicion).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.dorsal != null ? `${p.dorsal} · ` : ''}
                  {p.nombre}
                </option>
              ))}
            </select>
            {manual && corner.pateador && (
              <span className="text-xs text-slate-400">Se aplica a todos los córners con "{corner.pateador}".</span>
            )}
          </div>
        );
      })()}
      {/* Partido y tramo: definen quiénes estaban en cancha. */}
      <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 mb-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-500">Partido:</span>
          <select
            className="input w-auto py-1"
            value={ctx.match?.id ?? ''}
            onChange={(e) => {
              setMatchElegido((m) => ({ ...m, [corner.archivo]: e.target.value }));
              setTramoForzado(undefined);
            }}
          >
            <option value="">{ctx.match ? '' : 'Sin cruzar (elige el partido)'}</option>
            {[...matches]
              .sort((a, b) => b.fecha.localeCompare(a.fecha))
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fecha} · {m.jornada || m.competencia} · vs {m.oponente}
                </option>
              ))}
          </select>
        </div>
        {ctx.match && ctx.tramos.length > 0 && (
          <div className="mt-2">
            <div className="flex flex-wrap gap-1">
              {ctx.tramos.map((t, ti) => (
                <button
                  key={ti}
                  type="button"
                  onClick={() => setTramoForzado(ti)}
                  title={t.cambios.join(' · ') || 'XI inicial'}
                  className={`px-2 py-0.5 text-xs rounded border ${
                    ti === ctx.tramo ? 'bg-emerald-700 border-emerald-700 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {t.desde}'–{t.hasta != null ? `${t.hasta}'` : 'fin'}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {ctx.tramos[ctx.tramo].cambios.length ? `Desde el ${ctx.tramos[ctx.tramo].desde}': ${ctx.tramos[ctx.tramo].cambios.join(' · ')}` : 'XI inicial'}
              {ctx.estimado && (
                <span className="text-amber-700">
                  {' '}
                  · tramo {corner.inicio > 0 ? 'estimado por el minuto del video' : 'sin tiempo en el CSV'}: confírmalo
                </span>
              )}
            </p>
          </div>
        )}
      </div>

      <div className="max-w-xl mx-auto mb-3">
        <RematadoresPitch
          fichas={fichas}
          lado={corner.lado}
          zonaEnvio={corner.zona}
          pateadores={pateador && corner.lado ? [{ lado: corner.lado, player: pateador }] : []}
        />
      </div>

      <div className="flex gap-2 mb-2">
        <input
          className="input"
          placeholder="Buscar jugador por nombre o dorsal…"
          value={buscar}
          onChange={(e) => setBuscar(e.target.value)}
        />
        {ctx.match && (
          <button type="button" className="btn-secondary whitespace-nowrap" onClick={restoAtras} title="Marca como Atrás a los de cancha sin zona (salvo el arquero)">
            Resto atrás
          </button>
        )}
      </div>
      <div className="max-h-80 overflow-y-auto border border-slate-200 rounded-md">
        <table className="w-full text-sm">
          <tbody>
            {ctx.match && (
              <tr>
                <td colSpan={3} className="bg-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  En cancha ({enCancha.length})
                </td>
              </tr>
            )}
            {enCancha.filter(coincide).map(filaJugador)}
            {ctx.match && !mostrarResto && (
              <tr>
                <td colSpan={3}>
                  <button type="button" className="text-xs text-emerald-700 hover:underline" onClick={() => setVerResto(true)}>
                    Ver resto del plantel ({resto.length})
                  </button>
                </td>
              </tr>
            )}
            {mostrarResto && ctx.match && (
              <tr>
                <td colSpan={3} className="bg-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Resto del plantel
                </td>
              </tr>
            )}
            {mostrarResto && resto.filter(coincide).map(filaJugador)}
          </tbody>
        </table>
      </div>

      {error && <p className="mt-2 text-sm text-red-700">No se pudo guardar: {error}</p>}
      <div className="flex flex-wrap items-center gap-2 mt-3">
        <button type="button" className="btn-secondary" disabled={i === 0 || guardando} onClick={() => irA(i - 1)}>
          ← Anterior
        </button>
        <button type="button" className="btn-secondary" disabled={i === corners.length - 1 || guardando} onClick={() => irA(i + 1)}>
          Siguiente →
        </button>
        <button type="button" className="text-sm text-slate-500 hover:underline" onClick={() => setDraft(new Map())}>
          Vaciar
        </button>
        <span className="ml-auto text-xs text-slate-500">
          {suben} suben · {atras} atrás
        </span>
        <button type="button" className="btn-secondary" disabled={guardando} onClick={() => guardar(false)}>
          Guardar
        </button>
        <button type="button" className="btn-primary" disabled={guardando} onClick={() => guardar(true)}>
          {guardando ? 'Guardando…' : i === corners.length - 1 ? 'Guardar y cerrar' : 'Guardar y siguiente'}
        </button>
      </div>
    </Modal>
  );
}

// Tabla por jugador: zona habitual (o si se queda atrás), alternativa,
// reparto por zona y cuántos córners pateó. Compacta para que entre sin
// scroll horizontal (el % va bajo cada cantidad).
export function TablaRematadores({ corners, players, xiIds }: { corners: CornerBP[]; players: Player[]; xiIds?: Set<string> }) {
  const filas = resumenRematadores(conRematadores(corners), players);
  const pateos = pateosPorJugador(corners, players);
  // Los que patean pero no tienen registros de rematador también van.
  const soloPatean = [...pateos.keys()]
    .filter((id) => !filas.some((f) => f.player.id === id))
    .map((id) => players.find((p) => p.id === id)!)
    .filter(Boolean);
  type Fila = { player: Player; f?: FilaRematador };
  const todas: Fila[] = [...filas.map((f) => ({ player: f.player, f })), ...soloPatean.map((player) => ({ player }))];
  // Primero los del XI, después el resto (cada grupo en el orden de filas).
  const ordenadas = xiIds ? [...todas.filter((x) => xiIds.has(x.player.id)), ...todas.filter((x) => !xiIds.has(x.player.id))] : todas;

  const vacio = <span className="text-slate-300">–</span>;
  const celda = (n: number, base: number, destacada: boolean) =>
    n === 0 ? (
      vacio
    ) : (
      <span className={destacada ? 'font-semibold text-emerald-800' : ''}>
        {n}
        <span className="block text-[10px] leading-tight text-slate-400 font-normal">{Math.round((n / base) * 100)}%</span>
      </span>
    );
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm [&_th]:px-1.5 [&_td]:px-1.5 [&_th]:align-bottom">
        <thead>
          <tr>
            <th className="text-left">Jugador</th>
            <th className="text-center">Est.</th>
            {xiIds && <th className="text-center">XI</th>}
            <th className="text-center">Córners</th>
            <th className="text-left">Habitual</th>
            {ZONAS_CORNER.map((z) => (
              <th key={z.codigo} className="text-center">
                {z.nombre}
              </th>
            ))}
            <th className="text-center">Atrás</th>
            <th className="text-center border-l border-slate-200">Patea</th>
          </tr>
        </thead>
        <tbody>
          {ordenadas.map(({ player, f }) => (
            <tr key={player.id}>
              <td>
                {player.dorsal != null && <span className="text-slate-400 mr-1">{player.dorsal}</span>}
                {player.nombre}
              </td>
              <td className="text-center whitespace-nowrap">{player.estatura ? player.estatura.toFixed(2).replace('.', ',') : vacio}</td>
              {xiIds && <td className="text-center">{xiIds.has(player.id) ? '✓' : vacio}</td>}
              <td className="text-center">{f ? f.n : vacio}</td>
              <td>
                {f ? (
                  <>
                    <span className="whitespace-nowrap">
                      {nombreZonaRematador(f.habitual)} ({f.pHabitual}%)
                    </span>
                    {f.opciones[1] && (
                      <span className="block text-xs text-slate-400 whitespace-nowrap">
                        alt. {nombreZonaRematador(f.opciones[1].zona).toLowerCase()} ({f.opciones[1].p}%)
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-slate-400">Solo patea</span>
                )}
              </td>
              {ZONAS_CORNER.map((z) => (
                <td key={z.codigo} className="text-center">
                  {f ? celda(f.conteo[z.codigo], f.n, f.habitual === z.codigo) : vacio}
                </td>
              ))}
              <td className="text-center">{f ? celda(f.atras, f.n, f.habitual === 'ATR') : vacio}</td>
              <td className="text-center border-l border-slate-100">{pateos.get(player.id) || vacio}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const pateadoresDe = pateadorDelCorner;

function masComun<T>(items: T[], clave: (t: T) => string): T | undefined {
  const n = new Map<string, { t: T; n: number }>();
  for (const t of items) {
    const k = clave(t);
    const e = n.get(k) ?? { t, n: 0 };
    e.n++;
    n.set(k, e);
  }
  return [...n.values()].sort((a, b) => b.n - a.n)[0]?.t;
}

const apellidoDe = (p: Player) => p.nombre.trim().split(/\s+/).slice(-1)[0];

// Un campograma por perfil (abierto / cerrado). Sin filtros se usa lo más
// común de ese perfil: el lado desde donde más se patea y el pateador del XI
// que más lo patea. Con filtros, el lado y/o pateador elegidos.
function PanelPerfil({
  perfil,
  corners,
  players,
  xiIds,
  xiManual,
  lado: ladoFiltro,
  pateadorId,
}: {
  perfil: PerfilCorner;
  corners: CornerBP[];
  players: Player[];
  xiIds: Set<string>;
  xiManual?: boolean;
  lado: LadoCorner | '';
  pateadorId: string;
}) {
  const pateadorDe = pateadoresDe(players);
  // Córners de este perfil (con o sin rematadores) para elegir lado y pateador.
  const delPerfil = corners.filter(
    (c) => c.perfil === perfil && c.lado && (!pateadorId || pateadorDe(c)?.id === pateadorId),
  );
  const lado = ladoFiltro || (masComun(delPerfil, (c) => c.lado)?.lado as LadoCorner | undefined);
  const delLado = delPerfil.filter((c) => c.lado === lado);
  const pateador = pateadorId
    ? players.find((p) => p.id === pateadorId)
    : masComun(
        delLado.map(pateadorDe).filter((p): p is Player => !!p && xiIds.has(p.id)),
        (p) => p.id,
      ) ?? masComun(delLado.map(pateadorDe).filter((p): p is Player => !!p), (p) => p.id);
  const titulo = `${perfil}${lado ? ` · desde la ${lado.toLowerCase()}` : ''}`;

  if (!lado || delLado.length === 0) {
    return (
      <div>
        <p className="font-semibold text-slate-800 text-sm mb-1.5">{titulo}</p>
        <p className="text-sm text-slate-400">
          Sin córners {perfil.toLowerCase()}s{ladoFiltro ? ` desde la ${ladoFiltro.toLowerCase()}` : ''}
          {pateadorId && pateador ? ` de ${pateador.nombre}` : ''}.
        </p>
      </div>
    );
  }

  // Rematadores: si se eligió pateador, solo sus córners (los equipos ajustan
  // la rutina según quién patea); si no, todos.
  const cargados = conRematadores(corners).filter((c) => !pateadorId || pateadorDe(c)?.id === pateadorId);
  const xi = players.filter((p) => xiIds.has(p.id) && p.id !== pateador?.id && !esArquero(p));
  const lugares = xi.map((p) => ({ player: p, z: zonaEnEscenario(cargados, p.id, lado, perfil) }));
  // Cada jugador va a su zona más frecuente, pero eso por separado puede
  // dejar a todos arriba. Si el rival suele dejar k jugadores de campo
  // atrás, se completan con los del XI que más veces se quedaron atrás.
  const habitual = atrasHabituales(cargados, players, lado, perfil);
  const porMinimo = new Set<string>();
  const faltan = (habitual?.k ?? 0) - lugares.filter((l) => l.z?.zona === 'ATR').length;
  if (faltan > 0) {
    lugares
      .filter((l) => l.z && l.z.zona !== 'ATR' && l.z.atras > 0)
      .sort((a, b) => b.z!.atras / b.z!.total - a.z!.atras / a.z!.total || b.z!.atras - a.z!.atras)
      .slice(0, faltan)
      .forEach((l) => porMinimo.add(l.player.id));
  }
  const vaAtras = (l: (typeof lugares)[number]) => l.z?.zona === 'ATR' || porMinimo.has(l.player.id);
  const suben = lugares.filter((l) => l.z && !vaAtras(l));
  const quedan = lugares.filter(vaAtras);
  const sinRegistro = lugares.filter((l) => !l.z);
  const faltanSinCandidato = Math.max(0, faltan - porMinimo.size);
  const general = suben.some((l) => l.z!.nivel !== 'escenario');
  const fichas: FichaZona[] = suben.map((l) => ({
    player: l.player,
    zona: l.z!.zona as ZonaCorner,
    detalle: `${Math.round((l.z!.n / l.z!.total) * 100)}%${l.z!.nivel === 'escenario' ? '' : '*'}`,
  }));
  const conRem = cargados.filter((c) => c.lado === lado && c.perfil === perfil).length;
  const pateadorFueraXI = pateador && !xiIds.has(pateador.id);

  return (
    <div>
      <RematadoresPitch
        fichas={fichas}
        lado={lado}
        pateadores={pateador ? [{ lado, player: pateador }] : []}
        titulo={titulo}
        subtitulo={`${delLado.length} córners${pateador ? ` · patea ${apellidoDe(pateador)}` : ''} · ${conRem} con rematadores`}
      />
      <div className="mt-2 space-y-1 text-xs">
        {pateadorFueraXI && (
          <p className="text-amber-700">
            {pateador!.nombre} no está en el XI {xiManual ? 'ajustado' : 'estimado'}: se dibuja igual, con el XI completo en el área.
          </p>
        )}
        {general && (
          <p className="text-slate-500">
            * Con menos de 2 registros en este lado y perfil: se usa lo que hace con el mismo perfil o, si tampoco hay, en general.
          </p>
        )}
        {quedan.length > 0 && (
          <p className="text-slate-600">
            Se quedan atrás:{' '}
            {quedan
              .map((l) => `${l.player.nombre} (${Math.round((l.z!.atras / l.z!.total) * 100)}%${porMinimo.has(l.player.id) ? '†' : ''})`)
              .join(' · ')}
          </p>
        )}
        {habitual && (
          <p className="text-slate-500">
            El rival deja{' '}
            {habitual.mediana !== habitual.k
              ? `entre ${habitual.k - 1} y ${habitual.k} jugadores (se usa ${habitual.k})`
              : habitual.k === 1
                ? '1 jugador'
                : `${habitual.k} jugadores`}{' '}
            de campo atrás (mediana de {habitual.n} córners{habitual.nivel === 'escenario' ? ' de este lado y perfil' : ''}, sin arquero ni
            pateador).
            {porMinimo.size > 0 && ' † Su zona más frecuente es otra, pero es quien más veces se queda atrás del XI y completa ese mínimo.'}
            {faltanSinCandidato > 0 && ` Faltan ${faltanSinCandidato}: nadie más del XI tiene registros quedándose atrás.`}
          </p>
        )}
        {sinRegistro.length > 0 && <p className="text-slate-500">Del XI sin registros: {sinRegistro.map((l) => l.player.nombre).join(' · ')}</p>}
      </div>
    </div>
  );
}

// Ataque al área con el XI: dos campogramas (abierto y cerrado) con lo más
// común, y filtros de lado y pateador para ver otra alternativa.
export function AtaqueAreaXI({
  corners,
  players,
  xiIds,
  xiManual,
  filtros = true,
}: {
  corners: CornerBP[];
  players: Player[];
  xiIds: Set<string>;
  xiManual?: boolean;
  // En el Informe se muestra solo lo más común, sin filtros.
  filtros?: boolean;
}) {
  const [lado, setLado] = useState<LadoCorner | ''>('');
  const [pateadorId, setPateadorId] = useState('');
  const pateadores = useMemo(() => {
    const pateadorDe = pateadoresDe(players);
    const n = new Map<string, { player: Player; n: number }>();
    for (const c of corners) {
      const p = pateadorDe(c);
      if (!p) continue;
      const e = n.get(p.id) ?? { player: p, n: 0 };
      e.n++;
      n.set(p.id, e);
    }
    return [...n.values()].sort((a, b) => b.n - a.n);
  }, [corners, players]);

  const boton = (activo: boolean) =>
    `px-3 py-1.5 text-sm border-l first:border-l-0 border-slate-200 ${activo ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:bg-slate-50'}`;

  return (
    <div>
      {filtros && (
        <div className="flex flex-wrap items-center gap-3 mb-3">
          <div className="inline-flex rounded-md border border-slate-200 bg-white overflow-hidden">
            {(
              [
                ['', 'Lado más común'],
                ['Izquierda', 'Izquierda'],
                ['Derecha', 'Derecha'],
              ] as const
            ).map(([v, label]) => (
              <button key={v} type="button" className={boton(lado === v)} onClick={() => setLado(v)}>
                {label}
              </button>
            ))}
          </div>
          <select className="input w-auto" value={pateadorId} onChange={(e) => setPateadorId(e.target.value)}>
            <option value="">Pateador más común del XI</option>
            {pateadores.map(({ player, n }) => (
              <option key={player.id} value={player.id}>
                {player.nombre} ({n}){xiIds.has(player.id) ? '' : ' · no está en el XI'}
              </option>
            ))}
          </select>
          {(lado || pateadorId) && (
            <button
              type="button"
              className="text-sm text-emerald-700 hover:underline"
              onClick={() => {
                setLado('');
                setPateadorId('');
              }}
            >
              Volver a lo más común
            </button>
          )}
        </div>
      )}
      <div className="grid md:grid-cols-2 gap-5 items-start">
        {(['Abierto', 'Cerrado'] as const).map((perfil) => (
          <PanelPerfil
            key={perfil}
            perfil={perfil}
            corners={corners}
            players={players}
            xiIds={xiIds}
            xiManual={xiManual}
            lado={lado}
            pateadorId={pateadorId}
          />
        ))}
      </div>
    </div>
  );
}
