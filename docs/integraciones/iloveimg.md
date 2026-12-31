# iLoveIMG

Redimensiona las imágenes que se suben en el CMS. Es opcional: sin clave, lo hace el propio servicio de imágenes.

**Cómo funciona.** El servicio (`apps/images/src/iloveimg.ts`) abre una tarea `resizeimage` por cada ancho menor que el original (480, 720, 1200 y 1920 píxeles), sube la imagen, la procesa y la baja. Después la comprime en WebP con el codificador de Squoosh, porque la API de iLoveIMG no entrega ese formato.

**Qué datos salen.** La imagen, ya enderezada y sin los datos de la cámara (tampoco la ubicación). iLoveIMG dice borrarla a las pocas horas.

**Configuración.** En el `.env`, `ILOVEIMG_SECRET_KEY` con la clave secreta de un proyecto de [iLoveAPI](https://www.iloveapi.com). El proyecto no puede estar restringido por dominio. El plan gratuito da 2.500 créditos al mes; lo que cuesta cada tarea de imagen se consulta en la cuenta.

**Si falla.** Sin créditos, sin respuesta en 25 segundos o con un resultado que no tiene el tamaño pedido, el servicio redimensiona esa imagen y la publica igual. Queda `iLoveIMG failed: resized locally` en su registro, con el motivo.

**Sin verificar.** Solo se ha probado contra un servicio simulado con la forma de su documentación. Falta la prueba con una cuenta real.
