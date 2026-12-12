import { Component, ViewEncapsulation, computed, effect, inject } from '@angular/core';
import { RouterModule, Router } from '@angular/router';
import { DomainsModule } from 'app/domains/domainsmodule';
import { SharedModule } from 'app/shared/shared.module';
import { SignalsService } from 'app/services/signals.service';
import { TrackingService } from 'app/services/tracking.service';
import { AuthService } from 'app/services/auth.service';
import { adminIconForPermission, adminLabelForPermission, adminRouteForPermission } from './admon-menu';

const ROUTES_WITH_OWN_MENU = ['palacio-municipal'];

@Component({
  selector: 'app-procmodadmon',
  standalone: true,
  imports: [RouterModule, DomainsModule, SharedModule],
  templateUrl: './procmodadmon.component.html',
  styleUrl: './procmodadmon.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class ProcmodadmonComponent {
   private signalsService = inject(SignalsService);
   private trackingService = inject(TrackingService);
   authService = inject(AuthService);
   router = inject(Router);

  idUser: number = null;

  get hideParentMenu(): boolean {
    return ROUTES_WITH_OWN_MENU.some(r => this.router.url.includes(r));
  }

  readonly menuItems = computed(() => {
    const children = this.authService.getUserPermissions()?.administration?.children || {};
    return Object.entries(children)
      .filter(([, permission]: [string, any]) => permission?.active === true)
      .map(([identifier, permission]: [string, any]) => ({
        identifier,
        name: adminLabelForPermission(identifier),
        order: Number.isFinite(Number(permission.order)) ? Number(permission.order) : 10000,
        path: adminRouteForPermission(identifier),
        icon: adminIconForPermission(identifier),
      }))
      .filter(item => !!item.path)
      .sort((a, b) => a.order - b.order);
  });

  trackMenuItem(_index: number, item: { identifier: string }): string {
    return item.identifier;
  }

  constructor() {
    // --- ACCIÓN INICIAL ---
    // Establecemos el valor inicial de la señal UNA SOLA VEZ al crear el componente.
    // Esto es una acción, no una reacción, por lo tanto, va fuera del effect.
    this.signalsService.setCatalogSelected('ADMINISTRATION');

    // --- REACCIÓN A CAMBIOS FUTUROS ---
    // El effect ahora solo se usa para su propósito: reaccionar a cambios y
    // actualizar propiedades locales, sin escribir en otras señales.
effect(() => {
      this.idUser = this.signalsService.getIdUSer()();
      this.signalsService.getDisplayName()()  ;
    });
  }


}
