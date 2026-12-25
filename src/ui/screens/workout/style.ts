export const WK_CSS = `
.wk-full { position: fixed; top: 0; bottom: 0; left: 50%; transform: translateX(-50%); width: 100%; max-width: 480px; z-index: 30; display: flex; flex-direction: column; overflow: hidden; }
.wk-pad { padding: calc(var(--safe-t) + 14px) var(--pad) calc(var(--safe-b) + 20px); }
.wk-segs { display: flex; gap: 3px; flex: 1; min-width: 0; }
.wk-segs i { flex: 2 1 0; min-width: 0; height: 6px; border-radius: 9px; background: rgb(var(--i) / .22); transition: background .3s, flex .4s var(--ease); }
.wk-segs i.s { flex-grow: 1; }
.wk-segs i.done { background: var(--ink); }
.wk-segs i.now { background: var(--big); flex-grow: 4; }
.wk-name { overflow-wrap: anywhere; font-size: clamp(44px, 13.6vw, 60px); }
.wk-tap { position: relative; flex: 1; min-height: 0; width: 100%; margin: 0; touch-action: manipulation; border-radius: 0; }
.wk-spot { position: absolute; left: 50%; top: 42%; width: 2px; height: 2px; }

/* camera coach: the picture is the studio here, so controls sit on ink */
.wk-cam { background: #0c0a09; color: #fff; --ink: #fff; --i: 255 255 255; --on: #14100e; --dim: rgb(255 255 255 / .84); --wash: rgb(255 255 255 / .2); --pop: #FFD23F; }
.wk-giant { font-size: clamp(150px, 52vw, 230px); line-height: .74; text-shadow: 0 2px 30px rgb(0 0 0 / .55); }
.wk-layer { position: absolute; inset: 0; width: 100%; height: 100%; }
.wk-shade { background: rgb(12 10 9 / .78); border-radius: 30px; }
.wk-meter { position: absolute; right: 16px; top: 22%; bottom: 36%; width: 16px; border-radius: 15px; background: rgb(0 0 0 / .5); box-shadow: 0 0 0 2px rgb(255 255 255 / .5); overflow: hidden; }
.wk-meter i { position: absolute; left: 0; right: 0; bottom: 0; background: #fff; border-radius: 15px; transition: height .08s linear; }
.wk-meter.hit i { background: var(--pop); }
`;
