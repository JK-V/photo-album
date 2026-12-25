import {
  Cloud,
  FolderOpen,
  HardDrive,
  KeyRound,
  Loader2,
  MoreHorizontal,
  Pencil,
  PlugZap,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { formatBytes, formatCurrency, formatNumber } from '@/lib/format';
import {
  capacityPercent,
  estimateMonthlyCost,
  formatCostPerGb,
  getLocalConfig,
  getS3Config,
  locationTotalBytes,
  PROVIDER_LABEL,
  TIER_META,
} from '@/lib/storage';
import type { StorageLocation } from '@/lib/types';
import { cn } from '@/lib/utils';

interface StorageLocationCardProps {
  location: StorageLocation;
  testing: boolean;
  promoting: boolean;
  onEdit: (location: StorageLocation) => void;
  onDelete: (location: StorageLocation) => void;
  onSetPrimary: (location: StorageLocation) => void;
  onTest: (location: StorageLocation) => void;
}

export function StorageLocationCard({
  location,
  testing,
  promoting,
  onEdit,
  onDelete,
  onSetPrimary,
  onTest,
}: StorageLocationCardProps) {
  const tier = TIER_META[location.tier];
  const TierIcon = tier.icon;
  const isS3 = location.provider === 's3';
  const localConfig = getLocalConfig(location);
  const s3Config = getS3Config(location);
  const percent = capacityPercent(location);
  const monthlyCost = estimateMonthlyCost(location);
  const totalBytes = locationTotalBytes(location);

  const configSummary = isS3
    ? `s3://${s3Config?.bucket ?? 'bucket'} · ${s3Config?.region ?? 'us-east-1'}`
    : (localConfig?.path ?? '');
  const configDetail = isS3
    ? `${s3Config?.endpoint ?? 'AWS S3 default endpoint'}${s3Config?.forcePathStyle ? ' · path-style' : ''}`
    : 'Local filesystem folder';

  const usageRight = location.capacityBytes
    ? `${formatBytes(totalBytes)} of ${formatBytes(location.capacityBytes)}`
    : `${formatBytes(totalBytes)} stored`;
  const capacityLabel =
    percent !== null
      ? `${percent > 0 && percent < 10 ? percent.toFixed(1) : Math.round(percent)}% full`
      : 'No capacity cap';

  return (
    <Card
      className={cn(
        'relative gap-0 py-0 backdrop-blur-sm transition-all duration-300',
        location.isPrimary
          ? 'bg-card/80 shadow-glow ring-primary/35'
          : 'bg-card/55 hover:bg-card/80 hover:ring-foreground/15',
      )}
    >
      {location.isPrimary && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-brand-gradient" />
      )}

      <div className="p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div
            className={cn(
              'grid size-11 shrink-0 place-items-center rounded-2xl border',
              isS3
                ? 'border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-300'
                : 'border-primary/25 bg-primary/10 text-primary',
            )}
          >
            {isS3 ? <Cloud className="size-5" /> : <HardDrive className="size-5" />}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate text-[15.5px] font-semibold tracking-tight">{location.name}</h3>
              {location.isPrimary && (
                <Badge
                  variant="outline"
                  className="border-primary/25 bg-primary/12 text-primary"
                >
                  <Star className="size-2.5 fill-current" />
                  Primary
                </Badge>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" className={cn('gap-1', tier.badge)}>
                <TierIcon className="size-3" />
                {tier.label}
              </Badge>
              <Badge variant="outline" className="bg-background/40 text-muted-foreground">
                <span className={cn('size-1.5 rounded-full', tier.dot)} />
                {PROVIDER_LABEL[location.provider]}
              </Badge>
              <span className="text-[11.5px] font-medium text-muted-foreground tabular-nums">
                {formatCostPerGb(location.costPerGbMonth)} / GB·mo
              </span>
            </div>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="-mt-1 -mr-1 shrink-0 text-muted-foreground"
                aria-label={`Actions for ${location.name}`}
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onSelect={() => onEdit(location)}>
                <Pencil />
                Edit location
              </DropdownMenuItem>
              {!location.isPrimary && (
                <DropdownMenuItem
                  disabled={promoting}
                  onSelect={() => onSetPrimary(location)}
                >
                  {promoting ? <Loader2 className="animate-spin" /> : <Star />}
                  Set as primary
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                disabled={location.isPrimary}
                onSelect={() => onDelete(location)}
              >
                <Trash2 />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div
          className="mt-4 flex items-center gap-2 rounded-xl border border-border/50 bg-background/40 px-3 py-2.5"
          title={`${configSummary}${configDetail ? ` · ${configDetail}` : ''}`}
        >
          {isS3 ? (
            <Cloud className="size-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <FolderOpen className="size-3.5 shrink-0 text-muted-foreground" />
          )}
          <code className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-foreground/80">
            {configSummary}
          </code>
          {isS3 && location.hasCredentials && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-500/20 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-300">
                  <KeyRound className="size-2.5" />
                  Encrypted
                </span>
              </TooltipTrigger>
              <TooltipContent>Access keys are encrypted at rest</TooltipContent>
            </Tooltip>
          )}
        </div>

        <div className="mt-4">
          <div className="flex items-center justify-between gap-3 text-[11.5px]">
            <span className="font-medium text-foreground/80">Capacity</span>
            <span className="truncate text-muted-foreground tabular-nums">{usageRight}</span>
          </div>
          <div
            role="progressbar"
            aria-label={`${location.name} capacity used`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent !== null ? Math.round(percent) : undefined}
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div
              className={cn('h-full rounded-full transition-all duration-700', tier.bar)}
              style={{ width: `${percent ?? 0}%` }}
            />
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            <span>{capacityLabel}</span>
            <span className="tabular-nums">
              {formatNumber(location.assetCount)} asset{location.assetCount === 1 ? '' : 's'} ·{' '}
              {formatNumber(location.derivativeCount)} preview
              {location.derivativeCount === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-border/50 bg-border/50">
          <div className="bg-card/70 px-3 py-2.5">
            <p className="text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
              Originals
            </p>
            <p className="mt-0.5 text-[13px] font-semibold tabular-nums">
              {formatBytes(location.usedBytes)}
            </p>
          </div>
          <div className="bg-card/70 px-3 py-2.5">
            <p className="text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
              Previews
            </p>
            <p className="mt-0.5 text-[13px] font-semibold tabular-nums">
              {formatBytes(location.derivativeBytes)}
            </p>
          </div>
          <div className="bg-card/70 px-3 py-2.5">
            <p className="text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
              Est. / month
            </p>
            <p className="mt-0.5 text-[13px] font-semibold tabular-nums">
              {formatCurrency(monthlyCost)}
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
            {isS3 ? (
              location.hasCredentials ? (
                <>
                  <ShieldCheck className="size-3.5 shrink-0 text-emerald-500" />
                  <span className="truncate">Keys encrypted at rest</span>
                </>
              ) : (
                <>
                  <KeyRound className="size-3.5 shrink-0" />
                  <span className="truncate">No keys saved</span>
                </>
              )
            ) : (
              <>
                <HardDrive className="size-3.5 shrink-0" />
                <span className="truncate">Local filesystem</span>
              </>
            )}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onTest(location)}
            disabled={testing}
            className="h-7 shrink-0 rounded-lg bg-background/50 px-2.5 text-[12px]"
          >
            {testing ? <Loader2 className="animate-spin" /> : <PlugZap />}
            {testing ? 'Testing…' : 'Test'}
          </Button>
        </div>
      </div>
    </Card>
  );
}
