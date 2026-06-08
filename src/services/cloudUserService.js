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
    throw new Error('Debes iniciar sesion con Supabase.');
  }

  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('*')
    .eq('auth_user_id', session.user.id)
    .maybeSingle();

  if (profileError) throw profileError;
  if (!profile) throw new Error('No se encontro perfil Supabase para el usuario autenticado.');

  return { session, profile };
}

export async function deactivateCurrentCloudProfile({ includeProgress = false, reason = '' } = {}) {
  const client = requireSupabase();
  const { profile } = await getSessionProfile(client);

  if (profile.role === 'admin') {
    throw new Error('El perfil admin no se puede desactivar desde la app.');
  }

  const deletedAt = new Date().toISOString();

  if (includeProgress) {
    const { data: attempts, error: attemptsReadError } = await client
      .from('attempts')
      .select('id')
      .eq('user_id', profile.id)
      .or('is_deleted.is.null,is_deleted.eq.false');

    if (attemptsReadError) throw attemptsReadError;

    const attemptIds = (attempts || []).map((attempt) => attempt.id);

    if (attemptIds.length) {
      const { error: attemptsError } = await client
        .from('attempts')
        .update({
          is_deleted: true,
          deleted_at: deletedAt,
          deleted_reason: reason || 'Perfil de usuario desactivado desde la app.',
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
    }
  }

  const { error: profileError } = await client
    .from('profiles')
    .update({
      is_active: false,
      is_deleted: true,
      deleted_at: deletedAt,
      deleted_reason: reason || 'Perfil desactivado desde la app.',
      updated_at: deletedAt,
    })
    .eq('id', profile.id)
    .eq('auth_user_id', profile.auth_user_id);

  if (profileError) throw profileError;

  await client.auth.signOut();

  return {
    profileId: profile.id,
    displayName: profile.display_name,
    progressMarkedDeleted: includeProgress,
  };
}
