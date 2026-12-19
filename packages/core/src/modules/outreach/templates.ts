import { skillLabel, type Profile, type TemplateKind, type TemplateVariable } from '@jobbuddy/shared';
import { joinList } from '@core/modules/ai/prompts';

export type TemplateValues = Record<TemplateVariable, string>;

const VARIABLE_RE = /\{\{\s*([a-zA-Z]+)\s*\}\}/g;

/**
 * Fills {{variables}}. A line that only held variables which came out empty is dropped, and runs of blank
 * lines collapse to one, so an optional value never leaves a gap in the email.
 */
export function render(text: string, values: TemplateValues): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  for (const line of lines) {
    let hadVariable = false;
    const filled = line.replace(VARIABLE_RE, (_m, name: string) => {
      hadVariable = true;
      return name in values ? values[name as TemplateVariable] : '';
    });
    if (hadVariable && !filled.trim()) continue;
    out.push(filled.replace(/[ \t]+$/g, '').replace(/ {2,}/g, ' '));
  }
  return out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** A person's first name; null for team or inbox names ("HR Team", "Careers"), so the email says "Hi there". */
export const firstNameOf = (name: string | null | undefined): string | null => {
  if (!name || /\b(team|hr|careers?|recruit\w*|talent|jobs|hiring|people|admin|info|support)\b/i.test(name))
    return null;
  const first = name.trim().split(/\s+/)[0];
  return first && /^[\p{L}][\p{L}'-]*$/u.test(first) ? first : null;
};

/** Name, phone and links, one per line. */
export function signatureOf(profile: Pick<Profile, 'name' | 'phone' | 'links'>): string {
  const links = [
    profile.links.linkedin && `LinkedIn: ${profile.links.linkedin}`,
    profile.links.github && `GitHub: ${profile.links.github}`,
    profile.links.portfolio && `Portfolio: ${profile.links.portfolio}`,
  ].filter(Boolean);
  return [profile.name, profile.phone, ...links].filter(Boolean).join('\n');
}

export const skillsLine = (skills: string[]) => joinList(skills.slice(0, 4).map(skillLabel));

/** Starter templates, copied into a user's own list the first time they open templates. */
export const STARTER_TEMPLATES: { name: string; kind: TemplateKind; subject: string; body: string }[] = [
  {
    name: 'Direct note to the hiring team',
    kind: 'initial',
    subject: '{{role}} at {{company}}',
    body: `Hi {{firstName}},

I saw the {{role}} opening at {{company}} and wanted to reach out directly.

{{opener}}

{{resumeLine}} Would you be open to a short call to see if I'd be a fit?

Thanks,
{{signature}}`,
  },
  {
    name: 'Short and skills-first',
    kind: 'initial',
    subject: 'Interested in the {{role}} role',
    body: `Hi {{firstName}},

{{opener}} Most of my work is in {{mySkills}}.

{{resumeLine}} If the role is still open, I'd like to talk.

Best,
{{signature}}`,
  },
  {
    name: 'To an engineering lead',
    kind: 'initial',
    subject: 'Your {{role}} opening',
    body: `Hi {{firstName}},

I'm reaching out about the {{role}} role on your team at {{company}}.

{{opener}}

If you're the right person, I'd value a short chat. If not, could you point me to whoever is hiring for it?

{{resumeLine}}

Thanks,
{{signature}}`,
  },
  {
    name: 'Gentle follow-up',
    kind: 'follow_up',
    subject: '',
    body: `Hi {{firstName}},

Following up on my note about the {{role}} role at {{company}}. I'm still interested and happy to share more about my work.

Thanks,
{{myName}}`,
  },
  {
    name: 'Last follow-up',
    kind: 'follow_up',
    subject: '',
    body: `Hi {{firstName}},

One last note on the {{role}} role. If someone else handles hiring for it, I'd be grateful if you could point me to them.

Thanks again,
{{myName}}`,
  },
];
