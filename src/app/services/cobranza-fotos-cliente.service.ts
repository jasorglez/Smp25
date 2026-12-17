import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';
import { TrackingService } from './tracking.service';

export interface FotoClienteCobranza {
  id?: number;
  idCustomer: number;
  tipo: 'PERFIL' | 'DOMICILIO' | 'REFERENCIA';
  url: string;
  comentario?: string | null;
  inicio?: string;
  active?: boolean;
}

@Injectable({ providedIn: 'root' })
export class CobranzaFotosClienteService {
  private http = inject(HttpClient);
  private trackingService = inject(TrackingService);
  private base = `${environment.urlAdministration}/FotosClienteCobranza`;

  getByCustomer(customerId: number): Observable<FotoClienteCobranza[]> {
    return this.http.get<FotoClienteCobranza[]>(`${this.base}/cliente/${customerId}`, { headers: this.trackingService.getHeaders() });
  }

  add(photo: FotoClienteCobranza): Observable<FotoClienteCobranza> {
    return this.http.post<FotoClienteCobranza>(this.base, photo, { headers: this.trackingService.getHeaders() });
  }

  update(id: number, data: { tipo?: string; comentario?: string | null }): Observable<void> {
    return this.http.put<void>(`${this.base}/${id}`, data, { headers: this.trackingService.getHeaders() });
  }

  deactivate(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/${id}`, { headers: this.trackingService.getHeaders() });
  }
}
