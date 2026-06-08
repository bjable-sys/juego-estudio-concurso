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

function toCloudMaterialType(type) {
  return type === 'enlace' ? 'link' : type;
}

function toAppMaterialType(type) {
  return type === 'link' ? 'enlace' : type;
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
          .map((challenge) => ({
            id: challenge.id,
            nombre: challenge.name,
            title: challenge.name,
            descripcion: challenge.description || '',
            summary: challenge.description || '',
            articulos: challenge.articles || [],
            articles: challenge.articles || [],
            orden: challenge.sort_order || 0,
            duration: '15 min',
            materiales: materials
              .filter(
                (material) =>
                  material.scope_type === 'challenge' &&
                  material.course_id === course.id &&
                  material.level_id === level.id &&
                  material.challenge_id === challenge.id
              )
              .map(toAppMaterial),
          }));

        return {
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

export function countAcademicStructure(courses) {
  const levels = courses.flatMap((course) => course.sections || course.levels || []);
  const challenges = levels.flatMap((level) => level.modules || level.challenges || []);
  const courseMaterials = courses.flatMap((course) => course.materiales || []);
  const levelMaterials = levels.flatMap((level) => level.materiales || []);
  const challengeMaterials = challenges.flatMap((challenge) => challenge.materiales || []);

  return {
    courses: courses.length,
    levels: levels.length,
    challenges: challenges.length,
    materials: courseMaterials.length + levelMaterials.length + challengeMaterials.length,
  };
}

export async function getCloudAcademicRows() {
  const client = requireSupabase();
  const { session } = await getSessionProfile(client);

  if (!session) {
    throw new Error('Debes iniciar sesion con Supabase para leer estructura academica.');
  }

  const [coursesResult, levelsResult, challengesResult, materialsResult] = await Promise.all([
    client.from('courses').select('*').eq('is_active', true).order('name'),
    client.from('levels').select('*').eq('is_active', true).order('sort_order'),
    client.from('challenges').select('*').eq('is_active', true).order('sort_order'),
    client.from('study_materials').select('*').eq('is_active', true).order('title'),
  ]);

  const error = [coursesResult.error, levelsResult.error, challengesResult.error, materialsResult.error].find(Boolean);

  if (error) {
    throw error;
  }

  return {
    courses: coursesResult.data || [],
    levels: levelsResult.data || [],
    challenges: challengesResult.data || [],
    materials: materialsResult.data || [],
  };
}

export async function getCloudAcademicSummary() {
  const rows = await getCloudAcademicRows();

  return {
    courses: rows.courses.length,
    levels: rows.levels.length,
    challenges: rows.challenges.length,
    materials: rows.materials.length,
  };
}

export async function uploadAcademicStructureToCloud(localCourses) {
  const client = requireSupabase();
  const { session, profile } = await getSessionProfile(client);

  if (!session) {
    throw new Error('Debes iniciar sesion con Supabase antes de subir estructura.');
  }

  if (profile?.role !== 'admin') {
    throw new Error('Solo un perfil Supabase con role = admin puede editar estructura academica.');
  }

  const courseRows = getCourseRows(localCourses);
  const levelRows = getLevelRows(localCourses);
  const challengeRows = getChallengeRows(localCourses);
  const materialRows = getMaterialRows(localCourses);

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

  return {
    courses: courseRows.length,
    levels: levelRows.length,
    challenges: challengeRows.length,
    materials: materialRows.length,
  };
}

export async function downloadAcademicStructureFromCloud() {
  const rows = await getCloudAcademicRows();
  const courses = buildCoursesFromRows(rows);

  return {
    courses,
    summary: countAcademicStructure(courses),
  };
}

function indexLocalStructure(courses) {
  const map = {
    courses: new Map(),
    levels: new Map(),
    challenges: new Map(),
    materials: new Map(),
  };

  courses.forEach((course) => {
    map.courses.set(course.id, course);

    (course.sections || course.levels || []).forEach((level) => {
      map.levels.set(`${course.id}/${level.id}`, level);

      (level.modules || level.challenges || []).forEach((challenge) => {
        map.challenges.set(`${course.id}/${level.id}/${challenge.id}`, challenge);

        (challenge.materiales || []).forEach((material) => {
          map.materials.set(`${course.id}/${level.id}/${challenge.id}/${material.id}`, material);
        });
      });

      (level.materiales || []).forEach((material) => {
        map.materials.set(`${course.id}/${level.id}//${material.id}`, material);
      });
    });

    (course.materiales || []).forEach((material) => {
      map.materials.set(`${course.id}///${material.id}`, material);
    });
  });

  return map;
}

function summarizeDifferences(localMap, cloudMap) {
  const onlyLocal = {};
  const onlyCloud = {};
  const nameConflicts = {};

  ['courses', 'levels', 'challenges', 'materials'].forEach((type) => {
    onlyLocal[type] = [...localMap[type].keys()].filter((key) => !cloudMap[type].has(key));
    onlyCloud[type] = [...cloudMap[type].keys()].filter((key) => !localMap[type].has(key));
    nameConflicts[type] = [...localMap[type].entries()]
      .filter(([key, localItem]) => {
        const cloudItem = cloudMap[type].get(key);
        const localName = localItem.title || localItem.nombre || localItem.titulo || '';
        const cloudName = cloudItem.title || cloudItem.nombre || cloudItem.titulo || '';
        return cloudItem && localName && cloudName && localName !== cloudName;
      })
      .map(([key]) => key);
  });

  return { onlyLocal, onlyCloud, nameConflicts };
}

export async function compareLocalAndCloudStructure(localCourses) {
  const cloud = await downloadAcademicStructureFromCloud();
  const localMap = indexLocalStructure(localCourses);
  const cloudMap = indexLocalStructure(cloud.courses);

  return {
    local: countAcademicStructure(localCourses),
    cloud: cloud.summary,
    differences: summarizeDifferences(localMap, cloudMap),
  };
}

export function mergeAcademicStructure(localCourses, cloudCourses) {
  const byCourse = new Map(localCourses.map((course) => [course.id, course]));

  cloudCourses.forEach((cloudCourse) => {
    byCourse.set(cloudCourse.id, cloudCourse);
  });

  return [...byCourse.values()];
}
