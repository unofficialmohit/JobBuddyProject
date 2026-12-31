'use client';

import { useTheme } from 'next-themes';
import { Toaster as Sonner, type ToasterProps } from 'sonner';
import { useMedia } from '@web/lib/use-media';
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from 'lucide-react';

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = 'system' } = useTheme();
  const wide = useMedia('(min-width: 1024px)');

  return (
    <Sonner
      theme={theme as ToasterProps['theme']}
      className="toaster group"
      // on small screens the buttons are at the bottom
      position={wide ? 'bottom-right' : 'top-center'}
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          '--normal-bg': 'color-mix(in srgb, var(--popover) 92%, transparent)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': 'var(--radius-xl)',
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          actionButton: 'rounded-lg! bg-fill! font-medium! text-fill-foreground!',
          toast: 'backdrop-blur-xl',
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
