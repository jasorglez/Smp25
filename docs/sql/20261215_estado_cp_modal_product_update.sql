-- Cobranza / Clientes: anuncio idempotente de la versión 5.00.792.
USE [administration];
GO
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS (
    SELECT 1 FROM dbo.product_updates
    WHERE idRoot IS NULL AND idCompany IS NULL
      AND module = N'Cobranza / Clientes'
      AND version = N'5.00.792' AND isActive = 1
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
        NULL, NULL, N'5.00.792', N'Cobranza / Clientes', 'FIX',
        N'Estado en mayúsculas y automático por código postal',
        N'Al capturar el código postal en el formulario de cliente se completan el estado y la ciudad; el estado se muestra y guarda en mayúsculas.',
        N'Agiliza la captura y mantiene uniforme el nombre del estado.',
        N'Captura el código postal y obtén el estado automáticamente.',
        SYSUTCDATETIME(), N'America/Indiana/Indianapolis',
        'PENDING', 'LOCAL', 'DRAFT', NULL, NULL, 1
    );
END;

COMMIT TRANSACTION;

SELECT id, version, module, validationStatus, releaseStatus, publicationStatus
FROM dbo.product_updates
WHERE idRoot IS NULL AND idCompany IS NULL
  AND module = N'Cobranza / Clientes'
  AND version = N'5.00.792' AND isActive = 1;
GO
