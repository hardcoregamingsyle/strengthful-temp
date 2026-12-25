export const CSS = `
.app:has(.mv-over) > :not(.mv-over):not(.studio):not(.world) { display: none; }
.mv-over { position: relative; z-index: 1; }
.mv-scope { width: calc(100% + 2 * var(--pad)); max-width: none; margin: 4px calc(var(--pad) * -1); height: 74px; flex: none; }
.mv-flag { padding: 4px 10px; background: var(--wash); }
.mv-flag.bad { background: var(--pop); color: var(--pop-on); }
.mv-over .poster { height: auto !important; min-height: 100dvh; }
.mv-over .pad { min-height: 24dvh; }
@media (max-height: 700px) { .mv-scope { height: 48px !important; } .mv-stop svg { width: 70px !important; height: 70px !important; } .mv-stats { margin-bottom: 8px !important; } }
.mv-stats { display: flex; justify-content: space-between; gap: 14px; margin: 6px 0 14px; }
.mv-stats dt { font-size: 14px; }
.mv-stats dd { margin: 0; font-size: 38px; }
.mv-controls { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px; }
.mv-controls .btn { width: 100%; padding: 0 8px; }
.mv-stop { display: flex; flex-direction: column; align-items: center; gap: 2px; text-align: center; touch-action: none; }
.mv-stop svg { width: 84px; height: 84px; transition: transform .1s; }
.mv-stop.on svg { transform: scale(1.08); }
.mv-ring { stroke-dashoffset: 283; }
.mv-stop.on .mv-ring { stroke-dashoffset: 0; transition: stroke-dashoffset .8s linear !important; }
.mv-dim { position: fixed; z-index: 90; inset: 0; width: 100%; background: #000; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; color: #8d8b85; text-align: center; }
.mv-dim .cast { font-size: clamp(64px, 30vw, 140px); }
`;
