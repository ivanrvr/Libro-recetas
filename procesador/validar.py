"""Convierte lo que escribe Muse en una receta limpia, sin inventar datos."""
import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

import jsonschema

from .formato import COCINAS, CODIGO, ETIQUETAS, NUTRIENTES, RETIRADAS, SINONIMOS, TEMPORADAS, TIPOS, EntradaInvalida
from .migraciones import migrar

VACIOS = {"", "null", "none", "n/a", "no indicado", "no indicada", "no especificado", "desconocido"}
FACEBOOK = re.compile(r"^https://(?:[\w-]+\.)?facebook\.com/(\S+)$")
ENLACE = re.compile(r"^https://(?:www\.)?instagram\.com/(?:[\w.]+/)?(?:p|reel|reels|tv)/([A-Za-z0-9_-]+)")
FUENTES = {"descripcion", "audio", "pantalla"}


@lru_cache
def _esquema():
    ruta = Path(__file__).parent.parent / "esquemas" / "receta.v2.json"
    return jsonschema.Draft202012Validator(json.loads(ruta.read_text(encoding="utf-8")))


def _clave(texto):
    t = unicodedata.normalize("NFD", str(texto)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z]+", "_", t).strip("_")


def _texto(v):
    if v is None or isinstance(v, (dict, list, bool)):
        return None
    t = str(v).strip()
    return None if t.lower() in VACIOS else t


def _entero(v):
    """Acepta 4, "4" o "4 personas". No adivina rangos como "4-6"."""
    if isinstance(v, bool) or v is None:
        return None
    if isinstance(v, (int, float)):
        return round(v) if 0 < v < 100000 else None
    m = re.fullmatch(r"\s*(\d{1,5})\s*(?:min\w*\.?|personas?|raciones|porciones|comensales|unidades)?\s*", str(v), re.I)
    return int(m[1]) or None if m else None


def _cantidad(v):
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return v if v > 0 else None
    return _texto(v)


def _lista_textos(v):
    if isinstance(v, str):
        v = [v]
    if not isinstance(v, list):
        return []
    return [t for x in v if (t := _texto(x.get("texto") if isinstance(x, dict) else x))]


def _tipo(v):
    return k if (k := _clave(v or "")) in TIPOS else None


def _etiquetas(v):
    """Unifica la escritura: «Freidora de Aire» y «freidora_de_aire» son la misma etiqueta."""
    conocidas = {**{_clave(e): e for e in ETIQUETAS}, **{_clave(k): v for k, v in SINONIMOS.items()}}
    retiradas = {_clave(e) for e in RETIRADAS}
    return list(dict.fromkeys(conocidas.get(_clave(t), t.lower().lstrip("#")) for t in _lista_textos(v)
                              if _clave(t) not in retiradas))


def _nutricion(v, ingredientes):
    """Nutrientes por ración. Solo es fiable si las cuentas cuadran y se conocen las cantidades."""
    if not isinstance(v, dict):
        return None
    n = {k: round(x) if isinstance(x := v.get(k), (int, float)) and not isinstance(x, bool) and 0 <= x <= 5000 else None
         for k in NUTRIENTES}
    if not n["kcal"]:
        return None
    fiable = v.get("fiable") is True and None not in n.values()
    if fiable:
        calculadas = 4 * n["proteinas"] + 9 * n["grasas"] + 4 * n["hidratos"]
        # Hacia arriba hay más margen: el alcohol aporta calorías y no aparece en la lista.
        cuadran = calculadas * .75 - 20 <= n["kcal"] <= calculadas * 1.35 + 20
        sin_cantidad = sum(1 for i in ingredientes if i["cantidad"] is None)
        fiable = cuadran and sin_cantidad * 2 <= len(ingredientes)
    return {**n, "fiable": fiable}


def _plato(v):
    """Rectángulo del plato en la foto, en porcentajes. Si no es coherente, se ignora."""
    if not isinstance(v, dict):
        return None
    n = [v.get(k) for k in ("x", "y", "ancho", "alto")]
    if any(isinstance(i, bool) or not isinstance(i, (int, float)) or not 0 <= i <= 100 for i in n):
        return None
    if all(i <= 1 for i in n):  # Vino en tanto por uno.
        n = [i * 100 for i in n]
    x, y, ancho, alto = n
    ancho, alto = min(ancho, 100 - x), min(alto, 100 - y)
    if ancho < 5 or alto < 5:
        return None
    return {"x": round(x), "y": round(y), "ancho": round(ancho), "alto": round(alto)}


def _ingles(v, r):
    """Traducción al inglés. Solo vale si encaja pieza a pieza con el original; si no, la receta entra en español."""
    if not isinstance(v, dict) or not (titulo := _texto(v.get("titulo"))):
        return None
    ingredientes = [i for x in (v.get("ingredientes") if isinstance(v.get("ingredientes"), list) else []) if (i := _ingrediente(x))]
    pasos, dudas = _lista_textos(v.get("pasos")), _lista_textos(v.get("dudas"))
    if len(ingredientes) != len(r["ingredientes"]) or len(pasos) != len(r["pasos"]):
        return None
    return {"titulo": titulo, "ingredientes": [{"nombre": i["nombre"], "unidad": i["unidad"]} for i in ingredientes],
            "pasos": pasos, "dudas": dudas}


def _ingrediente(v):
    if isinstance(v, str):
        v = {"nombre": v}
    if not isinstance(v, dict) or not (nombre := _texto(v.get("nombre"))):
        return None
    fuente = _clave(v.get("fuente") or "")
    return {**v, "cantidad": _cantidad(v.get("cantidad")), "unidad": _texto(v.get("unidad")),
            "nombre": nombre, "fuente": fuente if fuente in FUENTES else None}


def enlace_de(codigo, enlace=None):
    """Enlace limpio al vídeo. Los códigos de Facebook son «fb_» y el número del vídeo."""
    if not codigo.startswith("fb_"):
        enlace = enlace or f"https://www.instagram.com/reel/{codigo}/"
        m = ENLACE.match(enlace)
        return enlace if m and m[1] == codigo else None
    numero = codigo[3:]
    if not re.fullmatch(r"\d{6,25}", numero):
        return None
    enlace = enlace or f"https://www.facebook.com/reel/{numero}/"
    m = FACEBOOK.match(enlace)
    if not m or not re.search(rf"(?<!\d){numero}(?!\d)", m[1]):
        return None
    if re.match(r"reels?/", m[1]):
        return f"https://www.facebook.com/reel/{numero}/"
    if m[1].startswith("watch") or "/videos/" in m[1]:
        return f"https://www.facebook.com/watch/?v={numero}"
    return f"https://www.facebook.com/{m[1]}"


def validar(datos, codigo: str) -> dict:
    """Devuelve la receta en el formato actual o lanza EntradaInvalida."""
    if not isinstance(datos, dict):
        raise EntradaInvalida("El archivo debe contener un único objeto JSON.")
    if not CODIGO.match(codigo):
        raise EntradaInvalida(f"El nombre del archivo no es un código válido: {codigo!r}")
    if datos.get("codigo") != codigo:
        raise EntradaInvalida(f"El campo «codigo» ({datos.get('codigo')!r}) no coincide con el nombre del archivo.")

    r = migrar(datos)
    if r.get("es_receta") is False:
        return {"esquema": r["esquema"], "codigo": codigo, "es_receta": False,
                "titulo": _texto(r.get("titulo")), "motivo": _texto(r.get("motivo"))}

    titulo = _texto(r.get("titulo"))
    if not titulo:
        raise EntradaInvalida("Falta el título.")
    enlace = enlace_de(codigo, _texto(r.get("enlace")))
    if not enlace:
        raise EntradaInvalida(f"El enlace no corresponde a este vídeo: {r.get('enlace')}")

    est = r.get("estimado") if isinstance(r.get("estimado"), dict) else {}
    dudas = _lista_textos(r.get("dudas"))
    tipo_original = _texto(r.get("tipo_plato"))
    if tipo_original and not _tipo(tipo_original):
        dudas.append(f"Tipo de plato no reconocido: {tipo_original}")
    cocina = _texto(r.get("cocina"))
    if cocina and _clave(cocina) not in COCINAS:
        dudas.append(f"Tipo de cocina no reconocido: {cocina}")
        cocina = "otra"
    temporada = est.get("temporada")
    temporada = [temporada] if isinstance(temporada, str) else temporada if isinstance(temporada, list) else []

    r.update(
        codigo=codigo, es_receta=True, titulo=titulo, enlace=enlace,
        autor=(_texto(r.get("autor")) or "").lstrip("@") or None,
        raciones=_entero(r.get("raciones")), minutos=_entero(r.get("minutos")), tipo_plato=_tipo(tipo_original),
        estimado={**est, "raciones": _entero(est.get("raciones")), "minutos": _entero(est.get("minutos")),
                  "tipo_plato": _tipo(est.get("tipo_plato")),
                  "temporada": [t for t in TEMPORADAS if t in {_clave(x) for x in temporada}]},
        etiquetas=_etiquetas(r.get("etiquetas")), cocina=_clave(cocina) if cocina else None,
        foto_plato=_plato(r.get("foto_plato")),
        ingredientes=[i for x in (r.get("ingredientes") if isinstance(r.get("ingredientes"), list) else [])
                      if (i := _ingrediente(x))],
        pasos=_lista_textos(r.get("pasos")), dudas=dudas,
        descripcion_original=_texto(r.get("descripcion_original")),
        foto_verificada=r.get("foto_verificada") is True,
    )
    r["en"] = _ingles(r.get("en"), r)
    r["nutricion"] = _nutricion(r.get("nutricion"), r["ingredientes"])
    if not r["ingredientes"] and not r["pasos"]:
        raise EntradaInvalida("No hay ingredientes ni pasos. Si el vídeo no es una receta, usa «es_receta»: false.")
    error = jsonschema.exceptions.best_match(_esquema().iter_errors(r))
    if error:
        raise EntradaInvalida(f"{'/'.join(map(str, error.absolute_path)) or 'receta'}: {error.message}")
    return r
