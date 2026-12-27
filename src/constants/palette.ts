export interface AppPalette {
  mode: 'light' | 'dark';
  bg: string;
  surface: string;
  surfaceSoft: string;
  surfaceElevated: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  purple: string;
  purpleSoft: string;
  purpleBorder: string;
  green: string;
  greenSoft: string;
  amber: string;
  amberSoft: string;
  amberBorder: string;
  red: string;
  redSoft: string;
  segmentedBg: string;
  tabBarBg: string;
  pillActiveBg: string;
  pillActiveText: string;
  toastBg: string;
  toastText: string;
}

export const LIGHT_PALETTE: AppPalette = {
  mode: 'light',
  bg: '#F2F4F8',
  surface: '#FFFFFF',
  surfaceSoft: '#F6F7FB',
  surfaceElevated: '#FFFFFF',
  border: 'rgba(17, 24, 39, 0.07)',
  borderStrong: '#E5E7EB',
  text: '#111827',
  textSecondary: '#374151',
  textMuted: '#6B7280',
  accent: '#007AFF',
  accentSoft: '#EAF3FF',
  purple: '#7C3AED',
  purpleSoft: '#F5F3FF',
  purpleBorder: '#DDD6FE',
  green: '#059669',
  greenSoft: '#ECFDF5',
  amber: '#C2410C',
  amberSoft: '#FFF7ED',
  amberBorder: '#FED7AA',
  red: '#DC2626',
  redSoft: '#FEE2E2',
  segmentedBg: '#E5E7EB',
  tabBarBg: '#FFFFFF',
  pillActiveBg: '#111827',
  pillActiveText: '#FFFFFF',
  toastBg: 'rgba(17, 24, 39, 0.94)',
  toastText: '#FFFFFF',
};

export const DARK_PALETTE: AppPalette = {
  mode: 'dark',
  bg: '#0B0D12',
  surface: '#151922',
  surfaceSoft: '#1D2230',
  surfaceElevated: '#1C2230',
  border: 'rgba(255, 255, 255, 0.08)',
  borderStrong: 'rgba(255, 255, 255, 0.14)',
  text: '#F9FAFB',
  textSecondary: '#D1D5DB',
  textMuted: '#9CA3AF',
  accent: '#3B82F6',
  accentSoft: 'rgba(59, 130, 246, 0.18)',
  purple: '#A78BFA',
  purpleSoft: 'rgba(167, 139, 250, 0.16)',
  purpleBorder: 'rgba(167, 139, 250, 0.34)',
  green: '#34D399',
  greenSoft: 'rgba(52, 211, 153, 0.15)',
  amber: '#FBBF24',
  amberSoft: 'rgba(251, 191, 36, 0.14)',
  amberBorder: 'rgba(251, 191, 36, 0.32)',
  red: '#F87171',
  redSoft: 'rgba(248, 113, 113, 0.16)',
  segmentedBg: '#1C2230',
  tabBarBg: '#11141C',
  pillActiveBg: '#F9FAFB',
  pillActiveText: '#0B0D12',
  toastBg: 'rgba(31, 41, 55, 0.96)',
  toastText: '#F9FAFB',
};

export function getAppPalette(mode: 'light' | 'dark'): AppPalette {
  return mode === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
}
