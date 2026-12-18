import { Injectable, inject, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

export interface PdfPreviewState {
  open: boolean;
  loading: boolean;
  title: string;
  viewerUrl: SafeResourceUrl | null;
  error: string;
  zoom: number;
  fileName: string;
  /** Cobranza: manda el PDF como documento real por WhatsApp en vez de un link. */
  directWhatsApp?: boolean;
  /** Teléfono a prellenar en el panel de WhatsApp (p. ej. el del cliente del reporte). */
  whatsappPhone?: string;
}

const EMPTY_STATE: PdfPreviewState = {
  open: false,
  loading: false,
  title: 'Vista previa PDF',
  viewerUrl: null,
  error: '',
  zoom: 100,
  fileName: 'reporte.pdf',
  directWhatsApp: false,
};

@Injectable({ providedIn: 'root' })
export class PdfPreviewService {
  private sanitizer = inject(DomSanitizer);
  private stateSignal = signal<PdfPreviewState>({ ...EMPTY_STATE });
  readonly state = this.stateSignal.asReadonly();

  private objectUrl: string | null = null;
  private requestId = 0;
  private fileName = 'reporte.pdf';
  private pdfBlob: Blob | null = null;
  private finishPendingRequest: (() => void) | null = null;
  private directWhatsApp = false;

  show(pdf: any, title = 'Vista previa PDF', fileName?: string, options?: { directWhatsApp?: boolean; whatsappPhone?: string }): Promise<void> {
    // Termina la generación anterior si otro reporte la reemplaza.
    this.finishPendingRequest?.();
    const requestId = ++this.requestId;
    this.releaseObjectUrl();
    this.fileName = this.normalizeFileName(fileName || title);
    this.pdfBlob = null;
    this.directWhatsApp = options?.directWhatsApp ?? false;
    this.stateSignal.set({ open: true, loading: true, title, viewerUrl: null, error: '', zoom: 100, fileName: this.fileName, directWhatsApp: this.directWhatsApp, whatsappPhone: options?.whatsappPhone });

    if (!pdf || typeof pdf.getBlob !== 'function') {
      this.stateSignal.set({ open: true, loading: false, title, viewerUrl: null, error: 'El generador no entregó un PDF válido.', zoom: 100, fileName: this.fileName });
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      let settled = false;
      const settle = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        if (this.finishPendingRequest === settle) this.finishPendingRequest = null;
        resolve();
      };
      const timeout = setTimeout(() => {
        if (requestId !== this.requestId) { settle(); return; }
        this.stateSignal.set({ open: true, loading: false, title, viewerUrl: null, error: 'El PDF tardó demasiado en prepararse. Cierra la vista previa e inténtalo de nuevo.', zoom: 100, fileName: this.fileName });
        settle();
      }, 12000);
      this.finishPendingRequest = settle;
      try {
        pdf.getBlob((blob: Blob) => {
          if (requestId !== this.requestId) { settle(); return; }
          if (!(blob instanceof Blob) || blob.size === 0) {
            this.stateSignal.set({ open: true, loading: false, title, viewerUrl: null, error: 'No se pudo crear el archivo PDF.', zoom: 100, fileName: this.fileName });
            settle();
            return;
          }

          this.pdfBlob = blob;
          this.objectUrl = URL.createObjectURL(blob);
          this.updateViewerUrl(100);
          settle();
        });
      } catch (error) {
        if (requestId === this.requestId) {
          const detail = error instanceof Error ? error.message : String(error || 'Error desconocido');
          this.stateSignal.set({ open: true, loading: false, title, viewerUrl: null, error: detail, zoom: 100, fileName: this.fileName });
        }
        settle();
      }
    });
  }

  close(): void {
    this.requestId++;
    // La llamada a show() también debe terminar al cerrar el visor para liberar
    // el estado "Guardando" de quien pidió el PDF.
    this.finishPendingRequest?.();
    this.stateSignal.set({ ...EMPTY_STATE });
    this.releaseObjectUrl();
  }

  download(): void {
    if (!this.objectUrl) return;
    const link = document.createElement('a');
    link.href = this.objectUrl;
    link.download = this.fileName;
    link.click();
  }

  zoomBy(delta: number): void {
    const state = this.stateSignal();
    if (!this.objectUrl || !state.open) return;
    this.updateViewerUrl(Math.min(200, Math.max(50, state.zoom + delta)));
  }

  async getPdfBlob(): Promise<Blob> {
    if (this.pdfBlob) return this.pdfBlob;
    throw new Error('El PDF todavía no está listo.');
  }

  private updateViewerUrl(zoom: number): void {
    const state = this.stateSignal();
    const viewerUrl = this.sanitizer.bypassSecurityTrustResourceUrl(
      `${this.objectUrl}#toolbar=0&navpanes=0&pagemode=none&zoom=${zoom}`
    );
    this.stateSignal.set({ ...state, open: true, loading: false, viewerUrl, error: '', zoom, fileName: this.fileName });
  }

  private releaseObjectUrl(): void {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
    this.pdfBlob = null;
  }

  private normalizeFileName(value: string): string {
    const safe = value.replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, '-').trim();
    return `${safe || 'reporte'}.pdf`;
  }
}
