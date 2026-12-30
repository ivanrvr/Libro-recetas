// Reglas puras, sin red ni pantalla. Se prueban en tests/logica.test.mjs.
import { idioma, tx, unidadEn } from "./idioma.js";

export const TIPOS = {
  entrante: "Entrantes", ensalada: "Ensaladas", sopa: "Sopas y cremas", pasta_arroz: "Pasta y arroz", carne: "Carne",
  pescado: "Pescado", verdura: "Verdura", huevos: "Huevos", postre: "Postres", desayuno: "Desayunos",
  picoteo: "Picoteo", salsa: "Salsas", bebida: "Bebidas", otro: "Otros",
};

export const COCINAS = {
  espanola: "Española", italiana: "Italiana", francesa: "Francesa", mediterranea: "Mediterránea", arabe: "Árabe",
  mexicana: "Mexicana", latinoamericana: "Latinoamericana", estadounidense: "Estadounidense", japonesa: "Japonesa",
  china: "China", coreana: "Coreana", tailandesa: "Tailandesa", india: "India", otra: "Otra cocina",
};
/** Las mismas que en procesador/formato.py y muse/formato.txt. */
export const ETIQUETAS = {
  "Cómo se hace": ["horno", "freidora de aire", "plancha", "una sola olla", "barbacoa", "sin cocinar"],
  "Para cuándo y quién": ["entre semana", "para niños", "para invitados", "Navidad", "para llevar"],
  "Cómo es": ["contundente", "picante", "vegetariana", "vegana"],
};
/** Etiquetas calculadas, con valores por ración. Al cambiar una regla se recalcula todo el libro. */
export const NUTRICION = {
  fit: ["Fit", n => NUTRICION.proteina[1](n) && n.kcal <= 600 && n.grasas != null && n.grasas * 9 <= n.kcal * .35],
  proteina: ["Alta en proteínas", n => n.proteinas >= 25 && n.proteinas * 4 >= n.kcal * .2],
  grasa: ["Baja en grasa", n => n.grasas != null && n.grasas <= 10],
  calorias: ["Baja en calorías", n => n.kcal <= 450],
  hidratos: ["Baja en hidratos", n => n.hidratos != null && n.hidratos <= 20],
  fibra: ["Rica en fibra", n => n.fibra >= 8],
};
/** Sin datos fiables no se pone ninguna. `fit` (true o false) es tu decisión y manda. */
export function etiquetasNutricion(n, fit = null) {
  const c = n?.kcal && n.fiable ? Object.keys(NUTRICION).filter(k => NUTRICION[k][1](n)) : [];
  return fit == null ? c : [...(fit ? ["fit"] : []), ...c.filter(k => k !== "fit")];
}
const CONOCIDAS = Object.values(ETIQUETAS).flat();

export const normal = t => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const hoy = (d = new Date()) => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const dias = (desde, hasta) => Math.round((Date.parse(hasta) - Date.parse(desde)) / 86400000);
export const temporada = fecha => ["invierno", "primavera", "verano", "otono"][Math.floor((+fecha.slice(5, 7) % 12) / 3)];

/* ---------- Cantidades ---------- */
const FRACCION = { "½": .5, "¼": .25, "¾": .75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": .125 };
function numero(t) {
  t = t.trim().replace(",", ".").replace(/[½¼¾⅓⅔⅛]/, f => ` ${FRACCION[f]}`).trim();
  if (!/^\d+(\.\d+)?$|^\d+\s*\/\s*\d+$|^\d+\s+(\d+\/\d+|\d*\.\d+)$/.test(t)) return null;
  const n = t.split(/\s+(?![/\d]*\s*\/\s*\d+$)|\s+(?=\d+\/\d+$)/).reduce((s, p) => {
    const [a, b] = p.split("/").map(Number);
    return s + (b === undefined ? a : a / b);
  }, 0);
  return Number.isFinite(n) ? n : null;
}
export function formatear(n) {
  if (n >= 20) return String(Math.round(n));
  const entero = Math.floor(n + 1e-9), resto = n - entero;
  if (resto < .02) return String(entero);
  for (const [f, v] of Object.entries(FRACCION)) if (Math.abs(resto - v) < .02) return (entero || "") + f;
  return n.toFixed(n < 1 ? 2 : 1).replace(/\.?0+$/, "").replace(".", idioma() === "en" ? "." : ",");
}
/** Multiplica una cantidad. Si no se entiende ("al gusto"), la deja igual. */
export function escalar(cantidad, factor) {
  if (cantidad == null) return null;
  if (typeof cantidad === "number") return formatear(cantidad * factor);
  if (factor === 1) return cantidad;
  const partes = cantidad.split(/\s*[-–]\s*|\s+a\s+/).map(numero);
  return partes.length <= 2 && partes.every(n => n !== null) ? partes.map(n => formatear(n * factor)).join("–") : cantidad;
}

/** Cantidad y unidad para leer: «1½», no «1½ unidad». */
export const medida = (i, factor = 1) => [escalar(i.cantidad, factor), /^(unidad(es)?|uds?\.?|units?)$/i.test(i.unidad ?? "") ? null : i.unidad].filter(Boolean).join(" ");

/* ---------- Compartir ---------- */
/** La receta como mensaje, con las raciones que se ven en pantalla. No incluye notas ni otros datos tuyos. */
export function textoReceta(r, raciones = r.raciones) {
  const f = r.raciones && raciones ? raciones / r.raciones : 1;
  const datos = [raciones && (raciones === 1 ? tx("1 ración") : tx(r.raciones_estimado ? "unas {n} raciones" : "{n} raciones", { n: raciones })), r.minutos && tx(r.minutos_estimado ? "unos {n} min" : "{n} min", { n: r.minutos })].filter(Boolean);
  const partes = [[r.titulo, datos.join(" · ")].filter(Boolean).join("\n")];
  if (r.ingredientes.length) partes.push([tx("INGREDIENTES"), ...r.ingredientes.map(i => `• ${`${medida(i, f)} ${i.nombre}`.trim()}`)].join("\n"));
  if (r.pasos.length) partes.push([tx("PASOS"), ...r.pasos.map((p, n) => `${n + 1}. ${p}`)].join("\n"));
  if (r.enlace) partes.push(`${r.autor ? tx("Vídeo original de {autor}:", { autor: arroba(r.autor) }) : tx("Vídeo original:")}\n${r.enlace}`);
  return partes.join("\n\n");
}

/* ---------- Mis datos ---------- */
/** Aplica un cambio pendiente sobre lo guardado, sin perder campos desconocidos. */
export function aplicar(mios, op) {
  const m = { esquema: 1, codigo: op.codigo, ...mios };
  if (op.cambios) Object.assign(m, op.cambios);
  if (op.ediciones) m.ediciones = { ...m.ediciones, ...op.ediciones };
  if (op.cocinado && !m.cocinados?.some(c => c.id === op.cocinado.id)) m.cocinados = [...(m.cocinados ?? []), op.cocinado];
  if (op.quitarCocinado) m.cocinados = (m.cocinados ?? []).filter(c => c.id !== op.quitarCocinado);
  if (op.foto) m.foto = true;
  return m;
}

/** Posición de un texto; si está repetido, prefiere la suya. */
const buscar = (lista, texto, pos) => lista[pos] === texto ? pos : lista.indexOf(texto);
/**
 * Cambia los textos de una receta ya combinada por su traducción. Se busca por el texto original,
 * así que lo que hayas escrito tú se queda como está. `original` conserva la versión en español.
 */
function traducir(c, r) {
  const en = r.en, original = { ...c };
  const ingredientes = r.ingredientes ?? [], nombre = i => i.nombre ?? i;
  c.original = original;
  if (c.titulo === r.titulo) c.titulo = en.titulo;
  c.ingredientes = (c.ingredientes ?? []).map((i, pos) => {
    const n = buscar(ingredientes.map(nombre), nombre(i), pos), t = en.ingredientes[n];
    if (typeof i === "string") return n < 0 ? i : nombre(t);
    return { ...i, nombre: n < 0 ? i.nombre : t.nombre, unidad: n >= 0 && t.unidad && i.unidad === ingredientes[n].unidad ? t.unidad : unidadEn(i.unidad) };
  });
  if (c.pasos) c.pasos = c.pasos.map(p => en.pasos[r.pasos.indexOf(p)] ?? p);
  if (en.dudas?.length) c.dudas = en.dudas;
}
/** Al guardar en otro idioma, lo que no has tocado vuelve a su texto en español. */
export function enOriginal(r, nuevo) {
  const o = r.original;
  if (!o) return nuevo;
  const vuelta = (texto, vistos, originales) => { const n = vistos.indexOf(texto); return n < 0 ? texto : originales[n]; };
  return {
    ...nuevo,
    titulo: vuelta(nuevo.titulo, [r.titulo], [o.titulo]),
    pasos: nuevo.pasos.map(p => vuelta(p, r.pasos, o.pasos)),
    ingredientes: nuevo.ingredientes.map((i, pos) => {
      const n = buscar(r.ingredientes.map(x => x.nombre), i.nombre, pos);
      return n < 0 ? i : { ...i, nombre: o.ingredientes[n].nombre, unidad: i.unidad === (r.ingredientes[n].unidad ?? null) ? o.ingredientes[n].unidad ?? null : i.unidad };
    }),
  };
}

/** Los usuarios llevan @; los nombres de páginas de Facebook, no. */
export const arroba = autor => /\s/.test(autor) ? autor : `@${autor}`;

/** Une lo que extrajo Muse con tus cambios. Los tuyos mandan. */
export function combinar(r, mios = {}, lengua = "es") {
  const e = mios.ediciones ?? {}, est = r.estimado ?? {};
  const valor = k => e[k] ?? r[k] ?? null;
  const c = { ...r, ...e, mios, favorita: !!mios.favorita, archivada: !!mios.archivada };
  for (const k of ["raciones", "minutos", "tipo_plato"]) {
    c[k] = valor(k) ?? est[k] ?? null;
    c[`${k}_estimado`] = valor(k) == null && est[k] != null;
  }
  c.temporada = est.temporada ?? [];
  const antes = r.raciones ?? est.raciones;
  if (c.nutricion && !e.nutricion && e.raciones && antes && e.raciones !== antes) {
    // Has cambiado cuántas raciones salen: cada una lleva más o menos.
    c.nutricion = Object.fromEntries(Object.entries(c.nutricion).map(([k, v]) => [k, typeof v === "number" ? Math.round(v * antes / e.raciones) : v]));
  }
  c.sana = etiquetasNutricion(c.nutricion, c.fit);
  const motivos = r.revisar ?? [];
  c.hayFoto = !!mios.foto || !motivos.includes("sin_foto");
  // Que falten cantidades no obliga a revisar: solo se avisa en la receta.
  c.sinCantidades = motivos.includes("sin_cantidades") && !e.ingredientes;
  c.motivos = motivos.filter(m => m !== "sin_cantidades" && (
    m === "sin_foto" ? !mios.foto :
    m === "foto_dudosa" ? !mios.foto && !mios.revisada : !mios.revisada));
  const ing = e.ingredientes ? e.ingredientes.map(i => i.nombre) : (r.ingredientes ?? []).map(i => i.nombre ?? i);
  // Se puede buscar en los dos idiomas, se vea en el que se vea.
  const nombres = [TIPOS[c.tipo_plato], COCINAS[c.cocina], ...(c.etiquetas ?? []), ...c.sana.map(k => NUTRICION[k][0])].filter(Boolean);
  c.busqueda = normal([c.titulo, c.autor, c.cocina && "cocina", ...nombres, ...ing,
    r.en?.titulo, ...(r.en?.ingredientes ?? []).map(i => i.nombre ?? i), ...nombres.map(n => tx(n, {}, "en"))].join(" "));
  c.ultima = (mios.cocinados ?? []).reduce((u, x) => x.fecha > u ? x.fecha : u, "");
  if (lengua === "en") { if (r.en) traducir(c, r); else c.sin_traducir = true; }
  return c;
}

export const enLibro = r => r.hayFoto && !r.archivada;

export function filtrar(recetas, { texto = "", tipo = "", favoritas = false, archivadas = false, cocinas = [], etiquetas = [], sana = [] } = {}) {
  const palabras = normal(texto).split(/\s+/).filter(Boolean);
  return recetas.filter(r => (archivadas ? r.archivada : enLibro(r)) && (!tipo || r.tipo_plato === tipo)
    && (!cocinas.length || cocinas.includes(r.cocina)) && etiquetas.every(e => r.etiquetas?.includes(e)) && sana.every(k => r.sana.includes(k))
    && (!favoritas || r.favorita) && palabras.every(p => r.busqueda.includes(p)));
}

/** Filtros que sirven de algo: solo lo que existe en el libro. Incluye las etiquetas que hayas creado tú. */
export function filtrosDisponibles(recetas) {
  const libro = recetas.filter(enLibro), hay = new Set(libro.flatMap(r => r.etiquetas ?? []));
  const propias = new Set(libro.flatMap(r => r.mios.ediciones?.etiquetas ?? []).filter(e => !CONOCIDAS.includes(e)));
  return {
    cocinas: Object.entries(COCINAS).filter(([k]) => libro.some(r => r.cocina === k)),
    sana: Object.entries(NUTRICION).filter(([k]) => libro.some(r => r.sana.includes(k))).map(([k, [t]]) => [k, t]),
    grupos: [...Object.entries(ETIQUETAS), ["Mis etiquetas", [...propias].sort((a, b) => a.localeCompare(b, "es"))]]
      .map(([g, es]) => [g, es.filter(e => hay.has(e))]).filter(([, es]) => es.length),
  };
}

/** Posición (0–100) para que el plato quede en el centro de un marco que recorta la foto. */
export function encuadre(plato, foto, marco) {
  if (!plato) return null;
  const escala = Math.max(marco.ancho / foto.ancho, marco.alto / foto.alto);
  const eje = (inicio, largo, total, caja) => {
    const sobra = total * escala - caja;
    return sobra < 1 ? 50 : Math.round(Math.min(1, Math.max(0, ((inicio + largo / 2) / 100 * total * escala - caja / 2) / sobra)) * 100);
  };
  return [eje(plato.x, plato.ancho, foto.ancho, marco.ancho), eje(plato.y, plato.alto, foto.alto, marco.alto)];
}

/* ---------- ¿Qué cocino hoy? ---------- */
const NOMBRE_TEMPORADA = { primavera: "primavera", verano: "verano", otono: "otoño", invierno: "invierno" };
export function puntuar(r, fecha) {
  const motivos = [], t = temporada(fecha);
  let p = 0;
  if (r.temporada.length) {
    if (r.temporada.includes(t)) { p += 3; if (r.temporada.length < 4) motivos.push(tx("Va bien en {t}", { t: tx(NOMBRE_TEMPORADA[t]) })); } else p -= 2;
  }
  if (r.favorita) { p += 2; motivos.push(tx("Es de tus favoritas")); }
  if (r.mios.valoracion) { p += r.mios.valoracion - 3; if (r.mios.valoracion >= 4) motivos.push(tx("Le diste un {n} de 5", { n: r.mios.valoracion })); }
  if (!r.ultima) { p += 1.5; motivos.push(tx("Aún no la has cocinado")); } else {
    const d = dias(r.ultima, fecha);
    if (d < 14) p -= 6;
    else if (d < 30) p -= 2;
    else { if (d > 90) p += 1.5; motivos.unshift(d > 60 ? tx("No la cocinas desde hace {n} meses", { n: Math.round(d / 30) }) : tx("No la cocinas desde hace {n} días", { n: d })); }
  }
  if (r.minutos && r.minutos <= 20) motivos.push(tx("Lista en {n} minutos", { n: r.minutos }));
  return { puntos: p, motivo: motivos[0] ?? tx("Para variar") };
}

/** Tres propuestas, de tipos distintos si se puede. `vistas` evita repetir al pedir otras. */
export function sugerir(recetas, { minutos = 0, tipo = "", fit = false, fecha = hoy(), vistas = [], azar = Math.random } = {}) {
  let c = recetas.filter(r => enLibro(r) && (tipo ? r.tipo_plato === tipo : !["salsa", "bebida"].includes(r.tipo_plato))
    && (!fit || r.sana.includes("fit")) && (!minutos || (r.minutos && r.minutos <= minutos)));
  const nuevas = c.filter(r => !vistas.includes(r.codigo));
  if (nuevas.length) c = nuevas;
  c = c.map(r => ({ receta: r, ...puntuar(r, fecha), orden: 0 }));
  for (const x of c) x.orden = x.puntos + azar() * 2.5;
  c.sort((a, b) => b.orden - a.orden);
  const elegidas = [];
  for (const x of c) if (elegidas.length < 3 && !elegidas.some(e => e.receta.tipo_plato === x.receta.tipo_plato)) elegidas.push(x);
  for (const x of c) if (elegidas.length < 3 && !elegidas.includes(x)) elegidas.push(x);
  return elegidas;
}
