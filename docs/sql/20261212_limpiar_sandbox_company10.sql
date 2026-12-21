-- Limpia los datos de prueba (sandbox) de la empresa 10 (BUSINESS INTELIGENT SA DE CV)
-- para que la proxima suscripcion cree un cliente nuevo en Conekta PRODUCCION.
--
-- El cliente actual (cus_32Eq35uWpkKMDJFTw) se creo cuando el backend apuntaba a
-- Conekta sandbox; ahora que Conekta:UseSandbox=false, ese customer id no existe
-- en produccion y cualquier operacion sobre el (cancelar, cambiar plan, cobrar)
-- falla con 404 resource_not_found.

use suscripciones;

DELETE FROM suscripciones.EventosPago
WHERE IdSuscripcion IN (SELECT s.Id FROM suscripciones.Suscripciones s
                        JOIN suscripciones.Clientes c ON c.Id = s.IdCliente
                        WHERE c.IdCompany = 10);

DELETE FROM suscripciones.Suscripciones
WHERE IdCliente IN (SELECT Id FROM suscripciones.Clientes WHERE IdCompany = 10);

DELETE FROM suscripciones.Clientes WHERE IdCompany = 10;

-- Verificacion: debe quedar vacio para la empresa 10
SELECT * FROM suscripciones.Clientes WHERE IdCompany = 10;
