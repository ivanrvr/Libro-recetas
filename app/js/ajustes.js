import { avisar, h } from "./dom.js";
import { cambiarIdioma, conectar, desconectar, errores, estado, sincronizar } from "./datos.js";
import { IDIOMAS, idioma, region, tx } from "./idioma.js";
import * as almacen from "./almacen.js";

const REPO = "ivanrvr/Libro-recetas-datos";
const externo = (url, texto) => h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, texto);
// Se cargan antes de pulsar: Safari solo deja copiar justo al tocar el botón.
const textos = {};
const cargarTextos = () => Promise.all(["formato", "1-prueba", "2-tanda", "3-semanal", "4-facebook"].map(async n => {
  const r = await fetch(`muse/${n}.txt`);
  if (r.ok) textos[n] = await r.text();
})).catch(() => {});
async function copiar(t) {
  if (!textos.formato || !t) return avisar(tx("El texto aún no ha cargado. Prueba en unos segundos."));
  try { await navigator.clipboard.writeText(t); avisar(tx("Copiado. Pégalo en Muse.")); } catch { avisar(tx("No he podido copiarlo. Inténtalo otra vez.")); }
}

const elegirIdioma = () => h("div.fichas", { role: "group", "aria-label": "Idioma · Language" }, Object.entries(IDIOMAS).map(([k, n]) =>
  h("button", { type: "button", lang: k, "aria-pressed": String(k === idioma()), onclick: () => { cambiarIdioma(k); dispatchEvent(new Event("idioma")); } }, n)));

export function vistaConectar() {
  const repo = h("input", { id: "repo", value: REPO, autocapitalize: "off", autocorrect: "off", spellcheck: "false" });
  const token = h("input", { id: "token", type: "password", autocomplete: "off", placeholder: "github_pat_…" });
  const error = h("p.error", { role: "alert" }), boton = h("button.boton", { type: "submit" }, tx("Conectar"));
  const instalada = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  return h("div", null,
    h("header.cabecera.alta", null, h("h1", null, tx("Tus vídeos de cocina, por fin en un libro")), h("p", null, tx("Conéctalo una vez con tu repositorio privado y ya está.")), h("div.panel", null, elegirIdioma())),
    h("section.cuerpo.texto", null, h("ol.guia", null,
      !instalada && h("li", null, h("h3", null, tx("Instálala en el iPhone")), h("p", null, tx("En Safari, pulsa Compartir y «Añadir a pantalla de inicio». Ábrela desde el icono nuevo antes de seguir: la app instalada no comparte datos con Safari."))),
      h("li", null, h("h3", null, tx("Crea la clave")), h("p", null, tx("Abre "), externo("https://github.com/settings/personal-access-tokens/new", tx("la página de claves de GitHub")), tx(" y rellena:")),
        h("ul", null, h("li", null, tx("Resource owner: tu usuario.")), h("li", null, tx("Expiration: un año.")), h("li", null, tx("Repository access: Only select repositories, y elige solo Libro-recetas-datos.")),
          h("li", null, tx("Permissions: añade Contents con Read and write.")))),
      h("li", null, h("h3", null, tx("Pégala aquí")), h("p", null, tx("Se guarda solo en este iPhone. No la envíes por chat.")),
        h("form", { onsubmit: async e => {
          e.preventDefault();
          boton.disabled = true; boton.textContent = tx("Conectando…"); error.textContent = "";
          try { await conectar({ token: token.value, repo: repo.value }); location.hash = "#hoy"; } catch (x) { error.textContent = tx(x.message); } finally { boton.disabled = false; boton.textContent = tx("Conectar"); }
        } }, h("div.campo", null, h("label", { for: "repo" }, tx("Repositorio")), repo), h("div.campo", null, h("label", { for: "token" }, tx("Clave de GitHub")), token), error, boton)))));
}

export function vistaAyuda() {
  cargarTextos();
  const { total_coleccion, total_facebook, codigos: vistos = {} } = estado.procesados, codigos = Object.values(vistos);
  const total = total_coleccion && total_coleccion + Math.max(total_facebook ?? 0, Object.keys(vistos).filter(c => c.startsWith("fb_")).length);
  const recetas = codigos.filter(c => c === "receta").length, descartes = codigos.filter(c => c === "no_receta").length;
  const enCola = Object.keys(estado.arbol).filter(r => /^entrada\/[^/]+$/.test(r) && !r.endsWith(".gitkeep")).length;
  const fallos = h("div"), copia = h("p.menor");
  errores().then(es => es.length && fallos.append(
    h("h3", null, es.length === 1 ? tx("Un archivo no se ha podido procesar") : tx("{n} archivos no se han podido procesar", { n: es.length })),
    h("ul", null, es.map(e => h("li", null, h("b", null, e.archivo), `: ${tx(e.motivo)}`))),
    h("button.boton.suave", { type: "button", onclick: () => copiar(
      `Estos archivos de mi repositorio fallaron. Vuelve a crearlos en entrada/ corrigiendo el problema:\n\n${es.map(e => `- ${e.archivo}: ${e.motivo}`).join("\n")}\n\n${textos.formato}`) }, tx("Copiar petición para Muse"))));
  const pintarCopia = async () => {
    const ultima = await almacen.leer("ajustes", "respaldo");
    copia.textContent = ultima ? tx("Última copia desde este iPhone: {f}.", { f: new Date(ultima).toLocaleDateString(region(), { dateStyle: "long" }) }) : tx("Aún no has descargado ninguna desde este iPhone.");
  };
  pintarCopia();
  const { repo, rama } = estado.conexion;
  const peticion = (n, titulo, detalle) => h("li", null, h("h3", null, titulo), h("p", null, detalle),
    h("button.boton.suave", { type: "button", onclick: () => copiar(textos[n] && (n === "4-facebook" ? textos[n] : textos[n] + textos.formato)) }, tx("Copiar texto")));
  return h("div", null,
    h("header.cabecera", null, h("h1", null, tx("Cómo funciona")),
      h("p", null, total ? tx("{n} de {total} vídeos revisados", { n: codigos.length, total }) : tx("{n} recetas en el libro", { n: recetas })),
      total > 0 && h("progress", { max: total, value: Math.min(codigos.length, total), "aria-label": tx("Carga inicial") })),
    h("section.cuerpo.texto", null,
      h("p", null, tx("{n} recetas y {m} vídeos que no lo eran.", { n: recetas, m: descartes }), enCola > 0 && tx(" Hay {n} archivos en cola.", { n: enCola }),
        estado.pendientes.length > 0 && tx(" Faltan {n} cambios tuyos por enviar.", { n: estado.pendientes.length })),
      estado.error && h("p.error", null, tx(estado.error)),
      h("button.boton", { type: "button", onclick: async e => { e.target.disabled = true; await sincronizar(); avisar(tx(estado.error) || tx("Al día")); } }, tx("Buscar recetas nuevas")),
      fallos,
      h("h2", null, tx("Idioma")), elegirIdioma(),
      h("h2", null, tx("Añadir recetas")),
      h("p", null, tx("Guarda vídeos en tu colección «Food» de Instagram o en Facebook. Muse los lee y deja las recetas en tu repositorio. Copia el texto que necesites y pégalo en Muse.")),
      h("ol.guia", null,
        peticion("1-prueba", tx("Prueba de 5 vídeos"), tx("Solo la primera vez, para comprobar que las fotos llegan bien.")),
        peticion("2-tanda", tx("Siguiente tanda de 20"), tx("Repítelo hasta completar la colección. Continúa donde se quedó.")),
        peticion("4-facebook", tx("Facebook: tanda de 20"), tx("Vídeos y reels de cocina que tienes guardados en Facebook.")),
        peticion("3-semanal", tx("Revisión semanal"), tx("Una vez. Muse buscará los vídeos nuevos cada domingo."))),
      h("h2", null, tx("Copia de seguridad")),
      h("p", null, tx("Las recetas están en GitHub, con todo su historial, y no dependen de este iPhone. Descarga una segunda copia cada tres meses. GitHub puede pedirte que inicies sesión.")),
      h("a.boton.suave", { href: `https://github.com/${repo}/archive/refs/heads/${encodeURIComponent(rama)}.zip`, target: "_blank", rel: "noopener noreferrer",
        onclick: () => almacen.guardar("ajustes", "respaldo", Date.now()).then(pintarCopia) }, tx("Descargar todo en ZIP")), copia,
      h("h2", null, tx("Conexión")),
      h("p", null, tx("Repositorio: "), externo(`https://github.com/${repo}`, repo), tx(". Si la clave caduca o pierdes el iPhone, "), externo("https://github.com/settings/personal-access-tokens", tx("anúlala en GitHub")), tx(" y crea otra.")),
      h("button.boton.suave", { type: "button", onclick: e => {
        if (e.target.dataset.seguro) return desconectar();
        e.target.dataset.seguro = 1;
        e.target.textContent = estado.pendientes.length ? tx("Perderás {n} cambios sin enviar. Pulsa otra vez", { n: estado.pendientes.length }) : tx("Pulsa otra vez para desconectar");
      } }, tx("Desconectar este iPhone"))));
}
export async function tocaRespaldo() {
  const desde = await almacen.leer("ajustes", "respaldo") ?? await almacen.leer("ajustes", "primeraVez");
  if (!desde) { await almacen.guardar("ajustes", "primeraVez", Date.now()); return false; }
  return Date.now() - desde > 90 * 86400000;
}
