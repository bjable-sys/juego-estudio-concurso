# Pruebas multiusuario con Supabase

Objetivo: confirmar que dos cuentas reales usan la misma app sin mezclar perfil, intentos, respuestas, progreso, articulos criticos ni permisos.

## 1. Crear o verificar usuarios

1. En Supabase, ve a **Authentication > Users**.
2. Confirma que existe la cuenta de Boris.
3. Crea o usa una segunda cuenta para Usuario B.
4. En **Table Editor > profiles**, confirma que cada usuario tenga una fila con:
   - `auth_user_id`
   - `display_name`
   - `role`

Para asignar roles desde SQL Editor:

```sql
update public.profiles
set role = 'admin'
where display_name = 'Boris';

update public.profiles
set role = 'student'
where display_name <> 'Boris';
```

Usa nombres concretos si hay mas usuarios:

```sql
update public.profiles
set role = 'student'
where display_name = 'Usuario B';
```

## 2. Prueba de autenticacion separada

1. Entra con Usuario A en modo nube.
2. Revisa **Modo Diseñador > Sincronizacion en la nube > Diagnostico multiusuario**.
3. Verifica:
   - usuario autenticado;
   - `auth_user_id`;
   - `profile id`;
   - `role`;
   - modo actual: nube.
4. Cierra sesion.
5. Entra con Usuario B.
6. Repite la verificacion.
7. Confirma que no aparezca el nombre, rol ni progreso visual de Usuario A.

## 3. Prueba de progreso separado

Con Usuario A:

1. Entra en modo nube.
2. Haz un Quiz de reto.
3. Haz una Evaluacion de nivel.
4. Haz un Simulacro corto.
5. Entra a **Mi progreso**.
6. Anota:
   - intentos;
   - porcentaje;
   - articulos criticos;
   - plan de repaso.
7. Cierra sesion.

Con Usuario B:

1. Entra en modo nube.
2. Abre **Mi progreso** antes de responder.
3. Confirma que no aparezcan los intentos de Usuario A.
4. Haz un quiz distinto.
5. Revisa **Mi progreso**.
6. Confirma que solo aparezcan datos de Usuario B.

## 4. Verificacion en Supabase

Consulta los perfiles:

```sql
select id, auth_user_id, display_name, role
from public.profiles
order by display_name;
```

Consulta intentos por usuario:

```sql
select
  p.display_name,
  p.id as profile_id,
  count(a.id) filter (where coalesce(a.is_deleted, false) = false) as active_attempts,
  count(a.id) filter (where coalesce(a.is_deleted, false) = true) as deleted_attempts
from public.profiles p
left join public.attempts a on a.user_id = p.id
group by p.display_name, p.id
order by p.display_name;
```

Consulta respuestas por usuario:

```sql
select
  p.display_name,
  count(aa.id) filter (where coalesce(aa.is_deleted, false) = false) as active_answers,
  count(aa.id) filter (where coalesce(aa.is_deleted, false) = true) as deleted_answers
from public.profiles p
left join public.attempts a on a.user_id = p.id
left join public.attempt_answers aa on aa.attempt_id = a.id
group by p.display_name
order by p.display_name;
```

Los `user_id` en `attempts` deben ser diferentes para Usuario A y Usuario B.

## 5. Prueba de articulos criticos separados

1. Entra como Usuario A.
2. Abre **Mi progreso** y selecciona un curso.
3. Revisa articulos criticos y plan de repaso.
4. Cierra sesion.
5. Entra como Usuario B.
6. Abre **Mi progreso**.
7. Verifica que articulos criticos y plan de repaso salgan solo de intentos de Usuario B.

La app calcula progreso desde el historial descargado para el `profile.id` autenticado. En modo nube no debe usar intentos de otro `profile.id`.

## 6. Prueba de borrado separado

Con Usuario B:

1. Entra en modo nube.
2. Ve a **Mi progreso > Zona de reinicio**.
3. Usa **Reiniciar progreso visible en nube**.
4. Revisa **Verificar conteo nube**.
5. Confirma que Usuario B tenga intentos eliminados logicamente.
6. Cierra sesion.
7. Entra como Usuario A.
8. Confirma que el progreso de Usuario A se conserva.

Consulta SQL:

```sql
select
  p.display_name,
  a.id,
  a.attempt_type,
  a.is_deleted,
  a.deleted_at,
  a.deleted_reason
from public.attempts a
join public.profiles p on p.id = a.user_id
order by p.display_name, a.finished_at desc;
```

## 7. Prueba student/admin

Usuario `student` debe poder:

- iniciar sesion;
- leer cursos, niveles, retos, materiales y preguntas activas;
- hacer quiz, evaluacion y simulacro;
- guardar sus propios intentos;
- ver su propio progreso;
- exportar su propio respaldo de nube.

Usuario `student` no debe poder:

- editar estructura academica;
- modificar preguntas;
- exportar respaldo admin;
- ver o modificar intentos de otros usuarios.

Usuario `admin` debe poder:

- entrar al Modo Diseñador;
- gestionar estructura academica;
- gestionar banco de preguntas;
- exportar respaldos admin;
- estudiar y guardar intentos como cualquier usuario.

## 8. Prueba de sesion cruzada

1. Entra con Usuario A.
2. Recarga la pagina.
3. Confirma que sigue Usuario A.
4. Cierra sesion.
5. Entra con Usuario B.
6. Confirma en el diagnostico que el `profile id` cambio.
7. Abre Mi progreso y confirma que no hay datos de Usuario A.

## 9. Prueba en incognito o segundo navegador

1. Abre una ventana incognito o un segundo navegador.
2. Entra con Usuario B.
3. Activa/usa modo nube.
4. Verifica que la estructura y preguntas vienen de Supabase.
5. Haz un quiz.
6. Cierra y vuelve a entrar.
7. Confirma que el progreso se conserva.

## 10. RLS recomendado

Estas politicas deben existir o tener equivalentes:

- `profiles`: usuario lee su perfil; admin puede gestionar roles si se permite.
- `courses`, `levels`, `challenges`, `study_materials`: usuarios autenticados leen datos activos; admin escribe.
- `questions`: usuarios autenticados leen preguntas activas; admin inserta/actualiza/desactiva.
- `attempts`: usuario lee/inserta/actualiza solo intentos de su `profile.id`; admin puede gestionar si hace falta.
- `attempt_answers`: usuario accede solo a respuestas de sus propios intentos; admin puede gestionar si hace falta.

SQL de comprobacion de politicas:

```sql
select schemaname, tablename, policyname, cmd, roles
from pg_policies
where schemaname = 'public'
  and tablename in (
    'profiles',
    'courses',
    'levels',
    'challenges',
    'study_materials',
    'questions',
    'attempts',
    'attempt_answers'
  )
order by tablename, policyname;
```

## 11. Errores comunes

- Si el student no ve preguntas, revisa politica `select` sobre `questions` y que `active = true`.
- Si el quiz guarda local pero no en Supabase, revisa politicas `insert` en `attempts` y `attempt_answers`.
- Si Mi progreso sale vacio para un usuario con intentos, presiona **Sincronizacion en la nube > Progreso e historial > Actualizar estado de progreso** y revisa el diagnostico.
- Si ves intentos de otro usuario, revisa RLS de `attempts` y que la app este en modo nube con el perfil correcto.
- Si borrar progreso no afecta Mi progreso, verifica que existen las columnas `is_deleted`, `deleted_at` y `deleted_reason`.
