import { avisar, h } from "./dom.js";
import { conectar, desconectar, errores, estado, sincronizar } from "./datos.js";
import * as almacen from "./almacen.js";

const REPO = "ivanrvr/Libro-recetas-datos";
const externo = (url, texto) => h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, texto);
// Se cargan antes de pulsar: Safari solo deja copiar justo al tocar el botón.
const textos = {};
const cargarTextos = () => Promise.all(["formato", "1-prueba", "2-tanda", "3-semanal"].map(async n => {
  const r = await fetch(`muse/${n}.txt`);
  if (r.ok) textos[n] = await r.text();
})).catch(() => {});
async function copiar(t) {
  if (!textos.formato || !t) return avisar("El texto aún no ha cargado. Prueba en unos segundos.");
  try { await navigator.clipboard.writeText(t); avisar("Copiado. Pégalo en Muse."); } catch { avisar("No he podido copiarlo. Inténtalo otra vez."); }
}

export function vistaConectar() {
  const repo = h("input", { id: "repo", value: REPO, autocapitalize: "off", autocorrect: "off", spellcheck: "false" });
  const token = h("input", { id: "token", type: "password", autocomplete: "off", placeholder: "github_pat_…" });
  const error = h("p.error", { role: "alert" }), boton = h("button.boton", { type: "submit" }, "Conectar");
  const instalada = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  return h("div", null,
    h("header.cabecera.alta", null, h("h1", null, "Tus vídeos de cocina, por fin en un libro"), h("p", null, "Conéctalo una vez con tu repositorio privado y ya está.")),
    h("section.cuerpo.texto", null, h("ol.guia", null,
      !instalada && h("li", null, h("h3", null, "Instálala en el iPhone"), h("p", null, "En Safari, pulsa Compartir y «Añadir a pantalla de inicio». Ábrela desde el icono nuevo antes de seguir: la app instalada no comparte datos con Safari.")),
      h("li", null, h("h3", null, "Crea la clave"), h("p", null, "Abre ", externo("https://github.com/settings/personal-access-tokens/new", "la página de claves de GitHub"), " y rellena:"),
        h("ul", null, h("li", null, "Resource owner: tu usuario."), h("li", null, "Expiration: un año."), h("li", null, "Repository access: Only select repositories, y elige solo Libro-recetas-datos."),
          h("li", null, "Permissions: añade Contents con Read and write."))),
      h("li", null, h("h3", null, "Pégala aquí"), h("p", null, "Se guarda solo en este iPhone. No la envíes por chat."),
        h("form", { onsubmit: async e => {
          e.preventDefault();
          boton.disabled = true; boton.textContent = "Conectando…"; error.textContent = "";
          try { await conectar({ token: token.value, repo: repo.value }); location.hash = "#hoy"; } catch (x) { error.textContent = x.message; } finally { boton.disabled = false; boton.textContent = "Conectar"; }
        } }, h("div.campo", null, h("label", { for: "repo" }, "Repositorio"), repo), h("div.campo", null, h("label", { for: "token" }, "Clave de GitHub"), token), error, boton)))));
}

export function vistaAyuda() {
  cargarTextos();
  const total = estado.procesados.total_coleccion, codigos = Object.values(estado.procesados.codigos ?? {});
  const recetas = codigos.filter(c => c === "receta").length, descartes = codigos.length - recetas;
  const enCola = Object.keys(estado.arbol).filter(r => /^entrada\/[^/]+$/.test(r) && !r.endsWith(".gitkeep")).length;
  const fallos = h("div"), copia = h("p.menor");
  errores().then(es => es.length && fallos.append(
    h("h3", null, es.length === 1 ? "Un archivo no se ha podido procesar" : `${es.length} archivos no se han podido procesar`),
    h("ul", null, es.map(e => h("li", null, h("b", null, e.archivo), `: ${e.motivo}`))),
    h("button.boton.suave", { type: "button", onclick: () => copiar(
      `Estos archivos de mi repositorio fallaron. Vuelve a crearlos en entrada/ corrigiendo el problema:\n\n${es.map(e => `- ${e.archivo}: ${e.motivo}`).join("\n")}\n\n${textos.formato}`) }, "Copiar petición para Muse")));
  const pintarCopia = async () => {
    const ultima = await almacen.leer("ajustes", "respaldo");
    copia.textContent = ultima ? `Última copia desde este iPhone: ${new Date(ultima).toLocaleDateString("es", { dateStyle: "long" })}.` : "Aún no has descargado ninguna desde este iPhone.";
  };
  pintarCopia();
  const { repo, rama } = estado.conexion;
  const peticion = (n, titulo, detalle) => h("li", null, h("h3", null, titulo), h("p", null, detalle),
    h("button.boton.suave", { type: "button", onclick: () => copiar(textos[n] && textos[n] + textos.formato) }, "Copiar texto"));
  return h("div", null,
    h("header.cabecera", null, h("h1", null, "Cómo funciona"),
      h("p", null, total ? `${codigos.length} de ${total} vídeos revisados` : `${recetas} recetas en el libro`),
      total > 0 && h("progress", { max: total, value: Math.min(codigos.length, total), "aria-label": "Carga inicial" })),
    h("section.cuerpo.texto", null,
      h("p", null, `${recetas} recetas y ${descartes} vídeos que no lo eran.`, enCola > 0 && ` Hay ${enCola} archivos en cola.`,
        estado.pendientes.length > 0 && ` Faltan ${estado.pendientes.length} cambios tuyos por enviar.`),
      estado.error && h("p.error", null, estado.error),
      h("button.boton", { type: "button", onclick: async e => { e.target.disabled = true; await sincronizar(); avisar(estado.error || "Al día"); } }, "Buscar recetas nuevas"),
      fallos,
      h("h2", null, "Añadir recetas"),
      h("p", null, "Guarda vídeos en tu colección «Food» de Instagram. Muse los lee y deja las recetas en tu repositorio. Copia el texto que necesites y pégalo en Muse."),
      h("ol.guia", null,
        peticion("1-prueba", "Prueba de 5 vídeos", "Solo la primera vez, para comprobar que las fotos llegan bien."),
        peticion("2-tanda", "Siguiente tanda de 20", "Repítelo hasta completar la colección. Continúa donde se quedó."),
        peticion("3-semanal", "Revisión semanal", "Una vez. Muse buscará los vídeos nuevos cada domingo.")),
      h("h2", null, "Copia de seguridad"),
      h("p", null, "Las recetas están en GitHub, con todo su historial, y no dependen de este iPhone. Descarga una segunda copia cada tres meses. GitHub puede pedirte que inicies sesión."),
      h("a.boton.suave", { href: `https://github.com/${repo}/archive/refs/heads/${encodeURIComponent(rama)}.zip`, target: "_blank", rel: "noopener noreferrer",
        onclick: () => almacen.guardar("ajustes", "respaldo", Date.now()).then(pintarCopia) }, "Descargar todo en ZIP"), copia,
      h("h2", null, "Conexión"),
      h("p", null, "Repositorio: ", externo(`https://github.com/${repo}`, repo), ". Si la clave caduca o pierdes el iPhone, ", externo("https://github.com/settings/personal-access-tokens", "anúlala en GitHub"), " y crea otra."),
      h("button.boton.suave", { type: "button", onclick: e => {
        if (e.target.dataset.seguro) return desconectar();
        e.target.dataset.seguro = 1;
        e.target.textContent = estado.pendientes.length ? `Perderás ${estado.pendientes.length} cambios sin enviar. Pulsa otra vez` : "Pulsa otra vez para desconectar";
      } }, "Desconectar este iPhone")));
}
export async function tocaRespaldo() {
  const desde = await almacen.leer("ajustes", "respaldo") ?? await almacen.leer("ajustes", "primeraVez");
  if (!desde) { await almacen.guardar("ajustes", "primeraVez", Date.now()); return false; }
  return Date.now() - desde > 90 * 86400000;
}
