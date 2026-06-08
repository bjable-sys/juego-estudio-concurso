import { supabase, getSupabaseConfigStatus } from './supabaseClient.js';
import { isQuestionActive, normalizeQuestionForBank } from '../utils/questionBankManager.js';

function requireSupabase() {
  const config = getSupabaseConfigStatus();

  if (!config.configured || !supabase) {
    throw new Error('Faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY en el archivo .env.');
  }

  return supabase;
}

async function getSessionProfile(client) {
  const { data: sessionData, error: sessionError } = await client.auth.getSession();

  if (sessionError) {
    throw sessionError;
  }

  const session = sessionData.session;

  if (!session?.user) {
    return { session: null, profile: null };
  }

  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('id, display_name, role')
    .eq('auth_user_id', session.user.id)
    .maybeSingle();

  if (profileError) {
    throw profileError;
  }

  return { session, profile };
}

export function toCloudQuestion(question) {
  const normalized = normalizeQuestionForBank(question, question);

  return {
    id: normalized.id,
    course_id: normalized.cursoId,
    level_id: normalized.nivelId,
    challenge_id: normalized.retoId,
    sublevel: Number(normalized.Subnivel),
    type: normalized.Tipo || '',
    norm: normalized.Norma || '',
    article: normalized.Articulo || '',
    question_text: normalized.Pregunta || '',
    option_a: normalized.OpcionA || '',
    option_b: normalized.OpcionB || '',
    option_c: normalized.OpcionC || '',
    correct_answer: normalized.Respuesta,
    literal_transcription: normalized['Transcripcion literal'] || '',
    justification: normalized.Justificacion || '',
    active: isQuestionActive(normalized),
    created_at: normalized.fechaCreacion || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

export function toAppQuestion(question) {
  return normalizeQuestionForBank({
    id: question.id,
    cursoId: question.course_id,
    nivelId: question.level_id,
    retoId: question.challenge_id,
    Subnivel: Number(question.sublevel),
    Tipo: question.type || '',
    Norma: question.norm || '',
    Articulo: question.article || '',
    Pregunta: question.question_text || '',
    OpcionA: question.option_a || '',
    OpcionB: question.option_b || '',
    OpcionC: question.option_c || '',
    Respuesta: question.correct_answer,
    'Transcripcion literal': question.literal_transcription || '',
    Justificacion: question.justification || '',
    activo: question.active !== false,
    fechaCreacion: question.created_at,
    fechaActualizacion: question.updated_at,
  }, null);
}

function countQuestions(questions) {
  const active = questions.filter((question) => isQuestionActive(question)).length;

  return {
    total: questions.length,
    active,
    inactive: questions.length - active,
  };
}

async function getCloudRoutes(client) {
  const [coursesResult, levelsResult, challengesResult] = await Promise.all([
    client.from('courses').select('id').eq('is_active', true),
    client.from('levels').select('course_id,id').eq('is_active', true),
    client.from('challenges').select('course_id,level_id,id').eq('is_active', true),
  ]);

  const error = [coursesResult.error, levelsResult.error, challengesResult.error].find(Boolean);

  if (error) {
    throw error;
  }

  return {
    courses: new Set((coursesResult.data || []).map((course) => course.id)),
    levels: new Set((levelsResult.data || []).map((level) => `${level.course_id}/${level.id}`)),
    challenges: new Set(
      (challengesResult.data || []).map((challenge) => `${challenge.course_id}/${challenge.level_id}/${challenge.id}`)
    ),
  };
}

function validateCloudQuestionRows(questions, routes) {
  const seen = new Set();
  const valid = [];
  const errors = [];

  questions.forEach((question, index) => {
    const cloudQuestion = toCloudQuestion(question);
    const rowErrors = [];

    if (!cloudQuestion.id) rowErrors.push('id vacio');
    if (cloudQuestion.id && seen.has(cloudQuestion.id)) rowErrors.push('id repetido en banco local');
    if (cloudQuestion.id) seen.add(cloudQuestion.id);
    if (!routes.courses.has(cloudQuestion.course_id)) rowErrors.push(`course_id inexistente: ${cloudQuestion.course_id}`);
    if (!routes.levels.has(`${cloudQuestion.course_id}/${cloudQuestion.level_id}`)) {
      rowErrors.push(`level_id inexistente en curso: ${cloudQuestion.course_id}/${cloudQuestion.level_id}`);
    }
    if (!routes.challenges.has(`${cloudQuestion.course_id}/${cloudQuestion.level_id}/${cloudQuestion.challenge_id}`)) {
      rowErrors.push(`challenge_id inexistente en ruta: ${cloudQuestion.course_id}/${cloudQuestion.level_id}/${cloudQuestion.challenge_id}`);
    }
    if (!Number.isInteger(cloudQuestion.sublevel) || cloudQuestion.sublevel < 1 || cloudQuestion.sublevel > 5) {
      rowErrors.push('sublevel debe estar entre 1 y 5');
    }
    if (!['A', 'B', 'C'].includes(cloudQuestion.correct_answer)) rowErrors.push('correct_answer debe ser A, B o C');
    ['question_text', 'option_a', 'option_b', 'option_c', 'justification'].forEach((field) => {
      if (!cloudQuestion[field]) rowErrors.push(`${field} no puede estar vacio`);
    });

    if (rowErrors.length) {
      errors.push({ index: index + 1, id: cloudQuestion.id || '', errors: rowErrors });
      return;
    }

    valid.push(cloudQuestion);
  });

  return { valid, errors };
}

async function requireAdmin(client) {
  const { session, profile } = await getSessionProfile(client);

  if (!session) {
    throw new Error('Debes iniciar sesion con Supabase.');
  }

  if (profile?.role !== 'admin') {
    throw new Error('Solo un perfil Supabase con role = admin puede modificar preguntas.');
  }

  return profile;
}

export async function getCloudQuestions({ includeInactive = true } = {}) {
  const client = requireSupabase();
  const { session } = await getSessionProfile(client);

  if (!session) {
    throw new Error('Debes iniciar sesion con Supabase para leer preguntas.');
  }

  let query = client.from('questions').select('*').order('id');

  if (!includeInactive) {
    query = query.eq('active', true);
  }

  const { data, error } = await query;

  if (error) {
    throw error;
  }

  return (data || []).map(toAppQuestion);
}

export async function getCloudQuestionSummary() {
  const questions = await getCloudQuestions({ includeInactive: true });
  return countQuestions(questions);
}

export async function estimateQuestionUpload(localQuestions) {
  const client = requireSupabase();
  await requireAdmin(client);
  const routes = await getCloudRoutes(client);
  const validation = validateCloudQuestionRows(localQuestions, routes);
  const cloudQuestions = await getCloudQuestions({ includeInactive: true });
  const cloudIds = new Set(cloudQuestions.map((question) => question.id));

  return {
    local: countQuestions(localQuestions),
    cloud: countQuestions(cloudQuestions),
    validCount: validation.valid.length,
    errorCount: validation.errors.length,
    errors: validation.errors,
    newCount: validation.valid.filter((question) => !cloudIds.has(question.id)).length,
    updateCount: validation.valid.filter((question) => cloudIds.has(question.id)).length,
  };
}

export async function upsertQuestionsToCloud(localQuestions) {
  const client = requireSupabase();
  await requireAdmin(client);
  const routes = await getCloudRoutes(client);
  const validation = validateCloudQuestionRows(localQuestions, routes);

  if (!validation.valid.length) {
    return {
      uploaded: 0,
      errors: validation.errors,
      summary: { total: 0, active: 0, inactive: 0 },
    };
  }

  const { error } = await client.from('questions').upsert(validation.valid, { onConflict: 'id' });

  if (error) {
    throw error;
  }

  return {
    uploaded: validation.valid.length,
    errors: validation.errors,
    summary: countQuestions(validation.valid.map(toAppQuestion)),
  };
}

export async function updateCloudQuestion(question) {
  const client = requireSupabase();
  await requireAdmin(client);
  const routes = await getCloudRoutes(client);
  const validation = validateCloudQuestionRows([question], routes);

  if (validation.errors.length) {
    throw new Error(validation.errors[0].errors.join('. '));
  }

  const [cloudQuestion] = validation.valid;
  const { error } = await client.from('questions').upsert(cloudQuestion, { onConflict: 'id' });

  if (error) {
    throw error;
  }

  return toAppQuestion(cloudQuestion);
}

export async function deleteCloudQuestion(questionId) {
  const client = requireSupabase();
  await requireAdmin(client);

  if (!questionId) {
    throw new Error('Falta el id de la pregunta.');
  }

  const { data, error } = await client
    .from('questions')
    .delete()
    .eq('id', questionId)
    .select('id');

  if (error) {
    throw error;
  }

  return { deleted: data?.length || 0 };
}

export async function deleteCloudQuestionsByScope(scope = {}) {
  const client = requireSupabase();
  await requireAdmin(client);

  if (!scope.courseId) {
    throw new Error('Selecciona un curso antes de eliminar preguntas por alcance.');
  }

  let query = client.from('questions').delete().eq('course_id', scope.courseId);

  if (scope.type === 'level' || scope.type === 'challenge') {
    if (!scope.levelId) {
      throw new Error('Selecciona un nivel antes de eliminar preguntas por nivel o reto.');
    }

    query = query.eq('level_id', scope.levelId);
  }

  if (scope.type === 'challenge') {
    if (!scope.challengeId) {
      throw new Error('Selecciona un reto antes de eliminar preguntas por reto.');
    }

    query = query.eq('challenge_id', scope.challengeId);
  }

  const { data, error } = await query.select('id');

  if (error) {
    throw error;
  }

  return { deleted: data?.length || 0 };
}

export async function replaceCloudQuestionBank(localQuestions) {
  const client = requireSupabase();
  await requireAdmin(client);

  const { error: deactivateError } = await client
    .from('questions')
    .update({ active: false, updated_at: new Date().toISOString() })
    .neq('id', '__never__');

  if (deactivateError) {
    throw deactivateError;
  }

  return upsertQuestionsToCloud(localQuestions);
}

export async function downloadQuestionsFromCloud() {
  const questions = await getCloudQuestions({ includeInactive: true });
  return {
    questions,
    summary: countQuestions(questions),
  };
}

function comparable(question) {
  const normalized = normalizeQuestionForBank(question, question);
  return JSON.stringify({
    cursoId: normalized.cursoId,
    nivelId: normalized.nivelId,
    retoId: normalized.retoId,
    Subnivel: Number(normalized.Subnivel),
    Tipo: normalized.Tipo || '',
    Norma: normalized.Norma || '',
    Articulo: normalized.Articulo || '',
    Pregunta: normalized.Pregunta || '',
    OpcionA: normalized.OpcionA || '',
    OpcionB: normalized.OpcionB || '',
    OpcionC: normalized.OpcionC || '',
    Respuesta: normalized.Respuesta || '',
    literal: normalized['Transcripcion literal'] || '',
    Justificacion: normalized.Justificacion || '',
    activo: isQuestionActive(normalized),
  });
}

export async function compareLocalAndCloudQuestions(localQuestions) {
  const client = requireSupabase();
  const routes = await getCloudRoutes(client);
  const cloudQuestions = await getCloudQuestions({ includeInactive: true });
  const localById = new Map(localQuestions.map((question) => [question.id, question]));
  const cloudById = new Map(cloudQuestions.map((question) => [question.id, question]));
  const invalidRoutes = localQuestions
    .filter((question) => {
      const normalized = normalizeQuestionForBank(question, question);
      return !routes.challenges.has(`${normalized.cursoId}/${normalized.nivelId}/${normalized.retoId}`);
    })
    .map((question) => question.id);

  return {
    local: countQuestions(localQuestions),
    cloud: countQuestions(cloudQuestions),
    differences: {
      onlyLocal: [...localById.keys()].filter((id) => !cloudById.has(id)),
      onlyCloud: [...cloudById.keys()].filter((id) => !localById.has(id)),
      contentDifferent: [...localById.entries()]
        .filter(([id, question]) => cloudById.has(id) && comparable(question) !== comparable(cloudById.get(id)))
        .map(([id]) => id),
      activeDifferent: [...localById.entries()]
        .filter(([id, question]) => cloudById.has(id) && isQuestionActive(question) !== isQuestionActive(cloudById.get(id)))
        .map(([id]) => id),
      invalidRoutes,
    },
  };
}

export function mergeQuestions(localQuestions, cloudQuestions) {
  const byId = new Map(localQuestions.map((question) => [question.id, question]));

  cloudQuestions.forEach((question) => byId.set(question.id, question));
  return [...byId.values()];
}
