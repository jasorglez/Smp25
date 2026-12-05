import { CommonModule } from '@angular/common';
import { Component, effect, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { lastValueFrom } from 'rxjs';
import { alerts } from 'app/helpers/alerts';
import { confirmExitIfUnsaved } from 'app/helpers/can-deactivate.helper';
import { CanComponentDeactivate } from 'app/guards/unsaved-changes.guard';
import { CobranzaEquipo, CobranzaEquiposService } from 'app/services/cobranza-equipos.service';
import { SignalsService } from 'app/services/signals.service';

@Component({
  selector: 'app-equipos-impresion',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './equipos-impresion.component.html',
  styleUrl: './equipos-impresion.component.scss'
})
export class EquiposImpresionComponent implements CanComponentDeactivate {
  private service = inject(CobranzaEquiposService);
  private signals = inject(SignalsService);
  private savedItem: CobranzaEquipo | null = null;

  readonly categories = [
    { value: 'TERMINAL_MOVIL', label: 'Terminal móvil' },
    { value: 'IMPRESORA_TERMICA', label: 'Impresora térmica' },
    { value: 'LECTOR', label: 'Lector' },
    { value: 'OTRO', label: 'Otro equipo' }
  ];
  idRoot = 0;
  items: CobranzaEquipo[] = [];
  selected: CobranzaEquipo | null = null;
  form = this.emptyItem();
  characteristicsText = '';
  hasUnsavedChanges = false;
  isAdding = false;
  isLoading = false;
  isSaving = false;

  constructor() {
    effect(() => {
      const root = Number(this.signals.getRootSelectedBySidebar()() || localStorage.getItem('company') || 0);
      if (root !== this.idRoot) {
        this.idRoot = root;
        this.load();
      }
    });
  }

  load(): void {
    this.selected = null;
    this.hasUnsavedChanges = false;
    this.isAdding = false;
    if (!this.idRoot) { this.items = []; return; }
    this.isLoading = true;
    this.service.getByCompany(this.idRoot).subscribe({
      next: response => {
        const rows = Array.isArray(response) ? response : [];
        this.items = rows.map(item => ({ ...item, idRoot: item.idRoot ?? null }))
          .sort((a, b) => Number(a.idRoot !== null) - Number(b.idRoot !== null) || a.categoria.localeCompare(b.categoria) || a.modelo.localeCompare(b.modelo));
        this.isLoading = false;
      },
      error: error => {
        this.isLoading = false;
        console.error('Error al cargar catálogo de equipos de Cobranza', error);
        alerts.basicAlert('Error', 'No se pudo cargar el catálogo de equipos. Verifica que el servicio de Administración tenga disponible el catálogo de Cobranza.', 'error');
      }
    });
  }

  add(): void {
    if (!this.idRoot) {
      alerts.basicAlert('Empresa', 'Selecciona una empresa antes de agregar un equipo.', 'warning');
      return;
    }
    this.selected = null;
    this.form = this.emptyItem();
    this.characteristicsText = '';
    this.isAdding = true;
    this.hasUnsavedChanges = true;
  }

  select(item: CobranzaEquipo): void {
    this.selected = item;
    this.form = { ...item, caracteristicas: item.caracteristicas ? { ...item.caracteristicas } : {} };
    this.characteristicsText = this.toCharacteristicsText(item.caracteristicas);
    this.savedItem = { ...this.form, caracteristicas: { ...this.form.caracteristicas } };
    this.isAdding = false;
    this.hasUnsavedChanges = false;
  }

  onChange(): void {
    if (!this.isAdding && !this.savedItem) return;
    this.hasUnsavedChanges = this.isAdding || JSON.stringify(this.form) !== JSON.stringify(this.savedItem)
      || this.characteristicsText !== this.toCharacteristicsText(this.savedItem?.caracteristicas);
  }

  async save(): Promise<void> {
    const fabricante = this.form.fabricante.trim();
    const modelo = this.form.modelo.trim();
    if (!fabricante || !modelo) {
      alerts.basicAlert('Datos requeridos', 'Captura el fabricante y el modelo del equipo.', 'warning');
      return;
    }
    if (!this.idRoot) return;
    const characteristics = this.parseCharacteristics(this.characteristicsText);
    if (characteristics === null) {
      alerts.basicAlert('Características inválidas', 'Usa una característica por renglón con el formato “nombre: valor”.', 'warning');
      return;
    }
    const item: CobranzaEquipo = {
      ...this.form, id: this.isAdding ? 0 : this.form.id, idRoot: this.idRoot,
      fabricante, modelo, caracteristicas: characteristics
    };
    this.isSaving = true;
    try {
      if (this.isAdding) await lastValueFrom(this.service.create(item));
      else await lastValueFrom(this.service.update(item));
      this.hasUnsavedChanges = false;
      alerts.basicAlert('Guardado', 'El modelo quedó guardado en el catálogo de esta empresa.', 'success');
      this.load();
    } catch (error: any) {
      console.error('Error al guardar modelo de equipo', error);
      alerts.basicAlert('Error', error?.error && typeof error.error === 'string' ? error.error : 'No se pudo guardar el modelo. Verifica que el servicio de Administración esté actualizado.', 'error');
    } finally { this.isSaving = false; }
  }

  async remove(): Promise<void> {
    if (!this.selected || this.selected.idRoot === null) return;
    try {
      await lastValueFrom(this.service.delete(this.selected.id, this.idRoot));
      alerts.basicAlert('Eliminado', 'El modelo se quitó del catálogo de esta empresa.', 'success');
      this.load();
    } catch (error) {
      console.error('Error al eliminar modelo de equipo', error);
      alerts.basicAlert('Error', 'No se pudo eliminar el modelo del catálogo.', 'error');
    }
  }

  undo(): void {
    if (this.isAdding) {
      this.form = this.emptyItem();
      this.characteristicsText = '';
      this.isAdding = false;
      this.hasUnsavedChanges = false;
      return;
    }
    if (this.savedItem) this.select(this.savedItem);
  }

  canDeactivate(): Promise<boolean> { return confirmExitIfUnsaved(this.hasUnsavedChanges); }

  private emptyItem(): CobranzaEquipo {
    return { id: 0, idRoot: this.idRoot || null, categoria: 'TERMINAL_MOVIL', fabricante: '', modelo: '', caracteristicas: {}, permiteImpresion: false, active: true };
  }

  private parseCharacteristics(text: string): Record<string, string> | null {
    const result: Record<string, string> = {};
    for (const line of text.split('\n').map(value => value.trim()).filter(Boolean)) {
      const separator = line.indexOf(':');
      if (separator < 1 || !line.slice(separator + 1).trim()) return null;
      result[line.slice(0, separator).trim()] = line.slice(separator + 1).trim();
    }
    return result;
  }

  private toCharacteristicsText(value?: Record<string, string> | null): string {
    return Object.entries(value || {}).map(([key, item]) => `${key}: ${item}`).join('\n');
  }
}
