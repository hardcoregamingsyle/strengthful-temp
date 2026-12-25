export const REWARD_CSS = `
.rw { gap:16px; overflow-x:hidden; overflow-wrap:anywhere; }
.rw-top { display:flex; align-items:center; gap:12px; }
.rw-ticks { flex:1; display:flex; gap:5px; }
.rw-ticks i { flex:1; height:6px; border-radius:3px; background:var(--floor-3); }
.rw-ticks i.on { background:var(--chalk); }
.rw-beat { flex:1; display:flex; flex-direction:column; justify-content:center; gap:22px; }
.rw-foot { display:flex; flex-direction:column; gap:12px; position:sticky; bottom:calc(var(--safe-b) + 12px); margin-top:auto; padding-top:6px; }
.rw-stats { display:flex; flex-wrap:wrap; gap:8px 28px; }
.rw-stats p { display:flex; flex-direction:column; }
.rw-stats .cast { font-size:34px; }
.rw-xp { font-size:68px; }
.rw-gains li { display:flex; justify-content:space-between; align-items:baseline; min-height:32px; }
.rw-gains .cast { font-size:22px; }
.rw-say { max-width:30ch; }
.rw-mid { display:flex; flex-direction:column; align-items:center; text-align:center; gap:16px; }
.rw-flame { display:flex; flex-direction:column; align-items:center; }
.rw-week { display:grid; grid-template-columns:repeat(7,1fr); gap:4px; }
.rw-week li { display:flex; flex-direction:column; align-items:center; gap:5px; }
.rw-day { width:36px; height:36px; border-radius:50%; display:grid; place-items:center; background:#111316; }
.rw-day.done { background:var(--tier); color:var(--tier-ink); }
.rw-day.frozen { background:var(--blue); color:#fff; }
.rw-day.today { box-shadow:inset 0 0 0 3px var(--chalk); }
.rw-day.rest { background:none; box-shadow:inset 0 0 0 3px var(--steel-dark); }
.rw-day.rest i { width:10px; height:3px; border-radius:2px; background:var(--steel); }
.rw-plate { width:230px; height:230px; border-radius:50%; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:14px; box-shadow:inset 0 0 0 14px rgb(0 0 0 / .18), 0 10px 0 rgb(0 0 0 / .45); }
.rw-plate i { width:44px; height:44px; border-radius:50%; background:#111316; box-shadow:0 0 0 8px var(--steel); margin:6px 0; }
.rw-figure { width:100%; height:230px; }
.rw-versus { display:grid; grid-template-columns:1fr 1fr; width:100%; gap:12px; }
.rw-versus p { display:flex; flex-direction:column; align-items:center; gap:4px; }
.rw-versus .cast { font-size:80px; }
.rw-anchor { border-left:6px solid var(--tier); padding-left:14px; line-height:1.2; }
`;
