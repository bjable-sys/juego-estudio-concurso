export function getMasteryState(correctRate = 0) {
  if (correctRate >= 90) {
    return {
      key: 'dominado',
      label: 'Dominado',
      color: 'Azul',
      description: '90% o mas de aciertos',
    };
  }

  if (correctRate >= 80) {
    return {
      key: 'verde',
      label: 'Verde',
      color: 'Verde',
      description: '80% a 89% de aciertos',
    };
  }

  if (correctRate >= 60) {
    return {
      key: 'amarillo',
      label: 'Amarillo',
      color: 'Amarillo',
      description: '60% a 79% de aciertos',
    };
  }

  return {
    key: 'rojo',
    label: 'Rojo',
    color: 'Rojo',
    description: 'Menos de 60% de aciertos',
  };
}

export function calculatePreparationIndex({
  correctRate = 0,
  coverageRate = 0,
  recentRate = 0,
} = {}) {
  // Formula conservadora:
  // 1. Calcula desempeno bruto: 70% aciertos acumulados + 30% desempeno reciente.
  // 2. Lo multiplica por una cobertura minima del 15% a 100%.
  // Asi, un buen resultado en un solo reto no infla la preparacion de todo el curso.
  const performanceScore = correctRate * 0.7 + recentRate * 0.3;
  const coverageFactor = Math.min(1, Math.max(0.15, coverageRate / 100));

  return Math.round(performanceScore * coverageFactor);
}

export function getArticleUniverse(questionBank = [], filter = {}) {
  const articles = new Set();

  questionBank.forEach((question) => {
    if (filter.courseId && question.cursoId !== filter.courseId) {
      return;
    }

    if (filter.levelId && question.nivelId !== filter.levelId) {
      return;
    }

    if (filter.challengeId && question.retoId !== filter.challengeId) {
      return;
    }

    if (question.Articulo) {
      articles.add(`${question.Norma || 'Norma no registrada'}|${question.Articulo}`);
    }
  });

  return articles;
}

export function calculateScopedPreparation({ attempts = [], questionBank = [], filter = {} }) {
  const filteredAnswers = attempts.flatMap((attempt) =>
    (attempt.answers || [])
      .filter((answer) => {
        if (filter.courseId && attempt.courseId !== filter.courseId) {
          return false;
        }

        if (filter.levelId && attempt.sectionId !== filter.levelId) {
          return false;
        }

        if (filter.challengeId && attempt.moduleId !== filter.challengeId) {
          return false;
        }

        return true;
      })
      .map((answer) => ({ ...answer, completedAt: attempt.completedAt }))
  );
  const answered = filteredAnswers.length;
  const correct = filteredAnswers.filter((answer) => answer.Correcta !== false).length;
  const correctRate = answered ? Math.round((correct / answered) * 100) : 0;
  const answeredArticles = new Set(
    filteredAnswers
      .filter((answer) => answer.Articulo)
      .map((answer) => `${answer.Norma || 'Norma no registrada'}|${answer.Articulo}`)
  );
  const totalArticles = getArticleUniverse(questionBank, filter).size;
  const coverageRate = totalArticles ? Math.round((answeredArticles.size / totalArticles) * 100) : 0;
  const recentAnswers = filteredAnswers.slice(-20);
  const recentCorrect = recentAnswers.filter((answer) => answer.Correcta !== false).length;
  const recentRate = recentAnswers.length ? Math.round((recentCorrect / recentAnswers.length) * 100) : correctRate;

  return {
    index: calculatePreparationIndex({ correctRate, coverageRate, recentRate }),
    correctRate,
    coverageRate,
    recentRate,
    answered,
    correct,
  };
}

export function buildArticleMastery(attempts = []) {
  const byArticle = new Map();

  attempts.forEach((attempt) => {
    (attempt.answers || []).forEach((answer) => {
      const article = answer.Articulo || 'Sin articulo';
      const norma = answer.Norma || 'Norma no registrada';
      const key = `${norma}|${article}`;
      const item = byArticle.get(key) || {
        key,
        article,
        norma,
        answered: 0,
        correct: 0,
        errors: 0,
        lastResult: '',
        lastCompletedAt: '',
      };

      item.answered += 1;

      if (answer.Correcta === false) {
        item.errors += 1;
        item.lastResult = 'Fallada';
      } else {
        item.correct += 1;
        item.lastResult = 'Correcta';
      }

      item.lastCompletedAt = attempt.completedAt || item.lastCompletedAt;
      byArticle.set(key, item);
    });
  });

  return [...byArticle.values()].map((item) => {
    const correctRate = item.answered ? Math.round((item.correct / item.answered) * 100) : 0;
    const errorRate = item.answered ? Math.round((item.errors / item.answered) * 100) : 0;

    return {
      ...item,
      correctRate,
      errorRate,
      mastery: getMasteryState(correctRate),
      recommendation: `Repasa el ${item.article}. Tienes ${correctRate}% de aciertos y concentra ${item.errors} errores.`,
    };
  });
}
