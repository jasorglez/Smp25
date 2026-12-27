import { AfterViewChecked, Component, effect, ElementRef, inject, OnDestroy, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { NgApexchartsModule } from 'ng-apexcharts';
import * as L from 'leaflet';
import { ProspectosService, Prospecto, ESTADOS_PROSPECTO, calcularScore, fechaProspecto } from 'app/services/prospectos.service';
import { SignalsService } from 'app/services/signals.service';
import { PosDashboardComponent } from '../pos-dashboard/pos-dashboard.component';
import { KanbanProspectosComponent } from '../kanban-prospectos/kanban-prospectos.component';
import { IncomesAndExpensesService } from 'app/services/incomes-and-expenses.service';
import { CustomersService } from 'app/services/customers.service';
import { normalizeEstadoMexicoName } from 'app/shared/catalogs/municipios-mexico';
import { firstValueFrom } from 'rxjs';

interface ProspectoPrioridad extends Prospecto {
  scoreCrm: number;
  diasInactivo: number | null;
  sinContacto: boolean;
}

// El GeoJSON (mexicoHigh.json) usa nombres oficiales largos; el catálogo de
// prospectos guarda nombres cortos. Solo estos 4 estados difieren.
const GEOJSON_A_ESTADO: Record<string, string> = {
  'Coahuila de Zaragoza': 'Coahuila',
  'México': 'Estado de México',
  'Michoacán de Ocampo': 'Michoacán',
  'Veracruz de Ignacio de la Llave': 'Veracruz',
};

// Mismos colores que ya usan los badges de etapa en esta pantalla (ver
// ESTADOS_PROSPECTO.color y los overrides .bg-purple/.bg-orange del scss).
const COLOR_BASE_ETAPA: Record<string, string> = {
  secondary: '#6c757d', // Prospecto
  info:      '#0dcaf0', // Contactado
  primary:   '#0d6efd', // Demo Agendada
  purple:    '#7b2d8b', // Demo Realizada
  warning:   '#ffc107', // Cotización Enviada
  orange:    '#e65100', // Negociación
  success:   '#198754', // Ganado
  danger:    '#dc3545', // Perdido
};

@Component({
  selector: 'app-crm-dashboard',
  standalone: true,
  imports: [CommonModule, NgApexchartsModule, PosDashboardComponent, KanbanProspectosComponent],
  templateUrl: './crm-dashboard.component.html',
  styleUrls: ['./crm-dashboard.component.scss'],
})
export class CrmDashboardComponent implements AfterViewChecked, OnDestroy {
  private prospectosSvc = inject(ProspectosService);
  private signalsSvc    = inject(SignalsService);
  private ingresosSvc   = inject(IncomesAndExpensesService);
  private customersSvc  = inject(CustomersService);
  private http          = inject(HttpClient);

  @ViewChild('mapaContainer') mapaContainer?: ElementRef<HTMLDivElement>;
  private leafletMap?: L.Map;
  private geojsonLayer?: L.GeoJSON;
  private geojsonData?: any;
  conteoPorEstado: Record<string, number> = {};
  conteoClientesPorEstado: Record<string, number> = {};
  conteoPerdidosPorEstado: Record<string, number> = {};
  facturadoPorEstado: Record<string, number> = {};
  detalleFacturadoPorEstado: Record<string, { nombre: string; monto: number }[]> = {};
  detalleProspectosPorEstado: Record<string, string[]> = {};
  sinEstado = 0;
  private maxConteoEstado = 0;
  private conceptosIngresoCache: any[] = [];
  private estadoPorEmpresaAdminCache = new Map<string, string>();

  // Filtro del mapa: por default se muestran todas las etapas del pipeline.
  etapasMapaSeleccionadas = new Set(ESTADOS_PROSPECTO.map(e => e.value));

  tab: 'crm' | 'kanban' | 'pos' | 'reportes' | 'mapa' = 'crm';
  idCompany = 0;
  cargando  = false;

  prospectos: any[] = [];
  prospectosRecientes: any[] = [];
  errorCarga = false;
  historialIncompleto = false;
  private cargaActual = 0;

  etapas = ESTADOS_PROSPECTO;
  conteoPorEtapa: Record<string, number> = {};

  // Seguimientos programados desde hoy hasta el final del séptimo día.
  proximos7dias: any[] = [];
  filtroTemperatura: 'todos' | 'caliente' | 'tibio' | 'frio' = 'caliente';
  prioridades: ProspectoPrioridad[] = [];
  prioridadesVisibles: ProspectoPrioridad[] = [];
  atencion = { sinContacto: 0, atrasados: 0, alDia: 0, total: 0 };
  temperatura = { caliente: 0, tibio: 0, frio: 0 };
  atencionChart: any = null;
  temperaturaChart: any = null;
  etapasChart: any = null;
  ganadosCobrados: any[] = [];
  ingresosIncompletos = false;

  constructor() {
    effect(() => {
      this.idCompany = this.signalsSvc.getRootSelectedBySidebar()() ?? 0;
      if (this.idCompany) this.cargarCrm();
    });
  }

  ngAfterViewChecked(): void {
    if (this.tab === 'mapa' && this.mapaContainer && !this.leafletMap) this.initMapa();
  }

  ngOnDestroy(): void {
    this.leafletMap?.remove();
  }

  cambiarTab(t: 'crm' | 'kanban' | 'pos' | 'reportes' | 'mapa') {
    if (this.tab === 'mapa' && t !== 'mapa') {
      this.leafletMap?.remove();
      this.leafletMap = undefined;
      this.geojsonLayer = undefined;
    }
    this.tab = t;
  }

  // ── Mapa de prospectos por estado ───────────────────────────────────────

  // Clic en una etapa INACTIVA: se agrega (permite armar combinaciones).
  // Clic en una etapa ACTIVA dentro de un grupo más grande: la aísla (deja
  // solo esa, en vez de simplemente quitarla y dejar las demás encendidas).
  // Clic en la única etapa activa: la limpia (vuelve a "Ninguno").
  toggleEtapaMapa(valor: string) {
    const esLaUnicaActiva = this.etapasMapaSeleccionadas.size === 1 && this.etapasMapaSeleccionadas.has(valor);
    if (esLaUnicaActiva) {
      this.etapasMapaSeleccionadas.delete(valor);
    } else if (this.etapasMapaSeleccionadas.has(valor)) {
      this.etapasMapaSeleccionadas = new Set([valor]);
    } else {
      this.etapasMapaSeleccionadas.add(valor);
    }
    this.recalcularFacturado();
    this.calcularConteoPorEstado(this.prospectos);
  }

  seleccionarTodasEtapasMapa() {
    this.etapasMapaSeleccionadas = new Set(ESTADOS_PROSPECTO.map(e => e.value));
    this.recalcularFacturado();
    this.calcularConteoPorEstado(this.prospectos);
  }

  limpiarEtapasMapa() {
    this.etapasMapaSeleccionadas.clear();
    this.recalcularFacturado();
    this.calcularConteoPorEstado(this.prospectos);
  }

  // No redibuja el mapa: quien llama (calcularConteoPorEstado) lo hace al final.
  private recalcularFacturado() {
    // El facturado solo tiene sentido junto con los "ganado" (clientes reales);
    // si el filtro los excluye, no lo mostramos para no confundir.
    if (!this.etapasMapaSeleccionadas.has('ganado')) {
      this.facturadoPorEstado = {};
      this.detalleFacturadoPorEstado = {};
      return;
    }
    const facturado: Record<string, number> = {};
    const montoPorClienteEstado = new Map<string, { estado: string; nombre: string; monto: number }>();
    this.conceptosIngresoCache.forEach((c: any) => {
      const estado = this.estadoPorEmpresaAdminCache.get(this.normalizarNombreEmpresa(c.entityName));
      if (!estado) return;
      const monto = Number(c.totalFinal) || 0;
      facturado[estado] = (facturado[estado] ?? 0) + monto;
      const nombre = String(c.entityName ?? '').trim();
      const clave = `${estado}|${this.normalizarNombreEmpresa(nombre)}`;
      const actual = montoPorClienteEstado.get(clave);
      if (actual) actual.monto += monto;
      else montoPorClienteEstado.set(clave, { estado, nombre, monto });
    });
    const detalle: Record<string, { nombre: string; monto: number }[]> = {};
    montoPorClienteEstado.forEach(({ estado, nombre, monto }) => {
      (detalle[estado] ??= []).push({ nombre, monto });
    });
    Object.values(detalle).forEach(lista => lista.sort((a, b) => b.monto - a.monto));
    this.facturadoPorEstado = facturado;
    this.detalleFacturadoPorEstado = detalle;
  }

  private calcularConteoPorEstado(prospectosCompletos: any[]) {
    const prospectos = this.etapasMapaSeleccionadas.size
      ? prospectosCompletos.filter(p => this.etapasMapaSeleccionadas.has(p.estado))
      : [];
    const conteo: Record<string, number> = {};
    const conteoClientes: Record<string, number> = {};
    const conteoPerdidos: Record<string, number> = {};
    const detalleProspectos: Record<string, string[]> = {};
    const ahora = Date.now();
    let sinEstado = 0;
    prospectos.forEach(p => {
      const estado = normalizeEstadoMexicoName(p.estadoRepublica || '');
      if (!estado) { sinEstado++; return; }
      conteo[estado] = (conteo[estado] ?? 0) + 1;
      if (p.estado === 'ganado') conteoClientes[estado] = (conteoClientes[estado] ?? 0) + 1;
      if (p.estado === 'perdido') conteoPerdidos[estado] = (conteoPerdidos[estado] ?? 0) + 1;
      const etapa = this.getEtapa(p.estado);
      const nombre = p.empresa || p.nombre || 'Sin nombre';
      const sinContacto = (p.countInteracciones ?? 0) === 0;
      const ultimaActividad = fechaProspecto(p.fechaUltimaInteraccion)?.getTime();
      const diasInactivo = ultimaActividad == null ? null : Math.max(0, Math.floor((ahora - ultimaActividad) / 86_400_000));
      const contacto = sinContacto ? 'Sin contacto' : diasInactivo == null ? 'Contactado' : `Contactado, hace ${diasInactivo}d`;
      (detalleProspectos[estado] ??= []).push(`${nombre}${etapa ? ` (${etapa.label})` : ''} — ${contacto}`);
    });
    this.conteoPorEstado = conteo;
    this.conteoClientesPorEstado = conteoClientes;
    this.conteoPerdidosPorEstado = conteoPerdidos;
    this.detalleProspectosPorEstado = detalleProspectos;
    this.sinEstado = sinEstado;
    this.maxConteoEstado = Math.max(0, ...Object.values(conteo));
    this.refrescarMapa();
  }

  private normalizarNombreEmpresa(v: any): string {
    return String(v ?? '').trim().toUpperCase();
  }

  private initMapa() {
    this.leafletMap = L.map(this.mapaContainer!.nativeElement, { zoomControl: true, attributionControl: false })
      .setView([23.6345, -102.5528], 5);
    this.refrescarMapa();
  }

  private refrescarMapa() {
    if (!this.leafletMap) return;
    if (!this.geojsonData) {
      this.http.get('assets/files/mexicoHigh.json').subscribe({
        next: (data) => { this.geojsonData = data; this.dibujarEstados(); },
        error: (error) => console.error('No se pudo cargar el mapa de México:', error),
      });
    } else {
      this.dibujarEstados();
    }
  }

  private dibujarEstados() {
    if (!this.leafletMap || !this.geojsonData) return;
    this.geojsonLayer?.remove();
    this.geojsonLayer = L.geoJSON(this.geojsonData, {
      style: (feature: any) => this.estiloEstado(feature),
      onEachFeature: (feature, layer) => {
        const estado = this.nombreEstadoDesdeGeojson(feature);
        const count = this.conteoPorEstado[estado] ?? 0;
        const clientes = this.conteoClientesPorEstado[estado] ?? 0;
        const perdidos = this.conteoPerdidosPorEstado[estado] ?? 0;
        const facturado = this.facturadoPorEstado[estado] ?? 0;
        let tooltipTexto = `${estado}: ${count} prospecto${count === 1 ? '' : 's'}`;
        if (clientes > 0) tooltipTexto += ` · ${clientes} ganado${clientes === 1 ? '' : 's'}`;
        if (perdidos > 0) tooltipTexto += ` · ${perdidos} perdido${perdidos === 1 ? '' : 's'}`;
        if (facturado > 0) tooltipTexto += ` · ${facturado.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })} facturado`;
        layer.bindTooltip(tooltipTexto, { sticky: true });
        layer.bindPopup(this.popupEstadoHtml(estado, count, clientes, perdidos, facturado));

        const abrev = String(feature?.properties?.id ?? '').split('-')[1] || estado.substring(0, 3).toUpperCase();
        const chips = count > 0
          ? `<span class="mapa-chip mapa-chip-prospectos">${count}</span>`
            + (clientes > 0 ? `<span class="mapa-chip mapa-chip-clientes">${clientes}</span>` : '')
            + (perdidos > 0 ? `<span class="mapa-chip mapa-chip-perdidos">${perdidos}</span>` : '')
            + (facturado > 0 ? `<span class="mapa-chip mapa-chip-facturado">${this.formatoCorto(facturado)}</span>` : '')
          : '';
        const nombreClase = count > 0 ? 'mapa-estado-nombre' : 'mapa-estado-nombre mapa-estado-nombre-sin-datos';
        const centro = (layer as L.Polygon).getBounds().getCenter();
        L.marker(centro, {
          icon: L.divIcon({
            className: 'mapa-estado-badge',
            html: `<div class="mapa-estado-marker"><div class="${nombreClase}">${abrev}</div>`
              + (chips ? `<div class="mapa-estado-chips">${chips}</div>` : '') + `</div>`,
            iconSize: [120, 42], iconAnchor: [60, 21],
          }),
          interactive: false,
        }).addTo(this.leafletMap!);
      },
    }).addTo(this.leafletMap);
  }

  private popupEstadoHtml(estado: string, count: number, clientes: number, perdidos: number, facturado: number): string {
    let html = `<strong>${this.escaparHtml(estado)}</strong><br>`
      + `${count} prospecto${count === 1 ? '' : 's'}`
      + (clientes > 0 ? ` · ${clientes} ganado${clientes === 1 ? '' : 's'}` : '')
      + (perdidos > 0 ? ` · ${perdidos} perdido${perdidos === 1 ? '' : 's'}` : '');

    const prospectos = this.detalleProspectosPorEstado[estado] ?? [];
    if (prospectos.length) {
      html += '<ul class="mapa-popup-lista">' + prospectos.map(p => `<li>${this.escaparHtml(p)}</li>`).join('') + '</ul>';
    }

    const facturadoDetalle = this.detalleFacturadoPorEstado[estado] ?? [];
    if (facturado > 0) {
      html += `<br><strong>${facturado.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })} facturado</strong>`;
      if (facturadoDetalle.length) {
        html += '<ul class="mapa-popup-lista">' + facturadoDetalle.map(d =>
          `<li>${this.escaparHtml(d.nombre)} — ${d.monto.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })}</li>`
        ).join('') + '</ul>';
      }
    }
    return html;
  }

  private escaparHtml(v: string): string {
    const div = document.createElement('div');
    div.textContent = v;
    return div.innerHTML;
  }

  private nombreEstadoDesdeGeojson(feature: any): string {
    const nombreGeo = feature?.properties?.name ?? '';
    return GEOJSON_A_ESTADO[nombreGeo] ?? nombreGeo;
  }

  private estiloEstado(feature: any): L.PathOptions {
    const estado = this.nombreEstadoDesdeGeojson(feature);
    const count = this.conteoPorEstado[estado] ?? 0;
    return { fillColor: this.colorPorConteo(count), fillOpacity: 0.75, color: '#495057', weight: 1 };
  }

  private colorPorConteo(count: number): string {
    if (count === 0) return '#e9ecef';
    const escala = this.escalaColorSegunFiltro();
    const ratio = Math.min(1, count / (this.maxConteoEstado || 1));
    return escala[Math.min(escala.length - 1, Math.floor(ratio * (escala.length - 1)))];
  }

  // El relleno del estado toma el mismo color de la etapa filtrada (los mismos
  // colores que ya usan los badges de etapa en el resto del CRM): si solo ves
  // "Ganado" se pinta en verde, "Perdido" en rojo, "Negociación" en naranja, etc.
  // Con "Todos" o varias etapas combinadas se queda en azul (total de prospectos).
  private escalaColorSegunFiltro(): string[] {
    if (this.etapasMapaSeleccionadas.size === 1) {
      const [unica] = this.etapasMapaSeleccionadas;
      const base = COLOR_BASE_ETAPA[this.getEtapa(unica)?.color ?? ''];
      if (base) return this.gradienteDesdeColor(base);
    }
    return ['#cfe2ff', '#9ec5fe', '#6ea8fe', '#3d8bfd', '#0d6efd', '#0a58ca'];
  }

  // Interpola 6 tonos entre un tinte muy claro del color y el color base, para
  // mantener la misma lógica de "más oscuro = más prospectos" con cualquier color.
  private gradienteDesdeColor(hex: string): string[] {
    const n = hex.replace('#', '');
    const r = parseInt(n.substring(0, 2), 16);
    const g = parseInt(n.substring(2, 4), 16);
    const b = parseInt(n.substring(4, 6), 16);
    const pasos = [0.18, 0.36, 0.54, 0.72, 0.9, 1];
    return pasos.map(t => {
      const mezclar = (c: number) => Math.round(255 + (c - 255) * t);
      return `#${[mezclar(r), mezclar(g), mezclar(b)].map(v => v.toString(16).padStart(2, '0')).join('')}`;
    });
  }

  private formatoCorto(monto: number): string {
    if (monto >= 1_000_000) return `$${(monto / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    if (monto >= 1_000) return `$${Math.round(monto / 1000)}K`;
    return `$${Math.round(monto)}`;
  }

  cargarCrm() {
    if (!this.idCompany) return;
    const carga = ++this.cargaActual;
    this.cargando = true;
    this.errorCarga = false;
    this.historialIncompleto = false;
    this.ingresosIncompletos = false;
    this.prospectosSvc.getProspectosByCompany(this.idCompany).subscribe({
      next: async (prospectos) => {
        try {
          const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
          const fin = new Date(hoy); fin.setDate(fin.getDate() + 7);
          const activos = prospectos.filter(p => !['ganado', 'perdido'].includes(p.estado));
          const [historial, ingresosResult, conceptosResult, clientesResult] = await Promise.allSettled([
            this.prospectosSvc.getAgendadosHistorial(activos, hoy, fin),
            firstValueFrom(this.ingresosSvc.getIncomesAndExpenses(this.idCompany)),
            firstValueFrom(this.ingresosSvc.getConceptsIncomeDailyByRoot(this.idCompany)),
            firstValueFrom(this.customersSvc.getCustomersByCompany(this.idCompany, 'CUSTOMERS')),
          ]);
          if (carga !== this.cargaActual) return;
          this.historialIncompleto = historial.status === 'fulfilled' ? historial.value.incompleto : true;
          this.ingresosIncompletos = ingresosResult.status === 'rejected';
          const fechas = historial.status === 'fulfilled' ? historial.value.fechas : new Map<string, Date>();
          const respuestaIngresos: any = ingresosResult.status === 'fulfilled' ? ingresosResult.value : [];
          const ingresos = Array.isArray(respuestaIngresos) ? respuestaIngresos : respuestaIngresos?.data ?? [];
          const cobradoPorCliente = new Map<number, number>();
          ingresos.filter((i: any) => String(i?.type ?? '').toUpperCase() === 'DEPOSITO'
            && String(i?.status ?? '').toLowerCase() === 'pagada' && i?.active !== false && i?.active !== 0
            && Number(i?.idCustomer) > 0)
            .forEach((i: any) => {
              const id = Number(i.idCustomer);
              const monto = Number(i.totalMxn) > 0 ? Number(i.totalMxn) : Number(i.total) || 0;
              cobradoPorCliente.set(id, (cobradoPorCliente.get(id) ?? 0) + monto);
            });
          this.ganadosCobrados = prospectos.filter(p => p.estado === 'ganado').map(p => ({
            ...p, totalCobrado: cobradoPorCliente.get(Number(p.idCustomer)) ?? 0,
          })).sort((a, b) => b.totalCobrado - a.totalCobrado);

          // "Facturado por estado" no depende de que el cliente haya pasado por el CRM:
          // se calcula cruzando los conceptos de ingreso (Administración > Ingresos > Todas)
          // con el estado capturado en la ficha del cliente de Administración.
          this.conceptosIngresoCache = conceptosResult.status === 'fulfilled' ? (conceptosResult.value || []) : [];
          const respuestaClientes: any = clientesResult.status === 'fulfilled' ? clientesResult.value : [];
          const clientes = Array.isArray(respuestaClientes) ? respuestaClientes : respuestaClientes?.data ?? [];
          this.estadoPorEmpresaAdminCache = new Map<string, string>();
          clientes.forEach((c: any) => {
            const clave = this.normalizarNombreEmpresa(c.company);
            const estado = normalizeEstadoMexicoName(c.state || '');
            if (clave && estado) this.estadoPorEmpresaAdminCache.set(clave, estado);
          });
          this.recalcularFacturado();
          this.prepararResumen(prospectos, fechas);
          this.cargando = false;
        } catch (error) {
          if (carga !== this.cargaActual) return;
          console.error('Error al cargar agendados del historial:', error);
          this.errorCarga = true;
          this.cargando = false;
        }
      },
      error: (error) => {
        if (carga !== this.cargaActual) return;
        console.error('Error al cargar prospectos del dashboard:', error);
        this.errorCarga = true;
        this.cargando = false;
      }
    });
  }

  private prepararResumen(prospectos: any[], fechasHistorial: Map<string, Date>) {
    this.prospectos = prospectos;
    this.calcularConteoPorEstado(prospectos);
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    const fin7dias = new Date(hoy); fin7dias.setDate(fin7dias.getDate() + 7);
    const hoyClave = this.claveLocal(hoy);
    const finClave = this.claveLocal(fin7dias);

    // Conteo por etapa
    this.conteoPorEtapa = {};
    ESTADOS_PROSPECTO.forEach(e => this.conteoPorEtapa[e.value] = 0);
    prospectos.forEach(p => {
      if (this.conteoPorEtapa[p.estado] !== undefined) this.conteoPorEtapa[p.estado]++;
    });
    this.prospectosRecientes = [...prospectos].sort((a, b) =>
      (fechaProspecto(b.fechaCreacion)?.getTime() ?? 0) - (fechaProspecto(a.fechaCreacion)?.getTime() ?? 0)
    ).slice(0, 20).map((p, index) => ({ ...p, numeroReciente: index + 1 }));

    // El límite exclusivo incluye hoy y los seis días siguientes completos.
    this.proximos7dias = prospectos.filter(p => !['ganado', 'perdido'].includes(p.estado))
      .map(p => {
        const seguimiento = this.claveSeguimiento(p.fechaProximoSeguimiento);
        const fechaHistorial = fechasHistorial.get(p.id);
        const historial = fechaHistorial ? this.claveLocal(fechaHistorial) : '';
        const fechas = [
          seguimiento >= hoyClave && seguimiento < finClave ? { clave: seguimiento, origen: 'Seguimiento' } : null,
          historial >= hoyClave && historial < finClave ? { clave: historial, origen: 'Historial' } : null,
        ].filter(Boolean).sort((a, b) => a.clave.localeCompare(b.clave));
        return fechas.length ? { ...p, fechaAgendadaDashboard: fechas[0].clave, origenAgendaDashboard: fechas[0].origen } : null;
      })
      .filter(Boolean)
      .sort((a, b) => a.fechaAgendadaDashboard.localeCompare(b.fechaAgendadaDashboard));

    const ahora = Date.now();
    const activos = prospectos.filter(p => !['ganado', 'perdido'].includes(p.estado));
    this.atencion = { sinContacto: 0, atrasados: 0, alDia: 0, total: activos.length };
    this.temperatura = { caliente: 0, tibio: 0, frio: 0 };
    this.prioridades = activos.map(p => {
      const scoreCrm = calcularScore(p);
      const ultimaActividad = fechaProspecto(p.fechaUltimaInteraccion)?.getTime();
      const diasInactivo = ultimaActividad == null ? null : Math.max(0, Math.floor((ahora - ultimaActividad) / 86_400_000));
      const sinContacto = (p.countInteracciones ?? 0) === 0;
      if (sinContacto) this.atencion.sinContacto++;
      else if (diasInactivo == null || diasInactivo > 7) this.atencion.atrasados++;
      else this.atencion.alDia++;

      if (scoreCrm >= 70) this.temperatura.caliente++;
      else if (scoreCrm >= 40) this.temperatura.tibio++;
      else this.temperatura.frio++;
      return { ...p, scoreCrm, diasInactivo, sinContacto } as ProspectoPrioridad;
    }).filter(p => p.sinContacto || p.diasInactivo == null || p.diasInactivo > 7)
      .sort((a, b) => b.scoreCrm - a.scoreCrm || (b.diasInactivo ?? 999) - (a.diasInactivo ?? 999));
    this.filtrarPrioridades();
    this.atencionChart = {
      series: [this.atencion.sinContacto, this.atencion.atrasados, this.atencion.alDia],
      chart: { type: 'donut', height: 280, fontFamily: 'inherit' },
      labels: ['Sin contacto', 'Más de 7 días', 'Al día'],
      colors: ['#dc3545', '#ffc107', '#198754'],
      legend: { position: 'bottom' },
      plotOptions: { pie: { donut: { labels: { show: true, total: { show: true, label: 'Activos' } } } } },
      dataLabels: { enabled: true },
    };
    const etapasVisibles = ESTADOS_PROSPECTO.filter(e => !['ganado', 'perdido'].includes(e.value));
    this.etapasChart = {
      series: [{ name: 'Prospectos', data: etapasVisibles.map(e => this.conteoPorEtapa[e.value] || 0) }],
      chart: { type: 'bar', height: 280, fontFamily: 'inherit', toolbar: { show: false } },
      plotOptions: { bar: { horizontal: true, distributed: true, borderRadius: 5, barHeight: '55%' } },
      colors: ['#6c757d', '#0dcaf0', '#0d6efd', '#6f42c1', '#ffc107', '#fd7e14'],
      xaxis: { categories: etapasVisibles.map(e => e.label), labels: { formatter: (value: string) => String(Math.round(Number(value))) } },
      dataLabels: { enabled: true, formatter: (value: number) => String(value) },
      legend: { show: false },
      grid: { borderColor: '#e9ecef' },
    };
    this.temperaturaChart = {
      series: [{ name: 'Prospectos', data: [this.temperatura.caliente, this.temperatura.tibio, this.temperatura.frio] }],
      chart: { type: 'bar', height: 280, fontFamily: 'inherit', toolbar: { show: false } },
      plotOptions: { bar: { horizontal: true, distributed: true, borderRadius: 5, barHeight: '55%' } },
      colors: ['#dc3545', '#ffc107', '#0dcaf0'],
      xaxis: { categories: ['Calientes', 'Tibios', 'Fríos'], labels: { formatter: (value: string) => String(Math.round(Number(value))) } },
      dataLabels: { enabled: true, formatter: (value: number) => String(value) },
      legend: { show: false },
      grid: { borderColor: '#e9ecef' },
    };

  }

  filtrarPrioridades() {
    this.prioridadesVisibles = this.prioridades.filter(p =>
      this.filtroTemperatura === 'todos' ||
      (this.filtroTemperatura === 'caliente' && p.scoreCrm >= 70) ||
      (this.filtroTemperatura === 'tibio' && p.scoreCrm >= 40 && p.scoreCrm < 70) ||
      (this.filtroTemperatura === 'frio' && p.scoreCrm < 40)
    );
  }

  // ── Reportes CRM ──────────────────────────────────────────────────────────

  get tasaCierre(): number {
    const g = this.prospectos.filter(p => p.estado === 'ganado').length;
    const per = this.prospectos.filter(p => p.estado === 'perdido').length;
    return (g + per) > 0 ? Math.round(g / (g + per) * 100) : 0;
  }

  get promInteracciones(): number {
    if (!this.prospectos.length) return 0;
    return Math.round(this.prospectos.reduce((a, p) => a + (p.countInteracciones ?? 0), 0) / this.prospectos.length);
  }

  get sinActividad7(): number {
    const limite = Date.now() - 7 * 86_400_000;
    const activos = this.prospectos.filter(p => !['ganado', 'perdido'].includes(p.estado));
    return activos.filter(p => {
      const ts = p.fechaUltimaInteraccion;
      if (!ts) return true;
      const ms = ts?.toDate ? ts.toDate().getTime() : new Date(ts).getTime();
      return ms < limite;
    }).length;
  }

  get rankingVendedores() {
    const map = new Map<string, { ganados: number; total: number; perdidos: number }>();
    this.prospectos.forEach(p => {
      const v = p.nombreVendedorActual || 'Sin asignar';
      if (!map.has(v)) map.set(v, { ganados: 0, total: 0, perdidos: 0 });
      const e = map.get(v)!;
      e.total++;
      if (p.estado === 'ganado')  e.ganados++;
      if (p.estado === 'perdido') e.perdidos++;
    });
    return [...map.entries()]
      .map(([nombre, d]) => ({
        nombre, total: d.total, ganados: d.ganados, perdidos: d.perdidos,
        tasa: (d.ganados + d.perdidos) > 0 ? Math.round(d.ganados / (d.ganados + d.perdidos) * 100) : 0,
      }))
      .sort((a, b) => b.ganados - a.ganados)
      .slice(0, 8);
  }

  get porGiro() {
    const map = new Map<string, number>();
    this.prospectos.forEach(p => map.set(p.giro || 'Sin giro', (map.get(p.giro || 'Sin giro') ?? 0) + 1));
    const total = this.prospectos.length || 1;
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([giro, count]) => ({ giro, count, pct: Math.round(count / total * 100) }));
  }

  get scoreDistrib() {
    const total = this.prospectos.length || 1;
    const hot  = this.prospectos.filter(p => calcularScore(p) >= 70).length;
    const warm = this.prospectos.filter(p => { const s = calcularScore(p); return s >= 40 && s < 70; }).length;
    const cold = this.prospectos.filter(p => calcularScore(p) < 40).length;
    return [
      { label: '🔥 Hot',  count: hot,  pct: Math.round(hot  / total * 100), color: 'danger'  },
      { label: '👍 Warm', count: warm, pct: Math.round(warm / total * 100), color: 'warning' },
      { label: '❄️ Cold', count: cold, pct: Math.round(cold / total * 100), color: 'info'    },
    ];
  }

  get conversionFunnel() {
    const total = this.prospectos.length || 1;
    return ESTADOS_PROSPECTO.map(e => ({
      ...e,
      count: this.conteoPorEtapa[e.value] || 0,
      pct:   Math.round((this.conteoPorEtapa[e.value] || 0) / total * 100),
    }));
  }

  getEtapa(value: string) {
    return ESTADOS_PROSPECTO.find(e => e.value === value);
  }

  formatFecha(v: any): string {
    if (!v) return 'Sin fecha';
    const d = fechaProspecto(v);
    if (!d) return 'Sin fecha';
    return Number.isNaN(d.getTime()) ? 'Sin fecha' : d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  claveSeguimiento(v: any): string {
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    return fechaProspecto(v)?.toISOString().substring(0, 10) ?? '';
  }

  formatFechaSeguimiento(v: any): string {
    const clave = this.claveSeguimiento(v);
    if (!clave) return 'Sin fecha';
    return new Date(`${clave}T12:00:00Z`).toLocaleDateString('es-MX', {
      day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
    });
  }

  private claveLocal(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
}
