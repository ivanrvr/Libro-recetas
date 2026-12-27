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
