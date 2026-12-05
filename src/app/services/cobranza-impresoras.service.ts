import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';
import { TrackingService } from './tracking.service';

export interface CobranzaImpresoraAsignada {
  collectorUserId: number;
  modelId: number;
  manufacturer: string;
  model: string;
  isLinked: boolean;
  pairingPending: boolean;
  linkedAt: string | null;
  lastSeenAt: string | null;
  pairingExpiresAt: string | null;
}

@Injectable({ providedIn: 'root' })
export class CobranzaImpresorasService {
  private http = inject(HttpClient);
  private tracking = inject(TrackingService);
  private readonly url = `${environment.urlChatBot}/cobranza-printer/management`;

  getAssignments(companyId: number): Observable<CobranzaImpresoraAsignada[]> {
    return this.http.get<CobranzaImpresoraAsignada[]>(
      `${this.url}/companies/${companyId}/collectors`,
      { headers: this.tracking.getHeaders() }
    );
  }

  createPairingCode(companyId: number, collectorUserId: number, modelId: number): Observable<{ code: string; expiresInMinutes: number }> {
    return this.http.post<{ code: string; expiresInMinutes: number }>(
      `${this.url}/companies/${companyId}/collectors/${collectorUserId}/pairing-code`,
      { modelId },
      { headers: this.tracking.getHeaders() }
    );
  }
}
