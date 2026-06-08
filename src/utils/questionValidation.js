import { storageService } from '../services/storageService.js';

export const REQUIRED_QUESTION_COLUMNS = [
  'id',
  'cursoId',
  'nivelId',
  'retoId',
  'Subnivel',
  'Tipo',
  'Norma',
  'Articulo',
  'Pregunta',
  'OpcionA',
  'OpcionB',
  'OpcionC',
  'Respuesta',
  'Transcripcion literal',
  'Justificacion',
];

export const OPTIONAL_QUESTION_COLUMNS = [
  'activo',
  'fechaCreacion',
  'fechaActualizacion',
];

export const IMPORTED_QUESTIONS_KEY = 'legalQuizImportedQuestions';

export function normalizeText(value) {
  return String(value ?? '').trim();
}

export function isEmptyRow(row) {
  return Object.values(row).every((value) => normalizeText(value) === '');
}

export function buildQuestionCatalog(courses) {
  const coursesById = new Map();

  courses.forEach((course) => {
    const levelsById = new Map();

    (course.levels || []).forEach((level) => {
      const challengesById = new Map();

      (level.challenges || []).forEach((challenge) => {
        challengesById.set(challenge.id, challenge);
      });

      levelsById.set(level.id, {
        level,
        challengesById,
      });
    });

    coursesById.set(course.id, {
      course,
      levelsById,
    });
  });

  return { coursesById };
}

export function validateColumns(headers) {
  return REQUIRED_QUESTION_COLUMNS.filter((column) => !headers.includes(column)).map((column) => ({
    rowNumber: null,
    id: '',
    field: column,
    description: `Falta la columna obligatoria "${column}".`,
    type: 'missing-column',
  }));
}

export function normalizeQuestionRow(row) {
  const question = REQUIRED_QUESTION_COLUMNS.reduce((item, column) => {
    item[column] = normalizeText(row[column]);
    return item;
  }, {});

  OPTIONAL_QUESTION_COLUMNS.forEach((column) => {
    if (Object.prototype.hasOwnProperty.call(row, column)) {
      question[column] = normalizeText(row[column]);
    }
  });

  question.Subnivel = Number(question.Subnivel);
  question.Respuesta = question.Respuesta.toUpperCase();
  return question;
}

export function validateQuestionRows(rows, courses) {
  const catalog = buildQuestionCatalog(courses);
  const seenIds = new Map();
  const errors = [];
  const warnings = [];
  const validQuestions = [];
  const invalidRows = new Set();
  const referenceErrors = {
    cursoIds: new Set(),
    nivelIds: new Set(),
    retoIds: new Set(),
  };

  rows.forEach(({ row, rowNumber }) => {
    const question = normalizeQuestionRow(row);
    const rowErrors = [];

    if (!question.id) {
      rowErrors.push(['id', 'id no puede estar vacío.']);
    }

    if (question.id && seenIds.has(question.id)) {
      rowErrors.push(['id', `id repetido. También aparece en la fila ${seenIds.get(question.id)}.`]);
    }

    if (question.id && !seenIds.has(question.id)) {
      seenIds.set(question.id, rowNumber);
    }

    [
      'cursoId',
      'nivelId',
      'retoId',
      'Norma',
      'Articulo',
      'Pregunta',
      'OpcionA',
      'OpcionB',
      'OpcionC',
      'Transcripcion literal',
      'Justificacion',
    ].forEach((field) => {
      if (!question[field]) {
        rowErrors.push([field, `${field} no puede estar vacío.`]);
      }
    });

    if (!question.Tipo) {
      warnings.push({
        rowNumber,
        id: question.id,
        field: 'Tipo',
        description:
          'Tipo está vacío. Es solo clasificatorio y no afecta si la pregunta aparece en quiz o evaluación.',
        type: 'empty-type',
      });
    }

    if (!Number.isInteger(question.Subnivel) || question.Subnivel < 1 || question.Subnivel > 5) {
      rowErrors.push(['Subnivel', 'Subnivel debe ser número entre 1 y 5.']);
    }

    if (!['A', 'B', 'C'].includes(question.Respuesta)) {
      rowErrors.push(['Respuesta', 'Respuesta debe ser A, B o C.']);
    }

    const courseEntry = catalog.coursesById.get(question.cursoId);
    const levelEntry = courseEntry?.levelsById.get(question.nivelId);
    const challengeEntry = levelEntry?.challengesById.get(question.retoId);

    if (question.cursoId && !courseEntry) {
      rowErrors.push(['cursoId', `cursoId inexistente: ${question.cursoId}.`]);
      referenceErrors.cursoIds.add(question.cursoId);
    }

    if (question.cursoId && question.nivelId && courseEntry && !levelEntry) {
      rowErrors.push(['nivelId', `nivelId inexistente dentro del curso ${question.cursoId}: ${question.nivelId}.`]);
      referenceErrors.nivelIds.add(question.nivelId);
    }

    if (question.cursoId && question.nivelId && question.retoId && levelEntry && !challengeEntry) {
      rowErrors.push(['retoId', `retoId inexistente en la ruta ${question.cursoId} / ${question.nivelId}: ${question.retoId}.`]);
      referenceErrors.retoIds.add(question.retoId);
    }

    if (rowErrors.length) {
      invalidRows.add(rowNumber);
      rowErrors.forEach(([field, description]) => {
        errors.push({
          rowNumber,
          id: question.id,
          field,
          description,
          type: field === 'id' && description.includes('repetido') ? 'duplicate-id' : 'row-error',
        });
      });
      return;
    }

    validQuestions.push(question);
  });

  return { validQuestions, errors, warnings, invalidRows, referenceErrors };
}

export function validateQuestionsForImport({ rows, headers, courses, existingQuestions = [], importedQuestions = [] }) {
  const columnErrors = validateColumns(headers);
  const nonEmptyRows = rows.filter(({ row }) => !isEmptyRow(row));
  const existingIds = new Set(existingQuestions.map((question) => question.id));
  const importedIds = new Set(importedQuestions.map((question) => question.id));

  if (columnErrors.length) {
    return {
      rowsRead: nonEmptyRows.length,
      validQuestions: [],
      invalidQuestions: [],
      errors: columnErrors,
      warnings: [],
      duplicatesCount: 0,
      missingReferencesCount: 0,
      previewRows: nonEmptyRows.slice(0, 5).map(({ row, rowNumber }) => ({ rowNumber, row })),
    };
  }

  const validation = validateQuestionRows(nonEmptyRows, courses);
  const warnings = [
    ...validation.warnings,
    ...validation.validQuestions
    .filter((question) => existingIds.has(question.id) || importedIds.has(question.id))
    .map((question) => ({
      rowNumber: nonEmptyRows.find(({ row }) => normalizeText(row.id) === question.id)?.rowNumber || null,
      id: question.id,
      field: 'id',
      description: `La pregunta "${question.id}" ya existe y será reemplazada solo si lo confirmas.`,
      type: 'existing-id',
    })),
  ];

  return {
    rowsRead: nonEmptyRows.length,
    validQuestions: validation.validQuestions,
    invalidQuestions: nonEmptyRows.filter(({ rowNumber }) => validation.invalidRows.has(rowNumber)),
    errors: validation.errors,
    warnings,
    duplicatesCount: validation.errors.filter((error) => error.type === 'duplicate-id').length,
    missingReferencesCount:
      validation.referenceErrors.cursoIds.size +
      validation.referenceErrors.nivelIds.size +
      validation.referenceErrors.retoIds.size,
    previewRows: nonEmptyRows.slice(0, 5).map(({ row, rowNumber }) => ({ rowNumber, row })),
  };
}

export function mergeImportedQuestions({ baseQuestions, currentImportedQuestions, validQuestions, replaceExisting }) {
  const baseIds = new Set(baseQuestions.map((question) => question.id));
  const currentImportedById = new Map(currentImportedQuestions.map((question) => [question.id, question]));
  let replaced = 0;
  let omitted = 0;
  let imported = 0;

  validQuestions.forEach((question) => {
    const exists = baseIds.has(question.id) || currentImportedById.has(question.id);

    if (exists && !replaceExisting) {
      omitted += 1;
      return;
    }

    if (exists) {
      replaced += 1;
    } else {
      imported += 1;
    }

    currentImportedById.set(question.id, question);
  });

  return {
    questions: [...currentImportedById.values()],
    summary: { imported, omitted, replaced, errorsFound: 0 },
  };
}

export function getImportedQuestions() {
  return storageService.getImportedQuestions();
}

export function saveImportedQuestions(questions) {
  storageService.saveImportedQuestions(questions);
}

export function clearImportedQuestions() {
  storageService.clearImportedQuestions();
}
