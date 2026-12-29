import { DiscoveryLostItemDetail } from './location';
import { FoundCatalogDetailPayload } from './operations';

export type DiscoveryDetailResult =
  | (FoundCatalogDetailPayload & {
      itemType: 'FOUND';
      geo: {
        latitude: number | null;
        longitude: number | null;
        location_address: string | null;
        city: string | null;
        area: string | null;
        pincode: string | null;
        hasCoordinates: boolean;
      };
    })
  | DiscoveryLostItemDetail;
