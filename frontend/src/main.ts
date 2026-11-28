import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { Shell } from './app/shell';

bootstrapApplication(Shell, {
  providers: [
    provideHttpClient(),
    provideRouter([
      { path: '', pathMatch: 'full', redirectTo: 'projects' },
      { path: 'projects', title: 'المشاريع | مِقياس', loadComponent: () => import('./app/projects').then(m => m.Projects) },
      { path: 'projects/:id', title: 'تفاصيل المشروع | مِقياس', loadComponent: () => import('./app/project-detail').then(m => m.ProjectDetail) },
      { path: 'customers', title: 'الزبائن | مِقياس', loadComponent: () => import('./app/customers').then(m => m.Customers) },
      { path: 'materials', title: 'المواد والأسعار | مِقياس', loadComponent: () => import('./app/materials').then(m => m.Materials) },
      { path: '**', redirectTo: 'projects' },
    ], withInMemoryScrolling({ scrollPositionRestoration: 'enabled' })),
  ],
}).catch(console.error);
