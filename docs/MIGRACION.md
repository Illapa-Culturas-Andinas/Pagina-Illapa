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

- Cada página conserva su ruta sin el prefijo de idioma: `/es/blog/danzas/` pasa a `/blog/danzas/` en el sitio en español.
- Las categorías salen de los tramos de esa ruta.
- Las páginas se publican. Que los buscadores las vean depende de `SITE_INDEXABLE`, no de este paso.
- Las imágenes se suben una vez al CMS; ninguna queda servida desde WordPress.

## Qué revisar en el informe

`informe.json`, en la carpeta de la copia, enumera lo que necesita a una persona:

| Aviso                                                                                | Qué hacer                                                                                                                                          |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pending`                                                                            | Páginas hechas con el constructor visual (portadas, tours, legales): su contenido no está en el editor de WordPress y no se importan con este paso |
| `texto-perdido`                                                                      | Palabras del original que no llegaron a la página                                                                                                  |
| `direccion-cambia`                                                                   | La dirección no cabe en el CMS y necesita una redirección                                                                                          |
| `sin-datos-seo`                                                                      | La página no abría en WordPress: escribir su título y su descripción                                                                               |
| `mapa-sin-coordenadas`                                                               | El mapa original solo tenía un nombre: poner latitud y longitud en el componente «Mapa»                                                            |
| `imagen-sin-texto-alternativo`                                                       | Se usó el título de la página: escribir uno que describa la imagen                                                                                 |
| `enlace-roto`                                                                        | El enlace ya no llevaba a ninguna página                                                                                                           |
| `imagen-no-subida`, `contenido-incrustado`, `enlaces-en-tabla`, `imagenes-agrupadas` | Diferencias puntuales que conviene mirar en la página                                                                                              |

Las redirecciones se cargan aparte, en **Redirecciones** (ver el [manual](MANUAL.md)).
