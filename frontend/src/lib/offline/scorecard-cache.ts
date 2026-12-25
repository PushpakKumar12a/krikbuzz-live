import { z } from "zod";
import { matchSchema, type Match } from "@/features/matches/data";
import type { Scorecard } from "@/features/scorecard/scorecard";
import { ball as ballSchema, type Ball } from "@/lib/realtime/balls";

const DB_NAME = "krikbuzz-offline";
const DB_VERSION = 1;
const STORE_NAME = "matches";

const cachedRecordSchema = z.object({
  matchId: z.string().min(1),
  match: matchSchema,
  ball: ballSchema,
  card: z.custom<Scorecard>(value => {
    if (!value || typeof value !== "object") return false;
    const candidate = value as Record<string, unknown>;
    return (
      Array.isArray(candidate.teams) &&
      Array.isArray(candidate.innings) &&
      !!candidate.names &&
      typeof candidate.names === "object"
    );
  }).nullable(),
  savedAt: z.number().finite().positive(),
});

export interface CachedMatchEntry {
  matchId: string;
  match: Match;
  ball: Ball;
  card: Scorecard | null;
  savedAt: number;
}

export function validateCachedMatch(raw: unknown): CachedMatchEntry | null {
  const parsed = cachedRecordSchema.safeParse(raw);
  if (!parsed.success) return null;
  if (parsed.data.match.id !== parsed.data.matchId || parsed.data.ball.match_id !== parsed.data.matchId) {
    return null;
  }
  return parsed.data;
}

export function formatLastUpdated(savedAt: number, now = Date.now()): string {
  const elapsedSeconds = Math.max(0, Math.floor((now - savedAt) / 1000));
  if (elapsedSeconds < 45) return "just now";
  const elapsedMinutes = Math.floor(elapsedSeconds / 60);
  if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`;
  return new Date(savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return Promise.resolve(null);
  return new Promise(resolve => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "matchId" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveCachedMatch(entry: CachedMatchEntry): Promise<void> {
  const db = await openDatabase();
  if (!db) return;
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadCachedMatch(matchId: string): Promise<CachedMatchEntry | null> {
  const db = await openDatabase();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).get(matchId);
      request.onsuccess = () => {
        db.close();
        resolve(validateCachedMatch(request.result));
      };
      request.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function clearCachedMatches(): Promise<void> {
  const db = await openDatabase();
  if (!db) return;
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
