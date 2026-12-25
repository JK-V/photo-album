import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  S3Client,
  type GetObjectCommandOutput,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import type { Readable } from 'node:stream';
import {
  ObjectNotFoundError,
  type GetObjectOptions,
  type GetObjectResult,
  type ObjectMeta,
  type PutObjectOptions,
  type S3Credentials,
  type S3StorageConfig,
  type StorageAdapter,
} from './types.js';

function isNotFound(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const maybe = error as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
  return (
    maybe.name === 'NotFound' ||
    maybe.name === 'NoSuchKey' ||
    maybe.Code === 'NoSuchKey' ||
    maybe.$metadata?.httpStatusCode === 404
  );
}

function describeAwsError(error: unknown): string {
  if (error && typeof error === 'object') {
    const maybe = error as { name?: string; message?: string; Code?: string };
    const name = maybe.name || maybe.Code || 'S3Error';
    const message = maybe.message || 'Unknown S3 error';
    return `${name}: ${message}`;
  }
  return String(error);
}

export class S3StorageAdapter implements StorageAdapter {
  private readonly client: S3Client;
  private readonly config: S3StorageConfig;

  constructor(config: S3StorageConfig, credentials?: S3Credentials | null) {
    this.config = config;
    const hasCredentials = Boolean(credentials?.accessKeyId && credentials?.secretAccessKey);
    this.client = new S3Client({
      region: config.region || 'us-east-1',
      endpoint: config.endpoint || undefined,
      forcePathStyle: config.forcePathStyle,
      credentials: hasCredentials
        ? {
            accessKeyId: credentials!.accessKeyId,
            secretAccessKey: credentials!.secretAccessKey,
          }
        : undefined,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }

  private get bucket(): string {
    return this.config.bucket;
  }

  async put(key: string, body: Readable, options?: PutObjectOptions): Promise<void> {
    try {
      const upload = new Upload({
        client: this.client,
        params: {
          Bucket: this.bucket,
          Key: key,
          Body: body,
          ContentType: options?.contentType,
          ContentLength: options?.size,
        },
        queueSize: 4,
        partSize: 8 * 1024 * 1024,
        leavePartsOnError: false,
      });
      await upload.done();
    } catch (error) {
      throw new Error(`S3 upload failed for ${key}: ${describeAwsError(error)}`);
    }
  }

  async get(key: string, options?: GetObjectOptions): Promise<GetObjectResult> {
    let response: GetObjectCommandOutput;
    try {
      response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Range: options?.range ? `bytes=${options.range.start}-${options.range.end}` : undefined,
        }),
      );
    } catch (error) {
      if (isNotFound(error)) throw new ObjectNotFoundError(key);
      throw new Error(`S3 download failed for ${key}: ${describeAwsError(error)}`);
    }

    if (!response.Body) throw new ObjectNotFoundError(key);
    return {
      stream: response.Body as unknown as Readable,
      contentLength: Number(response.ContentLength ?? 0),
      contentRange: response.ContentRange,
      contentType: response.ContentType,
    };
  }

  async delete(key: string): Promise<void> {
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    } catch (error) {
      if (isNotFound(error)) return;
      throw new Error(`S3 delete failed for ${key}: ${describeAwsError(error)}`);
    }
  }

  async head(key: string): Promise<ObjectMeta> {
    try {
      const response = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { exists: true, size: Number(response.ContentLength ?? 0) };
    } catch (error) {
      if (isNotFound(error)) return { exists: false };
      throw new Error(`S3 head failed for ${key}: ${describeAwsError(error)}`);
    }
  }

  async test(): Promise<void> {
    try {
      await this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, MaxKeys: 1 }));
    } catch (error) {
      throw new Error(`Could not access S3 bucket "${this.bucket}": ${describeAwsError(error)}`);
    }
  }
}
