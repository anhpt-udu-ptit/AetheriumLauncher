export type AccountType = 'Microsoft';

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
}

export interface DeviceCodeResponse {
  user_code: string;
  device_code: string;
  verification_uri: string;
  expires_in: number;
  interval: number;
}
