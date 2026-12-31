import { useState } from 'react';
import { View } from 'react-native';
import { X } from '@mobile/components/ui/icons';
import { toast } from '@mobile/lib/toast';
import { importJobSchema } from '@jobbuddy/shared';
import { Button, ErrorNote, Header, IconButton, Screen, Text, TextField } from '@mobile/components/ui';
import { useImportJob } from '@mobile/features/jobs/api';
import { tx } from '@mobile/i18n';
import { mergedErrors, zodErrors } from '@mobile/lib/form';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';
import { leave } from '@mobile/navigation/actions';

/** Add one job: a link to the posting, or its text when the page can't be read. */
export function ImportJobScreen({ navigation }: AppScreen<'ImportJob'>) {
  const importJob = useImportJob();
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [company, setCompany] = useState('');
  const [title, setTitle] = useState('');
  const [local, setLocal] = useState<Record<string, string>>({});

  const submit = () => {
    const checked = importJobSchema.safeParse({
      ...(url.trim() ? { url: url.trim() } : {}),
      ...(text.trim() ? { text: text.trim() } : {}),
      ...(company.trim() ? { company: company.trim() } : {}),
      ...(title.trim() ? { title: title.trim() } : {}),
    });
    setLocal(zodErrors(checked.error));
    if (!checked.success) return toast.error(tx('common.checkFields'));
    importJob.mutate(checked.data, {
      onSuccess: job => {
        toast.success(tx('importJob.added', { title: job.title, company: job.company, score: job.match.score }));
        navigation.replace('JobDetail', { id: job.id });
      },
    });
  };

  const errors = mergedErrors(local, importJob.error);
  const empty = !url.trim() && !text.trim();
  return (
    <Screen
      preset="form"
      header={
        <Header
          title={tx('importJob.title')}
          right={<IconButton icon={X} label={tx('importJob.close')} onPress={() => leave(navigation)} />}
        />
      }
      edges={['top', 'bottom']}
      footer={
        <Button
          label={importJob.isPending ? tx('importJob.submitting') : tx('importJob.submit')}
          onPress={submit}
          busy={importJob.isPending}
          disabled={empty}
          block
        />
      }
    >
      <View style={{ gap: spacing.md }}>
        <Text color="textDim">{tx('importJob.intro')}</Text>
        <TextField
          label={tx('importJob.url')}
          value={url}
          onChangeText={setUrl}
          placeholder={tx('placeholders.jobUrl')}
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          error={errors.url}
        />
        <TextField
          label={tx('importJob.text')}
          placeholder={tx('placeholders.jobText')}
          optional
          value={text}
          onChangeText={setText}
          multiline
          error={errors.text}
        />
        {text.trim() && !url.trim() ? (
          <>
            <TextField
              label={tx('importJob.company')}
              placeholder={tx('placeholders.company')}
              optional
              value={company}
              onChangeText={setCompany}
              error={errors.company}
            />
            <TextField
              label={tx('importJob.jobTitle')}
              placeholder={tx('placeholders.jobTitle')}
              optional
              value={title}
              onChangeText={setTitle}
              error={errors.title}
            />
          </>
        ) : null}
        <ErrorNote error={Object.keys(errors).length ? null : importJob.error} />
      </View>
    </Screen>
  );
}
