export function findChallengeForArticle(courses = [], article = '') {
  for (const course of courses) {
    for (const level of course.sections || []) {
      for (const challenge of level.modules || []) {
        const articles = challenge.articles || challenge.articulos || [];

        if (articles.includes(article)) {
          return { course, level, challenge };
        }
      }
    }
  }

  return null;
}

export function buildCriticalArticles(articleMastery = []) {
  return [...articleMastery]
    .filter((article) => article.answered > 0 && (article.errors > 0 || article.correctRate < 80))
    .sort(
      (a, b) =>
        b.errors - a.errors ||
        a.correctRate - b.correctRate ||
        new Date(b.lastCompletedAt || 0) - new Date(a.lastCompletedAt || 0)
    );
}

export function buildReviewPlan({ criticalArticles = [], courses = [] }) {
  return criticalArticles.slice(0, 3).map((article) => {
    const route = findChallengeForArticle(courses, article.article);
    const reasonParts = [];
    const reference = article.reference || `${article.norma ? `${article.norma} ` : ''}${
      String(article.article || '').toLowerCase().startsWith('art')
        ? article.article
        : `Artículo ${article.article}`
    }`;

    if (article.errors) {
      reasonParts.push(`${article.errors} errores acumulados`);
    }

    reasonParts.push(`${article.correctRate}% de aciertos`);

    if (article.lastResult === 'Fallada') {
      reasonParts.push('fallada en el intento mas reciente');
    }

    return {
      article: article.article,
      norma: article.norma,
      mastery: article.mastery,
      correctRate: article.correctRate,
      errorRate: article.errorRate,
      errors: article.errors,
      answered: article.answered,
      reference,
      route,
      reason: reasonParts.join(', '),
      recommendation: `Repasa ${reference} y luego haz un quiz de recuperacion.`,
    };
  });
}
