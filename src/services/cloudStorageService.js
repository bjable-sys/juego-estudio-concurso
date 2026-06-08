import { supabase, getSupabaseConfigStatus } from './supabaseClient.js';

function toCloudMaterialType(type) {
  return type === 'enlace' ? 'link' : type;
}

function toAppMaterialType(type) {
  return type === 'link' ? 'enlace' : type;
}

function normalizeDate(value) {
  return value || new Date().toISOString();
}

function getCourseRows(courses) {
  return courses.map((course) => ({
    id: course.id,
    name: course.nombre || course.title || course.name || course.id,
    description: course.descripcion || course.description || '',
    is_active: true,
  }));
}

function getLevelRows(courses) {
  return courses.flatMap((course) =>
    (course.sections || course.levels || []).map((level, index) => ({
      course_id: course.id,
      id: level.id,
      name: level.nombre || level.title || level.name || level.id,
      description: level.descripcion || level.description || '',
      sort_order: Number(level.orden ?? level.sort_order ?? index + 1),
      is_active: true,
    }))
  );
}

function getChallengeRows(courses) {
  return courses.flatMap((course) =>
    (course.sections || course.levels || []).flatMap((level) =>
      (level.modules || level.challenges || []).map((challenge, index) => ({
        course_id: course.id,
        level_id: level.id,
        id: challenge.id,
        name: challenge.nombre || challenge.title || challenge.name || challenge.id,
        description: challenge.descripcion || challenge.summary || challenge.description || '',
        articles: challenge.articulos || challenge.articles || [],
        sort_order: Number(challenge.orden ?? challenge.sort_order ?? index + 1),
        is_active: true,
      }))
    )
  );
}

function getMaterialRows(courses) {
  return courses.flatMap((course) => {
    const courseMaterials = (course.materiales || []).map((material) => ({
      id: material.id,
      scope_type: 'course',
      course_id: course.id,
      level_id: null,
      challenge_id: null,
      title: material.titulo || material.title || material.id,
      type: toCloudMaterialType(material.tipo || material.type),
      file_path: material.archivo || material.file_path || null,
      url: material.url || null,
      description: material.descripcion || material.description || '',
      is_active: true,
    }));

    const nestedMaterials = (course.sections || course.levels || []).flatMap((level) => {
      const levelMaterials = (level.materiales || []).map((material) => ({
        id: material.id,
        scope_type: 'level',
        course_id: course.id,
        level_id: level.id,
        challenge_id: null,
        title: material.titulo || material.title || material.id,
        type: toCloudMaterialType(material.tipo || material.type),
        file_path: material.archivo || material.file_path || null,
        url: material.url || null,
        description: material.descripcion || material.description || '',
        is_active: true,
      }));

      const challengeMaterials = (level.modules || level.challenges || []).flatMap((challenge) =>
        (challenge.materiales || []).map((material) => ({
          id: material.id,
          scope_type: 'challenge',
          course_id: course.id,
          level_id: level.id,
          challenge_id: challenge.id,
          title: material.titulo || material.title || material.id,
          type: toCloudMaterialType(material.tipo || material.type),
          file_path: material.archivo || material.file_path || null,
          url: material.url || null,
          description: material.descripcion || material.description || '',
          is_active: true,
        }))
      );

      return [...levelMaterials, ...challengeMaterials];
    });

    return [...courseMaterials, ...nestedMaterials];
  });
}

function toCloudQuestion(question) {
  return {
    id: question.id,
    course_id: question.cursoId || question.courseId,
    level_id: question.nivelId || question.levelId || question.sectionId,
    challenge_id: question.retoId || question.challengeId || question.moduleId,
    sublevel: Number(question.Subnivel),
    type: question.Tipo || '',
    norm: question.Norma || '',
    article: question.Articulo || '',
    question_text: question.Pregunta || '',
    option_a: question.OpcionA || '',
    option_b: question.OpcionB || '',
    option_c: question.OpcionC || '',
    correct_answer: String(question.Respuesta || '').toUpperCase(),
    literal_transcription: question['Transcripcion literal'] || '',
    justification: question.Justificacion || '',
    active: question.activo !== false,
    created_at: normalizeDate(question.fechaCreacion),
    updated_at: normalizeDate(question.fechaActualizacion),
  };
}

function toAppQuestion(question) {
  return {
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
  };
}

function buildCoursesFromRows({ courses, levels, challenges, materials }) {
  return courses.map((course) => {
    const courseMaterials = materials
      .filter((material) => material.scope_type === 'course' && material.course_id === course.id)
      .map(toAppMaterial);

    const courseLevels = levels
      .filter((level) => level.course_id === course.id)
      .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0))
      .map((level) => {
        const levelMaterials = materials
          .filter(
            (material) =>
              material.scope_type === 'level' &&
              material.course_id === course.id &&
              material.level_id === level.id
          )
          .map(toAppMaterial);

        const levelChallenges = challenges
          .filter((challenge) => challenge.course_id === course.id && challenge.level_id === level.id)
          .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0))
          .map((challenge) => {
            const challengeMaterials = materials
              .filter(
                (material) =>
                  material.scope_type === 'challenge' &&
                  material.course_id === course.id &&
                  material.level_id === level.id &&
                  material.challenge_id === challenge.id
              )
              .map(toAppMaterial);

            const appChallenge = {
              id: challenge.id,
              nombre: challenge.name,
              title: challenge.name,
              descripcion: challenge.description || '',
              summary: challenge.description || '',
              articulos: challenge.articles || [],
              articles: challenge.articles || [],
              orden: challenge.sort_order || 0,
              duration: '15 min',
              materiales: challengeMaterials,
            };

            return appChallenge;
          });

        const appLevel = {
          id: level.id,
          nombre: level.name,
          title: level.name,
          descripcion: level.description || '',
          description: level.description || '',
          orden: level.sort_order || 0,
          materiales: levelMaterials,
          challenges: levelChallenges,
          modules: levelChallenges,
        };

        return appLevel;
      });

    return {
      id: course.id,
      nombre: course.name,
      title: course.name,
      descripcion: course.description || '',
      description: course.description || '',
      materiales: courseMaterials,
      levels: courseLevels,
      sections: courseLevels,
    };
  });
}

function toAppMaterial(material) {
  return {
    id: material.id,
    titulo: material.title,
    tipo: toAppMaterialType(material.type),
    archivo: material.file_path || '',
    url: material.url || '',
    descripcion: material.description || '',
  };
}

async function requireSupabase() {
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

export function getCloudConfigStatus() {
  return getSupabaseConfigStatus();
}

export async function testCloudConnection() {
  const client = await requireSupabase();
  const { session, profile } = await getSessionProfile(client);

  if (!session) {
    return {
      ok: true,
      configured: true,
      authenticated: false,
      profile: null,
      message: 'Cliente Supabase configurado. Falta iniciar sesion Supabase para leer o escribir datos con RLS.',
    };
  }

  const { count, error } = await client
    .from('courses')
    .select('id', { count: 'exact', head: true });

  if (error) {
    return {
      ok: false,
      configured: true,
      authenticated: true,
      profile,
      message: error.message,
    };
  }

  return {
    ok: true,
    configured: true,
    authenticated: true,
    profile,
    message: `Conexion activa. Cursos visibles: ${count ?? 0}.`,
  };
}

export async function uploadLocalDataToCloud({ courses, questions }) {
  const client = await requireSupabase();
  const { session, profile } = await getSessionProfile(client);

  if (!session) {
    throw new Error('Debes iniciar sesion con Supabase antes de subir datos.');
  }

  if (profile?.role !== 'admin') {
    throw new Error('El perfil autenticado en Supabase debe tener role = admin para subir estructura y preguntas.');
  }

  const courseRows = getCourseRows(courses);
  const levelRows = getLevelRows(courses);
  const challengeRows = getChallengeRows(courses);
  const materialRows = getMaterialRows(courses);
  const questionRows = questions.map(toCloudQuestion).filter(
    (question) =>
      question.id &&
      question.course_id &&
      question.level_id &&
      question.challenge_id &&
      question.sublevel >= 1 &&
      question.sublevel <= 5 &&
      ['A', 'B', 'C'].includes(question.correct_answer)
  );

  if (courseRows.length) {
    const { error } = await client.from('courses').upsert(courseRows, { onConflict: 'id' });
    if (error) throw error;
  }

  if (levelRows.length) {
    const { error } = await client.from('levels').upsert(levelRows, { onConflict: 'course_id,id' });
    if (error) throw error;
  }

  if (challengeRows.length) {
    const { error } = await client.from('challenges').upsert(challengeRows, { onConflict: 'course_id,level_id,id' });
    if (error) throw error;
  }

  if (courseRows.length) {
    const { error } = await client
      .from('study_materials')
      .delete()
      .in('course_id', courseRows.map((course) => course.id));
    if (error) throw error;
  }

  if (materialRows.length) {
    const { error } = await client.from('study_materials').insert(materialRows);
    if (error) throw error;
  }

  if (questionRows.length) {
    const { error } = await client.from('questions').upsert(questionRows, { onConflict: 'id' });
    if (error) throw error;
  }

  return {
    courses: courseRows.length,
    levels: levelRows.length,
    challenges: challengeRows.length,
    materials: materialRows.length,
    questions: questionRows.length,
    skippedQuestions: questions.length - questionRows.length,
  };
}

export async function downloadCloudData() {
  const client = await requireSupabase();
  const { session } = await getSessionProfile(client);

  if (!session) {
    throw new Error('Debes iniciar sesion con Supabase antes de descargar datos.');
  }

  const [coursesResult, levelsResult, challengesResult, materialsResult, questionsResult] = await Promise.all([
    client.from('courses').select('*').eq('is_active', true).order('name'),
    client.from('levels').select('*').eq('is_active', true).order('sort_order'),
    client.from('challenges').select('*').eq('is_active', true).order('sort_order'),
    client.from('study_materials').select('*').eq('is_active', true).order('title'),
    client.from('questions').select('*').order('id'),
  ]);

  const error = [
    coursesResult.error,
    levelsResult.error,
    challengesResult.error,
    materialsResult.error,
    questionsResult.error,
  ].find(Boolean);

  if (error) {
    throw error;
  }

  const appCourses = buildCoursesFromRows({
    courses: coursesResult.data || [],
    levels: levelsResult.data || [],
    challenges: challengesResult.data || [],
    materials: materialsResult.data || [],
  });

  return {
    courses: appCourses,
    questions: (questionsResult.data || []).map(toAppQuestion),
    summary: {
      courses: appCourses.length,
      levels: levelsResult.data?.length || 0,
      challenges: challengesResult.data?.length || 0,
      materials: materialsResult.data?.length || 0,
      questions: questionsResult.data?.length || 0,
    },
  };
}
