# Auditoria de seguridad y produccion

Esta checklist sirve antes de compartir la app con otros usuarios. La seguridad real de datos en modo nube debe estar en Supabase RLS; ocultar botones en React ayuda a la experiencia, pero no reemplaza las politicas.

## Roles esperados

### Admin

Puede:

- Entrar a Modo Disenador.
- Crear/editar cursos, niveles, retos y materiales.
- Importar, actualizar, desactivar y exportar preguntas.
- Exportar respaldos administrativos.
- Hacer quiz, evaluacion, simulacro y ver su propio progreso.

### Student

Puede:

- Ver cursos, niveles, retos y materiales activos.
- Leer preguntas activas.
- Responder quiz, evaluacion y simulacro.
- Guardar sus propios intentos.
- Ver solo su propio progreso.
- Exportar solo sus propios datos cuando aplique.

No puede:

- Entrar a Modo Disenador.
- Modificar estructura academica.
- Modificar preguntas.
- Modificar usuarios.
- Ver o modificar intentos de otros usuarios.
- Hacer respaldos administrativos.

## Variables y secretos

- `.env` debe estar en `.gitignore`.
- `.env.example` debe existir sin valores reales.
- El frontend solo debe usar:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
- Nunca subir ni usar `service_role` en React/Vite.
- No usar `supabase.auth.admin` en frontend.

Busqueda sugerida antes de publicar:

```bash
rg "service_role|SUPABASE_SERVICE|auth.admin|secret" . -g "!node_modules" -g "!dist"
```

## RLS recomendado

Ejecuta y revisa en Supabase SQL Editor. Ajusta nombres si ya tienes politicas equivalentes.

### Funcion admin

```sql
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.auth_user_id = auth.uid()
      and p.role = 'admin'
      and coalesce(p.is_active, true) = true
      and coalesce(p.is_deleted, false) = false
  );
$$;
```

### Profiles

```sql
alter table public.profiles enable row level security;

alter table public.profiles
add column if not exists role text not null default 'student',
add column if not exists is_active boolean not null default true,
add column if not exists is_deleted boolean not null default false,
add column if not exists deleted_at timestamptz null,
add column if not exists deleted_reason text null;

drop policy if exists "Users can read own profile" on public.profiles;
drop policy if exists "Users can create own student profile" on public.profiles;
drop policy if exists "Users can update own student profile" on public.profiles;
drop policy if exists "Users can deactivate own profile" on public.profiles;
drop policy if exists "Admins can manage profiles" on public.profiles;

create policy "Users can read own profile"
on public.profiles
for select
to authenticated
using (auth_user_id = auth.uid());

create policy "Users can create own student profile"
on public.profiles
for insert
to authenticated
with check (
  auth_user_id = auth.uid()
  and role = 'student'
  and coalesce(is_deleted, false) = false
);

create policy "Users can update own student profile"
on public.profiles
for update
to authenticated
using (
  auth_user_id = auth.uid()
  and role = 'student'
)
with check (
  auth_user_id = auth.uid()
  and role = 'student'
);

create policy "Admins can manage profiles"
on public.profiles
for all
to authenticated
using (public.is_admin())
with check (public.is_admin());
```

### Estructura academica

```sql
alter table public.courses enable row level security;
alter table public.levels enable row level security;
alter table public.challenges enable row level security;
alter table public.study_materials enable row level security;

drop policy if exists "Authenticated users read active courses" on public.courses;
drop policy if exists "Admins manage courses" on public.courses;
create policy "Authenticated users read active courses"
on public.courses for select to authenticated
using (coalesce(is_active, true) = true);
create policy "Admins manage courses"
on public.courses for all to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Authenticated users read active levels" on public.levels;
drop policy if exists "Admins manage levels" on public.levels;
create policy "Authenticated users read active levels"
on public.levels for select to authenticated
using (coalesce(is_active, true) = true);
create policy "Admins manage levels"
on public.levels for all to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Authenticated users read active challenges" on public.challenges;
drop policy if exists "Admins manage challenges" on public.challenges;
create policy "Authenticated users read active challenges"
on public.challenges for select to authenticated
using (coalesce(is_active, true) = true);
create policy "Admins manage challenges"
on public.challenges for all to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Authenticated users read active study materials" on public.study_materials;
drop policy if exists "Admins manage study materials" on public.study_materials;
create policy "Authenticated users read active study materials"
on public.study_materials for select to authenticated
using (coalesce(is_active, true) = true);
create policy "Admins manage study materials"
on public.study_materials for all to authenticated
using (public.is_admin()) with check (public.is_admin());
```

### Preguntas

```sql
alter table public.questions enable row level security;

drop policy if exists "Authenticated users can read active questions" on public.questions;
drop policy if exists "Admins can read all questions" on public.questions;
drop policy if exists "Admins can insert questions" on public.questions;
drop policy if exists "Admins can update questions" on public.questions;

create policy "Authenticated users can read active questions"
on public.questions
for select
to authenticated
using (active = true);

create policy "Admins can read all questions"
on public.questions
for select
to authenticated
using (public.is_admin());

create policy "Admins can insert questions"
on public.questions
for insert
to authenticated
with check (public.is_admin());

create policy "Admins can update questions"
on public.questions
for update
to authenticated
using (public.is_admin())
with check (public.is_admin());
```

### Intentos y respuestas

```sql
alter table public.attempts enable row level security;
alter table public.attempt_answers enable row level security;

alter table public.attempts
add column if not exists is_deleted boolean not null default false,
add column if not exists deleted_at timestamptz null,
add column if not exists deleted_reason text null;

alter table public.attempt_answers
add column if not exists is_deleted boolean not null default false,
add column if not exists deleted_at timestamptz null;

drop policy if exists "Users can read own attempts" on public.attempts;
drop policy if exists "Users can insert own attempts" on public.attempts;
drop policy if exists "Users can update own attempts" on public.attempts;
drop policy if exists "Admins can read all attempts" on public.attempts;

create policy "Users can read own attempts"
on public.attempts for select to authenticated
using (user_id = (select id from public.profiles where auth_user_id = auth.uid()));

create policy "Users can insert own attempts"
on public.attempts for insert to authenticated
with check (user_id = (select id from public.profiles where auth_user_id = auth.uid()));

create policy "Users can update own attempts"
on public.attempts for update to authenticated
using (user_id = (select id from public.profiles where auth_user_id = auth.uid()))
with check (user_id = (select id from public.profiles where auth_user_id = auth.uid()));

create policy "Admins can read all attempts"
on public.attempts for select to authenticated
using (public.is_admin());

drop policy if exists "Users can read own attempt answers" on public.attempt_answers;
drop policy if exists "Users can insert own attempt answers" on public.attempt_answers;
drop policy if exists "Users can update own attempt answers" on public.attempt_answers;
drop policy if exists "Admins can read all attempt answers" on public.attempt_answers;

create policy "Users can read own attempt answers"
on public.attempt_answers for select to authenticated
using (
  exists (
    select 1
    from public.attempts a
    join public.profiles p on p.id = a.user_id
    where a.id = attempt_answers.attempt_id
      and p.auth_user_id = auth.uid()
  )
);

create policy "Users can insert own attempt answers"
on public.attempt_answers for insert to authenticated
with check (
  exists (
    select 1
    from public.attempts a
    join public.profiles p on p.id = a.user_id
    where a.id = attempt_answers.attempt_id
      and p.auth_user_id = auth.uid()
  )
);

create policy "Users can update own attempt answers"
on public.attempt_answers for update to authenticated
using (
  exists (
    select 1
    from public.attempts a
    join public.profiles p on p.id = a.user_id
    where a.id = attempt_answers.attempt_id
      and p.auth_user_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.attempts a
    join public.profiles p on p.id = a.user_id
    where a.id = attempt_answers.attempt_id
      and p.auth_user_id = auth.uid()
  )
);

create policy "Admins can read all attempt answers"
on public.attempt_answers for select to authenticated
using (public.is_admin());
```

### Imports, settings y backup logs

```sql
alter table public.imports enable row level security;
alter table public.user_settings enable row level security;
alter table public.backup_logs enable row level security;

drop policy if exists "Admins manage imports" on public.imports;
create policy "Admins manage imports"
on public.imports for all to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Users manage own settings" on public.user_settings;
create policy "Users manage own settings"
on public.user_settings for all to authenticated
using (user_id = (select id from public.profiles where auth_user_id = auth.uid()))
with check (user_id = (select id from public.profiles where auth_user_id = auth.uid()));

drop policy if exists "Users read own backup logs" on public.backup_logs;
drop policy if exists "Users insert own backup logs" on public.backup_logs;
drop policy if exists "Admins read all backup logs" on public.backup_logs;

create policy "Users read own backup logs"
on public.backup_logs for select to authenticated
using (user_id = (select id from public.profiles where auth_user_id = auth.uid()));

create policy "Users insert own backup logs"
on public.backup_logs for insert to authenticated
with check (user_id = (select id from public.profiles where auth_user_id = auth.uid()));

create policy "Admins read all backup logs"
on public.backup_logs for select to authenticated
using (public.is_admin());
```

## Pruebas manuales

### Como student

- Iniciar sesion.
- Ver cursos/niveles/retos activos.
- Hacer quiz, evaluacion y simulacro.
- Ver Mi progreso.
- Intentar entrar a Modo Disenador: debe bloquearse.
- Intentar exportar respaldo admin: no debe aparecer.

### Como admin

- Entrar a Modo Disenador.
- Crear o editar un reto.
- Agregar material.
- Importar/editar/desactivar una pregunta.
- Exportar banco de preguntas.
- Exportar respaldo admin.

### En Supabase

- `attempts.user_id` debe ser diferente para usuarios distintos.
- Un usuario student no debe leer intentos de otro usuario.
- Preguntas con `active = false` no deben salir en quiz/evaluacion/simulacro.
- Perfiles desactivados (`is_active = false` o `is_deleted = true`) no deben poder continuar en la app.

## Produccion

- Ejecutar `npm run build`.
- Ejecutar `npm run preview`.
- Probar recarga de pagina.
- Probar rutas de `/assets/docs/` y `/assets/sounds/`.
- Confirmar que sonidos faltantes no rompen.
- Configurar `VITE_BASE_PATH` o `GITHUB_REPOSITORY` para GitHub Pages.
- Exportar respaldo antes de compartir la app.

## Estado de esta auditoria local

- No se encontro uso de `service_role` ni `auth.admin` en `src`.
- `.env` esta en `.gitignore`.
- `.env.example` existe sin valores reales.
- `vite.config.js` calcula `base` desde `VITE_BASE_PATH` o `GITHUB_REPOSITORY`.
- Modo Disenador en nube depende de `profiles.role = admin`; en local depende del usuario local `admin`.
