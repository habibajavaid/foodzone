import { useEffect, useRef, useState } from 'react';

export default function Timer({ expiresAt, serverNow, size = 'md', showLabel = true, onExpire }) {
  const [tick, setTick] = useState(() => Date.now());
  const offsetRef = useRef(0);
  const firedRef = useRef(false);

  useEffect(() => {
    offsetRef.current = serverNow ? new Date(serverNow).getTime() - Date.now() : 0;
    setTick(Date.now());
  }, [serverNow, expiresAt]);

  useEffect(() => {
    firedRef.current = false;
  }, [expiresAt]);

  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const end = expiresAt ? new Date(expiresAt).getTime() : 0;
  const remaining = Math.max(0, end - (tick + offsetRef.current));

  useEffect(() => {
    if (remaining <= 0 && !firedRef.current) {
      firedRef.current = true;
      if (onExpire) onExpire();
    }
  }, [remaining, onExpire]);

  const totalSeconds = Math.floor(remaining / 1000);
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');

  let tone = 'calm';
  if (remaining <= 0) tone = 'ended';
  else if (remaining <= 5 * 60 * 1000) tone = 'danger';
  else if (remaining <= 10 * 60 * 1000) tone = 'warn';

  return (
    <span className={`timer timer--${size} timer--${tone}`} role="timer" aria-label="Time left">
      {showLabel && <span className="timer__label">{remaining <= 0 ? 'time up' : 'left'}</span>}
      <span className="timer__digits">
        {remaining <= 0 ? '00:00' : `${minutes}:${seconds}`}
      </span>
    </span>
  );
}
