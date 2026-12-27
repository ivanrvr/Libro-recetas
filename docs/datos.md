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
| `procesados.json` | Procesador | Vídeos ya vistos: `receta` o `no_receta` |

`CODIGO` es el identificador del vídeo en su enlace de Instagram.

## Reglas
- El procesador **nunca** modifica `mis-datos/`. La app **solo** escribe en `mis-datos/`.
- Lo que tú cambias tiene prioridad sobre lo extraído del vídeo.
- `raciones`, `minutos` y `tipo_plato` contienen lo que dice el vídeo. Lo deducido va en `estimado`.
- Los campos desconocidos se conservan.
- Archivar una receta no borra nada.

Los formatos completos están en [`esquemas/`](../esquemas).
