function shuffle(items) {
  return [...items].sort(() => Math.random() - 0.5);
}

function buildDistribution(selectedQuestions, allowedSublevels) {
  return allowedSublevels.reduce((distribution, sublevel) => {
    distribution[`subnivel${sublevel}`] = selectedQuestions.filter(
      (question) => Number(question.Subnivel) === Number(sublevel)
    ).length;
    return distribution;
  }, {});
}

export function selectQuestionsByDifficultyDistribution({
  questions,
  total,
  allowedSublevels,
  distribution,
}) {
  const selectedById = new Set();
  const warnings = [];
  const missingBySublevel = {};
  const groupedQuestions = allowedSublevels.reduce((groups, sublevel) => {
    groups[sublevel] = shuffle(
      questions.filter((question) => Number(question.Subnivel) === Number(sublevel))
    );
    return groups;
  }, {});
  const selectedQuestions = [];

  allowedSublevels.forEach((sublevel) => {
    const quota = distribution[sublevel] || 0;
    const available = groupedQuestions[sublevel];
    const picked = available.slice(0, quota);

    picked.forEach((question) => {
      selectedById.add(question.id);
      selectedQuestions.push(question);
    });

    groupedQuestions[sublevel] = available.slice(picked.length);

    if (picked.length < quota) {
      missingBySublevel[sublevel] = quota - picked.length;
      warnings.push(
        `No hubo suficientes preguntas de Subnivel ${sublevel}. Faltaron ${
          quota - picked.length
        } para cumplir la distribución ideal.`
      );
    }
  });

  if (selectedQuestions.length < total) {
    const fallbackPool = shuffle(
      allowedSublevels.flatMap((sublevel) => groupedQuestions[sublevel]).filter((question) => !selectedById.has(question.id))
    );
    const needed = total - selectedQuestions.length;
    const fallbackPicked = fallbackPool.slice(0, needed);

    fallbackPicked.forEach((question) => {
      selectedById.add(question.id);
      selectedQuestions.push(question);
    });

    if (fallbackPicked.length > 0) {
      warnings.push(
        `Se completaron ${fallbackPicked.length} pregunta(s) con otros Subniveles permitidos.`
      );
    }
  }

  const missingTotal = Math.max(0, total - selectedQuestions.length);

  if (missingTotal > 0) {
    warnings.push(`No hay suficientes preguntas para completar la actividad. Faltan ${missingTotal}.`);
  }

  return {
    questions: selectedQuestions.slice(0, total),
    warnings,
    missingTotal,
    missingBySublevel,
    idealDistribution: distribution,
    actualDistribution: buildDistribution(selectedQuestions, allowedSublevels),
    idealDistributionMet:
      selectedQuestions.length === total &&
      allowedSublevels.every(
        (sublevel) =>
          buildDistribution(selectedQuestions, allowedSublevels)[`subnivel${sublevel}`] ===
          (distribution[sublevel] || 0)
      ),
  };
}
