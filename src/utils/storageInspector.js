import { STORAGE_KEYS, storageService } from '../services/storageService.js';

const APP_STORAGE_KEYS = STORAGE_KEYS;

function countMaterialsInCourses(courses = []) {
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

export { APP_STORAGE_KEYS };

export function inspectAppStorage() {
  const customCourses = storageService.getCustomCourses() || [];
  const importedQuestions = storageService.getImportedQuestions();
  const users = storageService.getUsers();
  const progress = storageService.getProgress();
  const { soundEnabled } = storageService.getSettings();
  const activeUser = storageService.getActiveUser();
  const approximateBytes = storageService.getStorageSize();

  return {
    customCoursesCount: Array.isArray(customCourses) ? customCourses.length : 0,
    importedQuestionsCount: Array.isArray(importedQuestions) ? importedQuestions.length : 0,
    usersCount: Array.isArray(users) ? users.length : 0,
    attemptsCount: countAttempts(progress),
    materialsCount: Array.isArray(customCourses) ? countMaterialsInCourses(customCourses) : 0,
    soundEnabled,
    activeUser,
    approximateBytes,
    approximateKb: Math.round((approximateBytes / 1024) * 10) / 10,
  };
}
