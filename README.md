# Academia Jurídica DIAN

Aplicación web para estudiar con cursos, niveles, retos, quizzes de reto y evaluaciones de Jefe de nivel.

## Importar preguntas desde Excel

La app permite cargar preguntas desde archivos `.xlsx`. No usa CSV, para evitar problemas con textos jurídicos largos que contienen comas, punto y coma, comillas o saltos de línea.

## Descargar la plantilla

1. Entra a la aplicación.
2. Ve al dashboard.
3. Haz clic en **Modo Diseñador**.
4. Entra con la clave simple.
5. Abre la pestaña **Importar preguntas**.
6. Haz clic en **Descargar plantilla Excel**.

La plantilla contiene tres hojas:

- **Preguntas**: hoja donde debes diligenciar las preguntas.
- **Instrucciones**: explica el significado de cada columna.
- **Catalogos**: muestra los `cursoId`, `nivelId`, `retoId` y la ruta completa disponible en la app.

## Columnas obligatorias

No cambies estos encabezados:

```text
id
cursoId
nivelId
retoId
Subnivel
Tipo
Norma
Articulo
Pregunta
OpcionA
OpcionB
OpcionC
Respuesta
Transcripcion literal
Justificacion
```

Puedes agregar columnas adicionales, pero la app las ignorará.

## Cómo llenar el Excel

- `id`: identificador único de la pregunta. No puede repetirse.
- `cursoId`: debe coincidir con un curso existente.
- `nivelId`: debe coincidir con un nivel existente dentro del curso indicado.
- `retoId`: debe coincidir con un reto existente dentro del nivel y curso indicados.
- `Subnivel`: dificultad de `1` a `5`. Define dónde puede aparecer la pregunta.
- `Tipo`: campo clasificatorio opcional, por ejemplo teórica, de caso, literal, procedimental, interpretativa, de plazo, de sanción o de competencia. No define si la pregunta va a quiz o evaluación.
- `Norma`: nombre de la norma.
- `Articulo`: artículo relacionado.
- `Pregunta`: enunciado.
- `OpcionA`, `OpcionB`, `OpcionC`: opciones de respuesta.
- `Respuesta`: solo `A`, `B` o `C`.
- `Transcripcion literal`: texto normativo literal o fragmento de apoyo.
- `Justificacion`: explicación de la respuesta correcta.

## Relación Curso > Nivel > Reto

Cada pregunta debe apuntar a un reto específico:

```text
Curso
  Nivel
    Reto
      Preguntas
```

Ejemplo:

```text
cursoId: constitucion-politica
nivelId: nivel-01
retoId: reto-01
```

Usa la hoja **Catalogos** de la plantilla para copiar los ids correctos.

`nivelId` y `retoId` no tienen que ser únicos globalmente. Pueden repetirse en cursos distintos, o incluso en niveles distintos, porque la ubicación real de una pregunta se determina por la ruta completa:

```text
cursoId / nivelId / retoId
```

Ejemplos válidos si existen en el catálogo:

```text
constitucion-politica / nivel-01 / reto-01
derecho-administrativo / nivel-01 / reto-01
```

El `id` interno de cursos, niveles y retos no debe cambiarse si ya tienes preguntas, progreso o historial. El nombre visible sí puede cambiar.

## Validaciones

Antes de importar, la app valida:

- columnas faltantes;
- ids vacíos o repetidos;
- campos obligatorios vacíos;
- `Subnivel` fuera de 1 a 5;
- `Respuesta` diferente de A, B o C;
- `cursoId` inexistente;
- `nivelId` inexistente dentro del curso indicado;
- `retoId` inexistente dentro del nivel indicado;
- filas completamente vacías, que se ignoran.

Si `Tipo` está vacío, la app muestra una advertencia, no un error crítico.

## Subnivel y selección de preguntas

El campo `Subnivel` representa la dificultad y determina el uso de la pregunta:

- `1`, `2` y `3`: pueden aparecer en **Quiz de reto**.
- `3`, `4` y `5`: pueden aparecer en **Evaluación de Nivel**.
- `3`: puede aparecer en ambos.

El campo `Tipo` es solo informativo o clasificatorio. No filtra ni excluye preguntas del quiz o de la evaluación.

La selección es aleatoria, pero respeta una distribución objetivo por dificultad:

### Quiz de reto

Total: `5` preguntas.

```text
Subnivel 1: 2 preguntas
Subnivel 2: 2 preguntas
Subnivel 3: 1 pregunta
```

La app filtra por:

```text
cursoId + nivelId + retoId + Subnivel 1 a 3
```

### Evaluación de Nivel

Total: `12` preguntas.

```text
Subnivel 3: 4 preguntas
Subnivel 4: 5 preguntas
Subnivel 5: 3 preguntas
```

La app filtra por:

```text
cursoId + nivelId + Subnivel 3 a 5
```

incluyendo todos los retos de ese nivel.

Si no hay suficientes preguntas en un Subnivel, la app intenta completar con otros Subniveles permitidos. Si aun así faltan preguntas, muestra una advertencia clara y no inicia la actividad incompleta.

Si hay errores, la app muestra una tabla con:

- número de fila;
- id de pregunta;
- campo;
- descripción del error.

Puedes cancelar, corregir el Excel y volver a cargarlo. También puedes importar solo las preguntas válidas.

## Reemplazo de preguntas

Si una pregunta importada tiene el mismo `id` que una pregunta existente, la app muestra una advertencia. Solo se reemplaza si confirmas.

## Administrador del banco de preguntas

En **Modo Diseñador > Banco de preguntas** puedes administrar el banco sin editar archivos del proyecto.

Funciones principales:

- descargar el banco completo en Excel;
- descargar solo preguntas importadas;
- cargar un Excel corregido;
- agregar solo preguntas nuevas;
- actualizar preguntas existentes por `id`;
- reemplazar todo el banco importado;
- reemplazar solo preguntas de un curso, nivel o reto;
- buscar y filtrar preguntas;
- ver detalle de una pregunta;
- editar preguntas importadas;
- activar o desactivar preguntas;
- eliminar preguntas importadas por id o por alcance.

El Excel del banco usa estas columnas:

```text
id
cursoId
nivelId
retoId
Subnivel
Tipo
Norma
Articulo
Pregunta
OpcionA
OpcionB
OpcionC
Respuesta
Transcripcion literal
Justificacion
activo
fechaCreacion
fechaActualizacion
```

El campo `id` sigue siendo unico global. Si corriges una pregunta en Excel, conserva el mismo `id` para que la app pueda actualizarla.

### Modos de importacion del banco

- **Agregar solo preguntas nuevas**: importa ids que no existen y omite ids repetidos.
- **Actualizar existentes por id**: reemplaza campos de preguntas existentes y tambien agrega nuevas.
- **Reemplazar todo el banco importado**: borra preguntas importadas actuales y carga el Excel como banco nuevo. Requiere doble confirmacion.
- **Reemplazar por curso**: borra solo importadas del `cursoId` seleccionado y carga las del Excel para ese curso.
- **Reemplazar por nivel**: borra solo importadas del `cursoId + nivelId`.
- **Reemplazar por reto**: borra solo importadas del `cursoId + nivelId + retoId`.

Antes de reemplazar, exporta un respaldo completo desde **Respaldo de datos**.

### Preguntas inactivas

La columna `activo` es opcional. Si esta vacia, la app asume `TRUE`.

Valores que desactivan una pregunta:

```text
false
FALSE
No
0
inactivo
```

Las preguntas inactivas:

- no aparecen en Quiz de reto;
- no aparecen en Evaluacion de nivel;
- siguen apareciendo en el Banco de preguntas;
- pueden reactivarse despues.

## Guardado

Las preguntas importadas se guardan en `localStorage`, sin backend ni base de datos. La app combina las preguntas base con las importadas y las usa en:

- quizzes de reto;
- evaluaciones de Jefe de nivel;
- estadísticas y artículos fallados.

## Materiales de estudio PDF, Word y enlaces

La app permite asociar materiales a tres niveles:

- curso;
- nivel;
- reto.

Los documentos locales deben guardarse dentro de:

```text
public/assets/docs/
```

Ejemplo:

```text
public/assets/docs/constitucion_Arts_1_al_20.docx
```

En `src/data/courses.js` se referencian dentro de la propiedad `materiales`:

```js
materiales: [
  {
    id: 'mat-001',
    titulo: 'Constitucion Politica - Articulo 1',
    tipo: 'word',
    archivo: '/assets/docs/constitucion_Arts_1_al_20.docx',
    descripcion: 'Texto y explicacion del articulo 1'
  }
]
```

Para Word:

```js
{
  id: 'mat-002',
  titulo: 'Ficha editable - Articulo 1',
  tipo: 'word',
  archivo: '/assets/docs/constitucion_Arts_1_al_20.docx',
  descripcion: 'Documento editable de repaso'
}
```

Para enlaces externos:

```js
{
  id: 'mat-003',
  titulo: 'Texto constitucional en linea',
  tipo: 'enlace',
  url: 'https://www.secretariasenado.gov.co/senado/basedoc/constitucion_politica_1991.html',
  descripcion: 'Consulta externa'
}
```

Materiales del curso: agrega `materiales` en el objeto del curso.

Materiales del nivel: agrega `materiales` en el objeto del nivel.

Materiales del reto: agrega `materiales` en el objeto del reto.

Los PDF se pueden abrir en una nueva pestana y, si el navegador lo permite, se muestran embebidos en la pantalla **Material de estudio**. Los Word se abren como descarga o archivo externo. Los enlaces se abren en nueva pestana.

Para GitHub Pages, la app normaliza las rutas usando `BASE_URL`, por eso puedes escribir rutas como `/assets/docs/...` en los datos y publicarlas desde `public/assets/docs/`.

## Modo Diseñador de contenido

Desde el dashboard puedes entrar a **Modo Diseñador**. La clave simple inicial es:

```text
admin123
```

Solo el usuario interno `admin` puede acceder al Modo Diseñador. Este usuario se crea automaticamente si no existe y no puede eliminarse desde la app.

Este modo permite administrar:

- cursos;
- niveles;
- retos;
- materiales;
- catalogo de ids;
- importacion de preguntas.

La estructura base vive en:

```text
src/data/courses.js
```

Los cambios hechos desde el Modo Diseñador se guardan en `localStorage` con preferencia sobre la estructura base. Esto significa:

- `courses.js` sirve como datos iniciales;
- `localStorage` guarda la estructura personalizada;
- la app usa la estructura personalizada si existe;

Regla importante: el id interno debe permanecer estable.

Ejemplo:

```text
cursoId: constitucion-politica
nivelId: nivel-01
retoId: reto-01
```

Puedes cambiar los nombres visibles del curso, nivel o reto sin romper preguntas, quizzes, evaluaciones, estadisticas, progreso o historial, porque esos datos se conectan por ids internos y no por el nombre visible.

La plantilla Excel descargable usa siempre el catalogo activo. Si creas cursos, niveles o retos en Modo Diseñador, la hoja **Catalogos** de la plantilla se actualiza con esos ids.

## Enfoque de entrenamiento

La app no usa puntos, rangos, medallas ni recompensas decorativas. La motivacion se basa en diagnostico objetivo:

- dominio por articulo;
- indice de preparacion;
- articulos criticos;
- plan de repaso;
- quiz de recuperacion;
- evolucion del desempeno.

## Semaforo de dominio

Cada articulo puede tener un estado segun porcentaje acumulado de aciertos:

- Rojo: menos de 60%.
- Amarillo: 60% a 79%.
- Verde: 80% a 89%.
- Dominado: 90% o mas.

El semaforo aparece en resultados y estadisticas para indicar donde conviene repasar.

## Indice de preparacion

El indice de preparacion se muestra como porcentaje. La formula es conservadora para evitar que un solo reto aprobado infle el avance de todo el curso:

```text
desempeno bruto = 70% aciertos acumulados + 30% desempeno reciente
factor de cobertura = cobertura de articulos respondidos, con minimo tecnico de 15%
indice de preparacion = desempeno bruto * factor de cobertura
```

Se calcula de forma general y tambien por curso, nivel y reto. Si la cobertura es baja, el indice sera bajo aunque el ultimo quiz haya sido aprobado.

## Articulos criticos y plan de repaso

Los articulos criticos se priorizan por:

- mas errores;
- menor porcentaje de acierto;
- fallos recientes;
- baja cobertura.

El plan de repaso sugerido muestra hasta tres prioridades con razon concreta y acceso a:

- material de estudio;
- quiz de recuperacion.

## Quiz de recuperacion

El Quiz de recuperacion no reemplaza el Quiz de reto ni la Evaluacion de nivel. Sirve para corregir debilidades:

- preguntas falladas;
- articulos criticos;
- reto debil;
- articulo especifico.

Los resultados se guardan en historial con tipo:

```text
recuperacion
```

## Simulacro de concurso

El **Simulacro** es un modo examen serio. Se accede desde:

- dashboard;
- vista del curso;
- Mi progreso del curso.

Sirve para practicar un curso completo o varios niveles seleccionados sin retroalimentacion inmediata.

Configuracion inicial:

- 20 preguntas;
- Subnivel 3 a 5;
- niveles seleccionables;
- tiempo limite opcional;
- resultado solo al final.

Durante el simulacro:

- no se muestra si una respuesta es correcta o incorrecta;
- puedes navegar entre preguntas;
- puedes cambiar respuestas antes de finalizar;
- se muestran respondidas y pendientes;
- si finalizas con preguntas sin responder, la app muestra advertencia.

La seleccion usa distribucion controlada por dificultad. Para 20 preguntas, intenta aproximar:

```text
Subnivel 3: 6 preguntas
Subnivel 4: 6 preguntas
Subnivel 5: 8 preguntas
```

Si faltan preguntas de una dificultad, la app completa con otros Subniveles permitidos y muestra advertencia.

Al finalizar muestra:

- porcentaje;
- aciertos;
- errores;
- preguntas sin responder;
- tiempo usado;
- resultado por nivel;
- articulos fallados;
- transcripcion literal;
- justificacion;
- diagnostico final;
- siguiente accion recomendada.

El intento se guarda en historial con tipo:

```text
simulacro
```

Ese intento alimenta Mi progreso, articulos criticos, indice de preparacion, historial reciente y recomendaciones.

## Evolucion del desempeno

En Mi progreso se compara:

- primer intento;
- ultimo intento;
- mejor intento;
- mejora o retroceso en puntos porcentuales;
- tendencia: mejorando, estable o bajando.

## Sonidos discretos

La interfaz tiene una preferencia `Sonido on/off` guardada en `localStorage`. Se puede activar o desactivar desde el encabezado de la app.

Los archivos opcionales deben ubicarse en:

```text
public/assets/sounds/
```

Nombres esperados:

```text
correct.mp3
wrong.mp3
success.mp3
```

Rutas usadas por la app:

```text
/assets/sounds/correct.mp3
/assets/sounds/wrong.mp3
/assets/sounds/success.mp3
```

Uso:

- `correct.mp3`: respuesta correcta.
- `wrong.mp3`: respuesta incorrecta.
- `success.mp3`: finalizacion de quiz, recuperacion o evaluacion.

Si los archivos no existen, la app no falla. Para cambiar los sonidos, reemplaza esos `.mp3` manteniendo los mismos nombres.

Las animaciones son sobrias y se reducen automaticamente si el usuario tiene activada la preferencia del sistema para reducir movimiento.

## Respaldo de datos

La app guarda datos importantes en `localStorage`. Para evitar perdidas, entra a:

```text
Dashboard > Modo Diseñador > Respaldo de datos
```

Desde ahi puedes descargar un archivo `.json` con un respaldo completo.

Para pruebas reales con dos cuentas Supabase, revisa [MULTIUSER_TESTS.md](MULTIUSER_TESTS.md).

Para auditoria final de roles, RLS, secretos y produccion, revisa [SECURITY_CHECKLIST.md](SECURITY_CHECKLIST.md).

### Respaldo local

El respaldo local completo incluye:

- version del esquema;
- fecha de exportacion;
- estructura personalizada de cursos, niveles, retos y materiales;
- preguntas importadas;
- usuarios;
- usuario activo;
- progreso por usuario;
- historial de intentos;
- configuracion de sonidos.

Nombre sugerido generado por la app:

```text
respaldo-juego-estudio-YYYY-MM-DD.json
```

### Respaldo nube con Supabase

Cuando entras en **modo nube**, la pantalla separa las acciones para no mezclar datos:

- **Respaldo nube**: cada usuario autenticado puede exportar su propio perfil, intentos y respuestas.
- **Respaldo admin**: solo un perfil con `role = admin` puede exportar estructura academica, banco de preguntas y respaldo administrativo.
- **Restaurar nube**: valida primero el JSON y pide confirmacion antes de escribir datos en Supabase.

Los respaldos nube incluyen:

- `origin: "supabase"`;
- `backupType`;
- version de esquema;
- fecha de exportacion;
- usuario que exporto;
- conteos de cursos, preguntas, intentos, respuestas y materiales;
- datos exportados segun el tipo de respaldo.

Tipos principales:

- `cloud-user-progress`: perfil propio, intentos propios y respuestas propias.
- `cloud-academic-structure`: cursos, niveles, retos y materiales.
- `cloud-question-bank`: banco de preguntas de Supabase.
- `cloud-admin-full`: estructura, preguntas, importaciones y datos globales permitidos por RLS.

Reglas de permisos:

- Un usuario `student` puede exportar y restaurar solo sus propios datos de progreso si las politicas RLS lo permiten.
- Un usuario `admin` puede respaldar/restaurar estructura academica y banco de preguntas.
- Nunca uses `service_role` en el frontend.
- Antes de restaurar datos en Supabase, exporta primero un respaldo actualizado.

## Importar respaldo

En **Respaldo de datos**, selecciona un archivo `.json` exportado por la app. Antes de restaurar, la pantalla valida:

- que sea JSON valido;
- que pertenezca a esta app;
- que tenga version de esquema;
- que contenga datos reconocidos;
- resumen de cursos, preguntas, usuarios, intentos y materiales.

La restauracion tiene dos modos:

- **Reemplazar datos actuales**: borra o reemplaza los bloques incluidos en el respaldo.
- **Fusionar con datos actuales**: conserva lo actual y agrega lo del respaldo.

Cuando hay conflictos de ids, puedes elegir:

- conservar el dato actual;
- reemplazarlo con el dato del respaldo.

La fusion evita duplicar preguntas con el mismo `id` e intenta evitar intentos repetidos usando fecha, usuario, tipo y preguntas respondidas.

Para respaldos Supabase, la app valida ademas:

- que `origin` sea `supabase`;
- que el `backupType` sea soportado;
- que existan los bloques esperados;
- que el respaldo de progreso pertenezca al usuario autenticado.

Si Supabase devuelve error de permisos, revisa las politicas RLS. En general deben permitir:

- `student`: leer/insertar sus propios `attempts` y `attempt_answers`;
- `admin`: leer/escribir `courses`, `levels`, `challenges`, `study_materials` y `questions`;
- usuarios autenticados: leer datos activos necesarios para estudiar.

## Exportaciones parciales

Tambien puedes exportar solo:

- estructura de cursos, niveles, retos y materiales;
- preguntas importadas;
- progreso e historial de todos los usuarios;
- progreso de un usuario;
- progreso de un curso para un usuario.

Estas exportaciones son utiles para mover solo una parte de la informacion sin tocar todo el proyecto.

## Reinicio seguro

La pantalla de respaldo incluye acciones avanzadas con doble confirmacion:

- borrar solo preguntas importadas;
- borrar progreso de un usuario;
- eliminar un usuario seleccionado, descargando primero un respaldo completo. El usuario `admin` no puede eliminarse;
- borrar progreso de un curso para un usuario;
- borrar estructura personalizada;
- restablecer la app a datos iniciales.

Antes de usar cualquiera de estas opciones, exporta un respaldo completo.

## Limitacion actual

`localStorage` es suficiente para esta version, pero depende del navegador y del equipo. Si borras datos del navegador o cambias de dispositivo sin respaldo, puedes perder informacion.

Recomendacion futura: migrar persistencia a Firebase, Supabase u otra base de datos para sincronizar usuarios, preguntas, progreso e historial.

## Publicar en GitHub Pages

La app esta preparada para publicarse como sitio estatico con Vite y GitHub Pages.

Guia completa de despliegue, variables, GitHub Actions, pruebas desde celular y problemas comunes:

```text
DEPLOYMENT.md
```

### Configuracion de Vite

El archivo `vite.config.js` calcula automaticamente el `base` cuando se compila en GitHub Actions:

```js
base: `/${nombre-del-repositorio}/`
```

Si tu repositorio se llama:

```text
juego-estudio-concurso
```

la app se publicara bajo:

```text
https://TU-USUARIO.github.io/juego-estudio-concurso/
```

Si necesitas forzar manualmente otro nombre de repositorio, puedes compilar con:

```powershell
npm.cmd run build -- --base=/NOMBRE-DEL-REPO/
```

o definir la variable:

```powershell
$env:VITE_BASE_PATH='/NOMBRE-DEL-REPO/'
npm.cmd run build
```

En desarrollo local usa normalmente:

```powershell
npm.cmd run dev
```

### Rutas de assets

Los documentos locales deben ir en:

```text
public/assets/docs/
```

Los sonidos opcionales deben ir en:

```text
public/assets/sounds/
```

En los datos puedes seguir usando rutas como:

```text
/assets/docs/mi-archivo.pdf
/assets/sounds/correct.mp3
```

La app las ajusta con `import.meta.env.BASE_URL`, por eso funcionan tanto en desarrollo como en GitHub Pages.

### Crear repositorio y subir proyecto

1. Crea un repositorio en GitHub, por ejemplo `juego-estudio-concurso`.
2. En tu proyecto local ejecuta:

```powershell
git init
git add .
git commit -m "Primera version"
git branch -M main
git remote add origin https://github.com/TU-USUARIO/juego-estudio-concurso.git
git push -u origin main
```

Si ya tienes repositorio creado, solo confirma que el remoto apunta al repo correcto:

```powershell
git remote -v
```

### Instalar y probar localmente

```powershell
npm.cmd install
npm.cmd run dev
```

Compilar:

```powershell
npm.cmd run build
```

Probar la version compilada:

```powershell
npm.cmd run preview
```

### Publicar con GitHub Actions

Este proyecto incluye:

```text
.github/workflows/deploy.yml
```

El flujo:

- instala dependencias con `npm ci`;
- ejecuta `npm run build`;
- publica la carpeta `dist` en GitHub Pages.

Para activarlo:

1. Sube el proyecto a GitHub.
2. En GitHub entra a **Settings > Pages**.
3. En **Build and deployment**, selecciona **GitHub Actions**.
4. Haz `push` a la rama `main`.
5. Revisa la pestaña **Actions** hasta que el despliegue termine.
6. Abre la URL publicada por GitHub Pages.

### Publicacion manual alternativa

Si no usas GitHub Actions, puedes compilar localmente:

```powershell
npm.cmd run build -- --base=/NOMBRE-DEL-REPO/
```

Luego debes publicar el contenido de `dist` en GitHub Pages usando la estrategia que prefieras. Para este proyecto se recomienda GitHub Actions.

## Advertencias sobre localStorage

La app guarda usuarios, progreso, preguntas importadas, estructura personalizada, respaldos internos y configuraciones en `localStorage`.

Importante:

- `localStorage` pertenece al navegador y al dispositivo.
- Si abres la app desde otro computador o celular, no veras el mismo progreso automaticamente.
- Para mover datos debes usar **Modo Diseñador > Respaldo de datos > Exportar respaldo completo**.
- Si limpias cache, datos del sitio o almacenamiento del navegador, puedes perder informacion.
- Antes de borrar usuarios, preguntas, progreso o estructura, exporta un respaldo completo.

## Almacenamiento de datos

Actualmente la app usa `localStorage` como mecanismo de persistencia local. Esto permite usar la aplicacion sin backend, pero los datos quedan asociados al navegador y dispositivo.

La capa de acceso a datos esta centralizada en:

```text
src/services/storageService.js
```

Ese servicio maneja:

- usuarios;
- usuario activo;
- progreso e historial;
- cursos personalizados;
- preguntas importadas;
- historial de importaciones;
- configuracion de sonidos;
- exportacion e importacion de datos internos;
- limpieza segura de claves conocidas.

Las claves actuales se mantienen para compatibilidad:

```text
legalQuizUsers
legalQuizActiveUser
legalQuizProgress
legalQuizCustomCourses
legalQuizImportedQuestions
legalQuizQuestionImportHistory
legalQuizSoundEnabled
```

No se cambiaron nombres de claves, por lo que los datos existentes en navegadores actuales siguen siendo compatibles.

En el futuro, si se migra a Firebase, Supabase u otra base de datos, la idea es reemplazar la implementacion interna de `storageService` y conservar la API publica que ya usa la app.

Para mover datos entre dispositivos hoy:

1. Entra como `admin`.
2. Ve a **Modo Diseñador > Respaldo de datos**.
3. Usa **Exportar respaldo completo**.
4. En el otro dispositivo, importa ese archivo JSON.

## Sincronizacion en la nube con Supabase

La app ya incluye una primera conexion progresiva con Supabase, sin reemplazar todavia `localStorage`.

Archivos principales:

```text
src/services/supabaseClient.js
src/services/cloudStorageService.js
.env.example
```

Variables necesarias:

```text
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

Uso recomendado:

1. Copia `.env.example` como `.env`.
2. Pega los valores de tu proyecto Supabase.
3. No subas `.env` a GitHub. El archivo ya esta incluido en `.gitignore`.
4. Ejecuta `npm.cmd run dev`.
5. Entra como usuario `admin`.
6. Ve a **Modo DiseÃ±ador > Sincronizacion en la nube**.
7. Usa **Probar conexion**.

En esta etapa, la sincronizacion manual permite preparar:

- estructura de cursos, niveles y retos;
- materiales;
- banco de preguntas.

El progreso de usuarios e historial siguen en `localStorage` hasta implementar la sincronizacion de intentos y progreso contra Supabase.

### Autenticacion Supabase

La pantalla inicial tiene dos caminos:

- **Modo local**: funciona como antes. El usuario y el progreso quedan guardados solo en este navegador.
- **Modo nube**: permite registrarse o iniciar sesion con Supabase Auth usando email y contrasena.

Para 4 usuarios conocidos se recomienda email y contrasena porque es mas claro que magic link para pruebas diarias: cada persona entra con su correo y clave, y puede cerrar sesion manualmente.

Al iniciar sesion o registrarse, la app crea o verifica un registro en la tabla:

```text
profiles
```

con:

```text
auth_user_id
display_name
role
created_at
updated_at
```

Importante: en este paso la autenticacion ya identifica al usuario en Supabase, pero el progreso, intentos e historial todavia no se migran automaticamente. Esa migracion queda para el siguiente paso.

Para cerrar sesion:

```text
Header > Salir nube
```

o desde la pantalla inicial, si ya hay una sesion Supabase activa.

### SQL recomendado para profiles

Si quieres endurecer las reglas de `profiles`, puedes ejecutar este bloque en Supabase SQL Editor. Mantiene lectura propia, permite crear perfil propio como `student`, permite actualizar el nombre visible sin tocar roles de otros usuarios y deja a los administradores gestionar perfiles.

```sql
alter table public.profiles
add column if not exists is_active boolean not null default true,
add column if not exists is_deleted boolean not null default false,
add column if not exists deleted_at timestamptz null,
add column if not exists deleted_reason text null;

drop policy if exists "Users can read own profile" on public.profiles;
drop policy if exists "Users can create own student profile" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;
drop policy if exists "Users can deactivate own profile" on public.profiles;
drop policy if exists "Admins can manage profiles" on public.profiles;

create policy "Users can read own profile"
on public.profiles
for select
using (auth_user_id = auth.uid());

create policy "Users can create own student profile"
on public.profiles
for insert
with check (
  auth_user_id = auth.uid()
  and role = 'student'
  and coalesce(is_deleted, false) = false
);

create policy "Users can update own student profile"
on public.profiles
for update
using (
  auth_user_id = auth.uid()
  and role = 'student'
)
with check (
  auth_user_id = auth.uid()
  and role = 'student'
);

create policy "Users can deactivate own profile"
on public.profiles
for update
using (
  auth_user_id = auth.uid()
  and role = 'student'
)
with check (
  auth_user_id = auth.uid()
  and role = 'student'
  and is_active = false
);

create policy "Admins can manage profiles"
on public.profiles
for all
using (public.is_admin())
with check (public.is_admin());
```

Importante: desactivar un perfil desde la app no borra la cuenta de `auth.users`. Supabase Auth solo debe eliminarse desde backend seguro o manualmente desde el panel de Supabase. La app bloquea el acceso porque `profiles.is_active = false` o `profiles.is_deleted = true`.

Para que tu usuario pueda editar estructura academica en Supabase, debe tener rol `admin`. Puedes convertir tu perfil actual reemplazando el email:

```sql
update public.profiles
set role = 'admin'
where auth_user_id = (
  select id
  from auth.users
  where email = 'TU-CORREO@EJEMPLO.COM'
);
```

### Sincronizar estructura academica

El Paso 14C sincroniza solo:

- cursos;
- niveles;
- retos;
- materiales de estudio.

No sincroniza todavia:

- preguntas;
- intentos;
- progreso;
- estadisticas.

La pantalla esta en:

```text
Modo Diseñador > Sincronizacion en la nube > Estructura academica
```

Opciones disponibles:

- **Actualizar estado Supabase**: consulta cuantos cursos, niveles, retos y materiales hay en la nube.
- **Subir estructura local a Supabase**: envia la estructura visible actual a `courses`, `levels`, `challenges` y `study_materials`.
- **Descargar estructura desde Supabase**: trae la estructura remota y permite fusionar o reemplazar la local.
- **Comparar estructura local vs Supabase**: muestra elementos solo locales, solo remotos y conflictos de nombres visibles.
- **Usar Supabase como fuente principal en modo nube**: descarga la estructura remota, la usa en pantalla y deja una copia en `localStorage`.

Reglas:

- En **modo local**, la app sigue usando `localStorage`.
- En **modo nube**, puedes activar Supabase como fuente principal de estructura.
- `localStorage` sigue funcionando como respaldo local.
- Los nombres visibles pueden cambiar sin romper ids.
- `course.id` es unico global.
- `level.id` es unico dentro de `course_id`.
- `challenge.id` es unico dentro de `course_id + level_id`.

### Sincronizar banco de preguntas con Supabase

El Paso 14D sincroniza la tabla:

```text
questions
```

Mapeo de campos:

```text
id -> id
cursoId -> course_id
nivelId -> level_id
retoId -> challenge_id
Subnivel -> sublevel
Tipo -> type
Norma -> norm
Articulo -> article
Pregunta -> question_text
OpcionA -> option_a
OpcionB -> option_b
OpcionC -> option_c
Respuesta -> correct_answer
Transcripcion literal -> literal_transcription
Justificacion -> justification
activo -> active
```

La pantalla esta en:

```text
Modo Diseñador > Sincronizacion en la nube > Banco de preguntas en Supabase
```

Opciones disponibles:

- **Actualizar estado de preguntas**: cuenta preguntas totales, activas e inactivas en Supabase.
- **Subir preguntas locales a Supabase**: valida rutas contra `courses`, `levels` y `challenges`, detecta nuevas/actualizables y hace `upsert` por `id`.
- **Descargar preguntas desde Supabase**: permite fusionar o reemplazar el banco importado local.
- **Comparar preguntas local vs Supabase**: muestra preguntas solo locales, solo remotas, contenido diferente, activo diferente y rutas invalidas.
- **Actualizar preguntas existentes por id**: usa el mismo flujo de `upsert` por `id`.
- **Reemplazar banco de preguntas en Supabase**: no borra fisicamente; primero desactiva el banco remoto (`active = false`) y luego sube el banco local como version actual.
- **Usar Supabase como fuente principal de preguntas en modo nube**: quizzes, evaluaciones, simulacros y recuperacion usan preguntas descargadas de Supabase.

Reglas:

- En **modo local**, las actividades siguen usando preguntas locales.
- En **modo nube**, si activas Supabase como fuente principal de preguntas, las actividades usan `questions` desde Supabase.
- `active = false` significa que la pregunta queda en el banco, pero no sale en quiz, evaluacion, simulacro ni recuperacion.
- `type` es solo informativo.
- `sublevel` define dificultad.
- El `id` de la pregunta debe ser unico globalmente.
- Todavia no se sincronizan intentos, historial ni progreso.

SQL recomendado para RLS de `questions`:

```sql
drop policy if exists "Authenticated users can read active questions" on public.questions;
drop policy if exists "Admins can manage questions" on public.questions;

create policy "Authenticated users can read active questions"
on public.questions
for select
using (auth.role() = 'authenticated' and active = true);

create policy "Admins can read all questions"
on public.questions
for select
using (public.is_admin());

create policy "Admins can insert questions"
on public.questions
for insert
with check (public.is_admin());

create policy "Admins can update questions"
on public.questions
for update
using (public.is_admin())
with check (public.is_admin());
```

### Sincronizar progreso e historial con Supabase

La seccion esta en:

```text
Modo Diseñador > Sincronizacion en la nube > Progreso e historial
```

Sincroniza:

- intentos locales del usuario actual;
- respuestas individuales de cada intento;
- historial descargado desde Supabase para el usuario autenticado.

Tablas usadas:

```text
attempts
attempt_answers
```

Opciones disponibles:

- **Actualizar estado de progreso**: cuenta intentos y respuestas en Supabase.
- **Subir mi historial local a Supabase**: sube solo el historial del usuario actual.
- **Descargar mi historial desde Supabase**: permite fusionar o reemplazar el historial local del usuario actual.
- **Comparar historial local vs Supabase**: muestra intentos solo locales, solo remotos y posibles duplicados.
- **Usar Supabase como fuente principal de progreso en modo nube**: `Mi progreso`, historial y calculos usan el historial descargado desde Supabase.

Duplicados:

La app evita duplicar intentos usando una clave estable basada en:

```text
user_id
attempt_type
course_id
level_id
challenge_id
finished_at
total_questions
percentage
```

Si falla la sincronizacion:

- el intento no se pierde;
- sigue guardado en `localStorage`;
- puedes reintentar la subida despues.

En este paso siguen en `localStorage` como respaldo:

- usuario local activo;
- copia local del historial;
- estructura local;
- preguntas importadas;
- configuracion de sonidos;
- respaldos.

SQL recomendado para RLS de progreso:

```sql
drop policy if exists "Users can read own attempts" on public.attempts;
drop policy if exists "Users can insert own attempts" on public.attempts;
drop policy if exists "Admins can read all attempts" on public.attempts;
drop policy if exists "Users can read own attempt answers" on public.attempt_answers;
drop policy if exists "Users can insert own attempt answers" on public.attempt_answers;
drop policy if exists "Admins can read all attempt answers" on public.attempt_answers;

create policy "Users can read own attempts"
on public.attempts
for select
using (
  user_id in (
    select id from public.profiles where auth_user_id = auth.uid()
  )
);

create policy "Users can insert own attempts"
on public.attempts
for insert
with check (
  user_id in (
    select id from public.profiles where auth_user_id = auth.uid()
  )
);

create policy "Admins can read all attempts"
on public.attempts
for select
using (public.is_admin());

create policy "Users can read own attempt answers"
on public.attempt_answers
for select
using (
  attempt_id in (
    select a.id
    from public.attempts a
    join public.profiles p on p.id = a.user_id
    where p.auth_user_id = auth.uid()
  )
);

create policy "Users can insert own attempt answers"
on public.attempt_answers
for insert
with check (
  attempt_id in (
    select a.id
    from public.attempts a
    join public.profiles p on p.id = a.user_id
    where p.auth_user_id = auth.uid()
  )
);

create policy "Admins can read all attempt answers"
on public.attempt_answers
for select
using (public.is_admin());
```

Antes de subir o descargar datos de Supabase, usa:

```text
Modo DiseÃ±ador > Respaldo de datos > Exportar respaldo completo
```

Nota importante: con RLS activo, Supabase exige sesion autenticada para leer o escribir. Para subir estructura y preguntas, el perfil autenticado debera tener `role = admin` en la tabla `profiles`.

## Checklist antes de publicar

Antes de compartir la URL de GitHub Pages, revisa:

- [ ] La app abre en local con `npm.cmd run dev`.
- [ ] `npm.cmd run build` funciona sin errores.
- [ ] `npm.cmd run preview` muestra la app compilada.
- [ ] La seleccion de usuario funciona.
- [ ] El dashboard carga correctamente.
- [ ] Curso > Nivel > Reto funciona.
- [ ] Quiz de reto funciona.
- [ ] Evaluacion de nivel funciona.
- [ ] Simulacro funciona.
- [ ] Mi progreso carga por curso.
- [ ] Importar Excel funciona.
- [ ] Exportar banco de preguntas funciona.
- [ ] Respaldo completo funciona.
- [ ] Restaurar respaldo funciona con un archivo de prueba.
- [ ] Materiales PDF/Word abren desde `public/assets/docs/`.
- [ ] Sonidos no rompen la app si faltan archivos.
- [ ] La app se ve bien en computador.
- [ ] La app se ve bien en tablet.
- [ ] La app se ve bien en celular.

## Comandos

Instalar dependencias:

```powershell
npm.cmd install
```

Ejecutar en desarrollo:

```powershell
npm.cmd run dev
```

Compilar:

```powershell
npm.cmd run build
```
