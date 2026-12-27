import path from 'node:path';
import { badRequest } from './http-error.js';
import type { MediaType } from '../services/asset.types.js';

export const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;
export const MAX_UPLOAD_MB = 500;
export const MAX_UPLOAD_FILES = 1;

interface AllowedFileType {
  mimeType: string;
  mediaType: MediaType;
  alternateMimeTypes?: string[];
}

export const ALLOWED_UPLOAD_TYPES: Record<string, AllowedFileType> = {
  jpg: { mimeType: 'image/jpeg', mediaType: 'image', alternateMimeTypes: ['image/jpg', 'image/pjpeg'] },
  jpeg: { mimeType: 'image/jpeg', mediaType: 'image', alternateMimeTypes: ['image/jpg', 'image/pjpeg'] },
  png: { mimeType: 'image/png', mediaType: 'image' },
  webp: { mimeType: 'image/webp', mediaType: 'image' },
  avif: { mimeType: 'image/avif', mediaType: 'image' },
  gif: { mimeType: 'image/gif', mediaType: 'image' },
  tif: { mimeType: 'image/tiff', mediaType: 'image' },
  tiff: { mimeType: 'image/tiff', mediaType: 'image' },
  mp4: { mimeType: 'video/mp4', mediaType: 'video', alternateMimeTypes: ['video/x-m4v'] },
  m4v: { mimeType: 'video/x-m4v', mediaType: 'video', alternateMimeTypes: ['video/mp4'] },
  mov: { mimeType: 'video/quicktime', mediaType: 'video' },
  webm: { mimeType: 'video/webm', mediaType: 'video' },
  mkv: { mimeType: 'video/x-matroska', mediaType: 'video' },
  avi: { mimeType: 'video/x-msvideo', mediaType: 'video', alternateMimeTypes: ['video/avi', 'video/msvideo'] },
  mpeg: { mimeType: 'video/mpeg', mediaType: 'video' },
  mpg: { mimeType: 'video/mpeg', mediaType: 'video' },
  '3gp': { mimeType: 'video/3gpp', mediaType: 'video' },
  ts: { mimeType: 'video/mp2t', mediaType: 'video' },
  m2ts: { mimeType: 'video/mp2t', mediaType: 'video' },
};

export const ALLOWED_IMAGE_EXTENSIONS = Object.entries(ALLOWED_UPLOAD_TYPES)
  .filter(([, value]) => value.mediaType === 'image')
  .map(([extension]) => extension);
export const ALLOWED_VIDEO_EXTENSIONS = Object.entries(ALLOWED_UPLOAD_TYPES)
  .filter(([, value]) => value.mediaType === 'video')
  .map(([extension]) => extension);

export interface ResolvedUploadType {
  filename: string;
  extension: string;
  mimeType: string;
  mediaType: MediaType;
}

export function sanitizeUploadFilename(rawFilename: string): string {
  const base = rawFilename.replace(/\\/g, '/').split('/').pop() ?? '';
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return cleaned.slice(0, 255);
}

export function resolveUploadFileType(rawFilename: string, declaredMime: string | undefined): ResolvedUploadType {
  const filename = sanitizeUploadFilename(rawFilename);
  if (!filename) throw badRequest('A file name is required.', 'INVALID_FILENAME');
  const extension = path.extname(filename).toLowerCase().replace(/^\./, '');
  const entry = ALLOWED_UPLOAD_TYPES[extension];
  if (!entry) {
    throw badRequest(
      `Unsupported file type ".${extension || 'unknown'}". Allowed images: ${Array.from(new Set(ALLOWED_IMAGE_EXTENSIONS)).join(', ')}. Allowed videos: ${Array.from(new Set(ALLOWED_VIDEO_EXTENSIONS)).join(', ')}.`,
      'UNSUPPORTED_MEDIA_TYPE',
    );
  }
  const normalizedMime = (declaredMime ?? '').split(';')[0].trim().toLowerCase();
  if (
    normalizedMime &&
    normalizedMime !== 'application/octet-stream' &&
    normalizedMime !== entry.mimeType &&
    !entry.alternateMimeTypes?.includes(normalizedMime)
  ) {
    throw badRequest(
      `File type "${normalizedMime}" does not match the .${extension} extension.`,
      'MIME_TYPE_MISMATCH',
    );
  }
  return { filename, extension, mimeType: entry.mimeType, mediaType: entry.mediaType };
}
