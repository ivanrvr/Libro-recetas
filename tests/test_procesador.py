import base64
import io
import json
from copy import deepcopy

import pytest
from PIL import Image

from procesador.formato import ESQUEMA
from procesador.migraciones import migrar
from procesador.principal import hay_que_migrar, procesar

V1 = {
    "esquema": 1, "codigo": "Prueba_0001", "titulo": "Mejillones en salsa", "autor": "@cocina",
    "enlace": "https://www.instagram.com/reel/Prueba_0001/", "raciones": None, "minutos": None, "tipo_plato": None,
    "ingredientes": [{"cantidad": 1, "unidad": "kg", "nombre": "mejillones", "fuente": "descripcion"},
                     {"cantidad": "1½", "unidad": None, "nombre": "puerros", "fuente": "descripcion"}],
    "pasos": ["Cocer.", "Servir."], "dudas": ["El audio dice un puerro."],
    "descripcion_original": "Receta", "foto_verificada": True,
}


def receta(codigo="Codigo_0001", **cambios):
    return {**deepcopy(V1), "esquema": 2, "es_receta": True, "codigo": codigo,
            "enlace": f"https://www.instagram.com/reel/{codigo}/",
            "estimado": {"raciones": 4, "minutos": 30, "tipo_plato": "pescado", "temporada": ["otoño", "invierno"]},
            **cambios}


def foto(tam=(1200, 1600), formato="JPEG"):
    b = io.BytesIO()
    Image.effect_noise(tam, 40).convert("RGB").save(b, formato)
    return b.getvalue()


def poner(base, ruta, valor):
    r = base / ruta
    r.parent.mkdir(parents=True, exist_ok=True)
    if isinstance(valor, bytes):
        r.write_bytes(valor)
    else:
        r.write_text(valor if isinstance(valor, str) else json.dumps(valor), encoding="utf-8")
    return r


def leer(base, ruta):
    return json.loads((base / ruta).read_text(encoding="utf-8"))


def b64(datos):
    return base64.encodebytes(datos).decode()


def test_receta_con_foto_en_texto(tmp_path):
    poner(tmp_path, "entrada/Codigo_0001.json", receta())
    poner(tmp_path, "entrada/Codigo_0001.foto.txt", b64(foto()))
    cuenta = procesar(tmp_path)
    assert (cuenta["recetas"], cuenta["fotos"], cuenta["errores"]) == (1, 1, 0)
    assert max(Image.open(tmp_path / "fotos/Codigo_0001.jpg").size) == 1000
    assert max(Image.open(tmp_path / "fotos/mini/Codigo_0001.jpg").size) == 480
    r = leer(tmp_path, "recetas/Codigo_0001.json")
    assert r["autor"] == "cocina" and r["raciones"] is None and r["estimado"]["raciones"] == 4
    assert r["estimado"]["temporada"] == ["otono", "invierno"]
    assert leer(tmp_path, "indice.json")["recetas"][0]["revisar"] == []
    assert not [p for p in (tmp_path / "entrada").rglob("*") if p.is_file()]


@pytest.mark.parametrize("texto", ["data:image/jpeg;base64,{}", "```\n{}\n```"])
def test_acepta_envoltorios_de_base64(tmp_path, texto):
    poner(tmp_path, "entrada/Codigo_0001.json", receta())
    poner(tmp_path, "entrada/Codigo_0001.foto.txt", texto.format(b64(foto())))
    assert procesar(tmp_path)["fotos"] == 1


def test_foto_que_llega_antes_o_despues(tmp_path):
    poner(tmp_path, "entrada/Codigo_0001.jpg", foto())
    assert procesar(tmp_path)["fotos"] == 0
    assert (tmp_path / "entrada/Codigo_0001.jpg").exists()
    poner(tmp_path, "entrada/Codigo_0001.json", receta())
    assert procesar(tmp_path)["fotos"] == 1

    poner(tmp_path, "entrada/Codigo_0002.json", receta("Codigo_0002"))
    procesar(tmp_path)
    assert "sin_foto" in next(r for r in leer(tmp_path, "indice.json")["recetas"] if r["codigo"] == "Codigo_0002")["revisar"]
    poner(tmp_path, "entrada/Codigo_0002.foto.txt", b64(foto()))
    assert procesar(tmp_path)["fotos"] == 1


def test_foto_cortada_no_pierde_la_receta_y_se_puede_corregir(tmp_path):
    poner(tmp_path, "entrada/Codigo_0001.json", receta())
    texto = "".join(b64(foto()).split())
    poner(tmp_path, "entrada/Codigo_0001.foto.txt", texto[:len(texto) // 2 // 4 * 4])
    assert procesar(tmp_path)["errores"] == 1
    assert (tmp_path / "recetas/Codigo_0001.json").exists()
    assert not (tmp_path / "fotos/Codigo_0001.jpg").exists()
    assert "incompleta" in (tmp_path / "entrada/errores/Codigo_0001.foto.txt.motivo.txt").read_text()
    poner(tmp_path, "entrada/Codigo_0001.jpg", foto())
    procesar(tmp_path)
    assert not list((tmp_path / "entrada/errores").iterdir())


@pytest.mark.parametrize("contenido, motivo", [
    ("{esto no es json", "JSON"),
    ([1], "objeto"),
    (receta("Otro_codigo"), "no coincide"),
    (receta(titulo=""), "título"),
    (receta(ingredientes=[], pasos=[]), "ingredientes ni pasos"),
    (receta(enlace="https://malo.example/reel/Codigo_0001/"), "enlace"),
    (receta(enlace="javascript:alert(1)"), "enlace"),
    (receta(esquema=99), "formato 99"),
    (receta(esquema="dos"), "esquema"),
])
def test_una_entrada_mala_se_aparta_sin_parar_la_tanda(tmp_path, contenido, motivo):
    poner(tmp_path, "entrada/Codigo_0001.json", contenido)
    poner(tmp_path, "entrada/Codigo_0002.json", receta("Codigo_0002"))
    cuenta = procesar(tmp_path)
    assert (cuenta["recetas"], cuenta["errores"]) == (1, 1)
    assert (tmp_path / "entrada/errores/Codigo_0001.json").exists()
    assert motivo in (tmp_path / "entrada/errores/Codigo_0001.json.motivo.txt").read_text()
    assert "Codigo_0001" not in leer(tmp_path, "procesados.json")["codigos"]


def test_descartes_y_total(tmp_path):
    poner(tmp_path, "entrada/Codigo_0001.json", {"esquema": 2, "codigo": "Codigo_0001", "es_receta": False, "motivo": "viaje"})
    poner(tmp_path, "entrada/estado.json", {"total_coleccion": 933})
    assert procesar(tmp_path)["descartadas"] == 1
    p = leer(tmp_path, "procesados.json")
    assert p["total_coleccion"] == 933 and p["codigos"] == {"Codigo_0001": "no_receta"}
    procesar(tmp_path)
    assert leer(tmp_path, "procesados.json") == p


def test_un_descarte_no_borra_una_receta(tmp_path):
    poner(tmp_path, "entrada/Codigo_0001.json", receta())
    procesar(tmp_path)
    poner(tmp_path, "entrada/Codigo_0001.json", {"esquema": 2, "codigo": "Codigo_0001", "es_receta": False})
    procesar(tmp_path)
    assert (tmp_path / "recetas/Codigo_0001.json").exists()
    assert leer(tmp_path, "procesados.json")["codigos"]["Codigo_0001"] == "receta"


def test_reprocesar_conserva_mis_datos_y_la_fecha(tmp_path):
    mios = poner(tmp_path, "mis-datos/Codigo_0001.json", {"notas": "Más sal"})
    antes = mios.read_bytes()
    poner(tmp_path, "entrada/Codigo_0001.json", receta())
    procesar(tmp_path)
    r = leer(tmp_path, "recetas/Codigo_0001.json")
    poner(tmp_path, "recetas/Codigo_0001.json", {**r, "agregada": "2020-01-01"})
    poner(tmp_path, "entrada/Codigo_0001.json", receta(titulo="Nuevo"))
    procesar(tmp_path)
    r = leer(tmp_path, "recetas/Codigo_0001.json")
    assert r["titulo"] == "Nuevo" and r["agregada"] == "2020-01-01"
    assert mios.read_bytes() == antes


def test_migracion_sin_perdidas(tmp_path):
    original = {**deepcopy(V1), "campo_futuro": {"a": [1, 2]}}
    copia = deepcopy(original)
    m = migrar(original)
    assert original == copia and m["esquema"] == ESQUEMA
    assert {k: v for k, v in m.items() if k in original and k != "esquema"} == {k: v for k, v in original.items() if k != "esquema"}

    poner(tmp_path, "recetas/Prueba_0001.json", original)
    poner(tmp_path, "fotos/Prueba_0001.jpg", foto())
    antes = (tmp_path / "fotos/Prueba_0001.jpg").read_bytes()
    assert hay_que_migrar(tmp_path)
    assert procesar(tmp_path)["migradas"] == 1
    r = leer(tmp_path, "recetas/Prueba_0001.json")
    assert r["campo_futuro"] == {"a": [1, 2]} and r["ingredientes"] == original["ingredientes"]
    assert r["dudas"] == original["dudas"] and r["descripcion_original"] == "Receta"
    assert (tmp_path / "fotos/Prueba_0001.jpg").read_bytes() == antes
    assert (tmp_path / "fotos/mini/Prueba_0001.jpg").exists()
    assert not hay_que_migrar(tmp_path)


def test_formato_futuro_no_se_toca(tmp_path):
    ruta = poner(tmp_path, "recetas/Codigo_0001.json", receta(esquema=9))
    antes = ruta.read_bytes()
    procesar(tmp_path)
    assert ruta.read_bytes() == antes
    assert len(leer(tmp_path, "indice.json")["recetas"]) == 1


def test_tanda_interrumpida_continua(tmp_path, monkeypatch):
    from procesador import principal
    for i in range(3):
        poner(tmp_path, f"entrada/Codigo_000{i}.json", receta(f"Codigo_000{i}"))
    original, vistas = principal.validar, []

    def falla(datos, codigo):
        vistas.append(codigo)
        if len(vistas) == 2:
            raise KeyboardInterrupt
        return original(datos, codigo)
    monkeypatch.setattr(principal, "validar", falla)
    with pytest.raises(KeyboardInterrupt):
        procesar(tmp_path)
    monkeypatch.setattr(principal, "validar", original)
    assert procesar(tmp_path)["recetas"] == 2
    assert len(leer(tmp_path, "indice.json")["recetas"]) == 3


def test_no_inventa_ni_adivina(tmp_path):
    poner(tmp_path, "entrada/Codigo_0001.json", receta(
        raciones="4-6", minutos="no indicado", tipo_plato="Cosa rara",
        ingredientes=[{"nombre": "sal", "cantidad": "no indicado", "unidad": ""}, "pimienta", {"cantidad": 2}]))
    procesar(tmp_path)
    r = leer(tmp_path, "recetas/Codigo_0001.json")
    assert r["raciones"] is None and r["minutos"] is None and r["tipo_plato"] is None
    assert [i["nombre"] for i in r["ingredientes"]] == ["sal", "pimienta"]
    assert all(i["cantidad"] is None for i in r["ingredientes"])
    assert any("Cosa rara" in d for d in r["dudas"])
    assert "sin_cantidades" in leer(tmp_path, "indice.json")["recetas"][0]["revisar"]


def test_segunda_pasada_sin_cambios(tmp_path):
    poner(tmp_path, "entrada/Codigo_0001.json", receta())
    poner(tmp_path, "entrada/Codigo_0001.jpg", foto())
    procesar(tmp_path)
    antes = {p: p.read_bytes() for p in tmp_path.rglob("*") if p.is_file()}
    procesar(tmp_path)
    assert antes == {p: p.read_bytes() for p in tmp_path.rglob("*") if p.is_file()}


def test_una_receta_ilegible_no_rompe_el_libro(tmp_path):
    poner(tmp_path, "recetas/Codigo_0001.json", "{roto")
    poner(tmp_path, "entrada/Codigo_0002.json", receta("Codigo_0002"))
    procesar(tmp_path)
    assert [r["codigo"] for r in leer(tmp_path, "indice.json")["recetas"]] == ["Codigo_0002"]
    assert (tmp_path / "recetas/Codigo_0001.json").read_text() == "{roto"


def test_cocina_etiquetas_y_plato(tmp_path):
    poner(tmp_path, "entrada/Codigo_0001.json", receta(
        cocina="Española", etiquetas=["Freidora de Aire", "freidora_de_aire", "navidad", "Queso", "Kid-friendly"],
        foto_plato={"x": .1, "y": .6, "ancho": .5, "alto": .9}))
    poner(tmp_path, "entrada/Codigo_0002.json", receta("Codigo_0002", cocina="marciana", foto_plato={"x": 10, "y": "abajo"}))
    assert procesar(tmp_path)["errores"] == 0
    a, b = leer(tmp_path, "recetas/Codigo_0001.json"), leer(tmp_path, "recetas/Codigo_0002.json")
    assert (a["cocina"], a["etiquetas"]) == ("espanola", ["freidora de aire", "Navidad", "queso", "para niños"])
    assert a["foto_plato"] == {"x": 10, "y": 60, "ancho": 50, "alto": 40}
    assert (b["cocina"], b["foto_plato"]) == ("otra", None)
    assert any("marciana" in d for d in b["dudas"])
    assert {r["cocina"] for r in leer(tmp_path, "indice.json")["recetas"]} == {"espanola", "otra"}


def test_la_miniatura_encuadra_el_plato_y_se_rehace_si_cambia(tmp_path):
    imagen = Image.new("RGB", (900, 1600), "blue")
    imagen.paste("red", (90, 1100, 700, 1500))
    b = io.BytesIO()
    imagen.save(b, "JPEG")
    poner(tmp_path, "entrada/Codigo_0001.json", receta())
    poner(tmp_path, "entrada/Codigo_0001.jpg", b.getvalue())
    procesar(tmp_path)
    mini = tmp_path / "fotos/mini/Codigo_0001.jpg"
    grande = (tmp_path / "fotos/Codigo_0001.jpg").read_bytes()
    azul = Image.open(mini).getpixel((5, 5))
    assert azul[2] > 200 and Image.open(mini).size == (270, 480)
    poner(tmp_path, "entrada/Codigo_0001.json", receta(foto_plato={"x": 10, "y": 69, "ancho": 68, "alto": 25}))
    procesar(tmp_path)
    m = Image.open(mini)
    assert abs(m.width / m.height - .8) < .02
    assert m.getpixel((m.width // 2, m.height // 2))[0] > 200
    assert (tmp_path / "fotos/Codigo_0001.jpg").read_bytes() == grande


@pytest.mark.parametrize("cambios,fiable", [
    ({}, True), ({"kcal": 900}, False), ({"grasas": None}, False), ({"fiable": "true"}, False), ({"kcal": 560}, True)])
def test_nutricion_fiable_solo_si_cuadra(tmp_path, cambios, fiable):
    n = {"kcal": 480, "proteinas": 38, "grasas": 14.4, "hidratos": 45, "fibra": 6, "fiable": True, **cambios}
    poner(tmp_path, "entrada/Codigo_0001.json", receta(nutricion=n, etiquetas=["Ligera", "horno"]))
    procesar(tmp_path)
    r = leer(tmp_path, "recetas/Codigo_0001.json")
    assert r["nutricion"]["fiable"] is fiable and r["etiquetas"] == ["horno"]
    assert leer(tmp_path, "indice.json")["recetas"][0]["nutricion"] == r["nutricion"]


def test_nutricion_sin_cantidades_o_sin_sentido(tmp_path):
    n = {"kcal": 480, "proteinas": 38, "grasas": 14, "hidratos": 45, "fibra": 6, "fiable": True}
    poner(tmp_path, "entrada/Codigo_0001.json", receta(nutricion=n, ingredientes=["pollo", "arroz"]))
    poner(tmp_path, "entrada/Codigo_0002.json", receta("Codigo_0002", nutricion={"kcal": "muchas"}))
    assert procesar(tmp_path)["errores"] == 0
    assert leer(tmp_path, "recetas/Codigo_0001.json")["nutricion"]["fiable"] is False
    assert leer(tmp_path, "recetas/Codigo_0002.json")["nutricion"] is None


def test_traduccion_completa_o_ninguna(tmp_path):
    en = {"titulo": "Mussels", "ingredientes": [{"nombre": "mussels", "unidad": "kg"}, "leeks"], "pasos": ["Steam.", "Serve."]}
    poner(tmp_path, "entrada/Codigo_0001.json", receta(en=en))
    poner(tmp_path, "entrada/Codigo_0002.json", receta("Codigo_0002", en={**en, "pasos": ["Steam."]}))
    assert procesar(tmp_path)["errores"] == 0
    assert leer(tmp_path, "recetas/Codigo_0001.json")["en"]["ingredientes"][1] == {"nombre": "leeks", "unidad": None}
    assert leer(tmp_path, "recetas/Codigo_0002.json")["en"] is None
    assert [r["en"] and r["en"]["ingredientes"] for r in leer(tmp_path, "indice.json")["recetas"]] == [None, ["mussels", "leeks"]]


def test_eliminar_borra_recuerda_y_no_vuelve(tmp_path):
    for c in ("Codigo_0001", "Codigo_0002"):
        poner(tmp_path, f"entrada/{c}.json", receta(c))
        poner(tmp_path, f"entrada/{c}.jpg", foto())
    procesar(tmp_path)
    mios = poner(tmp_path, "mis-datos/Codigo_0001.json", {"codigo": "Codigo_0001", "eliminada": True, "notas": "x"})
    antes = mios.read_bytes()
    poner(tmp_path, "mis-datos/Codigo_0002.json", {"codigo": "Codigo_0002", "eliminada": False})
    assert procesar(tmp_path)["eliminadas"] == 1
    poner(tmp_path, "entrada/Codigo_0001.json", receta())  # Muse la vuelve a enviar.
    poner(tmp_path, "entrada/Codigo_0001.foto.txt", b64(foto()))
    procesar(tmp_path)
    assert not list(tmp_path.glob("**/Codigo_0001.jpg")) and not (tmp_path / "recetas/Codigo_0001.json").exists()
    assert not list((tmp_path / "entrada").glob("*.*"))
    assert leer(tmp_path, "procesados.json")["codigos"] == {"Codigo_0001": "eliminada", "Codigo_0002": "receta"}
    assert [r["codigo"] for r in leer(tmp_path, "indice.json")["recetas"]] == ["Codigo_0002"]
    assert (tmp_path / "fotos/mini/Codigo_0002.jpg").exists() and mios.read_bytes() == antes


def test_encargo_de_fotos(tmp_path):
    for n in range(1, 6):
        poner(tmp_path, f"entrada/Codigo_000{n}.json", receta(f"Codigo_000{n}", foto_verificada=False, extra="se conserva"))
        poner(tmp_path, f"entrada/Codigo_000{n}.jpg", foto())
    poner(tmp_path, "mis-datos/Codigo_0005.json", {"codigo": "Codigo_0005", "foto": True})
    procesar(tmp_path)
    assert not (tmp_path / "encargos").exists()
    poner(tmp_path, "encargos/fotos.json", {"por_tanda": 3})
    procesar(tmp_path)
    cola = lambda: {p["codigo"][-1] for p in leer(tmp_path, "encargos/fotos.json")["pendientes"]}
    assert cola() == {"1", "2", "3", "4"}
    antes, vieja = leer(tmp_path, "recetas/Codigo_0001.json"), (tmp_path / "fotos/Codigo_0001.jpg").read_bytes()
    plato = {"x": 10, "y": 20, "ancho": 50, "alto": 40}
    poner(tmp_path, "entrada/Codigo_0001.foto.json", {"foto": b64(foto()), "foto_plato": plato})
    poner(tmp_path, "entrada/Codigo_0002.foto.json", {"foto": None, "motivo": "No sale"})
    poner(tmp_path, "entrada/Codigo_0003.foto.json", {"foto": b64(foto())[:500], "foto_plato": plato})
    poner(tmp_path, "entrada/Codigo_9999.foto.json", {"foto": b64(foto()), "foto_plato": plato})
    assert procesar(tmp_path)["errores"] == 2
    assert leer(tmp_path, "recetas/Codigo_0001.json") == {**antes, "foto_plato": plato, "foto_verificada": True}
    assert (tmp_path / "fotos/Codigo_0001.jpg").read_bytes() != vieja
    assert cola() == {"3", "4"} and leer(tmp_path, "encargos/fotos.json")["por_tanda"] == 3
    assert leer(tmp_path, "encargos/fotos.json")["sin_plato"] == {"Codigo_0002": "No sale"}
    assert len(leer(tmp_path, "procesados.json")["codigos"]) == 5
    poner(tmp_path, "entrada/Codigo_0003.foto.json", {"foto": b64(foto()), "foto_plato": plato})
    procesar(tmp_path)
    assert cola() == {"4"} and not list((tmp_path / "entrada/errores").glob("Codigo_0003*"))


def test_facebook(tmp_path):
    n = "1234567890123456"
    casos = {"": f"reel/{n}/", f"https://m.facebook.com/reel/{n}/?mibextid=abc": f"reel/{n}/",
             f"https://www.facebook.com/watch/?v={n}&ref=saved": f"watch/?v={n}", f"https://www.facebook.com/ana/videos/titulo/{n}/": f"watch/?v={n}"}
    for enlace, final in casos.items():
        poner(tmp_path, f"entrada/fb_{n}.json", receta(f"fb_{n}", enlace=enlace))
        assert procesar(tmp_path)["errores"] == 0, enlace
        assert leer(tmp_path, f"recetas/fb_{n}.json")["enlace"] == f"https://www.facebook.com/{final}"
    malos = [f"https://www.facebook.com/reel/{n}9/", "https://www.facebook.com/share/r/AbC123/", f"https://facebook.com.malo.es/reel/{n}/", f"https://www.instagram.com/reel/{n}/"]
    for enlace in malos:
        poner(tmp_path, f"entrada/fb_{n}.json", receta(f"fb_{n}", enlace=enlace))
        assert procesar(tmp_path)["errores"] == 1, enlace
    poner(tmp_path, "entrada/estado.json", {"total_coleccion": 938})
    procesar(tmp_path)
    poner(tmp_path, "entrada/estado.json", {"total_facebook": 40})
    procesar(tmp_path)
    p = leer(tmp_path, "procesados.json")
    assert (p["total_coleccion"], p["total_facebook"], p["codigos"]) == (938, 40, {f"fb_{n}": "receta"})
