import { describe, expect, it } from 'vitest';
import { pickLastPlayedInstanceId } from '../useLauncherStore';
import type { InstanceConfig } from '../../types';

function mkInstance(id: string, lastPlayed?: string | null): InstanceConfig {
  return {
    id,
    name: id,
    mc_version: '1.21.4',
    loader: 'Fabric',
    loader_version: null,
    java_path: null,
    ram_mb: 4096,
    jvm_preset: 'AikarG1GC',
    custom_jvm_args: [],
    resolution_width: 1280,
    resolution_height: 720,
    last_played: lastPlayed ?? null,
    play_time_seconds: 0,
    created_at: '2026-01-01T00:00:00Z',
  };
}

describe('pickLastPlayedInstanceId', () => {
  it('returns null for empty list', () => {
    expect(pickLastPlayedInstanceId([])).toBeNull();
  });

  it('picks the instance with the most recent last_played timestamp instead of index 0', () => {
    const list = [
      mkInstance('newly-installed', null),
      mkInstance('older', '2026-12-20T10:00:00Z'),
      mkInstance('most-recent', '2026-12-27T21:00:00Z'),
    ];
    expect(pickLastPlayedInstanceId(list)).toBe('most-recent');
  });

  it('prefers fallbackId when timestamps tie or when no last_played exists', () => {
    const tied = [
      mkInstance('a', '2026-12-27T10:00:00Z'),
      mkInstance('b', '2026-12-27T10:00:00Z'),
    ];
    expect(pickLastPlayedInstanceId(tied, 'b')).toBe('b');

    const unplayed = [mkInstance('first'), mkInstance('second')];
    expect(pickLastPlayedInstanceId(unplayed, 'second')).toBe('second');
  });

  it('falls back to first instance if nothing was played and fallback is missing', () => {
    const unplayed = [mkInstance('first'), mkInstance('second')];
    expect(pickLastPlayedInstanceId(unplayed, 'deleted-id')).toBe('first');
  });
});
