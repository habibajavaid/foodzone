export default function PlateSelector({ value, onChange, max, disabled = false }) {
  const ceiling = Math.max(1, Math.min(25, Number(max) || 1));
  const current = Math.min(ceiling, Math.max(1, Number(value) || 1));

  const set = (next) => {
    if (disabled) return;
    onChange(Math.min(ceiling, Math.max(1, next)));
  };

  const quickAmounts = [1, 2, 4, 6, 8, 10].filter((amount) => amount < ceiling);

  return (
    <div className={`plate-picker ${disabled ? 'plate-picker--disabled' : ''}`}>
      <div className="plate-picker__row">
        <button
          type="button"
          className="plate-picker__step"
          onClick={() => set(current - 1)}
          disabled={disabled || current <= 1}
          aria-label="Remove one plate"
        >
          &minus;
        </button>
        <div className="plate-picker__value">
          <strong>{current}</strong>
          <span>{current === 1 ? 'plate' : 'plates'}</span>
        </div>
        <button
          type="button"
          className="plate-picker__step"
          onClick={() => set(current + 1)}
          disabled={disabled || current >= ceiling}
          aria-label="Add one plate"
        >
          +
        </button>
      </div>

      <div className="plate-picker__quick">
        {quickAmounts.map((amount) => (
          <button
            key={amount}
            type="button"
            className={`plate-chip ${current === amount ? 'is-active' : ''}`}
            onClick={() => set(amount)}
            disabled={disabled}
          >
            {amount}
          </button>
        ))}
        {ceiling > 1 && (
          <button
            type="button"
            className={`plate-chip ${current === ceiling ? 'is-active' : ''}`}
            onClick={() => set(ceiling)}
            disabled={disabled}
          >
            All {ceiling}
          </button>
        )}
      </div>
      <p className="plate-picker__hint">Maximum {ceiling} for this post, up to 25 per reservation.</p>
    </div>
  );
}
