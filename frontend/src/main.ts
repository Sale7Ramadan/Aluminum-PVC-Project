// الهدف: تشغيل تطبيق الورشة وتنظيم مسارات الصفحات ومحرّر الرسم بصفحة كاملة.
// Purpose: Bootstrap the workshop app and route its pages and full-page drawing editor.
import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient, withInterceptors, withXsrfConfiguration } from '@angular/common/http';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import type { CanDeactivateFn } from '@angular/router';
import type { ProjectDrawing } from './app/drawing-editor/project-drawing';
import { AppRoot, Shell } from './app/shell';
import { handleExpiredWorkshopSession, requireWorkshopSession } from './app/auth/auth.service';

const confirmDrawingLeave: CanDeactivateFn<ProjectDrawing> = (editor, _route, _current, next) => editor.confirmLeave(next.url);

const projectDrawingRoute = {
  loadComponent: () => import('./app/drawing-editor/project-drawing').then(m => m.ProjectDrawing),
  canActivate: [requireWorkshopSession],
  canDeactivate: [confirmDrawingLeave],
};

bootstrapApplication(AppRoot, {
  providers: [
    provideHttpClient(
      withXsrfConfiguration({ cookieName: '__Host-XSRF-TOKEN' }),
      withInterceptors([handleExpiredWorkshopSession]),
    ),
    provideRouter([
      { path: 'login', title: 'تسجيل الدخول | مِقياس', loadComponent: () => import('./app/auth/login').then(m => m.Login) },
      {
        path: 'projects/:id/drawing/new', title: 'تصميم جديد | مِقياس',
        redirectTo: async ({ params }) => {
          const { createDrawingDraftId } = await import('./app/drawing-editor/persistence/drawing-draft-store');
          return `/projects/${params['id']}/drawing/drafts/${createDrawingDraftId()}`;
        },
      },
      {
        path: 'projects/:id/drawing/drafts/:draftId', title: 'مسودة رسم | مِقياس',
        ...projectDrawingRoute,
      },
      {
        path: 'projects/:id/drawing/:itemId/approved', title: 'الرسم المعتمد | مِقياس',
        data: { approvedDrawing: true },
        ...projectDrawingRoute,
      },
      {
        path: 'projects/:id/drawing/:itemId', title: 'مسودة تعديل الرسم | مِقياس',
        ...projectDrawingRoute,
      },
      {
        path: '', component: Shell, canActivateChild: [requireWorkshopSession], children: [
          { path: '', pathMatch: 'full', redirectTo: 'projects' },
          { path: 'projects', title: 'المشاريع | مِقياس', loadComponent: () => import('./app/projects').then(m => m.Projects) },
          { path: 'projects/:id', title: 'تفاصيل المشروع | مِقياس', loadComponent: () => import('./app/project-detail').then(m => m.ProjectDetail) },
          { path: 'customers', title: 'الزبائن | مِقياس', loadComponent: () => import('./app/customers').then(m => m.Customers) },
          { path: 'profiles', title: 'الأنظمة والقطاعات', loadComponent: () => import('./app/profile-page').then(m => m.ProfilePage),
            canDeactivate:[(page:import('./app/profile-page').ProfilePage) => !page.dirty || confirm('في تعديلات غير محفوظة. تترك الصفحة؟')] },
          { path: 'materials', title: 'المواد والأسعار | مِقياس', loadComponent: () => import('./app/materials').then(m => m.Materials) },
          { path: 'drawing-preview', title: 'معاينة المخطط | مِقياس', loadComponent: () => import('./app/drawing-editor/drawing-preview').then(m => m.DrawingPreview) },
        ],
      },
      { path: '**', redirectTo: 'projects' },
    ], withInMemoryScrolling({ scrollPositionRestoration: 'enabled' })),
  ],
}).catch(console.error);
