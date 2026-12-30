# Libro de recetas

Convierte los vídeos de cocina guardados en Instagram y Facebook en un libro de recetas personal, con foto, búsqueda y sugerencias. Funciona en el iPhone, sin servidor propio.

```
Colección «Food» → Muse → entrada/ (repositorio privado) → GitHub Actions → recetas/ y fotos/ → app
```

Este repositorio contiene **solo el código**. Las recetas están en otro repositorio, privado.

## Empezar
Sigue [docs/configuracion.md](docs/configuracion.md). La app también incluye una guía en «Ayuda».

## Carpetas
| Carpeta | Contenido |
|---|---|
| `app/` | La web que se instala en el iPhone. No necesita compilarse |
| `app/muse/` | Los textos que se pegan en Muse |
| `procesador/` | Valida las recetas, convierte las fotos y crea el índice |
| `esquemas/` | Formato de cada versión de receta |
| `plantilla-datos/` | Lo que hay que copiar en el repositorio privado |
| `docs/` | [Configuración](docs/configuracion.md) y [formato de los datos](docs/datos.md) |

## Ejecutar en un ordenador
Requiere Python 3.11 o posterior.
```sh
python3 -m http.server 8000 -d app        # abre http://localhost:8000
```
Para procesar una copia local de los datos:
```sh
pip install -r procesador/requirements.txt
python3 -m procesador ../Libro-recetas-datos
```

## Pruebas
```sh
pip install pytest && python3 -m pytest
node --test tests/*.test.mjs
node tests/pantalla.mjs                   # necesita Playwright; usa un GitHub simulado
```

## Publicar cambios
- **App:** cada cambio en `main` pasa las pruebas y se publica en GitHub Pages. Si añades archivos a `app/`, inclúyelos en la lista de `app/sw.js` y sube el número de `CACHE`.
- **Procesador:** el repositorio de datos usa una versión fija. Para actualizarlo, pon en `VERSION`, dentro de su `procesar.yml`, el identificador completo del commit que quieras usar (o una etiqueta como `v1.0.0`).
- **Formato de receta:** añade una migración en `procesador/migraciones.py`, un esquema nuevo y una prueba. Antes de migrar, el flujo crea una etiqueta de Git para poder volver atrás.

La tipografía es [Gabarito](app/fuentes/LICENCIA-gabarito.txt), con licencia SIL Open Font License.
