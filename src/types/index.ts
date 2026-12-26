export * from './account';
export * from './instance';
export * from './content';
export * from './theme';
export * from './settings';
export * from './performance';

export type SystemMediaAction = 'play_pause' | 'next' | 'previous';

export interface SystemMediaSession {
  title: string;
  artist: string;
  album: string;
  source_app: string;
  is_playing: boolean;
  can_play_pause: boolean;
  can_next: boolean;
  can_previous: boolean;
  thumbnail_data_url: string | null;
}
