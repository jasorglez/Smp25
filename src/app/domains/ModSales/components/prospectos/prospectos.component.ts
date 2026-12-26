import { Component, effect, inject, OnInit } from '@angular/core';
import { lastValueFrom } from 'rxjs';
import { ActivatedRoute } from '@angular/router';
import { InegiService } from 'app/services/inegi.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AgGridModule } from 'ag-grid-angular';
import { ColDef, GridApi, GridReadyEvent } from 'ag-grid-enterprise';
import { AG_GRID_LOCALE_ES } from 'assets/i18n/ag-grid.locale.es';
import { ProspectosService, Prospecto, ESTADOS_PROSPECTO, GIROS_PROSPECTO, FUENTES_PROSPECTO, calcularScore, nivelScore, fechaProspecto } from 'app/services/prospectos.service';
import { AgendaService, NotificationConfig } from 'app/services/agenda.service';
import { Timestamp, Firestore, addDoc, collection } from '@angular/fire/firestore';
import { SignalsService } from 'app/services/signals.service';
import { UsersService } from 'app/services/users.service';
import { ProspectosDetailWrapperComponent } from './prospectos-detail-wrapper.component';
import { ButtonCellRendererIncomeComponent } from 'app/domains/ModAdmon/components/income/button-cell-renderer-income.component';
import { StoragesService } from 'app/services/storages.service';
import { CustomersService } from 'app/services/customers.service';
import { AdministrationService } from 'app/services/administration.service';
import { IncomesAndExpensesService } from 'app/services/incomes-and-expenses.service';
import { ESTADOS_MEXICO, getMunicipiosByEstado, normalizeEstadoMexicoName, normalizeMunicipioMexicoName } from 'app/shared/catalogs/municipios-mexico';
import { TrackingService } from 'app/services/tracking.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-prospectos',
  standalone: true,
  imports: [CommonModule, FormsModule, AgGridModule, ProspectosDetailWrapperComponent, ButtonCellRendererIncomeComponent],
  templateUrl: './prospectos.component.html',
  styleUrl: './prospectos.component.scss',
})
export class ProspectosComponent implements OnInit {
  private svc        = inject(ProspectosService);
  private agendaSvc  = inject(AgendaService);
  private signalsSvc = inject(SignalsService);
  private usersSvc   = inject(UsersService);
  private storageSvc = inject(StoragesService);
  private customersSvc = inject(CustomersService);
  private administrationSvc = inject(AdministrationService);
  private incomesSvc = inject(IncomesAndExpensesService);
  private inegiSvc       = inject(InegiService);
  private trackingService = inject(TrackingService);
  private firestore      = inject(Firestore);
  private route      = inject(ActivatedRoute);
  private _colDefs: ColDef[] = [];
  private prospectosRootLoaded: number | null = null;

  notifConfig: NotificationConfig | null = null;

  // ── Pestañas ─────────────────────────────────────────────────────────────
  activeTab: 'prospectos' | 'plantillas' | 'reportes' | 'alertas' = 'prospectos';
  savingPlantillas = false;

  // ── Plantillas de mensaje por giro ({empresa} se reemplaza con el nombre real) ──
  private readonly MENSAJES_DEFAULT: Record<string, string> = {
    'Servicios': `Hola {empresa}, buen día.\n\n¿Le gustaría generar ingresos adicionales sin inversión?\n\nEn BI2 desarrollamos software, buscamos despachos contables como aliados comerciales para ofrecer ERP, Construcción, Administración, Municipios, Escuelas, Puntos Ventas, Bot Whatsapp e Inteligencia Artificial a sus clientes, con atractivas comisiones por cada venta.\n\n¿Podemos agendar una llamada de 10 minutos para explicarle el programa?\n\nSaludos.\nJosé Angel Soriano | BI2\nwww.bi2.mx\nwww.youtube.com/@bi2mx`,
    'Restaurante':  `Hola {empresa}, buen día.\n\n[Mensaje para Restaurantes — pendiente redactar]\n\nSaludos.\nJosé Angel Soriano | BI2\nwww.bi2.mx`,
    'Clínica':      `Hola {empresa}, buen día.\n\n[Mensaje para Clínicas — pendiente redactar]\n\nSaludos.\nJosé Angel Soriano | BI2\nwww.bi2.mx`,
    'Escuela':      `Hola {empresa}, buen día.\n\n[Mensaje para Escuelas — pendiente redactar]\n\nSaludos.\nJosé Angel Soriano | BI2\nwww.bi2.mx`,
    'Construcción': `Hola {empresa}, buen día.\n\n[Mensaje para Construcción — pendiente redactar]\n\nSaludos.\nJosé Angel Soriano | BI2\nwww.bi2.mx`,
    'Comercio':     `Hola {empresa}, buen día.\n\n[Mensaje para Comercio — pendiente redactar]\n\nSaludos.\nJosé Angel Soriano | BI2\nwww.bi2.mx`,
    'Manufactura':  `Hola {empresa}, buen día.\n\n[Mensaje para Manufactura — pendiente redactar]\n\nSaludos.\nJosé Angel Soriano | BI2\nwww.bi2.mx`,
    'Gobierno':     `Hola {empresa}, buen día.\n\n[Mensaje para Gobierno — pendiente redactar]\n\nSaludos.\nJosé Angel Soriano | BI2\nwww.bi2.mx`,
    'Otro':         `Hola {empresa}, buen día.\n\n[Mensaje genérico — pendiente redactar]\n\nSaludos.\nJosé Angel Soriano | BI2\nwww.bi2.mx`,
  };

  plantillas: Record<string, string> = { ...this.MENSAJES_DEFAULT };

  constructor() {
    effect(() => {
      const idRoot = this.signalsSvc.getRootSelectedBySidebar()();
      if (idRoot) {
        if (this.prospectosRootLoaded !== idRoot) {
          this.prospectosRootLoaded = idRoot;
          this.cargarProspectos();
        }
        this.usersSvc.get2fieldsUsers(idRoot).subscribe({
          next: (res: any) => {
            const data: any[] = res?.data ?? res ?? [];
            this.vendedores = data.map((u: any) => ({ id: u.id, displayName: u.displayName ?? u.DisplayName ?? '' }));
          },
        });
      }
    });
  }

  gridApi!: GridApi;
  AG_GRID_LOCALE_ES = AG_GRID_LOCALE_ES;

  rowData:          any[]    = [];
  originalData:     any[]    = [];
  selectedItem:     any      = null;
  hasUnsavedChanges = false;
  saving = false;
  private ganadosProcesando = new Set<string>();
  mostrarModalIngreso = false;
  cargandoCuentasIngreso = false;
  guardandoIngreso = false;
  errorIngreso = '';
  cuentasIngreso: any[] = [];
  ingresoForm: {
    idRoot: number; idCustomer: number; nombreCliente: string; idAccount: number | null;
    fechaPago: string; importe: number | null; concepto: string; formaPago: string;
    idIncome: number | null; folio: string; consecutivo: number | null;
  } | null = null;
  private nombresClientesVinculados = new Map<number, string>();
  loading           = false;
  infoCp:           any;

  // ── Stats Bar ─────────────────────────────────────────────────────────────

  get statActivos()     { return this.rowData.filter(p => p.activo !== false && !['ganado','perdido'].includes(p.estado)).length; }
  get statGanados()     { return this.rowData.filter(p => p.estado === 'ganado').length; }
  get statNegociacion() { return this.rowData.filter(p => p.estado === 'negociacion').length; }
  get statCotizEnv()    { return this.rowData.filter(p => p.estado === 'cotizacion_enviada').length; }
  get statHot()         { return this.rowData.filter(p => !['ganado','perdido'].includes(p.estado) && calcularScore(p) >= 70).length; }
  get statSinFecha()    { return this.rowData.filter(p => p.activo !== false && !['ganado','perdido'].includes(p.estado) && !p.fechaProximoSeguimiento).length; }

  // ── Alertas de Inactividad ────────────────────────────────────────────────

  private diasSinContacto(p: any): number {
    const ts = p.fechaUltimaInteraccion;
    if (!ts) return 999;
    const ms = ts?.toDate ? ts.toDate().getTime() : new Date(ts).getTime();
    return Math.floor((Date.now() - ms) / 86_400_000);
  }

  private prospectosActivos() {
    return this.rowData.filter(p =>
      p.activo !== false && !['ganado', 'perdido'].includes(p.estado)
    );
  }

  get alertasCriticas()  { return this.prospectosActivos().filter(p => this.diasSinContacto(p) > 30)  .map(p => ({ ...p, dias: this.diasSinContacto(p) })).sort((a,b) => b.dias - a.dias); }
  get alertasUrgentes()  { return this.prospectosActivos().filter(p => { const d = this.diasSinContacto(p); return d > 14 && d <= 30; }).map(p => ({ ...p, dias: this.diasSinContacto(p) })).sort((a,b) => b.dias - a.dias); }
  get alertasAtencion()  { return this.prospectosActivos().filter(p => { const d = this.diasSinContacto(p); return d > 7 && d <= 14;  }).map(p => ({ ...p, dias: this.diasSinContacto(p) })).sort((a,b) => b.dias - a.dias); }
  get totalAlertas()     { return this.alertasCriticas.length + this.alertasUrgentes.length; }

  async seguimientoRapido(p: any) {
    const { value: desc } = await Swal.fire({
      title: `📝 Seguimiento — ${p.empresa || p.nombre}`,
      input: 'text',
      inputPlaceholder: 'Describe brevemente el contacto realizado...',
      showCancelButton: true,
      confirmButtonText: 'Registrar',
      cancelButtonText: 'Cancelar',
      inputValidator: v => !v?.trim() ? 'Escribe una descripción' : null,
    });
    if (!desc?.trim() || !p.id) return;
    try {
      await this.svc.registrarInteraccion(p.id, {
        tipo: 'seguimiento', descripcion: desc.trim(),
        idVendedor: this.idVendedor, nombreVendedor: this.nombreVendedor, resultado: 'neutral',
      });
      // Actualiza el row en memoria para que desaparezca de alertas
      const row = this.rowData.find(r => r.id === p.id);
      if (row) row.fechaUltimaInteraccion = new Date();
      Swal.fire({ toast: true, position: 'bottom-end', icon: 'success', title: 'Seguimiento registrado', showConfirmButton: false, timer: 2000, timerProgressBar: true });
    } catch {
      Swal.fire('Error', 'No se pudo registrar.', 'error');
    }
  }

  // ── Reportes + Cuotas ─────────────────────────────────────────────────────
  reportesData: any[] = [];
  loadingReportes = false;
  cuotasMes: Record<string, number> = {};
  cuotasEditando = false;
  readonly mesActual = new Date().toISOString().slice(0, 7); // YYYY-MM

  vendedores: { id: number; displayName: string }[] = [];

  get idVendedor()     { return this.signalsSvc.idUser(); }
  get idRoot()         { return this.signalsSvc.getRootSelectedBySidebar()(); }
  get nombreVendedor() { return this.signalsSvc.getDisplayName()(); }

  // ── Enter-key navigation ─────────────────────────────────────────────────
  private editableColumnOrder = ['nombreVendedorActual', 'empresa', 'nombre', 'puesto', 'telefono', 'correo', 'giro', 'fuente', 'competidor', 'domicilio', 'cp', 'estadoRepublica', 'municipio', 'estado'];
  readonly GIROS    = GIROS_PROSPECTO;
  readonly FUENTES  = FUENTES_PROSPECTO;
  filtroTag = '';

  private readonly FUENTE_ICONS: Record<string, string> = {
    'Referido': '🤝', 'WhatsApp': '💬', 'Web': '🌐', 'Expo/Evento': '🎪',
    'Llamada fría': '📞', 'Redes sociales': '📱', 'LinkedIn': '💼',
    'Email': '📧', 'Vendedor directo': '👤', 'Otro': '❓',
  };
  private enterPressed = false;

  defaultColDef: ColDef = {
    sortable: true, resizable: true, minWidth: 80,
    suppressKeyboardEvent: (params) => {
      if (params.event.key === 'Enter' && params.editing) {
        this.enterPressed = true;
        setTimeout(() => { if (this.gridApi) this.gridApi.stopEditing(); }, 0);
        return true;
      }
      return false;
    },
  };

  onCellEditingStopped(event: any) {
    if (!this.enterPressed) return;
    this.enterPressed = false;
    const idx = this.editableColumnOrder.indexOf(event.column.getColId());
    if (idx !== -1 && idx < this.editableColumnOrder.length - 1) {
      setTimeout(() => {
        this.gridApi.startEditingCell({ rowIndex: event.rowIndex, colKey: this.editableColumnOrder[idx + 1] });
      }, 100);
    }
  }

  // ── Grid Options (master-detail) ──────────────────────────────────────────

  gridOptions: any = {
    headerHeight: 35,
    rowHeight: 28,
    suppressDragLeaveHidesColumns: true,
    rowSelection: 'single',
    masterDetail: true,
    detailRowHeight: 400,
    isRowMaster: () => true,
    detailCellRenderer: ProspectosDetailWrapperComponent,
    rowClassRules: {
      'new-row-highlight': (p: any) => !!p.data?.__isNew,
      'row-inactivo':      (p: any) => p.data?.activo === false,
      'row-ganado':        (p: any) => !p.data?.__isNew && p.data?.estado === 'ganado',
      'row-perdido':       (p: any) => !p.data?.__isNew && p.data?.estado === 'perdido',
    },
    onCellValueChanged: (event: any) => {
      if (event.colDef.field === 'estado' && event.newValue === 'ganado' && event.data?.id && !event.data.__isNew) {
        event.data.__modified = true;
        this.hasUnsavedChanges = true;
        void this.finalizarGanadoDesdeCambio(event.data, event.oldValue);
        return;
      }
      if (!event.data.__isNew) {
        event.data.__modified = true;
        this.hasUnsavedChanges = true;
      }
      if (event.colDef.field === 'cp' && event.newValue) {
        this.getZipCodeData(event.newValue).then((data: any) => {
          if (data && data.length > 0) {
            const estadoNormalizado = normalizeEstadoMexicoName(data[0].estado ?? event.data.estadoRepublica);
            const municipioNormalizado = normalizeMunicipioMexicoName(
              estadoNormalizado,
              data[0].ciudad ?? event.data.municipio,
            );

            event.data.estadoRepublica = estadoNormalizado || event.data.estadoRepublica;
            event.data.municipio = municipioNormalizado || event.data.municipio;
            this.gridApi.applyTransaction({ update: [event.data] });
          }
        });
      }
    },
    onRowClicked: (event: any) => {
      const colId = event.column?.getColId();
      if (colId !== 'historial') {
        this.selectedItem = event.data;
      }
    },
  };

  private async finalizarGanadoDesdeCambio(prospecto: any, estadoAnterior: string) {
    const id = String(prospecto.id);
    if (this.ganadosProcesando.has(id)) return;
    this.ganadosProcesando.add(id);
    try {
      const idCustomer = await this.svc.convertirProspectoEnCliente(prospecto);
      await this.svc.actualizarProspecto(id, { idCustomer: String(idCustomer) } as any);
      await this.svc.cambiarEstado(id, 'ganado', this.idVendedor, this.nombreVendedor);
      prospecto.idCustomer = String(idCustomer);
      this.cargarNombreClienteVinculado(idCustomer);
      prospecto.__modified = false;
      const index = this.originalData.findIndex(row => row.id === id);
      if (index >= 0) this.originalData[index] = JSON.parse(JSON.stringify(prospecto));
      this.hasUnsavedChanges = this.rowData.some(row => row.__isNew || row.__modified);
      this.gridApi?.refreshCells({ force: true });
      Swal.fire({ toast: true, position: 'bottom-end', icon: 'success', title: 'Venta ganada y cliente vinculado', showConfirmButton: false, timer: 2600, timerProgressBar: true });
      void this.abrirModalIngreso(prospecto);
    } catch (error: any) {
      prospecto.estado = estadoAnterior;
      prospecto.__modified = false;
      this.hasUnsavedChanges = this.rowData.some(row => row.__isNew || row.__modified);
      this.gridApi?.refreshCells({ force: true });
      console.error('No se pudo convertir el prospecto Ganado:', error);
      Swal.fire({ toast: true, position: 'bottom-end', icon: 'error', title: error?.message || 'No se pudo vincular el cliente', showConfirmButton: false, timer: 4000, timerProgressBar: true });
    } finally {
      this.ganadosProcesando.delete(id);
    }
  }

  private async convertirProspectoACliente(prospecto: any) {
    const id = String(prospecto?.id ?? '');
    if (!id || prospecto.__isNew || this.ganadosProcesando.has(id)) return;
    this.ganadosProcesando.add(id);
    try {
      const idCustomer = await this.svc.convertirProspectoEnCliente(prospecto);
      await this.svc.actualizarProspecto(id, { idCustomer: String(idCustomer) } as any);
      await this.svc.cambiarEstado(id, 'ganado', this.idVendedor, this.nombreVendedor);
      prospecto.idCustomer = String(idCustomer);
      this.cargarNombreClienteVinculado(idCustomer);
      prospecto.estado = 'ganado';
      prospecto.__modified = false;
      const index = this.originalData.findIndex(row => row.id === id);
      if (index >= 0) this.originalData[index] = JSON.parse(JSON.stringify(prospecto));
      this.hasUnsavedChanges = this.rowData.some(row => row.__isNew || row.__modified);
      this.gridApi?.refreshCells({ force: true });
      Swal.fire({ toast: true, position: 'bottom-end', icon: 'success', title: 'Cliente vinculado y prospecto marcado Ganado', showConfirmButton: false, timer: 2800, timerProgressBar: true });
      void this.abrirModalIngreso(prospecto);
    } catch (error: any) {
      console.error('Error al convertir prospecto en cliente:', error);
      Swal.fire({ toast: true, position: 'bottom-end', icon: 'error', title: error?.message || 'No se pudo convertir a cliente', showConfirmButton: false, timer: 4500, timerProgressBar: true });
    } finally {
      this.ganadosProcesando.delete(id);
    }
  }

  async abrirModalIngreso(prospecto: any): Promise<void> {
    const idCustomer = Number(prospecto?.idCustomer);
    const idRoot = Number(prospecto?.idCompany || this.idRoot);
    if (!idCustomer || !idRoot) return;
    if (this.ingresoForm?.idIncome && this.ingresoForm.idCustomer !== idCustomer) {
      this.mostrarModalIngreso = true;
      this.errorIngreso = `Termina el ingreso ${this.ingresoForm.folio} antes de registrar otro.`;
      return;
    }
    const ahora = new Date();
    const fechaLocal = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`;
    if (this.ingresoForm?.idCustomer !== idCustomer || this.ingresoForm?.idRoot !== idRoot) {
      this.ingresoForm = {
        idRoot, idCustomer,
        nombreCliente: this.nombresClientesVinculados.get(idCustomer) || prospecto.empresa || prospecto.nombre || `Cliente #${idCustomer}`,
        idAccount: null, fechaPago: fechaLocal, importe: null, concepto: '', formaPago: '',
        idIncome: null, folio: '', consecutivo: null,
      };
    }
    this.errorIngreso = '';
    this.mostrarModalIngreso = true;
    this.cargandoCuentasIngreso = true;
    try {
      const cuentas: any = await lastValueFrom(this.administrationSvc.getAccountBanks(idRoot));
      if (this.ingresoForm?.idRoot !== idRoot || !this.mostrarModalIngreso) return;
      const disponibles: any[] = Array.isArray(cuentas) ? cuentas : cuentas?.data ?? [];
      this.cuentasIngreso = disponibles.filter(c => c.active !== false && c.active !== 0
        && !!c.maskin && Number(c.consecin) > 0);
      if (this.cuentasIngreso.length === 1) this.ingresoForm.idAccount = Number(this.cuentasIngreso[0].id);
      if (!this.cuentasIngreso.length) this.errorIngreso = 'No hay cuentas listas para ingresos. Configura Máscara IN y Consecutivo IN en Administración.';
    } catch (error) {
      console.error('Error al cargar las cuentas para el ingreso:', error);
      this.errorIngreso = 'No se pudieron cargar las cuentas. Cierra y vuelve a abrir este formulario.';
    } finally {
      this.cargandoCuentasIngreso = false;
    }
  }

  cerrarModalIngreso(): void {
    if (this.guardandoIngreso) return;
    this.mostrarModalIngreso = false;
    if (this.ingresoForm?.idIncome) {
      Swal.fire({ toast: true, position: 'bottom-end', icon: 'warning',
        title: `El ingreso ${this.ingresoForm.folio} sigue incompleto. Puedes reabrirlo desde Prospectos.`,
        showConfirmButton: false, timer: 5000, timerProgressBar: true });
    } else {
      this.ingresoForm = null;
    }
  }

  private async buscarIngresoPorFolio(idRoot: number, idAccount: number, folio: string): Promise<any | null> {
    const respuesta: any = await lastValueFrom(this.incomesSvc.getIncomesAndExpenses(idRoot));
    const ingresos: any[] = Array.isArray(respuesta) ? respuesta : respuesta?.data ?? [];
    return ingresos.find(i => Number(i.idAccount) === idAccount
      && i.type === 'DEPOSITO' && i.numberDocument === folio) ?? null;
  }

  async guardarIngresoProspecto(): Promise<void> {
    const form = this.ingresoForm;
    if (!form || this.guardandoIngreso || this.cargandoCuentasIngreso) return;
    const importe = Number(form.importe);
    const concepto = form.concepto.trim();
    const cuentaId = Number(form.idAccount);
    if (!cuentaId || !form.fechaPago || !Number.isFinite(importe) || importe <= 0 || !concepto || !form.formaPago) {
      this.errorIngreso = 'Completa cuenta, fecha de pago, importe, concepto y forma de pago.';
      return;
    }
    if (Math.abs(importe * 100 - Math.round(importe * 100)) > 0.000001) {
      this.errorIngreso = 'El importe debe tener como máximo dos decimales.';
      return;
    }
    if (this.idRoot !== form.idRoot) {
      this.errorIngreso = 'La empresa seleccionada cambió. Abre de nuevo el formulario.';
      return;
    }
    this.errorIngreso = '';
    this.guardandoIngreso = true;
    try {
      const cuentas: any = await lastValueFrom(this.administrationSvc.getAccountBanks(form.idRoot));
      const listaCuentas: any[] = Array.isArray(cuentas) ? cuentas : cuentas?.data ?? [];
      const cuenta = listaCuentas.find(c => Number(c.id) === cuentaId);
      if (!cuenta) throw new Error('La cuenta ya no está disponible. Selecciona otra cuenta.');
      if (!cuenta.maskin || !Number(cuenta.consecin)) {
        throw new Error('La cuenta necesita Máscara IN y Consecutivo IN configurados en Administración.');
      }

      if (!form.idIncome) {
        const consecutivo = Number(cuenta.consecin) + 1;
        const folio = `${cuenta.maskin}${String(consecutivo).padStart(4, '0')}`;
        if (await this.buscarIngresoPorFolio(form.idRoot, cuentaId, folio)) {
          throw new Error(`El folio ${folio} ya existe. Actualiza la cuenta antes de registrar otro ingreso.`);
        }
        const fechaPago = new Date(`${form.fechaPago}T12:00:00`).toISOString();
        const ahora = new Date().toISOString();
        const cabecera = {
          idAccount: cuentaId, numberDocument: folio,
          idBusinnes: form.idRoot,
          idBranch: Number(this.signalsSvc.getBranchSelectedBySidebar()()) || null,
          idProject: null, paymentMonth: '', oc: '',
          date: fechaPago, dateStamped: null,
          idCustomer: form.idCustomer, idExpend: 0, uuid: 'NA',
          description: concepto, type: 'DEPOSITO', subtotal: importe, tax: 0, total: importe,
          countItems: 1, moneda: 'MXN', tipoCambio: null,
          formaPago: form.formaPago, metodoPago: null,
          createdBy: this.trackingService.getEmail() || 'WEB', createdAt: ahora,
          modifiedBy: null, modifiedAt: ahora, status: 'Pagada', active: true,
        };
        let respuesta: any;
        try {
          respuesta = await lastValueFrom(this.incomesSvc.addIncomesAndExpenses(cabecera));
        } catch (error) {
          const existente = await this.buscarIngresoPorFolio(form.idRoot, cuentaId, folio);
          if (!existente || Number(existente.idCustomer) !== form.idCustomer) throw error;
          respuesta = existente;
        }
        const idIncome = Number(respuesta?.id ?? respuesta?.data?.id ?? respuesta?.result?.id ?? respuesta);
        if (!Number.isInteger(idIncome) || idIncome <= 0) {
          const existente = await this.buscarIngresoPorFolio(form.idRoot, cuentaId, folio);
          if (!existente?.id || Number(existente.idCustomer) !== form.idCustomer) throw new Error(`El ingreso pudo guardarse con folio ${folio}, pero no se recibió su ID. Revísalo en Ingresos antes de reintentar.`);
          form.idIncome = Number(existente.id);
        } else {
          form.idIncome = idIncome;
        }
        form.folio = folio;
        form.consecutivo = consecutivo;
      }

      if (form.consecutivo && Number(cuenta.consecin) < form.consecutivo) {
        await lastValueFrom(this.administrationSvc.updateAccountBanks(cuenta.id, {
          ...cuenta, consecin: form.consecutivo,
        }));
      }

      const conceptosRespuesta: any = await lastValueFrom(this.incomesSvc.getConceptsFromIncomesAndExpenses(form.idIncome));
      const conceptos: any[] = Array.isArray(conceptosRespuesta) ? conceptosRespuesta : conceptosRespuesta?.data ?? [];
      if (!conceptos.some(c => c.active !== false && c.active !== 0)) {
        await lastValueFrom(this.incomesSvc.addConceptFromIncomesAndExpenses({
          idIncorExp: form.idIncome, typeExpense: 'NA', idExpense: 0,
          dateExpend: form.fechaPago, description: concepto,
          quantity: 1, unit: 'Servicio', price: importe, total: importe,
          iva: false, iva2: 0, comment: '', graficar: true, active: true,
        }));
      }
      this.trackingService.addLog(this.trackingService.getnameComp(),
        `Registró ingreso ${form.folio} para cliente #${form.idCustomer}`, 'Ventas', this.trackingService.getEmail());
      this.signalsSvc.triggerUpdateIncAndExp();
      this.ingresoForm = null;
      this.mostrarModalIngreso = false;
      Swal.fire({ toast: true, position: 'bottom-end', icon: 'success',
        title: `Ingreso ${form.folio} registrado como Pagada`, showConfirmButton: false, timer: 3500, timerProgressBar: true });
    } catch (error: any) {
      console.error('Error al registrar el ingreso del prospecto:', error);
      this.errorIngreso = form.idIncome
        ? `El ingreso ${form.folio} ya se creó. Reintenta para completar el concepto o el consecutivo. ${error?.message || ''}`
        : error?.error?.message || error?.message || 'No se pudo registrar el ingreso.';
    } finally {
      this.guardandoIngreso = false;
    }
  }

  private cargarNombresClientesVinculados(idRoot: number): void {
    this.nombresClientesVinculados.clear();
    if (!this.rowData.some(row => Number(row.idCustomer) > 0)) return;
    this.customersSvc.getCustomersByCompany(idRoot, 'CUSTOMERS').subscribe({
      next: (response: any) => {
        if (this.idRoot !== idRoot) return;
        const clientes: any[] = Array.isArray(response) ? response : response?.data ?? [];
        for (const cliente of clientes) {
          const nombre = String(cliente.company || cliente.nameContact || '').trim();
          if (Number(cliente.id) > 0 && nombre) this.nombresClientesVinculados.set(Number(cliente.id), nombre);
        }
        const sinNombre = new Set<number>(this.rowData
          .map(row => Number(row.idCustomer))
          .filter(id => id > 0 && !this.nombresClientesVinculados.has(id)));
        for (const id of sinNombre) this.cargarNombreClienteVinculado(id);
        this.gridApi?.refreshCells({ columns: ['acciones'], force: true });
      },
      error: (error) => {
        console.error('No se pudieron consultar los nombres de clientes vinculados:', error);
        for (const id of new Set<number>(this.rowData.map(row => Number(row.idCustomer)).filter(id => id > 0))) {
          this.cargarNombreClienteVinculado(id);
        }
      },
    });
  }

  private cargarNombreClienteVinculado(idCustomer: number): void {
    const idRoot = this.idRoot;
    this.customersSvc.getCustomerById(idCustomer).subscribe({
      next: (response: any) => {
        if (this.idRoot !== idRoot) return;
        const cliente = response?.data ?? response;
        const nombre = String(cliente?.company || cliente?.nameContact || '').trim();
        if (nombre) {
          this.nombresClientesVinculados.set(idCustomer, nombre);
          if (this.ingresoForm?.idCustomer === idCustomer) this.ingresoForm.nombreCliente = nombre;
        }
        this.gridApi?.refreshCells({ columns: ['acciones'], force: true });
      },
      error: (error) => console.error('No se pudo consultar el cliente vinculado:', error),
    });
  }

  private escaparHtml(valor: string): string {
    return valor.replace(/[&<>"']/g, caracter => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[caracter]);
  }

  get colDefs(): ColDef[] {
    if (this._colDefs.length > 0) return this._colDefs;

    this._colDefs = [
      {
        colId: 'rowNum',
        headerName: '#',
        width: 55,
        editable: false,
        pinned: 'left',
        lockPinned: true,
        lockPosition: true,
        suppressMovable: true,
        valueGetter: (p: any) => (p.node.rowIndex ?? 0) + 1,
        cellStyle: { color: '#6c757d', fontWeight: '600', textAlign: 'center' },
      },
      {
        field: 'historial',
        headerName: 'Historial',
        width: 105,
        editable: false,
        cellRenderer: ButtonCellRendererIncomeComponent,
        cellRendererParams: {
          onClick: (node: any) => this.toggleCascade(node),
          icon: 'bi-clock-history',
          title: 'Ver interacciones',
        },
        valueGetter: (params) => params.data?.countInteracciones ?? 0,
        cellStyle: { backgroundColor: '#e8f0fb', cursor: 'pointer' },
      },
      {
        colId: 'acciones', headerName: 'Acciones', width: 320, minWidth: 320,
        editable: false, sortable: false, resizable: false,
        cellRenderer: (p: any) => {
          const hasPhone = !!p.data?.telefono && p.data.telefono !== 'SIN NUMERO';
          const hasEmail = !!p.data?.correo;
          const agendaAbierta = p.data?.__detailMode === 'agenda' && p.node?.expanded;
          const idCustomer = Number(p.data?.idCustomer) || 0;
          const nombreCliente = this.nombresClientesVinculados.get(idCustomer);
          const etiquetaCliente = nombreCliente ? `Cliente: ${nombreCliente}` : `Cliente #${idCustomer}`;
          const detalleCliente = nombreCliente ? `Vinculado con ${nombreCliente} (cliente #${idCustomer})` : `Vinculado con el cliente #${idCustomer}`;
          const sinGuardar = !!p.data?.__isNew;
          return `<div class="prospecto-acciones">
            <button type="button" class="prospecto-accion prospecto-accion-whatsapp" data-action="whatsapp" title="${hasPhone ? 'Enviar WhatsApp' : 'Sin número registrado'}" aria-label="Enviar WhatsApp" ${hasPhone ? '' : 'disabled'}><i class="bi bi-whatsapp"></i></button>
            <button type="button" class="prospecto-accion prospecto-accion-email" data-action="email" title="${hasEmail ? 'Enviar correo' : 'Sin correo registrado'}" aria-label="Enviar correo" ${hasEmail ? '' : 'disabled'}><i class="bi bi-envelope"></i></button>
            <button type="button" class="prospecto-accion prospecto-accion-agenda${agendaAbierta ? ' active' : ''}" data-action="agenda" title="Ver o agregar citas" aria-label="Ver o agregar citas"><i class="bi bi-calendar-plus"></i></button>
            ${idCustomer
              ? `<span class="prospecto-vinculado" title="${this.escaparHtml(detalleCliente)}" aria-label="${this.escaparHtml(detalleCliente)}"><i class="bi bi-person-check"></i><span class="prospecto-vinculado-nombre">${this.escaparHtml(etiquetaCliente)}</span></span><button type="button" class="prospecto-accion prospecto-accion-ingreso" data-action="ingreso" title="Registrar ingreso Pagada" aria-label="Registrar ingreso Pagada"><i class="bi bi-cash-coin"></i></button>`
              : `<button type="button" class="prospecto-accion prospecto-accion-convertir" data-action="convertir" title="${sinGuardar ? 'Guarda el prospecto antes de convertirlo' : 'Convertir prospecto en cliente'}" aria-label="Convertir prospecto en cliente" ${sinGuardar ? 'disabled' : ''}><i class="bi bi-person-plus"></i> Convertir</button>`}
          </div>`;
        },
        onCellClicked: (p: any) => {
          const button = (p.event?.target as HTMLElement)?.closest('button[data-action]') as HTMLButtonElement | null;
          if (!button || button.disabled) return;
          switch (button.dataset['action']) {
            case 'whatsapp': this.abrirWhatsappProspecto(p.data); break;
            case 'email': this.abrirEmailProspecto(p.data); break;
            case 'agenda': this.toggleAgenda(p.node); break;
            case 'convertir': void this.convertirProspectoACliente(p.data); break;
            case 'ingreso': void this.abrirModalIngreso(p.data); break;
          }
        },
      },
      {
        headerName: 'Score', colId: 'score', width: 88, editable: false,
        valueGetter: (p: any) => calcularScore(p.data),
        cellRenderer: (p: any) => {
          const s: number = p.value ?? 0;
          const n = nivelScore(s);
          return `<span class="badge bg-${n.color}" style="font-size:.75rem" title="${s}/100">${n.icon} ${s}</span>`;
        },
        comparator: (a: number, b: number) => a - b,
      },
      {
        field: 'empresa',
        headerName: 'Empresa',
        width: 180,
        editable: true,
        filter: true,
        pinned: 'left',
        lockPinned: true,
        lockPosition: true,
      },
      {
        field: 'fechaUltimaInteraccion',
        headerName: 'Última Interac.', width: 145, editable: false,
        cellRenderer: (p: any) => this.formatFecha(p.value),
      },
      {
        field: 'estado', headerName: 'Estado', width: 155,
        pinned: 'left',
        lockPinned: true,
        lockPosition: true,
        editable: true,
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: { values: ESTADOS_PROSPECTO.map(e => e.value) },
        cellRenderer: (p: any) => {
          if (p.data?.activo === false) {
            return '<span class="badge prospecto-eliminado-badge">Eliminado</span>';
          }
          const e = ESTADOS_PROSPECTO.find(x => x.value === p.value);
          return e ? `<span class="badge bg-${e.color}">${e.icon} ${e.label}</span>` : p.value ?? '';
        },
      },
      { field: 'nombre',     headerName: 'Nombre',     width: 160, editable: true, filter: true },
      { field: 'puesto',     headerName: 'Puesto',     width: 130, editable: true },
      { field: 'telefono',   headerName: 'Teléfono',   width: 130, editable: true },
      {
        field: 'correo', headerName: 'Correo', width: 190, editable: true,
        cellRenderer: (p: any) => {
          if (!p.value) return '';
          return `<a href="mailto:${p.value}" onclick="event.stopPropagation()" style="color:#0d6efd">${p.value}</a>`;
        },
      },
      {
        field: 'giro', headerName: 'Giro', width: 130, editable: true,
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: { values: GIROS_PROSPECTO },
      },
      {
        field: 'fuente', headerName: 'Fuente', width: 140, editable: true,
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: { values: FUENTES_PROSPECTO },
        cellRenderer: (p: any) => {
          if (!p.value) return '';
          const icon = this.FUENTE_ICONS[p.value] ?? '❓';
          return `${icon} ${p.value}`;
        },
      },
      {
        field: 'tags', headerName: 'Tags', width: 170, editable: false,
        cellRenderer: (p: any) => {
          const tags: string[] = p.value ?? [];
          if (!tags.length) return '';
          return tags.map(t => `<span class="badge bg-light text-dark border me-1" style="font-size:.7rem">#${t}</span>`).join('');
        },
        getQuickFilterText: (p: any) => (p.value ?? []).join(' '),
      },
      {
        field: 'cp', headerName: 'CP', width: 90, editable: true, filter: true,
        cellStyle: { backgroundColor: '#eef4ff' },
      },
      {
        field: 'estadoRepublica',
        headerName: 'Estado (República)',
        width: 160,
        editable: true,
        filter: true,
        cellEditor: 'agRichSelectCellEditor',
        cellEditorParams: {
          values: ESTADOS_MEXICO,
          allowTyping: true,
          filterList: true,
          searchType: 'match',
          highlightMatch: true,
        },
        tooltipValueGetter: (params: any) => params.value ?? '',
        valueSetter: (params: any) => {
          const estadoAnterior = normalizeEstadoMexicoName(params.data.estadoRepublica);
          const nuevoEstado = normalizeEstadoMexicoName(params.newValue);

          params.data.estadoRepublica = nuevoEstado;
          if (estadoAnterior !== nuevoEstado) {
            params.data.municipio = '';
          }
          return true;
        },
      },
      {
        field: 'municipio',
        headerName: 'Municipio',
        width: 155,
        editable: true,
        filter: true,
        cellEditor: 'agRichSelectCellEditor',
        cellEditorParams: (params: any) => ({
          values: getMunicipiosByEstado(params.data?.estadoRepublica),
          allowTyping: true,
          filterList: true,
          searchType: 'match',
          highlightMatch: true,
          valueListMaxWidth: 420,
          valueListMaxHeight: 320,
        }),
        tooltipValueGetter: (params: any) => params.value ?? '',
        cellRenderer: (params: any) => {
          const value = params.value ?? '';
          return value ? `<span title="${String(value).replace(/"/g, '&quot;')}">${value}</span>` : '';
        },
        valueSetter: (params: any) => {
          params.data.municipio = normalizeMunicipioMexicoName(
            params.data?.estadoRepublica,
            params.newValue,
          );
          return true;
        },
      },
      { field: 'domicilio',  headerName: 'Domicilio',   width: 180, editable: true, filter: true },
      {
        field: 'fechaProximoSeguimiento',
        headerName: 'Próx. Seguimiento', width: 155, editable: true,
        cellEditor: 'agDateCellEditor',
        valueGetter: (p: any) => {
          const v = p.data?.fechaProximoSeguimiento;
          if (!v) return '';
          return fechaProspecto(v)?.toISOString().substring(0, 10) ?? '';
        },
        valueSetter: (p: any) => {
          p.data.fechaProximoSeguimiento = p.newValue
            ? Timestamp.fromDate(new Date(p.newValue))
            : null;
          return true;
        },
        valueFormatter: (p: any) => {
          if (!p.value) return '';
          const [y, m, d] = String(p.value).split('-');
          return d && m && y ? `${d}/${m}/${y}` : p.value;
        },
        cellStyle: (p: any) => {
          if (!p.value) return null;
          const hoy = new Date(); hoy.setHours(0,0,0,0);
          const fecha = new Date(p.value);
          if (fecha < hoy) return { backgroundColor: '#fde8e8', color: '#c0392b', fontWeight: 'bold' };
          if (fecha.toDateString() === hoy.toDateString()) return { backgroundColor: '#fff3cd', color: '#856404', fontWeight: 'bold' };
          return null;
        },
      },
      {
        field: 'creadoPor', headerName: 'Canal', width: 80, editable: false,
        cellRenderer: (p: any) => {
          const icon = p.value === 'telegram' ? '📱' : p.value === 'whatsapp' ? '💬' : '🖥️';
          return `${icon} ${p.value ?? ''}`;
        },
      },
      { field: 'competidor', headerName: 'Compite con', width: 145, editable: true },
      {
        field: 'nombreVendedorActual', headerName: 'Vendedor', width: 95, editable: true,
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: () => ({ values: this.vendedores.map(v => v.displayName) }),
        valueSetter: (params: any) => {
          params.data.nombreVendedorActual = params.newValue;
          const found = this.vendedores.find(v => v.displayName === params.newValue);
          if (found) params.data.idVendedorActual = found.id;
          return true;
        },
      },
    ];

    return this._colDefs;
  }

  onGridReady(params: GridReadyEvent) {
    this.gridApi = params.api;
  }

  // ── Cascada (igual que income) ────────────────────────────────────────────

  toggleCascade(node: any) {
    this.switchDetail(node, 'interacciones');
  }

  toggleAgenda(node: any) {
    this.switchDetail(node, 'agenda');
  }

  private switchDetail(node: any, mode: 'interacciones' | 'agenda') {
    const api = this.gridApi;
    const isExpanded   = node.expanded;
    const currentMode  = node.data?.__detailMode ?? 'interacciones';

    // Si ya está expandido en el mismo modo → colapsar
    if (isExpanded && currentMode === mode) {
      node.setExpanded(false);
      api.forEachNode((n: any) => n.setRowHeight(undefined));
      api.onRowHeightChanged();
      return;
    }

    // Cambiar el modo en el data (el wrapper lo leerá al expandir)
    if (node.data) node.data.__detailMode = mode;

    if (isExpanded) {
      // Forzar re-render: collapse → expand
      node.setExpanded(false);
      setTimeout(() => node.setExpanded(true), 0);
    } else {
      // Colapsar cualquier otro expandido y ocultar otras filas
      api.forEachNode((n: any) => {
        if (n.expanded && n.id !== node.id) n.setExpanded(false);
      });
      api.forEachNode((n: any) => {
        if (n.id !== node.id) n.setRowHeight(0);
      });
      api.onRowHeightChanged();
      setTimeout(() => node.setExpanded(true), 0);
    }
  }

  // ── Google Calendar ──────────────────────────────────────────────────────

  private cargarNotifConfig() {
    if (!this.idRoot) return;
    this.agendaSvc.getNotificationConfig(this.idRoot).subscribe({
      next: (cfg) => { this.notifConfig = cfg; },
    });
  }

  private detectarCallbackGoogle() {
    this.route.queryParams.subscribe(params => {
      if (params['googleAuth'] === 'success') {
        const email = params['email'] ?? '';
        Swal.fire({
          icon: 'success',
          title: '¡Google Calendar conectado!',
          html: email
            ? `Cuenta: <strong>${email}</strong><br>Los eventos se crearán automáticamente.`
            : 'Los eventos se crearán automáticamente en tu Google Calendar.',
          timer: 3000, showConfirmButton: false,
        });
        this.cargarNotifConfig();
      } else if (params['googleAuth'] === 'error') {
        Swal.fire({
          icon: 'error',
          title: 'Error al conectar Google Calendar',
          text: 'Intenta de nuevo o verifica las credenciales en Google Cloud Console.',
        });
      }
    });
  }

  connectGoogle() {
    this.agendaSvc.connectGoogle(this.idRoot).subscribe({
      next: ({ url }) => window.open(url, '_blank', 'width=600,height=700'),
      error: () => Swal.fire('Error', 'No se pudo obtener la URL de autorización.', 'error'),
    });
  }

  async disconnectGoogle() {
    const res = await Swal.fire({
      title: '¿Desconectar Google Calendar?',
      text:  'Los eventos ya creados quedan en tu Google Calendar, pero ya no se sincronizarán nuevos.',
      icon:  'question', showCancelButton: true,
      confirmButtonText: 'Sí, desconectar', cancelButtonText: 'Cancelar',
    });
    if (!res.isConfirmed) return;

    this.agendaSvc.disconnectGoogle(this.idRoot).subscribe({
      next: () => {
        if (this.notifConfig) {
          this.notifConfig.googleConnected    = false;
          this.notifConfig.googleEmail        = undefined;
          this.notifConfig.googleRefreshToken = undefined;
        }
        Swal.fire({ toast: true, position: 'bottom-end', icon: 'success', title: 'Desconectado', showConfirmButton: false, timer: 2000, timerProgressBar: true });
      },
      error: () => Swal.fire('Error', 'No se pudo desconectar.', 'error'),
    });
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────

  ngOnInit() {
    this.cargarPlantillas();
    this.cargarNotifConfig();
    this.detectarCallbackGoogle();
  }

  async cargarPlantillas() {
    if (!this.idRoot) return;
    const guardadas = await this.svc.getPlantillas(this.idRoot);
    if (guardadas) {
      this.plantillas = { ...this.MENSAJES_DEFAULT, ...guardadas };
    }
  }

  async guardarPlantillas() {
    if (!this.idRoot) return;
    this.savingPlantillas = true;
    try {
      await this.svc.savePlantillas(this.idRoot, this.plantillas);
      Swal.fire({ toast: true, position: 'bottom-end', icon: 'success', title: 'Plantillas guardadas', showConfirmButton: false, timer: 2000, timerProgressBar: true });
    } catch {
      Swal.fire('Error', 'No se pudieron guardar las plantillas.', 'error');
    } finally {
      this.savingPlantillas = false;
    }
  }

  resetPlantilla(giro: string) {
    this.plantillas[giro] = this.MENSAJES_DEFAULT[giro] ?? '';
  }

  private ordenarProspectos(data: any[]) {
    const toMs = (ts: any): number => {
      if (!ts) return 0;
      if (ts.toDate) return ts.toDate().getTime();
      return new Date(ts).getTime();
    };

    return [...data].sort((a, b) => {
      if (!!a.__isNew !== !!b.__isNew) return a.__isNew ? -1 : 1;
      if ((a.activo !== false) !== (b.activo !== false)) return a.activo === false ? 1 : -1;
      const fechaA = toMs(a.fechaUltimaInteraccion) || toMs(a.fechaCreacion);
      const fechaB = toMs(b.fechaUltimaInteraccion) || toMs(b.fechaCreacion);
      return fechaB - fechaA; // más reciente arriba
    });
  }

  cargarProspectos() {
    this.loading = true;
    this.svc.getProspectos(this.idVendedor).subscribe({
      next: data => {
        this.rowData = this.ordenarProspectos(data.map(p => ({
          ...p,
          activo: (p as any).activo ?? true,
          domicilio: (p as any).domicilio ?? '',
          countInteracciones: (p as any).countInteracciones ?? 0,
          __isNew: false,
          __modified: false,
        })));
        this.originalData = JSON.parse(JSON.stringify(this.rowData));
        this.hasUnsavedChanges = false;
        this.loading = false;
        this.cargarNombresClientesVinculados(this.idRoot);
      },
      error: () => { this.loading = false; },
    });
  }

  // ── CRUD ──────────────────────────────────────────────────────────────────

  add() {
    this.trackingService.addLog(this.trackingService.getnameComp(), 'Agregó nuevo prospecto en CRM', 'Ventas', this.trackingService.getEmail());
    const nuevo: any = {
      nombre: '', telefono: 'SIN NUMERO', empresa: '', puesto: 'GERENTE', domicilio: 'SIN DOMICILIO', estado: 'prospecto',
      idVendedorActual: this.idVendedor, nombreVendedorActual: this.nombreVendedor,
      chatIdVendedorActual: '', idCompany: this.idRoot,
      creadoPor: 'web', idVendedorCreador: this.idVendedor,
      notas: '', idCustomer: null, activo: true,
      correo: '', giro: '', fuente: 'Redes sociales', tags: [], competidor: '', cp: '', estadoRepublica: '', municipio: '', fechaProximoSeguimiento: null,
      fechaCreacion: null, fechaUltimaInteraccion: null,
      countInteracciones: 0,
      __isNew: true, __modified: false,
    };
    this.rowData = this.ordenarProspectos([nuevo, ...this.rowData]);
    this.hasUnsavedChanges = true;
    setTimeout(() => {
      this.gridApi.setGridOption('rowData', this.rowData);
      this.gridApi.startEditingCell({ rowIndex: 0, colKey: 'empresa' });
    }, 50);
  }

  async saveChanges() {
    if (this.saving || this.ganadosProcesando.size) return;
    this.gridApi?.stopEditing();

    const toSave = this.rowData.filter(p => p.__isNew || p.__modified);
    if (!toSave.length) return;

    const errores: string[] = [];
    let nuevosGuardados = 0;
    let editadosGuardados = 0;
    this.saving = true;
    try {
      for (const p of toSave) {
        const empresa = p.empresa?.trim() ?? '';
        const nombre  = p.nombre?.trim()  ?? '';
        const correo  = p.correo?.trim()  ?? '';

        if (!empresa || !nombre) {
          const camposFaltantes = [
            !empresa ? 'Empresa' : null,
            !nombre  ? 'Nombre'  : null,
          ].filter(Boolean).join('/');
          errores.push(`Sin ${camposFaltantes}: "${empresa || nombre || '(vacío)'}"`);
          continue;
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
        if (correo && !emailRegex.test(correo)) {
          errores.push(`Correo inválido en "${empresa}": ${correo}`);
          continue;
        }
        try {
          if (p.estado === 'ganado' && !Number(p.idCustomer)) {
            p.idCustomer = String(await this.svc.convertirProspectoEnCliente(p));
          }
          if (p.__isNew) {
            const newId = await this.svc.crearProspecto(p);
            p.id = newId;
            nuevosGuardados++;
          } else {
            await this.svc.actualizarProspecto(p.id!, {
              nombre:                 p.nombre,
              telefono:               p.telefono,
              empresa:                p.empresa,
              puesto:                 p.puesto,
              domicilio:              p.domicilio,
              estado:                 p.estado,
              idVendedorActual:       p.idVendedorActual,
              nombreVendedorActual:   p.nombreVendedorActual,
              correo:                 p.correo ?? '',
              giro:                   p.giro ?? '',
              fuente:                 p.fuente ?? '',
              competidor:             p.competidor ?? '',
              cp:                     p.cp ?? '',
              estadoRepublica:        p.estadoRepublica ?? '',
              municipio:              p.municipio ?? '',
              idCustomer:              p.idCustomer ?? null,
              fechaProximoSeguimiento: p.fechaProximoSeguimiento ?? null,
            });
            editadosGuardados++;
          }
          p.__isNew = false;
          p.__modified = false;
          const guardado = JSON.parse(JSON.stringify(p));
          const indiceOriginal = this.originalData.findIndex(original => original.id === p.id);
          if (indiceOriginal === -1) this.originalData.push(guardado);
          else this.originalData[indiceOriginal] = guardado;
        } catch {
          errores.push(`Error al guardar: ${p.nombre}`);
        }
      }
    } finally {
      this.hasUnsavedChanges = this.rowData.some(p => p.__isNew || p.__modified);
      this.rowData = this.ordenarProspectos(this.rowData);
      this.gridApi?.setGridOption('rowData', this.rowData);
      this.saving = false;
    }

    if (nuevosGuardados || editadosGuardados) {
      const desc = [nuevosGuardados ? `Creó ${nuevosGuardados} prospecto(s)` : '', editadosGuardados ? `Editó ${editadosGuardados} prospecto(s)` : ''].filter(Boolean).join(' | ');
      this.trackingService.addLog(this.trackingService.getnameComp(), desc, 'Ventas', this.trackingService.getEmail());
    }

    if (errores.length) {
      Swal.fire('Atención', errores.join('\n'), 'warning');
      return;
    }

    Swal.fire({
      toast: true, position: 'bottom-end',
      icon: 'success', title: 'Registro guardado',
      showConfirmButton: false, timer: 2000, timerProgressBar: true,
    });

  }

  revertChanges() {
    if (this.saving) return;
    this.rowData = JSON.parse(JSON.stringify(this.originalData));
    this.hasUnsavedChanges = false;
    this.gridApi.setGridOption('rowData', this.rowData);
  }

  async deleteSelected() {
    if (this.saving) return;
    if (!this.selectedItem) return;
    const res = await Swal.fire({
      title: '¿Eliminar prospecto?', text: this.selectedItem.nombre,
      icon: 'warning', showCancelButton: true,
      confirmButtonColor: '#dc3545',
      confirmButtonText: 'Sí, eliminar', cancelButtonText: 'Cancelar',
    });
    if (!res.isConfirmed) return;
    this.trackingService.addLog(this.trackingService.getnameComp(), `Eliminó prospecto: ${this.selectedItem.empresa || this.selectedItem.nombre}`, 'Ventas', this.trackingService.getEmail());

    if (this.selectedItem.__isNew) {
      this.rowData = this.rowData.filter(p => p !== this.selectedItem);
      this.gridApi.setGridOption('rowData', this.rowData);
      if (!this.rowData.some(p => p.__isNew || p.__modified)) this.hasUnsavedChanges = false;
      this.selectedItem = null;
      return;
    }
    try {
      await this.svc.actualizarProspecto(this.selectedItem.id!, { activo: false } as any);
      this.selectedItem.activo = false;
      this.selectedItem.__modified = false;
      this.rowData = this.ordenarProspectos(this.rowData);
      this.originalData = JSON.parse(JSON.stringify(this.rowData));
      this.gridApi.setGridOption('rowData', this.rowData);
      this.selectedItem = null;
      Swal.fire({ toast: true, position: 'bottom-end', icon: 'success', title: 'Eliminado', showConfirmButton: false, timer: 2000, timerProgressBar: true });
    } catch {
      Swal.fire('Error', 'No se pudo eliminar.', 'error');
    }
  }

  formatFecha(ts: any): string {
    if (!ts) return '';
    const d = ts.toDate ? ts.toDate() : new Date(ts);
    return d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  async getZipCodeData(cp: string): Promise<any> {
    try {
      const data = await lastValueFrom(this.inegiSvc.getZipCodeData(cp));
      this.infoCp = data;
      return data;
    } catch (error: any) {
      if (error?.status === 404) {
        Swal.fire({ toast: true, position: 'bottom-end', icon: 'warning', title: 'CP no encontrado', showConfirmButton: false, timer: 2000 });
      }
      return null;
    }
  }

  // ── Reportes ──────────────────────────────────────────────────────────────

  cargarReportes() {
    if (!this.idRoot || this.reportesData.length) return;
    this.loadingReportes = true;
    this.svc.getProspectosByCompany(this.idRoot).subscribe({
      next: async data => {
        this.reportesData = data;
        this.cuotasMes = await this.svc.getCuotasMes(this.idRoot!, this.mesActual);
        this.loadingReportes = false;
      },
      error: () => { this.loadingReportes = false; },
    });
  }

  async guardarCuotas() {
    if (!this.idRoot) return;
    try {
      await this.svc.saveCuotasMes(this.idRoot, this.mesActual, this.cuotasMes);
      this.cuotasEditando = false;
      Swal.fire({ toast: true, position: 'bottom-end', icon: 'success', title: 'Cuotas guardadas', showConfirmButton: false, timer: 2000, timerProgressBar: true });
    } catch {
      Swal.fire('Error', 'No se pudieron guardar las cuotas.', 'error');
    }
  }

  get ganadosEsteMesPorVendedor(): Record<string, number> {
    const inicio = new Date(this.mesActual + '-01');
    const fin = new Date(inicio.getFullYear(), inicio.getMonth() + 1, 1);
    const result: Record<string, number> = {};
    this.reportesData
      .filter(p => {
        if (p.estado !== 'ganado') return false;
        const ts = p.fechaUltimaInteraccion;
        if (!ts) return false;
        const d = ts?.toDate ? ts.toDate() : new Date(ts);
        return d >= inicio && d < fin;
      })
      .forEach(p => {
        const v = p.nombreVendedorActual || 'Sin asignar';
        result[v] = (result[v] ?? 0) + 1;
      });
    return result;
  }

  get tablaCuotas() {
    const vendedores = new Set<string>([
      ...Object.keys(this.cuotasMes),
      ...this.rRankingVendedores.map(v => v.nombre),
    ]);
    return [...vendedores].map(nombre => {
      const meta   = this.cuotasMes[nombre] ?? 0;
      const actual = this.ganadosEsteMesPorVendedor[nombre] ?? 0;
      const pct    = meta > 0 ? Math.min(100, Math.round(actual / meta * 100)) : 0;
      return { nombre, meta, actual, pct };
    }).sort((a, b) => b.pct - a.pct);
  }

  setCuota(nombre: string, valor: string) {
    const n = parseInt(valor, 10);
    this.cuotasMes = { ...this.cuotasMes, [nombre]: isNaN(n) ? 0 : n };
  }

  get rTasaCierre() {
    const g = this.reportesData.filter(p => p.estado === 'ganado').length;
    const per = this.reportesData.filter(p => p.estado === 'perdido').length;
    return (g + per) > 0 ? Math.round(g / (g + per) * 100) : 0;
  }

  get rSinActividad7() {
    const limite = Date.now() - 7 * 86_400_000;
    return this.reportesData
      .filter(p => !['ganado', 'perdido'].includes(p.estado))
      .filter(p => {
        const ts = p.fechaUltimaInteraccion;
        if (!ts) return true;
        const ms = ts?.toDate ? ts.toDate().getTime() : new Date(ts).getTime();
        return ms < limite;
      }).length;
  }

  get rPromInteracciones() {
    if (!this.reportesData.length) return 0;
    return Math.round(this.reportesData.reduce((a, p) => a + (p.countInteracciones ?? 0), 0) / this.reportesData.length);
  }

  get rRankingVendedores() {
    const map = new Map<string, { ganados: number; total: number; perdidos: number }>();
    this.reportesData.forEach(p => {
      const v = p.nombreVendedorActual || 'Sin asignar';
      if (!map.has(v)) map.set(v, { ganados: 0, total: 0, perdidos: 0 });
      const e = map.get(v)!;
      e.total++;
      if (p.estado === 'ganado')  e.ganados++;
      if (p.estado === 'perdido') e.perdidos++;
    });
    return [...map.entries()]
      .map(([nombre, d]) => ({
        nombre, total: d.total, ganados: d.ganados, perdidos: d.perdidos,
        tasa: (d.ganados + d.perdidos) > 0 ? Math.round(d.ganados / (d.ganados + d.perdidos) * 100) : 0,
      }))
      .sort((a, b) => b.ganados - a.ganados).slice(0, 8);
  }

  get rPorGiro() {
    const map = new Map<string, number>();
    this.reportesData.forEach(p => map.set(p.giro || 'Sin giro', (map.get(p.giro || 'Sin giro') ?? 0) + 1));
    const total = this.reportesData.length || 1;
    return [...map.entries()].sort((a, b) => b[1] - a[1])
      .map(([giro, count]) => ({ giro, count, pct: Math.round(count / total * 100) }));
  }

  aplicarFiltroTag(valor: string) {
    this.gridApi?.setGridOption('quickFilterText', valor ?? '');
  }

  get rPorTag() {
    const map = new Map<string, number>();
    this.reportesData.forEach(p => (p.tags ?? []).forEach((t: string) => map.set(t, (map.get(t) ?? 0) + 1)));
    return [...map.entries()].sort((a, b) => b[1] - a[1]).map(([tag, count]) => ({ tag, count }));
  }

  get rPorFuente() {
    const map = new Map<string, number>();
    this.reportesData.forEach(p => map.set(p.fuente || 'Sin fuente', (map.get(p.fuente || 'Sin fuente') ?? 0) + 1));
    const total = this.reportesData.length || 1;
    return [...map.entries()].sort((a, b) => b[1] - a[1])
      .map(([fuente, count]) => ({
        fuente, count, pct: Math.round(count / total * 100),
        icon: this.FUENTE_ICONS[fuente] ?? '❓',
      }));
  }

  get rScoreDistrib() {
    const total = this.reportesData.length || 1;
    const hot  = this.reportesData.filter(p => calcularScore(p) >= 70).length;
    const warm = this.reportesData.filter(p => { const s = calcularScore(p); return s >= 40 && s < 70; }).length;
    const cold = this.reportesData.filter(p => calcularScore(p) < 40).length;
    return [
      { label: '🔥 Hot',  count: hot,  pct: Math.round(hot  / total * 100), color: 'danger'  },
      { label: '👍 Warm', count: warm, pct: Math.round(warm / total * 100), color: 'warning' },
      { label: '❄️ Cold', count: cold, pct: Math.round(cold / total * 100), color: 'info'    },
    ];
  }

  get rConversionFunnel() {
    const total = this.reportesData.length || 1;
    return ESTADOS_PROSPECTO.map(e => {
      const count = this.reportesData.filter(p => p.estado === e.value).length;
      return { ...e, count, pct: Math.round(count / total * 100) };
    });
  }

  // ── WhatsApp ──────────────────────────────────────────────────────────────

  async abrirWhatsappProspecto(data: any) {
    const giro    = data?.giro ?? '';
    const empresa = data?.empresa || data?.nombre || 'prospecto';
    const telefono = data?.telefono ?? '';
    const msgBase  = (this.plantillas[giro] ?? this.plantillas['Otro'] ?? '').replace(/\{empresa\}/g, empresa);

    const result = await Swal.fire({
      title: `<i class="bi bi-whatsapp" style="color:#25D366"></i> WhatsApp — ${empresa}`,
      width: 640,
      html: `
        <div style="text-align:left;font-size:.875rem">
          <label style="font-weight:600">Teléfono</label>
          <input id="sw-phone" class="swal2-input" style="margin:4px 0 10px" placeholder="5512345678" value="${telefono}">

          <label style="font-weight:600">Mensaje <small style="color:#888;font-weight:400">(editable)</small></label>
          <textarea id="sw-msg" class="swal2-textarea" style="height:150px;font-size:.8rem;margin:4px 0 10px">${msgBase}</textarea>

          <label style="font-weight:600">Imágenes</label>
          <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px">
            <label style="cursor:pointer">
              <input type="radio" name="sw-opt" value="C" checked style="margin-right:6px">
              📝 Sin imágenes — las agrego desde mi teléfono
            </label>
            <label style="cursor:pointer">
              <input type="radio" name="sw-opt" value="B" style="margin-right:6px">
              🔗 Incluir link en el mensaje
            </label>
            <div id="sw-link-wrap" style="display:none;margin-left:22px;margin-top:-2px">
              <input id="sw-link" class="swal2-input" style="margin:2px 0 0" placeholder="https://www.bi2.mx">
            </div>
            <label style="cursor:pointer">
              <input type="radio" name="sw-opt" value="A" style="margin-right:6px">
              📎 Subir imágenes a la nube (1-2 archivos JPG/PNG)
            </label>
            <div id="sw-files-wrap" style="display:none;margin-left:22px;margin-top:-2px">
              <div style="margin-bottom:4px"><small style="color:#666">Imagen 1</small><br>
                <input type="file" id="sw-img1" accept="image/jpeg,image/png">
              </div>
              <div><small style="color:#666">Imagen 2 (opcional)</small><br>
                <input type="file" id="sw-img2" accept="image/jpeg,image/png">
              </div>
            </div>
          </div>
        </div>
      `,
      didOpen: () => {
        document.querySelectorAll<HTMLInputElement>('input[name="sw-opt"]').forEach(r => {
          r.addEventListener('change', () => {
            const v = (document.querySelector<HTMLInputElement>('input[name="sw-opt"]:checked'))?.value ?? 'C';
            (document.getElementById('sw-link-wrap') as HTMLElement).style.display  = v === 'B' ? 'block' : 'none';
            (document.getElementById('sw-files-wrap') as HTMLElement).style.display = v === 'A' ? 'block' : 'none';
          });
        });
      },
      showCancelButton: true,
      confirmButtonText: '<i class="bi bi-whatsapp"></i> Abrir WhatsApp',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#25D366',
      showLoaderOnConfirm: true,
      preConfirm: async () => {
        const phone = (document.getElementById('sw-phone') as HTMLInputElement).value.trim();
        const msg   = (document.getElementById('sw-msg')   as HTMLTextAreaElement).value.trim();
        const opt   = (document.querySelector<HTMLInputElement>('input[name="sw-opt"]:checked'))?.value ?? 'C';
        const link  = (document.getElementById('sw-link')  as HTMLInputElement)?.value?.trim() ?? '';
        const img1  = (document.getElementById('sw-img1')  as HTMLInputElement)?.files?.[0] ?? null;
        const img2  = (document.getElementById('sw-img2')  as HTMLInputElement)?.files?.[0] ?? null;

        const normalized = this.normalizeWhatsappNumber(phone);
        if (!normalized) {
          Swal.showValidationMessage('Número inválido. Escribe 10 dígitos o incluye clave de país (ej. 525512345678).');
          return false;
        }

        let mensajeFinal = msg;

        if (opt === 'B' && link) {
          mensajeFinal += `\n\n🔗 ${link}`;
        } else if (opt === 'A') {
          const archivos = [img1, img2].filter((f): f is File => !!f);
          if (archivos.length) {
            Swal.showValidationMessage('Subiendo imágenes...');
            const urls: string[] = [];
            for (const file of archivos) {
              try {
                const url = await this.storageSvc.uploadFile(file, `whatsapp-prospectos/${Date.now()}_${file.name}`);
                urls.push(url);
              } catch {
                Swal.showValidationMessage(`Error al subir ${file.name}. Intenta de nuevo.`);
                return false;
              }
            }
            mensajeFinal += '\n\n' + urls.join('\n');
          }
        }

        return { phone: normalized, msg: mensajeFinal };
      },
      allowOutsideClick: () => !Swal.isLoading(),
    });

    if (!result.isConfirmed || !result.value) return;

    const { phone, msg } = result.value as { phone: string; msg: string };
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');

    // Registrar interacción whatsapp en el historial
    if (data.id) {
      try {
        await this.svc.registrarInteraccion(data.id, {
          tipo:           'whatsapp',
          descripcion:    `WhatsApp enviado${data.giro ? ` — giro: ${data.giro}` : ''}`,
          idVendedor:     this.idVendedor,
          nombreVendedor: this.nombreVendedor,
          resultado:      'neutral',
        });
        data.countInteracciones = (data.countInteracciones ?? 0) + 1;
        data.fechaUltimaInteraccion = new Date();

        // Pasar a 'contactado' solo si todavía está como 'prospecto'
        if ((data.estado ?? 'prospecto') === 'prospecto') {
          await this.svc.cambiarEstado(data.id, 'contactado', this.idVendedor, this.nombreVendedor);
          data.estado = 'contactado';
          data.countInteracciones += 1; // cambiarEstado también registra una interacción
        }

        // Refrescar el row en el grid
        this.gridApi.forEachNode((node: any) => {
          if (node.data?.id === data.id) {
            node.setData({ ...node.data, estado: data.estado, countInteracciones: data.countInteracciones, fechaUltimaInteraccion: data.fechaUltimaInteraccion });
          }
        });
      } catch {
        // El WhatsApp ya se abrió — solo registramos el fallo silenciosamente
        console.warn('[Prospectos] No se pudo registrar interacción WhatsApp');
      }
    }

    Swal.fire({
      icon: 'success',
      title: 'WhatsApp listo',
      text: data.estado === 'contactado' ? `✅ Prospecto marcado como Contactado` : `Abierto para ${phone}`,
      timer: 2000,
      showConfirmButton: false,
    });
  }

  async abrirEmailProspecto(data: any) {
    const giro    = data?.giro ?? '';
    const empresa = data?.empresa || data?.nombre || 'prospecto';
    const correo  = data?.correo ?? '';
    const msgBase = (this.plantillas[giro] ?? this.plantillas['Otro'] ?? '').replace(/\{empresa\}/g, empresa);
    const asunto  = `BI2 — Propuesta Comercial para ${empresa}`;

    const result = await Swal.fire({
      title: `<i class="bi bi-envelope" style="color:#0d6efd"></i> Email — ${empresa}`,
      width: 820,
      html: `
        <div style="text-align:left;font-size:.875rem;display:grid;grid-template-columns:1fr 1fr;gap:0 16px">
          <div>
            <label style="font-weight:600">Para *</label>
            <input id="se-to" class="swal2-input" style="margin:4px 0 10px" placeholder="correo@empresa.com" value="${correo}">
          </div>
          <div>
            <label style="font-weight:600">CC <small style="color:#888;font-weight:400">(opcional)</small></label>
            <input id="se-cc" class="swal2-input" style="margin:4px 0 10px" placeholder="copia@ejemplo.com">
          </div>
          <div style="grid-column:1/-1">
            <label style="font-weight:600">Asunto *</label>
            <input id="se-subject" class="swal2-input" style="margin:4px 0 10px" value="${asunto}">
          </div>
          <div style="grid-column:1/-1">
            <label style="font-weight:600">Mensaje <small style="color:#888;font-weight:400">(editable)</small></label>
            <textarea id="se-body" class="swal2-textarea" style="height:180px;font-size:.82rem;margin:4px 0 10px">${msgBase}</textarea>
          </div>
          <div style="grid-column:1/-1">
            <label style="font-weight:600">Adjuntos <small style="color:#888;font-weight:400">(PDF, opcional — máx 2)</small></label>
            <div style="display:flex;gap:12px;margin-top:6px;flex-wrap:wrap">
              <div style="flex:1;min-width:220px">
                <div style="font-size:.78rem;color:#555;margin-bottom:3px">📄 Carta de Presentación</div>
                <input type="file" id="se-adj1" accept="application/pdf" style="font-size:.8rem;width:100%">
              </div>
              <div style="flex:1;min-width:220px">
                <div style="font-size:.78rem;color:#555;margin-bottom:3px">📋 Cotización / Propuesta</div>
                <input type="file" id="se-adj2" accept="application/pdf" style="font-size:.8rem;width:100%">
              </div>
            </div>
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: '<i class="bi bi-send"></i> Enviar Email',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#0d6efd',
      showLoaderOnConfirm: true,
      preConfirm: async () => {
        const to      = (document.getElementById('se-to')      as HTMLInputElement).value.trim();
        const cc      = (document.getElementById('se-cc')      as HTMLInputElement).value.trim();
        const subject = (document.getElementById('se-subject') as HTMLInputElement).value.trim();
        const body    = (document.getElementById('se-body')    as HTMLTextAreaElement).value.trim();
        const adj1    = (document.getElementById('se-adj1')    as HTMLInputElement).files?.[0] ?? null;
        const adj2    = (document.getElementById('se-adj2')    as HTMLInputElement).files?.[0] ?? null;

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
        if (!to || !emailRegex.test(to)) {
          Swal.showValidationMessage('Escribe un correo válido en el campo Para.');
          return false;
        }
        if (!subject) {
          Swal.showValidationMessage('El asunto es obligatorio.');
          return false;
        }

        const toBase64 = (file: File): Promise<string> =>
          new Promise((res, rej) => {
            const r = new FileReader();
            r.onload  = () => res((r.result as string).split(',')[1]);
            r.onerror = rej;
            r.readAsDataURL(file);
          });

        const attachments: any[] = [];
        try {
          if (adj1) attachments.push({ filename: adj1.name, content: await toBase64(adj1), encoding: 'base64' });
          if (adj2) attachments.push({ filename: adj2.name, content: await toBase64(adj2), encoding: 'base64' });
        } catch {
          Swal.showValidationMessage('Error al leer el archivo adjunto.');
          return false;
        }

        try {
          await addDoc(collection(this.firestore, 'mail'), {
            to,
            ...(cc ? { cc } : {}),
            message: {
              subject,
              text: body,
              html: `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;white-space:pre-wrap">${body.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</div>`,
              ...(attachments.length ? { attachments } : {}),
            },
          });
          return { to, subject };
        } catch {
          Swal.showValidationMessage('Error al enviar el email. Intenta de nuevo.');
          return false;
        }
      },
      allowOutsideClick: () => !Swal.isLoading(),
    });

    if (!result.isConfirmed || !result.value) return;
    const { to, subject } = result.value as { to: string; subject: string };

    if (data.id) {
      try {
        await this.svc.registrarInteraccion(data.id, {
          tipo: 'email',
          descripcion: `Email enviado a ${to} — "${subject}"`,
          idVendedor: this.idVendedor,
          nombreVendedor: this.nombreVendedor,
          resultado: 'neutral',
        });
        data.countInteracciones = (data.countInteracciones ?? 0) + 1;
        data.fechaUltimaInteraccion = new Date();
        if ((data.estado ?? 'prospecto') === 'prospecto') {
          await this.svc.cambiarEstado(data.id, 'contactado', this.idVendedor, this.nombreVendedor);
          data.estado = 'contactado';
          data.countInteracciones += 1;
        }
        this.gridApi.forEachNode((node: any) => {
          if (node.data?.id === data.id) {
            node.setData({ ...node.data, estado: data.estado, countInteracciones: data.countInteracciones, fechaUltimaInteraccion: data.fechaUltimaInteraccion });
          }
        });
      } catch {
        console.warn('[Prospectos] No se pudo registrar interacción Email');
      }
    }

    Swal.fire({
      icon: 'success',
      title: 'Email enviado',
      text: data.estado === 'contactado' ? '✅ Prospecto marcado como Contactado' : `Enviado a ${to}`,
      timer: 2000,
      showConfirmButton: false,
    });
  }

  private normalizeWhatsappNumber(value: string): string | null {
    const digits = String(value ?? '').replace(/\D/g, '');
    if (!digits) return null;
    if (digits.length === 10) return `52${digits}`;
    if (digits.length < 11 || digits.length > 15) return null;
    return digits;
  }
}


