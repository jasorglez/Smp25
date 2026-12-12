import { Component, OnInit, effect, inject } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { DomainsModule } from 'app/domains/domainsmodule';
import { SignalsService } from 'app/services/signals.service';
import {
  SuscripcionService,
  EstadoSuscripcion,
  Plan,
  EventoPago,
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
    telefono: ['', [Validators.required, Validators.pattern(/^\d{10}$/)]],
  });

  formularioTarjetaListo = false;
  private formularioTarjetaMontado = false;

  pestanaActiva: 'suscripcion' | 'historial' = 'suscripcion';
  historial: EventoPago[] = [];
  cargandoHistorial = false;
  private historialCargado = false;

  constructor() {
    // getRootSelectedBySidebar() puede seguir en null/0 en el instante en que
    // este componente se construye (sobre todo al entrar directo a /suscripcion
    // recien logueado) y resolverse unos milisegundos despues. Un snapshot unico
    // en ngOnInit se queda pegado en "sin empresa" para siempre; con effect()
    // reaccionamos en cuanto el signal trae el valor real.
    effect(() => {
      const companyId = this.signalsService.getRootSelectedBySidebar()() || 0;
      if (companyId !== this.idCompany) {
        this.idCompany = companyId;
        void this.onCompanySeleccionada();
      }
    });
  }

  private async onCompanySeleccionada(): Promise<void> {
    await this.cargarDatos();
    if (this.idCompany) {
      await this.montarFormularioTarjetaSiAplica();
    }
  }

  ngOnInit(): void {
    this.nombreEmpresa = this.signalsService.getCompanyName()() || '';
    this.emailUsuario = this.signalsService.getemailChoose() || '';

    this.tarjetaForm.patchValue({
      nombre: this.nombreEmpresa,
      email: this.emailUsuario,
    });
  }

  private async montarFormularioTarjetaSiAplica(): Promise<void> {
    if (this.formularioTarjetaMontado) return;
    // Esperamos a que Angular pinte el <div id="conektaIframeContainer"> con un
    // tamaño real antes de montar el iframe: un setTimeout(0) no siempre alcanza
    // (carrera observada entre el ciclo de render y el montaje de Conekta, que a
    // veces resuelve "listo" sin llegar a insertar el iframe).
    await this.esperarContenedorTarjetaVisible();
    try {
      await this.suscripcionService.montarFormularioTarjeta('#conektaIframeContainer');
      this.formularioTarjetaMontado = true;
      this.formularioTarjetaListo = true;
    } catch (err: any) {
      this.error = err?.message || 'No se pudo cargar el formulario de tarjeta.';
    }
  }

  private async esperarContenedorTarjetaVisible(maxIntentos = 20): Promise<void> {
    for (let i = 0; i < maxIntentos; i++) {
      const el = document.querySelector('#conektaIframeContainer');
      if (el && el.getBoundingClientRect().width > 0) return;
      await new Promise((r) => requestAnimationFrame(r));
    }
  }

  async cambiarPestana(pestana: 'suscripcion' | 'historial'): Promise<void> {
    this.pestanaActiva = pestana;
    if (pestana === 'historial' && !this.historialCargado && this.idCompany) {
      this.cargandoHistorial = true;
      try {
        this.historial = await firstValueFrom(this.suscripcionService.obtenerHistorial(this.idCompany));
        this.historialCargado = true;
      } catch {
        this.historial = [];
      } finally {
        this.cargandoHistorial = false;
      }
    }
  }

  seleccionarPlan(idPlan: string): void {
    this.planSeleccionado = this.planes.find((p) => p.id === Number(idPlan)) ?? this.planSeleccionado;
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
      if (this.tieneSuscripcionActiva && this.estado) {
        this.planSeleccionado = this.planes.find((p) => p.id === this.estado!.idPlan) ?? this.planSeleccionado;
      }
    } catch {
      this.estado = null;
      this.tieneSuscripcionActiva = false;
    }

    this.cargando = false;
  }

  textoEvento(tipoEvento: string): string {
    switch (tipoEvento) {
      case 'subscription.created':
        return 'Suscripción creada';
      case 'subscription.plan_changed':
        return 'Plan cambiado';
      case 'subscription.paid':
        return 'Pago exitoso';
      case 'subscription.payment_failed':
        return 'Pago fallido';
      case 'subscription.canceled':
        return 'Suscripción cancelada';
      case 'subscription.paused':
        return 'Suscripción pausada';
      default:
        return tipoEvento;
    }
  }

  claseEvento(tipoEvento: string): string {
    switch (tipoEvento) {
      case 'subscription.created':
      case 'subscription.paid':
        return 'bg-success';
      case 'subscription.payment_failed':
        return 'bg-danger';
      case 'subscription.paused':
        return 'bg-secondary';
      case 'subscription.plan_changed':
        return 'bg-info';
      default:
        return 'bg-secondary';
    }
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

  get puedeCambiarPlan(): boolean {
    return !!this.planSeleccionado && !!this.estado && this.planSeleccionado.id !== this.estado.idPlan;
  }

  async cambiarPlan(): Promise<void> {
    if (!this.planSeleccionado || !this.puedeCambiarPlan) return;

    this.guardando = true;
    this.error = null;

    try {
      this.estado = await firstValueFrom(
        this.suscripcionService.cambiarPlan(this.idCompany, this.planSeleccionado.id)
      );
      this.historialCargado = false;
    } catch (err: any) {
      this.error = err?.error?.error || err?.message || 'No se pudo cambiar el plan.';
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
