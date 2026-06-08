import { supabase, getSupabaseConfigStatus } from './supabaseClient.js';

function requireSupabase() {
  const config = getSupabaseConfigStatus();

  if (!config.configured || !supabase) {
    throw new Error('Faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY en el archivo .env.');
  }

  return supabase;
}

async function getSessionProfile(client) {
  const { data: sessionData, error: sessionError } = await client.auth.getSession();

  if (sessionError) throw sessionError;

  const session = sessionData.session;

  if (!session?.user) {
    throw new Error('Debes iniciar sesion con Supabase para sincronizar progreso.');
  }

  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('id, auth_user_id, display_name, role')
    .eq('auth_user_id', session.user.id)
    .maybeSingle();

  if (profileError) throw profileError;
  if (!profile) throw new Error('No se encontro perfil Supabase para el usuario autenticado.');

  return { session, profile };
}

function normalizeAttemptType(type = '') {
  const normalized = String(type).toLowerCase();

  if (normalized.includes('simulacro')) return 'simulation';
  if (normalized.includes('recuper')) return 'recovery_quiz';
  if (normalized.includes('evaluaci') || normalized.includes('jefe')) return 'level_evaluation';
  return 'challenge_quiz';
}

function stableAttemptKey(attempt) {
  return [
    normalizeAttemptType(attempt.tipo || attempt.type),
    attempt.courseId || '',
    attempt.sectionId || attempt.nivelId || '',
    attempt.moduleId || attempt.retoId || '',
    attempt.fecha || attempt.completedAt || '',
    Number(attempt.numeroPreguntas || attempt.totalQuestions || 0),
    Number(attempt.porcentaje || attempt.percentage || 0),
  ].join('|');
}

function hash32(value, seed = 0x811c9dc5) {
  let hash = seed >>> 0;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }

  return hash.toString(16).padStart(8, '0');
}

function deterministicUuid(value) {
  const a = hash32(value, 0x811c9dc5);
  const b = hash32(value, 0x12345678);
  const c = hash32(value, 0x9abcdef0);
  const d = hash32(value, 0x0fedcba9);

  return `${a}-${b.slice(0, 4)}-4${b.slice(5, 8)}-${((parseInt(c[0], 16) & 0x3) | 0x8).toString(16)}${c.slice(1, 4)}-${c.slice(4)}${d}`;
}

function getQuestionId(answer, questionBank) {
  if (answer.id || answer.questionId) return answer.id || answer.questionId;

  const found = questionBank.find(
    (question) =>
      question.Pregunta === answer.Pregunta ||
      (question.Articulo === answer.Articulo &&
        question.cursoId === (answer.cursoId || answer.courseId) &&
        question.nivelId === (answer.nivelId || answer.levelId) &&
        question.retoId === (answer.retoId || answer.challengeId))
  );

  return found?.id || '';
}

function normalizeAnswer(answer, attempt, questionBank) {
  const questionId = getQuestionId(answer, questionBank);
  const question = questionBank.find((item) => item.id === questionId);
  const selected = answer.RespuestaUsuario || answer.selected || answer.selectedAnswer || '';
  const correct = answer.RespuestaCorrecta || answer.correctAnswer || question?.Respuesta || '';
  const selectedAnswer = ['A', 'B', 'C'].includes(selected) ? selected : null;
  const isCorrect =
    typeof answer.Correcta === 'boolean'
      ? answer.Correcta
      : typeof answer.isCorrect === 'boolean'
        ? answer.isCorrect
        : selectedAnswer !== null && selectedAnswer === correct;

  return {
    question_id: questionId,
    selected_answer: selectedAnswer,
    correct_answer: ['A', 'B', 'C'].includes(correct) ? correct : question?.Respuesta || 'A',
    is_correct: Boolean(isCorrect),
    course_id: answer.cursoId || answer.courseId || question?.cursoId || attempt.courseId || '',
    level_id: answer.nivelId || answer.levelId || question?.nivelId || attempt.sectionId || attempt.nivelId || '',
    challenge_id: answer.retoId || answer.challengeId || question?.retoId || attempt.moduleId || '',
    article: answer.Articulo || question?.Articulo || '',
    sublevel: Number(answer.Subnivel || question?.Subnivel || 1),
  };
}

function toAttemptRow(attempt, profileId) {
  const finishedAt = attempt.fecha || attempt.completedAt || new Date().toISOString();
  const totalQuestions = Number(attempt.numeroPreguntas || attempt.totalQuestions || attempt.answers?.length || 0);
  const correct = Number(attempt.aciertos || attempt.correct || 0);
  const wrong = Number(attempt.errores || attempt.errors || 0);
  const unanswered = Number(attempt.sinResponder || attempt.unanswered || 0);

  return {
    id: attempt.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(attempt.id)
      ? attempt.id
      : deterministicUuid(`${profileId}|${stableAttemptKey(attempt)}`),
    user_id: profileId,
    course_id: attempt.courseId || '',
    level_id: attempt.sectionId || attempt.nivelId || null,
    challenge_id: attempt.moduleId || null,
    attempt_type: normalizeAttemptType(attempt.tipo || attempt.type),
    started_at: attempt.startedAt || finishedAt,
    finished_at: finishedAt,
    total_questions: totalQuestions,
    correct_count: correct,
    wrong_count: wrong,
    unanswered_count: unanswered,
    percentage: Number(attempt.porcentaje || attempt.percentage || 0),
    duration_seconds: Number(attempt.timeUsedSeconds || attempt.duration_seconds || 0) || null,
    difficulty_distribution: attempt.difficultyDistribution || {},
    metadata: {
      localKey: stableAttemptKey(attempt),
      curso: attempt.curso || attempt.courseTitle || '',
      nivel: attempt.nivel || attempt.seccion || attempt.sectionTitle || '',
      reto: attempt.reto || attempt.modulo || attempt.moduleTitle || '',
      articulosFallados: attempt.articulosFallados || [],
      failedQuestions: attempt.failedQuestions || [],
      diagnostic: attempt.diagnostic || {},
    },
    created_at: finishedAt,
  };
}

function isValidAnswer(answer) {
  return (
    answer.question_id &&
    answer.course_id &&
    answer.level_id &&
    answer.challenge_id &&
    answer.article &&
    Number.isInteger(Number(answer.sublevel))
  );
}

function buildLocalAttemptPackage(userProgress, profileId, questionBank) {
  const attempts = userProgress?.history || [];

  return attempts.map((attempt) => {
    const row = toAttemptRow(attempt, profileId);
    const answers = (attempt.answers || [])
      .map((answer) => normalizeAnswer(answer, attempt, questionBank))
      .filter(isValidAnswer);

    return { localAttempt: attempt, row, answers, key: stableAttemptKey(attempt) };
  });
}

export function countLocalProgress(userProgress) {
  const attempts = userProgress?.history || [];
  const answers = attempts.reduce((sum, attempt) => sum + (attempt.answers?.length || 0), 0);

  return { attempts: attempts.length, answers };
}

function isMissingDeletedColumn(error) {
  return /is_deleted|deleted_at|deleted_reason/i.test(error?.message || '');
}

async function getAttemptsWithDeletedSupport(client, userId, { includeDeleted = false } = {}) {
  let query = client
    .from('attempts')
    .select('*')
    .eq('user_id', userId)
    .order('finished_at', { ascending: false });

  if (!includeDeleted) {
    query = query.or('is_deleted.is.null,is_deleted.eq.false');
  }

  const { data, error } = await query;

  if (error && !includeDeleted && isMissingDeletedColumn(error)) {
    const fallback = await client
      .from('attempts')
      .select('*')
      .eq('user_id', userId)
      .order('finished_at', { ascending: false });

    if (fallback.error) throw fallback.error;
    return fallback.data || [];
  }

  if (error) throw error;
  return data || [];
}

async function getAnswersWithDeletedSupport(client, attemptIds, { includeDeleted = false } = {}) {
  if (!attemptIds.length) return [];

  let query = client
    .from('attempt_answers')
    .select('*')
    .in('attempt_id', attemptIds);

  if (!includeDeleted) {
    query = query.or('is_deleted.is.null,is_deleted.eq.false');
  }

  const { data, error } = await query;

  if (error && !includeDeleted && isMissingDeletedColumn(error)) {
    const fallback = await client
      .from('attempt_answers')
      .select('*')
      .in('attempt_id', attemptIds);

    if (fallback.error) throw fallback.error;
    return fallback.data || [];
  }

  if (error) throw error;
  return data || [];
}

export async function getCloudProgress(profileId = '', options = {}) {
  const client = requireSupabase();
  const { profile } = await getSessionProfile(client);
  const userId = profileId || profile.id;
  const attempts = await getAttemptsWithDeletedSupport(client, userId, options);
  const attemptIds = attempts.map((attempt) => attempt.id);
  const answers = await getAnswersWithDeletedSupport(client, attemptIds, options);

  return {
    profile,
    attempts,
    answers,
    summary: { attempts: attempts.length, answers: answers.length },
  };
}

export async function getCloudProgressDeletionSummary() {
  const client = requireSupabase();
  const { profile } = await getSessionProfile(client);
  const attempts = await getAttemptsWithDeletedSupport(client, profile.id, { includeDeleted: true });
  const attemptIds = attempts.map((attempt) => attempt.id);
  const answers = await getAnswersWithDeletedSupport(client, attemptIds, { includeDeleted: true });

  return {
    activeAttempts: attempts.filter((attempt) => attempt.is_deleted !== true).length,
    deletedAttempts: attempts.filter((attempt) => attempt.is_deleted === true).length,
    activeAnswers: answers.filter((answer) => answer.is_deleted !== true).length,
    deletedAnswers: answers.filter((answer) => answer.is_deleted === true).length,
  };
}

export async function markCloudProgressDeleted({ reason = 'Reinicio de progreso visible' } = {}) {
  const client = requireSupabase();
  const { profile } = await getSessionProfile(client);
  const activeAttempts = await getAttemptsWithDeletedSupport(client, profile.id, { includeDeleted: false });
  const attemptIds = activeAttempts.map((attempt) => attempt.id);
  const deletedAt = new Date().toISOString();

  if (!attemptIds.length) {
    return { attempts: 0, answers: 0, summary: await getCloudProgressDeletionSummary() };
  }

  const activeAnswers = await getAnswersWithDeletedSupport(client, attemptIds, { includeDeleted: false });

  const { error: attemptsError } = await client
    .from('attempts')
    .update({
      is_deleted: true,
      deleted_at: deletedAt,
      deleted_reason: reason,
    })
    .in('id', attemptIds)
    .eq('user_id', profile.id);

  if (attemptsError) throw attemptsError;

  const { error: answersError } = await client
    .from('attempt_answers')
    .update({
      is_deleted: true,
      deleted_at: deletedAt,
    })
    .in('attempt_id', attemptIds);

  if (answersError) throw answersError;

  return {
    attempts: attemptIds.length,
    answers: activeAnswers.length,
    summary: await getCloudProgressDeletionSummary(),
  };
}

export async function compareLocalAndCloudProgress(userProgress, questionBank) {
  const client = requireSupabase();
  const { profile } = await getSessionProfile(client);
  const localPackages = buildLocalAttemptPackage(userProgress, profile.id, questionBank);
  const cloud = await getCloudProgress(profile.id);
  const cloudKeys = new Set((cloud.attempts || []).map((attempt) => attempt.metadata?.localKey || cloudAttemptKey(attempt)));
  const localKeys = new Set(localPackages.map((item) => item.key));
  const duplicateLocalKeys = localPackages
    .map((item) => item.key)
    .filter((key, index, keys) => keys.indexOf(key) !== index);

  return {
    local: countLocalProgress(userProgress),
    cloud: cloud.summary,
    differences: {
      onlyLocal: localPackages.filter((item) => !cloudKeys.has(item.key)).map((item) => item.key),
      onlyCloud: (cloud.attempts || [])
        .filter((attempt) => !localKeys.has(attempt.metadata?.localKey || cloudAttemptKey(attempt)))
        .map((attempt) => attempt.metadata?.localKey || cloudAttemptKey(attempt)),
      possibleDuplicates: [...new Set(duplicateLocalKeys)],
    },
  };
}

function cloudAttemptKey(attempt) {
  return [
    attempt.attempt_type,
    attempt.course_id || '',
    attempt.level_id || '',
    attempt.challenge_id || '',
    attempt.finished_at || '',
    Number(attempt.total_questions || 0),
    Number(attempt.percentage || 0),
  ].join('|');
}

export async function uploadLocalProgressToCloud(userProgress, questionBank) {
  const client = requireSupabase();
  const { profile } = await getSessionProfile(client);
  const localPackages = buildLocalAttemptPackage(userProgress, profile.id, questionBank);
  const cloud = await getCloudProgress(profile.id);
  const existingKeys = new Set((cloud.attempts || []).map((attempt) => attempt.metadata?.localKey || cloudAttemptKey(attempt)));
  const existingIds = new Set((cloud.attempts || []).map((attempt) => attempt.id));
  const toUpload = localPackages.filter((item) => !existingKeys.has(item.key) && !existingIds.has(item.row.id));
  const errors = [];
  let skippedDuplicates = localPackages.length - toUpload.length;
  let uploadedAttempts = 0;
  let uploadedAnswers = 0;

  for (const item of toUpload) {
    try {
      const { data: insertedAttempt, error: attemptError } = await client
        .from('attempts')
        .insert(item.row)
        .select('id')
        .single();

      if (attemptError) throw attemptError;

      uploadedAttempts += 1;

      const answerRows = item.answers.map((answer) => ({
        ...answer,
        attempt_id: insertedAttempt.id,
        answered_at: item.row.finished_at,
      }));

      if (answerRows.length) {
        const { error: answersError } = await client.from('attempt_answers').insert(answerRows);
        if (answersError) throw answersError;
        uploadedAnswers += answerRows.length;
      }
    } catch (error) {
      if (error.code === '23505' || /duplicate key|already exists/i.test(error.message || '')) {
        skippedDuplicates += 1;
        continue;
      }

      errors.push({ key: item.key, message: error.message || 'Error desconocido' });
    }
  }

  return {
    uploadedAttempts,
    uploadedAnswers,
    skippedDuplicates,
    errors,
  };
}

function localTypeFromCloud(type) {
  if (type === 'simulation') return 'simulacro';
  if (type === 'recovery_quiz') return 'recuperacion';
  if (type === 'level_evaluation') return 'Evaluacion de Jefe de nivel';
  return 'Quiz de reto';
}

export async function downloadProgressFromCloud() {
  const cloud = await getCloudProgress();
  const answersByAttempt = new Map();

  cloud.answers.forEach((answer) => {
    const list = answersByAttempt.get(answer.attempt_id) || [];
    list.push(answer);
    answersByAttempt.set(answer.attempt_id, list);
  });

  const history = cloud.attempts.map((attempt) => {
    const answers = (answersByAttempt.get(attempt.id) || []).map((answer) => ({
      id: answer.question_id,
      RespuestaUsuario: answer.selected_answer || 'Sin responder',
      RespuestaCorrecta: answer.correct_answer,
      Correcta: answer.is_correct,
      Articulo: answer.article,
      Subnivel: answer.sublevel,
      cursoId: answer.course_id,
      nivelId: answer.level_id,
      retoId: answer.challenge_id,
    }));

    return {
      id: attempt.id,
      usuario: cloud.profile.display_name,
      courseId: attempt.course_id,
      sectionId: attempt.level_id || '',
      nivelId: attempt.level_id || '',
      moduleId: attempt.challenge_id || '',
      curso: attempt.metadata?.curso || attempt.course_id,
      seccion: attempt.metadata?.nivel || attempt.level_id || '',
      modulo: attempt.metadata?.reto || attempt.challenge_id || '',
      nivel: attempt.metadata?.nivel || attempt.level_id || '',
      reto: attempt.metadata?.reto || attempt.challenge_id || '',
      fecha: attempt.finished_at || attempt.created_at,
      completedAt: attempt.finished_at || attempt.created_at,
      tipo: localTypeFromCloud(attempt.attempt_type),
      numeroPreguntas: attempt.total_questions,
      totalQuestions: attempt.total_questions,
      aciertos: attempt.correct_count,
      correct: attempt.correct_count,
      errores: attempt.wrong_count,
      errors: attempt.wrong_count,
      sinResponder: attempt.unanswered_count,
      porcentaje: Number(attempt.percentage || 0),
      percentage: Number(attempt.percentage || 0),
      articulosFallados: attempt.metadata?.articulosFallados || [],
      failedQuestions: attempt.metadata?.failedQuestions || [],
      answers,
      difficultyDistribution: attempt.difficulty_distribution || {},
      diagnostic: attempt.metadata?.diagnostic || {},
    };
  });

  return {
    profile: cloud.profile,
    userProgress: {
      courses: {},
      history,
    },
    summary: cloud.summary,
  };
}

export function mergeProgressHistory(localProgress, cloudProgress) {
  const byKey = new Map();

  [...(localProgress?.history || []), ...(cloudProgress?.history || [])].forEach((attempt) => {
    byKey.set(stableAttemptKey(attempt), attempt);
  });

  return {
    ...(localProgress || {}),
    history: [...byKey.values()].sort((a, b) => new Date(b.fecha || b.completedAt || 0) - new Date(a.fecha || a.completedAt || 0)),
  };
}
