// XMLHttpRequest with progress events (3 Dec 2026). The rest of the game uses fetch(); this one helper uses
// XHR because XHR reports download progress as simple events (onprogress, onload, onerror), which fetch
// does not offer as directly. It downloads several files, reports one overall fraction (0..1) and hands
// back in-memory blob URLs, so the files then play instantly. The caller must revoke the URLs when done.

/** Downloads every URL, calling onProgress(0..1) as bytes arrive. Resolves with blob URLs in the same order. */
export function preloadWithProgress(urls: string[], onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<string[]> {
  const fractions = urls.map(() => 0);
  const report = () => onProgress(fractions.reduce((sum, f) => sum + f, 0) / Math.max(1, urls.length));
  const requests: XMLHttpRequest[] = [];

  const one = (url: string, index: number) =>
    new Promise<string>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      requests.push(xhr);
      xhr.open('GET', url);
      xhr.responseType = 'blob';
      xhr.timeout = 60_000;
      xhr.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          fractions[index] = event.loaded / event.total;
          report();
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          fractions[index] = 1;
          report();
          resolve(URL.createObjectURL(xhr.response as Blob));
        } else reject(new Error(`HTTP ${xhr.status} for ${url}`));
      };
      xhr.onerror = () => reject(new Error(`Network error for ${url}`));
      xhr.ontimeout = () => reject(new Error(`Timed out: ${url}`));
      xhr.onabort = () => reject(new DOMException('Aborted', 'AbortError'));
      xhr.send();
    });

  signal?.addEventListener('abort', () => requests.forEach((xhr) => xhr.abort()), { once: true });
  report();
  return Promise.all(urls.map(one)).catch((error: unknown) => {
    requests.forEach((xhr) => xhr.abort()); // one failed: stop the others too
    throw error;
  });
}
