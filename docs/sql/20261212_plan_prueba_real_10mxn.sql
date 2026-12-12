-- Plan de prueba para cobro REAL (Conekta produccion), NO sandbox.
-- BD: suscripciones | Tabla: suscripciones.Planes
--
-- Plan ya creado en el dashboard de Conekta PRODUCCION (cuenta Bi2):
-- id/referencia "plan-prueba-real-10mxn", $10.00 MXN, mensual, indefinido.
--
-- Para que un alta con este plan de verdad cobre dinero real, el
-- microservicio de Suscripciones tiene que estar configurado con:
--   Conekta:UseSandbox = false
--   Conekta:PrivateKeyProduction = <llave privada real de produccion>
-- y el Angular (environment.ts) con el conekta.publicKey de produccion
-- (no el de sandbox que esta ahorita). Mientras eso siga en sandbox, este
-- plan solo se podra usar para pruebas sandbox igual que los demas.

use suscripciones;

INSERT INTO suscripciones.Planes (ConektaPlanId, Nombre, Monto, Moneda, Frecuencia, Activo)
VALUES ('plan-prueba-real-10mxn', 'Plan Prueba Real 10 MXN', 10.00, 'MXN', 'monthly', 1);

select * from suscripciones.Planes;
