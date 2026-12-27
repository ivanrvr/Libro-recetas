# Configuración

Se hace una vez y en este orden.

## 1. Publicar la app
1. El repositorio `Libro-recetas` debe ser **público** para usar GitHub Pages gratis. No contiene recetas ni claves.
2. En **Settings → Pages → Source**, elige **GitHub Actions**.
3. En **Actions → Probar y publicar**, pulsa **Run workflow**. La dirección será `https://ivanrvr.github.io/Libro-recetas/`.
4. En **Releases → Create a new release**, crea la etiqueta `v1.0.0`. El repositorio de datos la necesita.

## 2. Preparar el repositorio de datos
1. En `Libro-recetas-datos`, comprueba que es **privado**.
2. Pulsa **Add file → Create new file** y escribe este nombre: `.github/workflows/procesar.yml`
3. Pega el contenido de [`procesar.yml`](../plantilla-datos/.github/workflows/procesar.yml) y guarda en `main`.
4. En **Actions** debe aparecer «Procesar recetas» y terminar en verde. Se crearán `indice.json` y `procesados.json`.

Si falla al guardar, revisa **Settings → Actions → General → Workflow permissions**.

## 3. Instalar la app en el iPhone
1. Abre la dirección en Safari → Compartir → **Añadir a pantalla de inicio**.
2. Ábrela **desde el icono** y sigue la guía para crear la clave. La clave solo debe tener acceso a `Libro-recetas-datos`, con **Contents: Read and write**.

## 4. Cargar los vídeos
En la app, abre **Ayuda** y copia los textos en Muse:
1. **Prueba de 5 vídeos.** Espera a verlos en el libro, con foto, antes de seguir.
2. **Siguiente tanda de 20.** Repite hasta completar la colección.
3. **Revisión semanal.** Una sola vez.

Si Muse no puede enviar las fotos como texto, puede subirlas como `entrada/CODIGO.jpg` desde la web de GitHub. El resultado es el mismo.

## Si algo falla
| Qué ves | Qué hacer |
|---|---|
| Una receta no aparece | Míralo en «Ayuda» y en «Revisar». Sin foto no entra en el libro |
| «GitHub no acepta la clave» | Ha caducado. Desconecta el iPhone en «Ayuda» y crea otra |
| «Procesar recetas» en rojo | Abre la ejecución en Actions para ver el error. Las entradas siguen en `entrada/` |
| Quieres deshacer un cambio | Abre el archivo en GitHub → **History** y recupera la versión anterior |

## Restaurar una copia
Descomprime el ZIP y sube su contenido a un repositorio privado nuevo. Después, conéctalo en la app.
