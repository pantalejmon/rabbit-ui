import { useContext } from 'react';
import { SettingsContext } from './SettingsProvider';
import type { Settings } from './settings.dto';

export function useSettings(): Settings {
  const settings = useContext(SettingsContext);
  if (!settings) {
    throw new Error('useSettings used outside SettingsProvider');
  }
  return settings;
}
