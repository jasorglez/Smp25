import { Component, effect, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NgApexchartsModule } from 'ng-apexcharts';
import { ProspectosService, Prospecto, ESTADOS_PROSPECTO, calcularScore, fechaProspecto } from 'app/services/prospectos.service';
import { SignalsService } from 'app/services/signals.service';
import { PosDashboardComponent } from '../pos-dashboard/pos-dashboard.component';
import { KanbanProspectosComponent } from '../kanban-prospectos/kanban-prospectos.component';
import { IncomesAndExpensesService } from 'app/services/incomes-and-expenses.service';
import { firstValueFrom } from 'rxjs';

interface ProspectoPrioridad extends Prospecto {
  scoreCrm: number;
  diasInactivo: number | null;
  sinContacto: boolean;
}

@Component({
  selector: 'app-crm-dashboard',
  standalone: true,
  imports: [CommonModule, NgApexchartsModule, PosDashboardComponent, KanbanProspectosComponent],
  templateUrl: './crm-dashboard.component.html',
  styleUrls: ['./crm-dashboard.component.scss'],
})
export class CrmDashboardComponent {
  private prospectosSvc = inject(ProspectosService);
  private signalsSvc    = inject(SignalsService);
  private ingresosSvc   = inject(IncomesAndExpensesService);

  tab: 'crm' | 'kanban' | 'pos' | 'reportes' = 'crm';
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
          const [historial, ingresosResult] = await Promise.allSettled([
            this.prospectosSvc.getAgendadosHistorial(activos, hoy, fin),
            firstValueFrom(this.ingresosSvc.getIncomesAndExpenses(this.idCompany)),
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
