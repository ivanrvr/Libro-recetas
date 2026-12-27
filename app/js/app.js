import { avisar, h, icono } from "./dom.js";
import { alCambiar, estado, iniciar, sincronizar } from "./datos.js";
import { idioma, tx } from "./idioma.js";
import { porRevisar, soltarPantalla, vistaEditar, vistaHoy, vistaLibro, vistaReceta, vistaRevisar } from "./vistas.js";
import { tocaRespaldo, vistaAyuda, vistaConectar } from "./ajustes.js";

const vista = document.getElementById("vista"), menu = document.getElementById("menu");
const SECCIONES = [["hoy", "Hoy"], ["libro", "Libro"], ["revisar", "Revisar"], ["ayuda", "Ayuda", "ajustes"]];
const altura = {};
let actual = null, turno = 0;

const ruta = () => {
  const [, nombre, codigo] = location.hash.match(/^#(receta|editar)-([\w-]+)$/) ?? [];
  return nombre ? { nombre, codigo } : { nombre: SECCIONES.some(([k]) => `#${k}` === location.hash) ? location.hash.slice(1) : "hoy" };
};

function pintarMenu() {
  const { nombre } = ruta(), n = porRevisar().length;
  menu.hidden = !estado.conexion || nombre === "editar";
  menu.replaceChildren(...SECCIONES.map(([k, t, i]) => h("a", { href: `#${k}`, "aria-current": k === nombre && "page" }, icono(i ?? k), tx(t),
    k === "revisar" && n > 0 && h("span.globo", null, n))));
}

async function pintar({ mantener = false } = {}) {
  const mio = ++turno, r = ruta();
  document.documentElement.lang = idioma();
  menu.setAttribute("aria-label", tx("Secciones"));
  let nueva;
  if (!estado.conexion) nueva = vistaConectar();
  else if (r.nombre === "receta") nueva = await vistaReceta(r.codigo, () => pintar({ mantener: true }));
  else if (r.nombre === "editar") nueva = await vistaEditar(r.codigo);
  else nueva = { hoy: vistaHoy, libro: vistaLibro, revisar: vistaRevisar, ayuda: vistaAyuda }[r.nombre]();
  if (mio !== turno) return;
  const y = mantener ? scrollY : altura[location.hash] ?? 0;
  vista.replaceChildren(nueva);
  pintarMenu();
  scrollTo(0, y);
}

addEventListener("scroll", () => { if (actual !== null) altura[actual] = scrollY; }, { passive: true });
addEventListener("hashchange", () => {
  actual = null;
  soltarPantalla();
  if (/^#(receta|editar)-/.test(location.hash)) delete altura[location.hash];
  pintar().then(() => { actual = location.hash; });
});
addEventListener("idioma", () => pintar({ mantener: true }));
addEventListener("online", sincronizar);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && Date.now() - (estado.actualizado ?? 0) > 60000) sincronizar();
});

let habia = 0;
alCambiar(() => {
  pintarMenu();
  if (estado.sincronizando) return;
  const n = estado.recetas.length;
  if (habia && n > habia) avisar(n - habia === 1 ? tx("1 receta nueva") : tx("{n} recetas nuevas", { n: n - habia }));
  const cambia = n !== habia;
  habia = n;
  // No se repinta mientras escribes ni si no hay nada nuevo que enseñar.
  const escribiendo = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
  const { nombre } = ruta();
  if (!escribiendo && (nombre === "ayuda" || nombre === "revisar" || (cambia && (nombre === "hoy" || nombre === "libro")))) pintar({ mantener: true });
});

try {
  await iniciar();
} catch {
  avisar(tx("El iPhone no deja guardar datos. Comprueba que no estás en navegación privada."));
}
habia = estado.recetas.length;
await pintar();
actual = location.hash;
if (estado.conexion) {
  sincronizar();
  tocaRespaldo().then(s => s && avisar(tx("Hace más de tres meses de tu última copia. Descárgala en Ayuda.")));
}
navigator.serviceWorker?.register("sw.js").catch(() => {});
