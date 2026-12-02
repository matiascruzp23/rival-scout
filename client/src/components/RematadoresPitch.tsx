import type { LadoCorner, Player, ZonaCorner } from '../types';
import { nombreZona } from '../lib/balonParado';
import { groupColor, positionDef } from '../lib/positions';

// Campograma de córner con jugadores ubicados en la zona a la que atacan
// (círculo con el dorsal, apellido y opcionalmente un %). Las zonas son más
// grandes que en el campograma de envíos (CornerZonesPitch) para que quepan
// los jugadores, y tienen tamaño fijo: si no caben, los jugadores de esa zona
// se achican en vez de que la zona invada a las vecinas.
const W = 68;
const FONDO = 3;
const ALTO = 31;
const AREA = { x: (W - 40.32) / 2, w: 40.32, h: 16.5 };
const CHICA = { x: (W - 18.32) / 2, w: 18.32, h: 5.5 };
const ARCO = { x: (W - 7.32) / 2, w: 7.32 };
const PENAL_Y = FONDO + 11;

// Definidas para un córner desde la izquierda (1er palo a la izquierda).
const ZONAS: Record<ZonaCorner, { x: number; y: number; w: number; h: number }> = {
  C: { x: 1.2, y: 6, w: 10.6, h: 11 },
  '1P': { x: 12.6, y: 3.3, w: 13.4, h: 8.6 },
  ACH: { x: 26.6, y: 3.3, w: 14.8, h: 8.6 },
  '2P': { x: 42, y: 3.3, w: 13.4, h: 8.6 },
  PP: { x: 16, y: 12.4, w: 36, h: 8 },
  R: { x: 14, y: 21, w: 40, h: 9.2 },
};
const ORDEN: ZonaCorner[] = ['C', '1P', 'ACH', '2P', 'PP', 'R'];

function rect(z: ZonaCorner, lado: LadoCorner | '') {
  const r = ZONAS[z];
  return lado === 'Derecha' ? { ...r, x: W - r.x - r.w } : r;
}

// Solo el apellido: con la inicial no caben dos jugadores lado a lado.
function apellido(nombre: string) {
  const partes = nombre.trim().split(/\s+/);
  return partes[partes.length - 1];
}

export interface FichaZona {
  player: Player;
  zona: ZonaCorner;
  detalle?: string; // ej. "70%"
}

export interface FichaPateador {
  lado: LadoCorner;
  player: Player;
  detalle?: string;
}

// Tamaño base de una ficha (en metros del campograma).
const COL = 7.2;
const ETIQUETA = 1.9;

function Ficha({ player, detalle, x, y, s }: { player: Player; detalle?: string; x: number; y: number; s: number }) {
  const color = groupColor(positionDef(player.posicion)?.group);
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <circle r={1.55} fill="#ffffff" stroke={color} strokeWidth={0.4} />
      <text y={0.5} textAnchor="middle" fontSize={1.45} fontWeight={700} fill="#0f172a">
        {player.dorsal ?? '·'}
      </text>
      <text y={3} textAnchor="middle" fontSize={1.2} fontWeight={600} fill="#ffffff" stroke="#14532d" strokeWidth={0.3} paintOrder="stroke">
        {apellido(player.nombre)}
      </text>
      {detalle && (
        <text y={4.2} textAnchor="middle" fontSize={1.0} fontWeight={600} fill="#fef3c7" stroke="#14532d" strokeWidth={0.25} paintOrder="stroke">
          {detalle}
        </text>
      )}
    </g>
  );
}

export function RematadoresPitch({
  fichas,
  lado,
  zonaEnvio,
  pateadores = [],
  titulo,
  subtitulo,
}: {
  fichas: FichaZona[];
  lado: LadoCorner | '';
  // Zona a la que fue el envío (se resalta).
  zonaEnvio?: ZonaCorner | '';
  // Pateador junto a cada esquina (en la vista total, uno por lado).
  pateadores?: FichaPateador[];
  titulo?: string;
  subtitulo?: string;
}) {
  const arcDx = Math.sqrt(9.15 ** 2 - (FONDO + AREA.h - PENAL_Y) ** 2);
  // Alto de una ficha: círculo (radio 1,55) + apellido (+ % debajo).
  const fila = fichas.some((f) => f.detalle) ? 6.1 : 4.9;

  // Mayor escala (≤ 1) con que caben n fichas en la zona, probando 1, 2, …
  // filas.
  const acomodo = (n: number, w: number, h: number) => {
    let mejor = { s: 0, porFila: n, filas: 1 };
    for (let filas = 1; filas <= Math.max(1, n); filas++) {
      const porFila = Math.ceil(n / filas);
      const s = Math.min(1, (w - 0.6) / (porFila * COL), (h - ETIQUETA - 0.2) / (filas * fila));
      if (s > mejor.s) mejor = { s, porFila, filas };
    }
    return mejor;
  };

  return (
    <figure className="m-0">
      {(titulo || subtitulo) && (
        <figcaption className="flex items-baseline justify-between gap-2 mb-1.5">
          {titulo && <span className="font-semibold text-slate-800 text-sm">{titulo}</span>}
          {subtitulo && <span className="text-xs text-slate-500 text-right">{subtitulo}</span>}
        </figcaption>
      )}
      <svg
        viewBox={`-1 -1.5 ${W + 2} ${ALTO + 2.5}`}
        style={{ width: '100%', height: 'auto', display: 'block', background: 'linear-gradient(#1f7a3d, #1a6b35)', borderRadius: 8 }}
        role="img"
        aria-label={titulo ?? 'Rematadores por zona'}
      >
        <g stroke="#ffffff" strokeOpacity={0.45} fill="none" strokeWidth={0.3}>
          <rect x={0} y={FONDO} width={W} height={ALTO - FONDO} />
          <rect x={AREA.x} y={FONDO} width={AREA.w} height={AREA.h} />
          <rect x={CHICA.x} y={FONDO} width={CHICA.w} height={CHICA.h} />
          <path d={`M ${W / 2 - arcDx},${FONDO + AREA.h} A 9.15,9.15 0 0 0 ${W / 2 + arcDx},${FONDO + AREA.h}`} />
        </g>
        <rect x={ARCO.x} y={FONDO - 1.6} width={ARCO.w} height={1.6} fill="#ffffff" fillOpacity={0.85} />

        {ORDEN.map((z) => {
          const r = rect(z, lado);
          const enZona = fichas.filter((f) => f.zona === z);
          const { s, porFila } = acomodo(enZona.length, r.w, r.h);
          const envio = zonaEnvio === z;
          const altoContenido = Math.ceil(enZona.length / porFila) * fila * s;
          const y0 = r.y + ETIQUETA + Math.max(0, (r.h - ETIQUETA - 0.2 - altoContenido) / 2) + 1.55 * s;
          return (
            <g key={z}>
              <rect
                x={r.x}
                y={r.y}
                width={r.w}
                height={r.h}
                rx={0.5}
                fill={envio ? '#fcd34d' : '#ffffff'}
                fillOpacity={envio ? 0.35 : 0.07}
                stroke="#fef3c7"
                strokeOpacity={0.9}
                strokeWidth={0.22}
                strokeDasharray="0.8 0.5"
              />
              <text x={r.x + 0.6} y={r.y + 1.45} fontSize={1.2} fontWeight={700} fill="#ffffff" fillOpacity={0.9} style={{ textTransform: 'uppercase' }}>
                {nombreZona(z)}
              </text>
              {enZona.map((f, i) => {
                const filaI = Math.floor(i / porFila);
                const enEstaFila = Math.min(porFila, enZona.length - filaI * porFila);
                const cx = r.x + r.w / 2 + ((i % porFila) - (enEstaFila - 1) / 2) * COL * s;
                const cy = y0 + filaI * fila * s;
                return <Ficha key={f.player.id} player={f.player} detalle={f.detalle} x={cx} y={cy} s={s} />;
              })}
            </g>
          );
        })}

        {lado && (
          <g transform={`translate(${lado === 'Derecha' ? W - 1.1 : 1.1} ${FONDO + 0.1})`}>
            <circle r={1.15} fill="#ffffff" stroke="#0f172a" strokeWidth={0.18} />
            <path d="M 0,-0.5 L 0.48,-0.15 L 0.3,0.4 L -0.3,0.4 L -0.48,-0.15 Z" fill="#0f172a" />
          </g>
        )}

        {/* Pateador junto a su esquina, por fuera de la línea de fondo. */}
        {pateadores.map((p) => {
          const izq = p.lado === 'Izquierda';
          const x = izq ? 4 : W - 4;
          const color = groupColor(positionDef(p.player.posicion)?.group);
          return (
            <g key={p.lado} transform={`translate(${x} 0.9)`}>
              <circle r={1.3} fill="#fef3c7" stroke={color} strokeWidth={0.35} />
              <text y={0.45} textAnchor="middle" fontSize={1.25} fontWeight={700} fill="#0f172a">
                {p.player.dorsal ?? '·'}
              </text>
              <text
                x={izq ? 1.9 : -1.9}
                y={0.45}
                textAnchor={izq ? 'start' : 'end'}
                fontSize={1.15}
                fontWeight={600}
                fill="#ffffff"
                stroke="#14532d"
                strokeWidth={0.28}
                paintOrder="stroke"
              >
                {izq ? `Patea ${apellido(p.player.nombre)}${p.detalle ? ` · ${p.detalle}` : ''}` : `${p.detalle ? `${p.detalle} · ` : ''}Patea ${apellido(p.player.nombre)}`}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
