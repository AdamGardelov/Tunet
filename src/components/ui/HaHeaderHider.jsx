import { useEffect } from 'react';
import { useConfig } from '../../contexts';
import { hideHaHeader as hideHeader } from '../../utils/haChrome';

/** Hides Home Assistant's title bar above Tunet while the setting is on. */
export default function HaHeaderHider() {
  const { hideHaHeader } = useConfig();
  useEffect(() => (hideHaHeader ? hideHeader() : undefined), [hideHaHeader]);
  return null;
}
