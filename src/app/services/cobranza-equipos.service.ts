import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';
import { TrackingService } from './tracking.service';

export interface CobranzaEquipo {
  id: number;
  idRoot: number | null;
  categoria: string;
  fabricante: string;
  modelo: string;
  caracteristicas: Record<string, string> | null;
  permiteImpresion: boolean;
  configuracionImpresion?: Record<string, unknown> | null;
  active: boolean;
}

@Injectable({ providedIn: 'root' })
export class CobranzaEquiposService {
  private http = inject(HttpClient);
  private tracking = inject(TrackingService);
  private readonly url = `${environment.urlAdministration}/CobranzaEquipos`;

  getByCompany(idRoot: number): Observable<CobranzaEquipo[]> {
    return this.http.get<CobranzaEquipo[]>(`${this.url}/empresa/${idRoot}`, { headers: this.tracking.getHeaders() });
  }

  create(item: CobranzaEquipo): Observable<CobranzaEquipo> {
    return this.http.post<CobranzaEquipo>(this.url, item, { headers: this.tracking.getHeaders() });
  }

  update(item: CobranzaEquipo): Observable<void> {
    return this.http.put<void>(`${this.url}/${item.id}`, item, { headers: this.tracking.getHeaders() });
  }

  delete(id: number, idRoot: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}/empresa/${idRoot}`, { headers: this.tracking.getHeaders() });
  }
}
