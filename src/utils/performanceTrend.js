export function buildPerformanceTrend(groups = {}) {
  return Object.values(groups)
    .map((group) => {
      const orderedAttempts = [...group.attempts].sort(
        (a, b) => new Date(a.completedAt || 0) - new Date(b.completedAt || 0)
      );
      const firstAttempt = orderedAttempts[0];
      const lastAttempt = orderedAttempts.at(-1);
      const bestAttempt = orderedAttempts.reduce(
        (best, attempt) => (!best || attempt.percentage > best.percentage ? attempt : best),
        null
      );
      const delta = (lastAttempt?.percentage || 0) - (firstAttempt?.percentage || 0);

      return {
        id: group.id,
        title: group.title,
        attemptsCount: orderedAttempts.length,
        firstAttempt,
        lastAttempt,
        bestAttempt,
        delta,
        trend:
          delta >= 10
            ? 'Mejorando'
            : delta <= -10
              ? 'Bajando'
              : 'Estable',
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}
