import { Component, OnInit, inject } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { DomainsModule } from 'app/domains/domainsmodule';
import { SignalsService } from 'app/services/signals.service';
import {
  SuscripcionService,
  EstadoSuscripcion,
  Plan,
} from 'app/services/suscripcion.service';

@Component({
  selector: 'app-suscripcion',
  standalone: true,
  imports: [DomainsModule],
  templateUrl: './suscripcion.component.html',
  styleUrl: './suscripcion.component.scss',
})
export class SuscripcionComponent implements OnInit {
  private fb = inject(FormBuilder);
  private suscripcionService = inject(SuscripcionService);
  private signalsService = inject(SignalsService);

  cargando = false;
  guardando = false;
  error: string | null = null;

  idCompany = 0;
  nombreEmpresa = '';
  emailUsuario = '';

  planes: Plan[] = [];
  planSeleccionado: Plan | null = null;

  estado: EstadoSuscripcion | null = null;
  tieneSuscripcionActiva = false;

  tarjetaForm: FormGroup = this.fb.group({
    nombre: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    telefono: [''],
  });

  formularioTarjetaListo = false;
  private formularioTarjetaMontado = false;

  async ngOnInit(): Promise<void> {
    this.idCompany = this.signalsService.getRootSelectedBySidebar()() || 0;
    this.nombreEmpresa = this.signalsService.getCompanyName()() || '';
    this.emailUsuario = this.signalsService.getemailChoose() || '';

    this.tarjetaForm.patchValue({
      nombre: this.nombreEmpresa,
      email: this.emailUsuario,
    });

    await this.cargarDatos();
    if (this.idCompany) {
      await this.montarFormularioTarjetaSiAplica();
    }
  }

  private async montarFormularioTarjetaSiAplica(): Promise<void> {
    if (this.formularioTarjetaMontado) return;
    // Esperamos un tick para que Angular pinte el <div id="conektaIframeContainer">
    // antes de que Conekta intente montar el iframe dentro de él.
    await new Promise((r) => setTimeout(r, 0));
    try {
      await this.suscripcionService.montarFormularioTarjeta('#conektaIframeContainer');
      this.formularioTarjetaMontado = true;
      this.formularioTarjetaListo = true;
    } catch (err: any) {
      this.error = err?.message || 'No se pudo cargar el formulario de tarjeta.';
    }
  }

  async cargarDatos(): Promise<void> {
    this.cargando = true;
    this.error = null;

    try {
      this.planes = await firstValueFrom(this.suscripcionService.obtenerPlanes());
      this.planSeleccionado = this.planes[0] ?? null;
    } catch {
      this.planes = [];
    }

    if (!this.idCompany) {
      this.estado = null;
      this.tieneSuscripcionActiva = false;
      this.error = 'Selecciona una empresa en el menú lateral para ver su suscripción.';
      this.cargando = false;
      return;
    }

    try {
      this.estado = await firstValueFrom(this.suscripcionService.obtenerEstado(this.idCompany));
      this.tieneSuscripcionActiva = !!this.estado && this.estado.estado !== 'canceled';
    } catch {
      this.estado = null;
      this.tieneSuscripcionActiva = false;
    }

    this.cargando = false;
  }

  badgeClass(): string {
    switch (this.estado?.estado) {
      case 'active':
        return 'bg-success';
      case 'past_due':
        return 'bg-warning text-dark';
      case 'paused':
        return 'bg-secondary';
      case 'canceled':
        return 'bg-danger';
      default:
        return 'bg-secondary';
    }
  }

  badgeTexto(): string {
    switch (this.estado?.estado) {
      case 'active':
        return 'Activa';
      case 'past_due':
        return 'Pago pendiente';
      case 'paused':
        return 'Pausada';
      case 'canceled':
        return 'Cancelada';
      default:
        return 'Sin suscripción';
    }
  }

  async suscribirse(): Promise<void> {
    if (this.tarjetaForm.invalid || !this.planSeleccionado) {
      this.tarjetaForm.markAllAsTouched();
      return;
    }

    this.guardando = true;
    this.error = null;

    try {
      const v = this.tarjetaForm.value;
      const cardToken = await this.suscripcionService.tokenizarTarjeta();

      this.estado = await firstValueFrom(
        this.suscripcionService.crearSuscripcion({
          idCompany: this.idCompany,
          nombre: v.nombre,
          email: v.email,
          telefono: v.telefono,
          cardToken,
          idPlan: this.planSeleccionado.id,
        })
      );

      this.tieneSuscripcionActiva = true;
    } catch (err: any) {
      this.error = err?.error?.error || err?.message || 'No se pudo procesar la suscripción.';
    } finally {
      this.guardando = false;
    }
  }

  async actualizarTarjeta(): Promise<void> {
    this.guardando = true;
    this.error = null;

    try {
      const cardToken = await this.suscripcionService.tokenizarTarjeta();

      await firstValueFrom(this.suscripcionService.actualizarTarjeta(this.idCompany, cardToken));
    } catch (err: any) {
      this.error = err?.error?.error || err?.message || 'No se pudo actualizar la tarjeta.';
    } finally {
      this.guardando = false;
    }
  }

  async cancelarSuscripcion(): Promise<void> {
    if (!confirm('¿Seguro que quieres cancelar la suscripción? Perderás acceso al terminar el periodo pagado.')) {
      return;
    }

    this.guardando = true;
    this.error = null;

    try {
      await firstValueFrom(this.suscripcionService.cancelar(this.idCompany));
      await this.cargarDatos();
    } catch (err: any) {
      this.error = err?.error?.error || err?.message || 'No se pudo cancelar la suscripción.';
    } finally {
      this.guardando = false;
    }
  }
}
