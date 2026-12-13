import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { COLORS } from './theme';

export const ICON_NAMES = [
  'cloud', 'cloud_off', 'tag', 'history', 'chat_bubble_outline', 'extension', 'undo', 'zoom_in', 'zoom_out', 'check', 'image', 'edit', 'tune', 'chevron_right', 'more_horiz',
  'movie_filter', 'list_alt', 'grid_view', 'settings', 'open_in_full', 'close_fullscreen', 'arrow_downward',
  'add_photo_alternate', 'alternate_email', 'library_music', 'swap_horiz', 'close', 'delete', 'play_arrow',
  'pause', 'lock', 'search', 'filter_list', 'download', 'refresh', 'info', 'bolt', 'add', 'send', 'auto_awesome', 'key', 'smart_toy', 'save', 'content_copy', 'expand_more', 'expand_less', 'notifications', 'notifications_active', 'arrow_back',
] as const;
export type IconName = (typeof ICON_NAMES)[number];

const ICON_MAP: Record<IconName, ComponentProps<typeof MaterialCommunityIcons>['name']> = {
  cloud:'cloud-outline', cloud_off:'cloud-off-outline', tag:'tag-outline',
  history:'history',
  chat_bubble_outline:'chat-outline',
  extension:'puzzle-outline',
  undo: 'undo-variant',
  zoom_in:'magnify-plus-outline', zoom_out:'magnify-minus-outline',
  check: 'check',
  lock: 'lock-outline',
  more_horiz: 'dots-horizontal',
  image: 'image-outline', edit: 'pencil-outline', tune: 'tune-variant', chevron_right: 'chevron-right',
  movie_filter: 'movie-open-outline',
  arrow_back: 'arrow-left',
  open_in_full: 'arrow-expand',
  close_fullscreen: 'arrow-collapse',
  arrow_downward: 'arrow-down',
  smart_toy: 'robot-outline',
  list_alt: 'format-list-bulleted-square',
  grid_view: 'view-grid-outline',
  settings: 'cog-outline',
  add_photo_alternate: 'image-plus',
  alternate_email: 'at',
  library_music: 'music-note-outline',
  swap_horiz: 'swap-horizontal',
  close: 'close',
  delete: 'delete-outline',
  play_arrow: 'play',
  pause: 'pause',
  search: 'magnify',
  filter_list: 'filter-variant',
  download: 'download-outline',
  refresh: 'refresh',
  info: 'information-outline',
  bolt: 'flash-outline',
  add: 'plus',
  send: 'send',
  auto_awesome: 'creation-outline',
  key: 'key-outline',
  save: 'content-save-outline',
  content_copy: 'content-copy',
  expand_more: 'chevron-down',
  expand_less: 'chevron-up',
  notifications: 'bell-outline',
  notifications_active: 'bell-ring-outline',
};

export function AppIcon({ name, size = 24, color = COLORS.textMuted }: { name: IconName; size?: number; color?: string }) {
  return <MaterialCommunityIcons name={ICON_MAP[name]} size={size} color={color} />;
}
