export const QUICK_ENTRIES = [
  { id: 'water', text: '15分钟后喝水', title: '喝杯水', when: '15 分钟后', icon: 'water-outline' },
  { id: 'report', text: '每周五下午五点交周报', title: '交周报', when: '每周五 17:00', icon: 'document-text-outline' },
  { id: 'read', text: '每天晚上九点读书', title: '读书', when: '每天 21:00', icon: 'book-outline' },
] as const;

export const CATEGORIES = [
  { key: 'task', label: '待办' }, { key: 'schedule', label: '日程' }, { key: 'parcel', label: '快递' },
  { key: 'finance', label: '账单' }, { key: 'travel', label: '出行' },
] as const;
