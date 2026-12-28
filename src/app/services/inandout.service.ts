import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';
import { TrackingService } from './tracking.service';

@Injectable({
  providedIn: 'root'
})
export class InandoutService {


  private http = inject(HttpClient);
  private trackingService = inject(TrackingService);

  getOtUsageCount(idOt: number): Observable<{ idOt: number; count: number; inUse: boolean }> {
    return this.http.get<{ idOt: number; count: number; inUse: boolean }>(
      `${environment.urlWarehouse}/Inandout/ot-usage/${idOt}`,
      { headers: this.trackingService.getHeaders() }
    );
  }

  getInAndOuts(idProject: number | null, idWarehouse: number, type: string) {
    const projectFilter = idProject ? `&idProject=${idProject}` : '';
    return this.http.get(`${environment.urlWarehouse}/Inandout?idWarehouse=${idWarehouse}&type=${type}${projectFilter}`, { headers: this.trackingService.getHeaders() });
  }

  getSumaIn(idProduct: number, idWarehouse: number, brandId?: number) {
    const brandQuery = brandId === undefined ? '' : `?brandId=${brandId}`;
    return this.http.get(`${environment.urlWarehouse}/Detailsinandout/sumentrada/${idProduct}/${idWarehouse}${brandQuery}`, { headers: this.trackingService.getHeaders() });
  }

  getStock(idProduct: number, idWarehouse: number, brandId?: number) {
    const brandQuery = brandId === undefined ? '' : `?brandId=${brandId}`;
    return this.http.get(`${environment.urlWarehouse}/Detailsinandout/stock/${idProduct}/${idWarehouse}${brandQuery}`, { headers: this.trackingService.getHeaders() });
  }

  getDetailedInOut(id: number): Observable<any> {
    return this.http.get(`${environment.urlWarehouse}/Inandout/${id}`, { headers: this.trackingService.getHeaders() });
  }

  addInAndOut(data: any): Observable<any> {
    return this.http.post(`${environment.urlWarehouse}/Inandout`, data, { headers: this.trackingService.getHeaders() });
  }

  updateInAndOut(id: string, data: any): Observable<any> {
    return this.http.put<any[]>(`${environment.urlWarehouse}/Inandout/${id}`, data, { headers: this.trackingService.getHeaders() });
  }

  deleteInAndOut(id: number): Observable<any> {
    return this.http.delete<any[]>(`${environment.urlWarehouse}/Inandout/${id}`, { headers: this.trackingService.getHeaders() });
  }

  getInAndOutItems(idParam: number): Observable<any> {
    return this.http.get<any[]>(`${environment.urlWarehouse}/Detailsinandout/${idParam}`, { headers: this.trackingService.getHeaders() });
  }

  addInAndOutItem(data: any): Observable<any> {
    return this.http.post(`${environment.urlWarehouse}/Detailsinandout`, data, { headers: this.trackingService.getHeaders() });
  }

  updateInAndOutItem(id: string, data: any): Observable<any> {
    return this.http.put<any[]>(`${environment.urlWarehouse}/Detailsinandout/${id}`, data, { headers: this.trackingService.getHeaders() });
  }

  deleteInAndOutItem(id: number): Observable<any> {
    return this.http.delete<any[]>(`${environment.urlWarehouse}/Detailsinandout/${id}`, { headers: this.trackingService.getHeaders() });
  }
}
