// Reglas puras, sin red ni pantalla. Se prueban en tests/logica.test.mjs.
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
  "Para cuándo": ["entre semana", "para invitados", "Navidad", "para llevar"],
  "Cómo es": ["ligera", "contundente", "picante", "alta en proteínas", "vegetariana", "vegana"],
};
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
  return n.toFixed(n < 1 ? 2 : 1).replace(/\.?0+$/, "").replace(".", ",");
}
/** Multiplica una cantidad. Si no se entiende ("al gusto"), la deja igual. */
export function escalar(cantidad, factor) {
  if (cantidad == null) return null;
  if (typeof cantidad === "number") return formatear(cantidad * factor);
  if (factor === 1) return cantidad;
  const partes = cantidad.split(/\s*[-–]\s*|\s+a\s+/).map(numero);
  return partes.length <= 2 && partes.every(n => n !== null) ? partes.map(n => formatear(n * factor)).join("–") : cantidad;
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

/** Une lo que extrajo Muse con tus cambios. Los tuyos mandan. */
export function combinar(r, mios = {}) {
  const e = mios.ediciones ?? {}, est = r.estimado ?? {};
  const valor = k => e[k] ?? r[k] ?? null;
  const c = { ...r, ...e, mios, favorita: !!mios.favorita, archivada: !!mios.archivada };
  for (const k of ["raciones", "minutos", "tipo_plato"]) {
    c[k] = valor(k) ?? est[k] ?? null;
    c[`${k}_estimado`] = valor(k) == null && est[k] != null;
  }
  c.temporada = est.temporada ?? [];
  const motivos = r.revisar ?? [];
  c.hayFoto = !!mios.foto || !motivos.includes("sin_foto");
  c.motivos = motivos.filter(m =>
    m === "sin_foto" ? !mios.foto :
    m === "foto_dudosa" ? !mios.foto && !mios.revisada : !mios.revisada);
  const ing = e.ingredientes ? e.ingredientes.map(i => i.nombre) : (r.ingredientes ?? []).map(i => i.nombre ?? i);
  c.busqueda = normal([c.titulo, c.autor, TIPOS[c.tipo_plato], c.cocina && `cocina ${COCINAS[c.cocina]}`, ...(c.etiquetas ?? []), ...ing].join(" "));
  c.ultima = (mios.cocinados ?? []).reduce((u, x) => x.fecha > u ? x.fecha : u, "");
  return c;
}

export const enLibro = r => r.hayFoto && !r.archivada;

export function filtrar(recetas, { texto = "", tipo = "", favoritas = false, archivadas = false, cocinas = [], etiquetas = [] } = {}) {
  const palabras = normal(texto).split(/\s+/).filter(Boolean);
  return recetas.filter(r => (archivadas ? r.archivada : enLibro(r)) && (!tipo || r.tipo_plato === tipo)
    && (!cocinas.length || cocinas.includes(r.cocina)) && etiquetas.every(e => r.etiquetas?.includes(e))
    && (!favoritas || r.favorita) && palabras.every(p => r.busqueda.includes(p)));
}

/** Filtros que sirven de algo: solo lo que existe en el libro. Incluye las etiquetas que hayas creado tú. */
export function filtrosDisponibles(recetas) {
  const libro = recetas.filter(enLibro), hay = new Set(libro.flatMap(r => r.etiquetas ?? []));
  const propias = new Set(libro.flatMap(r => r.mios.ediciones?.etiquetas ?? []).filter(e => !CONOCIDAS.includes(e)));
  return {
    cocinas: Object.entries(COCINAS).filter(([k]) => libro.some(r => r.cocina === k)),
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
    if (r.temporada.includes(t)) { p += 3; if (r.temporada.length < 4) motivos.push(`Va bien en ${NOMBRE_TEMPORADA[t]}`); } else p -= 2;
  }
  if (r.favorita) { p += 2; motivos.push("Es de tus favoritas"); }
  if (r.mios.valoracion) { p += r.mios.valoracion - 3; if (r.mios.valoracion >= 4) motivos.push(`Le diste un ${r.mios.valoracion} de 5`); }
  if (!r.ultima) { p += 1.5; motivos.push("Aún no la has cocinado"); } else {
    const d = dias(r.ultima, fecha);
    if (d < 14) p -= 6;
    else if (d < 30) p -= 2;
    else { if (d > 90) p += 1.5; motivos.unshift(`No la cocinas desde hace ${d > 60 ? `${Math.round(d / 30)} meses` : `${d} días`}`); }
  }
  if (r.minutos && r.minutos <= 20) motivos.push(`Lista en ${r.minutos} minutos`);
  return { puntos: p, motivo: motivos[0] ?? "Para variar" };
}

/** Tres propuestas, de tipos distintos si se puede. `vistas` evita repetir al pedir otras. */
export function sugerir(recetas, { minutos = 0, tipo = "", fecha = hoy(), vistas = [], azar = Math.random } = {}) {
  let c = recetas.filter(r => enLibro(r) && (tipo ? r.tipo_plato === tipo : !["salsa", "bebida"].includes(r.tipo_plato))
    && (!minutos || (r.minutos && r.minutos <= minutos)));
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
