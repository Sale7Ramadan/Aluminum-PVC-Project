import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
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
  styles: ':host { display: block; }',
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
          <a routerLink="/materials" routerLinkActive="active" ariaCurrentWhenActive="page"><workshop-icon name="materials"/> المواد والأسعار</a>
        </nav>
      </aside>
      <main id="main-content" class="workspace" tabindex="-1">
        <router-outlet/>
      </main>
    </div>
  `,
})
export class Shell {}
