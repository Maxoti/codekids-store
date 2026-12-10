import { config } from './config';

const BASE_URL =
  config.mpesa.env === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke';
const TIMEOUT_MS = 20_000;
const UNREACHABLE_MESSAGE = 'M-Pesa is not reachable right now. Please try again in a moment.';

/** `message` is for the logs, `userMessage` is safe to show the buyer. */
/** `message` is for the logs, `userMessage` is safe to show the buyer. */
export class MpesaError extends Error {
  constructor(
    message: string,
    public readonly userMessage: string,
    /** True when the request may have reached Safaricom, so the buyer might still get a prompt. */
    public readonly outcomeUnknown = false,
  ) {
    super(message);
    this.name = 'MpesaError';
  }
}

interface DarajaResponse {
  ok: boolean;
  status: number;
  data: Record<string, unknown>;
}
let cachedToken: { value: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) return cachedToken.value;

  const credentials = Buffer.from(
    `${config.mpesa.consumerKey}:${config.mpesa.consumerSecret}`,
  ).toString('base64');

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/oauth/v1/generate?grant_type=client_credentials`, {
      headers: { Authorization: `Basic ${credentials}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new MpesaError(`Daraja token request failed: ${describe(err)}`, UNREACHABLE_MESSAGE);
  }

  if (!res.ok) {
    throw new MpesaError(`Daraja token request failed: HTTP ${res.status}`, UNREACHABLE_MESSAGE);
  }

  const data = (await res.json()) as { access_token?: string; expires_in?: string };
  if (!data.access_token) {
    throw new MpesaError('Daraja token response had no access_token', UNREACHABLE_MESSAGE);
  }

  const seconds = Number(data.expires_in) || 3599;
  cachedToken = { value: data.access_token, expiresAt: Date.now() + (seconds - 60) * 1000 };
  return cachedToken.value;
}

async function darajaPost(path: string, body: Record<string, unknown>): Promise<DarajaResponse> {
  const token = await getAccessToken();

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new MpesaError(`Daraja request to ${path} failed: ${describe(err)}`, UNREACHABLE_MESSAGE, true);
  }

  if (res.status === 401) cachedToken = null;

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    // Empty or non-JSON body: leave data empty.
  }
  return { ok: res.ok, status: res.status, data };
}

/** Daraja wants East Africa Time as YYYYMMDDHHmmss. */
function timestamp(): string {
  const eat = new Date(Date.now() + 3 * 60 * 60 * 1000);
  return eat.toISOString().replace(/[-:T]/g, '').slice(0, 14);
}

function password(ts: string): string {
  return Buffer.from(`${config.mpesa.shortcode}${config.mpesa.passkey}${ts}`).toString('base64');
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export interface StkPushResult {
  merchantRequestId: string;
  checkoutRequestId: string;
}

/**
 * Sends the M-Pesa prompt to the buyer's phone.
 * Note: the callback path avoids the word "mpesa", which Safaricom can reject in callback URLs.
 */
export async function stkPush(input: { phone: string; amountKes: number }): Promise<StkPushResult> {
  const ts = timestamp();
  const callbackUrl = `${config.publicApiUrl}/api/payments/callback/${config.mpesa.callbackSecret}`;

  const { ok, status, data } = await darajaPost('/mpesa/stkpush/v1/processrequest', {
    BusinessShortCode: config.mpesa.shortcode,
    Password: password(ts),
    Timestamp: ts,
    TransactionType: config.mpesa.transactionType,
    Amount: input.amountKes,
    PartyA: input.phone,
    PartyB: config.mpesa.partyB,
    PhoneNumber: input.phone,
    CallBackURL: callbackUrl,
    AccountReference: 'CodeKids',
    TransactionDesc: 'eBook order',
  });

  const checkoutRequestId = data.CheckoutRequestID;
  const merchantRequestId = data.MerchantRequestID;

  if (
    !ok ||
    String(data.ResponseCode) !== '0' ||
    typeof checkoutRequestId !== 'string' ||
    typeof merchantRequestId !== 'string'
  ) {
    const detail = String(data.errorMessage ?? data.ResponseDescription ?? `HTTP ${status}`);
    throw new MpesaError(
      `STK push rejected: ${detail}`,
      'We could not send the M-Pesa prompt. Please check the number and try again.',
    );
  }

  return { merchantRequestId, checkoutRequestId };
}

export type StkQueryOutcome =
  | { state: 'paid' }
  | { state: 'failed'; code: number; desc: string }
  | { state: 'pending' };

/** Asks Safaricom what happened to a prompt. Used when the callback never arrives. */
export async function stkQuery(checkoutRequestId: string): Promise<StkQueryOutcome> {
  const ts = timestamp();
  const { ok, data } = await darajaPost('/mpesa/stkpushquery/v1/query', {
    BusinessShortCode: config.mpesa.shortcode,
    Password: password(ts),
    Timestamp: ts,
    CheckoutRequestID: checkoutRequestId,
  });

  // While the buyer is still looking at the prompt Daraja answers with an error: treat it as pending.
  if (!ok || data.ResultCode === undefined) return { state: 'pending' };

  const code = Number(data.ResultCode);
  if (Number.isNaN(code)) return { state: 'pending' };
  if (code === 0) return { state: 'paid' };
  return { state: 'failed', code, desc: String(data.ResultDesc ?? '') };
}
