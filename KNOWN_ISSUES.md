# Known Issues

Lista de limitaciones y riesgos conocidos antes de usar la app en producción real.

## localStorage

- La app guarda usuarios, progreso, historial, estructura personalizada y preguntas importadas en `localStorage`.
- `localStorage` depende del navegador y del dispositivo.
- Si usas otro computador o celular, no verás automáticamente los mismos datos.
- Si limpias caché, datos del sitio o almacenamiento del navegador, puedes perder información.
- Para mover datos entre dispositivos debes usar **Respaldo de datos > Exportar respaldo completo** y luego importar ese JSON.

## Sin backend

- No hay servidor, base de datos ni autenticación real.
- El Modo Diseñador se limita al usuario `admin`, pero no es seguridad robusta contra usuarios técnicos.
- Para sincronización real entre dispositivos se recomienda migrar en el futuro a Firebase, Supabase u otra base de datos.
- El acceso a datos ya esta centralizado en `src/services/storageService.js`, lo que reduce el trabajo futuro de migración.

## GitHub Pages

- GitHub Pages sirve archivos estáticos.
- La app no puede subir físicamente documentos PDF/Word al repositorio desde el navegador.
- Los documentos deben colocarse manualmente en `public/assets/docs/` antes de compilar/publicar.
- Si cambias el nombre del repositorio, revisa el `base` de Vite o usa GitHub Actions, que lo calcula automáticamente.

## Documentos y sonidos

- Los materiales locales deben existir realmente en `public/assets/docs/`.
- Actualmente el documento local incluido es `public/assets/docs/constitucion_Arts_1_al_20.docx`.
- Los sonidos son opcionales. Si faltan, la app no debe romperse.
- Algunos navegadores pueden bloquear reproducción de audio hasta que el usuario interactúe con la página.

## Excel y tamaño de datos

- La librería `xlsx` aumenta el tamaño del bundle. Vite muestra advertencia de chunk grande; no es un error.
- Un banco de 1.400 preguntas debería funcionar en `localStorage`, pero el límite exacto depende del navegador.
- Si el banco crece mucho, conviene migrar preguntas a una API o almacenamiento externo.

## Modo preview local

- En esta sesión de Windows/sandbox, `npm.cmd run preview` puede fallar con `spawn EPERM`.
- `npm.cmd run build` funciona correctamente.
- Si `preview` falla solo por `spawn EPERM`, prueba abrir una terminal normal fuera del sandbox y ejecutar:

```powershell
npm.cmd run preview
```

## Datos personalizados vs datos base

- `src/data/courses.js` es la estructura inicial.
- Los cambios del Modo Diseñador se guardan en `localStorage` y tienen prioridad.
- Si publicas una nueva versión con cambios en `courses.js`, un navegador que ya tenga estructura personalizada seguirá usando lo guardado en `localStorage`.
- Para ver cambios base nuevos, debes borrar/restablecer estructura personalizada desde respaldo/reinicio seguro.

## Código legacy no renderizado

- Existe un componente antiguo de estadísticas conservado en `App.jsx` pero la app usa `CourseStatsView`.
- No se renderiza en el flujo actual.
- Puede retirarse en una refactorización futura para reducir tamaño y mantenimiento.
