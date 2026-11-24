# Taxonomías privadas por sitio

En el Espacio editorial, seleccione el sitio y abra Categorías o Etiquetas. Cada término tiene un título, una descripción opcional y un padre opcional de la misma colección y sitio. Las cinco colecciones de contenido admiten varias categorías y etiquetas. Busque por título para seleccionar términos fuera de la primera página.

La revisión y publicación siguen los roles editoriales del sitio. Publique primero los términos superiores y después el contenido que los referencia. Las relaciones de borrador y publicadas participan juntas en la detección de ciclos. Ningún término genera rutas, páginas de archivo ni metadatos SEO.
Esta primera entrega no ofrece eliminacion de terminos: la API editorial, las operaciones nativas de Payload y REST rechazan el borrado, incluso para un termino usado y con overrideAccess: true en Local API. El acceso SQL directo queda reservado a operadores de base de datos y no forma parte del contrato editorial. No se habilitan slug, orden, medio gobernado, SEO ni rutas para taxonomias en esta entrega.
La jerarquia admite hasta 32 ancestros distintos considerando juntas las aristas de borrador y publicadas; el intento de añadir el ancestro numero 33 se rechaza. Las ramas editoriales alternativas pueden alcanzar el limite antes que una cadena lineal.
