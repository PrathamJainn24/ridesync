import { useCallback, useEffect, useRef, useState } from 'react';
import { useSocket } from '../context/SocketContext.jsx';

const SEND_EVERY_MS = 5000;

const round5 = (n) => Number(n.toFixed(5));

// Clear messages for the three ways geolocation can fail.
function geoErrorMessage(err) {
  if (err.code === err.PERMISSION_DENIED) {
    return 'Location access was denied. Allow location for this site in your browser settings, then press "Start sharing" again.';
  }
  if (err.code === err.POSITION_UNAVAILABLE) {
    return "Your position isn't available right now (weak GPS signal?). Still trying…";
  }
  return 'Getting your position is taking a while. Still trying…'; // TIMEOUT
}

// The driver's side of live tracking.
//
// watchPosition() asks the browser to call us every time the phone's
// position changes (often several times a second). We keep only the latest
// fix, and every 5 seconds send it to the server over the socket
// ('location:update'). The server checks we own the ride and that it's active.
//
// Returns { sharing, position, error, lastSentAt, wakeLock, start, stop, sendPosition }
//   sendPosition(p) is also used by the dev-only simulator, so simulated
//   drives go through exactly the same socket event as real ones.
export function useLocationSharing(rideId) {
  const { socket } = useSocket();
  const [sharing, setSharing] = useState(false);
  const [position, setPosition] = useState(null); // { lat, lng, heading, speed }
  const [error, setError] = useState('');
  const [lastSentAt, setLastSentAt] = useState(null);
  const [wakeLock, setWakeLock] = useState('off'); // 'off' | 'on' | 'unsupported' | 'failed'

  const latest = useRef(null); // newest fix, not yet sent
  const watchId = useRef(null);
  const timer = useRef(null);
  const lock = useRef(null);
  const sharingRef = useRef(false);

  // Send one position. socket.timeout() gives up on the reply after 5 s.
  const sendPosition = useCallback(
    (p) => {
      setPosition(p);
      if (!socket) return;
      socket.timeout(5000).emit('location:update', { rideId, ...p }, (err, reply) => {
        if (err) return setError('No reply from the server. Check your connection.');
        if (reply.ok) {
          setLastSentAt(Date.now());
          setError('');
        } else {
          setError(reply.error);
        }
      });
    },
    [socket, rideId]
  );

  // ---------- keeping the screen on ----------
  // The Screen Wake Lock API stops the phone from dimming and locking while
  // sharing. Browsers drop the lock when the tab is hidden, so we ask again
  // when it becomes visible.
  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) return setWakeLock('unsupported');
    try {
      lock.current = await navigator.wakeLock.request('screen');
      setWakeLock('on');
      lock.current.addEventListener('release', () => setWakeLock((s) => (s === 'on' ? 'off' : s)));
    } catch {
      setWakeLock('failed');
    }
  }

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && sharingRef.current) requestWakeLock();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // ---------- start / stop ----------
  const stop = useCallback(() => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    clearInterval(timer.current);
    watchId.current = null;
    latest.current = null;
    lock.current?.release().catch(() => {});
    lock.current = null;
    sharingRef.current = false;
    setSharing(false);
    setWakeLock('off');
  }, []);

  function start() {
    if (!navigator.geolocation) {
      setError("This browser can't share its location.");
      return;
    }
    stop(); // never run two watches at once
    setError('');
    sharingRef.current = true;
    setSharing(true);
    requestWakeLock();

    let sentFirst = false;
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, heading, speed } = pos.coords;
        const fix = {
          lat: round5(latitude),
          lng: round5(longitude),
          // Often null or NaN (e.g. when standing still): send null then.
          heading: Number.isFinite(heading) ? Math.round(heading) : null,
          speed: Number.isFinite(speed) ? Math.round(speed * 10) / 10 : null,
        };
        latest.current = fix;
        setPosition(fix);
        if (!sentFirst) {
          sentFirst = true; // send the first fix at once, so riders see the car quickly
          sendPosition(fix);
          latest.current = null;
        }
      },
      (err) => {
        setError(geoErrorMessage(err));
        if (err.code === err.PERMISSION_DENIED) stop(); // no point retrying
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
    );

    // Every 5 s, send the newest fix (if there is a new one).
    timer.current = setInterval(() => {
      if (latest.current) {
        sendPosition(latest.current);
        latest.current = null;
      }
    }, SEND_EVERY_MS);
  }

  // Leaving the page stops sharing.
  useEffect(() => stop, [stop]);

  return { sharing, position, error, lastSentAt, wakeLock, start, stop, sendPosition };
}
