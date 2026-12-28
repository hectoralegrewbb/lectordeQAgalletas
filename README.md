# Lector de QA de Galletas

App web (PWA) para el celular que usa la cámara para decir si galletitas, magdalenas y masitas salen **OK**, **pasadas** o **quemadas** del horno. Corre entera en el teléfono, sin servidor, y se publica con GitHub Pages.

## Cómo funciona

1. **Capturar**: elegís producto y estado, apuntás con el cuadro guía y sacás fotos. Quedan guardadas en el teléfono. Con *Descargar dataset* bajás un `.zip` con una carpeta por producto y una subcarpeta por estado.
2. **Entrenar** (en la PC): en [Teachable Machine](https://teachablemachine.withgoogle.com/train/image) creás un proyecto de imagen por producto, con tres clases llamadas `ok`, `pasada` y `quemada`, y subís a cada una su carpeta del zip. Entrenás y exportás en **Tensorflow.js → Download**.
3. **Analizar**: la app carga el modelo y clasifica en vivo lo que está dentro del cuadro guía, con semáforo y porcentaje de confianza. Vibra cuando detecta quemado.

## Dónde va el modelo

Hay dos formas, y la app las busca en este orden:

- **En el teléfono**: en Analizar, *Cargar modelo (3 archivos)* y elegís `model.json`, `weights.bin` y `metadata.json`. Queda guardado para ese producto.
- **En el repo**: copiás los 3 archivos a `model/<producto>/` (por ejemplo `model/galletitas/`). Todos los teléfonos lo toman al abrir la app.

Los nombres de clase se reconocen si contienen `ok`, `pasad` o `quem`. Otro nombre se muestra tal cual, sin color.

## Consejos para el dataset

- Sacá las fotos donde se va a usar: misma luz, misma distancia, mismo ángulo.
- Apuntá a 200 fotos o más por estado y por producto (la tabla se pone verde al llegar).
- Variá un poco luz, posición y bandeja para que el modelo no dependa de un detalle.
- Si un producto es oscuro de por sí (chocolate), va en su propio modelo.

## Estructura

```
index.html            pantalla única
css/styles.css        estilos
js/app.js             arranque y cambio de modo
js/camera.js          cámara trasera y recorte del cuadro guía
js/captureMode.js     toma y cuenta de fotos
js/analyzeMode.js     análisis en vivo y semáforo
js/classifier.js      carga del modelo de Teachable Machine
js/datasetExport.js   zip del dataset
js/storage.js         IndexedDB (fotos y modelos)
js/products.js        lista de productos
js/states.js          estados y mapeo de clases
lib/                  tfjs 1.3.1, Teachable Machine 0.8.5 y JSZip (copias locales)
sw.js                 caché offline
```

La cámara solo funciona con `https` (GitHub Pages ya lo da) o en `localhost`.
