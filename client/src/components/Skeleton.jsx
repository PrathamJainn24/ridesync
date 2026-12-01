// Grey shimmering blocks shaped like the content that is loading, instead of
// a bare "Loading…". Screen readers still hear "Loading".

// A few ride-card-shaped blocks (feeds and lists).
export function CardSkeletons({ count = 3 }) {
  return (
    <div className="skeleton-group" role="status" aria-live="polite">
      <span className="sr-only">Loading</span>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="skeleton card-block" />
      ))}
    </div>
  );
}

// A whole page: a title line, a map-sized block and a few lines.
export function PageSkeleton({ map = false }) {
  return (
    <div className="skeleton-group" role="status" aria-live="polite">
      <span className="sr-only">Loading</span>
      <span className="skeleton line" style={{ width: '40%', height: 24 }} />
      {map && <span className="skeleton map-block" />}
      <span className="skeleton line" style={{ width: '90%' }} />
      <span className="skeleton line" style={{ width: '75%' }} />
      <span className="skeleton line" style={{ width: '60%' }} />
    </div>
  );
}

// Just a map-sized block (e.g. while a map's settings load).
export function MapSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading map</span>
      <span className="skeleton map-block" />
    </div>
  );
}
