import Svg, { G, Path, Rect } from 'react-native-svg';
import { useBrand } from '@mobile/theme';
import { brandMark } from '@mobile/theme/brandMark';

/** The app icon: the briefcase with its smile on a tile, the same drawing as the web app's icon. */
export function AppLogo({ size = 88 }: { size?: number }) {
  const { ground, paper } = useBrand();
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024">
      <Rect width={1024} height={1024} rx={224} fill={ground} />
      <G transform="translate(512 512) scale(1.55) translate(-512 -419)">
        <Path d={brandMark.handle} fill="none" stroke={paper} strokeWidth={34} strokeLinecap="round" />
        <Path d={brandMark.body} fill={paper} />
        <Path d={brandMark.smile} fill="none" stroke={ground} strokeWidth={34} strokeLinecap="round" />
      </G>
    </Svg>
  );
}
