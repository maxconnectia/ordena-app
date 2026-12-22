# Ordena

App web para contar y ordenar inventario con el celular: lectura de códigos de barras con la cámara, conteo por varias personas a la vez, trabajo sin señal y catálogo de productos.

- La app son archivos estáticos (sin servidor propio) y se publica con GitHub Pages.
- Los datos viven en Supabase. En `config.js` solo van la URL del proyecto y la clave *publishable*, que está pensada para ir en el navegador; quién ve o cambia qué lo controlan las reglas de la base de datos.
- Este repositorio no guarda datos de ningún negocio.
