import { Injectable } from '@angular/core';

declare global {
  interface Window { qz?: any; }
}

@Injectable({ providedIn: 'root' })
export class LocalPrinterService {
  async printPdf(pdfBase64: string, assignedModel: string | null): Promise<string> {
    const qz = window.qz;
    if (!qz) throw new Error('Falta QZ Tray en esta computadora para imprimir directamente.');
    if (!qz.websocket.isActive()) {
      await qz.websocket.connect();
    }

    const printer = assignedModel
      ? await this.findAssignedPrinter(qz, assignedModel)
      : await qz.printers.getDefault();
    if (!printer) throw new Error(assignedModel
      ? `No encontré una impresora instalada que coincida con ${assignedModel}.`
      : 'Esta computadora no tiene una impresora predeterminada configurada.');

    const config = qz.configs.create(printer);
    await qz.print(config, [{ type: 'pixel', format: 'pdf', flavor: 'base64', data: pdfBase64 }]);
    return String(printer);
  }

  private async findAssignedPrinter(qz: any, assignedModel: string): Promise<string | null> {
    const printers: string[] = await qz.printers.find();
    const normalize = (value: string) => value.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f\s-]+/g, '');
    const target = normalize(assignedModel);
    const exact = printers.filter(name => normalize(name) === target);
    if (exact.length === 1) return exact[0];
    const matches = printers.filter(name => normalize(name).includes(target));
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) throw new Error(`Hay más de una impresora instalada que coincide con ${assignedModel}; asigna un modelo que identifique solo una.`);
    throw new Error(`La impresora asignada (${assignedModel}) no está instalada o el nombre del controlador no coincide con el modelo.`);
  }
}
