"""Demo para cliente: recorrido completo del CMS Payload de Illapa y del sitio público.

Muestra, a ritmo lento y con rótulos en pantalla:
  1. Sitio público multi-idioma (EN / ES / PT)
  2. Panel de administración
  3. Alta de un sitio (mercado)
  4. Alta de usuarios editor y revisor
  5. Asignación de roles por sitio
  6. Biblioteca de medios (subida de imagen)
  7. Editor: crea la portada y la envía a revisión
  8. Revisor (otra persona, otra ventana): aprueba
  9. Editor: publica la versión aprobada
 10. Editor: crea un tour con itinerario
 11. Historial de decisiones y rutas

Uso (los servidores web :3000 y CMS :3001 deben estar corriendo):
  export ILLAPA_DEMO_ADMIN_EMAIL=admin@...  ILLAPA_DEMO_ADMIN_PASSWORD=...
  python3 flujo_demo_cms.py                     # demo visible y lenta (Brave)
  python3 flujo_demo_cms.py --navegador chrome  # con Chrome
  python3 flujo_demo_cms.py --grabar            # además graba vídeo por ventana
  python3 flujo_demo_cms.py --headless --rapido # prueba automática sin ventana

Cada corrida crea un sitio y usuarios nuevos (sufijo con la hora), así se puede repetir.
Variables opcionales: ILLAPA_DEMO_WEB_URL (default http://localhost:3000),
ILLAPA_DEMO_RITMO (multiplicador de pausas, default 1.5).
"""

import os
import re
import secrets
import sys
import time

from flujo_base import Config, FlujoBase, Rol, ejecutar, png

ADMIN_EMAIL = os.environ.get("ILLAPA_DEMO_ADMIN_EMAIL")
ADMIN_PASSWORD = os.environ.get("ILLAPA_DEMO_ADMIN_PASSWORD")
if not ADMIN_EMAIL or not ADMIN_PASSWORD:
    sys.exit("Defina ILLAPA_DEMO_ADMIN_EMAIL e ILLAPA_DEMO_ADMIN_PASSWORD (administrador del CMS local).")

WEB = os.environ.get("ILLAPA_DEMO_WEB_URL", "http://localhost:3000").rstrip("/")
RITMO = float(os.environ.get("ILLAPA_DEMO_RITMO", "1.5"))
SUFIJO = time.strftime("%H%M%S")

ROTULO_JS = """
([texto, sub]) => {
  let r = document.getElementById('__demo_rotulo');
  if (!r) {
    r = document.createElement('div');
    r.id = '__demo_rotulo';
    r.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483646;' +
      'max-width:80vw;padding:14px 22px;border-radius:12px;background:rgba(20,24,33,.92);color:#fff;' +
      'font:600 18px/1.35 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.35);pointer-events:none;text-align:center';
    document.body.appendChild(r);
  }
  r.innerHTML = texto + (sub ? '<div style="font-weight:400;font-size:14px;opacity:.8;margin-top:4px">' + sub + '</div>' : '');
}
"""


class DemoCMS(FlujoBase):
    CONFIG = Config(
        base_url="http://localhost:3001",
        roles={
            "visitante": Rol(),
            "admin": Rol(ADMIN_EMAIL, ADMIN_PASSWORD),
            # editor y revisor se crean en la demo; sus credenciales se cargan en preparar_archivos
            "editor": Rol(),
            "revisor": Rol(),
        },
        ruta_login="/admin/login",
        viewport=(1366, 820),
    )

    # ------------------------------------------------------------ preparación

    def preparar_archivos(self) -> None:
        self.imagen = png(self.archivos / "machu-picchu-demo.png", (196, 120, 60))
        if "clave" not in self.estado:
            self.guardar(
                clave=secrets.token_urlsafe(18) + "Aa1!",
                editor=f"editor.{SUFIJO}@demo.local",
                revisor=f"revisor.{SUFIJO}@demo.local",
                site_id=f"illapa-demo-{SUFIJO}",
                site_nombre=f"Illapa Demo {SUFIJO[:2]}:{SUFIJO[2:4]}",
            )
        self.CONFIG.roles["editor"] = Rol(self.estado["editor"], self.estado["clave"])
        self.CONFIG.roles["revisor"] = Rol(self.estado["revisor"], self.estado["clave"])

    def login(self, page, rol) -> None:
        """Login de Payload que falla con un mensaje claro si la clave no es correcta."""
        page.goto(self.base_url + self.CONFIG.ruta_login)
        page.locator("input[name=email]").fill(rol.usuario or "")
        page.locator("input[name=password]").fill(rol.clave or "")
        page.locator("input[name=password]").press("Enter")
        try:
            page.wait_for_url(lambda url: self.CONFIG.ruta_login not in url, timeout=15_000)
        except Exception:
            raise SystemExit(
                f"\n✖ No se pudo iniciar sesión como {rol.usuario}: el CMS rechazó el correo o la contraseña.\n"
                "  ILLAPA_DEMO_ADMIN_PASSWORD debe ser la contraseña REAL del administrador en el CMS;\n"
                "  la variable no la cambia, solo la usa para entrar."
            ) from None
        page.wait_for_load_state("networkidle")

    # ------------------------------------------------------------ helpers de demo

    def pausa(self, ms: int = 1500) -> None:
        super().pausa(int(ms * RITMO))

    def escribir(self, page, locator, texto: str) -> None:
        self.clic(page, locator)
        locator.first.fill("")
        locator.first.press_sequentially(texto, delay=10 if self.rapido else int(45 * RITMO))

    def rotulo(self, page, texto: str, sub: str = "") -> None:
        """Cartel en pantalla que explica al cliente lo que está pasando."""
        page.evaluate(ROTULO_JS, [texto, sub])
        self.pausa(1800)

    def ir_web(self, page, ruta: str) -> None:
        page.goto(WEB + ruta)
        page.wait_for_load_state("networkidle")

    def guardar_payload(self, page, coleccion: str) -> None:
        """Botón Save de un formulario nativo de Payload; espera la escritura OK."""
        self.enviar(page, page.get_by_role("button", name="Save", exact=True), rf"/api/{coleccion}")
        self.verificar(page.get_by_text(re.compile("successfully", re.I)))

    def elegir_rs(self, page, campo: str, texto: str) -> None:
        """Selector de Payload (react-select): abre, busca y elige la opción."""
        self.clic(page, page.locator(f"#{campo} .rs__control"))
        page.locator(f"#{campo} input").first.press_sequentially(texto, delay=10 if self.rapido else 50)
        opcion = page.locator(".rs__option", has_text=texto).first
        opcion.wait_for()
        self.clic(page, opcion)

    def abrir_espacio(self, page, tipo: str = "pages") -> None:
        self.ir(page, "/admin/editorial")
        page.locator("#editorial-site").select_option(self.estado["site_id"])
        page.wait_for_load_state("networkidle")
        if tipo != "pages":
            page.locator("#editorial-type").select_option(tipo)
            page.wait_for_load_state("networkidle")
        self.verificar(page.get_by_text("Contenido de la versión"))

    def abrir_documento(self, page, titulo: str) -> None:
        page.locator("#editorial-document").select_option(label=titulo)
        page.wait_for_load_state("networkidle")
        self.verificar(page.locator("#title"))

    def accion_editorial(self, page, boton: str | re.Pattern, estado: str) -> None:
        self.enviar(page, page.get_by_role("button", name=boton), r"/editorial$")
        self.verificar(page.get_by_text(re.compile(rf"Estado: {estado}")))
        page.get_by_text(re.compile(r"Estado:")).first.scroll_into_view_if_needed()

    def texto_enriquecido(self, page, indice: int, texto: str) -> None:
        editor = page.locator("[contenteditable=true]").nth(indice)
        self.clic(page, editor)
        page.keyboard.type(texto, delay=5 if self.rapido else int(30 * RITMO))

    # ------------------------------------------------------------ pasos

    def p1_sitio_publico(self):
        self.titulo("Sitio público multi-idioma")
        page = self.como("visitante")
        self.ir_web(page, "/")
        self.rotulo(page, "Sitio público de Illapa", "Una sola base de código para los mercados en inglés, español y portugués")
        for idioma, ruta in (("Español", "/es/"), ("Português", "/pt/"), ("English", "/")):
            self.clic(page, page.get_by_role("link", name=idioma))
            page.wait_for_url(WEB + ruta)
            self.rotulo(page, f"Versión {idioma}", "Cada mercado tiene su propia ruta e idioma")
        self.verificar(page.get_by_role("link", name="English"))

    def p2_panel_admin(self):
        self.titulo("Panel de administración")
        page = self.como("admin")
        self.rotulo(page, "Panel de administración (Payload CMS)", "Acceso solo para usuarios autorizados")
        for coleccion in ("Sites", "Users", "Media", "Tours", "Destinations", "Articles", "Pages"):
            enlace = page.locator("nav").get_by_role("link", name=coleccion, exact=True)
            if enlace.count():
                enlace.first.scroll_into_view_if_needed()
                caja = enlace.first.bounding_box()
                if caja:
                    page.mouse.move(caja["x"] + 20, caja["y"] + caja["height"] / 2, steps=10)
                    self.pausa(450)
        self.rotulo(page, "Colecciones de contenido", "Tours, destinos, experiencias, artículos y páginas, separados por sitio")
        self.verificar(page.get_by_role("link", name="Espacio editorial"))

    def p3_crear_sitio(self):
        self.titulo("Alta de un sitio")
        page = self.como("admin")
        self.ir(page, "/admin/collections/sites/create")
        self.rotulo(page, "Alta de un sitio (mercado)", "Identificador, idioma principal y estado del sitio")
        self.escribir(page, page.locator("#field-siteId"), self.estado["site_id"])
        self.escribir(page, page.locator("#field-name"), self.estado["site_nombre"])
        self.elegir_rs(page, "field-primaryLocale", "en")
        self.elegir_rs(page, "field-status", "active")
        self.pausa(800)
        self.guardar_payload(page, "sites")
        self.rotulo(page, "Sitio creado y activo", "Ya puede recibir contenido y publicaciones")

    def p4_crear_usuarios(self):
        self.titulo("Alta de usuarios editor y revisor")
        page = self.como("admin")
        for quien in ("editor", "revisor"):
            self.ir(page, "/admin/collections/users/create")
            self.rotulo(page, f"Alta del usuario {quien}", "Los usuarios los crea un administrador; no hay registro público")
            self.escribir(page, page.locator("#field-email"), self.estado[quien])
            page.locator("#field-password").fill(self.estado["clave"])
            page.locator("#field-confirm-password").fill(self.estado["clave"])
            self.pausa(600)
            self.guardar_payload(page, "users")

    def p5_asignar_roles(self):
        self.titulo("Asignación de roles por sitio")
        page = self.como("admin")
        asignaciones = (
            ("editor", "editor", "redacta contenido"),
            ("editor", "publisher", "publica versiones aprobadas"),
            ("revisor", "reviewer", "revisa y aprueba"),
        )
        for quien, rol, explicacion in asignaciones:
            self.ir(page, "/admin/collections/site-memberships/create")
            self.rotulo(page, f"Rol «{rol}» para {quien}", f"Permiso limitado a este sitio: {explicacion}")
            self.elegir_rs(page, "field-user", self.estado[quien])
            self.elegir_rs(page, "field-site", self.estado["site_nombre"])
            self.elegir_rs(page, "field-role", rol)
            self.pausa(600)
            self.guardar_payload(page, "site-memberships")

    def p6_medios(self):
        self.titulo("Biblioteca de medios")
        page = self.como("admin")
        self.ir(page, "/admin/collections/media/create")
        self.rotulo(page, "Biblioteca de medios", "Imágenes con titular de derechos y texto alternativo")
        self.subir(page, page.locator("input[type=file]"), self.imagen)
        self.escribir(page, page.locator("#field-title"), "Machu Picchu al amanecer")
        self.escribir(page, page.locator("#field-alt"), "Vista de Machu Picchu con niebla")
        self.escribir(page, page.locator("#field-rightsHolder"), "Illapa Culturas Andinas")
        self.guardar_payload(page, "media")
        self.rotulo(page, "Imagen guardada", "El CMS genera automáticamente los tamaños para tarjetas y portadas")

    def p7_editor_crea_portada(self):
        self.titulo("El editor crea la portada y la envía a revisión")
        page = self.como("editor")
        self.rotulo(page, "Ventana del EDITOR", "Otra persona, con sus propios permisos")
        self.abrir_espacio(page)
        self.rotulo(page, "Espacio editorial", "El editor solo ve los sitios donde tiene rol")
        self.escribir(page, page.locator("#title"), "Illapa Andean Cultures")
        self.escribir(page, page.locator("#summary"), "Cultural journeys across the Peruvian Andes.")
        self.texto_enriquecido(page, 0, "Welcome to Illapa. We design cultural trips with local communities in Peru.")
        self.escribir(page, page.locator("#pathname"), "/")
        self.rotulo(page, "Datos SEO de la página", "Título, descripción e intención de indexación")
        self.escribir(page, page.locator('[id="seo.title"]'), "Illapa | Andean cultural travel")
        self.escribir(page, page.locator('[id="seo.description"]'), "Cultural trips in the Peruvian Andes with local guides.")
        page.locator('[id="seo.indexIntent"]').select_option("noindex")
        page.locator("#pageKind").select_option("home")
        self.accion_editorial(page, "Guardar borrador", "draft")
        self.rotulo(page, "Borrador guardado (versión 1)", "Cada guardado crea una versión con historial")
        self.accion_editorial(page, "Enviar a revisión", "in-review")
        self.rotulo(page, "Enviado a revisión", "El autor no puede aprobar su propio contenido")

    def p8_revisor_aprueba(self):
        self.titulo("El revisor aprueba")
        page = self.como("revisor")
        self.rotulo(page, "Ventana del REVISOR", "Una persona distinta revisa el contenido")
        self.abrir_espacio(page)
        self.abrir_documento(page, "Illapa Andean Cultures")
        self.rotulo(page, "El revisor lee la versión enviada", "Ve exactamente lo que el editor envió")
        page.mouse.wheel(0, 700)
        self.pausa(1200)
        page.mouse.wheel(0, -700)
        self.accion_editorial(page, re.compile(r"^Aprobar"), "approved")
        self.rotulo(page, "Versión aprobada", "Queda lista para que un publicador la publique")

    def p9_editor_publica(self):
        self.titulo("El editor publica la versión aprobada")
        page = self.como("editor")
        self.abrir_espacio(page)
        self.abrir_documento(page, "Illapa Andean Cultures")
        self.rotulo(page, "Publicación", "Se publica la versión exacta que se aprobó, no una copia editada")
        self.accion_editorial(page, re.compile(r"^Publicar"), "published")
        self.verificar(page.get_by_text(re.compile(r"Ruta publicada:\s*/")))
        self.rotulo(page, "Portada publicada en la ruta /", "El sistema reserva la URL para que no se repita en el sitio")

    def p10_editor_crea_tour(self):
        self.titulo("El editor crea un tour")
        page = self.como("editor")
        self.abrir_espacio(page, "tours")
        self.rotulo(page, "Nuevo tour", "Ficha de producto con itinerario, inclusiones, dificultad y preguntas frecuentes")
        self.escribir(page, page.locator("#title"), "Inca Trail to Machu Picchu - 4 days")
        self.escribir(page, page.locator("#summary"), "The classic four-day trek to Machu Picchu.")
        self.texto_enriquecido(page, 0, "Walk the ancient Inca road through cloud forest to the Sun Gate.")
        self.escribir(page, page.locator("#pathname"), "/tours/inca-trail-4-days")
        self.escribir(page, page.locator("#productIdentity"), "INCA-TRAIL-4D")
        self.escribir(page, page.locator("#durationDays"), "4")
        self.clic(page, page.get_by_role("button", name="Añadir Itinerario"))
        self.escribir(page, page.locator('[id="itinerary.0.stage"]'), "1")
        self.escribir(page, page.locator('[id="itinerary.0.title"]'), "Cusco - Wayllabamba")
        self.clic(page, page.get_by_role("button", name="Añadir Inclusiones"))
        self.escribir(page, page.locator('[id="inclusions.0.item"]'), "Professional bilingual guide")
        self.clic(page, page.get_by_role("button", name="Añadir Exclusiones"))
        self.escribir(page, page.locator('[id="exclusions.0.item"]'), "International flights")
        page.locator("#difficulty").select_option("challenging")
        self.clic(page, page.get_by_role("button", name="Añadir Preguntas frecuentes"))
        self.escribir(page, page.locator('[id="faq.0.question"]'), "Do I need a permit?")
        self.escribir(page, page.locator('[id="faq.0.answer"]'), "Yes. Permits are limited and must be booked in advance.")
        self.accion_editorial(page, "Guardar borrador", "draft")
        self.rotulo(page, "Tour guardado como borrador", "Seguirá el mismo flujo de revisión y aprobación antes de publicarse")

    def p11_historial(self):
        self.titulo("Historial de decisiones y rutas")
        page = self.como("editor")
        self.abrir_espacio(page)
        self.abrir_documento(page, "Illapa Andean Cultures")
        historial = page.get_by_text("Historial de decisiones y rutas")
        self.clic(page, historial)
        self.pausa(800)
        page.mouse.wheel(0, 600)
        self.rotulo(page, "Auditoría completa", "Quién creó, revisó, aprobó y publicó cada versión, y en qué ruta")
        self.verificar(historial)
        self.pausa(2500)


PASOS = [
    DemoCMS.p1_sitio_publico,
    DemoCMS.p2_panel_admin,
    DemoCMS.p3_crear_sitio,
    DemoCMS.p4_crear_usuarios,
    DemoCMS.p5_asignar_roles,
    DemoCMS.p6_medios,
    DemoCMS.p7_editor_crea_portada,
    DemoCMS.p8_revisor_aprueba,
    DemoCMS.p9_editor_publica,
    DemoCMS.p10_editor_crea_tour,
    DemoCMS.p11_historial,
]

if __name__ == "__main__":
    ejecutar(DemoCMS, PASOS, __file__)
