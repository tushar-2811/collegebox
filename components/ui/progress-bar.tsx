export function ProgressBar({
  value,
  label,
}: {
  value: number;
  label?: string;
}) {
  const safeValue = Math.min(100, Math.max(0, value));
  return (
    <div className="progress-wrap">
      <div className="progress-label">
        <span>{label ?? "Attendance"}</span>
        <strong>{safeValue.toFixed(1)}%</strong>
      </div>
      <div
        className="progress-track"
        role="progressbar"
        aria-label={label ?? "Attendance"}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={safeValue}
      >
        <div className="progress-bar" style={{ width: `${safeValue}%` }} />
      </div>
    </div>
  );
}
