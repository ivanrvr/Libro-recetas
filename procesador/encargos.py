"""Mantiene encargos/fotos.json: las recetas a las que Muse debe buscar una foto donde se vea el plato."""
from .formato import escribir, leer
from .validar import enlace_de


def _json(ruta):
    try:
        v = leer(ruta)
    except (OSError, ValueError):
        return {}
    return v if isinstance(v, dict) else {}


def actualizar(base, sin_plato):
    ruta = base / "encargos" / "fotos.json"
    if not ruta.exists():  # Sin el archivo, el encargo está apagado.
        return
    previo = _json(ruta)
    descartes = previo.get("sin_plato") if isinstance(previo.get("sin_plato"), dict) else {}
    dudosas = {r["codigo"]: r for r in _json(base / "indice.json").get("recetas", []) if {"foto_dudosa", "sin_foto"} & set(r["revisar"])}
    descartes = {c: m for c, m in {**descartes, **sin_plato}.items() if c in dudosas}
    pendientes = []
    for c, r in dudosas.items():
        mios = _json(base / "mis-datos" / f"{c}.json")
        if c not in descartes and not any(mios.get(k) for k in ("foto", "revisada", "archivada", "eliminada")):
            pendientes.append(r)
    pendientes.sort(key=lambda r: "sin_pasos" in r["revisar"])  # Primero, las recetas completas.
    escribir(ruta, {
        "por_tanda": previo.get("por_tanda") or 5,
        "pendientes": [{"codigo": r["codigo"], "titulo": r["titulo"], "enlace": enlace_de(r["codigo"])} for r in pendientes],
        "sin_plato": descartes})
