-- Cobranza / Clientes: anuncio idempotente de la versión 5.00.794.
USE [administration];
GO
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS (
    SELECT 1 FROM dbo.product_updates
    WHERE idRoot IS NULL AND idCompany IS NULL
      AND module = N'Cobranza / Clientes'
      AND version = N'5.00.794' AND isActive = 1
)
BEGIN
    INSERT INTO dbo.product_updates
    (
        idRoot, idCompany, version, module, changeType, title, description,
        userBenefit, promoText, occurredAtUtc, displayTimeZone,
        validationStatus, releaseStatus, publicationStatus, publishedAtUtc,
        createdBy, isActive
    )
    VALUES
    (
        NULL, NULL, N'5.00.794', N'Cobranza / Clientes', 'FEATURE',
        N'Fotos de cliente y ajustes de columnas en el grid',
        N'Se agregan fotos de referencia por cliente (perfil, domicilio, referencias) y se reordenan/angostan columnas del grid de clientes: Código antes de Compañía/Cliente, Nombre sucursal y Nombre Contacto ocultas, Estado de cuenta y Pagos más angostas.',
        N'Mejora la ubicación del cliente en campo y hace más legible el listado de clientes.',
        N'Agrega fotos de referencia y mejora la vista del listado de clientes.',
        SYSUTCDATETIME(), N'America/Indiana/Indianapolis',
        'PENDING', 'LOCAL', 'DRAFT', NULL, NULL, 1
    );
END;

COMMIT TRANSACTION;

SELECT id, version, module, validationStatus, releaseStatus, publicationStatus
FROM dbo.product_updates
WHERE idRoot IS NULL AND idCompany IS NULL
  AND module = N'Cobranza / Clientes'
  AND version = N'5.00.794' AND isActive = 1;
GO
