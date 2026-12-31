// الهدف: إدارة كتالوج الأنظمة والقطاعات الخاص بالورشة.
// Purpose: Manage the workshop profile catalogue.
import {Component, inject, signal, HostListener} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {WorkshopApi, apiError} from './api';
import {profiles} from './drawing-editor/drawing-systems';
import {blankProfile, Catalog, CatalogProfile, roles, starter} from './profile-catalog';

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
  systems = false;
  index = 0;
  dirty = false;

  constructor() {
    this.api.profileCatalog().subscribe({
      next:value => this.data.set(value ?? starter()),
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
    this.saving.set(true);
    this.api.saveProfileCatalog(c).subscribe({
      next:value => {
        this.data.set(value);
        this.dirty = false;
        this.saving.set(false);
        this.message.set('تم الحفظ. اختر النظام في المحرّر لتطبيقه على الرسم.');
      },
      error:error => {this.saving.set(false);this.message.set(apiError(error));}
    });
  }
}
