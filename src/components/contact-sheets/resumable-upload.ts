"use client";

/**
 * Uploads one file into a Google Cloud Storage resumable session. On a
 * network drop it asks the session how much arrived and continues from
 * there (or from 0 if the bucket's CORS hides the Range header; GCS ignores
 * bytes it already has).
 */

const MAX_TRIES = 6;

type PutResult = { done: true } | { done: false; next: number };

function put(
  url: string,
  file: File,
  start: number,
  onProgress: (sent: number) => void,
  signal: AbortSignal,
): Promise<PutResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    const body = start > 0 ? file.slice(start) : file;
    if (start > 0) {
      xhr.setRequestHeader(
        "Content-Range",
        `bytes ${start}-${file.size - 1}/${file.size}`,
      );
    }
    xhr.upload.onprogress = (event) => onProgress(start + event.loaded);
    xhr.onload = () => {
      if (xhr.status === 200 || xhr.status === 201) resolve({ done: true });
      else if (xhr.status === 308)
        resolve({ done: false, next: nextByte(xhr) });
      else reject(new UploadError(xhr.status));
    };
    xhr.onerror = () => reject(new UploadError(0));
    xhr.ontimeout = () => reject(new UploadError(0));
    signal.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    xhr.send(body);
  });
}

/** Asks the session how many bytes it holds (PUT with bytes star/size). */
function status(url: string, size: number): Promise<PutResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Range", `bytes */${size}`);
    xhr.onload = () => {
      if (xhr.status === 200 || xhr.status === 201) resolve({ done: true });
      else if (xhr.status === 308)
        resolve({ done: false, next: nextByte(xhr) });
      else reject(new UploadError(xhr.status));
    };
    xhr.onerror = () => reject(new UploadError(0));
    xhr.send();
  });
}

function nextByte(xhr: XMLHttpRequest) {
  const range = xhr.getResponseHeader("Range");
  const match = range ? /bytes=0-(\d+)/.exec(range) : null;
  return match ? Number(match[1]) + 1 : 0;
}

export class UploadError extends Error {
  constructor(readonly status: number) {
    super(status ? `Upload failed (${status})` : "Network error");
  }
}

export async function resumableUpload(
  url: string,
  file: File,
  onProgress: (sent: number) => void,
  signal: AbortSignal,
) {
  let start = 0;
  for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
    try {
      const result = await put(url, file, start, onProgress, signal);
      if (result.done) return;
      start = result.next;
    } catch (error) {
      if (signal.aborted) throw error;
      // 4xx other than 408/429 means the session is gone: don't retry.
      if (
        error instanceof UploadError &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 408 &&
        error.status !== 429
      ) {
        throw error;
      }
      if (attempt === MAX_TRIES) throw error;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)));
      try {
        const current = await status(url, file.size);
        if (current.done) return;
        start = current.next;
      } catch {
        start = 0;
      }
    }
  }
}

/** Runs tasks with at most `limit` at a time. */
export async function runPool<T>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<void>,
) {
  let index = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (index < items.length) {
        const item = items[index++];
        await task(item);
      }
    },
  );
  await Promise.all(workers);
}
