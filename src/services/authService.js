import { supabase, hasSupabaseConfig } from './supabaseClient.js';

function requireClient() {
  if (!hasSupabaseConfig || !supabase) {
    throw new Error('Supabase no esta configurado. Revisa VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.');
  }

  return supabase;
}

function getDisplayNameFromUser(user, fallback = '') {
  return (
    user?.user_metadata?.display_name ||
    user?.user_metadata?.name ||
    fallback ||
    user?.email?.split('@')[0] ||
    'Usuario'
  );
}

function isProfileInactive(profile) {
  return profile?.is_active === false || profile?.is_deleted === true || Boolean(profile?.deleted_at);
}

export async function getCurrentSession() {
  const client = requireClient();
  const { data, error } = await client.auth.getSession();

  if (error) {
    throw error;
  }

  return data.session || null;
}

export function onAuthStateChange(callback) {
  if (!hasSupabaseConfig || !supabase) {
    return { unsubscribe: () => {} };
  }

  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session || null);
  });

  return data.subscription;
}

export async function getProfileByAuthUser(authUserId) {
  const client = requireClient();
  const { data, error } = await client
    .from('profiles')
    .select('*')
    .eq('auth_user_id', authUserId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data || null;
}

export async function ensureProfile(session, displayName = '') {
  if (!session?.user) {
    return null;
  }

  const existingProfile = await getProfileByAuthUser(session.user.id);

  if (existingProfile) {
    return existingProfile;
  }

  const client = requireClient();
  const profile = {
    auth_user_id: session.user.id,
    display_name: getDisplayNameFromUser(session.user, displayName),
    role: 'student',
  };

  const { data, error } = await client
    .from('profiles')
    .insert(profile)
    .select('*')
    .single();

  if (error) {
    throw error;
  }

  return data;
}

export async function signInWithPassword({ email, password }) {
  const client = requireClient();
  const { data, error } = await client.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    throw error;
  }

  const profile = await ensureProfile(data.session);

  if (isProfileInactive(profile)) {
    await signOut();
    throw new Error('Este perfil esta desactivado en Supabase. Pide al administrador reactivarlo.');
  }

  return { session: data.session, profile };
}

export async function signUpWithPassword({ email, password, displayName }) {
  const client = requireClient();
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: {
      data: {
        display_name: displayName,
      },
    },
  });

  if (error) {
    throw error;
  }

  const profile = data.session ? await ensureProfile(data.session, displayName) : null;
  return { session: data.session, user: data.user, profile };
}

export async function signOut() {
  const client = requireClient();
  const { error } = await client.auth.signOut();

  if (error) {
    throw error;
  }
}

export async function getSessionWithProfile() {
  const session = await getCurrentSession();
  const profile = session ? await ensureProfile(session) : null;

  if (isProfileInactive(profile)) {
    await signOut();
    throw new Error('Este perfil esta desactivado en Supabase.');
  }

  return { session, profile };
}

export async function runSupabaseAuthDiagnostic() {
  const client = requireClient();
  const messages = ['Conexion correcta'];
  const result = {
    ok: true,
    configured: true,
    hasSession: false,
    email: '',
    authUserId: '',
    hasProfile: false,
    profile: null,
    messages,
  };

  const { data: sessionData, error: sessionError } = await client.auth.getSession();

  if (sessionError) {
    result.ok = false;
    messages.push(sessionError.message);
    return result;
  }

  const session = sessionData.session;
  result.hasSession = Boolean(session);

  if (!session) {
    messages.push('No hay sesion activa');
    return result;
  }

  messages.push('Usuario autenticado');

  const { data: userData, error: userError } = await client.auth.getUser();

  if (userError) {
    result.ok = false;
    messages.push(userError.message);
    return result;
  }

  const user = userData.user;
  result.email = user?.email || '';
  result.authUserId = user?.id || session.user.id;

  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('*')
    .eq('auth_user_id', result.authUserId)
    .maybeSingle();

  if (profileError) {
    result.ok = false;

    if (profileError.code === '42501' || /rls|permission|policy/i.test(profileError.message || '')) {
      messages.push('Error de permisos RLS');
    }

    messages.push(profileError.message);
    return result;
  }

  result.profile = profile || null;
  result.hasProfile = Boolean(profile);
  messages.push(profile ? 'Perfil encontrado' : 'Perfil no encontrado');

  return result;
}
