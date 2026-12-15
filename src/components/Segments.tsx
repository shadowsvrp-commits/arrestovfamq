/** Шкала из делений (как полоски характеристик в игре). */
export function Segments({ value, total, label, size = 'md' }: { value: number; total: number; label: string; size?: 'sm' | 'md' }) {
  return (
    <div
      className={`segs segs--${size}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={value}
    >
      {Array.from({ length: total }, (_, i) => (
        <span key={i} data-on={i < value} />
      ))}
    </div>
  );
}
