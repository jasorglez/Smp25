import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

export interface EstadoSuscripcion {
  idSuscripcion: number;
  estado: string; // active | past_due | paused | canceled | trialing
  idPlan: number;
  planNombre: string;
  monto: number;
  fechaProximoCobro: string | null;
  fechaCancelacion: string | null;
}

export interface Plan {
  id: number;
  nombre: string;
  monto: number;
  moneda: string;
  frecuencia: string;
}

export interface EventoPago {
  fecha: string;
  tipoEvento: string;
  monto: number | null;
  estado: string | null;
}

export interface CrearSuscripcionPayload {
  idCompany: number;
  nombre: string;
  email: string;
  telefono?: string;
  cardToken: string;
  idPlan: number;
}

@Injectable({ providedIn: 'root' })
export class SuscripcionService {
  constructor(private http: HttpClient) {}

  private baseUrl(): string {
    return `${environment.urlSuscripciones}/Suscripciones`;
  }

  // ── Conekta Checkout Components: tokenización de tarjeta en el navegador ──
  // El número de tarjeta nunca toca nuestro backend; vive dentro del iframe
  // de Conekta y solo recibimos el token resultante. El SDK legacy
  // (cdn.conekta.io/js/latest/conekta.js + Conekta.Token.create) está
  // deprecado y devuelve 409 (conflicto de versión) — este es el reemplazo
  // oficial vigente.

  private sdkCargado = false;
  private submitTrigger: (() => void) | null = null;
  private tokenResolve: ((token: string) => void) | null = null;
  private tokenReject: ((err: Error) => void) | null = null;

  ensureConektaSdkLoaded(): Promise<void> {
    if (this.sdkCargado && (window as any).ConektaCheckoutComponents) return Promise.resolve();

    return new Promise((resolve, reject) => {
      if ((window as any).ConektaCheckoutComponents) {
        this.sdkCargado = true;
        resolve();
        return;
      }

      const existing = document.querySelector('script[data-conekta-sdk]');
      if (existing) {
        existing.addEventListener('load', () => resolve());
        return;
      }

      const script = document.createElement('script');
      script.src = 'https://pay.conekta.com/v1.0/js/conekta-checkout.min.js';
      script.setAttribute('data-conekta-sdk', 'true');
      script.onload = () => {
        this.sdkCargado = true;
        resolve();
      };
      script.onerror = () => reject(new Error('No se pudo cargar el SDK de Conekta.'));
      document.head.appendChild(script);
    });
  }

  async montarFormularioTarjeta(targetIFrame: string): Promise<void> {
    await this.ensureConektaSdkLoaded();

    return new Promise((resolve, reject) => {
      const config = {
        targetIFrame,
        publicKey: environment.conekta.publicKey,
        locale: 'es',
        useExternalSubmit: true,
      };

      const callbacks = {
        onUpdateSubmitTrigger: (submit: () => void) => {
          this.submitTrigger = submit;
        },
        onGetInfoSuccess: () => resolve(),
        onGetInfoError: (err: any) => reject(new Error(err?.message_to_purchaser || 'No se pudo cargar el formulario de tarjeta.')),
        onCreateTokenSucceeded: (token: any) => {
          this.tokenResolve?.(token.id as string);
          this.tokenResolve = null;
          this.tokenReject = null;
        },
        onCreateTokenError: (err: any) => {
          this.tokenReject?.(new Error(err?.message_to_purchaser || 'No se pudo validar la tarjeta.'));
          this.tokenResolve = null;
          this.tokenReject = null;
        },
      };

      (window as any).ConektaCheckoutComponents.Card({
        config,
        callbacks,
        allowTokenization: true,
      });
    });
  }

  tokenizarTarjeta(): Promise<string> {
    if (!this.submitTrigger) {
      return Promise.reject(new Error('El formulario de tarjeta todavía no está listo.'));
    }

    return new Promise((resolve, reject) => {
      this.tokenResolve = resolve;
      this.tokenReject = reject;
      this.submitTrigger!();
    });
  }

  // ── Backend de Suscripciones ──────────────────────────────────────────────

  obtenerPlanes(): Observable<Plan[]> {
    return this.http.get<Plan[]>(`${this.baseUrl()}/planes`);
  }

  crearSuscripcion(payload: CrearSuscripcionPayload): Observable<EstadoSuscripcion> {
    return this.http.post<EstadoSuscripcion>(this.baseUrl(), payload);
  }

  obtenerEstado(idCompany: number): Observable<EstadoSuscripcion> {
    return this.http.get<EstadoSuscripcion>(`${this.baseUrl()}/estado/${idCompany}`);
  }

  cambiarPlan(idCompany: number, idPlan: number): Observable<EstadoSuscripcion> {
    return this.http.post<EstadoSuscripcion>(`${this.baseUrl()}/cambiar-plan`, { idCompany, idPlan });
  }

  cancelar(idCompany: number): Observable<{ status: string }> {
    return this.http.post<{ status: string }>(`${this.baseUrl()}/cancelar/${idCompany}`, {});
  }

  actualizarTarjeta(idCompany: number, cardToken: string): Observable<{ status: string }> {
    return this.http.post<{ status: string }>(`${this.baseUrl()}/actualizar-tarjeta`, { idCompany, cardToken });
  }

  obtenerHistorial(idCompany: number): Observable<EventoPago[]> {
    return this.http.get<EventoPago[]>(`${this.baseUrl()}/historial/${idCompany}`);
  }
}
