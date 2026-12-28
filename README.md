# Lector de QA de Galletas

App web (PWA) para el celular que usa la cámara para decir si galletitas, magdalenas y masitas salen **OK**, **pasadas** o **quemadas** del horno. Corre entera en el teléfono, sin servidor, y se publica con GitHub Pages.

## Cómo funciona

1. **Capturar**: elegís producto y estado, apuntás con el cuadro guía y sacás fotos. Quedan guardadas en el teléfono. La tabla marca en rojo menos de 10 fotos, en amarillo de 10 a 199 y en verde desde 200. *Descargar dataset* baja un `.zip` con una carpeta por producto y una subcarpeta por estado.
2. **Entrenar**: con 10 fotos o más en cada estado (OK, pasada, quemada) se entrena el modelo del producto en el mismo teléfono, con Teachable Machine (MobileNet v2 de base + una capa propia). La base se baja de internet la primera vez. El modelo queda guardado y en uso. *Descargar modelo* baja los 3 archivos para subirlos al repo. Lo ideal es llegar a 200 fotos por estado y volver a entrenar.
3. **Analizar**: clasifica en vivo lo que está dentro del cuadro guía, con semáforo y porcentaje de confianza. Vibra cuando detecta quemado. Si el teléfono lo permite, aparece el botón de linterna para tener siempre la misma luz.
4. **Registrar lote**: guarda el resultado del momento con hora, producto, código de lote (opcional) y una miniatura. El registro se exporta a CSV (separado por `;` y con coma decimal, abre directo en Excel en español).
5. **Modo soporte fijo**: con el teléfono en un soporte a la salida del horno, registra solo cada 5, 10, 30 o 60 segundos, mantiene la pantalla encendida y avisa con sonido y vibración si detecta quemado.

6. **Vista Piezas** (en Analizar): separa cada galletita del fondo de la cinta o bandeja y le pone encima una barra de vida o un ícono (tilde verde bien, advertencia amarilla regular, cruz roja mal). Las piezas cortadas por el borde se marcan punteadas y no se cuentan. Mide:
   - **Horneado**: con el modelo entrenado, o sin modelo comparando el tono con la referencia.
   - **Forma**: tamaño, redondez y proporción contra la pieza de referencia, con tolerancia ajustable.
   - **Controles de color con nombre propio** (Cobertura, Relleno, Centro de dulce, Chips…): qué parte de la pieza tiene ese color, con mínimo editable. Cada control puede pedir además que el color esté **centrado** (marca si está corrido o desbordado). Solo mide lo que se ve desde arriba.
   Todos los controles corren a la vez y la marca toma la peor nota. La calibración es por producto: fondo vacío (opcional), *Tomar referencia* con piezas buenas en cuadro y, para cada control, escribir el nombre y tocar ese color en una pieza buena.
7. **Capturar con marcas y reporte**: guarda la imagen con las marcas y el conteo. *Ver reporte* arma el resumen del día elegido (totales, % bien/regular/mal, fallas por tipo, capturas y registros), listo para *Guardar como PDF*.

También se puede entrenar en la web de [Teachable Machine](https://teachablemachine.withgoogle.com/train/image) con el zip del dataset (clases `ok`, `pasada` y `quemada`) y cargar el modelo exportado en Tensorflow.js.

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
js/trainer.js         entrenamiento en el teléfono
js/trainMode.js       pantalla Entrenar
js/autoMode.js        modo soporte fijo
js/pieceMode.js       vista por pieza y marcas
js/report.js          captura con marcas y reporte del día
js/vision/            color, segmentación, inspección y calibración
js/batchLog.js        registro de lotes y CSV
js/storage.js         IndexedDB (fotos y modelos)
js/products.js        lista de productos
js/states.js          estados y mapeo de clases
lib/                  tfjs 1.3.1, Teachable Machine 0.8.5 y JSZip (copias locales)
sw.js                 caché offline
```

La cámara solo funciona con `https` (GitHub Pages ya lo da) o en `localhost`.
