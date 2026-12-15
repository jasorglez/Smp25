-- Cobranza / Clientes: normalizar el estado Oaxaca en todos los clientes.
-- Idempotente: solo cambia el valor exacto con mayúscula inicial.
USE [administration];
GO
SET XACT_ABORT ON;
BEGIN TRANSACTION;

UPDATE dbo.customers
SET state = 'OAXACA'
WHERE state COLLATE Latin1_General_100_BIN2 = 'Oaxaca';

DECLARE @updatedRows INT = @@ROWCOUNT;
COMMIT TRANSACTION;

SELECT @updatedRows AS updatedRows,
       (SELECT COUNT(*) FROM dbo.customers WHERE state COLLATE Latin1_General_100_BIN2 = 'Oaxaca') AS remainingOaxaca,
       (SELECT COUNT(*) FROM dbo.customers WHERE state COLLATE Latin1_General_100_BIN2 = 'OAXACA') AS totalUppercaseOaxaca;
GO
