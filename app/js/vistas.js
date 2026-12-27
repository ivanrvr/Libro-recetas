import { avisar, h, icono } from "./dom.js";
import { abrirReceta, cambiar, estado, foto, ponerFoto } from "./datos.js";
import { COCINAS, ETIQUETAS, NUTRICION, TIPOS, encuadre, enLibro, filtrar, filtrosDisponibles, hoy, medida, normal, sugerir, textoReceta } from "./logica.js";

export const MOTIVOS = {
  sin_foto: "Le falta la foto", foto_dudosa: "La foto quizá no muestra el plato", sin_ingredientes: "Sin ingredientes",
  sin_cantidades: "Faltan muchas cantidades", sin_pasos: "Sin pasos",
};
const fechaCorta = f => new Date(`${f}T12:00`).toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" });

/* ---------- Fotos ---------- */
const alVer = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  alVer.unobserve(e.target);
  cargarFoto(e.target);
}), { rootMargin: "500px" });
async function cargarFoto(marco) {
  const url = await foto(marco.dataset.codigo, marco.dataset.mini === "1").catch(() => null);
  if (!url) return marco.classList.add("vacia");
  const img = h("img", { src: url, alt: marco.dataset.alt, decoding: "async" });
  // Las miniaturas ya vienen recortadas alrededor del plato.
  if (marco.plato) img.addEventListener("load", () => {
    const p = encuadre(marco.plato, { ancho: img.naturalWidth, alto: img.naturalHeight }, { ancho: marco.clientWidth, alto: marco.clientHeight });
    img.style.objectPosition = `${p[0]}% ${p[1]}%`;
  });
  marco.replaceChildren(img);
}
function marcoFoto(r, mini = true) {
  const m = h("div.foto", { "data-codigo": r.codigo, "data-mini": mini ? 1 : 0, "data-alt": r.titulo });
  m.plato = !mini && !r.mios.foto ? r.foto_plato : null;
  alVer.observe(m);
  return m;
}

const minutos = r => r.minutos && h("span.dato", null, icono("reloj"), `${r.minutos_estimado ? "unos " : ""}${r.minutos} min`);
function ficha(r, extra) {
  return h("a.ficha", { href: `#receta-${r.codigo}` }, marcoFoto(r),
    h("h3", null, r.titulo),
    h("p.menor", null, extra ?? [minutos(r), r.favorita && h("span.dato.fav", { "aria-label": "Favorita" }, icono("corazon"))]));
}
const fichasOpcion = (opciones, actual, elegir, nombre) => h("div.opciones", { role: "group", "aria-label": nombre },
  opciones.map(([v, t]) => h("button", { type: "button", "aria-pressed": String(v === actual), onclick: () => elegir(v) }, t)));
const tiposPresentes = () => Object.entries(TIPOS).filter(([k]) => estado.recetas.some(r => enLibro(r) && r.tipo_plato === k));

function vacio() {
  return h("section.vacio", null, h("h2", null, "El libro está esperando su primera receta"),
    h("p", null, estado.error || (estado.sincronizando ? "Buscando recetas…" : "Pide a Muse la primera tanda y las recetas aparecerán aquí.")),
    h("a.boton", { href: "#ayuda" }, "Ver cómo se hace"));
}

/* ---------- Hoy ---------- */
const eleccion = { minutos: 0, tipo: "", fit: false, vistas: [], propuestas: null };
export function vistaHoy() {
  const raiz = h("div.hoy");
  function pintar(nuevas) {
    if (nuevas) {
      eleccion.propuestas = sugerir(estado.recetas, eleccion).map(p => ({ codigo: p.receta.codigo, motivo: p.motivo }));
      eleccion.vistas = [...eleccion.vistas, ...eleccion.propuestas.map(p => p.codigo)].slice(-60);
    }
    const ps = eleccion.propuestas.map(p => ({ ...p, r: estado.recetas.find(r => r.codigo === p.codigo) })).filter(p => p.r && enLibro(p.r));
    const hayFit = estado.recetas.some(r => enLibro(r) && r.sana.includes("fit"));
    const elegir = k => v => { eleccion[k] = v; eleccion.vistas = []; pintar(true); };
    raiz.replaceChildren(
      h("header.cabecera", null, h("h1", null, "¿Qué cocino hoy?"),
        fichasOpcion([[0, "Sin prisa"], [20, "20 min"], [40, "40 min"], [60, "1 hora"]], eleccion.minutos, elegir("minutos"), "Tiempo"),
        fichasOpcion([["", "De todo"], ...tiposPresentes()], eleccion.tipo, elegir("tipo"), "Tipo de plato"),
        (hayFit || eleccion.fit) && h("div.opciones", null, h("button", { type: "button", "aria-pressed": String(eleccion.fit), onclick: () => elegir("fit")(!eleccion.fit) }, "Solo fit"))),
      ...(ps.length ? [
        h("a.principal", { href: `#receta-${ps[0].codigo}` }, marcoFoto(ps[0].r, false),
          h("div.rotulo", null, h("h2", null, ps[0].r.titulo), h("p", null, ps[0].motivo, minutos(ps[0].r)))),
        h("div.pareja", null, ps.slice(1).map(p => ficha(p.r, p.motivo))),
        h("div.centro", null, h("button.boton", { type: "button", onclick: () => { pintar(true); scrollTo({ top: 0, behavior: "smooth" }); } }, "Otras ideas")),
      ] : estado.recetas.some(enLibro)
        ? [h("section.vacio", null, h("h2", null, "Nada encaja con eso"), h("p", null, eleccion.fit ? "Prueba con más tiempo, con otro tipo de plato o sin «Solo fit»." : "Prueba con más tiempo o con otro tipo de plato."))]
        : [vacio()]));
  }
  pintar(!eleccion.propuestas?.length);
  return raiz;
}

/* ---------- Libro ---------- */
const filtro = { texto: "", tipo: "", favoritas: false, archivadas: false, cocinas: [], etiquetas: [], sana: [] };
let panelAbierto = false;
export function vistaLibro() {
  const rejilla = h("div.rejilla"), cuenta = h("p.menor", { role: "status" }), opciones = h("div"), panel = h("div.panel", { id: "filtros" });
  const abrirPanel = h("button.filtrar", { type: "button", "aria-controls": "filtros", onclick: () => { panelAbierto = !panelAbierto; pintar(); } });
  const final = h("div.final");
  let lista = [], puestas = 0;
  const masFichas = () => {
    rejilla.append(...lista.slice(puestas, puestas += 48).map(r => ficha(r)));
    final.hidden = puestas >= lista.length;
  };
  new IntersectionObserver(es => es[0].isIntersecting && puestas < lista.length && masFichas(), { rootMargin: "800px" }).observe(final);
  function pintar() {
    lista = filtrar(estado.recetas, filtro);
    puestas = 0;
    rejilla.replaceChildren();
    masFichas();
    const { cocinas, sana, grupos } = filtrosDisponibles(estado.recetas), activos = filtro.cocinas.length + filtro.etiquetas.length + filtro.sana.length;
    const varios = (nombre, valores, k) => h("div", { role: "group", "aria-label": nombre }, h("h2", null, nombre), h("div.fichas", null, valores.map(([v, t]) =>
      h("button", { type: "button", "aria-pressed": String(filtro[k].includes(v)), onclick: () => {
        filtro[k] = filtro[k].includes(v) ? filtro[k].filter(x => x !== v) : [...filtro[k], v];
        pintar();
        [...panel.querySelectorAll("button")].find(b => b.textContent === t)?.focus({ preventScroll: true });
      } }, t))));
    abrirPanel.textContent = activos ? `Filtros (${activos})` : "Filtros";
    abrirPanel.setAttribute("aria-expanded", String(panelAbierto));
    abrirPanel.hidden = !activos && !cocinas.length && !sana.length && !grupos.length;
    panel.hidden = !panelAbierto || abrirPanel.hidden;
    panel.replaceChildren(...(sana.length ? [varios("Nutrición", sana, "sana")] : []), ...(cocinas.length ? [varios("Tipo de cocina", cocinas, "cocinas")] : []), ...grupos.map(([g, es]) => varios(g, es.map(e => [e, e]), "etiquetas")),
      ...(activos ? [h("button.enlace", { type: "button", onclick: () => { filtro.cocinas = []; filtro.etiquetas = []; filtro.sana = []; pintar(); } }, "Quitar filtros")] : []));
    cuenta.textContent = !lista.length ? "Ninguna receta encaja. Prueba a quitar algún filtro." : lista.length === 1 ? "1 receta" : `${lista.length} recetas`;
    opciones.replaceChildren(fichasOpcion(
      [["", "Todas"], ["fav", "Favoritas"], ...tiposPresentes(), ...(estado.recetas.some(r => r.archivada) ? [["arch", "Archivadas"]] : [])],
      filtro.favoritas ? "fav" : filtro.archivadas ? "arch" : filtro.tipo,
      v => { Object.assign(filtro, { favoritas: v === "fav", archivadas: v === "arch", tipo: v in TIPOS ? v : "" }); pintar(); }, "Filtrar"));
  }
  pintar();
  if (!estado.recetas.length) return h("div", null, h("header.cabecera", null, h("h1", null, "Mi libro")), vacio());
  return h("div", null,
    h("header.cabecera", null, h("h1", null, "Mi libro"),
      h("div.buscador", null, h("input", { id: "buscar", type: "search", placeholder: "Plato, ingrediente…", "aria-label": "Buscar", value: filtro.texto,
        autocomplete: "off", enterkeyhint: "search", oninput: e => { filtro.texto = e.target.value; pintar(); } }), abrirPanel), opciones, panel),
    h("section.cuerpo", null, cuenta, rejilla, final));
}

function verEnLibro(cambio) {
  Object.assign(filtro, { texto: "", tipo: "", favoritas: false, archivadas: false, cocinas: [], etiquetas: [], sana: [] }, cambio);
  panelAbierto = false;
  location.hash = "#libro";
}

/* ---------- Por revisar ---------- */
export const porRevisar = () => estado.recetas.filter(r => !r.archivada && r.motivos.length);
export function vistaRevisar() {
  const lista = porRevisar();
  return h("div", null,
    h("header.cabecera", null, h("h1", null, "Por revisar"),
      h("p", null, lista.length ? "Abre cada receta para cambiar la foto, corregirla o darla por buena." : "Todo en orden.")),
    h("section.cuerpo", null, h("ul.lista", null, lista.map(r => h("li", null, h("a", { href: `#receta-${r.codigo}` }, marcoFoto(r),
      h("div", null, h("h3", null, r.titulo), h("p.menor", null, r.motivos.map(m => MOTIVOS[m] ?? m).join(" · ")))))))));
}

/* ---------- Receta ---------- */
let bloqueo = null;
export function soltarPantalla() { bloqueo?.release().catch(() => {}); bloqueo = null; }

async function reducir(archivo) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return await Promise.all([[1000, .84], [480, .76]].map(async ([lado, calidad]) => {
      const f = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
      const c = Object.assign(document.createElement("canvas"), { width: Math.round(img.naturalWidth * f), height: Math.round(img.naturalHeight * f) });
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const b = await new Promise(r => c.toBlob(r, "image/jpeg", calidad));
      return b.arrayBuffer();
    }));
  } finally { URL.revokeObjectURL(url); }
}

export async function vistaReceta(codigo, repintar) {
  let r;
  try { r = await abrirReceta(codigo); } catch (e) {
    return h("div", null, volver(), h("section.vacio", null, h("h2", null, "No se puede abrir ahora"),
      h("p", null, `${e.message} Esta receta todavía no está guardada en el iPhone.`)));
  }
  if (!r) return h("div", null, volver(), h("section.vacio", null, h("h2", null, "Esta receta no está en el libro")));

  const clave = `marcas-${codigo}`;
  const marcas = new Set(JSON.parse(sessionStorage.getItem(clave) ?? "[]"));
  const marcable = (id, ...contenido) => h("label.marcable", null, h("input", { type: "checkbox", checked: marcas.has(id), onchange: e => {
    marcas[e.target.checked ? "add" : "delete"](id);
    sessionStorage.setItem(clave, JSON.stringify([...marcas]));
  } }), h("span", null, contenido));

  let raciones = r.raciones;
  const ingredientes = h("ul.marcables"), cuantas = h("output");
  const pintarIngredientes = () => {
    const f = r.raciones ? raciones / r.raciones : 1;
    cuantas.textContent = raciones === 1 ? "1 ración" : `${raciones} raciones`;
    ingredientes.replaceChildren(...r.ingredientes.map((i, n) => {
      const m = medida(i, f);
      return h("li", null, marcable(`i${n}`, m && h("b", null, m, " "), i.nombre));
    }));
  };
  pintarIngredientes();

  const entrada = h("input", { type: "file", accept: "image/*", id: "archivo-foto", hidden: true, onchange: async e => {
    const a = e.target.files[0];
    if (!a) return;
    try { await ponerFoto(codigo, ...await reducir(a)); avisar("Foto cambiada"); repintar(); } catch { avisar("No he podido leer esa imagen."); }
  } });
  const notas = h("textarea", { id: "notas", rows: 3, placeholder: "Menos sal, usar la cazuela grande…", value: r.mios.notas ?? "",
    onchange: e => cambiar(codigo, { cambios: { notas: e.target.value.trim() } }) });
  const veces = [...(r.mios.cocinados ?? [])].sort((a, b) => b.fecha.localeCompare(a.fecha));
  const guardar = async (op, texto) => { await cambiar(codigo, op); if (texto) avisar(texto); repintar(); };

  return h("article.receta", null,
    volver(),
    marcoFoto(r, false),
    h("header", null, h("h1", null, r.titulo),
      h("p.datos", null, minutos(r), r.raciones && h("span.dato", null, icono("gente"), `${r.raciones_estimado ? "unas " : ""}${r.raciones} raciones`),
        r.tipo_plato && h("span.dato", null, TIPOS[r.tipo_plato])),
      (r.cocina || r.sana.length > 0 || r.etiquetas?.length > 0) && h("div.fichas", { role: "group", "aria-label": "Ver recetas parecidas" },
        r.sana.map(k => h("button.sana", { type: "button", onclick: () => verEnLibro({ sana: [k] }) }, NUTRICION[k][0])),
        r.cocina && h("button", { type: "button", onclick: () => verEnLibro({ cocinas: [r.cocina] }) }, COCINAS[r.cocina] ?? r.cocina),
        (r.etiquetas ?? []).map(e => h("button", { type: "button", onclick: () => verEnLibro({ etiquetas: [e] }) }, e))),
      h("div.acciones", null,
        h("button.boton", { type: "button", onclick: () => guardar({ cocinado: { id: crypto.randomUUID(), fecha: hoy() } }, "Apuntado en tu historial") }, "La he cocinado"),
        h("button.redondo", { type: "button", "aria-pressed": String(r.favorita), "aria-label": "Favorita", onclick: () => guardar({ cambios: { favorita: !r.favorita } }) }, icono("corazon")),
        h("button.redondo", { type: "button", "aria-label": "Compartir", onclick: () => compartir(textoReceta(r, raciones)) }, icono("compartir")))),
    r.motivos.length > 0 && h("aside.revision", null, h("p", null, r.motivos.map(m => MOTIVOS[m] ?? m).join(". "), "."),
      h("div.acciones", null, h("label.boton.suave", { for: "archivo-foto" }, "Poner mi foto"),
        !r.motivos.includes("sin_foto") && h("button.boton.suave", { type: "button", onclick: () => guardar({ cambios: { revisada: true } }, "Dada por buena") }, "Está bien así"))),
    h("div.columnas", null,
      h("section", null, h("h2", null, "Ingredientes"),
        r.raciones && h("div.raciones", null,
          h("button.redondo", { type: "button", "aria-label": "Menos raciones", onclick: () => { raciones = Math.max(1, raciones - 1); pintarIngredientes(); } }, "−"), cuantas,
          h("button.redondo", { type: "button", "aria-label": "Más raciones", onclick: () => { raciones = Math.min(99, raciones + 1); pintarIngredientes(); } }, "+")),
        r.raciones_estimado && h("p.menor", null, "El vídeo no dice las raciones; es una estimación."),
        ingredientes),
      h("section", null, h("h2", null, "Pasos"),
        "wakeLock" in navigator && h("label.interruptor", null, h("input", { type: "checkbox", checked: !!bloqueo, onchange: async e => {
          if (!e.target.checked) return soltarPantalla();
          try { bloqueo = await navigator.wakeLock.request("screen"); } catch { e.target.checked = false; avisar("El iPhone no lo permite ahora mismo."); }
        } }), "Mantener la pantalla encendida"),
        h("ol.marcables", null, r.pasos.map((p, n) => h("li", null, marcable(`p${n}`, p)))))),
    r.dudas?.length > 0 && h("section.dudas", null, h("h2", null, "Dudas del vídeo"), h("ul", null, r.dudas.map(d => h("li", null, d)))),
    h("section", null, h("h2", null, h("label", { for: "notas" }, "Mis notas")), notas,
      h("div.valorar", { role: "group", "aria-label": "Mi valoración" }, h("span", null, "Me gusta"),
        [1, 2, 3, 4, 5].map(n => h("button.redondo", { type: "button", "aria-label": `${n} de 5`, "aria-pressed": String(n === r.mios.valoracion),
          onclick: () => guardar({ cambios: { valoracion: r.mios.valoracion === n ? null : n } }) }, n)))),
    r.nutricion?.kcal && h("section", null, h("h2", null, "Nutrición por ración"),
      h("dl.nutricion", null, NUTRIENTES.filter(([k]) => r.nutricion[k] != null).map(([k, t, u]) => h("div", null, h("dt", null, t), h("dd", null, `${r.nutricion[k]} ${u}`)))),
      h("p.menor", null, r.mios.ediciones?.nutricion ? "Valores corregidos por ti." : r.nutricion.fiable
        ? "Estimación orientativa a partir de los ingredientes."
        : "Estimación poco fiable: faltan cantidades en el vídeo. No se usa para las etiquetas.")),
    veces.length > 0 && h("section", null, h("h2", null, veces.length === 1 ? "Cocinada una vez" : `Cocinada ${veces.length} veces`),
      h("ul.historial", null, veces.map(c => h("li", null, fechaCorta(c.fecha),
        h("button.enlace", { type: "button", "aria-label": `Quitar ${fechaCorta(c.fecha)}`, onclick: () => guardar({ quitarCocinado: c.id }) }, "Quitar"))))),
    h("footer", null,
      h("p", null, h("a", { href: r.enlace, target: "_blank", rel: "noopener noreferrer" }, "Ver el vídeo original"), r.autor && ` de @${r.autor}`),
      h("div.acciones", null, entrada,
        h("label.boton.suave", { for: "archivo-foto" }, "Cambiar foto"),
        r.mios.foto && h("button.boton.suave", { type: "button", onclick: () => guardar({ cambios: { foto: false } }, "Foto del vídeo recuperada") }, "Usar la del vídeo"),
        h("a.boton.suave", { href: `#editar-${codigo}` }, "Corregir"),
        h("button.boton.suave", { type: "button", onclick: () => guardar({ cambios: { archivada: !r.archivada } }, r.archivada ? "De vuelta en el libro" : "Archivada. No se ha borrado nada.") }, r.archivada ? "Recuperar" : "Archivar"))));
}
async function compartir(text) {
  try {
    if (navigator.share) return await navigator.share({ text });
    await navigator.clipboard.writeText(text);
    avisar("Receta copiada. Pégala en un mensaje.");
  } catch (e) {
    if (e.name !== "AbortError") avisar("No se ha podido compartir. Inténtalo otra vez.");
  }
}
const volver = () => h("button.volver", { type: "button", "aria-label": "Volver", onclick: () => history.length > 1 ? history.back() : (location.hash = "#libro") }, icono("atras"));

const NUTRIENTES = [["kcal", "Calorías", "kcal"], ["proteinas", "Proteínas", "g"], ["grasas", "Grasas", "g"], ["hidratos", "Hidratos", "g"], ["fibra", "Fibra", "g"]];

/* ---------- Corregir ---------- */
export async function vistaEditar(codigo) {
  const r = await abrirReceta(codigo).catch(() => null);
  if (!r) return h("div", null, volver(), h("section.vacio", null, h("h2", null, "No se puede corregir ahora")));
  const campo = (id, texto, control) => h("div.campo", null, h("label", { for: id }, texto), control);
  const filas = h("div.filas");
  const fila = (i = {}) => {
    const el = h("div.fila", null,
      h("input", { "aria-label": "Cantidad", placeholder: "150", value: i.cantidad ?? "" }),
      h("input", { "aria-label": "Unidad", placeholder: "g", value: i.unidad ?? "" }),
      h("input", { "aria-label": "Ingrediente", placeholder: "harina", value: i.nombre ?? "" }),
      h("button.redondo", { type: "button", "aria-label": "Quitar ingrediente", onclick: () => el.remove() }, "×"));
    el.original = i;
    return el;
  };
  filas.append(...r.ingredientes.map(fila));
  const titulo = h("input", { id: "e-titulo", value: r.titulo, required: true });
  const nRaciones = h("input", { id: "e-raciones", inputmode: "numeric", value: r.raciones ?? "" });
  const nMinutos = h("input", { id: "e-minutos", inputmode: "numeric", value: r.minutos ?? "" });
  const tipo = h("select", { id: "e-tipo" }, h("option", { value: "" }, "Sin indicar"), Object.entries(TIPOS).map(([k, t]) => h("option", { value: k }, t)));
  tipo.value = r.tipo_plato ?? "";
  const cocina = h("select", { id: "e-cocina" }, h("option", { value: "" }, "Sin indicar"), Object.entries(COCINAS).map(([k, t]) => h("option", { value: k }, t)));
  cocina.value = r.cocina ?? "";
  const conocidas = Object.values(ETIQUETAS).flat(), marcadas = new Set(r.etiquetas ?? []);
  const fichas = h("div.fichas", { role: "group", "aria-label": "Etiquetas" }, conocidas.map(e => h("button", { type: "button", "aria-pressed": String(marcadas.has(e)), onclick: ev => {
    marcadas[marcadas.has(e) ? "delete" : "add"](e);
    ev.target.setAttribute("aria-pressed", String(marcadas.has(e)));
  } }, e)));
  const propias = h("input", { id: "e-propias", placeholder: "de la abuela, cumpleaños", autocapitalize: "none", value: [...marcadas].filter(e => !conocidas.includes(e)).join(", ") });
  const leerEtiquetas = () => {
    const mias = propias.value.split(",").map(t => t.trim().replace(/^#/, "")).filter(Boolean).map(t => conocidas.find(c => normal(c) === normal(t)) ?? t.toLowerCase());
    const todas = new Set([...conocidas.filter(e => marcadas.has(e)), ...mias]);
    // Conserva el orden original para no guardar un cambio que no existe.
    return [...(r.etiquetas ?? []).filter(e => todas.has(e)), ...[...todas].filter(e => !r.etiquetas?.includes(e))];
  };
  const pasos = h("textarea", { id: "e-pasos", rows: 12, value: r.pasos.join("\n\n") });
  const cifras = NUTRIENTES.map(([k, t, u]) => [k, h("input", { id: `e-${k}`, inputmode: "numeric", value: r.nutricion?.[k] ?? "" }), u === "g" ? `${t} (g)` : t]);
  const leerNutricion = () => {
    const n = Object.fromEntries(cifras.map(([k, c]) => [k, /^\d{1,4}$/.test(c.value.trim()) ? +c.value : null]));
    if (cifras.every(([k]) => n[k] === (r.nutricion?.[k] ?? null))) return r.nutricion ?? null;
    return n.kcal ? { ...n, fiable: true } : null;
  };
  const fit = h("select", { id: "e-fit" }, [["", "Calcular con los datos"], ["si", "Sí, siempre"], ["no", "No, nunca"]].map(([v, t]) => h("option", { value: v }, t)));
  fit.value = r.fit == null ? "" : r.fit ? "si" : "no";
  const entero = c => /^\d{1,4}$/.test(c.value.trim()) && +c.value > 0 ? +c.value : null;
  async function guardar(e) {
    e.preventDefault();
    const nuevo = {
      titulo: titulo.value.trim() || r.titulo, raciones: entero(nRaciones), minutos: entero(nMinutos), tipo_plato: tipo.value || null, cocina: cocina.value || null, etiquetas: leerEtiquetas(),
      nutricion: leerNutricion(), fit: { si: true, no: false }[fit.value] ?? null,
      ingredientes: [...filas.children].map(f => {
        const [c, u, n] = [...f.querySelectorAll("input")].map(x => x.value.trim());
        return { ...f.original, cantidad: /^\d+(\.\d+)?$/.test(c) ? +c : c || null, unidad: u || null, nombre: n };
      }).filter(i => i.nombre),
      pasos: pasos.value.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean),
    };
    // Solo se guarda lo que has cambiado: el resto seguirá mejorando si se reprocesa el vídeo.
    const ediciones = Object.fromEntries(Object.entries(nuevo).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(r[k] ?? null)));
    if (Object.keys(ediciones).length) { await cambiar(codigo, { ediciones }); avisar("Receta corregida"); }
    history.back();
  }
  return h("form.editar", { onsubmit: guardar, novalidate: true }, volver(), h("h1", null, "Corregir receta"),
    campo("e-titulo", "Nombre", titulo),
    h("div.tres", null, campo("e-raciones", "Raciones", nRaciones), campo("e-minutos", "Minutos", nMinutos), campo("e-tipo", "Tipo", tipo)),
    campo("e-cocina", "Tipo de cocina", cocina),
    h("h2", null, "Etiquetas"), fichas, campo("e-propias", "Las mías, separadas por comas", propias),
    h("h2", null, "Nutrición por ración"), h("div.cinco", null, cifras.map(([k, c, t]) => campo(`e-${k}`, t, c))), campo("e-fit", "¿Es fit?", fit),
    h("h2", null, "Ingredientes"), filas,
    h("button.boton.suave", { type: "button", onclick: () => { filas.append(fila()); filas.lastChild.querySelector("input").focus(); } }, "Añadir ingrediente"),
    campo("e-pasos", "Pasos, separados por una línea en blanco", pasos),
    h("div.acciones", null, h("button.boton", { type: "submit" }, "Guardar"), h("button.boton.suave", { type: "button", onclick: () => history.back() }, "Cancelar")));
}
