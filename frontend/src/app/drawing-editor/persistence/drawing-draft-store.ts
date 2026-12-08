// الهدف: تخزين لقطات مسودات الرسم في IndexedDB مع منع الكتابة فوق تعديل تبويب آخر.
// Purpose: Store drawing draft snapshots in IndexedDB and prevent overwriting another tab's edits.

import type { DesignV2 } from '../../../drawing-engine/model/design-v2';
import { writeDesignV2 } from '../../../drawing-engine/serialization/layout-codec';

export interface DrawingDraftKey {
  readonly projectId: number;
  readonly draftId: string;
}

export interface DrawingDraftSummary extends DrawingDraftKey {
  readonly itemId: number | null;
  readonly updatedAt: number;
  readonly uploaded?: boolean;
}

interface DrawingDraftRecord extends DrawingDraftSummary {
  readonly revision: number;
  readonly designJson: string;
  readonly serverRevision?: number;
}

const databaseName = 'workshop-drawing-drafts';
const storeName = 'drafts';

export class DrawingDraftConflict extends Error {}

export function createDrawingDraftId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function isDrawingDraftId(id: string): boolean {
  return /^(?:item-[1-9]\d*|[0-9a-f]{32})$/.test(id);
}

export function readDrawingDraft({ projectId, draftId }: DrawingDraftKey): Promise<DrawingDraftRecord | undefined> {
  return read(store => store.get([projectId, draftId]));
}

export async function listDrawingDrafts(projectId: number): Promise<DrawingDraftSummary[]> {
  const records = await read<DrawingDraftRecord[]>(store => store.index('projectId').getAll(projectId));
  return records.sort((a, b) => b.updatedAt - a.updatedAt)
    .map(({ draftId, itemId, updatedAt, uploaded }) => ({ projectId, draftId, itemId, updatedAt, uploaded }));
}

export async function writeDrawingDraft(
  key: DrawingDraftKey, itemId: number | null, expectedRevision: number, design: DesignV2, serverRevision?: number,
): Promise<number> {
  const designJson = writeDesignV2(design);
  const db = await openDatabase();
  const revision = expectedRevision + 1;
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(storeName, 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.get([key.projectId, key.draftId]);
      let conflict = false;
      request.onsuccess = () => {
        const existing: DrawingDraftRecord | undefined = request.result;
        if ((existing?.revision ?? 0) !== expectedRevision) {
          conflict = true;
          transaction.abort();
          return;
        }
        const record: DrawingDraftRecord = { ...key, itemId, revision, designJson, serverRevision, updatedAt: Date.now() };
        store.put(record);
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(conflict ? new DrawingDraftConflict() : transaction.error);
    });
    return revision;
  } finally {
    db.close();
  }
}

export async function markDrawingDraftUploaded(key: DrawingDraftKey, revision: number): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(storeName, 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.get([key.projectId, key.draftId]);
      request.onsuccess = () => {
        const current: DrawingDraftRecord | undefined = request.result;
        if (current?.revision === revision) {
          store.put({ ...current, uploaded: true });
        }
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export function sameDrawingDesign(left: DesignV2, right: DesignV2): boolean {
  const ordered = (_key: string, value: unknown): unknown => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.fromEntries(Object.entries(value).sort(([leftKey], [rightKey]) => leftKey.localeCompare(rightKey)));
    }
    return value;
  };
  return JSON.stringify(left, ordered) === JSON.stringify(right, ordered);
}

async function read<T>(query: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(storeName);
      const request = query(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(storeName, { keyPath: ['projectId', 'draftId'] });
      store.createIndex('projectId', 'projectId');
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Drawing draft database is blocked by another connection.'));
    };
  });
}
