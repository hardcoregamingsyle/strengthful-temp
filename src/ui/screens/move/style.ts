export const CSS = `
.app:has(.mv-over) > :not(.mv-over):not(.studio):not(.world) { display: none; }
.mv-over { position: relative; z-index: 1; }
.mv-scope { width: calc(100% + 2 * var(--pad)); max-width: none; margin: 4px calc(var(--pad) * -1); height: 74px; flex: none; }
.mv-flag { padding: 4px 10px; background: var(--wash); }
.mv-flag.bad { background: var(--pop); color: var(--pop-on); }
.mv-over .poster { height: auto !important; min-height: 100dvh; }
.mv-over .pad { min-height: 24dvh; }
@media (max-height: 700px) { .mv-scope { height: 48px !important; } .mv-stats { margin-bottom: 8px !important; } }
.mv-stats { display: flex; justify-content: space-between; gap: 14px; margin: 6px 0 14px; }
.mv-stats dt { font-size: 14px; }
.mv-stats dd { margin: 0; font-size: 38px; }
`;
