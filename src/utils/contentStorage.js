import { storageService } from '../services/storageService.js';

function normalizeChallenge(challenge) {
  return {
    ...challenge,
    nombre: challenge.nombre || challenge.title || '',
    title: challenge.title || challenge.nombre || '',
    descripcion: challenge.descripcion || challenge.summary || '',
    summary: challenge.summary || challenge.descripcion || '',
    articulos: challenge.articulos || challenge.articles || [],
    articles: challenge.articles || challenge.articulos || [],
    materiales: challenge.materiales || [],
    orden: Number(challenge.orden || 0),
  };
}

function normalizeLevel(level) {
  const challenges = (level.challenges || level.modules || []).map(normalizeChallenge);

  return {
    ...level,
    nombre: level.nombre || level.title || '',
    title: level.title || level.nombre || '',
    descripcion: level.descripcion || level.description || '',
    description: level.description || level.descripcion || '',
    materiales: level.materiales || [],
    orden: Number(level.orden || 0),
    challenges,
    modules: challenges,
  };
}

export function normalizeCourses(courses) {
  return courses.map((course) => {
    const levels = (course.levels || course.sections || []).map(normalizeLevel);

    return {
      ...course,
      nombre: course.nombre || course.title || '',
      title: course.title || course.nombre || '',
      descripcion: course.descripcion || course.description || '',
      description: course.description || course.descripcion || '',
      materiales: course.materiales || [],
      levels,
      sections: levels.map((level) => ({
        ...level,
        modules: level.challenges,
      })),
    };
  });
}

export function getCustomCourses() {
  const storedCourses = storageService.getCustomCourses();
  return Array.isArray(storedCourses) ? normalizeCourses(storedCourses) : null;
}

export function getActiveCourses(baseCourses) {
  return getCustomCourses() || normalizeCourses(baseCourses);
}

export function saveCustomCourses(courses) {
  const normalizedCourses = normalizeCourses(courses);
  storageService.saveCustomCourses(normalizedCourses);
  return normalizedCourses;
}

export function clearCustomCourses() {
  storageService.clearCustomCourses();
}

export function hasCustomCourses() {
  return Boolean(getCustomCourses());
}
