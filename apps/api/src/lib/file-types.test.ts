import { describe, expect, it } from 'vitest';
import { resolveUploadFileType, sanitizeUploadFilename } from './file-types.js';

describe('upload file type validation', () => {
  it('accepts allowed extensions with matching MIME types', () => {
    expect(resolveUploadFileType('IMG_1234.JPG', 'image/jpeg')).toEqual({
      filename: 'IMG_1234.JPG',
      extension: 'jpg',
      mimeType: 'image/jpeg',
      mediaType: 'image',
    });
    expect(resolveUploadFileType('clip.mp4', 'video/mp4')).toMatchObject({
      extension: 'mp4',
      mimeType: 'video/mp4',
      mediaType: 'video',
    });
    expect(resolveUploadFileType('clip.mkv', 'application/octet-stream')).toMatchObject({
      mimeType: 'video/x-matroska',
      mediaType: 'video',
    });
    expect(resolveUploadFileType('photo.jpeg', 'image/jpg').mimeType).toBe('image/jpeg');
  });

  it('rejects unsupported, missing, or mismatched extensions', () => {
    expect(() => resolveUploadFileType('notes.txt', 'text/plain')).toThrow(/Unsupported file type/);
    expect(() => resolveUploadFileType('noextension', 'image/jpeg')).toThrow(/Unsupported file type/);
    expect(() => resolveUploadFileType('fake.jpg', 'image/png')).toThrow(/does not match/);
    expect(() => resolveUploadFileType('fake.svg', 'image/svg+xml')).toThrow(/Unsupported file type/);
    expect(() => resolveUploadFileType('fake.heic', 'image/heic')).toThrow(/Unsupported file type/);
  });

  it('strips path components and control characters from filenames', () => {
    expect(sanitizeUploadFilename('..\\..\\evil/photo.jpg')).toBe('photo.jpg');
    expect(sanitizeUploadFilename('bad\u0000name\n.jpg')).toBe('badname.jpg');
    expect(resolveUploadFileType('C:\\fakepath\\holiday.jpg', 'image/jpeg').filename).toBe('holiday.jpg');
  });
});
