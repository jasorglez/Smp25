import { Component } from '@angular/core';
import { ICellRendererAngularComp } from 'ag-grid-angular';
import { ICellRendererParams, IRowNode } from 'ag-grid-community';
import { CommonModule } from '@angular/common';

export interface IButtonCellRendererParams extends ICellRendererParams {
  onClick: (node: IRowNode) => void;
  icon?: string;
  title?: string;
  disabled?: boolean | ((node: IRowNode) => boolean);
  disabledTitle?: string;
}

@Component({
  selector: 'app-button-cell-renderer-expenditure',
  standalone: true,
  imports: [CommonModule],
  template: `
    <button
      class="btn btn-sm btn-outline-primary w-100"
      (click)="onClick($event)"
      [disabled]="isDisabled"
      [title]="(isDisabled ? params.disabledTitle : params.title) || params.title || 'Hacer clic para ver los conceptos'">
      <i [class]="iconClass" class="me-1"></i>
      <span>{{ value }}</span>
    </button>
  `
})
export class ButtonCellRendererExpenditureComponent implements ICellRendererAngularComp {
  public params!: IButtonCellRendererParams;
  public value: string | number;
  public iconClass: string;
  public isDisabled = false;

  agInit(params: IButtonCellRendererParams): void {
    this.params = params;
    this.value = this.params.value || 0;
    this.iconClass = this.params.icon || 'bi-list-ul';
    this.isDisabled = this.resolveDisabled(params);
  }

  refresh(params: IButtonCellRendererParams): boolean {
    this.params = params;
    this.value = this.params.value || 0;
    this.isDisabled = this.resolveDisabled(params);
    return true;
  }

  onClick(event: any): void {
    if (this.isDisabled) return;
    this.params.onClick(this.params.node);
  }

  private resolveDisabled(params: IButtonCellRendererParams): boolean {
    return typeof params.disabled === 'function' ? params.disabled(params.node) : !!params.disabled;
  }
}
