import type {
  DriveVaultCategory,
  DriveVaultFile,
  KinoframeProjectBundle,
  MotionPreset,
} from '../types';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export const VAULT_ROOT_NAME = 'AvESLuTion Kinoframe';
const SUBFOLDER_NAMES: Record<DriveVaultCategory, string> = {
  projects: 'Projects',
  exports: 'Exports',
  players: 'Standalone Players',
  presets: 'Presets',
};

export interface DriveVaultFolders {
  rootId: string;
  rootWebViewLink: string;
  subfolders: Record<DriveVaultCategory, string>;
}

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Google Drive session expired. Please sign in again.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

async function driveFetch(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }
  if (!res.ok) {
    let detail = `Google Drive request failed (${res.status}).`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson.error?.message) {
        detail = errJson.error.message;
      }
    } catch {
      // ignore non-json error body
    }
    throw new Error(detail);
  }
  return res;
}

function escapeDriveQuery(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function findOrCreateFolder(
  token: string,
  name: string,
  parentId?: string
): Promise<{ id: string; webViewLink: string }> {
  const parentClause = parentId ? ` and '${escapeDriveQuery(parentId)}' in parents` : '';
  const q = `mimeType='${FOLDER_MIME}' and name='${escapeDriveQuery(name)}' and trashed=false${parentClause}`;
  const url = `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink)&spaces=drive&pageSize=1`;
  const res = await driveFetch(token, url);
  const data = (await res.json()) as { files?: Array<{ id: string; webViewLink?: string }> };

  if (data.files && data.files.length > 0) {
    const existing = data.files[0];
    return {
      id: existing.id,
      webViewLink: existing.webViewLink || `https://drive.google.com/drive/folders/${existing.id}`,
    };
  }

  const metadata: Record<string, unknown> = {
    name,
    mimeType: FOLDER_MIME,
  };
  if (parentId) {
    metadata.parents = [parentId];
  }

  const createRes = await driveFetch(token, `${DRIVE_API}/files?fields=id,webViewLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  });
  const created = (await createRes.json()) as { id: string; webViewLink?: string };
  return {
    id: created.id,
    webViewLink: created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
  };
}

export async function ensureDriveVault(token: string): Promise<DriveVaultFolders> {
  const root = await findOrCreateFolder(token, VAULT_ROOT_NAME);
  const [projects, exportsDir, players, presets] = await Promise.all([
    findOrCreateFolder(token, SUBFOLDER_NAMES.projects, root.id),
    findOrCreateFolder(token, SUBFOLDER_NAMES.exports, root.id),
    findOrCreateFolder(token, SUBFOLDER_NAMES.players, root.id),
    findOrCreateFolder(token, SUBFOLDER_NAMES.presets, root.id),
  ]);

  return {
    rootId: root.id,
    rootWebViewLink: root.webViewLink,
    subfolders: {
      projects: projects.id,
      exports: exportsDir.id,
      players: players.id,
      presets: presets.id,
    },
  };
}

export async function listDriveVaultFiles(
  token: string,
  folders: DriveVaultFolders
): Promise<DriveVaultFile[]> {
  const categories: DriveVaultCategory[] = ['projects', 'exports', 'players', 'presets'];
  const lists = await Promise.all(
    categories.map(async (category) => {
      const folderId = folders.subfolders[category];
      const q = `'${escapeDriveQuery(folderId)}' in parents and trashed=false and mimeType!='${FOLDER_MIME}'`;
      const url = `${DRIVE_API}/files?q=${encodeURIComponent(q)}&orderBy=modifiedTime desc&pageSize=40&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)`;
      const res = await driveFetch(token, url);
      const data = (await res.json()) as {
        files?: Array<{
          id: string;
          name: string;
          mimeType: string;
          size?: string;
          modifiedTime?: string;
          webViewLink?: string;
        }>;
      };
      return (data.files || []).map((file) => ({
        ...file,
        category,
      }));
    })
  );

  return lists.flat();
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  content: Blob
): { body: Blob; contentType: string } {
  const boundary = `kinoframe_boundary_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const metaPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${content.type || 'application/octet-stream'}\r\n\r\n`;
  const closing = `\r\n--${boundary}--`;
  return {
    body: new Blob([metaPart, content, closing]),
    contentType: `multipart/related; boundary=${boundary}`,
  };
}

export async function uploadDriveFile(
  token: string,
  params: {
    name: string;
    mimeType: string;
    blob: Blob;
    folderId: string;
    category: DriveVaultCategory;
    existingFileId?: string;
  }
): Promise<DriveVaultFile> {
  const typedBlob =
    params.blob.type === params.mimeType
      ? params.blob
      : new Blob([params.blob], { type: params.mimeType });

  const metadata: Record<string, unknown> = {
    name: params.name,
    mimeType: params.mimeType,
  };
  if (!params.existingFileId) {
    metadata.parents = [params.folderId];
  }

  const { body, contentType } = buildMultipartBody(metadata, typedBlob);
  const endpoint = params.existingFileId
    ? `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(params.existingFileId)}?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink`
    : `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink`;

  const res = await driveFetch(token, endpoint, {
    method: params.existingFileId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': contentType },
    body,
  });

  const saved = (await res.json()) as Omit<DriveVaultFile, 'category'>;
  return {
    ...saved,
    category: params.category,
  };
}

export async function downloadDriveFileBlob(token: string, fileId: string): Promise<Blob> {
  const url = `${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`;
  const res = await driveFetch(token, url);
  return res.blob();
}

export async function downloadDriveProjectBundle(
  token: string,
  fileId: string
): Promise<KinoframeProjectBundle> {
  const blob = await downloadDriveFileBlob(token, fileId);
  const text = await blob.text();
  const parsed = JSON.parse(text) as Partial<KinoframeProjectBundle>;
  if (!parsed || !parsed.motionSettings || !Array.isArray(parsed.assets)) {
    throw new Error('This file is not a valid AvESLuTion Kinoframe project bundle.');
  }
  return parsed as KinoframeProjectBundle;
}

export async function downloadDrivePresets(token: string, fileId: string): Promise<MotionPreset[]> {
  const blob = await downloadDriveFileBlob(token, fileId);
  const text = await blob.text();
  const parsed = JSON.parse(text) as { presets?: MotionPreset[] } | MotionPreset[];
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.presets)) return parsed.presets;
  throw new Error('Invalid presets file format in Google Drive.');
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  await driveFetch(token, `${DRIVE_API}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates a closed-loop, self-contained HTML5 Cinema Player package that embeds
 * either a rendered video (as a base64 data URI) or a high-res preview snapshot along
 * with the full Kinoframe project metadata so it can be hosted directly from Google Drive
 * or opened offline in any modern browser.
 */
export function buildStandaloneSelfHostedHtml(params: {
  title: string;
  aspectRatio: '16:9' | '9:16';
  durationLabel: string;
  resolutionLabel: string;
  mediaDataUrl: string;
  mediaKind: 'video' | 'image';
  mediaMimeType: string;
  projectSummaryJson: string;
}): string {
  const safeTitle = escapeHtml(params.title);
  const safeAspect = params.aspectRatio === '9:16' ? '9 / 16' : '16 / 9';
  const safeJson = params.projectSummaryJson.replace(/<\/script/gi, '<\\/script');

  const mediaMarkup =
    params.mediaKind === 'video'
      ? `<video controls autoplay loop playsinline src="${params.mediaDataUrl}" type="${escapeHtml(params.mediaMimeType)}"></video>`
      : `<img src="${params.mediaDataUrl}" alt="${safeTitle}" />`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="dark" />
  <title>${safeTitle} — AvESLuTion Kinoframe Self-Hosted Player</title>
  <style>
    :root { color-scheme: dark; accent-color: #f2b705; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: #0a0a0c;
      color: #f4f4f6;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      display: grid;
      place-items: center;
      padding: 24px;
    }
    main {
      width: min(100%, 1040px);
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    header {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
      border-bottom: 1px solid #222229;
      padding-bottom: 12px;
    }
    h1 { margin: 0; font-size: 1.15rem; font-weight: 600; }
    .brand { color: #60a5fa; font-weight: 600; font-size: 0.85rem; }
    .meta { color: #8e8e9b; font-size: 0.8rem; font-family: ui-monospace, monospace; }
    .stage {
      width: 100%;
      max-height: 76vh;
      aspect-ratio: ${safeAspect};
      margin: 0 auto;
      background: #000;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid #262632;
      box-shadow: 0 24px 60px rgb(0 0 0 / 55%);
    }
    .stage video, .stage img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
    }
    footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
      font-size: 0.78rem;
      color: #8e8e9b;
    }
    button {
      background: #f2b705;
      color: #0a0a0c;
      border: 0;
      border-radius: 6px;
      padding: 8px 14px;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
    }
    button:hover { background: #f7c734; }
  </style>
</head>
<body>
  <main>
    <header>
      <div>
        <div class="brand">AvESLuTion Kinoframe · Self-Hosted Standalone Package</div>
        <h1>${safeTitle}</h1>
      </div>
      <div class="meta">${escapeHtml(params.aspectRatio)} · ${escapeHtml(params.durationLabel)} · ${escapeHtml(params.resolutionLabel)}</div>
    </header>
    <div class="stage">${mediaMarkup}</div>
    <footer>
      <span>Closed-loop offline HTML5 archive generated by AvESLuTion Kinoframe.</span>
      <button type="button" id="download-project">Download Project JSON</button>
    </footer>
  </main>
  <script id="kinoframe-project-data" type="application/json">${safeJson}</script>
  <script>
    document.getElementById('download-project')?.addEventListener('click', () => {
      const raw = document.getElementById('kinoframe-project-data')?.textContent || '{}';
      const blob = new Blob([raw], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = ${JSON.stringify(params.title.replace(/[^a-z0-9_-]+/gi, '_') + '.kinoframe.json')};
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  </script>
</body>
</html>`;
}
