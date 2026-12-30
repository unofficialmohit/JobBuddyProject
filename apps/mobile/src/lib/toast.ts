import { toast as show } from 'sonner-native';
import { haptics } from '@mobile/lib/haptics';

/** Short messages at the top of the screen. How something the user did turned out is felt as well as seen. */
export const toast = Object.assign((...args: Parameters<typeof show>) => show(...args), show, {
  success: (...args: Parameters<typeof show.success>) => {
    haptics.success();
    return show.success(...args);
  },
  error: (...args: Parameters<typeof show.error>) => {
    haptics.error();
    return show.error(...args);
  },
});
