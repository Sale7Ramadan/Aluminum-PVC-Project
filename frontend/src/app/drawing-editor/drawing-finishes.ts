// الهدف: حفظ مواصفات الإطار والقاطع والخانة والدرفة مع العنصر نفسه.
// Purpose: Attach workshop selections to their owning frame, divider, leaf or panel.
import { ChangeDetectionStrategy, Component, computed, inject, signal, input, linkedSignal, output } from '@angular/core';
import { profiles as slots, systemOf } from './drawing-systems';
import { WorkshopApi } from '../api';
import { groups, type Supply } from '../profile-catalog';
import type { Material } from '../models';
import { GLASS_MM, type DesignV2, type Finish, type Section } from '../../drawing-engine/model/design-v2';
import { dividersIn, findSection, replaceSection } from '../../drawing-engine/model/section-tree';
import type { DrawingSelection } from './drawing-selection';

import { panelsOf, updatePanels } from './drawing-finish-edit';
@Component({
  selector: 'workshop-finishes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (simpleGlass()) {
      <fieldset class="glass-strip" data-drawing-edit [disabled]="disabled()">
        <legend>سماكة كل ألواح الخانة بالملم</legend>
        @for (item of glassItems(); track item.name) {
          <button type="button" (click)="chooseGlass(item)" [attr.aria-pressed]="finish().glassRef===item.name">
            <i [style.background]="item.color"></i>{{item.name}} · {{item.thickness}} ملم
          </button>
        }
        @for (mm of sizes; track mm) {
          <button type="button" [attr.aria-pressed]="commonGlass() === mm" (click)="patch({glass:mm,glassRef:undefined,tint:undefined})">
            <svg viewBox="0 0 30 28" width="30" height="28" aria-hidden="true"><path d="M3 8L18 2V20L3 26Z" fill="#a6dfff" stroke="#28577a"/><path [attr.d]="'M18 2h'+(2+mm/5)+'v18H18Z'" fill="#467a92"/></svg>
            {{ mm }}
          </button>
        }
        <button type="button" (click)="patch({glass:undefined,glassRef:undefined,tint:undefined})">تلقائي</button>
      </fieldset>
    } @else if (target(); as part) {
      @for (id of [part.id]; track id) {

      <fieldset [disabled]="disabled()" data-drawing-edit>

        @if (panels().length) {
          <select #panel class="select" aria-label="العنصر" (change)="panelId.set(panel.value)" [value]="panelId()">
            <option value="">الخانة كاملة</option>
            @for (item of panels(); track item.id) {
              <option [value]="item.id">{{ item.kind === 'fixed' ? 'لوح' : 'درفة' }} {{ $index + 1 }}</option>
            }
          </select>
        }
        @for (role of (part.kind === 'section' ? ['profile','bead'] : ['profile']); track role) {
          @let bead = role === 'bead';
          @let chosen = bead ? finish().bead : finish().profile;
          @let current = chosen ?? (bead ? defaults().bead : defaults().face);
          <details class="picker">
            <summary>
              @if (current) {
                <svg viewBox="0 0 60 40"><path [attr.d]="slots[current-1]"/></svg>
              }
              {{ bead ? 'حلية الزجاج' : part.kind === 'frame' ? 'قطاع الإطار' : part.kind === 'divider' ? 'قطاع القاطع' : 'قطاع الخانة' }}
              {{ current }} · تغيير
            </summary>
            <button type="button" class="reset" [disabled]="!chosen" (click)="patch(bead ? {bead:undefined} : {profile:undefined})">تلقائي حسب النظام</button>
            <div class="choices">
              @for (path of slots; track path) {
                <button type="button" [attr.aria-pressed]="current === $index+1" [attr.aria-label]="(bead ? 'حلية ' : 'قطاع ') + ($index+1)"
                  (click)="patch(bead ? {bead:$index+1} : {profile:$index+1})">
                  <svg viewBox="0 0 60 40"><path [attr.d]="path"/></svg>{{ $index+1 }}
                </button>
              }
            </div>
          </details>
        }
        <details><summary>اللون والمواد والإضافات</summary>
        @if (stockError()) { <p role="alert">تعذر تحميل إعدادات الورشة.</p> }
        @if (part.kind === 'section' && glassItems().length) {
          <strong>زجاج الورشة</strong>
          @for (item of glassItems(); track item.name) {
            <button class="stock" type="button" (click)="chooseGlass(item)" [attr.aria-pressed]="finish().glassRef===item.name">
              <i [style.background]="item.color"></i>{{item.name}} · {{item.thickness}} ملم
            </button>
          }
        }
        @for (item of finishes(); track item.name) {
          <button type="button" class="stock" (click)="patch({colour:item.color!,finishName:item.name})"
            [attr.aria-pressed]="finish().finishName===item.name"><i [style.background]="item.color"></i>{{item.name}}</button>
        }
        @if (extras().length || finish().extras?.length) {
          <strong>إضافات العنصر</strong>
          @for (label of extras(); track label) {
            <label><input type="checkbox" [checked]="finish().extras?.includes(label)" (change)="toggleExtra(label)"/> {{label}}</label>
          }
          @for (label of finish().extras; track label) {
            @if (!extras().includes(label)) {
              <button type="button" (click)="toggleExtra(label)">إزالة {{label}}</button>
            }
          }
        }
        @if (catalog().length) {
          <label>قطاع من مواد الورشة
            <select class="select" #stock [value]="finish().code ?? ''" (change)="patch({code:stock.value})">
              <option value="">اختيار يدوي</option>
              @for (m of catalog(); track m.id) {
                @if (m.category === 'profile') { <option [value]="reference(m)">{{ m.name }}</option> }
              }
            </select>
          </label>
        }
        <label>رمز القطاع<input #code class="input" list="workshop-profiles" maxlength="48" [value]="finish().code ?? ''"
          placeholder="من كتالوج الورشة" (change)="patch({code:code.value.trim()})"/></label>
        <datalist id="workshop-profiles">
          @for (entry of profiles; track entry) { <option [value]="entry"></option> }
        </datalist>
        <label>لون القطاع<select #colour class="select" [value]="finish().colour ?? ''" (change)="patch({colour:colour.value,finishName:undefined})">
          @if (finish().finishName) { <option selected [value]="finish().colour">{{finish().finishName}}</option> }<option value="">افتراضي</option><option>أبيض</option><option>فضي</option><option>أسود</option><option>برونزي</option><option>خشبي</option>
        </select></label>
        @if (part.kind === 'section') {
          <label>زجاج من مواد الورشة
            <select class="select" #sheet [value]="finish().glassRef ?? ''" (change)="patch({glassRef:sheet.value,tint:undefined,glass:undefined})">
              <option value="">غير محدد</option>
              @if (finish().glassRef) { <option selected [value]="finish().glassRef">{{finish().glassRef}}</option> }
              @for (m of catalog(); track m.id) {
                @if (m.category === 'glass' && reference(m) !== finish().glassRef) { <option [value]="reference(m)">{{ m.name }}</option> }
              }
            </select>
          </label>
          <label>الزجاج (ملم)<select #glass class="select" [value]="finish().glass ?? ''" (change)="patch({glass:+glass.value || undefined,glassRef:undefined})">
            <option value="">افتراضي</option>
            @if (customThickness()) { <option selected [value]="finish().glass">{{finish().glass}}</option> }
            @for (mm of sizes; track mm) { <option [selected]="finish().glass === mm" [value]="mm">{{ mm }}</option> }
          </select></label>
          <label>لون الزجاج<select #tint class="select" [value]="finish().tint ?? ''" (change)="patch({tint:tint.value,glassRef:undefined})">
            @if (finish().tint?.startsWith("#")) { <option selected [value]="finish().tint">لون الورشة</option> }<option value="">افتراضي</option><option>شفاف</option><option>أزرق</option><option>دخاني</option><option>أخضر</option><option>مصنفر</option>
          </select></label>
          @if (!panelId()) {
            <label><input #mesh type="checkbox" [checked]="finish().mesh" (change)="patch({mesh:mesh.checked})"/> شبك ناموس</label>
            <label><input #shutter type="checkbox" [checked]="finish().shutter" (change)="patch({shutter:shutter.checked})"/> رول شتر</label>
          } @else if (panelType() !== 'fixed') {
            <label>المقبض<select #handle class="select" [value]="finish().handle ?? ''" (change)="patch({handle:handle.value})">
              <option value="">افتراضي</option><option>عادي</option><option>بقفل</option><option>غاطس</option><option>مزدوج</option>
            </select></label>
          }
        }
        </details>
      </fieldset>
      }
    }
  `,
  styles: `
    .stock { display:flex;gap:.4rem;width:100%;align-items:center;margin-block:.3rem;overflow-wrap:anywhere;min-height:40px }
    i { display:inline-block;min-width:24px;height:24px;border:1px solid #8ba2b5;border-radius:4px;margin-inline-end:.3rem }
    .glass-strip { display:flex; align-items:center; flex-wrap:wrap; gap:.4rem; margin:.5rem; }
    .glass-strip button { display:flex; align-items:center; min-height:44px; }
    .choices { display:grid;grid-template-columns:repeat(3,1fr);gap:4px; }
    button { border:1px solid #b4cbd5; border-radius:5px; padding:4px; cursor:pointer; color:#17354a; }
    button[aria-pressed=true] { background:#c2f3df; border-color:#006957; }
    .reset { width:100%; margin-bottom:.4rem; font-size:.8rem; }
    .picker svg { width:100%; height:34px; fill:#c9e6ec; fill-rule:evenodd; stroke:#163d52; stroke-width:2; }
    summary svg { display:block; height:53px !important; }
    summary { cursor:pointer; padding:.65rem; background:#edf5fa; font-weight:700; font-size:.82rem; color:#193c51; margin-block:.5rem; border-radius:.35rem; }
    fieldset { margin-bottom: .8rem; padding: .65rem; border: 1px solid var(--rule); border-radius: .5rem; min-width:0; }
    legend { font-weight:700; }
    label,legend { font-size:.81rem; }
    label { display:block; margin-block:.3rem; }
    select,.input { width:100%; height:2.35rem; }
  `,
})
export class DrawingFinishes {
  readonly simpleGlass = input(false);
  readonly design = input.required<DesignV2>();
  readonly selection = input<DrawingSelection | null>(null);
  readonly disabled = input(false);
  readonly changed = output<DesignV2>();
  protected readonly catalog = signal<Material[]>([]);

  private readonly api = inject(WorkshopApi);
  protected readonly stock = signal<Supply[]>([]);
  protected readonly stockError = signal(false);
  protected readonly glassItems = computed(() => this.stock().filter(s => s.kind === 'glass'));
  protected readonly finishes = computed(() => this.stock().filter(s => s.kind === 'finish'));
  protected readonly customThickness = computed(() => {
    const mm = this.finish().glass;
    return mm && !this.sizes.some(n => n === mm);
  });
  protected readonly extras = computed(() => this.stock()
    .filter(s => s.kind !== 'glass' && s.kind !== 'finish')
    .map(s => groups.find(g => g[0] === s.kind)![1] + ' · ' + s.name));

  protected chooseGlass(item:Supply) {
    this.patch({glassRef:item.name,glass:item.thickness!,tint:item.color!});
  }

  protected toggleExtra(label:string) {
    const values = new Set(this.finish().extras);
    if (values.has(label)) values.delete(label);
    else if (values.size < 64) values.add(label);
    else {
      window.alert('الحد الأقصى 64 إضافة لكل عنصر.');
      return;
    }
    this.patch({extras:values.size ? [...values] : undefined});
  }

  ngOnInit(): void {
    this.api.profileCatalog().subscribe({
      next: catalog => this.stock.set(catalog?.supplies?.filter(s => s.active) ?? []),
      error: () => this.stockError.set(true)
    });
    if (this.simpleGlass()) return;
    this.api.materials().subscribe({
      next: rows => this.catalog.set(rows.filter(row => row.isActive)),
      error: () => this.catalog.set([]),
    });
  }

  protected reference(material: Material): string {
    return ('#' + material.id + ' · ' + material.name).slice(0, 48);
  }

  protected readonly slots = slots;
  protected readonly defaults = computed(() => {
    const system = systemOf(this.design());
    const kind = this.target()?.kind;
    const leaf = this.leaf();
    const inherited = this.panelId() ? leaf?.finish : undefined;
    const sash = leaf?.assembly?.kind === 'sliding' ? system?.sliding : system?.sash;
    const face = kind === 'frame' ? system?.frame : kind === 'divider' ? system?.divider : inherited?.profile ?? sash;
    return {face, bead: inherited?.bead ?? system?.bead};
  });
  protected readonly sizes = GLASS_MM;
  protected readonly profiles = ['1500','1502','1504','1505','1506','1507','1508','1509','1511','1512'];
  protected readonly target = computed(() => {
    const selected = this.selection();
    if (selected?.kind === 'section' && findSection(this.design().root, selected.id)?.section.kind !== 'leaf') return null;
    return selected;
  });
  protected readonly leaf = computed(() => {
    const selected = this.target();
    if (selected?.kind !== 'section') return null;
    const section = findSection(this.design().root, selected.id)?.section;
    return section?.kind === 'leaf' ? section : null;
  });
  protected readonly panels = computed(() => panelsOf(this.leaf()?.assembly ?? null));
  protected readonly panelId = linkedSignal(() => {
    this.selection();

    return '';
  });
  protected readonly panelType = computed(() => this.panels().find(p => p.id === this.panelId())?.kind);
  protected readonly finish = computed<Finish>(() => {
    const part = this.target();
    if (part?.kind === 'frame') return this.design().finish ?? {};
    if (part?.kind === 'divider') return [...dividersIn(this.design().root)].find(d => d.id === part.id)?.finish ?? {};
    if (this.panelId()) return this.panels().find(p => p.id === this.panelId())?.finish ?? {};
    return this.leaf()?.finish ?? {};
  });

  protected readonly commonGlass = computed(() => {
    const values = this.panels().map(panel => panel.finish?.glass ?? this.leaf()?.finish?.glass ?? this.design().glassMm);
    return values.every(value => value === values[0]) ? values[0] : undefined;
  });

  protected patch(change: Finish): void {
    const part = this.target();
    if (!part) return;
    const design = this.design();
    const finish = Object.fromEntries(Object.entries({ ...this.finish(), ...change }).filter(([,value]) => !!value));
    if (part.kind === 'frame') {
      this.changed.emit({ ...design, finish });
      return;
    }
    if (part.kind === 'divider') {
      function visit(section: Section): Section {
        if (section.kind === 'leaf') return section;
        return { ...section, children: section.children.map(visit),
          dividers: section.dividers.map(bar => bar.id === part?.id ? { ...bar, finish } : bar) };
      }
      this.changed.emit({ ...design, root: visit(design.root) });
      return;
    }
    const leaf = this.leaf();
    if (!leaf) return;
    if (this.simpleGlass() && leaf.assembly) {
      const overrides = new Map<string, Finish>();
      for (const panel of this.panels()) {
        if (!panel.finish) continue;
        const {glass,glassRef,tint, ...rest} = panel.finish;
        overrides.set(panel.id, rest);
      }
      const assembly = updatePanels(leaf.assembly, overrides);
      this.changed.emit({ ...design, root: replaceSection(design.root, { ...leaf, assembly, finish }) });
      return;
    }
    const next = leaf.assembly && this.panelId()
      ? { ...leaf, assembly: updatePanels(leaf.assembly, new Map([[this.panelId(), finish]])) }
      : { ...leaf, finish };
    this.changed.emit({ ...design, root: replaceSection(design.root, next) });
  }
}
