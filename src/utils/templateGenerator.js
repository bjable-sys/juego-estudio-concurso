import * as XLSX from 'xlsx';
import { REQUIRED_QUESTION_COLUMNS } from './questionValidation.js';

function buildExampleRows(courses) {
  const course = courses[0];
  const level = course?.levels?.[0];
  const challenge = level?.challenges?.[0];

  return [
    {
      id: 'cp-art1-ejemplo-001',
      cursoId: course?.id || 'constitucion-politica',
      nivelId: level?.id || 'nivel-01',
      retoId: challenge?.id || 'reto-01',
      Subnivel: 1,
      Tipo: 'Quiz de reto',
      Norma: 'Constitución Política de Colombia',
      Articulo: 'Artículo 1',
      Pregunta: '¿Cómo define la Constitución a Colombia?',
      OpcionA: 'Como un Estado social de derecho.',
      OpcionB: 'Como un Estado federal.',
      OpcionC: 'Como una monarquía.',
      Respuesta: 'A',
      'Transcripcion literal': 'Colombia es un Estado social de derecho.',
      Justificacion: 'La respuesta correcta reproduce la fórmula del artículo 1.',
    },
    {
      id: 'cp-art1-ejemplo-002',
      cursoId: course?.id || 'constitucion-politica',
      nivelId: level?.id || 'nivel-01',
      retoId: challenge?.id || 'reto-01',
      Subnivel: 4,
      Tipo: 'Evaluación de Jefe de nivel',
      Norma: 'Constitución Política de Colombia',
      Articulo: 'Artículo 1',
      Pregunta: '¿Qué implica el Estado social de derecho?',
      OpcionA: 'Efectividad material de derechos.',
      OpcionB: 'Supresión de garantías.',
      OpcionC: 'Ausencia de control constitucional.',
      Respuesta: 'A',
      'Transcripcion literal': 'Colombia es un Estado social de derecho.',
      Justificacion: 'El modelo social exige garantías reales y no meramente formales.',
    },
  ];
}

function buildInstructionRows() {
  return [
    ['Columna', 'Descripción'],
    ['id', 'Identificador único de la pregunta. No puede repetirse.'],
    ['cursoId', 'Debe coincidir con un id de curso existente en la app.'],
    ['nivelId', 'Debe coincidir con un id de nivel existente dentro del curso indicado.'],
    ['retoId', 'Debe coincidir con un id de reto existente dentro del curso y nivel indicados.'],
    ['Subnivel', 'Dificultad numérica de 1 a 5.'],
    ['Tipo', 'Campo clasificatorio opcional: teórica, caso, literal, procedimental, interpretativa, plazo, sanción, competencia, etc. No define dónde aparece la pregunta.'],
    ['Norma', 'Nombre de la norma jurídica.'],
    ['Articulo', 'Artículo relacionado.'],
    ['Pregunta', 'Texto completo de la pregunta. Puede contener comas, comillas y saltos de línea.'],
    ['OpcionA/OpcionB/OpcionC', 'Opciones de respuesta.'],
    ['Respuesta', 'Solo puede ser A, B o C.'],
    ['Transcripcion literal', 'Texto literal normativo o fragmento de apoyo.'],
    ['Justificacion', 'Explicación jurídica de la respuesta correcta.'],
    ['Ruta', 'La ubicación se valida como cursoId / nivelId / retoId. nivelId y retoId pueden repetirse en otros cursos.'],
    ['Subnivel y uso', 'Subnivel 1, 2 y 3 aparece en Quiz de reto. Subnivel 3, 4 y 5 aparece en Evaluación de Nivel. Tipo no filtra actividades.'],
    ['Importante', 'No cambies los nombres de las columnas. Puedes agregar columnas extra; la app las ignorará.'],
  ];
}

function buildCatalogRows(courses) {
  const rows = [['tipo', 'cursoId', 'nivelId', 'retoId', 'nombre visible', 'ruta completa']];

  courses.forEach((course) => {
    rows.push(['curso', course.id, '', '', course.title, course.id]);
    (course.levels || []).forEach((level) => {
      rows.push(['nivel', course.id, level.id, '', level.title, `${course.id} / ${level.id}`]);
      (level.challenges || []).forEach((challenge) => {
        rows.push([
          'reto',
          course.id,
          level.id,
          challenge.id,
          challenge.title,
          `${course.id} / ${level.id} / ${challenge.id}`,
        ]);
      });
    });
  });

  return rows;
}

export function downloadQuestionTemplate(courses) {
  const workbook = XLSX.utils.book_new();
  const questionSheet = XLSX.utils.json_to_sheet(buildExampleRows(courses), {
    header: REQUIRED_QUESTION_COLUMNS,
  });
  const instructionSheet = XLSX.utils.aoa_to_sheet(buildInstructionRows());
  const catalogSheet = XLSX.utils.aoa_to_sheet(buildCatalogRows(courses));

  XLSX.utils.book_append_sheet(workbook, questionSheet, 'Preguntas');
  XLSX.utils.book_append_sheet(workbook, instructionSheet, 'Instrucciones');
  XLSX.utils.book_append_sheet(workbook, catalogSheet, 'Catalogos');
  XLSX.writeFile(workbook, 'plantilla-preguntas-juridicas.xlsx');
}
