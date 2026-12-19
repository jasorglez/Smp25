import { inject, Injectable } from '@angular/core';
import { RootService } from 'app/services/root.service';
import { Base64EncodeService } from 'app/services/base64encode.service';
import { TrackingService } from 'app/services/tracking.service';
import { PdfPreviewService } from 'app/services/pdf-preview.service';
import { lastValueFrom, timeout } from 'rxjs';
import { CobranzaImpresorasService } from './cobranza-impresoras.service';
import { LocalPrinterService } from './local-printer.service';
import { alerts } from 'app/helpers/alerts';
import pdfMake from 'pdfmake/build/pdfmake';
import * as pdfFonts from 'pdfmake/build/vfs_fonts';

const ticketFonts = (pdfFonts as any).pdfMake?.vfs
  ?? (pdfFonts as any).default?.pdfMake?.vfs
  ?? (pdfFonts as any).default
  ?? pdfFonts;

(pdfMake as any).vfs = ticketFonts;

const TICKET_WIDTH = 226.77; // 80 mm en puntos
const COBRANZA_TICKET_WIDTH = 164.41; // 58 mm, como el comprobante de Telegram/SUNMI

function cobranzaCode39(value: number): string {
  const patterns: Record<string, string> = {
    '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn',
    '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw',
    '8': 'wnnwnnwnn', '9': 'nnwwnnwnn', '*': 'nwnnwnwnn',
  };
  let x = 0;
  const bars: string[] = [];
  for (const character of `*${String(value).padStart(8, '0').replace(/\D/g, '')}*`) {
    const pattern = patterns[character];
    for (let index = 0; index < pattern.length; index++) {
      const width = pattern[index] === 'w' ? 5 : 2;
      if (index % 2 === 0) bars.push(`<rect x="${x}" y="0" width="${width}" height="70" fill="#000"/>`);
      x += width;
    }
    x += 2;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${x}" height="70" viewBox="0 0 ${x} 70">${bars.join('')}</svg>`;
}

@Injectable({ providedIn: 'root' })
export class PosTicketService {
  private rootService = inject(RootService);
  private base64EncodeService = inject(Base64EncodeService);
  private trackingService = inject(TrackingService);
  private pdfPreview = inject(PdfPreviewService);
  private cobranzaImpresoras = inject(CobranzaImpresorasService);
  private localPrinter = inject(LocalPrinterService);
  private cobranzaLogoCache = new Map<number, string | null>();

  async prepareCobranzaLogo(companyId: number): Promise<void> {
    if (this.cobranzaLogoCache.has(companyId)) return;
    const cachedLogo = this.trackingService.getpictureComp();
    if (/^data:image\/(png|jpeg);base64,/i.test(cachedLogo || '')) {
      this.cobranzaLogoCache.set(companyId, cachedLogo);
      return;
    }
    const sources: string[] = cachedLogo ? [cachedLogo] : [];
    try {
      const response: any = await lastValueFrom(this.rootService.getRootbyId(companyId).pipe(timeout(1500)));
      const root = response?.data ?? response;
      sources.push(...[root?.picture, root?.picture2].filter((source: any) => typeof source === 'string' && source));
    } catch (error) {
      console.warn('No se pudo consultar el logo de la empresa para el ticket de Cobranza:', error);
    }
    for (const source of sources) {
      try {
        const image = /^data:image\/(png|jpeg);base64,/i.test(source)
          ? source
          : await Promise.race([
              this.base64EncodeService.convertImageToBase64(source),
              new Promise<string>(resolve => setTimeout(() => resolve(''), 1500)),
            ]);
        if (/^data:image\/(png|jpeg);base64,/i.test(image)) {
          this.cobranzaLogoCache.set(companyId, image);
          return;
        }
      } catch (error) {
        console.warn('No se pudo convertir el logo de la empresa para el ticket de Cobranza:', error);
      }
    }
    this.cobranzaLogoCache.set(companyId, null);
  }

  async printCobranza(payment: { id: number; fecha: string; hora?: string; monto: number; saldoInicial: number; saldoAnterior: number; saldoPendiente: number; tipoPago: string; cliente: string; prestamo: number; capitalPrestamo: number; interesTotal: number; cuota: number; numeroPagos: number; cobrador: string; empresaId: number }, destination: 'preview' | 'printer' = 'preview', printerUserId = 0): Promise<void> {
    await this.prepareCobranzaLogo(payment.empresaId);
    const logo = this.cobranzaLogoCache.get(payment.empresaId) || null;
    const money = (amount: number) => '$' + new Intl.NumberFormat('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
    const upper = (value: string) => String(value || '').trim().toLocaleUpperCase('es-MX');
    const line = () => ({ canvas: [{ type: 'line', x1: 0, y1: 0, x2: COBRANZA_TICKET_WIDTH - 14, y2: 0, lineWidth: 0.7 }], margin: [0, 2, 0, 2] });
    const receiptNumber = `COB-${String(payment.id).padStart(8, '0')}`;
    const paymentDate = String(payment.fecha || '').slice(0, 10).split('-').reverse().join('/');
    const receiptTime = payment.hora || new Date().toLocaleTimeString('es-MX', { hour12: false });
    this.trackingService.addLog(this.trackingService.getnameComp(), destination === 'printer' ? 'Envió ticket de abono a impresión' : 'Generó comprobante de abono', 'Cobranza', this.trackingService.getEmail());
    const doc: any = {
      pageSize: { width: COBRANZA_TICKET_WIDTH, height: 'auto' }, pageMargins: [7, 7, 7, 6],
      defaultStyle: { fontSize: 9 },
      content: [
        ...(logo ? [{ image: logo, fit: [65, 37], alignment: 'center', margin: [0, 0, 0, 4] }] : []),
        { text: upper(this.trackingService.getnameComp()), bold: true, fontSize: 10, alignment: 'center', margin: [0, 0, 0, 3] },
        { text: 'COMPROBANTE DE ABONO A CRÉDITO', bold: true, fontSize: 10, alignment: 'center' },
        { text: 'VER 3.2', fontSize: 8, alignment: 'center', margin: [0, 0, 0, 4] },
        { text: `CLIENTE: ${upper(payment.cliente)}`, bold: true, fontSize: 11, margin: [0, 0, 0, 4] },
        { text: `PRÉSTAMO: #${payment.prestamo}`, margin: [0, 0, 0, 4] },
        { text: `CAPITAL DEL PRÉSTAMO: ${money(payment.capitalPrestamo)}`, margin: [0, 0, 0, 4] },
        { text: `PAGO: ${payment.cuota}/${payment.numeroPagos}`, bold: true, fontSize: 10, alignment: 'center', margin: [0, 0, 0, 4] },
        line(),
        { text: `SALDO INICIAL: ${money(payment.saldoInicial)}`, margin: [0, 0, 0, 4] },
        { text: `SALDO ANTERIOR: ${money(payment.saldoAnterior)}`, margin: [0, 0, 0, 4] },
        { text: `ABONO: ${money(payment.monto)}`, bold: true, fontSize: 13, margin: [0, 0, 0, 4] },
        { text: `SALDO ACTUAL: ${money(payment.saldoPendiente)}`, bold: true, fontSize: 12, margin: [0, 0, 0, 4] },
        { text: `FORMA DE PAGO: ${upper(payment.tipoPago)}`, margin: [0, 0, 0, 4] },
        { text: `FECHA Y HORA: ${paymentDate} ${receiptTime}`, margin: [0, 0, 0, 4] },
        { text: `COBRADOR: ${upper(payment.cobrador)}`, margin: [0, 0, 0, 5] },
        { svg: cobranzaCode39(payment.id), width: 145, height: 32, alignment: 'center', margin: [0, 1, 0, 1] },
        { text: receiptNumber, alignment: 'center', fontSize: 10 },
        { text: 'GRACIAS POR SU PAGO', alignment: 'center', italics: true, fontSize: 9, margin: [0, 3, 0, 0] },
      ],
    };
    const pdf = pdfMake.createPdf(doc, undefined, undefined, ticketFonts);
    if (destination === 'printer') {
      const assignment = printerUserId > 0
        ? (await lastValueFrom(this.cobranzaImpresoras.getAssignments(payment.empresaId)))
            .find(item => Number(item.collectorUserId) === printerUserId)
        : null;
      const assignedModel = assignment?.model?.trim() || null;
      const pdfBase64 = await new Promise<string>((resolve, reject) => {
        try { pdf.getBase64(resolve); } catch (error) { reject(error); }
      });
      const printerName = await this.localPrinter.printPdf(pdfBase64, assignedModel);
      alerts.basicAlert('Ticket enviado', `El comprobante se envió a ${printerName}.`, 'success');
      return;
    }
    await this.pdfPreview.show(pdf, 'Ticket de abono', `Ticket_Cobranza_${payment.id}.pdf`);
  }

  async print(
    sale: {
      numbernote: string;
      date: string;
      amount: number;
      credit: boolean;
      lector: boolean;
      payment_type?: string;
    },
    concepts: { idProduct: number; description?: string; quantity: number; pu: number }[],
    products: any[],
    clientName: string,
    storeName: string,
    cashRegisterDesc: string,
    paymentType?: string,
    paymentReference?: string,
    pagoConAmount?: number,
    idCompany?: number,
    splitPayments?: { type: string; amount: number }[],
  ): Promise<void> {
    let logoBase64: string | null = null;
    if (idCompany) {
      try {
        const rootResponse: any = await lastValueFrom(this.rootService.getRootbyId(idCompany));
        if (rootResponse?.picture) {
          logoBase64 = await this.base64EncodeService.convertImageToBase64(rootResponse.picture);
        }
      } catch { /* logo is optional */ }
    }
    const fmtMXN = (n: number) =>
      new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n || 0);

    const fmtDate = (d: string) =>
      new Date(d).toLocaleString('es-MX', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
      });

    const line = () => ({
      canvas: [{ type: 'line', x1: 0, y1: 0, x2: TICKET_WIDTH - 20, y2: 0, lineWidth: 0.5 }],
      margin: [0, 3, 0, 3],
    });

    const payLabel: Record<string, string> = {
      EFECTIVO: 'Efectivo',
      TARJETA:  'Tarjeta',
      CHEQUE:   'Cheque',
      VALES:    'Vale',
      MIXTO:    'Mixto',
    };

    const rows = concepts.map(c => {
      const prod = products.find(p => p.id === c.idProduct);
      const name = c.description || prod?.description || prod?.insumo || (c.idProduct ? `Prod. ${c.idProduct}` : 'Producto');
      return [
        { text: name, fontSize: 7 },
        { text: String(c.quantity), alignment: 'center', fontSize: 7 },
        { text: fmtMXN(c.pu), alignment: 'right', fontSize: 7 },
        { text: fmtMXN(c.quantity * c.pu), alignment: 'right', fontSize: 7 },
      ];
    });

    const pt = paymentType ?? sale.payment_type ?? 'EFECTIVO';
    const paymentLines: any[] = [];

    if (pt === 'MIXTO' && splitPayments?.length) {
      // Líneas de pago mixto
      for (const sp of splitPayments) {
        paymentLines.push({
          text: `  ${payLabel[sp.type] ?? sp.type}: ${fmtMXN(sp.amount)}`,
          fontSize: 7, alignment: 'right', margin: [0, 1, 0, 0],
        });
      }
    } else {
      if (paymentReference) {
        const refLabel: Record<string, string> = {
          TARJETA: 'Ref. tarjeta',
          CHEQUE:  'No. cheque',
          VALES:   'No. vale',
        };
        paymentLines.push({
          text: `${refLabel[pt] ?? 'Referencia'}: ${paymentReference}`,
          fontSize: 7, alignment: 'right', margin: [0, 1, 0, 0],
        });
      }
      if (pt === 'EFECTIVO' && pagoConAmount != null) {
        const cambio = Math.max(0, pagoConAmount - sale.amount);
        paymentLines.push({ text: `Pago:   ${fmtMXN(pagoConAmount)}`, fontSize: 7, alignment: 'right', margin: [0, 1, 0, 0] });
        paymentLines.push({ text: `Cambio: ${fmtMXN(cambio)}`, fontSize: 7, alignment: 'right', bold: true, margin: [0, 1, 0, 0] });
      }
    }

    const docDef: any = {
      pageSize: { width: TICKET_WIDTH, height: 'auto' },
      pageMargins: [10, 10, 10, 15],
      content: [
        ...(logoBase64 ? [{ image: logoBase64, width: 60, alignment: 'center', margin: [0, 0, 0, 3] }] : []),
        { text: storeName, bold: true, fontSize: 10, alignment: 'center' },
        { text: cashRegisterDesc, fontSize: 7, alignment: 'center', margin: [0, 1, 0, 0] },
        line(),
        { text: `Ticket: ${sale.numbernote}`, fontSize: 7 },
        { text: `Fecha:  ${fmtDate(sale.date)}`, fontSize: 7 },
        { text: `Cliente: ${clientName}`, fontSize: 7, margin: [0, 0, 0, 2] },
        line(),
        {
          table: {
            widths: ['*', 'auto', 'auto', 'auto'],
            body: [
              [
                { text: 'Producto', bold: true, fontSize: 7 },
                { text: 'Can.', bold: true, fontSize: 7, alignment: 'center' },
                { text: 'P.U.', bold: true, fontSize: 7, alignment: 'right' },
                { text: 'Total', bold: true, fontSize: 7, alignment: 'right' },
              ],
              ...rows,
            ],
          },
          layout: 'noBorders',
          margin: [0, 0, 0, 2],
        },
        line(),
        { text: `TOTAL: ${fmtMXN(sale.amount)}`, bold: true, fontSize: 11, alignment: 'right' },
        {
          text: `Forma de pago: ${payLabel[pt] ?? pt}`,
          fontSize: 7,
          alignment: 'right',
          margin: [0, 2, 0, 0],
        },
        ...paymentLines,
        { text: '', margin: [0, 4, 0, 0] },
        { text: '¡Gracias por su compra!', alignment: 'center', italics: true, fontSize: 7 },
      ],
    };

    this.trackingService.addLog(this.trackingService.getnameComp(), 'Imprimió ticket POS venta', 'Ventas / POS', this.trackingService.getEmail());
    pdfMake.createPdf(docDef).open();
  }

  /** Imprime comprobante de devolución */
  async printReturn(opts: {
    originalTicket: string;
    returnType: string;
    reason: string;
    amount: number;
    date: Date;
    storeName: string;
    items: { description: string; quantity: number; pu: number; total: number }[];
    approvedBy?: string;
    idCompany?: number;
  }): Promise<void> {
    let logoBase64: string | null = null;
    if (opts.idCompany) {
      try {
        const rootResponse: any = await lastValueFrom(this.rootService.getRootbyId(opts.idCompany));
        if (rootResponse?.picture) {
          logoBase64 = await this.base64EncodeService.convertImageToBase64(rootResponse.picture);
        }
      } catch { /* logo optional */ }
    }

    const fmtMXN = (n: number) =>
      new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n || 0);

    const fmtDate = (d: Date) =>
      d.toLocaleString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

    const line = () => ({
      canvas: [{ type: 'line', x1: 0, y1: 0, x2: TICKET_WIDTH - 20, y2: 0, lineWidth: 0.5 }],
      margin: [0, 3, 0, 3],
    });

    const typeLabel: Record<string, string> = {
      total: 'Devolución Total',
      parcial: 'Devolución Parcial',
      cambio: 'Cambio de Producto',
      reimpresion: 'Reimpresión',
    };

    const rows = opts.items.map(i => [
      { text: i.description, fontSize: 7 },
      { text: String(i.quantity), alignment: 'center', fontSize: 7 },
      { text: fmtMXN(i.pu), alignment: 'right', fontSize: 7 },
      { text: fmtMXN(i.total), alignment: 'right', fontSize: 7 },
    ]);

    const docDef: any = {
      pageSize: { width: TICKET_WIDTH, height: 'auto' },
      pageMargins: [10, 10, 10, 15],
      content: [
        ...(logoBase64 ? [{ image: logoBase64, width: 60, alignment: 'center', margin: [0, 0, 0, 3] }] : []),
        { text: opts.storeName, bold: true, fontSize: 10, alignment: 'center' },
        { text: '*** COMPROBANTE DE DEVOLUCIÓN ***', bold: true, fontSize: 8, alignment: 'center', color: '#cc0000', margin: [0, 2, 0, 0] },
        line(),
        { text: `Tipo: ${typeLabel[opts.returnType] ?? opts.returnType}`, fontSize: 7 },
        { text: `Ticket original: ${opts.originalTicket}`, fontSize: 7 },
        { text: `Fecha: ${fmtDate(opts.date)}`, fontSize: 7 },
        { text: `Motivo: ${opts.reason || 'No especificado'}`, fontSize: 7, margin: [0, 0, 0, 2] },
        ...(opts.approvedBy ? [{ text: `Aprobado por: ${opts.approvedBy}`, fontSize: 7, margin: [0, 0, 0, 2] }] : []),
        line(),
        ...(rows.length > 0 ? [{
          table: {
            widths: ['*', 'auto', 'auto', 'auto'],
            body: [
              [
                { text: 'Producto', bold: true, fontSize: 7 },
                { text: 'Can.', bold: true, fontSize: 7, alignment: 'center' },
                { text: 'P.U.', bold: true, fontSize: 7, alignment: 'right' },
                { text: 'Total', bold: true, fontSize: 7, alignment: 'right' },
              ],
              ...rows,
            ],
          },
          layout: 'noBorders',
          margin: [0, 0, 0, 2],
        }, line()] : []),
        { text: `MONTO DEVUELTO: ${fmtMXN(opts.amount)}`, bold: true, fontSize: 11, alignment: 'right' },
        { text: '', margin: [0, 4, 0, 0] },
        { text: '¡Gracias por su preferencia!', alignment: 'center', italics: true, fontSize: 7 },
      ],
    };

    this.trackingService.addLog(this.trackingService.getnameComp(), 'Imprimió ticket POS devolución', 'Ventas / POS', this.trackingService.getEmail());
    pdfMake.createPdf(docDef).open();
  }
}
