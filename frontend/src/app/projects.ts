import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { apiError, WorkshopApi } from './api';
import { Icon } from './icon';
import { statusLabels } from './labels';
import { Customer, Project, Status } from './models';
import { ProjectForm } from './project-form';

@Component({
  imports: [CurrencyPipe, FormsModule, RouterLink, Icon, ProjectForm],
  templateUrl: './projects.html',
})
export class Projects {
  private readonly api = inject(WorkshopApi);
  readonly router = inject(Router);
  readonly projects = signal<Project[]>([]);
  readonly customers = signal<Customer[]>([]);
  readonly query = signal('');
  readonly status = signal<Status | 'all'>('all');
  readonly statusNames = statusLabels;
  readonly loading = signal(true);
  readonly error = signal('');
  readonly showForm = signal(false);
  readonly filtered = computed(() => {
    const query = this.query().trim().toLocaleLowerCase();
    return this.projects().filter(p => (this.status() === 'all' || p.status === this.status()) &&
      (p.title.toLocaleLowerCase().includes(query) || p.customerName.toLocaleLowerCase().includes(query)));
  });
  readonly figures = computed(() => this.projects().reduce((sum, p) => ({
    active: sum.active + Number(p.status === 'in_progress'),
    paid: sum.paid + p.totals.paidTotal,
    remaining: sum.remaining + Math.max(0, p.totals.remaining),
    profit: sum.profit + p.totals.netProfit,
  }), { active: 0, paid: 0, remaining: 0, profit: 0 }));

  constructor() { this.load(); }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    forkJoin({ projects: this.api.projects(), customers: this.api.customers() }).subscribe({
      next: ({ projects, customers }) => {
        this.projects.set(projects);
        this.customers.set(customers);
        this.loading.set(false);
      },
      error: error => { this.error.set(apiError(error)); this.loading.set(false); },
    });
  }
}
