-- Cobranza / Clientes: anuncio idempotente de la versión 5.00.799.
USE [administration];
GO
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS (
    SELECT 1 FROM dbo.product_updates
    WHERE idRoot IS NULL AND idCompany IS NULL
      AND module = N'Cobranza / Clientes'
      AND version = N'5.00.799' AND isActive = 1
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
        NULL, NULL, N'5.00.799', N'Cobranza / Clientes', 'FEATURE',
        N'Borrado en cascada de clientes y botón de borrar letra',
        N'Al eliminar un cliente que ya tiene abonos registrados se avisa antes de continuar, y se desactivan en cascada sus préstamos, cuotas y abonos. La columna "Borrar letra" ahora siempre muestra un botón (antes mostraba texto suelto cuando el préstamo no estaba liquidado) y su confirmación pregunta explícitamente por la fecha programada.',
        N'Evita préstamos huérfanos al borrar un cliente y deja más claro cuándo se puede borrar una cuota.',
        N'Mejoramos el borrado de clientes y cuotas en Cobranza.',
        SYSUTCDATETIME(), N'America/Indiana/Indianapolis',
        'PENDING', 'LOCAL', 'DRAFT', NULL, NULL, 1
    );
END;

COMMIT TRANSACTION;

SELECT id, version, module, validationStatus, releaseStatus, publicationStatus
FROM dbo.product_updates
WHERE idRoot IS NULL AND idCompany IS NULL
  AND module = N'Cobranza / Clientes'
  AND version = N'5.00.799' AND isActive = 1;
GO
