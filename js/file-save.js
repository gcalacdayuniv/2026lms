// js/file-save.js
// Fetch a file the Worker returns as { name, mimeType, base64 } (message-file, announcement-file) and save it as a download.
import { apiFetch } from './globals.js';

export const saveFromApi = async (endpointWithQuery, fallbackName) => {
    const d = await apiFetch(endpointWithQuery);
    const bin = atob(d.base64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: d.mimeType || 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url; a.download = fallbackName || d.name || 'file';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
};
