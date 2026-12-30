import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { verifyPin } from '../engines/crypto';
import { SanchiLogo } from './SanchiLogo';

interface PinLockGateProps {
  pinHash: string;
  pinSalt: string;
  onUnlock: () => void;
}

export const PinLockGate: React.FC<PinLockGateProps> = ({ pinHash, pinSalt, onUnlock }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await verifyPin(pin, pinHash, pinSalt);
    if (ok) {
      setError('');
      onUnlock();
    } else {
      setError('Incorrect PIN. Please try again.');
      setPin('');
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        background: 'var(--bg)',
      }}
    >
      <form onSubmit={handleSubmit} className="card stack-lg" style={{ width: '100%', maxWidth: 360 }}>
        <div className="row-center" style={{ justifyContent: 'center' }}>
          <SanchiLogo size={36} />
          <span style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800 }}>Sanchi</span>
        </div>
        <div style={{ textAlign: 'center' }} className="stack-sm">
          <div className="row-center" style={{ justifyContent: 'center', color: 'var(--accent)' }}>
            <Lock size={18} />
            <span style={{ fontWeight: 600 }}>App Locked</span>
          </div>
          <p className="muted">Enter your local device PIN to access your financial records.</p>
        </div>
        <div className="field">
          <label htmlFor="sanchi-unlock-pin">PIN</label>
          <input
            id="sanchi-unlock-pin"
            className="input num"
            type="password"
            inputMode="numeric"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="••••"
            style={{ textAlign: 'center', fontSize: 20, letterSpacing: '0.35em' }}
          />
        </div>
        {error && <div className="banner banner-danger">{error}</div>}
        <button id="sanchi-unlock-submit" type="submit" className="btn btn-primary" disabled={pin.length < 4}>
          Unlock Sanchi
        </button>
      </form>
    </div>
  );
};
