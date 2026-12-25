import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  createStorageLocation,
  deleteStorageLocation,
  getStorageLocationRow,
  listStorageLocations,
  serializeStorageLocation,
  setPrimaryStorageLocation,
  testConnection,
  testSavedStorageLocation,
  updateStorageLocation,
  type LocationWriteInput,
  type S3ConfigInput,
} from '../services/storage.service.js';

const uuidSchema = z.string().uuid();

export const tierSchema = z.enum(['hot', 'warm', 'cold', 'archive']);

const localConfigInput = z.object({
  path: z.string().trim().min(1, 'A local folder path is required').max(1024),
});

const s3ConfigInput = z.object({
  endpoint: z
    .union([z.string().trim().url('Endpoint must be a valid URL'), z.literal('')])
    .optional(),
  region: z.string().trim().min(1).max(64).default('us-east-1'),
  bucket: z.string().trim().min(1, 'A bucket name is required').max(128),
  forcePathStyle: z.boolean().default(false),
});

const credentialsSchema = z.object({
  accessKeyId: z.string().trim().min(1, 'Access key ID is required').max(256),
  secretAccessKey: z.string().min(1, 'Secret access key is required').max(1024),
});

const baseWriteFields = {
  name: z.string().trim().min(1, 'Name is required').max(80),
  tier: tierSchema,
  costPerGbMonth: z.number().finite().min(0).max(10_000).default(0),
  capacityBytes: z.number().int().min(0).nullable().optional(),
};

const localWriteSchema = z.object({
  ...baseWriteFields,
  provider: z.literal('local'),
  config: localConfigInput,
  credentials: z.null().optional(),
});

const s3WriteSchema = z.object({
  ...baseWriteFields,
  provider: z.literal('s3'),
  config: s3ConfigInput,
  credentials: credentialsSchema.nullable().optional(),
});

export const storageWriteSchema = z.discriminatedUnion('provider', [localWriteSchema, s3WriteSchema]);

const testSchema = z.discriminatedUnion('provider', [
  z.object({
    locationId: uuidSchema.optional(),
    provider: z.literal('local'),
    config: localConfigInput,
  }),
  z.object({
    locationId: uuidSchema.optional(),
    provider: z.literal('s3'),
    config: s3ConfigInput,
    credentials: credentialsSchema.nullable().optional(),
  }),
]);

type WriteBody = z.infer<typeof storageWriteSchema>;
type TestBody = z.infer<typeof testSchema>;

function toLocationInput(body: WriteBody): LocationWriteInput {
  if (body.provider === 'local') {
    return {
      name: body.name,
      provider: 'local',
      tier: body.tier,
      costPerGbMonth: body.costPerGbMonth,
      capacityBytes: body.capacityBytes ?? null,
      config: { path: body.config.path },
    };
  }
  const config: S3ConfigInput = {
    endpoint: body.config.endpoint || undefined,
    region: body.config.region,
    bucket: body.config.bucket,
    forcePathStyle: body.config.forcePathStyle,
  };
  return {
    name: body.name,
    provider: 's3',
    tier: body.tier,
    costPerGbMonth: body.costPerGbMonth,
    capacityBytes: body.capacityBytes ?? null,
    config,
    credentials: body.credentials,
  };
}

function toTestInput(body: TestBody) {
  if (body.provider === 'local') {
    return {
      locationId: body.locationId,
      provider: 'local' as const,
      config: { path: body.config.path },
    };
  }
  return {
    locationId: body.locationId,
    provider: 's3' as const,
    config: {
      endpoint: body.config.endpoint || undefined,
      region: body.config.region,
      bucket: body.config.bucket,
      forcePathStyle: body.config.forcePathStyle,
    } satisfies S3ConfigInput,
    credentials: body.credentials,
  };
}

export async function storageRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/storage/locations', async () => {
    return { locations: await listStorageLocations() };
  });

  app.get('/api/storage/locations/:id', async (request) => {
    const id = uuidSchema.parse((request.params as { id: string }).id);
    const row = await getStorageLocationRow(id);
    return { location: serializeStorageLocation(row) };
  });

  app.post('/api/storage/test', async (request) => {
    const body = testSchema.parse(request.body);
    return testConnection(toTestInput(body));
  });

  app.post('/api/storage/locations', async (request, reply) => {
    const body = storageWriteSchema.parse(request.body);
    const location = await createStorageLocation(toLocationInput(body));
    reply.code(201);
    return { location };
  });

  app.put('/api/storage/locations/:id', async (request) => {
    const id = uuidSchema.parse((request.params as { id: string }).id);
    const body = storageWriteSchema.parse(request.body);
    return { location: await updateStorageLocation(id, toLocationInput(body)) };
  });

  app.delete('/api/storage/locations/:id', async (request, reply) => {
    const id = uuidSchema.parse((request.params as { id: string }).id);
    await deleteStorageLocation(id);
    reply.code(204);
    return null;
  });

  app.post('/api/storage/locations/:id/primary', async (request) => {
    const id = uuidSchema.parse((request.params as { id: string }).id);
    return { locations: await setPrimaryStorageLocation(id) };
  });

  app.post('/api/storage/locations/:id/test', async (request) => {
    const id = uuidSchema.parse((request.params as { id: string }).id);
    return testSavedStorageLocation(id);
  });
}
