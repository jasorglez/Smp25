import { CommonModule } from '@angular/common';
import { Component, OnInit, OnDestroy, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AgGridModule } from 'ag-grid-angular';
import { TranslateModule } from '@ngx-translate/core';
import { ColDef, GridApi, GridReadyEvent, SelectionChangedEvent } from 'ag-grid-enterprise';
import { catchError, forkJoin, map, of } from 'rxjs';
import { alerts } from 'app/helpers/alerts';
import { injectWorkOrderTranslator } from '../work-order-i18n';
import {
  LogbookPresentationResponse,
  OtDayCount,
  OtSearchRequest,
  OtSearchResponse,
  OtService
} from 'app/services/ot.service';

type ContentTab = 'photos' | 'personal' | 'material' | 'equipment';
const CONTENT_TYPES: Record<ContentTab, string> = {
  photos: 'Photo',
  personal: 'PERSONAL',
  material: 'MATERIAL',
  equipment: 'EQUIPMENT'
};

@Component({
  selector: 'app-busquedas-ot',
  standalone: true,
  imports: [CommonModule, FormsModule, AgGridModule, TranslateModule],
  templateUrl: './busquedas-ot.component.html',
  styleUrl: './busquedas-ot.component.scss'
})
export class BusquedasOtComponent implements OnInit, OnDestroy {
  private readonly t = injectWorkOrderTranslator();
  private otService = inject(OtService);
  private router = inject(Router);
  private gridApi: GridApi | null = null;

  cdc = '';
  otNumber = '';
  area = '';
  cuadrilla = '';
  status = '';
  closedWeb = '';
  closedApp = '';
  hasPhotos = '';
  hasPersonal = '';
  hasMaterial = '';
  hasEquipment = '';
  dateFrom = '';
  dateTo = '';
  pageSize = 25;
  currentPage = 1;
  totalRecords = 0;
  totalPages = 0;
  areaOptions: string[] = [];
  cuadrillaOptions: string[] = [];
  rowData: any[] = [];
  loading = false;
  loadingOptions = false;
  searched = false;
  selectedOt: any = null;
  dayCounts: OtDayCount[] = [];
  loadingDayCounts = false;
  private autoRefreshTimer: ReturnType<typeof setInterval> | null = null;
  private readonly autoRefreshIntervalMs = 30000;
  showDayCounts = false;
  dayCountsError = '';
  contentModalOpen = false;
  contentModalLoading = false;
  contentModalError = '';
  contentModalTab: ContentTab = 'photos';
  contentModalOt: any = null;
  contentModalData: Record<ContentTab, any[]> = {
    photos: [],
    personal: [],
    material: [],
    equipment: []
  };
  contentModalLoadedOtId: number | null = null;

  defaultColDef: ColDef = {
    sortable: false,
    filter: false,
    resizable: true,
    minWidth: 110
  };

  columnDefs: ColDef[] = [
    { field: 'id', headerName: this.t('grid.id'), width: 90, pinned: 'left', suppressMenu: true },
    {
      field: 'active',
      headerName: this.t('grid.status'),
      width: 120,
      pinned: 'left',
      valueFormatter: ({ value }) => value === false ? this.t('deleted') : this.t('active'),
      cellClassRules: {
        'status-deleted': ({ value }) => value === false,
        'status-active': ({ value }) => value !== false
      }
    },
    {
      colId: 'logicalDeletion',
      headerName: this.t('grid.logicalDeletion'),
      width: 145,
      valueGetter: ({ data }) => data?.active === false ? this.t('no') : this.t('yes')
    },
    {
      field: 'cuadrilla',
      headerName: this.t('grid.assignedCrew'),
      minWidth: 180,
      pinned: 'left',
      valueFormatter: ({ value }) => this.normalizeCuadrillaLabel(value) || this.t('unassigned')
    },
    {
      field: 'closed',
      headerName: this.t('grid.webClosure'),
      width: 115,
      valueFormatter: ({ value }) => value ? this.t('yes') : this.t('no'),
      cellClassRules: {
        'semaphore-good': ({ value }) => value === true,
        'semaphore-warn': ({ value }) => value === false
      }
    },
    {
      field: 'closedApp',
      headerName: this.t('grid.appClosure'),
      width: 115,
      valueFormatter: ({ value }) => value ? this.t('yes') : this.t('no'),
      cellClassRules: {
        'semaphore-good': ({ value }) => value === true,
        'semaphore-warn': ({ value }) => value === false
      }
    },
    {
      field: 'photoCount',
      headerName: this.t('grid.photos'),
      width: 105,
      valueFormatter: ({ value }) => this.formatContentCount(value),
      cellClassRules: {
        'semaphore-good': ({ value }) => Number(value) > 0,
        'semaphore-bad': ({ value }) => Number(value) <= 0
      }
    },
    {
      field: 'personalCount',
      headerName: this.t('grid.personnel'),
      width: 110,
      valueFormatter: ({ value }) => this.formatContentCount(value),
      cellClassRules: {
        'semaphore-good': ({ value }) => Number(value) > 0,
        'semaphore-bad': ({ value }) => Number(value) <= 0
      }
    },
    {
      field: 'materialCount',
      headerName: this.t('grid.material'),
      width: 110,
      valueFormatter: ({ value }) => this.formatContentCount(value),
      cellClassRules: {
        'semaphore-good': ({ value }) => Number(value) > 0,
        'semaphore-bad': ({ value }) => Number(value) <= 0
      }
    },
    {
      field: 'equipmentCount',
      headerName: this.t('grid.equipment'),
      width: 110,
      valueFormatter: ({ value }) => this.formatContentCount(value),
      cellClassRules: {
        'semaphore-good': ({ value }) => Number(value) > 0,
        'semaphore-bad': ({ value }) => Number(value) <= 0
      }
    },
    { field: 'cdc', headerName: this.t('grid.cdc'), width: 130, pinned: 'left' },
    { field: 'otNumber', headerName: this.t('grid.otNumber'), width: 150, pinned: 'left' },
    { field: 'area', headerName: this.t('grid.area'), width: 140 },
    { field: 'idProject', headerName: this.t('grid.projectId'), width: 125 },
    { field: 'cuentaHoja', headerName: this.t('grid.sheet'), width: 100 },
    { field: 'description', headerName: this.t('grid.description'), minWidth: 260, flex: 1 },
    { field: 'assignedTo', headerName: this.t('grid.assignedTo'), minWidth: 170 },
    { field: 'nameConsumer', headerName: this.t('grid.user'), minWidth: 190 },
    { field: 'propertyNumber', headerName: this.t('grid.accountProperty'), minWidth: 140 },
    { field: 'contractNumber', headerName: this.t('grid.contract'), minWidth: 130 },
    { field: 'phoneConsumer', headerName: this.t('grid.phone'), minWidth: 140 },
    { field: 'address', headerName: this.t('grid.address'), minWidth: 220 },
    { field: 'addressNumber', headerName: this.t('grid.number'), width: 110 },
    { field: 'neighborhood', headerName: this.t('grid.neighborhood'), minWidth: 180 },
    { field: 'chargePhase', headerName: this.t('grid.phase'), width: 120 },
    { field: 'hydrometerNumber', headerName: this.t('grid.meter'), minWidth: 140 },
    { field: 'period', headerName: this.t('grid.period'), width: 120 },
    { field: 'lastActivity', headerName: this.t('grid.lastActivity'), minWidth: 175, valueFormatter: ({ value }) => this.formatDate(value) },
    { field: 'observations', headerName: this.t('grid.observations'), minWidth: 240 },
    { field: 'results', headerName: this.t('grid.results'), minWidth: 240 },
    { field: 'registerDate', headerName: this.t('grid.registerDate'), minWidth: 175, valueFormatter: ({ value }) => this.formatDate(value) },
    { field: 'closedAt', headerName: this.t('grid.closedAt'), minWidth: 175, valueFormatter: ({ value }) => this.formatDate(value) }
  ];

  gridOptions = {
    animateRows: true,
    rowSelection: 'single' as const,
    rowClassRules: {
      'deleted-row': ({ data }) => data?.active === false
    }
  };

  ngOnInit(): void {
    this.loadSearchOptions();
  }

  ngOnDestroy(): void {
    this.stopAutoRefresh();
  }

  // Mientras la vista quede abierta con una búsqueda activa, se refresca sola cada
  // 30s (ej. si en otra pestaña se reagenda una OT, aquí se ve sin tener que buscar de nuevo).
  private startAutoRefresh(): void {
    if (this.autoRefreshTimer) return;
    this.autoRefreshTimer = setInterval(() => {
      if (this.searched && !this.loading) this.search(this.currentPage || 1);
    }, this.autoRefreshIntervalMs);
  }

  private stopAutoRefresh(): void {
    if (this.autoRefreshTimer) {
      clearInterval(this.autoRefreshTimer);
      this.autoRefreshTimer = null;
    }
  }

  private buildSearchRequest(): OtSearchRequest {
    return {
      cdc: this.cdc.trim(),
      otNumber: this.otNumber.trim(),
      area: this.area.trim(),
      cuadrilla: this.cuadrilla.trim(),
      status: this.status,
      closedWeb: this.closedWeb,
      closedApp: this.closedApp,
      hasPhotos: this.hasPhotos,
      hasPersonal: this.hasPersonal,
      hasMaterial: this.hasMaterial,
      hasEquipment: this.hasEquipment,
      dateFrom: this.dateFrom,
      dateTo: this.dateTo,
      page: this.currentPage,
      pageSize: this.pageSize
    };
  }

  search(page = 1): void {
    this.currentPage = page;
    this.loading = true;
    this.gridApi?.showLoadingOverlay();
    const request = this.buildSearchRequest();

    if (page === 1) {
      this.loadDayCounts(request);
    }

    this.otService.searchOt(request).subscribe({
      next: (data) => {
        const response = data as OtSearchResponse | any[];
        if (Array.isArray(response)) {
          this.rowData = response.map((row: any) => ({
            ...row,
            cuadrilla: this.normalizeCuadrillaLabel(row?.cuadrilla)
          }));
          this.totalRecords = response.length;
          this.totalPages = response.length > 0 ? 1 : 0;
          this.currentPage = response.length > 0 ? 1 : 0;
        } else {
          this.rowData = Array.isArray(response?.data)
            ? response.data.map((row: any) => ({
              ...row,
              cuadrilla: this.normalizeCuadrillaLabel(row?.cuadrilla)
            }))
            : [];
          this.totalRecords = Number(response?.total) || 0;
          this.totalPages = Number(response?.totalPages) || 0;
          this.currentPage = Number(response?.page) || this.currentPage;
          this.pageSize = Number(response?.pageSize) || this.pageSize;
        }
        this.selectedOt = this.rowData.length === 1 ? this.rowData[0] : null;
        this.searched = true;
        this.loading = false;
        this.startAutoRefresh();
        this.gridApi?.hideOverlay();
        if (!this.rowData.length) {
          this.gridApi?.showNoRowsOverlay();
          this.closeContentModal();
        }
      },
      error: (error) => {
        this.rowData = [];
        this.searched = true;
        this.loading = false;
        this.gridApi?.showNoRowsOverlay();
        const message = error?.error?.message || error?.error?.Message || error?.message
          || 'No fue posible consultar las órdenes de trabajo.';
        alerts.basicAlert(this.t('alerts.searchErrorTitle'), message, 'error');
      }
    });
  }

  private loadDayCounts(request: OtSearchRequest): void {
    this.loadingDayCounts = true;
    this.dayCountsError = '';
    this.otService.getOtCountByDay(request).subscribe({
      next: (counts) => {
        this.dayCounts = Array.isArray(counts) ? counts : [];
        this.loadingDayCounts = false;
      },
      error: (error) => {
        this.dayCounts = [];
        this.loadingDayCounts = false;
        this.dayCountsError = error?.status === 404
          ? this.t('alerts.dayCountsNotAvailable')
          : (error?.error?.message || error?.error?.Message || this.t('alerts.dayCountsLoadFailed'));
      }
    });
  }

  get dayCountsTotal(): number {
    return this.dayCounts.reduce((sum, item) => sum + (Number(item.count) || 0), 0);
  }

  toggleDayCounts(): void {
    this.showDayCounts = !this.showDayCounts;
  }

  formatDayCountDate(value: string | null): string {
    if (!value) return this.t('grid.noDate') || 'Sin fecha';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString('es-MX');
  }

  onPrimarySearchChanged(field: 'cdc' | 'otNumber' | 'area', value: string): void {
    const text = value ?? '';

    if (field === 'cdc') {
      this.cdc = text;
      if (text.trim()) {
        this.otNumber = '';
        this.area = '';
      }
      return;
    }

    if (field === 'otNumber') {
      this.otNumber = text;
      if (text.trim()) {
        this.cdc = '';
        this.area = '';
      }
      return;
    }

    this.area = text;
    if (text.trim()) {
      this.cdc = '';
      this.otNumber = '';
    }
  }

  onCuadrillaChanged(value: string): void {
    this.cuadrilla = value ?? '';
    if (this.cuadrilla.trim()) {
      this.cdc = '';
      this.otNumber = '';
    }
  }

  clear(): void {
    this.cdc = '';
    this.otNumber = '';
    this.area = '';
    this.cuadrilla = '';
    this.status = '';
    this.closedWeb = '';
    this.closedApp = '';
    this.hasPhotos = '';
    this.hasPersonal = '';
    this.hasMaterial = '';
    this.hasEquipment = '';
    this.dateFrom = '';
    this.dateTo = '';
    this.pageSize = 25;
    this.currentPage = 1;
    this.totalRecords = 0;
    this.totalPages = 0;
    this.rowData = [];
    this.selectedOt = null;
    this.dayCounts = [];
    this.dayCountsError = '';
    this.closeContentModal();
    this.contentModalLoadedOtId = null;
    this.contentModalError = '';
    this.searched = false;
    this.stopAutoRefresh();
    this.gridApi?.hideOverlay();
    this.gridApi?.showNoRowsOverlay();
  }

  private loadSearchOptions(): void {
    this.loadingOptions = true;
    this.otService.getOtSearchOptions().subscribe({
      next: (response) => {
        this.areaOptions = Array.isArray(response?.areas) ? response.areas : [];
        this.cuadrillaOptions = Array.isArray(response?.cuadrillas)
          ? response.cuadrillas.map((option: string) => this.normalizeCuadrillaLabel(option))
          : [];
        this.loadingOptions = false;
      },
      error: () => {
        this.areaOptions = [];
        this.cuadrillaOptions = [];
        this.loadingOptions = false;
      }
    });
  }

  onGridReady(event: GridReadyEvent): void {
    this.gridApi = event.api;
    this.gridApi.sizeColumnsToFit();
  }

  onSelectionChanged(event: SelectionChangedEvent): void {
    this.selectedOt = event.api.getSelectedRows()[0] || null;
  }

  previousPage(): void {
    if (this.currentPage > 1 && !this.loading) {
      this.search(this.currentPage - 1);
    }
  }

  nextPage(): void {
    if (this.currentPage < this.totalPages && !this.loading) {
      this.search(this.currentPage + 1);
    }
  }

  refresh(): void {
    this.search(this.currentPage || 1);
  }

  exportPage(): void {
    if (!this.rowData.length) {
      alerts.basicAlert(this.t('alerts.noDataTitle'), this.t('alerts.noPageResultsToExport'), 'warning');
      return;
    }

    this.gridApi?.exportDataAsCsv({
      fileName: `busqueda-ot-pagina-${this.currentPage}.csv`
    });
  }

  openSelectedOt(): void {
    if (!this.selectedOt?.id) {
      alerts.basicAlert(this.t('alerts.noSelectionTitle'), this.t('alerts.selectOtToOpenDetails'), 'warning');
      return;
    }

    this.router.navigate(['/projects/ot/details', this.selectedOt.id]);
  }

  get pageStart(): number {
    if (!this.totalRecords || !this.rowData.length) {
      return 0;
    }
    return ((this.currentPage - 1) * this.pageSize) + 1;
  }

  get pageEnd(): number {
    if (!this.totalRecords || !this.rowData.length) {
      return 0;
    }
    return this.pageStart + this.rowData.length - 1;
  }

  get missingContentLabel(): string {
    if (!this.selectedOt) {
      return 'Sin selección';
    }

    const missing: string[] = [];
    if (!this.selectedOt.photoCount) missing.push('Fotos');
    if (!this.selectedOt.personalCount) missing.push('Personal');
    if (!this.selectedOt.materialCount) missing.push('Material');
    if (!this.selectedOt.equipmentCount) missing.push('Equipos');

    return missing.length ? `Faltan: ${missing.join(', ')}` : 'Contenido completo';
  }

  semaphoreStatusClass(value: any): string {
    return value === false ? 'semaphore-bad' : 'semaphore-good';
  }

  semaphoreClosureClass(value: any): string {
    if (value === true) {
      return 'semaphore-good';
    }

    if (value === false) {
      return 'semaphore-warn';
    }

    return 'semaphore-neutral';
  }

  semaphoreContentClass(value: any): string {
    return Number(value) > 0 ? 'semaphore-good' : 'semaphore-bad';
  }

  formatDate(value: any): string {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('es-MX');
  }

  formatContentCount(value: any): string {
    const count = Number(value) || 0;
    return count > 0 ? `Sí (${count})` : 'No';
  }

  openContentModal(tab: ContentTab): void {
    if (!this.selectedOt?.id) {
      alerts.basicAlert(this.t('alerts.noSelectionTitle'), this.t('alerts.selectOtToViewContent'), 'warning');
      return;
    }

    this.contentModalOpen = true;
    this.contentModalTab = tab;
    this.contentModalOt = this.selectedOt;
    this.contentModalError = '';

    if (this.contentModalLoadedOtId === this.selectedOt.id) {
      return;
    }

    this.loadContentDetails(this.selectedOt.id);
  }

  closeContentModal(): void {
    this.contentModalOpen = false;
  }

  setContentModalTab(tab: ContentTab): void {
    this.contentModalTab = tab;
  }

  getContentItems(tab: ContentTab): any[] {
    return this.contentModalData[tab] || [];
  }

  contentTabCount(tab: ContentTab): number {
    return this.getContentItems(tab).length;
  }

  contentBadgeClass(tab: ContentTab): string {
    const count = this.contentTabCount(tab);
    return count > 0 ? 'has-content' : 'no-content';
  }

  isActiveContentTab(tab: ContentTab): boolean {
    return this.contentModalTab === tab;
  }

  normalizeCuadrillaLabel(value: any): string {
    if (value === null || value === undefined) {
      return '';
    }

    const cleaned = String(value).trim().toUpperCase();
    const match = cleaned.match(/^(?:CUADRILLA|CUADR|CU)[\s-]*0*(\d+)$/);
    if (match) {
      return `CUADR-${Number(match[1])}`;
    }

    return cleaned;
  }

  private loadContentDetails(otId: number): void {
    this.contentModalLoading = true;

    forkJoin({
      photos: this.loadContentCategory(otId, 'photos'),
      personal: this.loadContentCategory(otId, 'personal'),
      material: this.loadContentCategory(otId, 'material'),
      equipment: this.loadContentCategory(otId, 'equipment')
    }).subscribe({
      next: (result) => {
        this.contentModalData = result;
        this.contentModalLoadedOtId = otId;
        this.contentModalLoading = false;
      },
      error: () => {
        this.contentModalData = {
          photos: [],
          personal: [],
          material: [],
          equipment: []
        };
        this.contentModalLoadedOtId = null;
        this.contentModalLoading = false;
        this.contentModalError = this.t('alerts.contentLoadFailed');
      }
    });
  }

  private loadContentCategory(otId: number, tab: ContentTab) {
    const typeNote = CONTENT_TYPES[tab];
    return this.otService.getLogbooksPresentationByOt(otId, typeNote).pipe(
      map((response: LogbookPresentationResponse) => Array.isArray(response?.data) ? response.data : []),
      catchError(() => {
        this.contentModalError = this.contentModalError || this.t('alerts.someCategoriesFailed');
        return of([]);
      })
    );
  }

  resolveContentImage(item: any): string {
    return this.normalizeImageSource(item?.imageUrl) || '';
  }

  contentEntryTitle(item: any): string {
    return item?.resourceName || item?.displayDescription || item?.description || item?.position || 'Sin descripción';
  }

  contentEntrySubtitle(item: any): string {
    const parts = [
      item?.date ? this.formatDate(item.date) : '',
      item?.supervisor ? `Sup. ${item.supervisor}` : '',
      item?.cuadrilla ? `Cuadrilla ${this.normalizeCuadrillaLabel(item.cuadrilla)}` : ''
    ].filter(Boolean);
    return parts.join(' • ');
  }

  contentEntryDetail(item: any): string {
    const parts = [
      item?.description && item.description !== item?.resourceName ? item.description : '',
      item?.quantity !== null && item?.quantity !== undefined && item?.quantity !== '' ? `Cant. ${item.quantity}` : '',
      item?.validado ? `Validado ${item.validado}` : ''
    ].filter(Boolean);
    return parts.join(' • ');
  }

  openImageInNewTab(item: any): void {
    const source = this.resolveContentImage(item);
    if (!source) {
      return;
    }

    window.open(source, '_blank', 'noopener,noreferrer');
  }

  private normalizeImageSource(value: any): string {
    if (value === null || value === undefined) {
      return '';
    }

    const source = String(value).trim();
    if (!source) {
      return '';
    }

    const upper = source.toUpperCase();
    if (upper === 'NO FILE' || upper === 'SIN FOTO' || upper === 'NULL' || upper === 'UNDEFINED') {
      return '';
    }

    if (/^(https?:)?\/\//i.test(source) || /^data:/i.test(source) || /^blob:/i.test(source)) {
      return source;
    }

    return source;
  }
}
