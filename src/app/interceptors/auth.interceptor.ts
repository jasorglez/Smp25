import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { environment } from '@env/environment';

// Hosts del propio backend; el Bearer token solo debe viajar hacia ellos.
// Firebase RTDB e APIs de terceros (ip-api.com, open.er-api.com, identitytoolkit) no deben recibirlo:
// Firebase lo rechaza con 401 y el header extra dispara un preflight CORS que esas APIs no soportan.
const OWN_API_HOSTS = [
  environment.urlSecurity,
  environment.urlSmp,
  environment.urlBpi,
  environment.urlWarehouse,
  environment.urlAdministration,
  environment.urlNotifications,
  environment.urlChatBot,
  environment.urlMantenimiento,
  environment.urlAzure,
]
  .map((url) => {
    try {
      return new URL(url).host;
    } catch {
      return null;
    }
  })
  .filter((host): host is string => !!host);

function isOwnApiRequest(url: string): boolean {
  if (!/^https?:\/\//i.test(url)) return true; // ruta relativa -> mismo origen
  try {
    return OWN_API_HOSTS.includes(new URL(url).host);
  } catch {
    return false;
  }
}

// Adjunta el Bearer token si falta (red de seguridad; la mayoría de servicios ya lo arman a mano)
// y fuerza logout cuando el backend reporta que esta sesión fue reemplazada por otro login.
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const token = localStorage.getItem('token');

  const authReq = token && !req.headers.has('Authorization') && isOwnApiRequest(req.url)
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;

  return next(authReq).pipe(
    catchError((error: HttpErrorResponse) => {
      const isSessionReplaced = error.status === 401 &&
        (error.error?.message === 'SESSION_REPLACED' || error.error?.data?.message === 'SESSION_REPLACED');
      if (isSessionReplaced) void authService.logout();
      return throwError(() => error);
    })
  );
};
