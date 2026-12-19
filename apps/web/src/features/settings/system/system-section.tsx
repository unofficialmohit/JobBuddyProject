'use client';

import { useState } from 'react';
import { ChevronRightIcon } from 'lucide-react';
import { uptimeParts, type Runtime, type SystemStatus } from '@jobbuddy/shared';
import { cn } from 'cn';
import { RuntimeLogsDialog } from '@web/features/settings/system/runtime-logs';
import { useSystemStatus } from '@web/features/settings/system/api';
import { tx } from '@web/i18n';

type Tone = 'up' | 'down' | 'idle';
/** `state` is the short word a screen reader announces; `text` is the full line with uptime and memory */
type Row = { tone: Tone; text: string; state: string };

const DOT: Record<Tone, string> = { up: 'bg-state-replied', down: 'bg-state-bounced', idle: 'bg-state-cancelled' };

const uptime = (ms: number) => {
  const { unit, ...parts } = uptimeParts(ms);
  return tx(`system.uptime${unit}`, parts);
};

const since = (startedAt: string | undefined, fallback?: number) =>
  tx('system.up', { time: uptime(startedAt ? Date.now() - Date.parse(startedAt) : (fallback ?? 0) * 1000) });

function nodeRow(status: SystemStatus | undefined, pending: boolean): Row {
  if (!status)
    return pending
      ? { tone: 'idle', text: tx('system.checking'), state: tx('system.checking') }
      : { tone: 'down', text: tx('system.notReachable'), state: tx('system.notReachable') };
  const { node } = status;
  return {
    tone: 'up',
    state: tx('system.running'),
    text: [
      tx('system.running'),
      since(undefined, node.uptimeSec),
      tx('system.nodeVersion', { version: node.version }),
      tx('system.memory', { mb: node.memoryMb }),
    ].join(' · '),
  };
}

function pythonRow(status: SystemStatus | undefined, pending: boolean): Row {
  if (!status) {
    const text = pending ? tx('system.checking') : tx('system.unknown');
    return { tone: 'idle', text, state: text };
  }
  const { python } = status;
  if (python.status === 'off')
    return { tone: 'idle', text: tx('system.notConfigured'), state: tx('system.notConfigured') };
  if (python.status === 'down')
    return { tone: 'down', text: tx('system.notReachable'), state: tx('system.notReachable') };
  return {
    tone: 'up',
    state: tx('system.running'),
    text: [
      tx('system.running'),
      python.startedAt ? since(python.startedAt) : null,
      python.version ? tx('system.pythonVersion', { version: python.version }) : null,
      python.workerVersion ? tx('system.worker', { version: python.workerVersion }) : null,
    ]
      .filter(Boolean)
      .join(' · '),
  };
}

/** The bottom of Settings: live status of the Node server and the Python runtime. Tap a row for its logs. */
export function SystemSection() {
  const { data, isPending } = useSystemStatus();
  const [logs, setLogs] = useState<Runtime | null>(null);

  const rows: { runtime: Runtime; name: string; row: Row }[] = [
    { runtime: 'node', name: tx('system.node'), row: nodeRow(data, isPending) },
    { runtime: 'python', name: tx('system.python'), row: pythonRow(data, isPending) },
  ];
  const open = rows.find(r => r.runtime === logs);

  return (
    <section aria-labelledby="system-heading" className="flex max-w-3xl flex-col gap-3 border-t pt-6">
      <div>
        <h2 id="system-heading" className="text-base font-semibold">
          {tx('system.title')}
        </h2>
        <p className="text-sm text-muted-foreground">{tx('system.intro')}</p>
      </div>
      {/* announces a change of state, not the ticking uptime */}
      <p aria-live="polite" className="sr-only">
        {rows.map(r => `${r.name}: ${r.row.state}`).join('. ')}
      </p>
      <ul className="flex flex-col divide-y rounded-lg border">
        {rows.map(({ runtime, name, row }) => (
          <li key={runtime}>
            <button
              type="button"
              onClick={() => setLogs(runtime)}
              className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
            >
              <span aria-hidden className={cn('size-2.5 shrink-0 rounded-full', DOT[row.tone])} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{name}</span>
                <span className="tabular block text-sm break-words text-muted-foreground">{row.text}</span>
                <span className="sr-only">{tx('system.rowHint')}</span>
              </span>
              <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </li>
        ))}
      </ul>
      {open ? (
        <RuntimeLogsDialog runtime={open.runtime} name={open.name} open onOpenChange={o => !o && setLogs(null)} />
      ) : null}
    </section>
  );
}
