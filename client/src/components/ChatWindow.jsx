import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiGet, apiPatch, apiPost } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket, useSocketEvent } from '../context/SocketContext.jsx';

const QUICK_REPLIES = ["I'm at the pickup point", 'Running 5 minutes late', 'Where are you?', 'Thanks!'];
const MAX_LENGTH = 500;

const timeOf = (d) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

// The chat for one booking, between the ride's driver and the rider. It's
// the only way they coordinate: no phone numbers anywhere in the app.
// props: bookingId, onClose(), onRead() (lets the page refresh its badges)
export default function ChatWindow({ bookingId, onClose, onRead }) {
  const { user } = useAuth();
  const { socket, connectCount, connected } = useSocket();
  const [chat, setChat] = useState(null); // { open, otherName, title, ... }
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(''); // e.g. "phone numbers are hidden"
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);

  // Tell the server we've seen the other person's messages (read receipts).
  function markRead() {
    apiPatch(`/api/bookings/${bookingId}/messages/read`)
      .then(() => onRead?.())
      .catch(() => {});
  }

  // When the chat opens, and again after every reconnect: load the history
  // (to catch anything sent while we were offline) and join the booking's
  // room (rooms are forgotten when a connection drops). The server checks
  // that we're on this booking before letting us in.
  useEffect(() => {
    let ignore = false;
    apiGet(`/api/bookings/${bookingId}/messages`)
      .then((d) => {
        if (ignore) return;
        setChat(d.chat);
        setMessages(d.messages);
        markRead();
      })
      .catch((err) => !ignore && setError(err.message));
    socket?.emit('booking:join', bookingId, (reply) => {
      if (!ignore && !reply?.ok) setError('Live updates are unavailable for this chat.');
    });
    return () => {
      ignore = true;
    };
    // markRead/onRead don't need to re-run this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId, socket, connectCount]);

  // Leave the room when the window closes, so "new message" notifications
  // start again for this chat.
  useEffect(() => () => socket?.emit('booking:leave', bookingId), [socket, bookingId]);

  // A new message arrives live. Our own messages also come back this way,
  // so skip any we already have (same _id).
  useSocketEvent('message:new', (m) => {
    if (m.booking !== bookingId) return;
    setMessages((list) => (list.some((x) => x._id === m._id) ? list : [...list, m]));
    if (m.sender !== user._id) markRead(); // we're looking at it right now
  });

  // The other person read our messages: show "Seen".
  useSocketEvent('messages:read', (e) => {
    if (e.booking !== bookingId || e.reader === user._id) return;
    setMessages((list) => list.map((m) => (m.sender === user._id && !m.readAt ? { ...m, readAt: e.readAt } : m)));
  });

  // Keep the newest message in view.
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages.length]);

  // Escape closes the window.
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function send(body) {
    const trimmed = body.trim();
    if (!trimmed) return;
    setSending(true);
    setError('');
    setNotice('');
    try {
      const { message, masked } = await apiPost(`/api/bookings/${bookingId}/messages`, { text: trimmed });
      setMessages((list) => (list.some((x) => x._id === message._id) ? list : [...list, message]));
      setText('');
      // The server replaced something that looked like a phone number.
      if (masked) setNotice('Phone numbers are hidden in chat. Please coordinate here instead.');
    } catch (err) {
      if (err.status === 409) {
        // The chat closed since we opened it (request declined, booking or
        // ride cancelled): switch to read-only with the server's reason.
        setChat((c) => (c ? { ...c, open: false, closedReason: err.message } : c));
      } else {
        setError(err.message); // e.g. "You're sending messages too fast"
      }
    } finally {
      setSending(false);
    }
  }

  // The last of my messages the other person has read gets the "Seen" label.
  const lastSeenId = [...messages].reverse().find((m) => m.sender === user._id && m.readAt)?._id;

  // A portal puts the window at the end of <body>, above everything else.
  return createPortal(
    <div className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="chat-window" role="dialog" aria-modal="true" aria-labelledby="chat-title">
        <header className="chat-head">
          <div>
            <strong id="chat-title">{chat ? chat.otherName : 'Chat'}</strong>
            {chat && <div className="muted small">{chat.title}</div>}
          </div>
          <button type="button" className="icon" onClick={onClose} aria-label="Close chat">✕</button>
        </header>

        {!connected && <p className="chat-status small">Reconnecting… messages will catch up when you're back online.</p>}

        <ol className="chat-messages" ref={listRef}>
          {chat && messages.length === 0 && <li className="muted small chat-empty">No messages yet. Say hello, or use a quick reply.</li>}
          {messages.map((m) => {
            const mine = m.sender === user._id;
            return (
              <li key={m._id} className={`chat-bubble ${mine ? 'mine' : 'theirs'}`}>
                {/* Plain text: React escapes it, so <b> etc. show as typed. */}
                <span className="chat-text">{m.text}</span>
                <span className="chat-meta">
                  {timeOf(m.createdAt)}
                  {m._id === lastSeenId && ' · Seen'}
                </span>
              </li>
            );
          })}
        </ol>

        {error && <p className="alert error" role="alert">{error}</p>}
        {notice && <p className="chat-status small" role="status">{notice}</p>}

        {chat && !chat.open ? (
          <p className="chat-status">{chat.closedReason ?? 'This chat is read-only.'}</p>
        ) : (
          <>
            <div className="quick-replies">
              {QUICK_REPLIES.map((q) => (
                <button key={q} type="button" className="chip" disabled={sending || !chat} onClick={() => send(q)}>
                  {q}
                </button>
              ))}
            </div>
            <form
              className="chat-form"
              onSubmit={(e) => {
                e.preventDefault();
                send(text);
              }}
            >
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={MAX_LENGTH}
                placeholder="Type a message"
                aria-label="Message"
                autoFocus
              />
              <button type="submit" disabled={sending || !text.trim() || !chat}>Send</button>
            </form>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
