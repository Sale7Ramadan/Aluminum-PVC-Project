// الهدف: إدارة كتالوج الأنظمة والقطاعات الخاص بالورشة.
// Purpose: Manage the workshop profile catalogue.
import {Component, inject, signal, HostListener} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {WorkshopApi, apiError} from './api';
import {profiles} from './drawing-editor/drawing-systems';
import {blankProfile, Catalog, CatalogProfile, roles, starter, groups, newSupply, Supply} from './profile-catalog';

@Component({selector:'workshop-profile-page', imports:[FormsModule],templateUrl:'./profile-page.html',styleUrl:'./profile-page.css'})
export class ProfilePage {
  private readonly api = inject(WorkshopApi);
  readonly data = signal<Catalog|null>(null);
  readonly message = signal('');
  readonly saving = signal(false);
  readonly paths = profiles;
  readonly roles = roles;
  readonly numbers = [['face','عرض الوجه (ملم)'],['depth','العمق (ملم)'],['wall','سماكة الجدار (ملم)'],
    ['weight','وزن المتر (كغ)'],['length','طول القضيب (م)'],['price','سعر الكيلو ($)']] as const;
  savedCount = 0;
  readonly groups = groups;
  group?:typeof groups[number];
  supply?:Supply;
  systems = false;
  index = 0;
  dirty = false;

  constructor() {
    this.api.profileCatalog().subscribe({
      next:value => {
        this.savedCount = value?.supplies?.length ?? 0;
        this.data.set(value ?? starter());
      },
      error:error => this.message.set(apiError(error))
    });
  }

  @HostListener('window:beforeunload',['$event'])
  warn(event:BeforeUnloadEvent) {
    if (this.dirty) event.preventDefault();
  }

  touch() {
    this.dirty = true;
    this.message.set('');
  }

  selectGroup(c:Catalog, group?:typeof groups[number], systems=false) {
    this.group = group;
    this.systems = systems;
    this.index = 0;
    this.supply = c.supplies?.find(item => item.kind === group?.[0]);
  }

  addSupply(c:Catalog) {
    if (!this.group) return;
    const item = newSupply(this.group);
    c.supplies ??= [];
    c.supplies.push(item);
    this.supply = item;
    this.touch();
  }

  discardNew(c:Catalog) {
    c.supplies = c.supplies?.filter(item => item !== this.supply);
    this.selectGroup(c,this.group);
    this.touch();
  }

  add(c:Catalog) {
    if (this.systems) {
      const code = c.profiles.find(p => p.active)?.code ?? '';
      this.index = c.systems.push({name:'', material:'ألمنيوم',active:true,frame:code,divider:code,sash:code,sliding:code,bead:code})-1;
    } else {
      this.index = c.profiles.push(blankProfile())-1;
    }
    this.touch();
  }

  rename(c:Catalog,p:CatalogProfile,code:string) {
    if (c.profiles.some(item => item !== p && item.code.toLowerCase() === code.trim().toLowerCase())) {
      this.message.set('الرمز مستخدم. اختر رمزاً مختلفاً.');
      return;
    }
    for (const s of c.systems) {
      for (const [key] of roles) if (s[key] === p.code && p.code) s[key] = code.trim();
    }
    p.code = code.trim();
    this.touch();
  }

  save(c:Catalog) {
    for (const item of c.supplies ?? []) {
      item.name = item.name.trim();
      item.unit = item.unit.trim();
      if (!item.name || !item.unit || (item.kind === 'glass' && !item.thickness) ||
          (item.price != null && item.price < 0)) {
        this.selectGroup(c,groups.find(g => g[0] === item.kind));
        this.supply = item;
        this.message.set('راجع الاسم ووحدة السعر والقياسات. سماكة الزجاج مطلوبة ولا تقبل الأسعار السالبة.');
        return;
      }
    }
    this.saving.set(true);
    this.api.saveProfileCatalog(c).subscribe({
      next:value => {
        const position = this.supply ? c.supplies?.indexOf(this.supply) : undefined;
        this.savedCount = value.supplies?.length ?? 0;
        this.data.set(value);
        this.supply = position == null ? undefined : value.supplies?.[position];
        this.dirty = false;
        this.saving.set(false);
        this.message.set('تم حفظ إعدادات الورشة. افتح المحرّر لاختيار المواد الجديدة.');
      },
      error:error => {this.saving.set(false);this.message.set(apiError(error));}
    });
  }
}
