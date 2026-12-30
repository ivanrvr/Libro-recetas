// Prueba completa en tamaño iPhone con un GitHub simulado: node tests/pantalla.mjs [--capturas]
import { createHash } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const { chromium } = createRequire(import.meta.url)("playwright");
const PUERTO = 8123, capturas = process.argv.includes("--capturas");
const raiz = new URL("..", import.meta.url).pathname;

/* Recetas ficticias, solo para probar. */
const TITULOS = ["Mejillones en salsa", "Lentejas con calabaza", "Tarta de limón", "Ensalada de garbanzos", "Pollo al horno con naranja",
  "Arroz meloso de setas", "Crema de sardinas", "Tortilla de calabacín", "Salmón con puerros", "Sopa de tomate asado"];
const T = ["pescado", "sopa", "postre", "ensalada", "carne", "pasta_arroz", "entrante", "huevos", "pescado", "sopa"];
const TOTAL = 933;
const archivos = new Map();
const poner = (r, v) => archivos.set(r, Buffer.isBuffer(v) ? v : Buffer.from(typeof v === "string" ? v : JSON.stringify(v)));
const temporal = mkdtempSync(join(tmpdir(), "libro-"));
execFileSync("python3", [join(raiz, "tests/foto_falsa.py"), temporal]);
const fotos = [0, 1, 2, 3, 4, 5].map(n => readFileSync(join(temporal, `${n}.jpg`)));
const indice = [], codigos = {};
const sumar = n => {
  const codigo = `Codigo_${String(n).padStart(4, "0")}`, k = n % 10;
  const r = {
    esquema: 2, codigo, es_receta: true, titulo: n < 10 ? TITULOS[k] : `${TITULOS[k]} ${n}`, autor: "cocina_de_prueba", enlace: `https://www.instagram.com/reel/${codigo}/`,
    raciones: k === 0 ? 4 : null, minutos: null, tipo_plato: null, estimado: { raciones: 2, minutos: 10 + k * 8, tipo_plato: T[k], temporada: k < 5 ? ["invierno"] : [] },
    nutricion: n % 3 ? { kcal: 480, proteinas: 38, grasas: 14, hidratos: 45, fibra: 8, fiable: n % 3 === 1 } : { kcal: 390, proteinas: 12, grasas: 29, hidratos: 13, fibra: 1, fiable: true },
    cocina: ["espanola", "italiana", "japonesa"][n % 3], etiquetas: [["horno", "entre semana", "para niños"], ["picante"], ["una sola olla", "para invitados"]][n % 3], foto_plato: { x: 10, y: 20, ancho: 80, alto: 60 }, ingredientes: [{ cantidad: 1, unidad: "kg", nombre: "mejillones" }, { cantidad: "1½", unidad: null, nombre: "puerros" },
      { cantidad: 210, unidad: "g", nombre: "nata" }, { cantidad: null, unidad: null, nombre: n === 7 ? "<img src=x onerror=window.malo=1>" : "pimienta blanca" }],
    pasos: ["Cocer los mejillones al vapor y retirarlos cuando se abran. Colar y reservar el caldo.", "Pochar el puerro en la mantequilla, sin que se dore.", "Añadir la nata y el caldo y dejar que espese.", "Incorporar los mejillones y calentar sin hervir."],
    en: n === 7 ? null : { titulo: `Dish ${n}`, ingredientes: [["mussels", "kg"], ["leeks", null], ["cream", "g"], ["white pepper", null]].map(([nombre, unidad]) => ({ nombre, unidad })), pasos: ["Steam the mussels.", "Soften the leek in butter.", "Add the cream and simmer.", "Return the mussels and warm through."], dudas: ["The audio says one leek; the caption, one and a half."] },
    dudas: ["El audio dice un puerro; la descripción, uno y medio."], descripcion_original: "", foto_verificada: n !== 3, agregada: "2026-12-20",
  };
  poner(`recetas/${codigo}.json`, r);
  if (n !== 4) { poner(`fotos/${codigo}.jpg`, fotos[n % 6]); poner(`fotos/mini/${codigo}.jpg`, fotos[n % 6]); }
  indice.push({ ...r, ingredientes: r.ingredientes.map(i => i.nombre), pasos: undefined, en: r.en && { titulo: r.en.titulo, ingredientes: r.en.ingredientes.map(i => i.nombre) }, revisar: n === 4 ? ["sin_foto"] : n === 3 ? ["foto_dudosa"] : [] });
  codigos[codigo] = "receta";
  poner("indice.json", { esquema: 2, recetas: indice });
  poner("procesados.json", { esquema: 1, total_coleccion: TOTAL + 20, codigos });
};
for (let n = 0; n < TOTAL; n++) sumar(n);
poner("entrada/errores/Codigo_9999.json.motivo.txt", "Falta el título.\n");

const sha = b => createHash("sha1").update(`blob ${b.length}\0`).update(b).digest("hex");
let privado = true, conflictos = 0, escrituras = 0;
async function github(ruta) {
  const p = ruta.request(), url = new URL(p.url()), r = decodeURIComponent(url.pathname).replace("/repos/ivanrvr/Libro-recetas-datos", "");
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  const json = (v, status = 200) => ruta.fulfill({ status, headers: cors, contentType: "application/json", body: JSON.stringify(v) });
  if (p.method() === "OPTIONS") return ruta.fulfill({ status: 204, headers: cors });
  if (p.headers().authorization !== "Bearer github_pat_prueba") return json({}, 401);
  if (r === "") return json({ private: privado, permissions: { push: true }, default_branch: "main" });
  if (r.startsWith("/git/trees/")) return json({ truncated: false, tree: [...archivos].map(([path, b]) => ({ path, type: "blob", sha: sha(b) })) });
  if (r.startsWith("/git/blobs/")) {
    const b = [...archivos.values()].find(x => sha(x) === r.slice(11));
    return b ? ruta.fulfill({ status: 200, headers: cors, contentType: "application/octet-stream", body: b }) : json({}, 404);
  }
  const nombre = r.replace("/contents/", ""), actual = archivos.get(nombre);
  if (p.method() === "GET") return actual ? json({ sha: sha(actual), content: actual.toString("base64").replace(/.{60}/g, "$&\n") }) : json({}, 404);
  const c = p.postDataJSON();
  assert.ok(nombre.startsWith("mis-datos/"), `La app solo escribe en mis-datos/, no en ${nombre}`);
  if (conflictos > 0) { conflictos--; return json({}, 409); }
  if ((actual && sha(actual)) !== (c.sha || undefined)) return json({}, 409);
  escrituras++;
  poner(nombre, Buffer.from(c.content, "base64"));
  return json({ content: { sha: sha(archivos.get(nombre)) } });
}
const mios = c => JSON.parse(archivos.get(`mis-datos/${c}.json`)?.toString() ?? "null");

const servidor = spawn("python3", ["-m", "http.server", PUERTO, "-d", join(raiz, "app")], { stdio: "ignore" });
const navegador = await chromium.launch();
const problemas = [];
async function abrir(opciones = {}) {
  const c = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: capturas ? 2 : 1, hasTouch: true, isMobile: true, locale: "es-ES", ...opciones });
  await c.route("https://api.github.com/**", github);
  const p = await c.newPage();
  p.on("pageerror", e => problemas.push(e.message));
  p.on("console", m => m.type() === "error" && !/Failed to load resource/.test(m.text()) && problemas.push(m.text()));
  await p.goto(`http://localhost:${PUERTO}/`);
  return [c, p];
}
const foto = async (p, n) => { if (capturas) { mkdirSync(join(raiz, "capturas"), { recursive: true }); await p.waitForTimeout(500); await p.screenshot({ path: join(raiz, "capturas", `${n}.png`) }); } };
const ir = (p, h) => p.evaluate(h => { location.hash = h; }, h);
const hasta = async (f, que) => { for (let i = 0; i < 60; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 100)); } assert.fail(que); };
const conectar = async p => { await p.getByLabel("Clave de GitHub").fill("github_pat_prueba"); await p.getByRole("button", { name: "Conectar" }).click(); await p.locator(".principal img").waitFor(); };
const ok = t => console.log(`✓ ${t}`);

try {
  await hasta(() => fetch(`http://localhost:${PUERTO}/`).then(r => r.ok, () => false), "El servidor no arranca");
  let [c, p] = await abrir();
  await foto(p, "0-conectar");
  await p.getByLabel("Clave de GitHub").fill("mala");
  await p.getByRole("button", { name: "Conectar" }).click();
  await p.getByText("GitHub no acepta la clave").waitFor();
  privado = false;
  await p.getByLabel("Clave de GitHub").fill("github_pat_prueba");
  await p.getByRole("button", { name: "Conectar" }).click();
  await p.getByText("Ese repositorio es público").waitFor();
  privado = true;
  await conectar(p);
  ok("conectar, con clave mala y repositorio público rechazados");

  assert.equal(await p.locator(".principal, .pareja .ficha").count(), 3);
  await foto(p, "1-hoy");
  const antes = await p.locator(".principal h2").innerText();
  await p.getByRole("button", { name: "Otras ideas" }).click();
  assert.notEqual(await p.locator(".principal h2").innerText(), antes);
  await p.getByRole("button", { name: "Postres" }).click();
  assert.match(await p.locator(".principal h2").innerText(), /limón/);
  await p.getByRole("button", { name: "De todo" }).click();
  await p.getByRole("button", { name: "Solo fit" }).click();
  assert.equal(await p.locator(".principal, .pareja .ficha").count(), 3);
  await foto(p, "1b-fit");
  await p.getByRole("button", { name: "Solo fit" }).click();
  ok("¿Qué cocino hoy?");

  await ir(p, "#libro");
  await p.getByText("932 recetas").waitFor();
  await p.locator(".rejilla img").first().waitFor();
  assert.ok(await p.locator(".rejilla .ficha").count() < 200, "La cuadrícula se carga poco a poco");
  await foto(p, "2-libro");
  await p.getByLabel("Buscar").fill("salmon puerro");
  await p.getByText(/^9[34] recetas$/).waitFor();
  assert.equal(await p.evaluate(() => document.activeElement.id), "buscar");
  await foto(p, "2b-busqueda");
  await p.getByLabel("Buscar").fill("");
  await p.getByRole("button", { name: "Filtros" }).click();
  await p.getByRole("button", { name: "Fit", exact: true }).click();
  await p.getByText("310 recetas").waitFor();
  await foto(p, "2d-nutricion");
  await p.getByRole("button", { name: "Fit", exact: true }).click();
  await p.getByRole("button", { name: "Japonesa" }).click();
  await p.getByRole("button", { name: "para invitados" }).click();
  await p.getByText("311 recetas").waitFor();
  await foto(p, "2c-filtros");
  await p.getByRole("button", { name: "horno", exact: true }).click();
  await p.getByText("Ninguna receta encaja").waitFor();
  await p.getByRole("button", { name: "Quitar filtros" }).click();
  await p.getByText("932 recetas").waitFor();
  ok("libro con 933 recetas y búsqueda");

  await ir(p, "#receta-Codigo_0000");
  await p.locator(".receta .foto img").waitFor();
  await foto(p, "3-receta");
  await p.getByRole("button", { name: "Más raciones" }).click({ clickCount: 4 });
  assert.match(await p.locator("ul.marcables").innerText(), /2 kg\s+mejillones[\s\S]*3\s+puerros[\s\S]*420 g\s+nata/);
  await p.locator(".columnas").scrollIntoViewIfNeeded();
  await p.evaluate(() => document.querySelector(".columnas").scrollIntoView());
  await foto(p, "4-ingredientes");
  await p.evaluate(() => { navigator.share = async d => { window.compartido = d; }; });
  await p.getByRole("button", { name: "Compartir" }).click();
  const enviado = await p.evaluate(() => window.compartido);
  assert.deepEqual(Object.keys(enviado), ["text"]);
  assert.match(enviado.text, /^Mejillones en salsa\n8 raciones[\s\S]*• 2 kg mejillones[\s\S]*1\. Cocer[\s\S]*@cocina_de_prueba:\nhttps:/);
  await p.evaluate(() => scrollTo(0, 260));
  await foto(p, "4b-compartir");
  conflictos = 2;
  await p.getByRole("button", { name: "Favorita" }).click();
  await p.getByRole("button", { name: "La he cocinado" }).click();
  await p.getByText("Cocinada una vez").waitFor();
  await p.getByLabel("Mis notas").fill("Más pimienta");
  await p.getByLabel("Mis notas").blur();
  await hasta(() => mios("Codigo_0000")?.notas === "Más pimienta" && mios("Codigo_0000").favorita && mios("Codigo_0000").cocinados.length === 1, "No se guardaron mis datos");
  ok("receta, raciones, favorita, historial y notas, con conflictos de escritura");

  await ir(p, "#editar-Codigo_0000");
  await p.getByLabel("Nombre").fill("Mejillones de casa");
  await p.getByLabel("Ingrediente", { exact: true }).first().fill("mejillones frescos");
  await p.getByLabel("Tipo de cocina").selectOption("francesa");
  await p.getByRole("button", { name: "horno", exact: true }).click();
  await p.getByLabel("Proteínas (g)").fill("30");
  await p.getByLabel("¿Es fit?").selectOption("si");
  await p.getByLabel("Las mías").fill("De la abuela");
  await foto(p, "5-corregir");
  await p.getByRole("button", { name: "Guardar" }).click();
  await p.getByRole("heading", { name: "Mejillones de casa" }).waitFor();
  await hasta(() => mios("Codigo_0000").ediciones?.titulo, "No se guardó la corrección");
  assert.deepEqual(Object.keys(mios("Codigo_0000").ediciones).sort(), ["cocina", "etiquetas", "fit", "ingredientes", "nutricion", "titulo"]);
  assert.deepEqual(mios("Codigo_0000").ediciones.etiquetas, ["entre semana", "para niños", "de la abuela"]);
  await p.getByRole("button", { name: "de la abuela" }).click();
  await p.getByText("1 receta", { exact: true }).waitFor();
  await p.getByRole("button", { name: "Filtros (1)" }).click();
  await p.getByRole("button", { name: "Quitar filtros" }).click();
  assert.equal(mios("Codigo_0000").notas, "Más pimienta");
  ok("corregir guarda solo lo cambiado");

  await ir(p, "#revisar");
  await p.getByText("Le falta la foto").waitFor();
  await foto(p, "6-revisar");
  await ir(p, "#receta-Codigo_0004");
  await p.getByRole("heading", { name: "Pollo al horno con naranja" }).waitFor();
  await p.locator("#archivo-foto").setInputFiles(join(temporal, "5.jpg"));
  await p.locator(".receta .foto img").waitFor();
  await hasta(() => archivos.has("mis-datos/Codigo_0004.jpg") && archivos.has("mis-datos/Codigo_0004.mini.jpg") && mios("Codigo_0004")?.foto, "No se subió la foto");
  await ir(p, "#libro");
  await p.getByText("933 recetas").waitFor();
  ok("poner una foto propia mete la receta en el libro");

  await ir(p, "#revisar");
  await p.getByRole("link", { name: /Ensalada de garbanzos/ }).click();
  const video = p.locator(".revision").getByRole("link", { name: "Ver el vídeo" });
  assert.equal(await video.getAttribute("href"), await p.getByRole("link", { name: "Ver el vídeo original" }).getAttribute("href"));
  await p.evaluate(() => scrollTo(0, 0));
  await p.waitForTimeout(300);
  await foto(p, "6a-revision");
  const caja = await p.locator(".revision").boundingBox(), menu = await p.locator("nav").boundingBox();
  assert.ok(caja.y + caja.height <= menu.y, "Hay que desplazarse para revisar");
  await p.getByRole("button", { name: "Eliminar" }).click();
  await foto(p, "6b-eliminar");
  assert.equal(mios("Codigo_0003"), null);
  await p.getByRole("button", { name: "Pulsa otra vez para eliminar" }).click();
  await p.getByText("Todo en orden.").waitFor();
  await foto(p, "6c-eliminada");
  await hasta(() => mios("Codigo_0003")?.eliminada === true, "No se eliminó");
  await ir(p, "#libro");
  await p.getByText("932 recetas").waitFor();
  await p.getByRole("button", { name: "Deshacer" }).click();
  await p.getByText("933 recetas").waitFor();
  await hasta(() => mios("Codigo_0003")?.eliminada === false, "No se deshizo");
  ok("eliminar pide confirmación y se puede deshacer");

  await ir(p, "#receta-Codigo_0007");
  await p.getByText("<img src=x").waitFor();
  assert.equal(await p.evaluate(() => window.malo), undefined);
  ok("los textos de Instagram no se ejecutan");

  await ir(p, "#ayuda");
  await p.getByText("Falta el título.").waitFor();
  await p.getByText("933 de 953 vídeos revisados").waitFor();
  await c.grantPermissions(["clipboard-read", "clipboard-write"]);
  await p.waitForTimeout(300);
  await p.getByRole("button", { name: "Copiar texto" }).nth(1).click();
  await p.getByText("Copiado. Pégalo en Muse.").waitFor();
  const copiado = await p.evaluate(() => navigator.clipboard.readText());
  assert.ok(copiado.startsWith("Procesa la siguiente tanda") && copiado.includes('"esquema": 2'));
  await foto(p, "7-ayuda");
  ok("ayuda, progreso y errores");

  await p.evaluate(() => navigator.serviceWorker.ready);
  await hasta(() => p.evaluate(async () => (await (await caches.open("libro-v10")).keys()).length > 15), "La app no se guardó");
  await c.setOffline(true);
  await c.unroute("https://api.github.com/**");
  await p.goto(`http://localhost:${PUERTO}/#receta-Codigo_0000`);
  await p.reload();
  await p.getByRole("heading", { name: "Mejillones de casa" }).waitFor();
  await p.locator(".receta .foto img").waitFor();
  await p.getByRole("button", { name: "4 de 5" }).click();
  await p.locator('[aria-label="4 de 5"][aria-pressed=true]').waitFor();
  assert.equal(mios("Codigo_0000").valoracion, undefined);
  await p.reload();
  await p.locator('[aria-label="4 de 5"][aria-pressed=true]').waitFor();
  await c.route("https://api.github.com/**", github);
  await c.setOffline(false);
  await hasta(() => mios("Codigo_0000").valoracion === 4, "El cambio sin conexión no se envió");
  ok("sin conexión: abre, guarda y envía después");

  sumar(TOTAL);
  await ir(p, "#ayuda");
  await p.getByRole("button", { name: "Buscar recetas nuevas" }).click();
  await p.getByText("934 de 953").waitFor();
  ok("aparecen las recetas nuevas");
  await c.close();

  [c, p] = await abrir({ colorScheme: "dark" });
  await conectar(p);
  await ir(p, "#receta-Codigo_0000");
  await p.getByRole("heading", { name: "Mejillones de casa" }).waitFor();
  assert.equal(await p.getByLabel("Mis notas").inputValue(), "Más pimienta");
  await foto(p, "8-oscuro");
  await p.getByText("Valores corregidos por ti").waitFor();
  await p.evaluate(() => document.querySelector(".nutricion").scrollIntoView({ block: "center" }));
  await foto(p, "8b-nutricion");
  await ir(p, "#libro");
  await p.getByLabel("Buscar").fill("mejillones");
  const colores = await p.getByLabel("Buscar").evaluate(e => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]);
  assert.deepEqual(colores, ["rgb(37, 18, 47)", "rgb(255, 255, 255)"], "El buscador debe leerse en modo oscuro");
  await foto(p, "9-oscuro-libro");
  await p.getByLabel("Buscar").fill("");
  ok("un iPhone nuevo recupera todo");

  await ir(p, "#ayuda");
  await p.getByRole("button", { name: "English" }).click();
  await p.getByRole("heading", { name: "How it works" }).waitFor();
  const espanol = await p.evaluate(async () => Object.entries((await import("./js/en.js")).EN).filter(([k, v]) => k !== v && k.length > 3).map(([k]) => k.split("{")[0].trim()).filter(k => k.length > 6));
  for (const h of ["#ayuda", "#hoy", "#libro", "#revisar", "#receta-Codigo_0001", "#editar-Codigo_0001"]) {
    await ir(p, h);
    await p.waitForTimeout(350);
    if (h === "#libro") await p.getByRole("button", { name: "Filters" }).click();
    const visto = await p.evaluate(() => document.body.innerText + [...document.querySelectorAll("[aria-label],[placeholder]")].map(e => `${e.ariaLabel} ${e.placeholder ?? ""}`).join("\n"));
    const sobra = espanol.filter(k => visto.includes(k) && !["ingrediente", "Repositorio"].includes(k));
    assert.deepEqual(sobra, [], `Queda español en ${h}`);
    await foto(p, `en-${h.slice(1, 7)}`);
  }
  await p.getByLabel("Name", { exact: true }).fill("My dish");
  await p.getByRole("button", { name: "Save" }).click();
  await hasta(() => mios("Codigo_0001")?.ediciones?.titulo === "My dish", "No se guardó la corrección en inglés");
  assert.deepEqual(Object.keys(mios("Codigo_0001").ediciones), ["titulo"]);
  await ir(p, "#receta-Codigo_0007");
  await p.getByText("hasn’t been translated").waitFor();
  await p.reload();
  await p.getByText("hasn’t been translated").waitFor();
  ok("en inglés: ni un texto en español, y corregir guarda solo lo tocado");

  for (const h of ["#hoy", "#libro", "#revisar", "#ayuda", "#receta-Codigo_0000", "#editar-Codigo_0000"]) {
    await p.setViewportSize({ width: 320, height: 640 });
    await ir(p, h);
    await p.waitForTimeout(300);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${h} se sale de la pantalla`);
  }
  ok("cabe en pantallas pequeñas");
  assert.deepEqual(problemas, []);
  console.log("Todo correcto.");
} finally {
  await navegador.close();
  servidor.kill();
}
