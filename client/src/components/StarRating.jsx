// Five buttons for choosing 1 to 5 stars (or showing a score read-only).
// props: value (0 = none chosen), onChange(n) (leave out for read-only)
export default function StarRating({ value = 0, onChange }) {
  return (
    <span className="stars" role={onChange ? 'radiogroup' : 'img'} aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) =>
        onChange ? (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} star${n > 1 ? 's' : ''}`}
            className={`star ${n <= value ? 'on' : ''}`}
            onClick={() => onChange(n)}
          >
            ★
          </button>
        ) : (
          <span key={n} className={`star ${n <= value ? 'on' : ''}`} aria-hidden="true">
            ★
          </span>
        )
      )}
    </span>
  );
}
