export type OrderStatus = 'pending' | 'paid' | 'failed';

export interface CatalogBook {
  slug: string;
  title: string;
  priceKes: number;
  privateStorageKey: string;
}

export interface OrderRow {
  id: string;
  phone: string;
  email: string;
  amount_kes: number;
  status: OrderStatus;
  merchant_request_id: string | null;
  checkout_request_id: string | null;
  mpesa_receipt: string | null;
  result_code: number | null;
  result_desc: string | null;
  failure_message: string | null;
  created_at: Date;
  paid_at: Date | null;
  last_queried_at: Date | null;
  email_sent_at: Date | null;
}

export interface OrderItemRow {
  id: string; // BIGSERIAL comes back from pg as a string
  order_id: string;
  slug: string;
  title: string;
  price_kes: number;
  download_token: string;
  token_expires_at: Date | null;
  download_count: number;
}

/** What the storefront receives for each unlocked book. */
export interface DownloadLink {
  slug: string;
  title: string;
  url: string;
}

/** What GET /api/orders/:id returns. Matches the storefront's fetchOrder(). */
export interface PublicOrder {
  status: OrderStatus;
  message?: string;
  downloads?: DownloadLink[];
}

export interface StkCallbackItem {
  Name: string;
  Value?: string | number;
}

export interface StkCallbackBody {
  Body?: {
    stkCallback?: {
      MerchantRequestID?: string;
      CheckoutRequestID?: string;
      ResultCode?: number | string;
      ResultDesc?: string;
      CallbackMetadata?: { Item?: StkCallbackItem[] };
    };
  };
}
