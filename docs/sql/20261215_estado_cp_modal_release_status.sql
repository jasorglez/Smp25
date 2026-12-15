-- Marcar la versión 5.00.792 como desplegada tras el flujo Deploy exitoso.
-- Evidencia: GitHub Actions run 49662266379, commit 42622d71f.
USE [administration];
GO
UPDATE dbo.product_updates
SET releaseStatus = 'PRODUCTION', updatedAtUtc = SYSUTCDATETIME()
WHERE id = 372 AND version = N'5.00.792'
  AND module = N'Cobranza / Clientes'
  AND releaseStatus = 'LOCAL';

SELECT id, version, validationStatus, releaseStatus, publicationStatus
FROM dbo.product_updates WHERE id = 372;
GO
