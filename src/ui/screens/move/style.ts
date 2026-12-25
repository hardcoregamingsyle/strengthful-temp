export const CSS = `
.mv-over { position: fixed; top: 0; bottom: 0; left: 50%; transform: translateX(-50%); width: 100%; max-width: 480px; z-index: 30; background: var(--floor); overflow-y: auto; overflow-x: hidden; }
.mv-live { min-height: 100%; display: flex; flex-direction: column; gap: 18px; padding: calc(var(--safe-t) + 18px) var(--pad) calc(var(--safe-b) + 18px); }
.mv-label { font-size: clamp(34px, 11vw, 48px); overflow-wrap: anywhere; }
.mv-why { margin-top: 8px; color: var(--dim); min-height: 2.9em; }
.mv-scope { width: 100%; height: clamp(150px, 26dvh, 240px); flex: none; background: #111316; border-radius: var(--r); }
.mv-time { font-size: clamp(64px, 22vw, 100px); }
.mv-stats { display: flex; flex-wrap: wrap; gap: 14px 30px; margin: 0; }
.mv-stats dt { font-size: 14px; color: var(--dim); }
.mv-stats dd { margin: 0; font-size: 30px; }
.mv-cad { position: relative; height: 14px; border-radius: 7px; background: #111316; margin-top: 8px; }
.mv-cad i { position: absolute; top: 0; bottom: 0; opacity: .75; }
.mv-cad i:last-of-type { border-radius: 0 7px 7px 0; }
.mv-cad b { position: absolute; top: -6px; width: 8px; height: 26px; margin-left: -4px; border-radius: 4px; background: var(--chalk); box-shadow: 0 0 0 3px var(--floor); transition: left .4s var(--ease); }
.mv-marks { position: relative; height: 22px; margin-top: 4px; }
.mv-marks span { position: absolute; white-space: nowrap; }
.mv-controls { position: sticky; bottom: 0; background: var(--floor); padding: 8px 0 calc(var(--safe-b) + 8px); margin: auto 0 -14px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px; }
.mv-controls .btn { width: 100%; padding: 0 8px; }
.mv-stop { display: flex; flex-direction: column; align-items: center; gap: 4px; text-align: center; touch-action: none; }
.mv-stop svg { width: 92px; height: 92px; transition: transform .1s; }
.mv-stop.on svg { transform: scale(1.08); }
.mv-ring { stroke-dashoffset: 283; }
.mv-stop.on .mv-ring { stroke-dashoffset: 0; transition: stroke-dashoffset .8s linear !important; }
.mv-dim { position: fixed; z-index: 1; inset: 0; width: 100%; background: #000; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; color: #8d8b85; text-align: center; }
.mv-dim .cast { font-size: clamp(64px, 22vw, 100px); }
.mv-sample { background: var(--chalk); color: var(--floor); border-radius: var(--r-s); padding: 10px 14px; font-weight: 700; font-size: 14px; }
.mv-foot { margin-top: auto; display: flex; flex-direction: column; gap: 10px; }
.mv-out { display: flex; align-items: center; gap: 14px; padding: 12px 0; border-top: 1px solid var(--line); }
.mv-week { display: flex; align-items: center; gap: 20px; }
`;
