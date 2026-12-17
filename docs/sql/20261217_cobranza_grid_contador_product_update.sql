-- Cobranza / Clientes: anuncio idempotente de la versión 5.00.795.
USE [administration];
GO
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS (
    SELECT 1 FROM dbo.product_updates
    WHERE idRoot IS NULL AND idCompany IS NULL
      AND module = N'Cobranza / Clientes'
      AND version = N'5.00.795' AND isActive = 1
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
        NULL, NULL, N'5.00.795', N'Cobranza / Clientes', 'FEATURE',
        N'Contador de filas y reorden de columnas en clientes',
        N'El grid de clientes ahora muestra un contador de filas (1..n) al inicio, la columna Código se movió antes de Compañía/Cliente y se ocultó la columna Nombre Contacto.',
        N'Facilita contar y ubicar clientes dentro del listado.',
        N'Nuevo contador de filas en el listado de clientes.',
        SYSUTCDATETIME(), N'America/Indiana/Indianapolis',
        'PENDING', 'LOCAL', 'DRAFT', NULL, NULL, 1
    );
END;

COMMIT TRANSACTION;

SELECT id, version, module, validationStatus, releaseStatus, publicationStatus
FROM dbo.product_updates
WHERE idRoot IS NULL AND idCompany IS NULL
  AND module = N'Cobranza / Clientes'
  AND version = N'5.00.795' AND isActive = 1;
GO
