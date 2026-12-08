import { Component, OnInit, inject, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { AgGridModule } from 'ag-grid-angular';
import { ColDef, GridApi, GridReadyEvent } from 'ag-grid-enterprise';
import { OtService } from 'app/services/ot.service';
import { SignalsService } from 'app/services/signals.service';
import { OtRowNumbers } from 'app/helpers/ot-row-numbers';
import { alerts } from 'app/helpers/alerts';
import { OrdenesComponent } from '../ordenes/ordenes.component';
import { injectWorkOrderTranslator } from '../work-order-i18n';

interface ReportData {
  id: number;
  idOt: number;
  nameSmall: string;
  otNumber: string;
  cdc: string;
  area: string;
  description: string;
  projectName: string;
  date: string;
  startTime: string;
  endTime: string;
  totalPay: number;
  companyId: number;
  observations: string;
  closed: boolean;
  closedApp: boolean;
}

@Component({
  selector: 'app-inspeccion',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, AgGridModule, OrdenesComponent],
  templateUrl: './inspeccion.component.html',
  styleUrl: './inspeccion.component.scss'
})
export class InspeccionComponent implements OnInit {
  private readonly t = injectWorkOrderTranslator();

  // Servicios
  private otService = inject(OtService);
  private signalsService = inject(SignalsService);

  // Variables de estado
  public activeTab: string = 'ots';
  public allReportsData: ReportData[] = [];
  public groupedReportsData: any[] = [];
  public reportesAllCompanies: boolean = false;
  public reportesDateFrom: string = '';
  public reportesDateTo: string = '';
  public loadingReports: boolean = false;
  public allOtsData: any[] = [];
  public visibleOtsData: any[] = [];
  public showAllOts: boolean = false;
  public selectedOt: any = null;
  private idRoot: number = 0;
  private selectedProjectId: number = 0;

  // APIs del grid
  public reportesGridApi!: GridApi;
  public otsGridApi!: GridApi;

  // Configuración del grid
  public gridOptions: any = {
    onModelUpdated: (event: any) => this.otRowNumbers.update(event.api),
    onRowDataUpdated: () => this.scheduleDefaultOtSelection(),
    headerHeight: 35,
    rowHeight: 28,
    suppressDragLeaveHidesColumns: true,
    suppressHorizontalScroll: false,
    animateRows: true,
    pagination: false,
    tooltipShowDelay: 350,
    tooltipHideDelay: 10000,
    defaultColDef: {
      resizable: true,
      tooltipValueGetter: (params: any) => this.getOtContentTooltip(params.data)
    },
    rowClassRules: {
      'ot-has-content': (params: any) => this.hasOtContent(params.data)
    }
  };

  // Configuración del grid con agrupación
  public groupedGridOptions: any = {
    ...this.gridOptions,
    groupDefaultExpanded: 1,
    groupSelectsChildren: false,
    suppressRowClickSelection: true,
    groupRowRendererParams: {
      suppressCount: false,
      innerRenderer: 'agGroupCellRenderer'
    }
  };

  // Columnas para reportes diarios agrupados
  public reportesColumnDefs: ColDef[] = [
    {
      field: 'date',
      headerName: this.t('grid.date'),
      width: 120,
      rowGroup: true,
      hide: true,
      valueFormatter: (params) => {
        if (!params.value) return '';
        const date = new Date(params.value);
        return date.toLocaleDateString('es-ES');
      }
    },
    {
      field: 'projectName',
      headerName: this.t('grid.crews'),
      width: 120      
    },
    {
      field: 'startTime',
      headerName: this.t('grid.start'),
      width: 100,
      valueFormatter: (params) => {
        return params.value ? params.value.substring(0, 5) : '';
      }
    },
    {
      field: 'endTime',
      headerName: this.t('grid.end'),
      width: 100,
      valueFormatter: (params) => {
        return params.value ? params.value.substring(0, 5) : '';
      }
    },
    {
      field: 'totalPay',
      headerName: this.t('grid.totalAmount'),
      hide: !this.signalsService.getrootChoose(), // ← Esto oculta toda la columna
      width: 120,
      aggFunc: 'sum',
      cellRenderer: (params) => {
        const value = params.value || 0;
        return new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: 'USD',
          minimumFractionDigits: 2
        }).format(value);
      }
    },
    {
      field: 'otNumber',
      headerName: this.t('grid.workOrder'),
      width: 120
    },
    {
      field: 'cdc',
      headerName: this.t('grid.cdc'),
      width: 100
    },
    {
      field: 'area',
      headerName: this.t('grid.area'),
      width: 150
    },
    {
      field: 'description',
      headerName: this.t('grid.description'),
      flex: 1,
      minWidth: 200
    }
  ];

  // Columnas para todas las OTs
  public otsColumnDefs: ColDef[] = [
    {
      colId: 'contentIndicators',
      headerName: this.t('grid.content'),
      width: 112,
      minWidth: 104,
      maxWidth: 160,
      pinned: 'left',
      suppressSizeToFit: true,
      sortable: false,
      filter: false,
      cellRenderer: (params: any) => this.renderContentIndicators(params.data),
      tooltipValueGetter: (params: any) => this.getOtContentTooltip(params.data)
    },
    {
      colId: 'otRowNumber',
      headerName: '#',
      width: 46,
      minWidth: 46,
      suppressSizeToFit: true,
      pinned: 'left',
      sortable: false,
      filter: false,
      resizable: false,
      valueGetter: (params: any) => this.getOtRowNumber(params)
    },
    {
      field: 'otNumber',
      headerName: this.t('grid.workOrder'),
      width: 80,
      minWidth: 74,
      sortable: true,
      filter: true
    },
    {
      field: 'cdc',
      headerName: this.t('grid.cdc'),
      width: 88,
      minWidth: 80,
      sortable: true,
      filter: true
    },
    {
      field: 'results',
      headerName: this.t('grid.response'),
      flex: 1,
      minWidth: 110,
      sortable: true,
      filter: true
    }
  ];

  constructor() {
    // Escuchar cambios en la empresa seleccionada
    effect(() => {
      const rootId = this.signalsService.getRootSelectedBySidebar()();
      if (rootId && rootId !== this.idRoot) {
        this.idRoot = rootId;
        // Si el usuario ya activó "todas las empresas" con su propio rango de fechas,
        // no lo pisamos solo porque cambió la empresa del sidebar.
        if (this.activeTab === 'reportes' && !this.reportesAllCompanies) this.loadAllReports();
      }
      const projectId = Number(this.signalsService.getProjectSelectedBySidebar()() || 0);
      if (projectId !== this.selectedProjectId) {
        this.selectedProjectId = projectId;
        this.selectedOt = null;
        this.allOtsData = [];
        this.visibleOtsData = [];
        if (this.otsGridApi) this.otsGridApi.setGridOption('rowData', []);
      }
    });
  }

  ngOnInit(): void {
    const rootId = this.signalsService.getRootSelectedBySidebar()();
    if (rootId) {
      this.idRoot = rootId;
      if (this.activeTab === 'reportes') this.loadAllReports();
    }
    this.selectedProjectId = Number(this.signalsService.getProjectSelectedBySidebar()() || 0);
  }

  // Cargar todos los reportes de la empresa (o de todas, con rango de fechas)
  loadAllReports(): void {
    if (this.reportesAllCompanies) {
      this.loadingReports = true;
      this.otService.getOtReportsFiltered(null, this.reportesDateFrom, this.reportesDateTo).subscribe({
        next: (data: ReportData[]) => {
          this.allReportsData = Array.isArray(data) ? data : [];
          this.processDataForTabs();
          this.loadingReports = false;
        },
        error: (error) => {
          console.error('Error al cargar reportes:', error);
          this.allReportsData = [];
          this.processDataForTabs();
          this.loadingReports = false;
          if (error?.status !== 404) {
            alerts.basicAlert('Error', 'No se pudieron cargar los reportes', 'error');
          }
        }
      });
      return;
    }

    if (!this.idRoot) {
      console.log('No hay empresa seleccionada');
      return;
    }

    this.loadingReports = true;
    const reportRequest = (this.reportesDateFrom || this.reportesDateTo)
      ? this.otService.getOtReportsFiltered(this.idRoot, this.reportesDateFrom, this.reportesDateTo)
      : this.otService.isLocalReportExperiment()
        ? this.otService.getOtReportsLocalV2(this.idRoot)
        : this.otService.getOtAllt(this.idRoot);
    reportRequest.subscribe({
      next: (data: ReportData[]) => {
        this.allReportsData = Array.isArray(data) ? data : [];
        this.processDataForTabs();
        this.loadingReports = false;
        //console.log('Datos cargados:', data.length, 'reportes');
      },
      error: (error) => {
        console.error('Error al cargar reportes:', error);
        this.loadingReports = false;
        if (error?.status === 404) {
          this.allReportsData = [];
          this.processDataForTabs();
          return;
        }
        alerts.basicAlert('Error', 'No se pudieron cargar los reportes', 'error');
      }
    });
  }

  onToggleReportesAllCompanies(checked: boolean): void {
    this.reportesAllCompanies = checked;
    this.loadAllReports();
  }

  searchReports(): void {
    this.loadAllReports();
  }

  onCaptureOtsChanged(orders: any[]): void {
    const availableOrders = Array.isArray(orders) ? orders : [];
    const selectedProjectId = Number(this.signalsService.getProjectSelectedBySidebar()() || 0);
    this.allOtsData = selectedProjectId
      ? availableOrders.filter((ot: any) => Number(ot?.idProject ?? ot?.projectId ?? ot?.idProyecto) === selectedProjectId)
      : availableOrders;
    this.updateVisibleOts();
    this.scheduleDefaultOtSelection();
  }

  onToggleShowAllOts(showAll: boolean): void {
    this.showAllOts = showAll;
    this.updateVisibleOts();
    this.scheduleDefaultOtSelection();
  }

  private updateVisibleOts(): void {
    this.visibleOtsData = this.showAllOts
      ? this.allOtsData
      : this.allOtsData.filter(row => this.hasOtContent(row));
  }

  private renderContentIndicators(row: any): HTMLElement {
    const container = document.createElement('span');
    container.style.cssText = 'display:inline-grid;grid-template-columns:repeat(2,max-content);column-gap:6px;align-content:center;height:100%;font-size:10px;line-height:12px';
    const indicators = [
      { field: 'personalCount', icon: '👥', label: 'Personal' },
      { field: 'materialCount', icon: '📦', label: 'Materiales' },
      { field: 'equipmentCount', icon: '🚜', label: 'Equipos' },
      { field: 'photoCount', icon: '📷', label: 'Fotos' }
    ];
    for (const indicator of indicators) {
      const count = Number(row?.[indicator.field]);
      if (!(count > 0)) continue;
      const badge = document.createElement('span');
      badge.style.whiteSpace = 'nowrap';
      badge.title = `${indicator.label}: ${count}`;
      badge.setAttribute('aria-label', badge.title);
      const icon = document.createElement('i');
      icon.textContent = indicator.icon;
      icon.setAttribute('aria-hidden', 'true');
      badge.append(icon, document.createTextNode(` ${count}`));
      container.appendChild(badge);
    }
    return container;
  }

  private hasOtContent(row: any): boolean {
    return !!row && [row.photoCount, row.personalCount, row.materialCount, row.equipmentCount]
      .some(count => Number(count) > 0);
  }

  private readonly otRowNumbers = new OtRowNumbers();

  private getOtRowNumber(params: any): number | string {
    return this.otRowNumbers.get(params?.node);
  }

  private getOtContentTooltip(row: any): string | undefined {
    if (!row) return undefined;
    const items = [
      Number(row.personalCount) > 0 ? `Personal: ${row.personalCount}` : '',
      Number(row.photoCount) > 0 ? `Fotos: ${row.photoCount}` : '',
      Number(row.materialCount) > 0 ? `Materiales: ${row.materialCount}` : '',
      Number(row.equipmentCount) > 0 ? `Equipos: ${row.equipmentCount}` : ''
    ].filter(Boolean);
    const workConcepts = Array.isArray(row.workConcepts) ? row.workConcepts.filter(Boolean) : [];
    if (workConcepts.length) {
      const shownConcepts = workConcepts.slice(0, 8);
      items.push(`Trabajos: ${shownConcepts.join('; ')}${workConcepts.length > shownConcepts.length ? `; +${workConcepts.length - shownConcepts.length} más` : ''}`);
    }
    return items.length ? items.join(' · ') : undefined;
  }

  // Procesar datos para ambas pestañas
  processDataForTabs(): void {
    // Para la pestaña de reportes agrupados: usar datos tal como vienen
    this.groupedReportsData = [...this.allReportsData];

  }

  // Cambiar pestaña activa
  setActiveTab(tab: string): void {
    this.activeTab = tab;
    if (tab === 'reportes') this.loadAllReports();
    if (tab === 'ots') this.scheduleDefaultOtSelection();
  }

  // Grid ready events
  onReportesGridReady(params: GridReadyEvent): void {
    this.reportesGridApi = params.api;
    params.api.sizeColumnsToFit();
  }

  onOtsGridReady(params: GridReadyEvent): void {
    this.otsGridApi = params.api;
    this.scheduleDefaultOtSelection();
  }

  private defaultOtSelectionQueued = false;

  private scheduleDefaultOtSelection(): void {
    if (this.defaultOtSelectionQueued) return;
    this.defaultOtSelectionQueued = true;
    queueMicrotask(() => {
      this.defaultOtSelectionQueued = false;
      if (this.activeTab !== 'ots') return;
      const currentId = String(this.selectedOt?.id ?? this.selectedOt?.idOt ?? '');
      const existing = this.visibleOtsData.find(row => String(row.id ?? row.idOt) === currentId);
      if (!existing) {
        let first: any = null;
        this.otsGridApi?.forEachNodeAfterFilterAndSort(node => {
          if (!first && node.data && this.visibleOtsData.includes(node.data)) first = node.data;
        });
        this.selectedOt = first || this.visibleOtsData[0] || null;
      }
      if (!this.otsGridApi || this.otsGridApi.isDestroyed?.()) return;
      this.otsGridApi.forEachNode(node => {
        const selected = !!node.data && !!this.selectedOt && String(node.data.id ?? node.data.idOt) === String(this.selectedOt.id ?? this.selectedOt.idOt);
        if (node.isSelected() !== selected) node.setSelected(selected);
      });
    });
  }

  onOtSelected(event: any): void {
    this.selectedOt = event?.data || null;
  }

}
