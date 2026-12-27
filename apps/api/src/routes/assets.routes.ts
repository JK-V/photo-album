import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { db } from '../db/client.js';
import { assetDerivatives } from '../db/schema.js';
import { badRequest, HttpError } from '../lib/http-error.js';
import { MAX_UPLOAD_MB, resolveUploadFileType } from '../lib/file-types.js';
import {
  emptyTrash,
  getAssetDto,
  getAssetRow,
  listAssets,
  patchAsset,
  permanentlyDeleteAsset,
  restoreAsset,
  touchAssetAccess,
  trashAsset,
} from '../services/asset.service.js';
import {
  openAssetStream,
  type AssetStreamTarget,
} from '../services/asset-stream.service.js';
import { registerUploadedAsset } from '../services/asset-upload.service.js';
import type { DerivativeKind } from '../services/asset.types.js';

const uuidSchema = z.string().uuid();
const booleanQuery = z.enum(['true', 'false']).transform((value) => value === 'true');
const sortSchema = z.enum(['newest', 'oldest', 'largest', 'smallest', 'name', 'name_desc']);

const listQuerySchema = z.object({
  favorite: booleanQuery.optional(),
  archived: booleanQuery.optional(),
  deleted: booleanQuery.optional(),
  mediaType: z.enum(['image', 'video']).optional(),
  search: z.string().max(200).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  sort: sortSchema.default('newest'),
  limit: z.coerce.number().int().min(1).max(200).default(60),
  cursor: z.string().trim().min(1).max(1024).optional(),
});

const patchAssetSchema = z
  .object({
    isFavorite: z.boolean().optional(),
    archived: z.boolean().optional(),
    description: z.string().max(2000).nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one asset field is required.',
  });

function parseId(request: FastifyRequest): string {
  return uuidSchema.parse((request.params as { id: string }).id);
}

interface StreamHeadersOptions {
  cacheControl: string;
  downloadFilename?: string;
}

async function sendAssetStream(
  reply: FastifyReply,
  assetId: string,
  target: AssetStreamTarget,
  mimeType: string,
  rangeHeader: string | undefined,
  options: StreamHeadersOptions,
): Promise<FastifyReply> {
  await touchAssetAccess(assetId);
  const opened = await openAssetStream(target, rangeHeader);
  reply.header('Accept-Ranges', 'bytes');
  if (opened.kind === 'unsatisfiable') {
    return reply
      .code(416)
      .header('Content-Range', `bytes */${opened.totalSize}`)
      .header('Cache-Control', 'no-store')
      .send();
  }
  reply.code(opened.partial ? 206 : 200);
  reply.header('Content-Type', mimeType);
  reply.header('Content-Length', String(opened.result.contentLength));
  reply.header('Cache-Control', options.cacheControl);
  if (opened.result.contentRange) reply.header('Content-Range', opened.result.contentRange);
  if (options.downloadFilename) {
    const encoded = encodeURIComponent(options.downloadFilename);
    reply.header('Content-Disposition', `attachment; filename="${encoded}"; filename*=UTF-8''${encoded}`);
  }
  return reply.send(opened.result.stream);
}

async function streamDerivative(
  request: FastifyRequest,
  reply: FastifyReply,
  kind: DerivativeKind,
): Promise<FastifyReply> {
  const assetId = parseId(request);
  const asset = await getAssetRow(assetId);
  const [derivative] = await db
    .select()
    .from(assetDerivatives)
    .where(and(eq(assetDerivatives.assetId, assetId), eq(assetDerivatives.kind, kind)))
    .limit(1);
  if (!derivative) {
    const label = kind === 'thumbnail' ? 'Thumbnail' : 'Preview';
    throw new HttpError(
      404,
      asset.status === 'failed' && asset.processingError
        ? asset.processingError
        : `${label} is not available for this asset yet.`,
      'DERIVATIVE_NOT_READY',
    );
  }
  return sendAssetStream(
    reply,
    assetId,
    { storageLocationId: derivative.storageLocationId, storageKey: derivative.storageKey },
    derivative.mimeType,
    request.headers.range,
    { cacheControl: 'private, max-age=86400' },
  );
}

export async function assetRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/assets', async (request) => {
    const query = listQuerySchema.parse(request.query);
    if (query.from && query.to && query.from.getTime() > query.to.getTime()) {
      throw badRequest('The start date must be before the end date.', 'INVALID_DATE_RANGE');
    }
    return listAssets({
      favorite: query.favorite,
      archived: query.archived,
      deleted: query.deleted,
      mediaType: query.mediaType,
      search: query.search?.trim() ? query.search.trim() : undefined,
      from: query.from,
      to: query.to,
      sort: query.sort,
      limit: query.limit,
      cursor: query.cursor,
    });
  });

  app.post('/api/assets/trash/empty', async () => {
    return emptyTrash();
  });

  app.post('/api/assets/upload', async (request, reply) => {
    if (!request.isMultipart()) {
      throw badRequest('Uploads must use multipart/form-data with a file field.', 'INVALID_UPLOAD');
    }
    const part = await request.file();
    if (!part) {
      throw badRequest('No file was uploaded. Attach a file field.', 'NO_FILE');
    }
    if (part.fieldname && part.fieldname !== 'file') {
      throw badRequest('The uploaded file must use the "file" form field.', 'INVALID_UPLOAD_FIELD');
    }
    const resolved = resolveUploadFileType(part.filename, part.mimetype);

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lumina-upload-'));
    const tempPath = path.join(tempDir, 'upload.bin');
    try {
      const hash = createHash('sha256');
      let sizeBytes = 0;
      const meter = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          sizeBytes += chunk.length;
          hash.update(chunk);
          callback(null, chunk);
        },
      });
      try {
        await pipeline(part.file, meter, createWriteStream(tempPath, { flags: 'wx', mode: 0o600 }));
      } catch (error) {
        const statusCode = (error as { statusCode?: number }).statusCode;
        const code = (error as { code?: string }).code;
        if (statusCode === 413 || code === 'FST_REQ_FILE_TOO_LARGE') {
          throw new HttpError(
            413,
            `File exceeds the ${MAX_UPLOAD_MB} MB upload limit.`,
            'FILE_TOO_LARGE',
          );
        }
        throw error;
      }
      if (part.file.truncated) {
        throw new HttpError(413, `File exceeds the ${MAX_UPLOAD_MB} MB upload limit.`, 'FILE_TOO_LARGE');
      }
      if (sizeBytes === 0) throw badRequest('Uploaded file is empty.', 'EMPTY_FILE');

      const sha256 = hash.digest('hex');
      const result = await registerUploadedAsset({
        tempPath,
        sha256,
        sizeBytes,
        filename: resolved.filename,
        extension: resolved.extension,
        mimeType: resolved.mimeType,
        mediaType: resolved.mediaType,
      });
      reply.code(result.duplicate ? 200 : 201);
      return result;
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  app.get('/api/assets/:id', async (request) => {
    const id = parseId(request);
    return { asset: await getAssetDto(id) };
  });

  app.get('/api/assets/:id/thumbnail', async (request, reply) => {
    return streamDerivative(request, reply, 'thumbnail');
  });

  app.get('/api/assets/:id/preview', async (request, reply) => {
    return streamDerivative(request, reply, 'preview');
  });

  app.get('/api/assets/:id/original', async (request, reply) => {
    const id = parseId(request);
    const asset = await getAssetRow(id);
    const query = request.query as { download?: string };
    const download = query.download === 'true' || query.download === '1';
    return sendAssetStream(
      reply,
      id,
      { storageLocationId: asset.storageLocationId, storageKey: asset.storageKey },
      asset.mimeType,
      request.headers.range,
      {
        cacheControl: 'private, max-age=3600',
        downloadFilename: download ? asset.filename : undefined,
      },
    );
  });

  app.patch('/api/assets/:id', async (request) => {
    const id = parseId(request);
    const body = patchAssetSchema.parse(request.body);
    return { asset: await patchAsset(id, body) };
  });

  app.delete('/api/assets/:id', async (request) => {
    const id = parseId(request);
    return { asset: await trashAsset(id) };
  });

  app.post('/api/assets/:id/restore', async (request) => {
    const id = parseId(request);
    return { asset: await restoreAsset(id) };
  });

  app.delete('/api/assets/:id/permanent', async (request, reply) => {
    const id = parseId(request);
    await permanentlyDeleteAsset(id);
    return reply.code(204).send();
  });
}


