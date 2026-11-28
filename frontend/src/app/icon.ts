import { Component, input } from '@angular/core';

@Component({
  selector: 'workshop-icon',
  template: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    @switch (name()) {
      @case ('logo') { <path d="M3 3h18v18H3zM3 14h11V3M14 14l7 7"/> }
      @case ('projects') { <path d="M3 7V5h7l2 2h9v13H3zM3 10h18"/> }
      @case ('customers') { <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-4"/><circle cx="9" cy="7" r="4"/><path d="M16 3a4 4 0 0 1 0 8"/> }
      @case ('materials') { <path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/> }
      @case ('search') { <circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/> }
      @case ('plus') { <path d="M12 5v14M5 12h14"/> }
      @case ('arrow') { <path d="M19 12H5m6-6-6 6 6 6"/> }
      @case ('edit') { <path d="m4 16 12-12 4 4L8 20H4v-4Zm9-9 4 4"/> }
      @case ('payment') { <rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18m-14 5h4"/> }
      @case ('close') { <path d="m6 6 12 12M18 6 6 18"/> }
      @case ('window') { <rect x="4" y="3" width="16" height="18" rx="1"/><path d="M12 3v18M4 12h16"/> }
    }
  </svg>`,
  styles: [':host{display:inline-flex;width:1.25em;height:1.25em;flex-shrink:0}svg{width:100%;height:100%}'],
})
export class Icon {
  readonly name = input.required<string>();
}
