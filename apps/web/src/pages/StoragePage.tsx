import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LucideIcon } from 'lucide-react';
import {
  AlertTriangle,
  ArrowRight,
  CircleDollarSign,
  HardDrive,
  Loader2,
  Plus,
  RefreshCw,
  Snowflake,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { StorageLocationCard } from '@/components/storage/StorageLocationCard';
import { StorageLocationDialog } from '@/components/storage/StorageLocationDialog';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiDelete, apiGet, apiPost, getApiErrorMessage } from '@/lib/api';
import { formatBytes, formatCurrency, formatNumber } from '@/lib/format';
import {
  estimateMonthlyCost,
  formatCostPerGb,
  locationTotalBytes,
  PROVIDER_LABEL,
  TIER_META,
  TIER_ORDER,
} from '@/lib/storage';
import type { StorageLocation } from '@/lib/types';
import { cn } from '@/lib/utils';

const LOCATIONS_KEY = ['storage-locations'] as const;

const STAT_TONES = {
  violet: 'border-primary/25 bg-primary/10 text-primary',
  emerald: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300',
  amber: 'border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-300',
  sky: 'border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-300',
} as const;

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
  tone: keyof typeof STAT_TONES;
}) {
  return (
    <Card className="gap-0 bg-card/55 py-0 backdrop-blur-sm">
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <p className="pt-1 text-[10.5px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
            {label}
          </p>
          <span
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-lg border',
              STAT_TONES[tone],
            )}
          >
            <Icon className="size-4" />
          </span>
        </div>
        <p
          className="mt-2.5 truncate text-[22px] leading-none font-semibold tracking-tight tabular-nums"
          title={value}
        >
          {value}
        </p>
        <p className="mt-2 truncate text-[11.5px] text-muted-foreground" title={hint}>
          {hint}
        </p>
      </div>
    </Card>
  );
}

function StatsSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 4 }).map((_, index) => (
        <Card key={index} className="gap-0 bg-card/55 py-0">
          <div className="p-4">
            <div className="flex items-start justify-between gap-3">
              <Skeleton className="mt-1 h-3 w-24" />
              <Skeleton className="size-8 rounded-lg" />
            </div>
            <Skeleton className="mt-3 h-6 w-28" />
            <Skeleton className="mt-2.5 h-3 w-36" />
          </div>
        </Card>
      ))}
    </div>
  );
}

function LocationsSkeleton() {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {Array.from({ length: 2 }).map((_, index) => (
        <Card key={index} className="gap-0 bg-card/55 py-0">
          <div className="space-y-4 p-5">
            <div className="flex items-center gap-3">
              <Skeleton className="size-11 rounded-2xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-52" />
              </div>
            </div>
            <Skeleton className="h-10 w-full rounded-xl" />
            <div className="space-y-2">
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-1.5 w-full rounded-full" />
              <Skeleton className="h-3 w-44" />
            </div>
            <Skeleton className="h-[62px] w-full rounded-xl" />
            <div className="flex items-center justify-between">
              <Skeleton className="h-3 w-32" />
              <Skeleton className="h-7 w-16 rounded-lg" />
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}

export function StoragePage() {
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogKey, setDialogKey] = useState(0);
  const [editing, setEditing] = useState<StorageLocation | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StorageLocation | null>(null);

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: LOCATIONS_KEY,
    queryFn: () => apiGet<{ locations: StorageLocation[] }>('/storage/locations'),
  });

  const locations = data?.locations ?? [];
  const primary = locations.find((location) => location.isPrimary) ?? null;
  const totalOriginalBytes = locations.reduce((sum, location) => sum + location.usedBytes, 0);
  const totalBytes = locations.reduce((sum, location) => sum + locationTotalBytes(location), 0);
  const totalDerivatives = locations.reduce((sum, location) => sum + location.derivativeBytes, 0);
  const totalAssets = locations.reduce((sum, location) => sum + location.assetCount, 0);
  const totalMonthlyCost = locations.reduce((sum, location) => sum + estimateMonthlyCost(location), 0);
  const coldLocations = locations.filter((location) => location.tier === 'cold' || location.tier === 'archive');
  const coldBytes = coldLocations.reduce((sum, location) => sum + location.usedBytes, 0);
  const coldPercent = totalOriginalBytes > 0 ? Math.round((coldBytes / totalOriginalBytes) * 100) : 0;

  const testMutation = useMutation({
    mutationFn: (location: StorageLocation) =>
      apiPost<{ ok: true; message: string }>(`/storage/locations/${location.id}/test`),
    onSuccess: (result, location) => {
      toast.success(`${location.name} is reachable`, { description: result.message });
    },
    onError: (mutationError, location) => {
      toast.error(`${location.name} connection failed`, {
        description: getApiErrorMessage(mutationError, 'Could not connect to this storage location.'),
      });
    },
  });

  const primaryMutation = useMutation({
    mutationFn: (location: StorageLocation) =>
      apiPost<{ locations: StorageLocation[] }>(`/storage/locations/${location.id}/primary`),
    onSuccess: (result, location) => {
      queryClient.setQueryData(LOCATIONS_KEY, result);
      toast.success(`${location.name} is now primary`, {
        description: 'New uploads and derivatives will be written here.',
      });
    },
    onError: (mutationError) => {
      toast.error('Could not change primary storage', {
        description: getApiErrorMessage(mutationError),
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (location: StorageLocation) => apiDelete<void>(`/storage/locations/${location.id}`),
    onSuccess: (_result, location) => {
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: LOCATIONS_KEY });
      toast.success(`${location.name} removed`, {
        description: 'It is no longer connected to Lumina. Files on the storage itself are untouched.',
      });
    },
    onError: (mutationError) => {
      toast.error('Could not delete storage location', {
        description: getApiErrorMessage(mutationError),
      });
    },
  });

  const openCreate = () => {
    setEditing(null);
    setDialogKey((key) => key + 1);
    setDialogOpen(true);
  };

  const openEdit = (location: StorageLocation) => {
    setEditing(location);
    setDialogKey((key) => key + 1);
    setDialogOpen(true);
  };

  const handleSaved = () => {
    setDialogOpen(false);
    setEditing(null);
    void queryClient.invalidateQueries({ queryKey: LOCATIONS_KEY });
    void queryClient.invalidateQueries({ queryKey: ['library-stats'] });
  };

  return (
    <div className="animate-rise mx-auto flex w-full max-w-7xl flex-col gap-7 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-primary uppercase">Storage</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight sm:text-[28px]">
            Storage that pays for itself
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Keep previews fast on hot storage and tuck older originals into cheaper tiers. Smart shift
            moves them down the ladder for you when they cool off.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={() => void refetch()}
            disabled={isFetching}
            aria-label="Refresh storage locations"
            className="size-9 rounded-xl bg-background/50"
          >
            {isFetching ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          </Button>
          <Button
            onClick={openCreate}
            className="h-9 gap-2 rounded-xl bg-brand-gradient px-3.5 text-white shadow-glow hover:brightness-110"
          >
            <Plus className="size-4" />
            Add location
          </Button>
        </div>
      </div>

      {isLoading && (
        <>
          <StatsSkeleton />
          <LocationsSkeleton />
        </>
      )}

      {!isLoading && isError && (
        <Card className="gap-0 border border-destructive/25 bg-destructive/5 py-0">
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <div className="grid size-12 place-items-center rounded-2xl border border-destructive/25 bg-destructive/10 text-destructive">
              <AlertTriangle className="size-5" />
            </div>
            <h2 className="mt-4 text-base font-semibold tracking-tight">
              We couldn't load your storage locations
            </h2>
            <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">
              {getApiErrorMessage(error, 'Check that the API server is running and try again.')}
            </p>
            <Button
              variant="outline"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="mt-5 h-9 rounded-xl bg-background/50"
            >
              {isFetching ? <Loader2 className="animate-spin" /> : <RefreshCw />}
              Try again
            </Button>
          </div>
        </Card>
      )}

      {!isLoading && !isError && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Stored in library"
              value={formatBytes(totalBytes)}
              hint={
                totalDerivatives > 0
                  ? `${formatNumber(totalAssets)} assets + ${formatBytes(totalDerivatives)} previews on ${locations.length} location${locations.length === 1 ? '' : 's'}`
                  : `${formatNumber(totalAssets)} asset${totalAssets === 1 ? '' : 's'} across ${locations.length} location${locations.length === 1 ? '' : 's'}`
              }
              icon={HardDrive}
              tone="violet"
            />
            <StatCard
              label="Estimated monthly cost"
              value={formatCurrency(totalMonthlyCost)}
              hint={
                totalDerivatives > 0
                  ? `${formatBytes(totalDerivatives)} of previews included`
                  : 'At current usage and tier rates'
              }
              icon={CircleDollarSign}
              tone="emerald"
            />
            <StatCard
              label="Primary destination"
              value={primary?.name ?? 'Not set'}
              hint={
                primary
                  ? `New uploads land here · ${PROVIDER_LABEL[primary.provider]}`
                  : 'Choose a primary location to start uploading'
              }
              icon={Star}
              tone="amber"
            />
            <StatCard
              label="Cold + archive"
              value={formatBytes(coldBytes)}
              hint={
                coldLocations.length > 0
                  ? `${coldPercent}% of your library in ${coldLocations.length} cold location${coldLocations.length === 1 ? '' : 's'}`
                  : 'No cold or archive tier configured yet'
              }
              icon={Snowflake}
              tone="sky"
            />
          </div>

          <section className="relative overflow-hidden rounded-2xl border border-border/70 bg-card/50 p-4 backdrop-blur-sm sm:p-5">
            <div
              className="pointer-events-none absolute inset-0 opacity-80"
              style={{
                backgroundImage:
                  'radial-gradient(560px 180px at 15% 0%, color-mix(in oklab, var(--primary) 10%, transparent), transparent 70%)',
              }}
            />
            <div className="relative">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
                  <Sparkles className="size-3.5" />
                </span>
                <div>
                  <h2 className="text-[15px] font-semibold tracking-tight">Smart shift ladder</h2>
                  <p className="mt-0.5 max-w-2xl text-[12.5px] leading-relaxed text-muted-foreground">
                    Previews stay on hot storage so browsing is instant. Cold tiers hold originals for
                    less, and archive saves the most for memories you rarely revisit.
                  </p>
                </div>
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-4">
                {TIER_ORDER.map((tier, index) => {
                  const meta = TIER_META[tier];
                  const TierIcon = meta.icon;
                  const tierLocations = locations.filter((location) => location.tier === tier);
                  const tierBytes = tierLocations.reduce((sum, location) => sum + location.usedBytes, 0);
                  const cheapest =
                    tierLocations.length > 0
                      ? Math.min(...tierLocations.map((location) => location.costPerGbMonth))
                      : null;

                  return (
                    <div
                      key={tier}
                      className="relative rounded-xl border border-border/60 bg-background/35 p-3.5 transition-colors duration-200 hover:bg-background/55"
                    >
                      {index < TIER_ORDER.length - 1 && (
                        <ArrowRight className="absolute top-1/2 -right-[13px] z-10 hidden size-4 -translate-y-1/2 text-muted-foreground/45 md:block" />
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2">
                          <span
                            className={cn(
                              'grid size-7 place-items-center rounded-lg border',
                              meta.tile,
                            )}
                          >
                            <TierIcon className="size-3.5" />
                          </span>
                          <span className="text-[12.5px] font-semibold">{meta.label}</span>
                        </span>
                        <span className="rounded-full bg-muted/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {tierLocations.length} {tierLocations.length === 1 ? 'location' : 'locations'}
                        </span>
                      </div>
                      <p className="mt-3 min-h-8 text-[11.5px] leading-snug text-muted-foreground">
                        {meta.hint}
                      </p>
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[11px]">
                        <span className="text-muted-foreground">
                          {tierLocations.length > 0 ? formatBytes(tierBytes) : '—'}
                        </span>
                        <span
                          className={cn(
                            'font-medium',
                            cheapest !== null ? 'text-foreground/85' : 'text-muted-foreground/70',
                          )}
                        >
                          {cheapest === null
                            ? 'Not configured'
                            : cheapest === 0
                              ? 'Free local disk'
                              : `from ${formatCostPerGb(cheapest)}/GB·mo`}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                  Locations
                </p>
                <h2 className="mt-0.5 text-lg font-semibold tracking-tight">Where originals live</h2>
              </div>
              <span className="pb-0.5 text-[11.5px] text-muted-foreground">
                {locations.length} configured
              </span>
            </div>

            {locations.length === 0 ? (
              <Card className="gap-0 border border-dashed border-border/80 bg-card/40 py-0">
                <div className="flex flex-col items-center px-6 py-14 text-center">
                  <div className="grid size-14 place-items-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">
                    <HardDrive className="size-6" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold tracking-tight">Add your first storage location</h3>
                  <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">
                    Start with a folder on this machine, or connect an S3-compatible bucket for off-site
                    backups and cold storage.
                  </p>
                  <Button
                    onClick={openCreate}
                    className="mt-5 h-9 gap-2 rounded-xl bg-brand-gradient px-4 text-white shadow-glow hover:brightness-110"
                  >
                    <Plus className="size-4" />
                    Add location
                  </Button>
                </div>
              </Card>
            ) : (
              <div className="grid gap-4 xl:grid-cols-2">
                {locations.map((location) => (
                  <StorageLocationCard
                    key={location.id}
                    location={location}
                    testing={testMutation.isPending && testMutation.variables?.id === location.id}
                    promoting={
                      primaryMutation.isPending && primaryMutation.variables?.id === location.id
                    }
                    onEdit={openEdit}
                    onDelete={setDeleteTarget}
                    onSetPrimary={(item) => primaryMutation.mutate(item)}
                    onTest={(item) => testMutation.mutate(item)}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <StorageLocationDialog
        key={dialogKey}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        location={editing}
        onSaved={handleSaved}
      />

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <div className="mb-1 inline-flex size-10 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
              <Trash2 className="size-5" />
            </div>
            <AlertDialogTitle>Delete “{deleteTarget?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This disconnects the location from Lumina so new files stop using it. Files already
              stored in the folder or bucket are left untouched.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleteMutation.isPending}
            >
              Keep it
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (deleteTarget) deleteMutation.mutate(deleteTarget);
              }}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? <Loader2 className="animate-spin" /> : <Trash2 />}
              {deleteMutation.isPending ? 'Deleting…' : 'Delete location'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
