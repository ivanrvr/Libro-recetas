// Creación de elementos. Los textos se insertan siempre como texto, nunca como HTML.
export function h(etiqueta, props, ...hijos) {
  const [nombre, ...clases] = etiqueta.split(".");
  const el = document.createElement(nombre || "div");
  if (clases.length) el.className = clases.join(" ");
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value" || k === "checked") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...hijos.flat(Infinity).filter(x => x != null && x !== false));
  return el;
}

const TRAZOS = {
  hoy: "M6 14h12M7 14v6h10v-6M7 14a4 4 0 1 1 1-7.9 4.5 4.5 0 0 1 8 0A4 4 0 1 1 17 14",
  libro: "M12 6c-2-1.6-5-2-8-1.500v13c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500v-13c-3-.5-6 0-8 1.500zm0 0v13",
  revisar: "M4 7h9M4 12h6M4 17h5M13 16l2.500 2.500L20 13",
  ajustes: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.700 9.500a2.400 2.400 0 1 1 3.300 2.200c-.7.3-1 .8-1 1.600M12 16.500v.2",
  corazon: "M12 20S4 15 4 9.300A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8 2.300C20 15 12 20 12 20z",
  compartir: "M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2",
  atras: "M15 5l-7 7 7 7", reloj: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.500V12l3 2",
  gente: "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM3 20c0-3.500 2.500-6 6-6s6 2.500 6 6M16 4.500a3.500 3.500 0 0 1 0 6.200M18 14.700c1.900.9 3 2.800 3 5.300",
};
export function icono(nombre) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", TRAZOS[nombre]);
  svg.append(p);
  return svg;
}

let reloj;
/** `accion` es un botón opcional: [texto, función]. */
export function avisar(texto, accion) {
  const el = document.getElementById("aviso");
  el.replaceChildren(texto, ...(accion ? [h("button", { type: "button", onclick: () => { el.classList.remove("visible"); accion[1](); } }, accion[0])] : []));
  el.classList.add("visible");
  clearTimeout(reloj);
  reloj = setTimeout(() => el.classList.remove("visible"), accion ? 9000 : 4500);
}
