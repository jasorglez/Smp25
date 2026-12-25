import { pdfPreviewUrl } from 'app/helpers/pdf-viewer';
import { PdfReportViewerComponent } from 'app/shared/pdf-report-viewer/pdf-report-viewer.component';
import { WorkspaceDraftDirective } from 'app/shared/workspace/workspace-draft.directive';
import { WorkspaceDraftsService } from 'app/services/workspace-drafts.service';
import { Component, ViewChild, effect, inject, Input, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { SignalrService } from 'app/services/signalr.service';
import { CellDoubleClickedEvent, ColDef, GridApi, GridReadyEvent, ICellRendererParams } from 'ag-grid-enterprise';
import { IncomesAndExpensesService } from 'app/services/incomes-and-expenses.service';
import { ModalService } from 'app/services/modal.service';
import { AgGridModule } from 'ag-grid-angular';
import { MultiLineEditorComponent } from 'app/shared/multi-line/multi-line-editor.component';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { alerts } from 'app/helpers/alerts';
import { lastValueFrom, concat, toArray, catchError, EMPTY, forkJoin, tap, map } from 'rxjs';
import { AdministrationService } from 'app/services/administration.service';
import { SearchableSelectComponent } from 'app/shared/searchable-select/searchable-select.component';
import { UsersxpermissionsService } from 'app/services/usersxpermissions.service';
import { UsersService } from 'app/services/users.service';
import { SignalsService } from 'app/services/signals.service';
import { CatalogadmonService } from 'app/services/catalogadmon.service';
import { BranchsService } from 'app/services/branchs.service';
import { environment } from '@env/environment';
import { AuthService } from 'app/services/auth.service';
import { TrackingService } from 'app/services/tracking.service';
import { RootService } from 'app/services/root.service';
import { Base64EncodeService } from 'app/services/base64encode.service';
import { CatalogsService } from 'app/services/catalogs.service';
import { EmployeesService } from 'app/services/employees.service';
import { CustomersService } from 'app/services/customers.service';
import { CuentasContablesService } from 'app/services/cuentas-contables.service';
import { ICuentaContableForm } from 'app/interface/icuentas-contables';
import { ProjectsService } from 'app/services/projects.service';
import { ButtonCellRendererExpenditure2Component } from './button-cell-renderer-expenditure2.component';
import { PdfButtonCellRendererExpenditure2Component } from './pdf-button-cell-renderer-expenditure2.component';
import { DetallesExpenditureComponent } from './detalles-expenditure.component';
import { SelectWithTooltipEditorV2Component } from 'app/shared/select-with-tooltip-editor-v2.component';

@Component({
  selector: 'app-expenditure',
  standalone: true,
  imports: [WorkspaceDraftDirective, AgGridModule, MultiLineEditorComponent, CommonModule,
    FormsModule, ButtonCellRendererExpenditure2Component, PdfButtonCellRendererExpenditure2Component,
    DetallesExpenditureComponent, SelectWithTooltipEditorV2Component, PdfReportViewerComponent],
  templateUrl: './expenditure.component.html',
  styleUrl: './expenditure.component.scss'
})
export class ExpenditureComponent implements OnDestroy, OnChanges {
  @ViewChild(WorkspaceDraftDirective) workspaceDraft?: WorkspaceDraftDirective;
  workspaceLoaded = false;
  private workspaceStore = inject(WorkspaceDraftsService);
  private workspaceRequest = 0;
  private get workspaceAccountKey(): string {
    return this.workspaceStore.key('expense-account:' + this.idRoot);
  }


  private incomesAndExpensesService = inject(IncomesAndExpensesService);
  public modalServiceTable = inject(ModalService);
  private administrationService = inject(AdministrationService);
  private cataalogAdmonService = inject(CatalogadmonService);
  private catalogsService = inject(CatalogsService);
  private usersxpermissionsService = inject(UsersxpermissionsService);
  private usersService = inject(UsersService);
  public signalsService = inject(SignalsService);
  private branchesService = inject(BranchsService);
  private rootService = inject(RootService);
  private base64EncodeService = inject(Base64EncodeService);
  private employeesService = inject(EmployeesService);
  private customersService = inject(CustomersService);
  private cuentasContablesService = inject(CuentasContablesService);
  private projectsService = inject(ProjectsService);
  authService = inject(AuthService);
  public trackingService = inject(TrackingService);
  private signalRService = inject(SignalrService);
  private router = inject(Router);
  private sanitizer = inject(DomSanitizer);

  private signalRSub!: Subscription;
  private catalogSavedSub?: Subscription;
  private reloadTimeout: any = null;

  public isIncomeMode: boolean = false;

  async ngOnInit() {
    this.restoreEgresoReportState();
    this.catalogSavedSub = this.customersService.catalogSaved$.subscribe(({ idRoot, type }) => {
      if (Number(idRoot) !== Number(this.idRoot) || type !== 'PROVIDERS') return;
      void this.loadProviders();
    });
  }

  constructor() {
    // Effect para cambios de Root/Branch
    effect(async () => {
      console.log('🔄 Effect Root/Branch ejecutado');
      this.idRoot = this.signalsService.getRootSelectedBySidebar()();
      this.idBranch = this.signalsService.getBranchSelectedBySidebar()();

      if (!this.idRoot) {
        console.log('⚠️ No hay idRoot, saliendo del effect');
        return;
      }

      console.log('📊 Cargando datos con idRoot:', this.idRoot, 'idBranch:', this.idBranch);
      await this.getBillingManagementInfo();
      await this.getBankAccounts();
      await this.getExpenditure();
      await this.getBills();
      await this.loadAuthorizers();
      await this.getCurrentUser();
      await this.obtenerBranchs();
      await this.loadEmployees();
      await this.loadProviders();
      await this.loadCuentasContables();
      await this.loadCuentasContablesNivel2();
      await this.loadCuentasContablesNivel3();
      await this.loadProjects();

      // Refrescar columnas después de cargar datos
      this.refreshColumnDefinitions();
      // Actualizar contexto del detalle con los datos cargados
      this.updateDetailContext();
      console.log('✅ Effect Root/Branch completado');
    });

    // Effect para escuchar actualizaciones del detalle
    effect(() => {
      console.log('👂 Effect MasterUpdate ejecutado');
      const updateData = this.signalsService.getMasterUpdateTrigger()();
      console.log('📨 Signal recibido:', updateData);

      if (updateData && updateData.id && typeof updateData.subtotal === 'number') {
        console.log('🎯 Datos válidos recibidos:', {
          id: updateData.id,
          subtotal: updateData.subtotal,
          tax: updateData.tax,
          total: updateData.total,
        });

        console.log('🔍 gridApi disponible:', !!this.gridApi);

        if (this.gridApi) {
          console.log('✅ Llamando updateMasterRowInGrid...');
          setTimeout(() => {
            this.updateMasterRowInGrid({
              id: updateData.id,
              subtotal: updateData.subtotal,
              tax: updateData.tax,
              total: updateData.total
            });
          }, 50);
        } else {
          console.log('❌ gridApi no disponible, guardando datos para cuando esté listo');
          this.pendingMasterUpdate = {
            id: updateData.id,
            subtotal: updateData.subtotal,
            tax: updateData.tax,
            total: updateData.total
          };
        }
      } else {
        console.log('ℹ️ No hay datos válidos para actualizar');
      }
    });

    // Tiempo real: recargar cuando el bot guarda un egreso
    if (!this.signalRService.isTelegramConnected()) {
      this.signalRService.startTelegramConnection();
    }
    this.signalRSub = this.signalRService.egresoUpdate$.subscribe((data: any) => {
      if (!data) return;
      const idCompany = data?.idCompany ?? data?.IdCompany;
      if (idCompany && +idCompany === +this.idRoot) {
        if (this.reloadTimeout) clearTimeout(this.reloadTimeout);
        this.reloadTimeout = setTimeout(() => {
          let detailOpen = false;
          this.gridApi?.forEachNode(node => { if (node.expanded) detailOpen = true; });
          if (this.notSavedChanges || detailOpen || this.gridApi?.getEditingCells().length) return;
          this.getExpenditure();
        }, 800);
      }
    });

    console.log('✅ ExpenditureComponent: Constructor completado');
  }

  ngOnChanges(changes: SimpleChanges): void {
    if ('hideProjects' in changes) {
      // Forzar regeneración del cache de columnas cuando cambie el input
      this._colMaster = [];
      if (this.gridApi) {
        this.gridApi.setGridOption('columnDefs', this.colMaster);
      }
    }
  }

  ngOnDestroy(): void {
    this.signalRSub?.unsubscribe();
    this.catalogSavedSub?.unsubscribe();
    if (this.reloadTimeout) clearTimeout(this.reloadTimeout);
  }

  // Propiedades para datos pendientes y control
  private pendingMasterUpdate: any = null;

  openCuentasContables(): void {
    void this.router.navigate(['/procmodadmon/cuentas-contables']);
  }
  private isGeneratingReport: boolean = false;

  /** Si true, oculta la columna Proyecto (usado desde POS/Ventas) */
  @Input() hideProjects: boolean = false;

  // Propiedades para el modal de reporte de egresos
  showEgresoReportModal: boolean = false;
  reportEgresoStartDate: string = '';
  reportEgresoEndDate: string = '';
  isGeneratingEgresoReport: boolean = false;
  reportEgresoType: string = 'listado'; // 'listado' | 'saldos' | 'proveedor'
  pdfPreviewUrl: SafeResourceUrl | null = null;
  private pdfPreviewObjectUrl: string | null = null;

  // Propiedades para el modal Nuevo Tipo de Gasto
  showNuevoTipoGastoModal: boolean = false;
  savingNuevoTipoGasto: boolean = false;
  nuevoTipoGasto: any = { codigo: '', nombre: '', descripcion: '' };
  private pendingTipoGastoRow: any = null;
  externalFilterActive: boolean = false;
  showform: string = '';
  branchs: any[] = [];
  incomes: any[] = [];
  expenses: any[] = [];
  employees: any[] = [];
  providers: any[] = [];
  cuentasContables: any[] = [];
  // Historial: idExpense → última cuenta contable y descripción usada con ese proveedor/empleado
  conceptsHistoryBySpend: Map<number, { idContribuyente: number; description: string }> = new Map();
  cuentasContablesNivel2: any[] = [];
  cuentasContablesNivel3: any[] = [];
  projects: any[] = [];
  users: any[] = [];

  id: number;
  notSavedChanges: boolean = false;
  newlyAddedRows: string[] = [];
  selectedIncomes: any = null;
  currentUser: string;

  idRoot: number;
  idBranch: number;
  triggerValue: number = 0;

  bankAccounts: any[] = [];
  prefixAndConsecutive: any[] = [];
  saldoCuenta: number | null = null;
  saldoDisponible: number | null = null;
  ingresosPendientesCuenta = 0;

  private _idAccount: number;

  set idAccount(value: number) {
    if (this._idAccount !== value) {
      this.workspaceDraft?.capture(true);
      this.workspaceLoaded = false;
      this.incomes = [];
      this.notSavedChanges = false;
      this._idAccount = value;
      if (value) this.workspaceStore.write(this.workspaceAccountKey, value);

      if (value) {
        const selectedAccount = this.bankAccounts.find(account => account.id === value);
        if (selectedAccount) {
          const accountDetails = `${selectedAccount.nameAccount} - ${selectedAccount.bankName}`;
          this.trackingService.addLog(this.trackingService.getnameComp(), `Selección de cuenta bancaria: ${accountDetails}`,
            'Egresos - Selección Cuenta', this.trackingService.getEmail());
        }
      }

      this.signalsService.setIdIncomeAndExpense(null);
      this.loadSaldoCuenta();
      this.getExpenditure();
    }
  }

  get idAccount(): number {
    return this._idAccount;
  }

  obtenerBranchs() {
    this.branchesService.getBrancheswoa(this.idRoot).subscribe(
      (data: any) => {
        this.branchs = data;
      },
      (error) => console.error('Error fetching data:', error)
    );
    this.trackingService.addLog(this.trackingService.getnameComp(), `Mostrar Listado de Sucursales`, 'Egresos ',
      this.trackingService.getEmail());
  }

  async getBillingManagementInfo() {
    this.administrationService.getBillingManagementInfo(this.idRoot).subscribe(
      (data: any) => {
        this.prefixAndConsecutive = Array.isArray(data) ? data : [data];
      },
      (error) => {
        console.error('Error al obtener la información de gestión de facturación:', error);
      }
    );
    this.trackingService.addLog(this.trackingService.getnameComp(), `Mostrar Listado de Cuentas Bancarias`, 'Egresos ',
      this.trackingService.getEmail());
  }

  public gridApi: GridApi;
  private tempIdCounter: number = 0;

  // Grid Options con Master-Detail
  public gridOptions: any = {
    headerHeight: 24,
    rowHeight: 35,
    animateRows: true,
    enableBrowserTooltips: true,
    masterDetail: true,
    getRowHeight: (params) => {
      if (params.node.detail) {
        return 780;
      }
      return 35;
    },
    detailCellRenderer: DetallesExpenditureComponent,
    isExternalFilterPresent: () => {
      return this.externalFilterActive;
    },
    doesExternalFilterPass: (node: any) => {
      return node.data.visible !== false;
    },
    getRowClass: (params) => {
      if (params.node.isSelected()) {
        return 'selected-row';
      }
      return '';
    },
    getRowStyle: (params) => {
      if (params.node.detail) {
        return { backgroundColor: '#ffffff', color: '#000000', fontWeight: 'normal' };
      }

      if (params.node.isSelected()) {
        return { backgroundColor: '#ffe6e6', color: '#000000', fontWeight: 'bold' };
      }

      if (params.data) {
        switch (params.data.status) {
          case 'Pendiente':
            return { backgroundColor: '#cce5ff', color: '#000000' };
          case 'Pagada':
            return { backgroundColor: '#d4edda', color: '#000000' };
          case 'Cancelada':
            return { backgroundColor: '#f8d7da', color: '#000000' };
          case 'Entregada':
            return { backgroundColor: '#fff3cd', color: '#000000' };
          default:
            return { color: '#000000' };
        }
      }
      return { color: '#000000' };
    },
    onRowClicked: (event) => {
      if (event.column && event.column.getColId() !== 'pdfReport') {
        event.node.setSelected(true);
      }
    },
    onRowSelected: (event) => {
      if (event.node.isSelected()) {
        this.gridApi.forEachNode((node) => {
          if (node.id !== event.node.id) {
            node.setSelected(false);
          }
        });
      }
    },
  };

  public rowSelection: 'single' | 'multiple' = 'single';
  public paginationPageSize = 15;
  public paginationPageSizeSelector: number[] | boolean = [15, 50, 100];
  components = {
    multiLineEditor: MultiLineEditorComponent,
    searchableSelect: SearchableSelectComponent,
    selectWithTooltipEditorV2: SelectWithTooltipEditorV2Component
  };

  private shouldPreserveWorkspace(): boolean {
    if (!this.workspaceLoaded) return false;
    let hasExpandedDetail = false;
    this.gridApi?.forEachNode(node => { if (node.expanded) hasExpandedDetail = true; });
    return this.notSavedChanges || hasExpandedDetail || !!this.gridApi?.getEditingCells().length;
  }

  async getExpenditure(forceReload = false) {
    const request = ++this.workspaceRequest;
    const accountId = this.idAccount;

    return new Promise<void>((resolve) => {
      this.incomesAndExpensesService.getIncomesAndExpenses(this.idRoot).subscribe({
        next: (incomes) => {
          if (request !== this.workspaceRequest || accountId !== this.idAccount) { resolve(); return; }
          if (!forceReload && this.shouldPreserveWorkspace()) { resolve(); return; }
          this.workspaceLoaded = true;

          this.ingresosPendientesCuenta = (incomes || [])
            .filter(income => income.idAccount === this.idAccount
              && ['DEPOSITO', 'APORTACION', 'PRESTAMO'].includes(String(income.type || '').toUpperCase())
              && String(income.status || '').toLowerCase() !== 'pagada'
              && String(income.status || '').toLowerCase() !== 'cancelada')
            .reduce((sum, income) => sum + (Number(income.total) || 0), 0);
          const filtered = incomes?.filter(income => {
            return income.type === "GASTO" && income.idAccount === this.idAccount
          }) || [];

          // Agregar propiedades para master-detail
          this.incomes = filtered.map(income => {
            const countItems = income.countItems || income.countitems || 0;
            return {
              ...income,
              countItems: countItems,
              detailType: null,
              detailData: [],
              visible: true
            };
          });

          console.log('✅ Egresos cargados:', this.incomes.length);
          resolve();
          this.recalcularSaldoDisponible();
        },
        error: (err) => {
          console.error('Error obteniendo egresos. Código:', err.status, 'Detalles:', err);
          this.incomes = [];
          this.ingresosPendientesCuenta = 0;
          resolve();
        }
      });
    });
    this.trackingService.addLog(this.trackingService.getnameComp(), `Mostrar Listado de Egresos`, 'Egresos ',
      this.trackingService.getEmail());
  }

  loadSaldoCuenta(): void {
    if (!this.idAccount) { this.saldoCuenta = null; this.saldoDisponible = null; return; }
    const account = this.bankAccounts.find(a => a.id === this.idAccount);
    this.saldoCuenta = account != null ? (Number(account.saldo) || 0) : null;
    this.recalcularSaldoDisponible();
  }

  recalcularSaldoDisponible(): void {
    if (this.saldoCuenta === null) { this.saldoDisponible = null; return; }
    const totalGastos = this.incomes
      .filter(i => (i.status || '').toLowerCase() !== 'cancelada')
      .reduce((sum, i) => sum + (Number(i.total) || 0), 0);
    this.saldoDisponible = this.saldoCuenta - totalGastos;
  }

  async getBills() {
    return new Promise<void>((resolve) => {
      this.cataalogAdmonService.getCatalogs(this.idRoot, 'BILL').subscribe(
        (data: any) => {
          this.expenses = data;
          console.log('✅ Tipos de Gasto cargados:', this.expenses.length);
          resolve();
        },
        error => {
          console.error(error);
          this.expenses = [];
          resolve();
        }
      );
    });
    this.trackingService.addLog(this.trackingService.getnameComp(), `Mostrar Listado de Gastos`, 'Egresos ',
      this.trackingService.getEmail());
  }

  async loadEmployees() {
    return new Promise<void>((resolve) => {
      const idBranchNegative = -Math.abs(this.idRoot);
      this.employeesService.getEmployees(idBranchNegative).subscribe(
        (data: any) => {
          this.employees = (data || [])
            .map((e: any) => ({
              id: e.id,
              name: e.name || 'Sin nombre'
            }))
            .sort((a: any, b: any) =>
              String(a?.name || '').localeCompare(String(b?.name || ''), 'es', {
                sensitivity: 'base'
              })
            );
          console.log('✅ Empleados cargados:', this.employees.length);
          resolve();
        },
        error => {
          console.error('Error cargando empleados:', error);
          this.employees = [];
          resolve();
        }
      );
    });
  }

  async loadProviders() {
    return new Promise<void>((resolve) => {
      this.customersService.getCustomersByCompany(this.idRoot, 'PROVIDERS').subscribe(
        (data: any) => {
          this.providers = (data || [])
            .map((p: any) => ({
              id: p.id,
              name: p.name || p.company || p.nameContact || 'Sin nombre'
            }))
            .sort((a: any, b: any) =>
              String(a?.name || '').localeCompare(String(b?.name || ''), 'es', {
                sensitivity: 'base'
              })
            );
          console.log('✅ Proveedores cargados:', this.providers.length);
          resolve();
        },
        error => {
          console.error('Error cargando proveedores:', error);
          this.providers = [];
          resolve();
        }
      );
    });
  }

  async loadCuentasContables() {
    return new Promise<void>((resolve) => {
      this.cuentasContablesService.getHojas(this.idRoot).subscribe(
        (data: any) => {
          this.cuentasContables = data || [];
          console.log('✅ Cuentas contables cargadas:', this.cuentasContables.length);
          resolve();
        },
        error => {
          console.error('Error cargando cuentas contables:', error);
          this.cuentasContables = [];
          resolve();
        }
      );
    });
  }

  async loadCuentasContablesNivel2() {
    return new Promise<void>((resolve) => {
      this.cuentasContablesService.getByNivel(this.idRoot, 2).subscribe(
        (data: any) => {
          this.cuentasContablesNivel2 = data || [];
          console.log('✅ Cuentas contables Nivel 2 cargadas:', this.cuentasContablesNivel2.length);
          resolve();
        },
        error => {
          console.error('Error cargando cuentas contables nivel 2:', error);
          this.cuentasContablesNivel2 = [];
          resolve();
        }
      );
    });
  }

  async loadCuentasContablesNivel3() {
    return new Promise<void>((resolve) => {
      this.cuentasContablesService.getByNivel(this.idRoot, 3).subscribe(
        (data: any) => {
          this.cuentasContablesNivel3 = data || [];
          console.log('✅ Cuentas contables Nivel 3 cargadas:', this.cuentasContablesNivel3.length);
          resolve();
        },
        error => {
          console.error('Error cargando cuentas contables nivel 3:', error);
          this.cuentasContablesNivel3 = [];
          resolve();
        }
      );
    });
  }

  async loadProjects() {
    return new Promise<void>((resolve) => {
      this.projectsService.getProjectListByCompany(this.idRoot).subscribe(
        (data: any) => {
          this.projects = (data || []).map((p: any) => ({
            id: p.id,
            name: p.name || p.projectName || 'Sin nombre'
          }));
          console.log('✅ Proyectos cargados:', this.projects.length);
          resolve();
        },
        error => {
          console.error('Error cargando proyectos:', error);
          this.projects = [];
          resolve();
        }
      );
    });
  }

  private async loadAuthorizers() {
    forkJoin({
      permissions: this.usersxpermissionsService.getDataUsersxPermissions('root'),
      allUsers: this.usersService.getDataUsers(this.idRoot)
    }).subscribe({
      next: ({ permissions, allUsers }) => {
        const validPermissions = Array.isArray(permissions) ? permissions : [];
        const validUsers = Array.isArray(allUsers?.data) ? allUsers.data : [];

        const authorizedUserIds = [
          ...new Set(
            validPermissions
              .filter((p: { idPermission: number }) => p.idPermission === this.idRoot)
              .map((p: { idUser: number }) => p.idUser)
          )
        ] as number[];

        this.users = validUsers
          .filter((user: { id: number }) => authorizedUserIds.includes(user.id))
          .map((user: any) => ({
            id: user.id,
            smallName: user.usersmall || 'Sin nombre'
          }));
      },
      error: (err) => console.error('Error cargando datos:', err)
    });
  }

  async getCurrentUser() {
    return new Promise<void>((resolve) => {
      this.usersService.getUserByEmail(String(localStorage.getItem('mail'))).subscribe({
        next: (user) => {
          if (user?.usersmall) {
            this.currentUser = user.usersmall;
          } else {
            this.currentUser = 'Sin nombre';
          }
          resolve();
        },
        error: (err) => {
          console.error('Error obteniendo usuario:', err);
          this.currentUser = 'Error al cargar';
          resolve();
        }
      });
    });
  }

  private formatDate(value: string): string {
    if (!value) return '';
    const date = new Date(value);
    return [
      date.getDate().toString().padStart(2, '0'),
      (date.getMonth() + 1).toString().padStart(2, '0'),
      date.getFullYear()
    ].join('/');
  }

  // Cache para definiciones de columnas
  private _colMaster: ColDef[] = [];

  get colMaster(): ColDef[] {
    if (this._colMaster.length > 0) {
      return this._colMaster;
    }

    this._colMaster = [
      {
        headerName: '#',
        width: 50,
        valueGetter: (params) => params.node!.rowIndex! + 1,
        pinned: 'left',
        cellStyle: { backgroundColor: '#f8f9fa', fontWeight: 'bold' }
      },
      {
        field: 'countitems',
        headerName: 'Items',
        width: 80,
        cellRenderer: ButtonCellRendererExpenditure2Component,
        cellRendererParams: {
          onClick: (node: any) => this.toggleCascade(node),
        },
        valueGetter: params => params.data.countItems || 0,
        editable: false,
        cellStyle: { backgroundColor: '#e8f5e9', cursor: 'pointer', textDecoration: 'underline' }
      },
      {
        field: 'pdfReport',
        headerName: 'PDF',
        width: 70, pinned: 'right', lockPinned: true, suppressMovable: true,
        cellRenderer: PdfButtonCellRendererExpenditure2Component,
        cellRendererParams: {
          onClick: (node: any) => {
            console.log('🔵 PDF Click detectado:', node.data.id);
            this.toggleReportDetail(node);
          },
          icon: 'bi-file-earmark-pdf',
          iconColor: '#dc3545',
          title: 'Hacer clic para generar el reporte PDF'
        },
        editable: false,
        cellStyle: { backgroundColor: '#fff3e0', textAlign: 'center' }
      },
      {
        field: 'numberDocument', headerName: '# Documento', editable: true, filter: true, width: 130
      },
      {
        field: 'acceptsOc',
        headerName: 'OC',
        editable: true,
        width: 105,
        cellEditor: 'agCheckboxCellEditor',
        valueFormatter: (params) => params.value ? 'Sí' : 'No'
      },
      {
        field: 'idBranch',
        headerName: 'Nombre sucursal',
        headerClass: 'required-header',
        hide:
          this.authService.hasDetailedPermission(
            'principal',
            'see-all-branches'
          ) || this.signalsService.getemailChoose() === environment.root
            ? false
            : true,
        editable: true,
        filter: true,
        width: 150,
        cellEditor: 'agSelectCellEditor',
        filterParams: {
          defaultToNothingSelected: true,
        },
        cellEditorParams: (params) => {
          return {
            values: this.branchs
              ? this.branchs
                .slice()
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((item) => item.id)
              : [],
            useFormatter: true,
          };
        },
        valueFormatter: (params) => {
          if (!params.value) return '';
          const foundBranch = this.branchs
            ? this.branchs.find((item) => item.id === params.value)
            : null;
          return foundBranch ? foundBranch.name : params.value;
        },
        valueSetter: (params) => {
          params.data.idBranch = params.newValue;
          return true;
        },
      },
      {
        field: 'date', headerName: 'Fecha', editable: true, cellDataType: 'date', width: 100,
        valueFormatter: (params) => this.formatDate(params.value)
      },
      {
        field: 'idExpend', headerName: 'Tipo Gasto', editable: true, width: 220,
        cellDataType: false,
        cellEditor: 'selectWithTooltipEditorV2',
        cellEditorParams: () => {
          const options = (this.cuentasContablesNivel2 || []).map((c: any) => ({
            id: c.id,
            description: `${c.codigo} - ${c.nombre}`,
            valueAddition: String(c.id),
            valueAddition2: `${c.codigo} - ${c.nombre}`
          }));
          options.push({
            id: -999,
            description: '➕ Nuevo Tipo de Gasto...',
            valueAddition: '-999',
            valueAddition2: '➕ Nuevo Tipo de Gasto...'
          });
          return { options };
        },
        valueSetter: (params) => {
          if (params.newValue === -999) {
            this.openNuevoTipoGastoModal(params.data);
            return false;
          }
          params.data.idExpend = params.newValue;
          return true;
        },
        valueFormatter: (params) => {
          if (!params.value) return '';
          const cuenta = this.cuentasContablesNivel2?.find((c: any) => c.id === params.value);
          return cuenta ? `${cuenta.codigo} - ${cuenta.nombre}` : params.value;
        },
      },
      {
        field: 'description', headerName: 'Descripción', editable: true, width: 200, filter: true,
        cellClass: 'description-cell',
        cellEditor: 'agPopupTextCellEditor',
        cellEditorParams: {
          maxLength: 600,
          cols: 60,
          rows: 4,
          style: 'word-wrap: break-word; white-space: normal; resize: vertical;',
          onKeyDown: (event: KeyboardEvent) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.stopPropagation();
            }
          },
        },
        onCellDoubleClicked: (event: CellDoubleClickedEvent) => {
          if (!event.node.group) {
            this.modalServiceTable.showModal({
              params: event,
              value: event.value,
            });
          }
        },
        cellRenderer: (params: ICellRendererParams) => {
          if (params.node.group) {
            return params.value;
          }
          const value = params.value || '';
          return `<div class="description-content" style="word-wrap: break-word; white-space: normal; line-height: 1.2; padding: 2px; overflow: visible; max-height: none;">${value}</div>`;
        }
      },
     
      {
        field: 'subtotal',
        headerName: 'Subtotal',
        type: 'number',
        editable: false,
        width: 110,
        valueFormatter: params => params.value?.toLocaleString('es-MX', { style: 'currency', currency: params.data?.moneda === 'USD' ? 'USD' : 'MXN' })
      },
      {
        field: 'tax',
        headerName: 'Impuestos',
        type: 'number',
        editable: false,
        width: 100,
        valueFormatter: params => params.value?.toLocaleString('es-MX', { style: 'currency', currency: params.data?.moneda === 'USD' ? 'USD' : 'MXN' })
      },
      {
        field: 'total',
        headerName: 'Total',
        type: 'number',
        editable: false,
        width: 110,
        valueFormatter: params => params.value?.toLocaleString('es-MX', { style: 'currency', currency: params.data?.moneda === 'USD' ? 'USD' : 'MXN' })
      },
      {
        field: 'moneda',
        headerName: 'Moneda',
        editable: true,
        width: 100,
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: {
          values: ['MXN', 'USD']
        }
      },
      {
        field: 'tipoCambio',
        headerName: 'Tipo de Cambio',
        type: 'number',
        width: 130,
        editable: (params) => params.data?.moneda === 'USD',
        cellStyle: (params) => params.data?.moneda === 'USD' ? null : { backgroundColor: '#e9ecef', color: '#6c757d' },
        valueFormatter: (params) => params.data?.moneda === 'USD' && params.value ? Number(params.value).toFixed(4) : ''
      },

       {
        field: 'paymentMonth',
        headerName: 'Mes',
        editable: true,
        width: 110,
        filter: true,
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: {
          values: ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
        }
      },
      {
        field: 'idProject',
        headerName: 'Proyecto',
        hide: this.hideProjects,
        editable: true,
        width: 180,
        filter: true,
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: () => {
          return {
            values: this.projects
              ? this.projects.map((p) => p.id)
              : []
          };
        },
        valueFormatter: (params) => {
          if (!params.value) return '';
          const project = this.projects?.find((p) => p.id === params.value);
          return project ? project.name : params.value;
        },
        tooltipValueGetter: (params) => {
          if (!params.value) return '';
          const project = this.projects?.find((p) => p.id === params.value);
          return project ? project.name : '';
        }
      },
      {
        field: 'uuid',
        headerName: 'Num Factura/UUID',
        editable: true,
        width: 180,
        filter: true,
        cellEditor: 'agTextCellEditor',
        cellEditorParams: {
          maxLength: 36
        },
        valueFormatter: (params) => {
          if (!params.value || params.value === 'NA') return 'Sin Timbrar';
          return params.value.length > 15 ? params.value.substring(0, 15) + '...' : params.value;
        },
        cellStyle: (params) => {
          if (params.value && params.value !== 'NA') {
            return { backgroundColor: '#d4edda', color: '#155724' };
          }
          return { backgroundColor: '#fff3cd', color: '#856404' };
        }
      },

      {
        field: 'status',
        headerName: 'Estatus',
        editable: true,
        width: 100,
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: {
          values: [
            'Pendiente',
            'Entregada',
            'Cancelada',
            'Pagada'
          ]
        }
      },
      {
        field: 'afectaCorte',
        headerName: '¿Afecta Corte?',
        editable: true,
        width: 120,
        cellDataType: 'boolean',
        cellStyle: (params) => params.value ? { backgroundColor: '#fff3cd' } : null,
      },
    ];

    return this._colMaster;
  }

  // Método para refrescar las definiciones de columnas
  private refreshColumnDefinitions() {
    console.log('🔄 Refrescando columnas. expenses:', this.expenses.length);
    this._colMaster = [];
    if (this.gridApi) {
      this.gridApi.setGridOption('columnDefs', this.colMaster);
      console.log('✅ Columnas actualizadas en el grid');
    } else {
      console.log('⚠️ Grid API no disponible aún');
    }
  }

  // Método para actualizar el contexto del detalle después de cargar datos
  private updateDetailContext() {
    if (this.gridApi) {
      console.log('🔄 Actualizando contexto del detalle. Empleados:', this.employees.length, 'Proveedores:', this.providers.length);
      this.gridApi.setGridOption('detailCellRendererParams', {
        getDetailRowData: (params: any) => {
          params.successCallback(params.data.detailData);
        },
        context: {
          idRoot: this.idRoot,
          componentParent: this,
          gridApi: this.gridApi,
          catalogsService: this.catalogsService,
          administrationService: this.administrationService,
          catalogadmonService: this.cataalogAdmonService,
          rootService: this.rootService,
          base64EncodeService: this.base64EncodeService,
          expenses: this.expenses,
          employees: this.employees,
          providers: this.providers,
          cuentasContables: this.cuentasContables,
          cuentasContablesNivel3: this.cuentasContablesNivel3,
          modalServiceTable: this.modalServiceTable,
          CONCEPTS: {
            loadFresh: (expenditureId: number) => lastValueFrom(this.incomesAndExpensesService.getConceptsFromIncomesAndExpenses(expenditureId)),
            load: (expenditureId: number, callback: (data: any[]) => void) => {
              this.loadConceptsData(expenditureId, callback);
            },
            save: (expenditureId: number, data: any) => {
              return this.saveConceptsById(expenditureId, data);
            },
            delete: (params: any, callback: () => void, newCount?: number) => {
              this.deleteConceptRow(params, callback, newCount);
            },
            updateCount: (expenditureId: number, count: number) => {
              this.updateExpenditureCountItems(expenditureId, count);
            },
            syncMasterTotals: (expenditureId: number, totals: { subtotal: number; tax: number; total: number; count: number }) => {
              this.updateExpenditureCountItems(expenditureId, totals.count);
              this.updateMasterRowInGrid({
                id: expenditureId,
                subtotal: totals.subtotal,
                tax: totals.tax,
                total: totals.total
              });
              this.recalcularSaldoDisponible();
              void this.getBankAccounts();
            }
          }
        }
      });
      console.log('✅ Contexto del detalle actualizado');
    }
  }

  onSelectedRow(event: any) {
    this.id = event.data.id;
    this.signalsService.setIdIncomeAndExpense(this.id);
  }

  onSelectionChanged(event: any) {
    const selectedNodes = event.api.getSelectedNodes();
    if (selectedNodes.length > 0) {
      this.selectedIncomes = selectedNodes[0].data;
      this.signalsService.setIdIncomeAndExpense(this.selectedIncomes.id);
    } else {
      this.selectedIncomes = null;
    }
  }

  onCellValueChanged(event: any) {
    // Si se cambia la moneda a USD y no hay tipo de cambio capturado, sugerir el del día (Banxico)
    if (event.column.getColId() === 'moneda' && event.newValue === 'USD' && !event.data.tipoCambio) {
      this.administrationService.getTodayExchangeRate().subscribe({
        next: (result: any) => {
          if (result?.rate) {
            event.node.setDataValue('tipoCambio', result.rate);
          }
        },
        error: () => {
          // Sin conexión con Banxico: se deja el campo vacío para captura manual
        }
      });
    }

    if (!event.data.__isNew) {
      event.data.modifiedBy = this.currentUser;
      event.data.modifiedAt = new Date().toISOString();
    }

    event.data.__modified = true;
    this.notSavedChanges = true;
  }

  onCellDoubleClicked(event: CellDoubleClickedEvent) {
    if (event.colDef.field === 'date') {
      this.gridApi.startEditingCell({
        rowIndex: event.rowIndex,
        colKey: 'date'
      });
      return;
    }

    if (event.node.expanded) {
      event.node.setExpanded(false);
      event.node.data.detailType = null;
    }

    this.externalFilterActive = false;
    this.gridApi.forEachNode((node) => {
      node.data.visible = true;
    });
    this.gridApi.onFilterChanged();
  }

  onGridReady(params: GridReadyEvent) {
    console.log('🏁 Grid ready');
    this.gridApi = params.api;

    // Configurar el detailCellRendererParams
    this.gridApi.setGridOption('detailCellRendererParams', {
      getDetailRowData: (params) => {
        params.successCallback(params.data.detailData);
      },
      context: {
        idRoot: this.idRoot,
        componentParent: this,
        gridApi: this.gridApi,
        catalogsService: this.catalogsService,
        administrationService: this.administrationService,
        catalogadmonService: this.cataalogAdmonService,
        rootService: this.rootService,
        base64EncodeService: this.base64EncodeService,
        expenses: this.expenses,
        employees: this.employees,
        providers: this.providers,
        cuentasContables: this.cuentasContables,
        cuentasContablesNivel3: this.cuentasContablesNivel3,
        modalServiceTable: this.modalServiceTable,
        CONCEPTS: {
          load: (expenditureId: number, callback: (data: any[]) => void) => {
            this.loadConceptsData(expenditureId, callback);
          },
          save: (expenditureId: number, data: any) => {
            return this.saveConceptsById(expenditureId, data);
          },
          delete: (params: any, callback: () => void, newCount?: number) => {
            this.deleteConceptRow(params, callback, newCount);
          },
          updateCount: (expenditureId: number, count: number) => {
            this.updateExpenditureCountItems(expenditureId, count);
          },
          syncMasterTotals: (expenditureId: number, totals: { subtotal: number; tax: number; total: number; count: number }) => {
            this.updateExpenditureCountItems(expenditureId, totals.count);
            this.updateMasterRowInGrid({
              id: expenditureId,
              subtotal: totals.subtotal,
              tax: totals.tax,
              total: totals.total
            });
          }
        }
      }
    });

    if (this.pendingMasterUpdate) {
      console.log('⏳ Procesando actualización pendiente:', this.pendingMasterUpdate);
      setTimeout(() => {
        this.updateMasterRowInGrid(this.pendingMasterUpdate);
        this.pendingMasterUpdate = null;
      }, 100);
    }
  }

  addRow() {
    this.trackingService.addLog(this.trackingService.getnameComp(), `Creacion de un Egresos`, 'Egresos ',
      this.trackingService.getEmail());

    const tempId = `temp_${this.tempIdCounter++}`;
    const newItem = {
      id: tempId,
      idAccount: this._idAccount,
      numberDocument: "",
      idBusinnes: this.idRoot,
      idBranch: this.idBranch > 0 ? this.idBranch : null,
      date: new Date().toISOString(),
      idCustomer: 0,
      idExpend: 0,
      uuid: "NA",
      paymentMonth: '',
      idProject: null,
      dateStamped: null,
      description: "POR COMPROBAR",
      type: "GASTO",
      subtotal: 0,
      tax: 0,
      total: 0,
      acceptsOc: false,
      moneda: 'MXN',
      tipoCambio: null,
      countItems: 0,
      countitems: 0,
      createdBy: this.currentUser || 'Usuario temporal',
      createdAt: new Date().toISOString(),
      modifiedBy: null,
      modifiedAt: new Date().toISOString(),
      status: "Pagada",
      afectaCorte: false,
      active: true,
      __isNew: true,
      visible: true,
      detailType: null,
      detailData: []
    };
    this.incomes = [newItem, ...this.incomes];
    this.newlyAddedRows.push(tempId);
    this.notSavedChanges = true;

    const newRowIndex = this.incomes.findIndex((row) => row.id === tempId);

    setTimeout(() => {
      this.gridApi.ensureIndexVisible(newRowIndex);
      // Si la columna idBranch está visible, comenzar edición ahí primero
      const branchCol = this.gridApi.getColumn('idBranch');
      const startCol = (branchCol && !branchCol.isVisible()) ? 'date' : 'idBranch';
      this.gridApi.startEditingCell({
        rowIndex: newRowIndex,
        colKey: startCol,
      });
    }, 50);
  }

  async saveChanges() {
    if (this.workspaceDraft && !await this.workspaceDraft.canSave(() => lastValueFrom(this.incomesAndExpensesService.getIncomesAndExpenses(this.idRoot)))) return;

    // Campos requeridos (idProject NO es requerido - puede ir vacío)
    const requiredFields = [
      { field: 'description', label: 'Descripción',  check: (v: any) => !!v },
      { field: 'date',        label: 'Fecha',         check: (v: any) => !!v },
      { field: 'idExpend',    label: 'Tipo Gasto',    check: (v: any) => !!v && v !== 0 },
    ];

    for (const item of this.incomes) {
      for (const rf of requiredFields) {
        if (!rf.check(item[rf.field])) {
          alerts.basicAlert(
            'Campo requerido',
            `Falta llenar el campo: "${rf.label}"`,
            'error'
          );
          return;
        }
      }
    }

    // Si la moneda es USD, el tipo de cambio es obligatorio
    const filaSinTipoCambio = this.incomes.find(
      (row) => row.moneda === 'USD' && (!row.tipoCambio || row.tipoCambio <= 0)
    );
    if (filaSinTipoCambio) {
      alerts.basicAlert(
        'Tipo de cambio requerido',
        `El registro "${filaSinTipoCambio.description || filaSinTipoCambio.numberDocument}" está en USD pero no tiene tipo de cambio capturado.`,
        'error'
      );
      return;
    }

    const newRows = this.incomes.filter((row) => row.__isNew);
    const modifiedRows = this.incomes.filter(
      (row) => row.__modified && !row.__isNew
    );

    const addObservables = newRows.map((row) => {
      const cleanedData = this.cleanDataForServer(row);
      console.log(cleanedData)
      return this.incomesAndExpensesService.addIncomesAndExpenses(cleanedData);
    });

    const updateObservables = modifiedRows.map((row) => {
      const cleanedData = this.cleanDataForServer(row);
      console.log(cleanedData)
      return this.incomesAndExpensesService.updateIncomesAndExpenses(row.id, cleanedData);
    });

    try {
      if (addObservables.length > 0 || updateObservables.length > 0) {
        const responses = await lastValueFrom(
          concat(...addObservables, ...updateObservables).pipe(toArray())
        );
      }

      alerts.toastAlert('Datos actualizados', 'success');

      this.trackingService.addLog(this.trackingService.getnameComp(), `Salvar Egresos`, 'Egresos ',
        this.trackingService.getEmail());

      this.workspaceDraft?.clear();
      this.notSavedChanges = false;
      this.newlyAddedRows = [];
      await this.getExpenditure(true);
      await this.getBankAccounts();
    } catch (error) {
      console.error(error);
      alerts.basicAlert(
        'Error',
        'Ocurrió un error al actualizar los datos. Por favor, intente nuevamente.',
        'error'
      );
    }
  }

  async deleteEntry() {
    const selectedNodes = this.gridApi.getSelectedNodes();
    if (selectedNodes.length === 0) {
      alerts.basicAlert(
        'Eliminar entrada',
        'Por favor, seleccione una entrada para eliminar.',
        'error'
      );
      return;
    }

    const selectedData = selectedNodes[0].data;
    const id = selectedData.id;

    const result = await alerts.confirmAlert(
      '¿Eliminar egreso?',
      `¿Está seguro que desea eliminar el egreso "${selectedData.numberDocument}"? Esta acción no se puede deshacer.`,
      'warning',
      'Sí, eliminar'
    );

    if (!result.isConfirmed) {
      return;
    }

    selectedData.active = 0;
    this.incomesAndExpensesService.deleteIncomesAndExpenses(id).pipe(
      catchError((error) => {
        alerts.basicAlert(
          'Eliminar entrada',
          'Error al eliminar la entrada.',
          'error'
        );
        console.error(error);
        return EMPTY;
      })
    )
      .subscribe(
        () => {
          alerts.toastAlert('Entrada eliminada', 'success');
          this.getExpenditure();
          this.notSavedChanges = false;
          this.selectedIncomes = null;
        }
      );
  }

  revert() {
    this.workspaceDraft?.clear();
    this.getExpenditure(true);
    this.notSavedChanges = false;
  }

  private cleanDataForServer(data: any): any {
    const cleanedData = { ...data };
    delete cleanedData.__isNew;
    delete cleanedData.__modified;
    delete cleanedData.detailType;
    delete cleanedData.detailData;
    delete cleanedData.visible;
    // Sincronizar countItems (frontend) → countitems (backend)
    if ('countItems' in cleanedData) {
      cleanedData.countitems = cleanedData.countItems;
      delete cleanedData.countItems;
    }
    // Si no hay conceptos en el detalle, forzar totales a 0
    if (!cleanedData.countitems || cleanedData.countitems === 0) {
      cleanedData.subtotal = 0;
      cleanedData.tax = 0;
      cleanedData.total = 0;
    }
    if (cleanedData.id && cleanedData.id.toString().startsWith('temp_')) {
      delete cleanedData.id;
    }
    return cleanedData;
  }

  async getBankAccounts() {
    return new Promise<void>((resolve) => {
      this.administrationService.getAccountBanks(this.idRoot).subscribe(
        (data: any) => {
          this.bankAccounts = data || [];
          const savedAccount = this.workspaceStore.read<number>(this.workspaceAccountKey);
          if (!this.idAccount && this.bankAccounts.some(account => account.id === savedAccount)) this.idAccount = savedAccount;

          if (!this.idAccount && this.bankAccounts.length === 1) {
            this.idAccount = this.bankAccounts[0].id;
          }
          resolve();
          this.loadSaldoCuenta();
        },
        error => {
          console.error(error);
          this.bankAccounts = [];
          resolve();
        }
      );
    });
  }

  // ==================== MÉTODOS PARA CASCADAS ====================

  toggleCascade(node: any) {
    const api = this.gridApi;
    const isCurrentlyExpanded = node.expanded && node.data.detailType === 'concepts';

    if (isCurrentlyExpanded) {
      node.setExpanded(false);
      node.data.detailType = null;
      this.externalFilterActive = false;
      api.forEachNode((n: any) => {
        n.data.visible = true;
      });
      api.onFilterChanged();
    } else {
      this.externalFilterActive = true;
      api.forEachNode((n: any) => {
        n.data.visible = n.id === node.id ? true : false;
      });
      api.onFilterChanged();

      if (node.expanded && node.data.detailType !== 'concepts') {
        node.setExpanded(false);
      }

      node.data.detailType = 'concepts';

      setTimeout(() => {
        node.setExpanded(true);
      }, 0);
    }
  }

  async toggleReportDetail(node: any) {
    console.log('🟢 toggleReportDetail llamado - ID:', node.data.id, 'isGenerating:', this.isGeneratingReport);

    const api = this.gridApi;
    const isCurrentlyExpanded = node.expanded && node.data.detailType === 'report';

    if (isCurrentlyExpanded) {
      console.log('🟡 Colapsando reporte expandido');
      node.setExpanded(false);
      node.data.detailType = null;
      this.externalFilterActive = false;
      api.forEachNode((n: any) => {
        n.data.visible = true;
      });
      api.onFilterChanged();
      return;
    }

    if (this.isGeneratingReport) {
      console.log('🔴 Ya se está generando un reporte, ignorando clic');
      alerts.basicAlert(
        'Procesando',
        'Ya se está generando un reporte. Por favor espere.',
        'warning'
      );
      return;
    }

    this.isGeneratingReport = true;
    console.log('🟢 Iniciando generación de reporte');

    let progress = 0;
    alerts.showLoadingWithProgress(
      'Generando reporte...',
      'Por favor espere mientras se procesa el documento',
      progress
    );

    const progressInterval = setInterval(() => {
      progress += 10;
      if (progress <= 90) {
        alerts.updateLoadingProgress(
          'Generando reporte...',
          'Por favor espere mientras se procesa el documento',
          progress
        );
      }
    }, 100);

    try {
      this.externalFilterActive = true;
      api.forEachNode((n: any) => {
        n.data.visible = n.id === node.id ? true : false;
      });
      api.onFilterChanged();

      if (node.expanded && node.data.detailType !== 'report') {
        node.setExpanded(false);
      }

      node.data.detailType = 'report';

      // Agregar descripción del tipo de gasto
      if (node.data.idExpend && this.expenses) {
        const foundItem = this.expenses.find((item) => item.id === node.data.idExpend);
        if (foundItem) {
          node.data.expenseTypeText = foundItem.description;
        } else {
          node.data.expenseTypeText = 'Sin descripción';
        }
      } else {
        node.data.expenseTypeText = 'Sin tipo de gasto';
      }

      await new Promise(resolve => setTimeout(resolve, 1000));
      node.setExpanded(true);

      clearInterval(progressInterval);
      alerts.updateLoadingProgress(
        'Reporte generado',
        'El documento se ha procesado correctamente',
        100
      );

      console.log('✅ Reporte generado exitosamente');

      setTimeout(() => {
        alerts.closeLoading();
        this.isGeneratingReport = false;
        console.log('🔓 Lock liberado');
      }, 800);

    } catch (error) {
      clearInterval(progressInterval);
      alerts.closeLoading();
      this.isGeneratingReport = false;
      console.log('🔴 Error generando reporte, lock liberado');
      alerts.basicAlert(
        'Error',
        'Ocurrió un error al generar el reporte. Por favor, intente nuevamente.',
        'error'
      );
      console.error('Error generando reporte:', error);
    }
  }

  collapseCurrentRow(expenditureId: number) {
    if (this.gridApi) {
      this.gridApi.forEachNode((node) => {
        if (node.data && node.data.id === expenditureId) {
          node.setExpanded(false);
          node.data.detailType = null;
        }
      });
      this.externalFilterActive = false;
      this.gridApi.forEachNode((node) => {
        node.data.visible = true;
      });
      this.gridApi.onFilterChanged();
    }
  }

  // ==================== MÉTODOS PARA CONCEPTOS ====================

  updateExpenditureCountItems(expenditureId: number, count: number) {
    console.log(`🔄 PADRE: updateExpenditureCountItems llamado. ID: ${expenditureId}, Nuevo Count: ${count}`);
    if (this.gridApi) {
      let found = false;
      this.gridApi.forEachNode((node) => {
        if (node.data && node.data.id === expenditureId) {
          found = true;
          const oldCount = node.data.countItems;
          console.log(`   Registro encontrado. ID: ${expenditureId}, Count anterior: ${oldCount}, Count nuevo: ${count}`);
          node.data.countItems = count;
          node.data.countitems = count;
          this.gridApi.refreshCells({
            rowNodes: [node],
            columns: ['countItems'],
            force: true
          });
        }
      });
      if (!found) {
        console.warn(`   ⚠️ No se encontró el registro con ID ${expenditureId} en el grid`);
      }
    } else {
      console.warn('   ⚠️ gridApi no está disponible');
    }
  }

  loadConceptsData(expenditureId: number, successCallback: any) {
    console.log('🟢 PADRE: Cargando conceptos desde servidor para ID:', expenditureId);
    this.incomesAndExpensesService.getConceptsFromIncomesAndExpenses(expenditureId).subscribe({
      next: (data: any) => {
        console.log(`✅ PADRE: Conceptos recibidos del servidor para ID ${expenditureId}:`, data?.length || 0);
        // Acumular historial: para cada concepto con proveedor/empleado y cuenta contable, recordar la última combinación usada
        if (Array.isArray(data)) {
          data.forEach((c: any) => {
            const idExpense = c.idExpense ?? c.id_spend;
            const idContribuyente = c.idContribuyente ?? c.id_contribuyente;
            if (idExpense && idContribuyente) {
              this.conceptsHistoryBySpend.set(Number(idExpense), {
                idContribuyente: Number(idContribuyente),
                description: c.description ?? c.descconcepto ?? ''
              });
            }
          });
        }
        successCallback(data);
      },
      error: (error) => {
        console.error('❌ PADRE: Error loading concepts para ID', expenditureId, error);
        successCallback([]);
      }
    });
  }

  async saveConceptsById(expenditureId: number, data: any) {
    console.log('💾 PADRE: saveConceptsById iniciado. ID:', expenditureId);
    console.log('💾 PADRE: Data recibida:', data);

    const conceptsData = data.concepts || data;
    const subtotal = data.subtotal || 0;
    const tax = data.tax || 0;
    const total = data.total || 0;

    const newConcepts = conceptsData.filter((row: any) => row.__isNew);
    const modifiedConcepts = conceptsData.filter((row: any) => row.__modified && !row.__isNew);

    console.log('💾 PADRE: Conceptos NUEVOS:', newConcepts.length);
    console.log('💾 PADRE: Conceptos MODIFICADOS:', modifiedConcepts.length);
    console.log('💾 PADRE: Total conceptos:', conceptsData.length);

    try {
      // Guardar conceptos nuevos
      for (const concept of newConcepts) {
        const cleaned = this.cleanConceptData(concept);
        await lastValueFrom(this.incomesAndExpensesService.addConceptFromIncomesAndExpenses(cleaned));
      }

      // Actualizar conceptos modificados
      for (const concept of modifiedConcepts) {
        const cleaned = this.cleanConceptData(concept);
        await lastValueFrom(this.incomesAndExpensesService.updateConceptFromIncomesAndExpenses(concept.id, cleaned));
      }

      // Actualizar el documento principal con los totales
      const mainDocumentResponse: any[] = await lastValueFrom(
        this.incomesAndExpensesService.getIncomeAndExpenseById(expenditureId)
      );

      const mainDocument = mainDocumentResponse[0];

      // Preserve idProject from the grid node — server may return 0/null
      let currentIdProject = mainDocument.idProject ?? null;
      this.gridApi?.forEachNode((node: any) => {
        if (node.data?.id === expenditureId) currentIdProject = node.data.idProject ?? currentIdProject;
      });

      const updatedDocument = {
        ...mainDocument,
        subtotal: subtotal,
        tax: tax,
        total: total,
        countitems: conceptsData.length,
        idBranch: data.idBranch != null ? data.idBranch : mainDocument.idBranch,
        idProject: currentIdProject
      };

      const savedDocument: any = await lastValueFrom(
        this.incomesAndExpensesService.updateIncomesAndExpenses(expenditureId, updatedDocument)
      );
      const masterRow = this.incomes.find(row => String(row.id) === String(expenditureId));
      if (masterRow && !masterRow.__modified && savedDocument) {
        // Conservar la versión confirmada por el servidor, incluida modifiedAt.
        for (const key of Object.keys(masterRow)) {
          if (Object.prototype.hasOwnProperty.call(savedDocument, key)) masterRow[key] = savedDocument[key];
        }
      }

      if (newConcepts.length > 0 || modifiedConcepts.length > 0) {
        alerts.toastAlert('Conceptos guardados', 'success');
      }

      console.log('💾 PADRE: Actualizando maestro después de guardar. ID:', expenditureId);

      this.updateExpenditureCountItems(expenditureId, conceptsData.length);

      this.updateMasterRowInGrid({
        id: expenditureId,
        subtotal: subtotal,
        tax: tax,
        total: total
      });

      this.signalRService.notifyAdmonUpdate('egreso', this.idRoot);

      // Recargar saldo bancario real después de guardar
      this.administrationService.getAccountBanks(this.idRoot).subscribe((data: any) => {
        this.bankAccounts = data || [];
        this.loadSaldoCuenta();
      });

      console.log('✅ PADRE: Maestro actualizado con totales');

    } catch (error) {
      console.error('Error saving concepts:', error);
      alerts.basicAlert(
        'Error',
        'Error al guardar los conceptos.',
        'error'
      );
      throw error;
    }
  }

  async deleteConceptRow(params: any, successCallback: () => void, newCount?: number) {
    const conceptId = params.data.id;
    const expenditureId = params.data.idIncorExp;

    if (params.data.__isNew) {
      if (params.api) {
        params.api.applyTransaction({ remove: [params.data] });
      }
      successCallback();
    } else {
      try {
        await lastValueFrom(this.incomesAndExpensesService.deleteConceptFromIncomesAndExpenses(conceptId));

        // Actualizar countItems en la base de datos
        if (expenditureId && typeof newCount === 'number') {
          const mainDocResponse: any[] = await lastValueFrom(
            this.incomesAndExpensesService.getIncomeAndExpenseById(expenditureId)
          );
          if (mainDocResponse && mainDocResponse[0]) {
            const mainDoc = mainDocResponse[0];
            const updatedDoc = {
              ...mainDoc,
              countitems: newCount
            };
            await lastValueFrom(
              this.incomesAndExpensesService.updateIncomesAndExpenses(expenditureId, updatedDoc)
            );
            console.log(`✅ countItems actualizado en BD: ${newCount}`);
          }
        }

        alerts.toastAlert('Concepto eliminado', 'success');
        if (params.api) {
          params.api.applyTransaction({ remove: [params.data] });
        }
        successCallback();
      } catch (error) {
        console.error('Error deleting concept:', error);
        alerts.basicAlert('Error', 'Error al eliminar el concepto.', 'error');
      }
    }
  }

  private cleanConceptData(concept: any): any {
    const cleaned = { ...concept };
    delete cleaned.__isNew;
    delete cleaned.__modified;
    // El API define ambos identificadores como int no anulables; la tabla usa 0
    // como valor predeterminado cuando aún no se selecciona entidad o cuenta.
    const idExpense = Number(cleaned.idExpense);
    const idContribuyente = Number(cleaned.idContribuyente);
    cleaned.idExpense = Number.isFinite(idExpense) ? idExpense : 0;
    cleaned.idContribuyente = Number.isFinite(idContribuyente) ? idContribuyente : 0;
    if (cleaned.id && cleaned.id.toString().startsWith('temp_')) {
      delete cleaned.id;
    }
    return cleaned;
  }

  // ==================== MÉTODOS PARA ACTUALIZAR MAESTRO ====================

  private updateMasterRow(updatedData: any) {
    if (!this.gridApi) return;

    const rowNode = this.gridApi.getRowNode(updatedData.id.toString());
    if (rowNode) {
      const currentData = rowNode.data;
      currentData.subtotal = updatedData.subtotal;
      currentData.tax = updatedData.tax;
      currentData.total = updatedData.total;
      this.gridApi.applyTransaction({ update: [currentData] });
      console.log(`Fila maestra ${updatedData.id} actualizada con nuevos totales.`);
    }
  }

  // ==================== MÉTODOS PARA NUEVO TIPO DE GASTO ====================

  openNuevoTipoGastoModal(rowData?: any) {
    this.nuevoTipoGasto = { codigo: '', nombre: '', descripcion: '' };
    this.pendingTipoGastoRow = rowData || null;
    this.showNuevoTipoGastoModal = true;
    document.body.classList.add('modal-open');
  }

  closeNuevoTipoGastoModal() {
    this.showNuevoTipoGastoModal = false;
    document.body.classList.remove('modal-open');
  }

  async saveNuevoTipoGasto() {
    if (!this.nuevoTipoGasto.codigo?.trim() || !this.nuevoTipoGasto.nombre?.trim()) {
      alerts.basicAlert('Campos requeridos', 'El Código y el Nombre son obligatorios.', 'warning');
      return;
    }

    this.savingNuevoTipoGasto = true;
    try {
      const nuevaCuenta: ICuentaContableForm = {
        codigo:      this.nuevoTipoGasto.codigo.trim(),
        nombre:      this.nuevoTipoGasto.nombre.trim(),
        descripcion: this.nuevoTipoGasto.descripcion?.trim() || '',
        nivel:       2,
        idPadre:     undefined,
        esHoja:      false,
        activo:      true,
        idCompany:   this.idRoot
      };

      const result: any = await lastValueFrom(this.cuentasContablesService.create(nuevaCuenta));

      alerts.toastAlert('Tipo de Gasto creado correctamente', 'success');

      // Recargar cuentas nivel 2
      await this.loadCuentasContablesNivel2();

      // Asignar el nuevo tipo al registro pendiente si existe
      if (this.pendingTipoGastoRow && result?.id) {
        this.pendingTipoGastoRow.idExpend = result.id;
        this.pendingTipoGastoRow.__modified = true;
        this.notSavedChanges = true;
      }

      // Refrescar columnas para que el combo incluya el nuevo tipo
      this._colMaster = [];
      if (this.gridApi) {
        this.gridApi.setGridOption('columnDefs', this.colMaster);
        this.gridApi.refreshCells({ force: true });
      }

      this.closeNuevoTipoGastoModal();
    } catch (error: any) {
      alerts.basicAlert(
        'Error',
        `No se pudo crear el Tipo de Gasto: ${error?.error?.message || error?.message || 'Error desconocido'}`,
        'error'
      );
    } finally {
      this.savingNuevoTipoGasto = false;
    }
  }

  // ==================== MÉTODOS PARA REPORTE DE EGRESOS ====================

  openEgresoReportModal() {
    if (!this.reportEgresoStartDate || !this.reportEgresoEndDate) {
      const now = new Date();
      const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const firstDay = new Date(prev.getFullYear(), prev.getMonth(), 1);
      const lastDay  = new Date(prev.getFullYear(), prev.getMonth() + 1, 0);
      this.reportEgresoStartDate = this.formatDateForInputE(firstDay);
      this.reportEgresoEndDate   = this.formatDateForInputE(lastDay);
    }
    this.showEgresoReportModal = true;
    document.body.classList.add('modal-open');
    this.persistEgresoReportState();
  }

  closeEgresoReportModal() {
    this.showEgresoReportModal = false;
    document.body.classList.remove('modal-open');
    sessionStorage.removeItem(this.egresoReportStorageKey);
    this.pdfPreviewUrl = null;
    if (this.pdfPreviewObjectUrl) URL.revokeObjectURL(this.pdfPreviewObjectUrl);
    this.pdfPreviewObjectUrl = null;
  }

  private async showPdfPreview(pdf: any): Promise<void> {
    this.pdfPreviewUrl = null;
    if (this.pdfPreviewObjectUrl) URL.revokeObjectURL(this.pdfPreviewObjectUrl);

    await new Promise<void>((resolve, reject) => {
      try {
        pdf.getBlob((blob: Blob) => {
          try {
            this.pdfPreviewObjectUrl = URL.createObjectURL(blob);
            this.pdfPreviewUrl = this.sanitizer.bypassSecurityTrustResourceUrl(pdfPreviewUrl(this.pdfPreviewObjectUrl));
            resolve();
          } catch (error) {
            reject(error);
          }
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  private get egresoReportStorageKey(): string {
    return `smp25:egreso-report-modal:${localStorage.getItem('company') || this.idRoot || 'default'}`;
  }

  persistEgresoReportState(): void {
    if (!this.showEgresoReportModal) return;
    try {
      sessionStorage.setItem(this.egresoReportStorageKey, JSON.stringify({
        isOpen: true,
        startDate: this.reportEgresoStartDate,
        endDate: this.reportEgresoEndDate,
        reportType: this.reportEgresoType,
      }));
    } catch (error) {
      console.warn('No se pudo guardar el estado del reporte de egresos:', error);
    }
  }

  private restoreEgresoReportState(): void {
    try {
      const saved = sessionStorage.getItem(this.egresoReportStorageKey);
      if (!saved) return;
      const state = JSON.parse(saved);
      if (typeof state.startDate === 'string') this.reportEgresoStartDate = state.startDate;
      if (typeof state.endDate === 'string') this.reportEgresoEndDate = state.endDate;
      if (['listado', 'saldos', 'proveedor'].includes(state.reportType)) {
        this.reportEgresoType = state.reportType;
      }
      this.showEgresoReportModal = state.isOpen === true;
      if (this.showEgresoReportModal) document.body.classList.add('modal-open');
    } catch (error) {
      console.warn('No se pudo restaurar el estado del reporte de egresos:', error);
    }
  }

  private formatDateForInputE(date: Date): string {
    const y = date.getFullYear();
    const m = (date.getMonth() + 1).toString().padStart(2, '0');
    const d = date.getDate().toString().padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private formatCurrencyE(amount: number): string {
    return (amount || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  async generateEgresoReport() {
    if (!this.reportEgresoStartDate || !this.reportEgresoEndDate) {
      alerts.basicAlert('Error', 'Por favor seleccione ambas fechas', 'error');
      return;
    }

    if (this.reportEgresoType === 'saldos') {
      await this.generateSaldosEgresoReport();
      return;
    }

    if (this.reportEgresoType === 'proveedor') {
      await this.generateProviderGroupedEgresoReport();
      return;
    }

    const [sy, sm, sd] = this.reportEgresoStartDate.split('-');
    const [ey, em, ed] = this.reportEgresoEndDate.split('-');
    const startDate = new Date(+sy, +sm - 1, +sd);
    const endDate   = new Date(+ey, +em - 1, +ed);

    if (startDate > endDate) {
      alerts.basicAlert('Error', 'La fecha de inicio no puede ser mayor que la fecha de término', 'error');
      return;
    }

    // Filtrar egresos por rango de fecha (campo date)
    const filtered = this.incomes.filter(income => {
      if (!income.date) return false;
      const d = new Date(income.date);
      const ds = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
      return ds >= this.reportEgresoStartDate && ds <= this.reportEgresoEndDate;
    });

    if (filtered.length === 0) {
      alerts.basicAlert('Sin datos', 'No se encontraron egresos en el rango de fechas seleccionado', 'warning');
      return;
    }

    this.isGeneratingEgresoReport = true;

    try {
      const pdfMake = (await import('pdfmake/build/pdfmake')).default;
      const pdfFonts = (await import('pdfmake/build/vfs_fonts')).default;
      (pdfMake as any).vfs = (pdfFonts as any).pdfMake?.vfs || (pdfFonts as any).default?.pdfMake?.vfs;

      // Info de la empresa
      const rootResponse: any = await lastValueFrom(this.rootService.getRootbyId(this.idRoot));
      const companyName: string = rootResponse?.name || rootResponse?.nameCompany || 'Empresa';
      const logoBase64 = rootResponse?.picture
        ? await this.base64EncodeService.convertImageToBase64(rootResponse.picture)
        : null;

      // Cuenta bancaria seleccionada
      const selectedAccount = this.bankAccounts.find(a => a.id === this._idAccount);
      const cuentaName = selectedAccount ? `${selectedAccount.nameAccount} - ${selectedAccount.bankName}` : '';

      // Período texto
      const meses = ['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];
      const startDateObj = new Date(+sy, +sm - 1, 1);
      const endDateObj   = new Date(+ey, +em - 1, 1);
      let periodText = '';
      if (+sy === +ey && +sm === +em) {
        periodText = `MES DE ${meses[startDateObj.getMonth()]} ${sy}`;
      } else if (+sy === +ey) {
        periodText = `PERIODO DE ${meses[startDateObj.getMonth()]} A ${meses[endDateObj.getMonth()]} ${sy}`;
      } else {
        periodText = `PERIODO DE ${meses[startDateObj.getMonth()]} ${sy} A ${meses[endDateObj.getMonth()]} ${ey}`;
      }

      // Encabezado de tabla (20 columnas)
      const tableBody: any[] = [[
        { text: 'EMPRESA',          style: 'th', alignment: 'center' },
        { text: 'PROYECTO',         style: 'th', alignment: 'center' },
        { text: 'FECHA',            style: 'th', alignment: 'center' },
        { text: 'MES',              style: 'th', alignment: 'center' },
        { text: 'AÑO',              style: 'th', alignment: 'center' },
        { text: '# DOCUMENTO',      style: 'th', alignment: 'center' },
        { text: 'CLASIFICACIÓN',    style: 'th', alignment: 'left'   },
        { text: 'SUBCLASIFICACIÓN', style: 'th', alignment: 'left'   },
        { text: 'CONCEPTO',         style: 'th', alignment: 'left'   },
        { text: 'IMP. S/IVA',       style: 'th', alignment: 'right'  },
        { text: 'IVA',              style: 'th', alignment: 'right'  },
        { text: 'OTROS IMP.',       style: 'th', alignment: 'right'  },
        { text: 'IMPORTE TOTAL',    style: 'th', alignment: 'right'  },
        { text: '# FACTURA',        style: 'th', alignment: 'center' },
        { text: 'PROVEEDOR',        style: 'th', alignment: 'left'   },
        { text: 'TIPO DE PAGO',     style: 'th', alignment: 'center' },
        { text: 'CUENTA',           style: 'th', alignment: 'left'   },
        { text: 'OBSERVACIONES',    style: 'th', alignment: 'left'   },
      ]];

      let totalSubtotal = 0;
      let totalIva = 0;
      let totalGeneral = 0;

      filtered.forEach(income => {
        const project = this.projects.find(p => p.id === income.idProject);
        const clasificacion = this.cuentasContablesNivel2?.find(c => c.id === income.idExpend);
        const claseText = clasificacion ? `${clasificacion.codigo} - ${clasificacion.nombre}` : '';
        const dateObj = income.date ? new Date(income.date) : null;
        const anio = dateObj ? dateObj.getFullYear().toString() : '';
        const uuid = income.uuid && income.uuid !== 'NA' ? income.uuid.substring(0, 12) + '...' : (income.numberDocument || '');

        totalSubtotal  += income.subtotal || 0;
        totalIva       += income.tax || 0;
        totalGeneral   += income.total || 0;

        tableBody.push([
          { text: companyName,                                  style: 'td', alignment: 'left'   },
          { text: project?.name || '',                          style: 'td', alignment: 'left'   },
          { text: this.formatDate(income.date),                 style: 'td', alignment: 'center' },
          { text: income.paymentMonth || '',                    style: 'td', alignment: 'center' },
          { text: anio,                                         style: 'td', alignment: 'center' },
          { text: income.numberDocument || '',                  style: 'td', alignment: 'center' },
          { text: claseText,                                    style: 'td', alignment: 'left'   },
          { text: '',                                           style: 'td', alignment: 'left'   },
          { text: income.description || '',                     style: 'td', alignment: 'left'   },
          { text: `$${this.formatCurrencyE(income.subtotal)}`,  style: 'td', alignment: 'right' },
          { text: `$${this.formatCurrencyE(income.tax)}`,       style: 'td', alignment: 'right' },
          { text: '$0.00',                                      style: 'td', alignment: 'right'  },
          { text: `$${this.formatCurrencyE(income.total)}`,     style: 'td', alignment: 'right' },
          { text: uuid,                                         style: 'td', alignment: 'center' },
          { text: '',                                           style: 'td', alignment: 'left'   },
          { text: income.status || '',                          style: 'td', alignment: 'center' },
          { text: cuentaName,                                   style: 'td', alignment: 'left'   },
          { text: income.observations || income.comments || '', style: 'td', alignment: 'left'   },
        ]);
      });

      // Fila de totales (18 columnas)
      tableBody.push([
        { text: 'TOTAL', colSpan: 9, style: 'totalLabel', alignment: 'right', bold: true, border: [false, true, false, false] },
        {}, {}, {}, {}, {}, {}, {}, {},
        { text: `$${this.formatCurrencyE(totalSubtotal)}`, style: 'totalValue', alignment: 'right', border: [false, true, false, false], bold: true },
        { text: `$${this.formatCurrencyE(totalIva)}`,      style: 'totalValue', alignment: 'right', border: [false, true, false, false], bold: true },
        { text: '$0.00',                                   style: 'totalValue', alignment: 'right', border: [false, true, false, false] },
        { text: `$${this.formatCurrencyE(totalGeneral)}`,  style: 'totalValue', alignment: 'right', border: [false, true, false, false], bold: true, color: '#cc0000' },
        { text: '', border: [false, true, false, false] },
        { text: '', border: [false, true, false, false] },
        { text: '', border: [false, true, false, false] },
        { text: '', border: [false, true, false, false] },
        { text: '', border: [false, true, false, false] },
      ]);

      // Celda del logo
      const logoCell: any = logoBase64
        ? { image: logoBase64, width: 70, alignment: 'left' }
        : { text: companyName, bold: true, fontSize: 11, alignment: 'left' };

      const docDefinition: any = {
        pageSize: 'A3',
        pageOrientation: 'landscape',
        pageMargins: [20, 60, 20, 40],
        footer: (currentPage: number, pageCount: number) => ({
          text: `Página ${currentPage} / ${pageCount}`,
          alignment: 'center',
          fontSize: 7,
          margin: [0, 10, 0, 0]
        }),
        header: () => ({
          margin: [20, 8, 20, 0],
          table: {
            widths: ['20%', '*', '25%'],
            body: [[
              logoCell,
              {
                stack: [
                  { text: 'Concentrado de Egresos', style: 'reportTitle', alignment: 'center' },
                  { text: 'Sistema de Gestión de Calidad', fontSize: 8, alignment: 'center', color: '#555' },
                  { text: periodText, fontSize: 7, alignment: 'center', color: '#333', margin: [0, 2, 0, 0] },
                ]
              },
              {
                stack: [
                  { text: 'Referencia: ICO-ADM-SGC-005', fontSize: 7, alignment: 'right' },
                  { text: 'Código:     HCO-ADM-FO-016',  fontSize: 7, alignment: 'right' },
                  { text: 'Rev.:       01',               fontSize: 7, alignment: 'right' },
                ]
              }
            ]]
          },
          layout: 'noBorders'
        }),
        content: [
          {
            table: {
              headerRows: 1,
              widths: [55, 52, 38, 38, 24, 44, 65, 55, 65, 42, 34, 36, 46, 50, 52, 40, 65, 60],
              body: tableBody
            },
            layout: {
              hLineWidth:  (i: number, node: any) => (i === 0 || i === 1 || i === node.table.body.length) ? 1 : 0.3,
              vLineWidth:  () => 0.3,
              hLineColor:  () => '#aaa',
              vLineColor:  () => '#ccc',
              fillColor:   (rowIndex: number) => rowIndex === 0 ? '#1a5276' : (rowIndex % 2 === 0 ? '#eaf4fb' : null),
            }
          }
        ],
        styles: {
          reportTitle: { fontSize: 12, bold: true, color: '#1a5276' },
          th:          { fontSize: 6, bold: true, color: '#ffffff', margin: [1, 2, 1, 2] },
          td:          { fontSize: 6, color: '#222', margin: [1, 1, 1, 1] },
          totalLabel:  { fontSize: 7, bold: true },
          totalValue:  { fontSize: 7, bold: true },
        }
      };

      const pdf = pdfMake.createPdf(docDefinition);
      await this.showPdfPreview(pdf);

      this.trackingService.addLog(
        this.trackingService.getnameComp(),
        `Reporte de Egresos generado: ${this.reportEgresoStartDate} al ${this.reportEgresoEndDate}`,
        'Egresos - Reporte',
        this.trackingService.getEmail()
      );

    } catch (error) {
      console.error('Error generando reporte de egresos:', error);
      alerts.basicAlert('Error', 'Error al generar el reporte PDF', 'error');
    } finally {
      this.isGeneratingEgresoReport = false;
    }
  }

  // ==================== REPORTE AGRUPADO POR PROVEEDOR ====================

  private async generateProviderGroupedEgresoReport() {
    const startDate = new Date(`${this.reportEgresoStartDate}T00:00:00`);
    const endDate = new Date(`${this.reportEgresoEndDate}T00:00:00`);

    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || startDate > endDate) {
      alerts.basicAlert('Error', 'El rango de fechas seleccionado no es válido', 'error');
      return;
    }

    const expenditures = this.incomes.filter((income: any) => {
      if (!income.date) return false;
      const date = new Date(income.date);
      const dateText = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      return dateText >= this.reportEgresoStartDate && dateText <= this.reportEgresoEndDate;
    });

    if (!expenditures.length) {
      alerts.basicAlert('Sin datos', 'No se encontraron egresos en el rango de fechas seleccionado', 'warning');
      return;
    }

    this.isGeneratingEgresoReport = true;

    try {
      // El proveedor se guarda en el concepto, por ello se consultan los conceptos de cada egreso.
      const expendituresWithConcepts = await Promise.all(expenditures.map(async (expenditure: any) => {
        try {
          const concepts: any = await lastValueFrom(
            this.incomesAndExpensesService.getConceptsFromIncomesAndExpenses(expenditure.id)
          );
          return { expenditure, concepts: Array.isArray(concepts) ? concepts : [] };
        } catch (error) {
          console.error(`Error cargando conceptos del egreso ${expenditure.id}:`, error);
          return { expenditure, concepts: [] };
        }
      }));

      const groups = new Map<string, {
        name: string;
        details: any[];
        subtotal: number;
        iva: number;
        total: number;
      }>();

      expendituresWithConcepts.forEach(({ expenditure, concepts }) => {
        concepts
          .filter((concept: any) => String(concept.typeExpense || '').trim().toUpperCase() === 'PROVEEDORES')
          .forEach((concept: any) => {
            const providerId = concept.idExpense;
            const provider = this.providers.find((item: any) => String(item.id) === String(providerId));
            const providerName = provider?.name || `Proveedor no registrado (${providerId || 'sin asignar'})`;
            const groupKey = String(providerId || providerName);
            const subtotal = (Number(concept.quantity) || 0) * (Number(concept.price) || 0);
            const iva = concept.iva ? subtotal * 0.16 : 0;
            const total = subtotal + iva;

            if (!groups.has(groupKey)) {
              groups.set(groupKey, { name: providerName, details: [], subtotal: 0, iva: 0, total: 0 });
            }

            const group = groups.get(groupKey)!;
            group.details.push({
              date: concept.dateExpend || expenditure.date,
              document: expenditure.numberDocument || '',
              invoice: expenditure.uuid && expenditure.uuid !== 'NA' ? expenditure.uuid : '',
              project: this.projects.find((project: any) => project.id === expenditure.idProject)?.name || '',
              description: concept.description || expenditure.description || '',
              subtotal,
              iva,
              total
            });
            group.subtotal += subtotal;
            group.iva += iva;
            group.total += total;
          });
      });

      const providerGroups = Array.from(groups.values())
        .sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));

      if (!providerGroups.length) {
        alerts.basicAlert('Sin datos', 'No hay conceptos asignados a proveedores en el rango seleccionado', 'info');
        return;
      }

      const pdfMake = (await import('pdfmake/build/pdfmake')).default;
      const pdfFonts = (await import('pdfmake/build/vfs_fonts')).default;
      (pdfMake as any).vfs = (pdfFonts as any).pdfMake?.vfs || (pdfFonts as any).default?.pdfMake?.vfs;

      const rootResponse: any = await lastValueFrom(this.rootService.getRootbyId(this.idRoot));
      const companyName = rootResponse?.name || rootResponse?.nameCompany || 'Empresa';
      const logoBase64 = rootResponse?.picture
        ? await this.base64EncodeService.convertImageToBase64(rootResponse.picture)
        : null;
      const selectedAccount = this.bankAccounts.find((account: any) => account.id === this._idAccount);
      const accountName = selectedAccount ? `${selectedAccount.nameAccount} - ${selectedAccount.bankName}` : 'Cuenta bancaria';
      const periodText = `${this.formatDate(this.reportEgresoStartDate)} al ${this.formatDate(this.reportEgresoEndDate)}`;

      const detailBody: any[] = [[
        { text: 'FECHA', style: 'th', alignment: 'center' },
        { text: '# DOCUMENTO', style: 'th', alignment: 'center' },
        { text: 'PROYECTO', style: 'th', alignment: 'left' },
        { text: '# FACTURA', style: 'th', alignment: 'left' },
        { text: 'CONCEPTO', style: 'th', alignment: 'left' },
        { text: 'IMP. S/IVA', style: 'th', alignment: 'right' },
        { text: 'IVA', style: 'th', alignment: 'right' },
        { text: 'IMPORTE TOTAL', style: 'th', alignment: 'right' }
      ]];

      providerGroups.forEach((group) => {
        detailBody.push([
          { text: `PROVEEDOR: ${group.name}`, colSpan: 8, style: 'providerGroup' },
          {}, {}, {}, {}, {}, {}, {}
        ]);

        group.details
          .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
          .forEach((detail) => detailBody.push([
            { text: this.formatDate(detail.date), style: 'td', alignment: 'center' },
            { text: detail.document, style: 'td', alignment: 'center' },
            { text: detail.project, style: 'td' },
            { text: detail.invoice, style: 'td' },
            { text: detail.description, style: 'td' },
            { text: `$${this.formatCurrencyE(detail.subtotal)}`, style: 'td', alignment: 'right' },
            { text: `$${this.formatCurrencyE(detail.iva)}`, style: 'td', alignment: 'right' },
            { text: `$${this.formatCurrencyE(detail.total)}`, style: 'td', alignment: 'right' }
          ]));

        detailBody.push([
          { text: `Subtotal ${group.name}`, colSpan: 5, style: 'subtotalLabel', alignment: 'right' },
          {}, {}, {}, {},
          { text: `$${this.formatCurrencyE(group.subtotal)}`, style: 'subtotalValue', alignment: 'right' },
          { text: `$${this.formatCurrencyE(group.iva)}`, style: 'subtotalValue', alignment: 'right' },
          { text: `$${this.formatCurrencyE(group.total)}`, style: 'subtotalValue', alignment: 'right' }
        ]);
      });

      const summaryBody: any[] = [[
        { text: 'PROVEEDOR', style: 'th', alignment: 'left' },
        { text: 'IMP. S/IVA', style: 'th', alignment: 'right' },
        { text: 'IVA', style: 'th', alignment: 'right' },
        { text: 'IMPORTE TOTAL', style: 'th', alignment: 'right' }
      ]];
      const reportTotals = providerGroups.reduce((totals, group) => {
        summaryBody.push([
          { text: group.name, style: 'td' },
          { text: `$${this.formatCurrencyE(group.subtotal)}`, style: 'td', alignment: 'right' },
          { text: `$${this.formatCurrencyE(group.iva)}`, style: 'td', alignment: 'right' },
          { text: `$${this.formatCurrencyE(group.total)}`, style: 'td', alignment: 'right' }
        ]);
        totals.subtotal += group.subtotal;
        totals.iva += group.iva;
        totals.total += group.total;
        return totals;
      }, { subtotal: 0, iva: 0, total: 0 });

      summaryBody.push([
        { text: 'TOTAL GENERAL', style: 'subtotalLabel', alignment: 'right' },
        { text: `$${this.formatCurrencyE(reportTotals.subtotal)}`, style: 'subtotalValue', alignment: 'right' },
        { text: `$${this.formatCurrencyE(reportTotals.iva)}`, style: 'subtotalValue', alignment: 'right' },
        { text: `$${this.formatCurrencyE(reportTotals.total)}`, style: 'subtotalValue', alignment: 'right' }
      ]);

      // Grafica de pastel (SVG, se ve nitido a cualquier zoom) + leyenda,
      // mayor a menor importe.
      const pieColors = ['#1a5276', '#2e86c1', '#48c9b0', '#f4d03f', '#e67e22', '#c0392b', '#8e44ad', '#16a085', '#7f8c8d', '#2c3e50'];
      const rankedProviders = [...providerGroups].sort((a, b) => b.total - a.total);
      const pieTotal = rankedProviders.reduce((sum, group) => sum + group.total, 0) || 1;
      const pieRadius = 110;
      const pieCenter = pieRadius + 10;
      const pieSize = pieCenter * 2;
      let currentAngle = -Math.PI / 2;
      const pieSlicesSvg = rankedProviders.map((group, index) => {
        const color = pieColors[index % pieColors.length];
        const fraction = group.total / pieTotal;
        if (fraction >= 0.9999) {
          return `<circle cx="${pieCenter}" cy="${pieCenter}" r="${pieRadius}" fill="${color}" stroke="#ffffff" stroke-width="1" />`;
        }
        const angle = fraction * Math.PI * 2;
        const startAngle = currentAngle;
        const endAngle = currentAngle + angle;
        currentAngle = endAngle;
        const x1 = (pieCenter + pieRadius * Math.cos(startAngle)).toFixed(2);
        const y1 = (pieCenter + pieRadius * Math.sin(startAngle)).toFixed(2);
        const x2 = (pieCenter + pieRadius * Math.cos(endAngle)).toFixed(2);
        const y2 = (pieCenter + pieRadius * Math.sin(endAngle)).toFixed(2);
        const largeArc = angle > Math.PI ? 1 : 0;
        return `<path d="M ${pieCenter},${pieCenter} L ${x1},${y1} A ${pieRadius},${pieRadius} 0 ${largeArc} 1 ${x2},${y2} Z" fill="${color}" stroke="#ffffff" stroke-width="1" />`;
      }).join('');
      const pieSvg = `<svg width="${pieSize}" height="${pieSize}" viewBox="0 0 ${pieSize} ${pieSize}">${pieSlicesSvg}</svg>`;

      const pieLegend = rankedProviders.map((group, index) => ({
        columns: [
          { canvas: [{ type: 'rect', x: 0, y: 2, w: 10, h: 10, color: pieColors[index % pieColors.length] }], width: 14 },
          { text: group.name, fontSize: 8, width: 190 },
          { text: `$${this.formatCurrencyE(group.total)}`, fontSize: 8, width: 90, alignment: 'right' },
          { text: `${((group.total / pieTotal) * 100).toFixed(1)}%`, fontSize: 8, width: 45, alignment: 'right' }
        ],
        columnGap: 6,
        margin: [0, 2, 0, 2]
      }));

      const logoCell = logoBase64
        ? { image: logoBase64, width: 55, alignment: 'left' }
        : { text: companyName, bold: true, fontSize: 10, alignment: 'left' };
      const docDefinition: any = {
        pageSize: 'A4',
        pageOrientation: 'landscape',
        pageMargins: [25, 60, 25, 40],
        header: () => ({
          margin: [25, 8, 25, 0],
          table: {
            widths: ['16%', '*', '25%'],
            body: [[
              logoCell,
              {
                stack: [
                  { text: 'Concentrado de Egresos por Proveedor', style: 'reportTitle', alignment: 'center' },
                  { text: companyName, fontSize: 8, alignment: 'center' },
                  { text: `Periodo: ${periodText}`, fontSize: 7, alignment: 'center', color: '#555' }
                ]
              },
              { text: `Cuenta: ${accountName}`, fontSize: 7, alignment: 'right' }
            ]]
          },
          layout: 'noBorders'
        }),
        footer: (currentPage: number, pageCount: number) => ({
          text: `Página ${currentPage} / ${pageCount}`,
          alignment: 'center',
          fontSize: 7,
          margin: [0, 10, 0, 0]
        }),
        content: [
          {
            table: { headerRows: 1, widths: [48, 58, 100, 85, '*', 62, 52, 68], body: detailBody },
            layout: {
              hLineWidth: (index: number) => index === 0 || index === 1 ? 1 : 0.3,
              vLineWidth: () => 0.3,
              hLineColor: () => '#b7c6d1',
              vLineColor: () => '#d3dce3',
              fillColor: (rowIndex: number) => rowIndex === 0 ? '#1a5276' : null
            }
          },
          {
            text: 'Totalizado por Proveedor',
            style: 'summaryTitle',
            pageBreak: 'before'
          },
          {
            table: { headerRows: 1, widths: ['*', 100, 80, 110], body: summaryBody },
            layout: 'lightHorizontalLines'
          },
          {
            text: 'Gráfica de Proveedores',
            style: 'summaryTitle',
            pageBreak: 'before'
          },
          {
            columns: [
              { svg: pieSvg, width: pieSize },
              { width: 20, text: '' },
              { stack: pieLegend, width: '*' }
            ]
          }
        ],
        styles: {
          reportTitle: { fontSize: 12, bold: true, color: '#1a5276' },
          summaryTitle: { fontSize: 14, bold: true, color: '#1a5276', margin: [0, 0, 0, 12] },
          th: { fontSize: 7, bold: true, color: '#ffffff', margin: [2, 3, 2, 3] },
          td: { fontSize: 7, color: '#222', margin: [2, 2, 2, 2] },
          providerGroup: { fontSize: 8, bold: true, color: '#1a5276', fillColor: '#d9edf7', margin: [3, 3, 3, 3] },
          subtotalLabel: { fontSize: 8, bold: true, color: '#1a5276', margin: [2, 3, 2, 3] },
          subtotalValue: { fontSize: 8, bold: true, color: '#1a5276', margin: [2, 3, 2, 3] }
        }
      };

      const pdf = pdfMake.createPdf(docDefinition);
      await this.showPdfPreview(pdf);

      this.trackingService.addLog(
        this.trackingService.getnameComp(),
        `Reporte agrupado por proveedor generado: ${this.reportEgresoStartDate} al ${this.reportEgresoEndDate}`,
        'Egresos - Reporte por proveedor',
        this.trackingService.getEmail()
      );
    } catch (error) {
      console.error('Error generando reporte de egresos por proveedor:', error);
      alerts.basicAlert('Error', 'Error al generar el reporte PDF por proveedor', 'error');
    } finally {
      this.isGeneratingEgresoReport = false;
    }
  }

  // ==================== REPORTE DE SALDOS (EGRESOS) ====================

  private async generateSaldosEgresoReport() {
    this.isGeneratingEgresoReport = true;
    try {
      const selectedAccount = this.bankAccounts.find((a: any) => a.id === this.idAccount);
      const accountName = selectedAccount
        ? `${selectedAccount.nameAccount} - ${selectedAccount.bankName}`
        : 'Cuenta';

      const response: any = await lastValueFrom(
        this.administrationService.getBalance(this.idAccount)
      );

      if (!response || !response.hasData || !response.data || response.data.length === 0) {
        alerts.basicAlert('Aviso', 'No hay movimientos disponibles para esta cuenta', 'info');
        return;
      }

      const filtered = response.data.filter((item: any) => {
        if (!item.fecha) return false;
        const d = new Date(item.fecha);
        if (isNaN(d.getTime())) return false;
        const ds = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
        return ds >= this.reportEgresoStartDate && ds <= this.reportEgresoEndDate;
      });

      if (filtered.length === 0) {
        alerts.basicAlert('Sin datos', 'No hay movimientos en el rango de fechas seleccionado', 'info');
        return;
      }

      let logoData: string | null = null;
      try {
        const rootData: any = await lastValueFrom(this.rootService.getRootbyId(this.idRoot || 1));
        if (rootData?.picture) {
          logoData = await this.base64EncodeService.convertImageToBase64(rootData.picture);
        }
      } catch {}

      const pdfMake = (await import('pdfmake/build/pdfmake')).default;
      const pdfFonts = (await import('pdfmake/build/vfs_fonts')).default;
      pdfMake.vfs = pdfFonts as unknown as Record<string, string>;

      const period = `Del ${this.reportEgresoStartDate} al ${this.reportEgresoEndDate}`;

      const tableRows: any[] = [[
        { text: 'NUMERO DOCUMENTO', style: 'th' },
        { text: 'FECHA',            style: 'th' },
        { text: 'DESCRIPCION',      style: 'th' },
        { text: 'TIPO',             style: 'th' },
        { text: 'DEPOSITO',         style: 'th' },
        { text: 'GASTO',            style: 'th' },
        { text: 'SALDO',            style: 'th' },
      ]];

      let totalDeposito = 0;
      let totalGasto = 0;

      filtered.forEach((item: any, idx: number) => {
        const bg = idx % 2 === 0 ? '#eaf4fb' : '#ffffff';
        const deposito = parseFloat(item.deposito) || 0;
        const gasto    = parseFloat(item.gasto)    || 0;
        const saldo    = parseFloat(item.saldo)    || 0;
        totalDeposito += deposito;
        totalGasto    += gasto;

        const fechaDisplay = (() => {
          try {
            const d = new Date(item.fecha);
            return isNaN(d.getTime()) ? (item.fecha || '') :
              `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
          } catch { return item.fecha || ''; }
        })();

        tableRows.push([
          { text: item.numeroDocumento || '', style: 'td', fillColor: bg },
          { text: fechaDisplay, style: 'td', fillColor: bg, alignment: 'center' },
          { text: item.descripcion || '', style: 'td', fillColor: bg },
          { text: item.tipo || '', style: 'td', fillColor: bg, alignment: 'center' },
          { text: deposito > 0 ? `$${this.formatCurrencyE(deposito)}` : '', style: 'td', fillColor: bg, alignment: 'right', color: '#008000' },
          { text: gasto > 0 ? `$${this.formatCurrencyE(gasto)}` : '', style: 'td', fillColor: bg, alignment: 'right', color: '#CC0000' },
          { text: `$${this.formatCurrencyE(saldo)}`, style: 'td', fillColor: bg, alignment: 'right', color: saldo >= 0 ? '#000080' : '#CC0000' },
        ]);
      });

      tableRows.push([
        { text: 'TOTAL', colSpan: 4, style: 'totalLabel', alignment: 'right', bold: true, border: [false, true, false, false] },
        {}, {}, {},
        { text: `$${this.formatCurrencyE(totalDeposito)}`, style: 'totalValue', alignment: 'right', border: [false, true, false, false], bold: true, color: '#008000' },
        { text: `$${this.formatCurrencyE(totalGasto)}`, style: 'totalValue', alignment: 'right', border: [false, true, false, false], bold: true, color: '#CC0000' },
        { text: '', border: [false, true, false, false] },
      ]);

      const docDefinition: any = {
        pageSize: 'LETTER',
        pageOrientation: 'landscape',
        pageMargins: [20, 60, 20, 40],
        header: (currentPage: number, pageCount: number) => ({
          columns: [
            logoData
              ? { image: logoData, width: 60, margin: [20, 10, 0, 0] }
              : { text: '', width: 60, margin: [20, 10, 0, 0] },
            {
              stack: [
                { text: 'ESTADO DE CUENTA / REPORTE DE SALDOS', fontSize: 11, bold: true, alignment: 'center' },
                { text: accountName, fontSize: 9, alignment: 'center', color: '#444' },
                { text: period, fontSize: 8, alignment: 'center', color: '#666' },
              ],
              margin: [0, 10, 0, 0]
            },
            {
              stack: [
                { text: 'Referencia: EST-CTB', fontSize: 7, alignment: 'right', color: '#666' },
                { text: 'Código: 09', fontSize: 7, alignment: 'right', color: '#666' },
                { text: 'Rev: 00', fontSize: 7, alignment: 'right', color: '#666' },
                { text: `Pág. ${currentPage}/${pageCount}`, fontSize: 7, alignment: 'right', color: '#666' },
              ],
              margin: [0, 10, 20, 0]
            }
          ]
        }),
        content: [{
          table: {
            headerRows: 1,
            widths: [85, 65, '*', 65, 70, 70, 70],
            body: tableRows,
          },
          layout: {
            hLineWidth: (i: number, node: any) => (i === 0 || i === node.table.body.length) ? 1 : 0.3,
            vLineWidth: () => 0.3,
            hLineColor: () => '#aaa',
            vLineColor: () => '#aaa',
          }
        }],
        styles: {
          th:         { fontSize: 7, bold: true, color: '#FFFFFF', fillColor: '#1a5276', alignment: 'center', margin: [2, 3, 2, 3] },
          td:         { fontSize: 7, margin: [2, 2, 2, 2] },
          totalLabel: { fontSize: 7, margin: [2, 3, 2, 3] },
          totalValue: { fontSize: 7, margin: [2, 3, 2, 3] },
        }
      };

      const pdf = pdfMake.createPdf(docDefinition);
      await this.showPdfPreview(pdf);
      this.trackingService.addLog(
        this.trackingService.getnameComp(),
        `Reporte de Saldos generado: ${this.reportEgresoStartDate} al ${this.reportEgresoEndDate}`,
        'Egresos - Saldos',
        this.trackingService.getEmail()
      );
    } catch (error) {
      console.error('Error al generar reporte de saldos:', error);
      alerts.basicAlert('Error', 'Error al generar el reporte de saldos', 'error');
    } finally {
      this.isGeneratingEgresoReport = false;
    }
  }

  private updateMasterRowInGrid(updatedData: { id: number; subtotal: number; tax: number; total: number }) {
    console.log('🔄 updateMasterRowInGrid iniciado con:', updatedData);

    if (!this.gridApi) {
      console.log('❌ gridApi no disponible');
      return;
    }

    if (!updatedData?.id) {
      console.log('❌ updatedData o id no válidos');
      return;
    }

    const selectedNodes = this.gridApi.getSelectedNodes();
    const currentSelectedId = selectedNodes.length > 0 ? selectedNodes[0].data.id : null;
    console.log('🔖 Selección actual guardada:', currentSelectedId);

    console.log('🔍 Buscando nodo con ID:', updatedData.id.toString());
    const rowNode = this.gridApi.getRowNode(updatedData.id.toString());
    console.log('🎯 Nodo encontrado:', !!rowNode);

    if (rowNode) {
      console.log('📝 Datos actuales del nodo:', {
        id: rowNode.data.id,
        subtotal_actual: rowNode.data.subtotal,
        tax_actual: rowNode.data.tax,
        total_actual: rowNode.data.total
      });

      const currentData = rowNode.data;
      currentData.subtotal = updatedData.subtotal;
      currentData.tax = updatedData.tax;
      currentData.total = updatedData.total;

      console.log('📝 Datos después de actualizar:', {
        id: currentData.id,
        subtotal_nuevo: currentData.subtotal,
        tax_nuevo: currentData.tax,
        total_nuevo: currentData.total
      });

      console.log('🔄 Aplicando transacción...');
      this.gridApi.applyTransaction({ update: [currentData] });
      console.log('✅ Transacción aplicada');

      setTimeout(() => {
        this.gridApi.refreshCells({
          rowNodes: [rowNode],
          columns: ['subtotal', 'tax', 'total'],
          force: true
        });
        console.log('✅ Celdas refrescadas');
      }, 100);

      console.log(`✅ Fila maestra ${updatedData.id} actualizada con nuevos totales.`);

      if (currentSelectedId === updatedData.id) {
        console.log('🔖 Restaurando selección...');
        setTimeout(() => {
          const updatedNode = this.gridApi.getRowNode(updatedData.id.toString());
          if (updatedNode) {
            updatedNode.setSelected(true);
            this.gridApi.ensureNodeVisible(updatedNode);
            console.log('✅ Selección restaurada');
          } else {
            console.log('❌ No se pudo restaurar la selección');
          }
        }, 50);
      }
    } else {
      console.warn(`⚠️ No se encontró la fila ${updatedData.id} en el grid.`);

      console.log('🔄 Ejecutando Plan B - Actualizar array local...');
      const itemIndex = this.incomes.findIndex(item => item.id === updatedData.id);
      console.log('🔍 Índice en array local:', itemIndex);

      if (itemIndex !== -1) {
        this.incomes[itemIndex].subtotal = updatedData.subtotal;
        this.incomes[itemIndex].tax = updatedData.tax;
        this.incomes[itemIndex].total = updatedData.total;

        setTimeout(() => {
          if (currentSelectedId) {
            console.log('🔖 Intentando restaurar selección después de Plan B...');
            const nodeToSelect = this.gridApi.getRowNode(currentSelectedId.toString());
            if (nodeToSelect) {
              nodeToSelect.setSelected(true);
              this.gridApi.ensureNodeVisible(nodeToSelect);
              console.log('✅ Selección restaurada (Plan B)');
            } else {
              console.log('❌ No se pudo restaurar la selección (Plan B)');
            }
          }
        }, 100);
      } else {
        console.log('❌ No se encontró el item en el array local');
      }
    }
  }

}
