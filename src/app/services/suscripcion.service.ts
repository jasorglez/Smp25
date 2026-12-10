import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

export interface EstadoSuscripcion {
  idSuscripcion: number;
  estado: string; // active | past_due | paused | canceled | trialing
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

  // ── Conekta.js: tokenización de tarjeta en el navegador ──────────────────
  // El número de tarjeta nunca toca nuestro backend; Conekta devuelve un token.

  private sdkCargado = false;

  ensureConektaSdkLoaded(): Promise<void> {
    if (this.sdkCargado && (window as any).Conekta) return Promise.resolve();

    return new Promise((resolve, reject) => {
      if ((window as any).Conekta) {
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
      script.src = 'https://cdn.conekta.io/js/latest/conekta.js';
      script.setAttribute('data-conekta-sdk', 'true');
      script.onload = () => {
        this.sdkCargado = true;
        (window as any).Conekta.setPublicKey(environment.conekta.publicKey);
        resolve();
      };
      script.onerror = () => reject(new Error('No se pudo cargar el SDK de Conekta.'));
      document.head.appendChild(script);
    });
  }

  async tokenizarTarjeta(datosTarjeta: {
    number: string;
    name: string;
    exp_year: string;
    exp_month: string;
    cvc: string;
  }): Promise<string> {
    await this.ensureConektaSdkLoaded();

    return new Promise((resolve, reject) => {
      (window as any).Conekta.Token.create(
        { card: datosTarjeta },
        (token: any) => resolve(token.id as string),
        (err: any) => reject(new Error(err?.message_to_purchaser || 'No se pudo validar la tarjeta.'))
      );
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

  cancelar(idCompany: number): Observable<{ status: string }> {
    return this.http.post<{ status: string }>(`${this.baseUrl()}/cancelar/${idCompany}`, {});
  }

  actualizarTarjeta(idCompany: number, cardToken: string): Observable<{ status: string }> {
    return this.http.post<{ status: string }>(`${this.baseUrl()}/actualizar-tarjeta`, { idCompany, cardToken });
  }
}
