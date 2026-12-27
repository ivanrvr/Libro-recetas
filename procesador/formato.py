"""Constantes y utilidades del formato de datos."""
import json
import os
import re
import tempfile
from pathlib import Path

ESQUEMA = 2
CODIGO = re.compile(r"^[A-Za-z0-9_-]{5,40}$")
TIPOS = ("entrante", "ensalada", "sopa", "pasta_arroz", "carne", "pescado",
         "verdura", "huevos", "postre", "desayuno", "picoteo", "salsa", "bebida", "otro")
COCINAS = ("espanola", "italiana", "francesa", "mediterranea", "arabe", "mexicana", "latinoamericana",
           "estadounidense", "japonesa", "china", "coreana", "tailandesa", "india", "otra")
# Escritas como se muestran. Se admiten otras, pero estas son las que ofrece la app como filtro.
ETIQUETAS = ("horno", "freidora de aire", "plancha", "una sola olla", "barbacoa", "sin cocinar",
             "entre semana", "para niños", "para invitados", "Navidad", "para llevar",
             "contundente", "picante", "vegetariana", "vegana")
SINONIMOS = {"kid friendly": "para niños", "apta para niños": "para niños"}
# La app las calcula con los nutrientes; si llegan escritas a mano, se descartan.
RETIRADAS = ("ligera", "alta en proteínas")
NUTRIENTES = ("kcal", "proteinas", "grasas", "hidratos", "fibra")
TEMPORADAS = ("primavera", "verano", "otono", "invierno")


class EntradaInvalida(ValueError):
    """La entrada no se puede convertir en receta. El mensaje lo lee una persona."""


def leer(ruta: Path):
    return json.loads(ruta.read_text(encoding="utf-8-sig"))


def escribir_bytes(ruta: Path, datos: bytes) -> bool:
    """Escribe de forma atómica y solo si cambia. Devuelve si hubo cambios."""
    if ruta.exists() and ruta.read_bytes() == datos:
        return False
    ruta.parent.mkdir(parents=True, exist_ok=True)
    fd, temporal = tempfile.mkstemp(dir=ruta.parent, prefix=".tmp-")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(datos)
        os.chmod(temporal, 0o644)
        os.replace(temporal, ruta)
    except BaseException:
        Path(temporal).unlink(missing_ok=True)
        raise
    return True


def escribir(ruta: Path, valor) -> bool:
    texto = json.dumps(valor, ensure_ascii=False, indent=2) + "\n"
    return escribir_bytes(ruta, texto.encode())
