import test from "node:test";
import assert from "node:assert/strict";
import { EN } from "../app/js/en.js";
import { ponerIdioma } from "../app/js/idioma.js";
import { COCINAS, ETIQUETAS, NUTRICION, TIPOS, etiquetasNutricion, aplicar, combinar, enOriginal, encuadre, enLibro, filtrosDisponibles, escalar, filtrar, formatear, hoy, medida, puntuar, sugerir, temporada, textoReceta } from "../app/js/logica.js";

const base = (codigo, mas = {}, mios) => combinar({
  codigo, titulo: `Plato ${codigo}`, autor: "x", raciones: null, minutos: null, tipo_plato: null, etiquetas: [],
  ingredientes: ["tomate"], estimado: { raciones: 4, minutos: 30, tipo_plato: "carne", temporada: [] }, revisar: [], ...mas,
}, mios);

test("escala cantidades", () => {
  const casos = [[150, 2, "300"], [1, .5, "½"], ["1½", 2, "3"], ["1 1/2", 2, "3"], ["1/2", 3, "1½"], ["0,5", 2, "1"],
    ["2-3", 2, "4–6"], ["2 a 3", 2, "4–6"], ["al gusto", 2, "al gusto"], ["un puñado", 3, "un puñado"], [null, 2, null], ["1½", 1, "1½"], ["1/0", 2, "1/0"], ["½", 3, "1½"]];
  for (const [c, f, r] of casos) assert.equal(escalar(c, f), r, `${c} × ${f}`);
  assert.equal(formatear(1.2), "1,2");
  assert.equal(formatear(0.05), "0,05");
});

test("fecha local y temporada", () => {
  assert.equal(hoy(new Date(2026, 11, 31, 23, 30)), "2026-12-31");
  assert.deepEqual(["2026-12-01", "2026-02-28", "2026-03-01", "2026-06-10", "2026-11-30"].map(temporada),
    ["invierno", "invierno", "primavera", "verano", "otono"]);
});

test("mis cambios mandan y se conservan los campos desconocidos", () => {
  let m = aplicar({ futuro: 1, notas: "a" }, { codigo: "A", cambios: { favorita: true } });
  m = aplicar(m, { codigo: "A", ediciones: { titulo: "Mío" } });
  m = aplicar(m, { codigo: "A", ediciones: { minutos: 10 } });
  m = aplicar(m, { codigo: "A", cocinado: { id: "1", fecha: "2026-01-01" } });
  m = aplicar(m, { codigo: "A", cocinado: { id: "1", fecha: "2026-01-01" } });
  assert.equal(m.futuro, 1); assert.equal(m.notas, "a"); assert.equal(m.cocinados.length, 1);
  const r = base("A", {}, m);
  assert.equal(r.titulo, "Mío"); assert.equal(r.minutos, 10); assert.equal(r.minutos_estimado, false);
  assert.equal(r.raciones, 4); assert.equal(r.raciones_estimado, true);
});

test("sin foto no entra en el libro hasta que añades una", () => {
  assert.equal(enLibro(base("A", { revisar: ["sin_foto"] })), false);
  assert.equal(enLibro(base("A", { revisar: ["sin_foto"] }, { revisada: true })), false);
  assert.equal(enLibro(base("A", { revisar: ["sin_foto"] }, { foto: true })), true);
});

test("busca sin acentos por título e ingrediente", () => {
  const rs = [base("A", { titulo: "Salmón al horno", ingredientes: ["limón"] }), base("B")];
  assert.deepEqual(filtrar(rs, { texto: "limon salmon" }).map(r => r.codigo), ["A"]);
  assert.equal(filtrar(rs, { texto: "nada" }).length, 0);
});

test("sugerencias: filtros, variedad y sin repetir", () => {
  const rs = ["carne", "carne", "carne", "pescado", "postre", "salsa"].map((t, i) => base(`R${i}`, { tipo_plato: t, minutos: 10 + i * 10 }));
  const s = sugerir(rs, { azar: () => 0, fecha: "2026-07-01" });
  assert.equal(s.length, 3);
  assert.equal(new Set(s.map(x => x.receta.tipo_plato)).size, 3);
  assert.ok(!s.some(x => x.receta.tipo_plato === "salsa"));
  assert.ok(sugerir(rs, { minutos: 20 }).every(x => x.receta.minutos <= 20));
  assert.ok(!sugerir(rs, { vistas: ["R0", "R3", "R4"] }).some(x => ["R0", "R3", "R4"].includes(x.receta.codigo)));
  assert.deepEqual(sugerir([], {}), []);
});

test("penaliza lo cocinado hace poco y premia la temporada", () => {
  const f = "2026-07-15";
  const reciente = base("A", {}, { cocinados: [{ id: "1", fecha: "2026-07-10" }] });
  assert.ok(puntuar(reciente, f).puntos < puntuar(base("B"), f).puntos);
  const verano = base("C", { estimado: { temporada: ["verano"] } }), invierno = base("D", { estimado: { temporada: ["invierno"] } });
  assert.ok(puntuar(verano, f).puntos > puntuar(invierno, f).puntos);
  assert.equal(puntuar(verano, f).motivo, "Va bien en verano");
});

test("filtra por cocina y etiquetas", () => {
  const rs = [base("A", { cocina: "japonesa", etiquetas: ["picante", "horno"] }), base("B", { cocina: "italiana", etiquetas: ["horno", "queso"] }),
    base("C", {}, { ediciones: { etiquetas: ["de la abuela"], cocina: "espanola" } }), base("D", { cocina: "india", revisar: ["sin_foto"] })];
  const ver = f => filtrar(rs, f).map(r => r.codigo).join("");
  assert.equal(ver({ cocinas: ["japonesa", "italiana"] }), "AB");
  assert.equal(ver({ etiquetas: ["horno", "picante"] }), "A");
  assert.equal(ver({ texto: "cocina japonesa" }), "A");
  assert.equal(ver({ texto: "abuela" }), "C");
  assert.deepEqual(filtrosDisponibles(rs), {
    cocinas: [["espanola", "Española"], ["italiana", "Italiana"], ["japonesa", "Japonesa"]],
    sana: [],
    grupos: [["Cómo se hace", ["horno"]], ["Cómo es", ["picante"]], ["Mis etiquetas", ["de la abuela"]]],
  });
});

test("centra el plato sin salirse de la foto", () => {
  const foto = { ancho: 900, alto: 1600 }, marco = { ancho: 390, alto: 470 };
  assert.deepEqual(encuadre({ x: 25, y: 25, ancho: 50, alto: 50 }, foto, marco), [50, 50]);
  assert.deepEqual(encuadre({ x: 0, y: 80, ancho: 50, alto: 20 }, foto, marco), [50, 100]);
  assert.equal(encuadre(null, foto, marco), null);
});

test("las etiquetas son las mismas en la app, el procesador y Muse", async () => {
  const { readFile } = await import("node:fs/promises");
  const leer = r => readFile(new URL(r, import.meta.url), "utf8");
  const [py, muse] = [await leer("../procesador/formato.py"), await leer("../app/muse/formato.txt")];
  const lista = Object.values(ETIQUETAS).flat();
  assert.deepEqual([...py.match(/^ETIQUETAS = \(([^)]*)\)/m)[1].matchAll(/"([^"]+)"/g)].map(m => m[1]), lista);
  assert.ok(muse.includes(lista.join(", ")));
  // Las reglas de Facebook son una copia de las de Instagram: solo cambian el código, el enlace y el conector.
  const facebook = await leer("../plantilla-datos/encargos/facebook.md");
  const distintas = muse.split("\n").filter(l => !facebook.includes(l));
  assert.equal(distintas.length, 4, distintas.join("\n"));
});

test("etiquetas de nutrición: límites, datos dudosos y tu decisión", () => {
  const n = (kcal, proteinas, grasas, hidratos, fibra, fiable = true) => ({ kcal, proteinas, grasas, hidratos, fibra, fiable });
  assert.deepEqual(etiquetasNutricion(n(480, 38, 14, 45, 8)), ["fit", "proteina", "fibra"]);
  assert.deepEqual(etiquetasNutricion(n(600, 30, 23, 60, 1)), ["fit", "proteina"]);
  assert.deepEqual(etiquetasNutricion(n(601, 40, 20, 60, 1)), ["proteina"]);
  assert.deepEqual(etiquetasNutricion(n(600, 30, 24, 60, 1)), ["proteina"]);
  assert.deepEqual(etiquetasNutricion(n(650, 32, 10, 20, 0)), ["grasa", "hidratos"]);
  assert.deepEqual(etiquetasNutricion(n(450, 24, 11, 21, 7)), ["calorias"]);
  assert.deepEqual(etiquetasNutricion(n(300, 40, null, null, null)), ["proteina", "calorias"]);
  assert.deepEqual(etiquetasNutricion(n(480, 38, 14, 45, 8, false)), []);
  assert.deepEqual(etiquetasNutricion(null, true), ["fit"]);
  assert.deepEqual(etiquetasNutricion(n(480, 38, 14, 45, 8), false), ["proteina", "fibra"]);
});

test("la nutrición sigue a tus raciones y tus correcciones", () => {
  const nutricion = { kcal: 400, proteinas: 30, grasas: 10, hidratos: 40, fibra: 4, fiable: true };
  const r = base("A", { nutricion }, { ediciones: { raciones: 2 } });
  assert.equal(r.nutricion.kcal, 800); assert.equal(r.nutricion.fiable, true); assert.ok(!r.sana.includes("fit"));
  const mia = base("A", { nutricion }, { ediciones: { raciones: 2, nutricion: { ...nutricion, kcal: 500 } } });
  assert.equal(mia.nutricion.kcal, 500);
  assert.equal(base("A", { nutricion }, { ediciones: { nutricion: null } }).nutricion, null);
  const rs = [base("A", { nutricion }), base("B")];
  assert.deepEqual(filtrar(rs, { sana: ["fit", "grasa"] }).map(x => x.codigo), ["A"]);
  assert.deepEqual(sugerir(rs, { fit: true }).map(x => x.receta.codigo), ["A"]);
});

test("texto para compartir: raciones, autoría y nada personal", () => {
  const r = base("A", { titulo: "Mejillones", raciones: 4, enlace: "https://www.instagram.com/reel/A/", autor: "chef",
    ingredientes: [{ cantidad: 1, unidad: "kg", nombre: "mejillones" }, { cantidad: null, unidad: null, nombre: "sal" }], pasos: ["Cocer.", "Servir."] },
  { notas: "secreto", favorita: true });
  assert.equal(textoReceta(r, 2), `Mejillones
2 raciones · unos 30 min

INGREDIENTES
• ½ kg mejillones
• sal

PASOS
1. Cocer.
2. Servir.

Vídeo original de @chef:
https://www.instagram.com/reel/A/`);
  assert.ok(!textoReceta(r).includes("secreto"));
});

test("medidas legibles", () => {
  assert.equal(medida({ cantidad: 1.5, unidad: "unidad" }, 2), "3");
  assert.equal(medida({ cantidad: 2, unidad: "dientes" }), "2 dientes");
  assert.equal(medida({ cantidad: null, unidad: null }), "");
});

const BILINGUE = { codigo: "A", titulo: "Mejillones", autor: "x", raciones: 4, etiquetas: ["horno"], cocina: "espanola", tipo_plato: "pescado", estimado: {}, revisar: [],
  ingredientes: [{ cantidad: 1.2, unidad: "kg", nombre: "mejillones" }, { cantidad: 2, unidad: "dientes", nombre: "ajo" }], pasos: ["Cocer.", "Servir."], dudas: ["¿Sal?"],
  en: { titulo: "Mussels", ingredientes: [{ nombre: "mussels", unidad: "kg" }, { nombre: "garlic", unidad: "cloves" }], pasos: ["Steam.", "Serve."], dudas: ["Salt?"] } };

test("inglés: traduce, respeta lo tuyo y se busca en ambos idiomas", () => {
  const es = combinar(BILINGUE), en = combinar(BILINGUE, {}, "en");
  assert.equal(es.titulo, "Mejillones"); assert.equal(es.original, undefined);
  assert.deepEqual([en.titulo, en.ingredientes[1].nombre, en.ingredientes[1].unidad, en.pasos, en.dudas], ["Mussels", "garlic", "cloves", ["Steam.", "Serve."], ["Salt?"]]);
  for (const texto of ["mussels", "ajo", "fish", "spanish oven"]) for (const r of [es, en]) assert.equal(filtrar([r], { texto }).length, 1, texto);
  const mia = combinar(BILINGUE, { ediciones: { titulo: "Los de casa", pasos: ["Servir.", "Mi truco."], ingredientes: [{ cantidad: 1, unidad: "cucharada", nombre: "perejil" }, BILINGUE.ingredientes[0]] } }, "en");
  assert.equal(mia.titulo, "Los de casa"); assert.deepEqual(mia.pasos, ["Serve.", "Mi truco."]);
  assert.deepEqual(mia.ingredientes.map(i => [i.unidad, i.nombre]), [["tbsp", "perejil"], ["kg", "mussels"]]);
  assert.equal(combinar({ ...BILINGUE, en: null }, {}, "en").sin_traducir, true);
});

test("inglés: corregir solo guarda lo que tocas", () => {
  const r = combinar(BILINGUE, {}, "en");
  const nuevo = { titulo: r.titulo, pasos: ["Steam.", "Serve hot."], ingredientes: r.ingredientes.map(i => ({ ...i })) };
  const o = enOriginal(r, nuevo);
  assert.equal(o.titulo, "Mejillones"); assert.deepEqual(o.pasos, ["Cocer.", "Serve hot."]); assert.deepEqual(o.ingredientes, BILINGUE.ingredientes);
});

test("inglés: mensaje compartido y decimales", () => {
  ponerIdioma("en");
  try {
    assert.equal(textoReceta(combinar(BILINGUE, {}, "en")), "Mussels\n4 servings\n\nINGREDIENTS\n• 1.2 kg mussels\n• 2 cloves garlic\n\nMETHOD\n1. Steam.\n2. Serve.\n\nOriginal video:".replace("\n\nOriginal video:", ""));
    assert.equal(puntuar(base("Z", { estimado: { temporada: ["otono"] } }), "2026-10-10").motivo, "Good for autumn");
  } finally { ponerIdioma("es"); }
});

test("no falta ninguna traducción", async () => {
  const { readFile, readdir } = await import("node:fs/promises");
  const faltan = new Set([TIPOS, COCINAS].flatMap(Object.values).concat(Object.keys(ETIQUETAS), Object.values(ETIQUETAS).flat(), Object.values(NUTRICION).map(n => n[0]), "Mis etiquetas"));
  const carpeta = new URL("../app/js/", import.meta.url);
  for (const f of await readdir(carpeta)) {
    if (["en.js", "idioma.js"].includes(f)) continue;
    const s = await readFile(new URL(f, carpeta), "utf8");
    for (const m of s.matchAll(/tx\(([^()]*)/g)) for (const t of m[1].split("{ ")[0].concat(m[1].includes('"{') ? m[1] : "").matchAll(/"([^"]+)"/g)) if (t[1] !== "en") faltan.add(t[1]);
    for (const m of s.matchAll(/new Error(?:GitHub)?\("([^"]+)"/g)) faltan.add(m[1]);
    for (const m of s.matchAll(/^ {2}(?:40[134]|429): "([^"]+)"/gm)) faltan.add(m[1]);
  }
  for (const k of Object.keys(EN)) faltan.delete(k);
  assert.deepEqual([...faltan], []);
  for (const [k, v] of Object.entries(EN)) assert.deepEqual((v.match(/\{\w+\}/g) ?? []).sort(), (k.match(/\{\w+\}/g) ?? []).sort(), k);
});

test("faltar cantidades no obliga a revisar, pero el resto sí", () => {
  const r = combinar({ ...BILINGUE, revisar: ["sin_cantidades"] });
  assert.deepEqual([r.motivos, r.sinCantidades, enLibro(r)], [[], true, true]);
  assert.deepEqual(combinar({ ...BILINGUE, revisar: ["foto_dudosa", "sin_cantidades", "sin_pasos"] }).motivos, ["foto_dudosa", "sin_pasos"]);
});

test("Facebook: enlace y nombre de página en el mensaje", () => {
  const r = { ...BILINGUE, codigo: "fb_1234567890", autor: "Cocina con Ana", enlace: "https://www.facebook.com/reel/1234567890/" };
  assert.ok(textoReceta(combinar(r)).endsWith("Vídeo original de Cocina con Ana:\nhttps://www.facebook.com/reel/1234567890/"));
  assert.ok(textoReceta(combinar({ ...r, autor: "ana" })).includes("de @ana:"));
});
