import { ArrowUpRight, Images, LockKeyhole, Sparkles, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

export function PhotosPage() {
  return (
    <div className="animate-rise mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-1">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-primary uppercase">Library</p>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">Your photos</h1>
        <p className="text-sm text-muted-foreground">
          A private, fast home for every memory — with storage that adapts to your budget.
        </p>
      </div>

      <div className="relative overflow-hidden rounded-3xl border border-border/70 bg-card/60 p-8 shadow-sm sm:p-12">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(700px 340px at 80% -10%, color-mix(in oklab, var(--primary) 22%, transparent), transparent 70%), radial-gradient(500px 300px at 0% 110%, color-mix(in oklab, var(--chart-2) 12%, transparent), transparent 70%)',
          }}
        />
        <div className="relative grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              <Sparkles className="size-3.5" />
              Local-first photo cloud
            </div>
            <h2 className="max-w-xl text-3xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-[40px]">
              Every memory, <span className="text-gradient">beautifully kept.</span>
            </h2>
            <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-muted-foreground">
              Upload photos and videos, browse a lightning-fast timeline, and let smart shift move
              cold originals to cheaper storage while previews stay instant.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Button
                size="lg"
                className="h-10 gap-2 rounded-xl bg-brand-gradient px-4 text-white shadow-glow hover:brightness-110"
                onClick={() =>
                  toast.info('Upload pipeline is being wired up', {
                    description: 'This button activates after the import milestone.',
                  })
                }
              >
                <Upload className="size-4" />
                Upload your first photos
              </Button>
              <Button variant="outline" size="lg" className="h-10 rounded-xl bg-background/40" asChild>
                <Link to="/storage">
                  Explore storage
                  <ArrowUpRight className="size-4" />
                </Link>
              </Button>
            </div>
            <div className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <LockKeyhole className="size-3.5 text-primary" /> Originals stay yours
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Images className="size-3.5 text-primary" /> Timeline, albums & duplicates
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="size-3.5 text-primary" /> Smart tier shifting
              </span>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-md">
            <div className="grid grid-cols-3 gap-2.5 [transform:perspective(1200px)_rotateY(-8deg)_rotateX(4deg)]">
              {[
                'from-indigo-500/80 via-violet-500/60 to-fuchsia-400/70',
                'from-sky-400/80 via-cyan-400/50 to-teal-300/70',
                'from-amber-400/80 via-orange-400/60 to-rose-400/70',
                'from-emerald-400/70 via-teal-400/60 to-sky-400/70',
                'from-rose-400/80 via-pink-400/50 to-purple-400/70',
                'from-violet-500/80 via-indigo-400/60 to-cyan-300/70',
              ].map((gradient, index) => (
                <div
                  key={gradient}
                  className={`aspect-[3/4] rounded-2xl bg-gradient-to-br ${gradient} shadow-lg ring-1 ring-white/15 ${
                    index === 1 || index === 4 ? 'translate-y-3' : ''
                  }`}
                >
                  <div className="h-full w-full rounded-2xl bg-[radial-gradient(circle_at_30%_25%,rgba(255,255,255,0.4),transparent_42%)]" />
                </div>
              ))}
            </div>
            <div className="absolute -right-3 -bottom-4 rounded-2xl border border-border/70 bg-card/90 px-3.5 py-2.5 text-xs shadow-xl backdrop-blur">
              <p className="font-medium">Smart shift</p>
              <p className="mt-0.5 text-muted-foreground">Cold originals · instant previews</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
