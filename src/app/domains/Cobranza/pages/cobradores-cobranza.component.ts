import { CommonModule } from '@angular/common';
import { Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AgGridModule, ICellRendererAngularComp } from 'ag-grid-angular';
import { ColDef } from 'ag-grid-enterprise';
import { catchError, forkJoin, of, switchMap, throwError } from 'rxjs';
import { CatalogsService } from 'app/services/catalogs.service';
import { RootService } from 'app/services/root.service';
import { Base64EncodeService } from 'app/services/base64encode.service';
import { PdfPreviewService } from 'app/services/pdf-preview.service';
import { alerts } from 'app/helpers/alerts';
import { firstValueFrom } from 'rxjs';
import { CustomersService } from 'app/services/customers.service';
import { SignalsService } from 'app/services/signals.service';
import { UsersService } from 'app/services/users.service';
import { AuthService } from 'app/services/auth.service';
import { CobranzaEquiposService, CobranzaEquipo } from 'app/services/cobranza-equipos.service';
import { CobranzaImpresorasService, CobranzaImpresoraAsignada } from 'app/services/cobranza-impresoras.service';
import { PosTicketService } from 'app/services/pos-ticket.service';
import { LocalPrinterService } from 'app/services/local-printer.service';
import { AG_GRID_LOCALE_ES } from 'assets/i18n/ag-grid.locale.es';

@Component({
  selector: 'app-cobrador-equipo-asignado',
  standalone: true,
  imports: [CommonModule],
  template: `<div class="d-flex align-items-center gap-2"><span class="small text-truncate" [title]="parent?.printerLabel(user)">{{ parent?.printerLabel(user) }}</span><button *ngIf="canEdit" type="button" class="btn btn-sm btn-outline-primary" (click)="parent.openPrinterForm(user)">Configurar</button></div>`,
})
export class CobradorEquipoAsignadoCellComponent implements ICellRendererAngularComp {
  params: any;
  parent: any;
  user: any;
  canEdit = false;

  agInit(params: any): void { this.setParams(params); }
  refresh(params: any): boolean { this.setParams(params); return true; }

  private setParams(params: any): void {
    this.params = params;
    this.parent = params.context?.componentParent;
    this.user = params.data;
    this.canEdit = this.parent?.hasPrinterPermission === true;
  }
}

@Component({
  selector: 'app-cobrador-historial-cell',
  standalone: true,
  imports: [CommonModule],
  template: `<button type="button" class="btn btn-sm btn-outline-primary" [disabled]="!count" [attr.aria-label]="'Ver historial de ' + count + ' cobros'" (click)="openHistory()"><i class="bi bi-clock-history me-1" aria-hidden="true"></i>{{ count ? 'Ver historial (' + count + ')' : 'Sin abonos' }}</button>`,
})
export class CobradorHistorialCellComponent implements ICellRendererAngularComp {
  parent: any;
  user: any;
  count = 0;
  agInit(params: any): void { this.setParams(params); }
  refresh(params: any): boolean { this.setParams(params); return true; }
  openHistory(): void { if (this.count) this.parent.openCollectorHistory(this.user); }
  private setParams(params: any): void {
    this.parent = params.context?.componentParent;
    this.user = params.data;
    this.count = Number(this.user?.cobros?.length || 0);
  }
}

@Component({
  selector: 'app-cobradores-cobranza',
  standalone: true,
  imports: [CommonModule, FormsModule, AgGridModule, CobradorEquipoAsignadoCellComponent, CobradorHistorialCellComponent],
  template: `
    <section class="card border-0 shadow-sm">
      <div class="card-body p-3 p-md-4">
        <div class="d-flex align-items-center justify-content-between gap-3 flex-wrap mb-4">
          <div><small class="text-primary fw-bold">COBRANZA</small><h4 class="mb-1">Cobradores</h4><small class="text-muted">Usuarios activos registrados en esta empresa.</small></div>
          <div class="d-flex align-items-center gap-2"><span *ngIf="loading && users.length" class="small text-muted" role="status"><span class="spinner-border spinner-border-sm text-primary me-1" aria-hidden="true"></span>Actualizando</span><button class="btn btn-outline-primary btn-sm" type="button" (click)="refresh()" [disabled]="loading"><i class="bi bi-arrow-clockwise me-1"></i>Actualizar</button></div>
        </div>
        <div class="report-toolbar row g-2 align-items-end mb-3">
          <div class="col-12 col-sm-4 col-md-3"><label class="form-label small fw-semibold mb-1" for="cobradores-desde">Desde</label><input id="cobradores-desde" type="date" class="form-control form-control-sm" [(ngModel)]="desde"></div>
          <div class="col-12 col-sm-4 col-md-3"><label class="form-label small fw-semibold mb-1" for="cobradores-hasta">Hasta</label><input id="cobradores-hasta" type="date" class="form-control form-control-sm" [(ngModel)]="hasta"></div>
          <div class="col-12 col-sm-4 col-md-auto"><button class="btn btn-primary btn-sm w-100" type="button" (click)="printReport()" [disabled]="loading || printingPdf || !!error || !users.length"><i class="bi bi-file-earmark-pdf me-1"></i>{{ printingPdf ? 'Generando…' : 'Reporte PDF por cobrador' }}</button></div>
          <div class="col-12"><small class="text-muted">El PDF agrupa los cobros realizados dentro del período seleccionado.</small></div>
        </div>
        <div *ngIf="printerAccessError" class="alert alert-warning py-2 small" role="status">
          No se pudo consultar el equipo asignado. Verifica el acceso al permiso Equipos de Impresión.
        </div>
        <div *ngIf="loading && !users.length" class="text-center text-muted py-5" role="status"><span class="spinner-border spinner-border-sm text-primary me-2" aria-hidden="true"></span>Cargando cobradores…</div>
        <div *ngIf="error" class="alert alert-warning mb-0" role="alert"><i class="bi bi-exclamation-circle me-2"></i>{{ error }}</div>
        <div *ngIf="!error && users.length" class="grid-shell">
          <ag-grid-angular class="ag-theme-quartz small-text-ag-grid d-block" style="width:100%;height: min(55vh, 520px);min-height:280px"
            [rowData]="users" [columnDefs]="columns" [defaultColDef]="defaultColDef" [localeText]="localeText" [gridOptions]="gridOptions" [context]="gridContext" (gridReady)="onGridReady($event)">
          </ag-grid-angular>
        </div>
        <div *ngIf="!loading && !error && !users.length" class="empty-state text-center py-5 px-3">
          <i class="bi bi-person-badge fs-2 text-primary" aria-hidden="true"></i>
          <h6 class="mt-3 mb-1">No hay usuarios activos</h6>
          <p class="text-muted small mb-0">Los usuarios activos de la empresa aparecerán aquí.</p>
        </div>
      </div>
    </section>

    <div *ngIf="printerFormUser" class="history-modal-backdrop" (click)="closePrinterForm()" role="presentation">
      <section class="history-modal p-4" style="max-width:520px" role="dialog" aria-modal="true" aria-labelledby="printer-form-title" (click)="$event.stopPropagation()">
        <div class="d-flex justify-content-between align-items-start mb-3"><div><h5 id="printer-form-title" class="mb-1">Impresora de {{ collectorName(printerFormUser) }}</h5><small class="text-muted">Se guarda para este cobrador en esta PC.</small></div><button type="button" class="btn-close" aria-label="Cerrar" (click)="closePrinterForm()"></button></div>
        <label class="form-label fw-semibold" for="printer-model">Modelo del equipo</label>
        <select id="printer-model" class="form-select mb-3" [(ngModel)]="printerFormModelId" [disabled]="assigningCollectorId !== null">
          <option [ngValue]="0">Selecciona un modelo</option>
          <option *ngFor="let model of printerModels" [ngValue]="model.id">{{ model.fabricante }} {{ model.modelo }}</option>
        </select>
        <label class="form-label fw-semibold" for="printer-name">Impresora instalada en esta PC</label>
        <div class="input-group mb-2"><select id="printer-name" class="form-select" [(ngModel)]="printerFormName" [disabled]="assigningCollectorId !== null || loadingLocalPrinters"><option value="">Selecciona una impresora</option><option *ngFor="let name of localPrinters" [value]="name">{{ name }}</option></select><button type="button" class="btn btn-outline-secondary" (click)="loadLocalPrinters()" [disabled]="loadingLocalPrinters">Actualizar</button></div>
        <div *ngIf="localPrinterError" class="alert alert-warning py-2 small">{{ localPrinterError }}</div>
        <p class="small text-muted">Si hay dos impresoras del mismo modelo, el nombre de esta lista identifica cuál recibirá los tickets.</p>
        <div class="d-flex justify-content-end gap-2 mt-3"><button type="button" class="btn btn-outline-secondary" (click)="closePrinterForm()" [disabled]="assigningCollectorId !== null">Deshacer</button><button type="button" class="btn btn-primary" (click)="savePrinterForm()" [disabled]="!printerFormModelId || !printerFormName || !localPrinters.includes(printerFormName) || assigningCollectorId !== null"><i class="bi bi-floppy me-1"></i>{{ assigningCollectorId !== null ? 'Guardando…' : 'Guardar' }}</button></div>
      </section>
    </div>

    <div *ngIf="historyCollector" class="history-modal-backdrop" (click)="closeCollectorHistory()" role="presentation">
      <section class="history-modal" role="dialog" aria-modal="true" aria-labelledby="collector-history-title" (click)="$event.stopPropagation()">
        <header class="history-modal-header">
          <div><small class="text-primary fw-bold">COBRANZA · HISTORIAL</small><h5 id="collector-history-title" class="mb-1">{{ collectorName(historyCollector) }}</h5><small class="text-muted">{{ historyCollector.cobros.length }} abonos registrados</small></div>
          <button type="button" class="btn-close" aria-label="Cerrar historial" (click)="closeCollectorHistory()"></button>
        </header>
        <div class="history-modal-body">
          <div class="history-table-wrap">
            <table class="table table-sm table-hover align-middle mb-0">
              <thead><tr><th>Fecha</th><th>Cliente</th><th>Préstamo</th><th>Letra</th><th class="text-end">Monto</th><th>Forma de pago</th><th>Comprobante</th></tr></thead>
              <tbody><tr *ngFor="let payment of historyCollector.cobros">
                <td>{{ paymentDateLabel(payment.fechaPago) }}</td><td>{{ payment.cliente }}</td><td>#{{ payment.prestamo }}</td><td>{{ payment.cuota }}</td>
                <td class="text-end fw-semibold">{{ payment.monto | currency:'MXN' }}</td><td>{{ payment.tipoPago }}</td>
                <td><div class="d-flex gap-1"><button type="button" class="btn btn-sm btn-outline-primary" (click)="sendHistoryTicket(payment, 'preview')"><i class="bi bi-file-earmark-pdf me-1"></i>PDF</button><button type="button" class="btn btn-sm btn-outline-success" (click)="sendHistoryTicket(payment, 'printer')"><i class="bi bi-printer me-1"></i>Mini Printer</button></div></td>
              </tr></tbody>
            </table>
          </div>
        </div>
        <footer class="history-modal-footer"><span class="fw-semibold">Total: {{ historyTotal | currency:'MXN' }}</span><button type="button" class="btn btn-sm btn-outline-secondary" (click)="closeCollectorHistory()">Cerrar</button></footer>
      </section>
    </div>

  `,
  styles: [':host { display:block; } .card { border-radius:12px; } .report-toolbar { padding:12px; border:1px solid #dce8f5; border-radius:10px; background:#f7faff; } .grid-shell { overflow:hidden; border:1px solid #e5eaf0; border-radius:10px; } .empty-state { border:1px dashed #cbd8e6; border-radius:10px; background:#f8fbff; } .history-modal-backdrop { position:fixed; inset:0; z-index:1060; display:grid; place-items:center; padding:1rem; background:#17263b80; } .history-modal { width:min(100%, 1180px); max-height:90vh; display:flex; flex-direction:column; overflow:hidden; border-radius:14px; background:#fff; box-shadow:0 1rem 3rem #14243d40; } .history-modal-header,.history-modal-footer { display:flex; align-items:center; justify-content:space-between; gap:1rem; padding:1rem 1.25rem; border-bottom:1px solid #e8edf3; } .history-modal-footer { border-top:1px solid #e8edf3; border-bottom:0; } .history-modal-body { padding:1rem; overflow:auto; } .history-table-wrap { overflow:auto; border:1px solid #e5eaf0; border-radius:8px; } .history-table-wrap th { white-space:nowrap; background:#f5f8fc; }']
})
export class CobradoresCobranzaComponent {
  private signalsService = inject(SignalsService);
  private usersService = inject(UsersService);
  private customersService = inject(CustomersService);
  private catalogsService = inject(CatalogsService);
  private rootService = inject(RootService);
  private base64EncodeService = inject(Base64EncodeService);
  private pdfPreview = inject(PdfPreviewService);
  private authService = inject(AuthService);
  private equiposService = inject(CobranzaEquiposService);
  private printersService = inject(CobranzaImpresorasService);
  private ticketService = inject(PosTicketService);
  private localPrinter = inject(LocalPrinterService);
  private refreshVersion = signal(0);

  users: any[] = [];
  desde = this.localDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  hasta = this.localDate(new Date());
  loading = false;
  printingPdf = false;
  error = '';
  printerAccessError = false;
  printerModels: CobranzaEquipo[] = [];
  printerFormUser: any = null;
  printerFormModelId = 0;
  printerFormName = '';
  localPrinters: string[] = [];
  loadingLocalPrinters = false;
  localPrinterError = '';
  private gridApi: any = null;
  assigningCollectorId: number | null = null;
  historyCollector: any = null;
  companyId = 0;
  readonly localeText = AG_GRID_LOCALE_ES;
  readonly defaultColDef: ColDef = { sortable: true, filter: true, floatingFilter: false, resizable: true, flex: 1, minWidth: 180, suppressHeaderMenuButton: true };
  readonly gridOptions: any = { animateRows: false, rowHeight: 38 };
  readonly gridContext = { componentParent: this };
  readonly columns: ColDef[] = [
    { headerName: 'Nombre', valueGetter: params => params.data?.displayName || params.data?.usersmall || '', minWidth: 180 },
    { field: 'email', headerName: 'Correo', minWidth: 220 },
    { headerName: 'Equipo asignado', cellRenderer: CobradorEquipoAsignadoCellComponent, minWidth: 300, sortable: false, filter: false },
    { colId: 'detalleCobros', headerName: 'Historial', cellRenderer: CobradorHistorialCellComponent, minWidth: 175, maxWidth: 195, sortable: false, filter: false },
    { headerName: 'Total cobrado', valueGetter: params => (params.data?.cobros || []).reduce((sum: number, payment: any) => sum + Number(payment.monto || 0), 0), valueFormatter: params => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(params.value || 0)), minWidth: 150 }
  ];

  constructor() {
    effect(onCleanup => {
      const companyId = Number(this.signalsService.getRootSelectedBySidebar()()) || 0;
      const companyChanged = this.companyId !== companyId;
      this.companyId = companyId;
      this.refreshVersion();
      if (companyChanged) this.users = [];
      this.error = '';
      if (companyId <= 0) { this.loading = false; this.error = 'Selecciona una empresa para consultar sus cobradores.'; return; }

      this.loading = true;
      this.printerAccessError = false;
      const canManagePrinters = this.hasPrinterPermission;
      const subscription = forkJoin({
        users: this.usersService.get2fieldsUsers(companyId),
        loans: this.customersService.getCobranzaDashboard(companyId),
        paymentTypes: this.catalogsService.getCatalogsFromAdmon(companyId, 'COBRO_PAGO').pipe(catchError(() => of([]))),
        printers: canManagePrinters ? this.printersService.getAssignments(companyId).pipe(catchError(error => { this.printerAccessError = true; console.warn('No se pudieron consultar terminales de Cobranza', error); return of([]); })) : of([]),
        models: canManagePrinters ? this.equiposService.getByCompany(companyId).pipe(catchError(error => { this.printerAccessError = true; console.warn('No se pudieron consultar modelos de impresión', error); return of([]); })) : of([])
      }).pipe(
        switchMap(({ users, loans, paymentTypes, printers, models }: any) => users?.status === false || !Array.isArray(loans)
          ? throwError(() => new Error('No se pudo consultar la lista de usuarios y cobros de la empresa.'))
          : of({ users: Array.isArray(users?.data) ? users.data : [], loans, paymentTypes, printers, models }))
      ).subscribe({
        next: ({ users, loans, paymentTypes, printers, models }) => {
          this.printerModels = (models || []).filter((model: CobranzaEquipo) => model.active && model.permiteImpresion);
          const printersByUser = new Map<number, CobranzaImpresoraAsignada>((printers || []).map((printer: CobranzaImpresoraAsignada) => [Number(printer.collectorUserId), printer]));
          const paymentTypeNames = new Map<number, string>((paymentTypes || []).map((type: any) => [Number(type.id), type.description]));
          const usersById = new Map<number, any>((users || []).map((user: any) => [Number(user.id), user]));
          const paymentsByUser = new Map<number, any[]>();
          for (const loan of loans) {
            const installments = loan.cuotas || [];
            const initialBalance = installments.reduce((sum: number, item: any) => sum + Number(item.montoProgramado || 0), 0);
            const loanPayments = installments.flatMap((installment: any) => (installment.abonos || [])
              .filter((payment: any) => payment.active !== false)
              .map((payment: any) => ({ payment, installment })))
              .sort((a: any, b: any) => String(a.payment.fechaPago || a.payment.inicio || '').localeCompare(String(b.payment.fechaPago || b.payment.inicio || ''))
                || String(a.payment.inicio || '').localeCompare(String(b.payment.inicio || ''))
                || Number(a.payment.id || 0) - Number(b.payment.id || 0));
            let paidBefore = 0;
            for (const { payment, installment } of loanPayments) {
              const amount = Number(payment.monto || 0);
              const userId = Number(payment.idUsuarioCobrador || 0);
              if (userId) {
                const user = usersById.get(userId);
                const payments = paymentsByUser.get(userId) || [];
                const saldoAnterior = Math.max(0, initialBalance - paidBefore);
                payments.push({
                  ...payment,
                  cliente: loan.cliente || `Cliente #${loan.idCustomer}`,
                  prestamo: loan.id,
                  cuota: installment.numeroCuota,
                  tipoPago: paymentTypeNames.get(Number(payment.idTipoPago)) || 'Pago',
                  origen: payment.origenCobro === 'NEGOCIO' ? 'Caja del negocio' : 'Domicilio del cliente',
                  saldoInicial: initialBalance,
                  saldoAnterior,
                  saldoPendiente: Math.max(0, saldoAnterior - amount),
                  capitalPrestamo: Number(loan.montoTotal || 0),
                  interesTotal: Number(loan.montoInteresTotal ?? loan.totalInteres ?? 0),
                  numeroPagos: Number(loan.numeroCuotas || installments.length || 1),
                  cobrador: user?.displayName || user?.usersmall || user?.email || 'COBRADOR',
                  hora: this.receiptTime(payment.inicio || payment.fechaHoraPago || payment.createdAt || payment.created_at),
                  empresaId: companyId,
                });
                paymentsByUser.set(userId, payments);
              }
              paidBefore += amount;
            }
          }
          this.users = users.map((user: any) => ({ ...user, printer: printersByUser.get(Number(user.id)) || null, cobros: (paymentsByUser.get(Number(user.id)) || []).sort((a, b) => String(b.fechaPago).localeCompare(String(a.fechaPago))) }))
            .sort((a: any, b: any) => String(a.displayName || a.usersmall || a.email || '').localeCompare(String(b.displayName || b.usersmall || b.email || ''), 'es'));
          this.loading = false;
        },
        error: error => { console.error('Error al cargar cobradores:', error); this.error = 'No se pudieron cargar los cobradores. Intenta actualizar.'; this.loading = false; }
      });
      onCleanup(() => subscription.unsubscribe());
    });
  }

  refresh(): void { this.refreshVersion.update(value => value + 1); }
  onGridReady(event: any): void { this.gridApi = event?.api || null; }

  get hasPrinterPermission(): boolean {
    const permissions: any = this.authService.getUserPermissions();
    return permissions?.cobranzas?.children?.eqimp?.active === true;
  }

  printerLabel(user: any): string {
    if (!this.hasPrinterPermission) return 'Sin acceso';
    const printer: CobranzaImpresoraAsignada | null = user?.printer || null;
    const localName = this.localPrinter.getAssignedPrinterName(this.companyId, Number(user?.id));
    return localName ? `${printer ? `${printer.manufacturer} ${printer.model} · ` : ''}${localName}` : (printer ? `${printer.manufacturer} ${printer.model} · sin impresora física` : 'Sin impresora asignada');
  }

  openCollectorHistory(user: any): void { if (user?.cobros?.length) this.historyCollector = user; }
  closeCollectorHistory(): void { this.historyCollector = null; }
  collectorName(user: any): string { return user?.displayName || user?.usersmall || user?.email || `Cobrador #${user?.id || ''}`; }
  get historyTotal(): number { return (this.historyCollector?.cobros || []).reduce((sum: number, payment: any) => sum + Number(payment.monto || 0), 0); }
  paymentDateLabel(value: any): string {
    const date = this.paymentDate(value);
    return date ? new Date(`${date}T00:00:00`).toLocaleDateString('es-MX') : '—';
  }

  async sendHistoryTicket(payment: any, destination: 'preview' | 'printer'): Promise<void> {
    try {
      await this.ticketService.printCobranza({
        id: Number(payment.id), fecha: payment.fechaPago, hora: payment.hora, monto: Number(payment.monto || 0),
        saldoInicial: Number(payment.saldoInicial || 0), saldoAnterior: Number(payment.saldoAnterior || 0),
        saldoPendiente: Number(payment.saldoPendiente || 0), tipoPago: payment.tipoPago || 'Pago',
        cliente: payment.cliente || 'Cliente', prestamo: Number(payment.prestamo || 0),
        capitalPrestamo: Number(payment.capitalPrestamo || 0), interesTotal: Number(payment.interesTotal || 0),
        cuota: Number(payment.cuota || 0), numeroPagos: Number(payment.numeroPagos || 1),
        cobrador: payment.cobrador || 'COBRADOR', empresaId: Number(payment.empresaId || 0),
      }, destination, Number(payment.idUsuarioCobrador || this.historyCollector?.id || 0));
    } catch (error: any) {
      console.error(destination === 'printer' ? 'No se pudo enviar el ticket de Cobranza a impresión:' : 'No se pudo preparar el comprobante de Cobranza:', error);
      alerts.basicAlert(destination === 'printer' ? 'No se pudo imprimir' : 'No se pudo abrir', destination === 'printer' ? (error?.message || 'Verifica QZ Tray y la impresora asignada.') : 'No se pudo preparar la vista previa del ticket PDF.', 'error');
    }
  }

  private receiptTime(value: any): string {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('es-MX', { hour12: false });
  }

  openPrinterForm(user: any): void {
    if (!this.hasPrinterPermission || this.assigningCollectorId !== null) return;
    this.printerFormUser = user;
    this.printerFormModelId = Number(user?.printer?.modelId || 0);
    this.printerFormName = this.localPrinter.getAssignedPrinterName(this.companyId, Number(user?.id)) || '';
    this.localPrinterError = '';
    this.loadLocalPrinters();
  }

  closePrinterForm(): void {
    if (this.assigningCollectorId !== null) return;
    this.printerFormUser = null;
  }

  async loadLocalPrinters(): Promise<void> {
    this.loadingLocalPrinters = true;
    this.localPrinterError = '';
    try {
      this.localPrinters = await this.localPrinter.listPrinters();
      if (this.printerFormName && !this.localPrinters.includes(this.printerFormName)) {
        this.localPrinterError = `La impresora guardada (${this.printerFormName}) no está instalada en esta PC.`;
      }
    } catch (error: any) {
      this.localPrinters = [];
      this.localPrinterError = error?.message || 'No se pudieron consultar las impresoras. Revisa QZ Tray.';
    } finally {
      this.loadingLocalPrinters = false;
    }
  }

  savePrinterForm(): void {
    const user = this.printerFormUser;
    const collectorUserId = Number(user?.id);
    const modelId = Number(this.printerFormModelId);
    const localPrinterName = this.printerFormName;
    if (!this.hasPrinterPermission || !collectorUserId || !modelId || !localPrinterName || !this.localPrinters.includes(localPrinterName) || !this.companyId || this.assigningCollectorId !== null) return;
    const finishSave = (assignment: CobranzaImpresoraAsignada) => {
        try {
          this.localPrinter.saveAssignedPrinterName(this.companyId, collectorUserId, localPrinterName);
        } catch (error) {
          this.assigningCollectorId = null;
          alerts.basicAlert('No se pudo guardar', 'Esta PC no permitió guardar la impresora. Revisa el almacenamiento del navegador.', 'error');
          return;
        }
        const model = this.printerModels.find(item => Number(item.id) === modelId);
        const savedAssignment: CobranzaImpresoraAsignada = {
          ...assignment,
          collectorUserId,
          modelId,
          manufacturer: assignment?.manufacturer || model?.fabricante || '',
          model: assignment?.model || model?.modelo || '',
        };
        this.users = this.users.map(row => Number(row.id) === collectorUserId ? { ...row, printer: savedAssignment } : row);
        this.assigningCollectorId = null;
        this.printerFormUser = null;
        this.gridApi?.refreshCells({ force: true });
        alerts.basicAlert('Impresora guardada', `Los tickets de ${this.collectorName(user)} irán a ${localPrinterName}.`, 'success');
    };
    this.assigningCollectorId = collectorUserId;
    if (Number(user?.printer?.modelId) === modelId) {
      finishSave(user.printer);
      return;
    }
    this.printersService.assignEquipment(this.companyId, collectorUserId, modelId).subscribe({
      next: assignment => finishSave(assignment),
      error: error => {
        console.error('No se pudo asignar el equipo al cobrador', error);
        this.assigningCollectorId = null;
        this.gridApi?.refreshCells({ force: true });
        alerts.basicAlert('No se pudo asignar', error?.error?.message || 'Revisa que el equipo siga activo e inténtalo otra vez.', 'error');
      }
    });
  }

  private localDate(value: Date): string {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  }

  private paymentDate(value: any): string {
    const raw = String(value || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
    return match ? `${match[3]}-${match[2]}-${match[1]}` : '';
  }

  async printReport(): Promise<void> {
    if (this.loading || this.printingPdf || this.error || !this.users.length) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(this.desde) || !/^\d{4}-\d{2}-\d{2}$/.test(this.hasta) || this.desde > this.hasta) {
      alerts.basicAlert('Período inválido', 'Selecciona una fecha inicial y final válidas.', 'warning');
      return;
    }
    this.printingPdf = true;
    try {
      const companyId = Number(this.signalsService.getRootSelectedBySidebar()()) || 0;
      const response: any = await firstValueFrom(this.rootService.getRootbyId(companyId));
      const root = response?.data ?? response;
      let logo: string | null = null;
      for (const url of [root?.picture, root?.picture2]) {
        if (!url) continue;
        const image = await this.base64EncodeService.convertImageToBase64(url);
        if (/^data:image\/(png|jpeg);base64,/i.test(image)) { logo = image; break; }
      }
      if (!logo) throw new Error('No se pudo cargar el logo de la empresa.');

      const groups = this.users.map(user => ({
        name: user.displayName || user.usersmall || user.email || `Usuario #${user.id}`,
        payments: (user.cobros || []).filter((payment: any) => {
          const date = this.paymentDate(payment.fechaPago);
          return date >= this.desde && date <= this.hasta;
        })
      })).filter(group => group.payments.length);
      const money = (value: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(value);
      const date = (value: any) => this.paymentDate(value).split('-').reverse().join('/') || '—';
      const total = groups.reduce((sum, group) => sum + group.payments.reduce((amount: number, payment: any) => amount + Number(payment.monto || 0), 0), 0);
      const count = groups.reduce((sum, group) => sum + group.payments.length, 0);
      const content: any[] = [
        { columns: [{ image: logo, fit: [80, 55] }, { text: root?.name || 'Cobranza', alignment: 'center', bold: true, fontSize: 14, margin: [0, 16, 0, 0] }], margin: [0, 0, 0, 12] },
        { text: 'COBROS POR VENDEDOR', style: 'title' },
        { text: `Período: ${date(this.desde)} al ${date(this.hasta)}`, margin: [0, 0, 0, 8] },
        { columns: [{ text: `Total cobrado: ${money(total)}`, bold: true }, { text: `Cobros: ${count}   Vendedores: ${groups.length}`, alignment: 'right', bold: true }], margin: [0, 0, 0, 12] }
      ];
      for (const group of groups) {
        const subtotal = group.payments.reduce((sum: number, payment: any) => sum + Number(payment.monto || 0), 0);
        content.push({ text: `${group.name} · ${group.payments.length} cobros · ${money(subtotal)}`, style: 'section', keepWithNext: true });
        content.push({ table: { headerRows: 1, widths: [65, '*', 60, 42, 82, 75, 80], body: [
          [...['Fecha', 'Cliente', 'Préstamo', 'Letra', 'Tipo de pago', 'Recibido en'].map(value => ({ text: value, bold: true })), { text: 'Monto', bold: true, alignment: 'right' }],
          ...group.payments.map((payment: any) => [date(payment.fechaPago), payment.cliente || '—', String(payment.prestamo ?? ''), String(payment.cuota ?? ''), payment.tipoPago || '—', payment.origen || '—', { text: money(Number(payment.monto || 0)), alignment: 'right' }]),
          [{ text: 'Subtotal', colSpan: 6, bold: true }, {}, {}, {}, {}, {}, { text: money(subtotal), alignment: 'right', bold: true }]
        ] }, layout: 'lightHorizontalLines', fontSize: 8, margin: [0, 0, 0, 10] });
      }
      if (!groups.length) content.push({ text: 'No hay cobros registrados en el período seleccionado.', italics: true, color: '#666' });
      const pdfMake = (await import('pdfmake/build/pdfmake')).default;
      const pdfFonts = await import('pdfmake/build/vfs_fonts');
      (pdfMake as any).vfs = (pdfFonts as any).pdfMake?.vfs || (pdfFonts as any).default?.pdfMake?.vfs;
      const doc: any = {
        pageSize: 'LETTER', pageOrientation: 'landscape', pageMargins: [32, 30, 32, 34], content,
        styles: { title: { fontSize: 15, bold: true, margin: [0, 0, 0, 8] }, section: { fontSize: 11, bold: true, color: '#155795', margin: [0, 8, 0, 5] } },
        defaultStyle: { fontSize: 9 },
        footer: (page: number, pages: number) => ({ text: `Cobros por cobrador · ${page} de ${pages}`, alignment: 'center', fontSize: 8, margin: [0, 12, 0, 0] })
      };
      await this.pdfPreview.show((pdfMake as any).createPdf(doc), 'Cobros por cobrador', `cobros-por-cobrador-${this.desde}-al-${this.hasta}.pdf`);
    } catch (error) {
      console.error('No se pudo generar el reporte de cobros por cobrador:', error);
      alerts.basicAlert('Error', error instanceof Error ? error.message : 'No se pudo generar el reporte PDF.', 'error');
    } finally {
      this.printingPdf = false;
    }
  }
}
