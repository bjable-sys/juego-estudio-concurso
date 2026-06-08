import * as XLSX from 'xlsx';
import { validateQuestionsForImport } from './questionValidation.js';

export async function readExcelRows(file) {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames.includes('Preguntas') ? 'Preguntas' : workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
  const headers = rows[0] ? Object.keys(rows[0]) : [];

  return {
    sheetName,
    headers,
    rows: rows.map((row, index) => ({
      row,
      rowNumber: index + 2,
    })),
  };
}

export async function prepareExcelImport({ file, courses, existingQuestions, importedQuestions }) {
  const workbookData = await readExcelRows(file);
  const validation = validateQuestionsForImport({
    rows: workbookData.rows,
    headers: workbookData.headers,
    courses,
    existingQuestions,
    importedQuestions,
  });

  return {
    fileName: file.name,
    sheetName: workbookData.sheetName,
    headers: workbookData.headers,
    ...validation,
  };
}
