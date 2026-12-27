"""Resumen de todas las recetas, para que la app cargue con una sola descarga."""
from pathlib import Path

from .formato import ESQUEMA, escribir, leer


def _motivos(r, hay_foto):
    motivos = []
    if not hay_foto:
        motivos.append("sin_foto")
    elif not r.get("foto_verificada"):
        motivos.append("foto_dudosa")
    ingredientes = r.get("ingredientes") or []
    if not ingredientes:
        motivos.append("sin_ingredientes")
    elif sum(1 for i in ingredientes if i.get("cantidad") is None) * 2 > len(ingredientes):
        motivos.append("sin_cantidades")
    if not r.get("pasos"):
        motivos.append("sin_pasos")
    return motivos


def resumen(r, hay_foto):
    est = r.get("estimado") or {}
    return {
        "codigo": r["codigo"], "titulo": r["titulo"], "autor": r.get("autor"),
        "raciones": r.get("raciones"), "minutos": r.get("minutos"), "tipo_plato": r.get("tipo_plato"),
        "estimado": {k: est.get(k) for k in ("raciones", "minutos", "tipo_plato", "temporada")},
        "etiquetas": r.get("etiquetas") or [], "cocina": r.get("cocina"), "nutricion": r.get("nutricion"), "foto_plato": r.get("foto_plato"),
        "ingredientes": [i["nombre"] for i in r.get("ingredientes") or []],
        "en": {"titulo": en["titulo"], "ingredientes": [i["nombre"] for i in en["ingredientes"]]} if (en := r.get("en")) else None,
        "agregada": r.get("agregada"), "revisar": _motivos(r, hay_foto),
    }


def construir(base: Path) -> bool:
    recetas = []
    for ruta in sorted((base / "recetas").glob("*.json")):
        try:
            r = leer(ruta)
            recetas.append(resumen(r, (base / "fotos" / f"{ruta.stem}.jpg").is_file()))
        except (ValueError, KeyError, TypeError, AttributeError) as e:
            print(f"Aviso: recetas/{ruta.name} no se puede leer y queda fuera del índice: {e!r}")
    recetas.sort(key=lambda r: (r["agregada"] or "", r["codigo"]), reverse=True)
    return escribir(base / "indice.json", {"esquema": ESQUEMA, "recetas": recetas})
