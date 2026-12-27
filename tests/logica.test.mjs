import test from "node:test";
import assert from "node:assert/strict";
import { aplicar, combinar, enLibro, escalar, filtrar, formatear, hoy, puntuar, sugerir, temporada } from "../app/js/logica.js";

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
