-- Fix: cuotas_cobranza que quedaron programadas en domingo.
-- Corre esto con un login que tenga permiso de escritura.

USE administration;

IF OBJECT_ID('tempdb..#candidatas') IS NOT NULL DROP TABLE #candidatas;

SELECT c.id, c.id_prestamo, c.numero_cuota, c.fecha_programada,
       DATEADD(day, 1, c.fecha_programada) AS nueva_fecha
INTO #candidatas
FROM cobranzas.cuotas_cobranza c
JOIN cobranzas.prestamos_cobranza p ON p.id = c.id_prestamo
WHERE c.active = 1 AND p.active = 1
  AND DATEDIFF(day, '19000107', c.fecha_programada) % 7 = 0
  AND NOT EXISTS (
      SELECT 1 FROM cobranzas.abonos_cobranza a
      WHERE a.id_cuota = c.id AND a.active = 1
  );

BEGIN TRAN;

UPDATE c
SET c.fecha_programada = cand.nueva_fecha
FROM cobranzas.cuotas_cobranza c
JOIN #candidatas cand ON cand.id = c.id
WHERE NOT EXISTS (
    SELECT 1 FROM cobranzas.cuotas_cobranza otra
    WHERE otra.id_prestamo = cand.id_prestamo
      AND otra.active = 1
      AND otra.id <> cand.id
      AND otra.fecha_programada = cand.nueva_fecha
);

PRINT 'Cuotas corregidas: ' + CAST(@@ROWCOUNT AS varchar(10));

-- Pendientes de revision manual: domingo, sin abono, pero chocarian con otra cuota.
SELECT p.id AS id_prestamo, p.numero_nota_venta, p.frecuencia_pago,
       c.numero_cuota, c.fecha_programada AS fecha_aun_en_domingo
FROM cobranzas.cuotas_cobranza c
JOIN cobranzas.prestamos_cobranza p ON p.id = c.id_prestamo
WHERE c.active = 1 AND p.active = 1
  AND DATEDIFF(day, '19000107', c.fecha_programada) % 7 = 0
  AND NOT EXISTS (SELECT 1 FROM cobranzas.abonos_cobranza a WHERE a.id_cuota = c.id AND a.active = 1)
ORDER BY p.id, c.numero_cuota;

-- En domingo porque ya tienen abono registrado (no se tocan).
SELECT p.id AS id_prestamo, p.numero_nota_venta, p.frecuencia_pago,
       c.numero_cuota, c.fecha_programada AS fecha_con_abono_en_domingo
FROM cobranzas.cuotas_cobranza c
JOIN cobranzas.prestamos_cobranza p ON p.id = c.id_prestamo
WHERE c.active = 1 AND p.active = 1
  AND DATEDIFF(day, '19000107', c.fecha_programada) % 7 = 0
  AND EXISTS (SELECT 1 FROM cobranzas.abonos_cobranza a WHERE a.id_cuota = c.id AND a.active = 1)
ORDER BY p.id, c.numero_cuota;

COMMIT TRAN;

DROP TABLE #candidatas;
