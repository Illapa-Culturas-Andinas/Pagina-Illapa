# SCOPE: HU-00 · Registrar la web de un sitio

Requerimientos: **RF-03** y **RF-03b**. HU-01 no empieza hasta cerrar esta historia.

## Qué y por qué
El administrador indica en la ficha de cada sitio la URL donde está desplegado su frontend. Al guardar, el CMS comprueba que esa web responde y que declara servir ese mismo `siteId`; si no, rechaza el cambio. Es la base para ver la página publicada (RF-04) y la vista previa (RF-12 a RF-14).

## Módulos involucrados
1. `packages/contracts` — contrato de identidad del frontend: sitios que sirve y ruta base de cada uno.
2. `apps/web` — endpoint público de identidad, generado desde `src/sites/registry.ts`.
3. `apps/cms` · `Sites` — campo «URL del frontend» y comprobación al guardar, con mensajes de rechazo claros.
4. `apps/cms` · migración — columna opcional y registro de auditoría inmutable del cambio.
5. `apps/cms` · pantalla de auditoría — mostrar el cambio: quién, cuándo, sitio, URL anterior y nueva.
6. `infra/local/cms` y documentación — acceso del CMS en Docker a un frontend local.

## NO incluye
- Botón «Ver», panel o acceso del editor a la URL (HU-01), ni vista previa o tokens (HU-04).
- Cambios en «Dominios previstos», su verificación, DNS, canonicals o indexación.
- Un registro de webs aparte, varias URL por sitio o entornos (staging/producción).
- Supervisión continua: la comprobación se hace al guardar, no de forma periódica.
- Despliegue de la web (RF-21) y alta de nuevos `siteId` en el frontend.

## Decisiones y supuestos
- **Solo el origen** (`http://localhost:3000`), sin ruta. Hoy un mismo frontend sirve los tres sitios en `/`, `/es/` y `/pt/`: varios sitios pueden compartir URL y la ruta base la declara el frontend. También vale para un despliegue por mercado (ADR-002).
- `http` solo para direcciones locales (`localhost`, `127.0.0.1`, `[::1]`); los dominios exigen `https`.
- El campo es opcional y se puede vaciar. Se comprueba solo cuando la URL cambia: una web caída no impide editar otros datos del sitio.
- La comprobación tiene límite de tiempo y tamaño, no sigue redirecciones y no muestra la respuesta remota.
- Puede cambiarla quien ya administra sitios (`sites.manage`); no se crea otro permiso.
- **CMS en Docker:** dentro del contenedor, `localhost` no es el equipo anfitrión. Se guarda la URL que usa el navegador y una variable de entorno, solo para direcciones locales, indica al CMS por dónde alcanzarla.
- **Auditoría:** hoy los cambios de `sites` no se auditan. Se usa el registro existente `authorization_events` y su pantalla, con permiso `audit.read`.

## Terminada cuando
- Se guarda una URL válida para `illapa-en`, `illapa-es` e `illapa-pt`, y se rechazan: web caída, respuesta que no es un frontend de Illapa, `siteId` distinto y URL con formato no admitido.
- El cambio aparece en la auditoría y no se puede alterar.
- Pasan lint, typecheck, build, pruebas unitarias y de integración, y la migración se prueba en ambos sentidos sobre una base desechable.
