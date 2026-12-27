import { useLocalSearchParams } from 'expo-router';
import React from 'react';

import { ReminderEditor } from '@/components/ReminderEditor';

export default function NewReminder() {
  const { day } = useLocalSearchParams<{ day?: string }>();
  return <ReminderEditor day={day} />;
}
