# Formato de los datos

Son archivos JSON y JPG normales: se pueden leer sin esta app.

| Ruta | Quién escribe | Contenido |
|---|---|---|
| `entrada/` | Muse | Recetas y fotos por procesar |
| `entrada/errores/` | Procesador | Lo que no se pudo procesar, con un `.motivo.txt` |
| `recetas/CODIGO.json` | Procesador | La receta extraída del vídeo |
| `fotos/CODIGO.jpg`, `fotos/mini/` | Procesador | Foto (máx. 1000 px) y miniatura |
| `mis-datos/CODIGO.json` | App | Tus correcciones, notas, favoritas, valoración e historial |
| `mis-datos/CODIGO.jpg`, `.mini.jpg` | App | Tu propia foto |
| `indice.json` | Procesador | Resumen. Se puede regenerar |
| `encargos/LEEME.md` | Tú | Instrucciones que Muse lee en su tarea programada |
| `encargos/fotos.json` | Procesador | Recetas que necesitan una foto del plato. `por_tanda` se cambia a mano |
| `entrada/CODIGO.foto.json` | Muse | Foto nueva para una receta que ya existe; no cambia nada más |
| `procesados.json` | Procesador | Vídeos ya vistos: `receta`, `no_receta` o `eliminada` |

`CODIGO` es el identificador del vídeo en su enlace de Instagram. En Facebook es `fb_` seguido del número del vídeo.

## Reglas
- El procesador **nunca** modifica `mis-datos/`. La app **solo** escribe en `mis-datos/`.
- Lo que tú cambias tiene prioridad sobre lo extraído del vídeo.
- `raciones`, `minutos` y `tipo_plato` contienen lo que dice el vídeo. Lo deducido va en `estimado`.
- `cocina` y `etiquetas` usan una lista fija para poder filtrar. Está en `procesador/formato.py`, `app/js/logica.js` y `app/muse/formato.txt`; una prueba comprueba que las etiquetas coinciden. Desde la app puedes añadir las tuyas.
- `nutricion` son valores estimados por ración. Las etiquetas como «Fit» no se guardan: la app las calcula con las reglas de `NUTRICION`, en `app/js/logica.js`. Si `fiable` es `false`, no se calculan.
- `en` es la traducción al inglés de los textos. Si no encaja con el original, se descarta y la receta se ve en español. Los textos de la app están en `app/js/en.js`.
- `foto_plato` indica dónde está el plato en la foto, en porcentajes. La miniatura se recorta a su alrededor; la foto grande no se modifica.
- Los campos desconocidos se conservan.
- Archivar una receta no borra nada. Eliminarla la oculta al momento, y el procesador borra sus archivos en su siguiente ejecución. Su código queda en `procesados.json` como `eliminada` para que no vuelva a entrar. Se puede recuperar desde el historial de Git, quitando también `eliminada` de `mis-datos/`.

Los formatos completos están en [`esquemas/`](../esquemas).
