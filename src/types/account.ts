export type AccountType =
  | 'Offline'
  | 'Microsoft'
  | 'ElyBy'
  | 'LittleSkin'
  | 'CustomYggdrasil';

export type SkinVariant = 'Classic' | 'Slim';

export interface AccountProfile {
  id: string;
  username: string;
  uuid: string;
  account_type: AccountType;
  access_token: string;
  refresh_token?: string | null;
  expires_at?: number | null;
  skin_url?: string | null;
  cape_url?: string | null;
  skin_variant: SkinVariant;
  yggdrasil_auth_url?: string | null;
  local_skin_enabled: boolean;
}

export interface DeviceCodeResponse {
  user_code: string;
  device_code: string;
  verification_uri: string;
  expires_in: number;
  interval: number;
}
