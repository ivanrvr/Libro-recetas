"""Convierte las fotos recibidas en JPG limpios y crea sus miniaturas."""
import base64
import binascii
import io
import re
import warnings

from PIL import Image, ImageOps

from .formato import EntradaInvalida

LADO, LADO_MINI, LADO_MINIMO = 1000, 480, 200
MAX_BYTES = 12_000_000


def desde_base64(texto: str) -> bytes:
    texto = re.sub(r"^\s*```\w*|```\s*$", "", texto)
    texto = re.sub(r"^\s*data:image/[\w.+-]+;base64,", "", texto)
    texto = re.sub(r"\s+", "", texto)
    if not texto:
        raise EntradaInvalida("El archivo de la foto está vacío.")
    try:
        return base64.b64decode(texto, validate=True)
    except (binascii.Error, ValueError):
        raise EntradaInvalida("La foto no es Base64 válido; puede haber llegado cortada.") from None


def _jpg(imagen, lado, calidad):
    copia = imagen.copy()
    copia.thumbnail((lado, lado), Image.Resampling.LANCZOS)
    salida = io.BytesIO()
    copia.save(salida, "JPEG", quality=calidad, optimize=True, progressive=True)
    return salida.getvalue()


def _recortar(imagen, plato):
    """Encuadre 4:5 alrededor del plato, con aire y sin ampliar más del doble."""
    if not plato:
        return imagen
    w, h = imagen.size
    ancho = max(plato["ancho"] / 100 * w * 1.12, plato["alto"] / 100 * h * 1.12 * 4 / 5, w * .5)
    ancho = min(ancho, w, h * 4 / 5)
    alto = ancho * 5 / 4
    x = min(max((plato["x"] + plato["ancho"] / 2) / 100 * w - ancho / 2, 0), w - ancho)
    y = min(max((plato["y"] + plato["alto"] / 2) / 100 * h - alto / 2, 0), h - alto)
    return imagen.crop(tuple(round(v) for v in (x, y, x + ancho, y + alto)))


def preparar(datos: bytes, plato: dict | None = None) -> tuple[bytes, bytes]:
    """Devuelve (foto, miniatura), sin metadatos como la ubicación. La miniatura se centra en el plato."""
    if len(datos) > MAX_BYTES:
        raise EntradaInvalida("La foto pesa demasiado.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(datos), formats=("JPEG", "PNG", "WEBP")) as original:
                original.load()
                imagen = ImageOps.exif_transpose(original).convert("RGB")
    except Exception:
        raise EntradaInvalida("La foto está dañada, incompleta o no es JPG, PNG o WebP.") from None
    if min(imagen.size) < LADO_MINIMO:
        raise EntradaInvalida(f"La foto es demasiado pequeña ({imagen.width}×{imagen.height}).")
    return _jpg(imagen, LADO, 84), _jpg(_recortar(imagen, plato), LADO_MINI, 76)
