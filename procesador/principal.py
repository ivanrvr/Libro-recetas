"""Recorre entrada/, publica lo válido y aparta lo que falla.

Una entrada solo se borra cuando su resultado ya está escrito. Si el proceso se
interrumpe, la siguiente ejecución continúa. Nunca toca mis-datos/.
"""
from datetime import date
from pathlib import Path

from . import encargos, fotos, indice
from .formato import CODIGO, ESQUEMA, EntradaInvalida, escribir, escribir_bytes, leer
from .migraciones import migrar, version
from .validar import _plato, validar

TOTALES = ("total_coleccion", "total_facebook")  # Instagram y Facebook.
FOTO_NUEVA = ".foto.json"  # Respuesta a un encargo de encargos/fotos.json.
SUFIJOS_FOTO = (".foto.txt", ".jpg.b64", ".jpg", ".jpeg", ".png", ".webp")


def _leer_receta(ruta):
    try:
        return leer(ruta)
    except (ValueError, UnicodeDecodeError) as e:
        raise EntradaInvalida(f"No es un JSON válido: {e}") from None


def _codigo_foto(ruta):
    for s in SUFIJOS_FOTO:
        if ruta.name.lower().endswith(s):
            return ruta.name[:-len(s)]
    return None


def _archivos(carpeta):
    if not carpeta.is_dir():
        return []
    return sorted(p for p in carpeta.iterdir()
                  if p.is_file() and not p.is_symlink() and not p.name.startswith("."))


def hay_que_migrar(base: Path) -> bool:
    for ruta in (base / "recetas").glob("*.json"):
        try:
            if version(leer(ruta)) < ESQUEMA:
                return True
        except ValueError:
            continue
    return False


class _Tanda:
    def __init__(self, base):
        self.base, self.entrada = base, base / "entrada"
        self.errores = self.entrada / "errores"
        self.cuenta = {"recetas": 0, "fotos": 0, "descartadas": 0, "errores": 0, "migradas": 0, "eliminadas": 0}
        self.sin_plato = {}
        ruta = base / "procesados.json"
        try:
            previo = leer(ruta) if ruta.exists() else {}
        except ValueError:
            previo = {}
        previo = previo if isinstance(previo, dict) else {}
        self.totales = {k: previo[k] for k in TOTALES if previo.get(k) is not None}
        vistos = previo.get("codigos")
        self.codigos = dict(vistos) if isinstance(vistos, dict) else {}

    def apartar(self, ruta, motivo):
        self.cuenta["errores"] += 1
        self.errores.mkdir(parents=True, exist_ok=True)
        escribir_bytes(self.errores / f"{ruta.name}.motivo.txt", f"{motivo}\n".encode())
        ruta.replace(self.errores / ruta.name)

    def limpiar_error(self, *nombres):
        for n in nombres:
            for r in (self.errores / n, self.errores / f"{n}.motivo.txt"):
                r.unlink(missing_ok=True)

    def eliminar(self):
        """Borra lo que has eliminado en la app. El código queda apuntado para que no vuelva a entrar."""
        for ruta in (self.base / "mis-datos").glob("*.json"):
            try:
                mios = leer(ruta)
            except ValueError:
                continue
            codigo = ruta.stem
            if not CODIGO.match(codigo) or not isinstance(mios, dict) or mios.get("eliminada") is not True:
                continue
            receta = self.base / "recetas" / f"{codigo}.json"
            self.cuenta["eliminadas"] += receta.exists()
            for r in (receta, self.base / "fotos" / f"{codigo}.jpg", self.base / "fotos" / "mini" / f"{codigo}.jpg",
                      self.entrada / f"{codigo}.json", self.entrada / f"{codigo}{FOTO_NUEVA}", *(self.entrada / f"{codigo}{s}" for s in SUFIJOS_FOTO)):
                r.unlink(missing_ok=True)
            self.limpiar_error(f"{codigo}.json", codigo + FOTO_NUEVA, *(codigo + s for s in SUFIJOS_FOTO))
            self.codigos[codigo] = "eliminada"

    def migrar_existentes(self):
        for ruta in sorted((self.base / "recetas").glob("*.json")):
            try:
                r = leer(ruta)
                if version(r) >= ESQUEMA:
                    continue
                nueva = {**validar(migrar(r), ruta.stem), "agregada": r.get("agregada") or date.today().isoformat()}
            except ValueError as e:
                print(f"Aviso: recetas/{ruta.name} se deja como estaba: {e}")
                continue
            self.cuenta["migradas"] += escribir(ruta, nueva)

    def _plato(self, codigo):
        try:
            return leer(self.base / "recetas" / f"{codigo}.json").get("foto_plato")
        except (OSError, ValueError, AttributeError):
            return None

    def miniaturas_que_faltan(self):
        for ruta in sorted((self.base / "fotos").glob("*.jpg")):
            mini = self.base / "fotos" / "mini" / ruta.name
            if not mini.exists() and CODIGO.match(ruta.stem):
                try:
                    escribir_bytes(mini, fotos.preparar(ruta.read_bytes(), self._plato(ruta.stem))[1])
                except EntradaInvalida as e:
                    print(f"Aviso: fotos/{ruta.name}: {e}")

    def receta(self, ruta):
        codigo = ruta.stem
        r = validar(_leer_receta(ruta), codigo)
        destino = self.base / "recetas" / ruta.name
        if not r["es_receta"]:
            # Un descarte nunca borra una receta que ya está en el libro.
            if not destino.exists():
                self.codigos[codigo] = "no_receta"
                self.cuenta["descartadas"] += 1
            ruta.unlink()
        else:
            previa = leer(destino) if destino.exists() else {}
            r["agregada"] = previa.get("agregada") or date.today().isoformat()
            escribir(destino, r)
            if r["foto_plato"] != previa.get("foto_plato"):  # Se rehará con el encuadre nuevo.
                (self.base / "fotos" / "mini" / f"{codigo}.jpg").unlink(missing_ok=True)
            self.cuenta["recetas"] += 1
            ruta.unlink()
        self.limpiar_error(ruta.name)

    def foto(self, ruta, codigo):
        if not CODIGO.match(codigo):
            raise EntradaInvalida("El nombre de la foto no es un código válido.")
        if not (self.base / "recetas" / f"{codigo}.json").exists():
            if self.codigos.get(codigo) == "no_receta":
                ruta.unlink()
            return  # La receta puede llegar después: la foto espera.
        if ruta.name.lower().endswith((".txt", ".b64")):
            datos = fotos.desde_base64(ruta.read_text(encoding="utf-8", errors="replace"))
        else:
            datos = ruta.read_bytes()
        grande, mini = fotos.preparar(datos, self._plato(codigo))
        escribir_bytes(self.base / "fotos" / "mini" / f"{codigo}.jpg", mini)
        escribir_bytes(self.base / "fotos" / f"{codigo}.jpg", grande)
        self.cuenta["fotos"] += 1
        ruta.unlink()
        self.limpiar_error(*(codigo + s for s in SUFIJOS_FOTO))

    def foto_nueva(self, ruta):
        """Cambia la foto de una receta que ya existe. De la receta solo toca los dos campos de la foto."""
        codigo, v = ruta.name[:-len(FOTO_NUEVA)], _leer_receta(ruta)
        destino = self.base / "recetas" / f"{codigo}.json"
        if not CODIGO.match(codigo) or not isinstance(v, dict) or not destino.exists():
            raise EntradaInvalida("La foto nueva no corresponde a ninguna receta del libro.")
        if v.get("foto") is None:
            self.sin_plato[codigo] = str(v.get("motivo") or "No se ve el plato en el vídeo.")[:200]
        else:
            plato = _plato(v.get("foto_plato"))
            if not isinstance(v["foto"], str) or not plato:
                raise EntradaInvalida("Falta la foto en Base64 o «foto_plato» no es válido.")
            grande, mini = fotos.preparar(fotos.desde_base64(v["foto"]), plato)
            escribir_bytes(self.base / "fotos" / "mini" / f"{codigo}.jpg", mini)
            escribir_bytes(self.base / "fotos" / f"{codigo}.jpg", grande)
            escribir(destino, {**leer(destino), "foto_plato": plato, "foto_verificada": True})
            self.cuenta["fotos"] += 1
        ruta.unlink()
        self.limpiar_error(ruta.name)

    def estado(self, ruta):
        v = _leer_receta(ruta)
        for k in TOTALES if isinstance(v, dict) else ():
            if isinstance(v.get(k), int) and not isinstance(v[k], bool) and v[k] >= 0:
                self.totales[k] = v[k]
        ruta.unlink()

    def guardar_procesados(self):
        for ruta in (self.base / "recetas").glob("*.json"):
            self.codigos[ruta.stem] = "receta"
        escribir(self.base / "procesados.json", {
            "esquema": 1, "total_coleccion": None, **self.totales, "codigos": dict(sorted(self.codigos.items()))})


def procesar(base: Path) -> dict:
    t = _Tanda(base)
    t.eliminar()
    t.migrar_existentes()
    archivos = _archivos(t.entrada)
    for ruta in archivos:  # Primero las recetas; las fotos dependen de ellas.
        if ruta.suffix.lower() == ".json":
            try:
                if ruta.name == "estado.json":
                    t.estado(ruta)
                elif not ruta.name.endswith(FOTO_NUEVA):
                    t.receta(ruta)
            except EntradaInvalida as e:
                t.apartar(ruta, e)
    for ruta in archivos:
        if ruta.exists() and (codigo := _codigo_foto(ruta)):
            try:
                t.foto(ruta, codigo)
            except EntradaInvalida as e:
                t.apartar(ruta, e)
        elif ruta.exists() and ruta.name.endswith(FOTO_NUEVA):
            try:
                t.foto_nueva(ruta)
            except EntradaInvalida as e:
                t.apartar(ruta, e)
    t.miniaturas_que_faltan()
    t.guardar_procesados()
    indice.construir(base)
    encargos.actualizar(base, t.sin_plato)
    return t.cuenta
