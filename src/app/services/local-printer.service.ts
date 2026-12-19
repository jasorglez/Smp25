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
    if (!qz) throw new Error('Falta QZ Tray en esta computadora para imprimir directamente.');
    if (!qz.websocket.isActive()) {
      await qz.websocket.connect();
    }
    return qz;
  }

  async listPrinters(): Promise<string[]> {
    const qz = await this.connect();
    return await qz.printers.find();
  }

  async printPdf(pdfBase64: string, assignedPrinterName: string | null): Promise<string> {
    const qz = await this.connect();
    const printers = await this.listPrinters();
    if (!printers.length) throw new Error('No hay impresoras instaladas en esta computadora.');
    const printer = assignedPrinterName
      ? printers.find(name => name === assignedPrinterName)
      : printers.length === 1 ? printers[0] : null;
    if (!printer) throw new Error(assignedPrinterName
      ? `La impresora asignada (${assignedPrinterName}) no está instalada en esta computadora.`
      : 'Hay varias impresoras instaladas. Asigna una impresora física a este cobrador en Cobradores.');

    const config = qz.configs.create(printer);
    await qz.print(config, [{ type: 'pixel', format: 'pdf', flavor: 'base64', data: pdfBase64 }]);
    return String(printer);
  }

}
