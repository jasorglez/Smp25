-- ============================================================================
-- Fecha: 17/12/2026
-- Módulo: Cobranza / Clientes
-- Repositorio de origen: Smp25
-- Archivo original: docs/sql/20261217_cobranza_fotos_cliente.sql
-- ============================================================================
USE [administration];
GO

IF OBJECT_ID('cobranzas.fotos_cliente_cobranza', 'U') IS NULL
BEGIN
    CREATE TABLE cobranzas.fotos_cliente_cobranza
    (
        id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_fotos_cliente_cobranza PRIMARY KEY,
        id_customer INT NOT NULL,
        tipo VARCHAR(20) NOT NULL CONSTRAINT DF_fotos_cliente_cobranza_tipo DEFAULT ('REFERENCIA'),
        url NVARCHAR(500) NOT NULL,
        comentario NVARCHAR(500) NULL,
        inicio DATETIME2(0) NOT NULL CONSTRAINT DF_fotos_cliente_cobranza_inicio DEFAULT SYSUTCDATETIME(),
        active BIT NOT NULL CONSTRAINT DF_fotos_cliente_cobranza_active DEFAULT (1),
        CONSTRAINT CK_fotos_cliente_cobranza_tipo CHECK (tipo IN ('PERFIL', 'DOMICILIO', 'REFERENCIA')),
        CONSTRAINT FK_fotos_cliente_cobranza_customers FOREIGN KEY (id_customer) REFERENCES dbo.customers(id)
    );
    CREATE INDEX IX_fotos_cliente_cobranza_customer ON cobranzas.fotos_cliente_cobranza(id_customer, active);
END;
GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS (
    SELECT 1 FROM dbo.product_updates
    WHERE idRoot IS NULL AND idCompany IS NULL
      AND module = N'Cobranza / Clientes'
      AND version = N'5.00.793' AND isActive = 1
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
        NULL, NULL, N'5.00.793', N'Cobranza / Clientes', 'FEATURE',
        N'Fotos de referencia del cliente y filtro de frecuencia de pago',
        N'Se agregan fotos de perfil, domicilio y referencias por cliente, y un filtro para separar clientes por frecuencia de pago (diario, semanal, quincenal, mensual).',
        N'Ayuda al cobrador a ubicar al cliente en campo y a segmentar su cartera por frecuencia de cobro.',
        N'Agrega fotos de referencia y filtra tu cartera por frecuencia de pago.',
        SYSUTCDATETIME(), N'America/Indiana/Indianapolis',
        'PENDING', 'LOCAL', 'DRAFT', NULL, NULL, 1
    );
END;

COMMIT TRANSACTION;

SELECT id, version, module, validationStatus, releaseStatus, publicationStatus
FROM dbo.product_updates
WHERE idRoot IS NULL AND idCompany IS NULL
  AND module = N'Cobranza / Clientes'
  AND version = N'5.00.793' AND isActive = 1;
GO
