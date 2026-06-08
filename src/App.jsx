import { useEffect, useMemo, useState } from 'react';
import ProgressBar from './components/ProgressBar.jsx';
import StatCard from './components/StatCard.jsx';
import { courses as baseCourses } from './data/courses.js';
import { questions } from './data/questions.js';
import { prepareExcelImport } from './utils/excelImporter.js';
import {
  clearImportedQuestions,
  getImportedQuestions,
  saveImportedQuestions,
} from './utils/questionValidation.js';
import { downloadQuestionTemplate } from './utils/templateGenerator.js';
import {
  getActiveCourses,
  hasCustomCourses,
  saveCustomCourses,
} from './utils/contentStorage.js';
import { selectQuestionsByDifficultyDistribution } from './utils/questionSelection.js';
import {
  buildArticleMastery,
  calculateScopedPreparation,
  getMasteryState,
} from './utils/mastery.js';
import { buildCriticalArticles, buildReviewPlan } from './utils/reviewPlan.js';
import { buildPerformanceTrend } from './utils/performanceTrend.js';
import { selectRecoveryQuestions } from './utils/recoveryQuiz.js';
import {
  getSoundPreference,
  playCorrectSound,
  playSuccessSound,
  playWrongSound,
  setSoundPreference,
} from './utils/soundManager.js';
import {
  createBackup,
  downloadBackup,
  inspectAppStorage,
  readBackupFile,
  resetDataSlice,
  restoreBackup,
} from './utils/backupManager.js';
import {
  downloadCloudData,
  getCloudConfigStatus,
  testCloudConnection,
  uploadLocalDataToCloud,
} from './services/cloudStorageService.js';
import {
  compareLocalAndCloudStructure,
  countAcademicStructure,
  downloadAcademicStructureFromCloud,
  getCloudAcademicSummary,
  mergeAcademicStructure,
  uploadAcademicStructureToCloud,
} from './services/cloudAcademicService.js';
import {
  compareLocalAndCloudQuestions,
  deleteCloudQuestion,
  deleteCloudQuestionsByScope,
  downloadQuestionsFromCloud,
  estimateQuestionUpload,
  getCloudQuestionSummary,
  mergeQuestions,
  replaceCloudQuestionBank,
  updateCloudQuestion,
  upsertQuestionsToCloud,
} from './services/cloudQuestionService.js';
import {
  compareLocalAndCloudProgress,
  countLocalProgress,
  downloadProgressFromCloud,
  getCloudProgressDeletionSummary,
  markCloudProgressDeleted,
  mergeProgressHistory,
  uploadLocalProgressToCloud,
} from './services/cloudProgressService.js';
import {
  downloadCloudBackup,
  exportCloudAcademicStructureBackup,
  exportCloudAdminFullBackup,
  exportCloudQuestionBankBackup,
  exportCloudUserProgressBackup,
  readCloudBackupFile,
  restoreCloudAcademicStructure,
  restoreCloudAdminBackup,
  restoreCloudQuestionBank,
  restoreCloudUserProgress,
} from './services/cloudBackupService.js';
import { storageService } from './services/storageService.js';
import {
  getSessionWithProfile,
  onAuthStateChange,
  runSupabaseAuthDiagnostic,
  signInWithPassword,
  signOut,
  signUpWithPassword,
} from './services/authService.js';
import { deactivateCurrentCloudProfile } from './services/cloudUserService.js';
import {
  applyQuestionImportMode,
  deleteQuestionById,
  deleteQuestionsByScope,
  estimateImportMode,
  exportQuestionsToExcel,
  getQuestionImportHistory,
  isQuestionActive,
  normalizeImportedQuestionsForBank,
  saveQuestionImportHistory,
  upsertQuestion,
  validateQuestionBankRows,
} from './utils/questionBankManager.js';
import {
  ensureUserProgress,
  deleteModuleHistory,
  getActiveUser,
  getUsers,
  resetModuleVisibleProgress,
  resetUserProgress,
  saveMiniQuizAttempt,
  saveSectionEvaluationAttempt,
  saveSimulationAttempt,
  saveUser,
  setActiveUser,
} from './utils/storage.js';

const QUIZ_SIZE = 5;
const EVALUATION_SIZE = 12;
const OPTIONS = ['A', 'B', 'C'];
const CHALLENGE_QUIZ_TYPE = 'Quiz de reto';
const LEVEL_BOSS_EVALUATION_TYPE = 'Evaluación de Jefe de nivel';
const CHALLENGE_QUIZ_DISTRIBUTION = { 1: 2, 2: 2, 3: 1 };
const LEVEL_EVALUATION_DISTRIBUTION = { 3: 4, 4: 5, 5: 3 };
const RECOVERY_QUIZ_TYPE = 'recuperacion';
const SIMULATION_TYPE = 'simulacro';
const DEFAULT_SIMULATION_SIZE = 20;

function normalizeAttemptType(type) {
  if (type === RECOVERY_QUIZ_TYPE || type === 'Quiz de recuperacion') {
    return RECOVERY_QUIZ_TYPE;
  }

  if (type === 'mini quiz') {
    return CHALLENGE_QUIZ_TYPE;
  }

  if (type === 'evaluación de sección') {
    return LEVEL_BOSS_EVALUATION_TYPE;
  }

  return type || CHALLENGE_QUIZ_TYPE;
}

function challengeProgressKey(levelId, challengeId) {
  return levelId ? `${levelId}/${challengeId}` : challengeId;
}

function hasMaterials(entity) {
  return (entity?.materiales || []).length > 0;
}

function resolveMaterialUrl(material) {
  const rawUrl = material?.url || material?.archivo || '';

  if (!rawUrl) {
    return '';
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(rawUrl)) {
    return rawUrl;
  }

  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const normalizedPath = rawUrl.replace(/^\/+/, '');

  return `${normalizedBase}${normalizedPath}`;
}

function getMaterialTypeLabel(type = '') {
  const normalizedType = type.toLowerCase();

  if (normalizedType === 'pdf') {
    return 'PDF';
  }

  if (['word', 'doc', 'docx'].includes(normalizedType)) {
    return 'Word';
  }

  return 'Enlace';
}

function getLevelStudyMaterials(level) {
  const levelMaterials = (level?.materiales || []).map((material) => ({
    ...material,
    source: level.title,
  }));
  const challengeMaterials = (level?.modules || level?.challenges || []).flatMap((challenge) =>
    (challenge.materiales || []).map((material) => ({
      ...material,
      source: challenge.title,
    }))
  );

  return [...levelMaterials, ...challengeMaterials];
}

function getChallengeProgress(courseProgress, levelId, challengeId) {
  return (
    courseProgress?.modules?.[challengeProgressKey(levelId, challengeId)] ||
    courseProgress?.modules?.[challengeId]
  );
}

function shuffle(items) {
  return [...items].sort(() => Math.random() - 0.5);
}

function getChallengeQuestions(courseId, levelId, challengeId, questionBank = questions) {
  const eligibleQuestions = questionBank.filter(
      (question) =>
        isQuestionActive(question) &&
        question.cursoId === courseId &&
        question.nivelId === levelId &&
        question.retoId === challengeId &&
        [1, 2, 3].includes(Number(question.Subnivel))
    );

  return selectQuestionsByDifficultyDistribution({
    questions: eligibleQuestions,
    total: QUIZ_SIZE,
    allowedSublevels: [1, 2, 3],
    distribution: CHALLENGE_QUIZ_DISTRIBUTION,
  });
}

function mergeQuestionBank(baseQuestions, importedQuestions) {
  const bankById = new Map(baseQuestions.map((question) => [question.id, question]));

  importedQuestions.forEach((question) => {
    bankById.set(question.id, question);
  });

  return [...bankById.values()];
}

function getLevelQuestionPool(courseId, level, questionBank = questions) {
  const challengeIds = new Set((level.challenges || level.modules || []).map((challenge) => challenge.id));

  return questionBank.filter(
    (question) =>
      isQuestionActive(question) &&
      question.cursoId === courseId &&
      question.nivelId === level.id &&
      challengeIds.has(question.retoId) &&
      [3, 4, 5].includes(Number(question.Subnivel))
  );
}

function getLevelQuestions(courseId, level, questionBank = questions) {
  return selectQuestionsByDifficultyDistribution({
    questions: getLevelQuestionPool(courseId, level, questionBank),
    total: EVALUATION_SIZE,
    allowedSublevels: [3, 4, 5],
    distribution: LEVEL_EVALUATION_DISTRIBUTION,
  });
}

function buildSimulationDistribution(total, minSublevel = 3, maxSublevel = 5) {
  const allowed = [3, 4, 5].filter((sublevel) => sublevel >= minSublevel && sublevel <= maxSublevel);
  const distribution = {};
  let assigned = 0;

  allowed.forEach((sublevel, index) => {
    const isLast = index === allowed.length - 1;
    const quota = isLast ? total - assigned : Math.floor(total / allowed.length);
    distribution[sublevel] = quota;
    assigned += quota;
  });

  return distribution;
}

function getSimulationQuestions({
  courseId,
  levelIds,
  total = DEFAULT_SIMULATION_SIZE,
  minSublevel = 3,
  maxSublevel = 5,
  questionBank = questions,
  excludeFailedKeys = new Set(),
  excludeNeverAnsweredKeys = null,
}) {
  const allowedSublevels = [3, 4, 5].filter((sublevel) => sublevel >= minSublevel && sublevel <= maxSublevel);
  const selectedLevelIds = new Set(levelIds);
  const eligibleQuestions = questionBank.filter(
    (question) =>
      isQuestionActive(question) &&
      question.cursoId === courseId &&
      selectedLevelIds.has(question.nivelId) &&
      allowedSublevels.includes(Number(question.Subnivel)) &&
      !excludeFailedKeys.has(question.id) &&
      !excludeFailedKeys.has(question.Pregunta) &&
      (!excludeNeverAnsweredKeys ||
        excludeNeverAnsweredKeys.has(question.id) ||
        excludeNeverAnsweredKeys.has(question.Pregunta))
  );

  return selectQuestionsByDifficultyDistribution({
    questions: eligibleQuestions,
    total,
    allowedSublevels,
    distribution: buildSimulationDistribution(total, minSublevel, maxSublevel),
  });
}

function buildQuestionHistorySets(userProgress) {
  const answered = new Set();
  const failed = new Set();

  (userProgress?.history || []).forEach((attempt) => {
    (attempt.answers || []).forEach((answer) => {
      const key = answer.id || answer.questionId || answer.Pregunta;

      if (key) {
        answered.add(key);
      }

      if (key && answer.Correcta === false) {
        failed.add(key);
      }
    });

    (attempt.failedQuestions || []).forEach((question) => {
      if (question.id) failed.add(question.id);
      if (question.Pregunta) failed.add(question.Pregunta);
    });
  });

  return { answered, failed };
}

function getChallengeArticles(courseId, levelId, challengeId, questionBank = questions) {
  const articles = questionBank
    .filter(
      (question) =>
        isQuestionActive(question) &&
        question.cursoId === courseId &&
        question.nivelId === levelId &&
        question.retoId === challengeId
    )
    .map((question) => ({
      article: question.Articulo,
      norma: question.Norma,
      text: question['Transcripcion literal'],
    }));
  const uniqueArticles = new Map();

  articles.forEach((item) => {
    if (!uniqueArticles.has(item.article)) {
      uniqueArticles.set(item.article, item);
    }
  });

  return [...uniqueArticles.values()];
}

function buildResult(answers, extra = {}) {
  const correctAnswers = answers.filter((answer) => answer.isCorrect);
  const failedAnswers = answers.filter((answer) => !answer.isCorrect);
  const articleCounts = failedAnswers.reduce((counts, answer) => {
    const article = answer.question.Articulo;
    counts[article] = (counts[article] || 0) + 1;
    return counts;
  }, {});
  const mostFailedArticles = Object.entries(articleCounts)
    .map(([article, count]) => ({ article, count }))
    .sort((a, b) => b.count - a.count);
  const topArticle = mostFailedArticles[0]?.article;
  const attemptAnswers = answers.map((answer) => ({
    Pregunta: answer.question.Pregunta,
    RespuestaUsuario: answer.selected,
    RespuestaCorrecta: answer.question.Respuesta,
    Correcta: answer.isCorrect,
    Articulo: answer.question.Articulo,
    Norma: answer.question.Norma,
    Subnivel: answer.question.Subnivel,
  }));

  return {
    ...extra,
    totalQuestions: answers.length,
    correct: correctAnswers.length,
    errors: failedAnswers.length,
    percentage: Math.round((correctAnswers.length / answers.length) * 100),
    correctQuestions: correctAnswers.map((answer) => ({
      Pregunta: answer.question.Pregunta,
      RespuestaUsuario: answer.selected,
      RespuestaCorrecta: answer.question.Respuesta,
      Articulo: answer.question.Articulo,
    })),
    failedQuestions: failedAnswers.map((answer) => ({
      Pregunta: answer.question.Pregunta,
      RespuestaUsuario: answer.selected,
      RespuestaCorrecta: answer.question.Respuesta,
      Articulo: answer.question.Articulo,
      'Transcripcion literal': answer.question['Transcripcion literal'],
      Justificacion: answer.question.Justificacion,
    })),
    mostFailedArticles,
    recommendation: topArticle
      ? `Debes repasar principalmente el ${topArticle}, porque fue el que más fallaste.`
      : 'Buen resultado: no hubo artículos fallados en esta evaluación.',
    answers: attemptAnswers,
    articleMastery: buildArticleMastery([{ answers: attemptAnswers }]),
    nextAction: topArticle
      ? `Siguiente accion recomendada: repasar ${topArticle} y hacer Quiz de recuperacion.`
      : 'Siguiente accion recomendada: avanzar al siguiente reto o realizar una evaluacion de nivel.',
  };
}

function getCourseMetrics(course, courseProgress) {
  const modules = course.sections.flatMap((section) => section.modules);
  const sections = course.sections;
  const completedModules = course.sections.reduce(
    (count, section) =>
      count +
      section.modules.filter(
        (module) => (getChallengeProgress(courseProgress, section.id, module.id)?.attempts || []).length > 0
      ).length,
    0
  );
  const completedSections = sections.filter(
    (section) => (courseProgress?.sections?.[section.id]?.attempts || []).length > 0
  ).length;
  const totalActivities = modules.length + sections.length;
  const completedActivities = completedModules + completedSections;

  return {
    modules: modules.length,
    sections: sections.length,
    completedModules,
    completedSections,
    percent: totalActivities ? Math.round((completedActivities / totalActivities) * 100) : 0,
  };
}

function getSectionMetrics(section, courseProgress) {
  const completedModules = section.modules.filter(
    (module) => (getChallengeProgress(courseProgress, section.id, module.id)?.attempts || []).length > 0
  ).length;
  const evaluationAttempts = courseProgress?.sections?.[section.id]?.attempts?.length || 0;
  const totalActivities = section.modules.length + 1;
  const completedActivities = completedModules + (evaluationAttempts > 0 ? 1 : 0);

  return {
    completedModules,
    evaluationAttempts,
    percent: Math.round((completedActivities / totalActivities) * 100),
  };
}

function getModuleMetrics(module, courseProgress, levelId = '') {
  const attempts = getChallengeProgress(courseProgress, levelId, module.id)?.attempts || [];
  const lastAttempt = attempts.at(-1);

  return {
    attempts: attempts.length,
    percent: lastAttempt?.percentage || 0,
    status: attempts.length ? 'Con avance' : 'Pendiente',
  };
}

function findQuestionMeta(questionLike, questionBank = questions) {
  return (
    questionBank.find((question) => question.Pregunta === questionLike?.Pregunta) ||
    questionBank.find(
      (question) =>
        question.Articulo === questionLike?.Articulo &&
        (!questionLike?.cursoId || question.cursoId === questionLike.cursoId) &&
        (!questionLike?.nivelId || question.nivelId === questionLike.nivelId) &&
        (!questionLike?.retoId || question.retoId === questionLike.retoId)
    ) ||
    questionBank.find((question) => question.Articulo === questionLike?.Articulo) ||
    {}
  );
}

function formatArticleReference({ norma = '', article = '' } = {}) {
  const cleanNorma = norma && norma !== 'Norma no registrada' ? norma : '';
  const cleanArticle = String(article || '').trim();
  const articleLabel = cleanArticle.toLowerCase().startsWith('art')
    ? cleanArticle
    : `Artículo ${cleanArticle || 'sin registrar'}`;

  return cleanNorma ? `${cleanNorma} ${articleLabel}` : articleLabel;
}

function enrichAttemptsWithQuestionMeta(attempts = [], questionBank = questions) {
  return attempts.map((attempt) => ({
    ...attempt,
    answers: (attempt.answers || []).map((answer) => {
      const meta = findQuestionMeta(
        {
          Pregunta: answer.Pregunta,
          Articulo: answer.Articulo,
          cursoId: answer.cursoId || answer.courseId || attempt.courseId,
          nivelId: answer.nivelId || answer.levelId || attempt.sectionId,
          retoId: answer.retoId || answer.challengeId || attempt.moduleId,
        },
        questionBank
      );

      return {
        ...answer,
        Articulo: answer.Articulo || meta.Articulo,
        Norma: answer.Norma || meta.Norma,
        Subnivel: answer.Subnivel || meta.Subnivel,
      };
    }),
    failedQuestions: (attempt.failedQuestions || []).map((question) => {
      const meta = findQuestionMeta(question, questionBank);

      return {
        ...question,
        Articulo: question.Articulo || meta.Articulo,
        Norma: question.Norma || meta.Norma,
      };
    }),
  }));
}

function average(items) {
  if (!items.length) {
    return 0;
  }

  return Math.round(items.reduce((sum, item) => sum + Number(item.percentage || 0), 0) / items.length);
}

function sortPerformance(groups, direction = 'desc') {
  return Object.values(groups)
    .map((group) => ({
      ...group,
      average: average(group.attempts),
      attemptsCount: group.attempts.length,
    }))
    .sort((a, b) => (direction === 'desc' ? b.average - a.average : a.average - b.average));
}

function collectUserAttempts(userProgress, courseList) {
  const attempts = [];
  const seenAttempts = new Set();

  courseList.forEach((course) => {
    const courseProgress = userProgress?.courses?.[course.id];

    course.sections.forEach((section) => {
      section.modules.forEach((module) => {
        const moduleAttempts = getChallengeProgress(courseProgress, section.id, module.id)?.attempts || [];

        moduleAttempts.forEach((attempt, index) => {
          const normalizedAttempt = {
            ...attempt,
            id: `mini-${course.id}-${module.id}-${attempt.completedAt || index}`,
            type: normalizeAttemptType(attempt.type),
            courseId: course.id,
            courseTitle: attempt.courseTitle || course.title,
            sectionId: section.id,
            sectionTitle: attempt.sectionTitle || section.title,
            moduleId: module.id,
            moduleTitle: attempt.moduleTitle || module.title,
            totalQuestions: attempt.totalQuestions || attempt.answers?.length || QUIZ_SIZE,
            correct: Number(attempt.correct || 0),
            errors: Number(attempt.errors || 0),
            percentage: Number(attempt.percentage || 0),
            completedAt: attempt.completedAt || attempt.fecha || '',
          };

          attempts.push(normalizedAttempt);
          seenAttempts.add(`${normalizedAttempt.type}|${normalizedAttempt.completedAt}|${module.id}`);
        });
      });

      const sectionAttempts = courseProgress?.sections?.[section.id]?.attempts || [];

      sectionAttempts.forEach((attempt, index) => {
        const normalizedAttempt = {
          ...attempt,
          id: `evaluation-${course.id}-${section.id}-${attempt.completedAt || index}`,
          type: normalizeAttemptType(attempt.type),
          courseId: course.id,
          courseTitle: attempt.courseTitle || course.title,
          sectionId: section.id,
          sectionTitle: attempt.sectionTitle || section.title,
          moduleId: '',
          moduleTitle: '',
          totalQuestions: attempt.totalQuestions || attempt.answers?.length || EVALUATION_SIZE,
          correct: Number(attempt.correct || 0),
          errors: Number(attempt.errors || 0),
          percentage: Number(attempt.percentage || 0),
          completedAt: attempt.completedAt || attempt.fecha || '',
        };

        attempts.push(normalizedAttempt);
        seenAttempts.add(`${LEVEL_BOSS_EVALUATION_TYPE}|${normalizedAttempt.completedAt}|${section.id}`);
      });
    });
  });

  (userProgress?.history || []).forEach((item, index) => {
    const type = normalizeAttemptType(item.tipo || item.type);
    const completedAt = item.fecha || item.completedAt || '';
    const moduleId = item.moduleId || '';
    const sectionId = item.sectionId || '';
    const dedupeKey = `${type}|${completedAt}|${moduleId || sectionId}`;

    if (seenAttempts.has(dedupeKey)) {
      return;
    }

    attempts.push({
      id: `history-${index}-${completedAt}`,
      type,
      courseId: item.courseId || '',
      courseTitle: item.curso || item.courseTitle || 'Curso no registrado',
      sectionId,
      sectionTitle: item.nivel || item.seccion || item.sectionTitle || '',
      moduleId,
      moduleTitle: item.reto || item.modulo || item.moduleTitle || '',
      totalQuestions: item.numeroPreguntas || item.totalQuestions || item.answers?.length || 0,
      correct: Number(item.aciertos || item.correct || 0),
      errors: Number(item.errores || item.errors || 0),
      percentage: Number(item.porcentaje || item.percentage || 0),
      completedAt,
      failedQuestions: item.failedQuestions || [],
      answers: item.answers || [],
      difficultyDistribution: item.difficultyDistribution || {},
      distributionWarnings: item.distributionWarnings || [],
    });
  });

  return attempts.sort((a, b) => new Date(b.completedAt || 0) - new Date(a.completedAt || 0));
}

function buildArticleStats(attempts, questionBank = questions) {
  const articleMap = {};
  const totalErrors = attempts.reduce((sum, attempt) => sum + Number(attempt.errors || 0), 0);

  function ensureArticleEntry({ article, norma }) {
    const cleanArticle = article || 'Sin articulo';

    if (!articleMap[cleanArticle]) {
      articleMap[cleanArticle] = {
        article: cleanArticle,
        norma: norma || 'Norma no registrada',
        errors: 0,
        answered: 0,
      };
    }

    if ((!articleMap[cleanArticle].norma || articleMap[cleanArticle].norma === 'Norma no registrada') && norma) {
      articleMap[cleanArticle].norma = norma;
    }

    return articleMap[cleanArticle];
  }

  attempts.forEach((attempt) => {
    if (attempt.answers?.length) {
      attempt.answers.forEach((answer) => {
        const meta = findQuestionMeta(
          {
            Pregunta: answer.Pregunta,
            Articulo: answer.Articulo,
            cursoId: answer.cursoId || attempt.courseId,
            nivelId: answer.nivelId || attempt.sectionId,
            retoId: answer.retoId || attempt.moduleId,
          },
          questionBank
        );
        const entry = ensureArticleEntry({
          article: answer.Articulo || meta.Articulo,
          norma: answer.Norma || meta.Norma,
        });

        entry.answered += 1;

        if (answer.Correcta === false) {
          entry.errors += 1;
        }
      });
      return;
    }

    (attempt.failedQuestions || []).forEach((question) => {
      const meta = findQuestionMeta(question, questionBank);
      const entry = ensureArticleEntry({
        article: question.Articulo || meta.Articulo,
        norma: question.Norma || meta.Norma,
      });

      entry.errors += 1;
      entry.answered += 1;
    });
  });

  return Object.values(articleMap)
    .map((item) => ({
      ...item,
      reference: formatArticleReference(item),
      errorRate: item.answered ? Math.round((item.errors / item.answered) * 100) : 0,
      errorShare: totalErrors ? Math.round((item.errors / totalErrors) * 100) : 0,
      recommendation: `Repasa ${formatArticleReference(item)} porque concentra ${
        totalErrors ? Math.round((item.errors / totalErrors) * 100) : 0
      }% de tus errores.`,
    }))
    .sort((a, b) => b.errors - a.errors || b.errorRate - a.errorRate);
}
function buildUserStats(userProgress, courseList, allCourseMetrics, generalProgress, questionBank = questions) {
  const attempts = enrichAttemptsWithQuestionMeta(collectUserAttempts(userProgress, courseList), questionBank);
  const miniAttempts = attempts.filter((attempt) => attempt.type === CHALLENGE_QUIZ_TYPE);
  const evaluationAttempts = attempts.filter((attempt) => attempt.type === LEVEL_BOSS_EVALUATION_TYPE);
  const recoveryAttempts = attempts.filter((attempt) => attempt.type === RECOVERY_QUIZ_TYPE);
  const totalQuestions = attempts.reduce((sum, attempt) => sum + Number(attempt.totalQuestions || 0), 0);
  const totalCorrect = attempts.reduce((sum, attempt) => sum + Number(attempt.correct || 0), 0);
  const totalErrors = attempts.reduce((sum, attempt) => sum + Number(attempt.errors || 0), 0);
  const moduleGroups = {};
  const sectionGroups = {};

  miniAttempts.forEach((attempt) => {
    const key = challengeProgressKey(attempt.sectionId, attempt.moduleId || attempt.moduleTitle);
    moduleGroups[key] = moduleGroups[key] || {
      id: key,
      title: attempt.moduleTitle || 'Reto sin nombre',
      attempts: [],
    };
    moduleGroups[key].attempts.push(attempt);
  });

  evaluationAttempts.forEach((attempt) => {
    const key = attempt.sectionId || attempt.sectionTitle;
    sectionGroups[key] = sectionGroups[key] || {
      id: key,
      title: attempt.sectionTitle || 'Nivel sin nombre',
      attempts: [],
    };
    sectionGroups[key].attempts.push(attempt);
  });

  const articleStats = buildArticleStats(attempts, questionBank);
  const articleMastery = buildArticleMastery(attempts).map((item) => ({
    ...item,
    reference: formatArticleReference(item),
    recommendation: `Repasa ${formatArticleReference(item)}. Tienes ${item.correctRate}% de aciertos y concentra ${item.errors} errores.`,
  }));
  const criticalArticles = buildCriticalArticles(articleMastery);
  const reviewPlan = buildReviewPlan({ criticalArticles, courses: courseList });
  const preparation = calculateScopedPreparation({ attempts, questionBank });
  const sublevelStats = attempts.reduce((statsBySublevel, attempt) => {
    (attempt.answers || []).forEach((answer) => {
      const meta = findQuestionMeta({ Pregunta: answer.Pregunta, Articulo: answer.Articulo }, questionBank);
      const sublevel = Number(meta.Subnivel || answer.Subnivel || 0);

      if (!sublevel) {
        return;
      }

      statsBySublevel[sublevel] = statsBySublevel[sublevel] || {
        sublevel,
        answered: 0,
        correct: 0,
        errors: 0,
      };
      statsBySublevel[sublevel].answered += 1;

      if (answer.Correcta === false) {
        statsBySublevel[sublevel].errors += 1;
      } else {
        statsBySublevel[sublevel].correct += 1;
      }
    });

    return statsBySublevel;
  }, {});
  const moduleBest = sortPerformance(moduleGroups, 'desc');
  const moduleWorst = sortPerformance(moduleGroups, 'asc');
  const sectionBest = sortPerformance(sectionGroups, 'desc');
  const sectionWorst = sortPerformance(sectionGroups, 'asc');
  const averageScore = totalQuestions ? Math.round((totalCorrect / totalQuestions) * 100) : 0;
  const bestAttempt = attempts.reduce(
    (best, attempt) => (!best || attempt.percentage > best.percentage ? attempt : best),
    null
  );
  const lastAttempt = attempts[0] || null;
  const modules = courseList.flatMap((course) => course.sections.flatMap((section) => section.modules));
  const attemptedModuleIds = new Set(
    miniAttempts
      .map((attempt) => challengeProgressKey(attempt.sectionId, attempt.moduleId))
      .filter(Boolean)
  );
  const criticalArticle = criticalArticles[0] || articleStats[0];
  const weakModule = moduleWorst[0];
  const weakSection = sectionWorst[0];

  return {
    attempts,
    questionBank,
    miniAttempts,
    evaluationAttempts,
    recoveryAttempts,
    totalQuestions,
    totalCorrect,
    totalErrors,
    averageScore,
    bestAttempt,
    lastAttempt,
    articleStats,
    articleMastery,
    criticalArticles,
    reviewPlan,
    preparation,
    sublevelStats: Object.values(sublevelStats)
      .map((item) => ({
        ...item,
        percentage: item.answered ? Math.round((item.correct / item.answered) * 100) : 0,
      }))
      .sort((a, b) => a.sublevel - b.sublevel),
    moduleBest,
    moduleWorst,
    sectionBest,
    sectionWorst,
    modulesAttempted: attemptedModuleIds.size,
    modulesPending: Math.max(0, modules.length - attemptedModuleIds.size),
    evaluationsDone: evaluationAttempts.length,
    preparationByCourse: courseList.map((course) => ({
      course,
      preparation: calculateScopedPreparation({ attempts, questionBank, filter: { courseId: course.id } }),
    })),
    preparationByLevel: courseList.flatMap((course) =>
      course.sections.map((section) => ({
        course,
        section,
        preparation: calculateScopedPreparation({
          attempts,
          questionBank,
          filter: { courseId: course.id, levelId: section.id },
        }),
      }))
    ),
    preparationByChallenge: courseList.flatMap((course) =>
      course.sections.flatMap((section) =>
        section.modules.map((module) => ({
          course,
          section,
          module,
          preparation: calculateScopedPreparation({
            attempts,
            questionBank,
            filter: { courseId: course.id, levelId: section.id, challengeId: module.id },
          }),
        }))
      )
    ),
    progressByCourse: allCourseMetrics,
    progressBySection: courseList.flatMap((course) =>
      course.sections.map((section) => ({
        course,
        section,
        metrics: getSectionMetrics(section, userProgress?.courses?.[course.id]),
      }))
    ),
    moduleEvolution: Object.values(moduleGroups)
      .map((group) => {
        const orderedAttempts = [...group.attempts].sort(
          (a, b) => new Date(a.completedAt || 0) - new Date(b.completedAt || 0)
        );
        const firstAttempt = orderedAttempts[0];
        const lastAttempt = orderedAttempts.at(-1);
        const delta = (lastAttempt?.percentage || 0) - (firstAttempt?.percentage || 0);

        return {
          id: group.id,
          title: group.title,
          attemptsCount: orderedAttempts.length,
          firstAttempt,
          lastAttempt,
          bestAttempt: orderedAttempts.reduce(
            (best, attempt) => (!best || attempt.percentage > best.percentage ? attempt : best),
            null
          ),
          delta,
          trend: delta > 0 ? 'Mejoró' : delta < 0 ? 'Empeoró' : 'Se mantuvo',
        };
      })
      .sort((a, b) => a.title.localeCompare(b.title)),
    generalProgress,
    studyRecommendation: criticalArticle
      ? `Tu prioridad de repaso es: ${criticalArticle.reference || formatArticleReference(criticalArticle)}${
          weakModule ? `, reto ${weakModule.title}` : ''
        }${weakSection ? `, nivel ${weakSection.title}` : ''}, porque concentra tu mayor riesgo de error.`
      : 'Tu prioridad ahora es completar más quizzes de reto y evaluaciones para detectar debilidades reales.',
  };
}

function filterAttemptsByCourse(attempts, courseId) {
  return attempts.filter((attempt) => attempt.courseId === courseId);
}

function buildCourseDiagnostic({ course, allAttempts, questionBank }) {
  const attempts = enrichAttemptsWithQuestionMeta(filterAttemptsByCourse(allAttempts, course.id), questionBank);
  const totalQuestions = attempts.reduce((sum, attempt) => sum + Number(attempt.totalQuestions || 0), 0);
  const totalCorrect = attempts.reduce((sum, attempt) => sum + Number(attempt.correct || 0), 0);
  const totalErrors = attempts.reduce((sum, attempt) => sum + Number(attempt.errors || 0), 0);
  const articleMastery = buildArticleMastery(attempts).map((item) => ({
    ...item,
    reference: formatArticleReference(item),
    recommendation: `Repasa ${formatArticleReference(item)}. Tienes ${item.correctRate}% de aciertos y concentra ${item.errors} errores.`,
  }));
  const criticalArticles = buildCriticalArticles(articleMastery);
  const reviewPlan = buildReviewPlan({ criticalArticles, courses: [course] });
  const preparation = calculateScopedPreparation({
    attempts,
    questionBank,
    filter: { courseId: course.id },
  });
  const levelDiagnostics = course.sections.map((section) => {
    const levelAttempts = attempts.filter((attempt) => attempt.sectionId === section.id);
    const miniAttempts = levelAttempts.filter((attempt) => attempt.moduleId);
    const attemptedChallengeIds = new Set(miniAttempts.map((attempt) => attempt.moduleId));
    const preparationByLevel = calculateScopedPreparation({
      attempts,
      questionBank,
      filter: { courseId: course.id, levelId: section.id },
    });

    return {
      section,
      preparation: preparationByLevel,
      attemptedChallenges: attemptedChallengeIds.size,
      status: getPreparationStatus(preparationByLevel.index),
      challenges: section.modules.map((module) =>
        buildChallengeDiagnostic({ course, section, module, attempts, questionBank })
      ),
    };
  });

  return {
    course,
    attempts,
    recentAttempts: attempts.slice(0, 5),
    totalQuestions,
    totalCorrect,
    totalErrors,
    correctRate: totalQuestions ? Math.round((totalCorrect / totalQuestions) * 100) : 0,
    lastAttempt: attempts[0] || null,
    preparation,
    articleMastery,
    criticalArticles,
    reviewPlan,
    levelDiagnostics,
  };
}

function buildChallengeDiagnostic({ course, section, module, attempts, questionBank }) {
  const challengeAttempts = attempts.filter(
    (attempt) => attempt.sectionId === section.id && attempt.moduleId === module.id
  );
  const preparation = calculateScopedPreparation({
    attempts,
    questionBank,
    filter: { courseId: course.id, levelId: section.id, challengeId: module.id },
  });
  const orderedAttempts = [...challengeAttempts].sort(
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
    module,
    preparation,
    attempts: challengeAttempts,
    lastAttempt,
    bestAttempt,
    trend: delta >= 10 ? 'Mejorando' : delta <= -10 ? 'Bajando' : 'Estable',
  };
}

function getPreparationStatus(index) {
  if (index >= 90) {
    return 'dominado';
  }

  if (index >= 80) {
    return 'solido';
  }

  if (index >= 60) {
    return 'en progreso';
  }

  return 'critico';
}

function App() {
  const [courses, setCourses] = useState(() => getActiveCourses(baseCourses));
  const [users, setUsers] = useState([]);
  const [activeUser, setCurrentUser] = useState('');
  const [activeAccessMode, setActiveAccessMode] = useState('local');
  const [selectedLoginUser, setSelectedLoginUser] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [view, setView] = useState({ name: 'dashboard' });
  const [selectedCourseId, setSelectedCourseId] = useState(() => getActiveCourses(baseCourses)[0]?.id || '');
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [selectedModuleId, setSelectedModuleId] = useState('');
  const [progress, setProgress] = useState({});
  const [quizSession, setQuizSession] = useState(null);
  const [evaluationSession, setEvaluationSession] = useState(null);
  const [simulationSession, setSimulationSession] = useState(null);
  const [activityReturnView, setActivityReturnView] = useState({ name: 'dashboard' });
  const [showMaterial, setShowMaterial] = useState(false);
  const [materialContext, setMaterialContext] = useState(null);
  const [selectedAttemptDetail, setSelectedAttemptDetail] = useState(null);
  const [importedQuestions, setImportedQuestions] = useState([]);
  const [importReport, setImportReport] = useState(null);
  const [pendingImport, setPendingImport] = useState(null);
  const [importSummary, setImportSummary] = useState(null);
  const [questionImportMode, setQuestionImportMode] = useState('add-new');
  const [questionImportScope, setQuestionImportScope] = useState({ type: 'all' });
  const [activityWarning, setActivityWarning] = useState('');
  const [designerUnlocked, setDesignerUnlocked] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => getSoundPreference());
  const [backupValidation, setBackupValidation] = useState(null);
  const [backupImportReport, setBackupImportReport] = useState(null);
  const [cloudBackupValidation, setCloudBackupValidation] = useState(null);
  const [cloudBackupReport, setCloudBackupReport] = useState(null);
  const [cloudSyncReport, setCloudSyncReport] = useState(null);
  const [academicSyncReport, setAcademicSyncReport] = useState(null);
  const [academicCloudSummary, setAcademicCloudSummary] = useState(null);
  const [academicComparison, setAcademicComparison] = useState(null);
  const [cloudAcademicPrimary, setCloudAcademicPrimary] = useState(false);
  const [cloudQuestions, setCloudQuestions] = useState([]);
  const [cloudQuestionPrimary, setCloudQuestionPrimary] = useState(false);
  const [questionCloudSummary, setQuestionCloudSummary] = useState(null);
  const [questionSyncReport, setQuestionSyncReport] = useState(null);
  const [questionComparison, setQuestionComparison] = useState(null);
  const [cloudProgressPrimary, setCloudProgressPrimary] = useState(false);
  const [progressCloudSummary, setProgressCloudSummary] = useState(null);
  const [progressSyncReport, setProgressSyncReport] = useState(null);
  const [progressComparison, setProgressComparison] = useState(null);
  const [authSession, setAuthSession] = useState(null);
  const [cloudProfile, setCloudProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState('');
  const [authDiagnostic, setAuthDiagnostic] = useState(null);

  const selectedCourse = useMemo(
    () => courses.find((course) => course.id === selectedCourseId) || courses[0],
    [courses, selectedCourseId]
  );
  const selectedSection = useMemo(
    () =>
      selectedCourse?.sections.find((section) => section.id === selectedSectionId) ||
      selectedCourse?.sections[0],
    [selectedCourse, selectedSectionId]
  );
  const selectedModule = useMemo(
    () =>
      selectedSection?.modules.find((module) => module.id === selectedModuleId) ||
      selectedSection?.modules[0],
    [selectedSection, selectedModuleId]
  );

  useEffect(() => {
    const storedUsers = getUsers();
    const storedActiveUser = getActiveUser();
    const storedQuestions = getImportedQuestions();

    setUsers(storedUsers);
    setSelectedLoginUser(storedActiveUser || storedUsers[0] || '');
    setImportedQuestions(normalizeImportedQuestionsForBank(storedQuestions));
  }, []);

  useEffect(() => {
    let ignore = false;

    async function loadCloudSession() {
      try {
        const { session, profile } = await getSessionWithProfile();

        if (!ignore) {
          setAuthSession(session);
          setCloudProfile(profile);
        }
      } catch (error) {
        if (!ignore) {
          setAuthMessage(error.message || 'No se pudo leer la sesion de Supabase.');
        }
      }
    }

    loadCloudSession();

    const subscription = onAuthStateChange(async (session) => {
      setAuthSession(session);

      if (!session) {
        setCloudProfile(null);
        return;
      }

      try {
        const { profile } = await getSessionWithProfile();
        setCloudProfile(profile);
      } catch (error) {
        setAuthMessage(error.message || 'No se pudo cargar el perfil Supabase.');
      }
    });

    return () => {
      ignore = true;
      subscription?.unsubscribe?.();
    };
  }, []);

  const localQuestionBank = useMemo(
    () => mergeQuestionBank(questions, importedQuestions),
    [importedQuestions]
  );

  const questionBank = useMemo(
    () => (activeAccessMode === 'cloud' && cloudQuestionPrimary ? cloudQuestions : localQuestionBank),
    [activeAccessMode, cloudQuestionPrimary, cloudQuestions, localQuestionBank]
  );

  const activeQuestionBank = useMemo(
    () => questionBank.filter((question) => isQuestionActive(question)),
    [questionBank]
  );

  function enterPlatform(userName, mode = 'local') {
    const userProgress = ensureUserProgress(userName, courses);

    setCurrentUser(userName);
    setActiveAccessMode(mode);
    setActiveUser(userName);
    setProgress(userProgress);
    setView({ name: 'dashboard' });
    closeActiveSession();

    if (mode === 'cloud') {
      initializeCloudModeForUser(userName, userProgress);
    } else {
      setCloudProgressPrimary(false);
    }
  }

  function handleAccess(event) {
    event.preventDefault();
    const cleanName = newUserName.trim();

    if (cleanName) {
      const nextUsers = saveUser(cleanName);
      setUsers(nextUsers);
      setNewUserName('');
      setSelectedLoginUser(cleanName);
      enterPlatform(cleanName, 'local');
      return;
    }

    if (selectedLoginUser) {
      enterPlatform(selectedLoginUser, 'local');
    }
  }

  async function handleCloudSignIn({ email, password }) {
    setAuthLoading(true);
    setAuthMessage('');

    try {
      const { session, profile } = await signInWithPassword({ email, password });
      setAuthSession(session);
      setCloudProfile(profile);

      if (profile?.display_name) {
        const nextUsers = saveUser(profile.display_name);
        setUsers(nextUsers);
        setSelectedLoginUser(profile.display_name);
        enterPlatform(profile.display_name, 'cloud');
      }

      setAuthMessage('Sesion Supabase iniciada. Modo nube activo: el progreso se sincroniza con Supabase y queda respaldo local.');
    } catch (error) {
      setAuthMessage(error.message || 'No fue posible iniciar sesion con Supabase.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleCloudSignUp({ email, password, displayName }) {
    setAuthLoading(true);
    setAuthMessage('');

    try {
      const { session, profile } = await signUpWithPassword({ email, password, displayName });
      setAuthSession(session);
      setCloudProfile(profile);

      if (profile?.display_name) {
        const nextUsers = saveUser(profile.display_name);
        setUsers(nextUsers);
        setSelectedLoginUser(profile.display_name);
        enterPlatform(profile.display_name, 'cloud');
        setAuthMessage('Cuenta creada e iniciada en Supabase.');
      } else {
        setAuthMessage('Cuenta creada. Revisa tu correo si Supabase pide confirmacion antes de iniciar sesion.');
      }
    } catch (error) {
      setAuthMessage(error.message || 'No fue posible crear la cuenta Supabase.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleCloudSignOut() {
    setAuthLoading(true);
    setAuthMessage('');

    try {
      await signOut();
      setAuthSession(null);
      setCloudProfile(null);
      setCurrentUser('');
      setActiveAccessMode('local');
      setCloudProgressPrimary(false);
      closeActiveSession();
      setAuthMessage('Sesion Supabase cerrada.');
    } catch (error) {
      setAuthMessage(error.message || 'No fue posible cerrar sesion.');
    } finally {
      setAuthLoading(false);
    }
  }

  function handleCloudContinue() {
    if (!cloudProfile?.display_name) {
      setAuthMessage('No hay perfil Supabase cargado para continuar.');
      return;
    }

    const nextUsers = saveUser(cloudProfile.display_name);
    setUsers(nextUsers);
    setSelectedLoginUser(cloudProfile.display_name);
    enterPlatform(cloudProfile.display_name, 'cloud');
  }

  async function handleTestSupabaseSession() {
    setAuthLoading(true);
    setAuthMessage('');

    try {
      const diagnostic = await runSupabaseAuthDiagnostic();
      setAuthDiagnostic(diagnostic);
      setAuthMessage(diagnostic.messages.join(' | '));
    } catch (error) {
      setAuthDiagnostic({
        ok: false,
        configured: false,
        hasSession: false,
        email: '',
        authUserId: '',
        hasProfile: false,
        profile: null,
        messages: [error.message || 'No fue posible probar la sesion Supabase.'],
      });
      setAuthMessage(error.message || 'No fue posible probar la sesion Supabase.');
    } finally {
      setAuthLoading(false);
    }
  }

  function selectCourse(courseId) {
    const course = courses.find((item) => item.id === courseId) || courses[0];
    setSelectedCourseId(course.id);
    setSelectedSectionId(course.sections[0]?.id || '');
    setSelectedModuleId(course.sections[0]?.modules[0]?.id || '');
    setView({ name: 'course' });
    closeActiveSession();
  }

  function selectSection(sectionId) {
    const section = selectedCourse.sections.find((item) => item.id === sectionId);
    setSelectedSectionId(sectionId);
    setSelectedModuleId(section?.modules[0]?.id || '');
    setView({ name: 'section' });
    closeActiveSession();
  }

  function selectModule(moduleId) {
    setSelectedModuleId(moduleId);
    setShowMaterial(false);
    setView({ name: 'module' });
    closeActiveSession();
  }

  function openMaterialStudy(context) {
    closeActiveSession();
    setMaterialContext({
      title: 'Material de estudio',
      subtitle: '',
      materials: [],
      returnView: { name: 'dashboard' },
      nextAction: '',
      nextLabel: '',
      ...context,
    });
    setView({ name: 'material' });
  }

  function openCourseMaterials(course = selectedCourse) {
    openMaterialStudy({
      title: 'Materiales del curso',
      subtitle: course.title,
      materials: (course.materiales || []).map((material) => ({
        ...material,
        source: course.title,
      })),
      returnView: { name: 'course' },
    });
  }

  function openLevelMaterials(section = selectedSection, nextAction = '') {
    openMaterialStudy({
      title: nextAction === 'evaluation' ? 'Material antes de la evaluacion' : 'Materiales del nivel',
      subtitle: section.title,
      materials: getLevelStudyMaterials(section),
      returnView: { name: 'section' },
      nextAction,
      nextLabel: nextAction === 'evaluation' ? 'Iniciar evaluacion de todos modos' : '',
    });
  }

  function openChallengeMaterials(module = selectedModule, nextAction = '') {
    openMaterialStudy({
      title: nextAction === 'quiz' ? 'Material antes del quiz' : 'Materiales del reto',
      subtitle: module.title,
      materials: (module.materiales || []).map((material) => ({
        ...material,
        source: module.title,
      })),
      returnView: { name: 'module' },
      nextAction,
      nextLabel: nextAction === 'quiz' ? 'Iniciar quiz de todos modos' : '',
    });
  }

  function continueFromMaterials() {
    if (materialContext?.nextAction === 'quiz') {
      handleStartQuiz(selectedModule);
      return;
    }

    if (materialContext?.nextAction === 'evaluation') {
      handleStartEvaluation(selectedSection);
    }
  }

  function handleStartRecoveryQuiz({ article = '', courseId = '', levelId = '', challengeId = '' } = {}) {
    const stats = buildUserStats(progress, courses, allCourseMetrics, generalProgress, questionBank);
    const recoveryQuestions = selectRecoveryQuestions({
      questionBank,
      attempts: stats.attempts,
      article,
      courseId,
      levelId,
      challengeId,
      limit: QUIZ_SIZE,
    });

    if (!recoveryQuestions.length) {
      setActivityWarning('No hay preguntas suficientes para iniciar recuperacion con ese criterio.');
      return;
    }

    const course = courses.find((item) => item.id === (courseId || recoveryQuestions[0].cursoId)) || selectedCourse;
    const section =
      course?.sections.find((item) => item.id === (levelId || recoveryQuestions[0].nivelId)) || selectedSection;
    const module =
      section?.modules.find((item) => item.id === (challengeId || recoveryQuestions[0].retoId)) || selectedModule;

    setSelectedCourseId(course?.id || selectedCourse.id);
    setSelectedSectionId(section?.id || selectedSection.id);
    setSelectedModuleId(module?.id || selectedModule.id);
    setEvaluationSession(null);
    setActivityWarning('');
    setQuizSession({
      courseId: course?.id || selectedCourse.id,
      section,
      module,
      type: RECOVERY_QUIZ_TYPE,
      questions: recoveryQuestions,
      questionSelection: null,
      currentIndex: 0,
      answers: [],
      selectedAnswer: '',
      isFinished: false,
      result: null,
    });
    setActivityReturnView({ name: 'stats' });
    setView({ name: 'activity' });
  }

  function handleStartQuiz(module = selectedModule, returnView = { name: 'module' }) {
    const selection = getChallengeQuestions(selectedCourse.id, selectedSection.id, module.id, questionBank);

    if (!activeUser) {
      return;
    }

    if (selection.missingTotal > 0) {
      setActivityWarning(
        `No hay suficientes preguntas para iniciar el Quiz de reto. Faltan ${selection.missingTotal}. ${selection.warnings.join(' ')}`
      );
      return;
    }

    setEvaluationSession(null);
    setActivityWarning(selection.warnings.join(' '));
    setQuizSession({
      courseId: selectedCourse.id,
      module,
      questions: selection.questions,
      questionSelection: selection,
      currentIndex: 0,
      answers: [],
      selectedAnswer: '',
      isFinished: false,
      result: null,
    });
    setActivityReturnView(returnView);
    setView({ name: 'activity' });
  }

  function handleStartEvaluation(section = selectedSection) {
    const selection = getLevelQuestions(selectedCourse.id, section, questionBank);

    if (!activeUser) {
      return;
    }

    if (selection.missingTotal > 0) {
      setActivityWarning(
        `No hay suficientes preguntas para iniciar la Evaluación de Nivel. Faltan ${selection.missingTotal}. ${selection.warnings.join(' ')}`
      );
      return;
    }

    setQuizSession(null);
    setActivityWarning(selection.warnings.join(' '));
    setEvaluationSession({
      course: selectedCourse,
      section,
      questions: selection.questions,
      questionSelection: selection,
      currentIndex: 0,
      answers: [],
      selectedAnswer: '',
      isFinished: false,
      result: null,
    });
    setActivityReturnView({ name: 'section' });
    setView({ name: 'activity' });
  }

  function handleOpenSimulation(course = selectedCourse) {
    closeActiveSession();
    setSelectedCourseId(course?.id || selectedCourse.id);
    setView({ name: 'simulation-setup' });
  }

  function handleOpenDesigner() {
    const canOpenDesigner =
      activeAccessMode === 'cloud'
        ? cloudProfile?.role === 'admin'
        : String(activeUser).toLowerCase() === 'admin';

    if (!canOpenDesigner) {
      window.alert('Solo un usuario admin puede entrar al Modo Disenador.');
      return;
    }

    setView({ name: 'designer' });
  }

  function handleStartSimulation(config) {
    const course = courses.find((item) => item.id === config.courseId) || selectedCourse;
    const levelIds = config.levelIds?.length ? config.levelIds : course.sections.map((section) => section.id);
    const historySets = buildQuestionHistorySets(progress);
    const selection = getSimulationQuestions({
      courseId: course.id,
      levelIds,
      total: Number(config.totalQuestions || DEFAULT_SIMULATION_SIZE),
      minSublevel: Number(config.minSublevel || 3),
      maxSublevel: Number(config.maxSublevel || 5),
      questionBank,
      excludeFailedKeys: config.includeFailed ? new Set() : historySets.failed,
      excludeNeverAnsweredKeys: config.includeNeverAnswered ? null : historySets.answered,
    });

    if (selection.missingTotal > 0) {
      setActivityWarning(
        `No hay suficientes preguntas activas para iniciar el simulacro. Faltan ${selection.missingTotal}. ${selection.warnings.join(' ')}`
      );
      return;
    }

    setSelectedCourseId(course.id);
    setQuizSession(null);
    setEvaluationSession(null);
    setActivityWarning(selection.warnings.join(' '));
    setSimulationSession({
      course,
      config: {
        ...config,
        levelIds,
      },
      questions: selection.questions,
      questionSelection: selection,
      currentIndex: 0,
      answersByQuestionId: {},
      startedAt: Date.now(),
      isFinished: false,
      result: null,
    });
    setView({ name: 'simulation' });
  }

  function handleSimulationAnswer(questionId, option) {
    if (!simulationSession || simulationSession.isFinished) {
      return;
    }

    setSimulationSession({
      ...simulationSession,
      answersByQuestionId: {
        ...simulationSession.answersByQuestionId,
        [questionId]: option,
      },
    });
  }

  function handleSimulationNavigate(index) {
    if (!simulationSession || index < 0 || index >= simulationSession.questions.length) {
      return;
    }

    setSimulationSession({
      ...simulationSession,
      currentIndex: index,
    });
  }

  function buildSimulationResult(session) {
    const timeUsedSeconds = Math.round((Date.now() - session.startedAt) / 1000);
    const answers = session.questions.map((question) => {
      const selected = session.answersByQuestionId[question.id] || '';

      return {
        question,
        selected,
        isCorrect: selected === question.Respuesta,
      };
    });
    const answered = answers.filter((answer) => answer.selected);
    const correctAnswers = answers.filter((answer) => answer.isCorrect);
    const failedAnswers = answers.filter((answer) => !answer.isCorrect);
    const unanswered = answers.length - answered.length;
    const attemptAnswers = answers.map((answer) => ({
      id: answer.question.id,
      Pregunta: answer.question.Pregunta,
      RespuestaUsuario: answer.selected || 'Sin responder',
      RespuestaCorrecta: answer.question.Respuesta,
      Correcta: answer.isCorrect,
      Articulo: answer.question.Articulo,
      Norma: answer.question.Norma,
      Subnivel: answer.question.Subnivel,
      cursoId: answer.question.cursoId,
      nivelId: answer.question.nivelId,
      retoId: answer.question.retoId,
    }));
    const failedQuestions = failedAnswers.map((answer) => ({
      id: answer.question.id,
      Pregunta: answer.question.Pregunta,
      RespuestaUsuario: answer.selected || 'Sin responder',
      RespuestaCorrecta: answer.question.Respuesta,
      Articulo: answer.question.Articulo,
      Norma: answer.question.Norma,
      nivelId: answer.question.nivelId,
      retoId: answer.question.retoId,
      'Transcripcion literal': answer.question['Transcripcion literal'],
      Justificacion: answer.question.Justificacion,
    }));
    const levelResults = session.course.sections
      .filter((section) => session.config.levelIds.includes(section.id))
      .map((section) => {
        const levelAnswers = answers.filter((answer) => answer.question.nivelId === section.id);
        const correct = levelAnswers.filter((answer) => answer.isCorrect).length;

        return {
          id: section.id,
          title: section.title,
          total: levelAnswers.length,
          correct,
          errors: levelAnswers.length - correct,
          percentage: levelAnswers.length ? Math.round((correct / levelAnswers.length) * 100) : 0,
        };
      });
    const articleFailures = failedQuestions.reduce((map, question) => {
      const key = `${question.Norma}-${question.Articulo}`;
      const current = map.get(key) || {
        article: question.Articulo,
        norma: question.Norma,
        errors: 0,
        questions: [],
      };

      current.errors += 1;
      current.questions.push(question);
      map.set(key, current);
      return map;
    }, new Map());
    const weakLevels = levelResults.filter((level) => level.percentage < 70).map((level) => level.title);
    const topFailedArticle = [...articleFailures.values()].sort((a, b) => b.errors - a.errors)[0];

    return {
      type: SIMULATION_TYPE,
      totalQuestions: answers.length,
      correct: correctAnswers.length,
      errors: failedAnswers.length,
      unanswered,
      percentage: answers.length ? Math.round((correctAnswers.length / answers.length) * 100) : 0,
      timeUsedSeconds,
      levelResults,
      articleFailures: [...articleFailures.values()],
      failedQuestions,
      answers: attemptAnswers,
      questionsUsed: session.questions.map((question) => question.id),
      includedLevelIds: session.config.levelIds,
      levelTitles: levelResults.map((level) => level.title),
      difficultyDistribution: session.questionSelection?.actualDistribution || {},
      distributionWarnings: session.questionSelection?.warnings || [],
      diagnostic: {
        strengths: levelResults.filter((level) => level.percentage >= 80).map((level) => level.title),
        weakLevels,
        criticalArticles: [...articleFailures.values()].slice(0, 5),
        recommendation: topFailedArticle
          ? `Tu prioridad debe ser repasar ${topFailedArticle.article} y repetir el reto correspondiente.`
          : 'Buen resultado. Continua con un nuevo simulacro o avanza a otro nivel.',
      },
    };
  }

  function handleFinishSimulation() {
    if (!simulationSession) {
      return;
    }

    const unanswered = simulationSession.questions.length - Object.keys(simulationSession.answersByQuestionId).length;

    if (unanswered > 0) {
      const confirmed = window.confirm(
        `Tienes ${unanswered} pregunta(s) sin responder. Si finalizas, contaran como error. Deseas finalizar?`
      );

      if (!confirmed) {
        return;
      }
    }

    const result = buildSimulationResult(simulationSession);
    const nextProgress = saveSimulationAttempt(activeUser, simulationSession.course, result);

    playSuccessSound();
    setProgress(nextProgress);
    syncProgressAfterAttempt(nextProgress);
    setSimulationSession({
      ...simulationSession,
      isFinished: true,
      result,
    });
  }

  function answerCurrentQuestion(session, option) {
    const currentQuestion = session.questions[session.currentIndex];

    return {
      question: currentQuestion,
      selected: option,
      isCorrect: option === currentQuestion.Respuesta,
    };
  }

  function handleAnswer(option) {
    if (!quizSession || quizSession.selectedAnswer) {
      return;
    }

    const answer = answerCurrentQuestion(quizSession, option);
    if (answer.isCorrect) {
      playCorrectSound();
    } else {
      playWrongSound();
    }

    setQuizSession({
      ...quizSession,
      selectedAnswer: option,
      answers: [...quizSession.answers, answer],
    });
  }

  function handleEvaluationAnswer(option) {
    if (!evaluationSession || evaluationSession.selectedAnswer) {
      return;
    }

    const answer = answerCurrentQuestion(evaluationSession, option);
    if (answer.isCorrect) {
      playCorrectSound();
    } else {
      playWrongSound();
    }

    setEvaluationSession({
      ...evaluationSession,
      selectedAnswer: option,
      answers: [...evaluationSession.answers, answer],
    });
  }

  function handleNextQuestion() {
    const isLastQuestion = quizSession.currentIndex + 1 >= quizSession.questions.length;

    if (!isLastQuestion) {
      setQuizSession({
        ...quizSession,
        currentIndex: quizSession.currentIndex + 1,
        selectedAnswer: '',
      });
      return;
    }

    const result = buildResult(quizSession.answers, {
      courseTitle: selectedCourse.title,
      sectionId: quizSession.section?.id || selectedSection.id,
      sectionTitle: quizSession.section?.title || selectedSection.title,
      moduleId: quizSession.module.id,
      moduleTitle: quizSession.module.title,
      type: quizSession.type || CHALLENGE_QUIZ_TYPE,
      difficultyDistribution: quizSession.questionSelection?.actualDistribution,
      idealDifficultyDistribution: quizSession.questionSelection?.idealDistribution,
      distributionWarnings: quizSession.questionSelection?.warnings || [],
    });
    const nextProgress = saveMiniQuizAttempt(
      activeUser,
      quizSession.courseId,
      quizSession.module.id,
      result
    );

    playSuccessSound();
    setProgress(nextProgress);
    syncProgressAfterAttempt(nextProgress);
    setQuizSession({
      ...quizSession,
      isFinished: true,
      result,
    });
  }

  function handleNextEvaluationQuestion() {
    const isLastQuestion =
      evaluationSession.currentIndex + 1 >= evaluationSession.questions.length;

    if (!isLastQuestion) {
      setEvaluationSession({
        ...evaluationSession,
        currentIndex: evaluationSession.currentIndex + 1,
        selectedAnswer: '',
      });
      return;
    }

    const result = buildResult(evaluationSession.answers, {
      sectionId: evaluationSession.section.id,
      sectionTitle: evaluationSession.section.title,
      type: LEVEL_BOSS_EVALUATION_TYPE,
      difficultyDistribution: evaluationSession.questionSelection?.actualDistribution,
      idealDifficultyDistribution: evaluationSession.questionSelection?.idealDistribution,
      distributionWarnings: evaluationSession.questionSelection?.warnings || [],
    });
    const nextProgress = saveSectionEvaluationAttempt(
      activeUser,
      evaluationSession.course,
      evaluationSession.section,
      result
    );

    playSuccessSound();
    setProgress(nextProgress);
    syncProgressAfterAttempt(nextProgress);
    setEvaluationSession({
      ...evaluationSession,
      isFinished: true,
      result,
    });
  }

  function closeActiveSession() {
    setQuizSession(null);
    setEvaluationSession(null);
    setSimulationSession(null);
  }

  function handleResetModuleProgress() {
    const confirmed = window.confirm(
      'Esto reiniciará el progreso visible de este reto para el usuario actual. Tus intentos anteriores se conservarán en el historial para comparar tu evolución. ¿Deseas continuar?'
    );

    if (!confirmed) {
      return;
    }

    const nextProgress = resetModuleVisibleProgress(
      activeUser,
      selectedCourse,
      selectedSection,
      selectedModule
    );
    setProgress(nextProgress);
  }

  function handleDeleteModuleHistory() {
    const firstConfirm = window.confirm(
      'Esta opción avanzada borrará el historial de intentos de este reto para el usuario actual. No afectará otros retos. ¿Deseas continuar?'
    );

    if (!firstConfirm) {
      return;
    }

    const secondConfirm = window.confirm(
      'Confirmación final: se borrarán los intentos asociados solo a este reto y usuario. Esta acción no se puede deshacer.'
    );

    if (!secondConfirm) {
      return;
    }

    const nextProgress = deleteModuleHistory(
      activeUser,
      selectedCourse.id,
      selectedModule.id,
      selectedModule.title,
      selectedSection.id
    );
    setProgress(nextProgress);
  }

  function handleResetUserProgress() {
    const firstConfirm = window.confirm(
      'Esto eliminará todo tu progreso, historial de intentos, errores por artículo y estadísticas del usuario actual. No afectará otros usuarios. ¿Deseas continuar?'
    );

    if (!firstConfirm) {
      return;
    }

    const secondConfirm = window.confirm(
      'Confirmación final: se reiniciará todo tu progreso. Esta acción no se puede deshacer.'
    );

    if (!secondConfirm) {
      return;
    }

    resetUserProgress(activeUser);
    setProgress(ensureUserProgress(activeUser, courses));
    setSelectedAttemptDetail(null);
    setView({ name: 'dashboard' });
  }

  async function handleResetCloudVisibleProgress() {
    const confirmed = window.confirm(
      'Esta accion ocultara tus intentos anteriores de los calculos de progreso, pero conservara el historial en Supabase para auditoria. Se recomienda exportar respaldo antes. Deseas continuar?'
    );

    if (!confirmed) return;

    setProgressSyncReport({ status: 'loading', messages: ['Reiniciando progreso visible en Supabase...'] });

    try {
      const result = await markCloudProgressDeleted({ reason: 'Reinicio de progreso visible solicitado por el usuario.' });
      const cloudResult = await downloadProgressFromCloud();
      const nextProgress = buildUserProgressFromHistory(courses, cloudResult.userProgress.history || []);

      persistUserProgress(nextProgress);
      setSelectedAttemptDetail(null);
      setProgressCloudSummary({
        ...cloudResult.summary,
        deletedAttempts: result.summary.deletedAttempts,
        deletedAnswers: result.summary.deletedAnswers,
        lastSync: new Date().toISOString(),
      });
      setProgressSyncReport({
        status: 'success',
        messages: [
          `Progreso visible reiniciado. Intentos ocultados: ${result.attempts}.`,
          `Activos ahora: ${result.summary.activeAttempts} intentos y ${result.summary.activeAnswers} respuestas.`,
          `Eliminados logicamente: ${result.summary.deletedAttempts} intentos y ${result.summary.deletedAnswers} respuestas.`,
        ],
      });
    } catch (error) {
      setProgressSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible reiniciar el progreso visible en Supabase.'],
      });
      window.alert(error.message || 'No fue posible reiniciar el progreso visible en Supabase.');
    }
  }

  async function handleDeleteCloudHistory() {
    const firstConfirm = window.confirm(
      'Esta accion marcara como eliminado tu historial de intentos en Supabase. No afectara a otros usuarios. Se recomienda exportar respaldo antes. Deseas continuar?'
    );

    if (!firstConfirm) return;

    const secondConfirm = window.confirm(
      'Confirmacion final: tu historial de nube quedara eliminado logicamente y no se usara en Mi progreso.'
    );

    if (!secondConfirm) return;

    setProgressSyncReport({ status: 'loading', messages: ['Marcando historial de nube como eliminado...'] });

    try {
      const result = await markCloudProgressDeleted({ reason: 'Borrado logico de historial de nube solicitado por el usuario.' });
      const cloudResult = await downloadProgressFromCloud();
      const nextProgress = buildUserProgressFromHistory(courses, cloudResult.userProgress.history || []);

      persistUserProgress(nextProgress);
      setSelectedAttemptDetail(null);
      setProgressCloudSummary({
        ...cloudResult.summary,
        deletedAttempts: result.summary.deletedAttempts,
        deletedAnswers: result.summary.deletedAnswers,
        lastSync: new Date().toISOString(),
      });
      setProgressSyncReport({
        status: 'success',
        messages: [
          `Historial de nube marcado como eliminado. Intentos afectados: ${result.attempts}.`,
          `Activos ahora: ${result.summary.activeAttempts} intentos y ${result.summary.activeAnswers} respuestas.`,
          `Eliminados logicamente: ${result.summary.deletedAttempts} intentos y ${result.summary.deletedAnswers} respuestas.`,
        ],
      });
    } catch (error) {
      setProgressSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible borrar el historial de nube.'],
      });
      window.alert(error.message || 'No fue posible borrar el historial de nube.');
    }
  }

  async function handleCheckCloudProgressDeletionSummary() {
    try {
      const summary = await getCloudProgressDeletionSummary();
      setProgressSyncReport({
        status: 'success',
        messages: [
          `Attempts activos: ${summary.activeAttempts}. Attempts eliminados: ${summary.deletedAttempts}.`,
          `Respuestas activas: ${summary.activeAnswers}. Respuestas eliminadas: ${summary.deletedAnswers}.`,
        ],
      });
      window.alert(
        `Attempts activos: ${summary.activeAttempts}\nAttempts eliminados: ${summary.deletedAttempts}\nRespuestas activas: ${summary.activeAnswers}\nRespuestas eliminadas: ${summary.deletedAnswers}`
      );
    } catch (error) {
      setProgressSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible contar el progreso en Supabase.'],
      });
      window.alert(error.message || 'No fue posible contar el progreso en Supabase.');
    }
  }

  function refreshAppStateAfterBackup() {
    const restoredCourses = getActiveCourses(baseCourses);
    const restoredQuestions = getImportedQuestions();
    const restoredUsers = getUsers();
    const restoredActiveUser = getActiveUser();
    const restoredSound = getSoundPreference();

    setCourses(restoredCourses);
    setImportedQuestions(restoredQuestions);
    setUsers(restoredUsers);
    setSoundEnabled(restoredSound);

    if (restoredActiveUser) {
      setCurrentUser(restoredActiveUser);
      setSelectedLoginUser(restoredActiveUser);
      setProgress(ensureUserProgress(restoredActiveUser, restoredCourses));
    } else {
      setCurrentUser('');
      setProgress({});
    }

    setSelectedCourseId(restoredCourses[0]?.id || '');
    setSelectedSectionId(restoredCourses[0]?.sections?.[0]?.id || '');
    setSelectedModuleId(restoredCourses[0]?.sections?.[0]?.modules?.[0]?.id || '');
    setSelectedAttemptDetail(null);
  }

  function handleExportBackup(type, options = {}) {
    const backup = createBackup({
      type,
      userName: options.userName || activeUser,
      courseId: options.courseId || selectedCourse?.id || '',
    });
    const prefixes = {
      complete: 'respaldo-juego-estudio',
      structure: 'estructura-cursos-juego-estudio',
      questions: 'preguntas-importadas-juego-estudio',
      progress: 'progreso-historial-juego-estudio',
      'user-progress': `progreso-${options.userName || activeUser || 'usuario'}`,
      'course-progress': `progreso-curso-${options.courseId || selectedCourse?.id || 'curso'}`,
    };

    downloadBackup(backup, prefixes[type] || 'respaldo-juego-estudio');
  }

  async function handleValidateBackupFile(file) {
    if (!file) {
      return;
    }

    const validation = await readBackupFile(file);
    setBackupValidation(validation);
    setBackupImportReport(null);
  }

  function handleRestoreBackup({ mode, conflictPolicy }) {
    if (!backupValidation?.valid || !backupValidation.backup) {
      setBackupImportReport({
        status: 'error',
        messages: ['Primero carga un archivo de respaldo valido.'],
      });
      return;
    }

    const isReplace = mode === 'replace';
    const confirmed = window.confirm(
      isReplace
        ? 'Antes de continuar, exporta un respaldo completo. Esta accion reemplazara los datos incluidos por el archivo importado. Deseas continuar?'
        : 'Antes de continuar, exporta un respaldo completo. Esta accion fusionara el respaldo con tus datos actuales. Deseas continuar?'
    );

    if (!confirmed) {
      return;
    }

    const result = restoreBackup({
      backup: backupValidation.backup,
      mode,
      conflictPolicy,
    });

    refreshAppStateAfterBackup();
    setBackupImportReport({
      status: result.ok ? 'success' : 'error',
      messages: [
        ...result.messages,
        ...(result.conflicts || []).map((conflict) => conflict.message),
      ],
    });
  }

  async function handleExportCloudBackup(type) {
    setCloudBackupReport({ status: 'loading', messages: ['Preparando respaldo desde Supabase...'] });

    try {
      let backup;
      let prefix;

      if (type === 'user-progress') {
        backup = await exportCloudUserProgressBackup();
        prefix = 'respaldo-nube-mi-progreso';
      }

      if (type === 'academic') {
        backup = await exportCloudAcademicStructureBackup();
        prefix = 'respaldo-nube-estructura';
      }

      if (type === 'questions') {
        backup = await exportCloudQuestionBankBackup();
        prefix = 'respaldo-nube-banco-preguntas';
      }

      if (type === 'admin-full') {
        backup = await exportCloudAdminFullBackup({ includeAllProgress: false });
        prefix = 'respaldo-nube-admin';
      }

      if (!backup) {
        throw new Error('Tipo de respaldo nube no soportado.');
      }

      downloadCloudBackup(backup, prefix);
      setCloudBackupReport({
        status: 'success',
        messages: [
          `Respaldo Supabase exportado: ${backup.backupType}.`,
          `Preguntas: ${backup.summary.questions}. Intentos: ${backup.summary.attempts}. Respuestas: ${backup.summary.answers}.`,
        ],
      });
    } catch (error) {
      setCloudBackupReport({
        status: 'error',
        messages: [error.message || 'No fue posible exportar el respaldo desde Supabase.'],
      });
    }
  }

  async function handleValidateCloudBackupFile(file) {
    if (!file) return;

    const validation = await readCloudBackupFile(file);
    setCloudBackupValidation(validation);
    setCloudBackupReport(null);
  }

  async function handleRestoreCloudBackup() {
    if (!cloudBackupValidation?.valid || !cloudBackupValidation.backup) {
      setCloudBackupReport({
        status: 'error',
        messages: ['Primero carga un respaldo Supabase valido.'],
      });
      return;
    }

    const backup = cloudBackupValidation.backup;
    const isAdminBackup = ['cloud-academic-structure', 'cloud-question-bank', 'cloud-admin-full'].includes(backup.backupType);
    const firstConfirm = window.confirm(
      isAdminBackup
        ? 'Esta restauracion puede modificar datos globales en Supabase. Antes de continuar, descarga un respaldo administrativo. Deseas continuar?'
        : 'Esta restauracion subira tu progreso al usuario Supabase actual. Deseas continuar?'
    );

    if (!firstConfirm) return;

    if (isAdminBackup) {
      const secondConfirm = window.confirm('Confirmacion final: se escribiran datos en Supabase. Esta accion requiere role admin.');
      if (!secondConfirm) return;
    }

    setCloudBackupReport({ status: 'loading', messages: ['Restaurando respaldo en Supabase...'] });

    try {
      let result;

      if (backup.backupType === 'cloud-academic-structure') {
        result = await restoreCloudAcademicStructure(backup);
      } else if (backup.backupType === 'cloud-question-bank') {
        result = await restoreCloudQuestionBank(backup);
      } else if (backup.backupType === 'cloud-user-progress') {
        result = await restoreCloudUserProgress(backup);
        await initializeCloudProgressForUser(activeUser, progress);
      } else if (backup.backupType === 'cloud-admin-full') {
        result = await restoreCloudAdminBackup(backup);
      } else {
        throw new Error('Tipo de respaldo Supabase no soportado para restaurar.');
      }

      setCloudBackupReport({
        status: 'success',
        messages: [
          'Respaldo restaurado en Supabase.',
          `Detalle: ${Object.entries(result).map(([key, value]) => `${key}: ${value}`).join(', ')}`,
        ],
      });
    } catch (error) {
      setCloudBackupReport({
        status: 'error',
        messages: [error.message || 'No fue posible restaurar el respaldo en Supabase.'],
      });
    }
  }

  function handleResetDataSlice(slice, options = {}) {
    if (slice === 'user-account') {
      handleExportBackup('complete');
    }

    const firstConfirm = window.confirm(
      slice === 'user-account'
        ? `Se acaba de descargar un respaldo completo. Esta accion eliminara el usuario "${options.userName || activeUser}" y tambien su progreso e historial. Deseas continuar?`
        : 'Antes de continuar, exporta un respaldo completo. Esta accion eliminara datos seleccionados y no se puede deshacer. Deseas continuar?'
    );

    if (!firstConfirm) {
      return;
    }

    const secondConfirm = window.confirm(
      slice === 'user-account'
        ? 'Confirmacion final: se borrara el usuario seleccionado de la lista de usuarios y sus datos asociados.'
        : 'Confirmacion final: solo se borrara el bloque indicado para el usuario o curso seleccionado cuando aplique.'
    );

    if (!secondConfirm) {
      return;
    }

    const message = resetDataSlice({
      slice,
      userName: options.userName || activeUser,
      courseId: options.courseId || selectedCourse?.id || '',
    });

    refreshAppStateAfterBackup();
    setBackupImportReport({
      status: 'success',
      messages: [message],
    });
  }

  async function handleDeactivateCloudUser(includeProgress = false) {
    if (!cloudProfile) {
      setBackupImportReport({
        status: 'error',
        messages: ['Debes iniciar sesion en modo nube para desactivar un perfil Supabase.'],
      });
      return;
    }

    if (cloudProfile.role === 'admin') {
      setBackupImportReport({
        status: 'error',
        messages: ['El perfil admin esta protegido y no se puede desactivar desde la app.'],
      });
      return;
    }

    handleExportBackup('complete');

    const firstConfirm = window.confirm(
      includeProgress
        ? 'Se descargara respaldo local y luego se desactivara tu perfil nube. Tambien se marcara tu progreso de Supabase como eliminado logico. Deseas continuar?'
        : 'Se descargara respaldo local y luego se desactivara tu perfil nube. Tu progreso en Supabase quedara conservado para auditoria. Deseas continuar?'
    );

    if (!firstConfirm) return;

    const secondConfirm = window.confirm(
      'Confirmacion final: no podras volver a entrar con este perfil hasta que un administrador lo reactive en Supabase.'
    );

    if (!secondConfirm) return;

    setBackupImportReport({
      status: 'success',
      messages: ['Desactivando perfil nube...'],
    });

    try {
      const result = await deactivateCurrentCloudProfile({
        includeProgress,
        reason: includeProgress
          ? 'Usuario desactivado con progreso marcado eliminado desde la app.'
          : 'Usuario desactivado desde la app.',
      });

      setAuthSession(null);
      setCloudProfile(null);
      setCurrentUser('');
      setActiveAccessMode('local');
      setCloudProgressPrimary(false);
      closeActiveSession();
      refreshAppStateAfterBackup();
      setBackupImportReport({
        status: 'success',
        messages: [
          `Perfil nube desactivado: ${result.displayName}.`,
          result.progressMarkedDeleted
            ? 'El progreso en Supabase fue marcado como eliminado logico.'
            : 'El progreso en Supabase se conserva para auditoria.',
        ],
      });
    } catch (error) {
      setBackupImportReport({
        status: 'error',
        messages: [
          error.message || 'No fue posible desactivar el perfil nube.',
          'Si el error menciona columnas inexistentes, ejecuta el SQL de perfiles inactivos en Supabase.',
        ],
      });
    }
  }

  async function handleValidateQuestionFile(file) {
    if (!file) {
      return;
    }

    const result = await prepareExcelImport({
      file,
      courses,
      existingQuestions: questions,
      importedQuestions,
    });

    const existingIds = new Set(questionBank.map((question) => question.id));
    const normalizedValidQuestions = result.validQuestions.map((question) => ({
      ...question,
      activo: question.activo ?? true,
      fechaCreacion: question.fechaCreacion || '',
      fechaActualizacion: question.fechaActualizacion || '',
    }));

    setPendingImport({
      ...result,
      validQuestions: normalizedValidQuestions,
      newQuestions: normalizedValidQuestions.filter((question) => !existingIds.has(question.id)),
      existingToUpdate: normalizedValidQuestions.filter((question) => existingIds.has(question.id)),
      inactiveQuestions: normalizedValidQuestions.filter((question) => !isQuestionActive(question)),
    });
    setImportSummary(null);
  }

  /*
  function handleImportValidQuestionsLegacy() {
    if (!pendingImport) {
      return;
    }

    const hasReplacementWarnings = pendingImport.warnings.some((warning) => warning.type === 'existing-id');
    const replaceExisting =
      hasReplacementWarnings &&
      window.confirm(
        'El archivo contiene preguntas con ids que ya existen. ¿Deseas reemplazarlas con las versiones del Excel?'
      );

    const merged = mergeImportedQuestions({
      baseQuestions: questions,
      currentImportedQuestions: importedQuestions,
      validQuestions: pendingImport.validQuestions,
      replaceExisting,
    });

    const summary = {
      ...merged.summary,
      errorsFound: pendingImport.errors.length,
      skippedInvalid: pendingImport.errors.length ? pendingImport.invalidQuestions.length : 0,
    };

    saveImportedQuestions(merged.questions);
    setImportedQuestions(merged.questions);
    setImportSummary(summary);
    setImportReport({
      status: 'success',
      messages: [
        `Preguntas importadas: ${summary.imported}.`,
        `Preguntas reemplazadas: ${summary.replaced}.`,
        `Preguntas omitidas: ${summary.omitted + summary.skippedInvalid}.`,
        `Errores encontrados: ${summary.errorsFound}.`,
      ],
    });
  }
  */

  function handleImportValidQuestions() {
    if (!pendingImport) {
      return;
    }

    const mode = questionImportMode;
    const scope = {
      type: mode === 'replace-course' ? 'course' : mode === 'replace-level' ? 'level' : mode === 'replace-challenge' ? 'challenge' : 'all',
      courseId: questionImportScope.courseId || selectedCourse?.id || courses[0]?.id || '',
      levelId: questionImportScope.levelId || selectedSection?.id || courses[0]?.sections?.[0]?.id || '',
      challengeId: questionImportScope.challengeId || selectedModule?.id || courses[0]?.sections?.[0]?.modules?.[0]?.id || '',
    };

    if (mode === 'replace-all') {
      const firstConfirm = window.confirm(
        'Esta accion eliminara todas las preguntas importadas actuales y cargara el nuevo banco. Se recomienda exportar un respaldo antes de continuar.'
      );

      if (!firstConfirm) {
        return;
      }

      const secondConfirm = window.confirm('Confirmacion final: reemplazar todo el banco importado actual.');

      if (!secondConfirm) {
        return;
      }
    }

    if (['replace-course', 'replace-level', 'replace-challenge'].includes(mode)) {
      const confirmed = window.confirm(
        `Se reemplazaran solo preguntas importadas del alcance seleccionado: ${scope.courseId || ''} ${scope.levelId || ''} ${scope.challengeId || ''}.`
      );

      if (!confirmed) {
        return;
      }
    }

    const merged = applyQuestionImportMode({
      currentImportedQuestions: mode === 'replace-all' ? [] : importedQuestions,
      validQuestions: pendingImport.validQuestions,
      mode,
      scope: mode === 'replace-all' ? { type: 'all' } : scope,
      addMissingOnUpdate: true,
    });
    const summary = {
      ...merged.summary,
      mode,
      errorsFound: pendingImport.errors.length,
      skippedInvalid: pendingImport.errors.length ? pendingImport.invalidQuestions.length : 0,
    };

    saveImportedQuestions(merged.questions);
    setImportedQuestions(merged.questions);
    saveQuestionImportHistory({
      fecha: new Date().toISOString(),
      modo: mode,
      archivo: pendingImport.fileName,
      preguntasNuevas: summary.imported,
      preguntasActualizadas: summary.updated,
      preguntasOmitidas: summary.omitted + summary.skippedInvalid,
      errores: summary.errorsFound,
      usuario: activeUser || '',
    });
    setImportSummary(summary);
    setImportReport({
      status: 'success',
      messages: [
        `Preguntas importadas: ${summary.imported}.`,
        `Preguntas actualizadas: ${summary.updated}.`,
        `Preguntas eliminadas por reemplazo: ${summary.removed}.`,
        `Preguntas omitidas: ${summary.omitted + summary.skippedInvalid}.`,
        `Preguntas inactivas importadas: ${summary.inactive}.`,
        `Errores encontrados: ${summary.errorsFound}.`,
      ],
    });
  }

  function handleExportQuestionBank(includeBase = true) {
    exportQuestionsToExcel({
      questions: includeBase ? questionBank : importedQuestions,
      includeBase,
    });
  }

  function canEditCloudQuestionBank() {
    return activeAccessMode === 'cloud' && cloudQuestionPrimary && cloudProfile?.role === 'admin';
  }

  async function handleUpdateQuestion(question) {
    if (canEditCloudQuestionBank()) {
      try {
        const updatedQuestion = await updateCloudQuestion(question);
        const nextCloudQuestions = cloudQuestions.map((item) =>
          item.id === updatedQuestion.id ? updatedQuestion : item
        );

        if (!nextCloudQuestions.some((item) => item.id === updatedQuestion.id)) {
          nextCloudQuestions.push(updatedQuestion);
        }

        setCloudQuestions(nextCloudQuestions);
        setQuestionCloudSummary({
          total: nextCloudQuestions.length,
          active: nextCloudQuestions.filter((item) => isQuestionActive(item)).length,
          inactive: nextCloudQuestions.length - nextCloudQuestions.filter((item) => isQuestionActive(item)).length,
        });
        setImportReport({ status: 'success', messages: [`Pregunta ${question.id} actualizada en Supabase.`] });
      } catch (error) {
        setImportReport({
          status: 'error',
          messages: [error.message || `No fue posible actualizar la pregunta ${question.id} en Supabase.`],
        });
      }
      return;
    }

    const nextQuestions = upsertQuestion({
      currentImportedQuestions: importedQuestions,
      question,
    });

    saveImportedQuestions(nextQuestions);
    setImportedQuestions(nextQuestions);
    setImportReport({ status: 'success', messages: [`Pregunta ${question.id} actualizada.`] });
  }

  async function handleDeleteQuestion(questionId) {
    const isCloudEdit = canEditCloudQuestionBank();
    const confirmed = window.confirm(
      isCloudEdit
        ? `Eliminar la pregunta ${questionId} de Supabase? Esta accion afecta el banco remoto.`
        : `Eliminar la pregunta ${questionId}? Esta accion solo afecta el banco importado.`
    );

    if (!confirmed) {
      return;
    }

    if (isCloudEdit) {
      try {
        const result = await deleteCloudQuestion(questionId);
        const nextCloudQuestions = cloudQuestions.filter((question) => question.id !== questionId);

        setCloudQuestions(nextCloudQuestions);
        setQuestionCloudSummary({
          total: nextCloudQuestions.length,
          active: nextCloudQuestions.filter((item) => isQuestionActive(item)).length,
          inactive: nextCloudQuestions.length - nextCloudQuestions.filter((item) => isQuestionActive(item)).length,
        });
        setImportReport({
          status: 'success',
          messages: [`Preguntas eliminadas de Supabase: ${result.deleted}.`],
        });
      } catch (error) {
        setImportReport({
          status: 'error',
          messages: [
            error.message || `No fue posible eliminar la pregunta ${questionId} en Supabase.`,
            'Si la pregunta ya tiene respuestas históricas, conviene desactivarla en vez de eliminarla.',
          ],
        });
      }
      return;
    }

    const nextQuestions = deleteQuestionById({
      currentImportedQuestions: importedQuestions,
      questionId,
    });

    saveImportedQuestions(nextQuestions);
    setImportedQuestions(nextQuestions);
    setImportReport({ status: 'success', messages: [`Pregunta ${questionId} eliminada del banco importado.`] });
  }

  async function handleDeleteQuestionsByScope(scope) {
    const isCloudEdit = canEditCloudQuestionBank();
    const confirmed = window.confirm(
      isCloudEdit
        ? `Eliminar preguntas de Supabase del alcance seleccionado? ${scope.courseId || ''} ${scope.levelId || ''} ${scope.challengeId || ''}`
        : `Eliminar preguntas importadas del alcance seleccionado? ${scope.courseId || ''} ${scope.levelId || ''} ${scope.challengeId || ''}`
    );

    if (!confirmed) {
      return;
    }

    if (isCloudEdit) {
      try {
        const result = await deleteCloudQuestionsByScope(scope);
        const nextCloudQuestions = cloudQuestions.filter((question) => {
          if (question.cursoId !== scope.courseId) return true;
          if (scope.type === 'level' && question.nivelId !== scope.levelId) return true;
          if (scope.type === 'challenge') {
            return question.nivelId !== scope.levelId || question.retoId !== scope.challengeId;
          }
          return false;
        });

        setCloudQuestions(nextCloudQuestions);
        setQuestionCloudSummary({
          total: nextCloudQuestions.length,
          active: nextCloudQuestions.filter((item) => isQuestionActive(item)).length,
          inactive: nextCloudQuestions.length - nextCloudQuestions.filter((item) => isQuestionActive(item)).length,
        });
        setImportReport({
          status: 'success',
          messages: [`Preguntas eliminadas de Supabase: ${result.deleted}.`],
        });
      } catch (error) {
        setImportReport({
          status: 'error',
          messages: [
            error.message || 'No fue posible eliminar preguntas por alcance en Supabase.',
            'Si existen respuestas históricas asociadas, usa desactivar preguntas en lugar de eliminarlas.',
          ],
        });
      }
      return;
    }

    const nextQuestions = deleteQuestionsByScope({
      currentImportedQuestions: importedQuestions,
      scope,
    });
    const removed = importedQuestions.length - nextQuestions.length;

    saveImportedQuestions(nextQuestions);
    setImportedQuestions(nextQuestions);
    setImportReport({ status: 'success', messages: [`Preguntas eliminadas: ${removed}.`] });
  }

  function handleClearImportedQuestions() {
    const confirmed = window.confirm(
      'Esto eliminará las preguntas importadas desde Excel y volverá a usar las preguntas de ejemplo incluidas en la app. ¿Deseas continuar?'
    );

    if (!confirmed) {
      return;
    }

    clearImportedQuestions();
    setImportedQuestions([]);
    setImportReport({
      status: 'success',
      messages: ['Se eliminaron las preguntas importadas. El banco de preguntas queda listo para una nueva importacion.'],
    });
  }

  function handleCancelImport() {
    setPendingImport(null);
    setImportSummary(null);
    setImportReport(null);
  }

  function handleDownloadTemplate() {
    downloadQuestionTemplate(courses);
  }

  function handleSaveCourses(nextCourses) {
    const savedCourses = saveCustomCourses(nextCourses);
    setCourses(savedCourses);

    if (!savedCourses.some((course) => course.id === selectedCourseId)) {
      const firstCourse = savedCourses[0];
      setSelectedCourseId(firstCourse?.id || '');
      setSelectedSectionId(firstCourse?.sections?.[0]?.id || '');
      setSelectedModuleId(firstCourse?.sections?.[0]?.modules?.[0]?.id || '');
    }

    if (activeUser) {
      setProgress(ensureUserProgress(activeUser, savedCourses));
    }

    if (activeAccessMode === 'cloud' && cloudAcademicPrimary) {
      uploadAcademicStructureToCloud(savedCourses)
        .then((summary) => {
          setAcademicCloudSummary(summary);
          setAcademicSyncReport({
            status: 'success',
            messages: ['Cambio del Modo Diseñador guardado tambien en Supabase.'],
          });
        })
        .catch((error) => {
          setAcademicSyncReport({
            status: 'error',
            messages: [
              'El cambio quedo guardado en localStorage, pero no se pudo guardar en Supabase.',
              error.message || 'Error desconocido.',
            ],
          });
        });
    }
  }

  async function handleTestCloudConnection() {
    setCloudSyncReport({ status: 'loading', messages: ['Probando conexion con Supabase...'] });

    try {
      const result = await testCloudConnection();
      setCloudSyncReport({
        status: result.ok ? 'success' : 'error',
        messages: [
          result.message,
          result.authenticated
            ? `Sesion Supabase activa${result.profile ? `: ${result.profile.display_name} (${result.profile.role})` : ''}.`
            : 'La app local sigue funcionando con localStorage.',
        ],
      });
    } catch (error) {
      setCloudSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible conectar con Supabase.'],
      });
    }
  }

  async function handleUploadLocalDataToCloud() {
    const confirmed = window.confirm(
      'Antes de sincronizar se recomienda exportar un respaldo completo. Esta accion subira estructura, materiales y banco de preguntas a Supabase. No borra tus datos locales. Deseas continuar?'
    );

    if (!confirmed) {
      return;
    }

    setCloudSyncReport({ status: 'loading', messages: ['Subiendo datos locales a Supabase...'] });

    try {
      const summary = await uploadLocalDataToCloud({
        courses,
        questions: questionBank,
      });
      setCloudSyncReport({
        status: 'success',
        messages: [
          'Datos locales enviados a Supabase.',
          `Cursos: ${summary.courses}. Niveles: ${summary.levels}. Retos: ${summary.challenges}. Materiales: ${summary.materials}. Preguntas: ${summary.questions}.`,
          summary.skippedQuestions
            ? `Preguntas omitidas por datos incompletos: ${summary.skippedQuestions}.`
            : 'No se omitieron preguntas.',
          'Si entras en modo nube, el progreso del usuario se sincroniza con Supabase y conserva copia local.',
        ],
      });
    } catch (error) {
      setCloudSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible subir datos a Supabase.'],
      });
    }
  }

  async function handleDownloadCloudData() {
    const confirmed = window.confirm(
      'Descargar desde Supabase reemplazara la estructura personalizada y el banco de preguntas importadas en este navegador. Exporta un respaldo completo antes de continuar. Deseas descargar?'
    );

    if (!confirmed) {
      return;
    }

    setCloudSyncReport({ status: 'loading', messages: ['Descargando datos desde Supabase...'] });

    try {
      const result = await downloadCloudData();
      const savedCourses = saveCustomCourses(result.courses);

      saveImportedQuestions(result.questions);
      setCourses(savedCourses);
      setImportedQuestions(normalizeImportedQuestionsForBank(result.questions));

      if (savedCourses.length) {
        setSelectedCourseId(savedCourses[0].id);
        setSelectedSectionId(savedCourses[0].sections?.[0]?.id || '');
        setSelectedModuleId(savedCourses[0].sections?.[0]?.modules?.[0]?.id || '');
      }

      if (activeUser) {
        setProgress(ensureUserProgress(activeUser, savedCourses));
      }

      setCloudSyncReport({
        status: 'success',
        messages: [
          'Datos descargados desde Supabase y guardados en localStorage.',
          `Cursos: ${result.summary.courses}. Niveles: ${result.summary.levels}. Retos: ${result.summary.challenges}. Materiales: ${result.summary.materials}. Preguntas: ${result.summary.questions}.`,
        ],
      });
    } catch (error) {
      setCloudSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible descargar datos desde Supabase.'],
      });
    }
  }

  async function handleRefreshAcademicCloudSummary() {
    setAcademicSyncReport({ status: 'loading', messages: ['Consultando estructura academica en Supabase...'] });

    try {
      const cloudSummary = await getCloudAcademicSummary();
      setAcademicCloudSummary(cloudSummary);
      setAcademicSyncReport({
        status: 'success',
        messages: [
          `Supabase: ${cloudSummary.courses} cursos, ${cloudSummary.levels} niveles, ${cloudSummary.challenges} retos, ${cloudSummary.materials} materiales.`,
        ],
      });
    } catch (error) {
      setAcademicSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible consultar la estructura academica en Supabase.'],
      });
    }
  }

  async function handleUploadAcademicStructure() {
    const localSummary = countAcademicStructure(courses);
    const confirmed = window.confirm(
      `Se subiran a Supabase ${localSummary.courses} cursos, ${localSummary.levels} niveles, ${localSummary.challenges} retos y ${localSummary.materials} materiales. Si existen ids iguales, se actualizaran nombres visibles y descripciones. No se borraran preguntas ni progreso. Deseas continuar?`
    );

    if (!confirmed) {
      return;
    }

    setAcademicSyncReport({ status: 'loading', messages: ['Subiendo estructura academica local a Supabase...'] });

    try {
      const summary = await uploadAcademicStructureToCloud(courses);
      setAcademicCloudSummary(summary);
      setAcademicComparison(null);
      setAcademicSyncReport({
        status: 'success',
        messages: [
          'Estructura academica subida a Supabase.',
          `Cursos: ${summary.courses}. Niveles: ${summary.levels}. Retos: ${summary.challenges}. Materiales: ${summary.materials}.`,
        ],
      });
    } catch (error) {
      setAcademicSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible subir la estructura academica.'],
      });
    }
  }

  async function handleDownloadAcademicStructure(strategy = 'merge') {
    const confirmed = window.confirm(
      strategy === 'replace'
        ? 'Se reemplazara la estructura local visible con la estructura de Supabase. LocalStorage quedara como copia de esa estructura remota. Exporta respaldo antes de continuar. Deseas seguir?'
        : 'Se fusionara la estructura de Supabase con la estructura local. Si hay ids iguales, prevalecera Supabase. Deseas seguir?'
    );

    if (!confirmed) {
      return;
    }

    setAcademicSyncReport({ status: 'loading', messages: ['Descargando estructura academica desde Supabase...'] });

    try {
      const result = await downloadAcademicStructureFromCloud();
      const nextCourses = strategy === 'replace' ? result.courses : mergeAcademicStructure(courses, result.courses);
      const savedCourses = saveCustomCourses(nextCourses);

      setCourses(savedCourses);
      setAcademicCloudSummary(result.summary);
      setAcademicComparison(null);

      if (savedCourses.length) {
        setSelectedCourseId(savedCourses[0].id);
        setSelectedSectionId(savedCourses[0].sections?.[0]?.id || '');
        setSelectedModuleId(savedCourses[0].sections?.[0]?.modules?.[0]?.id || '');
      }

      if (activeUser) {
        setProgress(ensureUserProgress(activeUser, savedCourses));
      }

      setAcademicSyncReport({
        status: 'success',
        messages: [
          strategy === 'replace'
            ? 'Estructura local reemplazada con Supabase.'
            : 'Estructura local fusionada con Supabase.',
          `Cursos: ${result.summary.courses}. Niveles: ${result.summary.levels}. Retos: ${result.summary.challenges}. Materiales: ${result.summary.materials}.`,
        ],
      });
    } catch (error) {
      setAcademicSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible descargar la estructura academica.'],
      });
    }
  }

  async function handleCompareAcademicStructure() {
    setAcademicSyncReport({ status: 'loading', messages: ['Comparando estructura local vs Supabase...'] });

    try {
      const comparison = await compareLocalAndCloudStructure(courses);
      setAcademicCloudSummary(comparison.cloud);
      setAcademicComparison(comparison);
      setAcademicSyncReport({
        status: 'success',
        messages: ['Comparacion terminada. Revisa las diferencias detectadas.'],
      });
    } catch (error) {
      setAcademicSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible comparar la estructura.'],
      });
    }
  }

  async function handleUseCloudAcademicSource() {
    if (!authSession || activeAccessMode !== 'cloud') {
      setAcademicSyncReport({
        status: 'error',
        messages: ['Debes iniciar sesion y entrar en modo nube para usar Supabase como fuente principal.'],
      });
      return;
    }

    setAcademicSyncReport({ status: 'loading', messages: ['Activando Supabase como fuente principal...'] });

    try {
      const result = await downloadAcademicStructureFromCloud();
      const savedCourses = saveCustomCourses(result.courses);

      setCourses(savedCourses);
      setCloudAcademicPrimary(true);
      setAcademicCloudSummary(result.summary);
      setAcademicComparison(null);
      setSelectedCourseId(savedCourses[0]?.id || '');
      setSelectedSectionId(savedCourses[0]?.sections?.[0]?.id || '');
      setSelectedModuleId(savedCourses[0]?.sections?.[0]?.modules?.[0]?.id || '');

      if (activeUser) {
        setProgress(ensureUserProgress(activeUser, savedCourses));
      }

      setAcademicSyncReport({
        status: 'success',
        messages: ['Modo nube usando estructura academica desde Supabase. LocalStorage queda como respaldo local.'],
      });
    } catch (error) {
      setAcademicSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible activar Supabase como fuente principal.'],
      });
    }
  }

  async function handleRefreshCloudQuestionSummary() {
    setQuestionSyncReport({ status: 'loading', messages: ['Consultando banco de preguntas en Supabase...'] });

    try {
      const summary = await getCloudQuestionSummary();
      setQuestionCloudSummary(summary);
      setQuestionSyncReport({
        status: 'success',
        messages: [`Supabase: ${summary.total} preguntas, ${summary.active} activas, ${summary.inactive} inactivas.`],
      });
    } catch (error) {
      setQuestionSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible consultar preguntas en Supabase.'],
      });
    }
  }

  async function handleCompareCloudQuestions() {
    setQuestionSyncReport({ status: 'loading', messages: ['Comparando preguntas locales vs Supabase...'] });

    try {
      const comparison = await compareLocalAndCloudQuestions(localQuestionBank);
      setQuestionComparison(comparison);
      setQuestionCloudSummary(comparison.cloud);
      setQuestionSyncReport({
        status: 'success',
        messages: ['Comparacion de preguntas terminada.'],
      });
    } catch (error) {
      setQuestionSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible comparar preguntas.'],
      });
    }
  }

  async function handleUploadQuestionsToCloud() {
    setQuestionSyncReport({ status: 'loading', messages: ['Analizando banco local antes de subir...'] });

    try {
      const estimate = await estimateQuestionUpload(localQuestionBank);
      const confirmed = window.confirm(
        `Se subiran ${estimate.validCount} preguntas validas a Supabase. Nuevas: ${estimate.newCount}. Actualizaran existentes: ${estimate.updateCount}. Invalidas: ${estimate.errorCount}. Deseas continuar?`
      );

      if (!confirmed) {
        setQuestionSyncReport({ status: 'success', messages: ['Carga cancelada por el usuario.'] });
        return;
      }

      const result = await upsertQuestionsToCloud(localQuestionBank);
      const summary = await getCloudQuestionSummary();
      setQuestionCloudSummary(summary);
      setQuestionComparison(null);
      setQuestionSyncReport({
        status: result.errors.length ? 'error' : 'success',
        messages: [
          `Preguntas subidas/actualizadas: ${result.uploaded}.`,
          result.errors.length ? `Preguntas invalidas omitidas: ${result.errors.length}.` : 'No se omitieron preguntas invalidas.',
        ],
      });
    } catch (error) {
      setQuestionSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible subir preguntas a Supabase.'],
      });
    }
  }

  async function handleDownloadQuestionsFromCloud(strategy = 'merge') {
    const confirmed = window.confirm(
      strategy === 'replace'
        ? 'Se reemplazara el banco importado local con las preguntas de Supabase. Exporta respaldo antes de continuar. Deseas seguir?'
        : 'Se fusionaran las preguntas de Supabase con el banco importado local. Si hay ids iguales, prevalecera Supabase. Deseas seguir?'
    );

    if (!confirmed) {
      return;
    }

    setQuestionSyncReport({ status: 'loading', messages: ['Descargando preguntas desde Supabase...'] });

    try {
      const result = await downloadQuestionsFromCloud();
      const nextImported = strategy === 'replace' ? result.questions : mergeQuestions(importedQuestions, result.questions);

      saveImportedQuestions(nextImported);
      setImportedQuestions(normalizeImportedQuestionsForBank(nextImported));
      setCloudQuestions(result.questions);
      setQuestionCloudSummary(result.summary);
      setQuestionComparison(null);
      setQuestionSyncReport({
        status: 'success',
        messages: [
          strategy === 'replace'
            ? 'Banco importado local reemplazado con Supabase.'
            : 'Banco importado local fusionado con Supabase.',
          `Preguntas recibidas: ${result.summary.total}. Activas: ${result.summary.active}. Inactivas: ${result.summary.inactive}.`,
        ],
      });
    } catch (error) {
      setQuestionSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible descargar preguntas desde Supabase.'],
      });
    }
  }

  async function handleUseCloudQuestionSource() {
    if (!authSession || activeAccessMode !== 'cloud') {
      setQuestionSyncReport({
        status: 'error',
        messages: ['Debes iniciar sesion y entrar en modo nube para usar Supabase como fuente de preguntas.'],
      });
      return;
    }

    setQuestionSyncReport({ status: 'loading', messages: ['Activando preguntas desde Supabase...'] });

    try {
      const result = await downloadQuestionsFromCloud();
      setCloudQuestions(result.questions);
      setCloudQuestionPrimary(true);
      setQuestionCloudSummary(result.summary);
      setQuestionSyncReport({
        status: 'success',
        messages: [
          'Modo nube usando banco de preguntas desde Supabase.',
          `Preguntas activas disponibles: ${result.summary.active}.`,
        ],
      });
    } catch (error) {
      setCloudQuestionPrimary(false);
      setQuestionSyncReport({
        status: 'error',
        messages: [
          'No fue posible activar Supabase como fuente de preguntas. La app sigue usando banco local.',
          error.message || 'Error desconocido.',
        ],
      });
    }
  }

  async function handleReplaceCloudQuestionBank() {
    const first = window.confirm(
      'Esta accion desactivara las preguntas actuales en Supabase y subira el banco local como version actual. No borra fisicamente preguntas. Deseas continuar?'
    );

    if (!first) return;

    const second = window.confirm('Confirmacion final: reemplazar banco de preguntas en Supabase mediante desactivacion controlada.');

    if (!second) return;

    setQuestionSyncReport({ status: 'loading', messages: ['Reemplazando banco de preguntas en Supabase...'] });

    try {
      const result = await replaceCloudQuestionBank(localQuestionBank);
      const summary = await getCloudQuestionSummary();
      setQuestionCloudSummary(summary);
      setQuestionComparison(null);
      setQuestionSyncReport({
        status: result.errors.length ? 'error' : 'success',
        messages: [
          `Banco remoto reemplazado de forma controlada. Preguntas activadas/subidas: ${result.uploaded}.`,
          result.errors.length ? `Preguntas invalidas omitidas: ${result.errors.length}.` : 'Sin errores de validacion.',
        ],
      });
    } catch (error) {
      setQuestionSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible reemplazar el banco remoto.'],
      });
    }
  }

  function persistProgressForUser(userName, nextUserProgress) {
    if (!userName) return;

    const allProgress = storageService.getProgress();
    storageService.saveProgress({
      ...allProgress,
      [userName]: nextUserProgress,
    });
    setProgress(nextUserProgress);
  }

  function persistUserProgress(nextUserProgress) {
    persistProgressForUser(activeUser, nextUserProgress);
  }

  function buildEmptyUserProgressForCourses(courseList) {
    return {
      courses: Object.fromEntries(
        (courseList || []).map((course) => [
          course.id,
          {
            status: 'not-started',
            modules: Object.fromEntries(
              (course.sections || []).flatMap((section) =>
                (section.modules || []).map((module) => [
                  `${section.id}/${module.id}`,
                  { status: 'pending', attempts: [] },
                ])
              )
            ),
            sections: Object.fromEntries(
              (course.sections || []).map((section) => [
                section.id,
                { status: 'pending', attempts: [] },
              ])
            ),
          },
        ])
      ),
      history: [],
    };
  }

  function buildUserProgressFromHistory(courseList, history = []) {
    const nextProgress = buildEmptyUserProgressForCourses(courseList);

    history.forEach((item) => {
      const courseId = item.courseId || '';
      const levelId = item.sectionId || item.nivelId || '';
      const challengeId = item.moduleId || item.retoId || '';
      const type = normalizeAttemptType(item.tipo || item.type);
      const courseProgress = nextProgress.courses[courseId];

      if (!courseProgress) return;

      if (challengeId) {
        const moduleKey = challengeProgressKey(levelId, challengeId);
        const currentModule = courseProgress.modules[moduleKey] || { status: 'pending', attempts: [] };

        courseProgress.modules[moduleKey] = {
          ...currentModule,
          status: 'quiz-completed',
          attempts: [
            ...(currentModule.attempts || []),
            {
              type,
              completedAt: item.fecha || item.completedAt || '',
              totalQuestions: item.numeroPreguntas || item.totalQuestions || item.answers?.length || 0,
              correct: Number(item.aciertos || item.correct || 0),
              errors: Number(item.errores || item.errors || 0),
              percentage: Number(item.porcentaje || item.percentage || 0),
              answers: item.answers || [],
              failedQuestions: item.failedQuestions || [],
              difficultyDistribution: item.difficultyDistribution || {},
              distributionWarnings: item.distributionWarnings || [],
              courseTitle: item.curso || item.courseTitle || courseId,
              sectionTitle: item.nivel || item.seccion || item.sectionTitle || levelId,
              moduleTitle: item.reto || item.modulo || item.moduleTitle || challengeId,
            },
          ],
        };
        courseProgress.status = 'in-progress';
      }

      if (!challengeId && levelId && type === LEVEL_BOSS_EVALUATION_TYPE) {
        const currentSection = courseProgress.sections[levelId] || { status: 'pending', attempts: [] };

        courseProgress.sections[levelId] = {
          ...currentSection,
          status: 'evaluation-completed',
          attempts: [
            ...(currentSection.attempts || []),
            {
              type,
              completedAt: item.fecha || item.completedAt || '',
              totalQuestions: item.numeroPreguntas || item.totalQuestions || item.answers?.length || 0,
              correct: Number(item.aciertos || item.correct || 0),
              errors: Number(item.errores || item.errors || 0),
              percentage: Number(item.porcentaje || item.percentage || 0),
              answers: item.answers || [],
              failedQuestions: item.failedQuestions || [],
              difficultyDistribution: item.difficultyDistribution || {},
              distributionWarnings: item.distributionWarnings || [],
              courseTitle: item.curso || item.courseTitle || courseId,
              sectionTitle: item.nivel || item.seccion || item.sectionTitle || levelId,
            },
          ],
        };
        courseProgress.status = 'in-progress';
      }
    });

    return {
      ...nextProgress,
      history,
    };
  }

  async function initializeCloudModeForUser(userName, localUserProgress) {
    let sourceCourses = courses;

    setAcademicSyncReport({ status: 'loading', messages: ['Cargando estructura academica desde Supabase...'] });
    setQuestionSyncReport({ status: 'loading', messages: ['Cargando banco de preguntas desde Supabase...'] });

    try {
      const academicResult = await downloadAcademicStructureFromCloud();
      const savedCourses = saveCustomCourses(academicResult.courses);

      sourceCourses = savedCourses;
      setCourses(savedCourses);
      setCloudAcademicPrimary(true);
      setAcademicCloudSummary(academicResult.summary);
      setSelectedCourseId(savedCourses[0]?.id || '');
      setSelectedSectionId(savedCourses[0]?.sections?.[0]?.id || '');
      setSelectedModuleId(savedCourses[0]?.sections?.[0]?.modules?.[0]?.id || '');
      setAcademicSyncReport({
        status: 'success',
        messages: [`Estructura Supabase activa: ${academicResult.summary.courses} cursos, ${academicResult.summary.levels} niveles, ${academicResult.summary.challenges} retos.`],
      });
    } catch (error) {
      setCloudAcademicPrimary(false);
      setAcademicSyncReport({
        status: 'error',
        messages: [
          'No se pudo cargar estructura desde Supabase. Se conserva la estructura local como respaldo.',
          error.message || 'Error desconocido.',
        ],
      });
    }

    try {
      const questionResult = await downloadQuestionsFromCloud();
      setCloudQuestions(questionResult.questions);
      setCloudQuestionPrimary(true);
      setQuestionCloudSummary(questionResult.summary);
      setQuestionSyncReport({
        status: 'success',
        messages: [`Banco Supabase activo: ${questionResult.summary.total} preguntas, ${questionResult.summary.active} activas.`],
      });
    } catch (error) {
      setCloudQuestionPrimary(false);
      setQuestionSyncReport({
        status: 'error',
        messages: [
          'No se pudo cargar banco de preguntas desde Supabase. Se conserva el banco local como respaldo.',
          error.message || 'Error desconocido.',
        ],
      });
    }

    const cleanCloudBaseProgress = buildEmptyUserProgressForCourses(sourceCourses);
    setProgress(cleanCloudBaseProgress);
    await initializeCloudProgressForUser(userName, sourceCourses);
  }

  async function initializeCloudProgressForUser(userName, sourceCourses = courses) {
    setCloudProgressPrimary(true);
    setProgressSyncReport({
      status: 'loading',
      messages: ['Modo nube activo: cargando progreso desde Supabase...'],
    });

    try {
      const downloadResult = await downloadProgressFromCloud();
      const cloudProgress = buildUserProgressFromHistory(sourceCourses, downloadResult.userProgress.history || []);

      persistProgressForUser(userName, cloudProgress);
      setProgressCloudSummary({
        ...downloadResult.summary,
        lastSync: new Date().toISOString(),
      });
      setProgressComparison(null);
      setProgressSyncReport({
        status: 'success',
        messages: [
          'Modo nube listo: el historial visible se cargo desde Supabase.',
          'No se subio historial local automaticamente. Para migrarlo usa el boton Subir mi historial local a Supabase.',
          `En Supabase: ${downloadResult.summary.attempts} intento(s) y ${downloadResult.summary.answers} respuesta(s).`,
        ],
      });
    } catch (error) {
      setCloudProgressPrimary(false);
      setProgressSyncReport({
        status: 'error',
        messages: [
          'No se pudo inicializar el progreso en Supabase. La app conserva el modo local como respaldo.',
          error.message || 'Error desconocido.',
        ],
      });
    }
  }

  async function handleRefreshCloudProgressSummary() {
    setProgressSyncReport({ status: 'loading', messages: ['Consultando progreso en Supabase...'] });

    try {
      const result = await downloadProgressFromCloud();
      setProgressCloudSummary({
        ...result.summary,
        lastSync: new Date().toISOString(),
      });
      setProgressSyncReport({
        status: 'success',
        messages: [`Supabase: ${result.summary.attempts} intentos y ${result.summary.answers} respuestas.`],
      });
    } catch (error) {
      setProgressSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible consultar progreso en Supabase.'],
      });
    }
  }

  async function handleUploadProgressToCloud() {
    const localSummary = countLocalProgress(progress);
    const confirmed = window.confirm(
      `Se subiran a Supabase ${localSummary.attempts} intentos locales y hasta ${localSummary.answers} respuestas del usuario actual. Se omitiran duplicados. Deseas continuar?`
    );

    if (!confirmed) return;

    setProgressSyncReport({ status: 'loading', messages: ['Subiendo historial local a Supabase...'] });

    try {
      const result = await uploadLocalProgressToCloud(progress, questionBank);
      setProgressCloudSummary({
        attempts: (progressCloudSummary?.attempts || 0) + result.uploadedAttempts,
        answers: (progressCloudSummary?.answers || 0) + result.uploadedAnswers,
        lastSync: new Date().toISOString(),
      });
      setProgressComparison(null);
      setProgressSyncReport({
        status: result.errors.length ? 'error' : 'success',
        messages: [
          `Intentos subidos: ${result.uploadedAttempts}. Respuestas subidas: ${result.uploadedAnswers}.`,
          `Duplicados omitidos: ${result.skippedDuplicates}.`,
          result.errors.length ? `Errores: ${result.errors.length}. El historial local se conserva como respaldo.` : 'Sin errores.',
        ],
      });
    } catch (error) {
      setProgressSyncReport({
        status: 'error',
        messages: [
          error.message || 'No fue posible subir el historial.',
          'El resultado no se pierde: sigue guardado en localStorage.',
        ],
      });
    }
  }

  async function handleDownloadProgressFromCloud(strategy = 'merge') {
    const confirmed = window.confirm(
      strategy === 'replace'
        ? 'Se reemplazara el historial local visible del usuario actual con el historial de Supabase. Deseas continuar?'
        : 'Se fusionara el historial de Supabase con el historial local del usuario actual. Deseas continuar?'
    );

    if (!confirmed) return;

    setProgressSyncReport({ status: 'loading', messages: ['Descargando historial desde Supabase...'] });

    try {
      const result = await downloadProgressFromCloud();
      const baseProgress = strategy === 'replace'
        ? buildEmptyUserProgressForCourses(courses)
        : progress;
      const mergedProgress = mergeProgressHistory(baseProgress, result.userProgress);
      const nextProgress = strategy === 'replace'
        ? buildUserProgressFromHistory(courses, result.userProgress.history || [])
        : buildUserProgressFromHistory(courses, mergedProgress.history || []);

      persistUserProgress(nextProgress);
      setProgressCloudSummary({
        ...result.summary,
        lastSync: new Date().toISOString(),
      });
      setProgressComparison(null);
      setProgressSyncReport({
        status: 'success',
        messages: [
          strategy === 'replace'
            ? 'Historial local reemplazado con Supabase.'
            : 'Historial local fusionado con Supabase.',
          `Intentos recibidos: ${result.summary.attempts}. Respuestas recibidas: ${result.summary.answers}.`,
        ],
      });
    } catch (error) {
      setProgressSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible descargar el historial desde Supabase.'],
      });
    }
  }

  async function handleCompareCloudProgress() {
    setProgressSyncReport({ status: 'loading', messages: ['Comparando historial local vs Supabase...'] });

    try {
      const comparison = await compareLocalAndCloudProgress(progress, questionBank);
      setProgressComparison(comparison);
      setProgressCloudSummary({
        ...comparison.cloud,
        lastSync: new Date().toISOString(),
      });
      setProgressSyncReport({
        status: 'success',
        messages: ['Comparacion de historial terminada.'],
      });
    } catch (error) {
      setProgressSyncReport({
        status: 'error',
        messages: [error.message || 'No fue posible comparar historial.'],
      });
    }
  }

  async function handleUseCloudProgressSource() {
    if (!authSession || activeAccessMode !== 'cloud') {
      setProgressSyncReport({
        status: 'error',
        messages: ['Debes iniciar sesion y entrar en modo nube para usar Supabase como fuente de progreso.'],
      });
      return;
    }

    setProgressSyncReport({ status: 'loading', messages: ['Activando progreso desde Supabase...'] });

    try {
      const result = await downloadProgressFromCloud();
      const nextProgress = buildUserProgressFromHistory(courses, result.userProgress.history || []);

      persistUserProgress(nextProgress);
      setCloudProgressPrimary(true);
      setProgressCloudSummary({
        ...result.summary,
        lastSync: new Date().toISOString(),
      });
      setProgressSyncReport({
        status: 'success',
        messages: ['Mi progreso e historial ahora usan Supabase como fuente en modo nube.'],
      });
    } catch (error) {
      setCloudProgressPrimary(false);
      setProgressSyncReport({
        status: 'error',
        messages: [
          'No fue posible activar Supabase como fuente de progreso. La app sigue usando localStorage.',
          error.message || 'Error desconocido.',
        ],
      });
    }
  }

  function syncProgressAfterAttempt(nextProgress) {
    if (activeAccessMode !== 'cloud' || !cloudProgressPrimary) {
      return;
    }

    setProgressSyncReport({ status: 'loading', messages: ['Sincronizando nuevo intento con Supabase...'] });

    uploadLocalProgressToCloud(nextProgress, questionBank)
      .then((result) => {
        setCloudProgressPrimary(true);
        setProgressCloudSummary((current) => ({
          attempts: (current?.attempts || 0) + result.uploadedAttempts,
          answers: (current?.answers || 0) + result.uploadedAnswers,
          lastSync: new Date().toISOString(),
        }));
        setProgressSyncReport({
          status: result.errors.length ? 'error' : 'success',
          messages: [
            `Autosync: ${result.uploadedAttempts} intento(s) y ${result.uploadedAnswers} respuesta(s) subidas.`,
            result.skippedDuplicates ? `Duplicados omitidos: ${result.skippedDuplicates}.` : 'Sin duplicados.',
            result.errors.length
              ? `Errores: ${result.errors.length}. El intento sigue guardado en localStorage.`
              : 'Historial sincronizado.',
          ],
        });
      })
      .catch((error) => {
        setProgressSyncReport({
          status: 'error',
          messages: [
            'No se pudo autosincronizar el intento con Supabase.',
            error.message || 'Error desconocido.',
            'El intento sigue guardado en localStorage y puedes subirlo manualmente.',
          ],
        });
      });
  }

  /*
  function handleResetBaseCourses() {
    const confirmed = window.confirm(
      'Esto volvera a usar la estructura base de courses.js. No borra preguntas importadas, progreso ni historial. Deseas continuar?'
    );

    if (!confirmed) {
      return;
    }

    clearCustomCourses();
    const restoredCourses = getActiveCourses(baseCourses);
    setCourses(restoredCourses);
    setSelectedCourseId(restoredCourses[0]?.id || '');
    setSelectedSectionId(restoredCourses[0]?.sections?.[0]?.id || '');
    setSelectedModuleId(restoredCourses[0]?.sections?.[0]?.modules?.[0]?.id || '');

    if (activeUser) {
      setProgress(ensureUserProgress(activeUser, restoredCourses));
    }
  }
  */

  function goBack() {
    closeActiveSession();

    if (view.name === 'material') {
      setView(materialContext?.returnView || { name: 'dashboard' });
      return;
    }

    if (view.name === 'activity') {
      setView(activityReturnView);
      return;
    }

    if (view.name === 'simulation') {
      setView({ name: 'simulation-setup' });
      return;
    }

    if (view.name === 'simulation-setup') {
      setView({ name: 'dashboard' });
      return;
    }

    if (view.name === 'module') {
      setView({ name: 'section' });
      return;
    }

    if (view.name === 'section') {
      setView({ name: 'course' });
      return;
    }

    setView({ name: 'dashboard' });
  }

  const courseProgress = progress?.courses?.[selectedCourse?.id];
  const allCourseMetrics = courses.map((course) => ({
    course,
    metrics: getCourseMetrics(course, progress?.courses?.[course.id]),
  }));
  const generalProgress = allCourseMetrics.length
    ? Math.round(
        allCourseMetrics.reduce((sum, item) => sum + item.metrics.percent, 0) /
          allCourseMetrics.length
      )
    : 0;
  const history = progress?.history || [];

  if (!activeUser) {
    return (
      <WelcomeScreen
        users={users}
        selectedLoginUser={selectedLoginUser}
        setSelectedLoginUser={setSelectedLoginUser}
        newUserName={newUserName}
        setNewUserName={setNewUserName}
        onAccess={handleAccess}
        cloudConfig={getCloudConfigStatus()}
        authSession={authSession}
        cloudProfile={cloudProfile}
        authLoading={authLoading}
        authMessage={authMessage}
        authDiagnostic={authDiagnostic}
        currentMode={activeAccessMode}
        onCloudSignIn={handleCloudSignIn}
        onCloudSignUp={handleCloudSignUp}
        onCloudSignOut={handleCloudSignOut}
        onCloudContinue={handleCloudContinue}
        onTestSupabaseSession={handleTestSupabaseSession}
      />
    );
  }

  return (
    <div className="app-frame">
      <AppHeader
        activeUser={activeUser}
        sessionMode={activeAccessMode}
        cloudProfile={cloudProfile}
        view={view.name}
        onBack={goBack}
        onDashboard={() => {
          closeActiveSession();
          setView({ name: 'dashboard' });
        }}
        onStats={() => {
          closeActiveSession();
          setSelectedAttemptDetail(null);
          setView({ name: 'stats' });
        }}
        onLogout={() => {
          setCurrentUser('');
          setActiveAccessMode('local');
          setCloudProgressPrimary(false);
          closeActiveSession();
        }}
        onCloudSignOut={handleCloudSignOut}
        soundEnabled={soundEnabled}
        onToggleSound={() => {
          const nextValue = !soundEnabled;
          setSoundEnabled(nextValue);
          setSoundPreference(nextValue);
        }}
      />

      <main className="app-main">
        {view.name === 'dashboard' && (
          <DashboardView
            activeUser={activeUser}
            courses={courses}
            allCourseMetrics={allCourseMetrics}
            generalProgress={generalProgress}
            history={history}
            onSelectCourse={selectCourse}
            onStats={() => setView({ name: 'stats' })}
            onDesigner={handleOpenDesigner}
            onSimulation={() => handleOpenSimulation(selectedCourse)}
          />
        )}

        {view.name === 'stats' && (
          <CourseStatsView
            activeUser={activeUser}
            stats={buildUserStats(progress, courses, allCourseMetrics, generalProgress, questionBank)}
            selectedAttempt={selectedAttemptDetail}
            onSelectAttempt={setSelectedAttemptDetail}
            onCloseDetail={() => setSelectedAttemptDetail(null)}
            onResetUserProgress={handleResetUserProgress}
            onResetCloudVisibleProgress={handleResetCloudVisibleProgress}
            onDeleteCloudHistory={handleDeleteCloudHistory}
            onCheckCloudProgressDeletionSummary={handleCheckCloudProgressDeletionSummary}
            activeAccessMode={activeAccessMode}
            onStartRecovery={handleStartRecoveryQuiz}
            onOpenChallengeMaterials={(challenge) => openChallengeMaterials(challenge)}
            onStartSimulation={(course) => handleOpenSimulation(course)}
          />
        )}

        {view.name === 'designer' && (
          <DesignerView
            courses={courses}
            baseModeActive={!hasCustomCourses()}
            unlocked={designerUnlocked}
            onUnlock={() => setDesignerUnlocked(true)}
            onSaveCourses={handleSaveCourses}
            importedQuestions={importedQuestions}
            baseQuestions={questions}
            questionBank={questionBank}
            activeQuestionBank={activeQuestionBank}
            questionSourceLabel={activeAccessMode === 'cloud' && cloudQuestionPrimary ? 'Supabase' : 'Local'}
            pendingImport={pendingImport}
            importReport={importReport}
            importSummary={importSummary}
            questionImportMode={questionImportMode}
            questionImportScope={questionImportScope}
            onSetQuestionImportMode={setQuestionImportMode}
            onSetQuestionImportScope={setQuestionImportScope}
            onExportQuestionBank={handleExportQuestionBank}
            onDownloadTemplate={handleDownloadTemplate}
            onValidateFile={handleValidateQuestionFile}
            onImportValidQuestions={handleImportValidQuestions}
            onCancelImport={handleCancelImport}
            onUpdateQuestion={handleUpdateQuestion}
            onDeleteQuestion={handleDeleteQuestion}
            onDeleteQuestionsByScope={handleDeleteQuestionsByScope}
            storageInfo={inspectAppStorage()}
            backupValidation={backupValidation}
            backupImportReport={backupImportReport}
            cloudBackupValidation={cloudBackupValidation}
            cloudBackupReport={cloudBackupReport}
            cloudConfig={getCloudConfigStatus()}
            cloudSyncReport={cloudSyncReport}
            academicSyncReport={academicSyncReport}
            academicLocalSummary={countAcademicStructure(courses)}
            academicCloudSummary={academicCloudSummary}
            academicComparison={academicComparison}
            questionCloudSummary={questionCloudSummary}
            questionSyncReport={questionSyncReport}
            questionComparison={questionComparison}
            localQuestionSummary={{
              total: localQuestionBank.length,
              active: localQuestionBank.filter((question) => isQuestionActive(question)).length,
              inactive: localQuestionBank.length - localQuestionBank.filter((question) => isQuestionActive(question)).length,
            }}
            cloudQuestionPrimary={cloudQuestionPrimary}
            localProgressSummary={countLocalProgress(progress)}
            progressCloudSummary={progressCloudSummary}
            progressSyncReport={progressSyncReport}
            progressComparison={progressComparison}
            cloudProgressPrimary={cloudProgressPrimary}
            activeAccessMode={activeAccessMode}
            cloudAcademicPrimary={cloudAcademicPrimary}
            cloudProfile={cloudProfile}
            activeUser={activeUser}
            onExportBackup={handleExportBackup}
            onValidateBackupFile={handleValidateBackupFile}
            onRestoreBackup={handleRestoreBackup}
            onExportCloudBackup={handleExportCloudBackup}
            onValidateCloudBackupFile={handleValidateCloudBackupFile}
            onRestoreCloudBackup={handleRestoreCloudBackup}
            onResetDataSlice={handleResetDataSlice}
            onDeactivateCloudUser={handleDeactivateCloudUser}
            onTestCloudConnection={handleTestCloudConnection}
            onUploadLocalDataToCloud={handleUploadLocalDataToCloud}
            onDownloadCloudData={handleDownloadCloudData}
            onRefreshAcademicCloudSummary={handleRefreshAcademicCloudSummary}
            onUploadAcademicStructure={handleUploadAcademicStructure}
            onDownloadAcademicStructure={handleDownloadAcademicStructure}
            onCompareAcademicStructure={handleCompareAcademicStructure}
            onUseCloudAcademicSource={handleUseCloudAcademicSource}
            onRefreshCloudQuestionSummary={handleRefreshCloudQuestionSummary}
            onUploadQuestionsToCloud={handleUploadQuestionsToCloud}
            onDownloadQuestionsFromCloud={handleDownloadQuestionsFromCloud}
            onCompareCloudQuestions={handleCompareCloudQuestions}
            onUseCloudQuestionSource={handleUseCloudQuestionSource}
            onReplaceCloudQuestionBank={handleReplaceCloudQuestionBank}
            onRefreshCloudProgressSummary={handleRefreshCloudProgressSummary}
            onUploadProgressToCloud={handleUploadProgressToCloud}
            onDownloadProgressFromCloud={handleDownloadProgressFromCloud}
            onCompareCloudProgress={handleCompareCloudProgress}
            onUseCloudProgressSource={handleUseCloudProgressSource}
            onBackDashboard={() => setView({ name: 'dashboard' })}
          />
        )}

        {view.name === 'course' && (
          <CourseView
            course={selectedCourse}
            metrics={getCourseMetrics(selectedCourse, courseProgress)}
            courseProgress={courseProgress}
            onSelectSection={selectSection}
            onOpenMaterials={() => openCourseMaterials(selectedCourse)}
            onSimulation={() => handleOpenSimulation(selectedCourse)}
          />
        )}

        {view.name === 'simulation-setup' && (
          <SimulationSetupView
            courses={courses}
            selectedCourseId={selectedCourse?.id || courses[0]?.id}
            activityWarning={activityWarning}
            onStart={handleStartSimulation}
            onBack={() => setView({ name: 'dashboard' })}
          />
        )}

        {view.name === 'simulation' && simulationSession && (
          <SimulationActivityView
            session={simulationSession}
            activityWarning={activityWarning}
            onAnswer={handleSimulationAnswer}
            onNavigate={handleSimulationNavigate}
            onFinish={handleFinishSimulation}
            onClose={goBack}
          />
        )}

        {view.name === 'section' && (
          <LevelView
            courseId={selectedCourse.id}
            section={selectedSection}
            metrics={getSectionMetrics(selectedSection, courseProgress)}
            courseProgress={courseProgress}
            questionBank={questionBank}
            onStartEvaluation={() => handleStartEvaluation(selectedSection)}
            onOpenMaterials={() => openLevelMaterials(selectedSection)}
            onStudyBeforeEvaluation={() => openLevelMaterials(selectedSection, 'evaluation')}
            onStartModuleQuiz={(module) => handleStartQuiz(module, { name: 'section' })}
            onOpenModuleMaterials={(module) => openChallengeMaterials(module)}
          />
        )}

        {view.name === 'module' && (
          <ChallengeView
            courseId={selectedCourse.id}
            levelId={selectedSection.id}
            module={selectedModule}
            metrics={getModuleMetrics(selectedModule, courseProgress, selectedSection.id)}
            articles={getChallengeArticles(selectedCourse.id, selectedSection.id, selectedModule.id, questionBank)}
            questionBank={questionBank}
            showMaterial={showMaterial}
            setShowMaterial={setShowMaterial}
            onStartQuiz={() => handleStartQuiz(selectedModule)}
            onOpenMaterials={() => openChallengeMaterials(selectedModule)}
            onStudyBeforeQuiz={() => openChallengeMaterials(selectedModule, 'quiz')}
            onResetModuleProgress={handleResetModuleProgress}
            onDeleteModuleHistory={handleDeleteModuleHistory}
          />
        )}

        {view.name === 'material' && (
          <MaterialStudyView
            context={materialContext}
            onBack={goBack}
            onContinue={continueFromMaterials}
          />
        )}

        {view.name === 'activity' && quizSession && (
          <ActivityView
            title={quizSession.module.title}
            label={quizSession.type === RECOVERY_QUIZ_TYPE ? 'Quiz de recuperacion' : 'Quiz de reto'}
            session={quizSession}
            activeAnswer={quizSession.answers.at(-1)}
            onAnswer={handleAnswer}
            onNext={handleNextQuestion}
            onClose={goBack}
            resultMode={quizSession.type === RECOVERY_QUIZ_TYPE ? 'recovery' : 'mini'}
            activityWarning={activityWarning}
          />
        )}

        {view.name === 'activity' && evaluationSession && (
          <ActivityView
            title={evaluationSession.section.title}
            label="Evaluación de Jefe de nivel"
            session={evaluationSession}
            activeAnswer={evaluationSession.answers.at(-1)}
            onAnswer={handleEvaluationAnswer}
            onNext={handleNextEvaluationQuestion}
            onClose={goBack}
            resultMode="evaluation"
            activityWarning={activityWarning}
          />
        )}
      </main>
    </div>
  );
}

function WelcomeScreen({
  users,
  selectedLoginUser,
  setSelectedLoginUser,
  newUserName,
  setNewUserName,
  onAccess,
  cloudConfig,
  authSession,
  cloudProfile,
  authLoading,
  authMessage,
  authDiagnostic,
  currentMode,
  onCloudSignIn,
  onCloudSignUp,
  onCloudSignOut,
  onCloudContinue,
  onTestSupabaseSession,
}) {
  const [authMode, setAuthMode] = useState('signin');
  const [authForm, setAuthForm] = useState({ email: '', password: '', displayName: '' });
  const cloudReady = cloudConfig?.configured;
  const showAdvancedAccess =
    import.meta.env.DEV ||
    new URLSearchParams(window.location.search).get('local') === 'true';
  const accessGridClass = showAdvancedAccess ? 'access-mode-grid' : 'access-mode-grid public-login-grid';

  function handleCloudSubmit(event) {
    event.preventDefault();

    if (authMode === 'signup') {
      onCloudSignUp(authForm);
      return;
    }

    onCloudSignIn(authForm);
  }

  return (
    <main className="welcome-screen">
      <section className="welcome-card">
        <div className="brand-mark">DIAN</div>
        <p className="eyebrow">Plataforma de entrenamiento jurídico</p>
        <h1>Conquista cada artículo, una pregunta a la vez.</h1>
        <p className="welcome-copy">
          Estudia con rutas cortas, jefes de nivel y progreso guardado para volver justo
          donde dejaste tu preparación.
        </p>

        <div className={accessGridClass}>
          {showAdvancedAccess && (
            <form className="access-panel access-panel-local" onSubmit={onAccess}>
              <div className="access-panel-heading">
                <span className="status-pill warning">Modo local</span>
                <p>Guarda datos solo en este navegador.</p>
              </div>

              {users.length > 0 && (
                <label htmlFor="saved-users">
                  Usuario existente
                  <select
                    id="saved-users"
                    value={selectedLoginUser}
                    onChange={(event) => {
                      setSelectedLoginUser(event.target.value);
                      setNewUserName('');
                    }}
                  >
                    <option value="" disabled>
                      Selecciona un usuario
                    </option>
                    {users.map((user) => (
                      <option key={user} value={user}>
                        {user}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label htmlFor="new-user">
                Nuevo usuario local
                <input
                  id="new-user"
                  type="text"
                  value={newUserName}
                  onChange={(event) => setNewUserName(event.target.value)}
                  placeholder="Escribe tu nombre"
                />
              </label>

              <button className="primary-button large-button" type="submit">
                Entrar en modo local
              </button>
            </form>
          )}

          <form className="access-panel access-panel-cloud" onSubmit={handleCloudSubmit}>
            <div className="access-panel-heading">
              {showAdvancedAccess && (
                <span className={cloudReady ? 'status-pill success' : 'status-pill warning'}>Modo nube</span>
              )}
              <h2>{authMode === 'signup' ? 'Crear cuenta' : 'Iniciar sesion'}</h2>
              <p>
                {cloudReady
                  ? 'Ingresa con tu cuenta para continuar tu entrenamiento.'
                  : 'La conexion de acceso no esta configurada.'}
              </p>
            </div>

            {authSession && cloudProfile ? (
              <div className="cloud-session-card">
                <strong>{cloudProfile.display_name}</strong>
                {showAdvancedAccess && <small>{cloudProfile.role} - {cloudProfile.id}</small>}
                <button className="primary-button" type="button" onClick={onCloudContinue} disabled={authLoading}>
                  Entrar
                </button>
                <button className="secondary-button" type="button" onClick={onCloudSignOut} disabled={authLoading}>
                  Cerrar sesion
                </button>
              </div>
            ) : (
              <>
                <div className="segmented-control">
                  <button
                    className={authMode === 'signin' ? 'active' : ''}
                    type="button"
                    onClick={() => setAuthMode('signin')}
                  >
                    Iniciar sesion
                  </button>
                  <button
                    className={authMode === 'signup' ? 'active' : ''}
                    type="button"
                    onClick={() => setAuthMode('signup')}
                  >
                    Registrarse
                  </button>
                </div>

                {authMode === 'signup' && (
                  <label htmlFor="cloud-display-name">
                    Nombre visible
                    <input
                      id="cloud-display-name"
                      type="text"
                      value={authForm.displayName}
                      onChange={(event) => setAuthForm({ ...authForm, displayName: event.target.value })}
                      placeholder="Boris"
                    />
                  </label>
                )}

                <label htmlFor="cloud-email">
                  Email
                  <input
                    id="cloud-email"
                    type="email"
                    value={authForm.email}
                    onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })}
                    placeholder="correo@ejemplo.com"
                    required
                  />
                </label>

                <label htmlFor="cloud-password">
                  Contrasena
                  <input
                    id="cloud-password"
                    type="password"
                    value={authForm.password}
                    onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })}
                    placeholder="Minimo 6 caracteres"
                    required
                  />
                </label>

                <button className="primary-button large-button" type="submit" disabled={!cloudReady || authLoading}>
                  {authLoading ? 'Procesando...' : authMode === 'signup' ? 'Crear cuenta' : 'Entrar'}
                </button>
              </>
            )}

            {authMessage && <p className="form-message cloud-auth-message">{authMessage}</p>}
            {showAdvancedAccess && (
              <>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={onTestSupabaseSession}
                  disabled={!cloudReady || authLoading}
                >
                  Probar sesion Supabase
                </button>
                <SupabaseAuthDiagnostic
                  cloudReady={cloudReady}
                  authSession={authSession}
                  cloudProfile={cloudProfile}
                  diagnostic={authDiagnostic}
                  currentMode={authSession ? 'nube' : currentMode}
                />
                <p className="helper-text">
                  En desarrollo puedes probar modo local, diagnostico de sesion y configuracion de nube.
                </p>
              </>
            )}
          </form>
        </div>
      </section>
    </main>
  );
}

function SupabaseAuthDiagnostic({ cloudReady, authSession, cloudProfile, diagnostic, currentMode }) {
  const email = diagnostic?.email || authSession?.user?.email || '';
  const authUserId = diagnostic?.authUserId || authSession?.user?.id || '';
  const profile = diagnostic?.profile || cloudProfile;
  const messages = diagnostic?.messages || [
    cloudReady ? 'Conexion configurada, pendiente de prueba.' : 'Faltan variables Supabase.',
    authSession ? 'Usuario autenticado' : 'No hay sesion activa',
    profile ? 'Perfil encontrado' : 'Perfil no verificado',
  ];

  return (
    <section className="auth-diagnostic-panel">
      <div className="section-title-row compact-title-row">
        <div>
          <p className="eyebrow">Diagnostico Supabase</p>
          <h2>Sesion y perfil</h2>
        </div>
        <span className={diagnostic?.ok === false ? 'status-pill warning' : 'status-pill success'}>
          {cloudReady ? 'Conectado' : 'Sin configurar'}
        </span>
      </div>
      <div className="diagnostic-grid">
        <span>Conexion</span>
        <strong>{cloudReady ? 'Conexión correcta' : 'Sin variables .env'}</strong>
        <span>Sesion activa</span>
        <strong>{authSession || diagnostic?.hasSession ? 'Si' : 'No'}</strong>
        <span>Email</span>
        <strong>{email || '-'}</strong>
        <span>auth_user_id</span>
        <strong>{authUserId || '-'}</strong>
        <span>Perfil en profiles</span>
        <strong>{profile || diagnostic?.hasProfile ? 'Si' : 'No'}</strong>
        <span>display_name</span>
        <strong>{profile?.display_name || '-'}</strong>
        <span>Modo actual</span>
        <strong>{currentMode === 'nube' ? 'nube' : 'local'}</strong>
      </div>
      <div className="diagnostic-message-list">
        {messages.map((message) => (
          <span key={message}>{message}</span>
        ))}
      </div>
    </section>
  );
}

function AppHeader({
  activeUser,
  sessionMode,
  cloudProfile,
  view,
  onBack,
  onDashboard,
  onStats,
  onLogout,
  onCloudSignOut,
  soundEnabled,
  onToggleSound,
}) {
  const showAdvancedHeader =
    import.meta.env.DEV ||
    new URLSearchParams(window.location.search).get('local') === 'true';

  return (
    <header className="app-header">
      <button className="brand-button" type="button" onClick={onDashboard}>
        <span>DIAN</span>
        <strong>Academia Jurídica</strong>
      </button>
      <nav className="top-nav" aria-label="Navegación principal">
        <button className="nav-button" onClick={onBack}>
          Regresar
        </button>
        <button className={view === 'stats' ? 'nav-button active' : 'nav-button'} onClick={onStats}>
          Mi progreso
        </button>
      </nav>
      <div className="user-chip">
        <span>{activeUser.slice(0, 1).toUpperCase()}</span>
        <strong>{activeUser}</strong>
        {showAdvancedHeader && <em>{sessionMode === 'cloud' ? 'Nube' : 'Local'}</em>}
        <button type="button" onClick={onToggleSound}>
          Sonido {soundEnabled ? 'on' : 'off'}
        </button>
        {showAdvancedHeader && <button type="button" onClick={onLogout}>Cambiar</button>}
        {sessionMode === 'cloud' && (
          <button type="button" onClick={onCloudSignOut}>
            Salir
          </button>
        )}
      </div>
      {showAdvancedHeader && sessionMode === 'cloud' && cloudProfile && (
        <div className="cloud-profile-note">
          Supabase: {cloudProfile.display_name} - {cloudProfile.role}
        </div>
      )}
    </header>
  );
}

function DashboardView({
  activeUser,
  courses,
  allCourseMetrics,
  generalProgress,
  history,
  onSelectCourse,
  onStats,
  onDesigner,
  onSimulation,
}) {
  const completedEvaluations = history.length;

  return (
    <section className="view-stack">
      <div className="dashboard-hero">
        <div>
          <p className="eyebrow">Panel principal</p>
          <h1>Hola, {activeUser}. Continúa tu entrenamiento.</h1>
          <p>
            Elige un curso, avanza por niveles y usa los jefes de nivel para detectar qué artículos
            necesitan más repaso.
          </p>
        </div>
        <ProgressBar value={generalProgress} label="Progreso general" />
      </div>

      <div className="stats-grid">
        <StatCard label="Cursos disponibles" value={courses.length} detail="Biblioteca inicial" />
        <StatCard label="Evaluaciones" value={completedEvaluations} detail="Intentos guardados" />
        <StatCard label="Progreso general" value={`${generalProgress}%`} detail="Promedio de cursos" />
      </div>

      <section className="panel-section">
        <div className="section-title-row">
          <div>
            <p className="eyebrow">Cursos disponibles</p>
            <h2>Ruta de estudio</h2>
          </div>
          <button className="secondary-button" type="button" onClick={onStats}>
            Ver mi progreso
          </button>
          <button className="secondary-button" type="button" onClick={onSimulation}>
            Simulacro
          </button>
          <button className="designer-button" type="button" onClick={onDesigner}>
            Modo Diseñador
          </button>
        </div>

        <div className="course-grid">
          {allCourseMetrics.map(({ course, metrics }) => (
            <article className="learning-card course-card" key={course.id}>
              <div className="card-topline">
                <span className="badge">{metrics.percent ? 'En progreso' : 'Nuevo'}</span>
                <span>{metrics.sections} niveles</span>
              </div>
              <h3>{course.title}</h3>
              <p>{course.description}</p>
              <ProgressBar value={metrics.percent} label="Avance del curso" />
              <button className="primary-button" type="button" onClick={() => onSelectCourse(course.id)}>
                Entrar al curso
              </button>
            </article>
          ))}
        </div>
      </section>
    </section>
  );
}

function CourseView({ course, metrics, courseProgress, onSelectSection, onOpenMaterials, onSimulation }) {
  return (
    <section className="view-stack">
      <div className="content-hero">
        <div>
          <p className="eyebrow">Curso</p>
          <h1>{course.title}</h1>
          <p>{course.description}</p>
        </div>
        <div className="hero-actions">
          <ProgressBar value={metrics.percent} label="Progreso del curso" />
          {hasMaterials(course) && (
            <button className="secondary-button" type="button" onClick={onOpenMaterials}>
              Materiales del curso
            </button>
          )}
        </div>
      </div>

      <div className="stats-grid">
        <StatCard label="Niveles" value={metrics.sections} detail="Bloques de estudio" />
        <StatCard label="Retos" value={metrics.modules} detail="Unidades entrenables" />
        <StatCard label="Completados" value={metrics.completedModules} detail="Quizzes de reto con intento" />
      </div>

      <section className="study-callout">
        <div>
          <p className="eyebrow">Simulacro</p>
          <h2>Simulacro serio del curso</h2>
          <p>
            Estructura preparada para una futura prueba de 20 preguntas con niveles seleccionables,
            dificultad 3 a 5, tiempo opcional y diagnostico final.
          </p>
        </div>
        <button className="primary-button" type="button" onClick={onSimulation}>
          Iniciar simulacro
        </button>
      </section>

      <section className="panel-section">
        <p className="eyebrow">Niveles</p>
        <h2>Elige tu siguiente bloque</h2>
        <div className="section-grid">
          {course.sections.map((section) => {
            const sectionMetrics = getSectionMetrics(section, courseProgress);

            return (
              <article className="learning-card" key={section.id}>
                <div className="card-topline">
                  <span className="badge">{sectionMetrics.percent}%</span>
                  <span>{section.modules.length} retos</span>
                </div>
                <h3>{section.title}</h3>
                <p>{section.description}</p>
                <ProgressBar value={sectionMetrics.percent} label="Avance de nivel" />
                <button className="primary-button" type="button" onClick={() => onSelectSection(section.id)}>
                  Abrir nivel
                </button>
              </article>
            );
          })}
        </div>
      </section>
    </section>
  );
}

function SimulationSetupView({ courses, selectedCourseId, activityWarning, onStart, onBack }) {
  const initialCourse = courses.find((course) => course.id === selectedCourseId) || courses[0];
  const [courseId, setCourseId] = useState(initialCourse?.id || '');
  const selectedCourse = courses.find((course) => course.id === courseId) || courses[0];
  const [levelIds, setLevelIds] = useState(() => selectedCourse?.sections.map((section) => section.id) || []);
  const [totalQuestions, setTotalQuestions] = useState(DEFAULT_SIMULATION_SIZE);
  const [minSublevel, setMinSublevel] = useState(3);
  const [maxSublevel, setMaxSublevel] = useState(5);
  const [includeFailed, setIncludeFailed] = useState(true);
  const [includeNeverAnswered, setIncludeNeverAnswered] = useState(true);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState('');

  function changeCourse(nextCourseId) {
    const course = courses.find((item) => item.id === nextCourseId);
    setCourseId(nextCourseId);
    setLevelIds(course?.sections.map((section) => section.id) || []);
  }

  function toggleLevel(levelId) {
    setLevelIds((current) =>
      current.includes(levelId) ? current.filter((item) => item !== levelId) : [...current, levelId]
    );
  }

  function submit(event) {
    event.preventDefault();

    onStart({
      courseId,
      levelIds,
      totalQuestions: Number(totalQuestions),
      minSublevel: Number(minSublevel),
      maxSublevel: Number(maxSublevel),
      includeFailed,
      includeNeverAnswered,
      timeLimitMinutes: timeLimitMinutes ? Number(timeLimitMinutes) : 0,
    });
  }

  return (
    <section className="view-stack">
      <div className="content-hero simulation-hero">
        <div>
          <p className="eyebrow">Simulacro</p>
          <h1>Modo examen de concurso</h1>
          <p>Sin retroalimentacion inmediata. Responde, revisa, cambia respuestas y recibe diagnostico al final.</p>
        </div>
        <button className="secondary-button" type="button" onClick={onBack}>
          Volver
        </button>
      </div>

      {activityWarning && <div className="distribution-warning">{activityWarning}</div>}

      <form className="panel-section simulation-setup" onSubmit={submit}>
        <div className="simulation-config-grid">
          <label>
            Curso
            <select value={courseId} onChange={(event) => changeCourse(event.target.value)}>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>{course.title}</option>
              ))}
            </select>
          </label>
          <label>
            Numero de preguntas
            <input type="number" min="5" max="100" value={totalQuestions} onChange={(event) => setTotalQuestions(event.target.value)} />
          </label>
          <label>
            Dificultad minima
            <select value={minSublevel} onChange={(event) => setMinSublevel(event.target.value)}>
              {[1, 2, 3, 4, 5].map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label>
            Dificultad maxima
            <select value={maxSublevel} onChange={(event) => setMaxSublevel(event.target.value)}>
              {[1, 2, 3, 4, 5].map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label>
            Tiempo limite opcional (min)
            <input type="number" min="0" value={timeLimitMinutes} onChange={(event) => setTimeLimitMinutes(event.target.value)} placeholder="Sin limite" />
          </label>
        </div>

        <div className="level-checkbox-grid">
          {(selectedCourse?.sections || []).map((section) => (
            <label className="level-checkbox" key={section.id}>
              <input
                type="checkbox"
                checked={levelIds.includes(section.id)}
                onChange={() => toggleLevel(section.id)}
              />
              <span>{section.title}</span>
            </label>
          ))}
        </div>

        <div className="simulation-toggles">
          <label><input type="checkbox" checked={includeFailed} onChange={(event) => setIncludeFailed(event.target.checked)} /> Incluir preguntas falladas anteriormente</label>
          <label><input type="checkbox" checked={includeNeverAnswered} onChange={(event) => setIncludeNeverAnswered(event.target.checked)} /> Incluir preguntas nunca respondidas</label>
        </div>

        <div className="module-actions">
          <button className="primary-button" type="submit" disabled={!levelIds.length}>
            Iniciar simulacro
          </button>
          <span className="badge">Distribucion sugerida: Subnivel 3, 4 y 5</span>
        </div>
      </form>
    </section>
  );
}

function SimulationActivityView({ session, activityWarning, onAnswer, onNavigate, onFinish, onClose }) {
  const activeQuestion = session.questions[session.currentIndex];
  const answeredCount = Object.keys(session.answersByQuestionId).length;
  const pendingCount = session.questions.length - answeredCount;
  const selectedAnswer = session.answersByQuestionId[activeQuestion?.id];

  if (session.isFinished && session.result) {
    return (
      <SimulationResultPanel result={session.result} onClose={onClose} />
    );
  }

  return (
    <section className="activity-shell simulation-shell">
      <div className="quiz-heading">
        <div>
          <p className="eyebrow">Simulacro</p>
          <h1>{session.course.title}</h1>
          <p className="question-meta">
            Pregunta {session.currentIndex + 1} de {session.questions.length} · Respondidas {answeredCount} · Pendientes {pendingCount}
          </p>
        </div>
        <button className="secondary-button" type="button" onClick={onClose}>
          Salir
        </button>
      </div>

      {activityWarning && <div className="distribution-warning">{activityWarning}</div>}

      <div className="simulation-exam-layout">
        <aside className="simulation-question-nav">
          {session.questions.map((question, index) => (
            <button
              className={[
                'simulation-nav-dot',
                index === session.currentIndex ? 'active' : '',
                session.answersByQuestionId[question.id] ? 'answered' : '',
              ].filter(Boolean).join(' ')}
              type="button"
              key={question.id}
              onClick={() => onNavigate(index)}
            >
              {index + 1}
            </button>
          ))}
        </aside>

        <div className="question-card simulation-question-card">
          <div className="question-meta">
            {activeQuestion.Norma} · {activeQuestion.Articulo} · Subnivel {activeQuestion.Subnivel}
          </div>
          <h2 className="question-text">{activeQuestion.Pregunta}</h2>

          <div className="answer-grid">
            {OPTIONS.map((option) => (
              <button
                className={selectedAnswer === option ? 'answer-button selected' : 'answer-button'}
                key={option}
                type="button"
                onClick={() => onAnswer(activeQuestion.id, option)}
              >
                <strong>Opcion {option}</strong>
                <span className="answer-text">{activeQuestion[`Opcion${option}`]}</span>
              </button>
            ))}
          </div>

          <div className="module-actions">
            <button className="secondary-button" type="button" disabled={session.currentIndex === 0} onClick={() => onNavigate(session.currentIndex - 1)}>
              Anterior
            </button>
            <button className="secondary-button" type="button" disabled={session.currentIndex + 1 >= session.questions.length} onClick={() => onNavigate(session.currentIndex + 1)}>
              Siguiente
            </button>
            <button className="primary-button" type="button" onClick={onFinish}>
              Finalizar simulacro
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function SimulationResultPanel({ result, onClose }) {
  return (
    <section className="result-panel result-enter">
      <div className="section-title-row">
        <div>
          <p className="eyebrow">Resultado de simulacro</p>
          <h2>Diagnostico final</h2>
        </div>
        <button className="secondary-button" type="button" onClick={onClose}>
          Cerrar
        </button>
      </div>

      <div className="result-grid">
        <StatCard label="Porcentaje" value={`${result.percentage}%`} />
        <StatCard label="Aciertos" value={result.correct} />
        <StatCard label="Errores" value={result.errors} />
        <StatCard label="Sin responder" value={result.unanswered} />
        <StatCard label="Tiempo usado" value={`${Math.floor(result.timeUsedSeconds / 60)}m ${result.timeUsedSeconds % 60}s`} />
      </div>

      <DifficultyDistributionPanel distribution={result.difficultyDistribution} warnings={result.distributionWarnings || []} />

      <section className="panel-section">
        <p className="eyebrow">Resultado por nivel</p>
        <div className="progress-list">
          {result.levelResults.map((level) => (
            <article className="progress-row" key={level.id}>
              <div>
                <strong>{level.title}</strong>
                <span>{level.correct} aciertos · {level.errors} errores</span>
              </div>
              <ProgressBar value={level.percentage} label="Resultado" />
            </article>
          ))}
        </div>
      </section>

      <section className="panel-section">
        <p className="eyebrow">Diagnostico</p>
        <h2>Siguiente accion recomendada</h2>
        <div className="recommendation-box">{result.diagnostic.recommendation}</div>
        <div className="stats-grid">
          <StatCard label="Fortalezas" value={result.diagnostic.strengths.length} detail={result.diagnostic.strengths.join(', ') || 'Sin datos'} />
          <StatCard label="Niveles debiles" value={result.diagnostic.weakLevels.length} detail={result.diagnostic.weakLevels.join(', ') || 'Sin datos'} />
          <StatCard label="Articulos criticos" value={result.diagnostic.criticalArticles.length} detail="Prioridad de repaso" />
        </div>
      </section>

      <section className="panel-section">
        <p className="eyebrow">Articulos fallados</p>
        {result.failedQuestions.length === 0 ? (
          <p className="empty-state">No hubo preguntas falladas.</p>
        ) : (
          <div className="failed-list">
            {result.failedQuestions.map((question) => (
              <article className="failed-item" key={`${question.id}-${question.Pregunta}`}>
                <h4>{question.Articulo} · {question.Norma}</h4>
                <p>{question.Pregunta}</p>
                <p>Respuesta elegida: {question.RespuestaUsuario}. Respuesta correcta: {question.RespuestaCorrecta}.</p>
                <p><strong>Justificacion:</strong> {question.Justificacion}</p>
                <p><strong>Transcripcion literal:</strong> {question['Transcripcion literal']}</p>
              </article>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}

function LevelView({
  courseId,
  section,
  metrics,
  courseProgress,
  questionBank,
  onStartEvaluation,
  onOpenMaterials,
  onStudyBeforeEvaluation,
  onStartModuleQuiz,
  onOpenModuleMaterials,
}) {
  const hasEvaluationQuestions = getLevelQuestionPool(courseId, section, questionBank).length >= EVALUATION_SIZE;
  const studyMaterials = getLevelStudyMaterials(section);

  return (
    <section className="view-stack">
      <div className="content-hero section-hero">
        <div>
          <p className="eyebrow">Nivel</p>
          <h1>{section.title}</h1>
          <p>{section.description}</p>
        </div>
        <div className="hero-actions">
          <ProgressBar value={metrics.percent} label="Progreso de nivel" />
          {studyMaterials.length > 0 && (
            <button className="secondary-button" type="button" onClick={onOpenMaterials}>
              Materiales del nivel
            </button>
          )}
          <button
            className="primary-button"
            type="button"
            disabled={!hasEvaluationQuestions}
            onClick={onStartEvaluation}
          >
            Iniciar evaluación de Jefe de nivel
          </button>
        </div>
      </div>

      <div className="stats-grid">
        <StatCard label="Retos completados" value={`${metrics.completedModules}/${section.modules.length}`} />
        <StatCard label="Evaluaciones" value={metrics.evaluationAttempts} detail="Intentos guardados" />
        <StatCard label="Preguntas simulacro" value={EVALUATION_SIZE} detail="Dificultad 3 a 5" />
      </div>

      {studyMaterials.length > 0 && (
        <section className="study-callout">
          <div>
            <p className="eyebrow">Preparacion recomendada</p>
            <h2>Antes de iniciar la evaluacion, puedes revisar el material de estudio.</h2>
            <p>
              Incluye materiales del nivel y documentos de los retos que entran en esta evaluacion de Jefe de nivel.
            </p>
          </div>
          <div className="study-callout-actions">
            <button className="secondary-button" type="button" onClick={onStudyBeforeEvaluation}>
              Ver material
            </button>
            <button
              className="primary-button"
              type="button"
              disabled={!hasEvaluationQuestions}
              onClick={onStartEvaluation}
            >
              Iniciar evaluacion de todos modos
            </button>
          </div>
        </section>
      )}

      <section className="panel-section">
        <p className="eyebrow">Retos</p>
        <h2>Entrenamiento del nivel</h2>
        <div className="module-grid">
          {section.modules.map((module) => {
            const moduleMetrics = getModuleMetrics(module, courseProgress, section.id);
            const hasModuleQuestions =
              getChallengeQuestions(courseId, section.id, module.id, questionBank).questions.length >= QUIZ_SIZE;

            return (
              <article className="learning-card module-card" key={module.id}>
                <div className="card-topline">
                  <span className="badge">{moduleMetrics.status}</span>
                  <span>{module.duration}</span>
                </div>
                <h3>{module.title}</h3>
                <p>{module.summary}</p>
                <ProgressBar value={moduleMetrics.percent} label="Último resultado" />
                <div className="module-actions">
                  {hasMaterials(module) && (
                    <button className="secondary-button" type="button" onClick={() => onOpenModuleMaterials(module)}>
                      Material
                    </button>
                  )}
                  <button
                    className="primary-button"
                    type="button"
                    disabled={!hasModuleQuestions}
                    onClick={() => onStartModuleQuiz(module)}
                  >
                    {moduleMetrics.attempts ? 'Reintentar quiz' : 'Tomar quiz'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </section>
  );
}

function ChallengeView({
  courseId,
  levelId,
  module,
  metrics,
  articles,
  showMaterial,
  setShowMaterial,
  onStartQuiz,
  onOpenMaterials,
  onStudyBeforeQuiz,
  onResetModuleProgress,
  onDeleteModuleHistory,
  questionBank,
}) {
  const hasQuestions =
    getChallengeQuestions(courseId, levelId, module.id, questionBank).questions.length >= QUIZ_SIZE;
  const hasStudyMaterials = hasMaterials(module);

  return (
    <section className="view-stack">
      <div className="content-hero module-hero">
        <div>
          <p className="eyebrow">Reto</p>
          <h1>{module.title}</h1>
          <p>{module.summary}</p>
        </div>
        <ProgressBar value={metrics.percent} label="Progreso del reto" />
      </div>

      <div className="module-actions">
        {hasStudyMaterials && (
          <button className="secondary-button" type="button" onClick={onOpenMaterials}>
            Ver material
          </button>
        )}
        <button className="primary-button" type="button" disabled={!hasQuestions} onClick={onStartQuiz}>
          {metrics.attempts ? 'Reintentar quiz de reto' : 'Iniciar quiz de reto'}
        </button>
      </div>

      {hasStudyMaterials && (
        <section className="study-callout">
          <div>
            <p className="eyebrow">Estudio recomendado</p>
            <h2>Antes de iniciar este reto, puedes revisar el material de estudio.</h2>
            <p>No es obligatorio: puedes estudiar primero o iniciar el quiz cuando quieras.</p>
            <div className="material-chip-list">
              {module.materiales.map((material) => (
                <span key={material.id}>
                  {getMaterialTypeLabel(material.tipo)} · {material.titulo}
                </span>
              ))}
            </div>
          </div>
          <div className="study-callout-actions">
            <button className="secondary-button" type="button" onClick={onStudyBeforeQuiz}>
              Estudiar antes del quiz
            </button>
            <button className="primary-button" type="button" disabled={!hasQuestions} onClick={onStartQuiz}>
              Iniciar quiz de todos modos
            </button>
          </div>
        </section>
      )}

      <section className="panel-section module-reset-panel">
        <div>
          <p className="eyebrow">Repetición prudente</p>
          <h2>Reiniciar o limpiar este reto</h2>
          <p>
            Puedes repetir el quiz de reto sin perder historial. Usa las opciones de borrado solo si
            quieres limpiar datos visibles o históricos de este reto.
          </p>
        </div>
        <div className="module-danger-actions">
          <button className="secondary-button" type="button" onClick={onResetModuleProgress}>
            Reiniciar progreso del reto
          </button>
          <button className="danger-link-button" type="button" onClick={onDeleteModuleHistory}>
            Borrar historial de este reto
          </button>
        </div>
      </section>

      <section className="panel-section">
        <div className="section-title-row">
          <div>
            <p className="eyebrow">Artículos incluidos</p>
            <h2>Base normativa del reto</h2>
          </div>
          <span className="badge">{metrics.attempts} intento{metrics.attempts === 1 ? '' : 's'}</span>
        </div>
        <div className="article-grid">
          {articles.map((item) => (
            <article className="article-card" key={item.article}>
              <span>{item.norma}</span>
              <strong>{item.article}</strong>
              {showMaterial && <p>{item.text}</p>}
            </article>
          ))}
        </div>
      </section>
    </section>
  );
}

function validateStableId(id) {
  if (!id.trim()) {
    return 'El id es obligatorio.';
  }

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id.trim())) {
    return 'Usa minusculas, numeros y guiones, sin espacios ni tildes.';
  }

  return '';
}

function slugifyId(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\.[a-z0-9]+$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function buildIdCatalog(courses) {
  return courses.flatMap((course) => [
    {
      type: 'curso',
      courseId: course.id,
      courseTitle: course.title,
      levelId: '',
      levelTitle: '',
      challengeId: '',
      challengeTitle: '',
      path: course.id,
    },
    ...course.sections.flatMap((level) => [
      {
        type: 'nivel',
        courseId: course.id,
        courseTitle: course.title,
        levelId: level.id,
        levelTitle: level.title,
        challengeId: '',
        challengeTitle: '',
        path: `${course.id} / ${level.id}`,
      },
      ...level.modules.map((challenge) => ({
        type: 'reto',
        courseId: course.id,
        courseTitle: course.title,
        levelId: level.id,
        levelTitle: level.title,
        challengeId: challenge.id,
        challengeTitle: challenge.title,
        path: `${course.id} / ${level.id} / ${challenge.id}`,
      })),
    ]),
  ]);
}

function createEmptyMaterial() {
  return {
    id: '',
    titulo: '',
    tipo: 'pdf',
    archivo: '/assets/docs/',
    url: '',
    descripcion: '',
  };
}

function validateMaterialForm(material, existingMaterials = []) {
  const errors = [];
  const idError = validateStableId(material.id);

  if (idError) {
    errors.push(`El id interno del material es invalido. ${idError} Ejemplo valido: mat-constitucion-arts-1-20.`);
  }

  if (existingMaterials.some((item) => item.id === material.id)) {
    errors.push('Ya existe un material con ese id en esta ubicacion.');
  }

  if (!material.titulo.trim()) {
    errors.push('El titulo es obligatorio.');
  }

  if (!['pdf', 'word', 'enlace'].includes(material.tipo)) {
    errors.push('El tipo debe ser pdf, word o enlace.');
  }

  if (material.tipo === 'enlace') {
    try {
      new URL(material.url);
    } catch {
      errors.push('El enlace debe ser una URL valida.');
    }
  } else if (!material.archivo.startsWith('/assets/docs/')) {
    errors.push('Para PDF o Word, la ruta debe empezar por /assets/docs/.');
  }

  return errors;
}

function DesignerView({
  courses,
  baseModeActive,
  unlocked,
  onUnlock,
  onSaveCourses,
  importedQuestions,
  baseQuestions,
  questionBank,
  activeQuestionBank,
  questionSourceLabel,
  pendingImport,
  importReport,
  importSummary,
  questionImportMode,
  questionImportScope,
  onSetQuestionImportMode,
  onSetQuestionImportScope,
  onExportQuestionBank,
  onDownloadTemplate,
  onValidateFile,
  onImportValidQuestions,
  onCancelImport,
  onUpdateQuestion,
  onDeleteQuestion,
  onDeleteQuestionsByScope,
  storageInfo,
  backupValidation,
  backupImportReport,
  cloudBackupValidation,
  cloudBackupReport,
  cloudConfig,
  cloudSyncReport,
  academicSyncReport,
  academicLocalSummary,
  academicCloudSummary,
  academicComparison,
  questionCloudSummary,
  questionSyncReport,
  questionComparison,
  localQuestionSummary,
  cloudQuestionPrimary,
  localProgressSummary,
  progressCloudSummary,
  progressSyncReport,
  progressComparison,
  cloudProgressPrimary,
  activeAccessMode,
  cloudAcademicPrimary,
  cloudProfile,
  activeUser,
  onExportBackup,
  onValidateBackupFile,
  onRestoreBackup,
  onExportCloudBackup,
  onValidateCloudBackupFile,
  onRestoreCloudBackup,
  onResetDataSlice,
  onDeactivateCloudUser,
  onTestCloudConnection,
  onUploadLocalDataToCloud,
  onDownloadCloudData,
  onRefreshAcademicCloudSummary,
  onUploadAcademicStructure,
  onDownloadAcademicStructure,
  onCompareAcademicStructure,
  onUseCloudAcademicSource,
  onRefreshCloudQuestionSummary,
  onUploadQuestionsToCloud,
  onDownloadQuestionsFromCloud,
  onCompareCloudQuestions,
  onUseCloudQuestionSource,
  onReplaceCloudQuestionBank,
  onRefreshCloudProgressSummary,
  onUploadProgressToCloud,
  onDownloadProgressFromCloud,
  onCompareCloudProgress,
  onUseCloudProgressSource,
  onBackDashboard,
}) {
  const [accessKey, setAccessKey] = useState('');
  const [activeTab, setActiveTab] = useState('courses');
  const [selectedCourseId, setSelectedCourseId] = useState(courses[0]?.id || '');
  const selectedCourse = courses.find((course) => course.id === selectedCourseId) || courses[0];
  const [selectedLevelId, setSelectedLevelId] = useState(selectedCourse?.sections?.[0]?.id || '');
  const selectedLevel =
    selectedCourse?.sections.find((level) => level.id === selectedLevelId) || selectedCourse?.sections?.[0];
  const [selectedChallengeId, setSelectedChallengeId] = useState(selectedLevel?.modules?.[0]?.id || '');
  const selectedChallenge =
    selectedLevel?.modules.find((challenge) => challenge.id === selectedChallengeId) || selectedLevel?.modules?.[0];
  const [courseForm, setCourseForm] = useState({ id: '', nombre: '', descripcion: '' });
  const [levelForm, setLevelForm] = useState({ id: '', nombre: '', descripcion: '', orden: 1 });
  const [challengeForm, setChallengeForm] = useState({
    id: '',
    nombre: '',
    descripcion: '',
    articulos: '',
    orden: 1,
  });
  const [materialScope, setMaterialScope] = useState('course');
  const [materialForm, setMaterialForm] = useState(createEmptyMaterial);
  const [message, setMessage] = useState('');

  function updateCourses(mutator) {
    const nextCourses = JSON.parse(JSON.stringify(courses));
    mutator(nextCourses);
    onSaveCourses(nextCourses);
  }

  function handleUnlock(event) {
    event.preventDefault();

    if (accessKey === 'admin123') {
      onUnlock();
      setMessage('');
      return;
    }

    setMessage('Clave incorrecta.');
  }

  function handleSelectCourse(courseId) {
    const course = courses.find((item) => item.id === courseId) || courses[0];
    setSelectedCourseId(course.id);
    setSelectedLevelId(course.sections[0]?.id || '');
    setSelectedChallengeId(course.sections[0]?.modules[0]?.id || '');
  }

  function handleSelectLevel(levelId) {
    const level = selectedCourse?.sections.find((item) => item.id === levelId);
    setSelectedLevelId(levelId);
    setSelectedChallengeId(level?.modules[0]?.id || '');
  }

  function createCourse(event) {
    event.preventDefault();
    const id = courseForm.id.trim();
    const idError = validateStableId(id);

    if (idError || !courseForm.nombre.trim()) {
      setMessage(idError || 'El nombre del curso es obligatorio.');
      return;
    }

    if (courses.some((course) => course.id === id)) {
      setMessage('Ya existe un curso con ese id.');
      return;
    }

    updateCourses((draft) => {
      draft.push({
        id,
        nombre: courseForm.nombre.trim(),
        title: courseForm.nombre.trim(),
        descripcion: courseForm.descripcion.trim(),
        description: courseForm.descripcion.trim(),
        materiales: [],
        levels: [],
        sections: [],
      });
    });
    setCourseForm({ id: '', nombre: '', descripcion: '' });
    setSelectedCourseId(id);
    setMessage('Curso creado.');
  }

  function updateCourse(courseId, fields) {
    updateCourses((draft) => {
      const course = draft.find((item) => item.id === courseId);

      if (!course) {
        return;
      }

      course.nombre = fields.nombre;
      course.title = fields.nombre;
      course.descripcion = fields.descripcion;
      course.description = fields.descripcion;
    });
    setMessage('Curso actualizado sin cambiar su id interno.');
  }

  function deleteCourse(courseId) {
    const course = courses.find((item) => item.id === courseId);

    if (!course) {
      return;
    }

    if (courses.length <= 1) {
      setMessage('Debe existir al menos un curso en la estructura.');
      return;
    }

    const firstConfirm = window.confirm(
      `Vas a quitar el curso "${course.title}" del catalogo visible. No se borraran automaticamente preguntas importadas, progreso ni historial asociados. Exporta un respaldo completo antes de continuar.`
    );

    if (!firstConfirm) {
      return;
    }

    const secondConfirm = window.confirm(
      `Confirmacion final: quitar curso ${course.id}. Las preguntas que apunten a este curso quedaran fuera de uso hasta que restaures o recrees esa ruta.`
    );

    if (!secondConfirm) {
      return;
    }

    const remainingCourses = courses.filter((item) => item.id !== courseId);
    const fallbackCourse = remainingCourses[0];

    updateCourses((draft) => {
      const index = draft.findIndex((item) => item.id === courseId);

      if (index >= 0) {
        draft.splice(index, 1);
      }
    });
    setSelectedCourseId(fallbackCourse?.id || '');
    setSelectedLevelId(fallbackCourse?.sections?.[0]?.id || '');
    setSelectedChallengeId(fallbackCourse?.sections?.[0]?.modules?.[0]?.id || '');
    setMessage('Curso quitado de la estructura personalizada. El historial y las preguntas no fueron borrados.');
  }

  function createLevel(event) {
    event.preventDefault();

    if (!selectedCourse) {
      setMessage('Selecciona un curso.');
      return;
    }

    const id = levelForm.id.trim();
    const idError = validateStableId(id);

    if (idError || !levelForm.nombre.trim()) {
      setMessage(idError || 'El nombre del nivel es obligatorio.');
      return;
    }

    if (selectedCourse.sections.some((level) => level.id === id)) {
      setMessage('Ya existe un nivel con ese id dentro del curso seleccionado.');
      return;
    }

    updateCourses((draft) => {
      const course = draft.find((item) => item.id === selectedCourse.id);
      course.levels.push({
        id,
        nombre: levelForm.nombre.trim(),
        title: levelForm.nombre.trim(),
        descripcion: levelForm.descripcion.trim(),
        description: levelForm.descripcion.trim(),
        orden: Number(levelForm.orden || 0),
        materiales: [],
        challenges: [],
        modules: [],
      });
    });
    setLevelForm({ id: '', nombre: '', descripcion: '', orden: 1 });
    setSelectedLevelId(id);
    setMessage('Nivel creado.');
  }

  function updateLevel(levelId, fields) {
    updateCourses((draft) => {
      const course = draft.find((item) => item.id === selectedCourse.id);
      const level = course?.levels.find((item) => item.id === levelId);

      if (!level) {
        return;
      }

      level.nombre = fields.nombre;
      level.title = fields.nombre;
      level.descripcion = fields.descripcion;
      level.description = fields.descripcion;
      level.orden = Number(fields.orden || 0);
    });
    setMessage('Nivel actualizado sin cambiar su id interno.');
  }

  function deleteLevel(levelId) {
    if (!selectedCourse) {
      return;
    }

    const level = selectedCourse.sections.find((item) => item.id === levelId);

    if (!level) {
      return;
    }

    const firstConfirm = window.confirm(
      `Vas a quitar el nivel "${level.title}" del curso "${selectedCourse.title}". No se borraran preguntas, progreso ni historial asociados.`
    );

    if (!firstConfirm) {
      return;
    }

    const secondConfirm = window.confirm(
      `Confirmacion final: quitar nivel ${selectedCourse.id} / ${level.id}. Los retos y materiales de este nivel saldran del catalogo visible.`
    );

    if (!secondConfirm) {
      return;
    }

    const remainingLevels = selectedCourse.sections.filter((item) => item.id !== levelId);
    const fallbackLevel = remainingLevels[0];

    updateCourses((draft) => {
      const course = draft.find((item) => item.id === selectedCourse.id);

      if (!course) {
        return;
      }

      course.levels = (course.levels || []).filter((item) => item.id !== levelId);
      course.sections = (course.sections || []).filter((item) => item.id !== levelId);
    });
    setSelectedLevelId(fallbackLevel?.id || '');
    setSelectedChallengeId(fallbackLevel?.modules?.[0]?.id || '');
    setMessage('Nivel quitado de la estructura personalizada. El historial y las preguntas no fueron borrados.');
  }

  function createChallenge(event) {
    event.preventDefault();

    if (!selectedCourse || !selectedLevel) {
      setMessage('Selecciona curso y nivel.');
      return;
    }

    const id = challengeForm.id.trim();
    const idError = validateStableId(id);

    if (idError || !challengeForm.nombre.trim()) {
      setMessage(idError || 'El nombre del reto es obligatorio.');
      return;
    }

    if (selectedLevel.modules.some((challenge) => challenge.id === id)) {
      setMessage('Ya existe un reto con ese id dentro del nivel seleccionado.');
      return;
    }

    const articles = challengeForm.articulos
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    updateCourses((draft) => {
      const course = draft.find((item) => item.id === selectedCourse.id);
      const level = course?.levels.find((item) => item.id === selectedLevel.id);
      level.challenges.push({
        id,
        nombre: challengeForm.nombre.trim(),
        title: challengeForm.nombre.trim(),
        descripcion: challengeForm.descripcion.trim(),
        summary: challengeForm.descripcion.trim(),
        duration: '15 min',
        articulos: articles,
        articles,
        orden: Number(challengeForm.orden || 0),
        materiales: [],
      });
    });
    setChallengeForm({ id: '', nombre: '', descripcion: '', articulos: '', orden: 1 });
    setSelectedChallengeId(id);
    setMessage('Reto creado.');
  }

  function updateChallenge(challengeId, fields) {
    const articles = fields.articulos
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    updateCourses((draft) => {
      const course = draft.find((item) => item.id === selectedCourse.id);
      const level = course?.levels.find((item) => item.id === selectedLevel.id);
      const challenge = level?.challenges.find((item) => item.id === challengeId);

      if (!challenge) {
        return;
      }

      challenge.nombre = fields.nombre;
      challenge.title = fields.nombre;
      challenge.descripcion = fields.descripcion;
      challenge.summary = fields.descripcion;
      challenge.orden = Number(fields.orden || 0);
      challenge.articulos = articles;
      challenge.articles = articles;
    });
    setMessage('Reto actualizado sin cambiar su id interno.');
  }

  function deleteChallenge(challengeId) {
    if (!selectedCourse || !selectedLevel) {
      return;
    }

    const challenge = selectedLevel.modules.find((item) => item.id === challengeId);

    if (!challenge) {
      return;
    }

    const firstConfirm = window.confirm(
      `Vas a quitar el reto "${challenge.title}" del nivel "${selectedLevel.title}". No se borraran preguntas, progreso ni historial asociados.`
    );

    if (!firstConfirm) {
      return;
    }

    const secondConfirm = window.confirm(
      `Confirmacion final: quitar reto ${selectedCourse.id} / ${selectedLevel.id} / ${challenge.id}.`
    );

    if (!secondConfirm) {
      return;
    }

    const remainingChallenges = selectedLevel.modules.filter((item) => item.id !== challengeId);

    updateCourses((draft) => {
      const course = draft.find((item) => item.id === selectedCourse.id);
      const level = course?.levels.find((item) => item.id === selectedLevel.id);

      if (!level) {
        return;
      }

      level.challenges = (level.challenges || []).filter((item) => item.id !== challengeId);
      level.modules = (level.modules || []).filter((item) => item.id !== challengeId);
    });
    setSelectedChallengeId(remainingChallenges[0]?.id || '');
    setMessage('Reto quitado de la estructura personalizada. El historial y las preguntas no fueron borrados.');
  }

  function getMaterialTarget() {
    if (materialScope === 'level') {
      return selectedLevel;
    }

    if (materialScope === 'challenge') {
      return selectedChallenge;
    }

    return selectedCourse;
  }

  function addMaterial(event) {
    event.preventDefault();
    const target = getMaterialTarget();
    const normalizedId = slugifyId(
      materialForm.id || materialForm.titulo || materialForm.archivo.split('/').at(-1) || materialForm.url
    );
    const material = {
      ...materialForm,
      id: normalizedId,
      titulo: materialForm.titulo.trim(),
      archivo: materialForm.archivo.trim(),
      url: materialForm.url.trim(),
      descripcion: materialForm.descripcion.trim(),
    };
    const errors = validateMaterialForm(material, target?.materiales || []);

    if (!target) {
      setMessage('Selecciona una ubicacion valida para el material.');
      return;
    }

    if (errors.length) {
      setMessage(errors.join(' '));
      return;
    }

    updateCourses((draft) => {
      const course = draft.find((item) => item.id === selectedCourse.id);
      let destination = course;

      if (materialScope === 'level') {
        destination = course.levels.find((item) => item.id === selectedLevel.id);
      }

      if (materialScope === 'challenge') {
        const level = course.levels.find((item) => item.id === selectedLevel.id);
        destination = level.challenges.find((item) => item.id === selectedChallenge.id);
      }

      destination.materiales = [...(destination.materiales || []), material];
    });
    setMaterialForm(createEmptyMaterial());
    setMessage('Material registrado.');
  }

  function removeMaterial(materialId) {
    updateCourses((draft) => {
      const course = draft.find((item) => item.id === selectedCourse.id);
      let destination = course;

      if (materialScope === 'level') {
        destination = course.levels.find((item) => item.id === selectedLevel.id);
      }

      if (materialScope === 'challenge') {
        const level = course.levels.find((item) => item.id === selectedLevel.id);
        destination = level.challenges.find((item) => item.id === selectedChallenge.id);
      }

      destination.materiales = (destination.materiales || []).filter((material) => material.id !== materialId);
    });
    setMessage('Material eliminado de esta estructura.');
  }

  const catalogRows = buildIdCatalog(courses);
  const targetMaterials = getMaterialTarget()?.materiales || [];

  if (!unlocked) {
    return (
      <section className="view-stack">
        <div className="content-hero designer-hero">
          <div>
            <p className="eyebrow">Modo Diseñador</p>
            <h1>Administrador de contenido</h1>
            <p>Este modo modifica la estructura del curso y puede afectar la importacion de preguntas.</p>
          </div>
        </div>
        <form className="panel-section designer-access" onSubmit={handleUnlock}>
          <label>
            Clave de acceso
            <input
              type="password"
              value={accessKey}
              onChange={(event) => setAccessKey(event.target.value)}
              placeholder="admin123"
            />
          </label>
          <button className="primary-button" type="submit">
            Entrar al modo diseñador
          </button>
          {message && <p className="form-message">{message}</p>}
        </form>
      </section>
    );
  }

  return (
    <section className="view-stack">
      <div className="content-hero designer-hero">
        <div>
          <p className="eyebrow">Modo Diseñador</p>
          <h1>Administrador de contenido</h1>
          <p>Este modo modifica cursos, niveles, retos y materiales. Los ids internos deben permanecer estables.</p>
        </div>
        <div className="hero-actions">
          <span className="badge">{baseModeActive ? 'Usando estructura base' : 'Estructura personalizada activa'}</span>
          <span className="badge">
            {activeAccessMode === 'cloud' && cloudAcademicPrimary
              ? 'Modo nube: Supabase'
              : 'Modo local: localStorage'}
          </span>
        </div>
      </div>

      <div className="designer-tabs">
        {[
          ['courses', 'Cursos'],
          ['levels', 'Niveles'],
          ['challenges', 'Retos'],
          ['materials', 'Materiales'],
          ['catalog', 'Catalogo de ids'],
          ['import', 'Banco de preguntas'],
          ['backup', 'Respaldo de datos'],
          ['cloud', 'Sincronizacion en la nube'],
        ].map(([id, label]) => (
          <button
            className={activeTab === id ? 'nav-button active' : 'nav-button'}
            type="button"
            key={id}
            onClick={() => setActiveTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {message && <div className="recommendation-box">{message}</div>}

      {activeTab === 'courses' && (
        <section className="designer-grid">
          <form className="panel-section designer-form" onSubmit={createCourse}>
            <p className="eyebrow">Nuevo curso</p>
            <label>
              id interno
              <input value={courseForm.id} onChange={(event) => setCourseForm({ ...courseForm, id: event.target.value })} placeholder="derecho-administrativo" />
            </label>
            <label>
              nombre visible
              <input value={courseForm.nombre} onChange={(event) => setCourseForm({ ...courseForm, nombre: event.target.value })} placeholder="Derecho Administrativo" />
            </label>
            <label>
              descripcion
              <textarea value={courseForm.descripcion} onChange={(event) => setCourseForm({ ...courseForm, descripcion: event.target.value })} />
            </label>
            <button className="primary-button" type="submit">Crear curso</button>
          </form>

          <div className="designer-list">
            {courses.map((course) => (
              <CourseEditor key={course.id} course={course} onUpdate={updateCourse} onDelete={deleteCourse} />
            ))}
          </div>
        </section>
      )}

      {activeTab === 'levels' && (
        <section className="designer-grid">
          <form className="panel-section designer-form" onSubmit={createLevel}>
            <p className="eyebrow">Nuevo nivel</p>
            <DesignerCourseSelect courses={courses} selectedCourseId={selectedCourseId} onSelect={handleSelectCourse} />
            <label>
              nivelId
              <input value={levelForm.id} onChange={(event) => setLevelForm({ ...levelForm, id: event.target.value })} placeholder="nivel-01" />
            </label>
            <label>
              nombre visible
              <input value={levelForm.nombre} onChange={(event) => setLevelForm({ ...levelForm, nombre: event.target.value })} />
            </label>
            <label>
              descripcion
              <textarea value={levelForm.descripcion} onChange={(event) => setLevelForm({ ...levelForm, descripcion: event.target.value })} />
            </label>
            <label>
              orden
              <input type="number" value={levelForm.orden} onChange={(event) => setLevelForm({ ...levelForm, orden: event.target.value })} />
            </label>
            <button className="primary-button" type="submit">Crear nivel</button>
          </form>

          <div className="designer-list">
            {(selectedCourse?.sections || []).map((level) => (
              <LevelEditor key={level.id} level={level} onUpdate={updateLevel} onDelete={deleteLevel} />
            ))}
          </div>
        </section>
      )}

      {activeTab === 'challenges' && (
        <section className="designer-grid">
          <form className="panel-section designer-form" onSubmit={createChallenge}>
            <p className="eyebrow">Nuevo reto</p>
            <DesignerCourseSelect courses={courses} selectedCourseId={selectedCourseId} onSelect={handleSelectCourse} />
            <DesignerLevelSelect levels={selectedCourse?.sections || []} selectedLevelId={selectedLevel?.id || ''} onSelect={handleSelectLevel} />
            <label>
              retoId
              <input value={challengeForm.id} onChange={(event) => setChallengeForm({ ...challengeForm, id: event.target.value })} placeholder="reto-01" />
            </label>
            <label>
              nombre visible
              <input value={challengeForm.nombre} onChange={(event) => setChallengeForm({ ...challengeForm, nombre: event.target.value })} />
            </label>
            <label>
              descripcion
              <textarea value={challengeForm.descripcion} onChange={(event) => setChallengeForm({ ...challengeForm, descripcion: event.target.value })} />
            </label>
            <label>
              articulos separados por coma
              <input value={challengeForm.articulos} onChange={(event) => setChallengeForm({ ...challengeForm, articulos: event.target.value })} placeholder="Articulo 101, Articulo 102" />
            </label>
            <label>
              orden
              <input type="number" value={challengeForm.orden} onChange={(event) => setChallengeForm({ ...challengeForm, orden: event.target.value })} />
            </label>
            <button className="primary-button" type="submit">Crear reto</button>
          </form>

          <div className="designer-list">
            {(selectedLevel?.modules || []).map((challenge) => (
              <ChallengeEditor key={challenge.id} challenge={challenge} onUpdate={updateChallenge} onDelete={deleteChallenge} />
            ))}
          </div>
        </section>
      )}

      {activeTab === 'materials' && (
        <section className="designer-grid">
          <form className="panel-section designer-form" onSubmit={addMaterial}>
            <p className="eyebrow">Nuevo material</p>
            <DesignerCourseSelect courses={courses} selectedCourseId={selectedCourseId} onSelect={handleSelectCourse} />
            <label>
              Ubicacion
              <select value={materialScope} onChange={(event) => setMaterialScope(event.target.value)}>
                <option value="course">Curso</option>
                <option value="level">Nivel</option>
                <option value="challenge">Reto</option>
              </select>
            </label>
            {materialScope !== 'course' && (
              <DesignerLevelSelect levels={selectedCourse?.sections || []} selectedLevelId={selectedLevel?.id || ''} onSelect={handleSelectLevel} />
            )}
            {materialScope === 'challenge' && (
              <label>
                Reto
                <select value={selectedChallenge?.id || ''} onChange={(event) => setSelectedChallengeId(event.target.value)}>
                  {(selectedLevel?.modules || []).map((challenge) => (
                    <option key={challenge.id} value={challenge.id}>{challenge.title}</option>
                  ))}
                </select>
              </label>
            )}
            <label>
              id interno del material
              <input value={materialForm.id} onChange={(event) => setMaterialForm({ ...materialForm, id: event.target.value })} placeholder="mat-art-101" />
            </label>
            <p className="helper-text">El id no es el nombre del archivo. Usa algo como mat-constitucion-arts-1-20.</p>
            <label>
              titulo
              <input value={materialForm.titulo} onChange={(event) => setMaterialForm({ ...materialForm, titulo: event.target.value })} />
            </label>
            <label>
              tipo
              <select value={materialForm.tipo} onChange={(event) => setMaterialForm({ ...materialForm, tipo: event.target.value })}>
                <option value="pdf">pdf</option>
                <option value="word">word</option>
                <option value="enlace">enlace</option>
              </select>
            </label>
            {materialForm.tipo === 'enlace' ? (
              <label>
                url
                <input value={materialForm.url} onChange={(event) => setMaterialForm({ ...materialForm, url: event.target.value })} placeholder="https://..." />
              </label>
            ) : (
              <label>
                archivo
                <input value={materialForm.archivo} onChange={(event) => setMaterialForm({ ...materialForm, archivo: event.target.value })} placeholder="/assets/docs/..." />
              </label>
            )}
            <label>
              descripcion
              <textarea value={materialForm.descripcion} onChange={(event) => setMaterialForm({ ...materialForm, descripcion: event.target.value })} />
            </label>
            <p className="helper-text">
              Los archivos locales deben ponerse manualmente en public/assets/docs/. Para tu archivo usa:
              /assets/docs/constitucion_Arts_1_al_20.docx
            </p>
            <button className="primary-button" type="submit">Agregar material</button>
          </form>

          <div className="designer-list">
            <section className="panel-section">
              <p className="eyebrow">Materiales registrados</p>
              <h2>{getMaterialTarget()?.title || 'Ubicacion seleccionada'}</h2>
              <div className="simple-list">
                {targetMaterials.length === 0 && <p>No hay materiales en esta ubicacion.</p>}
                {targetMaterials.map((material) => (
                  <p key={material.id}>
                    <strong>{material.titulo}</strong><br />
                    {material.id} · {material.tipo} · {material.archivo || material.url}
                    <br />
                    <button className="danger-link-button" type="button" onClick={() => removeMaterial(material.id)}>
                      Quitar
                    </button>
                  </p>
                ))}
              </div>
            </section>
          </div>
        </section>
      )}

      {activeTab === 'catalog' && (
        <section className="panel-section">
          <div className="section-title-row">
            <div>
              <p className="eyebrow">Catalogo de ids</p>
              <h2>Rutas para pegar en Excel</h2>
            </div>
            <button className="secondary-button" type="button" onClick={onDownloadTemplate}>
              Descargar plantilla actualizada
            </button>
          </div>
          <div className="catalog-table">
            {catalogRows.map((row) => (
              <article className="catalog-row" key={`${row.type}-${row.path}`}>
                <span>{row.type}</span>
                <strong>{row.path}</strong>
                <small>{row.courseTitle} {row.levelTitle && `/ ${row.levelTitle}`} {row.challengeTitle && `/ ${row.challengeTitle}`}</small>
                <button className="secondary-button" type="button" onClick={() => navigator.clipboard?.writeText(row.path)}>
                  Copiar ruta
                </button>
              </article>
            ))}
          </div>
        </section>
      )}

      {activeTab === 'import' && (
        <ImportQuestionsView
          importedQuestionsCount={importedQuestions.length}
          importedQuestions={importedQuestions}
          baseQuestions={baseQuestions}
          questionBank={questionBank}
          activeQuestionBank={activeQuestionBank}
          questionSourceLabel={activeAccessMode === 'cloud' && cloudQuestionPrimary ? 'Supabase' : 'Local'}
          activeAccessMode={activeAccessMode}
          cloudQuestionPrimary={cloudQuestionPrimary}
          cloudProfile={cloudProfile}
          courses={courses}
          pendingImport={pendingImport}
          importReport={importReport}
          importSummary={importSummary}
          questionImportMode={questionImportMode}
          questionImportScope={questionImportScope}
          onSetQuestionImportMode={onSetQuestionImportMode}
          onSetQuestionImportScope={onSetQuestionImportScope}
          onExportQuestionBank={onExportQuestionBank}
          onDownloadTemplate={onDownloadTemplate}
          onValidateFile={onValidateFile}
          onImportValidQuestions={onImportValidQuestions}
          onCancel={onCancelImport}
          onUpdateQuestion={onUpdateQuestion}
          onDeleteQuestion={onDeleteQuestion}
          onDeleteQuestionsByScope={onDeleteQuestionsByScope}
          onBackDashboard={onBackDashboard}
        />
      )}

      {activeTab === 'backup' && (
        <BackupManagerView
          courses={courses}
          users={getUsers()}
          activeUser={activeUser}
          storageInfo={storageInfo}
          backupValidation={backupValidation}
          backupImportReport={backupImportReport}
          cloudProfile={cloudProfile}
          activeAccessMode={activeAccessMode}
          cloudBackupValidation={cloudBackupValidation}
          cloudBackupReport={cloudBackupReport}
          onExportBackup={onExportBackup}
          onValidateBackupFile={onValidateBackupFile}
          onRestoreBackup={onRestoreBackup}
          onExportCloudBackup={onExportCloudBackup}
          onValidateCloudBackupFile={onValidateCloudBackupFile}
          onRestoreCloudBackup={onRestoreCloudBackup}
          onResetDataSlice={onResetDataSlice}
          onDeactivateCloudUser={onDeactivateCloudUser}
        />
      )}

      {activeTab === 'cloud' && (
        <CloudSyncView
          cloudConfig={cloudConfig}
          cloudSyncReport={cloudSyncReport}
          academicSyncReport={academicSyncReport}
          academicLocalSummary={academicLocalSummary}
          academicCloudSummary={academicCloudSummary}
          academicComparison={academicComparison}
          questionCloudSummary={questionCloudSummary}
          questionSyncReport={questionSyncReport}
          questionComparison={questionComparison}
          localQuestionSummary={localQuestionSummary}
          cloudQuestionPrimary={cloudQuestionPrimary}
          localProgressSummary={localProgressSummary}
          progressCloudSummary={progressCloudSummary}
          progressSyncReport={progressSyncReport}
          progressComparison={progressComparison}
          cloudProgressPrimary={cloudProgressPrimary}
          activeAccessMode={activeAccessMode}
          cloudAcademicPrimary={cloudAcademicPrimary}
          cloudProfile={cloudProfile}
          storageInfo={storageInfo}
          questionBankCount={questionBank.length}
          coursesCount={courses.length}
          onTestCloudConnection={onTestCloudConnection}
          onUploadLocalDataToCloud={onUploadLocalDataToCloud}
          onDownloadCloudData={onDownloadCloudData}
          onRefreshAcademicCloudSummary={onRefreshAcademicCloudSummary}
          onUploadAcademicStructure={onUploadAcademicStructure}
          onDownloadAcademicStructure={onDownloadAcademicStructure}
          onCompareAcademicStructure={onCompareAcademicStructure}
          onUseCloudAcademicSource={onUseCloudAcademicSource}
          onRefreshCloudQuestionSummary={onRefreshCloudQuestionSummary}
          onUploadQuestionsToCloud={onUploadQuestionsToCloud}
          onDownloadQuestionsFromCloud={onDownloadQuestionsFromCloud}
          onCompareCloudQuestions={onCompareCloudQuestions}
          onUseCloudQuestionSource={onUseCloudQuestionSource}
          onReplaceCloudQuestionBank={onReplaceCloudQuestionBank}
          onRefreshCloudProgressSummary={onRefreshCloudProgressSummary}
          onUploadProgressToCloud={onUploadProgressToCloud}
          onDownloadProgressFromCloud={onDownloadProgressFromCloud}
          onCompareCloudProgress={onCompareCloudProgress}
          onUseCloudProgressSource={onUseCloudProgressSource}
          onExportBackup={onExportBackup}
        />
      )}

      <div className="module-actions">
        <button className="secondary-button" type="button" onClick={onDownloadTemplate}>
          Descargar plantilla Excel actualizada
        </button>
        <button className="secondary-button" type="button" onClick={onBackDashboard}>
          Volver al dashboard
        </button>
        <span className="badge">{questionBank.length} preguntas activas</span>
      </div>
    </section>
  );
}

function BackupManagerView({
  courses,
  users,
  activeUser,
  activeAccessMode,
  cloudProfile,
  storageInfo,
  backupValidation,
  backupImportReport,
  cloudBackupValidation,
  cloudBackupReport,
  onExportBackup,
  onValidateBackupFile,
  onRestoreBackup,
  onExportCloudBackup,
  onValidateCloudBackupFile,
  onRestoreCloudBackup,
  onResetDataSlice,
  onDeactivateCloudUser,
}) {
  const [selectedUser, setSelectedUser] = useState(activeUser || users[0] || '');
  const [selectedCourseId, setSelectedCourseId] = useState(courses[0]?.id || '');
  const nonAdminUsers = users.filter((user) => String(user).toLowerCase() !== 'admin');
  const [selectedDeleteUser, setSelectedDeleteUser] = useState(nonAdminUsers[0] || '');
  const [restoreStrategy, setRestoreStrategy] = useState('merge-keep');
  const selectedCourse = courses.find((course) => course.id === selectedCourseId) || courses[0];
  const preview = backupValidation?.preview;
  const cloudPreview = cloudBackupValidation?.preview;
  const isCloudMode = activeAccessMode === 'cloud';
  const isAdmin = cloudProfile?.role === 'admin';

  return (
    <section className="backup-stack">
      <div className="content-hero backup-hero">
        <div>
          <p className="eyebrow">Respaldo de datos</p>
          <h1>Protege tu estructura, preguntas y progreso</h1>
          <p>
            Exporta un archivo JSON antes de cambios importantes. Separa respaldo local y respaldo nube para no
            mezclar usuarios ni fuentes de datos.
          </p>
        </div>
        <button className="primary-button" type="button" onClick={() => onExportBackup('complete')}>
          Exportar respaldo local completo
        </button>
      </div>

      {backupImportReport && (
        <div className={backupImportReport.status === 'error' ? 'import-report error' : 'import-report success'}>
          {backupImportReport.messages.map((message) => (
            <p key={message}>{message}</p>
          ))}
        </div>
      )}

      {cloudBackupReport && (
        <div className={cloudBackupReport.status === 'error' ? 'import-report error' : 'import-report success'}>
          {cloudBackupReport.messages.map((message) => (
            <p key={message}>{message}</p>
          ))}
        </div>
      )}

      <section className="stats-grid">
        <StatCard label="Cursos personalizados" value={storageInfo.customCoursesCount} detail="Modo Diseñador" />
        <StatCard label="Preguntas importadas" value={storageInfo.importedQuestionsCount} detail="Banco Excel" />
        <StatCard label="Usuarios" value={storageInfo.usersCount} detail={storageInfo.activeUser || 'Sin usuario activo'} />
        <StatCard label="Intentos guardados" value={storageInfo.attemptsCount} detail="Historial" />
        <StatCard label="Materiales" value={storageInfo.materialsCount} detail="PDF, Word o enlaces" />
        <StatCard label="Tamaño localStorage" value={`${storageInfo.approximateKb} KB`} detail="Aproximado" />
      </section>

      <section className="backup-grid">
        <article className="panel-section backup-card">
          <p className="eyebrow">Respaldo nube</p>
          <h2>Mis datos en Supabase</h2>
          <p>
            Exporta solo tu perfil, intentos y respuestas en nube. No incluye datos de otros usuarios.
          </p>
          <button
            className="primary-button"
            type="button"
            disabled={!isCloudMode}
            onClick={() => onExportCloudBackup('user-progress')}
          >
            Exportar mis datos de nube
          </button>
          <p className="helper-text">
            {isCloudMode ? `Sesion nube: ${cloudProfile?.display_name || 'perfil activo'}.` : 'Entra en modo nube para usar esta opcion.'}
          </p>
        </article>

        <article className="panel-section backup-card">
          <p className="eyebrow">Restaurar nube</p>
          <h2>Importar respaldo Supabase</h2>
          <p>
            Valida un JSON de Supabase antes de restaurar. Los respaldos globales requieren perfil admin.
          </p>
          <label className="file-import-button">
            Seleccionar respaldo nube
            <input
              type="file"
              accept="application/json,.json"
              onChange={(event) => onValidateCloudBackupFile(event.target.files?.[0])}
              hidden
            />
          </label>
          {cloudBackupValidation && !cloudBackupValidation.valid && (
            <div className="import-report error">
              {cloudBackupValidation.errors.map((error) => (
                <p key={error}>{error}</p>
              ))}
            </div>
          )}
        </article>
      </section>

      {cloudPreview && (
        <section className="panel-section backup-preview">
          <div className="section-title-row">
            <div>
              <p className="eyebrow">Vista previa nube</p>
              <h2>Respaldo Supabase detectado</h2>
            </div>
            <span className="badge">{cloudPreview.backupType}</span>
          </div>
          <div className="backup-preview-grid">
            <StatCard label="Fecha" value={cloudPreview.exportedAt ? new Date(cloudPreview.exportedAt).toLocaleDateString() : '-'} detail={cloudPreview.origin} />
            <StatCard label="Cursos" value={cloudPreview.courses} detail="Supabase" />
            <StatCard label="Niveles" value={cloudPreview.levels} detail="Supabase" />
            <StatCard label="Retos" value={cloudPreview.challenges} detail="Supabase" />
            <StatCard label="Preguntas" value={cloudPreview.questions} detail="Banco" />
            <StatCard label="Intentos" value={cloudPreview.attempts} detail="Historial" />
            <StatCard label="Respuestas" value={cloudPreview.answers} detail="Detalle" />
            <StatCard label="Materiales" value={cloudPreview.materials} detail="Docs" />
          </div>
          <div className="backup-restore-panel">
            <p className="helper-text">
              Antes de restaurar en Supabase, descarga un respaldo actual. Los respaldos administrativos modifican datos globales.
            </p>
            <button className="danger-button" type="button" disabled={!isCloudMode} onClick={onRestoreCloudBackup}>
              Restaurar respaldo nube validado
            </button>
          </div>
        </section>
      )}

      <section className="backup-grid">
        <article className="panel-section backup-card">
          <p className="eyebrow">Respaldo local</p>
          <h2>Exportar todo lo local</h2>
          <p>Incluye estructura personalizada, preguntas importadas, usuarios, progreso, historial y sonidos.</p>
          <button className="primary-button" type="button" onClick={() => onExportBackup('complete')}>
            Exportar respaldo local completo
          </button>
        </article>

        <article className="panel-section backup-card">
          <p className="eyebrow">Restaurar respaldo</p>
          <h2>Importar archivo JSON</h2>
          <p>Valida primero el archivo y revisa la vista previa antes de restaurar.</p>
          <label className="file-import-button">
            Seleccionar respaldo
            <input
              type="file"
              accept="application/json,.json"
              onChange={(event) => onValidateBackupFile(event.target.files?.[0])}
              hidden
            />
          </label>
          {backupValidation && !backupValidation.valid && (
            <div className="import-report error">
              {backupValidation.errors.map((error) => (
                <p key={error}>{error}</p>
              ))}
            </div>
          )}
        </article>
      </section>

      {isAdmin && (
        <section className="panel-section">
          <div className="section-title-row">
            <div>
              <p className="eyebrow">Respaldo admin</p>
              <h2>Datos globales en Supabase</h2>
              <p className="helper-text">
                Visible solo para role admin. Estas exportaciones sirven antes de restaurar estructura o banco de preguntas.
              </p>
            </div>
            <span className="status-pill success">Admin</span>
          </div>
          <div className="backup-action-grid">
            <button className="secondary-button" type="button" onClick={() => onExportCloudBackup('academic')}>
              Exportar estructura Supabase
            </button>
            <button className="secondary-button" type="button" onClick={() => onExportCloudBackup('questions')}>
              Exportar banco Supabase JSON
            </button>
            <button className="secondary-button" type="button" onClick={() => onExportCloudBackup('admin-full')}>
              Exportar respaldo admin completo
            </button>
          </div>
        </section>
      )}

      {preview && (
        <section className="panel-section backup-preview">
          <div className="section-title-row">
            <div>
              <p className="eyebrow">Vista previa</p>
              <h2>Respaldo detectado</h2>
            </div>
            <span className="badge">Esquema {preview.schemaVersion}</span>
          </div>
          <div className="backup-preview-grid">
            <StatCard label="Fecha" value={preview.exportedAt ? new Date(preview.exportedAt).toLocaleDateString() : '-'} detail={preview.backupType} />
            <StatCard label="Cursos" value={preview.courses} detail="Personalizados" />
            <StatCard label="Preguntas" value={preview.questions} detail="Importadas" />
            <StatCard label="Usuarios" value={preview.users} detail="Incluidos" />
            <StatCard label="Intentos" value={preview.attempts} detail="Historial" />
            <StatCard label="Materiales" value={preview.materials} detail="Registrados" />
          </div>

          {backupValidation.conflicts.length > 0 && (
            <div className="distribution-warning">
              <strong>Conflictos detectados</strong>
              {backupValidation.conflicts.map((conflict) => (
                <span key={`${conflict.type}-${conflict.ids.length}`}>{conflict.message}</span>
              ))}
            </div>
          )}

          <div className="backup-restore-panel">
            <label>
              Que quieres hacer con este respaldo
              <select value={restoreStrategy} onChange={(event) => setRestoreStrategy(event.target.value)}>
                <option value="merge-keep">Fusionar: agregar lo nuevo y conservar mis datos actuales si hay conflicto</option>
                <option value="merge-replace">Fusionar: agregar lo nuevo y reemplazar conflictos con el respaldo</option>
                <option value="replace-all">Reemplazar: borrar datos actuales y cargar este respaldo</option>
              </select>
            </label>
            <p className="helper-text">
              Fusionar es la opcion mas prudente. Reemplazar solo conviene si el archivo JSON es tu respaldo maestro.
            </p>
            <div className="module-danger-actions">
              <button
                className={restoreStrategy === 'replace-all' ? 'danger-button' : 'primary-button'}
                type="button"
                onClick={() =>
                  onRestoreBackup({
                    mode: restoreStrategy === 'replace-all' ? 'replace' : 'merge',
                    conflictPolicy: restoreStrategy === 'merge-replace' ? 'replace-backup' : 'keep-current',
                  })
                }
              >
                Restaurar con la opcion seleccionada
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="panel-section">
        <div className="section-title-row">
          <div>
            <p className="eyebrow">Exportaciones parciales</p>
            <h2>Guardar solo un bloque</h2>
          </div>
        </div>
        <div className="backup-action-grid">
          <button className="secondary-button" type="button" onClick={() => onExportBackup('structure')}>
            Exportar estructura
          </button>
          <button className="secondary-button" type="button" onClick={() => onExportBackup('questions')}>
            Exportar preguntas
          </button>
          <button className="secondary-button" type="button" onClick={() => onExportBackup('progress')}>
            Exportar progreso e historial
          </button>
          <button className="secondary-button" type="button" onClick={() => onExportBackup('user-progress', { userName: selectedUser })}>
            Exportar progreso de usuario
          </button>
          <button className="secondary-button" type="button" onClick={() => onExportBackup('course-progress', { userName: selectedUser, courseId: selectedCourseId })}>
            Exportar progreso del curso
          </button>
        </div>
        <div className="backup-select-row">
          <label>
            Usuario
            <select value={selectedUser} onChange={(event) => setSelectedUser(event.target.value)}>
              {users.map((user) => (
                <option key={user} value={user}>{user}</option>
              ))}
            </select>
          </label>
          <label>
            Curso
            <select value={selectedCourseId} onChange={(event) => setSelectedCourseId(event.target.value)}>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>{course.title}</option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="panel-section danger-zone backup-danger-zone">
        <div>
          <p className="eyebrow">Reinicio seguro</p>
          <h2>Acciones avanzadas</h2>
          <p>Antes de borrar datos, exporta un respaldo completo. Cada accion pide doble confirmacion.</p>
        </div>
        <div className="backup-select-row">
          <label>
            Usuario a eliminar
            <select value={selectedDeleteUser} onChange={(event) => setSelectedDeleteUser(event.target.value)}>
              {nonAdminUsers.length === 0 ? (
                <option value="">No hay usuarios eliminables</option>
              ) : (
                nonAdminUsers.map((user) => (
                  <option key={user} value={user}>{user}</option>
                ))
              )}
            </select>
          </label>
          <p className="helper-text">El usuario admin esta protegido y no puede eliminarse.</p>
        </div>
        {isCloudMode && (
          <div className="backup-select-row">
            <div>
              <p className="eyebrow">Usuario nube actual</p>
              <h3>{cloudProfile?.display_name || 'Perfil Supabase'}</h3>
              <p className="helper-text">
                Desactivar perfil nube no borra la cuenta de Supabase Auth. Bloquea el acceso desde la app mediante `profiles`.
              </p>
            </div>
            <p className="helper-text">
              {isAdmin
                ? 'El perfil admin esta protegido y no puede desactivarse desde la app.'
                : 'Puedes conservar progreso para auditoria o marcarlo como eliminado logico.'}
            </p>
          </div>
        )}
        <div className="backup-action-grid">
          <button className="danger-link-button" type="button" onClick={() => onResetDataSlice('questions')}>
            Borrar solo preguntas importadas
          </button>
          <button className="danger-link-button" type="button" onClick={() => onResetDataSlice('user-progress', { userName: selectedUser })}>
            Borrar progreso de usuario
          </button>
          <button
            className="danger-link-button"
            type="button"
            disabled={!selectedDeleteUser}
            onClick={() => onResetDataSlice('user-account', { userName: selectedDeleteUser })}
          >
            Eliminar usuario seleccionado
          </button>
          <button className="danger-link-button" type="button" onClick={() => onResetDataSlice('course-progress', { userName: selectedUser, courseId: selectedCourse?.id })}>
            Borrar progreso del curso
          </button>
          <button className="danger-link-button" type="button" onClick={() => onResetDataSlice('custom-structure')}>
            Borrar estructura personalizada
          </button>
          <button className="danger-button" type="button" onClick={() => onResetDataSlice('app-initial')}>
            Restablecer app a datos iniciales
          </button>
          {isCloudMode && (
            <>
              <button
                className="danger-link-button"
                type="button"
                disabled={isAdmin}
                onClick={() => onDeactivateCloudUser(false)}
              >
                Desactivar mi usuario de nube
              </button>
              <button
                className="danger-button"
                type="button"
                disabled={isAdmin}
                onClick={() => onDeactivateCloudUser(true)}
              >
                Desactivar usuario y progreso de nube
              </button>
            </>
          )}
        </div>
      </section>
    </section>
  );
}

function CloudSyncView({
  cloudConfig,
  cloudSyncReport,
  academicSyncReport,
  academicLocalSummary,
  academicCloudSummary,
  academicComparison,
  questionCloudSummary,
  questionSyncReport,
  questionComparison,
  localQuestionSummary,
  localProgressSummary,
  progressCloudSummary,
  progressSyncReport,
  progressComparison,
  activeAccessMode,
  cloudAcademicPrimary,
  cloudQuestionPrimary,
  cloudProgressPrimary,
  cloudProfile,
  storageInfo,
  questionBankCount,
  coursesCount,
  onTestCloudConnection,
  onUploadLocalDataToCloud,
  onDownloadCloudData,
  onRefreshAcademicCloudSummary,
  onUploadAcademicStructure,
  onDownloadAcademicStructure,
  onCompareAcademicStructure,
  onUseCloudAcademicSource,
  onRefreshCloudQuestionSummary,
  onUploadQuestionsToCloud,
  onDownloadQuestionsFromCloud,
  onCompareCloudQuestions,
  onUseCloudQuestionSource,
  onReplaceCloudQuestionBank,
  onRefreshCloudProgressSummary,
  onUploadProgressToCloud,
  onDownloadProgressFromCloud,
  onCompareCloudProgress,
  onUseCloudProgressSource,
  onExportBackup,
}) {
  const configured = cloudConfig?.configured;
  const [downloadStrategy, setDownloadStrategy] = useState('merge');
  const [questionDownloadStrategy, setQuestionDownloadStrategy] = useState('merge');
  const [progressDownloadStrategy, setProgressDownloadStrategy] = useState('merge');

  return (
    <section className="backup-stack">
      <div className="content-hero cloud-hero">
        <div>
          <p className="eyebrow">Sincronizacion en la nube</p>
          <h1>Supabase en modo progresivo</h1>
          <p>
            LocalStorage sigue siendo la fuente principal. Esta pantalla sirve para probar conexion y sincronizar
            estructura, materiales y banco de preguntas de forma manual.
          </p>
        </div>
        <span className={configured ? 'status-pill success' : 'status-pill warning'}>
          {configured ? 'Variables configuradas' : 'Faltan variables .env'}
        </span>
      </div>

      {cloudSyncReport && (
        <div className={cloudSyncReport.status === 'error' ? 'import-report error' : 'import-report success'}>
          {cloudSyncReport.messages.map((message) => (
            <p key={message}>{message}</p>
          ))}
        </div>
      )}

      <section className="stats-grid">
        <StatCard label="Supabase URL" value={cloudConfig?.hasUrl ? 'OK' : 'Falta'} detail="VITE_SUPABASE_URL" />
        <StatCard label="Anon key" value={cloudConfig?.hasAnonKey ? 'OK' : 'Falta'} detail="VITE_SUPABASE_ANON_KEY" />
        <StatCard label="Cursos locales" value={coursesCount} detail="Estructura actual" />
        <StatCard label="Preguntas locales" value={questionBankCount} detail="Banco disponible" />
        <StatCard label="Usuarios locales" value={storageInfo.usersCount} detail="Aun en localStorage" />
        <StatCard label="Intentos locales" value={storageInfo.attemptsCount} detail="Aun en localStorage" />
      </section>

      <section className="panel-section">
        <div className="section-title-row">
          <div>
            <p className="eyebrow">Diagnostico multiusuario</p>
            <h2>Sesion y fuentes actuales</h2>
            <p className="helper-text">
              Usa este bloque al cambiar entre Boris y otro usuario para confirmar que no quedo estado visual de la sesion anterior.
            </p>
          </div>
          <span className={activeAccessMode === 'cloud' ? 'status-pill success' : 'status-pill warning'}>
            {activeAccessMode === 'cloud' ? 'Modo nube' : 'Modo local'}
          </span>
        </div>
        <section className="stats-grid">
          <StatCard label="Usuario autenticado" value={cloudProfile?.display_name || '-'} detail="profiles.display_name" />
          <StatCard label="auth_user_id" value={cloudProfile?.auth_user_id ? 'OK' : '-'} detail={cloudProfile?.auth_user_id || 'Sin sesion'} />
          <StatCard label="profile id" value={cloudProfile?.id ? 'OK' : '-'} detail={cloudProfile?.id || 'Sin perfil'} />
          <StatCard label="Rol" value={cloudProfile?.role || '-'} detail="student/admin" />
          <StatCard label="Estructura" value={activeAccessMode === 'cloud' && cloudAcademicPrimary ? 'Supabase' : 'Local'} detail="Fuente actual" />
          <StatCard label="Preguntas" value={activeAccessMode === 'cloud' && cloudQuestionPrimary ? 'Supabase' : 'Local'} detail="Fuente actual" />
          <StatCard label="Progreso" value={activeAccessMode === 'cloud' && cloudProgressPrimary ? 'Supabase' : 'Local'} detail="Fuente actual" />
          <StatCard label="Intentos usuario" value={progressCloudSummary?.attempts ?? '-'} detail="Supabase usuario actual" />
          <StatCard label="Respuestas usuario" value={progressCloudSummary?.answers ?? '-'} detail="Supabase usuario actual" />
        </section>
      </section>

      <section className="backup-grid">
        <article className="panel-section backup-card">
          <p className="eyebrow">Conexion</p>
          <h2>Probar Supabase</h2>
          <p>
            Verifica que las variables de entorno existen y que el cliente puede comunicarse con el proyecto.
            Con RLS activo, para leer o escribir datos tambien necesitaremos una sesion Supabase.
          </p>
          <button className="primary-button" type="button" onClick={onTestCloudConnection}>
            Probar conexion
          </button>
          {cloudSyncReport && (
            <div className={cloudSyncReport.status === 'error' ? 'import-report error compact-report' : 'import-report success compact-report'}>
              {cloudSyncReport.messages.map((message) => (
                <p key={message}>{message}</p>
              ))}
            </div>
          )}
        </article>

        <article className="panel-section backup-card">
          <p className="eyebrow">Respaldo primero</p>
          <h2>Evitar perdida de datos</h2>
          <p>
            Antes de subir o descargar datos de la nube, guarda un respaldo completo en JSON.
          </p>
          <button className="secondary-button" type="button" onClick={() => onExportBackup('complete')}>
            Exportar respaldo completo
          </button>
        </article>
      </section>

      <section className="panel-section">
        <div className="section-title-row">
          <div>
            <p className="eyebrow">Estructura academica</p>
            <h2>Curso &gt; Nivel &gt; Reto &gt; Materiales</h2>
            <p className="helper-text">
              Este paso sincroniza solo estructura y materiales. Preguntas, intentos y progreso no se migran todavia.
            </p>
          </div>
          <span className={cloudAcademicPrimary ? 'status-pill success' : 'status-pill warning'}>
            {cloudAcademicPrimary ? 'Supabase activo' : 'Local activo'}
          </span>
        </div>

        <section className="stats-grid">
          <StatCard label="Cursos locales" value={academicLocalSummary.courses} detail="localStorage" />
          <StatCard label="Cursos Supabase" value={academicCloudSummary?.courses ?? '-'} detail="courses" />
          <StatCard label="Niveles locales" value={academicLocalSummary.levels} detail="localStorage" />
          <StatCard label="Niveles Supabase" value={academicCloudSummary?.levels ?? '-'} detail="levels" />
          <StatCard label="Retos locales" value={academicLocalSummary.challenges} detail="localStorage" />
          <StatCard label="Retos Supabase" value={academicCloudSummary?.challenges ?? '-'} detail="challenges" />
          <StatCard label="Materiales locales" value={academicLocalSummary.materials} detail="localStorage" />
          <StatCard label="Materiales Supabase" value={academicCloudSummary?.materials ?? '-'} detail="study_materials" />
        </section>

        <div className="backup-select-row">
          <label>
            Al descargar desde Supabase
            <select value={downloadStrategy} onChange={(event) => setDownloadStrategy(event.target.value)}>
              <option value="merge">Fusionar con estructura local</option>
              <option value="replace">Reemplazar estructura local</option>
            </select>
          </label>
          <p className="helper-text">
            En modo nube, el Modo Diseñador puede guardar en Supabase si activas Supabase como fuente principal.
          </p>
        </div>

        <div className="backup-action-grid">
          <button className="secondary-button" type="button" onClick={onRefreshAcademicCloudSummary}>
            Actualizar estado Supabase
          </button>
          <button className="primary-button" type="button" onClick={onUploadAcademicStructure}>
            Subir estructura local a Supabase
          </button>
          <button className="secondary-button" type="button" onClick={() => onDownloadAcademicStructure(downloadStrategy)}>
            Descargar estructura desde Supabase
          </button>
          <button className="secondary-button" type="button" onClick={onCompareAcademicStructure}>
            Comparar estructura local vs Supabase
          </button>
          <button
            className="primary-button"
            type="button"
            onClick={onUseCloudAcademicSource}
            disabled={activeAccessMode !== 'cloud'}
          >
            Usar Supabase como fuente principal en modo nube
          </button>
        </div>

        {academicSyncReport && (
          <div className={academicSyncReport.status === 'error' ? 'import-report error compact-report' : 'import-report success compact-report'}>
            {academicSyncReport.messages.map((message) => (
              <p key={message}>{message}</p>
            ))}
          </div>
        )}

        <p className="helper-text">
          Usuario Supabase: {cloudProfile ? `${cloudProfile.display_name} (${cloudProfile.role})` : 'sin perfil activo'}.
        </p>

        {academicComparison && <AcademicComparisonView comparison={academicComparison} />}
      </section>

      <section className="panel-section">
        <div className="section-title-row">
          <div>
            <p className="eyebrow">Banco de preguntas en Supabase</p>
            <h2>Preguntas sincronizadas por id global</h2>
            <p className="helper-text">
              Este paso sincroniza preguntas. El progreso se maneja en la seccion Progreso e historial.
            </p>
          </div>
          <span className={cloudQuestionPrimary ? 'status-pill success' : 'status-pill warning'}>
            {cloudQuestionPrimary ? 'Preguntas Supabase' : 'Preguntas locales'}
          </span>
        </div>

        <section className="stats-grid">
          <StatCard label="Preguntas locales" value={localQuestionSummary.total} detail="Base + importadas" />
          <StatCard label="Preguntas Supabase" value={questionCloudSummary?.total ?? '-'} detail="questions" />
          <StatCard label="Activas locales" value={localQuestionSummary.active} detail="Usables" />
          <StatCard label="Activas Supabase" value={questionCloudSummary?.active ?? '-'} detail="active = true" />
          <StatCard label="Inactivas locales" value={localQuestionSummary.inactive} detail="No salen en quiz" />
          <StatCard label="Inactivas Supabase" value={questionCloudSummary?.inactive ?? '-'} detail="active = false" />
        </section>

        <div className="backup-select-row">
          <label>
            Al descargar preguntas
            <select value={questionDownloadStrategy} onChange={(event) => setQuestionDownloadStrategy(event.target.value)}>
              <option value="merge">Fusionar con banco local</option>
              <option value="replace">Reemplazar banco importado local</option>
            </select>
          </label>
          <p className="helper-text">
            Si activas Supabase como fuente de preguntas en modo nube, quizzes, evaluaciones, simulacros y recuperacion usan el banco remoto descargado.
          </p>
        </div>

        <div className="backup-action-grid">
          <button className="secondary-button" type="button" onClick={onRefreshCloudQuestionSummary}>
            Actualizar estado de preguntas
          </button>
          <button className="primary-button" type="button" onClick={onUploadQuestionsToCloud}>
            Subir preguntas locales a Supabase
          </button>
          <button className="secondary-button" type="button" onClick={() => onDownloadQuestionsFromCloud(questionDownloadStrategy)}>
            Descargar preguntas desde Supabase
          </button>
          <button className="secondary-button" type="button" onClick={onCompareCloudQuestions}>
            Comparar preguntas local vs Supabase
          </button>
          <button className="secondary-button" type="button" onClick={onUploadQuestionsToCloud}>
            Actualizar preguntas existentes por id
          </button>
          <button className="danger-link-button" type="button" onClick={onReplaceCloudQuestionBank}>
            Reemplazar banco de preguntas en Supabase
          </button>
          <button
            className="primary-button"
            type="button"
            onClick={onUseCloudQuestionSource}
            disabled={activeAccessMode !== 'cloud'}
          >
            Usar Supabase como fuente principal de preguntas en modo nube
          </button>
        </div>

        {questionSyncReport && (
          <div className={questionSyncReport.status === 'error' ? 'import-report error compact-report' : 'import-report success compact-report'}>
            {questionSyncReport.messages.map((message) => (
              <p key={message}>{message}</p>
            ))}
          </div>
        )}

        {questionComparison && <QuestionComparisonView comparison={questionComparison} />}
      </section>

      <section className="panel-section">
        <div className="section-title-row">
          <div>
            <p className="eyebrow">Progreso e historial</p>
            <h2>Intentos y respuestas del usuario actual</h2>
            <p className="helper-text">
              Modo local guarda progreso en este navegador. Modo nube permite recuperarlo desde Supabase en otros dispositivos.
            </p>
          </div>
          <span className={cloudProgressPrimary ? 'status-pill success' : 'status-pill warning'}>
            {cloudProgressPrimary ? 'Progreso Supabase' : 'Progreso local'}
          </span>
        </div>

        <section className="stats-grid">
          <StatCard label="Intentos locales" value={localProgressSummary.attempts} detail="Usuario actual" />
          <StatCard label="Intentos Supabase" value={progressCloudSummary?.attempts ?? '-'} detail="attempts" />
          <StatCard label="Respuestas locales" value={localProgressSummary.answers} detail="answers locales" />
          <StatCard label="Respuestas Supabase" value={progressCloudSummary?.answers ?? '-'} detail="attempt_answers" />
          <StatCard
            label="Ultima sincronizacion"
            value={progressCloudSummary?.lastSync ? new Date(progressCloudSummary.lastSync).toLocaleTimeString() : '-'}
            detail={progressCloudSummary?.lastSync ? new Date(progressCloudSummary.lastSync).toLocaleDateString() : 'Sin registro'}
          />
        </section>

        <div className="backup-select-row">
          <label>
            Al descargar historial
            <select value={progressDownloadStrategy} onChange={(event) => setProgressDownloadStrategy(event.target.value)}>
              <option value="merge">Fusionar con historial local</option>
              <option value="replace">Reemplazar historial local</option>
            </select>
          </label>
          <p className="helper-text">
            La subida evita duplicados por usuario, tipo, curso, nivel, reto, fecha, numero de preguntas y porcentaje.
          </p>
        </div>

        <div className="backup-action-grid">
          <button className="secondary-button" type="button" onClick={onRefreshCloudProgressSummary}>
            Actualizar estado de progreso
          </button>
          <button className="primary-button" type="button" onClick={onUploadProgressToCloud}>
            Subir mi historial local a Supabase
          </button>
          <button className="secondary-button" type="button" onClick={() => onDownloadProgressFromCloud(progressDownloadStrategy)}>
            Descargar mi historial desde Supabase
          </button>
          <button className="secondary-button" type="button" onClick={onCompareCloudProgress}>
            Comparar historial local vs Supabase
          </button>
          <button
            className="primary-button"
            type="button"
            onClick={onUseCloudProgressSource}
            disabled={activeAccessMode !== 'cloud'}
          >
            Usar Supabase como fuente principal de progreso en modo nube
          </button>
        </div>

        {progressSyncReport && (
          <div className={progressSyncReport.status === 'error' ? 'import-report error compact-report' : 'import-report success compact-report'}>
            {progressSyncReport.messages.map((message) => (
              <p key={message}>{message}</p>
            ))}
          </div>
        )}

        {progressComparison && <ProgressComparisonView comparison={progressComparison} />}
      </section>

      <section className="panel-section">
        <div className="section-title-row">
          <div>
            <p className="eyebrow">Acciones manuales</p>
            <h2>Sincronizar datos de prueba anteriores</h2>
          </div>
        </div>
        <div className="backup-action-grid">
          <button className="primary-button" type="button" onClick={onUploadLocalDataToCloud}>
            Subir datos locales a Supabase
          </button>
          <button className="secondary-button" type="button" onClick={onDownloadCloudData}>
            Descargar datos desde Supabase
          </button>
        </div>
        <p className="helper-text">
          Esta accion anterior tambien incluye preguntas. Para el Paso 14C usa preferiblemente la seccion
          Estructura academica, que no toca preguntas ni progreso.
        </p>
      </section>
    </section>
  );
}

function AcademicComparisonView({ comparison }) {
  const groups = [
    ['Cursos solo locales', comparison.differences.onlyLocal.courses],
    ['Cursos solo en Supabase', comparison.differences.onlyCloud.courses],
    ['Cursos con nombre diferente', comparison.differences.nameConflicts.courses],
    ['Niveles solo locales', comparison.differences.onlyLocal.levels],
    ['Niveles solo en Supabase', comparison.differences.onlyCloud.levels],
    ['Niveles con nombre diferente', comparison.differences.nameConflicts.levels],
    ['Retos solo locales', comparison.differences.onlyLocal.challenges],
    ['Retos solo en Supabase', comparison.differences.onlyCloud.challenges],
    ['Retos con nombre diferente', comparison.differences.nameConflicts.challenges],
    ['Materiales solo locales', comparison.differences.onlyLocal.materials],
    ['Materiales solo en Supabase', comparison.differences.onlyCloud.materials],
    ['Materiales con nombre diferente', comparison.differences.nameConflicts.materials],
  ];

  return (
    <section className="academic-comparison">
      <div className="section-title-row">
        <div>
          <p className="eyebrow">Comparacion</p>
          <h2>Diferencias detectadas</h2>
        </div>
      </div>
      <div className="comparison-grid">
        {groups.map(([label, items]) => (
          <article className="comparison-card" key={label}>
            <strong>{label}</strong>
            <span className="badge">{items.length}</span>
            {items.length === 0 ? (
              <small>Sin diferencias.</small>
            ) : (
              <ul>
                {items.slice(0, 8).map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
            {items.length > 8 && <small>Y {items.length - 8} mas.</small>}
          </article>
        ))}
      </div>
    </section>
  );
}

function QuestionComparisonView({ comparison }) {
  const groups = [
    ['Preguntas solo locales', comparison.differences.onlyLocal],
    ['Preguntas solo en Supabase', comparison.differences.onlyCloud],
    ['Mismo id con contenido diferente', comparison.differences.contentDifferent],
    ['Mismo id con activo/inactivo diferente', comparison.differences.activeDifferent],
    ['Rutas curso/nivel/reto inexistentes en Supabase', comparison.differences.invalidRoutes],
  ];

  return (
    <section className="academic-comparison">
      <div className="section-title-row">
        <div>
          <p className="eyebrow">Comparacion de preguntas</p>
          <h2>Diferencias del banco</h2>
        </div>
      </div>
      <div className="comparison-grid">
        {groups.map(([label, items]) => (
          <article className="comparison-card" key={label}>
            <strong>{label}</strong>
            <span className="badge">{items.length}</span>
            {items.length === 0 ? (
              <small>Sin diferencias.</small>
            ) : (
              <ul>
                {items.slice(0, 10).map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
            {items.length > 10 && <small>Y {items.length - 10} mas.</small>}
          </article>
        ))}
      </div>
    </section>
  );
}

function ProgressComparisonView({ comparison }) {
  const groups = [
    ['Intentos solo locales', comparison.differences.onlyLocal],
    ['Intentos solo en Supabase', comparison.differences.onlyCloud],
    ['Posibles duplicados locales', comparison.differences.possibleDuplicates],
  ];

  return (
    <section className="academic-comparison">
      <div className="section-title-row">
        <div>
          <p className="eyebrow">Comparacion de historial</p>
          <h2>Diferencias del usuario actual</h2>
        </div>
      </div>
      <div className="comparison-grid">
        {groups.map(([label, items]) => (
          <article className="comparison-card" key={label}>
            <strong>{label}</strong>
            <span className="badge">{items.length}</span>
            {items.length === 0 ? (
              <small>Sin diferencias.</small>
            ) : (
              <ul>
                {items.slice(0, 10).map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
            {items.length > 10 && <small>Y {items.length - 10} mas.</small>}
          </article>
        ))}
      </div>
    </section>
  );
}

function DesignerCourseSelect({ courses, selectedCourseId, onSelect }) {
  return (
    <label>
      Curso
      <select value={selectedCourseId} onChange={(event) => onSelect(event.target.value)}>
        {courses.map((course) => (
          <option key={course.id} value={course.id}>{course.title}</option>
        ))}
      </select>
    </label>
  );
}

function DesignerLevelSelect({ levels, selectedLevelId, onSelect }) {
  return (
    <label>
      Nivel
      <select value={selectedLevelId} onChange={(event) => onSelect(event.target.value)}>
        {levels.map((level) => (
          <option key={level.id} value={level.id}>{level.title}</option>
        ))}
      </select>
    </label>
  );
}

function CourseEditor({ course, onUpdate, onDelete }) {
  const [form, setForm] = useState({
    nombre: course.title,
    descripcion: course.description,
  });

  return (
    <form className="panel-section designer-edit-card" onSubmit={(event) => {
      event.preventDefault();
      onUpdate(course.id, form);
    }}>
      <div className="card-topline">
        <span className="badge">cursoId</span>
        <span>{course.id}</span>
      </div>
      <label>
        nombre visible
        <input value={form.nombre} onChange={(event) => setForm({ ...form, nombre: event.target.value })} />
      </label>
      <label>
        descripcion
        <textarea value={form.descripcion} onChange={(event) => setForm({ ...form, descripcion: event.target.value })} />
      </label>
      <p className="helper-text">No cambies el id si ya existen preguntas, progreso o historial asociados.</p>
      <div className="editor-actions">
        <button className="primary-button" type="submit">Guardar curso</button>
        <button className="danger-link-button" type="button" onClick={() => onDelete(course.id)}>
          Quitar curso
        </button>
      </div>
    </form>
  );
}

function LevelEditor({ level, onUpdate, onDelete }) {
  const [form, setForm] = useState({
    nombre: level.title,
    descripcion: level.description,
    orden: level.orden || 0,
  });

  return (
    <form className="panel-section designer-edit-card" onSubmit={(event) => {
      event.preventDefault();
      onUpdate(level.id, form);
    }}>
      <div className="card-topline">
        <span className="badge">nivelId</span>
        <span>{level.id}</span>
      </div>
      <label>
        nombre visible
        <input value={form.nombre} onChange={(event) => setForm({ ...form, nombre: event.target.value })} />
      </label>
      <label>
        descripcion
        <textarea value={form.descripcion} onChange={(event) => setForm({ ...form, descripcion: event.target.value })} />
      </label>
      <label>
        orden
        <input type="number" value={form.orden} onChange={(event) => setForm({ ...form, orden: event.target.value })} />
      </label>
      <div className="editor-actions">
        <button className="primary-button" type="submit">Guardar nivel</button>
        <button className="danger-link-button" type="button" onClick={() => onDelete(level.id)}>
          Quitar nivel
        </button>
      </div>
    </form>
  );
}

function ChallengeEditor({ challenge, onUpdate, onDelete }) {
  const [form, setForm] = useState({
    nombre: challenge.title,
    descripcion: challenge.summary || challenge.descripcion || '',
    articulos: (challenge.articles || challenge.articulos || []).join(', '),
    orden: challenge.orden || 0,
  });

  return (
    <form className="panel-section designer-edit-card" onSubmit={(event) => {
      event.preventDefault();
      onUpdate(challenge.id, form);
    }}>
      <div className="card-topline">
        <span className="badge">retoId</span>
        <span>{challenge.id}</span>
      </div>
      <label>
        nombre visible
        <input value={form.nombre} onChange={(event) => setForm({ ...form, nombre: event.target.value })} />
      </label>
      <label>
        descripcion
        <textarea value={form.descripcion} onChange={(event) => setForm({ ...form, descripcion: event.target.value })} />
      </label>
      <label>
        articulos separados por coma
        <input value={form.articulos} onChange={(event) => setForm({ ...form, articulos: event.target.value })} />
      </label>
      <label>
        orden
        <input type="number" value={form.orden} onChange={(event) => setForm({ ...form, orden: event.target.value })} />
      </label>
      <div className="editor-actions">
        <button className="primary-button" type="submit">Guardar reto</button>
        <button className="danger-link-button" type="button" onClick={() => onDelete(challenge.id)}>
          Quitar reto
        </button>
      </div>
    </form>
  );
}

function MaterialStudyView({ context, onBack, onContinue }) {
  const materials = context?.materials || [];

  return (
    <section className="view-stack material-study-view">
      <div className="content-hero material-hero">
        <div>
          <p className="eyebrow">Material de estudio</p>
          <h1>{context?.title || 'Material de estudio'}</h1>
          {context?.subtitle && <p>{context.subtitle}</p>}
        </div>
        <div className="hero-actions">
          <span className="badge">{materials.length} recurso{materials.length === 1 ? '' : 's'}</span>
          {context?.nextAction && (
            <button className="primary-button" type="button" onClick={onContinue}>
              {context.nextLabel}
            </button>
          )}
        </div>
      </div>

      {materials.length === 0 ? (
        <section className="panel-section">
          <p className="empty-state">Aun no hay materiales asociados a esta ruta de estudio.</p>
        </section>
      ) : (
        <>
          <section className="material-grid">
            {materials.map((material) => {
              const href = resolveMaterialUrl(material);
              const typeLabel = getMaterialTypeLabel(material.tipo);
              const isPdf = typeLabel === 'PDF';
              const isWord = typeLabel === 'Word';

              return (
                <article className="material-card" key={material.id}>
                  <div className="card-topline">
                    <span className={`material-type ${typeLabel.toLowerCase()}`}>{typeLabel}</span>
                    {material.source && <span>{material.source}</span>}
                  </div>
                  <h3>{material.titulo}</h3>
                  <p>{material.descripcion}</p>
                  <a
                    className="secondary-button material-link"
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    download={isWord ? '' : undefined}
                  >
                    {isPdf ? 'Abrir PDF' : isWord ? 'Descargar Word' : 'Abrir enlace'}
                  </a>
                </article>
              );
            })}
          </section>
        </>
      )}

      <div className="module-actions">
        <button className="secondary-button" type="button" onClick={onBack}>
          Volver
        </button>
        {context?.nextAction && (
          <button className="primary-button" type="button" onClick={onContinue}>
            {context.nextLabel}
          </button>
        )}
      </div>
    </section>
  );
}

function CourseStatsView({
  activeUser,
  stats,
  selectedAttempt,
  onSelectAttempt,
  onCloseDetail,
  onResetUserProgress,
  onResetCloudVisibleProgress,
  onDeleteCloudHistory,
  onCheckCloudProgressDeletionSummary,
  activeAccessMode,
  onStartRecovery,
  onOpenChallengeMaterials,
  onStartSimulation,
}) {
  const firstCourse = stats.progressByCourse[0]?.course;
  const [selectedCourseId, setSelectedCourseId] = useState(firstCourse?.id || '');
  const [expandedLevelId, setExpandedLevelId] = useState('');
  const [showFullHistory, setShowFullHistory] = useState(false);
  const selectedCourse =
    stats.progressByCourse.find(({ course }) => course.id === selectedCourseId)?.course || firstCourse;
  const diagnostic = selectedCourse
    ? buildCourseDiagnostic({
        course: selectedCourse,
        allAttempts: stats.attempts,
        questionBank: stats.questionBank || [],
      })
    : null;
  const historyToShow = diagnostic
    ? showFullHistory
      ? diagnostic.attempts
      : diagnostic.recentAttempts
    : [];

  return (
    <section className="view-stack">
      <div className="content-hero">
        <div>
          <p className="eyebrow">Mi progreso</p>
          <h1>Diagnostico de entrenamiento de {activeUser}</h1>
          <p>Selecciona un curso para ver solo su preparacion, articulos criticos y plan de repaso.</p>
        </div>
        <ProgressBar value={diagnostic?.preparation.index || 0} label="Preparacion del curso" />
      </div>

      <section className="panel-section">
        <div className="section-title-row">
          <div>
            <p className="eyebrow">Selector de curso</p>
            <h2>Elige el curso a diagnosticar</h2>
          </div>
        </div>
        <div className="course-progress-grid">
          {stats.progressByCourse.map(({ course }) => {
            const courseDiagnostic = buildCourseDiagnostic({
              course,
              allAttempts: stats.attempts,
              questionBank: stats.questionBank || [],
            });

            return (
              <button
                className={selectedCourse?.id === course.id ? 'course-progress-card active' : 'course-progress-card'}
                key={course.id}
                type="button"
                onClick={() => {
                  setSelectedCourseId(course.id);
                  setExpandedLevelId('');
                  setShowFullHistory(false);
                }}
              >
                <h3>{course.title}</h3>
                <ProgressBar value={courseDiagnostic.preparation.index} label="Preparacion real" />
                <small>
                  {courseDiagnostic.totalQuestions} preguntas respondidas · {courseDiagnostic.criticalArticles.length} articulos criticos
                </small>
              </button>
            );
          })}
        </div>
      </section>

      {diagnostic && (
        <>
          <section className="panel-section">
            <div className="section-title-row">
              <div>
                <p className="eyebrow">Resumen del curso</p>
                <h2>{diagnostic.course.title}</h2>
              </div>
              <span className={`mastery-badge ${getMasteryState(diagnostic.preparation.index).key}`}>
                {getMasteryState(diagnostic.preparation.index).label}
              </span>
              <button className="secondary-button" type="button" onClick={() => onStartSimulation(diagnostic.course)}>
                Simulacro
              </button>
            </div>
            <div className="stats-grid stats-grid-wide">
              <StatCard
                label="Indice de preparacion"
                value={`${diagnostic.preparation.index}%`}
                detail={`Aciertos ${diagnostic.preparation.correctRate}% · Cobertura ${diagnostic.preparation.coverageRate}%`}
              />
              <StatCard label="Preguntas respondidas" value={diagnostic.totalQuestions} />
              <StatCard label="Acierto del curso" value={`${diagnostic.correctRate}%`} />
              <StatCard label="Niveles intentados" value={diagnostic.levelDiagnostics.filter((item) => item.preparation.answered > 0).length} />
              <StatCard
                label="Ultimo intento"
                value={diagnostic.lastAttempt ? `${diagnostic.lastAttempt.percentage}%` : '0%'}
                detail={diagnostic.lastAttempt?.type || 'Sin intentos'}
              />
            </div>
          </section>

          <section className="panel-section">
            <div className="section-title-row">
              <div>
                <p className="eyebrow">Plan de repaso sugerido</p>
                <h2>Prioridades de este curso</h2>
              </div>
              <span className="badge">{diagnostic.reviewPlan.length} prioridades</span>
            </div>
            {diagnostic.reviewPlan.length === 0 ? (
              <p className="empty-state">Aun no hay informacion suficiente para sugerir un plan de repaso.</p>
            ) : (
              <div className="review-plan-grid">
                {diagnostic.reviewPlan.slice(0, 3).map((item) => (
                  <article className="diagnostic-card" key={`${item.norma}-${item.article}`}>
                    <div className="card-topline">
                      <span className={`mastery-badge ${item.mastery.key}`}>{item.mastery.label}</span>
                      <span>{item.correctRate}% aciertos</span>
                    </div>
                    <h3>{item.reference || formatArticleReference(item)}</h3>
                    <p>{item.reason}</p>
                    <strong>{item.recommendation}</strong>
                    <div className="module-actions">
                      <button
                        className="secondary-button"
                        type="button"
                        disabled={!item.route?.challenge}
                        onClick={() => item.route && onOpenChallengeMaterials(item.route.challenge)}
                      >
                        Estudiar material
                      </button>
                      <button
                        className="primary-button"
                        type="button"
                        onClick={() =>
                          onStartRecovery({
                            article: item.article,
                            courseId: item.route?.course?.id || diagnostic.course.id,
                            levelId: item.route?.level?.id,
                            challengeId: item.route?.challenge?.id,
                          })
                        }
                      >
                        Quiz de recuperacion
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="panel-section">
            <div className="section-title-row">
              <div>
                <p className="eyebrow">Articulos criticos</p>
                <h2>Maximo 5 prioridades</h2>
              </div>
              <span className="badge">{diagnostic.criticalArticles.length} detectados</span>
            </div>
            {diagnostic.criticalArticles.length === 0 ? (
              <p className="empty-state">Aun no hay articulos criticos acumulados.</p>
            ) : (
              <div className="critical-articles-grid">
                {diagnostic.criticalArticles.slice(0, 5).map((item) => {
                  const route = buildReviewPlan({ criticalArticles: [item], courses: [diagnostic.course] })[0]?.route;

                  return (
                    <article className="critical-article-card" key={`${item.norma}-${item.article}`}>
                      <div className="card-topline">
                        <span className={`mastery-badge ${item.mastery.key}`}>{item.mastery.label}</span>
                        <span>{item.errors} errores</span>
                      </div>
                      <h3>{item.reference || formatArticleReference(item)}</h3>
                      <p>{item.norma}</p>
                      <ProgressBar value={item.correctRate} label="Porcentaje de aciertos" />
                      <small>
                        {route?.challenge?.title || 'Reto no identificado'} · {item.answered} respuestas
                      </small>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel-section">
            <p className="eyebrow">Progreso por nivel</p>
            <h2>Niveles del curso</h2>
            <div className="level-accordion">
              {diagnostic.levelDiagnostics.map((item) => (
                <article className="level-progress-card" key={item.section.id}>
                  <button
                    className="level-toggle"
                    type="button"
                    onClick={() => setExpandedLevelId(expandedLevelId === item.section.id ? '' : item.section.id)}
                  >
                    <span>
                      <strong>{item.section.title}</strong>
                      <small>{item.attemptedChallenges} retos intentados · Estado {item.status}</small>
                    </span>
                    <ProgressBar value={item.preparation.index} label={`${item.preparation.index}% preparacion`} />
                  </button>
                  {expandedLevelId === item.section.id && (
                    <div className="challenge-detail-list">
                      {item.challenges.map((challenge) => (
                        <article className="challenge-detail-card" key={challenge.module.id}>
                          <div>
                            <strong>{challenge.module.title}</strong>
                            <small>
                              Ultimo {challenge.lastAttempt?.percentage ?? 0}% · Mejor {challenge.bestAttempt?.percentage ?? 0}% · {challenge.trend}
                            </small>
                          </div>
                          <ProgressBar value={challenge.preparation.correctRate} label="Acierto" />
                          <div className="module-actions">
                            <button
                              className="secondary-button"
                              type="button"
                              disabled={!hasMaterials(challenge.module)}
                              onClick={() => onOpenChallengeMaterials(challenge.module)}
                            >
                              Material
                            </button>
                            <button
                              className="primary-button"
                              type="button"
                              onClick={() =>
                                onStartRecovery({
                                  courseId: diagnostic.course.id,
                                  levelId: item.section.id,
                                  challengeId: challenge.module.id,
                                })
                              }
                            >
                              Repetir quiz
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>

          <section className="panel-section">
            <div className="section-title-row">
              <div>
                <p className="eyebrow">Historial</p>
                <h2>{showFullHistory ? 'Historial completo del curso' : 'Historial reciente'}</h2>
              </div>
              {diagnostic.attempts.length > 5 && (
                <button className="secondary-button" type="button" onClick={() => setShowFullHistory(!showFullHistory)}>
                  {showFullHistory ? 'Ver historial reciente' : 'Ver historial completo'}
                </button>
              )}
            </div>
            {historyToShow.length === 0 ? (
              <p className="empty-state">Aun no hay intentos guardados en este curso.</p>
            ) : (
              <div className="attempt-table">
                {historyToShow.map((attempt) => (
                  <article className="attempt-row" key={attempt.id}>
                    <div>
                      <strong>{attempt.type}</strong>
                      <span>
                        {attempt.sectionTitle}
                        {attempt.moduleTitle ? ` · ${attempt.moduleTitle}` : ''}
                      </span>
                      <small>{attempt.completedAt ? new Date(attempt.completedAt).toLocaleString() : 'Fecha no registrada'}</small>
                    </div>
                    <div className="attempt-score">
                      <span>{attempt.totalQuestions} preg.</span>
                      <span>{attempt.correct} aciertos</span>
                      <span>{attempt.errors} errores</span>
                      <strong>{attempt.percentage}%</strong>
                    </div>
                    <button className="secondary-button" type="button" onClick={() => onSelectAttempt(attempt)}>
                      Ver detalle
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>

          {selectedAttempt && <AttemptDetail attempt={selectedAttempt} onClose={onCloseDetail} />}

          <section className="panel-section danger-zone">
            <div>
              <p className="eyebrow">Zona de reinicio</p>
              <h2>Gestionar progreso</h2>
              <p>
                En modo local solo se borra este navegador. En modo nube puedes reiniciar el progreso visible
                sin perder auditoria o marcar tu historial de Supabase como eliminado.
              </p>
            </div>
            <div className="module-danger-actions">
              {activeAccessMode === 'cloud' && (
                <>
                  <button className="secondary-button" type="button" onClick={onResetCloudVisibleProgress}>
                    Reiniciar progreso visible en nube
                  </button>
                  <button className="danger-link-button" type="button" onClick={onDeleteCloudHistory}>
                    Borrar historial de nube
                  </button>
                  <button className="secondary-button" type="button" onClick={onCheckCloudProgressDeletionSummary}>
                    Verificar conteo nube
                  </button>
                </>
              )}
              <button className="danger-button" type="button" onClick={onResetUserProgress}>
                Borrar solo progreso local
              </button>
            </div>
          </section>
        </>
      )}
    </section>
  );
}

function StatsView({
  activeUser,
  stats,
  selectedAttempt,
  onSelectAttempt,
  onCloseDetail,
  onResetUserProgress,
  onStartRecovery,
  onOpenChallengeMaterials,
  onClearImportedQuestions = () => {},
}) {
  const importedQuestionsCount = 0;

  return (
    <section className="view-stack">
      <div className="content-hero">
        <div>
          <p className="eyebrow">Mi progreso</p>
          <h1>Resumen de entrenamiento de {activeUser}</h1>
          <p>
            Revisa tu avance, tus resultados acumulados y los artículos que más conviene repasar.
          </p>
        </div>
        <ProgressBar value={stats.generalProgress} label="Progreso general" />
      </div>

      <div className="stats-grid stats-grid-wide">
        <StatCard label="Indice de preparacion" value={`${stats.preparation.index}%`} detail="Aciertos, cobertura y desempeno reciente" />
        <StatCard label="Promedio general" value={`${stats.averageScore}%`} detail="Sobre preguntas respondidas" />
        <StatCard label="Preguntas respondidas" value={stats.totalQuestions} detail="Quizzes de reto y evaluaciones" />
        <StatCard label="Aciertos" value={stats.totalCorrect} detail="Respuestas correctas" />
        <StatCard label="Errores" value={stats.totalErrors} detail="Respuestas falladas" />
        <StatCard label="Artículos críticos" value={stats.articleStats.length} detail="Con errores acumulados" />
        <StatCard label="Avance general" value={`${stats.generalProgress}%`} detail="Cursos, niveles y retos" />
      </div>

      <div className="recommendation-box">{stats.studyRecommendation}</div>

      <section className="panel-section">
        <div className="section-title-row">
          <div>
            <p className="eyebrow">Preparacion objetiva</p>
            <h2>Indice de preparacion</h2>
          </div>
          <span className={`mastery-badge ${getMasteryState(stats.preparation.index).key}`}>
            {getMasteryState(stats.preparation.index).label}
          </span>
        </div>
        <div className="preparation-grid">
          {stats.preparationByCourse.map(({ course, preparation }) => (
            <article className="diagnostic-card" key={course.id}>
              <h3>{course.title}</h3>
              <ProgressBar value={preparation.index} label="Preparacion del curso" />
              <small>
                Aciertos {preparation.correctRate}% · Cobertura {preparation.coverageRate}% · Reciente {preparation.recentRate}%
              </small>
            </article>
          ))}
          {stats.preparationByLevel.map(({ course, section, preparation }) => (
            <article className="diagnostic-card" key={`${course.id}-${section.id}`}>
              <h3>{section.title}</h3>
              <span>{course.title}</span>
              <ProgressBar value={preparation.index} label="Preparacion del nivel" />
            </article>
          ))}
        </div>
      </section>

      <section className="panel-section">
        <div className="section-title-row">
          <div>
            <p className="eyebrow">Plan de repaso sugerido</p>
            <h2>Prioridades de entrenamiento</h2>
          </div>
          <span className="badge">{stats.reviewPlan.length} prioridades</span>
        </div>
        {stats.reviewPlan.length === 0 ? (
          <p className="empty-state">Aun no hay informacion suficiente para sugerir un plan de repaso.</p>
        ) : (
          <div className="review-plan-grid">
            {stats.reviewPlan.map((item) => (
              <article className="diagnostic-card" key={`${item.norma}-${item.article}`}>
                <div className="card-topline">
                  <span className={`mastery-badge ${item.mastery.key}`}>{item.mastery.label}</span>
                  <span>{item.correctRate}% aciertos</span>
                </div>
                <h3>{item.reference || formatArticleReference(item)}</h3>
                <p>{item.reason}</p>
                <strong>{item.recommendation}</strong>
                <div className="module-actions">
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={!item.route?.challenge}
                    onClick={() => item.route && onOpenChallengeMaterials(item.route.challenge)}
                  >
                    Estudiar material
                  </button>
                  <button
                    className="primary-button"
                    type="button"
                    onClick={() =>
                      onStartRecovery({
                        article: item.article,
                        courseId: item.route?.course?.id,
                        levelId: item.route?.level?.id,
                        challengeId: item.route?.challenge?.id,
                      })
                    }
                  >
                    Quiz de recuperacion
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {importedQuestionsCount > 0 && (
        <section className="panel-section import-panel compact-import-panel">
          <div>
            <p className="eyebrow">Banco activo</p>
            <h2>{importedQuestionsCount} preguntas importadas</h2>
            <p>La app está usando preguntas importadas combinadas con las preguntas base.</p>
          </div>
          <button className="secondary-button" type="button" onClick={onClearImportedQuestions}>
            Quitar importación
          </button>
        </section>
      )}

      <section className="panel-section">
        <div className="section-title-row">
          <div>
            <p className="eyebrow">Avance</p>
            <h2>Progreso por curso y nivel</h2>
          </div>
          <span className="badge">
            {stats.modulesAttempted} retos intentados · {stats.modulesPending} pendientes
          </span>
        </div>

        <div className="progress-dashboard-grid">
          <div className="progress-list">
            <h3>Cursos</h3>
            {stats.progressByCourse.map(({ course, metrics }) => (
              <article className="progress-row" key={course.id}>
                <div>
                  <strong>{course.title}</strong>
                  <span>
                    {metrics.completedModules} retos · {metrics.completedSections} evaluaciones
                  </span>
                </div>
                <ProgressBar value={metrics.percent} label="Avance" />
              </article>
            ))}
          </div>

          <div className="progress-list">
            <h3>Niveles</h3>
            {stats.progressBySection.map(({ course, section, metrics }) => (
              <article className="progress-row" key={`${course.id}-${section.id}`}>
                <div>
                  <strong>{section.title}</strong>
                  <span>{course.title}</span>
                </div>
                <ProgressBar value={metrics.percent} label="Avance" />
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="panel-section">
        <p className="eyebrow">Resultados</p>
        <h2>Resumen de desempeño</h2>
        <div className="stats-grid">
          <StatCard label="Quizzes de reto" value={stats.miniAttempts.length} detail={`Promedio ${average(stats.miniAttempts)}%`} />
          <StatCard label="Evaluaciones" value={stats.evaluationAttempts.length} detail={`Promedio ${average(stats.evaluationAttempts)}%`} />
          <StatCard
            label="Mejor resultado"
            value={stats.bestAttempt ? `${stats.bestAttempt.percentage}%` : '0%'}
            detail={stats.bestAttempt?.moduleTitle || stats.bestAttempt?.sectionTitle || 'Sin intentos'}
          />
        </div>
        <div className="last-attempt-card">
          <strong>Último intento</strong>
          {stats.lastAttempt ? (
            <span>
              {stats.lastAttempt.type} · {stats.lastAttempt.courseTitle} · {stats.lastAttempt.percentage}% ·{' '}
              {new Date(stats.lastAttempt.completedAt).toLocaleString()}
            </span>
          ) : (
            <span>Aún no hay intentos guardados.</span>
          )}
        </div>
      </section>

      <section className="panel-section">
        <p className="eyebrow">Por tipo</p>
        <h2>Quizzes de reto y evaluaciones</h2>
        <div className="performance-grid">
          <PerformancePanel
            title="Quizzes de reto"
            count={stats.miniAttempts.length}
            averageScore={average(stats.miniAttempts)}
            best={stats.moduleBest}
            worst={stats.moduleWorst}
            bestLabel="Retos con mejor desempeño"
            worstLabel="Retos con peor desempeño"
          />
          <PerformancePanel
            title="Evaluaciones de Jefe de nivel"
            count={stats.evaluationAttempts.length}
            averageScore={average(stats.evaluationAttempts)}
            best={stats.sectionBest}
            worst={stats.sectionWorst}
            bestLabel="Niveles con mejor desempeño"
            worstLabel="Niveles con peor desempeño"
          />
        </div>
      </section>

      <section className="panel-section">
        <p className="eyebrow">Dificultad</p>
        <h2>Desempeño por Subnivel</h2>
        {stats.sublevelStats.length === 0 ? (
          <p className="empty-state">Aún no hay respuestas suficientes para analizar dificultad.</p>
        ) : (
          <div className="sublevel-grid">
            {stats.sublevelStats.map((item) => (
              <article className="sublevel-card" key={item.sublevel}>
                <div className="card-topline">
                  <span className="badge">Subnivel {item.sublevel}</span>
                  <span>{item.answered} respondidas</span>
                </div>
                <ProgressBar value={item.percentage} label="Acierto" />
                <small>
                  {item.correct} aciertos · {item.errors} errores
                </small>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="panel-section">
        <p className="eyebrow">Evolución</p>
        <h2>Comparación por reto</h2>
        {stats.moduleEvolution.length === 0 ? (
          <p className="empty-state">Aún no hay quizzes de reto suficientes para comparar evolución.</p>
        ) : (
          <div className="module-evolution-grid">
            {stats.moduleEvolution.map((item) => (
              <article className="module-evolution-card" key={item.id}>
                <div className="card-topline">
                  <span className="badge">{item.trend}</span>
                  <span>{item.attemptsCount} intento{item.attemptsCount === 1 ? '' : 's'}</span>
                </div>
                <h3>{item.title}</h3>
                <div className="comparison-line">
                  <span>Primer intento: {item.firstAttempt?.percentage ?? 0}%</span>
                  <span>Último intento: {item.lastAttempt?.percentage ?? 0}%</span>
                  <strong>Mejor intento: {item.bestAttempt?.percentage ?? 0}%</strong>
                </div>
                <ProgressBar value={item.lastAttempt?.percentage || 0} label="Último desempeño" />
                <small>
                  Evolución: {item.delta > 0 ? '+' : ''}
                  {item.delta} puntos porcentuales
                </small>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="panel-section">
        <p className="eyebrow">Diagnostico</p>
        <h2>Articulos criticos</h2>
        {stats.criticalArticles.length === 0 ? (
          <p className="empty-state">Aun no hay articulos criticos acumulados.</p>
        ) : (
          <div className="critical-articles-grid">
            {stats.criticalArticles.map((item) => (
              <article className="critical-article-card" key={`${item.norma}-${item.article}`}>
                <div className="card-topline">
                  <span className={`mastery-badge ${item.mastery.key}`}>{item.mastery.label}</span>
                  <span>{item.errors} errores</span>
                </div>
                <h3>{item.reference || formatArticleReference(item)}</h3>
                <p>{item.norma}</p>
                <ProgressBar value={item.correctRate} label="Porcentaje de aciertos" />
                <small>
                  Error {item.errorRate}% · {item.answered} veces respondido · Ultimo resultado: {item.lastResult}
                </small>
                <strong>{item.recommendation}</strong>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => onStartRecovery({ article: item.article })}
                >
                  Quiz de recuperacion
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="panel-section">
        <p className="eyebrow">Debilidades</p>
        <h2>Artículos más fallados</h2>
        {stats.articleStats.length === 0 ? (
          <p className="empty-state">Aún no hay errores acumulados por artículo.</p>
        ) : (
          <div className="critical-articles-grid">
            {stats.articleStats.map((item) => (
              <article className="critical-article-card" key={item.article}>
                <div className="card-topline">
                  <span className="badge">{item.errorRate}% error</span>
                  <span>{item.errors} errores</span>
                </div>
                <h3>{item.reference || formatArticleReference(item)}</h3>
                <p>{item.norma}</p>
                <ProgressBar value={item.errorRate} label="Porcentaje de error" />
                <small>{item.answered} veces respondido</small>
                <strong>{item.recommendation}</strong>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="panel-section">
        <p className="eyebrow">Historial</p>
        <h2>Intentos guardados</h2>
        {stats.attempts.length === 0 ? (
          <p className="empty-state">Aún no hay intentos guardados.</p>
        ) : (
          <div className="attempt-table">
            {stats.attempts.map((attempt) => (
              <article className="attempt-row" key={attempt.id}>
                <div>
                  <strong>{attempt.type}</strong>
                  <span>
                    {attempt.courseTitle} · {attempt.sectionTitle}
                    {attempt.moduleTitle ? ` · ${attempt.moduleTitle}` : ''}
                  </span>
                  <small>
                    {attempt.completedAt
                      ? new Date(attempt.completedAt).toLocaleString()
                      : 'Fecha no registrada'}
                  </small>
                </div>
                <div className="attempt-score">
                  <span>{attempt.totalQuestions} preg.</span>
                  <span>{attempt.correct} aciertos</span>
                  <span>{attempt.errors} errores</span>
                  <strong>{attempt.percentage}%</strong>
                </div>
                <button className="secondary-button" type="button" onClick={() => onSelectAttempt(attempt)}>
                  Ver detalle
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      {selectedAttempt && <AttemptDetail attempt={selectedAttempt} onClose={onCloseDetail} />}

      <section className="panel-section danger-zone">
        <div>
          <p className="eyebrow">Zona de reinicio</p>
          <h2>Reiniciar todo mi progreso</h2>
          <p>
            Elimina el progreso, historial de intentos, errores por artículo y estadísticas del
            usuario actual. No afecta otros usuarios.
          </p>
        </div>
        <button className="danger-button" type="button" onClick={onResetUserProgress}>
          Reiniciar todo mi progreso
        </button>
      </section>
    </section>
  );
}

function PerformancePanel({ title, count, averageScore, best, worst, bestLabel, worstLabel }) {
  return (
    <article className="performance-panel">
      <div className="card-topline">
        <span className="badge">{count} intentos</span>
        <span>Promedio {averageScore}%</span>
      </div>
      <h3>{title}</h3>
      <ProgressBar value={averageScore} label="Promedio" />
      <PerformanceList title={bestLabel} items={best.slice(0, 3)} />
      <PerformanceList title={worstLabel} items={worst.slice(0, 3)} />
    </article>
  );
}

function PerformanceList({ title, items }) {
  return (
    <div className="performance-list">
      <strong>{title}</strong>
      {items.length === 0 ? (
        <span className="empty-state">Sin datos suficientes.</span>
      ) : (
        items.map((item) => (
          <span key={`${title}-${item.id}`}>
            {item.title}: <b>{item.average}%</b> ({item.attemptsCount})
          </span>
        ))
      )}
    </div>
  );
}

function AttemptDetail({ attempt, onClose }) {
  const failedQuestions = attempt.failedQuestions || [];

  return (
    <section className="attempt-detail-panel">
      <div className="section-title-row">
        <div>
          <p className="eyebrow">Detalle del intento</p>
          <h2>{attempt.type}</h2>
          <p>
            {attempt.courseTitle} · {attempt.sectionTitle}
            {attempt.moduleTitle ? ` · ${attempt.moduleTitle}` : ''}
          </p>
        </div>
        <button className="secondary-button" type="button" onClick={onClose}>
          Cerrar detalle
        </button>
      </div>

      {failedQuestions.length === 0 ? (
        <p className="empty-state">Este intento no tuvo preguntas falladas.</p>
      ) : (
        <div className="failed-list">
          {failedQuestions.map((question) => (
            <article className="failed-item" key={`${attempt.id}-${question.Pregunta}`}>
              <h4>{question.Pregunta}</h4>
              <p>
                Respuesta elegida: {question.RespuestaUsuario}. Respuesta correcta:{' '}
                {question.RespuestaCorrecta}.
              </p>
              <p>
                <strong>Artículo:</strong> {question.Articulo}
              </p>
              <p>
                <strong>Transcripción literal:</strong> {question['Transcripcion literal']}
              </p>
              <p>
                <strong>Justificación:</strong> {question.Justificacion}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function ImportQuestionsView({
  importedQuestionsCount,
  importedQuestions,
  baseQuestions,
  questionBank,
  activeQuestionBank,
  questionSourceLabel,
  activeAccessMode,
  cloudQuestionPrimary,
  cloudProfile,
  courses,
  pendingImport,
  importReport,
  importSummary,
  questionImportMode,
  questionImportScope,
  onSetQuestionImportMode,
  onSetQuestionImportScope,
  onExportQuestionBank,
  onDownloadTemplate,
  onValidateFile,
  onImportValidQuestions,
  onCancel,
  onUpdateQuestion,
  onDeleteQuestion,
  onDeleteQuestionsByScope,
  onBackDashboard,
}) {
  const errors = pendingImport?.errors || [];
  const warnings = pendingImport?.warnings || [];
  const canImport = Boolean(pendingImport?.validQuestions?.length);
  const [filters, setFilters] = useState({
    search: '',
    courseId: '',
    levelId: '',
    challengeId: '',
    article: '',
    sublevel: '',
    type: '',
    active: 'all',
  });
  const [selectedQuestionId, setSelectedQuestionId] = useState('');
  const selectedCourse = courses.find((course) => course.id === (filters.courseId || questionImportScope.courseId));
  const selectedLevel = selectedCourse?.sections.find(
    (level) => level.id === (filters.levelId || questionImportScope.levelId)
  );
  const effectiveImportScope = {
    type:
      questionImportMode === 'replace-course'
        ? 'course'
        : questionImportMode === 'replace-level'
          ? 'level'
          : questionImportMode === 'replace-challenge'
            ? 'challenge'
            : 'all',
    courseId: questionImportScope.courseId || courses[0]?.id || '',
    levelId: questionImportScope.levelId || courses[0]?.sections?.[0]?.id || '',
    challengeId: questionImportScope.challengeId || courses[0]?.sections?.[0]?.modules?.[0]?.id || '',
  };
  const importEstimate = pendingImport
    ? estimateImportMode({
        currentImportedQuestions: importedQuestions,
        validQuestions: pendingImport.validQuestions,
        mode: questionImportMode,
        scope: effectiveImportScope,
      })
    : null;
  const visibleQuestions = questionBank.filter((question) => {
    const haystack = [
      question.id,
      question.Pregunta,
      question.Articulo,
      question.Norma,
      question.Tipo,
      question.cursoId,
      question.nivelId,
      question.retoId,
    ].join(' ').toLowerCase();

    if (filters.search && !haystack.includes(filters.search.toLowerCase())) return false;
    if (filters.courseId && question.cursoId !== filters.courseId) return false;
    if (filters.levelId && question.nivelId !== filters.levelId) return false;
    if (filters.challengeId && question.retoId !== filters.challengeId) return false;
    if (filters.article && !String(question.Articulo || '').toLowerCase().includes(filters.article.toLowerCase())) return false;
    if (filters.sublevel && Number(question.Subnivel) !== Number(filters.sublevel)) return false;
    if (filters.type && !String(question.Tipo || '').toLowerCase().includes(filters.type.toLowerCase())) return false;
    if (filters.active !== 'all') {
      const active = isQuestionActive(question);
      if (filters.active === 'active' && !active) return false;
      if (filters.active === 'inactive' && active) return false;
    }

    return true;
  });
  const selectedQuestion = questionBank.find((question) => question.id === selectedQuestionId) || visibleQuestions[0];
  const importHistory = getQuestionImportHistory();
  const canEditCloudBank = activeAccessMode === 'cloud' && cloudQuestionPrimary && cloudProfile?.role === 'admin';
  const selectedQuestionIsImported = importedQuestions.some((question) => question.id === selectedQuestion?.id);
  const selectedQuestionEditable = canEditCloudBank || selectedQuestionIsImported;
  const selectedQuestionEditSource = canEditCloudBank
    ? 'Supabase editable'
    : selectedQuestionIsImported
      ? 'Importada editable'
      : 'Base no editable';

  return (
    <section className="view-stack">
      <div className="content-hero">
        <div>
          <p className="eyebrow">Importar preguntas</p>
          <h1>Carga preguntas desde Excel .xlsx</h1>
          <p>
            Usa una plantilla estructurada para evitar errores con comas, comillas, punto y coma o
            saltos de línea en textos jurídicos largos.
          </p>
        </div>
        <div className="hero-actions">
          <button className="secondary-button" type="button" onClick={onBackDashboard}>
            Volver al dashboard
          </button>
          <button className="primary-button" type="button" onClick={onDownloadTemplate}>
            Descargar plantilla Excel
          </button>
        </div>
      </div>

      <section className="stats-grid stats-grid-wide">
        <StatCard label="Fuente actual de preguntas" value={questionSourceLabel || 'Local'} detail="Banco visible" />
        <StatCard label="Banco total" value={questionBank.length} detail="Base + importadas" />
        <StatCard label="Activas" value={activeQuestionBank.length} detail="Usables en actividades" />
        <StatCard label="Inactivas" value={questionBank.length - activeQuestionBank.length} detail="No salen en quiz" />
        <StatCard label="Importadas" value={importedQuestionsCount} detail="Editables desde la app" />
        <StatCard label="Base" value={baseQuestions.length} detail="Incluidas en codigo" />
      </section>

      <section className="panel-section import-workbench">
        <div>
          <p className="eyebrow">Exportar banco</p>
          <h2>Descargar preguntas actuales</h2>
          <p>El Excel incluye las columnas del banco, activo y fechas de creacion/actualizacion.</p>
        </div>
        <div className="import-actions">
          <button className="primary-button" type="button" onClick={() => onExportQuestionBank(true)}>
            Descargar banco de preguntas
          </button>
          <button className="secondary-button" type="button" onClick={() => onExportQuestionBank(false)}>
            Descargar solo importadas
          </button>
        </div>
      </section>

      <section className="panel-section import-workbench">
        <div>
          <p className="eyebrow">Archivo</p>
          <h2>Selecciona tu Excel diligenciado</h2>
          <p>
            La app leerá la hoja llamada “Preguntas”. Si no existe, usará la primera hoja del
            archivo.
          </p>
          <p>
            La ruta se valida como <strong>cursoId / nivelId / retoId</strong>: el curso identifica
            el curso, el nivel se busca dentro de ese curso y el reto se busca dentro de ese nivel.
            Los nombres visibles pueden cambiar sin afectar las preguntas.
          </p>
          <p>
            <strong>Subnivel define la dificultad y el uso de la pregunta:</strong> 1, 2 y 3 para
            Quiz de Reto; 3, 4 y 5 para Evaluación de Nivel. El campo Tipo es solo clasificatorio y
            no determina dónde aparece la pregunta.
          </p>
          <span className="badge">
            {importedQuestionsCount
              ? `${importedQuestionsCount} preguntas importadas activas`
              : 'Sin preguntas importadas todavía'}
          </span>
        </div>

        <div className="import-actions">
          <label className="file-import-button">
            Cargar archivo .xlsx
            <input
              type="file"
              accept=".xlsx"
              onChange={(event) => onValidateFile(event.target.files?.[0])}
            />
          </label>
          <button className="secondary-button" type="button" onClick={onCancel}>
            Cancelar
          </button>
          <label>
            Modo de importacion
            <select value={questionImportMode} onChange={(event) => onSetQuestionImportMode(event.target.value)}>
              <option value="add-new">Agregar solo preguntas nuevas</option>
              <option value="update-existing">Actualizar existentes por id y agregar nuevas</option>
              <option value="replace-all">Reemplazar todo el banco importado</option>
              <option value="replace-course">Reemplazar solo preguntas de un curso</option>
              <option value="replace-level">Reemplazar solo preguntas de un nivel</option>
              <option value="replace-challenge">Reemplazar solo preguntas de un reto</option>
            </select>
          </label>
          {questionImportMode.startsWith('replace-') && questionImportMode !== 'replace-all' && (
            <ScopeSelector
              courses={courses}
              mode={questionImportMode}
              scope={questionImportScope}
              onChange={onSetQuestionImportScope}
            />
          )}
        </div>
      </section>

      {pendingImport && (
        <>
          <section className="stats-grid stats-grid-wide">
            <StatCard label="Filas leídas" value={pendingImport.rowsRead} detail={pendingImport.sheetName} />
            <StatCard label="Preguntas válidas" value={pendingImport.validQuestions.length} detail="Listas para importar" />
            <StatCard label="Con errores" value={pendingImport.invalidQuestions.length} detail="Revisar tabla" />
            <StatCard label="Ids duplicados" value={pendingImport.duplicatesCount} detail="Dentro del Excel" />
            <StatCard label="Referencias no encontradas" value={pendingImport.missingReferencesCount} detail="Curso, nivel o reto" />
            <StatCard label="Advertencias" value={warnings.length} detail="Ids existentes" />
            <StatCard label="Nuevas" value={pendingImport.newQuestions?.length || 0} detail="No existen por id" />
            <StatCard label="Existentes" value={pendingImport.existingToUpdate?.length || 0} detail="Actualizables por id" />
            <StatCard label="Inactivas" value={pendingImport.inactiveQuestions?.length || 0} detail="No saldran en quiz" />
            <StatCard label="Se eliminarian" value={importEstimate?.deleteCount || 0} detail="Segun modo reemplazo" />
          </section>

          <section className="panel-section">
            <div className="section-title-row">
              <div>
                <p className="eyebrow">Vista previa</p>
                <h2>Primeras filas leídas</h2>
              </div>
              <span className="badge">{pendingImport.fileName}</span>
            </div>
            <div className="preview-table">
              {pendingImport.previewRows.map(({ row, rowNumber }) => (
                <article className="preview-row" key={rowNumber}>
                  <strong>Fila {rowNumber}</strong>
                  <span>{row.id || 'Sin id'}</span>
                  <span>{row.Pregunta || 'Sin pregunta'}</span>
                </article>
              ))}
            </div>
          </section>

          {(errors.length > 0 || warnings.length > 0) && (
            <section className="panel-section">
              <p className="eyebrow">Validación</p>
              <h2>Errores y advertencias</h2>
              <div className="error-table">
                {[...errors, ...warnings].map((item, index) => (
                  <article className={item.type === 'existing-id' ? 'error-row warning' : 'error-row'} key={`${item.field}-${item.rowNumber}-${index}`}>
                    <span>{item.rowNumber ? `Fila ${item.rowNumber}` : 'General'}</span>
                    <span>{item.id || 'Sin id'}</span>
                    <strong>{item.field}</strong>
                    <p>{item.description}</p>
                  </article>
                ))}
              </div>
            </section>
          )}

          <section className="panel-section import-decision-panel">
            <div>
              <p className="eyebrow">Importación</p>
              <h2>Importar preguntas válidas</h2>
              <p>
                Puedes cancelar para corregir el Excel o importar solo las filas válidas. Las filas
                con errores se omitirán.
              </p>
            </div>
            <div className="import-actions">
              <button className="primary-button" type="button" disabled={!canImport} onClick={onImportValidQuestions}>
                Importar preguntas válidas
              </button>
              <button className="secondary-button" type="button" onClick={onCancel}>
                Cancelar
              </button>
            </div>
          </section>
        </>
      )}

      <section className="panel-section">
        <div className="section-title-row">
          <div>
            <p className="eyebrow">Vista del banco</p>
            <h2>Preguntas cargadas</h2>
          </div>
          <span className="badge">{visibleQuestions.length} visibles</span>
        </div>
        <QuestionBankFilters courses={courses} filters={filters} onChange={setFilters} />
        <div className="question-bank-layout">
          <div className="question-bank-list">
            {visibleQuestions.slice(0, 80).map((question) => (
              <button
                className={selectedQuestion?.id === question.id ? 'question-bank-row active' : 'question-bank-row'}
                key={question.id}
                type="button"
                onClick={() => setSelectedQuestionId(question.id)}
              >
                <strong>{question.id}</strong>
                <span>{question.Articulo} - Subnivel {question.Subnivel} - {isQuestionActive(question) ? 'Activo' : 'Inactivo'}</span>
                <small>{question.Pregunta}</small>
              </button>
            ))}
            {visibleQuestions.length > 80 && <p className="helper-text">Mostrando primeras 80. Usa filtros para acotar.</p>}
          </div>
          {selectedQuestion && (
            <QuestionEditor
              question={selectedQuestion}
              editable={selectedQuestionEditable}
              editSourceLabel={selectedQuestionEditSource}
              onUpdate={onUpdateQuestion}
              onDelete={onDeleteQuestion}
            />
          )}
        </div>
      </section>

      <section className="panel-section danger-zone">
        <div>
          <p className="eyebrow">Eliminacion por alcance</p>
          <h2>{canEditCloudBank ? 'Borrar preguntas de Supabase filtradas' : 'Borrar preguntas importadas filtradas'}</h2>
          <p>
            {canEditCloudBank
              ? 'Afecta el banco remoto de Supabase. Si hay historial asociado, es mas prudente desactivar preguntas puntuales.'
              : 'Solo afecta preguntas importadas. Las preguntas base no se eliminan desde la app.'}
          </p>
        </div>
        <div className="module-danger-actions">
          <button className="danger-link-button" type="button" onClick={() => onDeleteQuestionsByScope({ type: 'course', courseId: selectedCourse?.id || filters.courseId })}>
            Eliminar por curso seleccionado
          </button>
          <button className="danger-link-button" type="button" onClick={() => onDeleteQuestionsByScope({ type: 'level', courseId: selectedCourse?.id || filters.courseId, levelId: selectedLevel?.id || filters.levelId })}>
            Eliminar por nivel seleccionado
          </button>
          <button className="danger-link-button" type="button" onClick={() => onDeleteQuestionsByScope({ type: 'challenge', courseId: selectedCourse?.id || filters.courseId, levelId: selectedLevel?.id || filters.levelId, challengeId: filters.challengeId })}>
            Eliminar por reto seleccionado
          </button>
        </div>
      </section>

      <section className="panel-section">
        <div className="section-title-row">
          <div>
            <p className="eyebrow">Historial de importaciones</p>
            <h2>Ultimas cargas del banco</h2>
          </div>
          <span className="badge">{importHistory.length} registros</span>
        </div>
        {importHistory.length === 0 ? (
          <p className="empty-state">Aun no hay importaciones registradas.</p>
        ) : (
          <div className="attempt-table">
            {importHistory.slice(0, 8).map((item) => (
              <article className="attempt-row" key={`${item.fecha}-${item.archivo}`}>
                <div>
                  <strong>{item.modo}</strong>
                  <span>{item.archivo}</span>
                  <small>{item.fecha ? new Date(item.fecha).toLocaleString() : 'Fecha no registrada'}</small>
                </div>
                <div className="attempt-score">
                  <span>{item.preguntasNuevas} nuevas</span>
                  <span>{item.preguntasActualizadas} actualizadas</span>
                  <span>{item.preguntasOmitidas} omitidas</span>
                  <strong>{item.errores} errores</strong>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {importReport && (
        <section className="panel-section">
          <p className="eyebrow">Resultado</p>
          <h2>Resumen de importación</h2>
          <div className={importReport.status === 'error' ? 'import-report error' : 'import-report success'}>
            {importReport.messages.map((message) => (
              <span key={message}>{message}</span>
            ))}
          </div>
          {importSummary && (
            <div className="stats-grid">
              <StatCard label="Importadas" value={importSummary.imported} />
              <StatCard label="Omitidas" value={importSummary.omitted + importSummary.skippedInvalid} />
              <StatCard label="Reemplazadas" value={importSummary.replaced} />
            </div>
          )}
        </section>
      )}
    </section>
  );
}

function ScopeSelector({ courses, mode, scope, onChange }) {
  const selectedCourse = courses.find((course) => course.id === scope.courseId) || courses[0];
  const selectedLevel = selectedCourse?.sections.find((level) => level.id === scope.levelId) || selectedCourse?.sections?.[0];

  function updateScope(fields) {
    const next = {
      type: mode === 'replace-course' ? 'course' : mode === 'replace-level' ? 'level' : 'challenge',
      courseId: selectedCourse?.id || '',
      levelId: selectedLevel?.id || '',
      challengeId: selectedLevel?.modules?.[0]?.id || '',
      ...scope,
      ...fields,
    };

    onChange(next);
  }

  return (
    <div className="scope-selector">
      <label>
        Curso
        <select
          value={scope.courseId || selectedCourse?.id || ''}
          onChange={(event) => {
            const course = courses.find((item) => item.id === event.target.value);
            updateScope({
              courseId: course?.id || '',
              levelId: course?.sections?.[0]?.id || '',
              challengeId: course?.sections?.[0]?.modules?.[0]?.id || '',
            });
          }}
        >
          {courses.map((course) => (
            <option key={course.id} value={course.id}>{course.title}</option>
          ))}
        </select>
      </label>
      {mode !== 'replace-course' && (
        <label>
          Nivel
          <select
            value={scope.levelId || selectedLevel?.id || ''}
            onChange={(event) => {
              const level = selectedCourse?.sections.find((item) => item.id === event.target.value);
              updateScope({
                levelId: level?.id || '',
                challengeId: level?.modules?.[0]?.id || '',
              });
            }}
          >
            {(selectedCourse?.sections || []).map((level) => (
              <option key={level.id} value={level.id}>{level.title}</option>
            ))}
          </select>
        </label>
      )}
      {mode === 'replace-challenge' && (
        <label>
          Reto
          <select
            value={scope.challengeId || selectedLevel?.modules?.[0]?.id || ''}
            onChange={(event) => updateScope({ challengeId: event.target.value })}
          >
            {(selectedLevel?.modules || []).map((challenge) => (
              <option key={challenge.id} value={challenge.id}>{challenge.title}</option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

function QuestionBankFilters({ courses, filters, onChange }) {
  const selectedCourse = courses.find((course) => course.id === filters.courseId);
  const selectedLevel = selectedCourse?.sections.find((level) => level.id === filters.levelId);

  function update(fields) {
    onChange({ ...filters, ...fields });
  }

  return (
    <div className="question-bank-filters">
      <input value={filters.search} onChange={(event) => update({ search: event.target.value })} placeholder="Buscar texto, id, articulo..." />
      <select value={filters.courseId} onChange={(event) => update({ courseId: event.target.value, levelId: '', challengeId: '' })}>
        <option value="">Todos los cursos</option>
        {courses.map((course) => (
          <option key={course.id} value={course.id}>{course.title}</option>
        ))}
      </select>
      <select value={filters.levelId} onChange={(event) => update({ levelId: event.target.value, challengeId: '' })}>
        <option value="">Todos los niveles</option>
        {(selectedCourse?.sections || []).map((level) => (
          <option key={level.id} value={level.id}>{level.title}</option>
        ))}
      </select>
      <select value={filters.challengeId} onChange={(event) => update({ challengeId: event.target.value })}>
        <option value="">Todos los retos</option>
        {(selectedLevel?.modules || []).map((challenge) => (
          <option key={challenge.id} value={challenge.id}>{challenge.title}</option>
        ))}
      </select>
      <input value={filters.article} onChange={(event) => update({ article: event.target.value })} placeholder="Articulo" />
      <select value={filters.sublevel} onChange={(event) => update({ sublevel: event.target.value })}>
        <option value="">Subnivel</option>
        {[1, 2, 3, 4, 5].map((sublevel) => (
          <option key={sublevel} value={sublevel}>{sublevel}</option>
        ))}
      </select>
      <input value={filters.type} onChange={(event) => update({ type: event.target.value })} placeholder="Tipo" />
      <select value={filters.active} onChange={(event) => update({ active: event.target.value })}>
        <option value="all">Activas e inactivas</option>
        <option value="active">Solo activas</option>
        <option value="inactive">Solo inactivas</option>
      </select>
    </div>
  );
}

function QuestionEditor({ question, editable, editSourceLabel = '', onUpdate, onDelete }) {
  const [form, setForm] = useState(question);

  useEffect(() => {
    setForm(question);
  }, [question]);

  function update(field, value) {
    setForm({ ...form, [field]: value });
  }

  function save(event) {
    event.preventDefault();
    onUpdate(form);
  }

  return (
    <form className="question-editor panel-section" onSubmit={save}>
      <div className="card-topline">
        <span className={isQuestionActive(form) ? 'badge' : 'mastery-badge red'}>{isQuestionActive(form) ? 'Activa' : 'Inactiva'}</span>
        <span>{editSourceLabel || (editable ? 'Editable' : 'Base no editable')}</span>
      </div>
      <h3>{question.id}</h3>
      <label>
        Pregunta
        <textarea value={form.Pregunta || ''} disabled={!editable} onChange={(event) => update('Pregunta', event.target.value)} />
      </label>
      <div className="question-editor-grid">
        <label>Opcion A<input value={form.OpcionA || ''} disabled={!editable} onChange={(event) => update('OpcionA', event.target.value)} /></label>
        <label>Opcion B<input value={form.OpcionB || ''} disabled={!editable} onChange={(event) => update('OpcionB', event.target.value)} /></label>
        <label>Opcion C<input value={form.OpcionC || ''} disabled={!editable} onChange={(event) => update('OpcionC', event.target.value)} /></label>
        <label>Respuesta<select value={form.Respuesta || 'A'} disabled={!editable} onChange={(event) => update('Respuesta', event.target.value)}>
          <option value="A">A</option>
          <option value="B">B</option>
          <option value="C">C</option>
        </select></label>
        <label>Subnivel<input type="number" min="1" max="5" value={form.Subnivel || 1} disabled={!editable} onChange={(event) => update('Subnivel', Number(event.target.value))} /></label>
        <label>Tipo<input value={form.Tipo || ''} disabled={!editable} onChange={(event) => update('Tipo', event.target.value)} /></label>
      </div>
      <label>
        Justificacion
        <textarea value={form.Justificacion || ''} disabled={!editable} onChange={(event) => update('Justificacion', event.target.value)} />
      </label>
      <label>
        Transcripcion literal
        <textarea value={form['Transcripcion literal'] || ''} disabled={!editable} onChange={(event) => update('Transcripcion literal', event.target.value)} />
      </label>
      <div className="editor-actions">
        <button className="primary-button" type="submit" disabled={!editable}>Guardar cambios</button>
        <button
          className="secondary-button"
          type="button"
          disabled={!editable}
          onClick={() => onUpdate({ ...form, activo: !isQuestionActive(form) })}
        >
          {isQuestionActive(form) ? 'Desactivar' : 'Reactivar'}
        </button>
        <button className="danger-link-button" type="button" disabled={!editable} onClick={() => onDelete(question.id)}>
          Eliminar pregunta
        </button>
      </div>
      {!editable && <p className="helper-text">Para modificar una pregunta base, exportala y vuelve a importarla con el mismo id, o activa el banco Supabase con un perfil admin.</p>}
    </form>
  );
}

function ActivityView({
  title,
  label,
  session,
  activeAnswer,
  onAnswer,
  onNext,
  onClose,
  resultMode,
  activityWarning,
}) {
  const activeQuestion = session.questions[session.currentIndex];
  function getAnswerClass(option) {
    if (!session.selectedAnswer) {
      return 'answer-button';
    }

    if (option === activeQuestion.Respuesta) {
      return 'answer-button answer-correct';
    }

    if (option === session.selectedAnswer) {
      return 'answer-button answer-wrong';
    }

    return 'answer-button muted-answer';
  }

  return (
    <section className={resultMode === 'evaluation' ? 'activity-shell evaluation-shell slide-up' : 'activity-shell slide-up'}>
      <div className="quiz-heading">
        <div>
          <p className="eyebrow">{label}</p>
          <h1>{title}</h1>
        </div>
        <button className="secondary-button" type="button" onClick={onClose}>
          Cerrar
        </button>
      </div>

      {activityWarning && <div className="distribution-warning">{activityWarning}</div>}

      {!session.isFinished && activeQuestion && (
        <div className="question-card">
          <div className="question-meta">
            Pregunta {session.currentIndex + 1} de {session.questions.length} · {activeQuestion.Norma} ·{' '}
            {activeQuestion.Articulo}
          </div>
          <h2 className="question-text">{activeQuestion.Pregunta}</h2>

          <div className="answer-grid">
            {OPTIONS.map((option) => (
              <button
                className={getAnswerClass(option)}
                key={option}
                type="button"
                onClick={() => onAnswer(option)}
              >
                <strong>Opción {option}</strong>
                <span className="answer-text">{activeQuestion[`Opcion${option}`]}</span>
              </button>
            ))}
          </div>

          {session.selectedAnswer && (
            <div className={activeAnswer?.isCorrect ? 'feedback correct' : 'feedback incorrect'}>
              {activeAnswer?.isCorrect
                ? 'Respuesta correcta.'
                : `Respuesta incorrecta. La correcta era ${activeQuestion.Respuesta}.`}
            </div>
          )}

          <button className="primary-button next-button" type="button" disabled={!session.selectedAnswer} onClick={onNext}>
            {session.currentIndex + 1 === session.questions.length
              ? resultMode === 'evaluation'
                ? 'Finalizar evaluación'
                : 'Finalizar'
              : 'Siguiente'}
          </button>
        </div>
      )}

      {session.isFinished && session.result && <ResultPanel result={session.result} mode={resultMode} />}
    </section>
  );
}

function ResultPanel({ result, mode }) {
  return (
    <div className="result-panel result-enter">
      <div className="result-grid">
        <StatCard label="Total" value={result.totalQuestions} />
        <StatCard label="Aciertos" value={result.correct} />
        <StatCard label="Errores" value={result.errors} />
        <StatCard label="Porcentaje" value={`${result.percentage}%`} />
      </div>

      {result.difficultyDistribution && (
        <DifficultyDistributionPanel
          distribution={result.difficultyDistribution}
          warnings={result.distributionWarnings || []}
        />
      )}

      {result.articleMastery?.length > 0 && (
        <section className="panel-section compact-diagnostic">
          <p className="eyebrow">Semaforo de dominio actualizado</p>
          <div className="article-list">
            {result.articleMastery.map((article) => (
              <span className={`mastery-chip ${article.mastery.key}`} key={`${article.norma}-${article.article}`}>
                {article.article}: {article.correctRate}% · {article.mastery.label}
              </span>
            ))}
          </div>
        </section>
      )}

      {result.nextAction && <div className="recommendation-box">{result.nextAction}</div>}

      {mode === 'evaluation' && (
        <>
          <div className="recommendation-box">{result.recommendation}</div>
          <div>
            <h3>Artículos más fallados</h3>
            {result.mostFailedArticles.length === 0 ? (
              <p className="empty-state">No hubo artículos fallados.</p>
            ) : (
              <div className="article-list">
                {result.mostFailedArticles.map((article) => (
                  <span key={article.article}>
                    {article.article}: {article.count}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3>Preguntas acertadas</h3>
            <div className="simple-list">
              {result.correctQuestions.map((question) => (
                <p key={question.Pregunta}>
                  {question.Pregunta} <strong>({question.Articulo})</strong>
                </p>
              ))}
            </div>
          </div>
        </>
      )}

      <div>
        <h3>Preguntas falladas</h3>
        {result.failedQuestions.length === 0 ? (
          <p className="empty-state">No hubo preguntas falladas en este intento.</p>
        ) : (
          <div className="failed-list">
            {result.failedQuestions.map((question) => (
              <article className="failed-item" key={question.Pregunta}>
                <h4>{question.Pregunta}</h4>
                <p>
                  Respondiste {question.RespuestaUsuario}. Correcta: {question.RespuestaCorrecta}.
                </p>
                <p>
                  <strong>Artículo relacionado:</strong> {question.Articulo}
                </p>
                <p>
                  <strong>Transcripción literal:</strong> {question['Transcripcion literal']}
                </p>
                <p>
                  <strong>Justificación:</strong> {question.Justificacion}
                </p>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function DifficultyDistributionPanel({ distribution, warnings = [] }) {
  const entries = Object.entries(distribution);

  if (!entries.length) {
    return null;
  }

  return (
    <section className="difficulty-panel">
      <div>
        <p className="eyebrow">Distribución usada</p>
        <h3>Dificultad por Subnivel</h3>
      </div>
      <div className="difficulty-chips">
        {entries.map(([sublevel, count]) => (
          <span key={sublevel}>
            {sublevel.replace('subnivel', 'Subnivel ')}: <strong>{count}</strong>
          </span>
        ))}
      </div>
      {warnings.length > 0 && (
        <div className="distribution-warning">
          {warnings.map((warning) => (
            <span key={warning}>{warning}</span>
          ))}
        </div>
      )}
    </section>
  );
}

export default App;

