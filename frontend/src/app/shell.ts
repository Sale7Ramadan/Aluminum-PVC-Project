import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './auth/auth.service';
import { Icon } from './icon';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: '<router-outlet/>',
})
export class AppRoot {}

@Component({
  selector: 'workshop-shell',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, Icon],
  styles: `
    :host { display: block; }
    .sign-out { margin-top: 1.25rem; color: inherit; }
  `,
  template: `
    <a class="skip" href="#main-content">انتقل إلى المحتوى</a>
    <div class="shell">
      <aside class="rail">
        <a class="brand" routerLink="/projects" aria-label="مِقياس، المشاريع">
          <span class="brand-icon"><workshop-icon name="logo"/></span>
          <span><strong>مِقياس</strong><small>إدارة الورشة</small></span>
        </a>
        <nav aria-label="أقسام الورشة">
          <a routerLink="/projects" routerLinkActive="active" ariaCurrentWhenActive="page"><workshop-icon name="projects"/> المشاريع</a>
          <a routerLink="/customers" routerLinkActive="active" ariaCurrentWhenActive="page"><workshop-icon name="customers"/> الزبائن</a>
          <a routerLink="/profiles" routerLinkActive="active"><workshop-icon name="window"/> الأنظمة والقطاعات</a>
          <a routerLink="/materials" routerLinkActive="active" ariaCurrentWhenActive="page"><workshop-icon name="materials"/> المواد والأسعار</a>
        </nav>
        <button type="button" class="btn btn-ghost sign-out" (click)="signOut()" [disabled]="signingOut()">
          {{ signingOut() ? 'جارٍ تسجيل الخروج…' : 'تسجيل الخروج' }}
        </button>
        @if (signOutError()) { <div class="alert alert-error" role="alert">{{ signOutError() }}</div> }
      </aside>
      <main id="main-content" class="workspace" tabindex="-1">
        <router-outlet/>
      </main>
    </div>
  `,
})
export class Shell {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly signingOut = signal(false);
  readonly signOutError = signal('');

  async signOut(): Promise<void> {
    this.signingOut.set(true);
    this.signOutError.set('');
    try {
      await this.auth.signOut();
      await this.router.navigateByUrl('/login', { replaceUrl: true });
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        await this.router.navigateByUrl('/login', { replaceUrl: true });
      } else {
        this.signOutError.set('تعذّر تسجيل الخروج. حدّث الصفحة وحاول مجدداً.');
      }
    } finally {
      this.signingOut.set(false);
    }
  }
}
