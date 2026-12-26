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

export interface MojangCapeInfo {
  id: string;
  state: string;
  url: string;
  alias: string;
}

export interface MojangCosmeticsProfile {
  skin_url?: string | null;
  skin_variant: SkinVariant;
  capes: MojangCapeInfo[];
  active_cape_id?: string | null;
}

export interface MojangSkinLookupResult {
  username: string;
  uuid: string;
  skin_url: string;
  variant: SkinVariant;
}

export interface SavedSkinOutfit {
  id: string;
  name: string;
  skin_url: string;
  variant: SkinVariant;
  cape_id?: string | null;
  cape_url?: string | null;
  cape_alias?: string | null;
  created_at: string;
}
