import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { alerts } from 'app/helpers/alerts';
import { StoragesService } from 'app/services/storages.service';
import { CobranzaFotosClienteService, FotoClienteCobranza } from 'app/services/cobranza-fotos-cliente.service';

type TipoFoto = 'PERFIL' | 'DOMICILIO' | 'REFERENCIA';

@Component({
  selector: 'app-clientes-cobranzas-fotos',
  standalone: true,
  imports: [CommonModule, FormsModule],
  styles: [`
    :host { display: block; }
    .foto-seccion { margin-bottom: 1rem; }
    .foto-grid { display: flex; flex-wrap: wrap; gap: 10px; }
    .foto-card { width: 140px; border: 1px solid #d7e2ef; border-radius: 8px; overflow: hidden; background: #fff; }
    .foto-card img { width: 100%; height: 110px; object-fit: cover; display: block; cursor: zoom-in; }
    .foto-card .foto-body { padding: 6px; }
    .foto-card input { font-size: 11px; }
    .foto-empty { font-size: 12px; color: #6c757d; }
  `],
  template: `
    <section class="p-3 border-top bg-light" [attr.aria-busy]="uploading">
      <div class="d-flex align-items-center gap-2 mb-3">
        <strong>Fotos — {{ customer?.nameContact || customer?.company }}</strong>
        <small class="text-muted" *ngIf="loading">Cargando…</small>
      </div>

      <div class="foto-seccion" *ngFor="let seccion of secciones">
        <div class="d-flex align-items-center gap-2 mb-2">
          <span class="fw-semibold small">{{ seccion.label }}</span>
          <button class="btn btn-sm btn-outline-primary" type="button" (click)="triggerUpload(seccion.tipo)" [disabled]="uploading">
            <i class="bi bi-camera-fill me-1"></i>{{ uploading === seccion.tipo ? 'Subiendo…' : 'Agregar foto' }}
          </button>
        </div>
        <div class="foto-grid" *ngIf="fotosPorTipo(seccion.tipo).length; else sinFotos">
          <div class="foto-card" *ngFor="let foto of fotosPorTipo(seccion.tipo)">
            <img [src]="foto.url" [alt]="seccion.label" (click)="verFoto(foto)">
            <div class="foto-body">
              <input class="form-control form-control-sm mb-1" placeholder="Comentario" [(ngModel)]="foto.comentario" (change)="guardarComentario(foto)">
              <button class="btn btn-sm btn-outline-danger w-100" type="button" (click)="eliminarFoto(foto)">
                <i class="bi bi-trash"></i> Quitar
              </button>
            </div>
          </div>
        </div>
        <ng-template #sinFotos><div class="foto-empty">Sin fotos de {{ seccion.label.toLowerCase() }}.</div></ng-template>
      </div>
    </section>
  `,
})
export class ClientesCobranzasFotosComponent implements OnChanges {
  @Input() customer: any;
  @Input() idCompany = 0;
  @Output() fotosChanged = new EventEmitter<void>();

  private fotosService = inject(CobranzaFotosClienteService);
  private storagesService = inject(StoragesService);

  readonly secciones: { tipo: TipoFoto; label: string }[] = [
    { tipo: 'PERFIL', label: 'Foto del cliente' },
    { tipo: 'DOMICILIO', label: 'Foto del domicilio' },
    { tipo: 'REFERENCIA', label: 'Referencias adicionales' },
  ];

  fotos: FotoClienteCobranza[] = [];
  loading = false;
  uploading: TipoFoto | null = null;

  ngOnChanges(): void {
    this.loadFotos();
  }

  async loadFotos(): Promise<void> {
    if (!this.customer?.id) { this.fotos = []; return; }
    this.loading = true;
    try {
      this.fotos = await firstValueFrom(this.fotosService.getByCustomer(Number(this.customer.id)));
    } catch (error) {
      console.error('No se pudieron cargar las fotos del cliente:', error);
      alerts.basicAlert('Fotos del cliente', 'No se pudieron cargar las fotos de este cliente.', 'error');
    } finally {
      this.loading = false;
    }
  }

  fotosPorTipo(tipo: TipoFoto): FotoClienteCobranza[] {
    return this.fotos.filter(foto => foto.tipo === tipo);
  }

  triggerUpload(tipo: TipoFoto): void {
    if (this.uploading || !this.customer?.id) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg, image/png, image/webp,.jpg,.jpeg,.png,.webp';
    input.onchange = (event: any) => this.subirFoto(event, tipo);
    input.click();
  }

  private async subirFoto(event: any, tipo: TipoFoto): Promise<void> {
    const file: File | undefined = event.target.files?.[0];
    if (!file) return;
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      alerts.basicAlert('Subir foto', 'Selecciona una imagen JPG, PNG o WEBP.', 'error');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      alerts.basicAlert('Subir foto', 'La imagen supera el límite de 10 MB.', 'error');
      return;
    }
    this.uploading = tipo;
    try {
      const path = `images/cobranza-clientes/${this.customer.id}/${Date.now()}_${file.name}`;
      const url = await this.storagesService.uploadFile(file, path);
      const saved = await firstValueFrom(this.fotosService.add({
        idCustomer: Number(this.customer.id), tipo, url,
      }));
      this.fotos = [saved, ...this.fotos];
      this.fotosChanged.emit();
    } catch (error) {
      console.error('No se pudo subir la foto del cliente:', error);
      alerts.basicAlert('Subir foto', 'No se pudo subir la foto. Verifica tu conexión e intenta de nuevo.', 'error');
    } finally {
      this.uploading = null;
    }
  }

  async guardarComentario(foto: FotoClienteCobranza): Promise<void> {
    if (!foto.id) return;
    try {
      await firstValueFrom(this.fotosService.update(foto.id, { comentario: foto.comentario }));
    } catch (error) {
      console.error('No se pudo guardar el comentario de la foto:', error);
      alerts.basicAlert('Fotos del cliente', 'No se pudo guardar el comentario.', 'error');
    }
  }

  async eliminarFoto(foto: FotoClienteCobranza): Promise<void> {
    if (!foto.id) return;
    const result = await alerts.confirmAlert('Quitar foto', '¿Quitar esta foto del cliente?', 'warning', 'Quitar');
    if (!result.isConfirmed) return;
    try {
      await firstValueFrom(this.fotosService.deactivate(foto.id));
      this.fotos = this.fotos.filter(item => item.id !== foto.id);
      this.fotosChanged.emit();
    } catch (error) {
      console.error('No se pudo quitar la foto del cliente:', error);
      alerts.basicAlert('Fotos del cliente', 'No se pudo quitar la foto.', 'error');
    }
  }

  verFoto(foto: FotoClienteCobranza): void {
    window.open(foto.url, '_blank');
  }
}
