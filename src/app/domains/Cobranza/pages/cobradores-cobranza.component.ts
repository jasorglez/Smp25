import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, ViewChild, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import * as L from 'leaflet';
import { AgGridModule, ICellRendererAngularComp } from 'ag-grid-angular';
import { ColDef } from 'ag-grid-enterprise';
import { catchError, forkJoin, of, Subscription, switchMap, throwError } from 'rxjs';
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
import { SignalrService } from 'app/services/signalr.service';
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
  template: `<button type="button" class="btn btn-sm btn-outline-primary" [attr.aria-label]="'Ver historial de ' + (user?.displayName || user?.usersmall || 'cobrador')" (click)="openHistory()"><i class="bi bi-clock-history me-1" aria-hidden="true"></i>Ver historial</button>`,
})
export class CobradorHistorialCellComponent implements ICellRendererAngularComp {
  parent: any;
  user: any;
  agInit(params: any): void { this.setParams(params); }
  refresh(params: any): boolean { this.setParams(params); return true; }
  openHistory(): void { this.parent.openCollectorHistory(this.user); }
  private setParams(params: any): void {
    this.parent = params.context?.componentParent;
    this.user = params.data;
  }
}

@Component({
  selector: 'app-cobradores-cobranza',
  standalone: true,
  imports: [CommonModule, FormsModule, AgGridModule, CobradorEquipoAsignadoCellComponent, CobradorHistorialCellComponent],
  template: `
    <section class="card border-0 shadow-sm">
      <div class="card-body p-3 p-md-4">
        <div class="d-flex align-items-center justify-content-between gap-3 flex-wrap mb-3">
          <div><small class="text-primary fw-bold">COBRANZA</small><h4 class="mb-1">Cobradores</h4><small class="text-muted">Usuarios activos registrados en esta empresa.</small></div>
          <div class="d-flex align-items-center gap-2"><span *ngIf="loading && users.length" class="small text-muted" role="status"><span class="spinner-border spinner-border-sm text-primary me-1" aria-hidden="true"></span>Actualizando</span><button class="btn btn-outline-primary btn-sm" type="button" (click)="refresh()" [disabled]="loading"><i class="bi bi-arrow-clockwise me-1"></i>Actualizar</button></div>
        </div>
        <ul class="nav nav-tabs mb-3">
          <li class="nav-item"><a class="nav-link" [class.active]="activeTab === 'lista'" href="javascript:void(0)" (click)="selectTab('lista')"><i class="bi bi-list-ul me-1"></i>Cobradores</a></li>
          <li class="nav-item"><a class="nav-link" [class.active]="activeTab === 'mapa'" href="javascript:void(0)" (click)="selectTab('mapa')"><i class="bi bi-geo-alt me-1"></i>Mapa</a></li>
        </ul>

        <ng-container *ngIf="activeTab === 'lista'">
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
        </ng-container>

        <ng-container *ngIf="activeTab === 'mapa'">
          <div class="report-toolbar row g-2 align-items-end mb-3">
            <div class="col-12 col-sm-4 col-md-3"><label class="form-label small fw-semibold mb-1" for="mapa-desde">Desde</label><input id="mapa-desde" type="date" class="form-control form-control-sm" [(ngModel)]="mapDesde"></div>
            <div class="col-12 col-sm-4 col-md-3"><label class="form-label small fw-semibold mb-1" for="mapa-hasta">Hasta</label><input id="mapa-hasta" type="date" class="form-control form-control-sm" [(ngModel)]="mapHasta"></div>
            <div class="col-12 col-sm-4 col-md-auto"><button class="btn btn-primary btn-sm w-100" type="button" (click)="loadMapLocations()" [disabled]="mapLoading"><i class="bi bi-search me-1"></i>{{ mapLoading ? 'Buscando…' : 'Buscar' }}</button></div>
            <div class="col-12"><small class="text-muted">Ubicación GPS guardada por la app al registrar el abono (solo cobros con ubicación capturada).</small></div>
          </div>
          <div *ngIf="mapError" class="alert alert-warning py-2 small" role="alert">{{ mapError }}</div>
          <div *ngIf="!mapError && !mapLoading && mapLocations.length === 0" class="alert alert-info py-2 small" role="status">
            No hay cobros con ubicación guardada en este período.
          </div>
          <div *ngIf="mapCollectorsSummary.length" class="d-flex flex-wrap gap-2 mb-2">
            <span *ngFor="let item of mapCollectorsSummary" class="badge rounded-pill" [style.backgroundColor]="item.color">
              {{ item.name }} · {{ item.count }} cobro(s) · {{ money(item.total) }}
            </span>
          </div>
          <div #mapaContainer class="mapa-cobradores" style="width:100%;height:min(60vh,560px);min-height:320px;border-radius:10px;overflow:hidden;border:1px solid #e5eaf0;"></div>
        </ng-container>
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
          <div><small class="text-primary fw-bold">COBRANZA · HISTORIAL</small><h5 id="collector-history-title" class="mb-1">{{ collectorName(historyCollector) }}</h5><small class="text-muted">{{ historyTotalCount }} abonos encontrados</small></div>
          <button type="button" class="btn-close" aria-label="Cerrar historial" (click)="closeCollectorHistory()"></button>
        </header>
        <div class="history-modal-body">
          <div class="row g-2 align-items-end mb-3">
            <div class="col-6 col-md-2"><label class="form-label small mb-1" for="history-from">Desde</label><input id="history-from" type="date" class="form-control form-control-sm" [(ngModel)]="historyFrom"></div>
            <div class="col-6 col-md-2"><label class="form-label small mb-1" for="history-to">Hasta</label><input id="history-to" type="date" class="form-control form-control-sm" [(ngModel)]="historyTo"></div>
            <div class="col-12 col-md-5"><label class="form-label small mb-1" for="history-query">Folio o cliente</label><input id="history-query" class="form-control form-control-sm" [(ngModel)]="historyQuery" (keyup.enter)="searchHistory()" placeholder="Buscar en el período"></div>
            <div class="col-12 col-md-3"><button type="button" class="btn btn-sm btn-primary w-100" (click)="searchHistory()" [disabled]="historyLoading">Buscar</button></div>
          </div>
          <div *ngIf="historyError" class="alert alert-warning py-2">{{ historyError }}</div>
          <div *ngIf="historyLoading" class="small text-muted mb-2">Cargando abonos…</div>
          <div class="history-table-wrap">
            <table class="table table-sm table-hover align-middle mb-0">
              <thead><tr><th>Fecha</th><th>Cliente</th><th>Préstamo</th><th>Letra</th><th class="text-end">Monto</th><th>Forma de pago</th><th>Comprobante</th></tr></thead>
              <tbody><tr *ngFor="let payment of historyItems">
                <td>{{ paymentDateLabel(payment.fechaPago) }}</td><td>{{ payment.cliente }}</td><td>#{{ payment.idPrestamo }}</td><td>{{ payment.numeroCuota }}</td>
                <td class="text-end fw-semibold">{{ payment.monto | currency:'MXN' }}</td><td>{{ historyPaymentTypeName(payment) }}</td>
                <td><button type="button" class="btn btn-sm btn-outline-primary" (click)="sendHistoryTicket(payment)"><i class="bi bi-file-earmark-pdf me-1"></i>Vista previa PDF</button></td>
              </tr></tbody>
            </table>
          </div>
          <p *ngIf="!historyLoading && !historyError && !historyItems.length" class="text-muted small mt-3">No hay abonos en este rango de fechas.</p>
        </div>
        <footer class="history-modal-footer"><span class="small">Página {{ historyPage }} de {{ historyPages }} · Total: {{ historyTotalAmount | currency:'MXN' }}</span><div class="d-flex gap-2"><button type="button" class="btn btn-sm btn-outline-primary" (click)="loadHistoryPage(historyPage - 1)" [disabled]="historyLoading || historyPage <= 1">Anterior</button><button type="button" class="btn btn-sm btn-outline-primary" (click)="loadHistoryPage(historyPage + 1)" [disabled]="historyLoading || historyPage >= historyPages">Siguiente</button><button type="button" class="btn btn-sm btn-outline-secondary" (click)="closeCollectorHistory()">Cerrar</button></div></footer>
      </section>
    </div>

  `,
  styles: [':host { display:block; } .card { border-radius:12px; } .report-toolbar { padding:12px; border:1px solid #dce8f5; border-radius:10px; background:#f7faff; } .grid-shell { overflow:hidden; border:1px solid #e5eaf0; border-radius:10px; } .empty-state { border:1px dashed #cbd8e6; border-radius:10px; background:#f8fbff; } .history-modal-backdrop { position:fixed; inset:0; z-index:1060; display:grid; place-items:center; padding:1rem; background:#17263b80; } .history-modal { width:min(100%, 1180px); max-height:90vh; display:flex; flex-direction:column; overflow:hidden; border-radius:14px; background:#fff; box-shadow:0 1rem 3rem #14243d40; } .history-modal-header,.history-modal-footer { display:flex; align-items:center; justify-content:space-between; gap:1rem; padding:1rem 1.25rem; border-bottom:1px solid #e8edf3; } .history-modal-footer { border-top:1px solid #e8edf3; border-bottom:0; } .history-modal-body { padding:1rem; overflow:auto; } .history-table-wrap { overflow:auto; border:1px solid #e5eaf0; border-radius:8px; } .history-table-wrap th { white-space:nowrap; background:#f5f8fc; } ::ng-deep .dot-pulse { display:block; width:14px; height:14px; border-radius:50%; border:2px solid #fff; box-shadow:0 0 0 0 currentColor; animation:dot-pulse-ring 1.6s infinite; } @keyframes dot-pulse-ring { 0% { box-shadow:0 0 0 0 rgba(0,0,0,0.4); } 70% { box-shadow:0 0 0 9px rgba(0,0,0,0); } 100% { box-shadow:0 0 0 0 rgba(0,0,0,0); } }']
})
export class CobradoresCobranzaComponent implements OnDestroy {
  @ViewChild('mapaContainer') mapaContainer?: ElementRef;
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
  private signalrService = inject(SignalrService);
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
  historyFrom = this.localDate(new Date(Date.now() - 30 * 86400000));
  historyTo = this.localDate(new Date());
  historyQuery = '';
  historyPage = 1;
  historyTotalCount = 0;
  historyTotalAmount = 0;
  historyItems: any[] = [];
  historyPaymentTypes = new Map<number, string>();
  historyLoading = false;
  historyError = '';
  get historyPages(): number { return Math.max(1, Math.ceil(this.historyTotalCount / 25)); }
  activeTab: 'lista' | 'mapa' = 'lista';
  mapDesde = this.localDate(new Date(Date.now() - 6 * 86400000));
  mapHasta = this.localDate(new Date());
  mapLoading = false;
  mapError = '';
  mapLocations: any[] = [];
  private leafletMap: L.Map | null = null;
  private mapMarkers: L.CircleMarker[] = [];
  private livePositionMarkers = new Map<number, L.Marker>();
  private livePositions = new Map<number, { lat: number; lng: number; updatedUtc: string }>();
  private trailLine: L.Polyline | null = null;
  private cobradorPosicionSub?: Subscription;
  private readonly collectorColors = ['#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed', '#0891b2', '#be185d', '#4b5563'];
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
    { headerName: 'Total cobrado', field: 'totalCobrado', valueFormatter: params => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(params.value || 0)), minWidth: 150 }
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
        summary: this.customersService.getCollectorPaymentSummary(companyId),
        paymentTypes: this.catalogsService.getCatalogsFromAdmon(companyId, 'COBRO_PAGO').pipe(catchError(() => of([]))),
        printers: canManagePrinters ? this.printersService.getAssignments(companyId).pipe(catchError(error => { this.printerAccessError = true; console.warn('No se pudieron consultar terminales de Cobranza', error); return of([]); })) : of([]),
        models: canManagePrinters ? this.equiposService.getByCompany(companyId).pipe(catchError(error => { this.printerAccessError = true; console.warn('No se pudieron consultar modelos de impresión', error); return of([]); })) : of([])
      }).pipe(
        switchMap(({ users, summary, paymentTypes, printers, models }: any) => users?.status === false || !Array.isArray(summary)
          ? throwError(() => new Error('No se pudo consultar la lista de usuarios y cobros de la empresa.'))
          : of({ users: Array.isArray(users?.data) ? users.data : [], summary, paymentTypes, printers, models }))
      ).subscribe({
        next: ({ users, summary, paymentTypes, printers, models }) => {
          this.printerModels = (models || []).filter((model: CobranzaEquipo) => model.active && model.permiteImpresion);
          const printersByUser = new Map<number, CobranzaImpresoraAsignada>((printers || []).map((printer: CobranzaImpresoraAsignada) => [Number(printer.collectorUserId), printer]));
          const paymentTypeNames = new Map<number, string>((paymentTypes || []).map((type: any) => [Number(type.id), type.description]));
          this.historyPaymentTypes = paymentTypeNames;
          const summaryByUser = new Map<number, any>((summary || []).map((item: any) => [Number(item.collectorUserId), item]));
          this.users = users.map((user: any) => ({ ...user, printer: printersByUser.get(Number(user.id)) || null, totalCobrado: Number(summaryByUser.get(Number(user.id))?.totalAmount || 0), numCobros: Number(summaryByUser.get(Number(user.id))?.count || 0) }))
            .sort((a: any, b: any) => String(a.displayName || a.usersmall || a.email || '').localeCompare(String(b.displayName || b.usersmall || b.email || ''), 'es'));
          this.loading = false;
        },
        error: error => { console.error('Error al cargar cobradores:', error); this.error = 'No se pudieron cargar los cobradores. Intenta actualizar.'; this.loading = false; }
      });
      onCleanup(() => subscription.unsubscribe());
    });

    this.cobradorPosicionSub = this.signalrService.cobradorPosicion$.subscribe(event => {
      if (!event || Number(event.companyId) !== this.companyId) return;
      this.livePositions.set(Number(event.collectorId), { lat: Number(event.latitud), lng: Number(event.longitud), updatedUtc: event.capturedAtUtc });
      if (this.activeTab === 'mapa') this.renderLiveMarkers();
    });
  }

  refresh(): void { this.refreshVersion.update(value => value + 1); }
  onGridReady(event: any): void { this.gridApi = event?.api || null; }

  ngOnDestroy(): void {
    this.leafletMap?.remove();
    this.cobradorPosicionSub?.unsubscribe();
  }

  selectTab(tab: 'lista' | 'mapa'): void {
    this.activeTab = tab;
    if (tab !== 'mapa') {
      // El contenedor del mapa vive detras de un *ngIf: Angular lo destruye al salir de
      // esta pestana, asi que hay que tirar tambien la instancia de Leaflet (si no, la
      // siguiente vez que se entra queda "pegada" a un <div> que ya no existe y se ve en blanco).
      this.leafletMap?.remove();
      this.leafletMap = null;
      this.mapMarkers = [];
      this.livePositionMarkers.clear();
      this.trailLine = null;
      return;
    }
    setTimeout(() => {
      this.initMapIfNeeded();
      if (!this.mapLocations.length && !this.mapLoading) this.loadMapLocations();
      this.loadCurrentPositions();
    });
  }

  /** Carga una sola vez la última posición conocida de cada cobrador; de ahí en adelante
   * se actualiza sola con los pings en vivo que llegan por SignalR. */
  loadCurrentPositions(): void {
    if (!this.companyId) return;
    this.customersService.getCollectorCurrentPositions(this.companyId).subscribe({
      next: items => {
        for (const item of items || []) {
          this.livePositions.set(Number(item.collectorUserId), { lat: Number(item.latitud), lng: Number(item.longitud), updatedUtc: item.actualizadoUtc });
        }
        this.renderLiveMarkers();
      },
      error: error => console.error('No se pudo consultar la posición en vivo de los cobradores:', error)
    });
  }

  private liveMarkerIcon(color: string): L.DivIcon {
    return L.divIcon({
      className: 'cobrador-posicion-vivo',
      html: `<span class="dot-pulse" style="background:${color}"></span>`,
      iconSize: [16, 16], iconAnchor: [8, 8],
    });
  }

  private minutesAgo(isoUtc: string): number {
    const ms = Date.now() - new Date(isoUtc.endsWith('Z') ? isoUtc : `${isoUtc}Z`).getTime();
    return Math.max(0, Math.round(ms / 60000));
  }

  private renderLiveMarkers(): void {
    if (!this.leafletMap) return;
    // Si el rango de fechas no trajo abonos con ubicacion, el mapa se queda centrado en todo
    // el pais; con posiciones en vivo (que no dependen del rango) igual conviene acercarse a
    // donde esta el cobrador, en vez de dejarlo invisible fuera de la vista inicial.
    const shouldFitToLive = this.mapMarkers.length === 0 && this.livePositionMarkers.size === 0 && this.livePositions.size > 0;
    for (const [collectorUserId, position] of this.livePositions) {
      const color = this.collectorColor(collectorUserId);
      const minutes = this.minutesAgo(position.updatedUtc);
      const popup = `<b>${this.collectorNameById(collectorUserId)}</b><br>En vivo · hace ${minutes < 1 ? 'instantes' : minutes + ' min'}`
        + `<br><a href="javascript:void(0)" data-collector="${collectorUserId}" class="ver-recorrido">Ver recorrido reciente</a>`;
      const existing = this.livePositionMarkers.get(collectorUserId);
      if (existing) {
        existing.setLatLng([position.lat, position.lng]);
        existing.setIcon(this.liveMarkerIcon(color));
        existing.setPopupContent(popup);
      } else {
        const marker = L.marker([position.lat, position.lng], { icon: this.liveMarkerIcon(color), zIndexOffset: 1000 })
          .addTo(this.leafletMap)
          .bindPopup(popup);
        marker.on('popupopen', () => {
          document.querySelector(`.ver-recorrido[data-collector="${collectorUserId}"]`)
            ?.addEventListener('click', () => this.showTrail(collectorUserId), { once: true });
        });
        this.livePositionMarkers.set(collectorUserId, marker);
      }
    }
    if (shouldFitToLive) {
      const bounds = [...this.livePositions.values()].map(position => [position.lat, position.lng] as L.LatLngExpression);
      this.leafletMap.fitBounds(bounds as any, { padding: [50, 50], maxZoom: 14 });
    }
  }

  /** Dibuja el recorrido reciente (ultimas ~48h) de un cobrador como una linea sobre el mapa. */
  showTrail(collectorUserId: number): void {
    if (!this.companyId || !this.leafletMap) return;
    this.customersService.getCollectorTrail(this.companyId, collectorUserId).subscribe({
      next: points => {
        this.trailLine?.remove();
        const latLngs = (points || []).map(item => [Number(item.latitud), Number(item.longitud)] as [number, number]);
        if (!latLngs.length) return;
        this.trailLine = L.polyline(latLngs, { color: this.collectorColor(collectorUserId), weight: 3, opacity: 0.7, dashArray: '6,6' }).addTo(this.leafletMap!);
        this.leafletMap!.fitBounds(this.trailLine.getBounds(), { padding: [30, 30], maxZoom: 15 });
      },
      error: error => console.error('No se pudo consultar el recorrido del cobrador:', error)
    });
  }

  private initMapIfNeeded(): void {
    if (this.leafletMap || !this.mapaContainer) return;
    this.leafletMap = L.map(this.mapaContainer.nativeElement, { zoomControl: true }).setView([23.6345, -102.5528], 5);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(this.leafletMap);
    this.renderMapMarkers();
    setTimeout(() => this.leafletMap?.invalidateSize(), 50);
  }

  loadMapLocations(): void {
    if (!this.companyId) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(this.mapDesde) || !/^\d{4}-\d{2}-\d{2}$/.test(this.mapHasta) || this.mapDesde > this.mapHasta) {
      this.mapError = 'Selecciona un rango de fechas válido.';
      return;
    }
    this.mapLoading = true;
    this.mapError = '';
    this.customersService.getCollectorPaymentLocations(this.companyId, this.mapDesde, this.mapHasta).subscribe({
      next: items => {
        this.mapLocations = items || [];
        this.mapLoading = false;
        this.initMapIfNeeded();
        this.renderMapMarkers();
      },
      error: error => {
        console.error('No se pudieron consultar las ubicaciones de cobranza:', error);
        this.mapError = 'No se pudieron consultar las ubicaciones. Intenta otra vez.';
        this.mapLoading = false;
      }
    });
  }

  // Junta los cobradores de los abonos del rango Y los que solo tienen posicion en vivo
  // (sin abonos en este rango): si no se incluyen estos ultimos, un cobrador sin abonos
  // cae por default al indice 0 y se ve con el mismo color que el primer cobrador de la lista.
  private collectorIds(): number[] {
    const ids = new Set(this.mapLocations.map(item => Number(item.collectorUserId)));
    for (const id of this.livePositions.keys()) ids.add(id);
    return [...ids].sort((a, b) => a - b);
  }

  collectorColor(collectorUserId: number): string {
    const ids = this.collectorIds();
    const index = ids.indexOf(Number(collectorUserId));
    return this.collectorColors[(index < 0 ? 0 : index) % this.collectorColors.length];
  }

  collectorNameById(collectorUserId: number): string {
    const user = this.users.find(item => Number(item.id) === Number(collectorUserId));
    return user ? this.collectorName(user) : `Cobrador #${collectorUserId}`;
  }

  get mapCollectorsSummary(): { id: number; name: string; color: string; count: number; total: number }[] {
    const totals = new Map<number, { count: number; total: number }>();
    for (const item of this.mapLocations) {
      const id = Number(item.collectorUserId);
      const current = totals.get(id) || { count: 0, total: 0 };
      current.count++;
      current.total += Number(item.monto || 0);
      totals.set(id, current);
    }
    return [...totals.entries()].sort((a, b) => a[0] - b[0])
      .map(([id, value]) => ({ id, name: this.collectorNameById(id), color: this.collectorColor(id), count: value.count, total: value.total }));
  }

  money(value: number): string {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(value || 0));
  }

  private renderMapMarkers(): void {
    if (!this.leafletMap) return;
    this.mapMarkers.forEach(marker => marker.remove());
    this.mapMarkers = [];
    const bounds: L.LatLngExpression[] = [];
    for (const item of this.mapLocations) {
      const lat = Number(item.latitud);
      const lng = Number(item.longitud);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const color = this.collectorColor(Number(item.collectorUserId));
      const marker = L.circleMarker([lat, lng], { radius: 8, color, fillColor: color, fillOpacity: 0.85, weight: 2 })
        .addTo(this.leafletMap)
        .bindPopup(`<b>${this.collectorNameById(item.collectorUserId)}</b><br>${item.customerName || 'Cliente'}`
          + `<br>${this.money(item.monto)} · ${this.paymentDateLabel(item.fechaPago)}`
          + `<br>${item.origenCobro === 'NEGOCIO' ? 'Caja del negocio' : 'Domicilio del cliente'}`);
      this.mapMarkers.push(marker);
      bounds.push([lat, lng]);
    }
    if (bounds.length) this.leafletMap.fitBounds(bounds as any, { padding: [30, 30], maxZoom: 15 });
  }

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

  openCollectorHistory(user: any): void {
    this.historyCollector = user;
    this.historyQuery = '';
    this.historyFrom = this.localDate(new Date(Date.now() - 30 * 86400000));
    this.historyTo = this.localDate(new Date());
    this.searchHistory();
  }
  closeCollectorHistory(): void { this.historyCollector = null; }
  collectorName(user: any): string { return user?.displayName || user?.usersmall || user?.email || `Cobrador #${user?.id || ''}`; }
  searchHistory(): void { this.loadHistoryPage(1); }
  async loadHistoryPage(page: number): Promise<void> {
    if (!this.historyCollector || this.historyLoading || page < 1 || !this.historyFrom || !this.historyTo) return;
    if (this.historyFrom > this.historyTo) { this.historyError = 'La fecha inicial no puede ser posterior a la final.'; return; }
    this.historyLoading = true;
    this.historyError = '';
    try {
      const result = await firstValueFrom(this.customersService.getCollectorPaymentHistory(
        this.companyId, Number(this.historyCollector.id), this.historyFrom, this.historyTo, this.historyQuery.trim(), page));
      this.historyItems = result.items || [];
      this.historyTotalCount = Number(result.total || 0);
      this.historyTotalAmount = Number(result.totalAmount || 0);
      this.historyPage = page;
    } catch (error) {
      console.error('No se pudo consultar el historial del cobrador:', error);
      this.historyError = 'No se pudo consultar el historial. Intenta otra vez.';
    } finally { this.historyLoading = false; }
  }
  paymentDateLabel(value: any): string {
    const date = this.paymentDate(value);
    return date ? new Date(`${date}T00:00:00`).toLocaleDateString('es-MX') : '—';
  }
  historyPaymentTypeName(payment: any): string { return this.historyPaymentTypes.get(Number(payment.idTipoPago)) || 'Pago'; }

  async sendHistoryTicket(payment: any): Promise<void> {
    try {
      const loans = await firstValueFrom(this.customersService.getCobranzaLoans(Number(payment.idCustomer)));
      const loan = (loans || []).find((item: any) => Number(item.id) === Number(payment.idPrestamo));
      if (!loan) throw new Error('No se encontró el préstamo de este abono.');
      const installments = loan.cuotas || [];
      const payments = installments.flatMap((item: any) => item.abonos || []).filter((item: any) => item.active !== false)
        .sort((a: any, b: any) => String(a.fechaPago || '').localeCompare(String(b.fechaPago || ''))
          || String(a.inicio || '').localeCompare(String(b.inicio || '')) || Number(a.id) - Number(b.id));
      const index = payments.findIndex((item: any) => Number(item.id) === Number(payment.id));
      if (index < 0) throw new Error('No se encontró el abono en el préstamo.');
      const saldoInicial = installments.reduce((sum: number, item: any) => sum + Number(item.montoProgramado || 0), 0);
      const saldoAnterior = Math.max(0, saldoInicial - payments.slice(0, index).reduce((sum: number, item: any) => sum + Number(item.monto || 0), 0));
      await this.ticketService.printCobranza({
        id: Number(payment.id), fecha: payment.fechaPago, hora: this.receiptTime(payment.inicio), monto: Number(payment.monto || 0),
        saldoInicial, saldoAnterior,
        saldoPendiente: Math.max(0, saldoAnterior - Number(payment.monto || 0)), tipoPago: this.historyPaymentTypeName(payment),
        cliente: payment.cliente || 'Cliente', prestamo: Number(payment.idPrestamo || 0),
        capitalPrestamo: Number(loan.montoTotal || 0), interesTotal: Number(loan.montoInteresTotal || 0),
        cuota: Number(payment.numeroCuota || 0), numeroPagos: Number(loan.numeroCuotas || installments.length || 1),
        cobrador: this.collectorName(this.historyCollector), empresaId: this.companyId,
      });
    } catch (error: any) {
      console.error('No se pudo preparar el comprobante de Cobranza:', error);
      alerts.basicAlert('No se pudo abrir', error?.message || 'No se pudo preparar la vista previa del ticket PDF.', 'error');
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

      const groups: { name: string; payments: any[] }[] = [];
      for (const user of this.users.filter(item => item.numCobros > 0)) {
        const payments: any[] = [];
        let page = 1;
        let total = 0;
        do {
          const result = await firstValueFrom(this.customersService.getCollectorPaymentHistory(
            companyId, Number(user.id), this.desde, this.hasta, '', page, 50));
          total = Number(result.total || 0);
          if (!result.items?.length && payments.length < total) throw new Error('No se pudieron cargar todos los cobros del reporte.');
          payments.push(...(result.items || []).map(item => ({
            ...item, prestamo: item.idPrestamo, cuota: item.numeroCuota,
            tipoPago: this.historyPaymentTypeName(item),
            origen: item.origenCobro === 'NEGOCIO' ? 'Caja del negocio' : 'Domicilio del cliente'
          })));
          page++;
        } while (payments.length < total);
        if (payments.length) groups.push({ name: this.collectorName(user), payments });
      }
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
