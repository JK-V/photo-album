import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Aperture,
  Archive,
  Code,
  Copy,
  HardDrive,
  Heart,
  Images,
  LibraryBig,
  Menu,
  Moon,
  Search,
  Sun,
  Trash2,
  Upload,
  X,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useLibraryStats } from '@/hooks/useLibraryStats';
import { formatBytes } from '@/lib/format';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const NAV_SECTIONS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Library',
    items: [
      { to: '/', label: 'Photos', icon: Images, end: true },
      { to: '/favorites', label: 'Favorites', icon: Heart },
      { to: '/albums', label: 'Albums', icon: LibraryBig },
      { to: '/archive', label: 'Archive', icon: Archive },
      { to: '/trash', label: 'Trash', icon: Trash2 },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { to: '/duplicates', label: 'Duplicates', icon: Copy },
      { to: '/storage', label: 'Storage', icon: HardDrive },
    ],
  },
];

export function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' }) {
  return (
    <div
      className={cn(
        'relative grid shrink-0 place-items-center rounded-xl bg-brand-gradient text-white shadow-glow',
        size === 'md' ? 'size-9' : 'size-8',
      )}
    >
      <Aperture className={size === 'md' ? 'size-[19px]' : 'size-4'} strokeWidth={2.2} />
      <span className="absolute inset-0 rounded-xl ring-1 ring-inset ring-white/25" />
    </div>
  );
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-5 px-3">
      {NAV_SECTIONS.map((section) => (
        <div key={section.label}>
          <p className="mb-1.5 px-2.5 text-[10.5px] font-semibold tracking-[0.14em] text-muted-foreground/70 uppercase">
            {section.label}
          </p>
          <div className="flex flex-col gap-0.5">
            {section.items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'group relative flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] font-medium transition-all duration-200',
                    isActive
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-xs'
                      : 'text-muted-foreground hover:bg-sidebar-accent/55 hover:text-foreground',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span className="absolute top-1/2 left-0 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-primary shadow-[0_0_12px_var(--primary)]" />
                    )}
                    <item.icon
                      className={cn(
                        'size-[17px] transition-colors',
                        isActive ? 'text-primary' : 'text-muted-foreground/80 group-hover:text-foreground',
                      )}
                      strokeWidth={isActive ? 2.2 : 1.9}
                    />
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

function StorageSummary() {
  const { data: stats, isError } = useLibraryStats();
  const storage = stats?.storage;
  const coldPercent = storage?.coldPercent ?? 0;
  const coldBytes = storage?.coldBytes ?? 0;

  return (
    <Link
      to="/storage"
      className="group block rounded-2xl border border-sidebar-border bg-card/60 p-3.5 transition-all duration-200 hover:border-primary/30 hover:bg-card hover:shadow-glow"
    >
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
          <HardDrive className="size-3.5" />
          Storage
        </span>
        <span className="text-[11px] font-medium text-primary opacity-0 transition-opacity group-hover:opacity-100">
          Manage →
        </span>
      </div>
      <div className="mt-2 flex items-baseline gap-1.5">
        <span className="text-[22px] leading-none font-semibold tracking-tight">
          {storage ? formatBytes(storage.totalBytes) : isError ? '—' : '· · ·'}
        </span>
        <span className="text-[11px] text-muted-foreground">in library</span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-brand-gradient transition-all duration-700"
          style={{ width: `${Math.max(coldPercent > 0 ? 8 : 0, Math.min(100, coldPercent))}%` }}
        />
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
        <span>{coldBytes > 0 ? `${Math.round(coldPercent)}% shifted to colder tiers` : 'All originals on hot tier'}</span>
        <span className="inline-flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
          Smart shift
        </span>
      </div>
    </Link>
  );
}

function SidebarBody({ onNavigate, onClose }: { onNavigate?: () => void; onClose?: () => void }) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-16 shrink-0 items-center justify-between px-5">
        <Link to="/" onClick={onNavigate} className="flex items-center gap-2.5">
          <BrandMark />
          <div className="flex flex-col leading-none">
            <span className="text-[17px] font-semibold tracking-tight">Lumina</span>
            <span className="mt-0.5 text-[10px] font-medium tracking-[0.18em] text-muted-foreground uppercase">
              Photo library
            </span>
          </div>
        </Link>
        {onClose && (
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close navigation">
            <X />
          </Button>
        )}
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto pt-2 pb-4">
        <NavLinks onNavigate={onNavigate} />
      </div>

      <div className="shrink-0 space-y-3 px-3 pb-3">
        <div className="px-0.5">
          <StorageSummary />
        </div>
        <div className="flex items-center justify-between border-t border-sidebar-border px-1.5 pt-3">
          <span className="text-[11px] text-muted-foreground">Local-first · v0.1</span>
          <div className="flex items-center gap-0.5">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={toggleTheme}
                  aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                  className="text-muted-foreground hover:text-foreground"
                >
                  {theme === 'dark' ? <Sun /> : <Moon />}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon-sm" asChild className="text-muted-foreground hover:text-foreground">
                  <a href="https://github.com/JK-V/photo-album" target="_blank" rel="noreferrer" aria-label="GitHub repository">
                    <Code />
                  </a>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Source on GitHub</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </div>
    </div>
  );
}

function Topbar({ onOpenMobileNav }: { onOpenMobileNav: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (location.pathname === '/') setQuery(searchParams.get('q') ?? '');
  }, [location.pathname, searchParams]);

  useEffect(() => {
    if (mobileSearchOpen) mobileInputRef.current?.focus();
  }, [mobileSearchOpen]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;
      if (event.key === '/' && !isTyping) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = query.trim();
    setMobileSearchOpen(false);
    navigate(trimmed ? `/?q=${encodeURIComponent(trimmed)}` : '/');
  };

  return (
    <div className="glass sticky top-0 z-30 border-b border-border/70">
      <header className="flex h-16 shrink-0 items-center gap-3 px-4 sm:px-6">
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          onClick={onOpenMobileNav}
          aria-label="Open navigation"
        >
          <Menu />
        </Button>
        <Link to="/" className="flex items-center gap-2 lg:hidden">
          <BrandMark size="sm" />
        </Link>

        <form onSubmit={handleSubmit} className="relative hidden max-w-xl flex-1 md:block">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search photos, cameras, places…"
            aria-label="Search library"
            className="h-10 rounded-xl border-transparent bg-muted/55 pr-16 pl-10 text-[13.5px] shadow-none transition-all placeholder:text-muted-foreground/70 focus-visible:border-primary/40 focus-visible:bg-card focus-visible:ring-3 focus-visible:ring-primary/15 dark:bg-muted/45"
          />
          <div className="pointer-events-none absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-1.5">
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  if (location.pathname === '/') navigate('/');
                }}
                className="pointer-events-auto rounded-md p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="size-3.5" />
              </button>
            )}
            <kbd className="hidden rounded-md border border-border/80 bg-background/70 px-1.5 py-0.5 font-sans text-[10px] font-medium text-muted-foreground lg:inline-block">
              /
            </kbd>
          </div>
        </form>

        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setMobileSearchOpen((open) => !open)}
            aria-label="Search library"
            aria-expanded={mobileSearchOpen}
          >
            <Search />
          </Button>
          <Button
            onClick={() =>
              toast.info('Upload pipeline is being wired up', {
                description: 'This button activates after the import milestone.',
              })
            }
            className="h-9 gap-2 rounded-xl bg-brand-gradient px-3.5 text-[13px] font-medium text-white shadow-glow transition-transform hover:brightness-110 active:scale-[0.98] sm:px-4"
          >
            <Upload className="size-4" strokeWidth={2.2} />
            <span className="hidden sm:inline">Upload</span>
          </Button>
        </div>
      </header>

      {mobileSearchOpen && (
        <form onSubmit={handleSubmit} className="px-4 pb-3 md:hidden">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={mobileInputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search photos, cameras, places…"
              aria-label="Search library"
              className="h-10 rounded-xl border-transparent bg-muted/60 pr-10 pl-10 shadow-none focus-visible:border-primary/40 focus-visible:bg-card"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  if (location.pathname === '/') navigate('/');
                }}
                className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-0.5 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-svh">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] border-r border-sidebar-border bg-sidebar/85 backdrop-blur-xl lg:flex lg:flex-col">
        <SidebarBody />
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          showCloseButton={false}
          className="w-[284px] gap-0 border-sidebar-border bg-sidebar p-0 sm:max-w-[284px]"
        >
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">Browse your photo library and settings</SheetDescription>
          <SidebarBody onNavigate={() => setMobileOpen(false)} onClose={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-h-svh flex-col lg:pl-[264px]">
        <Topbar onOpenMobileNav={() => setMobileOpen(true)} />
        <main className="flex-1">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
