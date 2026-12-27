import { useLocalSearchParams } from 'expo-router';
import React from 'react';

import { ReminderEditor } from '@/components/ReminderEditor';

import { QUICK_ENTRIES } from '@/constants/quickEntries';

export default function NewReminder() {
  const { day, template } = useLocalSearchParams<{ day?: string; template?: string }>();
  return <ReminderEditor day={day} initialTitle={QUICK_ENTRIES.find(t => t.id === template)?.text} />;
}
