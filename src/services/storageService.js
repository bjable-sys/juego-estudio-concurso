export const STORAGE_KEYS = {
  customCourses: 'legalQuizCustomCourses',
  importedQuestions: 'legalQuizImportedQuestions',
  questionImportHistory: 'legalQuizQuestionImportHistory',
  users: 'legalQuizUsers',
  activeUser: 'legalQuizActiveUser',
  progress: 'legalQuizProgress',
  soundEnabled: 'legalQuizSoundEnabled',
};

const KNOWN_KEYS = Object.values(STORAGE_KEYS);

function readText(key, fallback = '') {
  return localStorage.getItem(key) ?? fallback;
}

function writeText(key, value) {
  localStorage.setItem(key, String(value ?? ''));
}

function readJson(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function removeData(key) {
  localStorage.removeItem(key);
}

function clearKnownData() {
  KNOWN_KEYS.forEach((key) => removeData(key));
}

function getUsers() {
  return readJson(STORAGE_KEYS.users, []);
}

function saveUsers(users) {
  writeJson(STORAGE_KEYS.users, users);
}

function getActiveUser() {
  return readText(STORAGE_KEYS.activeUser, '');
}

function saveActiveUser(userName) {
  writeText(STORAGE_KEYS.activeUser, userName);
}

function clearActiveUser() {
  removeData(STORAGE_KEYS.activeUser);
}

function getProgress() {
  return readJson(STORAGE_KEYS.progress, {});
}

function saveProgress(progress) {
  writeJson(STORAGE_KEYS.progress, progress);
}

function getUserProgress(userId) {
  return getProgress()[userId] || null;
}

function saveUserProgress(userId, progress) {
  const allProgress = getProgress();
  saveProgress({
    ...allProgress,
    [userId]: progress,
  });
}

function getAttempts(userId) {
  return getUserProgress(userId)?.history || [];
}

function saveAttempt(userId, attempt) {
  const userProgress = getUserProgress(userId) || { courses: {}, history: [] };
  saveUserProgress(userId, {
    ...userProgress,
    history: [...(userProgress.history || []), attempt],
  });
}

function getCustomCourses() {
  return readJson(STORAGE_KEYS.customCourses, null);
}

function saveCustomCourses(courses) {
  writeJson(STORAGE_KEYS.customCourses, courses);
}

function getCourses() {
  return getCustomCourses();
}

function saveCourses(courses) {
  saveCustomCourses(courses);
}

function clearCustomCourses() {
  removeData(STORAGE_KEYS.customCourses);
}

function getImportedQuestions() {
  return readJson(STORAGE_KEYS.importedQuestions, []);
}

function saveImportedQuestions(questions) {
  writeJson(STORAGE_KEYS.importedQuestions, questions);
}

function clearImportedQuestions() {
  removeData(STORAGE_KEYS.importedQuestions);
}

function getQuestionImportHistory() {
  return readJson(STORAGE_KEYS.questionImportHistory, []);
}

function saveQuestionImportHistory(history) {
  writeJson(STORAGE_KEYS.questionImportHistory, history);
}

function getSettings() {
  return {
    soundEnabled: readText(STORAGE_KEYS.soundEnabled, 'false') === 'true',
  };
}

function saveSettings(settings) {
  if (Object.prototype.hasOwnProperty.call(settings, 'soundEnabled')) {
    writeText(STORAGE_KEYS.soundEnabled, Boolean(settings.soundEnabled));
  }
}

function exportAllData() {
  return {
    customCourses: getCustomCourses(),
    importedQuestions: getImportedQuestions(),
    questionImportHistory: getQuestionImportHistory(),
    users: getUsers(),
    activeUser: getActiveUser(),
    progress: getProgress(),
    settings: getSettings(),
  };
}

function importAllData(data = {}) {
  if (Object.prototype.hasOwnProperty.call(data, 'customCourses')) {
    if (Array.isArray(data.customCourses)) {
      saveCustomCourses(data.customCourses);
    } else {
      clearCustomCourses();
    }
  }

  if (Object.prototype.hasOwnProperty.call(data, 'importedQuestions')) {
    saveImportedQuestions(data.importedQuestions || []);
  }

  if (Object.prototype.hasOwnProperty.call(data, 'questionImportHistory')) {
    saveQuestionImportHistory(data.questionImportHistory || []);
  }

  if (Object.prototype.hasOwnProperty.call(data, 'users')) {
    saveUsers(data.users || []);
  }

  if (Object.prototype.hasOwnProperty.call(data, 'activeUser')) {
    saveActiveUser(data.activeUser || '');
  }

  if (Object.prototype.hasOwnProperty.call(data, 'progress')) {
    saveProgress(data.progress || {});
  }

  if (Object.prototype.hasOwnProperty.call(data, 'settings')) {
    saveSettings(data.settings || {});
  }
}

function getStorageSize(keys = KNOWN_KEYS) {
  return keys.reduce((total, key) => {
    const value = localStorage.getItem(key);
    return total + (value ? new Blob([value]).size : 0);
  }, 0);
}

// Future migration point:
// Replace this localStorage implementation with Firebase, Supabase or another
// repository adapter while keeping the public storageService API stable.
export const storageService = {
  keys: STORAGE_KEYS,
  knownKeys: KNOWN_KEYS,
  readText,
  writeText,
  readJson,
  writeJson,
  removeData,
  clearKnownData,
  getUsers,
  saveUsers,
  getActiveUser,
  saveActiveUser,
  clearActiveUser,
  getProgress,
  saveProgress,
  getUserProgress,
  saveUserProgress,
  getAttempts,
  saveAttempt,
  getCustomCourses,
  saveCustomCourses,
  getCourses,
  saveCourses,
  clearCustomCourses,
  getImportedQuestions,
  saveImportedQuestions,
  clearImportedQuestions,
  getQuestionImportHistory,
  saveQuestionImportHistory,
  getSettings,
  saveSettings,
  exportAllData,
  importAllData,
  getStorageSize,
};
