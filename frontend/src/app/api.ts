import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  Customer, CustomerInput, Item, ItemInput, Material, MaterialInput, Payment,
  PaymentInput, Project, ProjectDetails, ProjectInput,
} from './models';

@Injectable({ providedIn: 'root' })
export class WorkshopApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api';

  customers() { return this.http.get<Customer[]>(this.base + '/customers'); }
  saveCustomer(body: CustomerInput, id?: number) {
    const url = this.base + '/customers';
    return id ? this.http.put<Customer>(url + '/' + id, body) : this.http.post<Customer>(url, body);
  }

  materials() { return this.http.get<Material[]>(this.base + '/materials'); }
  saveMaterial(body: MaterialInput, id?: number) {
    const url = this.base + '/materials';
    return id ? this.http.put<Material>(url + '/' + id, body) : this.http.post<Material>(url, body);
  }
  setMaterialActive(id: number, isActive: boolean) {
    return this.http.patch<Material>(this.base + '/materials/' + id + '/status', { isActive });
  }

  projects() { return this.http.get<Project[]>(this.base + '/projects'); }
  project(id: number) { return this.http.get<ProjectDetails>(this.projectUrl(id)); }
  saveProject(body: ProjectInput, id?: number) {
    return id
      ? this.http.put<ProjectDetails>(this.projectUrl(id), body)
      : this.http.post<ProjectDetails>(this.base + '/projects', body);
  }

  previewItem(projectId: number, body: ItemInput, id?: number) {
    return this.http.post<Item>(this.itemUrl(projectId, id) + '/preview', body);
  }
  saveItem(projectId: number, body: ItemInput, id?: number) {
    const url = this.itemUrl(projectId, id);
    return id ? this.http.put<Item>(url, body) : this.http.post<Item>(url, body);
  }
  deleteItem(projectId: number, id: number) {
    return this.http.delete<void>(this.itemUrl(projectId, id));
  }

  savePayment(projectId: number, body: PaymentInput, id?: number) {
    const url = this.projectUrl(projectId) + '/payments';
    return id ? this.http.put<Payment>(url + '/' + id, body) : this.http.post<Payment>(url, body);
  }
  deletePayment(projectId: number, id: number) {
    return this.http.delete<void>(this.projectUrl(projectId) + '/payments/' + id);
  }

  private projectUrl(id: number) { return this.base + '/projects/' + id; }
  private itemUrl(projectId: number, id?: number) {
    return this.projectUrl(projectId) + '/items' + (id ? '/' + id : '');
  }
}

export function apiError(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.error?.detail) return error.error.detail;
    if (error.error?.errors) {
      return 'راجع الحقول المطلوبة والقيم الرقمية ثم حاول مجدداً.';
    }
    if (error.status === 404 || (error.status === 200 && typeof error.error?.text === 'string')) {
      return 'مسار خدمة الورشة غير متاح. افتح الواجهة من العنوان الموضّح في دليل التشغيل.';
    }
    if (error.status === 0 || error.status === 502 || error.status === 503 || error.status === 504) {
      return 'تعذّر الاتصال بالخادم. تأكّد من تشغيل الخدمة ثم حاول مجدداً.';
    }
  }
  return 'تعذّر إتمام العملية. حاول مجدداً.';
}
