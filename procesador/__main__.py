"""Uso: python -m procesador CARPETA_DE_DATOS [--hay-que-migrar]"""
import argparse
import sys
from pathlib import Path

from .principal import hay_que_migrar, procesar

p = argparse.ArgumentParser(prog="procesador", description="Valida y ordena las recetas recibidas.")
p.add_argument("datos", type=Path, help="carpeta del repositorio de datos")
p.add_argument("--hay-que-migrar", action="store_true", help="solo responde «si» o «no»")
a = p.parse_args()
if not a.datos.is_dir():
    sys.exit(f"No existe la carpeta {a.datos}")
if a.hay_que_migrar:
    print("si" if hay_que_migrar(a.datos) else "no")
else:
    i = procesar(a.datos)
    print("\n".join(f"{k.replace('_', ' ').capitalize()}: {v}" for k, v in i.items()))
