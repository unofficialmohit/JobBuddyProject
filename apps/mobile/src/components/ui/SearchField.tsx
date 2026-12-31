import { memo, useEffect, useState } from 'react';
import { TextField } from '@mobile/components/ui/TextField';

/**
 * The search box above a list. It keeps what is typed to itself and hands it over `delay` ms after the last letter
 * (emptied, or with the search key of the keyboard: at once), so typing never draws the page and its list again.
 */
export const SearchField = memo(function SearchField({
  label,
  placeholder,
  delay,
  clearable,
  cleared = 0,
  onSearch,
}: {
  label: string;
  placeholder: string;
  delay: number;
  clearable?: boolean;
  /** count this up to empty the box from outside */
  cleared?: number;
  /** keep it the same function between renders: a new one starts the wait again */
  onSearch: (q: string) => void;
}) {
  const [typed, setTyped] = useState('');
  const [seen, setSeen] = useState(cleared);
  if (cleared !== seen) {
    setSeen(cleared);
    setTyped('');
  }
  useEffect(() => {
    const t = setTimeout(() => onSearch(typed.trim()), delay);
    return () => clearTimeout(t);
  }, [typed, delay, onSearch]);

  return (
    <TextField
      accessibilityLabel={label}
      value={typed}
      onChangeText={t => {
        setTyped(t);
        if (!t) onSearch('');
      }}
      placeholder={placeholder}
      clearable={clearable}
      returnKeyType="search"
      autoCapitalize="none"
      autoCorrect={false}
      onSubmitEditing={() => onSearch(typed.trim())}
    />
  );
});
