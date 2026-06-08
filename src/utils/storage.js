import { storageService } from '../services/storageService.js';

const ADMIN_USER = 'admin';

function challengeProgressKey(levelId, challengeId) {
  return levelId ? `${levelId}/${challengeId}` : challengeId;
}

function getModuleProgress(courseProgress, levelId, moduleId) {
  return (
    courseProgress?.modules?.[challengeProgressKey(levelId, moduleId)] ||
    courseProgress?.modules?.[moduleId]
  );
}

export function getUsers() {
  const users = storageService.getUsers();
  const hasAdmin = users.some((user) => String(user).toLowerCase() === ADMIN_USER);

  if (hasAdmin) {
    return users;
  }

  const nextUsers = [ADMIN_USER, ...users];
  storageService.saveUsers(nextUsers);
  return nextUsers;
}

export function saveUser(name) {
  const cleanName = name.trim();

  if (!cleanName) {
    return getUsers();
  }

  const users = getUsers();
  const exists = users.some((user) => user.toLowerCase() === cleanName.toLowerCase());
  const nextUsers = exists ? users : [...users, cleanName];

  storageService.saveUsers(nextUsers);
  storageService.saveActiveUser(cleanName);

  return nextUsers;
}

export function getActiveUser() {
  return storageService.getActiveUser();
}

export function setActiveUser(name) {
  storageService.saveActiveUser(name);
}

export function getProgress() {
  return storageService.getProgress();
}

export function ensureUserProgress(userName, courses) {
  if (!userName) {
    return {};
  }

  const allProgress = getProgress();
  const userProgress = allProgress[userName] || { courses: {} };

  courses.forEach((course) => {
    if (!userProgress.courses[course.id]) {
      userProgress.courses[course.id] = {
        status: 'not-started',
        modules: {},
        sections: {},
      };
    }

    if (!userProgress.courses[course.id].sections) {
      userProgress.courses[course.id].sections = {};
    }

    course.sections.forEach((section) => {
      if (!userProgress.courses[course.id].sections[section.id]) {
        userProgress.courses[course.id].sections[section.id] = {
          status: 'pending',
          attempts: [],
        };
      }

      section.modules.forEach((module) => {
        const moduleKey = challengeProgressKey(section.id, module.id);

        if (!userProgress.courses[course.id].modules[moduleKey]) {
          userProgress.courses[course.id].modules[moduleKey] = {
            status: 'pending',
            attempts: [],
          };
        }

        if (typeof userProgress.courses[course.id].modules[moduleKey] === 'string') {
          userProgress.courses[course.id].modules[moduleKey] = {
            status: userProgress.courses[course.id].modules[moduleKey],
            attempts: [],
          };
        }
      });
    });
  });

  const nextProgress = {
    ...allProgress,
    [userName]: userProgress,
  };

  storageService.saveProgress(nextProgress);
  return userProgress;
}

export function saveMiniQuizAttempt(userName, courseId, moduleId, attempt) {
  const allProgress = getProgress();
  const userProgress = allProgress[userName] || { courses: {}, history: [] };
  const courseProgress = userProgress.courses[courseId] || {
    status: 'in-progress',
    modules: {},
    sections: {},
  };
  const moduleKey = challengeProgressKey(attempt.sectionId, moduleId);
  const moduleProgress = courseProgress.modules[moduleKey] || {
    status: 'pending',
    attempts: [],
  };
  const completedAt = new Date().toISOString();

  const nextAttempt = {
    ...attempt,
    type: attempt.type || 'Quiz de reto',
    completedAt,
  };
  const attemptType = attempt.type || 'Quiz de reto';

  const historyItem = {
    usuario: userName,
    courseId,
    sectionId: attempt.sectionId || '',
    nivelId: attempt.sectionId || '',
    moduleId,
    curso: attempt.courseTitle || courseId,
    seccion: attempt.sectionTitle || '',
    modulo: attempt.moduleTitle || moduleId,
    nivel: attempt.sectionTitle || '',
    reto: attempt.moduleTitle || moduleId,
    fecha: completedAt,
    tipo: attemptType,
    numeroPreguntas: attempt.totalQuestions,
    aciertos: attempt.correct,
    errores: attempt.errors,
    porcentaje: attempt.percentage,
    articulosFallados: attempt.failedQuestions?.map((question) => question.Articulo) || [],
    failedQuestions: attempt.failedQuestions || [],
    answers: attempt.answers || [],
    difficultyDistribution: attempt.difficultyDistribution || {},
    distributionWarnings: attempt.distributionWarnings || [],
  };

  const nextModuleProgress = {
    ...moduleProgress,
    status: 'quiz-completed',
    attempts: [...(moduleProgress.attempts || []), nextAttempt],
  };

  const nextUserProgress = {
    ...userProgress,
    history: [...(userProgress.history || []), historyItem],
    courses: {
      ...userProgress.courses,
      [courseId]: {
        ...courseProgress,
        status: 'in-progress',
        modules: {
          ...courseProgress.modules,
          [moduleKey]: nextModuleProgress,
        },
      },
    },
  };

  const nextProgress = {
    ...allProgress,
    [userName]: nextUserProgress,
  };

  storageService.saveProgress(nextProgress);
  return nextUserProgress;
}

export function saveSectionEvaluationAttempt(userName, course, section, attempt) {
  const allProgress = getProgress();
  const userProgress = allProgress[userName] || { courses: {}, history: [] };
  const courseProgress = userProgress.courses[course.id] || {
    status: 'in-progress',
    modules: {},
    sections: {},
  };
  const sectionProgress = courseProgress.sections?.[section.id] || {
    status: 'pending',
    attempts: [],
  };
  const completedAt = new Date().toISOString();
  const articlesFailed = attempt.failedQuestions.map((question) => question.Articulo);

  const nextAttempt = {
    ...attempt,
    courseTitle: course.title,
    sectionTitle: section.title,
    type: 'Evaluación de Jefe de nivel',
    completedAt,
  };

  const historyItem = {
    usuario: userName,
    courseId: course.id,
    sectionId: section.id,
    curso: course.title,
    seccion: section.title,
    nivel: section.title,
    fecha: completedAt,
    tipo: 'Evaluación de Jefe de nivel',
    numeroPreguntas: attempt.totalQuestions,
    aciertos: attempt.correct,
    errores: attempt.errors,
    porcentaje: attempt.percentage,
    articulosFallados: articlesFailed,
    failedQuestions: attempt.failedQuestions || [],
    answers: attempt.answers || [],
    difficultyDistribution: attempt.difficultyDistribution || {},
    distributionWarnings: attempt.distributionWarnings || [],
  };

  const nextUserProgress = {
    ...userProgress,
    history: [...(userProgress.history || []), historyItem],
    courses: {
      ...userProgress.courses,
      [course.id]: {
        ...courseProgress,
        status: 'in-progress',
        sections: {
          ...(courseProgress.sections || {}),
          [section.id]: {
            ...sectionProgress,
            status: 'evaluation-completed',
            attempts: [...(sectionProgress.attempts || []), nextAttempt],
          },
        },
      },
    },
  };

  const nextProgress = {
    ...allProgress,
    [userName]: nextUserProgress,
  };

  storageService.saveProgress(nextProgress);
  return nextUserProgress;
}

export function saveSimulationAttempt(userName, course, attempt) {
  const allProgress = getProgress();
  const userProgress = allProgress[userName] || { courses: {}, history: [] };
  const courseProgress = userProgress.courses[course.id] || {
    status: 'in-progress',
    modules: {},
    sections: {},
  };
  const completedAt = new Date().toISOString();
  const historyItem = {
    usuario: userName,
    courseId: course.id,
    sectionId: '',
    curso: course.title,
    seccion: attempt.levelTitles?.join(', ') || 'Varios niveles',
    nivel: attempt.levelTitles?.join(', ') || 'Varios niveles',
    fecha: completedAt,
    tipo: 'simulacro',
    numeroPreguntas: attempt.totalQuestions,
    aciertos: attempt.correct,
    errores: attempt.errors,
    sinResponder: attempt.unanswered,
    porcentaje: attempt.percentage,
    articulosFallados: attempt.failedQuestions?.map((question) => question.Articulo) || [],
    failedQuestions: attempt.failedQuestions || [],
    answers: attempt.answers || [],
    questionsUsed: attempt.questionsUsed || [],
    includedLevelIds: attempt.includedLevelIds || [],
    difficultyDistribution: attempt.difficultyDistribution || {},
    distributionWarnings: attempt.distributionWarnings || [],
    timeUsedSeconds: attempt.timeUsedSeconds || 0,
    diagnostic: attempt.diagnostic || {},
  };

  const nextUserProgress = {
    ...userProgress,
    history: [...(userProgress.history || []), historyItem],
    courses: {
      ...userProgress.courses,
      [course.id]: {
        ...courseProgress,
        status: 'in-progress',
        simulationAttempts: [...(courseProgress.simulationAttempts || []), {
          ...attempt,
          courseTitle: course.title,
          type: 'simulacro',
          completedAt,
        }],
      },
    },
  };

  const nextProgress = {
    ...allProgress,
    [userName]: nextUserProgress,
  };

  storageService.saveProgress(nextProgress);
  return nextUserProgress;
}

function buildModuleHistoryItem(userName, course, section, module, attempt, index) {
  return {
    usuario: userName,
    courseId: course.id,
    sectionId: section.id,
    moduleId: module.id,
    curso: course.title,
    seccion: section.title,
    modulo: module.title,
    nivel: section.title,
    reto: module.title,
    fecha: attempt.completedAt || new Date().toISOString(),
    tipo: 'Quiz de reto',
    numeroPreguntas: attempt.totalQuestions || attempt.answers?.length || 0,
    aciertos: attempt.correct || 0,
    errores: attempt.errors || 0,
    porcentaje: attempt.percentage || 0,
    articulosFallados: attempt.failedQuestions?.map((question) => question.Articulo) || [],
    failedQuestions: attempt.failedQuestions || [],
    answers: attempt.answers || [],
    difficultyDistribution: attempt.difficultyDistribution || {},
    distributionWarnings: attempt.distributionWarnings || [],
    archivedFromModuleReset: true,
    archiveIndex: index,
  };
}

export function resetModuleVisibleProgress(userName, course, section, module) {
  const allProgress = getProgress();
  const userProgress = allProgress[userName];

  const moduleKey = challengeProgressKey(section.id, module.id);

  const existingModuleProgress = getModuleProgress(userProgress?.courses?.[course.id], section.id, module.id);

  if (!existingModuleProgress) {
    return userProgress || {};
  }

  const courseProgress = userProgress.courses[course.id];
  const moduleProgress = existingModuleProgress;
  const existingHistory = userProgress.history || [];
  const archivedAttempts = (moduleProgress.attempts || []).map((attempt, index) =>
    buildModuleHistoryItem(userName, course, section, module, attempt, index)
  );
  const nextHistory = [...existingHistory];

  archivedAttempts.forEach((item) => {
    const exists = nextHistory.some(
      (historyItem) =>
        historyItem.tipo === item.tipo &&
        historyItem.fecha === item.fecha &&
        (historyItem.moduleId === item.moduleId || historyItem.modulo === item.modulo)
    );

    if (!exists) {
      nextHistory.push(item);
    }
  });

  const nextModules = {
    ...courseProgress.modules,
    [moduleKey]: {
      status: 'pending',
      attempts: [],
    },
  };

  if (courseProgress.modules[module.id]) {
    nextModules[module.id] = {
      status: 'pending',
      attempts: [],
    };
  }

  const nextUserProgress = {
    ...userProgress,
    history: nextHistory,
    courses: {
      ...userProgress.courses,
      [course.id]: {
        ...courseProgress,
        modules: nextModules,
      },
    },
  };

  const nextProgress = {
    ...allProgress,
    [userName]: nextUserProgress,
  };

  storageService.saveProgress(nextProgress);
  return nextUserProgress;
}

export function deleteModuleHistory(userName, courseId, moduleId, moduleTitle, levelId = '') {
  const allProgress = getProgress();
  const userProgress = allProgress[userName];

  if (!userProgress) {
    return {};
  }

  const courseProgress = userProgress.courses?.[courseId];
  const nextCourses = { ...(userProgress.courses || {}) };
  const moduleKey = challengeProgressKey(levelId, moduleId);

  if (courseProgress?.modules?.[moduleKey] || courseProgress?.modules?.[moduleId]) {
    const nextModules = {
      ...courseProgress.modules,
      [moduleKey]: {
        status: 'pending',
        attempts: [],
      },
    };

    if (courseProgress.modules[moduleId]) {
      nextModules[moduleId] = {
        status: 'pending',
        attempts: [],
      };
    }

    nextCourses[courseId] = {
      ...courseProgress,
      modules: nextModules,
    };
  }

  const nextUserProgress = {
    ...userProgress,
    history: (userProgress.history || []).filter(
      (item) =>
        !(
          (item.tipo === 'Quiz de reto' || item.tipo === 'mini quiz') &&
          (item.moduleId === moduleId || item.modulo === moduleTitle) &&
          (!levelId || item.sectionId === levelId || item.nivelId === levelId || item.nivel === undefined)
        )
    ),
    courses: nextCourses,
  };

  const nextProgress = {
    ...allProgress,
    [userName]: nextUserProgress,
  };

  storageService.saveProgress(nextProgress);
  return nextUserProgress;
}

export function resetUserProgress(userName) {
  const allProgress = getProgress();
  const nextProgress = { ...allProgress };

  delete nextProgress[userName];
  storageService.saveProgress(nextProgress);

  return {};
}
