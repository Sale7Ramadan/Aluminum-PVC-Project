// الهدف: ربط جلسة الورشة مع الـAPI وحماية التنقل داخل Angular.
// Purpose: Connect the workshop session API to Angular navigation guards.

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import type { HttpInterceptorFn } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import type { CanActivateFn } from '@angular/router';
import { catchError, firstValueFrom, throwError } from 'rxjs';

const authUrl = '/api/auth';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);

  async signIn(username: string, password: string): Promise<void> {
    await firstValueFrom(this.http.get<void>(authUrl + '/csrf'));
    await firstValueFrom(this.http.post<void>(authUrl + '/login', { username, password }));
  }

  async checkSession(): Promise<void> {
    await firstValueFrom(this.http.get<void>(authUrl + '/session'));
  }

  async signOut(): Promise<void> {
    await firstValueFrom(this.http.post<void>(authUrl + '/logout', null));
  }
}

export const requireWorkshopSession: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  try {
    await auth.checkSession();
    return true;
  } catch (error) {
    const sessionUnavailable = !(error instanceof HttpErrorResponse && error.status === 401);
    return router.createUrlTree(['/login'], {
      queryParams: { returnUrl: state.url, unavailable: sessionUnavailable ? '1' : null },
    });
  }
};

export const handleExpiredWorkshopSession: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith('/api/') || request.url.startsWith(authUrl + '/')) {
    return next(request);
  }

  const router = inject(Router);
  return next(request).pipe(catchError((error: unknown) => {
    if (error instanceof HttpErrorResponse && error.status === 401 && !router.url.startsWith('/login')) {
      void router.navigate(['/login'], { queryParams: { returnUrl: router.url }, replaceUrl: true });
    }
    return throwError(() => error);
  }));
};
