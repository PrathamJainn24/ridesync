// What a list shows when it has nothing in it: a short title, a useful
// sentence, and (usually) one action to take next.
// props: title, children (the sentence), action (a link or button)
export default function EmptyState({ title, children, action }) {
  return (
    <div className="empty-state" role="status">
      {title && <p className="title">{title}</p>}
      {children && <p className="muted">{children}</p>}
      {action}
    </div>
  );
}
