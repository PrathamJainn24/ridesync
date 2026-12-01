// "Chat" button with a red badge for unread messages.
export default function ChatButton({ unread = 0, onClick }) {
  return (
    <button
      type="button"
      className="secondary small chat-button"
      onClick={onClick}
      aria-label={unread ? `Chat, ${unread} unread` : 'Chat'}
    >
      Chat
      {unread > 0 && <span className="count">{unread}</span>}
    </button>
  );
}
