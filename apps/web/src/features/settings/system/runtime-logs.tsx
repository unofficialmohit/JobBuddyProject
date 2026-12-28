'use client';

import { useEffect, useRef, useState } from 'react';
import { CopyIcon, DownloadIcon, Trash2Icon } from 'lucide-react';
import { toast } from 'sonner';
import { logsAsText, type LogLevel, type Runtime } from '@jobbuddy/shared';
import { cn } from 'cn';
import { Button } from '@web/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@web/components/ui/dialog';
import { useRuntimeLogs } from '@web/features/settings/system/api';
import { tx } from '@web/i18n';

const LEVEL_CLASS: Record<LogLevel, string> = {
  info: 'text-foreground',
  warn: 'text-state-queued',
  error: 'text-state-bounced',
};
/** within this many pixels of the bottom counts as "reading the newest line" */
const FOLLOW_SLACK_PX = 48;

type Props = { runtime: Runtime; name: string; open: boolean; onOpenChange: (open: boolean) => void };

/** Everything the runtime logged since it started, newest at the bottom, following new lines while you are at the bottom. */
export function RuntimeLogsDialog({ runtime, name, open, onOpenChange }: Props) {
  const { lines, phase, clear } = useRuntimeLogs(runtime);
  const [clearing, setClearing] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const following = useRef(true);

  useEffect(() => {
    const el = box.current;
    if (el && following.current) el.scrollTop = el.scrollHeight;
  }, [lines]);

  const onScroll = () => {
    const el = box.current;
    if (el) following.current = el.scrollHeight - el.scrollTop - el.clientHeight < FOLLOW_SLACK_PX;
  };

  const clearLogs = async () => {
    setClearing(true);
    try {
      await clear();
      following.current = true;
      toast.success(tx('system.cleared'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tx('errors.generic'));
    } finally {
      setClearing(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(logsAsText(lines));
      toast.success(tx('system.copied'));
    } catch {
      toast.error(tx('system.copyFailed'));
    }
  };

  const note =
    phase === 'off'
      ? tx('system.off')
      : phase === 'unavailable'
        ? tx('system.unavailable', { name })
        : phase === 'failed'
          ? tx('system.failed')
          : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(80vh,42rem)] flex-col sm:max-w-3xl">
        <DialogHeader className="pr-8">
          <DialogTitle>{tx('system.logsTitle', { name })}</DialogTitle>
          <DialogDescription>{tx('system.logsHint')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
          <span className="tabular" aria-live="polite">
            {phase === 'live' ? `${tx('system.live')} · ` : ''}
            {tx('system.lines', { count: lines.length })}
          </span>
          <div className="flex flex-wrap gap-2 text-foreground">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void clearLogs()}
              disabled={!lines.length || clearing || phase !== 'live'}
            >
              <Trash2Icon />
              {tx('system.clear')}
            </Button>
            <Button variant="outline" size="sm" onClick={() => void copy()} disabled={!lines.length}>
              <CopyIcon />
              {tx('system.copy')}
            </Button>
            {lines.length && phase === 'live' ? (
              <Button variant="outline" size="sm" asChild>
                <a href={`/api/v1/system/logs/pdf?runtime=${runtime}`} download>
                  <DownloadIcon />
                  {tx('system.downloadPdf')}
                </a>
              </Button>
            ) : (
              <Button variant="outline" size="sm" disabled>
                <DownloadIcon />
                {tx('system.downloadPdf')}
              </Button>
            )}
          </div>
        </div>
        {note ? (
          <p role="status" className="text-sm text-muted-foreground">
            {note}
          </p>
        ) : null}
        <div
          ref={box}
          onScroll={onScroll}
          tabIndex={0}
          role="log"
          aria-label={tx('system.logsTitle', { name })}
          className="min-h-0 flex-1 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {lines.length ? (
            lines.map(l => (
              <div key={l.seq} className={cn('break-words whitespace-pre-wrap', LEVEL_CLASS[l.level])}>
                <span className="text-muted-foreground">{l.at.slice(11, 19)}</span> {l.message}
              </div>
            ))
          ) : (
            <p className="text-muted-foreground">{phase === 'loading' ? tx('system.loading') : tx('system.empty')}</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
