import { Component, inject, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { OtService } from 'app/services/ot.service';
import { TrackingService } from 'app/services/tracking.service';
import { ActivatedRoute, Router } from '@angular/router';
import { SignalsService } from 'app/services/signals.service';
import { CatalogsService } from 'app/services/catalogs.service';
import { AuthService } from 'app/services/auth.service';
import { TimeService } from 'app/services/time.service';
import { alerts } from 'app/helpers/alerts';
import { injectWorkOrderTranslator } from '../work-order-i18n';

export interface OtDetails {
  id: number;
  cuentaHoja: number;
  registerDate: string;
  timeLimit?: string;
  idProject: number;
  otNumber: string;
  assignedTo?: string;
  description: string;
  nameConsumer: string;
  propertyNumber?: string;
  contractNumber?: string;
  phoneConsumer?: string;
  address?: string;
  addressNumber?: string;
  oldAddressNumber?: string;
  neighborhood?: string;
  addressReferences?: string;
  addressCrossings?: string;
  chargePhase?: string;
  cdc?: string;
  hydrometerNumber?: string;
  period?: string;
  lectureWater?: string;
  observations?: string;
  results?: string;
  idCompany?: number;
  closed: boolean;
  closedAt?: string;
  closedApp: boolean;
  active: boolean;
}

@Component({
  selector: 'app-details',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, TranslateModule],
  templateUrl: './details.component.html',
  styleUrl: './details.component.scss'
})
export class DetailsComponent implements OnInit {
  private readonly t = injectWorkOrderTranslator();

  private fb = inject(FormBuilder);
  private otService = inject(OtService);
  private trackingService = inject(TrackingService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private signalsService = inject(SignalsService);
  private catalogService = inject(CatalogsService);
  private authService = inject(AuthService);
  private timeService = inject(TimeService);
  idcompany: number = 0;
  catalogArea: any[] = [];

  public otForm: FormGroup;
  public isEditMode: boolean = false;
  public isLoading: boolean = false;
  public otId: number | null = null;

  datos: OtDetails | null = null;

  constructor() {
    this.otForm = this.createForm();
  }

  ngOnInit() {
    this.idcompany = this.signalsService.getRootSelectedBySidebar()();
    this.obternerArea();
    this.route.params.subscribe(params => {
      if (params['id']) {
        this.otId = +params['id'];
        this.isEditMode = true;
        this.loadOtDetails(this.otId);
      } else {
        this.initializeNewOt();
      }
    });
  }

  obternerArea() {
    return this.catalogService.getPhases(this.idcompany).subscribe(
      (data: any) => {
        this.catalogArea = data
        console.log(this.catalogArea)
      },
      (error) => console.error('Error fetching conceptos:', error))
  }

  private createForm(): FormGroup {
    return this.fb.group({
      cuentaHoja: [{ value: 0, disabled: false }],
      registerDate: [new Date().toISOString().split('T')[0], [Validators.required]],
      idProject: [0, [Validators.required, Validators.min(1)]],
      otNumber: ['', [Validators.required, Validators.maxLength(50)]],
      timeLimit: ['', [Validators.required]],
      assignedTo: ['', [Validators.required, Validators.maxLength(100)]],
      description: ['', [Validators.required, Validators.maxLength(500)]],
      nameConsumer: ['', [Validators.required, Validators.maxLength(100)]],
      propertyNumber: ['', [Validators.maxLength(50)]],
      contractNumber: ['', [Validators.maxLength(50)]],
      phoneConsumer: ['', [Validators.maxLength(50)]],
      address: ['', [Validators.maxLength(200)]],
      addressNumber: ['', [Validators.maxLength(20)]],
      oldAddressNumber: ['', [Validators.maxLength(20)]],
      neighborhood: ['', [Validators.maxLength(100)]],
      addressReferences: ['', [Validators.maxLength(200)]],
      addressCrossings: ['', [Validators.maxLength(200)]],
      chargePhase: ['', [Validators.maxLength(50)]],
      cdc: ['', [Validators.maxLength(50)]],
      hydrometerNumber: ['', [Validators.maxLength(50)]],
      period: ['', [Validators.maxLength(50)]],
      lectureWater: ['', [Validators.maxLength(50)]],
      observations: ['', [Validators.maxLength(1000)]],
      results: ['', [Validators.maxLength(1000)]],
      area: ['', Validators.required],
      closedApp: [false],
      closed: [false],
      active: [true]
    });
  }

  private initializeNewOt() {
    // Obtener el proyecto seleccionado del sidebar
    const selectedProject = this.signalsService.getProjectSelectedBySidebar();

    this.otForm.patchValue({
      registerDate: new Date().toISOString().split('T')[0],
      idProject: selectedProject ? selectedProject() : 0,
      closed: false,
      active: true
    });
  }

  private loadOtDetails(id: number) {
    this.isLoading = true;
    this.otService.getOtDetails(id).subscribe({
      next: (data: any) => {
        const otData = data.data || data;
        console.log('Datos de OT recibidos:', otData);
        this.datos = otData;

        // Verificar autorización del proyecto
        if (!this.checkProjectAuthorization(otData)) {
          this.router.navigate(['/projects/ot/ordenes']);
          return;
        }

        setTimeout(() => {
          this.populateForm(otData);
          this.isLoading = false;
          this.cdr.detectChanges();
        }, 100);

        this.trackingService.addLog(
          this.trackingService.getnameComp(),
          `Cargar Detalle OT ID: ${id}`,
          'Menu Proyectos OT Detalles',
          this.trackingService.getEmail()
        );
      },
      error: (error) => {
        console.error('Error al cargar detalles de OT:', error);
        this.isLoading = false;
        alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.workOrderDetailsLoadFailed'), 'error');
      }
    });
  }

  private populateForm(otData: any) {
    if (!this.otForm || !otData) {
      return;
    }

    // Encontrar la estructura correcta de datos
    let actualData = otData;
    if (Array.isArray(otData) && otData.length > 0) {
      actualData = otData[0];
    } else if (otData && otData.data) {
      actualData = otData.data;
    }

    // Convertir fechas al formato correcto para input date
    let registerDate = '';
    let timeLimit = '';

    try {
      registerDate = actualData.registerDate ?
        new Date(actualData.registerDate).toISOString().split('T')[0] : '';
      timeLimit = actualData.timeLimit ?
        new Date(actualData.timeLimit).toISOString().split('T')[0] : '';
    } catch (error) {
      console.error('Error converting dates:', error);
    }

    // Poblar el formulario usando patchValue
    const formData = {
      cuentaHoja: actualData.cuentaHoja !== undefined ? actualData.cuentaHoja : 0,
      registerDate: registerDate,
      idProject: actualData.idProject !== undefined ? actualData.idProject : 0,
      otNumber: actualData.otNumber !== undefined ? actualData.otNumber : '',
      timeLimit: timeLimit,
      assignedTo: actualData.assignedTo !== undefined ? actualData.assignedTo : '',
      description: actualData.description !== undefined ? actualData.description : '',
      nameConsumer: actualData.nameConsumer !== undefined ? actualData.nameConsumer : '',
      propertyNumber: actualData.propertyNumber !== undefined ? actualData.propertyNumber : '',
      contractNumber: actualData.contractNumber !== undefined ? actualData.contractNumber : '',
      phoneConsumer: actualData.phoneConsumer !== undefined ? actualData.phoneConsumer : '',
      address: actualData.address !== undefined ? actualData.address : '',
      addressNumber: actualData.addressNumber !== undefined ? actualData.addressNumber : '',
      oldAddressNumber: actualData.oldAddressNumber !== undefined ? actualData.oldAddressNumber : '',
      neighborhood: actualData.neighborhood !== undefined ? actualData.neighborhood : '',
      addressReferences: actualData.addressReferences !== undefined ? actualData.addressReferences : '',
      addressCrossings: actualData.addressCrossings !== undefined ? actualData.addressCrossings : '',
      chargePhase: actualData.chargePhase !== undefined ? actualData.chargePhase : '',
      cdc: actualData.cdc !== undefined ? actualData.cdc : '',
      hydrometerNumber: actualData.hydrometerNumber !== undefined ? actualData.hydrometerNumber : '',
      period: actualData.period !== undefined ? actualData.period : '',
      lectureWater: actualData.lectureWater !== undefined ? actualData.lectureWater : '',
      observations: actualData.observations !== undefined ? actualData.observations : '',
      results: actualData.results !== undefined ? actualData.results : '',
      area: actualData.area !== undefined ? actualData.area : '',
      closed: actualData.closed !== undefined ? actualData.closed : false,
      closedApp: actualData.closedApp !== undefined ? actualData.closedApp : false,
      active: actualData.active !== undefined ? actualData.active : true
    };

    this.otForm.patchValue(formData);

    // Si cuentaHoja tiene un valor de la DB, deshabilitar el campo
    if (actualData.cuentaHoja !== undefined && actualData.cuentaHoja > 0) {
      this.otForm.get('cuentaHoja')?.disable();
    }

    this.otForm.updateValueAndValidity();
  }

  async onSubmit() {
    console.log('Form valid:', this.otForm.valid);
    console.log('Form errors:', this.getFormErrors());
    if (this.otForm.valid) {
      this.isLoading = true;
      const formData = await this.prepareFormData();
      console.log(formData)
      if (this.isEditMode && this.otId) {
        this.updateOt(formData);
      } else {
        this.createOt(formData);
      }
    } else {
      this.markFormGroupTouched();
      alerts.basicAlert(this.t('alerts.incompleteFormTitle'), this.t('alerts.completeAllRequiredFields'), 'warning');
    }

  }

  // Método helper para debuggear
  getFormErrors() {
    let formErrors: any = {};
    Object.keys(this.otForm.controls).forEach(key => {
      const controlErrors = this.otForm.get(key)?.errors;
      if (controlErrors) {
        formErrors[key] = controlErrors;
      }
    });
    return formErrors;
  }

  private async prepareFormData(): Promise<OtDetails> {
    const formValue = this.otForm.value;

    // Para nuevas OTs, asegurar que el idProject siempre sea el del signal
    let idProject = formValue.idProject;
    if (!this.isEditMode) {
      const selectedProject = this.signalsService.getProjectSelectedBySidebar();
      idProject = selectedProject ? selectedProject() : 0;
    }

    // Manejar la lógica de closedAt basado en el estado de closed
    let closedAt: string | null = null;
    if (formValue.closed) {
      try {
        // Si se marca como cerrado, obtener la fecha y hora actual del timeService
        const timeData = await firstValueFrom(this.timeService.getTime());
        closedAt = timeData.localTime;
        console.log('Tiempo obtenido del servicio:', timeData);
      } catch (error) {
        console.error('Error obteniendo tiempo del servicio:', error);
        // Fallback a fecha local si el servicio falla
        closedAt = new Date().toISOString();
      }
    }

    // Obtener el valor de cuentaHoja (aunque esté deshabilitado)
    const cuentaHoja = this.otForm.get('cuentaHoja')?.value;

    return {
      id: this.otId || 0,
      cuentaHoja: cuentaHoja || 0,
      registerDate: new Date(formValue.registerDate).toISOString(),
      timeLimit: formValue.timeLimit ? new Date(formValue.timeLimit).toISOString() : '',
      idProject: idProject,
      otNumber: formValue.otNumber,
      assignedTo: formValue.assignedTo,
      description: formValue.description,
      nameConsumer: formValue.nameConsumer,
      propertyNumber: formValue.propertyNumber,
      contractNumber: formValue.contractNumber,
      phoneConsumer: formValue.phoneConsumer,
      address: formValue.address,
      addressNumber: formValue.addressNumber,
      oldAddressNumber: formValue.oldAddressNumber,
      neighborhood: formValue.neighborhood,
      addressReferences: formValue.addressReferences,
      addressCrossings: formValue.addressCrossings,
      chargePhase: formValue.chargePhase,
      cdc: formValue.cdc,
      hydrometerNumber: formValue.hydrometerNumber,
      period: formValue.period,
      lectureWater: formValue.lectureWater,
      observations: formValue.observations,
      results: formValue.results,
      area: formValue.area,
      closed: formValue.closed,
      closedAt: closedAt,
      closedApp: formValue.closedApp,
      active: formValue.active
    } as any;
  }

  private createOt(otData: OtDetails) {
    this.otService.addOt(otData).subscribe({
      next: (response) => {
        this.isLoading = false;
        this.trackingService.addLog(
          this.trackingService.getnameComp(),
          'Crear Nueva OT',
          'Menu Proyectos OT Detalles',
          this.trackingService.getEmail()
        );
        alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.workOrderCreated'), 'success');
        this.router.navigate(['/projects/ot/ordenes']);
      },
      error: (error) => {
        console.error('Error al crear OT:', error);
        this.isLoading = false;
        alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.workOrderCreateFailed'), 'error');
      }
    });
  }

  private updateOt(otData: OtDetails) {
    this.otService.updateOt(this.otId!, otData).subscribe({
      next: (response) => {
        this.isLoading = false;
        this.trackingService.addLog(
          this.trackingService.getnameComp(),
          `Actualizar OT ID: ${this.otId}`,
          'Menu Proyectos OT Detalles',
          this.trackingService.getEmail()
        );
        alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.workOrderUpdated'), 'success');
        this.router.navigate(['/projects/ot/ordenes']);
      },
      error: (error) => {
        console.error('Error al actualizar OT:', error);
        this.isLoading = false;
        alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.workOrderUpdateFailed'), 'error');
      }
    });
  }

  private markFormGroupTouched() {
    Object.keys(this.otForm.controls).forEach(key => {
      this.otForm.get(key)?.markAsTouched();
    });
  }

  isFieldInvalid(fieldName: string): boolean {
    const field = this.otForm.get(fieldName);
    return !!(field && field.invalid && (field.dirty || field.touched));
  }

  getFieldError(fieldName: string): string {
    const field = this.otForm.get(fieldName);
    if (field?.errors) {
      if (field.errors['required']) return this.t('form.requiredField');
      if (field.errors['maxlength']) return this.t('form.maximumCharacters', { count: field.errors['maxlength'].requiredLength });
      if (field.errors['min']) return this.t('form.minimumValue', { value: field.errors['min'].min });
    }
    return '';
  }

  onCancel() {
    if (this.otForm.dirty) {
      alerts.confirmAlert(
        this.t('alerts.confirmCancelTitle'),
        this.t('alerts.confirmCancelUnsavedChanges'),
        'warning',
        this.t('alerts.yesCancel')
      ).then((result) => {
        if (result.isConfirmed) {
          this.router.navigate(['/projects/ot/ordenes']);
        }
      });
    } else {
      this.router.navigate(['/projects/ot/ordenes']);
    }
  }

  onReset() {
    alerts.confirmAlert(
      this.t('alerts.confirmResetTitle'),
      this.t('alerts.confirmResetForm'),
      'warning',
      this.t('alerts.yesReset')
    ).then((result) => {
      if (result.isConfirmed) {
        if (this.isEditMode && this.otId) {
          this.loadOtDetails(this.otId);
        } else {
          this.otForm.reset();
          this.initializeNewOt();
        }
      }
    });
  }

  private checkProjectAuthorization(otData: any): boolean {
    // Si el usuario tiene permisos para ver todas las OTs, verificar por empresa
    if (this.authService.hasDetailedPermission('projects', 'get-all-ot')) {
      console.log('Usuario tiene permisos get-all-ot, verificando por empresa');

      const otCompanyId = otData.idCompany || (Array.isArray(otData) ? otData[0]?.idCompany : otData.data?.idCompany);

      if (!otCompanyId || this.idcompany !== otCompanyId) {
        console.warn(`Empresa no autorizada. Seleccionada: ${this.idcompany}, OT pertenece a: ${otCompanyId}`);
        return false;
      }

      return true;
    }

    // Si no tiene permisos especiales, verificar por proyecto como antes
    const selectedProject = this.signalsService.getProjectSelectedBySidebar();

    if (!selectedProject) {
      console.warn('No hay proyecto seleccionado en el sidebar');
      return false;
    }

    const selectedProjectId = selectedProject();
    const otProjectId = otData.idProject || (Array.isArray(otData) ? otData[0]?.idProject : otData.data?.idProject);

    if (!otProjectId || selectedProjectId !== otProjectId) {
      console.warn(`Proyecto no autorizado. Seleccionado: ${selectedProjectId}, OT pertenece a: ${otProjectId}`);
      return false;
    }

    return true;
  }

  onDelete() {
    if (!this.isEditMode || !this.otId) {
      alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.cannotDeleteUnsavedWorkOrder'), 'error');
      return;
    }

    alerts.confirmAlert(
      this.t('alerts.confirmDeleteTitle'),
      this.t('alerts.confirmDeleteWorkOrder'),
      'warning',
      this.t('alerts.yesDelete')
    ).then((result) => {
      if (result.isConfirmed) {
        this.isLoading = true;
        this.otService.deleteOt(this.otId).subscribe({
          next: (response) => {
            this.isLoading = false;
            this.trackingService.addLog(
              this.trackingService.getnameComp(),
              `Eliminar OT ID: ${this.otId}`,
              'Menu Proyectos OT Detalles',
              this.trackingService.getEmail()
            );
            alerts.basicAlert(this.t('alerts.successTitle'), this.t('alerts.workOrderDeleted'), 'success');
            this.router.navigate(['/projects/ot/ordenes']);
          },
          error: (error) => {
            console.error('Error al eliminar OT:', error);
            this.isLoading = false;
            alerts.basicAlert(this.t('alerts.errorTitle'), this.t('alerts.workOrderDeleteFailed'), 'error');
          }
        });
      }
    });
  }
}
