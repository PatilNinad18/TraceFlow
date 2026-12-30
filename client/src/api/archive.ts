import type { Repository } from "../types";
import { mutationHeaders, refreshSession, sessionVersion } from "./http";

export const MAX_ARCHIVE_BYTES = 20 * 1024 * 1024;

export function uploadArchive(
  file: File,
  onProgress: (percentage: number) => void,
): Promise<Repository> {
  const version = sessionVersion();
  const send = (retry: boolean): Promise<Repository> =>
    new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open(
        "POST",
        `/api/repositories/archive?name=${encodeURIComponent(file.name)}`,
      );
      request.setRequestHeader("Content-Type", "application/zip");
      for (const [name, value] of Object.entries(mutationHeaders()))
        request.setRequestHeader(name, value);
      request.timeout = 120_000;
      request.upload.onprogress = (event) => {
        if (event.lengthComputable)
          onProgress(Math.round((event.loaded / event.total) * 100));
      };
      request.onload = () => {
        if (sessionVersion() !== version)
          return reject(new Error("Session changed"));
        if (request.status === 401 && retry) {
          return resolve(
            refreshSession().then(() => {
              if (version !== sessionVersion())
                throw new Error("Session changed");
              return send(false);
            }),
          );
        }
        let data;
        try {
          data = JSON.parse(request.responseText);
        } catch {
          reject(new Error(`Archive upload failed (${request.status})`));
          return;
        }
        if (request.status >= 200 && request.status < 300) resolve(data.data);
        else
          reject(
            new Error(
              data.error?.message ||
                `Archive upload failed (${request.status})`,
            ),
          );
      };
      request.onerror = () =>
        reject(new Error("Network error while uploading ZIP archive"));
      request.ontimeout = () => reject(new Error("Archive upload timed out"));
      request.onabort = () => reject(new Error("Archive upload canceled"));
      request.send(file);
    });
  return send(true);
}
