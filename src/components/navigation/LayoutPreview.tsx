import type { NavLayoutId } from "./types";

/* Small schematic thumbnails for the layout cards (the design doc's PNG
   previews are not in the repo). Colours come from currentColor via theme
   classes: `a` = brand accent, `m` = muted chrome. */

const A = "fill-green-500 dark:fill-green-400";
const M = "fill-gray-200 dark:fill-white/15";
const S = "stroke-green-500 dark:stroke-green-400";

const pills = (x: number, y: number, n = 4) =>
  Array.from({ length: n }, (_, i) => (
    <rect key={i} x={x + i * 17} y={y} width={14} height={5} rx={2.5} className={i === 0 ? A : M} />
  ));

const circleHeader = (x = 6, y = 6) => (
  <>
    <circle cx={x + 4} cy={y + 4} r={4} className={A} />
    <rect x={x + 11} y={y + 2} width={22} height={4} rx={2} className={M} />
  </>
);

const content = (x: number, y: number, w: number, h: number) => (
  <rect x={x} y={y} width={w} height={h} rx={3} className="fill-gray-100 dark:fill-white/5" />
);

export default function LayoutPreview({ id }: { id: NavLayoutId }) {
  let body: React.ReactNode;
  switch (id) {
    case "classic-bar":
      body = (
        <>
          <rect x={0} y={0} width={24} height={72} className={M} />
          {[8, 16, 24, 32].map((y, i) => <rect key={y} x={5} y={y} width={14} height={4} rx={2} className={i === 1 ? A : "fill-gray-300 dark:fill-white/25"} />)}
          {pills(30, 6)}
          {content(30, 16, 84, 50)}
        </>
      );
      break;
    case "rail-panel":
      body = (
        <>
          <rect x={0} y={0} width={10} height={72} className={M} />
          {[8, 18, 28].map((y, i) => <circle key={y} cx={5} cy={y} r={3} className={i === 0 ? A : "fill-gray-300 dark:fill-white/25"} />)}
          <rect x={11} y={0} width={30} height={72} className="fill-gray-100 dark:fill-white/10" />
          {[8, 15, 22, 32, 39].map((y, i) => <rect key={y} x={15} y={y} width={21} height={3.5} rx={1.75} className={i === 1 ? A : M} />)}
          {content(46, 6, 68, 60)}
        </>
      );
      break;
    case "top-modules":
      body = (
        <>
          {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={4 + i * 19} y={4} width={16} height={6} rx={3} className={i === 1 ? A : M} />)}
          <rect x={0} y={14} width={28} height={58} className="fill-gray-100 dark:fill-white/10" />
          {[20, 27, 34, 41].map((y, i) => <rect key={y} x={4} y={y} width={20} height={3.5} rx={1.75} className={i === 0 ? A : M} />)}
          {content(32, 18, 82, 48)}
        </>
      );
      break;
    case "top-bar":
      body = (
        <>
          <rect x={0} y={0} width={120} height={12} className={M} />
          {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={4 + i * 19} y={4} width={15} height={4} rx={2} className={i === 2 ? A : "fill-gray-300 dark:fill-white/25"} />)}
          <rect x={42} y={10.5} width={15} height={1.5} className={A} />
          {[0, 1, 2, 3].map((i) => <rect key={i} x={4 + i * 22} y={16} width={18} height={3.5} rx={1.75} className={i === 0 ? A : M} />)}
          {content(4, 24, 112, 44)}
        </>
      );
      break;
    case "accordion-tree":
      body = (
        <>
          <rect x={0} y={0} width={32} height={72} className={M} />
          <rect x={4} y={6} width={24} height={4} rx={2} className="fill-gray-300 dark:fill-white/25" />
          <rect x={4} y={13} width={24} height={4} rx={2} className={A} />
          <line x1={7} y1={20} x2={7} y2={42} strokeWidth={1.2} className={S} />
          {[21, 28, 35].map((y) => <rect key={y} x={10} y={y} width={17} height={3.5} rx={1.75} className="fill-gray-300 dark:fill-white/25" />)}
          <rect x={4} y={46} width={24} height={4} rx={2} className="fill-gray-300 dark:fill-white/25" />
          {content(36, 6, 78, 60)}
        </>
      );
      break;
    case "launcher-pills":
      body = (
        <>
          {circleHeader()}
          {pills(6, 17)}
          <rect x={30} y={26} width={84} height={42} rx={5} className="fill-gray-100 dark:fill-white/10" />
          {Array.from({ length: 12 }, (_, i) => (
            <circle key={i} cx={40 + (i % 6) * 13} cy={38 + Math.floor(i / 6) * 15} r={4} className={i === 3 ? A : M} />
          ))}
        </>
      );
      break;
  }
  return (
    <svg viewBox="0 0 120 72" className="h-auto w-full rounded-lg bg-(--admin-surface)" aria-hidden>
      {body}
    </svg>
  );
}
