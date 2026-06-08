Coloca aqui los materiales de estudio que quieras servir desde la app.

Ejemplo real incluido en este proyecto:

- public/assets/docs/constitucion_Arts_1_al_20.docx

En `src/data/courses.js` o en el Modo Diseñador se referencia como:

```js
archivo: '/assets/docs/constitucion_Arts_1_al_20.docx'
```

La app ajusta esa ruta con `import.meta.env.BASE_URL` para que funcione en desarrollo y en GitHub Pages.
