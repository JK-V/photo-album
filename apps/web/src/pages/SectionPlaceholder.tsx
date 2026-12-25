import type { LucideIcon } from 'lucide-react';
import { Sparkles } from 'lucide-react';
import { Card } from '@/components/ui/card';

interface SectionPlaceholderProps {
  title: string;
  description: string;
  icon: LucideIcon;
  accent?: string;
}

export function SectionPlaceholder({ title, description, icon: Icon, accent }: SectionPlaceholderProps) {
  return (
    <div className="animate-rise mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      <Card className="relative flex min-h-[420px] items-center justify-center overflow-hidden border-dashed border-border/80 bg-card/50 p-10 text-center">
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            backgroundImage:
              'radial-gradient(520px 260px at 50% 0%, color-mix(in oklab, var(--primary) 16%, transparent), transparent 70%)',
          }}
        />
        <div className="relative flex max-w-md flex-col items-center">
          <div className="mb-5 grid size-14 place-items-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">
            <Icon className="size-6" />
          </div>
          <h2 className="text-lg font-semibold tracking-tight">{title} will appear here</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
          {accent && (
            <div className="mt-6 inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/60 px-3 py-1 text-[11px] font-medium text-muted-foreground">
              <Sparkles className="size-3.5 text-primary" />
              {accent}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
