import { useState } from 'react';
import { Btn, Sheet, toast } from '../ui/components/kit';
import { Icon } from '../ui/components/icons';
import { useApp } from '../store/store';
import { authMessage, deleteAccount, signOutUser, useAuth } from './auth';
import { stopSync, wipeCloud } from './sync';

export default function AccountRow() {
  const { status, user } = useAuth();
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  if (status === 'off') {
    return (
      <div className="row"><Icon name="user" style={{ color: 'var(--dim)' }} />
        <p className="small dim grow">Accounts are not connected in this build yet. Your progress is saved on this device.</p></div>
    );
  }
  if (!user) return null;
  return (
    <>
      <button type="button" className="row" style={{ width: '100%', minHeight: 52 }} onClick={() => setOpen(true)}>
        <Icon name={user.google ? 'user' : 'mail'} style={{ color: 'var(--dim)' }} />
        <span className="grow" style={{ overflowWrap: 'anywhere' }}><span className="h3" style={{ display: 'block' }}>{user.email}</span>
          <span className="small dim">{user.google ? 'Signed in with Google' : user.verified ? 'Signed in with email' : 'Check your inbox to confirm this email'}</span></span>
        <Icon name="next" style={{ color: 'var(--faint)' }} />
      </button>
      <Sheet open={open} onClose={() => { setOpen(false); setSure(false); }} title="Your account">
        <p className="dim" style={{ overflowWrap: 'anywhere' }}>{user.email}</p>
        <Btn kind="soft" block onClick={() => { stopSync(); void signOutUser().then(() => setOpen(false)); }}>Sign out</Btn>
        {!sure ? <Btn kind="bare" onClick={() => setSure(true)}>Delete account</Btn> : (
          <div className="stack">
            <p>This deletes your account and all your progress, here and in the cloud. It cannot be undone.</p>
            <Btn block style={{ background: 'var(--red)', color: '#fff', boxShadow: '0 5px 0 #9c1c24' }} onClick={async () => {
              const uid = user.uid;
              try { stopSync(); await wipeCloud(uid); await deleteAccount(); useApp.getState().resetAll(); setOpen(false); } catch (e) { toast(authMessage(e) || 'Cancelled'); }
            }}>Delete everything</Btn>
          </div>
        )}
      </Sheet>
    </>
  );
}
