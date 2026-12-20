# BI Cobranza para iPhone, iPad y Mac

Proyecto SwiftUI con dos destinos en `BICobranza.xcodeproj`: **BI Cobranza iOS** y **BI Cobranza Mac**. Reutiliza las API de BIAPP que usa la aplicación Android. Requiere iOS 16 o macOS 12 como mínimo.

## Funciones incluidas

- Acceso con la cuenta BIAPP; la sesión se guarda en el llavero de Apple.
- Logo de la empresa cargado desde BIAPP en el menú principal y en los comprobantes PDF.
- Búsqueda de clientes, préstamos y las próximas tres cuotas pendientes.
- Registro de abonos con forma de pago, saldo y ubicación, con protección contra montos superiores al saldo de la cuota.
- Historial del cobrador por rango de fechas, folio o cliente, paginado de 25 en 25, con botón **Ver PDF** en cada abono. La lista se mantiene vacía hasta pulsar **Buscar**. Los resultados tienen una zona desplazable, barra visible en Mac y botones **Subir/Bajar**.
- Comprobante PDF de 58 mm con folio y código de barras Code 39; vista previa, compartir/guardar e imprimir.
- Consulta del equipo asignado al cobrador.

En iPhone/iPad, **Imprimir** abre AirPrint. En Mac, abre el diálogo de impresoras instaladas. La impresora integrada SUNMI pertenece al dispositivo Android y no existe en Apple. El usuario elige la impresora desde el diálogo del sistema.

## Abrir y compilar

Xcode está en `/Users/test/Downloads/Xcode.app` en esta máquina. Abre `BICobranza.xcodeproj` y selecciona el destino deseado. Para compilar por terminal sin cambiar el Xcode activo:

```sh
DEVELOPER_DIR=/Users/test/Downloads/Xcode.app/Contents/Developer \
  xcodebuild -project BICobranza.xcodeproj -scheme 'BI Cobranza Mac' \
  -destination 'platform=macOS,arch=x86_64' CODE_SIGNING_ALLOWED=NO build

DEVELOPER_DIR=/Users/test/Downloads/Xcode.app/Contents/Developer \
  xcodebuild -project BICobranza.xcodeproj -scheme 'BI Cobranza iOS' \
  -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
```

Para instalar en iPhone o iPad físico, agrega una cuenta de Apple a Xcode y selecciona su equipo de firma en **Signing & Capabilities** del destino iOS. Un compilado de simulador no se puede instalar en un dispositivo físico.

`generate_project.py` regenera el archivo de proyecto; usa solo la biblioteca estándar de Python. Ejecuta el script si agregas o quitas archivos Swift.

## Validación pendiente

La compilación y el arranque local no sustituyen una prueba con una cuenta BIAPP, una ubicación autorizada, una impresora física y un dispositivo Apple. La API de historial debe estar publicada en Administración para que la búsqueda funcione.
