import { QuickPersonnelCreateComponent } from './quick-personnel-create.component';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { QuickResourceCreateComponent, QuickResourceCreated, QuickResourceKind } from './quick-resource-create.component';
import { PdfReportViewerComponent } from 'app/shared/pdf-report-viewer/pdf-report-viewer.component';
import { pdfPreviewUrl } from 'app/helpers/pdf-viewer';
import { Component, DestroyRef, effect, inject, OnInit, OnDestroy, OnChanges, SimpleChanges, Input, Output, EventEmitter, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { AgGridModule } from 'ag-grid-angular';
import { ColDef, GridApi, GridReadyEvent, CellDoubleClickedEvent, ICellRendererParams, } from 'ag-grid-enterprise';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators, FormControl, FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { OtService } from 'app/services/ot.service';
import { DailyReportService } from 'app/services/daily-report.service';
import { LogbookService } from 'app/services/logbook.service';
import { InandoutService } from 'app/services/inandout.service';
import pdfMake from 'pdfmake/build/pdfmake';
import { SignalsService } from 'app/services/signals.service';
import { SignalrService } from 'app/services/signalr.service';
import { TrackingService } from 'app/services/tracking.service';
import { PdfGeneratorService } from 'app/services/pdf-generator.service';
import { EmployeesService } from 'app/services/employees.service';
import { RolesService } from 'app/services/roles.service';
import { OtRowNumbers } from 'app/helpers/ot-row-numbers';
import { OtGroupExpansion } from 'app/helpers/ot-group-expansion';
import { alerts } from 'app/helpers/alerts';
import { hasPersistedMasterId } from 'app/helpers/master-detail-guard';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Pipe, PipeTransform } from '@angular/core';
import { MaterialsService } from 'app/services/materials.service';
import { CatalogsService } from 'app/services/catalogs.service';
import { ImageHandlerService } from 'app/services/image-handler.service';
import { EquipmentService } from 'app/services/equipment.service';
import { ModalService } from 'app/services/modal.service';
import { WorkprogramsService } from 'app/services/workprograms.service';
import { UpdateExcelService } from 'app/services/updateExcel.service';
import { ProjectsService } from 'app/services/projects.service';
import { AuthService } from 'app/services/auth.service';
import * as bootstrap from 'bootstrap';
import { firstValueFrom, lastValueFrom, EMPTY, catchError, first, Observable, tap, of, map, filter } from 'rxjs';
import { HttpEventType, HttpResponse } from '@angular/common/http';
import Swal from 'sweetalert2';
import { injectWorkOrderTranslator } from '../work-order-i18n';


@Pipe({
  name: 'safe',
  standalone: true
})
export class SafePipe implements PipeTransform {
  constructor(private sanitizer: DomSanitizer) { }

  transform(url: string): SafeResourceUrl {
    return this.sanitizer.bypassSecurityTrustResourceUrl(url);
  }
}

interface OrdenesData {
  id: string;
  //  idTabla: number;
  registerDate: string;
  otNumber: string;
  cuentaHoja: string;
  assignedTo: string;
  description: string;
  nameConsumer: string;
  area: string;
  projectName?: string;
  idProject?: number;
  cdc?: string;
  closed: boolean;
  closedApp: boolean;
}

// Interfaces para la data de las pestañas
interface ReporteDiario {
  id: number | string;
  idOt: number;
  date: string; // "2025-07-20T00:00:00"
  startTime: string; // "08:00:00"
  endTime: string; // "12:00:00"
  supervisor: string;
  type: string; // "PROCESO"
  description: string | null;
  close: boolean;
  active: boolean;

  // Propiedades computadas para el grid (compatibilidad)
  fecha?: string; // date parseado
  horaInicio?: string; // startTime parseado
  horaTermino?: string; // endTime parseado
  tipoNota?: string; // type
  descripcion?: string; // description

  // Propiedades de control CRUD
  __isNew?: boolean;
  __modified?: boolean;
}

interface Material {
  id: string;
  nombre: string;
  cantidad: number;
  unidad: string;
  fechaUso: string;
}

interface Equipo {
  id: string;
  nombre: string;
  tipoEquipo: string;
  horasUso: number;
  fechaUso: string;
}

interface Personal {
  id: string;
  idOt: number;
  idReporte: number | string;
  idResource: string;
  position: string;
  quantity: number;
  start: string;
  end: string;
  date: string;
  typeNote?: string;
  description?: string;
  orden?: number;

  // Propiedades de control CRUD
  __isNew?: boolean;
  __modified?: boolean;
}

interface Fotografia {
  id: string;
  nombre: string;
  descripcion: string;
  fecha: string;
  url: string;
}

interface Video {
  id: string;
  nombre: string;
  descripcion: string;
  fecha: string;
  url: string;
}

@Component({
  selector: 'app-ordenes',
  standalone: true,
  imports: [CommonModule, TranslateModule, AgGridModule, ReactiveFormsModule, FormsModule, PdfReportViewerComponent],
  templateUrl: './ordenes.component.html',
  styleUrl: './ordenes.component.scss',
})
export class OrdenesComponent implements OnInit, OnDestroy, OnChanges {
  private readonly t = injectWorkOrderTranslator();

  @Input() captureMode = false;
  @Input() captureOt: any = null;
  @Output() captureOtsChange = new EventEmitter<any[]>();


  private quickModal = inject(NgbModal);
  private quickDestroyRef = inject(DestroyRef);
  creatingQuickResource = false;
  private otService = inject(OtService);
  private equipmentService = inject(EquipmentService);
  private dailyReportService = inject(DailyReportService);
  private inandoutService = inject(InandoutService);
  private logbookService = inject(LogbookService);
  public signalsService = inject(SignalsService);
  private trackingService = inject(TrackingService);
  private imageHandlerService = inject(ImageHandlerService);
  private workprogramsService = inject(WorkprogramsService);
  private modalServiceTable = inject(ModalService);
  private updateExcelService = inject(UpdateExcelService)
  private router = inject(Router);
  private sanitizer = inject(DomSanitizer);
  private pdfGeneratorService = inject(PdfGeneratorService);
  private employeesService = inject(EmployeesService);
  private rolesService = inject(RolesService);
  private catalogService = inject(CatalogsService);
  private materialsService = inject(MaterialsService);
  private projectsService = inject(ProjectsService);
  public authService = inject(AuthService);
  private signalrService = inject(SignalrService);

  gestionarDatos: any[] = [];

  // Variables de control
  public isUploading: boolean = false;
  public uploadProgress: number = 0;
  public uploadPhase: 'uploading' | 'processing' | null = null;
  public isUploadingExcel: boolean = false;
  private idProject: number = 0;
  private idcompany: number = 0;
  private isSelectionDrivenChange = false; // Flag para prevenir recarga de datos en selección de grid
  private readonly otGroupExpansion = new OtGroupExpansion();
  private isSavingData = false; // Flag para evitar recargas duplicadas durante guardado

  private catalogMateriales: any[] = [];
  public catalogEquipos: any[] = [];
  private employeePositions: any[] = [];
  private catalogConcepto: any[] = [];
  private unitsCatalog: any[] = [];
  private typeNotesCatalog: any[] = [];
  public projectsList: any[] = [];
  public conceptos: any[] = [];
  public notas: any[] = [];

  catalogArea: any[] = [];

  // Variables para el nuevo layout
  public selectedOt: OrdenesData | null = null;
  public activeTab: string = 'reportes';
  public selectedReporteFecha: string = '';
  public selectedReporteTipo: string = '';
  public selectedReporteHoraInicio: string = '';
  public selectedReporteHoraTermino: string = '';
  public selectedReporteArea: string = '';
  public selectedReporteId: number | string | null = null;
  get canSaveReportDetails(): boolean {
    return hasPersistedMasterId(this.selectedReporteId);
  }

  private async requireSavedReportForDetails(): Promise<boolean> {
    if (this.canSaveReportDetails) return true;
    const report = this.reportesDiarios.find((row: any) => String(row.id) === String(this.selectedReporteId));
    if (!report || !report.__isNew) {
      alerts.basicAlert(this.t('alerts.dailyReportRequiredTitle'), this.t('alerts.selectOrCreateReportBeforeSavingItems'), 'warning');
      return false;
    }
    if (!hasPersistedMasterId(report.idOt)) {
      alerts.basicAlert(this.t('alerts.workOrderRequiredTitle'), this.t('alerts.saveWorkOrderBeforeReportItems'), 'warning');
      return false;
    }

    try {
      const response: any = await firstValueFrom(this.dailyReportService.addDailyReport(this.cleanDataForServer(report)));
      const saved = response?.data ?? response?.report ?? response;
      const savedId = saved?.id ?? saved?.idReporte ?? saved?.Id;
      if (!hasPersistedMasterId(savedId)) throw new Error('El servidor no devolvió el identificador del reporte diario.');

      const temporaryId = report.id;
      report.id = savedId;
      delete report.__isNew;
      delete report.__modified;
      this.selectedReporteId = savedId;
      const detailCollections = [this.personal, this.materiales, this.equipos, this.fotografias, this.videos, this.conceptos, this.notas];
      detailCollections.forEach((rows: any[]) => rows.forEach((row: any) => {
        if (String(row.idReporte) === String(temporaryId)) row.idReporte = savedId;
        if (String(row.idReport) === String(temporaryId)) row.idReport = savedId;
      }));
      this.notSavedChanges = this.reportesDiarios.some((row: any) => row.__isNew || row.__modified);
      this.reportesGridApi?.refreshCells({ force: true });
      return true;
    } catch (error: any) {
      console.error('Error guardando el reporte diario antes de sus partidas:', error);
      alerts.basicAlert(this.t('alerts.dailyReportSaveFailedTitle'), error?.error?.message || error?.message || this.t('alerts.reviewReportDataAndTryAgain'), 'error');
      return false;
    }
  }
  public selectedFotografia: Fotografia | null = null;
  public selectedVideo: Video | null = null;
  public selectedStatusReport: boolean = false;

  masterNotSavedChanges: boolean = false;

  // Propiedades para la barra de progreso de eliminación
  public isDeleting: boolean = false;
  public deleteProgress: number = 0;
  public deleteProgressMessage: string = '';

  // Variables para cambio de proyecto
  public selectedNewProject: string = '';
  public isChangingProject: boolean = false;

  // Getter para verificar permisos de selección múltiple
  public get hasMultiSelectPermission(): boolean {
    return this.authService.hasDetailedPermission('projects', 'get-all-ot');
  }

  // Variables para columnas ajustables
  public leftColumnSize: number = 8;
  public rightColumnSize: number = 4;
  public isResizing: boolean = false;
  private startX: number = 0;
  private startLeftSize: number = 0;
  private containerWidth: number = 0;

  // Variables para el patrón CRUD
  public notSavedChanges: boolean = false;
  public notSavedPersonalChanges: boolean = false;
  public notSavedMaterialChanges: boolean = false;
  public notSavedEquipoChanges: boolean = false;
  public notSavedFotografiaChanges: boolean = false;
  public notSavedVideoChanges: boolean = false;
  public notSavedNoteChanges: boolean = false;
  public notSavedConceptoChanges: boolean = false;

  private tempIdCounter: number = 1;
  private tempPersonalIdCounter: number = 1;
  private currentEditingRow: number = -1;
  private currentEditingCol: string = '';

  rowDataMaster: any[] = [];
  notSavedChangesMaster: boolean = false;

  // Reportes diarios obtenidos de la API
  public reportesDiarios: ReporteDiario[] = [];

  // Lista de empleados para el select
  public employees: any[] = [];

  // PDF
  inputData: any;
  gridHeight = '30vh';
  gridWidth = '100%';
  gridWidthDetail = '100%';
  isGeneratingPdf: boolean = false;
  isGeneratingPdfEmbed: boolean = false;
  pdfUrl: SafeResourceUrl | null = null;
  private originalUrl: string | null = null;
  showPdfEmbed: boolean = false;
  public showPdfPreviewPanel: boolean = false;
  fechaInicio: string = '';
  fechaFin: string = '';
  tipoReporte: string = 'personalizado';
  opcionSeleccionada: string = 'seleccionar';
  cuadrillaSelect: string = '';
  opcionesNumericas = [6, 4, 8, 9]; // DEPRECATED: Usar cuadrillasExternas en su lugar
  cuadrillasExternas: Array<{idConsecutivo: number, name: string}> = [];
  seleccionados: number[] = [];
  projet: number = 0;
  myForm;
  isGeneratingReport: boolean = false;
  private modalInstance: any = null;
  showUploadModal = false;
  selectedFile1: File | null = null;
  selectedFile2: File | null = null;
  public materiales: any[] = [];
  public equipos: any[] = [];
  public personal: any[] = [];
  public fotografias: any[] = [];
  public videos: any[] = [];


  // Propiedades computadas para filtrar datos
  get materialesFiltrados(): Material[] {
    if (!this.selectedReporteFecha) return this.materiales;
    return this.materiales.filter(m => m.fechaUso === this.selectedReporteFecha);
  }

  get equiposFiltrados(): Equipo[] {
    if (!this.selectedReporteFecha) return this.equipos;
    return this.equipos.filter(e => e.fechaUso === this.selectedReporteFecha);
  }

  get personalFiltrado(): Personal[] {
    // El personal ya está filtrado por idReporte cuando se carga
    // No necesitamos filtrar por fecha aquí
    return this.personal;
  }

  get fotografiasFiltradas(): Fotografia[] {
    if (!this.selectedReporteFecha) return this.fotografias;
    return this.fotografias.filter(f => f.fecha === this.selectedReporteFecha);
  }

  get videosFiltrados(): Video[] {
    if (!this.selectedReporteFecha) return this.videos;
    return this.videos.filter(v => v.fecha === this.selectedReporteFecha);
  }

  excel() {

    this.isGeneratingReport = false;

    // Cargar cuadrillas externas antes de mostrar el modal
    this.loadCuadrillasExternas();

    // Initialize and show modal
    const modalElement = document.getElementById('modal');
    if (modalElement) {
      this.modalInstance = new bootstrap.Modal(modalElement, {
        backdrop: 'static',
        keyboard: false
      });
      this.modalInstance.show();
    }
  }

  /**
   * Carga las cuadrillas externas desde el endpoint de proyectos
   */
  loadCuadrillasExternas() {
    if (!this.idcompany) {
      console.warn('⚠️ No hay idcompany disponible para cargar cuadrillas externas');
      return;
    }

    this.projectsService.getProjectListByCompany(this.idcompany).subscribe({
      next: (response: any) => {
        // Filtrar solo proyectos con classification === "Externa" y active === 1
        // Excluir proyectos que contengan "PRUEBA" en el nombre
        const proyectosExternos = response.filter((proyecto: any) =>
          proyecto.classification === 'Externa' &&
          proyecto.active === 1 &&
          !proyecto.name.toUpperCase().includes('PRUEBA')
        );

        // Mapear a la estructura que necesita el componente usando idConsecutivo
        this.cuadrillasExternas = proyectosExternos.map((proyecto: any) => ({
          idConsecutivo: proyecto.idConsecutivo,
          name: proyecto.name
        }));

      },
      error: (error) => {
        console.error('❌ Error al cargar cuadrillas externas:', error);
        // En caso de error, mantener el array vacío
        this.cuadrillasExternas = [];
      }
    });
  }

  async delete(): Promise<void> {
    const selectedRows = this.gridApi.getSelectedRows();
    if (selectedRows.length === 0) {
      alerts.basicAlert(
        this.t('alerts.deleteEntryTitle'),
        this.t('alerts.selectEntryToDelete'),
        'error'
      );
      return;
    }

    // Llamar a la función unificada de eliminación
    await this.deleteOTsWithValidation(selectedRows);
  }

  onTipoReporteChange() {
    const selectElement = document.getElementById('tipeReporte') as HTMLSelectElement;
    this.tipoReporte = selectElement.value;
    this.filtrarTipoReporte(this.tipoReporte);
  }

  onOpcionSeleccionadaChange() {
    const selectElement = document.getElementById('opcion') as HTMLSelectElement;
    this.opcionSeleccionada = selectElement.value;
  }

  toggleSeleccion(valor: number) {
    const index = this.seleccionados.indexOf(valor);
    if (index > -1) {
      // ya está seleccionado, lo quitamos
      this.seleccionados.splice(index, 1);
    } else {
      // no está, lo agregamos
      this.seleccionados.push(valor);
    }
  }

  obtenerNumeroSemana(fecha) {
    const tempFecha = new Date(fecha.getTime());
    tempFecha.setHours(0, 0, 0, 0);
    // Jueves en la semana actual determina el año ISO
    tempFecha.setDate(tempFecha.getDate() + 3 - ((tempFecha.getDay() + 6) % 7));
    const jueves = new Date(tempFecha.getFullYear(), 0, 4);
    const semana = 1 + Math.round(
      ((tempFecha.getTime() - jueves.getTime()) / 86400000 - 3 + ((jueves.getDay() + 6) % 7)) / 7
    );
    const año = tempFecha.getFullYear();
    return `${año}-W${String(semana).padStart(2, '0')}`;
  }

  obtenerAnoMes(fecha) {
    const año = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0'); // +1 porque enero es 0
    return `${año}-${mes}`;
  }


  onSubmit() {
    // 1. Asegurarse de que las fechas estén actualizadas con los valores del formulario.
    this.filtrarTipoReporte(this.myForm.value.tipoReporte);

    if (this.myForm.invalid) {
      alerts.basicAlert(this.t('alerts.infoTitle'), this.t('alerts.completeRequiredFields'), 'info');
      return;
    }

    if (this.fechaInicio > this.fechaFin) {
      alert('La fecha de inicio no puede ser mayor que la fecha de fin.');
      return;
    }
    this.isGeneratingReport = true;

    switch (this.opcionSeleccionada) {
      case 'ot':
        this.updateExcelService.processAndDownloadOt(this.fechaInicio, this.fechaFin, 1).subscribe({
          next: (blob: Blob) => {
            this.isGeneratingReport = false;

            // Crear link de descarga
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `FORMATO_GENERADOR_${new Date().getTime()}.xlsx`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);

            alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.excelGeneratedForDateRange', { start: this.fechaInicio, end: this.fechaFin }), 'success');
            this.closeModal();
          },
          error: async (error) => {
            this.isGeneratingReport = false;
            console.error('Error al generar Excel:', error);
            // Leer el mensaje de error desde el blob
            let errorMessage = 'Error al generar el Excel. Inténtalo de nuevo.';
            if (error.error instanceof Blob) {
              errorMessage = await (error.error as Blob).text();
            }
            alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
          }
        });
        break;
      case 'oti':
        this.updateExcelService.processAndDownloadOt(this.fechaInicio, this.fechaFin, 2).subscribe({
          next: (blob: Blob) => {
            this.isGeneratingReport = false;

            // Crear link de descarga
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `FORMATO_GENERADOR_INTERNAS_${new Date().getTime()}.xlsx`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);

            alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.excelGeneratedForDateRange', { start: this.fechaInicio, end: this.fechaFin }), 'success');
            this.closeModal();
          },
          error: async (error) => {
            this.isGeneratingReport = false;
            console.error('Error al generar Excel:', error);
            // Leer el mensaje de error desde el blob
            let errorMessage = 'Error al generar el Excel. Inténtalo de nuevo.';
            if (error.error instanceof Blob) {
              errorMessage = await (error.error as Blob).text();
            }
            alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
          }
        });
        break;
      case 'ote':
        this.updateExcelService.processAndDownloadOt(this.fechaInicio, this.fechaFin, 3).subscribe({
          next: (blob: Blob) => {
            this.isGeneratingReport = false;

            // Crear link de descarga
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `FORMATO_GENERADOR_EXTERNAS_${new Date().getTime()}.xlsx`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);

            alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.excelGeneratedForDateRange', { start: this.fechaInicio, end: this.fechaFin }), 'success');
            this.closeModal();
          },
          error: async (error) => {
            this.isGeneratingReport = false;
            console.error('Error al generar Excel:', error);
            // Leer el mensaje de error desde el blob
            let errorMessage = 'Error al generar el Excel. Inténtalo de nuevo.';
            if (error.error instanceof Blob) {
              errorMessage = await (error.error as Blob).text();
            }
            alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
          }
        });
        break;

      case 'cuadrilla-interna':
        this.updateExcelService.processAndDownloadCuadInter(this.fechaInicio, this.fechaFin).subscribe({
          next: (blob: Blob) => {
            this.isGeneratingReport = false;

            // Crear link de descarga
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `CALCULO_DE_PAGO_A_CUADRILLA_INTERNAS_${new Date().getTime()}.xlsx`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);

            alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.excelGeneratedForDateRange', { start: this.fechaInicio, end: this.fechaFin }), 'success');
            this.closeModal();
          },
          error: async (error) => {
            this.isGeneratingReport = false;
            console.error('Error al generar Excel:', error);
            // Leer el mensaje de error desde el blob
            let errorMessage = 'Error al generar el Excel. Inténtalo de nuevo.';
            if (error.error instanceof Blob) {
              errorMessage = await (error.error as Blob).text();
            }
            alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
          }
        });
        break;

      case 'cuadrilla-externa':
        if (this.seleccionados.length === 0) {
          alerts.basicAlert(this.t('alerts.warningTitle'), this.t('alerts.selectCrew'), 'warning');
          this.isGeneratingReport = false;
        } else {
          this.updateExcelService.processAndDownloadCuadExter(this.fechaInicio, this.fechaFin, this.seleccionados).subscribe({
            next: (blob: Blob) => {
              this.isGeneratingReport = false;

              // Crear link de descarga
              const url = window.URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `CALCULO_DE_PAGO_A_CUADRILLA_EXTERNAS_${new Date().getTime()}.xlsx`;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              window.URL.revokeObjectURL(url);

              alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.excelGeneratedForDateRange', { start: this.fechaInicio, end: this.fechaFin }), 'success');
              this.closeModal();
            },
            error: async (error) => {
              this.isGeneratingReport = false;
              console.error('Error al generar Excel:', error);
              // Leer el mensaje de error desde el blob
              let errorMessage = 'Error al generar el Excel. Inténtalo de nuevo.';
              if (error.error instanceof Blob) {
                errorMessage = await (error.error as Blob).text();
              }
              alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
            }
          });
        }
        break;

      default:
        this.isGeneratingReport = false;
        alerts.basicAlert(this.t('alerts.warningTitle'), this.t('alerts.invalidOption'), 'warning');
        break;
    }
  }

  async saveMasterChanges() {

    const selectedRows = this.gridApi?.getSelectedRows() || [];

    if (selectedRows.length > 1) {
      try {
        for (const ot of selectedRows) {
          const otDataToSave = {
            ...ot,
            closed: ot.closed || false,
            closedApp: ot.closedApp || false
          };

          await firstValueFrom(this.otService.updateOt(Number(ot.id), otDataToSave));
        }

        this.masterNotSavedChanges = false;
        alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.workOrdersUpdated', { count: selectedRows.length }), 'success');
        this.obtenerDatos();
        return;

      } catch (error) {
        alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.updateWorkOrdersFailed'), 'error');
        return;
      }
    }

    if (!this.selectedOt) {
      return;
    }

    const otDataToSave = {
      ...this.selectedOt,
      closed: this.selectedOt.closed || false,
      closedApp: this.selectedOt.closedApp || false
    };


    this.otService.updateOt(Number(this.selectedOt.id), otDataToSave).subscribe({
      next: (response) => {

        this.trackingService.addLog(
          this.trackingService.getnameComp(),
          `Actualizar OT ID: ${this.selectedOt.id}`,
          'Menu Proyectos OT Detalles',
          this.trackingService.getEmail()
        );

        this.masterNotSavedChanges = false;
        alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.workOrderUpdated'), 'success');
        this.obtenerDatos();

      },
      error: (error) => {
        console.error('Error al actualizar OT:', error);
        alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.updateWorkOrderFailed'), 'error');
      }
    });

  }


  cancelar() {
    this.fechaInicio = '';
    this.fechaFin = '';
    this.tipoReporte = 'personalizado';
    this.seleccionados = []; // <-- Limpia la selección de cuadrillas
    this.opcionSeleccionada = ''; // <-- Opcional: limpia la opción seleccionada
    this.myForm.patchValue(
      {
        opcionSeleccionada: '',
        tipoReporte: 'personalizado'
      }
    );
  }

  closeModal() {
    if (this.modalInstance) {
      this.modalInstance.hide();
    }
  }

  // Configuraciones de columnas para AG-Grid
  // CRÍTICO: Debe ser una propiedad, NO un getter, para evitar re-evaluación constante
  // que causa re-renderizado de filtros en cada ciclo de change detection
  private _oTcolumnDefs: ColDef[] = [];

  public get oTcolumnDefs(): ColDef[] {
    // Si ya fue inicializado, retornar la misma instancia
    if (this._oTcolumnDefs.length > 0) {
      return this._oTcolumnDefs;
    }

    // Inicializar una sola vez
    const hasPermission = this.authService.hasDetailedPermission('projects', 'get-all-ot');
    this._oTcolumnDefs = [
      {
        colId: 'otRowNumber',
        headerName: '#',
        width: 52,
        pinned: 'left',
        sortable: false,
        filter: false,
        resizable: false,
        valueGetter: (params: any) => this.getOtRowNumber(params)
      },
      {
        colId: 'otContentIndicators',
        headerName: this.t('grid.information'),
        width: 190,
        minWidth: 175,
        maxWidth: 220,
        sortable: false,
        filter: false,
        resizable: true,
        cellStyle: { padding: '0 6px' },
        cellRenderer: (params: any) => this.renderOtContentIndicators(params.data),
        tooltipValueGetter: (params: any) => this.getOtContentTooltip(params.data) || 'Sin información registrada'
      },
      {
        field: 'idProject',
        headerName: this.t('grid.project'),

        filter: true,
        filterParams: {
          excelMode: 'windows'  // Cambiado a 'windows' para mejor compatibilidad
        },
        
        width: 100,
        hide: !this.authService.hasDetailedPermission('projects', 'get-all-ot'),
        editable: true,
        rowGroup: this.authService.hasDetailedPermission('projects', 'get-all-ot'),
        cellEditor: 'agRichSelectCellEditor',
        cellEditorParams: {
          values: () => this.projectsList.map(p => p.id),
          formatValue: (value: any) => {
            const project = this.projectsList.find(p => p.id === value);
            return project ? project.name : value;
          }
        },
        valueFormatter: (params: any) => {
          const project = this.projectsList.find(p => p.id === params.value);
          return project ? project.name : params.value;
        },
        filterValueGetter: (params: any) => {
          const project = this.projectsList.find(p => p.id === params.data.idProject);
          return project ? project.name : params.data.idProject;
        },
        onCellValueChanged: (params: any) => {
          this.onProjectChangedWithConfirmation(params);
        }
      },
      {
        field: 'cdc',
        headerName: this.t('grid.cdc'),
        
        filter: true,
        
        width: 100,
        editable: false,
        onCellValueChanged: (params: any) => {
          if (this.selectedOt && params.data.id === this.selectedOt.id) {
            this.selectedOt.cdc = params.newValue;
          }
        }
      },
       {
         field: 'cuentaHoja',
         headerName: this.t('grid.sheet'),
         
         filter: true,
         
         width: 100,         
         editable: false,      
       },
      {
        field: 'otNumber',
        headerName: this.t('grid.workOrder'),

        filter: true,
        filterParams: {
          excelMode: 'windows'  // Cambiado a 'windows' para mejor compatibilidad
        },
        
        width: 100,
        editable: false,
        onCellValueChanged: (params: any) => {
          if (this.selectedOt && params.data.id === this.selectedOt.id) {
            this.selectedOt.otNumber = params.newValue;
          }
        }
      },
      {
        field: 'package',
        headerName: this.t('grid.package'),
        
        filter: true,
        
        width: 300,         
        editable: false,      
      },
      {
        field: 'results',
        headerName: this.t('grid.results'),
        
        filter: true,
        
        width: 100,
        editable: true,
        onCellValueChanged: async (params: any) => {
          if (params.newValue === params.oldValue) {
            return; // No hacer nada si el valor no cambió
          }

          const otData = params.data;
          const otId = otData.id;

          // Preguntar si se desea cerrar la OT
          const confirmResult = await alerts.confirmAlert(
            this.t('alerts.closeWorkOrderTitle'),
            this.t('alerts.confirmCloseWorkOrderAppWeb'),
            'question',
            this.t('alerts.closeAndSave')
          );

          if (confirmResult.isConfirmed) {
            // Si el usuario confirma, marcar como cerrado y guardar
            otData.closed = true;
            otData.closedApp = true;
            // Actualizar visualmente los checkboxes en el grid
            params.node.setDataValue('closed', true);
            params.node.setDataValue('closedApp', true);
          }

          // Proceder a guardar los cambios (ya sea solo resultados o todo)
          this.otService.updateOt(otId, otData).subscribe({
            next: () => {
              const message = confirmResult.isConfirmed
                ? this.t('alerts.workOrderClosedAndResultsSaved', { number: otData.otNumber })
                : this.t('alerts.workOrderResultsUpdated', { number: otData.otNumber });
              alerts.basicAlert(this.t('alerts.successTitle'), message, 'success');
              if (confirmResult.isConfirmed) {
                // Si se cerró la OT, la eliminamos de la vista del grid
                params.api.applyTransaction({ remove: [otData] });
              }
              this.masterNotSavedChanges = false; // Reseteamos el flag de cambios pendientes
            },
            error: (error) => {
              console.error('Error al actualizar la OT:', error);
              alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.changeSaveFailed'), 'error');
              // Revertir el cambio en la UI en caso de error
              params.node.setDataValue(params.colDef.field!, params.oldValue);
            }
          });
        }
      },
      {
        field: 'area',
        headerName: this.t('grid.area'),

        filter: true,

        width: 100,
        editable: true,
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: (params: any) => {
          return {
            values: this.catalogArea.map(area => area.description)
          };
        }
      },
      {
        field: 'closedApp',
        headerName: this.t('grid.appClosure'),
        
        filter: true,
        
        width: 100,
        editable: true,
        cellRenderer: 'agCheckboxCellRenderer',
        cellEditor: 'agCheckboxCellEditor'
      },
      {
        field: 'closed',
        headerName: this.t('grid.webClosure'),
        
        filter: true,
        
        width: 100,
        editable: true,
        cellRenderer: 'agCheckboxCellRenderer',
        cellEditor: 'agCheckboxCellEditor'
      }

    ];

    // Retornar la instancia inicializada
    return this._oTcolumnDefs;
  }

  private readonly otRowNumbers = new OtRowNumbers();

  private getOtRowNumber(params: any): number | string {
    return this.otRowNumbers.get(params?.node);
  }

  private publishCaptureOts(): void {
    if (this.captureMode) this.captureOtsChange.emit([...this.rowData]);
  }

  public materialesColumnDefs: ColDef[] = [
      {
      field: 'idResource', cellDataType: false, headerName: this.t('grid.material'), flex: 2,
      editable: () => !this.signalsService.getClosedReport()() && !this.creatingQuickResource && !this.savingResourceDetails,
      cellEditor: 'agRichSelectCellEditor',
      cellEditorParams: params => this.reportResourceEditorParams('MATERIAL', params.data?.idResource),
      valueFormatter: params => this.reportResourceLabel('MATERIAL', params.data?.idResource, params.data?.__resourceLabel),
      valueSetter: params => this.setReportResourceValue('MATERIAL', params)
    },

      {
        field: 'quantity',
        headerName: this.t('grid.quantity'),
        width: 100,
        editable: () => !this.signalsService.getClosedReport()() && !this.savingResourceDetails,
        cellDataType: 'number', cellEditor: 'agNumberCellEditor'
      },

      {
        field: 'unidad',
        headerName: this.t('grid.unit'),
        width: 100,
        editable: false,

        // Obtiene la unidad del material seleccionado
        valueGetter: (params) => {
          const materialId = params.data?.idResource;
          if (!materialId) return '';

          // Buscar el material en el catálogo
          const material = this.catalogMateriales?.find(m => m.id == materialId);
          if (!material || !material.idMedida) return '';

          // Buscar la descripción de la unidad
          const unit = this.unitsCatalog?.find(u => u.id == material.idMedida);
          return unit ? unit.description : material.idMedida;
        }
      }
    ];

  public equiposColumnDefs: ColDef[] = [
    //{ field: 'id', headerName: 'ID', width: 80 },
    {
      field: 'idResource', cellDataType: false, headerName: this.t('grid.equipment'), flex: 2,
      editable: () => !this.signalsService.getClosedReport()() && !this.creatingQuickResource && !this.savingResourceDetails,
      cellEditor: 'agRichSelectCellEditor',
      cellEditorParams: params => this.reportResourceEditorParams('EQUIPMENT', params.data?.idResource),
      valueFormatter: params => this.reportResourceLabel('EQUIPMENT', params.data?.idResource, params.data?.__resourceLabel),
      valueSetter: params => this.setReportResourceValue('EQUIPMENT', params)
    },
    {
      field: 'quantity',
      headerName: this.t('grid.quantity'),
      flex: 1,
      editable: () => !this.signalsService.getClosedReport()() && !this.savingResourceDetails,
      cellDataType: 'number',
      cellEditorParams: {
        min: 0,
        step: 0.01,
        precision: 2
      }
    },
    //{ field: 'quantity', headerName: 'Horas', width: 100, editable: !this.signalsService.getClosedReport() },
    //{ field: 'fechaUso', headerName: this.t('grid.date'), width: 120 }
  ];

  public personalColumnDefs: ColDef[] = [
    //{ field: 'id', headerName: 'ID', width: 80 },
    {
      field: 'idResource', cellDataType: false, headerName: this.t('grid.name'), flex: 2,
      editable: () => !this.signalsService.getClosedReport()() && !this.creatingQuickResource && !this.savingResourceDetails,
      cellEditor: 'agRichSelectCellEditor',
      cellEditorParams: params => this.reportResourceEditorParams('PERSONAL', params.data?.idResource),
      valueFormatter: params => this.reportResourceLabel('PERSONAL', params.data?.idResource, params.data?.__resourceLabel),
      valueSetter: params => this.setReportResourceValue('PERSONAL', params)
    },
    {
      field: 'position',
      headerName: this.t('grid.position'),
      flex: 1,
      editable: params => !this.savingResourceDetails && !this.signalsService.getClosedReport()() && !this.resolvePersonnelPosition(params.data?.idResource),
      valueFormatter: (params: any) => {
        return this.resolvePersonnelPosition(params.data?.idResource, params.value);
      }
    },

    {
      field: 'cuadrilla',
      headerName: this.t('grid.crew'),
      hide: true,
      flex: 1, editable: () => !this.signalsService.getClosedReport()() && !this.savingResourceDetails,
      valueGetter: (params) => {
        return params.data.cuadrilla || `Cuadrilla ${this.cuadrillaSelect}`;
      }
    },
    /*{ field: 'start', headerName: this.t('grid.start'), width: 100, editable: !this.signalsService.getClosedReport() },
    { field: 'end', headerName: this.t('grid.end'), width: 100, editable: !this.signalsService.getClosedReport() },
    { field: 'date', headerName: this.t('grid.date'), width: 120 }*/
  ];

  public fotografiasColumnDefs: ColDef[] = [
    //{ field: 'id', headerName: 'ID', width: 80 },
    {
      field: 'imageUrl',
      headerName: this.t('grid.photo'),
      flex: 1,
      cellRenderer: this.imageHandlerService.imageCellRenderer.bind(this.imageHandlerService),
      cellRendererParams: {
        clicked: this.imageHandlerService.onImageCellClicked.bind(this.imageHandlerService),
        field: 'imageUrl'
      },
      editable: false,
    },
    { field: 'description', headerName: this.t('grid.description'), flex: 1, editable: () => !this.signalsService.getClosedReport()() },
    //{ field: 'fecha', headerName: this.t('grid.date'), width: 120 }
  ];

  public videosColumnDefs: ColDef[] = [
    {
      field: 'videoUrl',
      headerName: this.t('grid.video'),
      flex: 1,
      cellRenderer: (params: any) => {
        const cellContainer = document.createElement('div');
        cellContainer.style.width = '100%';
        cellContainer.style.height = '100%';
        cellContainer.style.display = 'flex';
        cellContainer.style.alignItems = 'center';
        cellContainer.style.justifyContent = 'center';
        cellContainer.style.cursor = 'pointer';
        cellContainer.style.gap = '8px';

        if (params.data.imageUrl && params.data.imageUrl !== 'NO FILE') {
          // Video ya subido
          const icon = document.createElement('i');
          icon.className = 'bi bi-play-circle-fill text-success';
          icon.style.fontSize = '20px';

          const text = document.createElement('span');
          text.textContent = 'Video subido - Click para cambiar';

          cellContainer.appendChild(icon);
          cellContainer.appendChild(text);
        } else {
          // No hay video
          const icon = document.createElement('i');
          icon.className = 'bi bi-cloud-upload text-primary';
          icon.style.fontSize = '20px';

          const text = document.createElement('span');
          text.textContent = 'Click para subir video';

          cellContainer.appendChild(icon);
          cellContainer.appendChild(text);
        }

        // Agregar evento click directamente al container
        cellContainer.addEventListener('click', () => {
          // Crear objeto con estructura correcta para el servicio
          const mockParams = {
            node: params.node,
            data: params.data,
            colDef: {
              cellRendererParams: {
                field: 'imageUrl'
              }
            }
          };
          this.imageHandlerService.onVideoCellClicked(mockParams as any);
        });

        return cellContainer;
      },
      editable: false,
    },
    { field: 'description', headerName: this.t('grid.description'), flex: 1, editable: () => !this.signalsService.getClosedReport()() },
  ];


  public notasColumnDefs: ColDef[] = [
    {
      field: 'idResource',
      headerName: this.t('grid.noteType'),
      flex: 2,
      editable: () => !this.signalsService.getClosedReport()(),
      cellEditor: 'agSelectCellEditor',
      cellEditorParams: (params: any) => ({
        values: [...this.typeNotesCatalog.map(item => item.description), '+ Agregar nuevo tipo de nota…'],
      }),
      // Muestra la descripción del equipo en la celda
      valueFormatter: (params) => {
        const equipoId = params.data?.idResource;
        if (!equipoId) return '';

        const foundItem = this.typeNotesCatalog?.find(item => item.id == equipoId);
        return foundItem ? foundItem.description : `ID: ${equipoId}`;
      },
      // Muestra la descripción del equipo cuando se lee el valor actual
      valueGetter: (params) => {
        const equipoId = params.data?.idResource;
        if (!equipoId) return '';

        const foundItem = this.typeNotesCatalog?.find(item => item.id == equipoId);
        return foundItem ? foundItem.description : '';
      },
      // Convierte la descripción seleccionada de vuelta al ID
      valueSetter: (params) => {
        if (params.newValue === '+ Agregar nuevo tipo de nota…') {
          setTimeout(() => void this.addNoteType(params.data), 0);
          return false;
        }

        if (!params.newValue) {
          params.data.idResource = null;
          return true;
        }

        const foundItem = this.typeNotesCatalog?.find(item => item.description === params.newValue);
        if (foundItem) {
          params.data.idResource = foundItem.id;
          return true;
        } else {
          console.warn('Descripción no válida:', params.newValue);
          return false;
        }
      }
    },
    {
      field: 'description',
      headerName: this.t('grid.description'),
      flex: 1,
      editable: () => !this.signalsService.getClosedReport()(),
      cellEditor: 'agPopupTextCellEditor',
      cellEditorParams: {
        maxLength: 1000,
        cols: 50,
        rows: 5,
        onKeyDown: (event: KeyboardEvent) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.stopPropagation();
          }
        },
      },
      onCellDoubleClicked: (event: CellDoubleClickedEvent) => {
        this.openDescriptionModal(event);
      },
      cellRenderer: (params: ICellRendererParams) => {
        if (params.node.group) {
          return params.value ? params.value.toUpperCase() : '';
        }
        return params.value ? params.value.toUpperCase() : '';
      },
    }


  ]

  public conceptosColumnDefs: ColDef[] = [
    {
      field: 'idResource',
      headerName: this.t('grid.workPerformed'),
      flex: 2,
      editable: () => !this.signalsService.getClosedReport()(),
      cellEditor: 'agSelectCellEditor',
      cellEditorParams: (params: any) => {
        return {
          values: this.catalogConcepto.map(emp => emp.actandNom),
          filterList: this.catalogConcepto.map(emp => emp.actandNom),
          filterKey: 'idResource',
          placeholder: 'Buscar empleado...',
          minLength: 1,
        };
      },
      valueFormatter: (params) => {
        const equipoId = params.data?.idResource;
        if (!equipoId) return '';
        const foundItem = this.catalogConcepto?.find(item => item.id == equipoId);
        return foundItem ? foundItem.actandNom : `ID: ${equipoId}`;
      },
      valueGetter: (params) => {
        const equipoId = params.data?.idResource;
        if (!equipoId) return '';
        const foundItem = this.catalogConcepto?.find(item => item.id == equipoId);
        return foundItem ? foundItem.actandNom : '';
      },
      valueSetter: (params) => {
        if (!params.newValue) {
          params.data.idResource = null;
          return true;
        }

        const foundItem = this.catalogConcepto?.find(item => item.actandNom === params.newValue);
        if (foundItem) {
          const duplicateExists = this.conceptos.some(
            (row, index) =>
              index !== params.node.rowIndex &&
              row.idResource === foundItem.id
          );

          if (duplicateExists) {
            alerts.basicAlert(
              this.t('alerts.duplicateTitle'),
              this.t('alerts.workAlreadyAssigned'),
              'error'
            );
            return false;
          }

          params.data.idResource = foundItem.id;

          // ⚠️ Ya no es necesario guardar `mont` en params.data

          // Refresca las celdas de "Precio Unitario" y "Monto"
          params.api.refreshCells({ rowNodes: [params.node], columns: ['precioUnitario', 'mont'] });
          return true;
        } else {
          console.warn('Descripción no válida:', params.newValue);
          return false;
        }
      }
    },
    {
      field: 'quantity',
      headerName: this.t('grid.quantity'),
      flex: 1,
      editable: () => !this.signalsService.getClosedReport()(),
      valueSetter: (params) => {
        params.data.quantity = params.newValue;
        // Refresca las celdas de "Precio Unitario" y "Monto"
        params.api.refreshCells({ rowNodes: [params.node], columns: ['precioUnitario', 'mont'] });
        return true;
      }
    },
    {
      field: 'precioUnitario',
      headerName: this.t('grid.unitPrice'),
      hide: !this.signalsService.getrootChoose(), // ← Esto oculta toda la columna
      flex: 1,
      editable: false,
      valueGetter: (params) => {
        const equipoId = params.data?.idResource;
        if (!equipoId) return 0;
        const item = this.catalogConcepto?.find(i => i.id === equipoId);
        return item ? Number(item.costMX) : 0;
      },
      valueFormatter: (params) => {
        const precio = Number(params.value) || 0;
        return `$${precio.toLocaleString('es-MX', { minimumFractionDigits: 2 })}`;
      }
    },
    {
      field: 'mont',
      headerName: this.t('grid.amount'),
      hide: !this.signalsService.getrootChoose(), // ← Esto oculta toda la columna
      flex: 1,
      editable: false,
      valueGetter: (params) => {
        const equipoId = params.data?.idResource;
        const cantidad = Number(params.data?.quantity) || 0;

        if (!equipoId || !cantidad) return 0;

        const item = this.catalogConcepto?.find(i => i.id === equipoId);
        const costo = item ? Number(item.costMX) : 0;

        return costo * cantidad;
      },
      valueFormatter: (params) => {
        const total = Number(params.value) || 0;
        return `$${total.toLocaleString('es-MX', { minimumFractionDigits: 2 })}`;
      }
    },
    {
      field: 'validado',
      headerName: this.t('grid.validated'),
      hide: !this.signalsService.getrootChoose(), // Oculta la columna si la condición se cumple
      flex: 1,
      editable: true, // Tiene que ser editable para que se muestre el selector
      cellEditor: 'agSelectCellEditor',
      cellEditorParams: {
        values: ['PAGO', 'NO PAGO'] // Opciones del selector
      },
      valueFormatter: (params) => {
        // Opcional: Asegura que el valor se muestre correctamente
        return params.value === 'PAGO' || params.value === 'NO PAGO' ? params.value : '';
      }
    }
  ];

  // Configuración de columnas para reportes diarios con edición inline
  public reportesColumnDefs: ColDef[] = [
    {
      field: 'date',
      headerName: this.t('grid.date'),
      width: 120,
      //editable: () => !this.signalsService.getClosedReport()(),
      editable: true,
      cellEditor: 'agDateCellEditor',
      cellEditorParams: {
        min: '2020-01-01',
        max: '2030-12-31'
      },
      valueFormatter: (params) => {
        if (!params.value) return '';
        // Convertir YYYY-MM-DD a DD/MM/YYYY para mostrar
        const dateValue = params.value.split('T')[0];
        const [year, month, day] = dateValue.split('-');
        return `${day}/${month}/${year}`;
      },
      valueParser: (params) => {
        // Convertir DD/MM/YYYY a YYYY-MM-DD para guardar
        if (!params.newValue) return '';

        // Si ya viene en formato YYYY-MM-DD (del date picker), usar así
        if (params.newValue.includes('-')) {
          return params.newValue.split('T')[0];
        }

        // Si viene en formato DD/MM/YYYY, convertir
        const [day, month, year] = params.newValue.split('/');
        return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
      },
      valueSetter: (params) => {
        if (params.newValue) {
          let dateValue;

          // Si es un objeto Date (del date picker)
          if (params.newValue instanceof Date) {
            const year = params.newValue.getFullYear();
            const month = String(params.newValue.getMonth() + 1).padStart(2, '0');
            const day = String(params.newValue.getDate()).padStart(2, '0');
            dateValue = `${year}-${month}-${day}`;
          }
          // Si es string y contiene guiones (formato YYYY-MM-DD)
          else if (typeof params.newValue === 'string' && params.newValue.includes('-')) {
            dateValue = params.newValue.split('T')[0];
          }
          // Si es string y contiene barras (formato DD/MM/YYYY)
          else if (typeof params.newValue === 'string' && params.newValue.includes('/')) {
            const [day, month, year] = params.newValue.split('/');
            dateValue = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
          }
          // Si es otro tipo de string, intentar parsearlo
          else if (typeof params.newValue === 'string') {
            dateValue = params.newValue;
          }

          params.data[params.colDef.field] = dateValue;
        } else {
          params.data[params.colDef.field] = '';
        }
        return true;
      }
    },
    {
      field: 'startTime',
      headerName: this.t('grid.start'),
      width: 105,
      editable: true,
      valueFormatter: (params) => {
        return params.value ? params.value.substring(0, 5) : '';
      }
    },
    {
      field: 'endTime',
      headerName: this.t('grid.end'),
      width: 105,
      editable: true,
      valueFormatter: (params) => {
        return params.value ? params.value.substring(0, 5) : '';
      }
    },
    /*{
      field: 'paid',
      headerName: this.t('grid.paid'),
      //editable: () => !this.signalsService.getClosedReport()(),
      editable: true,
      width: 110,
    },*/
    {

      field: 'totalPay',
      headerName: this.t('grid.totalExecutedAmount'),
      width: 150,
      editable: true,
      hide: !this.signalsService.getrootChoose(), // ← Esto oculta toda la columna
      cellRenderer: (params) => {
        const value = params.value || 0;
        const formatted = new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: 'USD'
        }).format(value);

        return `
          <div style="
            text-align: center; 
            width: 100%; 
            height: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
          ">${formatted}</div>
        `;
      },
      cellStyle: {
        textAlign: 'center',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }
    },
    {
      field: 'close',
      headerName: this.t('grid.generated'),
      //editable: () => !this.signalsService.getClosedReport()(),
      editable: true,
      width: 140,
    },
    {
      field: 'description',
      headerName: this.t('grid.comment'),
      //editable: () => !this.signalsService.getClosedReport()(),
      editable: true,
      width: 240,
    }
  ];

  onCellDoubleClicked(event: CellDoubleClickedEvent) {
    if (!event.node.group) {
      this.modalServiceTable.showModal({
        params: event,
        value: event.value,
      });
    }
  }

  openDescriptionModal(event: CellDoubleClickedEvent) {
    if (event.node.group) return;

    const currentValue = event.value || '';
    const fieldName = event.colDef.field;

    // Usar SweetAlert2 como modal para editar la descripción
    alerts.inputAlert(
      'Editar Descripción',
      'Ingrese la descripción:',
      'textarea',
      currentValue,
      {
        inputAttributes: {
          maxlength: '1000',
          rows: '8',
          cols: '80',
          style: 'min-height: 200px; min-width: 400px; resize: both;',
          placeholder: 'Escriba aquí la descripción...'
        },
        showCancelButton: true,
        confirmButtonText: 'Guardar',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#28a745',
        cancelButtonColor: '#6c757d'
      }
    ).then((result) => {
      if (result.isConfirmed && result.value !== undefined) {
        // Actualizar el valor en el grid
        event.node.setDataValue(fieldName, result.value);

        // Marcar como modificado para trackear cambios
        if (event.data) {
          event.data.__modified = true;
          // Actualizar el flag de cambios no guardados dependiendo de qué grid sea
          if (fieldName === 'description') {
            this.notSavedNoteChanges = true;
          }
        }

        // Log para tracking
        this.trackingService.addLog(
          this.trackingService.getnameComp(),
          `Descripción editada via modal - Campo: ${fieldName}`,
          'Orden de Trabajo - Edición Modal',
          this.trackingService.getEmail()
        );
      }
    });
  }

  addFotografia() {
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      'Agregar Fotografía OT',
      'Modulo Proyectos - Ordenes de Trabajo - Fotografías',
      this.trackingService.getEmail()
    );

    if (!this.selectedOt) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectWorkOrderFirst'), 'error');
      return;
    }

    if (!this.selectedReporteFecha) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectReportDateFirst'), 'error');
      return;
    }

    const tempId = `temp_personal_${this.tempPersonalIdCounter++}`;

    const newFotografia = {
      id: tempId,
      idOt: parseInt(this.selectedOt.id),
      idReporte: this.selectedReporteId,
      idResource: null, // Se almacenará el ID del empleado
      position: '',
      quantity: 1,
      start: this.selectedReporteHoraInicio + ':00',
      end: this.selectedReporteHoraTermino + ':00',
      azureUrl: 'NO FILE',
      date: this.selectedReporteFecha,
      typeNote: 'Photo',
      imageazure: 'NO FILE',
      orden: 4,
      __isNew: true
    };


    this.fotografias = [newFotografia, ...this.fotografias];
    this.notSavedFotografiaChanges = true;

    setTimeout(() => {
      if (this.fotografiaGridApi) {
        this.fotografiaGridApi.startEditingCell({
          rowIndex: 0,
          colKey: 'imageUrl'
        });
      }
    }, 0);
  }

  addVideo() {
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      'Agregar Video OT',
      'Modulo Proyectos - Ordenes de Trabajo - Videos',
      this.trackingService.getEmail()
    );

    if (!this.selectedOt) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectWorkOrderFirst'), 'error');
      return;
    }

    if (!this.selectedReporteFecha) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectReportDateFirst'), 'error');
      return;
    }

    const tempId = `temp_video_${this.tempPersonalIdCounter++}`;

    const newVideo = {
      id: tempId,
      idOt: parseInt(this.selectedOt.id),
      idReporte: this.selectedReporteId,
      idResource: null,
      position: '',
      quantity: 1,
      start: this.selectedReporteHoraInicio + ':00',
      end: this.selectedReporteHoraTermino + ':00',
      azureUrl: 'NO FILE',
      date: this.selectedReporteFecha,
      typeNote: 'Video',
      imageUrl: 'NO FILE',        // ← Campo donde Firebase guarda la URL
      description: '',
      orden: 1,
      __isNew: true
    };

    this.videos = [newVideo, ...this.videos];
    this.notSavedVideoChanges = true;

    setTimeout(() => {
      if (this.videoGridApi) {
        this.videoGridApi.startEditingCell({
          rowIndex: 0,
          colKey: 'videoUrl'
        });
      }
    }, 0);
  }

  async saveFotografiasChanges() {
    if (!(await this.requireSavedReportForDetails())) return;
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      this.t('alerts.savePhotoChangesTitle'),
      'Modulo Proyectos - Ordenes de Trabajo - Fotografías',
      this.trackingService.getEmail()
    );

    const newRows = this.fotografias.filter(row => row.__isNew);
    const modifiedRows = this.fotografias.filter(row => row.__modified && !row.__isNew);


    // Validación básica
    const invalidRows = newRows.filter(item => item.imageUrl && item.descripcion);

    if (invalidRows.length > 0) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.completePhotoAndDescription'), 'error');
      return;
    }

    if (newRows.length === 0 && modifiedRows.length === 0) {
      alerts.basicAlert(this.t('alerts.infoTitle'), this.t('alerts.noChangesToSave'), 'info');
      return;
    }

    try {

      // Preparar requests para nuevos registros
      const addRequests = newRows.map((row, index) => {

        const cleanedData = this.cleanPersonalDataForServer(row);


        return this.logbookService.addDataForOt(cleanedData).toPromise();
      });

      // Preparar requests para registros modificados
      const updateRequests = modifiedRows.map((row, index) => {
        const cleanedData = this.cleanPersonalDataForServer(row);
        return this.logbookService.updateDataForOt(Number(row.id), cleanedData).toPromise();
      });


      // Ejecutar todos los requests
      const responses = await Promise.all([...addRequests, ...updateRequests]);

      responses.forEach((response, index) => {
      });

      // Verificar si las respuestas son exitosas
      const failedResponses = responses.filter(response =>
        !response ||
        (response.hasOwnProperty('success') && !response.success) ||
        (response.status && response.status >= 400)
      );

      if (failedResponses.length > 0) {
        console.error('Respuestas fallidas:', failedResponses);
        throw new Error(`${failedResponses.length} requests fallaron`);
      }

      alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.photosSaved'), 'success');
      this.autoUpdatePdf()
      this.notSavedFotografiaChanges = false;

      // Limpiar flags de control
      this.fotografias.forEach(item => {
        delete item.__isNew;
        delete item.__modified;
      });

      // Recargar datos para reflejar cambios del servidor
      // Aquí podrías recargar datos si tienes un endpoint específico para fotografías

    } catch (error: any) {
      console.error('=== ERROR AL GUARDAR FOTOGRAFÍAS ===');
      console.error('Error completo:', error);

      let errorMessage = 'Error al guardar cambios de fotografías';
      if (error.status === 400) {
        errorMessage = 'Datos inválidos. Verifique que todos los campos estén correctos.';
      } else if (error.status === 401) {
        errorMessage = 'No autorizado. Por favor, vuelva a iniciar sesión.';
      } else if (error.status === 500) {
        errorMessage = 'Error interno del servidor. Contacte al administrador.';
      } else if (error.message) {
        errorMessage = error.message;
      }

      alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
    }
  }

  async saveVideosChanges() {
    if (!(await this.requireSavedReportForDetails())) return;
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      this.t('alerts.saveVideoChangesTitle'),
      'Modulo Proyectos - Ordenes de Trabajo - Videos',
      this.trackingService.getEmail()
    );

    const newRows = this.videos.filter(row => row.__isNew);
    const modifiedRows = this.videos.filter(row => row.__modified && !row.__isNew);

    // Validación básica
    const invalidRows = newRows.filter(item => item.videoUrl && item.descripcion);

    if (invalidRows.length > 0) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.completeVideoAndDescription'), 'error');
      return;
    }

    if (newRows.length === 0 && modifiedRows.length === 0) {
      alerts.basicAlert(this.t('alerts.infoTitle'), this.t('alerts.noChangesToSave'), 'info');
      return;
    }

    try {

      // Preparar requests para nuevos registros
      const addRequests = newRows.map((row, index) => {
        const cleanedData = this.cleanPersonalDataForServer(row);
        return this.logbookService.addDataForOt(cleanedData).toPromise();
      });

      // Preparar requests para registros modificados
      const updateRequests = modifiedRows.map((row, index) => {
        const cleanedData = this.cleanPersonalDataForServer(row);
        return this.logbookService.updateDataForOt(Number(row.id), cleanedData).toPromise();
      });


      // Ejecutar todos los requests
      const responses = await Promise.all([...addRequests, ...updateRequests]);

      responses.forEach((response, index) => {
      });

      // Verificar si las respuestas son exitosas
      const failedResponses = responses.filter(response =>
        !response ||
        (response.hasOwnProperty('success') && !response.success) ||
        (response.status && response.status >= 400)
      );

      if (failedResponses.length > 0) {
        console.error('Respuestas fallidas:', failedResponses);
        throw new Error(`${failedResponses.length} requests fallaron`);
      }

      alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.videosSaved'), 'success');
      this.autoUpdatePdf()
      this.notSavedVideoChanges = false;

      // Limpiar flags de control
      this.videos.forEach(item => {
        delete item.__isNew;
        delete item.__modified;
      });

    } catch (error: any) {
      console.error('=== ERROR AL GUARDAR VIDEOS ===');
      console.error('Error completo:', error);

      let errorMessage = 'Error al guardar cambios de videos';
      if (error.status === 400) {
        errorMessage = 'Datos inválidos. Verifique que todos los campos estén correctos.';
      } else if (error.status === 501) {
        errorMessage = 'No autorizado. Por favor, vuelva a iniciar sesión.';
      } else if (error.status === 500) {
        errorMessage = 'Error interno del servidor. Contacte al administrador.';
      } else if (error.message) {
        errorMessage = error.message;
      }

      alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
    }
  }

  revertFotografias() {
    this.obtenerFotografias(this.selectedReporteId);
    this.notSavedFotografiaChanges = false;
  }

  revertVideos() {
    this.obtenerVideos(this.selectedReporteId);
    this.notSavedVideoChanges = false;
  }

  deleteFotografia() {
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      this.t('alerts.deletePhotoTitle'),
      'Modulo Proyectos - Ordenes de Trabajo - Fotografías',
      this.trackingService.getEmail()
    );

    if (!this.fotografiaGridApi) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.gridUnavailable'), 'error');
      return;
    }

    const selectedNodes = this.fotografiaGridApi.getSelectedNodes();
    if (selectedNodes.length === 0) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectPhotoToDelete'), 'error');
      return;
    }

    const selectedData = selectedNodes[0].data;
    const id = selectedData.id;


    alerts.confirmAlert(
      this.t('alerts.deletePhotoTitle'),
      this.t('alerts.confirmDeletePhoto'),
      'warning',
      this.t('alerts.yesDelete')
    ).then((value) => {
      if (value.isConfirmed) {
        if (selectedData.__isNew) {
          this.fotografias = this.fotografias.filter(f => f.id !== id);
          this.notSavedFotografiaChanges = this.fotografias.some(f => f.__isNew);

          // Limpiar vista previa del PDF para reflejar cambios
          this.clearPdfPreview();

          alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.photoDeleted'), 'success');
        } else {
          this.logbookService.deleteDataForOt(Number(id)).subscribe({
            next: (response) => {
              this.fotografias = this.fotografias.filter(f => f.id !== id);

              // Limpiar vista previa del PDF para reflejar cambios
              this.clearPdfPreview();

              alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.photoDeletedFromServer'), 'success');
            },
            error: (error) => {
              console.error('Error al eliminar fotografía del servidor:', error);
              let errorMessage = 'Error al eliminar el registro de fotografía';
              if (error.status === 404) {
                errorMessage = 'El registro ya no existe en el servidor';
              } else if (error.status === 401) {
                errorMessage = 'No autorizado para eliminar este registro';
              }
              alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
            }
          });
        }
      }
    });
  }

  deleteVideo() {
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      this.t('alerts.deleteVideoTitle'),
      'Modulo Proyectos - Ordenes de Trabajo - Videos',
      this.trackingService.getEmail()
    );

    if (!this.videoGridApi) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.gridUnavailable'), 'error');
      return;
    }

    const selectedNodes = this.videoGridApi.getSelectedNodes();
    if (selectedNodes.length === 0) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectVideoToDelete'), 'error');
      return;
    }

    const selectedData = selectedNodes[0].data;
    const id = selectedData.id;


    alerts.confirmAlert(
      this.t('alerts.deleteVideoTitle'),
      this.t('alerts.confirmDeleteVideo'),
      'warning',
      this.t('alerts.yesDelete')
    ).then((value) => {
      if (value.isConfirmed) {
        if (selectedData.__isNew) {
          this.videos = this.videos.filter(v => v.id !== id);
          this.notSavedVideoChanges = this.videos.some(v => v.__isNew);

          // Limpiar vista previa del PDF para reflejar cambios
          this.clearPdfPreview();

          alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.videoDeleted'), 'success');
        } else {
          this.logbookService.deleteDataForOt(Number(id)).subscribe({
            next: (response) => {
              this.videos = this.videos.filter(v => v.id !== id);

              // Limpiar vista previa del PDF para reflejar cambios
              this.clearPdfPreview();

              alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.videoDeletedFromServer'), 'success');
            },
            error: (error) => {
              console.error('Error al eliminar video del servidor:', error);
              let errorMessage = 'Error al eliminar el registro de video';
              if (error.status === 404) {
                errorMessage = 'El registro ya no existe en el servidor';
              } else if (error.status === 401) {
                errorMessage = 'No autorizado para eliminar este registro';
              }
              alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
            }
          });
        }
      }
    });
  }

  // Variables para el grid de reportes
  public reportesGridApi!: GridApi;

  // Variables para el grid de personal
  public personalGridApi!: GridApi;

  // Variables para el grid de materiales
  public materialesGridApi!: GridApi;

  public fotografiaGridApi!: GridApi;

  public videoGridApi!: GridApi;

  public notasGridApi!: GridApi;

  // Grid options específico para notas
  public notasGridOptions: any = {
    headerHeight: 35,
    rowHeight: 30,
    suppressDragLeaveHidesColumns: true,
    suppressHorizontalScroll: false,
    animateRows: true,
    pagination: false,
    domLayout: 'autoHeight',
    stopEditingWhenCellsLoseFocus: true,
    rowSelection: 'single',
    onCellValueChanged: (event: any) => this.onCellValueChangedNota(event),
    onGridReady: (params: any) => this.onNotasGridReady(params)
  };

  // Variables para el grid de equipos
  public equiposGridApi!: GridApi;

  public conceptosGridApi!: GridApi;

  // Configuración del grid principal
  public gridApi!: GridApi;

  public gridOptions: any = {
    onModelUpdated: (event: any) => this.otRowNumbers.update(event.api),
    isGroupOpenByDefault: (params: any) => this.otGroupExpansion.isOpen(params.rowNode,
      Number(this.signalsService.getRootSelectedBySidebar()() || 0),
      Number(this.signalsService.getProjectSelectedBySidebar()() || 0)),
    onRowGroupOpened: (event: any) => this.otGroupExpansion.remember(event.node,
      Number(this.signalsService.getRootSelectedBySidebar()() || 0)),
    onRowDataUpdated: (event: any) => {
      const companyId = Number(this.signalsService.getRootSelectedBySidebar()() || 0);
      queueMicrotask(() => {
        if (companyId === Number(this.signalsService.getRootSelectedBySidebar()() || 0)) {
          this.otGroupExpansion.restore(event.api, companyId);
        }
      });
    },
    headerHeight: 35,
    rowHeight: 25,
    suppressDragLeaveHidesColumns: true,
    animateRows: true,
    maintainColumnOrder: true,
    suppressColumnVirtualisation: true,
    pagination: false,
    domLayout: 'normal',
    groupDefaultExpanded: 0,
    rowSelection: 'multiple',
    tooltipShowDelay: 350,
    tooltipHideDelay: 10000,
    defaultColDef: {
      tooltipValueGetter: (params: any) => this.getOtContentTooltip(params.data)
    },
    rowClassRules: {
      'ot-content-complete': (params: any) => this.hasAllOtContentTypes(params.data),
      'ot-content-mixed': (params: any) => this.hasMultipleOtContentTypes(params.data),
      'ot-content-only-personal': (params: any) => this.hasOnlyOtContentType(params.data, 'personal'),
      'ot-content-only-photos': (params: any) => this.hasOnlyOtContentType(params.data, 'photos'),
      'ot-content-only-work': (params: any) => this.hasOnlyOtContentType(params.data, 'work'),
      'ot-content-only-materials': (params: any) => this.hasOnlyOtContentType(params.data, 'materials'),
      'ot-content-only-equipment': (params: any) => this.hasOnlyOtContentType(params.data, 'equipment')
    },
    singleClickEdit: true,
    autoGroupColumnDef: {
      headerName: this.t('grid.group'),
      field: 'ag-Grid-AutoColumn',
      checkboxSelection: true,
      cellRendererParams: {
        suppressCount: false
      }
    },
    onCellClicked: (event: any) => this.onGridCellClicked(event),
    onCellDoubleClicked: (event: any) => this.onOTCellDoubleClicked(event),
    onCellValueChanged: (event: any) => this.onMasterCellValueChanged(event),
    onRowSelected: (event: any) => this.onRowSelected(event)
  }

  /**
   * Se dispara al hacer clic en cualquier celda. Filtra para actuar solo en el checkbox de un grupo.
   * @param event - Parámetros del evento onCellClicked de AG-Grid.
   */
  async onGridCellClicked(event: any) {
    // La lógica de cierre individual se movió a onSelectionChanged
    // Este método se puede mantener para futuras acciones de clic en celda.
  }

  /**
   * Se dispara cuando una fila (incluyendo grupos) es seleccionada.
   * @param event - Parámetros del evento onRowSelected de AG-Grid.
   */
  async onRowSelected(event: any) {
    // Actuar solo si se seleccionó un nodo de grupo
    if (event.node.group && event.node.isSelected()) {
      const groupNode = event.node;
      const childOts = groupNode.allLeafChildren.map(node => node.data);

      if (childOts.length === 0) return;

      // Pequeña pausa para asegurar que la UI se actualice antes del diálogo
      await new Promise(resolve => setTimeout(resolve, 50));

      // Mostrar diálogo con opciones de Cerrar o Eliminar
      const actionResult = await Swal.fire({
        title: 'Acción sobre OTs del Grupo',
        text: `Tienes ${childOts.length} OT(s) seleccionadas. ¿Qué deseas hacer?`,
        icon: 'question',
        showCancelButton: true,
        showDenyButton: true,
        confirmButtonText: '<i class="bi bi-lock"></i> Cerrar todas',
        denyButtonText: '<i class="bi bi-trash"></i> Eliminar',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#0d6efd',
        denyButtonColor: '#dc3545',
        cancelButtonColor: '#6c757d'
      });

      if (actionResult.isConfirmed) {
        // Usuario eligió CERRAR
        // Marcar todas las OTs como cerradas
        childOts.forEach(ot => {
          ot.closed = true;
          ot.closedApp = true;
        });
        // Guardar los cambios y eliminarlas de la vista
        await this.saveOtsInBatch(childOts, true);
      } else if (actionResult.isDenied) {
        // Usuario eligió ELIMINAR
        await this.deleteOTsWithValidation(childOts);
      } else {
        // Si el usuario cancela, mantener la selección del grupo y actualizar idProject
        // para permitir subir PDF correctamente
        if (childOts.length > 0 && childOts[0].idProject) {
          this.idProject = childOts[0].idProject;
        }
      }
    }
  }

  /**
   * Guarda un lote de OTs en el servidor y opcionalmente las elimina de la grilla.
   * @param otsToSave - Array de OTs a guardar.
   * @param removeAfterSave - Si es true, elimina las OTs de la grilla después de guardar.
   */
  async saveOtsInBatch(otsToSave: OrdenesData[], removeAfterSave: boolean = false) {
    if (!otsToSave || otsToSave.length === 0) return;

    try {
      const updatePromises = otsToSave.map(ot => firstValueFrom(this.otService.updateOt(Number(ot.id), ot)));
      await Promise.all(updatePromises);
      alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.workOrdersClosedAndSaved', { count: otsToSave.length }), 'success');
      if (removeAfterSave) {
        this.gridApi.applyTransaction({ remove: otsToSave });
      }
    } catch (error) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.updateWorkOrdersError'), 'error');
      console.error('Error en guardado por lotes:', error);
    }
  }

  /**
   * Elimina OTs (individuales o grupales), pero solo aquellas que NO tienen reportes diarios asociados.
   * Esta función verifica primero qué OTs tienen reportes, muestra un resumen al usuario,
   * y solo procede con la eliminación de las OTs que no tienen reportes asociados.
   * @param otsToDelete - Array de OTs a eliminar.
   */
  async deleteOTsWithValidation(otsToDelete: OrdenesData[]) {
    if (!otsToDelete || otsToDelete.length === 0) return;

    // Mostrar loading mientras verificamos los reportes
    Swal.fire({
      title: 'Verificando OTs...',
      text: 'Por favor espere mientras verificamos qué OTs pueden eliminarse',
      allowOutsideClick: false,
      allowEscapeKey: false,
      allowEnterKey: false,
      showConfirmButton: false,
      didOpen: () => {
        Swal.showLoading();
      }
    });

    try {
      // 1. Verificar qué OTs tienen reportes diarios, bitácora o movimientos de almacén
      const verificaciones = await Promise.all(
        otsToDelete.map(async (ot) => {
          const idOt = Number(ot.id);
          let cantidadReportes = 0;
          let tieneMovimientosAlmacen = false;
          try {
            const reportResponse = await firstValueFrom(this.dailyReportService.getDailyReportsByOt(idOt));
            cantidadReportes = reportResponse.success && reportResponse.data ? reportResponse.data.length : 0;
          } catch (error) {
            console.error(`Error al verificar reportes de OT ${ot.otNumber}:`, error);
          }
          try {
            const usage = await firstValueFrom(this.inandoutService.getOtUsageCount(idOt));
            tieneMovimientosAlmacen = !!usage?.inUse;
          } catch (error) {
            console.error(`Error al verificar movimientos de almacén de OT ${ot.otNumber}:`, error);
          }
          return {
            ot,
            tieneReportes: cantidadReportes > 0,
            cantidadReportes,
            tieneMovimientosAlmacen,
            tieneDatos: cantidadReportes > 0 || tieneMovimientosAlmacen
          };
        })
      );

      // 2. Separar OTs que se pueden eliminar de las que no
      const otsEliminables = verificaciones.filter(v => !v.tieneDatos).map(v => v.ot);
      const otsNoEliminables = verificaciones.filter(v => v.tieneDatos);
      const motivo = (v: typeof verificaciones[number]) => {
        const partes: string[] = [];
        if (v.tieneReportes) partes.push(`${v.cantidadReportes} reporte(s) diario(s)`);
        if (v.tieneMovimientosAlmacen) partes.push('movimientos de almacén');
        return partes.join(' y ');
      };

      // Cerrar el loading
      Swal.close();

      // 3. Mostrar resumen al usuario
      if (otsEliminables.length === 0) {
        // Todas las OTs tienen datos asociados, ninguna puede eliminarse
        await Swal.fire({
          title: 'No se puede eliminar ninguna OT',
          html: `
            <p class="mb-3">Todas las OTs seleccionadas (${otsToDelete.length}) tienen datos asociados (reportes diarios y/o movimientos de almacén) y no pueden eliminarse.</p>
            <div class="alert alert-info text-start">
              <small><strong>OTs con datos:</strong></small>
              <ul class="mb-0 small" style="max-height: 200px; overflow-y: auto;">
                ${otsNoEliminables.map(v => `<li>OT ${v.ot.otNumber} - ${motivo(v)}</li>`).join('')}
              </ul>
            </div>
          `,
          icon: 'warning',
          confirmButtonText: 'Entendido'
        });
        return;
      }

      // 4. Construir mensaje de confirmación
      let mensajeConfirmacion = '';
      if (otsNoEliminables.length > 0) {
        mensajeConfirmacion = `
          <div class="mb-3">
            <p><strong>Se eliminarán ${otsEliminables.length} de ${otsToDelete.length} OTs:</strong></p>
          </div>
          <div class="alert alert-success text-start mb-2">
            <small><strong>✓ OTs que se eliminarán (${otsEliminables.length}):</strong></small>
            <ul class="mb-0 small" style="max-height: 150px; overflow-y: auto;">
              ${otsEliminables.map(ot => `<li>OT ${ot.otNumber}</li>`).join('')}
            </ul>
          </div>
          <div class="alert alert-warning text-start mb-0">
            <small><strong>✗ OTs que NO se pueden eliminar (${otsNoEliminables.length}):</strong></small>
            <ul class="mb-0 small" style="max-height: 150px; overflow-y: auto;">
              ${otsNoEliminables.map(v => `<li>OT ${v.ot.otNumber} - tiene ${motivo(v)}</li>`).join('')}
            </ul>
          </div>
        `;
      } else {
        mensajeConfirmacion = `
          <p>Se eliminarán <strong>${otsEliminables.length} OT(s)</strong> del sistema.</p>
          <ul class="text-start" style="max-height: 200px; overflow-y: auto;">
            ${otsEliminables.map(ot => `<li>OT ${ot.otNumber} - ${ot.description}</li>`).join('')}
          </ul>
        `;
      }

      const confirmResult = await Swal.fire({
        title: 'Confirmar Eliminación',
        html: mensajeConfirmacion,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: this.t('alerts.deleteSelectedWorkOrders', { count: otsEliminables.length }),
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#dc3545',
        cancelButtonColor: '#6c757d'
      });

      if (!confirmResult.isConfirmed) {
        return;
      }

      // 5. Proceder con la eliminación
      Swal.fire({
        title: 'Eliminando OTs...',
        html: `<p>Eliminando <strong>0</strong> de <strong>${otsEliminables.length}</strong> OTs...</p>`,
        allowOutsideClick: false,
        allowEscapeKey: false,
        allowEnterKey: false,
        showConfirmButton: false,
        didOpen: () => {
          Swal.showLoading();
        }
      });

      const errors: string[] = [];
      const eliminadas: OrdenesData[] = [];

      for (const [index, ot] of otsEliminables.entries()) {
        // Actualizar progreso
        Swal.update({
          html: `<p>Eliminando <strong>${index + 1}</strong> de <strong>${otsEliminables.length}</strong> OTs...</p>
                 <small>OT actual: ${ot.otNumber}</small>`
        });

        try {
          await firstValueFrom(this.otService.deleteOt(Number(ot.id)));
          eliminadas.push(ot);

          // Log de auditoría
          this.trackingService.addLog(
            this.trackingService.getnameComp(),
            `Delete Registro en OT (Grupo): ${ot.otNumber}`,
            'Menu Administracion OT',
            this.trackingService.getEmail()
          );

          // Pequeña pausa para actualización visual
          await new Promise(resolve => setTimeout(resolve, 50));
        } catch (error: any) {
          console.error(`Error al eliminar OT ${ot.otNumber}:`, error);
          const serverMessage = error?.error?.Message || error?.error?.message;
          errors.push(`OT "${ot.otNumber}": ${serverMessage || 'Error al eliminar del servidor.'}`);
        }
      }

      // 6. Actualizar la grilla y recargar datos
      if (eliminadas.length > 0) {
        this.gridApi.applyTransaction({ remove: eliminadas });
        // Refrescar datos desde el servidor para mantener consistencia
        this.obtenerDatos();
        this.signalsService.triggerUpdateBranchList();
        this.masterNotSavedChanges = false;
      }

      // 7. Mostrar resultado final
      Swal.close();

      if (errors.length === 0 && eliminadas.length > 0) {
        await Swal.fire({
          title: 'Eliminación Exitosa',
          html: `
            <p>Se eliminaron correctamente <strong>${eliminadas.length} OT(s)</strong>.</p>
            ${otsNoEliminables.length > 0 ? `<p class="text-muted small">Nota: ${otsNoEliminables.length} OT(s) no se eliminaron porque tienen reportes asociados.</p>` : ''}
          `,
          icon: 'success',
          showConfirmButton: false,
          timer: 4000,
          timerProgressBar: true,
        });
      } else if (errors.length > 0) {
        await Swal.fire({
          title: 'Eliminación Parcial',
          html: `
            <p>Se eliminaron <strong>${eliminadas.length}</strong> de <strong>${otsEliminables.length}</strong> OTs.</p>
            <div class="alert alert-danger text-start">
              <small><strong>Errores encontrados:</strong></small>
              <ul class="mb-0 small">
                ${errors.map(err => `<li>${err}</li>`).join('')}
              </ul>
            </div>
          `,
          icon: 'warning',
          confirmButtonText: 'Aceptar'
        });
      }

    } catch (error) {
      Swal.close();
      console.error('Error en deleteOTsWithValidation:', error);
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.deleteWorkOrdersError'), 'error');
    }
  }

  // Configuraciones de grid para las pestañas
  public tabGridOptions: any = {
    headerHeight: 35,
    rowHeight: 30,
    suppressDragLeaveHidesColumns: true,
    suppressHorizontalScroll: false,
    animateRows: true,
    pagination: false,
    domLayout: 'autoHeight',
    stopEditingWhenCellsLoseFocus: true,
    rowSelection: 'single',
    onCellValueChanged: (event: any) => this.onCellValueChangedConcepto(event),
    onGridReady: (params: any) => this.onConceptosGridReady(params)
  };

  // Configuración específica para el grid de personal con edición
  public personalGridOptions: any = {
    headerHeight: 35,
    rowHeight: 30,
    suppressDragLeaveHidesColumns: true,
    suppressHorizontalScroll: false,
    animateRows: true,
    pagination: false,
    domLayout: 'autoHeight',
    stopEditingWhenCellsLoseFocus: true,
    rowSelection: 'single',
    onCellValueChanged: (event: any) => this.onPersonalCellValueChanged(event),
    onGridReady: (params: any) => this.onPersonalGridReady(params)
  };

  public fotografiasGridOptions: any = {
    headerHeight: 35,
    rowHeight: 30,
    suppressDragLeaveHidesColumns: true,
    suppressHorizontalScroll: false,
    animateRows: true,
    pagination: false,
    domLayout: 'autoHeight',
    stopEditingWhenCellsLoseFocus: true,
    rowSelection: 'single',
    onCellValueChanged: (event: any) => this.onCellValueChangedFotografia(event),
    onGridReady: (params: any) => this.onFotografiasGridReady(params)
  };

  public videosGridOptions: any = {
    headerHeight: 35,
    rowHeight: 30,
    suppressDragLeaveHidesColumns: true,
    suppressHorizontalScroll: false,
    animateRows: true,
    pagination: false,
    domLayout: 'autoHeight',
    stopEditingWhenCellsLoseFocus: true,
    rowSelection: 'single',
    onCellValueChanged: (event: any) => this.onCellValueChangedVideo(event),
    onGridReady: (params: any) => this.onVideosGridReady(params)
  };

  // Configuración específica para el grid de reportes con edición inline
  public reportesGridOptions: any = {
    headerHeight: 30,
    rowHeight: 30,
    suppressDragLeaveHidesColumns: true,
    suppressHorizontalScroll: false,
    animateRows: true,
    pagination: false,
    domLayout: 'autoHeight',
    stopEditingWhenCellsLoseFocus: true,
    onCellValueChanged: (event: any) => this.onCellValueChangedReportes(event),
    onGridReady: (params: any) => this.onReportesGridReady(params),
    onRowDataUpdated: () => this.syncSelectedReportRow()
  };

  // Configuración específica para el grid de materiales con edición
  public materialesGridOptions: any = {
    headerHeight: 35,
    rowHeight: 30,
    suppressDragLeaveHidesColumns: true,
    suppressHorizontalScroll: false,
    animateRows: true,
    pagination: false,
    domLayout: 'autoHeight',
    stopEditingWhenCellsLoseFocus: true,
    rowSelection: 'single',
    onCellValueChanged: (event: any) => this.onMaterialCellValueChanged(event),
    onGridReady: (params: any) => this.onMaterialesGridReady(params)
  };

  public equiposGridOptions: any = {
    headerHeight: 35,
    rowHeight: 30,
    suppressDragLeaveHidesColumns: true,
    suppressHorizontalScroll: false,
    animateRows: true,
    pagination: false,
    domLayout: 'autoHeight',
    stopEditingWhenCellsLoseFocus: true,
    rowSelection: 'single',
    onCellValueChanged: (event: any) => this.onCellValueChangedEquipo(event),
    onGridReady: (params: any) => this.onEquiposGridReady(params)
  };

  // Datos del grid obtenidos del servicio
  public rowData: OrdenesData[] = [];

  private otConceptSummariesInFlight = new Set<number>();

  constructor(private formBuilder: FormBuilder) {
    // Initialize form immediately in constructor

    // Log de acceso al componente
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      'Acceso a Ordenes de Trabajo',
      'Modulo Proyectos - Ordenes de Trabajo',
      this.trackingService.getEmail()
    );

    // EFFECT PRINCIPAL: Reacciona a cambios de compañía y proyecto.
    effect(() => {
      const newProjectId = this.signalsService.getProjectSelectedBySidebar()() || 0;
      const newCompanyId = this.signalsService.getRootSelectedBySidebar()();

      const projectHasChanged = this.idProject !== newProjectId;
      const companyHasChanged = this.idcompany !== newCompanyId;

      // 1. Siempre actualizar la expansión de grupos si el proyecto cambia
      if (projectHasChanged) {
        this.handleProjectGroupExpansion(newProjectId);
      }

      // 2. Recargar todos los datos solo si el cambio NO fue iniciado por una selección en el grid.
      //    Esto significa que el cambio vino del sidebar o de la compañía.
      if ((projectHasChanged || companyHasChanged) && !this.isSelectionDrivenChange) {
        this.idProject = newProjectId;
        this.idcompany = newCompanyId;
        this.obtenerProyectos(); // Esto llama a obtenerDatos() y recarga todo
        // Los catálogos que dependen de la compañía también se recargan aquí
        if (companyHasChanged) {
          this.catalogoMateriales();
          this.catalogoEquipo();
          this.obtenerTypeNotes();
          this.loadEmployees();
          this.loadEmployeePositions();
          this.obtenerUnidades();
          this.obtenerArea();
        }
        // Recargar conceptos cuando cambia el proyecto (necesario para el programa de trabajo)
        if (projectHasChanged) {
          this.obtenerConceptos();
        }
      }

      // 3. Resetear el flag después de que el efecto se haya ejecutado
      this.isSelectionDrivenChange = false;
    });

    this.loadColumnSizes();
  }

  ngOnInit(): void {

    const hoy = new Date();
    const hace7Dias = new Date();
    hace7Dias.setDate(hoy.getDate() - 7);
    const hoyStr = hoy.toISOString().split('T')[0];
    const hace7DiasStr = hace7Dias.toISOString().split('T')[0];
    const semana = this.obtenerNumeroSemana(hoy);
    const mes = this.obtenerAnoMes(hoy);
    this.myForm = this.formBuilder.group({
      opcionSeleccionada: ['', Validators.required],
      seleccionNumerica: this.formBuilder.array([]),
      tipoReporte: [this.tipoReporte, Validators.required],
      fechaInicio: [hace7DiasStr, Validators.required],
      semanaSelect: [semana],
      mesSelect: [mes],
      fechaFin: [hoyStr, Validators.required]
    });
    this.myForm.get('semanaSelect')?.valueChanges.subscribe(value => {
      if (this.tipoReporte === 'semanal') {
        this.filtrarTipoReporte('semanal');
      }
    });

    this.myForm.get('mesSelect')?.valueChanges.subscribe(value => {
      if (this.tipoReporte === 'mensual') {
        this.filtrarTipoReporte('mensual');
      }
    });

    this.myForm.get('fechaInicio')?.valueChanges.subscribe(() => {
      if (this.tipoReporte === 'personalizado') {
        this.filtrarTipoReporte('personalizado');
      }
    });

    this.myForm.get('fechaFin')?.valueChanges.subscribe(() => {
      if (this.tipoReporte === 'personalizado') {
        this.filtrarTipoReporte('personalizado');
      }
    });

    // Iniciar SignalR connection para sistema reactivo
    const token = this.trackingService.getAuthToken();
    this.signalrService.startConnection('storageHub', token);
    // Los eventos publicados por Telegram pasan por su StorageHub.
    this.signalrService.startTelegramConnection();

    // Configurar listeners para updates en tiempo real
    this.setupSignalRListeners();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['captureOt'] && this.captureMode && this.captureOt) {
      const selected = { ...this.captureOt, id: String(this.captureOt.id ?? this.captureOt.idOt) } as OrdenesData;
      this.selectedOt = selected;
      this.idProject = Number((selected as any).idProject || 0);
      this.activeTab = 'reportes';
      if (this.idProject) this.signalsService.setProjectSelectedBySidebar(this.idProject);
      this.loadTabDetails(selected);
      this.loadDateHistory();
    }
  }

  // Historial de reagendados (cambios de fecha) de los reportes de la OT seleccionada
  dateHistory: any[] = [];
  showDateHistory = false;

  loadDateHistory(): void {
    const idOt = Number(this.selectedOt?.id);
    if (!idOt) {
      this.dateHistory = [];
      return;
    }
    this.dailyReportService.getDateHistoryByOt(idOt).subscribe({
      next: (history) => this.dateHistory = Array.isArray(history) ? history : [],
      error: () => this.dateHistory = []
    });
  }

  toggleDateHistory(): void {
    this.showDateHistory = !this.showDateHistory;
  }

  filtrarTipoReporte(type: string) {
    const fechaInicio = this.myForm.get('fechaInicio')?.value;
    const fechaFin = this.myForm.get('fechaFin')?.value;
    const semana = this.myForm.get('semanaSelect')?.value;
    const mes = this.myForm.get('mesSelect')?.value;

    if (type === 'personalizado') {
      this.fechaInicio = fechaInicio;
      this.fechaFin = fechaFin;
      //alert(`Filtrado por fechas personalizadas: ${this.fechaInicio} a ${this.fechaFin}`);
    }

    if (type === 'semanal' && semana) {
      const [añoStr, semanaIsoStr] = semana.split('-W');
      const año = parseInt(añoStr, 10);
      const numSemana = parseInt(semanaIsoStr, 10);

      // ISO 8601: semana empieza en lunes
      const simple = new Date(año, 0, 1 + (numSemana - 1) * 7);
      const dia = simple.getDay();
      const ISOsemanaInicio = new Date(simple);

      // Ajustar al lunes (ISO)
      const diferenciaLunes = (dia <= 4 ? dia - 1 : dia - 8);
      ISOsemanaInicio.setDate(simple.getDate() - diferenciaLunes);

      const ISOsemanaFin = new Date(ISOsemanaInicio);
      ISOsemanaFin.setDate(ISOsemanaInicio.getDate() + 6);

      this.fechaInicio = ISOsemanaInicio.toISOString().slice(0, 10); // YYYY-MM-DD
      this.fechaFin = ISOsemanaFin.toISOString().slice(0, 10);       // YYYY-MM-DD
      //alert(`Filtrado por fechas personalizadas: ${this.fechaInicio} a ${this.fechaFin}`);
    }

    if (type === 'mensual' && mes) {
      // mes es algo como "2025-08"
      const [añoStr, mesStr] = mes.split('-');
      const año = parseInt(añoStr, 10);
      const mesNum = parseInt(mesStr, 10);

      // Fecha inicio = primer día del mes
      const inicio = new Date(año, mesNum - 1, 1);

      // Fecha fin = último día del mes
      const fin = new Date(año, mesNum, 0); // día 0 del mes siguiente = último del actual

      this.fechaInicio = inicio.toISOString().slice(0, 10); // YYYY-MM-DD
      this.fechaFin = fin.toISOString().slice(0, 10);       // YYYY-MM-DD
      //alert(`Filtrado por fechas personalizadas: ${this.fechaInicio} a ${this.fechaFin}`);
    }

    this.obtenerArea();

  }

  obtenerArea() {
    return this.catalogService.getPhases(this.idcompany).subscribe(
      (data: any) => {
        this.catalogArea = data
      },
      (error) => {
        console.error('🏢 Error fetching areas:', error);
      })
  }

  loadEmployees() {
    const idRoot = this.signalsService.getRootSelectedBySidebar()();
    const idBranch = -idRoot; // Convertir a negativo como se solicita

    this.employeesService.getEmployees(idBranch).subscribe({
      next: (response: any) => {
        if (response && Array.isArray(response)) {
          // El endpoint devuelve directamente un array de empleados
          this.employees = response;
        } else if (response && response.data && Array.isArray(response.data)) {
          // Por si acaso viene encapsulado en un objeto con propiedad data
          this.employees = response.data;
        } else {
          this.employees = [];
        }
        this.refreshPersonnelPositions();
      },
      error: (error) => {
        console.error('Error al cargar empleados:', error);
        this.employees = [];
      }
    });
  }

  // ========================= SignalR Methods =========================

  // Configurar listeners de SignalR para sistema reactivo multi-usuario
  private setupSignalRListeners(): void {

    // Escuchar actualizaciones de texto/reportes
    this.signalrService.textUpdate$.subscribe(logbookData => {

      if (logbookData && this.shouldUpdateForLogbook(logbookData)) {
        const type = String(logbookData.TypeNote ?? logbookData.typeNote ?? '').toUpperCase();
        const label = ({ PERSONAL: 'personal', EQUIPMENT: 'equipo', NOTE: 'nota' } as Record<string, string>)[type] || 'nota';
        alerts.reportUpdateAlert(`Se recibió una nueva ${label} para esta OT.`);
        this.handleDailyReportUpdate(logbookData);
      } else if (logbookData) {
      }
    });

    // Escuchar actualizaciones de fotos
    this.signalrService.photoUpdate$.subscribe(photoData => {
      if (photoData && this.shouldUpdateForLogbook(photoData)) {
        this.handlePhotoUpdate(photoData);
      } else if (photoData) {
      }
    });

    // Escuchar nuevos reportes diarios
    this.signalrService.newDailyReport$.subscribe(reportData => {
      if (reportData && this.shouldUpdateForDailyReport(reportData)) {
        alerts.reportUpdateAlert(`Se creó un reporte diario para la OT ${this.selectedOt?.otNumber || ''}.`);
        this.handleDailyReportUpdate(reportData);
      } else if (reportData) {
      }
    });


  }

  // Verificar si el update es relevante para la OT actual
  private shouldUpdateForLogbook(logbookData: any): boolean {
    // Verificar si hay OT seleccionada
    if (!this.selectedOt) return false;

    // Verificar si el update es para la OT actual
    const currentOtId = parseInt(this.selectedOt.id);
    const logbookOtId = logbookData.IdOt || logbookData.idOt;

    return currentOtId === logbookOtId;
  }

  // Manejar actualizaciones de fotos en tiempo real
  private handlePhotoUpdate(photoData: any): void {

    alerts.reportUpdateAlert(`Se recibió una nueva foto para la OT ${this.selectedOt?.otNumber || ''}.`);

    // Si hay un reporte seleccionado, recargar sus fotos
    if (this.selectedReporteId) {
      this.obtenerFotografias(this.selectedReporteId);
    }

    // También recargar reportes por si cambió algo en el grid
    this.loadDailyReports();
  }

  // Verificar si el update de reporte diario es relevante para la OT actual
  private shouldUpdateForDailyReport(reportData: any): boolean {
    // Verificar si hay OT seleccionada
    if (!this.selectedOt) return false;

    // Verificar si el update es para la OT actual
    const currentOtId = parseInt(this.selectedOt.id);
    const reportOtId = reportData.IdOt || reportData.idOt;

    return currentOtId === reportOtId;
  }

  // Manejar actualizaciones de reportes diarios en tiempo real
  private handleDailyReportUpdate(reportData: any): void {

    // 🚫 Ignorar notificaciones si estamos guardando datos (evitar duplicación)
    if (this.isSavingData) {
      return;
    }

    // Recargar reportes diarios para mostrar el nuevo reporte
    this.loadDailyReports();

    // Mostrar notificación opcional (descomentarla si quieres notificaciones visuales)
    // alerts.basicAlert('Nuevo Reporte Diario', 'Se creó un nuevo reporte diario para esta OT', 'info');
  }

  // ========================= SignalR Debug Methods =========================

  // Método público para debugging - llamar desde consola del navegador
  public debugSignalR(): void {
    const info = this.signalrService.getConnectionInfo();
    this.signalrService.sendTestMessage();
  }

  // Método para forzar reconexión
  public reconnectSignalR(): void {
    this.signalrService.stopConnection();
    setTimeout(() => {
      this.signalrService.startConnection();
    }, 1000);
  }

  // ========================= End SignalR Methods =========================

  obtenerDatos() {
    // Verificar si el usuario tiene permisos para ver todas las OTs de todos los proyectos
    if (this.authService.hasDetailedPermission('projects', 'get-all-ot')) {

      this.obtenerTodasLasOTs();
    } else {
      this.obtenerOTsDelProyectoActual();
    }
  }

  obtenerOTsDelProyectoActual() {
    const source = this.otService.isLocalReportExperiment()
      ? this.otService.getReportContentSummary([Number(this.idProject)], false).pipe(map(response =>
          (response?.orders || []).map(item => ({ ...item.order, photoCount: item.photoCount, personalCount: item.personalCount,
            materialCount: item.materialCount, equipmentCount: item.equipmentCount, lastActivity: item.lastActivity,
            workConcepts: item.workConcepts || [], hasContentSummary: true }))))
      : this.otService.getOtListByProject(this.idProject, false);
    source.subscribe({
      next: (data: any) => {
        this.rowData = Array.isArray(data) ? data : [];
        this.publishCaptureOts();
        if (this.gridApi) {
          this.gridApi.setGridOption('rowData', this.rowData);
          // Forzar un refresco de las celdas para asegurar que los checkboxes sean editables al inicio.
          setTimeout(() => {
            this.gridApi.refreshCells({ force: true });
          }, 100);
        }
        void this.refreshOtContentSummary(this.rowData);

        // Conservar los grupos abiertos/cerrados al recargar datos.
        this.handleProjectGroupExpansion(this.signalsService.getProjectSelectedBySidebar()());

        // Actualizar catálogo de conceptos después de cargar los datos
        if (this.idProject) {
          this.obtenerConceptos();
        }

        this.trackingService.addLog(
          this.trackingService.getnameComp(),
          'Get Lista de OT - Proyecto Actual',
          'Menu Proyectos Ordenes de Trabajo',
          this.trackingService.getEmail()
        );
      },
      error: (error) => {
        console.error('Error al obtener datos de OT del proyecto actual:', error);
        this.rowData = [];
      },
    });
  }

  async obtenerTodasLasOTs() {
    try {
      const allOTs: any[] = [];

      // Usar la lista de proyectos que ya tenemos cargada
      if (this.projectsList && this.projectsList.length > 0) {

        if (this.otService.isLocalReportExperiment()) {
          const response = await firstValueFrom(this.otService.getReportContentSummary(
            this.projectsList.map(project => Number(project.id)).filter(id => Number.isInteger(id) && id > 0), false));
          allOTs.push(...(response?.orders || []).map(item => ({ ...item.order, photoCount: item.photoCount,
            personalCount: item.personalCount, materialCount: item.materialCount, equipmentCount: item.equipmentCount,
            lastActivity: item.lastActivity, workConcepts: item.workConcepts || [], hasContentSummary: true })));
        } else {

        // Crear un array de promesas para obtener las OTs de cada proyecto
        const otPromises = this.projectsList.map(project =>
          firstValueFrom(this.otService.getOtListByProject(project.id, false))
            .then((ots: any[]) => {
              return ots || [];
            })
            .catch((error) => {
              console.error(`Error obteniendo OTs del proyecto ${project.name}:`, error);
              return [];
            })
        );

        // Ejecutar todas las peticiones en paralelo
        const allProjectOTs = await Promise.all(otPromises);

        // Combinar todos los resultados
        allProjectOTs.forEach(projectOTs => {
          allOTs.push(...projectOTs);
        });
        }
        this.rowData = allOTs;
        this.publishCaptureOts();

        if (this.gridApi) {
          this.gridApi.setGridOption('rowData', this.rowData);
          // Forzar un refresco de las celdas para asegurar que los checkboxes sean editables al inicio.
          setTimeout(() => {
            this.gridApi.refreshCells({ force: true });
          }, 100);
        }
        void this.refreshOtContentSummary(this.rowData);

        // Conservar los grupos abiertos/cerrados al recargar datos.
        this.handleProjectGroupExpansion(this.signalsService.getProjectSelectedBySidebar()());

        // Actualizar catálogo de conceptos después de cargar los datos
        if (this.idProject) {
          this.obtenerConceptos();
        }

        this.trackingService.addLog(
          this.trackingService.getnameComp(),
          'Get Lista de OT - Todos los Proyectos',
          'Menu Proyectos Ordenes de Trabajo',
          this.trackingService.getEmail()
        );
      } else {
        this.obtenerOTsDelProyectoActual();
      }
    } catch (error) {
      console.error('Error al obtener todas las OTs:', error);
      // Fallback al método original
      this.obtenerOTsDelProyectoActual();
    }
  }

  private async refreshOtContentSummary(orders: any[]): Promise<void> {
    if (this.otService.isLocalReportExperiment()) {
      return;
    }
    void this.loadOtWorkConceptSummaries(orders);
    const projectIds = [...new Set([this.idProject, ...orders.map(order => Number(order.idProject))]
      .filter(id => Number.isInteger(id) && id > 0))];
    if (!projectIds.length || !orders.length) return;

    const summariesByProject = await Promise.all(projectIds.map(async idProject => {
      try {
        return await firstValueFrom(this.otService.getProjectOrdersWithContent(idProject, {
          status: 'active',
          closedWeb: 'false'
        }));
      } catch (error) {
        console.warn(`No se pudo cargar el contenido asociado de las OTs del proyecto ${idProject}.`, error);
        return [];
      }
    }));

    const summaryByOt = new Map<string, any>();
    const rowKeys = (row: any): string[] => [
      row?.id, row?.Id, row?.idOt, row?.IdOt, row?.idOT, row?.otId, row?.otNumber, row?.cdc, row?.CDC
    ].filter(value => value !== undefined && value !== null && String(value).trim())
      .map(value => String(value).trim().toLocaleLowerCase());
    summariesByProject.flat().forEach(summary => {
      rowKeys(summary).forEach(key => summaryByOt.set(key, summary));
    });

    const mergeSummary = (order: any) => {
      const summary = rowKeys(order).map(key => summaryByOt.get(key)).find(Boolean);
      return summary ? {
        ...order,
        photoCount: Number(summary.photoCount ?? summary.photosCount ?? summary.PhotoCount ?? summary.photos ?? summary.fotos) || 0,
        personalCount: Number(summary.personalCount ?? summary.PersonalCount ?? summary.personnelCount ?? summary.crewCount ?? summary.personal) || 0,
        materialCount: Number(summary.materialCount ?? summary.MaterialCount ?? summary.materialsCount ?? summary.materials) || 0,
        equipmentCount: Number(summary.equipmentCount ?? summary.EquipmentCount ?? summary.equipmentsCount ?? summary.equipment) || 0,
        hasContentSummary: true
      } : order;
    };

    if (!summaryByOt.size) return;
    this.rowData = orders.map(mergeSummary);
    this.publishCaptureOts();
  }

  private getOtContentTooltip(row: any): string | undefined {
    if (!row) return undefined;
    const entries: Array<[string, string]> = [
      ['photoCount', 'Fotos'], ['personalCount', 'Personal'],
      ['materialCount', 'Materiales'], ['equipmentCount', 'Equipos']
    ];
    const aliases: Record<string, string[]> = {
      photoCount: ['photoCount', 'photosCount', 'PhotoCount', 'photos', 'fotos'],
      personalCount: ['personalCount', 'PersonalCount', 'personnelCount', 'crewCount', 'personal'],
      materialCount: ['materialCount', 'MaterialCount', 'materialsCount', 'materials'],
      equipmentCount: ['equipmentCount', 'EquipmentCount', 'equipmentsCount', 'equipment']
    };
    const items = entries.map(([field, label]) => {
      const count = Number(aliases[field].map(alias => row[alias]).find(value => value !== undefined && value !== null)) || 0;
      return count > 0 ? `${label}: ${count}` : '';
    }).filter(Boolean);
    const workConcepts = Array.isArray(row.workConcepts) ? row.workConcepts.filter(Boolean) : [];
    if (workConcepts.length) {
      const shownConcepts = workConcepts.slice(0, 8);
      items.push(`Trabajos: ${shownConcepts.join('; ')}${workConcepts.length > shownConcepts.length ? `; +${workConcepts.length - shownConcepts.length} más` : ''}`);
    }
    return items.length ? items.join(' · ') : undefined;
  }

  private readonly otContentFields = ['personal', 'photos', 'work', 'materials', 'equipment'];

  private getOtContentCounts(row: any): Record<string, number> {
    const count = (keys: string[]) => Math.max(0, ...keys.map(key => {
      const value = Number(row?.[key]);
      return Number.isFinite(value) ? value : 0;
    }));
    return {
      personal: count(['personalCount', 'PersonalCount', 'personnelCount', 'crewCount', 'personal']),
      photos: count(['photoCount', 'photosCount', 'PhotoCount', 'photos', 'fotos']),
      work: Array.isArray(row?.workConcepts) ? row.workConcepts.filter(Boolean).length : 0,
      materials: count(['materialCount', 'MaterialCount', 'materialsCount', 'materials']),
      equipment: count(['equipmentCount', 'EquipmentCount', 'equipmentsCount', 'equipment'])
    };
  }

  private getPresentOtContentTypes(row: any): string[] {
    const counts = this.getOtContentCounts(row);
    return this.otContentFields.filter(field => counts[field] > 0);
  }

  private hasAllOtContentTypes(row: any): boolean {
    return this.getPresentOtContentTypes(row).length === this.otContentFields.length;
  }

  private hasMultipleOtContentTypes(row: any): boolean {
    const count = this.getPresentOtContentTypes(row).length;
    return count > 1 && count < this.otContentFields.length;
  }

  private hasOnlyOtContentType(row: any, field: string): boolean {
    const types = this.getPresentOtContentTypes(row);
    return types.length === 1 && types[0] === field;
  }

  private renderOtContentIndicators(row: any): string {
    if (!row) return '';
    const counts = this.getOtContentCounts(row);
    const indicators: Array<{ count: number; icon: string; color: string; label: string }> = [
      { count: counts['personal'], icon: 'bi-people-fill', color: '#16803c', label: 'Personal' },
      { count: counts['photos'], icon: 'bi-images', color: '#7c3aed', label: 'Fotos' },
      { count: counts['work'], icon: 'bi-hammer', color: '#c2410c', label: 'Trabajos' },
      { count: counts['materials'], icon: 'bi-box-seam-fill', color: '#0369a1', label: 'Materiales' },
      { count: counts['equipment'], icon: 'bi-tools', color: '#a16207', label: 'Equipos' }
    ];
    return indicators.filter(item => item.count > 0).map(item =>
      `<span title="${item.label}: ${item.count}" aria-label="${item.label}: ${item.count}" style="display:inline-flex;align-items:center;gap:2px;margin-right:9px;color:${item.color};font-size:13px;font-weight:700"><i class="bi ${item.icon}"></i><small>${item.count}</small></span>`
    ).join('') || '<span style="color:#94a3b8">—</span>';
  }

  private async loadOtWorkConceptSummaries(orders: any[]): Promise<void> {
    const pending = orders.filter(order => {
      const id = Number(order.id ?? order.idOt ?? order.idOT);
      if (!Number.isInteger(id) || id <= 0 || this.otConceptSummariesInFlight.has(id)) return false;
      this.otConceptSummariesInFlight.add(id);
      return true;
    });
    if (!pending.length) return;

    const projectIds = [...new Set(pending.map(order => Number(order.idProject)).filter(id => Number.isInteger(id) && id > 0))];
    const catalogs = new Map<number, Map<number, string>>();
    await Promise.all(projectIds.map(async idProject => {
      try {
        const response: any = await firstValueFrom(this.workprogramsService.getActivities(idProject));
        const activities: any[] = Array.isArray(response) ? response : response?.data || [];
        const entries = activities.map((activity: any) => [
          Number(activity.id), String(activity.actandNom ?? activity.name ?? activity.description ?? '').trim()
        ] as [number, string]).filter(([id, name]) => id > 0 && !!name);
        catalogs.set(idProject, new Map<number, string>(entries));
      } catch { catalogs.set(idProject, new Map<number, string>()); }
    }));

    for (let index = 0; index < pending.length; index += 6) {
      const batch = pending.slice(index, index + 6);
      const results = await Promise.all(batch.map(async order => {
        const idOt = Number(order.id ?? order.idOt ?? order.idOT);
        try {
          const response: any = await firstValueFrom(this.logbookService.getInfoByOt(idOt, 'CONCEPT'));
          const records: any[] = Array.isArray(response) ? response : response?.data || [];
          const catalog = catalogs.get(Number(order.idProject)) || new Map<number, string>();
          const concepts = [...new Set(records.map((record: any) => {
            const idResource = Number(record.idResource ?? record.IdResource ?? record.idConcept);
            const catalogName = catalog.get(idResource);
            const recordName = String(record.conceptName ?? record.actandNom ?? record.name ?? '').trim();
            return catalogName || (recordName && recordName.toUpperCase() !== 'SIN DESCRIPCIÓN' ? recordName : '') ||
              (idResource > 0 ? `Trabajo #${idResource}` : '');
          }).filter(Boolean))];
          return { idOt, concepts };
        } catch { return { idOt, concepts: [] as string[] }; }
      }));
      results.forEach(result => {
        this.gridApi?.forEachNode(node => {
          if (node.data && Number(node.data.id ?? node.data.idOt ?? node.data.idOT) === result.idOt) {
            node.setData({ ...node.data, workConcepts: result.concepts });
          }
        });
        if (!this.gridApi) this.rowData = this.rowData.map(row =>
          Number(row.id ?? (row as any).idOt ?? (row as any).idOT) === result.idOt ? { ...row, workConcepts: result.concepts } : row);
        this.publishCaptureOts();
        this.otConceptSummariesInFlight.delete(result.idOt);
      });
    }
    this.gridApi?.redrawRows();
  }

  // Métodos del grid
  onGridReady(params: GridReadyEvent) {
    this.gridApi = params.api;

    this.handleProjectGroupExpansion(this.signalsService.getProjectSelectedBySidebar()());
  }

  private handleProjectGroupExpansion(selectedProjectId: number | null): void {
    if (!this.authService.hasDetailedPermission('projects', 'get-all-ot')) return;
    this.otGroupExpansion.openProject(this.gridApi,
      Number(this.signalsService.getRootSelectedBySidebar()() || 0), Number(selectedProjectId || 0));
  }

  async onSelectionChanged(event: any) {
    const selectedRows = this.gridApi.getSelectedRows();

    if (selectedRows.length > 0) {
      const cuadrilla = this.projectsList.find(p => p.id === selectedRows[0].idProject);

      if (cuadrilla) {
        if (cuadrilla.name == "ADMON TD") {
          this.cuadrillaSelect = "";
        } else {

          const select = cuadrilla.name.split('-');
          const numero = parseInt(select[1], 10);
          this.cuadrillaSelect = `${numero}`;
        }
      } else {
      }

      // Actualizar la OT seleccionada para mostrar en la vista previa
      // Si hay múltiples selecciones, usar la primera para la vista previa
      this.selectedOt = selectedRows[0];
      this.activeTab = 'reportes'; // Resetear a la primera pestaña

      // 🔄 SINCRONIZACIÓN BIDIRECCIONAL: Grid → Sidebar
      // Actualizar sidebar cuando se selecciona una fila en el grid
      const selectedProjectId = selectedRows[0].idProject;
      const currentSidebarProject = this.signalsService.getProjectSelectedBySidebar()();

      // 🏁 SOLUCIÓN A LA CONDICIÓN DE CARRERA:
      // Si el proyecto de la OT seleccionada es diferente al del sidebar,
      // el 'effect' se encargará de recargar los catálogos. Debemos esperar a que termine.
      if (selectedProjectId && selectedProjectId !== currentSidebarProject) {
        this.isSelectionDrivenChange = true; // <-- AVISAR AL EFFECT QUE EL CAMBIO ES INTERNO
        this.signalsService.setProjectSelectedBySidebar(selectedProjectId);
        this.idProject = selectedProjectId; // Actualizar el ID de proyecto localmente

        // El 'effect' se disparará. Esperamos a que el catálogo de conceptos se cargue
        // antes de continuar con la carga de los datos de las pestañas.
        // 🚨 IMPORTANTE: Usar catchError para continuar el flujo incluso si falla la carga de conceptos
        this.obtenerConceptos(selectedProjectId).pipe(
          first(),
          catchError((error) => {
            console.warn('⚠️ Error al cargar conceptos, pero continuando con carga de pestañas:', error);
            return of(null); // Retornar observable vacío para continuar el flujo
          })
        ).subscribe(() => {
          this.loadTabDetails(selectedRows[0]);
        });
      } else {
        // 🚀 Si el proyecto no cambió, cargamos los detalles inmediatamente sin esperar
        this.loadTabDetails(selectedRows[0]);
      }
    } else {
      this.selectedOt = null;
    }
  }

  /**
   * Carga los detalles de las pestañas (reportes, personal, etc.) para la OT seleccionada.
   * @param selectedOtData Los datos de la OT seleccionada en el grid.
   */
  private loadTabDetails(selectedOtData: OrdenesData) {
    // Limpiar selección de reporte anterior
    this.selectedReporteFecha = '';
    this.selectedReporteTipo = '';
    this.selectedReporteHoraInicio = '';
    this.selectedReporteHoraTermino = '';
    this.selectedReporteArea = selectedOtData.area;
    this.selectedReporteId = null;

    // Resetear vista previa del PDF
    this.showPdfEmbed = false;
    this.showPdfPreviewPanel = false;
    this.pdfUrl = null;
    if (this.originalUrl) {
      URL.revokeObjectURL(this.originalUrl);
      this.originalUrl = null;
    }

    // Limpiar todos los datos de pestañas para evitar que persistan datos de OT anterior
    this.fotografias = [];
    this.videos = [];
    this.notas = [];
    this.personal = [];
    this.materiales = [];
    this.equipos = [];
    this.conceptos = [];

    const detectedProject = this.detectProjectFromData();
    if (!detectedProject) {
      // Podríamos mostrar una alerta aquí si fuera necesario
    } else {
    }

    // Cargar reportes diarios para esta OT
    this.loadDailyReports();

    // Cargar datos de Personal para esta OT
    this.loadPersonalData();
  }

  getSelectedOTs(): any[] {
    return this.gridApi ? this.gridApi.getSelectedRows() : [];
  }

  openChangeProjectModal() {
    if (!this.hasMultiSelectPermission) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.actionNotPermitted'), 'error');
      return;
    }

    const selectedOTs = this.getSelectedOTs();
    if (selectedOTs.length === 0) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectAtLeastOneWorkOrderToMove'), 'error');
      return;
    }

    this.selectedNewProject = '';
    const modal = new bootstrap.Modal(document.getElementById('changeProjectModal')!);
    modal.show();
  }

  async changeProjectForSelectedOTs() {
    if (!this.selectedNewProject) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectProject'), 'error');
      return;
    }

    const selectedOTs = this.getSelectedOTs();
    if (selectedOTs.length === 0) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.noWorkOrdersSelected'), 'error');
      return;
    }

    this.isChangingProject = true;

    try {
      const confirmResult = await alerts.confirmAlert(
        this.t('alerts.confirmMoveTitle'),
        this.t('alerts.confirmMoveWorkOrders', { count: selectedOTs.length }),
        'warning',
        this.t('alerts.confirm')
      );

      if (!confirmResult.isConfirmed) {
        this.isChangingProject = false;
        return;
      }

      let successCount = 0;
      let failedCount = 0;
      const newProjectId = parseInt(this.selectedNewProject);

      for (const ot of selectedOTs) {
        try {
          // Guardar el proyecto antiguo ANTES de actualizar
          const oldProjectId = ot.idProject;

          // Primero actualizar la OT
          await firstValueFrom(this.otService.updateOt(ot.id, {
            ...ot,
            idProject: newProjectId
          }));

          // Luego actualizar todos los registros del logbook asociados
          // Pasamos el oldProjectId para que el backend pueda mapear correctamente los workprograms
          await firstValueFrom(this.logbookService.updateProjectForOt(ot.id, newProjectId, oldProjectId));

          successCount++;
        } catch (error) {
          console.error(`Error al cambiar proyecto para OT ${ot.id}:`, error);
          failedCount++;
        }
      }

      // Cerrar modal
      const modal = bootstrap.Modal.getInstance(document.getElementById('changeProjectModal')!);
      modal?.hide();

      // Recargar datos
      this.obtenerDatos();

      // Mostrar resultado
      if (failedCount === 0) {
        alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.workOrdersMovedWithLogbook', { count: successCount }), 'success');
      } else {
        alerts.basicAlert(this.t('alerts.warningTitle'), this.t('alerts.workOrdersMovedWithFailures', { succeeded: successCount, failed: failedCount }), 'warning');
      }

    } catch (error) {
      console.error('Error al cambiar proyecto:', error);
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.changeWorkOrderProjectFailed'), 'error');
    } finally {
      this.isChangingProject = false;
    }
  }

  onMasterCellValueChanged(event: any) {

    const selectedRows = this.gridApi?.getSelectedRows() || [];

    // Si hay múltiples filas seleccionadas, aplicar el cambio a todas
    if (selectedRows.length > 1) {
      selectedRows.forEach(row => {
        if (event.colDef.field === 'area') {
          row.area = event.newValue;
        }
        if (event.colDef.field === 'closed') {
          row.closed = event.newValue;
        }
        if (event.colDef.field === 'closedApp') {
          row.closedApp = event.newValue;
        }
        if (event.colDef.field === 'cdc') {
          row.cdc = event.newValue;
        }
        if (event.colDef.field === 'otNumber') {
          row.otNumber = event.newValue;
        }
      });

      // Refrescar el grid para mostrar los cambios
      this.gridApi?.refreshCells();

      // Actualizar selectedOt si está en la selección
      const selectedOtInSelection = selectedRows.find(row => row.id === this.selectedOt?.id);
      if (selectedOtInSelection) {
        if (event.colDef.field === 'area') this.selectedOt.area = event.newValue;
        if (event.colDef.field === 'closed') this.selectedOt.closed = event.newValue;
        if (event.colDef.field === 'closedApp') this.selectedOt.closedApp = event.newValue;
        if (event.colDef.field === 'cdc') this.selectedOt.cdc = event.newValue;
        if (event.colDef.field === 'otNumber') this.selectedOt.otNumber = event.newValue;
      }

      return;
    }

    // Lógica original para una sola fila
    if (event.colDef.field === 'area') {
      if (this.selectedOt && event.data.id === this.selectedOt.id) {
        this.selectedOt.area = event.newValue;
      }
    }

    if (event.colDef.field === 'closed') {

      // Solo proceder si se está marcando como cerrado (true)
      if (event.newValue === true) {
        // Preguntar confirmación antes de cerrar
        alerts.confirmAlert(
          this.t('alerts.closeWorkOrderTitle'),
          this.t('alerts.confirmCloseWorkOrderWeb'),
          'question',
          this.t('alerts.yesClose')
        ).then(async (result) => {
          if (result.isConfirmed) {
            // Usuario confirmó, proceder con el cierre
            try {
              // Actualizar en el servidor
              await firstValueFrom(this.otService.updateOt(Number(event.data.id), { ...event.data, closed: true }));

              // Actualizar selectedOt si corresponde
              if (this.selectedOt && event.data.id === this.selectedOt.id) {
                this.selectedOt.closed = true;
              }

              // Remover la fila del grid
              this.gridApi.applyTransaction({ remove: [event.data] });

              // Logging
              this.trackingService.addLog(
                this.trackingService.getnameComp(),
                `Cerrar OT Web: ${event.data.otNumber}`,
                'Menu Proyectos OT',
                this.trackingService.getEmail()
              );

              alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.workOrderClosed', { number: event.data.otNumber }), 'success');

            } catch (error) {
              console.error('Error al cerrar OT:', error);
              // Revertir el cambio visual en caso de error
              event.node.setDataValue('closed', false);
              alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.closeWorkOrderFailed'), 'error');
            }
          } else {
            // Usuario canceló, revertir el checkbox
            event.node.setDataValue('closed', false);
          }
        });
      } else {
        // Si se está desmarcando (false), permitir sin confirmación
        if (this.selectedOt && event.data.id === this.selectedOt.id) {
          this.selectedOt.closed = event.newValue;
        }
      }
    }

    if (event.colDef.field === 'closedApp') {
      if (this.selectedOt && event.data.id === this.selectedOt.id) {
        this.selectedOt.closedApp = event.newValue;
      }
    }

    if (event.colDef.field === 'cdc') {
      if (this.selectedOt && event.data.id === this.selectedOt.id) {
        this.selectedOt.cdc = event.newValue;

      }
    }

    if (event.colDef.field === 'otNumber') {
      if (this.selectedOt && event.data.id === this.selectedOt.id) {
        this.selectedOt.otNumber = event.newValue;
      }
    }

    this.masterNotSavedChanges = true;

    // Forzar redibujado del grid para que los checkboxes se actualicen visualmente de inmediato.
    if (this.gridApi) {
      this.gridApi.redrawRows();
    }
  }

  onOTCellDoubleClicked(event: any) {

    const rowData = event.data;
    const column = event.column;

    // Navegar si el doble click es en la columna "OT" o "Resultados"
    if (column && column.colDef && (column.colDef.field === 'otNumber')) {
      if (rowData && rowData.id) {
        this.router.navigate(['/projects/ot/details', rowData.id]);
      } else {
      }
    } else {
      // Si no es una columna de navegación, iniciar la edición estándar de la celda.
      // Esto permite que los checkboxes se editen con un solo clic y otras celdas con doble clic.
      if (event.api && event.colDef.editable) {
        event.api.startEditingCell({ rowIndex: event.rowIndex, colKey: event.column.getColId() });
      }
    }
  }

  onProjectChangedWithConfirmation(params: any) {

    if (params.newValue !== params.oldValue) {
      const oldProject = this.projectsList.find(p => p.id === params.oldValue);
      const newProject = this.projectsList.find(p => p.id === params.newValue);

      const oldProjectName = oldProject ? oldProject.name : params.oldValue;
      const newProjectName = newProject ? newProject.name : params.newValue;

      alerts.confirmAlert(
        this.t('alerts.changeWorkOrderProjectTitle'),
        this.t('alerts.confirmMoveWorkOrder', { oldProject: oldProjectName, newProject: newProjectName }),
        'question',
        this.t('alerts.yesMoveProject')
      ).then((result) => {
        if (result.isConfirmed) {
          // Usuario confirmó el cambio
          this.onProjectChanged(params);
        } else {
          // Usuario canceló, revertir el cambio
          params.data.idProject = params.oldValue;
          params.api.refreshCells({ rowNodes: [params.node], force: true });
        }
      });
    }
  }

  onProjectChanged(params: any) {

    const otId = params.data.id;
    const updatedOtData = { ...params.data };
    const newProjectId = params.newValue;
    const oldProjectId = params.oldValue;


    // Primero actualizar la OT
    this.otService.updateOt(otId, updatedOtData).subscribe({
      next: (response: any) => {

        // Luego actualizar todos los registros del logbook asociados a esta OT
        // Pasamos el oldProjectId para que el backend pueda mapear correctamente los workprograms
        this.logbookService.updateProjectForOt(otId, newProjectId, oldProjectId).subscribe({
          next: (logbookResponse: any) => {

            const oldProject = this.projectsList.find(p => p.id === params.oldValue);
            const newProject = this.projectsList.find(p => p.id === params.newValue);
            const oldProjectName = oldProject ? oldProject.name : params.oldValue;
            const newProjectName = newProject ? newProject.name : params.newValue;

            this.trackingService.addLog(
              this.trackingService.getnameComp(),
              `Proyecto cambiado de ${oldProjectName} a ${newProjectName} para OT ${params.data.otNumber}`,
              'Menu Proyectos Ordenes de Trabajo',
              this.trackingService.getEmail()
            );

            alerts.basicAlert(
              this.t('alerts.projectUpdatedTitle'),
              this.t('alerts.workOrderMovedWithRecords', { number: params.data.otNumber, project: newProjectName }),
              'success'
            );

            // Refrescar la tabla para mostrar los cambios
            this.obtenerDatos();

            // Si esta OT está seleccionada, recargar sus datos
            if (this.selectedOt && this.selectedOt.id === otId) {
              this.selectedOt.idProject = newProjectId;

              // Actualizar cuadrillaSelect con el nuevo proyecto
              const newProject = this.projectsList.find(p => p.id === newProjectId);
              if (newProject) {
                if (newProject.name === "ADMON TD") {
                  this.cuadrillaSelect = "";
                } else {
                  const select = newProject.name.split('-');
                  const numero = parseInt(select[1], 10);
                  this.cuadrillaSelect = `${numero}`;
                }
              }

              this.reloadLogbookData();
            }
          },
          error: (logbookError: any) => {
            console.error('Error updating logbook records:', logbookError);
            alerts.basicAlert(
              this.t('alerts.warningTitle'),
              this.t('alerts.workOrderUpdatedButLogbookFailed'),
              'warning'
            );
            // Refrescar de todos modos
            this.obtenerDatos();
          }
        });
      },
      error: (error: any) => {
        console.error('Error updating OT:', error);
        alerts.basicAlert(
          this.t('alerts.changeWorkOrderProjectFailedTitle'),
          this.t('alerts.changeWorkOrderProjectFailed'),
          'error'
        );
        // Revertir el cambio en caso de error
        params.data.idProject = params.oldValue;
        params.api.refreshCells({ rowNodes: [params.node], force: true });
      }
    });
  }

  // Método auxiliar para recargar los datos del logbook
  private reloadLogbookData() {
    // Recargar conceptos con el nuevo proyecto
    if (this.selectedOt && this.selectedOt.idProject) {
      this.obtenerConceptos(this.selectedOt.idProject).subscribe();
    }

    // Recargar datos de personal y materiales si hay un reporte seleccionado
    if (this.selectedReporteId) {
      this.obtenerPersonal(this.selectedReporteId);
      this.obtenerMateriales(this.selectedReporteId);
    }

    // Recargar todos los datos de personal de la OT
    this.loadPersonalData();
  }

  // Métodos para pestañas y vista previa
  setActiveTab(tab: string) {
    this.activeTab = tab;
    if (tab === 'conceptos' && this.selectedOt) {
      this.obtenerConceptos(this.selectedOt.idProject).subscribe();
    }
  }

  /**
   * Limpia la vista previa del PDF actual
   */
  clearPdfPreview() {
    this.showPdfEmbed = false;
    this.showPdfPreviewPanel = false;
    this.pdfUrl = null;
    if (this.originalUrl) {
      URL.revokeObjectURL(this.originalUrl);
      this.originalUrl = null;
    }
  }

  selectReporte(reporte: ReporteDiario) {
    // Limpiar selecciones previas
    this.selectedFotografia = null;
    this.selectedVideo = null;

    // Limpiar todos los datos de pestañas para evitar que persistan datos del reporte anterior
    this.fotografias = [];
    this.videos = [];
    this.notas = [];
    this.personal = [];
    this.materiales = [];
    this.equipos = [];
    this.conceptos = [];

    // Verificar que el proyecto del sidebar coincida con el proyecto de la OT
    const sidebarProjectId = this.signalsService.getProjectSelectedBySidebar()();
    const otProjectId = this.selectedOt?.idProject;


    // Obtener nombres de proyectos usando projectsList
    const sidebarProject = this.projectsList.find(p => p.id === sidebarProjectId);
    const otProject = this.projectsList.find(p => p.id === otProjectId);

    const sidebarProjectName = sidebarProject?.name || '';
    const otProjectName = otProject?.name || '';
    const hasPermission = this.authService.hasDetailedPermission('projects', 'get-all-ot');

    // Validar que ambos proyectos coincidan
    if (!hasPermission) {
      alerts.basicAlert(
        'Proyecto Requerido',
        `El proyecto seleccionado en el sidebar (${sidebarProjectName || 'ninguno'}) debe coincidir con el proyecto de la OT (${otProjectName}). Por favor selecciona el proyecto correcto en el sidebar izquierdo.`,
        'warning'
      );
    } else {
    }

    this.selectedReporteFecha = reporte.fecha || reporte.date?.split('T')[0] || '';
    this.selectedReporteTipo = reporte.tipoNota || reporte.type;
    this.selectedReporteHoraInicio = reporte.horaInicio || reporte.startTime?.substring(0, 5) || '';
    this.selectedReporteHoraTermino = reporte.horaTermino || reporte.endTime?.substring(0, 5) || '';
    this.selectedReporteId = reporte.id;
    if (!hasPersistedMasterId(reporte.id, (reporte as any).__isNew)) {
      this.signalsService.setClosedReport(false);
      return;
    }
    const id: number = Number(this.selectedReporteId);
    //this.updateExcelService.UpdateOT(id)
    this.signalsService.setClosedReport(reporte.close)
    this.obtenerMateriales(this.selectedReporteId);
    this.obtenerEquipos(this.selectedReporteId);
    this.obtenerPersonal(this.selectedReporteId);
    this.obtenerFotografias(this.selectedReporteId);
    this.obtenerVideos(this.selectedReporteId);
    this.obtenerNotas(this.selectedReporteId);
    this.obtenerConcep(this.selectedReporteId);

    this.syncSelectedReportRow();

    // Resetear vista previa del PDF cuando se selecciona nueva fecha
    this.showPdfEmbed = false;
    this.showPdfPreviewPanel = false;
    this.pdfUrl = null;
    if (this.originalUrl) {
      URL.revokeObjectURL(this.originalUrl);
      this.originalUrl = null;
    }
  }

  getReporteRowClass = (params: any) => {
    const fecha = params.data.fecha || params.data.date?.split('T')[0];
    const tipo = params.data.tipoNota || params.data.type;

    if (this.selectedReporteFecha === fecha && this.selectedReporteTipo === tipo) {
      return 'ag-row-selected';
    }
    return '';
  };

  selectFotografia(fotografia: any) {
    // Map the data from the grid to the expected Fotografia interface
    this.selectedFotografia = {
      id: fotografia.id,
      nombre: fotografia.nombre || '',
      descripcion: fotografia.descripcion || '',
      fecha: fotografia.fecha || '',
      url: fotografia.imageUrl || fotografia.url || '' // Use imageUrl from grid or fallback to url
    };
  }

  selectVideo(video: any) {
    // Map the data from the grid to the expected Video interface
    // La URL del video está en el campo 'imageUrl'
    const videoUrl = video.imageUrl || video.videoUrl || video.url || '';

    this.selectedVideo = {
      id: video.id,
      nombre: video.nombre || '',
      descripcion: video.descripcion || '',
      fecha: video.fecha || '',
      url: videoUrl
    };

  }

  // Función helper para convertir tiempo a ticks de .NET
  timeToTicks(timeString: string): number {
    const parts = timeString.split(':');
    const hours = parseInt(parts[0]) || 0;
    const minutes = parseInt(parts[1]) || 0;
    const seconds = parseInt(parts[2]) || 0;

    // Convertir a ticks de .NET (100 nanosegundos = 1 tick)
    const totalSeconds = hours * 3600 + minutes * 60 + seconds;
    return totalSeconds * 10000000; // 10,000,000 ticks por segundo
  }

  // Grid ready para reportes
  onReportesGridReady(params: any) {
    this.reportesGridApi = params.api;
    this.syncSelectedReportRow();
    // Remover sizeColumnsToFit para respetar flex
    // params.api.sizeColumnsToFit();
  }

  // Controlar qué celda es editable
  isCellEditable(params: any, field: string): boolean {
    return params.rowIndex === this.currentEditingRow && field === this.currentEditingCol;
  }

  // Navegación personalizada con Enter - orden correcto
  tabToNextCell(params: any) {
    const columnsOrder = ['fecha', 'horaInicio', 'horaTermino', 'tipoNota', 'supervisor', 'descripcion'];
    const currentColIndex = columnsOrder.indexOf(params.previousCellPosition.column.colId);

    if (currentColIndex < columnsOrder.length - 1) {
      // Mover a la siguiente columna
      const nextColumn = columnsOrder[currentColIndex + 1];
      this.currentEditingRow = params.previousCellPosition.rowIndex;
      this.currentEditingCol = nextColumn;

      // Refrescar el grid para aplicar la nueva editabilidad
      setTimeout(() => {
        if (this.reportesGridApi) {
          this.reportesGridApi.refreshCells();
        }
      }, 0);

      return {
        rowIndex: params.previousCellPosition.rowIndex,
        column: nextColumn
      };
    } else {
      // Fin de la fila - limpiar edición
      this.currentEditingRow = -1;
      this.currentEditingCol = '';
      setTimeout(() => {
        if (this.reportesGridApi) {
          this.reportesGridApi.refreshCells();
        }
      }, 0);
      return null;
    }
  }

  // Métodos para manejo de edición inline en el grid
  onCellValueChanged(event: any) {
    const data = event.data;
    const field = event.colDef.field;
    const newValue = event.newValue;
    const oldValue = event.oldValue;

    if (newValue !== oldValue) {
      // Para filas nuevas (__isNew), solo marcar cambios sin hacer POST
      if (data.__isNew) {
        this.notSavedChanges = true;
        return;
      }

      // Para filas existentes, actualizar inmediatamente en el servidor
      const updatedReport = {
        idOt: data.idOt || parseInt(this.selectedOt!.id),
        date: data.fecha ? data.fecha + 'T00:00:00' : data.date,
        startTime: data.horaInicio ? data.horaInicio + ':00' : (data.startTime || '00:00:00'),
        endTime: data.horaTermino ? data.horaTermino + ':00' : (data.endTime || '00:00:00'),
        supervisor: data.supervisor,
        type: data.tipoNota || data.type,
        description: data.descripcion || data.description,
        report: data.report || 'Reporte actualizado',
        active: true,
        changedBy: this.trackingService.getEmail()
      };

      this.dailyReportService.updateDailyReport(data.id, updatedReport).subscribe({
        next: (response) => {
          if (field === 'fecha' || field === 'date') this.loadDateHistory();
        },
        error: (error) => {
          console.error('Error al actualizar campo:', error);
          // Revertir el cambio en caso de error
          event.node.setDataValue(field, oldValue);
          alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.fieldUpdateFailed'), 'error');
        }
      });
    }
  }

  onRowEditingStarted(event: any) {
    //console.log('Iniciando edición de fila:', event.data);
  }

  onRowEditingStopped(event: any) {
    //console.log('Finalizando edición de fila:', event.data);
  }

  // Método addReporte siguiendo exactamente el patrón de usuarios
  addReporte() {
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      'Agregar Reporte Diario OT',
      'Modulo Proyectos - Ordenes de Trabajo - Reportes',
      this.trackingService.getEmail()
    );

    if (!this.selectedOt) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectWorkOrderFirst'), 'error');
      return;
    }
    if (!hasPersistedMasterId(this.selectedOt.id)) {
      alerts.basicAlert(this.t('alerts.saveWorkOrderFirstTitle'), this.t('alerts.saveWorkOrderBeforeCreatingDailyReport'), 'warning');
      return;
    }

    const tempId = `temp_${this.tempIdCounter++}`;
    const newReporte = {
      id: tempId,
      idOt: parseInt(this.selectedOt.id),
      date: new Date().toISOString().split('T')[0] + 'T00:00:00',
      startTime: '08:00:00',
      endTime: '19:00:00',
      supervisor: 'SIN SUPERVISOR',
      type: this.selectedReporteArea,
      description: 'SIN DESCRIPCIÓN',
      //    result: 'SIN RESULTADO',
      totalPay: 0,
      active: true,
      paid: true,
      close: false,
      __isNew: true
    };

    this.reportesDiarios = [newReporte, ...this.reportesDiarios];
    this.notSavedChanges = true;

    /* setTimeout(() => {
       if (this.reportesGridApi) {
         this.reportesGridApi.startEditingCell({
           rowIndex: 0,
           colKey: 'date'
         });
       }
     }, 0);*/
  }


  async saveChanges() {
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      this.t('alerts.saveDailyReportChangesTitle'),
      'Modulo Proyectos - Ordenes de Trabajo - Reportes',
      this.trackingService.getEmail()
    );


    const newRows = this.reportesDiarios.filter(row => row.__isNew);
    const modifiedRows = this.reportesDiarios.filter(row => row.__modified && !row.__isNew);
    const selectedNewReport = newRows.find(row => String(row.id) === String(this.selectedReporteId));

    if (newRows.some(row => !hasPersistedMasterId(row.idOt))) {
      alerts.basicAlert(this.t('alerts.saveWorkOrderFirstTitle'), this.t('alerts.dailyReportRequiresSavedWorkOrder'), 'warning');
      return;
    }


    // Validación
    /*const invalidNewRows = newRows.filter(item => !item.date || !item.supervisor);

    if (invalidNewRows.length > 0) {
      alerts.basicAlert(this.t('alerts.addEntryTitle'), this.t('alerts.enterDateAndSupervisorBeforeSaving'), 'error');
      return;
    }*/

    if (newRows.length === 0 && modifiedRows.length === 0) {
      alerts.basicAlert(this.t('alerts.infoTitle'), this.t('alerts.noChangesToSave'), 'info');
      return;
    }

    try {
      // 🚫 Activar flag para ignorar notificaciones de SignalR durante el guardado
      this.isSavingData = true;


      const addRequests = newRows.map((row, index) => {
        const cleanedData = this.cleanDataForServer(row);
        return this.dailyReportService.addDailyReport(cleanedData).toPromise();
      });

      const updateRequests = modifiedRows.map((row, index) => {
        const cleanedData = this.cleanDataForServer(row);
        cleanedData.changedBy = this.trackingService.getEmail();
        return this.dailyReportService.updateDailyReport(Number(row.id), cleanedData).toPromise();
      });


      const responses = await Promise.all([...addRequests, ...updateRequests]);

      responses.forEach((response, index) => {

        // Verificar estructura de la respuesta
        if (response && typeof response === 'object') {

          if (response.data) {
          }
        }
      });

      // Verificar si las respuestas son exitosas
      const failedResponses = responses.filter(response =>
        !response ||
        (response.hasOwnProperty('success') && !response.success) ||
        (response.status && response.status >= 400)
      );

      if (failedResponses.length > 0) {
        console.error('Respuestas fallidas:', failedResponses);
        throw new Error(`${failedResponses.length} requests fallaron`);
      }

      newRows.forEach((row: any, index: number) => {
        const response: any = responses[index];
        const saved = response?.data ?? response?.report ?? response;
        const savedId = saved?.id ?? saved?.idReporte ?? saved?.Id;
        if (hasPersistedMasterId(savedId)) {
          row.id = savedId;
          row.__isNew = false;
          if (row === selectedNewReport) this.selectedReporteId = savedId;
        }
      });

      alerts.basicAlert(this.t('alerts.dataUpdatedTitle'), this.t('alerts.dataUpdatedSuccessfully'), 'success');

      this.notSavedChanges = false;

      // Recargar datos desde el servidor
      await this.loadDailyReports();
      this.loadDateHistory();

      // ✅ Desactivar flag después de recargar
      this.isSavingData = false;

    } catch (error: any) {
      // ✅ Desactivar flag en caso de error
      this.isSavingData = false;
      console.error('=== ERROR DETALLADO ===');
      console.error('Error completo:', error);

      let errorMessage = 'Ocurrió un error al actualizar los datos.';

      if (error.status === 400) {
        errorMessage = 'Datos inválidos. Verifique que todos los campos estén correctos.';
      } else if (error.status === 401) {
        errorMessage = 'No autorizado. Por favor, vuelva a iniciar sesión.';
      } else if (error.status === 403) {
        errorMessage = 'No tiene permisos para realizar esta operación.';
      } else if (error.status === 404) {
        errorMessage = 'Recurso no encontrado. Verifique la URL del servicio.';
      } else if (error.status === 500) {
        errorMessage = 'Error interno del servidor. Contacte al administrador.';
      } else if (error.message) {
        errorMessage = error.message;
      }

      alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
    }
  }

  async saveChangesMaterial() { await this.saveReportResources('MATERIAL'); }

  async saveChangesEquipos() { await this.saveReportResources('EQUIPMENT'); }

  revertReportes() {
    this.loadDailyReports();
    this.notSavedChanges = false;
  }

  revertEquipos() {
    this.obtenerEquipos(this.selectedReporteId, true);
  }

  revertMaterial() {
    this.obtenerMateriales(this.selectedReporteId, true);
  }

  printReporte() {
    if (!this.selectedReporteFecha || !this.selectedReporteTipo) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectReportFirst'), 'error');
      return;
    }

    // Buscar el reporte seleccionado
    const reporteSeleccionado = this.reportesDiarios.find(r =>
      (r.fecha === this.selectedReporteFecha || r.date?.split('T')[0] === this.selectedReporteFecha) &&
      (r.tipoNota === this.selectedReporteTipo || r.type === this.selectedReporteTipo)
    );

    if (!reporteSeleccionado) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectedReportNotFound'), 'error');
      return;
    }

    // Generar PDF del reporte
    this.dailyReportService.generateReportPdf(Number(reporteSeleccionado.id)).subscribe({
      next: (pdfBlob) => {
        const url = window.URL.createObjectURL(pdfBlob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `reporte_diario_${this.selectedOt?.otNumber}_${this.selectedReporteFecha}_${this.selectedReporteTipo}.pdf`;
        link.click();
        window.URL.revokeObjectURL(url);

        alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.pdfGeneratedDownloaded'), 'success');
      },
      error: (error) => {
        console.error('Error al generar PDF:', error);
        let errorMessage = 'No se pudo generar el PDF del reporte';
        if (error.error?.message) {
          errorMessage = error.error.message;
        }
        alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
      }
    });
  }


  // Método para cargar datos de Personal desde el servidor
  loadPersonalData() {
    if (this.selectedOt) {
      const otId = parseInt(this.selectedOt.id);

      this.logbookService.getInfoByOt(otId, 'PERSONAL').subscribe({
        next: (response) => {
          if (response.success && response.data) {
            // Mapear datos del endpoint a la estructura esperada por el ag-grid
            this.personal = response.data.map((item: any) => ({
              id: item.id.toString(), // Convertir a string para consistencia
              idOt: item.idOt,
              idReporte: item.idReporte,
              idResource: item.idResource ? item.idResource.toString() : '',
              position: this.resolvePersonnelPosition(item.idResource, item.position),
              quantity: item.quantity || 1,
              start: item.start || '08:00',
              end: item.end || '17:00',
              date: item.date ? item.date.split('T')[0] : '',
              typeNote: item.typeNote,
              description: item.description || '',
              orden: item.orden || 1
            }));
            // Forzar actualización del grid si ya está inicializado
            if (this.personalGridApi) {
              this.personalGridApi.refreshCells();
              this.personalGridApi.redrawRows();
            }
          } else {
            this.personal = [];
          }
        },
        error: (error) => {
          console.error('Error al cargar Personal:', error);
          this.personal = [];
        }
      });
    }
  }

  private dailyReportsRequest = 0;

  // Seleccionar el reporte no depende de que su grid ya esté dibujado.
  loadDailyReports(preserveResourceRows = false) {
    if (!this.selectedOt) return;
    const otId = Number(this.selectedOt.id);
    const request = ++this.dailyReportsRequest;
    this.dailyReportService.getDailyReportsByOt(otId).subscribe({
      next: response => {
        if (request !== this.dailyReportsRequest || Number(this.selectedOt?.id) !== otId) return;
        const reports = response.success && Array.isArray(response.data)
          ? response.data.map(item => ({ ...item })) : [];
        const keepCurrent = preserveResourceRows || this.isSavingData || this.hasPendingResourceRows();
        if (keepCurrent && this.selectedReporteId != null &&
            !reports.some(row => String(row.id) === String(this.selectedReporteId))) return;
        this.reportesDiarios = reports;
        const selected = this.reportesDiarios.find(row => String(row.id) === String(this.selectedReporteId))
          || this.reportesDiarios[0];
        if (selected) {
          const sameReport = String(selected.id) === String(this.selectedReporteId);
          if (!sameReport || !keepCurrent) this.selectReporte(selected);
        }
        else this.clearDailyReportSelection();
      },
      error: () => {
        if (request !== this.dailyReportsRequest || Number(this.selectedOt?.id) !== otId) return;
        if (preserveResourceRows || this.isSavingData || this.hasPendingResourceRows()) return;
        this.reportesDiarios = [];
        this.clearDailyReportSelection();
        alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.dailyReportsLoadFailed'), 'error');
      }
    });
  }

  private clearDailyReportSelection(): void {
    this.selectedReporteId = null;
    this.selectedReporteFecha = '';
    this.selectedReporteTipo = '';
    this.selectedReporteHoraInicio = '';
    this.selectedReporteHoraTermino = '';
    this.signalsService.setClosedReport(false);
    this.personal = [];
    this.materiales = [];
    this.equipos = [];
    this.fotografias = [];
    this.videos = [];
    this.notas = [];
    this.conceptos = [];
  }

  private syncSelectedReportRow(): void {
    if (!this.reportesGridApi || this.reportesGridApi.isDestroyed?.()) return;
    this.reportesGridApi.forEachNode(node => {
      const selected = this.selectedReporteId != null && String(node.data?.id) === String(this.selectedReporteId);
      if (node.isSelected() !== selected) node.setSelected(selected);
    });
  }

  async generatePdfPreview() {


    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      'Generar Vista Previa PDF OT',
      'Modulo Proyectos - Ordenes de Trabajo - PDF',
      this.trackingService.getEmail()
    );

    if (!this.selectedOt) {
      console.error('❌ Error: No hay OT seleccionada');
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectWorkOrderFirst'), 'error');
      return;
    }

    if (!this.selectedReporteId || !this.selectedReporteFecha) {
      console.error('❌ Error: No hay reporte seleccionado');
      alerts.basicAlert(this.t('alerts.errorTitle'), 'Debe seleccionar un reporte diario primero', 'error');
      return;
    }

    this.showPdfPreviewPanel = true;
    this.isGeneratingPdf = true;

    try {
      // Preparar los datos para el generador de PDF

      // Procesar datos de personal para resolver nombres y cargos automáticamente
      const processedPersonalData = this.personal.map(person => {
        const processedPerson = { ...person };

        // Resolver nombre del empleado
        if (person.idResource) {
          const employee = this.employees.find(emp => emp.id.toString() === person.idResource.toString());
          if (employee) {
            processedPerson.employeeName = employee.name;

            // Resolver cargo del empleado
            processedPerson.position = this.resolvePersonnelPosition(person.idResource, person.position);
          }
        }

        return processedPerson;
      });

      // Procesar datos de conceptos para resolver nombres automáticamente
      const processedConceptosData = this.conceptos.map(concepto => {
        const processedConcepto = { ...concepto };

        // Resolver nombre del concepto
        if (concepto.idResource) {
          const foundItem = this.catalogConcepto?.find(item => item.id == concepto.idResource);
          processedConcepto.conceptName = foundItem ? foundItem.actandNom : `ID: ${concepto.idResource}`;
        }

        return processedConcepto;
      });

      const inputData = {
        id: parseInt(this.selectedOt.id),
        date: this.selectedReporteFecha,
        description: this.selectedOt.description,
        personalData: processedPersonalData, // Usar datos procesados con nombres y cargos resueltos
        materialesData: this.materiales,
        equiposData: this.equipos,
        fotografiasData: this.fotografias, // Agregar fotografías de la pestaña
        notasData: this.notas, // Agregar notas de la pestaña
        idReport: typeof this.selectedReporteId === 'string' ? parseInt(this.selectedReporteId) : this.selectedReporteId, // Agregar idReport para obtener notas de TRABAJO ANTECEDENTES
        typeNotesCatalog: this.typeNotesCatalog, // Agregar catálogo de tipos de notas
        conceptosData: processedConceptosData, // Usar datos procesados con nombres de conceptos resueltos
        conceptosCatalog: this.catalogConcepto,
      };

      // Asignar a la propiedad de la clase para uso posterior
      this.inputData = inputData;


      // Generar la definición del documento
      const docDefinition = await this.pdfGeneratorService.generatePdfData(inputData);

      // Crear el PDF y obtener el blob
      this.trackingService.addLog(this.trackingService.getnameComp(), 'Generó PDF orden de trabajo (vista previa)', 'Proyectos / Órdenes de Trabajo', this.trackingService.getEmail());
      pdfMake.createPdf(docDefinition as any).getBlob((blob) => {
        // Crear URL del blob para la vista previa
        if (this.originalUrl) {
          URL.revokeObjectURL(this.originalUrl);
        }

        const url = URL.createObjectURL(blob);
        this.originalUrl = url;
        this.pdfUrl = this.sanitizer.bypassSecurityTrustResourceUrl(pdfPreviewUrl(url));
        this.showPdfEmbed = true;
        this.isGeneratingPdf = false;


        //alerts.basicAlert(this.t('alerts.successTitle'), 'PDF generado correctamente', 'success');
      });

    } catch (error) {
      console.error('❌ Error al generar PDF:', error);
      console.error('📊 Stack trace:', error);
      this.isGeneratingPdf = false;

      let errorMessage = 'No se pudo generar el PDF del reporte';
      if (error instanceof Error) {
        errorMessage = error.message;
        console.error('💥 Mensaje de error:', errorMessage);
      }

      alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
    }
  }

  // Métodos CRUD - addRow está arriba para reportes

  revert() {
    // Recargar datos originales desde el servicio
    this.obtenerDatos();
    this.masterNotSavedChanges = false;
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      'Revertir Cambios en Lista de OT',
      'Menu Proyectos Ordenes de Trabajo',
      this.trackingService.getEmail()
    );
  }



  async uploadPdf(file: File) {
    this.isUploading = true;

    try {
      const response: any = await lastValueFrom(this.otService.addOtViaPdf(this.idProject, file));

      this.trackingService.addLog(
        this.trackingService.getnameComp(),
        `Upload PDF OT - ID: ${response.otId}`,
        'Menu Proyectos Ordenes de Trabajo',
        this.trackingService.getEmail()
      );

      alerts.basicAlert(
        this.t('alerts.pdfProcessedSuccessfullyTitle'),
        this.t('alerts.pdfLoadedConfirmDetails', { number: response.otNumber }),
        'success'
      );
      this.obtenerDatos();

    } catch (error: any) {

      let errorMessage = this.t('alerts.pdfProcessingFailed');
      if (error?.error?.message) {
        errorMessage = error.error.message;
      } else if (error?.message) {
        errorMessage = error.message;
      }

      alert(errorMessage);
    } finally {
      this.isUploading = false;
    }
  }


  // Método para limpiar datos antes de enviar al servidor
  private cleanDataForServer(data: any): any {
    const cleanedData = { ...data };

    // Eliminar propiedades temporales de control
    delete cleanedData.__isNew;
    delete cleanedData.__modified;

    // Solo incluir ID si no es temporal
    if (cleanedData.id && cleanedData.id.toString().startsWith('temp_')) {
      delete cleanedData.id;
    }

    // Si hay idResource pero no Description, agregar la descripción del equipo
    /*if (cleanedData.idResource && !cleanedData.Description) {
      const foundEquipo = this.catalogEquipos?.find(item => item.id == cleanedData.idResource);
      if (foundEquipo) {
        cleanedData.Description = foundEquipo.description;
      } else {
        // Si no se encuentra el equipo, usar un valor por defecto
        cleanedData.Description = `Equipo ID: ${cleanedData.idResource}`;
      }
    }
    
    // Si no hay Description y es un nuevo registro, poner un valor por defecto
    if (!cleanedData.Description) {
      cleanedData.Description = 'Sin descripción';
    }*/

    return cleanedData;
  }

  private cleanDataSinDescripcion(data: any): any {
    const cleanedData = { ...data };

    // Eliminar propiedades temporales de control
    delete cleanedData.__isNew;
    delete cleanedData.__modified;

    // Solo incluir ID si no es temporal
    if (cleanedData.id && cleanedData.id.toString().startsWith('temp_')) {
      delete cleanedData.id;
    }

    // AGREGAR CAMPO REQUEST REQUERIDO POR BACKEND - SIEMPRE
    cleanedData.request = cleanedData.request || 'DEFAULT_REQUEST';

    // MANTENER QUANTITY COMO DECIMAL - Backend acepta decimales
    if (cleanedData.quantity !== undefined && cleanedData.quantity !== null) {
      const quantityValue = Number(cleanedData.quantity);
      // Verificar que la conversión sea válida
      if (!isNaN(quantityValue)) {
        cleanedData.quantity = quantityValue;
      } else {
        console.error('Quantity no es un número válido:', cleanedData.quantity);
        cleanedData.quantity = 1.0; // Valor por defecto
      }
    }

    // Si no hay Description y es un nuevo registro, poner un valor por defecto
    if (!cleanedData.Description) {
      cleanedData.Description = 'Sin descripción';
    }

    return cleanedData;
  }

  // Método para limpiar datos de Personal antes de enviar al servidor
  private cleanPersonalDataForServer(data: any): any {
    const cleanedData = { ...data };

    // Eliminar propiedades temporales de control
    delete cleanedData.__isNew;
    delete cleanedData.__modified;

    // Eliminar date ya que el endpoint espera date

    // Solo incluir ID si no es temporal
    if (cleanedData.id && cleanedData.id.toString().startsWith('temp_')) {
      delete cleanedData.id;
    }

    // Asegurar que los campos requeridos están presentes
    if (!cleanedData.idOt) {
      cleanedData.idOt = this.selectedOt?.id;
    }
    if (!cleanedData.idReporte) {
      cleanedData.idReporte = this.selectedReporteId;
    }

    // Agregar campos requeridos por el endpoint
    cleanedData.typeNote = cleanedData.typeNote || 'PERSONAL';
    cleanedData.description = cleanedData.description || 'NOTAS';
    cleanedData.orden = cleanedData.orden || 1;

    return cleanedData;
  }

  // Método específico para limpiar datos de fotografías
  private cleanPhotoDataForServer(data: any): any {
    const cleanedData = { ...data };


    // Eliminar propiedades temporales de control
    delete cleanedData.__isNew;
    delete cleanedData.__modified;

    // Solo incluir ID si no es temporal
    if (cleanedData.id && cleanedData.id.toString().startsWith('temp_')) {
      delete cleanedData.id;
    }

    // Asegurar que los campos requeridos están presentes
    if (!cleanedData.idOt) {
      cleanedData.idOt = this.selectedOt?.id;
    }
    if (!cleanedData.idReporte) {
      cleanedData.idReporte = this.selectedReporteId;
    }

    // ✅ CONFIGURACIÓN CORRECTA PARA SIGNALR PHOTOUPDATE
    cleanedData.typeNote = 'Photo';  // Requerido por backend para ReceivePhotoUpdate
    cleanedData.orden = 4;           // Requerido por backend para ReceivePhotoUpdate

    // Mapear campos de fotografía a formato esperado por backend
    cleanedData.description = cleanedData.descripcion || cleanedData.description || 'Sin descripción';
    cleanedData.imageUrl = cleanedData.imageUrl || '';
    cleanedData.imageAzure = cleanedData.imageazure || cleanedData.imageAzure || 'NO FILE';


    return cleanedData;
  }

  // Método para eliminar reporte siguiendo patrón de usuarios
  async deleteReporte() {
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      this.t('alerts.deleteDailyReportTitle'),
      'Modulo Proyectos - Ordenes de Trabajo - Reportes',
      this.trackingService.getEmail()
    );

    if (!this.reportesGridApi) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.gridUnavailable'), 'error');
      return;
    }

    const selectedNodes = this.reportesGridApi.getSelectedNodes();
    if (selectedNodes.length === 0) {
      alerts.basicAlert(
        this.t('alerts.deleteEntryTitle'),
        this.t('alerts.selectEntryToDelete'),
        'error'
      );
      return;
    }

    const selectedData = selectedNodes[0].data;
    const id = selectedData.id;

    // Mostrar mensaje de confirmación
    alerts.confirmAlert(
      this.t('alerts.deleteReportTitle'),
      this.t('alerts.confirmDeleteReport'),
      'warning',
      this.t('alerts.yesDelete')
    ).then((value) => {
      if (value.isConfirmed) {
        if (selectedData.__isNew) {
          // Si es nuevo, solo remover del array local
          this.reportesDiarios = this.reportesDiarios.filter(r => r.id !== id);
          this.notSavedChanges = this.reportesDiarios.some(r => r.__isNew);
          alerts.basicAlert(
            this.t('alerts.deleteEntryTitle'),
            this.t('alerts.entryDeleted'),
            'success'
          );
        } else {
          // Si existe en el servidor, eliminarlo
          this.dailyReportService.deleteDailyReport(Number(id)).subscribe({
            next: (response: any) => {
              if (response?.success === false) {
                alerts.basicAlert(
                  this.t('alerts.deleteEntryTitle'),
                  response.message || this.t('alerts.entryDeleteFailed'),
                  'error'
                );
                return;
              }
              alerts.basicAlert(
                this.t('alerts.deleteEntryTitle'),
                this.t('alerts.entryDeleted'),
                'success'
              );
              this.loadDailyReports();
              this.notSavedChanges = false;
            },
            error: (error: any) => {
              const serverMessage = error?.error?.message || error?.error?.Message;
              alerts.basicAlert(
                this.t('alerts.deleteEntryTitle'),
                serverMessage || this.t('alerts.entryDeleteFailed'),
                'error'
              );
              console.error(error);
            }
          });
        }
      }
    });
  }

  // Método para manejar cambios en celdas
  onCellValueChangedReportes(event: any) {
    this.notSavedChanges = true;

    if (!event.data.__isNew) {
      event.data.__modified = true;
    }
  }

  // Método para manejar cambios en el grid de personal
  onPersonalCellValueChanged(event: any) {

    this.notSavedPersonalChanges = true;

    if (!event.data.__isNew) {
      event.data.__modified = true;
    }
  }

  onCellValueChangedMaterial(event: any) {

    this.notSavedMaterialChanges = true;

    if (!event.data.__isNew) {
      event.data.__modified = true;
    }
  }
  onCellValueChangedFotografia(event: any) {

    this.notSavedFotografiaChanges = true;

    if (!event.data.__isNew) {
      event.data.__modified = true;
    }
  }
  onCellValueChangedEquipo(event: any) {

    this.notSavedEquipoChanges = true;

    if (!event.data.__isNew) {
      event.data.__modified = true;
    }
  }

  onCellValueChangedConcepto(event: any) {

    this.notSavedConceptoChanges = true;

    if (!event.data.__isNew) {
      event.data.__modified = true;
    }
  }

  // Método para manejar cambios en el grid de materiales
  onMaterialCellValueChanged(event: any) {

    this.notSavedMaterialChanges = true;

    if (!event.data.__isNew) {
      event.data.__modified = true;
    }

    // Refrescar las celdas para mostrar la descripción y unidad correctas
    if (this.materialesGridApi && event.colDef.field === 'idResource') {
      setTimeout(() => {
        this.materialesGridApi.refreshCells({
          rowNodes: [event.node],
          columns: ['idResource', 'unidad'] // Refrescar tanto el material como la unidad
        });
      }, 0);
    }
  }

  // Grid ready para personal
  onPersonalGridReady(params: any) {
    this.personalGridApi = params.api;
    // Remover sizeColumnsToFit para respetar flex
    // params.api.sizeColumnsToFit();
  }

  // Grid ready para materiales
  onMaterialesGridReady(params: any) {
    this.materialesGridApi = params.api;
  }

  // Grid ready para equipos
  onEquiposGridReady(params: any) {
    this.equiposGridApi = params.api;
  }

  onConceptosGridReady(params: any) {
    this.conceptosGridApi = params.api;
  }

  onFotografiasGridReady(params: any) {
    this.fotografiaGridApi = params.api;
  }

  onVideosGridReady(params: any) {
    this.videoGridApi = params.api;
  }

  onCellValueChangedVideo(event: any) {
    this.notSavedVideoChanges = true;

    if (!event.data.__isNew) {
      event.data.__modified = true;
    }
  }

  savingResourceDetails = false;
  private savingResourceKind: string = null;

  private resourceRows(kind: string): any[] {
    return kind === 'MATERIAL' ? this.materiales : kind === 'EQUIPMENT' ? this.equipos : this.personal;
  }

  private setResourceDirty(kind: string, dirty: boolean): void {
    if (kind === 'MATERIAL') this.notSavedMaterialChanges = dirty;
    else if (kind === 'EQUIPMENT') this.notSavedEquipoChanges = dirty;
    else this.notSavedPersonalChanges = dirty;
  }

  private hasPendingResourceRows(): boolean {
    return this.creatingQuickResource || this.savingResourceDetails ||
      [this.materiales, this.equipos, this.personal].some(rows => rows.some(row => row.__isNew || row.__modified || row.__createdPendingId)) ||
      [this.materialesGridApi, this.equiposGridApi, this.personalGridApi].some(api => !api?.isDestroyed?.() && api?.getEditingCells?.().length > 0);
  }

  private async saveReportResources(kind: string): Promise<void> {
    if (this.savingResourceDetails || this.isSavingData || this.signalsService.getClosedReport()()) return;
    const api = kind === 'MATERIAL' ? this.materialesGridApi : kind === 'EQUIPMENT' ? this.equiposGridApi : this.personalGridApi;
    api?.stopEditing();
    this.savingResourceDetails = true;
    this.savingResourceKind = kind;
    this.isSavingData = true;
    let rows: any[] = [], reportId: number, otId: number;
    try {
      if (!(await this.requireSavedReportForDetails())) return;
      reportId = Number(this.selectedReporteId);
      otId = Number(this.selectedOt?.id);
      rows = this.resourceRows(kind);
      const pending = rows.filter(row => row.__isNew || row.__modified || row.__createdPendingId);
      if (!pending.length) return;
      if (pending.some(row => !Number.isSafeInteger(Number(row.idResource)) || Number(row.idResource) <= 0 ||
          !Number.isFinite(Number(row.quantity)) || Number(row.quantity) <= 0 || (kind === 'PERSONAL' && !row.position?.trim()))) {
        throw new Error(kind === 'PERSONAL' ? 'Completa nombre y cargo antes de guardar.' : 'Selecciona el recurso y una cantidad mayor que cero.');
      }
      const resourceIds = rows.map(row => String(row.idResource)).filter(id => id && id !== 'null');
      if (new Set(resourceIds).size !== resourceIds.length) throw new Error('El reporte contiene recursos duplicados.');
      for (const row of pending) {
        if (row.__createdPendingId) continue;
        const payload = kind === 'PERSONAL' ? this.cleanPersonalDataForServer(row) : this.cleanDataSinDescripcion(row);
        Object.keys(payload).filter(key => key.startsWith('__')).forEach(key => delete payload[key]);
        delete payload.Description;
        payload.description = row.description || '';
        payload.idOt = otId;
        payload.idReporte = reportId;
        payload.idResource = Number(row.idResource);
        payload.quantity = Number(row.quantity);
        payload.typeNote = kind;
        const isNew = !!row.__isNew;
        if (isNew) delete payload.id;
        else if (!hasPersistedMasterId(row.id)) throw new Error('No se pudo identificar la partida. Recarga el reporte antes de modificarla.');
        let response: any;
        try {
          response = await firstValueFrom(isNew ? this.logbookService.addDataForOt(payload)
            : this.logbookService.updateDataForOt(Number(row.id), payload));
        } catch (error: any) {
          if (!isNew || [400, 401, 403, 404, 422].includes(error?.status)) throw error;
          // Una respuesta interrumpida puede llegar después de que la partida se guardó.
          row.__createdPendingId = true;
          continue;
        }
        if (response?.success === false) throw new Error(response.message || 'El servidor rechazó la partida.');
        if (isNew) {
          const id = response?.data?.id ?? response?.id;
          if (hasPersistedMasterId(id)) row.id = Number(id);
          else row.__createdPendingId = true;
        }
        delete row.__isNew;
        delete row.__modified;
      }
      if (rows.some(row => row.__createdPendingId)) {
        const response: any = await firstValueFrom(this.logbookService.getInfoByReporte(reportId, kind));
        const persisted = Array.isArray(response) ? response : response?.data;
        if (!Array.isArray(persisted)) throw new Error('Las partidas se guardaron, pero falta confirmar su registro. Vuelve a pulsar Guardar para consultarlas sin duplicarlas.');
        const knownIds = new Set(rows.filter(row => !row.__createdPendingId).map(row => Number(row.id)));
        for (const row of rows.filter(row => row.__createdPendingId)) {
          const matches = persisted.filter(item => Number(item.idResource) === Number(row.idResource) && hasPersistedMasterId(item.id) && !knownIds.has(Number(item.id)));
          if (matches.length !== 1) throw new Error('No se pudo confirmar el alta de una partida. Reintenta Guardar para consultarla sin volver a crearla, o pulsa Deshacer para recargar el reporte.');
          row.id = Number(matches[0].id);
          delete row.__createdPendingId;
          delete row.__isNew;
          delete row.__modified;
          knownIds.add(Number(row.id));
        }
      }
      if (Number(this.selectedReporteId) === reportId && Number(this.selectedOt?.id) === otId && this.resourceRows(kind) === rows) {
        this.setResourceDirty(kind, rows.some(row => row.__isNew || row.__modified || row.__createdPendingId));
        api?.refreshCells({ force: true });
        this.loadDailyReports(true);
        this.autoUpdatePdf();
      }
      alerts.basicAlert(this.t('alerts.dataSavedTitle'), this.t('alerts.itemsSavedToDailyReport'), 'success');
    } catch (error: any) {
      if (rows === this.resourceRows(kind)) this.setResourceDirty(kind, true);
      alerts.basicAlert(this.t('alerts.saveFailedTitle'), error?.error?.message || error?.message || this.t('alerts.checkConnectionAndRetry'), 'error');
    } finally { this.savingResourceDetails = false; this.savingResourceKind = null; this.isSavingData = false; }
  }

  private reportResourceCatalog(kind: string): any[] {
    return kind === 'PERSONAL' ? this.employees : kind === 'MATERIAL' ? this.catalogMateriales : this.catalogEquipos;
  }

  reportResourceLabel(kind: string, id: any, fallback = ''): string {
    const item = this.reportResourceCatalog(kind).find(row => String(row.id) === String(id));
    if (item) return kind === 'PERSONAL' ? item.name : item.description;
    if (fallback) return fallback;
    if (!id) return '';
    return kind === 'PERSONAL' ? `Empleado dado de baja (ID ${id})` : `ID: ${id}`;
  }

  reportResourceEditorParams(kind: string, currentValue?: any): any {
    return {
      values: [...this.reportResourceCatalog(kind).map(item => typeof currentValue === 'string' ? String(item.id) : Number(item.id)),
        '__NEW__'],
      formatValue: value => value === '__NEW__' ? '+ Agregar nuevo…' : this.reportResourceLabel(kind, value),
      allowTyping: true, filterList: true, searchType: 'matchAny', highlightMatch: true, valueListMaxHeight: 240
    };
  }

  setReportResourceValue(kind: string, params: any): boolean {
    if (this.signalsService.getClosedReport()() || this.creatingQuickResource) return false;
    if (params.newValue === '__NEW__') {
      queueMicrotask(() => this.createResourceFromGrid(kind as QuickResourceKind | 'PERSONAL', params.api, params.data));
      return false;
    }
    const item = this.reportResourceCatalog(kind).find(row => String(row.id) === String(params.newValue));
    if (!item) return false;
    const rows = kind === 'PERSONAL' ? this.personal : kind === 'MATERIAL' ? this.materiales : this.equipos;
    if (rows.some(row => row !== params.data && String(row.idResource) === String(item.id))) {
      alerts.basicAlert(this.t('alerts.duplicateTitle'), this.t('alerts.resourceAlreadyInReport'), 'warning');
      return false;
    }
    params.data.idResource = Number(item.id);
    params.data.__resourceLabel = kind === 'PERSONAL' ? item.name : item.description;
    if (!params.data.__isNew) params.data.__modified = true;
    this.setResourceDirty(kind, true);
    if (kind === 'PERSONAL') params.data.position = this.resolvePersonnelPosition(item.id);
    this.focusResourceField(kind, params.api, params.data);
    return true;
  }

  private focusResourceField(kind: string, api: any, data: any): void {
    const nextColumn = kind === 'PERSONAL' ? 'position' : 'quantity';
    if (kind === 'PERSONAL' && this.resolvePersonnelPosition(data.idResource)) return;
    setTimeout(() => {
      if (this.quickDestroyRef.destroyed || api.isDestroyed?.()) return;
      api.forEachNode(node => {
        if (node.data === data && node.rowIndex != null) {
          api.ensureIndexVisible(node.rowIndex);
          api.startEditingCell({ rowIndex: node.rowIndex, colKey: nextColumn });
        }
      });
    }, 0);
  }

  private async createResourceFromGrid(kind: QuickResourceKind | 'PERSONAL', api: any, data: any): Promise<void> {
    if (this.creatingQuickResource || this.signalsService.getClosedReport()() || !this.selectedReporteFecha ||
        !this.selectedOt || !['MATERIAL', 'EQUIPMENT', 'PERSONAL'].includes(kind)) return;
    const companyId = Number(this.idcompany), otId = this.selectedOt.id, reportId = this.selectedReporteId;
    this.creatingQuickResource = true;
    try {
      const ref = this.quickModal.open(kind === 'PERSONAL' ? QuickPersonnelCreateComponent : QuickResourceCreateComponent, { centered: true, backdrop: 'static', keyboard: false });
      ref.componentInstance.kind = kind;
      ref.componentInstance.companyId = companyId;
      if (kind === 'PERSONAL') ref.componentInstance.branchId = this.signalsService.getBranchSelectedBySidebar()();
      const result: QuickResourceCreated & { position?: any } = await ref.result;
      if (this.quickDestroyRef.destroyed || Number(this.idcompany) !== companyId) return;
      const item = result.resource;
      if (kind === 'MATERIAL') this.catalogMateriales = [...this.catalogMateriales.filter(row => Number(row.id) !== Number(item.id)), item];
      else if (kind === 'PERSONAL') {
        this.employees = [...this.employees.filter(row => Number(row.id) !== Number(item.id)), item];
        if (result.position) this.employeePositions = [...this.employeePositions.filter(row => Number(row.id) !== Number(result.position.id)), result.position];
      }
      else this.catalogEquipos = [...this.catalogEquipos.filter(row => Number(row.id) !== Number(item.id)), item];
      if (result.units) this.unitsCatalog = result.units;
      const rows = this.resourceRows(kind);
      if (this.selectedOt?.id !== otId || this.selectedReporteId !== reportId || !rows.includes(data) ||
          this.signalsService.getClosedReport()() || api.isDestroyed?.()) return;
      data.idResource = Number(item.id);
      data.__resourceLabel = kind === 'PERSONAL' ? item.name : item.description;
      if (kind === 'PERSONAL') data.position = this.resolvePersonnelPosition(item.id);
      if (!data.__isNew) data.__modified = true;
      this.setResourceDirty(kind, true);
      api.refreshCells({ force: true });
      this.focusResourceField(kind, api, data);
    } catch { /* Cancelar conserva los datos de la fila. */ }
    finally { this.creatingQuickResource = false; }
  }

  // Métodos CRUD para Personal
  addPersonal(resource?: { idResource: any; quantity?: number; position?: string }) {

    if (this.signalsService.getClosedReport()()) return;
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      'Agregar Personal OT',
      'Modulo Proyectos - Ordenes de Trabajo - Personal',
      this.trackingService.getEmail()
    );

    if (!this.selectedOt) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectWorkOrderFirst'), 'error');
      return;
    }

    if (!this.selectedReporteFecha) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectReportDateFirst'), 'error');
      return;
    }

    const tempId = `temp_personal_${this.tempPersonalIdCounter++}`;

    const newPersonal = {
      //id: tempId,
      idOt: parseInt(this.selectedOt.id),
      idProject: this.selectedOt.idProject,
      idReporte: this.selectedReporteId,
      idResource: resource?.idResource ?? null, // Se almacenará el ID del empleado
      position: resource?.position ?? '',
      quantity: resource?.quantity ?? 1,
      start: this.selectedReporteHoraInicio + ':00',
      end: this.selectedReporteHoraTermino + ':00',
      azureUrl: 'NO FILE',
      date: this.selectedReporteFecha,
      typeNote: 'PERSONAL',
      description: 'NOTAS',
      imageazure: 'NO FILE',
      cuadrilla: `Cuadrilla ${this.cuadrillaSelect}`,
      orden: 1,
      __isNew: true
    };

    this.personal = [newPersonal, ...this.personal];
    this.notSavedPersonalChanges = true;

    if (!resource) setTimeout(() => {
      if (this.personalGridApi) {
        this.personalGridApi.startEditingCell({
          rowIndex: 0,
          colKey: 'idResource'
        });
      }
    }, 0);
  }

  addMaterial(resource?: { idResource: any; quantity?: number; position?: string }) {
    if (this.signalsService.getClosedReport()()) return;
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      'Agregar Material OT',
      'Modulo Proyectos - Ordenes de Trabajo - Materiales',
      this.trackingService.getEmail()
    );

    if (!this.selectedOt) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectWorkOrderFirst'), 'error');
      return;
    }

    if (!this.selectedReporteFecha) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectReportDateFirst'), 'error');
      return;
    }

    const tempId = `temp_material_${this.tempPersonalIdCounter++}`;
    const newMaterial = {
      //id: tempId,
      idOt: parseInt(this.selectedOt.id),
      idProject: this.selectedOt.idProject,
      idReporte: this.selectedReporteId,
      idResource: resource?.idResource ?? '', // Inicializar como string vacío para consistencia
      quantity: resource?.quantity ?? 1,
      unidad: '', // Inicializar campo unidad explícitamente
      start: this.selectedReporteHoraInicio + ':00',
      end: this.selectedReporteHoraTermino + ':00',
      date: this.selectedReporteFecha,
      typeNote: 'MATERIAL',
      description: 'Nota',
      orden: 1,
      __isNew: true
    };

    this.materiales = [newMaterial, ...this.materiales];
    this.notSavedMaterialChanges = true;

    if (!resource) setTimeout(() => {
      if (this.materialesGridApi) {
        this.materialesGridApi.startEditingCell({
          rowIndex: 0,
          colKey: 'idResource'
        });
      }
    }, 0);
  }

  addEquipos(resource?: { idResource: any; quantity?: number; position?: string }) {
    if (this.signalsService.getClosedReport()()) return;
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      'Agregar Equipo OT',
      'Modulo Proyectos - Ordenes de Trabajo - Equipos',
      this.trackingService.getEmail()
    );

    if (!this.selectedOt) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectWorkOrderFirst'), 'error');
      return;
    }

    if (!this.selectedReporteFecha) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectReportDateFirst'), 'error');
      return;
    }

    const tempId = `temp_equipo_${this.tempPersonalIdCounter++}`;
    const newEquipo = {
      //id: tempId,
      idOt: parseInt(this.selectedOt.id),
      idProject: this.selectedOt.idProject,
      idReporte: this.selectedReporteId,
      idResource: resource?.idResource ?? null, // Se almacenará el ID del equipo
      position: resource?.position ?? '',
      quantity: resource?.quantity ?? 1,
      start: this.selectedReporteHoraInicio + ':00',
      end: this.selectedReporteHoraTermino + ':00',
      date: this.selectedReporteFecha,
      typeNote: 'EQUIPMENT',
      description: '',
      orden: 1,
      __isNew: true
    };

    this.equipos = [newEquipo, ...this.equipos];
    this.notSavedEquipoChanges = true;

    if (!resource) setTimeout(() => {
      if (this.equiposGridApi) {
        this.equiposGridApi.startEditingCell({
          rowIndex: 0,
          colKey: 'idResource'
        });
      }
    }, 0);
  }

  async savePersonalChanges() { await this.saveReportResources('PERSONAL'); }

  revertPersonal() {
    // Remover elementos nuevos y revertir modificados
    this.obtenerPersonal(this.selectedReporteId, true);
  }

  async deletePersonal() {
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      this.t('alerts.deletePersonnelTitle'),
      'Modulo Proyectos - Ordenes de Trabajo - Personal',
      this.trackingService.getEmail()
    );

    if (!this.personalGridApi) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.gridUnavailable'), 'error');
      return;
    }

    const selectedNodes = this.personalGridApi.getSelectedNodes();
    if (selectedNodes.length === 0) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectPersonnelEntryToDelete'), 'error');
      return;
    }

    const selectedData = selectedNodes[0].data;
    const id = selectedData.id;


    alerts.confirmAlert(
      this.t('alerts.deletePersonnelTitle'),
      this.t('alerts.confirmDeletePersonnel'),
      'warning',
      this.t('alerts.yesDelete')
    ).then((value) => {
      if (value.isConfirmed) {
        if (selectedData.__isNew) {
          this.personal = this.personal.filter(p => p.id !== id);
          this.notSavedPersonalChanges = this.personal.some(p => p.__isNew);
          alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.personnelDeleted'), 'success');
        } else {
          this.logbookService.deleteDataForOt(Number(id)).subscribe({
            next: (response) => {
              this.personal = this.personal.filter(p => p.id !== id);
              alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.personnelDeletedFromServer'), 'success');
            },
            error: (error) => {
              console.error('Error al eliminar personal del servidor:', error);
              let errorMessage = 'Error al eliminar el registro de personal';
              if (error.status === 404) {
                errorMessage = 'El registro ya no existe en el servidor';
              } else if (error.status === 401) {
                errorMessage = 'No autorizado para eliminar este registro';
              }
              alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
            }
          });
        }
      }
    });
  }

  async crearPdfEmbedAutomatico() {
    if (!this.inputData || !this.inputData.id) {
      this.showPdfEmbed = false;
      this.isGeneratingPdfEmbed = false;
      return;
    }

    // Verificar si hay datos en la tabla
    if (!this.gestionarDatos || this.gestionarDatos.length === 0) {
      this.showPdfEmbed = false;
      this.isGeneratingPdfEmbed = false;
      return;
    }

    this.isGeneratingPdfEmbed = true;
    this.showPdfEmbed = false;
    this.pdfUrl = null;
    this.originalUrl = null;

    try {
      const docDefinition = await this.pdfGeneratorService.generatePdfData(
        this.inputData
      );

      this.trackingService.addLog(this.trackingService.getnameComp(), 'Descargó PDF orden de trabajo', 'Proyectos / Órdenes de Trabajo', this.trackingService.getEmail());
      pdfMake.createPdf(docDefinition as any).getBlob((blob) => {
        const url = URL.createObjectURL(blob);
        this.originalUrl = url;
        this.pdfUrl = this.sanitizer.bypassSecurityTrustResourceUrl(pdfPreviewUrl(url));
        this.showPdfEmbed = true;
        this.showPdfPreviewPanel = true;
        this.isGeneratingPdfEmbed = false;
      });
    } catch (error) {
      console.error('Error generando PDF automáticamente:', error);
      this.isGeneratingPdfEmbed = false;
      this.showPdfEmbed = false;
    }
  }

  obtenerMateriales(selectedReporteId: any, discardDrafts = false) {
    // alert('this.branchs'+ this.idBranch)
    this.logbookService.getInfoByReporte(selectedReporteId, "MATERIAL").subscribe(
      (data: any) => {
        if (String(this.selectedReporteId) !== String(selectedReporteId) || this.savingResourceKind === 'MATERIAL' || (!discardDrafts && this.resourceRows('MATERIAL').some(row => row.__isNew || row.__modified || row.__createdPendingId))) return;
        // Procesar los datos del servidor para evitar duplicaciones
        this.materiales = data.data.map((material: any, index: number) => ({
          ...material,
          // Generar ID único si viene con 0 o no tiene ID válido
          id: material.id && material.id !== 0 ? material.id : `server_material_${selectedReporteId}_${index}_${Date.now()}`,
          // Marcar como existente del servidor (no nuevo)
          __isNew: false,
          __modified: false
        }));
        if (discardDrafts) this.setResourceDirty('MATERIAL', false);
      },
      (error) => console.error('Error fetching data:', error)
    );
  }

  obtenerEquipos(selectedReporteId: any, discardDrafts = false) {
    // alert('this.branchs'+ this.idBranch)
    this.logbookService.getInfoByReporte(selectedReporteId, "EQUIPMENT").subscribe(
      (data: any) => {
        if (String(this.selectedReporteId) !== String(selectedReporteId) || this.savingResourceKind === 'EQUIPMENT' || (!discardDrafts && this.resourceRows('EQUIPMENT').some(row => row.__isNew || row.__modified || row.__createdPendingId))) return;
        // Procesar los datos del servidor para evitar duplicaciones
        this.equipos = data.data.map((equipo: any, index: number) => ({
          ...equipo,
          // Generar ID único si viene con 0 o no tiene ID válido
          id: equipo.id && equipo.id !== 0 ? equipo.id : `server_equipo_${selectedReporteId}_${index}_${Date.now()}`,
          // Marcar como existente del servidor (no nuevo)
          __isNew: false,
          __modified: false
        }));
        if (discardDrafts) this.setResourceDirty('EQUIPMENT', false);
      },
      (error) => console.error('Error fetching data:', error)
    );
  }

  obtenerPersonal(selectedReporteId: any, discardDrafts = false) {
    this.logbookService.getInfoByReporte(selectedReporteId, "PERSONAL").subscribe(
      (data: any) => {
        if (String(this.selectedReporteId) !== String(selectedReporteId) || this.savingResourceKind === 'PERSONAL' || (!discardDrafts && this.resourceRows('PERSONAL').some(row => row.__isNew || row.__modified || row.__createdPendingId))) return;
        // Procesar los datos del servidor para evitar duplicaciones
        this.personal = data.data.map((persona: any, index: number) => ({
          ...persona,
          position: this.resolvePersonnelPosition(persona.idResource, persona.position),
          // Generar ID único si viene con 0 o no tiene ID válido
          id: persona.id && persona.id !== 0 ? persona.id : `server_personal_${selectedReporteId}_${index}_${Date.now()}`,
          // Marcar como existente del servidor (no nuevo)
          __isNew: false,
          __modified: false
        }));
        if (discardDrafts) this.setResourceDirty('PERSONAL', false);
        //this.updateExcelService.dataPersonal(this.personal)
      },
      (error) => console.error('Error fetching data:', error)
    );
  }

  obtenerFotografias(selectedReporteId: any) {
    this.logbookService.getInfoByReporte(selectedReporteId, "Photo").subscribe(
      (data: any) => {
        this.fotografias = data.data || [];
      },
      (error) => {
        console.error('Error fetching data:', error);
        this.fotografias = []; // Limpiar en caso de error
      }
    );
  }

  obtenerVideos(selectedReporteId: any) {
    this.logbookService.getInfoByReporte(selectedReporteId, "Video").subscribe(
      (data: any) => {
        this.videos = (data.data || []).map((video: any) => {
          // La URL del video está en el campo 'imageUrl'
          const videoUrl = video.imageUrl || video.videoUrl || video.url || '';

          return {
            ...video,
            url: videoUrl,
            videoUrl: videoUrl
          };
        });
      },
      (error) => {
        console.error('Error fetching data:', error);
        this.videos = []; // Limpiar en caso de error
      }
    );
  }

  obtenerNotas(selectedReporteId: any) {
    this.logbookService.getInfoByReporte(selectedReporteId, "NOTE").subscribe(
      (data: any) => {
        // Procesar los datos del servidor para evitar duplicaciones
        this.notas = (data.data || []).map((nota: any, index: number) => ({
          ...nota,
          // Generar ID único si viene con 0 o no tiene ID válido
          id: nota.id && nota.id !== 0 ? nota.id : `server_nota_${selectedReporteId}_${index}_${Date.now()}`,
          // Marcar como existente del servidor (no nuevo)
          __isNew: false,
          __modified: false
        }));
      },
      (error) => {
        console.error('Error fetching data:', error);
        this.notas = []; // Limpiar en caso de error
      }
    );
  }

  obtenerConcep(selectedReporteId: any) {
    this.logbookService.getInfoByReporte(selectedReporteId, "CONCEPT").subscribe(
      (data: any) => {
        // Procesar los datos del servidor para evitar duplicaciones
        this.conceptos = data.data.map((concepto: any, index: number) => ({
          ...concepto,
          // Generar ID único si viene con 0 o no tiene ID válido
          id: concepto.id && concepto.id !== 0 ? concepto.id : `server_concepto_${selectedReporteId}_${index}_${Date.now()}`,
          // Marcar como existente del servidor (no nuevo)
          __isNew: false,
          __modified: false
        }));
      },
      (error) => console.error('Error fetching data:', error)
    );
  }


  catalogoMateriales() {
    return this.materialsService.getDailyReportMaterials(this.idcompany).subscribe(
      (data: any) => {
        this.catalogMateriales = data;
        if (this.materialesGridApi) {
          this.materialesGridApi.refreshCells();
        }
      },
      (error) => console.error('Error fetching data:', error)
    );
  }

  catalogoEquipo() {
    return this.equipmentService.getEquipment(this.idcompany).subscribe(
      (data: any) => {
        this.catalogEquipos = data;

        // Actualizar el grid de equipos si ya está inicializado
        if (this.equiposGridApi) {
          this.equiposGridApi.refreshCells();

        }
      },
      (error) => console.error('Error fetching data:', error)
    );
  }

  private resolvePersonnelPosition(employeeId: any, fallback: string = ''): string {
    const employee = this.employees.find(item => String(item.id) === String(employeeId));
    const position = employee?.idPosition == null ? null : this.employeePositions.find(
      item => String(item.id) === String(employee.idPosition)
    );
    return position?.description || fallback || '';
  }

  private refreshPersonnelPositions(): void {
    this.personal.forEach(person => {
      person.position = this.resolvePersonnelPosition(person.idResource, person.position);
    });
    this.personalGridApi?.refreshCells({ columns: ['idResource', 'position'], force: true });
  }

  loadEmployeePositions() {
    this.rolesService.getGeneralPosicion(this.idcompany).subscribe(
      (data: any) => {
        this.employeePositions = Array.isArray(data) ? data : [];
        this.refreshPersonnelPositions();
      },
      (error) => {
        this.employeePositions = [];
        this.refreshPersonnelPositions();
        console.error('Error fetching data:', error);
      }
    );

  }

  obtenerUnidades() {
    return this.catalogService.getUnits(this.idcompany).subscribe(
      (data: any) => {
        this.unitsCatalog = data;
      },
      (error) => console.error('Error fetching units:', error)
    );
  }

  obtenerTypeNotes() {
    return this.catalogService.getTypeNote(this.idcompany).subscribe(
      (data: any) => {
        this.typeNotesCatalog = data;
      },
      (error) => console.error('Error fetching type notes:', error)
    );
  }

  obtenerConceptos(projectId?: number): Observable<any> {
    // Usar el projectId pasado como parámetro, o intentar detectar uno
    const targetProjectId = projectId || this.selectedOt?.idProject || this.idProject;

    // Verificar si hay proyecto seleccionado
    if (!targetProjectId) {
      console.warn('No hay proyecto seleccionado, intentando detectar automáticamente...');

      // Intentar detectar proyecto automáticamente desde los datos cargados
      const detectedProject = this.detectProjectFromData();

      if (detectedProject) {
        return this.workprogramsService.getActivities(parseInt(detectedProject.toString())).pipe(
          tap((data: any) => this.processCatalogConceptos(data))
        );
      } else {
        console.warn('⚠️ No se pudo detectar proyecto para cargar conceptos.');
        return EMPTY;
      }
    }

    return this.workprogramsService.getActivities(targetProjectId).pipe(
      tap((data: any) => this.processCatalogConceptos(data)),
      catchError(error => {
        console.error('Error fetching conceptos:', error);
        return EMPTY; // Devolver un observable vacío en caso de error
      })
    );
  }

  private processCatalogConceptos(data: any) {
    this.catalogConcepto = data;

    if (this.conceptosGridApi) {
      this.conceptosGridApi.refreshCells();
    }
  }

  // Método para detectar proyecto automáticamente desde los datos
  private detectProjectFromData(): number | null {
    try {
      // Opción 1: Desde sidebar (señales)
      const sidebarProject = this.signalsService.getProjectSelectedBySidebar()();
      if (sidebarProject && sidebarProject !== 0) {
        return sidebarProject;
      }

      // Opción 2: Desde OT seleccionada (probar diferentes nombres de campo)
      if (this.selectedOt) {
        const otData = this.selectedOt as any;
        const possibleFields = ['projectId', 'idProject', 'project_id', 'idProyecto', 'proyectoId'];

        for (const field of possibleFields) {
          if (otData[field] && otData[field] !== 0) {
            return parseInt(otData[field].toString());
          }
        }
      }

      // Opción 3: Desde cualquier OT en la lista
      if (this.rowData && this.rowData.length > 0) {
        const possibleFields = ['projectId', 'idProject', 'project_id', 'idProyecto', 'proyectoId'];

        for (const field of possibleFields) {
          const firstOtWithProject = this.rowData.find(ot => (ot as any)[field] && (ot as any)[field] !== 0);
          if (firstOtWithProject) {
            const projectId = (firstOtWithProject as any)[field];
            return parseInt(projectId.toString());
          }
        }
      }

      // Opción 4: Desde datos de conceptos existentes (si hay relación con proyecto)
      if (this.conceptos && this.conceptos.length > 0) {
        // Buscar en la lista de proyectos cargada
        if (this.projectsList && this.projectsList.length > 0) {
          // Intentar correlacionar con proyectos disponibles
          const matchedProject = this.projectsList.find(project =>
            // Buscar coincidencias por nombre o algún identificador
            project.name && project.name.includes('CUADR')
          );
          if (matchedProject) {
            return parseInt(matchedProject.id.toString());
          }
        }
      }

      console.warn('No se pudo detectar proyecto automáticamente');
      return null;
    } catch (error) {
      console.error('Error detectando proyecto:', error);
      return null;
    }
  }

  obtenerProyectos() {
    return this.projectsService.getProjectListByCompany(this.idcompany).subscribe(
      (data: any) => {
        this.projectsList = data;
        // Llamar obtenerDatos después de cargar la lista de proyectos
        this.obtenerDatos();
      },
      (error) => console.error('Error fetching projects:', error)
    );
  }

  // Métodos para manejo de columnas ajustables
  loadColumnSizes() {
    const savedSizes = localStorage.getItem('ot-column-sizes');
    if (savedSizes) {
      const sizes = JSON.parse(savedSizes);
      this.leftColumnSize = sizes.left || 8;
      this.rightColumnSize = sizes.right || 4;
    }
  }

  saveColumnSizes() {
    const sizes = {
      left: this.leftColumnSize,
      right: this.rightColumnSize
    };
    localStorage.setItem('ot-column-sizes', JSON.stringify(sizes));
  }

  adjustColumns(leftSize: number) {
    if (leftSize >= 3 && leftSize <= 9) {
      this.leftColumnSize = leftSize;
      this.rightColumnSize = 12 - leftSize;
      this.saveColumnSizes();
    }
  }

  // Métodos para drag resizer
  onResizerMouseDown(event: MouseEvent) {
    event.preventDefault();
    this.isResizing = true;
    this.startX = event.clientX;
    this.startLeftSize = this.leftColumnSize;

    // Obtener el ancho del contenedor
    const container = (event.target as HTMLElement).closest('.row');
    if (container) {
      this.containerWidth = container.clientWidth;
    }

    // Agregar event listeners globales
    document.addEventListener('mousemove', this.onMouseMove.bind(this));
    document.addEventListener('mouseup', this.onMouseUp.bind(this));
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }

  private onMouseMove(event: MouseEvent) {
    if (!this.isResizing) return;

    const deltaX = event.clientX - this.startX;
    const containerWidth = this.containerWidth || 1200; // fallback
    const deltaPercent = (deltaX / containerWidth) * 12; // Bootstrap tiene 12 columnas

    let newLeftSize = Math.round(this.startLeftSize + deltaPercent);

    // Limitar entre 3 y 9 columnas
    newLeftSize = Math.max(3, Math.min(9, newLeftSize));

    this.adjustColumns(newLeftSize);
  }

  private onMouseUp(event: MouseEvent) {
    this.isResizing = false;
    document.removeEventListener('mousemove', this.onMouseMove.bind(this));
    document.removeEventListener('mouseup', this.onMouseUp.bind(this));
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  }

  async deleteMaterial() {
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      this.t('alerts.deleteMaterialTitle'),
      'Modulo Proyectos - Ordenes de Trabajo - Materiales',
      this.trackingService.getEmail()
    );

    if (!this.materialesGridApi) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.gridUnavailable'), 'error');
      return;
    }

    const selectedNodes = this.materialesGridApi.getSelectedNodes();
    if (selectedNodes.length === 0) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectMaterialEntryToDelete'), 'error');
      return;
    }

    const selectedData = selectedNodes[0].data;
    const id = selectedData.id;


    alerts.confirmAlert(
      this.t('alerts.deleteMaterialTitle'),
      this.t('alerts.confirmDeleteMaterial'),
      'warning',
      this.t('alerts.yesDelete')
    ).then((value) => {
      if (value.isConfirmed) {

        if (selectedData.__isNew) {
          this.materiales = this.materiales.filter(m => m.id !== id);
          this.notSavedMaterialChanges = this.materiales.some(m => m.__isNew);
          alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.materialDeleted'), 'success');
        } else {

          this.logbookService.deleteDataForOt(Number(id)).subscribe({
            next: (response) => {
              this.materiales = this.materiales.filter(m => m.id !== id);
              alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.materialDeletedFromServer'), 'success');
            },
            error: (error) => {
              console.error('Error al eliminar material del servidor:', error);
              let errorMessage = 'Error al eliminar el registro de material';
              if (error.status === 404) {
                errorMessage = 'El registro ya no existe en el servidor';
              } else if (error.status === 401) {
                errorMessage = 'No autorizado para eliminar este registro';
              }
              alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
            }
          });
        }
      }
    });
  }

  async deleteEquipo() {
    if (!this.equiposGridApi) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.gridUnavailable'), 'error');
      return;
    }

    const selectedNodes = this.equiposGridApi.getSelectedNodes();
    if (selectedNodes.length === 0) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectEquipmentEntryToDelete'), 'error');
      return;
    }

    const selectedData = selectedNodes[0].data;
    const id = selectedData.id;


    alerts.confirmAlert(
      this.t('alerts.deleteEquipmentTitle'),
      this.t('alerts.confirmDeleteEquipment'),
      'warning',
      this.t('alerts.yesDelete')
    ).then((value) => {
      if (value.isConfirmed) {

        if (selectedData.__isNew) {
          this.equipos = this.equipos.filter(m => m.id !== id);
          this.notSavedEquipoChanges = this.equipos.some(m => m.__isNew);
          alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.equipmentDeleted'), 'success');
        } else {

          this.logbookService.deleteDataForOt(Number(id)).subscribe({
            next: (response) => {
              this.equipos = this.equipos.filter(m => m.id !== id);
              alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.equipmentDeletedFromServer'), 'success');
            },
            error: (error) => {
              console.error('Error al eliminar equipo del servidor:', error);
              let errorMessage = 'Error al eliminar el registro de equipo';
              if (error.status === 404) {
                errorMessage = 'El registro ya no existe en el servidor';
              } else if (error.status === 401) {
                errorMessage = 'No autorizado para eliminar este registro';
              }
              alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
            }
          });
        }
      }
    });
  }

  // -- Métodos para Conceptos --
  addConcepto() {
    if (!this.selectedOt) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectWorkOrderFirst'), 'error');
      return;
    }

    if (!this.selectedReporteFecha) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectReportDateFirst'), 'error');
      return;
    }

    // Calcular el siguiente orden basado en conceptos existentes
    const maxOrden = this.conceptos.length > 0
      ? Math.max(...this.conceptos.map(c => c.orden || 0))
      : 0;

    const newConcepto = {
      idOt: parseInt(this.selectedOt.id),
      idProject: this.selectedOt.idProject,
      idReporte: this.selectedReporteId,
      idResource: null, // Se almacenará el ID del concepto
      position: '',
      quantity: 1.0,
      start: this.selectedReporteHoraInicio + ':00',
      end: this.selectedReporteHoraTermino + ':00',
      date: this.selectedReporteFecha,
      typeNote: 'CONCEPT',
      description: 'SIN DESCRIPCIÓN',
      request: 'DEFAULT_REQUEST', // Campo requerido por backend
      orden: maxOrden + 1,
      validado : 'PAGO',
      __isNew: true
    };

    this.conceptos = [newConcepto, ...this.conceptos];
    this.notSavedConceptoChanges = true;

    setTimeout(() => {
      if (this.conceptosGridApi) {
        //this.conceptosGridApi.setGridOption('rowData', this.conceptos);
        setTimeout(() => {
          this.conceptosGridApi.startEditingCell({
            rowIndex: 0,
            colKey: 'description'
          });
        }, 100);
      }
    }, 0);
  }

  async saveConceptosChanges() {
    if (!(await this.requireSavedReportForDetails())) return;
    const newRows = this.conceptos.filter(row => row.__isNew);
    const modifiedRows = this.conceptos.filter(row => row.__modified && !row.__isNew);
    /*const invalidNewRows = newRows.filter(item => !item.date || !item.supervisor);
    
    if (invalidNewRows.length > 0) {
      alerts.basicAlert(this.t('alerts.addEntryTitle'), this.t('alerts.enterDateAndSupervisorBeforeSaving'), 'error');
      return;
    }*/

    if (newRows.length === 0 && modifiedRows.length === 0) {
      alerts.basicAlert(this.t('alerts.infoTitle'), this.t('alerts.noChangesToSave'), 'info');
      return;
    }

    try {
      const addRequests = newRows.map((row, index) => {
        const cleanedData = this.cleanDataSinDescripcion(row);
        return this.logbookService.addDataForOt(cleanedData).toPromise();
      });

      const updateRequests = modifiedRows.map((row, index) => {
        const cleanedData = this.cleanDataSinDescripcion(row);
        return this.logbookService.updateDataForOt(Number(row.id), cleanedData).toPromise();
      });

      const responses = await Promise.all([...addRequests, ...updateRequests]);

      responses.forEach((response, index) => {

        // Verificar estructura de la respuesta
        if (response && typeof response === 'object') {


          if (response.data) {
          }
        }
      });

      // Verificar si las respuestas son exitosas
      const failedResponses = responses.filter(response =>
        !response ||
        (response.hasOwnProperty('success') && !response.success) ||
        (response.status && response.status >= 400)
      );

      if (failedResponses.length > 0) {
        console.error('Respuestas fallidas:', failedResponses);
        throw new Error(`${failedResponses.length} requests fallaron`);
      }

      alerts.basicAlert(this.t('alerts.dataUpdatedTitle'), this.t('alerts.dataUpdatedSuccessfully'), 'success');
      this.autoUpdatePdf()
      this.notSavedConceptoChanges = false;
      this.conceptos.forEach(item => {
        delete item.__isNew;
        delete item.__modified;
      });

      // Actualizar automáticamente el totalPay del reporte diario
      await this.updateTotalPayAfterConceptos();

      // Recargar datos desde el servidor
      await this.loadDailyReports();

    } catch (error: any) {
      console.error('=== ERROR DETALLADO ===');
      console.error('Error completo:', error);

      // Log específico para errores de validación
      if (error.status === 400 && error.error && error.error.errors) {
        console.error('Errores de validación específicos:', error.error.errors);
      }

      let errorMessage = 'Ocurrió un error al actualizar los datos.';

      if (error.status === 400) {
        errorMessage = 'Datos inválidos. Verifique que todos los campos estén correctos.';

        // Mostrar errores específicos si están disponibles
        if (error.error && error.error.errors) {
          const validationErrors = Object.keys(error.error.errors).map(key =>
            `${key}: ${error.error.errors[key].join(', ')}`
          ).join('\n');
          errorMessage += '\n\nErrores específicos:\n' + validationErrors;
        }
      } else if (error.status === 401) {
        errorMessage = 'No autorizado. Por favor, vuelva a iniciar sesión.';
      } else if (error.status === 403) {
        errorMessage = 'No tiene permisos para realizar esta operación.';
      } else if (error.status === 404) {
        errorMessage = 'Recurso no encontrado. Verifique la URL del servicio.';
      } else if (error.status === 500) {
        errorMessage = 'Error interno del servidor. Contacte al administrador.';
      } else if (error.message) {
        errorMessage = error.message;
      }

      alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
    }
  }

  // Método para actualizar totalPay después de guardar conceptos
  private async updateTotalPayAfterConceptos(): Promise<void> {
    if (!this.selectedReporteId) {
      return;
    }

    try {

      const reporteId = Number(this.selectedReporteId);
      const costResponse = await this.dailyReportService.getReportxCost(reporteId).toPromise();

      if (costResponse && costResponse.total && Array.isArray(costResponse.total) && costResponse.total.length > 0) {
        const calculatedTotal = costResponse.total[0].total;

        // Buscar el reporte actual en el array de reportes diarios
        const currentReport = this.reportesDiarios.find(r => r.id === this.selectedReporteId);
        if (currentReport) {
          // Actualizar el campo paid (que corresponde a totalPay) silenciosamente
          (currentReport as any).paid = calculatedTotal;

          // Actualizar en el servidor - AJUSTADO PARA EL NUEVO ENDPOINT
          const updateData = {
            totalPay: calculatedTotal  // Solo enviar el campo que necesitas
          };

          await this.dailyReportService.updateCostReport(reporteId, updateData).toPromise();

        } else {
          console.warn('⚠️ No se encontró el reporte actual para actualizar totalPay');
        }
      } else {
      }

    } catch (error) {
      console.error('❌ Error al actualizar totalPay:', error);
      // No mostrar error al usuario ya que debe ser silencioso
    }
  }

  revertConceptos() {
    this.obtenerConcep(this.selectedReporteId);
    this.notSavedConceptoChanges = false;
  }

  deleteConcepto() {
    if (!this.conceptosGridApi) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.gridUnavailable'), 'error');
      return;
    }

    const selectedNodes = this.conceptosGridApi.getSelectedNodes();
    if (selectedNodes.length === 0) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectConceptEntryToDelete'), 'error');
      return;
    }

    const selectedData = selectedNodes[0].data;
    const id = selectedData.id;


    alerts.confirmAlert(
      this.t('alerts.deleteConceptTitle'),
      this.t('alerts.confirmDeleteConcept'),
      'warning',
      this.t('alerts.yesDelete')
    ).then((value) => {
      if (value.isConfirmed) {

        if (selectedData.__isNew) {
          this.conceptos = this.conceptos.filter(m => m.id !== id);
          this.notSavedConceptoChanges = this.conceptos.some(m => m.__isNew);
          alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.conceptDeleted'), 'success');
        } else {

          this.logbookService.deleteDataForOt(Number(id)).subscribe({
            next: (response) => {
              this.conceptos = this.conceptos.filter(m => m.id !== id);
              alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.conceptDeletedFromServer'), 'success');
            },
            error: (error) => {
              console.error('Error al eliminar concepto del servidor:', error);
              let errorMessage = 'Error al eliminar el registro de concepto';
              if (error.status === 404) {
                errorMessage = 'El registro ya no existe en el servidor';
              } else if (error.status === 401) {
                errorMessage = 'No autorizado para eliminar este registro';
              }
              alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
            }
          });
        }
      }
    });
  }

  public creatingNoteType = false;

  async addNoteType(note?: any): Promise<void> {
    if (this.creatingNoteType || this.signalsService.getClosedReport()()) return;
    const companyId = this.idcompany;
    const reportId = this.selectedReporteId;
    if (!companyId) {
      alerts.basicAlert(this.t('alerts.companyRequiredTitle'), this.t('alerts.selectCompanyToCreateNoteType'), 'warning');
      return;
    }
    this.notasGridApi?.stopEditing();
    this.creatingNoteType = true;
    try {
      const result = await Swal.fire({
        title: 'Nuevo tipo de nota',
        input: 'text',
        inputLabel: 'Nombre del tipo de nota',
        inputPlaceholder: 'Ej. Reunión, incidente, seguimiento',
        inputAttributes: { maxlength: '100' },
        showCancelButton: true,
        confirmButtonText: 'Guardar tipo',
        cancelButtonText: 'Cancelar',
        showLoaderOnConfirm: true,
        allowOutsideClick: () => !Swal.isLoading(),
        allowEscapeKey: () => !Swal.isLoading(),
        preConfirm: async (value: string) => {
          const name = (value || '').trim();
          if (!name || name.length > 100) {
            Swal.showValidationMessage('Ingrese un nombre de hasta 100 caracteres.');
            return false;
          }
          if (companyId !== this.idcompany || reportId !== this.selectedReporteId || this.signalsService.getClosedReport()()) {
            Swal.showValidationMessage('El reporte o la empresa cambió. Cancele y vuelva a abrir el formulario.');
            return false;
          }
          try {
            let catalog: any[] = [];
            try {
              catalog = await firstValueFrom(this.catalogService.getTypeNote(companyId));
            } catch (catalogError: any) {
              // Warehouse responde 404 cuando aún no hay tipos de nota para esta empresa.
              if (catalogError?.status !== 404) throw catalogError;
            }
            if (catalog.some(item => String(item.description).trim().toLocaleLowerCase() === name.toLocaleLowerCase())) {
              Swal.showValidationMessage('Ya existe un tipo de nota con ese nombre. Selecciónelo en la lista.');
              this.typeNotesCatalog = catalog;
              return false;
            }
            if (companyId !== this.idcompany || reportId !== this.selectedReporteId || this.signalsService.getClosedReport()()) {
              Swal.showValidationMessage('El reporte o la empresa cambió. Cancele y vuelva a abrir el formulario.');
              return false;
            }
            const saved = await firstValueFrom(this.catalogService.addCatalog({
              type: 'TYPENOTE', idCompany: companyId, description: name, active: 1, vigente: true
            }));
            return { id: saved.id, description: name };
          } catch (error: any) {
            console.error('Error al crear tipo de nota:', error);
            const status = error?.status;
            const detail = status === 401 || status === 403
              ? 'No tiene autorización para crear tipos de nota.'
              : status === 0
                ? 'No se pudo conectar con el servicio de Almacén.'
                : `El servicio de Almacén rechazó el alta${status ? ` (HTTP ${status})` : ''}.`;
            Swal.showValidationMessage(`${detail} Intente nuevamente.`);
            return false;
          }
        }
      });
      if (!result.isConfirmed || !result.value || companyId !== this.idcompany) return;
      this.typeNotesCatalog = [...this.typeNotesCatalog, result.value];
      if (note && reportId === this.selectedReporteId && this.notas.includes(note) && !this.signalsService.getClosedReport()()) {
        note.idResource = result.value.id;
        if (!note.__isNew) note.__modified = true;
        this.notSavedNoteChanges = true;
      }
      this.notasGridApi?.refreshCells({ force: true });
    } finally {
      this.creatingNoteType = false;
    }
  }

  // -- Métodos para Notas --
  addNota() {
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      'Agregar Nota OT',
      'Modulo Proyectos - Ordenes de Trabajo - Notas',
      this.trackingService.getEmail()
    );

    if (!this.selectedOt) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectWorkOrderFirst'), 'error');
      return;
    }

    if (!this.selectedReporteFecha) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectReportDateFirst'), 'error');
      return;
    }

    const newNota = {
      idOt: parseInt(this.selectedOt.id),
      idProject: this.selectedOt.idProject,
      idReporte: this.selectedReporteId,
      idResource: '', // Inicializar como string vacío para consistencia
      quantity: 1,
      unidad: '', // Inicializar campo unidad explícitamente
      start: this.selectedReporteHoraInicio + ':00',
      end: this.selectedReporteHoraTermino + ':00',
      date: this.selectedReporteFecha,
      typeNote: 'NOTE',
      orden: 1,
      __isNew: true
    };

    this.notas = [newNota, ...this.notas];
    this.notSavedNoteChanges = true;

    setTimeout(() => {
      if (this.notasGridApi) {
        //this.notasGridApi.setGridOption('rowData', this.notas);
        setTimeout(() => {
          this.notasGridApi.startEditingCell({
            rowIndex: 0,
            colKey: 'idResource'
          });
        }, 100);
      }
    }, 0);
  }

  async saveNotasChanges() {
    this.notasGridApi?.stopEditing();
    if (!(await this.requireSavedReportForDetails())) return;
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      this.t('alerts.saveNoteChangesTitle'),
      'Modulo Proyectos - Ordenes de Trabajo - Notas',
      this.trackingService.getEmail()
    );

    const newRows = this.notas.filter(row => row.__isNew);
    const modifiedRows = this.notas.filter(row => row.__modified && !row.__isNew);
    /*const invalidNewRows = newRows.filter(item => !item.date || !item.supervisor);
    
    if (invalidNewRows.length > 0) {
      alerts.basicAlert(this.t('alerts.addEntryTitle'), this.t('alerts.enterDateAndSupervisorBeforeSaving'), 'error');
      return;
    }*/

    if (newRows.length === 0 && modifiedRows.length === 0) {
      alerts.basicAlert(this.t('alerts.infoTitle'), this.t('alerts.noChangesToSave'), 'info');
      return;
    }

    try {
      const addRequests = newRows.map((row, index) => {

        const cleanedData = this.cleanDataForServer(row);

        return this.logbookService.addDataForOt(cleanedData).toPromise();
      });

      const updateRequests = modifiedRows.map((row, index) => {
        const cleanedData = this.cleanDataForServer(row);
        return this.logbookService.updateDataForOt(Number(row.id), cleanedData).toPromise();
      });


      const responses = await Promise.all([...addRequests, ...updateRequests]);

      responses.forEach((response, index) => {

        // Verificar estructura de la respuesta
        if (response && typeof response === 'object') {

          if (response.data) {
          }
        }
      });

      // Verificar si las respuestas son exitosas
      const failedResponses = responses.filter(response =>
        !response ||
        (response.hasOwnProperty('success') && !response.success) ||
        (response.status && response.status >= 400)
      );

      if (failedResponses.length > 0) {
        console.error('Respuestas fallidas:', failedResponses);
        throw new Error(`${failedResponses.length} requests fallaron`);
      }

      alerts.basicAlert(this.t('alerts.dataUpdatedTitle'), this.t('alerts.dataUpdatedSuccessfully'), 'success');
      this.autoUpdatePdf()
      this.notSavedNoteChanges = false;
      this.notas.forEach(item => {
        delete item.__isNew;
        delete item.__modified;
      });

      // Recargar datos desde el servidor
      await this.loadDailyReports();

    } catch (error: any) {
      console.error('=== ERROR DETALLADO ===');
      console.error('Error completo:', error);

      // Log específico para errores de validación
      if (error.status === 400 && error.error && error.error.errors) {
        console.error('Errores de validación específicos:', error.error.errors);
      }

      let errorMessage = 'Ocurrió un error al actualizar los datos.';

      if (error.status === 400) {
        errorMessage = 'Datos inválidos. Verifique que todos los campos estén correctos.';

        // Mostrar errores específicos si están disponibles
        if (error.error && error.error.errors) {
          const validationErrors = Object.keys(error.error.errors).map(key =>
            `${key}: ${error.error.errors[key].join(', ')}`
          ).join('\n');
          errorMessage += '\n\nErrores específicos:\n' + validationErrors;
        }
      } else if (error.status === 401) {
        errorMessage = 'No autorizado. Por favor, vuelva a iniciar sesión.';
      } else if (error.status === 403) {
        errorMessage = 'No tiene permisos para realizar esta operación.';
      } else if (error.status === 404) {
        errorMessage = 'Recurso no encontrado. Verifique la URL del servicio.';
      } else if (error.status === 500) {
        errorMessage = 'Error interno del servidor. Contacte al administrador.';
      } else if (error.message) {
        errorMessage = error.message;
      }

      alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
    }
  }

  revertNotas() {
    this.obtenerNotas(this.selectedReporteId);
    this.notSavedNoteChanges = false;
  }

  onNotasGridReady(params: any) {
    this.notasGridApi = params.api;
  }

  onCellValueChangedNota(event: any) {
    event.data.__modified = true;
    this.notSavedNoteChanges = true;
  }

  deleteNota() {
    this.trackingService.addLog(
      this.trackingService.getnameComp(),
      this.t('alerts.deleteNoteTitle'),
      'Modulo Proyectos - Ordenes de Trabajo - Notas',
      this.trackingService.getEmail()
    );

    if (!this.notasGridApi) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.gridUnavailable'), 'error');
      return;
    }

    const selectedNodes = this.notasGridApi.getSelectedNodes();
    if (selectedNodes.length === 0) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectNoteEntryToDelete'), 'error');
      return;
    }

    const selectedData = selectedNodes[0].data;
    const id = selectedData.id;


    alerts.confirmAlert(
      this.t('alerts.deleteNoteTitle'),
      this.t('alerts.confirmDeleteNote'),
      'warning',
      this.t('alerts.yesDelete')
    ).then((value) => {
      if (value.isConfirmed) {

        if (selectedData.__isNew) {
          this.notas = this.notas.filter(m => m.id !== id);
          this.notSavedNoteChanges = this.notas.some(m => m.__isNew);

          // Limpiar vista previa del PDF para reflejar cambios
          this.clearPdfPreview();

          alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.noteDeleted'), 'success');
        } else {

          this.logbookService.deleteDataForOt(Number(id)).subscribe({
            next: (response) => {
              this.notas = this.notas.filter(m => m.id !== id);

              // Limpiar vista previa del PDF para reflejar cambios
              this.clearPdfPreview();

              alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.noteDeletedFromServer'), 'success');
            },
            error: (error) => {
              console.error('Error al eliminar nota del servidor:', error);
              let errorMessage = 'Error al eliminar el registro de nota';
              if (error.status === 404) {
                errorMessage = 'El registro ya no existe en el servidor';
              } else if (error.status === 401) {
                errorMessage = 'No autorizado para eliminar este registro';
              }
              alerts.basicAlert(this.t('alerts.errorTitle'), errorMessage, 'error');
            }
          });
        }
      }
    });
  }

  private autoUpdatePdf() {
    // Debounce para evitar múltiples llamadas
    if (this.autoUpdateTimeout) {
      clearTimeout(this.autoUpdateTimeout);
    }

    this.autoUpdateTimeout = setTimeout(() => {
      this.generatePdfPreview();
    }, 500); // Esperar 500ms antes de regenerar
  }

  private autoUpdateTimeout: any;

  ngOnDestroy() {
    // Limpiar el timeout si existe
    if (this.autoUpdateTimeout) {
      clearTimeout(this.autoUpdateTimeout);
    }

    // Limpiar el estado del modal cuando se destruye el componente
    // para evitar que aparezca en otros componentes
    try {
      if (this.modalServiceTable) {
        // Ocultar el modal y limpiar los datos
        this.modalServiceTable.hideModal();
        this.modalServiceTable.updateData(null);
      }
    } catch (error) {
    }

    // Cerrar conexión SignalR al destruir el componente
    this.signalrService.stopConnection();

  }


  openUploadModal() {
    this.showUploadModal = true;
    const modal = new bootstrap.Modal(document.getElementById('optionModal')!);
    modal.show();
  }
  closeUploadModal() {
    this.showUploadModal = false;
    this.selectedFile1 = null;
    this.selectedFile2 = null;
  }


  async onFileSelected(event: Event): Promise<void> {
    this.isUploading = true;
    this.uploadProgress = 0;
    this.uploadPhase = 'uploading';

    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) {
      this.isUploading = false;
      this.uploadPhase = null;
      return;
    }

    const uploadingLabel = this.t('ui.uploading');
    const processingLabel = this.t('alerts.pdfProcessingInProgress');
    alerts.showLoadingWithProgress(uploadingLabel, `${file.name}`, 0);

    try {
      const response: any = await lastValueFrom(
        this.otService.addOtViaPdfMaster(this.idProject, file).pipe(
          tap(evt => {
            if (evt.type === HttpEventType.UploadProgress && evt.total) {
              this.uploadProgress = Math.round((evt.loaded / evt.total) * 100);
              alerts.updateLoadingProgress(uploadingLabel, `${file.name}`, this.uploadProgress);
              if (this.uploadProgress >= 100) {
                this.uploadPhase = 'processing';
                alerts.updateLoadingProgress(uploadingLabel, processingLabel, 100);
              }
            }
          }),
          filter((evt): evt is HttpResponse<any> => evt.type === HttpEventType.Response),
          map(evt => evt.body)
        )
      );

      alerts.closeLoading();

      this.trackingService.addLog(
        this.trackingService.getnameComp(),
        `Upload PDF OT - ${response?.message ?? ''}`,
        'Menu Proyectos Ordenes de Trabajo',
        this.trackingService.getEmail()
      );

      const skippedDetails: Array<{ page: number; sheetNumber: number; reason: string }> = response?.skippedDetails ?? [];

      if (skippedDetails.length > 0) {
        const detalle = skippedDetails
          .map(s => `Hoja ${s.sheetNumber ?? s.page}: ${s.reason}`)
          .join('<br>');

        Swal.fire({
          title: this.t('alerts.pdfProcessedWithIssuesTitle'),
          html: `${response.message}<br><br><b>${this.t('alerts.pdfPagesSkippedWithIssues')}</b><br>${detalle}`,
          icon: 'warning',
          customClass: { container: 'swal-over-modal' }
        });
      } else {
        alerts.basicAlert(
          this.t('alerts.pdfProcessedSuccessfullyTitle'),
          response?.message ?? '',
          'success'
        );
      }

      this.obtenerDatos();
    } catch (error: any) {
      alerts.closeLoading();

      let errorMessage = this.t('alerts.pdfProcessingFailed');
      if (error?.error?.message) {
        errorMessage = error.error.message;
      } else if (error?.message) {
        errorMessage = error.message;
      }

      alert(errorMessage);
    } finally {
      this.isUploading = false;
      this.uploadProgress = 0;
      this.uploadPhase = null;
      // Limpiar el input para permitir seleccionar el mismo archivo nuevamente
      (event.target as HTMLInputElement).value = '';
    }
  }
  triggerFileInput(fileInput: HTMLInputElement) {
    if (!this.hasMultiSelectPermission) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.actionNotPermitted'), 'error');
      return;
    }

    const selectedOTs = this.getSelectedOTs();
    if (selectedOTs.length === 0) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.selectAtLeastOneWorkOrder'), 'error');
      return;
    }

    fileInput.click(); // Abre el selector de archivos
  }
  handleFileChange(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (file) {

      // Aquí puedes manejar el archivo, por ejemplo subirlo, procesarlo, etc.
      // this.uploadService.uploadFile(file, this.getSelectedOTs());
    } else {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.noFileSelected'), 'error');
    }

    input.value = ''; // Limpiar el input por si se quiere seleccionar el mismo archivo de nuevo
  }


  async onFileSelectedExcelExt(event: any): Promise<void> {
    const file: File = event.target.files[0];
    if (!file) {
      return;
    }

    this.isUploadingExcel = true;

    try {
      // Llama al servicio que envía el archivo al backend
      const response = await lastValueFrom(this.otService.addExcelExt(file));

      // El backend devuelve un objeto ProcesadorExcelResult
      if (response.errorMessage) {
        alerts.basicAlert(this.t('alerts.processErrorTitle'), response.errorMessage, 'error');
      } else if (response.archivoBytes && response.nombreArchivo) {
        // Si el backend devuelve un archivo, lo descargamos
        const byteCharacters = atob(response.archivoBytes);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], { type: 'text/plain' });

        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = response.nombreArchivo;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        this.obtenerProyectos();
        alerts.basicAlert(this.t('alerts.processCompletedTitle'), this.t('alerts.processSummaryDownloaded'), 'success');
      } else {
        this.obtenerProyectos();
        alerts.basicAlert(this.t('alerts.processCompletedTitle'), response.resumen || this.t('alerts.fileProcessedSuccessfully'), 'success');
      }
    } catch (error) {
      console.error('Error al subir el archivo Excel:', error);
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.excelProcessingFailed'), 'error');
    } finally {
      this.isUploadingExcel = false;
      this.closeModal();
    }
  }
  async onFileSelectedExcelInt(event: any): Promise<void> {
    const file: File = event.target.files[0];
    if (!file) {
      return;
    }

    this.isUploadingExcel = true;

    try {
      // Llama al servicio que envía el archivo al backend
      const response = await lastValueFrom(this.otService.addExcelInt(file));

      // El backend devuelve un objeto ProcesadorExcelResult
      if (response.errorMessage) {
        alerts.basicAlert(this.t('alerts.processErrorTitle'), response.errorMessage, 'error');
      } else if (response.archivoBytes && response.nombreArchivo) {
        // Si el backend devuelve un archivo, lo descargamos
        const byteCharacters = atob(response.archivoBytes);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], { type: 'text/plain' });

        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = response.nombreArchivo;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        this.obtenerProyectos();
        alerts.basicAlert(this.t('alerts.processCompletedTitle'), this.t('alerts.processSummaryDownloaded'), 'success');
      } else {
        this.obtenerProyectos();
        alerts.basicAlert(this.t('alerts.processCompletedTitle'), response.resumen || this.t('alerts.fileProcessedSuccessfully'), 'success');
      }
    } catch (error) {
      console.error('Error al subir el archivo Excel:', error);
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.excelProcessingFailed'), 'error');
    } finally {
      this.isUploadingExcel = false;
      this.closeModal();
    }
  }
  mostrarDiv(): boolean {
    return this.opcionSeleccionada !== 'cargar-excel-externa' && this.opcionSeleccionada !== 'cargar-excel-interna';
  }


}
