// Estado de la app: qué hay en GitHub, qué hay en el iPhone y qué falta por enviar.
import * as almacen from "./almacen.js";
import { GitHub, ErrorGitHub } from "./github.js";
import { idioma, ponerIdioma } from "./idioma.js";
import { aplicar, combinar } from "./logica.js";

export const estado = {
  conexion: null, arbol: {}, indice: [], procesados: {}, mios: {}, pendientes: [], recetas: [],
  actualizado: null, sincronizando: false, error: "",
};
const oyentes = new Set();
export const alCambiar = f => oyentes.add(f);
const avisar = () => oyentes.forEach(f => f());
let api = null;

function recomponer() {
  const mios = { ...estado.mios };
  for (const op of estado.pendientes) mios[op.codigo] = aplicar(mios[op.codigo], op);
  estado.recetas = estado.indice.map(r => combinar(r, mios[r.codigo], idioma())).filter(r => !r.mios.eliminada);
  estado.misDatos = mios;
}

export function cambiarIdioma(i) {
  ponerIdioma(i);
  recomponer();
}

export async function iniciar() {
  const conexion = await almacen.leer("ajustes", "conexion");
  if (conexion) {
    const copia = await almacen.leer("ajustes", "copia") ?? {};
    Object.assign(estado, copia, { conexion, pendientes: await almacen.todos("pendientes") });
    api = GitHub(conexion);
  }
  recomponer();
}

export async function conectar({ token, repo }) {
  token = token.trim();
  repo = repo.trim().replace(/^https:\/\/github\.com\//, "").replace(/(\.git)?\/*$/, "");
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("Escribe el repositorio como usuario/nombre.");
  if (!/^[\x21-\x7e]+$/.test(token)) throw new Error("Pega la clave completa, sin espacios.");
  const info = await GitHub({ token, repo }).info();
  if (!info.private) throw new Error("Ese repositorio es público. Hazlo privado antes de conectarlo.");
  if (!info.permissions?.push) throw new Error("La clave solo puede leer. Dale el permiso «Contents: Read and write».");
  const conexion = { token, repo, rama: info.default_branch };
  await almacen.guardar("ajustes", "conexion", conexion);
  estado.conexion = conexion;
  api = GitHub(conexion);
  navigator.storage?.persist?.().catch(() => {});
  await sincronizar();
}

export async function desconectar() {
  for (const t of ["ajustes", "textos", "fotos", "pendientes"]) await almacen.vaciar(t);
  location.reload();
}

/* ---------- Lectura ---------- */
const enCurso = new Map();
function descargar(tienda, sha) {
  if (!enCurso.has(sha)) {
    enCurso.set(sha, (async () => {
      const guardado = await almacen.leer(tienda, sha);
      if (guardado !== undefined) return guardado;
      const bytes = await api.blob(sha);
      const valor = tienda === "textos" ? new TextDecoder().decode(bytes) : bytes;
      await almacen.guardar(tienda, sha, valor).catch(() => {});
      return valor;
    })().finally(() => enCurso.delete(sha)));
  }
  return enCurso.get(sha);
}
async function porGrupos(lista, tam, f) {
  for (let i = 0; i < lista.length; i += tam) await Promise.all(lista.slice(i, i + tam).map(f));
}
const json = async sha => JSON.parse(await descargar("textos", sha));

let otraVez = false;
export async function sincronizar() {
  if (!api) return;
  if (estado.sincronizando) { otraVez = true; return; }
  estado.sincronizando = true;
  avisar();
  try {
    await enviar();
    const arbol = await api.arbol();
    if (arbol["indice.json"]) estado.indice = (await json(arbol["indice.json"])).recetas;
    if (arbol["procesados.json"]) estado.procesados = await json(arbol["procesados.json"]);
    const mios = {};
    const rutas = Object.keys(arbol).filter(r => /^mis-datos\/[\w-]+\.json$/.test(r));
    await porGrupos(rutas, 8, async r => {
      const codigo = r.slice(10, -5);
      try { mios[codigo] = await json(arbol[r]); } catch (e) {
        if (e instanceof ErrorGitHub) throw e;
        if (estado.mios[codigo]) mios[codigo] = estado.mios[codigo];
      }
    });
    Object.assign(estado, { arbol, mios, actualizado: Date.now(), error: "" });
    await guardarCopia();
    limpiar(arbol).catch(() => {});
  } catch (e) {
    estado.error = e.message;
  } finally {
    estado.sincronizando = false;
    recomponer();
    avisar();
    if (otraVez) { otraVez = false; sincronizar(); }
  }
}
const guardarCopia = () => almacen.guardar("ajustes", "copia", {
  arbol: estado.arbol, indice: estado.indice, procesados: estado.procesados, mios: estado.mios, actualizado: estado.actualizado,
});
/** Borra del iPhone las versiones antiguas. En GitHub siguen estando. */
async function limpiar(arbol) {
  const vivas = new Set(Object.values(arbol));
  for (const t of ["textos", "fotos"]) {
    for (const k of await almacen.claves(t)) if (!k.startsWith("local:") && !vivas.has(k)) await almacen.quitar(t, k);
  }
}

export async function abrirReceta(codigo) {
  const resumen = estado.indice.find(r => r.codigo === codigo);
  const sha = estado.arbol[`recetas/${codigo}.json`];
  if (!resumen || !sha || estado.misDatos[codigo]?.eliminada) return null;
  return { ...combinar({ ...await json(sha), revisar: resumen.revisar }, estado.misDatos[codigo], idioma()), codigo };
}

const urls = new Map();
export async function foto(codigo, mini = false) {
  const sufijo = mini ? ".mini.jpg" : ".jpg";
  const original = estado.arbol[mini ? `fotos/mini/${codigo}.jpg` : `fotos/${codigo}.jpg`];
  let clave = original;
  if (estado.misDatos[codigo]?.foto) {
    const local = `local:${codigo}${sufijo}`;
    const bytes = await almacen.leer("fotos", local);
    if (bytes) return URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" }));
    clave = estado.arbol[`mis-datos/${codigo}${sufijo}`] ?? original;
  }
  if (!clave) return null;
  if (!urls.has(clave)) urls.set(clave, URL.createObjectURL(new Blob([await descargar("fotos", clave)], { type: "image/jpeg" })));
  return urls.get(clave);
}

export async function errores() {
  const rutas = Object.keys(estado.arbol).filter(r => /^entrada\/errores\/.+\.motivo\.txt$/.test(r));
  return Promise.all(rutas.map(async r => ({
    archivo: r.slice(16, -11), motivo: (await descargar("textos", estado.arbol[r]).catch(() => "Sin conexión")).trim(),
  })));
}

/* ---------- Escritura ---------- */
export async function cambiar(codigo, op) {
  const nueva = { codigo, ...op };
  nueva.id = await almacen.agregar("pendientes", nueva);
  estado.pendientes.push(nueva);
  recomponer();
  avisar();
  sincronizar();
}
export async function ponerFoto(codigo, grande, mini) {
  await almacen.guardar("fotos", `local:${codigo}.jpg`, grande);
  await almacen.guardar("fotos", `local:${codigo}.mini.jpg`, mini);
  await cambiar(codigo, { foto: true });
}

async function reintentar(f) {
  for (let i = 0; ; i++) {
    try { return await f(); } catch (e) {
      // Otro proceso ha escrito a la vez: se relee y se repite.
      if (![409, 422].includes(e.estado) || i === 3) throw e;
      await new Promise(r => setTimeout(r, 400 * 2 ** i));
    }
  }
}
async function enviar() {
  for (const codigo of new Set(estado.pendientes.map(o => o.codigo))) {
    const ops = estado.pendientes.filter(o => o.codigo === codigo);
    const subidas = [];
    if (ops.some(o => o.foto)) {
      for (const s of [".mini.jpg", ".jpg"]) {
        const bytes = await almacen.leer("fotos", `local:${codigo}${s}`);
        if (!bytes) continue;
        const ruta = `mis-datos/${codigo}${s}`;
        const sha = await reintentar(async () =>
          api.escribir(ruta, new Uint8Array(bytes), `Foto propia de ${codigo}`, (await api.archivo(ruta))?.sha));
        estado.arbol[ruta] = sha;
        await almacen.guardar("fotos", sha, bytes);
        subidas.push([`local:${codigo}${s}`, bytes]);
      }
    }
    const ruta = `mis-datos/${codigo}.json`;
    const [sha, datos, texto] = await reintentar(async () => {
      const actual = await api.archivo(ruta);
      const previo = actual ? JSON.parse(new TextDecoder().decode(actual.bytes)) : undefined;
      const datos = ops.reduce(aplicar, previo);
      const texto = JSON.stringify(datos, null, 2) + "\n";
      return [await api.escribir(ruta, new TextEncoder().encode(texto), `Mis datos de ${codigo}`, actual?.sha), datos, texto];
    });
    estado.arbol[ruta] = sha;
    estado.mios[codigo] = datos;
    await almacen.guardar("textos", sha, texto);
    await guardarCopia();
    for (const o of ops) await almacen.quitar("pendientes", o.id);
    estado.pendientes = estado.pendientes.filter(o => !ops.includes(o));
    for (const [clave, bytes] of subidas) {
      if (await almacen.leer("fotos", clave).then(b => b?.byteLength === bytes.byteLength)) await almacen.quitar("fotos", clave);
    }
  }
}
