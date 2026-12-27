"""Paso de un formato de receta al siguiente.

Reglas: nunca se borra un campo desconocido y nunca se modifica el original.
Para crear el formato 3, sube ESQUEMA en formato.py y añade `_de_2_a_3`.
"""
from copy import deepcopy

from .formato import ESQUEMA, EntradaInvalida


def _de_1_a_2(r):
    r.setdefault("es_receta", True)
    r.setdefault("estimado", {})
    r.setdefault("etiquetas", [])
    r["esquema"] = 2
    return r


PASOS = {1: _de_1_a_2}


def version(receta) -> int:
    v = receta.get("esquema", 1)
    if isinstance(v, bool) or not isinstance(v, int) or v < 1:
        raise EntradaInvalida(f"El campo «esquema» no es válido: {v!r}")
    return v


def migrar(receta: dict) -> dict:
    r = deepcopy(receta)
    v = version(r)
    if v > ESQUEMA:
        raise EntradaInvalida(
            f"La receta usa el formato {v} y este procesador solo conoce hasta el {ESQUEMA}. Actualízalo.")
    while v < ESQUEMA:
        r = PASOS[v](r)
        v = version(r)
    return r
