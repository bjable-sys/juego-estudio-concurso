import { inspectAppStorage } from './storageInspector.js';
import { storageService } from '../services/storageService.js';

const APP_ID = 'JuegoConcursoDIANv3';
const SCHEMA_VERSION = 1;

function normalizeDateStamp(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function getCurrentData() {
  return storageService.exportAllData();
}

function countMaterials(courses = []) {
  return courses.reduce((total, course) => {
    const courseMaterials = course.materiales?.length || 0;
    const levelMaterials = (course.levels || course.sections || []).reduce((levelTotal, level) => {
      const challengeMaterials = (level.challenges || level.modules || []).reduce(
        (challengeTotal, challenge) => challengeTotal + (challenge.materiales?.length || 0),
        0
      );

      return levelTotal + (level.materiales?.length || 0) + challengeMaterials;
    }, 0);

    return total + courseMaterials + levelMaterials;
  }, 0);
}

function countAttempts(progress = {}) {
  return Object.values(progress).reduce((total, userProgress) => total + (userProgress.history?.length || 0), 0);
}

function summarizeData(data = {}) {
  return {
    courses: Array.isArray(data.customCourses) ? data.customCourses.length : 0,
    questions: data.importedQuestions?.length || 0,
    users: data.users?.length || 0,
    attempts: countAttempts(data.progress),
    materials: Array.isArray(data.customCourses) ? countMaterials(data.customCourses) : 0,
  };
}

function createBackupEnvelope({ backupType, data }) {
  return {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    backupType,
    summary: summarizeData(data),
    data,
  };
}

function filterProgressForUser(progress, userName) {
  return userName && progress[userName] ? { [userName]: progress[userName] } : {};
}

function filterProgressForCourse(progress, userName, courseId) {
  const userProgress = progress[userName];

  if (!userProgress || !courseId) {
    return {};
  }

  const courseProgress = userProgress.courses?.[courseId];
  const courseHistory = (userProgress.history || []).filter((item) => item.courseId === courseId);

  return {
    [userName]: {
      ...userProgress,
      history: courseHistory,
      courses: courseProgress ? { [courseId]: courseProgress } : {},
    },
  };
}

export function createBackup({ type = 'complete', userName = '', courseId = '' } = {}) {
  const current = getCurrentData();
  let data = {};

  if (type === 'complete') {
    data = current;
  }

  if (type === 'structure') {
    data = { customCourses: current.customCourses };
  }

  if (type === 'questions') {
    data = { importedQuestions: current.importedQuestions };
  }

  if (type === 'progress') {
    data = {
      users: current.users,
      activeUser: current.activeUser,
      progress: current.progress,
    };
  }

  if (type === 'user-progress') {
    data = {
      users: userName ? [userName] : [],
      activeUser: userName,
      progress: filterProgressForUser(current.progress, userName),
    };
  }

  if (type === 'course-progress') {
    data = {
      users: userName ? [userName] : [],
      activeUser: userName,
      progress: filterProgressForCourse(current.progress, userName, courseId),
      courseId,
    };
  }

  return createBackupEnvelope({ backupType: type, data });
}

export function downloadBackup(backup, filenamePrefix = 'respaldo-juego-estudio') {
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = `${filenamePrefix}-${normalizeDateStamp()}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export async function readBackupFile(file) {
  const text = await file.text();
  return validateBackupText(text);
}

export function validateBackupText(text) {
  try {
    const backup = JSON.parse(text);
    return validateBackup(backup);
  } catch {
    return {
      valid: false,
      backup: null,
      errors: ['El archivo no contiene JSON valido.'],
      preview: null,
      conflicts: [],
    };
  }
}

export function validateBackup(backup) {
  const errors = [];

  if (!backup || typeof backup !== 'object') {
    errors.push('El respaldo no tiene una estructura valida.');
  }

  if (backup?.app !== APP_ID) {
    errors.push('El archivo no parece pertenecer a esta app.');
  }

  if (!backup?.schemaVersion) {
    errors.push('El respaldo no incluye version de esquema.');
  }

  if (!backup?.backupType) {
    errors.push('El respaldo no indica el tipo de respaldo.');
  }

  if (!backup?.data || typeof backup.data !== 'object') {
    errors.push('El respaldo no contiene datos restaurables.');
  }

  const data = backup?.data || {};
  const hasKnownData = [
    'customCourses',
    'importedQuestions',
    'questionImportHistory',
    'users',
    'activeUser',
    'progress',
    'settings',
  ].some((key) => Object.prototype.hasOwnProperty.call(data, key));

  if (backup?.data && !hasKnownData) {
    errors.push('No se encontraron bloques de datos reconocidos por la app.');
  }

  return {
    valid: errors.length === 0,
    backup,
    errors,
    preview: errors.length ? null : buildBackupPreview(backup),
    conflicts: errors.length ? [] : detectBackupConflicts(backup),
  };
}

export function buildBackupPreview(backup) {
  return {
    exportedAt: backup.exportedAt || '',
    backupType: backup.backupType || '',
    schemaVersion: backup.schemaVersion || '',
    ...summarizeData(backup.data || {}),
  };
}

function getIdConflicts(currentItems = [], backupItems = []) {
  const currentIds = new Set(currentItems.map((item) => item.id).filter(Boolean));
  return backupItems.filter((item) => currentIds.has(item.id)).map((item) => item.id);
}

function attemptKey(attempt = {}) {
  const questionIds = (attempt.answers || [])
    .map((answer) => answer.id || answer.questionId || answer.Pregunta)
    .join('|');

  return [
    attempt.id || '',
    attempt.usuario || '',
    attempt.completedAt || attempt.fecha || '',
    attempt.type || attempt.tipo || '',
    questionIds,
  ].join('::');
}

function collectAttemptKeys(progress = {}) {
  const keys = new Set();

  Object.values(progress).forEach((userProgress) => {
    (userProgress.history || []).forEach((attempt) => keys.add(attemptKey(attempt)));
  });

  return keys;
}

export function detectBackupConflicts(backup) {
  const current = getCurrentData();
  const data = backup.data || {};
  const conflicts = [];
  const courseConflicts = getIdConflicts(current.customCourses || [], data.customCourses || []);
  const questionConflicts = getIdConflicts(current.importedQuestions, data.importedQuestions || []);
  const currentUsers = new Set(current.users.map((user) => user.toLowerCase()));
  const userConflicts = (data.users || []).filter((user) => currentUsers.has(String(user).toLowerCase()));
  const currentAttemptKeys = collectAttemptKeys(current.progress);
  const backupAttemptKeys = collectAttemptKeys(data.progress);
  const attemptConflicts = [...backupAttemptKeys].filter((key) => currentAttemptKeys.has(key));

  if (courseConflicts.length) {
    conflicts.push({ type: 'courses', ids: courseConflicts, message: `${courseConflicts.length} curso(s) con id repetido.` });
  }

  if (questionConflicts.length) {
    conflicts.push({ type: 'questions', ids: questionConflicts, message: `${questionConflicts.length} pregunta(s) con id repetido.` });
  }

  if (userConflicts.length) {
    conflicts.push({ type: 'users', ids: userConflicts, message: `${userConflicts.length} usuario(s) ya existen.` });
  }

  if (attemptConflicts.length) {
    conflicts.push({ type: 'attempts', ids: attemptConflicts, message: `${attemptConflicts.length} intento(s) posiblemente repetidos.` });
  }

  return conflicts;
}

function mergeById(currentItems = [], backupItems = [], conflictPolicy = 'keep-current') {
  const merged = new Map(currentItems.map((item) => [item.id, item]));

  backupItems.forEach((item) => {
    if (!item?.id) {
      return;
    }

    if (!merged.has(item.id) || conflictPolicy === 'replace-backup') {
      merged.set(item.id, item);
    }
  });

  return [...merged.values()];
}

function mergeUsers(currentUsers = [], backupUsers = []) {
  const nextUsers = [...currentUsers];
  const seen = new Set(currentUsers.map((user) => String(user).toLowerCase()));

  backupUsers.forEach((user) => {
    const key = String(user).toLowerCase();

    if (!seen.has(key)) {
      nextUsers.push(user);
      seen.add(key);
    }
  });

  return nextUsers;
}

function mergeAttempts(currentAttempts = [], backupAttempts = [], conflictPolicy = 'keep-current') {
  const merged = new Map(currentAttempts.map((attempt) => [attemptKey(attempt), attempt]));

  backupAttempts.forEach((attempt) => {
    const key = attemptKey(attempt);

    if (!merged.has(key) || conflictPolicy === 'replace-backup') {
      merged.set(key, attempt);
    }
  });

  return [...merged.values()];
}

function mergeProgress(currentProgress = {}, backupProgress = {}, conflictPolicy = 'keep-current') {
  const merged = { ...currentProgress };

  Object.entries(backupProgress).forEach(([userName, backupUserProgress]) => {
    const currentUserProgress = merged[userName];

    if (!currentUserProgress || conflictPolicy === 'replace-backup') {
      merged[userName] = backupUserProgress;
      return;
    }

    const nextCourses = { ...(currentUserProgress.courses || {}) };

    Object.entries(backupUserProgress.courses || {}).forEach(([courseId, backupCourseProgress]) => {
      const currentCourseProgress = nextCourses[courseId];

      if (!currentCourseProgress) {
        nextCourses[courseId] = backupCourseProgress;
        return;
      }

      nextCourses[courseId] = {
        ...currentCourseProgress,
        ...backupCourseProgress,
        modules: {
          ...(currentCourseProgress.modules || {}),
          ...(backupCourseProgress.modules || {}),
        },
        sections: {
          ...(currentCourseProgress.sections || {}),
          ...(backupCourseProgress.sections || {}),
        },
      };
    });

    merged[userName] = {
      ...currentUserProgress,
      ...backupUserProgress,
      courses: nextCourses,
      history: mergeAttempts(currentUserProgress.history || [], backupUserProgress.history || [], conflictPolicy),
    };
  });

  return merged;
}

function clearKnownStorage() {
  storageService.clearKnownData();
}

export function restoreBackup({ backup, mode = 'merge', conflictPolicy = 'keep-current' }) {
  const validation = validateBackup(backup);

  if (!validation.valid) {
    return {
      ok: false,
      messages: validation.errors,
      conflicts: [],
    };
  }

  const current = getCurrentData();
  const data = backup.data || {};

  if (mode === 'replace') {
    if (backup.backupType === 'complete') {
      clearKnownStorage();
    }

    if (Object.prototype.hasOwnProperty.call(data, 'customCourses')) {
      if (Array.isArray(data.customCourses)) {
        storageService.saveCustomCourses(data.customCourses);
      } else {
        storageService.clearCustomCourses();
      }
    }

    if (Object.prototype.hasOwnProperty.call(data, 'importedQuestions')) {
      storageService.saveImportedQuestions(data.importedQuestions || []);
    }

    if (Object.prototype.hasOwnProperty.call(data, 'questionImportHistory')) {
      storageService.saveQuestionImportHistory(data.questionImportHistory || []);
    }

    if (Object.prototype.hasOwnProperty.call(data, 'users')) {
      storageService.saveUsers(data.users || []);
    }

    if (Object.prototype.hasOwnProperty.call(data, 'activeUser')) {
      storageService.saveActiveUser(data.activeUser || '');
    }

    if (Object.prototype.hasOwnProperty.call(data, 'progress')) {
      storageService.saveProgress(data.progress || {});
    }

    if (Object.prototype.hasOwnProperty.call(data, 'settings')) {
      storageService.saveSettings({ soundEnabled: Boolean(data.settings?.soundEnabled) });
    }

    return {
      ok: true,
      messages: ['Respaldo restaurado reemplazando los datos incluidos.'],
      conflicts: validation.conflicts,
    };
  }

  if (Object.prototype.hasOwnProperty.call(data, 'customCourses') && Array.isArray(data.customCourses)) {
    storageService.saveCustomCourses(mergeById(current.customCourses || [], data.customCourses, conflictPolicy));
  }

  if (Object.prototype.hasOwnProperty.call(data, 'importedQuestions')) {
    storageService.saveImportedQuestions(
      mergeById(current.importedQuestions, data.importedQuestions || [], conflictPolicy)
    );
  }

  if (Object.prototype.hasOwnProperty.call(data, 'questionImportHistory')) {
    storageService.saveQuestionImportHistory([
      ...(data.questionImportHistory || []),
      ...(current.questionImportHistory || []),
    ].slice(0, 100));
  }

  if (Object.prototype.hasOwnProperty.call(data, 'users')) {
    storageService.saveUsers(mergeUsers(current.users, data.users || []));
  }

  if (Object.prototype.hasOwnProperty.call(data, 'progress')) {
    storageService.saveProgress(mergeProgress(current.progress, data.progress || {}, conflictPolicy));
  }

  if (Object.prototype.hasOwnProperty.call(data, 'settings')) {
    storageService.saveSettings({ soundEnabled: Boolean(data.settings?.soundEnabled) });
  }

  return {
    ok: true,
    messages: ['Respaldo fusionado con los datos actuales.'],
    conflicts: validation.conflicts,
  };
}

export function resetDataSlice({ slice, userName = '', courseId = '' }) {
  if (slice === 'questions') {
    storageService.clearImportedQuestions();
    return 'Preguntas importadas eliminadas.';
  }

  if (slice === 'custom-structure') {
    storageService.clearCustomCourses();
    return 'Estructura personalizada eliminada. Se usara la estructura inicial.';
  }

  if (slice === 'app-initial') {
    clearKnownStorage();
    return 'La app fue restablecida a datos iniciales.';
  }

  const progress = storageService.getProgress();

  if (slice === 'user-account' && userName) {
    if (String(userName).toLowerCase() === 'admin') {
      return 'El usuario admin no se puede eliminar.';
    }

    const users = storageService.getUsers();
    const nextUsers = users.filter((user) => String(user).toLowerCase() !== String(userName).toLowerCase());
    const activeUser = storageService.getActiveUser();

    delete progress[userName];
    storageService.saveUsers(nextUsers);
    storageService.saveProgress(progress);

    if (String(activeUser).toLowerCase() === String(userName).toLowerCase()) {
      storageService.clearActiveUser();
    }

    return `Usuario ${userName} eliminado junto con su progreso e historial.`;
  }

  if (slice === 'user-progress' && userName) {
    delete progress[userName];
    storageService.saveProgress(progress);
    return `Progreso eliminado para ${userName}.`;
  }

  if (slice === 'course-progress' && userName && courseId) {
    const userProgress = progress[userName];

    if (userProgress?.courses) {
      delete userProgress.courses[courseId];
      userProgress.history = (userProgress.history || []).filter((item) => item.courseId !== courseId);
      progress[userName] = userProgress;
      storageService.saveProgress(progress);
    }

    return `Progreso del curso ${courseId} eliminado para ${userName}.`;
  }

  return 'No se encontraron datos para eliminar.';
}

export { APP_ID, SCHEMA_VERSION, inspectAppStorage };
