import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext.jsx';

const SocketContext = createContext({ socket: null, connected: false, connectCount: 0 });

// One Socket.io connection for the whole app, open while someone is logged in.
//
// connectCount goes up every time the socket (re)connects. Components put it
// in their useEffect dependencies to re-fetch whatever they might have
// missed while the connection was down (notifications, chat history,
// unread counts). Socket.io reconnects by itself, waiting a little longer
// after each failed try.
export function SocketProvider({ children }) {
  const { user } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [connectCount, setConnectCount] = useState(0);

  useEffect(() => {
    if (!user) return; // logged out: no connection

    // No URL = this page's own origin. In development that's Vite (5173),
    // which forwards /socket.io to Express. The browser sends the login
    // cookie with it, and the server authenticates the socket from that.
    const s = io();
    s.on('connect', () => {
      setConnected(true);
      setConnectCount((n) => n + 1);
    });
    s.on('disconnect', () => setConnected(false));
    setSocket(s);

    // Runs on logout (user becomes null) or when a different user logs in.
    return () => {
      s.close();
      setSocket(null);
      setConnected(false);
    };
  }, [user?._id]);

  return <SocketContext.Provider value={{ socket, connected, connectCount }}>{children}</SocketContext.Provider>;
}

// { socket, connected, connectCount }
export const useSocket = () => useContext(SocketContext);

// Runs handler(data) whenever the server sends `event`, for as long as the
// component is on the page. The ref keeps the latest handler, so we don't
// unsubscribe and resubscribe on every render.
export function useSocketEvent(event, handler) {
  const { socket } = useSocket();
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    if (!socket) return;
    const listener = (data) => latest.current(data);
    socket.on(event, listener);
    return () => socket.off(event, listener);
  }, [socket, event]);
}
