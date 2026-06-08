# Despliegue en GitHub Pages

Esta guia deja la app lista para publicarse como sitio estatico con Vite, GitHub Pages y Supabase.

## 1. Variables locales

Crea un archivo `.env` en la raiz del proyecto:

```env
VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
VITE_SUPABASE_ANON_KEY=TU_ANON_KEY
```

No subas `.env` a GitHub. El archivo ya esta en `.gitignore`.

El archivo `.env.example` debe quedarse sin claves reales:

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

Nunca uses una `service_role key` en React, Vite ni GitHub Pages.

## 2. Configuracion de Vite

`vite.config.js` calcula el `base` automaticamente cuando GitHub Actions compila el proyecto:

```js
base: `/${nombre-del-repositorio}/`
```

Si tu repositorio se llama `juego-estudio-concurso`, la URL sera:

```text
https://TU-USUARIO.github.io/juego-estudio-concurso/
```

Si el repositorio tiene otro nombre, no debes tocar el codigo si usas GitHub Actions. Vite toma el nombre desde `GITHUB_REPOSITORY`.

Para forzar manualmente otro base path:

```powershell
$env:VITE_BASE_PATH='/NOMBRE-DEL-REPO/'
npm.cmd run build
```

## 3. Configurar GitHub Actions

En GitHub entra a:

```text
Settings > Secrets and variables > Actions
```

Agrega:

- `VITE_SUPABASE_URL` como variable o secret.
- `VITE_SUPABASE_ANON_KEY` preferiblemente como secret.

El workflow `.github/workflows/deploy.yml` usa esos valores al ejecutar `npm run build`.

## 4. Activar GitHub Pages

1. Sube el proyecto a GitHub.
2. Entra a **Settings > Pages**.
3. En **Build and deployment**, selecciona **GitHub Actions**.
4. Haz push a `main`.
5. Abre la pestana **Actions** y espera a que termine el workflow.
6. En **Settings > Pages** veras la URL publica.

## 5. Probar localmente antes de publicar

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

Previsualizar la compilacion:

```powershell
npm.cmd run preview
```

## 6. Assets publicos

Los documentos deben estar en:

```text
public/assets/docs/
```

Los sonidos opcionales deben estar en:

```text
public/assets/sounds/
```

En los datos puedes registrar rutas como:

```text
/assets/docs/constitucion_Arts_1_al_20.docx
/assets/sounds/correct.mp3
```

La app normaliza esas rutas con `import.meta.env.BASE_URL`, por eso funcionan en desarrollo y bajo `/NOMBRE-DEL-REPO/` en GitHub Pages.

## 7. Prueba desde celular

1. Abre la URL publica en el navegador del celular.
2. Inicia sesion como `student`.
3. Verifica dashboard, curso, nivel y reto.
4. Abre un material de estudio.
5. Haz un quiz de reto.
6. Haz una evaluacion de nivel.
7. Haz un simulacro pequeno.
8. Revisa **Mi progreso**.
9. Cierra sesion.
10. Vuelve a iniciar sesion y confirma que el progreso sigue en modo nube.

## 8. Prueba como admin desde PC

1. Inicia sesion como admin.
2. Entra a **Modo Disenador**.
3. Revisa cursos, niveles, retos y materiales.
4. Revisa banco de preguntas.
5. Exporta banco de preguntas.
6. Exporta respaldo administrativo.
7. Confirma que no aparecen errores de permisos.

## 9. Prueba como student desde celular

1. Inicia sesion como student.
2. Confirma que no puede entrar a funciones administrativas.
3. Confirma que puede estudiar, responder y ver solo su progreso.
4. Confirma que no puede modificar estructura ni preguntas.

## 10. Checklist responsive

- Login.
- Dashboard.
- Cursos.
- Niveles.
- Retos.
- Materiales.
- Quiz.
- Evaluacion de nivel.
- Simulacro.
- Resultados.
- Mi progreso.
- Modo Disenador en PC.
- Respaldo de datos.

Revisa que no haya textos desbordados, botones demasiado pequenos, tablas salidas de pantalla ni modales dificiles de cerrar.

## 11. Problemas comunes

Pantalla en blanco en GitHub Pages:

- Revisa que **Settings > Pages** use GitHub Actions.
- Revisa que el workflow haya terminado correctamente.
- Revisa que el `base` corresponda al nombre del repositorio.

Error de variables de entorno:

- Confirma `VITE_SUPABASE_URL`.
- Confirma `VITE_SUPABASE_ANON_KEY`.
- Recuerda que Vite solo expone variables que empiezan por `VITE_`.

Error de login Supabase:

- Revisa que la URL publicada este permitida en Supabase Auth si configuraste restricciones.
- Revisa email/password o confirmacion de correo.

Error de permisos RLS:

- Verifica el role en `profiles`.
- Verifica politicas de `courses`, `levels`, `challenges`, `study_materials`, `questions`, `attempts` y `attempt_answers`.

PDF o Word no abre:

- Confirma que el archivo exista en `public/assets/docs/`.
- Confirma que la ruta registrada empiece por `/assets/docs/`.
- Respeta mayusculas y minusculas del nombre del archivo.

Sonidos no cargan:

- Los sonidos son opcionales.
- Si quieres usarlos, coloca `correct.mp3`, `wrong.mp3` y `success.mp3` en `public/assets/sounds/`.

Progreso no aparece:

- Confirma que estas en modo nube.
- Confirma que la fuente de progreso este en Supabase.
- Confirma que los intentos no esten marcados como eliminados.

Admin sin permisos:

- Revisa que `profiles.role` sea `admin`.
- Cierra sesion y vuelve a iniciar sesion.

Student con botones de admin:

- Revisa que `profiles.role` sea `student`.
- La seguridad real depende de RLS; ocultar botones solo mejora la interfaz.
