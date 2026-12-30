# Traer el contenido de WordPress

La plataforma sustituye al sitio anterior en WordPress. Estos dos pasos traen lo publicado allí sin modificarlo:
el primero lo copia a una carpeta y el segundo crea las páginas en el CMS.

## 1. Copiar

```bash
pnpm --filter @platform/cms wordpress:snapshot https://sitio-anterior.example /ruta/copia /ruta/redirecciones.csv
```

Lee la API pública de WordPress y la cabecera de cada página; no necesita credenciales. Deja en la carpeta:

- `snapshot.json`: textos, fechas, relación entre idiomas, imagen destacada, título y descripción para buscadores.
- `html/`: cada página tal como se veía, para consultarla cuando WordPress ya no exista.

El archivo de redirecciones es opcional (una por línea, `origen,destino`). Sirve para que los enlaces de los
textos lleven directamente a la página final.

## 2. Importar

Hacen falta los tres sitios creados en el CMS, uno por idioma, con su «Dirección pública» definitiva: los enlaces
entre idiomas se escriben con ella.

```bash
WORDPRESS_SNAPSHOT=/ruta/copia WORDPRESS_DRY_RUN=true pnpm --filter @platform/cms wordpress:import
WORDPRESS_SNAPSHOT=/ruta/copia pnpm --filter @platform/cms wordpress:import
```

Con `WORDPRESS_DRY_RUN=true` solo escribe el informe. `WORDPRESS_ONLY=/blog/` limita la carga a esas rutas.
Se puede repetir: una página que ya existe no se toca, aunque un editor la haya cambiado.

En un CMS sembrado con la demostración, borra antes sus páginas: alguna comparte dirección con una real
(`/tours/trekking/salkantay-4-days/` en inglés) y el importador dejaría la de ejemplo.

Con `WORDPRESS_NAVIGATION=true` el menú, los enlaces secundarios y el pie de cada sitio se **sustituyen** por los de
WordPress. Hace falta la primera vez: sin ellos, los atractivos, las políticas y otras páginas quedan sin ningún enlace y
los buscadores dejan de visitarlas. Las secciones y páginas que nada enlaza se añaden al pie.

- Cada página conserva su ruta sin el prefijo de idioma: `/es/blog/danzas/` pasa a `/blog/danzas/` en el sitio en español.
- Las categorías salen de los tramos de esa ruta.
- Las páginas hechas con el constructor visual (Oxygen) se leen de `html/`: las fichas de tour pasan a la plantilla
  «Tour» con su precio, itinerario, incluidos y preguntas; los listados, a la plantilla «Listado»; el libro de
  reclamaciones, a la suya; el resto, a texto e imágenes.
- Las plantillas que falten se crean. A las que ya existan se les añaden los componentes que necesiten las páginas (una
  «Tour» anterior, el segundo «Texto», de «Antes de ir»): lo dice el informe, los que había no se mueven y en las páginas
  que ya la usaban el nuevo queda vacío.
- Las portadas pasan a la plantilla «Home» y sus tarjetas enlazan los tours de su propio mercado. Si el sitio ya tiene
  portada, se queda la del CMS: para traer la de WordPress, borre antes la que hay. «Campañas» y «Testimonios» quedan
  vacíos: el original no tenía campañas y sus opiniones eran de Tripadvisor.
- Las páginas se publican. Que los buscadores las vean depende de `SITE_INDEXABLE`, no de este paso.
- Las imágenes se suben una vez al CMS; ninguna queda servida desde WordPress.

`WORDPRESS_LOCALES=es,pt` limita la carga a esos idiomas: los demás no se tocan. `WORDPRESS_SITES` crea antes el sitio que
falte (`illapa-es=https://es.ejemplo.com illapa-pt=https://pt.ejemplo.com`), con los datos de la empresa del que ya hay.

`WORDPRESS_LINK=en` no crea nada. Es para un mercado que ya tenía sus páginas, quizá con otra dirección: sigue sus
redirecciones hasta la página de hoy, la une con su versión en los otros idiomas (`hreflang`) y cambia los enlaces al
sitio anterior por los suyos. Lo que no encuentra queda en el informe (`traduccion-sin-pagina`, `enlace-antiguo`), y una
página con cambios sin publicar no se toca (`enlace-en-borrador`).

### En el servidor

El flujo «Contenido de WordPress» (`.github/workflows/content.yml`) hace los dos pasos contra el CMS de producción: copia
lo publicado hoy, guarda un respaldo e importa con `infrastructure/content/import.sh`. Se lanza a mano desde GitHub y
empieza siempre en modo informe; para escribir hay que desmarcar esa casilla. Usa la versión ya desplegada, así que el
importador que valga tiene que estar publicado antes.

### Correcciones

Lo que falta o está mal en WordPress se arregla en `correcciones.json`, en la misma carpeta de la copia. El importador lo
aplica antes de crear las páginas; las que ya existan en el CMS se corrigen en el panel. Las de `skip` no se traen y
necesitan una redirección.

```json
{
  "seo": { "https://sitio-anterior.example/es/pagina/": { "title": "…", "description": "…" } },
  "links": { "es": { "https://sitio-anterior.example/es/retirada/": "https://sitio-anterior.example/es/vigente/" } },
  "skip": ["https://sitio-anterior.example/es/mapa-del-sitio/"],
  "places": { "nombre que busca el mapa": [-13.1633, -72.5456] },
  "fill": { "en": { "/privacy-policy/": "…" } },
  "titles": { "en": { "/": ["título que tiene hoy", "título nuevo"] } }
}
```

`fill` es la excepción: descripciones para páginas que ya están en el CMS. Solo se escribe donde no hay ninguna y la
página no tiene cambios sin publicar. `titles` cambia el título para buscadores de una página que ya está, solo mientras
siga siendo el indicado (`titulo-en-borrador` si tiene cambios sin publicar). Las correcciones de illapa.com están en `infrastructure/content/`.

## Qué revisar en el informe

`informe.json`, en la carpeta de la copia, enumera lo que necesita a una persona:

| Aviso                                                                                | Qué hacer                                                                                                    |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `pending`                                                                            | Páginas vacías en WordPress o que no abrían al hacer la copia: no se importan                                |
| `portada-ya-existe`                                                                  | El sitio tenía portada y no se ha tocado                                                                     |
| `opiniones-sin-traer`                                                                | Las condiciones de Tripadvisor no dejan copiarlas: añadir el componente «Reseñas» a la plantilla             |
| `tarjeta-omitida`                                                                    | La tarjeta de la portada llevaba a una página que no existe en ese idioma                                    |
| `sin-precio`                                                                         | El tour no mostraba precio: se publica sin el componente «Precios» hasta que se escriba                      |
| `precios-distintos`, `dias-no-coinciden`, `noches-dudosas`                           | La ficha original se contradice: comprobar el dato correcto                                                  |
| `texto-perdido`                                                                      | Texto del original que no llegó a la página. En un tour, títulos del resumen distintos de los del itinerario |
| `direccion-cambia`                                                                   | La dirección no cabe en el CMS y necesita una redirección                                                    |
| `sin-datos-seo`                                                                      | La página no abría en WordPress: escribir su título y su descripción                                         |
| `mapa-sin-coordenadas`                                                               | El mapa original solo tenía un nombre: poner latitud y longitud en el componente «Mapa»                      |
| `imagen-sin-texto-alternativo`                                                       | Se usó el título de la página: escribir uno que describa la imagen                                           |
| `enlace-roto`                                                                        | El enlace ya no llevaba a ninguna página                                                                     |
| `imagenes-omitidas`                                                                  | La galería admite 24 imágenes; las demás quedan fuera                                                        |
| `imagen-no-subida`, `contenido-incrustado`, `enlaces-en-tabla`, `imagenes-agrupadas` | Diferencias puntuales que conviene mirar en la página                                                        |

Las redirecciones se cargan aparte, en **Redirecciones** (ver el [manual](MANUAL.md)).
