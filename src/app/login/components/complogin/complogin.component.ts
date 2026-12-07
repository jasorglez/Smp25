import { Component, inject, OnInit, OnDestroy, ViewEncapsulation } from '@angular/core';
import { Validators, FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';

import { Ilogin } from '../../../interface/ilogin';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';

import { alerts } from '../../../helpers/alerts';
import { functions } from '../../../helpers/functions';

import { LoginService } from '../../../services/login.service';
import { TrackingService } from '../../../services/tracking.service';
import { CompanysService } from '../../../services/companys.service';
import { LoginImageService } from '../../../services/login-image.service';

import { AuthService } from '../../../services/auth.service';
import { UsersService } from '../../../services/users.service';
import { SignalsService } from 'app/services/signals.service';
import { DomainsModule } from 'app/domains/domainsmodule';
import { switchMap, tap } from 'rxjs/operators';
import { environment } from '@env/environment';
import { CobranzaOfflineService } from 'app/services/cobranza-offline.service';
import { TraductorService } from 'app/services/traductor.service';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-complogin',
  standalone: true,
  templateUrl: './complogin.component.html',
  styleUrls: ['./complogin.component.scss'],
  encapsulation: ViewEncapsulation.None,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterModule,
    DomainsModule
  ]
})
export class ComploginComponent implements OnInit, OnDestroy {

  environment = environment;

  get shortVersion(): string {
    return environment.version;
  }

  hide = true;
  emailcapt   : string = '';
  displayName : string = '' ;
  picture     : string = '' ;

  /** Imágenes de fondo desde el backend (SMP Login). Si la API falla o no hay imágenes, no se pide asset (evita 404). */
  images: string[] = [];
  currentImageIndex: number = 0;
  private carouselTimer: any = null;

  private loginService    = inject(LoginService) ;
  private loginSetupService = inject(LoginImageService);
  private companysService = inject(CompanysService);
  private trackingService = inject(TrackingService);
  private userService     = inject(UsersService);
  private auth            = inject(AuthService);
  private formBuilder     = inject(FormBuilder);
  private router          = inject(Router);
  private route           = inject(ActivatedRoute);
  private signalsService = inject(SignalsService);
  private cobranzaOffline = inject(CobranzaOfflineService);
  private traductorService = inject(TraductorService);
  private translateService = inject(TranslateService);

  get currentLanguage(): string {
    return this.translateService.currentLang || 'es';
  }

  setLanguage(lang: 'es' | 'en'): void {
    if (lang === this.currentLanguage) return;
    this.traductorService.changeLanguage(lang);
  }

  /** @deprecated reemplazado por currentImageIndex + carrusel */
  randomImage : string = '' ;

	public flogin = this.formBuilder.group({
		emaillogin    : ['', [Validators.required, Validators.email]],
		passwordlogin : ['', Validators.required]
	})

  isAdvanced: boolean = false;
  formSubmitted = false;
  isLoading = false;
  idBranch: number;
  carouselDirection: 'forward' | 'reverse' = 'reverse';
  offlineAccessUnavailable = false;

  valorcapturado = '' ;
  loginCardPositionClass = 'corner-top-left';


  ngOnInit(): void {
    if (this.cobranzaOffline.isOffline) {
      const grant = this.cobranzaOffline.readValidGrant();
      if (grant) {
        this.emailcapt = grant.email;
        localStorage.setItem('mail', grant.email);
        localStorage.setItem('company', String(grant.companyId));
        localStorage.setItem('userRoot', String(grant.companyId));
        if (grant.branchId) localStorage.setItem('branch', String(grant.branchId));
        this.signalsService.setemailChoose(grant.email);
        this.signalsService.setidUser(grant.userId);
        this.signalsService.setRootSelectedBySidebar(grant.companyId);
        if (grant.branchId) this.signalsService.setBranchSelectedBySidebar(grant.branchId);
        this.auth.setUserPermissions({ cobranzas: grant.permissions.cobranzas });
        this.router.navigateByUrl('/cobranza/clientes');
        return;
      }
      this.offlineAccessUnavailable = true;
    }
    this.setRandomCardPosition();
    this.loadLoginBackgroundImages();
    this.isAdvanced = this.signalsService.getIsAdvanced();
    this.idBranch = this.signalsService.getBranchSelectedBySidebar()();
    if (this.route.snapshot.queryParamMap.get('demo') === '1') {
      this.flogin.setValue({
        emaillogin: environment.demo.email,
        passwordlogin: environment.demo.password,
      });
      setTimeout(() => this.login(), 0);
      return;
    }
    const storedEmail = this.signalsService.getemailChoose();
    if (storedEmail) {
      this.emailcapt = storedEmail;
      this.auth.getUserId(this.emailcapt).pipe(
        switchMap(userId => this.auth.fetchUserPermissions(userId))
      ).subscribe({
        next: (permissionsData: any) => {
          if (permissionsData && permissionsData.permissions) {
            this.auth.setUserPermissions(permissionsData.permissions);
          }
        },
        error: (err) => {
          console.error('Error fetching permissions on init:', err);
        }
      });
    }
  }

  private setRandomCardPosition(): void {
    const positions = ['corner-top-left', 'corner-top-right', 'corner-bottom-left', 'corner-bottom-right'];
    const randomIndex = Math.floor(Math.random() * positions.length);
    this.loginCardPositionClass = positions[randomIndex];
  }

  /** Determina el índice de inicio y persiste en localStorage según la dirección del carrusel. */
  private getStartingIndex(): number {
    if (this.images.length === 0) return 0;
    const defaultSeed = this.carouselDirection === 'reverse' ? String(this.images.length) : '-1';
    const lastIndex = parseInt(localStorage.getItem('loginImgIndex') ?? defaultSeed, 10);
    const step = this.carouselDirection === 'reverse' ? -1 : 1;
    const nextIndex = (lastIndex + step + this.images.length) % this.images.length;
    localStorage.setItem('loginImgIndex', String(nextIndex));
    return nextIndex;
  }

  /** Inicia el carrusel cíclico cada 6 segundos según la dirección configurada. */
  private startCarousel(): void {
    if (this.carouselTimer) clearInterval(this.carouselTimer);
    if (this.images.length <= 1) return;
    const step = this.carouselDirection === 'reverse' ? -1 : 1;
    this.carouselTimer = setInterval(() => {
      this.currentImageIndex = (this.currentImageIndex + step + this.images.length) % this.images.length;
    }, 6000);
  }

  ngOnDestroy(): void {
    if (this.carouselTimer) clearInterval(this.carouselTimer);
  }

  /** Carga las URLs de imágenes desde el backend (SMP → Login); si hay alguna, se usan como fondo. */
  private loadLoginBackgroundImages(): void {
    this.loginSetupService.getLoginImagesPublic().subscribe({
      next: (list) => {
        const urls = (list || [])
          .map((item) => this.loginSetupService.getImageDisplayUrl(item?.url))
          .filter((u: string) => u);
        if (urls.length > 0) {
          this.images = urls;
          this.currentImageIndex = this.getStartingIndex();
          this.startCarousel();
        }
      },
      error: () => {
        // Si falla (ej. API no disponible), se mantiene el fondo oscuro por defecto
      }
    });
  }

  toggleHide() {
    this.hide = !this.hide;
  }

  login() {
    this.formSubmitted = true;
    this.emailcapt = this.flogin.get('emaillogin')?.value ?? '';
    this.trackingService.setEmail(this.emailcapt);

    if (this.flogin.invalid) {
      return;
    }

    const data: Ilogin = {
      email: this.flogin.get('emaillogin')?.value ?? '',
      password: this.flogin.get('passwordlogin')?.value ?? ''
    };

    this.trackingService.addLog('', "Inicio del Sistema", "Origen del Formulario Login", this.emailcapt);
    this.isLoading = true;

    this.auth.login(data).subscribe({
      next: (resp: any) => {
        // ✅ Guardar token e iniciar timers de sesión
        localStorage.setItem('token', resp.data.token);
        this.auth.startSessionTimers();

        this.userService.findEmail(this.emailcapt).subscribe({
          next: async (datauser: any) => {
            if (datauser) {
              this.trackingService.setnameUser(datauser.displayName);
              this.trackingService.setpictureUser(datauser.picture);
              this.trackingService.setabranch(datauser.applybranch);
              this.trackingService.setaplatform(datauser.applyplatform);
              this.trackingService.setaproject(datauser.applyproject);
              this.trackingService.setId(datauser.id);
              this.signalsService.setidUser(datauser.id);
              this.signalsService.setemailChoose(this.emailcapt);
              this.signalsService.setrootChoose(datauser.userRoot);
              localStorage.setItem('userRoot', datauser.userRoot.toString());
              localStorage.setItem('mail', this.emailcapt);
              this.signalsService.setIsAdvanced(!!datauser.advanced);
              if (datauser.applybranch != null) {
                this.signalsService.setBranchSelectedBySidebar(datauser.applybranch);
                this.idBranch = datauser.applybranch;
              }

              await this.trackingService.startSession(0, this.idBranch ?? 0);

              const userId = datauser.id;
                this.auth.fetchUserPermissions(userId).subscribe({
                  next: (permissionsData: any) => {
                    if (permissionsData && permissionsData.permissions) {
                      this.auth.setUserPermissions(permissionsData.permissions);
                    }
                    this.navigateToHomeAfterLogin();
                  },
                  error: (permError) => {
                    console.error('Error fetching permissions:', permError);
                    this.isLoading = false;
                  }
                });
            }
          },
          error: (error) => {
            console.error('Error al obtener los datos del usuario:', error);
            this.isLoading = false;
          }
        });
      },
      error: (err) => {
        console.log(err);
        this.isLoading = false;
        alerts.basicAlert("Error", "Los datos de logueo son inválidos", "error");
      }
    });
  }

  invalidField(field:string){
    return functions.invalidField(field, this.flogin, this.formSubmitted);
  }

  /** Con permiso dashboard → /dashboard; si no, /publicidad (misma lógica que el ítem del sidebar). */
  private navigateToHomeAfterLogin(): void {
    const target = this.auth.hasMasterPermission('dashboard') ? '/dashboard' : '/publicidad';
    this.router.navigate([target]);
  }
}
