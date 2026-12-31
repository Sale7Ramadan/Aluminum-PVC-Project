import { inject } from '@angular/core';
import { WorkshopApi } from '../api';
import {Catalog, snapshot, starter} from '../profile-catalog';
// الهدف: اختيار اختصارات القطاع والزجاج للرسم دون تغيير أبعاد التصنيع أو الأسعار.
// Purpose: Choose drawing-wide profile and glass presets independently of pricing and machining.
import { ChangeDetectionStrategy, Component, signal, input, output } from '@angular/core';
import { profiles, systems, systemOf } from './drawing-systems';
import { GLASS_MM, type DesignV2 } from '../../drawing-engine/model/design-v2';

@Component({
  selector: 'workshop-drawing-materials',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset data-drawing-edit [disabled]="disabled()">
      <legend>مواصفات الرسم كاملًا</legend>
      <label>نظام القطاعات
        <select class="select" #system [value]="design().workshopSystem ? 'saved' : design().profileSystem ?? ''" (change)="selectSystem(system.value)">
          <option value="">بدون نظام</option>
          @if (design().workshopSystem; as saved) { <option value="saved" selected>{{saved.name}} · محفوظ</option> }
          <optgroup label="أنظمة الورشة">
            @for (item of catalog()?.systems; track $index) {
              @if (item.active) { <option [value]="'shop'+$index">{{ item.name }} · {{item.material}}</option> }
            }
          </optgroup>
          @for (s of systems; track s.id) { <option [selected]="design().profileSystem === s.id" [value]="s.id">{{ s.name }}</option> }
        </select>
      </label>
      @if (systemOf(design()); as s) {
        <p>توزيع تجريبي للعرض فقط. التعديلات اليدوية تبقى كما هي.</p>
        <div class="tiles">
          @for (part of [['إطار',s.frame],['قاطع',s.divider],['درفة',s.sash],['سحّاب',s.sliding],['حلية الزجاج',s.bead]]; track $index) {
            <button type="button" class="auto" [attr.aria-pressed]="active() === $index" (click)="active.set(active() === $index ? -1 : $index)">
              <svg viewBox="0 0 60 40"><path [attr.d]="profiles[+part[1]-1]" fill="none" stroke="currentColor" stroke-width="2"/></svg>
              {{ part[0] }} <bdi>{{ design().workshopSystem?.[roleKeys[$index]]?.code ?? part[1] }}</bdi>
            </button>
          }
        </div>
        @if (active() >= 0) {
          @let n = [s.frame,s.divider,s.sash,s.sliding,s.bead][active()];
          <div class="zoom" role="status">
            <svg viewBox="0 0 60 40" aria-hidden="true"><path [attr.d]="profiles[n-1]" fill="#c3e6eb" fill-rule="evenodd" stroke="#183e53" stroke-width="1.4"/></svg>
            <svg viewBox="0 0 100 65" aria-hidden="true">
              <rect x="5" y="5" width="90" height="55" fill="#d5ecf6" stroke="#668492" stroke-width="5"/>
              <path d="M47 5V60 M52 10H90V55H52Z" stroke="#668492" stroke-width="3" fill="none"/>
              <path [attr.d]="['M5 5H95V60H5Z','M47 5V60','M52 10H90V55H52Z','M6 54H94M22 46H42L35 40M42 46L35 51','M57 15H85V50H57Z'][active()]" stroke="#bd4800" stroke-width="4" fill="none"/>
            </svg>
            {{ ['الحلق حول الشباك','الفاصل بين الخانات','إطار الدرفة المتحركة','درفة على مسار سحّاب','حافة تثبيت الزجاج'][active()] }}
          </div>
        }
        <p>اضغط على المقطع لتكبيره. لتغييره، حدّد العنصر على الرسم.</p>
      } @else {
      <h3>نوع البروفيل <small>مقاطع تجريبية</small></h3>
      @if (design().profileSlot; as slot) {
        <div class="profile-preview" role="status">
          <svg viewBox="0 0 60 40" aria-hidden="true"><path [attr.d]="profiles[slot-1]" fill="#c2dee7" fill-rule="evenodd" stroke="currentColor" stroke-width="1.7"/></svg>
          <div>قطاع {{ slot }}<br/><small>للرسم كله</small></div>
        </div>
      }
      <div class="tiles">
        @for (path of profiles; track path; let i = $index) {
          <button type="button" [attr.aria-label]="'قطاع رقم ' + (i + 1)"
            [attr.aria-pressed]="design().profileSlot === i + 1" (click)="choose('profileSlot', i + 1)">
            <svg viewBox="0 0 60 40" aria-hidden="true">
              <path [attr.d]="path" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
            </svg>
            <bdi>{{ i < 9 ? '0' : '' }}{{ i + 1 }}</bdi>
          </button>
        }
      </div>
      }
      <details><summary>الزجاج · {{ design().glassMm ? design().glassMm + ' ملم' : 'اختيار' }}</summary>
      <div class="tiles">
        @for (mm of thicknesses; track mm; let i = $index) {
          <button type="button" class="library-thumbnail" (pointerdown)="glassDrag.emit({event:$event,mm})" [attr.aria-label]="'زجاج ' + mm + ' ملم'"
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
      <p>اسحب السماكة إلى خانة لتركيب زجاج ثابت. الضغط يختار السماكة للرسم كله.</p>
      </details>
    </fieldset>
  `,
  styles: `
    :host([hidden]) { display:none; }
    :host { display:block; margin-bottom:1rem; border-bottom:1px solid var(--rule); }
    fieldset { min-width:0; }
    legend { font-weight:800; font-size:.94rem; }
    summary { cursor:pointer; padding:10px; color:#15435a; background:#eef5f9; border-radius:4px; margin-block:5px; }
    h3 { display:flex; align-items:center; justify-content:space-between; font-size:.85rem; margin:.55rem 0 .3rem; }
    small,p { color:#4c6175; font-size:.72rem; font-weight:500; }
    p { margin:.55rem 0; }
    .profile-preview { display:flex; align-items:center; background:#e1f5f0; font-size:.85rem; color:#10534b; padding:.4rem; margin-bottom:.4rem; }
    .profile-preview svg { width:49%; height:54px; }
    .library-thumbnail { touch-action:none; cursor:grab; }
    .zoom { background:#f0f7fa; text-align:center; font-weight:700; font-size:.82rem; margin-top:.5rem; padding:.4rem; }
    .zoom svg { height:90px; }
    .auto { background:#e1f4ef; text-align:center; font-size:.76rem; padding:.3rem; }
    select { width:100%; margin-block:.5rem; }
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
  readonly roleKeys = ['frame','divider','sash','sliding','bead'] as const;
  readonly design = input.required<DesignV2>();
  readonly disabled = input(false);
  readonly glassDrag = output<{event:PointerEvent;mm:number}>();
  readonly changed = output<DesignV2>();
  protected readonly thicknesses = GLASS_MM;
  protected readonly catalog = signal<Catalog|null>(null);
  constructor() {
    inject(WorkshopApi).profileCatalog().subscribe({
      next: value => this.catalog.set(value ?? starter()),
      error: () => this.catalog.set(null)
    });
  }
  protected readonly active = signal(-1);
  protected readonly systems = systems;
  protected readonly systemOf = systemOf;
  protected selectSystem(id: string): void {
    if (id === 'saved') return;
    this.active.set(-1);
    const next = { ...this.design() };
    delete next.workshopSystem;
    const catalog = this.catalog();
    if (catalog && id.startsWith('shop')) {
      next.workshopSystem = snapshot(catalog,catalog.systems[Number(id.slice(4))]);
    }
    const system = systems.find(item => item.id === id);
    if (system) next.profileSystem = system.id;
    else delete next.profileSystem;
    this.changed.emit(next);
  }
  protected readonly profiles = profiles;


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
