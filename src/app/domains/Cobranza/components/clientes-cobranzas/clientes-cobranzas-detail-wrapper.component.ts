import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ICellRendererAngularComp } from 'ag-grid-angular';
import { ICellRendererParams } from 'ag-grid-enterprise';
import { CustomersCotizacionesComponent } from 'app/domains/ModAdmon/components/customers/customers-cotizaciones.component';
import { CustomersAgendaComponent } from 'app/domains/ModAdmon/components/customers/customers-agenda.component';
import { ClientesCobranzasPagosComponent } from './clientes-cobranzas-pagos.component';
import { ClientesCobranzasFotosComponent } from './clientes-cobranzas-fotos.component';

@Component({
  selector: 'app-clientes-cobranzas-detail-wrapper',
  standalone: true,
  imports: [CommonModule, CustomersCotizacionesComponent, CustomersAgendaComponent, ClientesCobranzasPagosComponent, ClientesCobranzasFotosComponent],
  styles: [':host { display: inline-block; width: 100%; }'],
  template: `
    <app-customers-cotizaciones *ngIf="mode === 'cotizaciones'" [inputCustomer]="customer" [inputIdCompany]="idCompany"></app-customers-cotizaciones>
    <app-customers-agenda *ngIf="mode === 'agenda'" [inputCustomer]="customer" [inputIdCompany]="idCompany"></app-customers-agenda>
    <app-clientes-cobranzas-pagos *ngIf="mode === 'pagos'" [customer]="customer" [idCompany]="idCompany" (balancesChanged)="onBalancesChanged()"></app-clientes-cobranzas-pagos>
    <app-clientes-cobranzas-fotos *ngIf="mode === 'fotos'" [customer]="customer" [idCompany]="idCompany"></app-clientes-cobranzas-fotos>
  `
})
export class ClientesCobranzasDetailWrapperComponent implements ICellRendererAngularComp {
  mode: 'cotizaciones' | 'agenda' | 'pagos' | 'fotos' = 'cotizaciones';
  customer: any = null;
  idCompany = 0;
  onBalancesChanged: () => void = () => {};
  agInit(params: ICellRendererParams): void {
    this.customer = params.data;
    this.idCompany = (params as any).context?.idCompany ?? 0;
    this.onBalancesChanged = (params as any).context?.onBalancesChanged ?? (() => {});
    this.mode = params.data?.__detailMode ?? 'cotizaciones';
  }
  refresh(params: ICellRendererParams): boolean {
    if (Number(params.data?.id) !== Number(this.customer?.id)
      || (params.data?.__detailMode ?? 'cotizaciones') !== this.mode) return false;
    Object.assign(this.customer, params.data);
    return true;
  }
}
