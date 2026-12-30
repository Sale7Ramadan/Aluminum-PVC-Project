// الهدف: اختيار اختصارات القطاع والزجاج للرسم دون تغيير أبعاد التصنيع أو الأسعار.
// Purpose: Choose drawing-wide profile and glass presets independently of pricing and machining.
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { GLASS_MM, type DesignV2 } from '../../drawing-engine/model/design-v2';

@Component({
  selector: 'workshop-drawing-materials',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset [disabled]="disabled()">
      <legend>اختيارات الرسم كامل</legend>
      <h3>القطاعات <small>مقاطع تجريبية</small></h3>
      <div class="tiles">
        @for (path of profiles; track path; let i = $index) {
          <button type="button" [attr.aria-label]="'قطاع رقم ' + (i + 1)"
            [attr.aria-pressed]="design().profileSlot === i + 1" (click)="choose('profileSlot', i + 1)">
            <svg viewBox="0 0 60 40" aria-hidden="true">
              <path [attr.d]="path" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
            </svg>
            <bdi>0{{ i + 1 }}</bdi>
          </button>
        }
      </div>
      <h3>الزجاج <small>السماكة بالملم</small></h3>
      <div class="tiles">
        @for (mm of thicknesses; track mm; let i = $index) {
          <button type="button" [attr.aria-label]="'زجاج ' + mm + ' ملم'"
            [attr.aria-pressed]="design().glassMm === mm" (click)="choose('glassMm', mm)">
            <span>0{{ i + 1 }}</span>
            <svg viewBox="0 0 60 40" aria-hidden="true">
              <g [attr.transform]="'translate(' + (8-i) + ' 0)'">
                <path [attr.d]="'M12 11l20 -8h' + (3+i*2) + 'v26l-20 8h-' + (3+i*2) + 'Z'" fill="#72caee" stroke="#155c88"/>
                <path d="M12 11l20 -8v26l-20 8Z" fill="#c4ecff" stroke="#155c88" stroke-width="1.6"/>
                <path d="M16 22l11 -11M17 27l6 -6" stroke="white" stroke-width="2"/>
              </g>
            </svg>
            <bdi>{{ mm }}</bdi>
          </button>
        }
      </div>
      <p>اضغط مرة ثانية لإلغاء الاختيار. لا يتغيّر السعر أو قياس القص.</p>
    </fieldset>
  `,
  styles: `
    :host { display:block; margin-bottom:1rem; border-bottom:1px solid var(--rule); }
    fieldset { min-width:0; }
    legend { font-weight:800; font-size:.94rem; }
    h3 { display:flex; align-items:center; justify-content:space-between; font-size:.85rem; margin:.55rem 0 .3rem; }
    small,p { color:#4c6175; font-size:.72rem; font-weight:500; }
    p { margin:.55rem 0; }
    .tiles { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:.3rem; }
    button { position:relative; display:grid; justify-items:center; padding:.18rem; border:1px solid #afc4ce;
      background:#e0f7ee; border-radius:.4rem; color:#152d43; font:bold .91rem/1.25 Arial; cursor:pointer; }
    button:nth-child(2) { background:#dff1ff; }
    button:nth-child(3) { background:#fff1ce; }
    button:nth-child(4) { background:#fce4eb; }
    button:nth-child(5) { background:#eee9ff; }
    button:nth-child(6) { background:#dff4f6; }
    button:enabled:hover { border-color:#06665f; }
    button[aria-pressed=true] { box-shadow:inset 0 0 0 2px #007767; border-color:#007767; }
    button[aria-pressed=true]::after { content:"✓"; position:absolute; top:0; right:0; background:#007767; color:white; width:16px; border-radius:3px; }
    button:focus-visible { outline:2px solid #183c98; outline-offset:1px; }
    span { position:absolute; top:4px; left:4px; font-size:.66rem; }
    svg { width:100%; height:35px; }
  `,
})
export class DrawingMaterials {
  readonly design = input.required<DesignV2>();
  readonly disabled = input(false);
  readonly changed = output<DesignV2>();
  protected readonly thicknesses = GLASS_MM;
  protected readonly profiles = [
    'M7 3h7v17h37v16H7z M14 20v16m22-16v16M7 9h7M51 25h5v-5',
    'M6 5h48v29H6z M13 5v29M47 5v29M13 13h34M6 25h7m34 0h7',
    'M5 4h50v8H37v24H23V12H5z M23 12h14M23 27h14M11 4v8M49 4v8',
    'M6 5h6v19h15V5h6v19h15V5h6v30H6z M12 24v11M48 24v11M27 24h6v11',
    'M5 4h25v12h23v20H20V24H5z M20 24h10v-8M30 24v12M42 16v20M12 4v20',
    'M6 32V12h12V5h24v7h12v20H42v4H18v-4z M18 12v20M42 12v20M18 15h24M18 27h24',
  ];

  protected choose<K extends 'profileSlot' | 'glassMm'>(key: K, value: NonNullable<DesignV2[K]>): void {
    const next = { ...this.design() };
    if (next[key] === value) {
      delete next[key];
    } else {
      next[key] = value;
    }
    this.changed.emit(next);
  }
}
