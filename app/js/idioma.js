// Idioma de la app. Los textos se escriben en español en el código; en.js tiene la traducción.
import { EN, UNIDADES_EN } from "./en.js";

export const IDIOMAS = { es: "Español", en: "English" };
let actual = "es";
try { if (localStorage.getItem("idioma") in IDIOMAS) actual = localStorage.getItem("idioma"); } catch { /* Sin almacenamiento: español. */ }

export const idioma = () => actual;
export const region = () => ({ es: "es-ES", en: "en-GB" })[actual];
export function ponerIdioma(i) {
  if (!(i in IDIOMAS)) return;
  actual = i;
  try { localStorage.setItem("idioma", i); } catch { /* Valdrá hasta cerrar la app. */ }
}
/** Traduce un texto y rellena sus {huecos}. Lo que no conoce, como tus etiquetas, lo deja igual. */
export function tx(texto, huecos = {}, i = actual) {
  const t = i === "en" && Object.hasOwn(EN, texto) ? EN[texto] : texto;
  return String(t ?? "").replace(/\{(\w+)\}/g, (todo, k) => huecos[k] ?? todo);
}
export const unidadEn = u => (u && UNIDADES_EN[u.toLowerCase()]) || u;
