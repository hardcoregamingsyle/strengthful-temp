export const WK_CSS = `
.wk-full { position: fixed; top: 0; bottom: 0; left: 50%; transform: translateX(-50%); width: 100%; max-width: 480px; z-index: 30; background: var(--floor); display: flex; flex-direction: column; overflow: hidden; }
.wk-pad { padding: calc(var(--safe-t) + 10px) 16px calc(var(--safe-b) + 18px); }
.wk-segs { display: flex; gap: 3px; flex: 1; min-width: 0; }
.wk-segs i { flex: 2 1 0; min-width: 0; height: 12px; border-radius: 4px; background: #111316; }
.wk-segs i.s { flex-grow: 1; }
.wk-segs i.done { background: var(--tier); }
.wk-segs i.now { background: var(--chalk); }
.wk-name { overflow-wrap: anywhere; font-size: clamp(34px, 11vw, 48px); }
.wk-giant { font-size: clamp(120px, 42vw, 190px); line-height: .85; text-shadow: 0 4px 24px rgb(0 0 0 / .8); }
.wk-mid { font-size: 64px; }
.wk-fig { flex: 1; min-height: 150px; position: relative; }
.wk-fig > * { position: absolute; inset: 0; width: 100%; height: 100%; }
.wk-layer { position: absolute; inset: 0; width: 100%; height: 100%; }
.wk-shade { background: rgb(16 17 20 / .82); border-radius: 16px; }
.wk-meter { position: absolute; right: 12px; top: 24%; bottom: 34%; width: 30px; border-radius: 15px; background: #111316; box-shadow: 0 0 0 3px var(--steel-dark); overflow: hidden; }
.wk-meter i { position: absolute; left: 0; right: 0; bottom: 0; background: var(--steel); transition: height .08s linear; }
.wk-meter.hit { box-shadow: 0 0 0 4px var(--tier), 0 0 30px var(--tier); }
.wk-meter.hit i { background: var(--tier); }
.wk-tap { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; width: 100%; text-align: center; touch-action: manipulation; }
.wk-tap:active .wk-plate { transform: scale(.96); }
.wk-plate { transition: transform .07s; }
`;
