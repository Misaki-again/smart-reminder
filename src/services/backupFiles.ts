import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { parseBackup, type Backup } from '@/services/backup';
import { dayKey } from '@/services/localCalendar';

export async function exportBackupFile(payload: Backup) {
  const json = JSON.stringify(payload, null, 2);
  const name = 'smart-reminder-' + dayKey(new Date()) + '.json';
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    try {
      link.click();
    } finally {
      link.remove();
      URL.revokeObjectURL(url);
    }
    return;
  }

  if (!await Sharing.isAvailableAsync()) throw new Error('当前设备无法打开文件分享面板');
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  try {
    await file.write(json);
    // On iOS, providing a MIME type would append a second .json extension.
    await Sharing.shareAsync(file.uri, Platform.OS === 'android'
      ? { mimeType: 'application/json', dialogTitle: '保存提醒备份' } : {});
  } finally {
    if (file.exists) file.delete();
  }
}

export async function chooseBackupFile() {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain'], multiple: false, copyToCacheDirectory: true, base64: false,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (Platform.OS === 'web') {
    try {
      if (!asset.file) throw new Error('请重新选择备份文件');
      return parseBackup(await asset.file.text());
    } finally {
      if (asset.uri.startsWith('blob:')) URL.revokeObjectURL(asset.uri);
    }
  }

  const copy = new File(asset.uri);
  try {
    return parseBackup(await copy.text());
  } finally {
    // Never remove a user-selected original, only the picker's temporary copy.
    const cache = Paths.cache.uri.replace(/\/+$/, '') + '/DocumentPicker/';
    if (copy.uri.startsWith(cache) && copy.exists) copy.delete();
  }
}
