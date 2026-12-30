import { CommonModule } from '@angular/common';
import { Component, effect, inject, OnDestroy } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgApexchartsModule } from 'ng-apexcharts';
import { CustomersService } from 'app/services/customers.service';
import { SignalsService } from 'app/services/signals.service';
import { SignalrService } from 'app/services/signalr.service';
import { UsersService } from 'app/services/users.service';
import { forkJoin, Subscription } from 'rxjs';

interface DueRow { customerId: number; customer: string; loanId: number; installment: number; due: string; amount: number; paid: number; balance: number; days: number; }

@Component({
  selector: 'app-cobranza-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, NgApexchartsModule],
  templateUrl: './cobranza-dashboard.component.html',
  styleUrl: './cobranza-dashboard.component.scss'
})
export class CobranzaDashboardComponent implements OnDestroy {
  private customersService = inject(CustomersService);
  private signalsService = inject(SignalsService);
  private signalrService = inject(SignalrService);
  private usersService = inject(UsersService);
  private cobranzaSubscription?: Subscription;
  rootId = 0;
  loading = false;
  error = '';
  loans: any[] = [];
  collectors: any[] = [];
  rows: DueRow[] = [];
  totalLoaned = 0;
  totalCollected = 0;
  netEarnings = 0;
  totalBalance = 0;
  overdue = 0;
  dueThisMonth = 0;
  dueNextSeven = 0;
  collectedThisMonth = 0;
  activeCustomers = 0;
  recoveryRate = 0;
  monthlySeries: any[] = [];
  monthlyCategories: string[] = [];
  portfolioSeries: number[] = [];
  portfolioLabels = ['Cobrado', 'Vencido', 'Por vencer'];
  monthlyChart: any = { type: 'bar', height: 300, toolbar: { show: false }, fontFamily: 'inherit' };
  monthlyPlot: any = { bar: { borderRadius: 5, columnWidth: '48%' } };
  monthlyColors = ['#2563eb', '#16a34a'];
  donutChart: any = { type: 'donut', height: 280, fontFamily: 'inherit' };
  donutColors = ['#16a34a', '#ef4444', '#60a5fa'];
  chartLegend: any = { position: 'bottom', fontSize: '12px' };
  chartNoData: any = { text: 'Sin movimientos todavía' };
  collectorSeries: any[] = [];
  collectorCategories: string[] = [];
  collectorChart: any = { type: 'bar', height: 320, toolbar: { show: false }, fontFamily: 'inherit' };
  collectorPlot: any = { bar: { borderRadius: 5, horizontal: true, barHeight: '55%', distributed: false } };
  collectorColors = ['#f59e0b'];
  money = (amount: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(amount || 0);

  constructor() {
    this.cobranzaSubscription = this.signalrService.cobranzaPayment$.subscribe(payment => {
      if (Number(payment?.companyId) === this.rootId) this.reload();
    });
    effect(() => {
      const rootId = Number(this.signalsService.getRootSelectedBySidebar()());
      if (rootId && rootId !== this.rootId) { this.rootId = rootId; this.reload(); }
    });
  }

  ngOnDestroy(): void { this.cobranzaSubscription?.unsubscribe(); }

  get urgentRows(): DueRow[] { return this.rows.filter(row => row.balance > 0 && row.days < 0).sort((a, b) => a.days - b.days).slice(0, 6); }
  get upcomingRows(): DueRow[] { return this.rows.filter(row => row.balance > 0 && row.days >= 0 && row.days <= 30).sort((a, b) => a.days - b.days).slice(0, 6); }
  get collectionProgress(): number { return this.totalLoaned > 0 ? Math.min(100, Math.round(this.totalCollected / this.totalLoaned * 100)) : 0; }

  reload(): void {
    if (!this.rootId) return;
    this.loading = true;
    this.error = '';
    forkJoin({ loans: this.customersService.getCobranzaDashboard(this.rootId), collectors: this.usersService.get2fieldsUsers(this.rootId) }).subscribe({
      next: ({ loans, collectors }) => {
        this.loans = loans || [];
        const result: any = collectors;
        this.collectors = Array.isArray(result) ? result : Array.isArray(result?.data) ? result.data : Array.isArray(result?.items) ? result.items : [];
        this.calculate();
        this.loading = false;
      },
      error: err => { console.error('Error al cargar dashboard de cobranza:', err); this.error = 'No se pudo cargar el resumen de Cobranza.'; this.loading = false; }
    });
  }

  collectorName(id: any): string {
    if (!id) return 'Sin asignar';
    const user = this.collectors.find(item => Number(item.id) === Number(id));
    return user ? (user.displayName || user.usersmall || user.email || `Usuario ${id}`) : `Usuario ${id}`;
  }

  private calculate(): void {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const todayKey = this.key(today);
    const monthKey = todayKey.slice(0, 7);
    this.totalLoaned = this.loans.reduce((sum, loan) => sum + Number(loan.montoTotal || 0), 0);
    this.activeCustomers = new Set(this.loans.map(loan => loan.idCustomer)).size;
    this.rows = [];
    this.totalCollected = 0;
    this.netEarnings = 0;
    this.collectedThisMonth = 0;
    for (const loan of this.loans) {
      const schedule = (loan.cuotas || []).filter((cuota: any) => cuota.active !== false)
        .slice().sort((a: any, b: any) => Number(a.numeroCuota || 0) - Number(b.numeroCuota || 0))
        .map((cuota: any) => ({ due: Math.max(0, Number(cuota.montoProgramado || 0)), interest: Math.max(0, Number(cuota.montoInteres || 0)) }));
      const payments = (loan.cuotas || []).filter((cuota: any) => cuota.active !== false).flatMap((cuota: any) =>
        (cuota.abonos || []).filter((payment: any) => payment.active !== false)
          .map((payment: any) => ({ id: Number(payment.id || 0), date: String(payment.fechaPago || ''), amount: Math.max(0, Number(payment.monto || 0)) })));
      payments.sort((a: any, b: any) => a.date.localeCompare(b.date) || a.id - b.id);
      const totalDue = schedule.reduce((sum: number, cuota: any) => sum + cuota.due, 0);
      let paidBefore = 0;
      for (const payment of payments) {
        const paidAfter = Math.min(totalDue, paidBefore + payment.amount);
        let scheduleStart = 0;
        let paymentInterest = 0;
        for (const cuota of schedule) {
          const scheduleEnd = scheduleStart + cuota.due;
          const applied = Math.max(0, Math.min(paidAfter, scheduleEnd) - Math.max(paidBefore, scheduleStart));
          if (applied > 0 && cuota.due > 0) paymentInterest += applied * cuota.interest / cuota.due;
          scheduleStart = scheduleEnd;
        }
        this.netEarnings += Math.round(Math.min(payment.amount, paymentInterest) * 100) / 100;
        paidBefore += payment.amount;
      }
      for (const cuota of loan.cuotas || []) {
        if (cuota.active === false) continue;
        const payments = (cuota.abonos || []).filter((payment: any) => payment.active !== false);
        const paid = Number.isFinite(Number(cuota.montoAplicado)) ? Number(cuota.montoAplicado) : payments.reduce((sum: number, payment: any) => sum + Number(payment.monto || 0), 0);
        this.totalCollected += paid;
        this.collectedThisMonth += payments.filter((payment: any) => String(payment.fechaPago).slice(0, 7) === monthKey).reduce((sum: number, payment: any) => sum + Number(payment.monto || 0), 0);
        const due = String(cuota.fechaProgramada || '').slice(0, 10);
        const dueDate = new Date(`${due}T00:00:00`);
        const days = Number.isFinite(dueDate.getTime()) ? Math.round((dueDate.getTime() - today.getTime()) / 86400000) : 0;
        const amount = Number(cuota.montoProgramado || 0);
        this.rows.push({ customerId: loan.idCustomer, customer: loan.cliente, loanId: loan.id, installment: cuota.numeroCuota, due, amount, paid, balance: Math.max(0, amount - paid), days });
      }
    }
    this.netEarnings = Math.round(this.netEarnings * 100) / 100;
    const scheduledTotal = this.rows.reduce((sum, row) => sum + row.amount, 0);
    this.totalBalance = Math.max(0, scheduledTotal - this.totalCollected);
    this.overdue = this.rows.filter(row => row.days < 0).reduce((sum, row) => sum + row.balance, 0);
    this.dueThisMonth = this.rows.filter(row => row.due.slice(0, 7) === monthKey).reduce((sum, row) => sum + row.balance, 0);
    this.dueNextSeven = this.rows.filter(row => row.days >= 0 && row.days <= 7).reduce((sum, row) => sum + row.balance, 0);
    const dueToDate = this.rows.filter(row => row.due <= todayKey).reduce((sum, row) => sum + row.amount, 0);
    this.recoveryRate = dueToDate > 0 ? Math.min(100, Math.round(this.totalCollected / dueToDate * 100)) : 0;
    this.portfolioSeries = [this.totalCollected, this.overdue, Math.max(0, this.totalBalance - this.overdue)];
    const months = Array.from({ length: 6 }, (_, i) => { const date = new Date(today.getFullYear(), today.getMonth() - 5 + i, 1); return this.key(date).slice(0, 7); });
    this.monthlyCategories = months.map(month => new Date(`${month}-01T00:00:00`).toLocaleDateString('es-MX', { month: 'short', year: '2-digit' }));
    this.monthlySeries = [
      { name: 'Programado', data: months.map(month => this.rows.filter(row => row.due.slice(0, 7) === month).reduce((sum, row) => sum + row.amount, 0)) },
      { name: 'Cobrado', data: months.map(month => this.loans.reduce((sum, loan) => sum + (loan.cuotas || []).reduce((part: number, cuota: any) => part + (cuota.abonos || []).filter((payment: any) => String(payment.fechaPago).slice(0, 7) === month).reduce((paid: number, payment: any) => paid + Number(payment.monto || 0), 0), 0), 0)) }
    ];
    this.calculateCollectorPortfolio();
  }

  // Saldo (Programado − Abonado) por cobrador, misma formula que "Saldo por cobrar" y que
  // el reporte "Préstamos por cobrador" (clientes-cobranzas.component.ts), para que cuadren.
  private calculateCollectorPortfolio(): void {
    const balanceByCollector = new Map<number | null, number>();
    for (const loan of this.loans) {
      if (loan?.active === false) continue;
      const collectorId = loan.idUsuarioCobrador ? Number(loan.idUsuarioCobrador) : null;
      const cuotas = (loan.cuotas || []).filter((cuota: any) => cuota.active !== false);
      const scheduled = cuotas.reduce((sum: number, cuota: any) => sum + Number(cuota.montoProgramado || 0), 0);
      const paid = cuotas.reduce((sum: number, cuota: any) => {
        const abonos = (cuota.abonos || []).filter((abono: any) => abono.active !== false);
        const applied = Number.isFinite(Number(cuota.montoAplicado)) ? Number(cuota.montoAplicado) : abonos.reduce((s: number, abono: any) => s + Number(abono.monto || 0), 0);
        return sum + applied;
      }, 0);
      const balance = Math.max(0, scheduled - paid);
      balanceByCollector.set(collectorId, (balanceByCollector.get(collectorId) || 0) + balance);
    }
    const sorted = [...balanceByCollector.entries()].filter(([, balance]) => balance > 0).sort(([, a], [, b]) => b - a);
    this.collectorCategories = sorted.map(([collectorId]) => this.collectorName(collectorId));
    this.collectorSeries = [{ name: 'Cartera pendiente', data: sorted.map(([, balance]) => Math.round(balance * 100) / 100) }];
    this.collectorChart = { ...this.collectorChart, height: Math.max(220, sorted.length * 46) };
  }

  formatDue(value: string): string { return value ? new Date(`${value}T00:00:00`).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'; }
  private key(value: Date): string { return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`; }
}
