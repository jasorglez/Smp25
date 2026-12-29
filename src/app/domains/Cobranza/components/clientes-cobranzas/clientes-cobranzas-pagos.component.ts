import { navigateEditableCellOnEnter } from 'app/helpers/ag-grid-enter-navigation';
import { NgbDateAdapter, NgbDateParserFormatter, NgbDatepickerModule, NgbModal, NgbModalRef } from '@ng-bootstrap/ng-bootstrap';
import { LoanInstallmentsDetailComponent } from './loan-installments-detail.component';
import { CobranzaDayFirstDateFormatter, CobranzaIsoDateAdapter } from './cobranza-date-format';
import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, TemplateRef, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CustomersService } from 'app/services/customers.service';
import { alerts } from 'app/helpers/alerts';
import { firstValueFrom } from 'rxjs';
import { AgGridModule } from 'ag-grid-angular';
import { NgSelectModule } from '@ng-select/ng-select';
import { ColDef, GridApi, GridReadyEvent } from 'ag-grid-enterprise';
import { AG_GRID_LOCALE_ES } from 'assets/i18n/ag-grid.locale.es';
import { ButtonCellRendererExpenditureComponent } from 'app/domains/ModAdmon/components/egresos-palacio/button-cell-renderer-expenditure.component';
import { CatalogsService } from 'app/services/catalogs.service';
import { UsersService } from 'app/services/users.service';
import { SignalsService } from 'app/services/signals.service';
import { CajeroTurnoService } from 'app/services/cajero-turno.service';
import { PosTicketService } from 'app/services/pos-ticket.service';
import { PdfPreviewService } from 'app/services/pdf-preview.service';
import { RootService } from 'app/services/root.service';
import { Base64EncodeService } from 'app/services/base64encode.service';
import { ConsecutivosService, ConsecutivoConfig } from 'app/services/consecutivos.service';
import { CobranzaOfflineService } from 'app/services/cobranza-offline.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-clientes-cobranzas-pagos',
  standalone: true,
  imports: [CommonModule, FormsModule, AgGridModule, NgSelectModule, NgbDatepickerModule, ButtonCellRendererExpenditureComponent],
  providers: [
    { provide: NgbDateAdapter, useClass: CobranzaIsoDateAdapter },
    { provide: NgbDateParserFormatter, useClass: CobranzaDayFirstDateFormatter },
  ],
  styles: [`
    ::ng-deep .cobranza-loan-datepicker { z-index: 1100 !important; }
    .cobranza-quick-capture { font-size: 0.72rem; }
    .cobranza-quick-capture th, .cobranza-quick-capture td { padding: 0.15rem 0.3rem; vertical-align: middle; }
    .cobranza-quick-capture .form-control { font-size: 0.72rem; padding: 0.1rem 0.3rem; min-height: 22px; height: 22px; }
    .cobranza-quick-capture .form-check-input { width: 1rem; height: 1rem; }
    .cobranza-abonos-list { max-height: 420px; overflow-y: auto; font-size: 0.72rem; }
    .cobranza-abonos-list span.d-block { padding-top: 0.2rem !important; padding-bottom: 0.2rem !important; }
    .cobranza-abonos-list .btn-link { font-size: 0.72rem; }
    .cobranza-abonos-list .bi { font-size: 0.8rem; }
    :host ::ng-deep .ag-cell-focus { background-color: #fff3a3 !important; }
    .cobranza-loan-filter { width: 132px; min-width: 132px; }
    @media (max-width: 767.98px) { .cobranza-toolbar > div:first-child { width: 100%; } .cobranza-toolbar { align-items: flex-start !important; } }
    :host ::ng-deep ng-select.cobranza-select {
      font-size: 0.75rem;
    }
    :host ::ng-deep ng-select.cobranza-select .ng-select-container {
      color: #174d80;
      background-color: #edf6ff;
      border: 1px solid #8ab8e4;
      border-radius: 0.5rem;
      min-height: 31px;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    :host ::ng-deep ng-select.cobranza-select.ng-select-focused .ng-select-container {
      border-color: #397fbe;
      box-shadow: 0 0 0 0.2rem rgba(57, 127, 190, 0.18);
    }
    :host ::ng-deep ng-select.cobranza-select .ng-arrow-wrapper .ng-arrow { border-color: #397fbe transparent transparent; }
    ::ng-deep .ng-dropdown-panel.cobranza-select {
      z-index: 1080;
      overflow: hidden;
      border: 1px solid #8ab8e4;
      border-radius: 0.5rem;
      box-shadow: 0 6px 18px rgba(28, 79, 130, 0.18);
      background: #f4f9ff;
      font-size: 0.75rem;
    }
    ::ng-deep .ng-dropdown-panel.cobranza-select .ng-option {
      padding: 7px 10px;
      color: #174d80;
      background: #f4f9ff;
    }
    ::ng-deep .ng-dropdown-panel.cobranza-select .ng-option.ng-option-marked,
    ::ng-deep .ng-dropdown-panel.cobranza-select .ng-option.ng-option-selected {
      color: #0c4172;
      background: #d9ecff;
    }
  `],
  template: `
    <section class="p-3 border-top bg-light" [attr.aria-busy]="saving">
      <div class="d-flex align-items-center gap-2 flex-wrap mb-3 cobranza-toolbar">
        <div class="d-flex align-items-center gap-2 me-auto">
          <strong class="text-nowrap">Préstamos — {{ customer?.nameContact || customer?.company }}</strong>
          <span class="badge bg-success text-nowrap">Abonado: {{ totalPaid | currency:'MXN' }}</span>
          <small class="text-muted text-nowrap"><i class="bi bi-arrow-repeat"></i> Actualización automática</small>
        </div>
        <label class="small mb-0 d-flex align-items-center gap-2 text-nowrap">Estado
          <select class="form-select form-select-sm cobranza-loan-filter" [(ngModel)]="loanFilter" (ngModelChange)="applyLoanFilter()" [disabled]="saving || hasPendingEdits">
            <option value="ALL">Todos</option><option value="BALANCE">Con saldo</option><option value="OVERDUE">Con atraso</option><option value="PAID">Liquidados</option>
          </select>
        </label>
        <label class="form-check-label small text-nowrap d-flex align-items-center"><input class="form-check-input me-2 mt-0" type="checkbox" [(ngModel)]="autoShowInstallments" (ngModelChange)="setAutomaticDetails()" [disabled]="saving || hasPendingEdits">Mostrar cuotas</label>
        <span class="small text-muted text-nowrap">{{ visibleLoans.length }}/{{ loans.length }} préstamos</span>
        <button class="btn btn-sm btn-primary text-nowrap" (click)="beginNewLoan()" [disabled]="reservingLoanFolio || saving || hasPendingEdits"><i class="bi" [class.bi-plus-lg]="!reservingLoanFolio" [class.bi-hourglass-split]="reservingLoanFolio"></i> {{ reservingLoanFolio ? 'Preparando folio…' : 'Nuevo préstamo' }}</button>
      </div>
      <div *ngIf="loading" class="small text-muted mb-2" role="status">Actualizando préstamos…</div>
      <div *ngIf="unassignedLoanCount" class="alert alert-warning py-2 mb-2 small" role="status">{{ unassignedLoanCount }} préstamo(s) sin cobrador. Abre cada préstamo y selecciona su cobrador para que aparezca en la app.</div>
      <ag-grid-angular class="ag-theme-quartz d-block" style="width:100%;height:650px"
        [rowData]="visibleLoans" [columnDefs]="loanColumns" [defaultColDef]="defaultColDef" [localeText]="AG_GRID_LOCALE_ES"
        [getRowId]="rowId" [masterDetail]="true" [detailRowAutoHeight]="true" [isRowMaster]="isRowMaster"
        [detailCellRenderer]="loanDetailRenderer" [detailCellRendererParams]="loanDetailParams"
        (gridReady)="onLoanGridReady($event)" (firstDataRendered)="restoreExpandedLoans()" (rowDataUpdated)="restoreExpandedLoans()"
        (rowGroupOpened)="onLoanExpansion($event)" (cellDoubleClicked)="editLoanFromGrid($event)" [overlayNoRowsTemplate]="noLoansMessage">
      </ag-grid-angular>
      <ng-template #installmentsTemplate let-loan>
        <div class="p-2 bg-light">
          <div class="d-flex align-items-center flex-wrap gap-2"><span class="badge" [class.bg-success]="loanBalance(loan) <= 0" [class.bg-warning]="loanBalance(loan) > 0">Saldo {{ loanBalance(loan) | currency:'MXN' }}</span>

            <ng-container>
            <button class="btn btn-sm" [class.btn-warning]="isScheduleEditing(loan)" [class.btn-outline-primary]="!isScheduleEditing(loan)" (click)="toggleScheduleEditing(loan)" [disabled]="saving || isQuickCapture(loan)"><i class="bi" [class.bi-calendar2-check]="isScheduleEditing(loan)" [class.bi-calendar2-date]="!isScheduleEditing(loan)"></i> {{ isScheduleEditing(loan) ? 'Dejar de editar fechas' : 'Modificar fechas' }}</button>
            <button class="btn btn-sm" [class.btn-warning]="isQuickCapture(loan)" [class.btn-outline-success]="!isQuickCapture(loan)" (click)="toggleQuickCapture(loan)" [disabled]="saving || isScheduleEditing(loan)" title="Captura varias fechas de pago a la vez, sin abrir el formulario de cada abono"><i class="bi" [class.bi-table]="isQuickCapture(loan)" [class.bi-lightning-charge]="!isQuickCapture(loan)"></i> {{ isQuickCapture(loan) ? 'Cerrar captura rápida' : 'Captura rápida' }}</button>
            <button class="btn btn-sm btn-outline-danger" (click)="generatePromissoryNote(loan)" [disabled]="saving" title="Ver pagaré PDF"><i class="bi bi-file-earmark-pdf"></i> PDF</button>
            <button class="btn btn-sm btn-primary position-relative" (click)="saveSchedule(loan)" [disabled]="saving || (!hasChanges(loan) && !hasActiveEditor(loan))"><i class="bi bi-floppy"></i> Guardar<span *ngIf="hasChanges(loan)" class="position-absolute top-0 start-100 translate-middle p-2 bg-danger border border-light rounded-circle"></span></button>
            <button class="btn btn-sm btn-warning" (click)="revertChanges(loan)" [disabled]="saving || !hasChanges(loan)"><i class="bi bi-arrow-clockwise"></i> Deshacer</button>
            <button class="btn btn-sm btn-outline-danger ms-auto" (click)="deactivateLoan(loan)" [disabled]="saving" title="Dar de baja este préstamo (cliente inlocalizable, ya no se va a cobrar)"><i class="bi bi-slash-circle"></i> Dar de baja</button>
            </ng-container>
          </div>
        </div>
        <div class="p-2" *ngIf="isQuickCapture(loan); else normalInstallmentGrid">
          <div class="alert alert-success py-2 mb-2 small"><i class="bi bi-info-circle me-1"></i>Escribe fecha y monto solo en las cuotas que ya se pagaron (como al tachar la tarjeta de papel). Las filas en blanco se ignoran al guardar.</div>
          <div class="table-responsive cobranza-quick-capture" style="max-height:78vh">
            <table class="table table-sm table-bordered bg-white mb-0">
              <thead class="table-light"><tr><th>✓</th><th>No.</th><th>Fecha programada</th><th>Fecha de pago</th><th>Monto</th></tr></thead>
              <tbody>
                <tr *ngFor="let row of quickCaptureRows(loan)">
                  <td class="text-center"><input class="form-check-input" type="checkbox" [(ngModel)]="row.__quickInclude" [disabled]="saving" title="Incluir este pago al guardar"></td>
                  <td>{{ row.numeroCuota }}</td>
                  <td>{{ row.fechaProgramada | date:'dd/MM/yyyy' }}</td>
                  <td style="min-width:135px"><div class="input-group input-group-sm"><input class="form-control" placeholder="dd/mm/aaaa" ngbDatepicker container="body" datepickerClass="cobranza-loan-datepicker" #quickDatePicker="ngbDatepicker" [(ngModel)]="row.__quickFecha" (click)="quickDatePicker.open()" [disabled]="saving" readonly><button type="button" class="btn btn-outline-secondary" aria-label="Elegir fecha de pago" (click)="quickDatePicker.toggle()" [disabled]="saving"><i class="bi bi-calendar3"></i></button></div></td>
                  <td><input class="form-control form-control-sm" type="number" min="0.01" step="0.01" [(ngModel)]="row.__quickMonto" [disabled]="saving" placeholder="0.00"></td>
                </tr>
                <tr *ngIf="!quickCaptureRows(loan).length"><td colspan="5" class="text-center text-muted">Esta letra ya no tiene cuotas pendientes.</td></tr>
              </tbody>
            </table>
          </div>
          <div class="d-flex justify-content-end gap-2 mt-2">
            <button class="btn btn-sm btn-outline-secondary" (click)="discardQuickCapture(loan)" [disabled]="saving">Limpiar</button>
            <button class="btn btn-sm btn-success" (click)="saveQuickCapture(loan)" [disabled]="saving || !quickCaptureDirtyCount(loan)"><i class="bi bi-floppy me-1"></i>{{ saving ? 'Guardando…' : 'Guardar abonos (' + quickCaptureDirtyCount(loan) + ')' }}</button>
          </div>
        </div>
        <ng-template #normalInstallmentGrid>
        <div class="p-2">
          <ng-container>
          <div *ngIf="isScheduleEditing(loan)" class="alert alert-warning py-2 mb-2 small"><i class="bi bi-info-circle me-1"></i>Haz clic en una fecha programada para cambiarla. El calendario permanecerá abierto mientras eliges el día. Después selecciona <strong>Guardar</strong> para aplicar los cambios o <strong>Deshacer</strong> para restaurarlos.</div>
          <ag-grid-angular class="ag-theme-quartz small-text-ag-grid d-block" style="width:100%;height:320px" [rowData]="loan.cuotas" [getRowId]="rowId" [columnDefs]="installmentColumns" [defaultColDef]="defaultColDef" [localeText]="AG_GRID_LOCALE_ES" [rowSelection]="'single'" [singleClickEdit]="isScheduleEditing(loan)" [stopEditingWhenCellsLoseFocus]="false" (gridReady)="onInstallmentGridReady($event, loan)" (gridPreDestroyed)="onInstallmentGridDestroyed($event, loan)" (cellValueChanged)="onDateChanged($event)" (cellKeyDown)="navigateEditableCellOnEnter($event)"></ag-grid-angular>
          </ng-container>

        </div>
        </ng-template>
      </ng-template>
      <ng-template #newLoanTemplate>
        <div class="modal-header"><h5 class="modal-title fs-6"><i class="bi bi-cash-stack me-2"></i>{{ loanEditId ? 'Editar préstamo' : 'Nuevo préstamo' }} <small class="fw-normal text-muted">· {{ customer?.nameContact || customer?.company }}</small></h5><button type="button" class="btn-close" aria-label="Cerrar" (click)="closeLoanModal()" [disabled]="saving"></button></div>
      <div class="modal-body">
        <div *ngIf="modalLoanHasPayments" class="alert alert-info py-2 mb-2 small" role="status">
          <i class="bi bi-info-circle-fill me-1"></i>
          Este préstamo ya tiene abonos registrados. Para conservar el historial y los saldos, no se pueden cambiar el monto, el interés, el plazo ni las fechas. Puedes actualizar el cobrador, el consecutivo de nota de venta y el comentario.
        </div>
        <div class="row g-2 align-items-end">
          <div class="col-md-6"><label class="form-label small">Cobrador de este préstamo <span class="text-danger">*</span></label><ng-select class="cobranza-select" [(ngModel)]="loanForm.idUsuarioCobrador" [clearable]="false" [searchable]="true" appendTo="body" placeholder="Selecciona un cobrador" notFoundText="Sin cobradores"><ng-option *ngFor="let user of users" [value]="user.id">{{ user.displayName || user.usersmall || user.email || ('Usuario ' + user.id) }}</ng-option></ng-select></div>
          <div class="col-md-4"><label class="form-label small">Consecutivo de nota de venta</label><input class="form-control form-control-sm" type="text" maxlength="50" [(ngModel)]="loanForm.numeroNotaVenta" placeholder="Ej. 000123" required></div>
          <div class="col-md-4"><label class="form-label small">Monto del préstamo</label><input class="form-control form-control-sm" type="number" min="0.01" step="0.01" [ngModel]="loanForm.montoTotal" (ngModelChange)="onLoanCapitalChange($event)" [disabled]="modalLoanHasPayments"></div>
          <div class="col-md-4"><label class="form-label small">{{ loanForm.frecuenciaPago === 'DIARIO' ? 'Días de pago' : 'Número de pagos' }}</label><input class="form-control form-control-sm" type="number" min="1" step="1" [(ngModel)]="loanForm.numeroCuotas" (ngModelChange)="resetPreviewSchedule()" [disabled]="modalLoanHasPayments"></div>
          <div class="col-md-4"><label class="form-label small">Periodo</label><select class="form-select form-select-sm" [(ngModel)]="loanForm.frecuenciaPago" (ngModelChange)="resetPreviewSchedule()" [disabled]="modalLoanHasPayments"><option value="DIARIO">Diario</option><option value="SEMANAL">Semanal</option><option value="QUINCENAL">Quincenal</option><option value="MENSUAL">Mensual</option></select></div>
          <div class="col-12"><small class="text-muted"><i class="bi bi-info-circle me-1"></i>Las fechas de pago omiten automáticamente los domingos.</small></div>
          <div class="col-md-4"><label class="form-label small">Interés (%)</label><select class="form-select form-select-sm" [ngModel]="loanForm.porcentajeInteres" (ngModelChange)="onLoanInterestPercentageChange($event)" [disabled]="modalLoanHasPayments"><option *ngFor="let rate of loanInterestRateOptionsForForm" [ngValue]="rate">{{ rate }}%</option></select></div>
          <div class="col-md-4"><label class="form-label small">Interés total calculado</label><input class="form-control form-control-sm" type="number" min="0" step="0.01" [ngModel]="loanForm.montoInteresTotal" (ngModelChange)="onLoanInterestTotalChange($event)" [disabled]="modalLoanHasPayments"></div>
          <div class="col-md-6"><label class="form-label small">Fecha del préstamo</label><div class="input-group input-group-sm"><input class="form-control" placeholder="dd/mm/aaaa" ngbDatepicker container="body" datepickerClass="cobranza-loan-datepicker" #loanStartPicker="ngbDatepicker" [(ngModel)]="loanForm.fechaInicio" (ngModelChange)="onLoanStartDateChange()" (click)="loanStartPicker.open()" [disabled]="modalLoanHasPayments" readonly><button type="button" class="btn btn-outline-secondary" aria-label="Elegir fecha del préstamo" (click)="loanStartPicker.toggle()" [disabled]="modalLoanHasPayments"><i class="bi bi-calendar3"></i></button></div></div>
          <div class="col-md-6"><label class="form-label small">Primer pago</label><div class="input-group input-group-sm"><input class="form-control" placeholder="dd/mm/aaaa" ngbDatepicker container="body" datepickerClass="cobranza-loan-datepicker" #firstPaymentPicker="ngbDatepicker" [(ngModel)]="loanForm.fechaPrimerPago" (ngModelChange)="resetPreviewSchedule()" (click)="firstPaymentPicker.open()" [disabled]="modalLoanHasPayments" readonly><button type="button" class="btn btn-outline-secondary" aria-label="Elegir fecha del primer pago" (click)="firstPaymentPicker.toggle()" [disabled]="modalLoanHasPayments"><i class="bi bi-calendar3"></i></button></div></div>
          <div class="col-12"><label class="form-label small">Comentario</label><input class="form-control form-control-sm" maxlength="500" [(ngModel)]="loanForm.comentario"></div>
          <div class="col-12" *ngIf="loanPreviewRows.length">
            <div class="small mb-2">Capital: <strong>{{ money(loanCapital) }}</strong> · Interés total: <strong>{{ money(loanInterestTotal) }}</strong> ({{ loanInterestPercentage | number:'1.0-2' }}%) · Total a pagar: <strong>{{ money(loanCapital + loanInterestTotal) }}</strong></div>
            <div *ngIf="!loanEditId" class="small text-muted mb-2">Puedes ajustar cada fecha entre el inicio del préstamo y el término {{ loanScheduleTermDate | date:'dd/MM/yyyy' }}. Las fechas deben conservar su orden.</div>
            <div class="table-responsive" style="max-height:220px"><table class="table table-sm table-bordered bg-white mb-0"><thead class="table-light"><tr><th>Pago</th><th>Fecha</th><th>Capital</th><th>Interés</th><th>Total</th></tr></thead><tbody><tr *ngFor="let row of loanPreviewRows; trackBy: trackLoanPreviewRow"><td>{{ row.numero }}</td><td><div *ngIf="!loanEditId; else readOnlyPreviewDate" class="input-group input-group-sm" style="min-width:155px"><input class="form-control" placeholder="dd/mm/aaaa" ngbDatepicker container="body" datepickerClass="cobranza-loan-datepicker" #paymentDatePicker="ngbDatepicker" [ngModel]="row.fecha" (ngModelChange)="changeLoanPreviewDate(row.numero, $event)" (click)="paymentDatePicker.open()" [disabled]="saving" [attr.aria-label]="'Fecha del pago ' + row.numero" readonly><button type="button" class="btn btn-outline-secondary" [attr.aria-label]="'Elegir fecha del pago ' + row.numero" (click)="paymentDatePicker.toggle()" [disabled]="saving"><i class="bi bi-calendar3"></i></button></div><ng-template #readOnlyPreviewDate>{{ row.fecha | date:'dd/MM/yyyy' }}</ng-template></td><td>{{ row.capital | currency:'MXN' }}</td><td>{{ row.interes | currency:'MXN' }}</td><td>{{ row.total | currency:'MXN' }}</td></tr></tbody></table></div>
          </div>
          <div class="col-12 d-flex justify-content-end gap-2 mt-2"><button class="btn btn-sm btn-outline-secondary" (click)="closeLoanModal()" [disabled]="saving">Cancelar</button><button class="btn btn-sm btn-success" (click)="loanEditId ? updateLoanFromModal() : createLoan()" [disabled]="saving"><i class="bi bi-floppy"></i> {{ loanEditId ? 'Guardar cambios' : 'Crear préstamo y calendario' }}</button></div>
        </div>
      </div>

      </ng-template>
      <ng-template #paymentTemplate>
        <div class="modal-header"><h5 class="modal-title fs-6"><i class="bi bi-receipt-cutoff me-2"></i>{{ paymentEditId ? 'Editar abono' : 'Registrar abono' }} <small class="fw-normal text-muted" *ngIf="selectedLoan as loan">· Préstamo #{{ loan.id }}</small></h5><button type="button" class="btn-close" aria-label="Cerrar" (click)="cancelPayment()" [disabled]="saving"></button></div>
        <div class="modal-body" *ngIf="selectedLoan as loan"><div *ngIf="selectedInstallment as installment"><div class="small text-muted mb-2">{{ customer?.nameContact || customer?.company }} · Cuota {{ installment.numeroCuota }} · Saldo {{ loanBalance(loan) | currency:'MXN' }}</div><div class="row g-2 align-items-end">
              <div class="col-md-4"><label class="form-label small">Fecha recibida</label><div class="input-group input-group-sm"><input class="form-control" placeholder="dd/mm/aaaa" ngbDatepicker container="body" datepickerClass="cobranza-loan-datepicker" #abonoFechaPicker="ngbDatepicker" [(ngModel)]="abonoForm.fechaPago" (click)="abonoFechaPicker.open()" readonly><button type="button" class="btn btn-outline-secondary" aria-label="Elegir fecha recibida" (click)="abonoFechaPicker.toggle()"><i class="bi bi-calendar3"></i></button></div></div>
              <div class="col-md-4"><label class="form-label small">Monto recibido (saldo préstamo: {{ loanBalance(loan) | currency:'MXN' }})</label><div class="input-group input-group-sm"><input ngbAutofocus class="form-control" type="number" min="0.01" step="0.01" [(ngModel)]="abonoForm.monto"><button type="button" class="btn btn-outline-secondary" title="Llenar con el saldo total del préstamo" (click)="abonoForm.monto = loanBalance(loan)"><i class="bi bi-cash-coin"></i> Liquidar</button></div></div>
              <div class="col-md-4"><label class="form-label small" [for]="'cobranza-tipo-' + installment.id">Tipo de pago <button type="button" class="btn btn-link btn-sm p-0" (click)="addPaymentType()" [disabled]="savingPaymentType" title="Agregar tipo de pago"><i class="bi bi-plus-circle"></i></button></label><ng-select class="cobranza-select" [labelForId]="'cobranza-tipo-' + installment.id" [(ngModel)]="abonoForm.idTipoPago" [clearable]="false" [searchable]="false" appendTo="body" placeholder="Seleccionar" notFoundText="Sin tipos de pago"><ng-option *ngFor="let type of paymentTypes" [value]="type.id">{{ type.description }}</ng-option></ng-select></div>
              <div class="col-md-6"><label class="form-label small" [for]="'cobranza-responsable-' + installment.id">Responsable del cobro</label><ng-select class="cobranza-select" [labelForId]="'cobranza-responsable-' + installment.id" [(ngModel)]="abonoForm.idUsuarioCobrador" [clearable]="true" [searchable]="true" appendTo="body" placeholder="Sin asignar" notFoundText="Sin usuarios"><ng-option *ngFor="let user of users" [value]="user.id">{{ user.displayName || user.usersmall || user.email || ('Usuario ' + user.id) }}</ng-option></ng-select></div>
              <div class="col-md-6"><label class="form-label small" [for]="'cobranza-origen-' + installment.id">Recibido en</label><ng-select class="cobranza-select" [labelForId]="'cobranza-origen-' + installment.id" [(ngModel)]="abonoForm.origenCobro" (change)="onPaymentOriginChange()" [clearable]="false" [searchable]="false" appendTo="body"><ng-option value="DOMICILIO">Domicilio del cliente</ng-option><ng-option value="NEGOCIO">Caja del negocio</ng-option></ng-select></div>
              <div class="col-md-3" *ngIf="abonoForm.origenCobro === 'NEGOCIO' && openCashTurns.length === 1"><label class="form-label small">Caja asignada automáticamente</label><div class="form-control form-control-sm bg-light"><i class="bi bi-check-circle-fill text-success me-1"></i>Caja {{ openCashTurns[0].idCashRegister }} · {{ openCashTurns[0].fechaInicio | date:'shortTime' }}</div></div>
              <div class="col-md-3" *ngIf="abonoForm.origenCobro === 'NEGOCIO' && openCashTurns.length > 1"><label class="form-label small" [for]="'cobranza-turno-' + installment.id">Selecciona la caja abierta</label><ng-select class="cobranza-select" [labelForId]="'cobranza-turno-' + installment.id" [(ngModel)]="abonoForm.idCajeroTurno" [clearable]="false" [searchable]="false" appendTo="body" placeholder="Seleccionar caja abierta" notFoundText="Sin cajas abiertas"><ng-option *ngFor="let turn of openCashTurns" [value]="turn.id">Caja {{ turn.idCashRegister }} · {{ turn.fechaInicio | date:'shortTime' }}</ng-option></ng-select></div>
              <div class="col-md-3" *ngIf="abonoForm.origenCobro === 'NEGOCIO' && !openCashTurns.length"><label class="form-label small">Caja abierta</label><div class="form-control form-control-sm text-danger">No tienes cajas abiertas</div></div>
              <div class="col-md-2"><label class="form-label small">Comentario</label><input class="form-control form-control-sm" maxlength="500" [(ngModel)]="abonoForm.comentario"></div>
              <div class="col-md-6"><button class="btn btn-success w-100" (click)="paymentEditId ? updatePayment(installment) : recordPayment(installment)" [disabled]="saving || loading || (!paymentEditId && loanBalance(loan) <= 0)"><i class="bi bi-floppy me-1"></i>{{ saving ? 'Guardando…' : (paymentEditId ? 'Guardar cambios' : 'Guardar abono') }}</button></div>
            </div><div *ngIf="activePayments(installment).length" class="mt-2 pt-2 border-top"><div class="small fw-semibold text-primary mb-1">Abonos registrados</div><div class="cobranza-abonos-list"><span *ngFor="let payment of activePayments(installment)" class="d-block border-bottom py-1" (dblclick)="editPayment(payment, installment, loan)" title="Doble clic para editar">{{ payment.fechaPago | date:'dd/MM/yyyy' }} — {{ payment.monto | currency:'MXN' }}<button class="btn btn-link btn-sm p-0 ms-2" (click)="editPayment(payment, installment, loan)" [disabled]="saving" title="Editar fecha, monto u otros datos de este abono"><i class="bi bi-pencil-square"></i></button><button class="btn btn-link btn-sm text-danger p-0 ms-1" (click)="deactivatePayment(payment)" [disabled]="saving" title="Quitar abono"><i class="bi bi-x-circle"></i></button><span *ngIf="payment.comentario"> ({{ payment.comentario }})</span></span></div></div></div></div>      </ng-template>

      <div *ngIf="!loading && !loans.length" class="text-center text-muted py-3">Sin préstamos registrados. Usa “Nuevo préstamo” para definir la frecuencia y el número de pagos.</div>
    </section>
  `
})
export class ClientesCobranzasPagosComponent implements OnChanges, OnDestroy {
  @Input() customer: any;
  @Input() idCompany = 0;
  @Output() balancesChanged = new EventEmitter<void>();
  private customersService = inject(CustomersService);
  private modalService = inject(NgbModal);
  private loanModal: NgbModalRef | null = null;
  private paymentModal: NgbModalRef | null = null;
  @ViewChild('newLoanTemplate', { static: true }) newLoanTemplate!: TemplateRef<any>;
  @ViewChild('paymentTemplate', { static: true }) paymentTemplate!: TemplateRef<any>;
  @ViewChild('installmentsTemplate', { static: true }) installmentsTemplate!: TemplateRef<any>;
  selectedLoan: any = null;
  selectedInstallment: any = null;
  loanFilter: 'ALL' | 'BALANCE' | 'OVERDUE' | 'PAID' = 'BALANCE';
  autoShowInstallments = true;
  visibleLoans: any[] = [];
  private loanGridApi?: GridApi;
  readonly rowId = (params: any) => String(params.data.id);
  readonly isRowMaster = () => true;
  readonly loanDetailRenderer = LoanInstallmentsDetailComponent;
  readonly loanDetailParams = (params: any) => ({ template: this.installmentsTemplate });
  readonly noLoansMessage = '<span>No hay préstamos para este filtro.</span>';
  loanColumns: ColDef[] = [
    { field: 'numeroNotaVenta', headerName: 'Nota / Préstamo', cellRenderer: 'agGroupCellRenderer', minWidth: 190, valueGetter: p => p.data?.numeroNotaVenta || ('Préstamo #' + p.data?.id) },
    { headerName: 'Asignar', width: 105, flex: 0, sortable: false, filter: false, valueGetter: () => 'Editar', cellRenderer: ButtonCellRendererExpenditureComponent, cellRendererParams: { onClick: (node: any) => this.openLoanEdit(node.data), icon: 'bi-person-gear', title: 'Asignar o cambiar el cobrador del préstamo' } },
    { field: 'idUsuarioCobrador', headerName: 'Cobrador', minWidth: 170, valueFormatter: p => this.users.find(user => Number(user.id) === Number(p.value))?.displayName || this.users.find(user => Number(user.id) === Number(p.value))?.usersmall || (p.value ? `Usuario ${p.value}` : 'Sin asignar') },
    { field: 'montoTotal', headerName: 'Capital', minWidth: 115, valueFormatter: p => this.money(p.value) },
    { headerName: 'Interés', minWidth: 115, valueGetter: p => p.data?.montoInteresTotal ?? p.data?.totalInteres, valueFormatter: p => this.money(p.value) },
    { headerName: 'Abonado', minWidth: 115, valueGetter: p => this.loanTotalPaid(p.data), valueFormatter: p => this.money(p.value) },
    { headerName: 'Saldo', minWidth: 115, valueGetter: p => this.loanBalance(p.data), valueFormatter: p => this.money(p.value) },
    { headerName: 'Estado', minWidth: 110, valueGetter: p => this.loanBalance(p.data) <= 0 ? 'Liquidado' : this.hasOverdueInstallments(p.data) ? 'Con atraso' : 'Al corriente' },
    { field: 'frecuenciaPago', headerName: 'Frecuencia', minWidth: 110, valueFormatter: p => this.frequencyLabel(p.value) },
    { headerName: 'Cuotas', minWidth: 85, valueGetter: p => p.data?.cuotas?.length || 0 }
  ];
  private catalogsService = inject(CatalogsService);
  private usersService = inject(UsersService);
  private signalsService = inject(SignalsService);
  private cajeroTurnoService = inject(CajeroTurnoService);
  private posTicket = inject(PosTicketService);
  private pdfPreview = inject(PdfPreviewService);
  private rootService = inject(RootService);
  private base64EncodeService = inject(Base64EncodeService);
  private consecutivosService = inject(ConsecutivosService);
  private cobranzaOffline = inject(CobranzaOfflineService);
  paymentTypes: any[] = [];
  savingPaymentType = false;
  private paymentTypesRequest = 0;
  private usersRequest = 0;
  private loanRefreshTimer: ReturnType<typeof setInterval> | null = null;
  private refreshingLoans = false;
  private loansRequest = 0;
  private destroyed = false;
  private installmentGridApis = new Map<number, GridApi>();
  users: any[] = [];
  openCashTurns: any[] = [];
  loans: any[] = [];
  private loansSnapshot = '';
  expandedLoanIds = new Set<number>();
  loading = false;
  saving = false;
  reservingLoanFolio = false;
  loanEditId: number | null = null;
  paymentEditId: number | null = null;
  private loanConsecutivePrefix = '';
  showLoanForm = false;
  private loanPreviewCacheKey = '';
  private loanPreviewCacheRows: Array<{ numero: number; fecha: string; capital: number; interes: number; total: number }> = [];
  activeInstallmentId: number | null = null;
  editingScheduleLoanId: number | null = null;
  quickCaptureLoanId: number | null = null;
  loanForm: any = { numeroNotaVenta: '', idUsuarioCobrador: null, montoTotal: null, porcentajeInteres: 20, montoInteresTotal: 0, frecuenciaPago: 'DIARIO', fechaInicio: this.today(), fechaPrimerPago: this.firstPaymentFromStart(this.today()), fechaPrimerPagoBase: this.firstPaymentFromStart(this.today()), fechasProgramadas: [], numeroCuotas: 15, comentario: '' };
  readonly loanInterestRateOptions = [10, 20, 30, 40, 50];
  get loanInterestRateOptionsForForm(): number[] { return [...new Set([...this.loanInterestRateOptions, Number(this.loanForm?.porcentajeInteres)])].filter(Number.isFinite).sort((a, b) => a - b); }
  abonoForm: any = { fechaPago: this.today(), monto: null, comentario: '' };
  AG_GRID_LOCALE_ES = AG_GRID_LOCALE_ES;
  originalDates = new Map<number, string>();
  defaultColDef: ColDef = { sortable: true, filter: true, resizable: true, flex: 1 };
  installmentColumns: ColDef[] = [
    { field: 'numeroCuota', headerName: '#', width: 70, flex: 0, editable: false },
    { field: 'fechaProgramada', headerName: 'Fecha programada', editable: params => this.editingScheduleLoanId === Number(params.data?.idPrestamo), cellEditor: 'agDateStringCellEditor', cellDataType: 'dateString', minWidth: 170, valueFormatter: p => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(p.value || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : (p.value || ''); } },
    { field: 'montoCapital', headerName: 'Capital', editable: false, valueFormatter: p => this.money(p.value) },
    { field: 'montoInteres', headerName: 'Interés', editable: false, valueFormatter: p => this.money(p.value) },
    { field: 'montoProgramado', headerName: 'Pago total', editable: false, valueFormatter: p => this.money(p.value) },
    { headerName: 'Abonado', valueGetter: p => this.installmentPaid(p.data), valueFormatter: p => this.money(p.value) },
    { headerName: 'Saldo', valueGetter: p => this.installmentBalance(p.data), valueFormatter: p => this.money(p.value) },
    { headerName: 'Estado', valueGetter: p => this.installmentStatus(p.data), cellClass: p => this.installmentStatus(p.data) === 'Vencida' ? 'text-danger fw-bold' : '' },
    { headerName: 'Abonos', width: 110, flex: 0, sortable: false, filter: false, valueGetter: () => 'Abonos', cellRenderer: ButtonCellRendererExpenditureComponent, cellRendererParams: { onClick: (node: any) => this.toggleAbonoForm(node.data), icon: 'bi-cash-coin', title: 'Ver y registrar abonos de la cuota' } },
    { headerName: 'Borrar letra', width: 125, flex: 0, sortable: false, filter: false, valueGetter: () => 'Borrar', cellRenderer: ButtonCellRendererExpenditureComponent, cellRendererParams: { icon: 'bi-trash', title: 'Borrar letra sin abonos de un préstamo liquidado', disabledTitle: 'Solo se puede borrar una letra sin abonos cuando el préstamo ya está liquidado', disabled: (node: any) => !this.canDeleteInstallment(node.data), onClick: (node: any) => this.deactivateInstallment(node.data) } }
  ];
  readonly navigateEditableCellOnEnter = navigateEditableCellOnEnter;
  get modalLoanHasPayments(): boolean { const loan = this.loans.find(item => Number(item.id) === Number(this.loanEditId)); return !!loan && this.hasLoanPayments(loan); }
  get unassignedLoanCount(): number { return this.loans.filter(loan => !loan.idUsuarioCobrador).length; }
  get hasPendingEdits(): boolean { return this.loans.some(loan => this.hasChanges(loan) || this.hasActiveEditor(loan)); }
  hasOverdueInstallments(loan: any): boolean { return (loan?.cuotas || []).some((item: any) => item.active !== false && this.installmentStatus(item) === 'Vencida'); }
  activePayments(installment: any): any[] { return (installment?.abonos || []).filter((item: any) => item.active !== false); }
  applyLoanFilter(): void {
    this.visibleLoans = this.loans.filter(loan => this.loanFilter === 'ALL'
      || (this.loanFilter === 'BALANCE' && this.loanBalance(loan) > 0)
      || (this.loanFilter === 'OVERDUE' && this.hasOverdueInstallments(loan))
      || (this.loanFilter === 'PAID' && this.loanBalance(loan) <= 0));
  }
  editLoanFromGrid(event: any): void {
    const loan = event?.data;
    if (!loan || event?.column?.getColId() === 'ag-Grid-AutoColumn') return;
    if (this.saving || this.hasPendingEdits) { alerts.basicAlert('Cambios pendientes', 'Guarda o deshaz los cambios antes de editar otro préstamo.', 'info'); return; }
    this.openLoanEdit(loan);
  }
  openLoanEdit(loan: any): void {
    if (!loan || this.loanModal || this.saving) return;
    this.loanEditId = Number(loan.id);
    const capital = Number(loan.montoTotal || 0);
    const interest = Number(loan.montoInteresTotal ?? loan.totalInteres ?? 0);
    this.loanForm = { numeroNotaVenta: loan.numeroNotaVenta || '', idUsuarioCobrador: loan.idUsuarioCobrador ?? null, montoTotal: capital, porcentajeInteres: capital > 0 ? Math.round(interest / capital * 1000000) / 10000 : 0, montoInteresTotal: interest, frecuenciaPago: loan.frecuenciaPago || 'MENSUAL', fechaInicio: this.dateForInput(loan.fechaInicio), fechaPrimerPago: this.dateForInput(loan.fechaPrimerPago), fechaPrimerPagoBase: this.dateForInput(loan.fechaPrimerPago), fechasProgramadas: [], numeroCuotas: loan.numeroCuotas || loan.cuotas?.length || 1, comentario: loan.comentario || '' };
    this.showLoanForm = true;
    this.loanModal = this.modalService.open(this.newLoanTemplate, { size: 'lg', centered: true, windowClass: 'cobranza-compact-modal', backdrop: 'static', keyboard: false, scrollable: true });
    this.loanModal.result.then(() => this.resetLoanModal(), () => this.resetLoanModal());
  }
  private resetLoanModal(): void { this.loanModal = null; this.showLoanForm = false; this.loanEditId = null; }
  onLoanGridReady(event: GridReadyEvent): void { this.loanGridApi = event.api; this.restoreExpandedLoans(); }
  restoreExpandedLoans(): void {
    queueMicrotask(() => {
      if (!this.loanGridApi || this.loanGridApi.isDestroyed()) return;
      this.loanGridApi.forEachNode(node => {
        if (node.data) node.setExpanded(this.expandedLoanIds.has(Number(node.data.id)));
      });
      this.loanGridApi.refreshCells({ force: true });
    });
  }
  onLoanExpansion(event: any): void {
    const id = Number(event.node.data?.id);
    if (event.node.expanded) this.expandedLoanIds.add(id);
    else this.expandedLoanIds.delete(id);
  }
  setAutomaticDetails(): void {
    this.loans.forEach(loan => {
      if (this.autoShowInstallments) this.expandedLoanIds.add(Number(loan.id));
      else this.expandedLoanIds.delete(Number(loan.id));
    });
    this.restoreExpandedLoans();
  }
  onInstallmentGridDestroyed(event: any, loan: any): void {
    if (this.installmentGridApis.get(Number(loan.id)) === event.api) this.installmentGridApis.delete(Number(loan.id));
  }
  closeLoanModal(): void { if (this.saving) return; this.loanModal?.close(); this.loanModal = null; this.showLoanForm = false; this.loanEditId = null; }
  money(value: any): string { return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(value || 0)); }
  get loanCapital(): number { return Number(this.loanForm.montoTotal || 0); }
  get loanInterestTotal(): number { return Number(this.loanForm.montoInteresTotal); }
  get loanInterestPercentage(): number { return Number(this.loanForm.porcentajeInteres || 0); }
  onLoanCapitalChange(value: number | null): void {
    this.loanForm.montoTotal = value;
    this.onLoanInterestPercentageChange(this.loanForm.porcentajeInteres);
  }
  onLoanInterestPercentageChange(value: number): void {
    this.loanForm.porcentajeInteres = Number(value);
    this.loanForm.montoInteresTotal = Math.round(this.loanCapital * this.loanForm.porcentajeInteres) / 100;
  }
  onLoanInterestTotalChange(value: number | null): void {
    this.loanForm.montoInteresTotal = value;
    this.loanForm.porcentajeInteres = this.loanCapital > 0 && value !== null
      ? Math.round(Number(value) / this.loanCapital * 1000000) / 10000 : 0;
  }
  loanInterestPercent(loan: any): number { const capital = Number(loan?.montoTotal || 0); return capital > 0 ? Math.round(Number(loan?.totalInteres || 0) / capital * 10000) / 100 : 0; }
  private rateFor(interest: number, capital: number): number { return capital > 0 ? Math.round(interest / capital * 1000000) / 10000 : 0; }
  frequencyLabel(frequency: string): string { return ({ DIARIO: 'Diario', SEMANAL: 'Semanal', QUINCENAL: 'Quincenal', MENSUAL: 'Mensual' } as any)[frequency] || 'Mensual'; }
  get loanScheduleTermDate(): string {
    const count = Number(this.loanForm.numeroCuotas);
    const first = this.loanForm.fechaPrimerPagoBase || this.loanForm.fechaPrimerPago;
    return Number.isInteger(count) && count > 0 && first ? this.scheduledDateForIndex(count - 1, first) : '';
  }
  resetPreviewSchedule(): void {
    this.loanForm.fechasProgramadas = [];
    this.loanForm.fechaPrimerPagoBase = this.loanForm.fechaPrimerPago;
  }
  /** Al elegir la fecha del préstamo, el primer pago se propone un día después (si cae domingo, pasa al lunes). */
  onLoanStartDateChange(): void {
    this.loanForm.fechaPrimerPago = this.firstPaymentFromStart(this.loanForm.fechaInicio);
    this.resetPreviewSchedule();
  }
  private firstPaymentFromStart(startDate: string): string {
    const date = new Date(`${startDate}T12:00:00`);
    date.setDate(date.getDate() + 1);
    return this.formatDate(this.skipSunday(date));
  }
  changeLoanPreviewDate(paymentNumber: number, value: string): void {
    const rows = this.loanPreviewRows;
    const index = Number(paymentNumber) - 1;
    const date = this.normalizeScheduledDate(value);
    if (!date || index < 0 || index >= rows.length) {
      alerts.basicAlert('Fecha inválida', 'Selecciona una fecha válida para el pago.', 'warning');
      return;
    }
    const start = this.normalizeScheduledDate(this.loanForm.fechaInicio);
    const term = this.loanScheduleTermDate;
    if (!start || date < start || !term || date > term) {
      alerts.basicAlert('Fecha fuera del plazo', `Cada pago debe quedar entre ${start || 'el inicio del préstamo'} y ${term || 'el término calculado'}.`, 'warning');
      return;
    }
    if ((index > 0 && date <= rows[index - 1].fecha) || (index < rows.length - 1 && date >= rows[index + 1].fecha)) {
      alerts.basicAlert('Orden de pagos', 'La fecha debe quedar después del pago anterior y antes del siguiente.', 'warning');
      return;
    }

    const dates = rows.map(row => row.fecha);
    dates[index] = date;
    this.loanForm.fechasProgramadas = dates;
    if (index === 0) this.loanForm.fechaPrimerPago = date;
  }
  trackLoanPreviewRow(_index: number, row: { numero: number }): number { return row.numero; }
  get loanPreviewRows(): Array<{ numero: number; fecha: string; capital: number; interes: number; total: number }> {
    const key = JSON.stringify([this.loanForm.montoTotal, this.loanForm.numeroCuotas, this.loanForm.porcentajeInteres, this.loanForm.montoInteresTotal, this.loanForm.frecuenciaPago, this.loanForm.fechaPrimerPago, this.loanForm.fechasProgramadas]);
    if (key === this.loanPreviewCacheKey) return this.loanPreviewCacheRows;
    this.loanPreviewCacheKey = key;
    const capital = this.loanCapital, count = Number(this.loanForm.numeroCuotas), totalInterest = this.loanInterestTotal;
    if (!(capital > 0) || !Number.isInteger(count) || count < 1 || !this.loanForm.fechaPrimerPago || !Number.isFinite(totalInterest) || totalInterest < 0) return this.loanPreviewCacheRows = [];
    const regularCapital = Math.round(capital / count * 100) / 100;
    const regularInterest = Math.round(totalInterest / count * 100) / 100;
    let capitalScheduled = 0, interestScheduled = 0;
    return this.loanPreviewCacheRows = Array.from({ length: count }, (_, index) => {
      const amountCapital = index === count - 1 ? Math.round((capital - capitalScheduled) * 100) / 100 : regularCapital;
      const amountInterest = index === count - 1 ? Math.round((totalInterest - interestScheduled) * 100) / 100 : regularInterest;
      capitalScheduled += amountCapital; interestScheduled += amountInterest;
      const generatedDate = this.scheduledDateForIndex(index, this.loanForm.fechaPrimerPago);
      const customDate = this.normalizeScheduledDate(this.loanForm.fechasProgramadas?.[index]);
      return { numero: index + 1, fecha: this.withoutSunday(customDate || generatedDate), capital: amountCapital, interes: amountInterest, total: amountCapital + amountInterest };
    });
  }
  private scheduledDateForIndex(index: number, firstPaymentDate: string): string {
    const first = this.skipSunday(new Date(`${firstPaymentDate}T12:00:00`));
    const frequency = this.loanForm.frecuenciaPago || 'MENSUAL';

    if (frequency === 'DIARIO') {
      const date = index === 0 ? first : this.addNonSundayDays(first, index);
      return this.formatDate(date);
    }

    if (frequency === 'QUINCENAL') {
      // Ancla las cuotas al día 15 y al último día de cada mes (31, 30, 28/29
      // según corresponda), en lugar de sumar 14 días desde la primera fecha elegida.
      const startsSecondHalf = first.getDate() > 15;
      const occurrenceIndex = index + (startsSecondHalf ? 1 : 0);
      const monthOffset = Math.floor(occurrenceIndex / 2);
      const isSecondHalf = occurrenceIndex % 2 === 1;
      const year = first.getFullYear();
      const month = first.getMonth() + monthOffset;
      const date = isSecondHalf
        ? new Date(year, month, new Date(year, month + 1, 0).getDate())
        : new Date(year, month, 15);
      return this.withoutSunday(this.formatDate(date));
    }

    const date = frequency === 'SEMANAL' ? new Date(first.getFullYear(), first.getMonth(), first.getDate() + index * 7)
      : new Date(first.getFullYear(), first.getMonth() + index, Math.min(first.getDate(), new Date(first.getFullYear(), first.getMonth() + index + 1, 0).getDate()));
    return this.withoutSunday(this.formatDate(date));
  }
  /** Si cae domingo, pasa al día siguiente (lunes). */
  private skipSunday(date: Date): Date {
    const result = new Date(date);
    if (result.getDay() === 0) result.setDate(result.getDate() + 1);
    return result;
  }
  /** Avanza `offset` días saltándose los domingos, usado por los préstamos diarios. */
  private addNonSundayDays(start: Date, offset: number): Date {
    const date = new Date(start);
    let added = 0;
    while (added < offset) {
      date.setDate(date.getDate() + 1);
      if (date.getDay() !== 0) added++;
    }
    return date;
  }
  /** Ningún periodo de pago cae en domingo (regla sin excepciones, igual que en el backend). */
  private withoutSunday(value: string): string {
    const date = new Date(`${value}T12:00:00`);
    if (date.getDay() === 0) date.setDate(date.getDate() + 1);
    return this.formatDate(date);
  }
  payableTotal(loan: any): number { return (loan.cuotas || []).reduce((sum: number, item: any) => sum + Number(item.montoProgramado || 0), 0); }
  installmentStatus(item: any): string {
    if (this.installmentBalance(item) <= 0) return 'Pagada';
    const due = this.normalizeScheduledDate(item?.fechaProgramada);
    return due && due < this.formatDate(new Date()) ? 'Vencida' : 'Pendiente';
  }
  onDateChanged(event: any): void {
    const date = this.normalizeScheduledDate(event.newValue);
    if (!date) {
      event.node.setDataValue('fechaProgramada', this.normalizeScheduledDate(event.oldValue) || event.oldValue);
      alerts.basicAlert('Fecha inválida', 'Selecciona una fecha válida.', 'warning');
      return;
    }
    if (date !== event.newValue) event.node.setDataValue('fechaProgramada', date);
  }
  private normalizeScheduledDate(value: unknown): string | null {
    if (value instanceof Date && Number.isFinite(value.getTime())) return this.formatDate(value);
    if (typeof value !== 'string') return null;
    const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (!match) return null;
    const [year, month, day] = match[1].split('-').map(Number);
    const parsed = new Date(year, month - 1, day);
    return parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day ? match[1] : null;
  }
  isScheduleEditing(loan: any): boolean { return this.editingScheduleLoanId === Number(loan?.id); }
  onInstallmentGridReady(event: GridReadyEvent, loan: any): void { this.installmentGridApis.set(Number(loan?.id), event.api); }
  hasActiveEditor(loan: any): boolean { const api = this.installmentGridApis.get(Number(loan?.id)); return !!api && !api.isDestroyed() && api.getEditingCells().length > 0; }
  toggleScheduleEditing(loan: any): void {
    const loanId = Number(loan?.id);
    if (this.editingScheduleLoanId === loanId) {
      this.installmentGridApis.get(loanId)?.stopEditing();
      this.editingScheduleLoanId = null;
      return;
    }
    this.editingScheduleLoanId = loanId;
  }
  isQuickCapture(loan: any): boolean { return this.quickCaptureLoanId === Number(loan?.id); }
  quickCaptureRows(loan: any): any[] { return (loan?.cuotas || []).filter((item: any) => item.active !== false && this.installmentBalance(item) > 0).sort((a: any, b: any) => Number(a.numeroCuota) - Number(b.numeroCuota)); }
  quickCaptureDirtyCount(loan: any): number { return this.quickCaptureRows(loan).filter((item: any) => item.__quickInclude && item.__quickFecha && Number(item.__quickMonto) > 0).length; }
  toggleQuickCapture(loan: any): void {
    const loanId = Number(loan?.id);
    if (this.quickCaptureLoanId === loanId) { this.quickCaptureLoanId = null; return; }
    if (this.hasPendingEdits) { alerts.basicAlert('Cambios pendientes', 'Guarda o deshaz los cambios del préstamo antes de usar la captura rápida.', 'info'); return; }
    this.discardQuickCapture(loan);
    this.quickCaptureLoanId = loanId;
  }
  discardQuickCapture(loan: any): void { (loan?.cuotas || []).forEach((item: any) => { item.__quickInclude = false; item.__quickFecha = this.dateForInput(item.fechaProgramada); item.__quickMonto = this.installmentBalance(item) || null; }); }
  async saveQuickCapture(loan: any): Promise<void> {
    if (this.saving) return;
    const rows = this.quickCaptureRows(loan).filter((item: any) => item.__quickInclude && item.__quickFecha && Number(item.__quickMonto) > 0);
    if (!rows.length) return;
    this.saving = true;
    let saved = 0;
    try {
      for (const item of rows) {
        await firstValueFrom(this.customersService.addCobranzaInstallmentPayment(item.id, {
          fechaPago: item.__quickFecha, monto: Number(item.__quickMonto),
          idTipoPago: this.paymentTypes[0]?.id ?? null, idUsuarioCobrador: loan.idUsuarioCobrador ?? null,
          origenCobro: 'DOMICILIO', idCajeroTurno: null, comentario: '',
        }));
        saved++;
      }
      this.quickCaptureLoanId = null;
      await this.loadLoans();
      this.balancesChanged.emit();
      alerts.basicAlert('Abonos guardados', `Se registraron ${saved} abono(s).`, 'success');
    } catch (error: any) {
      await this.loadLoans();
      alerts.basicAlert('Guardado parcial', `Se registraron ${saved} de ${rows.length} abono(s) antes del error: ${error?.error?.error || error?.error?.message || error?.message || 'verifica la conexión.'} Revisa el historial antes de reintentar las filas restantes.`, 'warning');
    } finally { this.saving = false; }
  }
  saveSchedule(loan: any): void {
    this.installmentGridApis.get(Number(loan?.id))?.stopEditing();
    // AG Grid commits the editor synchronously; defer the save so Angular has
    // applied cellValueChanged to the bound loan row before reading its dates.
    setTimeout(() => void this.saveChanges(loan), 0);
  }
  hasChanges(loan: any): boolean { return (loan.cuotas || []).some((item: any) => item.fechaProgramada !== this.originalDates.get(item.id)); }
  revertChanges(loan: any): void {
    this.installmentGridApis.get(Number(loan?.id))?.stopEditing(true);
    loan.cuotas = loan.cuotas.map((item: any) => ({ ...item, fechaProgramada: this.originalDates.get(item.id) }));
    this.editingScheduleLoanId = null;
  }
  async saveChanges(loan: any): Promise<void> {
    const changed = loan.cuotas.map((item: any) => ({ item, date: this.normalizeScheduledDate(item.fechaProgramada) }))
      .filter((entry: any) => entry.date && entry.date !== this.originalDates.get(entry.item.id));
    if (!changed.length) {
      alerts.basicAlert('Sin cambios', 'Cambia una fecha programada antes de guardar.', 'info');
      return;
    }
    this.saving = true;
    try {
      for (const entry of changed) await firstValueFrom(this.customersService.updateCobranzaInstallmentDate(entry.item.id, { fechaProgramada: entry.date }));
      const refreshedLoans = await firstValueFrom(this.customersService.getCobranzaLoans(Number(this.customer.id)));
      const refreshedInstallments = new Map<number, string>();
      for (const refreshedLoan of refreshedLoans || []) {
        for (const installment of refreshedLoan.cuotas || []) refreshedInstallments.set(Number(installment.id), this.dateForInput(installment.fechaProgramada));
      }
      const notPersisted = changed.find((entry: any) => refreshedInstallments.get(Number(entry.item.id)) !== entry.date);
      if (notPersisted) throw new Error(`La API no devolvió la fecha guardada para la cuota ${notPersisted.item.numeroCuota}.`);
      this.setLoans(refreshedLoans);
      this.saving = false; this.editingScheduleLoanId = null; this.balancesChanged.emit();
      alerts.basicAlert('Fechas guardadas', 'Se actualizó el calendario de pagos.', 'success');
    } catch (error) {
      console.error('No se pudo confirmar el guardado de las fechas programadas:', error); this.saving = false;
      alerts.basicAlert('Error', error instanceof Error && error.message.startsWith('La API no devolvió') ? error.message : 'No se pudieron guardar las fechas. Verifica la conexión con Cobranza e inténtalo de nuevo.', 'error');
    }
  }

  get totalPaid(): number { return this.loans.reduce((sum, loan) => sum + loan.cuotas.reduce((s: number, q: any) => s + this.installmentPaid(q), 0), 0); }
  hasLoanPayments(loan: any): boolean { return (loan?.cuotas || []).some((installment: any) => (installment.abonos || []).some((payment: any) => payment.active !== false && Number(payment.monto) > 0)); }
  hasLoanFinancialChanges(loan: any): boolean {
    const form = loan?.editForm || {};
    return Number(form.montoTotal) !== Number(loan?.montoTotal)
      || Number(form.montoInteresTotal) !== Number(loan?.montoInteresTotal ?? loan?.totalInteres ?? 0)
      || String(form.frecuenciaPago || 'MENSUAL') !== String(loan?.frecuenciaPago || 'MENSUAL')
      || this.dateForInput(form.fechaInicio) !== this.dateForInput(loan?.fechaInicio)
      || this.dateForInput(form.fechaPrimerPago) !== this.dateForInput(loan?.fechaPrimerPago)
      || Number(form.numeroCuotas) !== Number(loan?.numeroCuotas || loan?.cuotas?.length || 1);
  }
  cancelPayment(): void { if (this.saving) return; this.paymentModal?.close(); this.paymentModal = null; this.activeInstallmentId = null; this.selectedInstallment = null; this.selectedLoan = null; }
  onPaymentOriginChange(): void {
    if (this.abonoForm.origenCobro === 'NEGOCIO' && this.openCashTurns.length === 1) this.abonoForm.idCajeroTurno = this.openCashTurns[0].id;
    if (this.abonoForm.origenCobro !== 'NEGOCIO') this.abonoForm.idCajeroTurno = null;
  }
  ngOnChanges(): void {
    this.loadLoans(); this.loadPaymentTypes(); this.loadUsers(); this.loadOpenCashTurns();
    if (!this.loanRefreshTimer) this.loanRefreshTimer = setInterval(() => void this.refreshLoansIfChanged(), 5000);
  }
  ngOnDestroy(): void {
    this.destroyed = true; ++this.loansRequest;
    if (this.loanRefreshTimer) clearInterval(this.loanRefreshTimer);
    this.loanModal?.close(); this.paymentModal?.close(); this.installmentGridApis.clear();
  }
  private get paymentCompanyId(): number {
    return [this.customer?.idRoot, this.idCompany, this.signalsService.getRootSelectedBySidebar()()]
      .map(value => Number(value)).find(value => Number.isInteger(value) && value > 0) || 0;
  }

  async beginNewLoan(): Promise<void> {
    if (this.showLoanForm || this.reservingLoanFolio || this.saving) return;
    const companyId = this.paymentCompanyId;
    if (!companyId) { alerts.basicAlert('Empresa requerida', 'No se pudo identificar la empresa para generar el consecutivo.', 'warning'); return; }
    this.reservingLoanFolio = true;
    try {
      let config: ConsecutivoConfig | null = null;
      let folio = '';
      if (this.cobranzaOffline.isOffline) {
        config = await this.cobranzaOffline.readSnapshot<ConsecutivoConfig>(this.cobranzaOffline.snapshotKey('loan-consecutive', companyId));
        if (!config || !config.consecutivoTexto) throw new Error('No hay un consecutivo de préstamos guardado en esta computadora. Conéctate a internet y abre Nuevo préstamo para prepararlo.');
        const number = Math.max(1, Math.trunc(Number(config.campoAuxiliar || 1)));
        folio = `${config.consecutivoTexto}${number}`;
        await this.cobranzaOffline.saveSnapshot(this.cobranzaOffline.snapshotKey('loan-consecutive', companyId), companyId, 'consecutivo de préstamos', { ...config, campoAuxiliar: number + 1 });
      } else {
        const configs = await firstValueFrom(this.consecutivosService.getByRoot(companyId));
        config = (configs || [])[0] || null;
        if (!config?.consecutivoTexto) throw new Error('Configura primero el prefijo y el siguiente número en Cobranza > Configuración.');
        const reserved = await firstValueFrom(this.consecutivosService.reserveNext(companyId, config.consecutivoTexto));
        folio = reserved.folio;
        await this.cobranzaOffline.saveSnapshot(this.cobranzaOffline.snapshotKey('loan-consecutive', companyId), companyId, 'consecutivo de préstamos', { ...config, campoAuxiliar: reserved.numero + 1 });
      }
      this.loanConsecutivePrefix = config.consecutivoTexto;
      this.loanEditId = null;
      const firstPaymentDate = this.firstPaymentFromStart(this.today());
      this.loanForm = { numeroNotaVenta: folio, idUsuarioCobrador: null, montoTotal: null, porcentajeInteres: 20, montoInteresTotal: 0, frecuenciaPago: 'DIARIO', fechaInicio: this.today(), fechaPrimerPago: firstPaymentDate, fechaPrimerPagoBase: firstPaymentDate, fechasProgramadas: [], numeroCuotas: 15, comentario: '' };
      if (this.destroyed) return;
      this.showLoanForm = true;
      this.loanModal = this.modalService.open(this.newLoanTemplate, { size: 'lg', centered: true, windowClass: 'cobranza-compact-modal', backdrop: 'static', keyboard: false, scrollable: true });
      this.loanModal.result.then(() => this.resetLoanModal(), () => this.resetLoanModal());
    } catch (error: any) {
      console.error('No se pudo preparar el consecutivo del préstamo:', error);
      alerts.basicAlert('No se pudo generar el consecutivo', error?.error?.error || error?.message || 'Revisa la configuración de consecutivos de esta empresa.', 'error');
    } finally { this.reservingLoanFolio = false; }
  }

  async loadPaymentTypes(): Promise<boolean> {
    const companyId = this.paymentCompanyId;
    const request = ++this.paymentTypesRequest;
    if (!companyId) { this.paymentTypes = []; return false; }
    try {
      const types = await firstValueFrom(this.catalogsService.getCatalogsFromAdmon(companyId, 'COBRO_PAGO'));
      if (request !== this.paymentTypesRequest || companyId !== this.paymentCompanyId) return false;
      this.paymentTypes = Array.isArray(types) ? types : [];
      return true;
    } catch (error: any) {
      if (request !== this.paymentTypesRequest) return false;
      this.paymentTypes = [];
      if (error?.status === 404) return true;
      console.error('Error al cargar los tipos de pago:', error);
      alerts.basicAlert('Error', 'No se pudieron cargar los tipos de pago de la empresa.', 'error');
      return false;
    }
  }

  async addPaymentType(): Promise<void> {
    if (this.savingPaymentType) return;
    const companyId = this.paymentCompanyId;
    if (!companyId) { alerts.basicAlert('Empresa requerida', 'Selecciona una empresa antes de agregar un tipo de pago.', 'warning'); return; }
    const result = await alerts.inputAlert('Nuevo tipo de pago', 'Nombre del medio de pago', 'text', '', { inputAttributes: { maxlength: '100' } });
    if (!result.isConfirmed || companyId !== this.paymentCompanyId) return;
    const name = String(result.value || '').trim().toUpperCase();
    if (!name) return;
    if (this.paymentTypes.some(type => String(type.description || '').trim().toUpperCase() === name)) { alerts.basicAlert('Tipo existente', 'Ese tipo de pago ya está en el catálogo.', 'info'); return; }
    this.savingPaymentType = true;
    try {
      const response: any = await firstValueFrom(this.catalogsService.addCatalogToAdmon({ idCompany: companyId, description: name, type: 'COBRO_PAGO', active: 1 }));
      if (companyId !== this.paymentCompanyId) return;
      const loaded = await this.loadPaymentTypes();
      if (!loaded) { alerts.basicAlert('Tipo guardado', 'El tipo de pago se guardó, pero no se pudo actualizar la lista. Vuelve a abrir el detalle.', 'warning'); return; }
      const saved = this.paymentTypes.find(type => Number(type.id) === Number(response?.id));
      this.abonoForm.idTipoPago = saved?.id ?? null;
      alerts.basicAlert('Tipo agregado', 'El medio de pago quedó disponible para esta empresa.', 'success');
    } catch (error) { console.error(error); alerts.basicAlert('Error', 'No se pudo agregar el tipo de pago.', 'error'); }
    finally { this.savingPaymentType = false; }
  }
  loadUsers(): void {
    const companyId = this.paymentCompanyId;
    const request = ++this.usersRequest;
    this.users = [];
    if (!companyId) return;
    this.usersService.get2fieldsUsers(companyId).subscribe({
      next: (result: any) => {
        if (request !== this.usersRequest || companyId !== this.paymentCompanyId) return;
        if (result?.status === false) {
          alerts.basicAlert('Error', 'No se pudieron cargar los usuarios de la empresa.', 'error');
          return;
        }
        this.users = (Array.isArray(result) ? result : Array.isArray(result?.data) ? result.data : Array.isArray(result?.items) ? result.items : [])
          .slice().sort((a: any, b: any) => String(a.displayName || a.usersmall || a.email || '').localeCompare(String(b.displayName || b.usersmall || b.email || ''), 'es'));
        if (this.abonoForm.idUsuarioCobrador && !this.users.some(user => Number(user.id) === Number(this.abonoForm.idUsuarioCobrador))) {
          this.abonoForm.idUsuarioCobrador = null;
        }
      },
      error: error => {
        if (request !== this.usersRequest) return;
        console.error('Error al cargar los responsables del cobro:', error);
        alerts.basicAlert('Error', 'No se pudieron cargar los usuarios de la empresa.', 'error');
      }
    });
  }
  loadOpenCashTurns(): void { const rootId = this.paymentCompanyId; if (!rootId) { this.openCashTurns = []; return; } const cashier = 'COBRANZA: ' + Number(this.signalsService.getIdUSer()()); this.cajeroTurnoService.getByCompany(rootId).subscribe({ next: (items: any[]) => { this.openCashTurns = (items || []).filter(item => item.active && !item.fechaCierre && String(item.cajero || '') === cashier); if (this.abonoForm.origenCobro === 'NEGOCIO' && this.openCashTurns.length === 1) this.abonoForm.idCajeroTurno = this.openCashTurns[0].id; }, error: () => this.openCashTurns = [] }); }
  private today(): string { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }
  private dateForInput(value: string | Date): string { if (!value) return ''; return typeof value === 'string' ? value.slice(0, 10) : this.formatDate(value); }
  private formatDate(value: Date): string { return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`; }
  installmentPaid(item: any): number { return Number.isFinite(Number(item?.montoAplicado)) ? Number(item.montoAplicado) : (item.abonos || []).filter((p: any) => p.active !== false).reduce((sum: number, p: any) => sum + Number(p.monto || 0), 0); }
  installmentBalance(item: any): number { return Math.max(0, Number(item.montoProgramado || 0) - this.installmentPaid(item)); }
  loanTotalPaid(loan: any): number { return (loan.cuotas || []).reduce((sum: number, item: any) => sum + (item.abonos || []).filter((payment: any) => payment.active !== false).reduce((part: number, payment: any) => part + Number(payment.monto || 0), 0), 0); }
  loanBalance(loan: any): number { return Math.max(0, this.payableTotal(loan) - this.loanTotalPaid(loan)); }
  canDeleteInstallment(item: any): boolean {
    const loan = this.loans.find(current => Number(current.id) === Number(item?.idPrestamo));
    return !!loan && this.loanBalance(loan) <= 0 && !(item.abonos || []).some((payment: any) => payment.active !== false);
  }

  loadLoans(): void {
    if (!this.customer?.id) { this.loans = []; this.visibleLoans = []; return; }
    const request = ++this.loansRequest;
    const customerId = Number(this.customer.id);
    this.loading = true;
    this.customersService.getCobranzaLoans(this.customer.id).subscribe({
      next: (items: any[]) => { if (this.destroyed || request !== this.loansRequest || Number(this.customer?.id) !== customerId) return; this.setLoans(items); this.loading = false; },
      error: error => { if (this.destroyed || request !== this.loansRequest) return; console.error(error); this.loading = false; alerts.basicAlert('Error', 'No se pudieron cargar los préstamos.', 'error'); }
    });
  }

  private setLoans(items: any[]): void {
    this.loansSnapshot = JSON.stringify(items || []);
    const previous = new Map(this.loans.map(loan => [Number(loan.id), loan]));
    this.loans = (items || []).filter(loan => loan.active !== false).map(loan => ({ ...loan, editForm: {
      numeroNotaVenta: loan.numeroNotaVenta || '', idUsuarioCobrador: loan.idUsuarioCobrador ?? null, montoTotal: loan.montoTotal,
      montoInteresTotal: Number(loan.montoInteresTotal ?? loan.totalInteres ?? 0), frecuenciaPago: loan.frecuenciaPago || 'MENSUAL',
      fechaInicio: this.dateForInput(loan.fechaInicio), fechaPrimerPago: this.dateForInput(loan.fechaPrimerPago),
      numeroCuotas: loan.numeroCuotas || loan.cuotas?.length || 1, comentario: loan.comentario || ''
    }, cuotas: (loan.cuotas || []).map((installment: any) => ({ ...installment, fechaProgramada: this.dateForInput(installment.fechaProgramada) })) }));
    this.loans = this.loans.map(loan => {
      const old = previous.get(Number(loan.id));
      if (!old && this.autoShowInstallments) this.expandedLoanIds.add(Number(loan.id));
      return old ? Object.assign(old, loan) : loan;
    });
    if (this.selectedLoan) {
      this.selectedLoan = this.loans.find(loan => Number(loan.id) === Number(this.selectedLoan.id));
      this.selectedInstallment = this.selectedLoan?.cuotas.find((item: any) => Number(item.id) === Number(this.activeInstallmentId));
    }
    this.applyLoanFilter();
    this.restoreExpandedLoans();
    this.originalDates.clear();
    this.loans.forEach(loan => loan.cuotas.forEach((item: any) => this.originalDates.set(item.id, item.fechaProgramada)));
  }

  private async refreshLoansIfChanged(): Promise<void> {
    const customerId = Number(this.customer?.id);
    if (!customerId || document.hidden || this.loading || this.saving || this.refreshingLoans || this.showLoanForm || this.activeInstallmentId !== null || this.editingScheduleLoanId !== null || this.loans.some(loan => this.hasChanges(loan))) return;
    this.refreshingLoans = true;
    try {
      const items = await firstValueFrom(this.customersService.getCobranzaLoans(customerId));
      if (this.destroyed || this.loading || this.saving || this.hasPendingEdits || this.showLoanForm || this.activeInstallmentId !== null || Number(this.customer?.id) !== customerId) return;
      if (JSON.stringify(items || []) === this.loansSnapshot) return;
      this.setLoans(items);
      this.balancesChanged.emit();
    } catch (error) {
      console.warn('No se pudo sincronizar Cobranza automáticamente:', error);
    } finally {
      this.refreshingLoans = false;
    }
  }

  async updateLoanFromModal(): Promise<void> {
    const loan = this.loans.find(item => Number(item.id) === Number(this.loanEditId));
    if (!loan) return;
    const form = this.loanForm;
    const amount = Number(form.montoTotal), interest = this.loanInterestTotal, count = Number(form.numeroCuotas);
    if (!this.users.some(user => Number(user.id) === Number(form.idUsuarioCobrador))) { alerts.basicAlert('Cobrador requerido', 'Selecciona un cobrador de la empresa para este préstamo.', 'warning'); return; }
    if (!String(form.numeroNotaVenta || '').trim() || !Number.isFinite(amount) || amount <= 0 || !Number.isFinite(interest) || interest < 0 || !Number.isInteger(count) || count < 1 || !form.fechaInicio || !form.fechaPrimerPago) { alerts.basicAlert('Datos requeridos', 'Revisa nota, capital, interés, frecuencia, fechas y número de pagos.', 'warning'); return; }
    if (this.hasLoanPayments(loan) && this.hasLoanFinancialChanges({ ...loan, editForm: { ...loan.editForm, montoTotal: amount, montoInteresTotal: interest, frecuenciaPago: form.frecuenciaPago, fechaInicio: form.fechaInicio, fechaPrimerPago: form.fechaPrimerPago, numeroCuotas: count } })) { alerts.basicAlert('Préstamo con abonos', 'Este préstamo ya tiene pagos; solo puedes editar la nota y el comentario.', 'warning'); return; }
    this.saving = true;
    try {
      await firstValueFrom(this.customersService.updateCobranzaLoan(Number(loan.id), { numeroNotaVenta: String(form.numeroNotaVenta).trim(), idUsuarioCobrador: Number(form.idUsuarioCobrador), montoTotal: amount, montoInteresTotal: interest, tasaInteresMensual: this.rateFor(interest, amount), frecuenciaPago: form.frecuenciaPago || 'MENSUAL', fechaInicio: form.fechaInicio, fechaPrimerPago: form.fechaPrimerPago, numeroCuotas: count, comentario: String(form.comentario || '').trim() }));
      const items = await firstValueFrom(this.customersService.getCobranzaLoans(Number(this.customer.id)));
      this.setLoans(items); this.balancesChanged.emit(); this.loanModal?.close();
      alerts.basicAlert('Préstamo actualizado', 'Se guardaron los cambios del préstamo.', 'success');
    } catch (error: any) { alerts.basicAlert('No se pudo guardar el préstamo', error?.error?.error || error?.error?.message || error?.message || 'Verifica la conexión e inténtalo de nuevo.', 'error'); }
    finally { this.saving = false; }
  }
  async createLoan(): Promise<void> {
    if (this.saving) return;
    if (!this.users.some(user => Number(user.id) === Number(this.loanForm.idUsuarioCobrador))) { alerts.basicAlert('Cobrador requerido', 'Selecciona un cobrador de la empresa para este préstamo.', 'warning'); return; }
    const amount = Number(this.loanForm.montoTotal);
    const totalInterest = this.loanInterestTotal;
    const numberOfPayments = Number(this.loanForm.numeroCuotas);
    const receiptNumber = String(this.loanForm.numeroNotaVenta || '').trim();
    if (!receiptNumber || receiptNumber.length > 50 || !Number.isFinite(amount) || amount <= 0 || !Number.isFinite(totalInterest) || totalInterest < 0 || !Number.isInteger(numberOfPayments) || numberOfPayments < 1 || !this.loanForm.fechaInicio || !this.loanForm.fechaPrimerPago) { alerts.basicAlert('Datos requeridos', 'Captura el consecutivo de la nota de venta, capital mayor a cero, porcentaje de interés, periodo, número de pagos y fechas válidas.', 'warning'); return; }
    const previewRows = this.loanPreviewRows;
    const startDate = this.normalizeScheduledDate(this.loanForm.fechaInicio);
    const termDate = this.loanScheduleTermDate;
    if (previewRows.length !== numberOfPayments || !startDate || !termDate
      || previewRows.some((row, index) => row.fecha < startDate || row.fecha > termDate || (index > 0 && row.fecha <= previewRows[index - 1].fecha))) {
      alerts.basicAlert('Revisa el calendario', 'Las fechas deben quedar entre el inicio y el término del préstamo, y en orden consecutivo.', 'warning');
      return;
    }
    const confirmation = await alerts.confirmAlert('¿Confirmas crear este préstamo?', 'Después de registrar un abono, ya no podrás cambiar el monto, el interés, el plazo ni las fechas del préstamo. Revisa los datos antes de continuar.', 'warning', 'Sí, crear préstamo');
    if (!confirmation.isConfirmed || this.saving) return;
    this.saving = true;
    try {
      const saved: any = await firstValueFrom(this.customersService.createCobranzaLoan({ idCustomer: this.customer.id, idUsuarioCobrador: Number(this.loanForm.idUsuarioCobrador), numeroNotaVenta: receiptNumber, __consecutivoPrefijo: this.loanConsecutivePrefix, montoTotal: amount, montoInteresTotal: totalInterest, tasaInteresMensual: this.rateFor(totalInterest, amount), frecuenciaPago: this.loanForm.frecuenciaPago || 'MENSUAL', fechaInicio: this.loanForm.fechaInicio, fechaPrimerPago: this.loanForm.fechaPrimerPago, numeroCuotas: numberOfPayments, comentario: this.loanForm.comentario }));
      let scheduleWarning = false;
      try {
        let loanWithInstallments = saved;
        let installments = loanWithInstallments?.cuotas || loanWithInstallments?.Cuotas || [];
        if (!saved?.id || installments.length < numberOfPayments || installments.some((item: any) => !item?.id)) {
          const currentLoans = await firstValueFrom(this.customersService.getCobranzaLoans(Number(this.customer.id)));
          loanWithInstallments = (currentLoans || []).find((item: any) => Number(item.id) === Number(saved?.id))
            || (currentLoans || []).find((item: any) => String(item.numeroNotaVenta || '') === receiptNumber);
          installments = loanWithInstallments?.cuotas || [];
        }
        if (installments.length < numberOfPayments) throw new Error('No se recuperaron todas las cuotas creadas.');

        // La API crea primero las fechas base; reconciliamos cada cuota contra
        // el calendario validado que vio el usuario (incluida la regla de domingos).
        const scheduleChanges = previewRows.filter(row => {
          const installment = installments.find((item: any) => Number(item.numeroCuota) === row.numero);
          return !installment?.id || this.dateForInput(installment.fechaProgramada) !== row.fecha;
        });
        for (const row of scheduleChanges) {
          const installment = installments.find((item: any) => Number(item.numeroCuota) === row.numero);
          if (!installment?.id) throw new Error(`No se encontró el pago ${row.numero} para guardar su fecha.`);
          await firstValueFrom(this.customersService.updateCobranzaInstallmentDate(Number(installment.id), { fechaProgramada: row.fecha }));
        }
        if (scheduleChanges.length) {
          const verifiedLoans = await firstValueFrom(this.customersService.getCobranzaLoans(Number(this.customer.id)));
          const verifiedLoan = (verifiedLoans || []).find((item: any) => Number(item.id) === Number(loanWithInstallments?.id || saved?.id));
          const mismatch = previewRows.find(row => {
            const installment = (verifiedLoan?.cuotas || []).find((item: any) => Number(item.numeroCuota) === row.numero);
            return this.dateForInput(installment?.fechaProgramada) !== row.fecha;
          });
          if (mismatch) throw new Error(`No se confirmó la fecha del pago ${mismatch.numero}.`);
        }
      } catch (error) {
        console.error('El préstamo se creó, pero no se confirmaron todas las fechas del calendario:', error);
        scheduleWarning = true;
      }
      this.saving = false; this.closeLoanModal();
      const nextFirstPayment = this.firstPaymentFromStart(this.today());
      this.loanForm = { numeroNotaVenta: '', idUsuarioCobrador: null, montoTotal: null, porcentajeInteres: 20, montoInteresTotal: 0, frecuenciaPago: 'DIARIO', fechaInicio: this.today(), fechaPrimerPago: nextFirstPayment, fechaPrimerPagoBase: nextFirstPayment, fechasProgramadas: [], numeroCuotas: 15, comentario: '' };
      this.balancesChanged.emit();
      let createdLoan = saved;
      try {
        const refreshed = await firstValueFrom(this.customersService.getCobranzaLoans(this.customer.id));
        this.setLoans(refreshed);
        createdLoan = refreshed.find((loan: any) => Number(loan.id) === Number(saved?.id)) || refreshed.sort((a: any, b: any) => Number(b.id) - Number(a.id))[0] || saved;
      } catch (refreshError) {
        console.warn('El préstamo se guardó, pero no se actualizó el listado:', refreshError);
        if (saved) this.setLoans([...this.loans, saved]);
      }
      if (createdLoan?.id) {
        this.loanFilter = 'BALANCE'; this.applyLoanFilter();
        this.expandedLoanIds.add(Number(createdLoan.id)); this.restoreExpandedLoans();
      }
      if (scheduleWarning) alerts.basicAlert('Préstamo creado con aviso', 'El préstamo se creó, pero no se confirmaron todas las fechas del calendario. Revisa las cuotas antes de compartir el PDF.', 'warning');
    } catch (error: any) { console.error(error); this.saving = false; alerts.basicAlert('Error', error?.error?.error || 'No se pudo crear el préstamo y su calendario de pagos.', 'error'); }
  }

  async generatePromissoryNote(loan: any): Promise<void> {
    try {
      const pdfMake = (await import('pdfmake/build/pdfmake')).default;
      const pdfFonts = await import('pdfmake/build/vfs_fonts');
      (pdfMake as any).vfs = (pdfFonts as any).pdfMake?.vfs || (pdfFonts as any).default?.pdfMake?.vfs;
      const company: any = await firstValueFrom(this.rootService.getRootbyId(this.paymentCompanyId));
      const logo = company?.picture ? await this.base64EncodeService.convertImageToBase64(company.picture) : null;
      const logo2 = company?.picture2 ? await this.base64EncodeService.convertImageToBase64(company.picture2) : null;
      const money = (value: any) => this.money(value);
      const date = (value: any) => value ? String(value).slice(0, 10).split('-').reverse().join('/') : '';
      const installments = [...(loan.cuotas || [])].filter((item: any) => item.active !== false).sort((a: any, b: any) => a.numeroCuota - b.numeroCuota);
      const principal = Number(loan.montoTotal || 0);
      const interest = Number(loan.totalInteres ?? installments.reduce((sum: number, item: any) => sum + Number(item.montoInteres || 0), 0));
      const interestRate = principal > 0 ? Math.round(interest / principal * 10000) / 100 : 0;
      const frequency = this.frequencyLabel(loan.frecuenciaPago).toLowerCase();
      const due = installments.reduce((sum: number, item: any) => sum + Number(item.montoProgramado || 0), 0);
      const receiptFolio = String(loan.numeroNotaVenta || '').trim() || '—';
      const navy = '#00003F';
      const gray = '#D3D3D3';
      const grid = { hLineWidth: () => 0.6, vLineWidth: () => 0.6, hLineColor: () => navy, vLineColor: () => navy, paddingLeft: () => 5, paddingRight: () => 5, paddingTop: () => 4, paddingBottom: () => 4 };
      const scheduleGrid = { ...grid, paddingLeft: () => 3, paddingRight: () => 3, paddingTop: () => 1, paddingBottom: () => 1 };
      const scheduleFontSize = installments.length > 16 ? 6.5 : installments.length > 10 ? 7 : 7.5;
      const customerName = this.customer?.nameContact || this.customer?.company || `Cliente #${this.customer?.id || loan.idCustomer}`;
      const customerAddress = [this.customer?.address, this.customer?.neighborhood, this.customer?.city, this.customer?.state, this.customer?.cp ? `C.P. ${this.customer.cp}` : ''].filter(Boolean).join(', ');
      const companyAddress = [company?.address, company?.city, company?.state, company?.cp ? `C.P. ${company.cp}` : ''].filter(Boolean).join(', ');
      const serviceRows: any[][] = [[
        ...['CANT', 'UNIDAD', 'CÓDIGO', 'DESCRIPCIÓN', 'P.UNITARIO', 'D1', 'D2', 'D3', 'IMPORTE'].map(label => ({ text: label, bold: true, color: '#FFFFFF', fillColor: navy, alignment: ['P.UNITARIO', 'IMPORTE'].includes(label) ? 'right' : 'center', fontSize: 7.5 })),
      ], [
        { text: '1', alignment: 'center' }, { text: 'SER', alignment: 'center' }, { text: String(loan.id), alignment: 'center' },
        { text: `PRÉSTAMO · Capital ${money(principal)} · Interés total ${money(interest)} (${interestRate}%)`, bold: true },
        { text: money(principal), alignment: 'right' }, { text: `${interestRate}%`, alignment: 'center' },
        { text: `${installments.length} pagos ${frequency}`, alignment: 'center' }, { text: '—', alignment: 'center' },
        { text: money(due), alignment: 'right', bold: true },
      ]];
      const rows: any[][] = [[
        ...['PAGO', 'FECHA', 'CAPITAL', 'INTERÉS', 'IMPORTE'].map((label, index) => ({ text: label, bold: true, color: '#FFFFFF', fillColor: navy, alignment: index > 1 ? 'right' : 'center', fontSize: 8 })),
      ]];
      for (const item of installments) rows.push([
        { text: String(item.numeroCuota), alignment: 'center' }, date(item.fechaProgramada),
        { text: money(item.montoCapital ?? item.montoProgramado), alignment: 'right' },
        { text: money(item.montoInteres || 0), alignment: 'right' },
        { text: money(item.montoProgramado), alignment: 'right', bold: true },
      ]);
      const text = (value: any) => String(value || '').trim();
      const content: any[] = [
        { columns: [logo ? { width: 80, image: logo, fit: [72, 58] } : { width: 80, text: text(company?.name), bold: true, fontSize: 10, color: navy, margin: [0, 12, 0, 0] }, { text: `${text(company?.name)}${companyAddress ? `\n${companyAddress}` : ''}${company?.phone ? `\nTEL.: ${company.phone}` : ''}${company?.rfc ? `\nR.F.C.: ${company.rfc}` : ''}`, alignment: 'center', fontSize: 8, margin: [0, 8, 0, 0] }, logo2 ? { width: 65, image: logo2, fit: [60, 50], alignment: 'right' } : { width: 65, text: '' }, { width: 188, table: { widths: [78, '*'], body: [[{ text: 'N° NOTA DE VENTA', bold: true, color: '#FFFFFF', fillColor: navy, alignment: 'center', colSpan: 2 }, {}], [{ text: 'SERIE-FOLIO', bold: true, alignment: 'center', fontSize: 7 }, { text: 'FECHA Y HORA DE EMISIÓN', bold: true, alignment: 'center', fontSize: 6 }], [{ text: receiptFolio, bold: true, alignment: 'center', fontSize: 12 }, { text: `${date(loan.fechaInicio)}  ${new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}`, alignment: 'center', fontSize: 7 }]] }, layout: grid }], columnGap: 5, margin: [0, 0, 0, 12] },
        { table: { widths: ['*'], body: [[{ text: 'CLIENTE:', bold: true, color: '#FFFFFF', fillColor: navy, fontSize: 9 }], [{ columns: [{ width: '60%', stack: [{ text: customerName, bold: true }, ...(this.customer?.rfc ? [{ text: `R.F.C.: ${this.customer.rfc}` }] : []), ...(customerAddress ? [{ text: customerAddress }] : [])] }, { width: '40%', stack: [...(this.customer?.phone ? [{ text: `Teléfono: ${this.customer.phone}` }] : []), { text: `Vendedor: ${text(company?.name)}` }, { text: `Observaciones: Préstamo #${loan.id}${text(loan.comentario) ? ` · ${text(loan.comentario)}` : ''}` }] }], fillColor: gray, margin: [6, 6, 6, 6] }]] }, layout: grid, margin: [0, 0, 0, 7] },
        { table: { headerRows: 1, widths: [28, 40, 40, '*', 60, 34, 47, 26, 68], body: serviceRows }, layout: grid, fontSize: 8 },
        { table: { widths: ['*'], body: [[{ text: 'DETALLE DE PAGOS', bold: true, color: '#FFFFFF', fillColor: navy, fontSize: 8 }]] }, layout: grid, margin: [0, 7, 0, 0] },
        { table: { headerRows: 1, widths: [42, 78, '*', '*', '*'], body: rows }, layout: scheduleGrid, fontSize: scheduleFontSize },
        { table: { widths: ['68%', '32%'], body: [[
          { stack: [{ text: 'PAGO EN PARCIALIDADES', bold: true }, { text: 'MÉTODO DE PAGO: POR DEFINIR' }, { text: `CONDICIONES DE PAGO: CRÉDITO A ${installments.length} ${installments.length === 1 ? 'PAGO' : 'PAGOS'}` }, { text: `PRIMER PAGO: ${date(installments[0]?.fechaProgramada)}` }] , fillColor: '#FFFFFF', margin: [6, 7, 6, 7] },
          { table: { widths: ['*', 'auto'], body: [[{ text: 'TOTAL', bold: true, color: '#FFFFFF', fillColor: navy, colSpan: 2, alignment: 'center' }, {}], [{ text: 'CAPITAL:' }, { text: money(principal), alignment: 'right' }], [{ text: `INTERÉS TOTAL (${interestRate}%):` }, { text: money(interest), alignment: 'right' }], [{ text: `FRECUENCIA: ${frequency.toUpperCase()}` }, { text: `${installments.length} pagos`, alignment: 'right' }], [{ text: 'TOTAL A PAGAR:', bold: true }, { text: money(due), alignment: 'right', bold: true }]].map(row => row.map(cell => Object.keys(cell).length ? { ...cell, fillColor: cell.fillColor || gray } : cell)) }, layout: grid, fontSize: 8 },
        ]] }, layout: { hLineWidth: () => 0, vLineWidth: () => 0 }, margin: [0, 7, 0, 7] },
        { text: `CANTIDAD CON LETRA: (${this.amountInWords(due)} PESOS ${String(Math.round((due - Math.floor(due)) * 100)).padStart(2, '0')}/100 M.N.)`, bold: true, margin: [3, 2, 3, 8], fontSize: 8 },
        { table: { widths: ['*'], body: [
          [{ text: `PAGARÉ: BUENO POR ${money(due)}`, bold: true, color: '#FFFFFF', fillColor: navy, alignment: 'center', fontSize: 10 }],
          [{ text: `LUGAR Y FECHA: ${text(company?.city || company?.location || '')} ${date(loan.fechaInicio)}\n\nPOR ESTE PAGARÉ PROMETO INCONDICIONALMENTE PAGAR A LA ORDEN DE ${text(company?.name) || '________________'} LA CANTIDAD DE ${money(due)} (${this.amountInWords(due)} PESOS ${String(Math.round((due - Math.floor(due)) * 100)).padStart(2, '0')}/100 M.N.) CONFORME AL CALENDARIO DE PAGOS. El capital prestado es ${money(principal)} y genera un interés ordinario total fijo de ${money(interest)}, equivalente al ${interestRate}% del capital; se distribuye en ${installments.length} pagos con frecuencia ${frequency}, conforme al calendario adjunto. El vencimiento final es el ${date(installments[installments.length - 1]?.fechaProgramada)}. En caso de incumplimiento, se aplicará una tasa moratoria del 3% mensual sobre los saldos insolutos vencidos, desde la fecha de incumplimiento y hasta el pago total, sin que por ello se entienda prorrogado el plazo.\n\nNOMBRE Y DATOS DEL DEUDOR:\nNOMBRE: ${customerName}${customerAddress ? `\nDIRECCIÓN: ${customerAddress}` : ''}${this.customer?.phone ? `\nTELÉFONO: ${this.customer.phone}` : ''}\n\nACEPTO (AMOS)\n\n____________________________________________`, fillColor: gray, alignment: 'justify', margin: [8, 5, 8, 5], fontSize: 7.5 }],
        ] }, layout: grid, margin: [0, 0, 0, 0] },
      ];
      const safeReceiptFolio = receiptFolio.replace(/[^\w.-]+/g, '_');
      await this.pdfPreview.show((pdfMake as any).createPdf({ pageSize: 'LETTER', pageMargins: [20, 14, 20, 16], background: () => ({ canvas: [{ type: 'rect', x: 0, y: 0, w: 612, h: 792, color: '#FFFFFF' }] }), content, defaultStyle: { font: 'Roboto', fontSize: 7.5 } }), `Nota de venta ${receiptFolio} · Préstamo #${loan.id}`, `Nota_venta_pagare_${safeReceiptFolio}.pdf`, { directWhatsApp: true, whatsappPhone: this.customer?.phone || this.customer?.mobile || '' });
    } catch (error) {
      console.error('No se pudo generar el pagaré:', error);
      alerts.basicAlert('Préstamo guardado', 'El préstamo se guardó, pero no se pudo generar el pagaré PDF.', 'warning');
    }
  }

  private amountInWords(value: number): string {
    const whole = Math.floor(Math.max(0, value));
    if (whole === 0) return 'CERO';
    const units = ['', 'UNO', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE'];
    const tens = ['', 'DIEZ', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
    const underTwenty = ['DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE'];
    const hundreds = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];
    const group = (n: number): string => {
      if (n === 100) return 'CIEN';
      const h = Math.floor(n / 100), rest = n % 100;
      let result = hundreds[h];
      if (rest >= 10 && rest < 20) return [result, underTwenty[rest - 10]].filter(Boolean).join(' ');
      const t = Math.floor(rest / 10), u = rest % 10;
      const tenText = t === 2 && u ? `VEINTI${units[u].toLowerCase()}`.toUpperCase() : t > 2 && u ? `${tens[t]} Y ${units[u]}` : tens[t] || units[u];
      return [result, tenText].filter(Boolean).join(' ');
    };
    const millions = Math.floor(whole / 1_000_000), thousands = Math.floor((whole % 1_000_000) / 1000), remainder = whole % 1000;
    const parts = [];
    if (millions) parts.push(millions === 1 ? 'UN MILLÓN' : `${group(millions)} MILLONES`);
    if (thousands) parts.push(thousands === 1 ? 'MIL' : `${group(thousands)} MIL`);
    if (remainder) parts.push(group(remainder));
    return parts.join(' ');
  }

  editPayment(payment: any, installment: any, loan: any): void {
    if (this.saving || !this.paymentModal || this.hasPendingEdits) return;
    this.selectedLoan = loan; this.selectedInstallment = installment; this.activeInstallmentId = installment.id; this.paymentEditId = Number(payment.id);
    this.abonoForm = { fechaPago: this.dateForInput(payment.fechaPago), monto: Number(payment.monto), idTipoPago: payment.idTipoPago ?? null, idUsuarioCobrador: payment.idUsuarioCobrador ?? null, origenCobro: payment.origenCobro || 'DOMICILIO', idCajeroTurno: payment.idCajeroTurno ?? null, comentario: payment.comentario || '' };
    this.loadOpenCashTurns();
  }
  toggleAbonoForm(installment: any): void {
    if (this.saving || this.paymentModal) return;
    if (this.hasPendingEdits) { alerts.basicAlert('Cambios pendientes', 'Guarda o deshaz los cambios del préstamo antes de registrar un abono.', 'info'); return; }
    this.selectedLoan = this.loans.find(loan => Number(loan.id) === Number(installment.idPrestamo));
    if (!this.selectedLoan) return;
    this.selectedInstallment = installment;
    this.activeInstallmentId = installment.id;
    const currentUserId = Number(this.signalsService.getIdUSer()());
    this.abonoForm = { fechaPago: this.dateForInput(installment.fechaProgramada) || this.today(), monto: this.installmentBalance(installment), idTipoPago: this.paymentTypes[0]?.id ?? null, idUsuarioCobrador: this.selectedLoan?.idUsuarioCobrador ?? (this.users.some(user => Number(user.id) === currentUserId) ? currentUserId : null), origenCobro: 'DOMICILIO', idCajeroTurno: null, comentario: '' };
    this.loadOpenCashTurns();
    this.paymentModal = this.modalService.open(this.paymentTemplate, { size: 'lg', centered: true, windowClass: 'cobranza-compact-modal', backdrop: 'static', keyboard: false, scrollable: true });
    this.paymentModal.result.then(() => this.resetPaymentSelection(), () => this.resetPaymentSelection());
  }
  private resetPaymentSelection(): void { this.paymentModal = null; this.paymentEditId = null; this.activeInstallmentId = null; this.selectedLoan = null; this.selectedInstallment = null; }

  async updatePayment(installment: any): Promise<void> {
    if (!this.paymentEditId || this.saving) return;
    const form = { ...this.abonoForm }, amount = Number(form.monto);
    if (!form.fechaPago || !Number.isFinite(amount) || amount <= 0) { alerts.basicAlert('Monto no válido', 'Captura un monto mayor a cero.', 'warning'); return; }
    if (!form.idTipoPago) { alerts.basicAlert('Tipo de pago requerido', 'Selecciona cómo se recibió el abono.', 'warning'); return; }
    if (form.origenCobro === 'NEGOCIO' && !form.idCajeroTurno) { alerts.basicAlert('Caja requerida', 'Selecciona una caja de cobranza abierta.', 'warning'); return; }
    this.saving = true;
    try {
      await firstValueFrom(this.customersService.updateCobranzaInstallmentPayment(this.paymentEditId, { fechaPago: form.fechaPago, monto: amount, idTipoPago: form.idTipoPago, idUsuarioCobrador: form.idUsuarioCobrador, origenCobro: form.origenCobro, idCajeroTurno: form.origenCobro === 'NEGOCIO' ? form.idCajeroTurno : null, comentario: form.comentario }));
      const items = await firstValueFrom(this.customersService.getCobranzaLoans(Number(this.customer.id)));
      this.setLoans(items); this.balancesChanged.emit(); this.paymentModal?.close();
      alerts.basicAlert('Abono actualizado', 'Se guardaron los cambios del abono.', 'success');
    } catch (error: any) { alerts.basicAlert('No se pudo editar el abono', error?.error?.error || error?.error?.message || error?.message || 'Verifica la conexión e inténtalo de nuevo.', 'error'); }
    finally { this.saving = false; }
  }
  async recordPayment(installment: any): Promise<void> {
    if (this.saving || this.loading) return;
    const paymentForm = { ...this.abonoForm };
    const amount = Number(paymentForm.monto);
    const loan = this.loans.find(item => Number(item.id) === Number(installment.idPrestamo));
    const loanBalance = loan ? this.loanBalance(loan) : 0;
    if (!paymentForm.fechaPago || !Number.isFinite(amount) || amount <= 0) { alerts.basicAlert('Monto no válido', 'Captura un monto mayor a cero.', 'warning'); return; }
    if (!paymentForm.idTipoPago) { alerts.basicAlert('Tipo de pago requerido', 'Selecciona cómo se recibió el abono.', 'warning'); return; }
    if (paymentForm.origenCobro === 'NEGOCIO' && !paymentForm.idCajeroTurno) { alerts.basicAlert('Caja requerida', 'Abre y selecciona una caja de cobranza para registrar este pago.', 'warning'); return; }
    this.saving = true;
    let saved: any;
    try {
      saved = await firstValueFrom(this.customersService.addCobranzaInstallmentPayment(installment.id, { fechaPago: paymentForm.fechaPago, monto: amount, idTipoPago: paymentForm.idTipoPago, idUsuarioCobrador: paymentForm.idUsuarioCobrador, origenCobro: paymentForm.origenCobro, idCajeroTurno: paymentForm.origenCobro === 'NEGOCIO' ? paymentForm.idCajeroTurno : null, comentario: paymentForm.comentario }));
    } catch (error: any) { console.error(error); this.saving = false; alerts.basicAlert('Error', error?.error?.error || 'No se pudo registrar el abono.', 'error'); return; }
    // El abono ya quedó guardado. Cierra y libera la captura antes de preparar el ticket.
    this.paymentModal?.close(); this.paymentModal = null;
    this.saving = false;
    this.activeInstallmentId = null;
    this.loadLoans();
    this.balancesChanged.emit();
    try {
      const collector = this.users.find(user => Number(user.id) === Number(paymentForm.idUsuarioCobrador));
      const selectedCollectorId = Number(paymentForm.idUsuarioCobrador || this.signalsService.getIdUSer()() || 0);
      const collectorName = collector?.displayName || ((!selectedCollectorId || selectedCollectorId === Number(this.signalsService.getIdUSer()())) ? this.signalsService.getDisplayName()() : '') || collector?.usersmall || 'COBRADOR';
      // Usa la hora real guardada por el servidor (abono.inicio) en vez de la hora del
      // navegador al imprimir: si tardas en abrir el ticket, la del navegador ya no coincide
      // con el momento real del cobro.
      const savedInicio = saved?.inicio ? new Date(saved.inicio) : null;
      const horaCobro = savedInicio && !isNaN(savedInicio.getTime())
        ? savedInicio.toLocaleTimeString('es-MX', { hour12: false })
        : undefined;
      const receipt = {
        id: saved?.id, fecha: paymentForm.fechaPago, hora: horaCobro, monto: amount,
        saldoInicial: this.payableTotal(loan), saldoAnterior: loanBalance,
        saldoPendiente: Math.max(0, loanBalance - amount),
        montoAFavor: Math.max(0, amount - loanBalance),
        tipoPago: this.paymentTypes.find(item => item.id === paymentForm.idTipoPago)?.description || 'Pago',
        cliente: this.customer?.nameContact || this.customer?.company || 'Cliente',
        prestamo: installment.idPrestamo, capitalPrestamo: Number(loan.montoTotal || 0),
        interesTotal: Number(loan.montoInteresTotal ?? loan.totalInteres ?? 0),
        cuota: installment.numeroCuota, numeroPagos: Number(loan.numeroCuotas || loan.cuotas?.length || 1),
        cobrador: collectorName, empresaId: this.paymentCompanyId,
      };
      await this.posTicket.printCobranza(receipt);
    } catch (error: any) {
      console.error('El abono se guardó, pero no se pudo preparar el ticket:', error);
      alerts.basicAlert('Abono guardado sin vista previa', `El abono ya quedó registrado. No lo captures otra vez. ${error?.message || 'No se pudo preparar el PDF. Puedes abrirlo desde el historial.'}`, 'warning');
    }
  }

  async deactivatePayment(payment: any): Promise<void> {
    if (this.saving || this.loading || this.paymentEditId) return;
    const result = await alerts.confirmAlert('Quitar abono', 'El abono se conservará inactivo en el historial.', 'warning', 'Sí, quitar');
    if (!result.isConfirmed) return;
    this.saving = true;
    this.customersService.deactivateCobranzaInstallmentPayment(payment.id).subscribe({ next: () => { this.saving = false; this.loadLoans(); this.balancesChanged.emit(); }, error: error => { this.saving = false; console.error(error); alerts.basicAlert('Error', error?.error?.error || 'No se pudo quitar el abono.', 'error'); } });
  }

  async deactivateInstallment(installment: any): Promise<void> {
    const fecha = String(installment.fechaProgramada || '').slice(0, 10).split('-').reverse().join('/');
    const result = await alerts.confirmAlert('¿Borrar esta fecha?', `¿Estás seguro de borrar la letra ${installment.numeroCuota} programada para el ${fecha}? No tiene abonos y el préstamo está liquidado; quedará inactiva en el historial.`, 'warning', 'Sí, borrar');
    if (!result.isConfirmed) return;
    this.customersService.deactivateCobranzaInstallment(installment.id).subscribe({
      next: () => { this.loadLoans(); this.balancesChanged.emit(); },
      error: error => { console.error(error); alerts.basicAlert('Error', error?.error?.error || 'No se pudo borrar la letra.', 'error'); }
    });
  }

  async deactivateLoan(loan: any): Promise<void> {
    if (this.saving) return;
    const result = await alerts.confirmAlert(
      'Dar de baja este préstamo',
      `¿Seguro que quieres dar de baja el préstamo #${loan.id}? No se borra nada, solo deja de aparecer como activo en reportes y en la lista de cobranza (el historial de abonos se conserva).`,
      'warning', 'Sí, dar de baja'
    );
    if (!result.isConfirmed) return;
    this.saving = true;
    this.customersService.deactivateCobranzaLoan(Number(loan.id)).subscribe({
      next: async () => {
        this.saving = false;
        const items = await firstValueFrom(this.customersService.getCobranzaLoans(Number(this.customer.id)));
        this.setLoans(items); this.balancesChanged.emit();
        alerts.basicAlert('Préstamo dado de baja', 'Ya no aparecerá como activo.', 'success');
      },
      error: error => { this.saving = false; console.error(error); alerts.basicAlert('Error', error?.error?.error || 'No se pudo dar de baja el préstamo.', 'error'); }
    });
  }
}
