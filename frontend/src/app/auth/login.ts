// الهدف: تسجيل دخول المعلم وإعادته إلى صفحة الورشة التي طلبها.
// Purpose: Sign the owner in and resume the requested workshop page.

import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Icon } from '../icon';
import { AuthService } from './auth.service';

@Component({
  selector: 'workshop-login',
  imports: [FormsModule, Icon],
  templateUrl: './login.html',
  styles: `
    :host { display: grid; min-height: 100dvh; place-items: center; padding: 1.25rem; }
    .surface { width: min(100%, 25rem); padding: clamp(1.25rem, 4vw, 2rem); }
    .brand { margin: 0 0 1.75rem; }
    h1 { margin: 0 0 1rem; font-size: 1.3rem; font-weight: 800; }
    .btn { margin-top: 0.3rem; }
  `,
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  username = '';
  password = '';
  readonly busy = signal(false);
  readonly error = signal(this.route.snapshot.queryParamMap.has('unavailable')
    ? 'تعذّر التحقق من الجلسة. تأكّد من الاتصال بخادم الورشة وحاول مجدداً.'
    : '');

  async submit(): Promise<void> {
    if (this.busy() || !this.username.trim() || !this.password) {
      return;
    }

    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.signIn(this.username, this.password);
      const target = this.route.snapshot.queryParamMap.get('returnUrl') ?? '';
      const isWorkshopPage = target.startsWith('/') && !/^\/(?:[/\\]|login\b)/i.test(target);
      await this.router.navigateByUrl(isWorkshopPage ? target : '/projects', { replaceUrl: true });
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        this.error.set('اسم المستخدم أو كلمة المرور غير صحيحة.');
      } else if (error instanceof HttpErrorResponse && error.status === 429) {
        this.error.set('محاولات دخول كثيرة. انتظر دقيقة وحاول مجدداً.');
      } else if (error instanceof HttpErrorResponse && error.status === 400 && typeof error.error?.title === 'string') {
        this.error.set(error.error.title);
      } else {
        this.error.set('تعذّر تسجيل الدخول. تأكّد من الاتصال بخادم الورشة وحاول مجدداً.');
      }
    } finally {
      this.password = '';
      this.busy.set(false);
    }
  }
}
