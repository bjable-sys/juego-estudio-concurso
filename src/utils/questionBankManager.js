import * as XLSX from 'xlsx';
import { REQUIRED_QUESTION_COLUMNS, validateQuestionsForImport } from './questionValidation.js';
import { storageService } from '../services/storageService.js';

export const QUESTION_BANK_COLUMNS = [
  ...REQUIRED_QUESTION_COLUMNS,
  'activo',
  'fechaCreacion',
  'fechaActualizacion',
];

export const QUESTION_IMPORT_HISTORY_KEY = 'legalQuizQuestionImportHistory';

export function isQuestionActive(question) {
  const value = String(question?.activo ?? 'true').trim().toLowerCase();
  return !['false', 'no', '0', 'inactivo', 'inactive'].includes(value);
}

export function normalizeActiveValue(value) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return true;
  }

  return isQuestionActive({ activo: value });
}

export function normalizeQuestionForBank(question, existingQuestion = null) {
  const now = new Date().toISOString();
  const normalized = REQUIRED_QUESTION_COLUMNS.reduce((item, column) => {
    item[column] = question[column] ?? '';
    return item;
  }, {});

  normalized.Subnivel = Number(normalized.Subnivel);
  normalized.Respuesta = String(normalized.Respuesta || '').trim().toUpperCase();
  normalized.activo = normalizeActiveValue(question.activo);
  normalized.fechaCreacion = question.fechaCreacion || existingQuestion?.fechaCreacion || now;
  normalized.fechaActualizacion = question.fechaActualizacion || now;
  return normalized;
}

export function normalizeImportedQuestionsForBank(questions = []) {
  return questions.map((question) => normalizeQuestionForBank(question, question));
}

export function getQuestionImportHistory() {
  return storageService.getQuestionImportHistory();
}

export function saveQuestionImportHistory(entry) {
  const history = getQuestionImportHistory();
  storageService.saveQuestionImportHistory([entry, ...history].slice(0, 50));
}

export function validateQuestionBankRows({ rows, headers, courses, existingQuestions = [], importedQuestions = [] }) {
  const validation = validateQuestionsForImport({
    rows,
    headers,
    courses,
    existingQuestions,
    importedQuestions,
  });
  const existingIds = new Set([...existingQuestions, ...importedQuestions].map((question) => question.id));
  const validQuestions = validation.validQuestions.map((question) => normalizeQuestionForBank(question));
  const newQuestions = validQuestions.filter((question) => !existingIds.has(question.id));
  const existingToUpdate = validQuestions.filter((question) => existingIds.has(question.id));
  const inactiveQuestions = validQuestions.filter((question) => !isQuestionActive(question));

  return {
    ...validation,
    validQuestions,
    newQuestions,
    existingToUpdate,
    inactiveQuestions,
  };
}

export function exportQuestionsToExcel({ questions, includeBase = true }) {
  const workbook = XLSX.utils.book_new();
  const rows = questions.map((question) => {
    const normalized = normalizeQuestionForBank(question, question);

    return QUESTION_BANK_COLUMNS.reduce((row, column) => {
      row[column] = column === 'activo' ? (isQuestionActive(normalized) ? 'TRUE' : 'FALSE') : normalized[column] ?? '';
      return row;
    }, {});
  });
  const sheet = XLSX.utils.json_to_sheet(rows, { header: QUESTION_BANK_COLUMNS });
  const date = new Date().toISOString().slice(0, 10);

  XLSX.utils.book_append_sheet(workbook, sheet, 'Preguntas');
  XLSX.writeFile(workbook, `banco-preguntas-${includeBase ? 'completo' : 'importadas'}-${date}.xlsx`);
}

function sameScope(question, scope) {
  if (!scope?.type || scope.type === 'all') {
    return true;
  }

  if (scope.type === 'course') {
    return question.cursoId === scope.courseId;
  }

  if (scope.type === 'level') {
    return question.cursoId === scope.courseId && question.nivelId === scope.levelId;
  }

  if (scope.type === 'challenge') {
    return (
      question.cursoId === scope.courseId &&
      question.nivelId === scope.levelId &&
      question.retoId === scope.challengeId
    );
  }

  return true;
}

export function estimateImportMode({ currentImportedQuestions, validQuestions, mode, scope }) {
  const currentIds = new Set(currentImportedQuestions.map((question) => question.id));
  const scopedCurrent = currentImportedQuestions.filter((question) => sameScope(question, scope));
  const scopedIncoming = validQuestions.filter((question) => sameScope(question, scope));
  const incoming = mode?.startsWith('replace-') ? scopedIncoming : validQuestions;

  return {
    newCount: incoming.filter((question) => !currentIds.has(question.id)).length,
    updateCount: incoming.filter((question) => currentIds.has(question.id)).length,
    omittedExistingCount: mode === 'add-new' ? incoming.filter((question) => currentIds.has(question.id)).length : 0,
    inactiveCount: incoming.filter((question) => !isQuestionActive(question)).length,
    deleteCount: mode?.startsWith('replace-') ? scopedCurrent.length : 0,
    affectedQuestions: incoming,
  };
}

export function applyQuestionImportMode({
  currentImportedQuestions,
  validQuestions,
  mode,
  scope = { type: 'all' },
  addMissingOnUpdate = true,
}) {
  const now = new Date().toISOString();
  const currentById = new Map(currentImportedQuestions.map((question) => [question.id, question]));
  let imported = 0;
  let updated = 0;
  let omitted = 0;
  let removed = 0;
  let candidates = validQuestions;

  if (mode?.startsWith('replace-')) {
    candidates = validQuestions.filter((question) => sameScope(question, scope));
    currentImportedQuestions.forEach((question) => {
      if (sameScope(question, scope)) {
        currentById.delete(question.id);
        removed += 1;
      }
    });
  }

  candidates.forEach((question) => {
    const existing = currentById.get(question.id);
    const normalized = normalizeQuestionForBank(
      {
        ...question,
        fechaActualizacion: now,
      },
      existing
    );

    if (mode === 'add-new' && existing) {
      omitted += 1;
      return;
    }

    if (mode === 'update-existing' && !existing && !addMissingOnUpdate) {
      omitted += 1;
      return;
    }

    if (existing) {
      updated += 1;
    } else {
      imported += 1;
    }

    currentById.set(question.id, normalized);
  });

  return {
    questions: [...currentById.values()],
    summary: {
      imported,
      updated,
      omitted,
      removed,
      inactive: candidates.filter((question) => !isQuestionActive(question)).length,
    },
  };
}

export function deleteQuestionsByScope({ currentImportedQuestions, scope }) {
  return currentImportedQuestions.filter((question) => !sameScope(question, scope));
}

export function upsertQuestion({ currentImportedQuestions, question }) {
  const currentById = new Map(currentImportedQuestions.map((item) => [item.id, item]));
  const existing = currentById.get(question.id);

  currentById.set(question.id, normalizeQuestionForBank(question, existing));
  return [...currentById.values()];
}

export function deleteQuestionById({ currentImportedQuestions, questionId }) {
  return currentImportedQuestions.filter((question) => question.id !== questionId);
}
