function shuffle(items) {
  return [...items].sort(() => Math.random() - 0.5);
}

export function selectRecoveryQuestions({
  questionBank = [],
  attempts = [],
  article = '',
  courseId = '',
  levelId = '',
  challengeId = '',
  limit = 5,
}) {
  const failedTexts = new Set(
    attempts.flatMap((attempt) => (attempt.failedQuestions || []).map((question) => question.Pregunta))
  );
  const failedArticles = new Set(
    attempts.flatMap((attempt) => (attempt.failedQuestions || []).map((question) => question.Articulo))
  );

  const eligible = questionBank.filter((question) => {
    if (courseId && question.cursoId !== courseId) {
      return false;
    }

    if (levelId && question.nivelId !== levelId) {
      return false;
    }

    if (challengeId && question.retoId !== challengeId) {
      return false;
    }

    if (article && question.Articulo !== article) {
      return false;
    }

    if (!article && failedTexts.size && failedTexts.has(question.Pregunta)) {
      return true;
    }

    if (!article && failedArticles.size && failedArticles.has(question.Articulo)) {
      return true;
    }

    return Boolean(article || challengeId);
  });

  const uniqueById = new Map();

  shuffle(eligible).forEach((question) => {
    uniqueById.set(question.id || question.Pregunta, question);
  });

  return [...uniqueById.values()].slice(0, limit);
}
