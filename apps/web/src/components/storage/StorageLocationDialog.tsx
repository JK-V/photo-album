import { useState, type FormEvent, type ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  FolderOpen,
  HardDrive,
  KeyRound,
  Loader2,
  PlugZap,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { apiPost, apiPut, getApiErrorMessage } from '@/lib/api';
import { formatCostPerGb, getLocalConfig, getS3Config, GIB, TIER_META, TIER_ORDER } from '@/lib/storage';
import type {
  S3Credentials,
  S3StorageConfig,
  StorageLocation,
  StorageLocationWriteInput,
  StorageProvider,
  StorageTestInput,
  StorageTier,
} from '@/lib/types';
import { cn } from '@/lib/utils';

interface StorageLocationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  location: StorageLocation | null;
  onSaved: (location: StorageLocation) => void;
}

interface FormState {
  name: string;
  provider: StorageProvider;
  tier: StorageTier;
  costPerGbMonth: string;
  capacityGb: string;
  path: string;
  endpoint: string;
  region: string;
  bucket: string;
  forcePathStyle: boolean;
  accessKeyId: string;
  secretAccessKey: string;
  removeCredentials: boolean;
}

function formatNumberInput(value: number): string {
  return String(Number(value.toFixed(4)));
}

function createFormState(location: StorageLocation | null): FormState {
  if (!location) {
    return {
      name: '',
      provider: 'local',
      tier: 'warm',
      costPerGbMonth: '0',
      capacityGb: '',
      path: '',
      endpoint: '',
      region: 'us-east-1',
      bucket: '',
      forcePathStyle: false,
      accessKeyId: '',
      secretAccessKey: '',
      removeCredentials: false,
    };
  }

  const local = getLocalConfig(location);
  const s3 = getS3Config(location);

  return {
    name: location.name,
    provider: location.provider,
    tier: location.tier,
    costPerGbMonth: formatNumberInput(location.costPerGbMonth),
    capacityGb: location.capacityBytes
      ? String(Number((location.capacityBytes / GIB).toFixed(2)))
      : '',
    path: local?.path ?? '',
    endpoint: s3?.endpoint ?? '',
    region: s3?.region ?? 'us-east-1',
    bucket: s3?.bucket ?? '',
    forcePathStyle: s3?.forcePathStyle ?? false,
    accessKeyId: '',
    secretAccessKey: '',
    removeCredentials: false,
  };
}

type BuildResult =
  | { ok: true; payload: StorageLocationWriteInput }
  | { ok: false; error: string };

function buildPayload(form: FormState, location: StorageLocation | null): BuildResult {
  const name = form.name.trim();
  if (!name) return { ok: false, error: 'Give this storage location a name.' };

  const costRaw = form.costPerGbMonth.trim();
  const costPerGbMonth = costRaw === '' ? Number.NaN : Number(costRaw);
  if (!Number.isFinite(costPerGbMonth) || costPerGbMonth < 0) {
    return { ok: false, error: 'Monthly cost must be a number of 0 or more.' };
  }

  const capacityRaw = form.capacityGb.trim();
  let capacityBytes: number | null = null;
  if (capacityRaw !== '') {
    const capacityGb = Number(capacityRaw);
    if (!Number.isFinite(capacityGb) || capacityGb < 0) {
      return { ok: false, error: 'Capacity must be a number of 0 or more, or left blank.' };
    }
    capacityBytes = Math.round(capacityGb * GIB);
  }

  const base = {
    name,
    tier: form.tier,
    costPerGbMonth,
    capacityBytes,
  };

  if (form.provider === 'local') {
    const path = form.path.trim();
    if (!path) return { ok: false, error: 'Enter a folder path for local storage.' };
    return {
      ok: true,
      payload: { ...base, provider: 'local', config: { type: 'local', path } },
    };
  }

  const bucket = form.bucket.trim();
  if (!bucket) return { ok: false, error: 'Enter the S3 bucket name.' };
  const region = form.region.trim() || 'us-east-1';
  const endpoint = form.endpoint.trim();

  if (endpoint) {
    try {
      const parsed = new URL(endpoint);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, error: 'Endpoint must start with http:// or https://.' };
      }
    } catch {
      return { ok: false, error: 'Endpoint must be a valid URL, for example https://s3.example.com.' };
    }
  }

  const config: S3StorageConfig = {
    type: 's3',
    region,
    bucket,
    forcePathStyle: form.forcePathStyle,
  };
  if (endpoint) config.endpoint = endpoint;

  let credentials: S3Credentials | null | undefined;
  if (form.removeCredentials && location) {
    credentials = null;
  } else {
    const accessKeyId = form.accessKeyId.trim();
    const secretAccessKey = form.secretAccessKey;
    const hasAnyCredential = accessKeyId.length > 0 || secretAccessKey.length > 0;

    if (hasAnyCredential) {
      if (!accessKeyId || !secretAccessKey) {
        return { ok: false, error: 'Enter both the access key ID and the secret access key.' };
      }
      credentials = { accessKeyId, secretAccessKey };
    } else if (!location) {
      return { ok: false, error: 'Enter the S3 access key ID and secret access key.' };
    }
  }

  const payload: StorageLocationWriteInput = { ...base, provider: 's3', config };
  if (credentials !== undefined) payload.credentials = credentials;
  return { ok: true, payload };
}

function toTestBody(location: StorageLocation | null, payload: StorageLocationWriteInput): StorageTestInput {
  const body: StorageTestInput = { provider: payload.provider, config: payload.config };
  if (location) body.locationId = location.id;
  if (payload.provider === 's3' && 'credentials' in payload) {
    body.credentials = payload.credentials;
  }
  return body;
}

function Field({
  htmlFor,
  label,
  hint,
  children,
  className,
}: {
  htmlFor?: string;
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={htmlFor} className="text-[12.5px] font-medium text-foreground/90">
        {label}
      </Label>
      {children}
      {hint && <p className="text-[11.5px] leading-relaxed text-muted-foreground">{hint}</p>}
    </div>
  );
}

type TestResult = { ok: true; message: string } | { ok: false; message: string };

export function StorageLocationDialog({ open, onOpenChange, location, onSaved }: StorageLocationDialogProps) {
  const isEditing = Boolean(location);
  const [form, setForm] = useState<FormState>(() => createFormState(location));
  const [formError, setFormError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setTestResult(null);
    if (formError) setFormError(null);
  };

  const handleTest = async () => {
    const built = buildPayload(form, location);
    if (!built.ok) {
      setFormError(built.error);
      return;
    }
    setFormError(null);
    setTestResult(null);
    setTesting(true);
    try {
      const result = await apiPost<{ ok: true; message: string }>(
        '/storage/test',
        toTestBody(location, built.payload),
      );
      setTestResult({ ok: true, message: result.message });
      toast.success('Connection successful', {
        description: form.provider === 'local' ? 'The folder is readable and writable.' : 'Bucket access verified.',
      });
    } catch (error) {
      const message = getApiErrorMessage(error, 'Could not connect to this storage.');
      setTestResult({ ok: false, message });
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const built = buildPayload(form, location);
    if (!built.ok) {
      setFormError(built.error);
      return;
    }
    setFormError(null);
    setSaving(true);
    try {
      const result = location
        ? await apiPut<{ location: StorageLocation }>(`/storage/locations/${location.id}`, built.payload)
        : await apiPost<{ location: StorageLocation }>('/storage/locations', built.payload);
      toast.success(location ? 'Storage location updated' : 'Storage location added', {
        description: `${result.location.name} is ready to use.`,
      });
      onSaved(result.location);
    } catch (error) {
      setFormError(getApiErrorMessage(error, 'Could not save this storage location.'));
    } finally {
      setSaving(false);
    }
  };

  const busy = saving || testing;
  const isS3 = form.provider === 's3';
  const selectedTier = TIER_META[form.tier];

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (saving) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex max-h-[92svh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="shrink-0 space-y-0 border-b border-border/70 px-6 py-5 pr-14">
          <div className="flex items-start gap-3.5">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl border border-primary/25 bg-primary/10 text-primary">
              {isS3 ? <Cloud className="size-[18px]" /> : <HardDrive className="size-[18px]" />}
            </div>
            <div>
              <DialogTitle className="text-[17px] font-semibold tracking-tight">
                {isEditing ? 'Edit storage location' : 'Add storage location'}
              </DialogTitle>
              <DialogDescription className="mt-1 text-[13px] leading-relaxed">
                {isEditing
                  ? 'Update where originals live, what they cost, and how this location connects.'
                  : 'Connect a local folder or an S3-compatible bucket to expand your library.'}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col" noValidate>
          <div className="scrollbar-thin min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
            <Field htmlFor="storage-name" label="Display name">
              <Input
                id="storage-name"
                value={form.name}
                onChange={(event) => update('name', event.target.value)}
                placeholder="e.g. Cold Vault or R2 Archive"
                autoFocus
                maxLength={80}
                className="h-9 rounded-xl bg-background/50"
              />
            </Field>

            <div className="space-y-1.5">
              <Label className="text-[12.5px] font-medium text-foreground/90">Provider</Label>
              <div
                role="group"
                aria-label="Storage provider"
                className="grid gap-2.5 sm:grid-cols-2"
              >
                <button
                  type="button"
                  disabled={isEditing}
                  aria-pressed={!isS3}
                  onClick={() => update('provider', 'local')}
                  className={cn(
                    'flex items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-all duration-200 outline-none focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed',
                    !isS3
                      ? 'border-primary/45 bg-primary/10 shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_20%,transparent)]'
                      : 'border-border/70 bg-background/35 hover:border-border hover:bg-muted/40',
                    isEditing && isS3 && 'opacity-45',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-9 shrink-0 place-items-center rounded-lg border',
                      !isS3
                        ? 'border-primary/30 bg-primary/15 text-primary'
                        : 'border-border/70 bg-muted/50 text-muted-foreground',
                    )}
                  >
                    <HardDrive className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold">Local disk / NAS</span>
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-muted-foreground">
                      A folder on this machine or a mounted drive
                    </span>
                  </span>
                  {!isS3 && <CheckCircle2 className="ml-auto size-4 shrink-0 text-primary" />}
                </button>

                <button
                  type="button"
                  disabled={isEditing}
                  aria-pressed={isS3}
                  onClick={() => update('provider', 's3')}
                  className={cn(
                    'flex items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-all duration-200 outline-none focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed',
                    isS3
                      ? 'border-primary/45 bg-primary/10 shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_20%,transparent)]'
                      : 'border-border/70 bg-background/35 hover:border-border hover:bg-muted/40',
                    isEditing && !isS3 && 'opacity-45',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-9 shrink-0 place-items-center rounded-lg border',
                      isS3
                        ? 'border-primary/30 bg-primary/15 text-primary'
                        : 'border-border/70 bg-muted/50 text-muted-foreground',
                    )}
                  >
                    <Cloud className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold">S3-compatible</span>
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-muted-foreground">
                      AWS S3, Cloudflare R2, Backblaze B2, MinIO
                    </span>
                  </span>
                  {isS3 && <CheckCircle2 className="ml-auto size-4 shrink-0 text-primary" />}
                </button>
              </div>
              {isEditing && (
                <p className="text-[11.5px] text-muted-foreground">
                  The provider can't be changed after creation. Add a new location to switch.
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field htmlFor="storage-tier" label="Tier" hint={selectedTier.hint}>
                <Select value={form.tier} onValueChange={(value) => update('tier', value as StorageTier)}>
                  <SelectTrigger id="storage-tier" className="h-9 w-full rounded-xl bg-background/50">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIER_ORDER.map((tier) => {
                      const meta = TIER_META[tier];
                      const Icon = meta.icon;
                      return (
                        <SelectItem key={tier} value={tier}>
                          <span className="flex items-center gap-2">
                            <Icon className={cn('size-3.5', meta.text)} />
                            {meta.label}
                          </span>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </Field>

              <Field htmlFor="storage-cost" label="Cost per GB / month" hint="Use 0 for a disk you own.">
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xs text-muted-foreground">
                    $
                  </span>
                  <Input
                    id="storage-cost"
                    type="number"
                    min={0}
                    step="0.0001"
                    inputMode="decimal"
                    value={form.costPerGbMonth}
                    onChange={(event) => update('costPerGbMonth', event.target.value)}
                    placeholder="0.00"
                    className="h-9 rounded-xl bg-background/50 pl-6"
                  />
                </div>
              </Field>

              <Field htmlFor="storage-capacity" label="Capacity limit" hint="Leave blank for unlimited.">
                <div className="relative">
                  <Input
                    id="storage-capacity"
                    type="number"
                    min={0}
                    step="0.1"
                    inputMode="decimal"
                    value={form.capacityGb}
                    onChange={(event) => update('capacityGb', event.target.value)}
                    placeholder="Unlimited"
                    className="h-9 rounded-xl bg-background/50 pr-10"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[11px] font-medium text-muted-foreground">
                    GB
                  </span>
                </div>
              </Field>
            </div>

            <div className="rounded-2xl border border-border/70 bg-muted/25 p-4">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[13px] font-semibold">Connection</p>
                  <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                    {isS3
                      ? 'Keys are encrypted with AES-256-GCM before being saved.'
                      : 'Lumina stores originals and web previews inside this folder.'}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/50 px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                  {isS3 ? <Cloud className="size-3.5" /> : <FolderOpen className="size-3.5" />}
                  {isS3 ? 'S3 API' : 'Filesystem'}
                </span>
              </div>

              {!isS3 ? (
                <Field
                  htmlFor="storage-path"
                  label="Folder path"
                  hint="Absolute, or relative to the project folder. Created automatically if it doesn't exist."
                >
                  <div className="relative">
                    <FolderOpen className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="storage-path"
                      value={form.path}
                      onChange={(event) => update('path', event.target.value)}
                      placeholder="./data/storage-cold"
                      spellCheck={false}
                      className="h-9 rounded-xl bg-background/60 pl-9 font-mono text-[12.5px]"
                    />
                  </div>
                </Field>
              ) : (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field htmlFor="storage-bucket" label="Bucket">
                      <Input
                        id="storage-bucket"
                        value={form.bucket}
                        onChange={(event) => update('bucket', event.target.value)}
                        placeholder="my-photo-archive"
                        spellCheck={false}
                        autoCapitalize="none"
                        className="h-9 rounded-xl bg-background/60 font-mono text-[12.5px]"
                      />
                    </Field>
                    <Field htmlFor="storage-region" label="Region" hint="Defaults to us-east-1.">
                      <Input
                        id="storage-region"
                        value={form.region}
                        onChange={(event) => update('region', event.target.value)}
                        placeholder="us-east-1"
                        spellCheck={false}
                        autoCapitalize="none"
                        className="h-9 rounded-xl bg-background/60 font-mono text-[12.5px]"
                      />
                    </Field>
                  </div>

                  <Field
                    htmlFor="storage-endpoint"
                    label="Custom endpoint"
                    hint="Leave blank for AWS S3. Required for R2, B2, MinIO, and other S3-compatible services."
                  >
                    <div className="relative">
                      <Cloud className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="storage-endpoint"
                        value={form.endpoint}
                        onChange={(event) => update('endpoint', event.target.value)}
                        placeholder="https://<account>.r2.cloudflarestorage.com"
                        spellCheck={false}
                        autoCapitalize="none"
                        className="h-9 rounded-xl bg-background/60 pl-9 font-mono text-[12.5px]"
                      />
                    </div>
                  </Field>

                  <div className="flex items-start justify-between gap-4 rounded-xl border border-border/60 bg-background/35 px-3.5 py-3">
                    <div>
                      <Label htmlFor="storage-path-style" className="text-[12.5px] font-medium">
                        Force path-style URLs
                      </Label>
                      <p className="mt-1 text-[11.5px] leading-snug text-muted-foreground">
                        Turn on for R2, B2, MinIO, and local S3 mocks.
                      </p>
                    </div>
                    <Switch
                      id="storage-path-style"
                      checked={form.forcePathStyle}
                      onCheckedChange={(checked) => update('forcePathStyle', checked)}
                    />
                  </div>

                  <div className="space-y-3 border-t border-border/60 pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <KeyRound className="size-3.5 text-muted-foreground" />
                        <Label className="text-[12.5px] font-medium">Access keys</Label>
                      </div>
                      {isEditing && location?.hasCredentials && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-medium text-emerald-600 dark:text-emerald-300">
                          <ShieldCheck className="size-3" />
                          Encrypted keys saved
                        </span>
                      )}
                    </div>

                    {isEditing && location?.hasCredentials && (
                      <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                        Leave both fields blank to keep the saved keys. Enter a new pair to replace them.
                      </p>
                    )}
                    {isEditing && location && !location.hasCredentials && (
                      <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                        No keys are saved for this location yet. Enter a pair, or leave blank for a public
                        bucket.
                      </p>
                    )}
                    {!isEditing && (
                      <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                        Use a scoped key that can read, write, and delete objects in this bucket only.
                      </p>
                    )}

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field htmlFor="storage-access-key" label="Access key ID">
                        <Input
                          id="storage-access-key"
                          value={form.accessKeyId}
                          onChange={(event) => update('accessKeyId', event.target.value)}
                          disabled={form.removeCredentials}
                          placeholder={isEditing && location?.hasCredentials ? 'Unchanged' : 'AKIA…'}
                          autoComplete="off"
                          spellCheck={false}
                          className="h-9 rounded-xl bg-background/60 font-mono text-[12.5px]"
                        />
                      </Field>
                      <Field htmlFor="storage-secret-key" label="Secret access key">
                        <Input
                          id="storage-secret-key"
                          type="password"
                          value={form.secretAccessKey}
                          onChange={(event) => update('secretAccessKey', event.target.value)}
                          disabled={form.removeCredentials}
                          placeholder={isEditing && location?.hasCredentials ? '••••••••••••' : 'Your secret key'}
                          autoComplete="new-password"
                          spellCheck={false}
                          className="h-9 rounded-xl bg-background/60 font-mono text-[12.5px]"
                        />
                      </Field>
                    </div>

                    {isEditing && location?.hasCredentials && (
                      <label
                        htmlFor="storage-remove-credentials"
                        className="flex items-center gap-2.5 rounded-xl border border-destructive/20 bg-destructive/5 px-3 py-2.5 text-[12px] text-muted-foreground"
                      >
                        <Checkbox
                          id="storage-remove-credentials"
                          checked={form.removeCredentials}
                          onCheckedChange={(checked) => update('removeCredentials', checked === true)}
                        />
                        Remove the saved access keys when saving
                      </label>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="mx-6 mb-3 flex shrink-0 items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-destructive"
            >
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <span className="min-w-0 break-words">{formError}</span>
            </div>
          )}

          <div className="shrink-0 border-t border-border/70 bg-muted/25 px-6 py-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleTest}
                  disabled={busy}
                  className="h-9 rounded-xl bg-background/50"
                >
                  {testing ? <Loader2 className="animate-spin" /> : <PlugZap />}
                  {testing ? 'Testing…' : 'Test connection'}
                </Button>
                {testResult && (
                  <span
                    role="status"
                    className={cn(
                      'inline-flex min-w-0 items-center gap-1.5 text-[12px] font-medium',
                      testResult.ok
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-destructive',
                    )}
                  >
                    {testResult.ok ? (
                      <CheckCircle2 className="size-3.5 shrink-0" />
                    ) : (
                      <AlertTriangle className="size-3.5 shrink-0" />
                    )}
                    <span className="line-clamp-2" title={testResult.message}>
                      {testResult.ok ? 'Connection looks good' : testResult.message}
                    </span>
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onOpenChange(false)}
                  disabled={saving}
                  className="h-9 rounded-xl"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={busy}
                  className="h-9 gap-2 rounded-xl bg-brand-gradient px-4 text-white shadow-glow hover:brightness-110"
                >
                  {saving && <Loader2 className="animate-spin" />}
                  {saving ? 'Saving…' : isEditing ? 'Save changes' : 'Add location'}
                </Button>
              </div>
            </div>
            {!isS3 && (
              <p className="mt-2 text-[11px] text-muted-foreground">
                Cost for local storage is usually {formatCostPerGb(0)}. Tier still controls when smart shift
                can move originals here.
              </p>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
