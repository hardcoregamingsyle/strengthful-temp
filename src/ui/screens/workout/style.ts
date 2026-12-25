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
.wk-spot { position: absolute; width: 2px; height: 2px; }

/* a rep you can feel: the number lands, a ring leaves your finger, the room fills */
.behind > .wk-flood { left: 0; right: 0; top: 0; height: 150%; background: rgb(var(--i) / .15); box-shadow: 0 -5px 0 rgb(var(--i) / .3); }
.wk-land { animation: wkland .34s cubic-bezier(.2, 1.5, .4, 1) both; }
.wk-slam { animation: wkslam .5s cubic-bezier(.2, 1.5, .4, 1) both; }
@keyframes wkland { from { scale: .93; } 45% { scale: 1.03; } to { scale: 1; } }
@keyframes wkslam { from { scale: 1.28; opacity: .3; } 40% { scale: .95; opacity: 1; } 70% { scale: 1.03; } to { scale: 1; } }
.wk-ring { position: absolute; translate: -50% -50%; border-radius: 50%; border: 14px solid var(--big); pointer-events: none; animation: wkring .6s var(--ease) both; }
@keyframes wkring { from { scale: .12; opacity: .95; } to { scale: 1; opacity: 0; border-width: 2px; } }
.wk-hint { position: absolute; left: 50%; bottom: 8%; width: 74px; height: 74px; margin-left: -37px; border-radius: 50%; border: 4px solid var(--ink); pointer-events: none; animation: wkhint 1.7s var(--ease) infinite; }
@keyframes wkhint { from { scale: .5; opacity: 0; } 35% { opacity: .9; } to { scale: 1.25; opacity: 0; } }
.wk-flash { position: absolute; inset: 0; z-index: 6; pointer-events: none; animation: wkflash .55s ease-out both; }
@keyframes wkflash { to { opacity: 0; } }

/* camera coach: the picture is the studio here, so controls sit on ink */
.wk-cam { background: #0c0a09; color: #fff; --ink: #fff; --i: 255 255 255; --on: #14100e; --dim: rgb(255 255 255 / .84); --wash: rgb(255 255 255 / .2); --pop: #FFD23F; }
.wk-giant { font-size: clamp(150px, 52vw, 230px); line-height: .74; text-shadow: 0 2px 30px rgb(0 0 0 / .55); }
.wk-layer { position: absolute; inset: 0; width: 100%; height: 100%; }
.wk-shade { background: rgb(12 10 9 / .78); border-radius: 30px; }
.wk-cam .wk-hurt { background: rgb(12 10 9 / .82); box-shadow: inset 0 0 0 2px rgb(255 255 255 / .4); }
.wk-meter { position: absolute; right: 16px; top: 22%; bottom: 36%; width: 16px; border-radius: 15px; background: rgb(0 0 0 / .5); box-shadow: 0 0 0 2px rgb(255 255 255 / .5); overflow: hidden; }
.wk-meter i { position: absolute; left: 0; right: 0; bottom: 0; background: #fff; border-radius: 15px; transition: height .08s linear; }
.wk-meter.hit i { background: var(--pop); }
`;
