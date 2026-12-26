import { useLingui } from "@lingui/react/macro";
import type { GroupQuality } from "@parfocal/api-client";
import {
  type CurvePoint,
  cutoffText,
  isRegion,
  precisionPoints,
  sensitivityPoints,
  stepOf,
  steps,
} from "./ai-scores.ts";

const blue = "#1d5fd1";
const ink = "#111111";
const soft = "#cccccc";
const width = 532;
const height = 232;
const left = 34;
const span = 400;
const columnsTop = 20;
const columnsBase = 96;
const linesTop = 116;
const linesBase = 206;
const nameGap = 13;
const roomTop = 4;
const labelRoom = 14;

const inset = 10;
const nameRoom = 50;

const edgesOf = (group: GroupQuality) =>
  [...group.bands.map((band) => band.lowest * steps), steps].sort((a, b) => a - b);

function scaleOf(edges: readonly number[]) {
  const wide = (span - 2 * inset) / (edges.length - 1);
  return (step: number) => {
    const above = edges.findIndex((edge) => edge > step);
    const at = above === -1 ? edges.length - 2 : Math.max(0, above - 1);
    const from = edges[at] ?? 0;
    const into = (step - from) / ((edges[at + 1] ?? steps) - from);
    return left + inset + wide * (at + into);
  };
}
const yOf = (value: number) => linesBase - (linesBase - linesTop) * value;

function labelX(middle: number, line: number): number {
  if (Math.abs(middle - line) >= labelRoom) return middle;
  return middle >= line ? line + labelRoom : line - labelRoom;
}

type Line = { name: string; ink: string; dash?: string; points: CurvePoint[] };

function endsOf(lines: Line[], xOf: (step: number) => number, cut: number) {
  const ends = lines
    .flatMap((line) => {
      const last = line.points.at(-1);
      if (!last) return [];
      const end = xOf(last.step);
      const crossed = end - 2 < cut && cut < end + nameRoom;
      return [{ ...line, x: crossed ? left + span : end, y: yOf(last.value) }];
    })
    .sort((a, b) => a.y - b.y);
  const [upper, lower] = ends;
  if (upper && lower && lower.y - upper.y < nameGap) {
    const middle = Math.min((upper.y + lower.y) / 2, linesBase - nameGap / 2);
    upper.y = middle - nameGap / 2;
    lower.y = middle + nameGap / 2;
  }
  return ends;
}

export function ScorePicture({ group, cutoff }: { group: GroupQuality; cutoff: number }) {
  const { t } = useLingui();
  const at = stepOf(cutoff);
  const edges = edgesOf(group);
  const xOf = scaleOf(edges);
  const cut = xOf(at);
  const hatch = `wrong-${group.kind}`;
  const most = Math.max(1, ...group.bands.map((band) => band.judged));
  const tall = (columnsBase - columnsTop) / most;
  const lines: Line[] = [
    { name: t`Precision`, ink: blue, points: precisionPoints(group) },
    { name: t`Sensitivity`, ink, dash: "4 2", points: sensitivityPoints(group) },
  ];
  const key = left + span + 10;
  return (
    <svg
      data-slot="score-picture"
      viewBox={`0 ${-roomTop} ${width} ${height + roomTop}`}
      role="img"
      aria-label={
        isRegion(group)
          ? t`Right and wrong regions by AI score, with precision and sensitivity`
          : t`Right and wrong cells by AI score, with precision and sensitivity`
      }
      className="block w-full"
      fontSize={8}
      fill="#444444"
    >
      <defs>
        <pattern id={hatch} width={4} height={4} patternUnits="userSpaceOnUse">
          <path d="M0 4L4 0" stroke={ink} strokeWidth={0.7} />
        </pattern>
      </defs>
      {group.bands.map((band, index) => {
        const from = xOf(band.lowest * steps) + 1;
        const to = xOf((group.bands[index - 1]?.lowest ?? 1) * steps) - 1;
        const solid = band.right * tall;
        const whole = band.judged * tall;
        return (
          <g key={band.band}>
            <rect x={from} width={to - from} y={columnsBase - solid} height={solid} fill={blue} />
            <rect
              x={from}
              width={to - from}
              y={columnsBase - whole}
              height={whole - solid}
              fill={`url(#${hatch})`}
              stroke={ink}
              strokeWidth={0.5}
            />
          </g>
        );
      })}
      <path d={`M${left} ${columnsBase}H${left + span}`} stroke={ink} strokeWidth={0.5} />
      {[0, 0.5, 1].map((value) => (
        <g key={value}>
          <path d={`M${left} ${yOf(value)}H${left + span}`} stroke={soft} strokeWidth={0.5} />
          <text x={left - 5} y={yOf(value) + 2.5} textAnchor="end">
            {value * 100}%
          </text>
        </g>
      ))}
      {lines.map((line) =>
        line.points.length ? (
          <path
            key={line.name}
            d={`M${line.points.map((point) => `${xOf(point.step)} ${yOf(point.value)}`).join("L")}`}
            fill="none"
            stroke={line.ink}
            strokeWidth={1.5}
            strokeDasharray={line.dash}
          />
        ) : null,
      )}
      <rect
        x={left}
        y={8}
        width={cut - left}
        height={linesBase - 7}
        fill="#ffffff"
        fillOpacity={0.68}
      />
      <path d={`M${cut} 10V${linesBase}`} stroke={ink} strokeWidth={1} />
      <text x={cut} y={6} textAnchor="middle" fill={ink} fontWeight={600}>
        {cutoffText(cutoff)}
      </text>
      {lines.map((line) => {
        const chosen = line.points.find((point) => point.step === at);
        return chosen ? (
          <circle key={line.name} cx={cut} cy={yOf(chosen.value)} r={2.5} fill={line.ink} />
        ) : null;
      })}
      {group.bands.map((band, index) => {
        const middle =
          (xOf(band.lowest * steps) + xOf((group.bands[index - 1]?.lowest ?? 1) * steps)) / 2;
        return (
          <text
            key={band.band}
            x={labelX(middle, cut)}
            y={columnsBase - band.judged * tall - 4}
            textAnchor="middle"
          >
            {band.judged.toLocaleString("en-US")}
          </text>
        );
      })}
      {endsOf(lines, xOf, cut).map((end) => (
        <text key={end.name} x={end.x + 6} y={end.y + 2.5} fill={end.ink} fontWeight={600}>
          {end.name}
        </text>
      ))}
      <text x={key} y={64}>
        {isRegion(group) ? t`Regions judged` : t`Cells judged`}
      </text>
      <rect x={key} y={70} width={9} height={9} fill={blue} />
      <text x={key + 14} y={77.5}>
        {t`Right`}
      </text>
      <rect
        x={key}
        y={84}
        width={9}
        height={9}
        fill={`url(#${hatch})`}
        stroke={ink}
        strokeWidth={0.5}
      />
      <text x={key + 14} y={91.5}>
        {t`Wrong`}
      </text>
      {edges.map((step) => (
        <text key={step} x={xOf(step)} y={linesBase + 12} textAnchor="middle">
          {(step / steps).toFixed(2)}
        </text>
      ))}
      <text x={left + span / 2} y={linesBase + 24} textAnchor="middle">
        {t`AI score, in bands of different width, not to scale`}
      </text>
    </svg>
  );
}
