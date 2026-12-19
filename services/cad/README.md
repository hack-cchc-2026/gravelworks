# Servicio CAD: de DWG a PDF con la API de Autodesk

Servicio chico y sin dependencias (Node 22: `node:http`, `fetch` y `node:crypto`) que convierte un DWG de AutoCAD en un PDF con todos sus layouts, usando Autodesk Platform Services (APS). El frontend lo llama cuando alguien sube un `.dwg` en «Subir planos» y después sigue la subida normal con el PDF recibido. El backend no se entera: nunca ve el DWG.

```
Navegador ──POST /cad/dwg-to-pdf──> Vite (proxy /cad) ──> este servicio :8090 ──> APS
                                                                                   (OSS + Design Automation)
```

## Qué hace por dentro

1. Pide un token de dos patas (`client_credentials`).
2. Crea (o reutiliza) un bucket OSS transitorio. El nombre se deriva con un hash del client id (`gw-cad-<hash>`), así el client id no viaja en el nombre.
3. Sube el DWG con una URL firmada de S3 y confirma la subida.
4. Crea un WorkItem de Design Automation con la actividad pública `AutoCAD.PlotToPDF+prod`: entrada `HostDwg` (URL firmada de lectura) y salida `Result` (URL firmada de escritura a un `.pdf` del mismo bucket).
5. Consulta el WorkItem cada 3 segundos, hasta 10 minutos.
6. Confirma la subida del PDF, lo baja y lo devuelve.

Los archivos quedan en un bucket `transient`: APS los borra a las 24 horas.

## Endpoints de APS que usa

| Paso | Llamada | Documentación |
|---|---|---|
| Token | `POST https://developer.api.autodesk.com/authentication/v2/token` | https://aps.autodesk.com/en/docs/oauth/v2/reference/http/gettoken-POST/ |
| Bucket | `POST /oss/v2/buckets` con `{ bucketKey, policyKey: "transient" }` | https://aps.autodesk.com/en/docs/data/v2/reference/http/buckets-POST/ |
| Subida | `GET` y `POST /oss/v2/buckets/{bucket}/objects/{objeto}/signeds3upload`, y `PUT` a la URL firmada de S3 | https://aps.autodesk.com/en/docs/data/v2/reference/http/buckets-:bucketKey-objects-:objectKey-signeds3upload-GET |
| Lectura | `GET /oss/v2/buckets/{bucket}/objects/{objeto}/signeds3download` | https://aps.autodesk.com/en/docs/data/v2/reference/http/buckets-%3AbucketKey-objects-%3AobjectKey-signeds3download-GET/ |
| WorkItem | `POST /da/us-east/v3/workitems` y `GET /da/us-east/v3/workitems/{id}` | https://aps.autodesk.com/en/docs/design-automation/v3/reference/http/workitems-POST/ |

Notas de la documentación:

- Los endpoints `signeds3upload` piden los alcances `data:write` y `data:create`; por eso el servicio pide `code:all data:write data:create data:read bucket:create bucket:read`.
- La actividad `AutoCAD.PlotToPDF+prod` (entrada `HostDwg`, salida `Result`) aparece en un ejemplo oficial de APS (https://aps.autodesk.com/blog/fan-workflows-aps-automation-variable-arguments-and-workitem-combine-api) y en el ejemplo https://github.com/MadhukarMoogala/FDA_PlotToPdf_v3. La documentación que pude leer no detalla qué layouts imprime; hay que revisar con un DWG real que el PDF traiga todas las hojas que esperas.

## Cómo crear la app en APS

1. Entra a https://aps.autodesk.com con tu cuenta de Autodesk y abre el Developer Hub (menú «Applications»).
2. Crea una aplicación nueva. Como solo pide tokens de dos patas, sirve el tipo «Server-to-Server» (o el que la consola ofrezca para `client_credentials`).
3. Activa estas APIs para la app: **Design Automation API** y **Data Management API** (es la que incluye OSS, los buckets y los archivos).
4. Elige el tier. Para uso no comercial, como el hackatón, sirve el tier gratuito. Los límites y condiciones vigentes están en la página de precios (abajo).
5. Copia el **Client ID** y el **Client Secret** de la app.

## Dónde pegar las credenciales

1. Copia `services/cad/.env.example` a `services/cad/.env`. El `.gitignore` de la raíz ya ignora `.env`.
2. Pega los valores a mano en ese archivo:

```
APS_CLIENT_ID=...
APS_CLIENT_SECRET=...
```

Las credenciales no se escriben en el repo, no se pasan por chat ni van en los logs. Sin las dos variables, el servicio responde `503` con un mensaje que lo dice.

## Cómo levantarlo

No hay nada que instalar.

```
cd services/cad
npm start
```

Queda escuchando en `http://127.0.0.1:8090`. El servidor de Vite (`npm run dev` en `frontend/`) reenvía `/cad` a ese puerto. Puertos y host se cambian con `PORT` y `HOST` en `.env`.

## Prueba manual contra APS de verdad

Con el servicio levantado y las credenciales puestas:

```
curl --data-binary @plano.dwg -H "x-file-name: plano.dwg" http://localhost:8090/cad/dwg-to-pdf -o plano.pdf
```

Si algo falla, `curl` guarda en `plano.pdf` un JSON con `code` y `message`; ábrelo para ver el motivo. Los logs del servicio dicen en qué paso quedó.

## Pruebas

```
cd services/cad
node --test
```

Las pruebas usan un `fetch` falso que simula APS (token, bucket, URLs firmadas, WorkItem en `pending`, `inprogress` y `success`, y la descarga), más los errores: 401 de APS, WorkItem `failedInstructions`, WorkItem que no termina, APS caído y falta de credenciales. También comprueban que ni el secreto ni el token aparecen en logs ni respuestas. **No prueban contra APS real**: eso solo se puede hacer con credenciales.

## Cuánto cuesta en el tier pagado

Revisa los precios vigentes en https://aps.autodesk.com/pricing. Este README no trae cifras a propósito: cambian y se deben leer ahí. La página no se pudo abrir desde el entorno donde se escribió este servicio, así que confírmala antes de pasar al tier pagado.
