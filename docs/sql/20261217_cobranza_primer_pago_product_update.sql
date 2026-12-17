-- Cobranza / Clientes: anuncio idempotente de la versión 5.00.796.
USE [administration];
GO
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS (
    SELECT 1 FROM dbo.product_updates
    WHERE idRoot IS NULL AND idCompany IS NULL
      AND module = N'Cobranza / Clientes'
      AND version = N'5.00.796' AND isActive = 1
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
        NULL, NULL, N'5.00.796', N'Cobranza / Clientes', 'FIX',
        N'Primer pago del calendario cae un día después de la fecha capturada',
        N'Al crear un préstamo nuevo, la fecha de "Primer pago" capturada es la referencia; la primera cuota real del calendario (en cualquier frecuencia) cae al día siguiente, y si ese día siguiente es domingo se recorre un día más.',
        N'Evita cuotas programadas el mismo día del desembolso cuando no corresponde.',
        N'Ajustamos el cálculo del primer pago en préstamos nuevos.',
        SYSUTCDATETIME(), N'America/Indiana/Indianapolis',
        'PENDING', 'LOCAL', 'DRAFT', NULL, NULL, 1
    );
END;

COMMIT TRANSACTION;

SELECT id, version, module, validationStatus, releaseStatus, publicationStatus
FROM dbo.product_updates
WHERE idRoot IS NULL AND idCompany IS NULL
  AND module = N'Cobranza / Clientes'
  AND version = N'5.00.796' AND isActive = 1;
GO
