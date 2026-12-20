import { Injectable } from '@angular/core';

declare global {
  interface Window { qz?: any; }
}

@Injectable({ providedIn: 'root' })
export class LocalPrinterService {
  getAssignedPrinterName(companyId: number, collectorUserId: number): string | null {
    return localStorage.getItem(`cobranza-printer:${companyId}:${collectorUserId}`);
  }

  saveAssignedPrinterName(companyId: number, collectorUserId: number, printerName: string): void {
    localStorage.setItem(`cobranza-printer:${companyId}:${collectorUserId}`, printerName);
  }

  private async connect(): Promise<any> {
    const qz = window.qz;
    if (!qz) throw new Error('QZ Tray no está cargado en esta PC. Instálalo o ábrelo y vuelve a cargar la página. El abono sí quedó guardado.');
    if (!qz.websocket.isActive()) {
      try {
        await qz.websocket.connect();
      } catch (error) {
        console.error('No se pudo conectar con QZ Tray:', error);
        throw new Error('Esta PC no pudo conectarse con QZ Tray. Comprueba que QZ Tray esté abierto en esta computadora, permite la conexión de esta página si aparece un aviso y vuelve a intentar la impresión desde Historial.');
      }
    }
    return qz;
  }

  async listPrinters(): Promise<string[]> {
    const qz = await this.connect();
    try {
      return await qz.printers.find();
    } catch (error) {
      console.error('QZ Tray no pudo consultar las impresoras instaladas:', error);
      throw new Error('QZ Tray está conectado, pero no pudo consultar las impresoras de esta PC. Revisa las impresoras instaladas en el sistema y vuelve a intentarlo.');
    }
  }

  async printPdf(pdfBase64: string, assignedPrinterName: string | null): Promise<string> {
    const qz = await this.connect();
    const printers = await this.listPrinters();
    if (!printers.length) throw new Error('QZ Tray está conectado, pero el sistema no muestra impresoras instaladas en esta PC. Instala o conecta la impresora y vuelve a intentarlo.');
    const printer = assignedPrinterName
      ? printers.find(name => name === assignedPrinterName)
      : printers.length === 1 ? printers[0] : null;
    if (!printer) throw new Error(assignedPrinterName
      ? `La impresora asignada a este cobrador (${assignedPrinterName}) no aparece en esta PC. Revisa que esté instalada y conectada o cambia su selección en Cobradores.`
      : 'Hay varias impresoras en esta PC y este cobrador no tiene una elegida. Selecciónala y guárdala en Cobradores antes de imprimir.');

    const config = qz.configs.create(printer);
    try {
      await qz.print(config, [{ type: 'pixel', format: 'pdf', flavor: 'base64', data: pdfBase64 }]);
    } catch (error) {
      console.error(`QZ Tray no pudo enviar el ticket a ${printer}:`, error);
      throw new Error(`QZ Tray encontró ${printer}, pero no pudo enviarle el ticket. Revisa que la impresora esté encendida, conectada y sin trabajos atascados; comprueba también si QZ Tray solicita permiso para imprimir.`);
    }
    return String(printer);
  }

}
