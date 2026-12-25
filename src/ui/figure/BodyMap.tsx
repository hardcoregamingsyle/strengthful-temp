import type { Muscle } from '../../types';
import { MUSCLE_LABEL } from './muscles';

export interface BodyMapProps {
  values: Partial<Record<Muscle, number>>;
  view: 'front' | 'back';
  mode: 'strength' | 'fatigue';
  className?: string;
  onPick?: (m: Muscle) => void;
  labels?: boolean;
}

export function muscleColour(v: number, mode: 'strength' | 'fatigue'): string {
  const x = Math.max(0, Math.min(1, v));
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  if (mode === 'strength') return `color-mix(in srgb, var(--tier, #E5343D) ${pct(x)}, var(--muscle-idle, #5A606B))`;
  return x < 0.5
    ? `color-mix(in srgb, var(--yellow, #F5B700) ${pct(x * 2)}, var(--green, #2E9E5B))`
    : `color-mix(in srgb, var(--red, #E5343D) ${pct(x * 2 - 1)}, var(--yellow, #F5B700))`;
}

// Silhouette and muscle shapes: left half only, centre line x = 100, mirrored for the other side.
const BODY = 'M100 62L91 60L90 68C83 74 74 76 66 79C54 83 49 92 48 104C47 118 45 128 42 142C39 154 37 160 35 172C32 188 28 204 26 216C22 222 19 232 20 240C22 246 26 243 28 236L27 246C29 250 33 248 34 242L37 228C38 222 38 218 39 214C45 200 52 186 55 172C57 162 58 154 61 146C64 136 67 128 69 118C71 134 74 148 76 164C77 176 74 188 71 200C68 220 68 250 72 278C74 290 74 296 74 304C70 320 70 336 74 356C77 372 80 386 80 394C78 401 70 405 72 409C78 413 90 412 93 408C94 402 92 398 92 392C93 376 97 356 97 338C98 324 95 312 94 302C95 292 96 284 97 274C98 254 99 232 100 214Z';
const HEAD = 'M100 14C88 14 83 23 83 35C83 49 91 61 100 61C109 61 117 49 117 35C117 23 112 14 100 14Z';

type Shape = [Muscle, string];
const FRONT: Shape[] = [
  ['neck', 'M92 60C93 67 96 73 99 77L99 63Z M90 66C88 71 84 74 80 75L92 78C93 76 92 70 90 66Z'],
  ['shoulders', 'M74 80C62 80 52 88 51 102C50 110 51 116 54 119C58 110 63 100 70 93C74 89 79 85 82 82C80 80 77 80 74 80Z'],
  ['chest', 'M99 84C92 82 84 82 79 86C72 91 67 100 66 109C70 119 80 124 89 122C95 121 99 117 99 114Z'],
  ['biceps', 'M62 108C56 112 51 122 49 134C48 142 49 148 52 151C57 147 62 138 64 128C66 120 66 112 62 108Z'],
  ['triceps', 'M51 118C48 126 46 134 45 143L48 141C48 134 50 126 54 121Z M66 116C66 126 64 138 60 147L63 145C66 136 68 126 67 118Z'],
  ['forearms', 'M46 152C41 160 37 172 33 188C31 198 29 207 28 214L36 216C41 205 48 190 52 176C55 166 56 158 55 154C52 156 49 155 46 152Z'],
  ['abs', 'M89 126C93 125 97 125 99 126L99 141L87 141C87 135 88 130 89 126Z M87 144L99 144L99 159L86 159C86 154 87 149 87 144Z M86 162L99 162L99 177L87 176C86 172 86 167 86 162Z M87 180L99 181L99 205C93 199 89 191 87 180Z'],
  ['obliques', 'M71 118C74 125 80 128 85 128C82 140 82 158 83 174C84 182 85 188 88 194C83 190 78 188 75 184C77 172 78 164 77 156C75 142 72 130 71 118Z'],
  ['quads', 'M76 194C72 210 70 230 71 250C72 266 74 280 78 290C82 284 83 276 82 266C80 246 80 220 76 194Z M80 196C83 220 85 244 85 266C85 278 87 286 90 290C94 280 95 262 92 244C89 224 85 208 80 196Z M90 232C94 244 96 260 95 274C94 284 92 290 90 293C94 296 96 288 97 276C98 260 96 242 90 232Z'],
  ['calves', 'M76 308C72 322 72 340 76 358C79 372 82 382 83 388L86 388C84 368 84 344 82 326C81 318 79 312 76 308Z M90 312C95 322 96 336 93 350C91 342 90 326 90 312Z'],
];
const BACK: Shape[] = [
  ['neck', 'M92 58C92 66 92 72 88 75C92 76 96 77 99 80L99 60C96 60 94 59 92 58Z'],
  ['upperBack', 'M99 83C96 79 91 78 86 78C80 80 73 82 71 84C78 90 84 96 88 108C92 120 95 132 99 142Z'],
  ['shoulders', 'M70 81C60 82 52 89 51 102C50 110 51 115 54 118C59 108 66 100 74 95C78 92 80 90 81 89C78 85 74 82 70 81Z'],
  ['triceps', 'M62 108C55 113 50 124 47 138C46 144 47 148 50 150C54 144 56 140 58 140C60 144 61 140 63 132C66 122 67 112 62 108Z'],
  ['forearms', 'M46 152C41 160 37 172 33 188C31 198 29 207 28 214L36 216C41 205 48 190 52 176C55 166 56 158 55 154C52 156 49 155 46 152Z'],
  ['lats', 'M70 108C74 103 79 100 84 102C88 112 93 130 96 146C95 156 90 166 84 172C80 168 78 164 77 158C76 140 72 122 70 108Z'],
  ['lowerBack', 'M99 147C96 156 91 166 85 175C84 180 85 184 87 188C91 190 96 192 99 196Z'],
  ['glutes', 'M99 198C94 192 85 188 79 192C73 200 71 212 72 224C76 234 87 236 94 231C98 227 99 220 99 214Z'],
  ['hamstrings', 'M73 232C71 248 72 266 75 280C76 288 77 292 79 294C82 276 83 254 82 238C79 237 75 235 73 232Z M85 238C85 256 84 276 82 294C86 296 89 290 91 282C94 266 95 248 95 236C92 238 88 239 85 238Z'],
  ['calves', 'M76 304C71 316 71 330 75 344C77 350 81 352 83 347C85 334 84 316 82 304C80 307 78 307 76 304Z M86 305C85 318 85 334 87 347C90 351 93 346 95 338C97 324 94 312 91 305C89 308 88 308 86 305Z'],
];
const HEART = 'M112 118C105 113 101 108 102 103C103 98 109 97 112 102C115 97 121 98 122 103C123 108 119 113 112 118Z';
const MIRROR = 'matrix(-1 0 0 1 200 0)';

/** [muscle, side (-1 left, 1 right), label y, anchor x, anchor y] */
type Tag = [Muscle, -1 | 1, number, number, number];
const TAGS: Record<'front' | 'back', Tag[]> = {
  front: [
    ['neck', -1, 62, 92, 71], ['shoulders', -1, 92, 60, 96], ['biceps', -1, 130, 55, 132], ['forearms', -1, 174, 42, 178], ['obliques', -1, 208, 79, 170], ['quads', -1, 254, 78, 250],
    ['chest', 1, 90, 122, 96], ['heart', 1, 122, 114, 108], ['abs', 1, 162, 108, 160], ['triceps', 1, 196, 148, 138], ['calves', 1, 334, 124, 334],
  ],
  back: [
    ['neck', -1, 64, 94, 68], ['shoulders', -1, 92, 60, 96], ['triceps', -1, 130, 56, 130], ['forearms', -1, 174, 42, 178], ['glutes', -1, 214, 82, 212], ['calves', -1, 330, 76, 328],
    ['upperBack', 1, 92, 112, 96], ['lats', 1, 134, 120, 132], ['lowerBack', 1, 176, 106, 176], ['hamstrings', 1, 260, 118, 258],
  ],
};

export function BodyMap({ values, view, mode, className, onPick, labels }: BodyMapProps) {
  const shapes = view === 'front' ? FRONT : BACK;
  const pick = (m: Muscle) => onPick
    ? {
        onClick: () => onPick(m),
        onKeyDown: (e: { key: string; preventDefault(): void }) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(m); } },
        role: 'button', tabIndex: 0, style: { cursor: 'pointer' },
      }
    : {};
  const desc = (m: Muscle) => `${MUSCLE_LABEL[m]}, ${Math.round(Math.max(0, Math.min(1, values[m] ?? 0)) * 100)} percent`;
  const fill = (m: Muscle) => ({ fill: muscleColour(values[m] ?? 0, mode), stroke: 'var(--muscle-line, rgba(0,0,0,0.35))', strokeWidth: 0.8, transition: 'fill .4s' });
  const skin = { fill: 'var(--muscle-body, #383D46)' };
  return (
    <svg
      className={className}
      viewBox={labels ? '-62 6 324 410' : '14 8 172 408'}
      width="100%"
      role={onPick ? 'group' : 'img'}
      aria-label={`${view === 'front' ? 'Front' : 'Back'} muscle map, ${mode === 'strength' ? 'strength' : 'tiredness'}`}
      strokeLinejoin="round"
    >
      <path d={BODY} style={skin} />
      <path d={BODY} transform={MIRROR} style={skin} />
      <path d={HEAD} style={skin} />
      {shapes.map(([m, d]) => (
        <g key={m} aria-label={desc(m)} {...pick(m)}>
          <title>{desc(m)}</title>
          <path d={d} style={fill(m)} />
          <path d={d} transform={MIRROR} style={fill(m)} />
        </g>
      ))}
      {view === 'front' ? (
        <g aria-label={desc('heart')} {...pick('heart')}>
          <title>{desc('heart')}</title>
          <path d={HEART} style={{ ...fill('heart'), stroke: '#fff', strokeWidth: 1.4 }} />
        </g>
      ) : null}
      {labels
        ? TAGS[view].map(([m, side, y, ax, ay]) => {
            const tx = side < 0 ? 8 : 192;
            return (
              <g key={m} {...(onPick ? { onClick: () => onPick(m), style: { cursor: 'pointer' } } : {})}>
                <path d={`M${tx + (side < 0 ? 2 : -2)} ${y}L${ax} ${ay}`} style={{ stroke: 'currentColor', strokeWidth: 0.6, fill: 'none' }} opacity={0.45} />
                <circle cx={ax} cy={ay} r={1.6} fill="currentColor" />
                <text x={tx} y={y + 3.5} textAnchor={side < 0 ? 'end' : 'start'} fontSize={10.5} fill="currentColor">{MUSCLE_LABEL[m]}</text>
              </g>
            );
          })
        : null}
    </svg>
  );
}
