import { TIME_CONFIG } from '../time/TimeConfig';
import {
  MANUAL_SAVE_SLOT_IDS,
  SaveFileData,
  SaveSlotId,
  SaveSlotSummary,
} from './SaveTypes';
import { validateSaveFile } from './SaveValidator';

const DB_NAME = 'ilha-sobrevivencia-saves-db';
const DB_VERSION = 1;
const STORE_NAME = 'save_slots';

interface StoredRecord {
  slotId: SaveSlotId;
  data: SaveFileData;
}

export type SaveStorageResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

const SLOT_LABELS: Record<SaveSlotId, string> = {
  'slot-1': 'Espaço 1',
  'slot-2': 'Espaço 2',
  'slot-3': 'Espaço 3',
  autosave: 'Salvamento automático (ao acordar)',
};

function formatClockMinutes(minuteOfDay: number): string {
  const total = Math.floor(minuteOfDay) % TIME_CONFIG.minutesPerDay;
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function buildSummary(
  slotId: SaveSlotId,
  rawRecord: unknown
): SaveSlotSummary {
  const isAutosave = slotId === 'autosave';
  const label = SLOT_LABELS[slotId];

  if (!rawRecord || typeof rawRecord !== 'object' || !('data' in rawRecord)) {
    return {
      slotId,
      label,
      isAutosave,
      occupied: false,
    };
  }

  const validation = validateSaveFile(
    (rawRecord as { data: unknown }).data
  );
  if (!validation.ok) {
    return {
      slotId,
      label,
      isAutosave,
      occupied: true,
      corrupted: true,
    };
  }

  const data = validation.data;
  const player = data.characters.find((c) => c.id === 'player');
  return {
    slotId,
    label,
    isAutosave,
    occupied: true,
    savedAt: data.savedAt,
    day: data.clock.day,
    formattedTime: formatClockMinutes(data.clock.minuteOfDay),
    playerHealth: player ? Math.round(player.needs.health) : undefined,
    version: data.version,
    corrupted: false,
  };
}

function openSaveDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB indisponível neste navegador.'));
      return;
    }

    let request: IDBOpenDBRequest;
    try {
      request = window.indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      reject(
        err instanceof Error
          ? err
          : new Error('Não foi possível abrir o IndexedDB.')
      );
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'slotId' });
      }
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      reject(
        request.error ?? new Error('Erro ao abrir o banco IndexedDB.')
      );
    };

    request.onblocked = () => {
      reject(new Error('Banco IndexedDB bloqueado em outra aba.'));
    };
  });
}

function describeStorageError(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === 'QuotaExceededError') {
      return 'Espaço de armazenamento insuficiente no navegador.';
    }
    return err.message || err.name;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'Erro desconhecido ao acessar IndexedDB.';
}

/**
 * Browser-local IndexedDB persistence across 3 manual slots + 1 separate autosave slot.
 * Always reports explicit failure if IndexedDB is blocked, unavailable, or aborted.
 */
export class SaveStorage {
  public async listSlots(): Promise<SaveStorageResult<SaveSlotSummary[]>> {
    let db: IDBDatabase | null = null;
    try {
      db = await openSaveDatabase();
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const allRecords = await new Promise<unknown[]>((resolve, reject) => {
        const req = store.getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () =>
          reject(req.error ?? new Error('Falha ao ler espaços salvos.'));
        tx.onabort = () =>
          reject(tx.error ?? new Error('Leitura do IndexedDB cancelada.'));
      });

      const bySlot = new Map<string, unknown>();
      for (const rec of allRecords) {
        if (rec && typeof rec === 'object' && 'slotId' in rec) {
          bySlot.set(String((rec as { slotId: unknown }).slotId), rec);
        }
      }

      const orderedIds: SaveSlotId[] = [...MANUAL_SAVE_SLOT_IDS, 'autosave'];
      const summaries = orderedIds.map((id) =>
        buildSummary(id, bySlot.get(id))
      );
      return { ok: true, value: summaries };
    } catch (err) {
      return { ok: false, error: describeStorageError(err) };
    } finally {
      db?.close();
    }
  }

  public async saveToSlot(
    slotId: SaveSlotId,
    data: SaveFileData
  ): Promise<SaveStorageResult<SaveSlotSummary>> {
    let db: IDBDatabase | null = null;
    try {
      db = await openSaveDatabase();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: StoredRecord = { slotId, data };

      await new Promise<void>((resolve, reject) => {
        const req = store.put(record);
        req.onerror = () =>
          reject(req.error ?? new Error('Erro ao gravar salvamento.'));
        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(tx.error ?? new Error('Erro na transação de salvamento.'));
        tx.onabort = () =>
          reject(tx.error ?? new Error('Transação de salvamento abortada.'));
      });

      return { ok: true, value: buildSummary(slotId, record) };
    } catch (err) {
      return { ok: false, error: describeStorageError(err) };
    } finally {
      db?.close();
    }
  }

  public async loadFromSlot(
    slotId: SaveSlotId
  ): Promise<SaveStorageResult<SaveFileData>> {
    let db: IDBDatabase | null = null;
    try {
      db = await openSaveDatabase();
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);

      const record = await new Promise<unknown>((resolve, reject) => {
        const req = store.get(slotId);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () =>
          reject(req.error ?? new Error('Erro ao ler salvamento.'));
        tx.onabort = () =>
          reject(tx.error ?? new Error('Leitura do salvamento abortada.'));
      });

      if (!record || typeof record !== 'object' || !('data' in record)) {
        return { ok: false, error: 'Espaço de salvamento vazio.' };
      }

      const validation = validateSaveFile((record as { data: unknown }).data);
      if (!validation.ok) {
        return {
          ok: false,
          error: `Salvamento corrompido ou incompatível: ${validation.error}`,
        };
      }

      return { ok: true, value: validation.data };
    } catch (err) {
      return { ok: false, error: describeStorageError(err) };
    } finally {
      db?.close();
    }
  }

  public async deleteSlot(slotId: SaveSlotId): Promise<SaveStorageResult<void>> {
    let db: IDBDatabase | null = null;
    try {
      db = await openSaveDatabase();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);

      await new Promise<void>((resolve, reject) => {
        const req = store.delete(slotId);
        req.onerror = () =>
          reject(req.error ?? new Error('Erro ao apagar salvamento.'));
        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(tx.error ?? new Error('Erro ao confirmar exclusão.'));
        tx.onabort = () =>
          reject(tx.error ?? new Error('Exclusão cancelada no IndexedDB.'));
      });

      return { ok: true, value: undefined };
    } catch (err) {
      return { ok: false, error: describeStorageError(err) };
    } finally {
      db?.close();
    }
  }
}
