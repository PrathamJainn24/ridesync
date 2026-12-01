import { Link } from 'react-router-dom';
import { rupees } from '../utils/format.js';

// The ride card, used on the feed, My rides and search results.
//   left:  a vertical route "spine": pickup dot, teal line, drop dot, with names
//   right: a fare stub (dashed edge, marigold tint) with the price per seat
//   below: whatever the page passes as children (time, seats, driver, ...)
// With `href`, the whole card is a single link to the ride's page.
//
// props: href, from, to, amount, amountLabel ("per seat"), note, children, footer
export default function RideTicket({ href, from, to, amount, amountLabel = 'per seat', note, children, footer }) {
  const content = (
    <div className="ride-card-main">
      <div className="ride-card-body">
        <ol className="spine">
          <li className="pickup">
            <span className="sr-only">From </span>
            {from}
          </li>
          <li className="drop">
            <span className="sr-only">To </span>
            {to}
          </li>
        </ol>
        {children && <div className="ride-card-meta">{children}</div>}
        {/* The note is user-written: React shows it as plain text, never HTML. */}
        {note && <p className="ride-card-note">{note}</p>}
        {footer}
      </div>
      <div className="fare-stub">
        <span className="amount">{amount === 0 ? 'Free' : rupees(amount)}</span>
        <span className="per">{amountLabel}</span>
      </div>
    </div>
  );

  return href ? (
    <Link to={href} className="ride-card">
      {content}
    </Link>
  ) : (
    <div className="ride-card">{content}</div>
  );
}
