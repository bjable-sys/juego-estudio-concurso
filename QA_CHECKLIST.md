# QA Checklist

Checklist de control de calidad antes de publicar o usar la app con datos reales.

## 1. Flujo de estudiante

- [ ] Entrar como usuario existente.
- [ ] Crear usuario nuevo desde pantalla inicial.
- [ ] Confirmar que el usuario `admin` existe.
- [ ] Confirmar que solo `admin` entra a Modo Diseñador.
- [ ] Entrar al dashboard.
- [ ] Seleccionar curso.
- [ ] Entrar a un nivel.
- [ ] Ver retos del nivel.
- [ ] Abrir materiales del curso.
- [ ] Abrir materiales del nivel.
- [ ] Abrir materiales del reto.
- [ ] Confirmar que Word/PDF/enlaces abren en nueva pestaña o descarga.
- [ ] Tomar Quiz de reto.
- [ ] Confirmar resultado del Quiz de reto.
- [ ] Confirmar que el intento queda en historial.
- [ ] Tomar Evaluación de Jefe de nivel.
- [ ] Confirmar resultado de evaluación.
- [ ] Tomar Simulacro.
- [ ] Confirmar que el simulacro no muestra retroalimentación inmediata.
- [ ] Confirmar que el simulacro permite navegar entre preguntas.
- [ ] Confirmar que el simulacro permite cambiar respuesta antes de finalizar.
- [ ] Confirmar advertencia si hay preguntas sin responder.
- [ ] Revisar Mi progreso.
- [ ] Iniciar Quiz de recuperación desde Mi progreso cuando haya datos.
- [ ] Cerrar la app y volver a abrir.
- [ ] Confirmar que usuario, progreso, historial y preguntas importadas siguen guardados.

## 2. Flujo de diseñador

- [ ] Entrar como usuario `admin`.
- [ ] Entrar a Modo Diseñador.
- [ ] Crear curso.
- [ ] Editar nombre visible y descripción del curso.
- [ ] Crear nivel dentro de un curso.
- [ ] Editar nombre visible, descripción y orden del nivel.
- [ ] Crear reto dentro de un nivel.
- [ ] Editar nombre visible, descripción, artículos y orden del reto.
- [ ] Quitar curso con doble confirmación.
- [ ] Quitar nivel con doble confirmación.
- [ ] Quitar reto con doble confirmación.
- [ ] Agregar material a curso.
- [ ] Agregar material a nivel.
- [ ] Agregar material a reto.
- [ ] Quitar material.
- [ ] Ver Catálogo de ids.
- [ ] Copiar rutas del catálogo.
- [ ] Descargar plantilla Excel.
- [ ] Confirmar que la hoja Catalogos refleja estructura actual.

## 3. Importador Excel

- [ ] Importar archivo válido.
- [ ] Importar archivo con columnas faltantes y confirmar error general.
- [ ] Importar archivo con ids repetidos y confirmar error por fila.
- [ ] Importar archivo con `Subnivel` vacío.
- [ ] Importar archivo con `Subnivel` fuera de 1 a 5.
- [ ] Importar archivo con `Respuesta` distinta de A, B o C.
- [ ] Importar archivo con `cursoId` inexistente.
- [ ] Importar archivo con `nivelId` inexistente dentro del curso.
- [ ] Importar archivo con `retoId` inexistente dentro del nivel.
- [ ] Importar archivo con `Tipo` vacío y confirmar advertencia, no error crítico.
- [ ] Importar preguntas con `activo` vacío y confirmar que quedan activas.
- [ ] Importar preguntas con `activo` false/FALSE/No/0/inactivo y confirmar que quedan inactivas.
- [ ] Probar modo "Agregar solo preguntas nuevas".
- [ ] Probar modo "Actualizar existentes por id".
- [ ] Probar modo "Reemplazar todo el banco importado".
- [ ] Probar modo "Reemplazar solo preguntas de un curso".
- [ ] Probar modo "Reemplazar solo preguntas de un nivel".
- [ ] Probar modo "Reemplazar solo preguntas de un reto".
- [ ] Confirmar que se guarda historial de importaciones.

## 4. Banco de preguntas

- [ ] Descargar banco completo.
- [ ] Descargar solo preguntas importadas.
- [ ] Buscar por texto.
- [ ] Filtrar por curso.
- [ ] Filtrar por nivel.
- [ ] Filtrar por reto.
- [ ] Filtrar por artículo.
- [ ] Filtrar por Subnivel.
- [ ] Filtrar por Tipo.
- [ ] Filtrar por activas/inactivas.
- [ ] Ver detalle de pregunta.
- [ ] Editar pregunta importada.
- [ ] Confirmar que pregunta base no editable se puede sobreescribir importando mismo id.
- [ ] Desactivar pregunta.
- [ ] Confirmar que pregunta inactiva no aparece en quiz/evaluación/simulacro.
- [ ] Reactivar pregunta.
- [ ] Eliminar pregunta importada específica.
- [ ] Eliminar preguntas importadas por curso.
- [ ] Eliminar preguntas importadas por nivel.
- [ ] Eliminar preguntas importadas por reto.

## 5. Selección de preguntas

- [ ] Quiz de reto usa solo `cursoId + nivelId + retoId`.
- [ ] Quiz de reto usa solo Subnivel 1, 2 y 3.
- [ ] Quiz de reto respeta 2-2-1 cuando hay suficientes preguntas.
- [ ] Quiz de reto no repite preguntas dentro del intento.
- [ ] Evaluación de nivel usa solo `cursoId + nivelId`.
- [ ] Evaluación de nivel usa solo Subnivel 3, 4 y 5.
- [ ] Evaluación de nivel respeta 4-5-3 cuando hay suficientes preguntas.
- [ ] Evaluación de nivel no repite preguntas dentro del intento.
- [ ] Simulacro usa solo preguntas activas del curso/niveles seleccionados.
- [ ] Simulacro respeta dificultad mínima/máxima.
- [ ] Simulacro no repite preguntas dentro del intento.
- [ ] Si faltan preguntas por Subnivel, aparece advertencia clara.
- [ ] Si faltan preguntas totales, la actividad no inicia incompleta.

## 6. Mi progreso

- [ ] Mi progreso primero pide seleccionar curso.
- [ ] Las métricas se filtran por `courseId`.
- [ ] No mezcla progreso de Constitución con otro curso.
- [ ] Muestra resumen del curso.
- [ ] Muestra plan de repaso sugerido.
- [ ] Muestra máximo 5 artículos críticos.
- [ ] Muestra progreso por nivel.
- [ ] Despliega progreso por reto dentro de cada nivel.
- [ ] Muestra historial reciente del curso.
- [ ] Ver detalle de intento funciona.
- [ ] Datos se actualizan después de Quiz de reto.
- [ ] Datos se actualizan después de Evaluación de nivel.
- [ ] Datos se actualizan después de Simulacro.
- [ ] Datos se actualizan después de Quiz de recuperación.

## 7. Respaldo de datos

- [ ] Exportar respaldo completo.
- [ ] Importar respaldo completo válido.
- [ ] Validar JSON inválido.
- [ ] Mostrar vista previa de respaldo.
- [ ] Fusionar conservando datos actuales.
- [ ] Fusionar reemplazando conflictos.
- [ ] Reemplazar datos actuales.
- [ ] Exportar solo estructura.
- [ ] Exportar solo preguntas.
- [ ] Exportar progreso e historial.
- [ ] Exportar progreso de usuario.
- [ ] Exportar progreso de curso.
- [ ] Borrar solo preguntas importadas con doble confirmación.
- [ ] Borrar progreso de usuario con doble confirmación.
- [ ] Eliminar usuario seleccionado descarga respaldo completo primero.
- [ ] Confirmar que `admin` no aparece como usuario eliminable.
- [ ] Borrar progreso de curso para usuario.
- [ ] Borrar estructura personalizada.
- [ ] Restablecer app a datos iniciales.

## 8. Materiales, sonidos y assets

- [ ] Confirmar que `/assets/docs/constitucion_Arts_1_al_20.docx` existe.
- [ ] Confirmar que los materiales base apuntan a documentos existentes.
- [ ] Confirmar que enlaces externos abren en nueva pestaña.
- [ ] Confirmar que `/assets/sounds/correct.mp3` existe o, si falta, no rompe la app.
- [ ] Confirmar que `/assets/sounds/wrong.mp3` existe o, si falta, no rompe la app.
- [ ] Confirmar que `/assets/sounds/success.mp3` existe o, si falta, no rompe la app.
- [ ] Activar/desactivar sonidos.
- [ ] Confirmar que la preferencia se conserva al recargar.

## 9. Responsive

- [ ] Revisar pantalla inicial en celular.
- [ ] Revisar dashboard en celular.
- [ ] Revisar vista de curso en celular.
- [ ] Revisar vista de nivel en celular.
- [ ] Revisar Quiz de reto en celular.
- [ ] Revisar Evaluación en celular.
- [ ] Revisar Simulacro en celular.
- [ ] Revisar Mi progreso en celular.
- [ ] Revisar Modo Diseñador en celular.
- [ ] Revisar Banco de preguntas en celular.
- [ ] Revisar Respaldo de datos en celular.
- [ ] Confirmar que tablas/listas no se salen de pantalla.
- [ ] Confirmar que botones largos hacen salto de línea correctamente.
- [ ] Confirmar que no hay texto montado.

## 10. GitHub Pages

- [ ] `npm.cmd run build` funciona.
- [ ] `npm.cmd run preview` funciona en un entorno sin bloqueo de `spawn EPERM`.
- [ ] `vite.config.js` usa base path correcto.
- [ ] GitHub Actions termina correctamente.
- [ ] CSS y JS cargan desde `/NOMBRE-DEL-REPO/assets/`.
- [ ] Documentos cargan desde `/NOMBRE-DEL-REPO/assets/docs/`.
- [ ] Sonidos cargan desde `/NOMBRE-DEL-REPO/assets/sounds/`.
- [ ] Recargar la página mantiene la app en estado usable.
- [ ] Exportar/importar respaldo funciona en la URL publicada.
