"""Dibuja platos de mentira para las pruebas de pantalla: python tests/foto_falsa.py CARPETA"""
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

destino = Path(sys.argv[1])
destino.mkdir(parents=True, exist_ok=True)
MESAS = ["#3d5a50", "#c9d3d8", "#8a4b2f", "#283845", "#e3d9cf", "#a63d2f"]
COMIDAS = [["#e8762c", "#f2a541", "#c43e1c"], ["#5f8b3c", "#93b64a", "#d8432f"], ["#f0d58a", "#d99b3a", "#6b8e3a"],
           ["#7a3b20", "#a8562f", "#e9c46a"], ["#f4e3c1", "#e07a5f", "#81b29a"], ["#4a2c2a", "#e6b8a2", "#fff1e0"]]
for n in range(6):
    azar = random.Random(n)
    i = Image.new("RGB", (800, 1000), MESAS[n])
    d = ImageDraw.Draw(i)
    d.ellipse([70, 190, 750, 870], fill="#0003" if False else "#1c1c1c")
    i = i.filter(ImageFilter.GaussianBlur(24))
    d = ImageDraw.Draw(i)
    d.ellipse([60, 160, 740, 840], fill="#f7f5f2")
    d.ellipse([130, 230, 670, 770], fill="#e9e5df")
    for _ in range(150):
        x, y, r = azar.gauss(400, 85), azar.gauss(500, 85), azar.randint(18, 58)
        d.ellipse([x - r, y - r * .7, x + r, y + r * .7], fill=azar.choice(COMIDAS[n]))
    i.filter(ImageFilter.GaussianBlur(1.2)).save(destino / f"{n}.jpg", quality=80)
