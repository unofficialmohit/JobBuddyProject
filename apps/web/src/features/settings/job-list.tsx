'use client';

import { useId } from 'react';
import { ErrorNote } from '@web/components/common/empty-state';
import { Switch } from '@web/components/ui/switch';
import { useSaveJobList, useSettings } from '@web/features/account/api';
import { tx } from '@web/i18n';

/** What the job list leaves out. Saved with the switch, apart from the profile form's own Save button. */
export function JobListSettings() {
  const { data: settings } = useSettings();
  const save = useSaveJobList();
  const id = useId();
  // the switch shows the new state while it is being saved, and goes back if that fails
  const on = save.isPending ? save.variables.hideEmailed : !!settings?.jobs.hideEmailed;
  return (
    <section className="mb-8 flex flex-col gap-2 rounded-lg border bg-card px-4 py-3">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1 text-sm">
          <label htmlFor={id} className="font-medium">
            {tx('emailedJobs.hide')}
          </label>
          <p id={`${id}-help`} className="text-muted-foreground">
            {tx('emailedJobs.hideHelp')}
          </p>
        </div>
        <Switch
          id={id}
          aria-describedby={`${id}-help`}
          className="mt-0.5"
          checked={on}
          disabled={!settings || save.isPending}
          onCheckedChange={hideEmailed => save.mutate({ hideEmailed })}
        />
      </div>
      <ErrorNote error={save.error} />
    </section>
  );
}
