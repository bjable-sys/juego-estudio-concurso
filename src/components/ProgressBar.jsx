function ProgressBar({ value = 0, label = 'Progreso' }) {
  const safeValue = Math.min(100, Math.max(0, Math.round(value)));

  return (
    <div className="progress-block" aria-label={`${label}: ${safeValue}%`}>
      <div className="progress-meta">
        <span>{label}</span>
        <strong>{safeValue}%</strong>
      </div>
      <div className="progress-track">
        <span className="progress-fill" style={{ width: `${safeValue}%` }} />
      </div>
    </div>
  );
}

export default ProgressBar;
