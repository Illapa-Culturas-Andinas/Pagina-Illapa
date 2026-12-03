"""Base para flujos E2E con Playwright (sync) sobre cualquier aplicación web.

Un flujo hereda de ``FlujoBase``, declara ``CONFIG`` (URL, roles, login), define sus pasos
como métodos ``pN_...`` y termina con ``ejecutar(MiFlujo, PASOS, __file__)``.

El mismo script sirve de demo (ventana visible, cursor, pausas) y de prueba E2E
(``--headless --rapido``: sin pausas, sale con código ≠ 0 si un paso o verificación falla).
Cada rol vive en su propio contexto de navegador: sesión, cookies y ventana separadas.
"""

import argparse
import json
import re
import struct
import sys
import tempfile
import time
import zlib
from dataclasses import dataclass, field
from pathlib import Path

from playwright.sync_api import Browser, BrowserContext, Locator, Page, expect, sync_playwright

NAVEGADORES = {
    "brave": ["/usr/bin/brave-browser", "/usr/bin/brave", "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"],
    "chrome": [],  # canal "chrome" de Playwright: usa el Chrome instalado
    "chromium": [],  # Chromium que trae Playwright (`playwright install chromium`)
}

# Cursor visible: Playwright mueve un mouse que el navegador no dibuja.
CURSOR_JS = """
(() => {
  if (window.__demoCursor) return;
  window.__demoCursor = true;
  const pintar = () => {
    const c = document.createElement('div');
    c.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;width:22px;height:22px;' +
      'border-radius:50%;background:rgba(255,80,0,.45);border:2px solid #ff5000;' +
      'transform:translate(-50%,-50%);transition:left .12s,top .12s,width .1s,height .1s;left:-50px;top:-50px';
    document.body.appendChild(c);
    addEventListener('mousemove', e => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', () => { c.style.width = c.style.height = '14px'; }, true);
    addEventListener('mouseup', () => { c.style.width = c.style.height = '22px'; }, true);
  };
  document.body ? pintar() : addEventListener('DOMContentLoaded', pintar);
})();
"""


@dataclass
class Rol:
    usuario: str | None = None  # None: el rol navega sin iniciar sesión
    clave: str | None = None


@dataclass
class Config:
    base_url: str
    roles: dict[str, Rol] = field(default_factory=lambda: {"usuario": Rol()})
    ruta_login: str = "/login"
    viewport: tuple[int, int] = (1366, 820)


# ---------------------------------------------------------------- fixtures


def png(ruta: Path, rgb: tuple[int, int, int] = (120, 160, 200)) -> Path:
    ancho, alto = 320, 200
    filas = b"".join(b"\x00" + bytes(rgb) * ancho for _ in range(alto))

    def bloque(tipo: bytes, datos: bytes) -> bytes:
        return struct.pack(">I", len(datos)) + tipo + datos + struct.pack(">I", zlib.crc32(tipo + datos))

    ruta.write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + bloque(b"IHDR", struct.pack(">IIBBBBB", ancho, alto, 8, 2, 0, 0, 0))
        + bloque(b"IDAT", zlib.compress(filas))
        + bloque(b"IEND", b"")
    )
    return ruta


def pdf(ruta: Path, texto: str) -> Path:
    contenido = f"BT /F1 18 Tf 72 720 Td ({texto}) Tj ET".encode()
    objetos = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(contenido) + contenido + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    salida, offsets = b"%PDF-1.4\n", []
    for i, obj in enumerate(objetos, 1):
        offsets.append(len(salida))
        salida += b"%d 0 obj\n" % i + obj + b"\nendobj\n"
    xref = len(salida)
    salida += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objetos) + 1)
    salida += b"".join(b"%010d 00000 n \n" % o for o in offsets)
    salida += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objetos) + 1, xref)
    ruta.write_bytes(salida)
    return ruta


# ------------------------------------------------------- navegador y login


def abrir_navegador(p, navegador: str, headless: bool, slow_mo: int = 0) -> Browser:
    """``navegador``: brave | chrome | chromium | ruta a un ejecutable Chromium."""
    opciones: dict = {"headless": headless, "slow_mo": slow_mo}
    if navegador == "chrome":
        opciones["channel"] = "chrome"
    elif navegador == "brave":
        ruta = next((r for r in NAVEGADORES["brave"] if Path(r).exists()), None)
        if ruta is None:
            sys.exit("No encuentro Brave; usa --navegador chrome|chromium|<ruta>.")
        opciones["executable_path"] = ruta
    elif navegador != "chromium":
        opciones["executable_path"] = navegador
    return p.chromium.launch(**opciones)


def login_generico(page: Page, base_url: str, ruta_login: str, usuario: str, clave: str) -> None:
    """Formulario típico: primer campo de texto/email, campo password y botón de envío."""
    page.goto(base_url + ruta_login)
    campo = page.locator("input[type=email], input[type=text], input:not([type])").first
    campo.wait_for()
    campo.fill(usuario)
    page.locator("input[type=password]").first.fill(clave)
    page.locator("input[type=password]").first.press("Enter")
    page.wait_for_url(lambda url: ruta_login not in url)
    page.wait_for_load_state("networkidle")


# ------------------------------------------------------------------ flujo


class FlujoBase:
    CONFIG: Config

    def __init__(self, browser: Browser, opts: argparse.Namespace, estado: Path, archivos: Path):
        self.browser = browser
        self.rapido = opts.rapido
        self.grabar = opts.grabar
        self.traza = opts.traza
        self.base_url = (opts.base_url or self.CONFIG.base_url).rstrip("/")
        self.ruta_estado = estado
        self.archivos = archivos
        self.contextos: dict[str, BrowserContext] = {}
        self.paginas: dict[str, Page] = {}
        self.estado: dict = json.loads(estado.read_text()) if estado.exists() else {}
        archivos.mkdir(parents=True, exist_ok=True)
        self.preparar_archivos()

    def preparar_archivos(self) -> None:
        """El flujo crea aquí sus fixtures con ``png``/``pdf`` en ``self.archivos``."""

    def login(self, page: Page, rol: Rol) -> None:
        """Sobrescribir si la app no tiene un login de usuario + password estándar."""
        login_generico(page, self.base_url, self.CONFIG.ruta_login, rol.usuario or "", rol.clave or "")

    def guardar(self, **datos) -> None:
        self.estado.update(datos)
        self.ruta_estado.write_text(json.dumps(self.estado, indent=2, ensure_ascii=False))

    def pausa(self, ms: int = 1500) -> None:
        """Pausa de demo; en ``--rapido`` casi desaparece."""
        if self.paginas:
            next(iter(self.paginas.values())).wait_for_timeout(100 if self.rapido else ms)

    def titulo(self, texto: str) -> None:
        print(f"▶ {texto}", flush=True)

    # ------------------------------------------------------------ sesiones

    def como(self, rol: str) -> Page:
        """Página del rol (la crea e inicia sesión la primera vez) y la trae al frente."""
        if rol in self.paginas:
            page = self.paginas[rol]
            page.bring_to_front()
            return page
        ancho, alto = self.CONFIG.viewport
        extra: dict = {"record_video_dir": str(self.archivos / "videos")} if self.grabar else {}
        ctx = self.browser.new_context(viewport={"width": ancho, "height": alto}, accept_downloads=True, **extra)
        ctx.add_init_script(CURSOR_JS)
        if self.traza:
            ctx.tracing.start(screenshots=True, snapshots=True)
        page = ctx.new_page()
        page.on("dialog", lambda d: d.accept())  # alert/confirm nativos bloquean el flujo
        self.contextos[rol], self.paginas[rol] = ctx, page
        datos = self.CONFIG.roles[rol]
        if datos.usuario:
            self.login(page, datos)
        else:
            page.goto(self.base_url)
            page.wait_for_load_state("networkidle")
        return page

    def cerrar(self, prefijo: str = "") -> None:
        """Cierra contextos: guarda trazas y vídeos (solo se escriben al cerrar)."""
        for rol, ctx in self.contextos.items():
            if self.traza:
                ctx.tracing.stop(path=str(self.archivos / f"{prefijo}traza_{rol}.zip"))
            ctx.close()
        self.contextos.clear()

    # --------------------------------------------------------- interacción

    def ir(self, page: Page, ruta: str) -> None:
        page.goto(ruta if ruta.startswith("http") else self.base_url + ruta)
        page.wait_for_load_state("networkidle")

    def clic(self, page: Page, locator: Locator) -> None:
        """Mueve el mouse visible hasta el elemento y hace clic."""
        objetivo = locator.first
        objetivo.scroll_into_view_if_needed()
        caja = objetivo.bounding_box()
        if caja:
            page.mouse.move(caja["x"] + caja["width"] / 2, caja["y"] + caja["height"] / 2, steps=12)
        objetivo.click()
        page.wait_for_timeout(100 if self.rapido else 450)

    def escribir(self, page: Page, locator: Locator, texto: str) -> None:
        """Tipea letra a letra (dispara validaciones y autocompletados como un humano)."""
        self.clic(page, locator)
        locator.first.fill("")
        locator.first.press_sequentially(texto, delay=10 if self.rapido else 35)

    def elegir(self, page: Page, combo: Locator, opcion: str) -> None:
        """``<select>`` nativo o combobox de librería (Radix, MUI, headless UI...)."""
        if combo.first.evaluate("e => e.tagName") == "SELECT":
            combo.first.select_option(label=opcion)
            return
        self.clic(page, combo)
        self.clic(page, page.get_by_role("option", name=opcion))

    def subir(self, page: Page, input_archivo: Locator, *archivos: Path) -> None:
        input_archivo.first.set_input_files([str(a) for a in archivos])
        page.wait_for_timeout(300 if self.rapido else 800)

    def enviar(self, page: Page, boton: Locator, url: str | re.Pattern | None = None) -> None:
        """Clic que espera la respuesta OK del backend a una escritura (POST/PUT/PATCH/DELETE)."""

        def es_escritura(r) -> bool:
            if r.request.method not in ("POST", "PUT", "PATCH", "DELETE") or not r.ok:
                return False
            return url is None or (re.search(url, r.url) is not None)

        with page.expect_response(es_escritura):
            self.clic(page, boton)
        page.wait_for_load_state("networkidle")

    def descargar(self, page: Page, boton: Locator) -> Path:
        with page.expect_download() as info:
            self.clic(page, boton)
        destino = self.archivos / info.value.suggested_filename
        info.value.save_as(destino)
        return destino

    # ------------------------------------------------------- verificaciones

    def verificar(self, locator: Locator, texto: str | re.Pattern | None = None) -> None:
        """Afirmación E2E: el elemento es visible (y contiene ``texto``). Reintenta hasta 10 s."""
        expect(locator.first).to_be_visible(timeout=10_000)
        if texto is not None:
            expect(locator.first).to_contain_text(texto, timeout=10_000)

    def verificar_url(self, page: Page, patron: str | re.Pattern) -> None:
        expect(page).to_have_url(re.compile(patron) if isinstance(patron, str) else patron, timeout=10_000)


def ejecutar(clase: type[FlujoBase], pasos: list, archivo_flujo: str) -> None:
    """CLI común a todos los flujos. Sale con código 1 si algo falla (sirve para CI)."""
    flujo = Path(archivo_flujo)
    cli = argparse.ArgumentParser(
        description=(sys.modules["__main__"].__doc__ or "").strip(),
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    cli.add_argument("--desde", type=int, default=1, help="primer paso (1-based); reutiliza el estado guardado")
    cli.add_argument("--hasta", type=int, default=len(pasos), help="último paso")
    cli.add_argument("--rapido", action="store_true", help="sin pausas de demo")
    cli.add_argument("--headless", action="store_true", help="sin ventana (modo prueba/CI)")
    cli.add_argument("--navegador", default="brave", help="brave | chrome | chromium | ruta")
    cli.add_argument("--base-url", help="sobrescribe CONFIG.base_url (otro ambiente)")
    cli.add_argument("--grabar", action="store_true", help="graba un vídeo .webm por rol")
    cli.add_argument("--traza", action="store_true", help="guarda trazas para `playwright show-trace`")
    opts = cli.parse_args()

    estado = flujo.with_name(f".{flujo.stem}.json")
    archivos = Path(tempfile.gettempdir()) / flujo.stem
    if opts.desde == 1 and estado.exists():
        estado.unlink()
    inicio = time.monotonic()
    with sync_playwright() as p:
        browser = abrir_navegador(p, opts.navegador, opts.headless, 0 if opts.rapido else 60)
        demo = clase(browser, opts, estado, archivos)
        try:
            for n, paso in enumerate(pasos[opts.desde - 1 : opts.hasta], opts.desde):
                print(f"\n[{n}/{len(pasos)}] ", end="", flush=True)
                paso(demo)
        except Exception as error:
            for rol, page in demo.paginas.items():
                page.screenshot(path=str(archivos / f"error_{rol}.png"), full_page=True)
            demo.cerrar(prefijo="error_")
            browser.close()
            print(f"\n✖ Falló en el paso {n}: {type(error).__name__}", file=sys.stderr)
            print(f"  {error}".rstrip(), file=sys.stderr)
            print(f"  Capturas{' y trazas' if opts.traza else ''} en {archivos}", file=sys.stderr)
            raise SystemExit(1) from error
        segundos = int(time.monotonic() - inicio)
        print(f"\n✔ {len(pasos[opts.desde - 1 : opts.hasta])} pasos OK en {segundos // 60}:{segundos % 60:02d}")
        if demo.estado:
            visible = {k: ("***" if "clave" in k else v) for k, v in demo.estado.items()}
            print(f"  Estado: {visible}")
        if not opts.headless:
            input("Enter para cerrar el navegador… ")
        demo.cerrar()
        if opts.grabar:
            print(f"  Vídeos en {archivos / 'videos'}")
        if opts.traza:
            print(f"  Trazas: playwright show-trace {archivos}/traza_<rol>.zip")
        browser.close()
