import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useApp } from '../../../store/store';
import { Btn, Sheet, toast } from '../../components/kit';
import { clearAssess } from '../onboarding/assessSave';

export default function DataZone() {
  const [sheet, setSheet] = useState<'import' | 'delete' | null>(null);
  const [word, setWord] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => { setSheet(null); setWord(''); setText(''); setError(''); };

  const exportIt = async () => {
    const json = useApp.getState().exportData();
    const file = `strengthful-${new Date().toISOString().slice(0, 10)}.json`;
    try {
      if (Capacitor.isNativePlatform()) {
        const { Share } = await import('@capacitor/share');
        await Share.share({ title: file, text: json });
        return;
      }
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url; a.download = file; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Saved to your downloads');
    } catch (e) {
      if (!/abort|cancel/i.test(String((e as Error)?.message))) toast('Could not export. Try again.');
    }
  };

  const load = (json: string) => {
    if (useApp.getState().importData(json)) { close(); toast('Your progress is back'); }
    else setError('That is not a Strengthful backup. Nothing was changed.');
  };
  const fromFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setError('');
    try { load(await f.text()); } catch { setError('Could not read that file.'); }
    setBusy(false);
  };

  return (
    <section className="stack">
      <h2 className="cast h2">Your data</h2>
      <p className="small dim">Export a copy now and then. It holds your training, not your camera pictures.</p>
      <Btn kind="soft" block onClick={() => void exportIt()}>Export to a file</Btn>
      <Btn kind="soft" block onClick={() => setSheet('import')}>Import a backup</Btn>
      <Btn kind="bare" block onClick={() => setSheet('delete')}>Delete everything</Btn>

      <Sheet open={sheet === 'import'} onClose={close} title="Import a backup">
        <p>This replaces what is on this device with what is in the backup.</p>
        <label className="yu-file btn block">
          {busy ? 'Reading' : 'Choose a file'}
          <input type="file" accept=".json,application/json,text/plain" onChange={(e) => { void fromFile(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        <textarea className="field" style={{ minHeight: 80, padding: 14, fontSize: 14 }} aria-label="Backup text" placeholder="Or paste the backup text"
          value={text} onChange={(e) => { setText(e.target.value); setError(''); }} />
        {error && <p role="alert">{error}</p>}
        <Btn kind="soft" block disabled={!text.trim()} onClick={() => load(text)}>Import pasted text</Btn>
      </Sheet>

      <Sheet open={sheet === 'delete'} onClose={close} title="Delete everything">
        <p>Your workouts, streak, items and settings on this device will be gone for good. Export first if you might want them.</p>
        <label className="stack">
          <span className="h3">Type delete to confirm</span>
          <input className="field" value={word} autoCapitalize="none" autoComplete="off" spellCheck={false} onChange={(e) => setWord(e.target.value)} />
        </label>
        <button type="button" className="btn block yu-danger" disabled={word.trim().toLowerCase() !== 'delete'}
          onClick={() => { close(); clearAssess(); useApp.getState().resetAll(); }}>Delete everything</button>
        <Btn kind="bare" block onClick={close}>Keep my progress</Btn>
      </Sheet>
    </section>
  );
}
