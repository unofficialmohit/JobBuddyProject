'use client';

import { AlertDialog } from 'radix-ui';
import { create } from 'zustand';
import { cn } from 'cn';
import { Button } from '@web/components/ui/button';
import { tx } from '@web/i18n';

type Answer = {
  label: string;
  onPress: () => void;
  /** it takes something away: red words */
  danger?: boolean;
};
type Question = {
  title: string;
  /** what happens then */
  body: string;
  /** the words for leaving everything as it is; "Cancel" when left out */
  keep?: string;
  /** what can be done; with more than one, the main one last */
  answers: [Answer, ...Answer[]];
};

// the question stays when it is closed, so its words are still there while it fades
const useQuestion = create<{ open: boolean; question: Question | null }>(() => ({ open: false, question: null }));
/** What had the keyboard's focus when it was asked: it gets it back. */
let asker: HTMLElement | null = null;
const close = () => useQuestion.setState({ open: false });

/** Asks before something that cannot be taken back, in the site's own popup (never `window.confirm`). */
export function askFirst(question: Question) {
  if (document.activeElement instanceof HTMLElement) asker = document.activeElement;
  useQuestion.setState({ open: true, question });
}

const answer = (act: () => void) => () => {
  if (!useQuestion.getState().open) return; // a second click while the popup is leaving must not do it twice
  close();
  act();
};

/** The popup of `askFirst`, in the middle of the window. Rendered once, by the providers. */
export function ConfirmModal() {
  const { open, question } = useQuestion();
  if (!question) return null;
  const last = question.answers.length - 1;
  return (
    <AlertDialog.Root open={open} onOpenChange={next => !next && close()}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay
          onClick={close}
          className="fixed inset-0 z-60 bg-black/40 duration-200 ease-out data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
        />
        <AlertDialog.Content
          onCloseAutoFocus={e => {
            e.preventDefault();
            if (asker?.isConnected) asker.focus();
            asker = null;
          }}
          className="fixed top-1/2 left-1/2 z-60 glass-pane flex max-h-[calc(100dvh-2rem)] w-100 max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl text-popover-foreground duration-200 ease-out outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
        >
          {/* only the words scroll, on a very low window; the buttons stay in view */}
          <div className="flex min-h-0 flex-col gap-2 overflow-y-auto px-5 pt-5">
            <AlertDialog.Title className="text-lg leading-tight font-semibold tracking-[-0.01em] break-words">
              {question.title}
            </AlertDialog.Title>
            <AlertDialog.Description className="text-sm text-muted-foreground">{question.body}</AlertDialog.Description>
          </div>
          {/* two side by side; more, or words too long for that, one above the other with leaving it at the bottom */}
          <div className={cn('flex gap-2 p-5', last ? 'flex-col-reverse' : 'flex-wrap-reverse')}>
            <AlertDialog.Cancel asChild>
              <Button variant="outline" className="h-auto min-h-9 grow basis-[40%] whitespace-normal">
                {question.keep ?? tx('common.cancel')}
              </Button>
            </AlertDialog.Cancel>
            {question.answers.map(({ label, danger, onPress }, i) => (
              <Button
                key={label}
                variant={danger ? 'destructive' : i === last ? 'default' : 'outline'}
                className="h-auto min-h-9 grow basis-[40%] whitespace-normal"
                onClick={answer(onPress)}
              >
                {label}
              </Button>
            ))}
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
