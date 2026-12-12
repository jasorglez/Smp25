-- Plan de prueba para cobro REAL (Conekta produccion), NO sandbox.
-- BD: suscripciones | Tabla: suscripciones.Planes
--
-- IMPORTANTE - antes de correr esto, el plan debe existir en el dashboard/API
-- de Conekta de PRODUCCION (no sandbox) y reemplazar 'PON_AQUI_EL_PLAN_ID_REAL'
-- por el id real que Conekta devuelve al crearlo (ej. "plan_xxxxxxxxxxxx").
--
-- Ademas, para que un alta con este plan de verdad cobre dinero real, el
-- microservicio de Suscripciones tiene que estar configurado con:
--   Conekta:UseSandbox = false
--   Conekta:PrivateKeyProduction = <llave privada real de produccion>
-- y el Angular (environment.ts) con el conekta.publicKey de produccion
-- (no el de sandbox que esta ahorita). Mientras eso siga en sandbox, este
-- plan solo se podra usar para pruebas sandbox igual que los demas.

use suscripciones;

INSERT INTO suscripciones.Planes (ConektaPlanId, Nombre, Monto, Moneda, Frecuencia, Activo)
VALUES ('PON_AQUI_EL_PLAN_ID_REAL', 'Plan Prueba Real 10 MXN', 10.00, 'MXN', 'monthly', 1);

select * from suscripciones.Planes;
