import { supabase, getSupabaseConfigStatus } from './supabaseClient.js';
import { toCloudQuestion } from './cloudQuestionService.js';

const APP_ID = 'JuegoConcursoDIANv3';
const CLOUD_BACKUP_SCHEMA_VERSION = 1;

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
    throw new Error('Debes iniciar sesion con Supabase.');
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

function requireAdmin(profile) {
  if (profile?.role !== 'admin') {
    throw new Error('Esta accion requiere un perfil Supabase con role = admin.');
  }
}

function normalizeDateStamp(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function downloadJson(data, filenamePrefix) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = `${filenamePrefix}-${normalizeDateStamp()}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function summarizeCloudData(data = {}) {
  return {
    profiles: data.profile ? 1 : data.profiles?.length || 0,
    courses: data.courses?.length || 0,
    levels: data.levels?.length || 0,
    challenges: data.challenges?.length || 0,
    materials: data.studyMaterials?.length || 0,
    questions: data.questions?.length || 0,
    imports: data.imports?.length || 0,
    attempts: data.attempts?.length || 0,
    answers: data.attemptAnswers?.length || 0,
  };
}

function createCloudBackupEnvelope({ backupType, profile, data }) {
  return {
    app: APP_ID,
    schemaVersion: CLOUD_BACKUP_SCHEMA_VERSION,
    backupType,
    origin: 'supabase',
    exportedAt: new Date().toISOString(),
    exportedBy: profile
      ? {
          profileId: profile.id,
          authUserId: profile.auth_user_id,
          displayName: profile.display_name,
          role: profile.role,
        }
      : null,
    summary: summarizeCloudData(data),
    data,
  };
}

async function selectAll(client, table, queryBuilder = null) {
  const query = queryBuilder ? queryBuilder(client.from(table).select('*')) : client.from(table).select('*');
  const { data, error } = await query;

  if (error) throw error;
  return data || [];
}

export async function exportCloudAcademicStructureBackup() {
  const client = requireSupabase();
  const { profile } = await getSessionProfile(client);
  requireAdmin(profile);

  const [courses, levels, challenges, studyMaterials] = await Promise.all([
    selectAll(client, 'courses', (query) => query.order('id')),
    selectAll(client, 'levels', (query) => query.order('course_id').order('sort_order')),
    selectAll(client, 'challenges', (query) => query.order('course_id').order('level_id').order('sort_order')),
    selectAll(client, 'study_materials', (query) => query.order('course_id').order('level_id').order('title')),
  ]);

  return createCloudBackupEnvelope({
    backupType: 'cloud-academic-structure',
    profile,
    data: { courses, levels, challenges, studyMaterials },
  });
}

export async function exportCloudQuestionBankBackup() {
  const client = requireSupabase();
  const { profile } = await getSessionProfile(client);
  requireAdmin(profile);

  const questions = await selectAll(client, 'questions', (query) => query.order('id'));

  return createCloudBackupEnvelope({
    backupType: 'cloud-question-bank',
    profile,
    data: { questions },
  });
}

export async function exportCloudUserProgressBackup() {
  const client = requireSupabase();
  const { profile } = await getSessionProfile(client);
  const attempts = await selectAll(
    client,
    'attempts',
    (query) => query.eq('user_id', profile.id).order('finished_at', { ascending: false })
  );
  const attemptIds = attempts.map((attempt) => attempt.id);
  const attemptAnswers = attemptIds.length
    ? await selectAll(client, 'attempt_answers', (query) => query.in('attempt_id', attemptIds).order('answered_at', { ascending: false }))
    : [];

  return createCloudBackupEnvelope({
    backupType: 'cloud-user-progress',
    profile,
    data: { profile, attempts, attemptAnswers },
  });
}

export async function exportCloudAdminFullBackup({ includeAllProgress = false } = {}) {
  const client = requireSupabase();
  const { profile } = await getSessionProfile(client);
  requireAdmin(profile);

  const [
    profiles,
    courses,
    levels,
    challenges,
    studyMaterials,
    questions,
    imports,
    attempts,
    attemptAnswers,
  ] = await Promise.all([
    selectAll(client, 'profiles', (query) => query.order('display_name')),
    selectAll(client, 'courses', (query) => query.order('id')),
    selectAll(client, 'levels', (query) => query.order('course_id').order('sort_order')),
    selectAll(client, 'challenges', (query) => query.order('course_id').order('level_id').order('sort_order')),
    selectAll(client, 'study_materials', (query) => query.order('course_id').order('level_id').order('title')),
    selectAll(client, 'questions', (query) => query.order('id')),
    selectAll(client, 'imports', (query) => query.order('created_at', { ascending: false })),
    includeAllProgress ? selectAll(client, 'attempts', (query) => query.order('finished_at', { ascending: false })) : Promise.resolve([]),
    includeAllProgress ? selectAll(client, 'attempt_answers', (query) => query.order('answered_at', { ascending: false })) : Promise.resolve([]),
  ]);

  return createCloudBackupEnvelope({
    backupType: 'cloud-admin-full',
    profile,
    data: {
      profiles,
      courses,
      levels,
      challenges,
      studyMaterials,
      questions,
      imports,
      attempts,
      attemptAnswers,
    },
  });
}

export function downloadCloudBackup(backup, filenamePrefix = 'respaldo-nube') {
  downloadJson(backup, filenamePrefix);
}

export function validateCloudBackup(backup) {
  const errors = [];

  if (!backup || typeof backup !== 'object') errors.push('El archivo no contiene un objeto JSON valido.');
  if (backup?.app !== APP_ID) errors.push('El respaldo no pertenece a esta app.');
  if (backup?.origin !== 'supabase') errors.push('Este archivo no es un respaldo de Supabase.');
  if (!backup?.schemaVersion) errors.push('El respaldo no incluye version de esquema.');
  if (!backup?.backupType) errors.push('El respaldo no indica backupType.');
  if (!backup?.data || typeof backup.data !== 'object') errors.push('El respaldo no contiene data restaurable.');

  const type = backup?.backupType;
  const data = backup?.data || {};

  if (type === 'cloud-academic-structure') {
    ['courses', 'levels', 'challenges', 'studyMaterials'].forEach((key) => {
      if (!Array.isArray(data[key])) errors.push(`Falta el bloque ${key}.`);
    });
  } else if (type === 'cloud-question-bank') {
    if (!Array.isArray(data.questions)) errors.push('Falta el bloque questions.');
  } else if (type === 'cloud-user-progress') {
    if (!data.profile) errors.push('Falta el perfil del usuario.');
    if (!Array.isArray(data.attempts)) errors.push('Falta el bloque attempts.');
    if (!Array.isArray(data.attemptAnswers)) errors.push('Falta el bloque attemptAnswers.');
  } else if (type === 'cloud-admin-full') {
    ['courses', 'levels', 'challenges', 'studyMaterials', 'questions'].forEach((key) => {
      if (!Array.isArray(data[key])) errors.push(`Falta el bloque ${key}.`);
    });
  } else {
    errors.push('Tipo de respaldo Supabase no soportado.');
  }

  return {
    valid: errors.length === 0,
    errors,
    preview: errors.length
      ? null
      : {
          exportedAt: backup.exportedAt || '',
          backupType: backup.backupType || '',
          schemaVersion: backup.schemaVersion || '',
          origin: backup.origin || '',
          ...summarizeCloudData(backup.data || {}),
        },
  };
}

export async function readCloudBackupFile(file) {
  const text = await file.text();

  try {
    const backup = JSON.parse(text);
    const validation = validateCloudBackup(backup);
    return { ...validation, backup };
  } catch {
    return {
      valid: false,
      backup: null,
      errors: ['El archivo no contiene JSON valido.'],
      preview: null,
    };
  }
}

async function upsertRows(client, table, rows, options = {}) {
  if (!rows?.length) return 0;
  const { error } = await client.from(table).upsert(rows, options);
  if (error) throw error;
  return rows.length;
}

export async function restoreCloudAcademicStructure(backup) {
  const validation = validateCloudBackup(backup);
  if (!validation.valid) throw new Error(validation.errors.join(' '));

  const client = requireSupabase();
  const { profile } = await getSessionProfile(client);
  requireAdmin(profile);
  const data = backup.data || {};

  const restored = {
    courses: await upsertRows(client, 'courses', data.courses || [], { onConflict: 'id' }),
    levels: await upsertRows(client, 'levels', data.levels || [], { onConflict: 'course_id,id' }),
    challenges: await upsertRows(client, 'challenges', data.challenges || [], { onConflict: 'course_id,level_id,id' }),
    materials: await upsertRows(client, 'study_materials', data.studyMaterials || [], { onConflict: 'id' }),
  };

  return restored;
}

export async function restoreCloudQuestionBank(backup) {
  const validation = validateCloudBackup(backup);
  if (!validation.valid) throw new Error(validation.errors.join(' '));

  const client = requireSupabase();
  const { profile } = await getSessionProfile(client);
  requireAdmin(profile);
  const questions = (backup.data?.questions || []).map((question) =>
    question.course_id ? question : toCloudQuestion(question)
  );

  return {
    questions: await upsertRows(client, 'questions', questions, { onConflict: 'id' }),
  };
}

export async function restoreCloudUserProgress(backup) {
  const validation = validateCloudBackup(backup);
  if (!validation.valid) throw new Error(validation.errors.join(' '));

  const client = requireSupabase();
  const { profile } = await getSessionProfile(client);
  const data = backup.data || {};

  if (data.profile?.id && data.profile.id !== profile.id) {
    throw new Error('Este respaldo pertenece a otro perfil. No se restaurara sobre el usuario actual.');
  }

  const attempts = (data.attempts || []).map((attempt) => ({
    ...attempt,
    user_id: profile.id,
  }));
  const attemptIds = new Set(attempts.map((attempt) => attempt.id));
  const attemptAnswers = (data.attemptAnswers || []).filter((answer) => attemptIds.has(answer.attempt_id));

  return {
    attempts: await upsertRows(client, 'attempts', attempts, { onConflict: 'id' }),
    answers: await upsertRows(client, 'attempt_answers', attemptAnswers, { onConflict: 'id' }),
  };
}

export async function restoreCloudAdminBackup(backup) {
  const validation = validateCloudBackup(backup);
  if (!validation.valid) throw new Error(validation.errors.join(' '));

  const academic = await restoreCloudAcademicStructure({
    ...backup,
    backupType: 'cloud-academic-structure',
    data: {
      courses: backup.data?.courses || [],
      levels: backup.data?.levels || [],
      challenges: backup.data?.challenges || [],
      studyMaterials: backup.data?.studyMaterials || [],
    },
  });
  const questions = await restoreCloudQuestionBank({
    ...backup,
    backupType: 'cloud-question-bank',
    data: { questions: backup.data?.questions || [] },
  });

  return { ...academic, ...questions };
}
