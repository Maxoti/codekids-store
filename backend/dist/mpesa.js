"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MpesaError = void 0;
exports.stkPush = stkPush;
exports.stkQuery = stkQuery;
const config_1 = require("./config");
const BASE_URL = config_1.config.mpesa.env === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke';
const TIMEOUT_MS = 20_000;
const UNREACHABLE_MESSAGE = 'M-Pesa is not reachable right now. Please try again in a moment.';
/** `message` is for the logs, `userMessage` is safe to show the buyer. */
/** `message` is for the logs, `userMessage` is safe to show the buyer. */
class MpesaError extends Error {
    userMessage;
    outcomeUnknown;
    constructor(message, userMessage, 
    /** True when the request may have reached Safaricom, so the buyer might still get a prompt. */
    outcomeUnknown = false) {
        super(message);
        this.userMessage = userMessage;
        this.outcomeUnknown = outcomeUnknown;
        this.name = 'MpesaError';
    }
}
exports.MpesaError = MpesaError;
let cachedToken = null;
async function getAccessToken() {
    if (cachedToken && Date.now() < cachedToken.expiresAt)
        return cachedToken.value;
    const credentials = Buffer.from(`${config_1.config.mpesa.consumerKey}:${config_1.config.mpesa.consumerSecret}`).toString('base64');
    let res;
    try {
        res = await fetch(`${BASE_URL}/oauth/v1/generate?grant_type=client_credentials`, {
            headers: { Authorization: `Basic ${credentials}` },
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
    }
    catch (err) {
        throw new MpesaError(`Daraja token request failed: ${describe(err)}`, UNREACHABLE_MESSAGE);
    }
    if (!res.ok) {
        throw new MpesaError(`Daraja token request failed: HTTP ${res.status}`, UNREACHABLE_MESSAGE);
    }
    const data = (await res.json());
    if (!data.access_token) {
        throw new MpesaError('Daraja token response had no access_token', UNREACHABLE_MESSAGE);
    }
    const seconds = Number(data.expires_in) || 3599;
    cachedToken = { value: data.access_token, expiresAt: Date.now() + (seconds - 60) * 1000 };
    return cachedToken.value;
}
async function darajaPost(path, body) {
    const token = await getAccessToken();
    let res;
    try {
        res = await fetch(`${BASE_URL}${path}`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
    }
    catch (err) {
        throw new MpesaError(`Daraja request to ${path} failed: ${describe(err)}`, UNREACHABLE_MESSAGE, true);
    }
    if (res.status === 401)
        cachedToken = null;
    let data = {};
    try {
        data = (await res.json());
    }
    catch {
        // Empty or non-JSON body: leave data empty.
    }
    return { ok: res.ok, status: res.status, data };
}
/** Daraja wants East Africa Time as YYYYMMDDHHmmss. */
function timestamp() {
    const eat = new Date(Date.now() + 3 * 60 * 60 * 1000);
    return eat.toISOString().replace(/[-:T]/g, '').slice(0, 14);
}
function password(ts) {
    return Buffer.from(`${config_1.config.mpesa.shortcode}${config_1.config.mpesa.passkey}${ts}`).toString('base64');
}
function describe(err) {
    return err instanceof Error ? err.message : String(err);
}
/**
 * Sends the M-Pesa prompt to the buyer's phone.
 * Note: the callback path avoids the word "mpesa", which Safaricom can reject in callback URLs.
 */
async function stkPush(input) {
    const ts = timestamp();
    const callbackUrl = `${config_1.config.publicApiUrl}/api/payments/callback/${config_1.config.mpesa.callbackSecret}`;
    const { ok, status, data } = await darajaPost('/mpesa/stkpush/v1/processrequest', {
        BusinessShortCode: config_1.config.mpesa.shortcode,
        Password: password(ts),
        Timestamp: ts,
        TransactionType: config_1.config.mpesa.transactionType,
        Amount: input.amountKes,
        PartyA: input.phone,
        PartyB: config_1.config.mpesa.partyB,
        PhoneNumber: input.phone,
        CallBackURL: callbackUrl,
        AccountReference: 'CodeKids',
        TransactionDesc: 'eBook order',
    });
    const checkoutRequestId = data.CheckoutRequestID;
    const merchantRequestId = data.MerchantRequestID;
    if (!ok ||
        String(data.ResponseCode) !== '0' ||
        typeof checkoutRequestId !== 'string' ||
        typeof merchantRequestId !== 'string') {
        const detail = String(data.errorMessage ?? data.ResponseDescription ?? `HTTP ${status}`);
        throw new MpesaError(`STK push rejected: ${detail}`, 'We could not send the M-Pesa prompt. Please check the number and try again.');
    }
    return { merchantRequestId, checkoutRequestId };
}
/** Asks Safaricom what happened to a prompt. Used when the callback never arrives. */
async function stkQuery(checkoutRequestId) {
    const ts = timestamp();
    const { ok, data } = await darajaPost('/mpesa/stkpushquery/v1/query', {
        BusinessShortCode: config_1.config.mpesa.shortcode,
        Password: password(ts),
        Timestamp: ts,
        CheckoutRequestID: checkoutRequestId,
    });
    // While the buyer is still looking at the prompt Daraja answers with an error: treat it as pending.
    if (!ok || data.ResultCode === undefined)
        return { state: 'pending' };
    const code = Number(data.ResultCode);
    if (Number.isNaN(code))
        return { state: 'pending' };
    if (code === 0)
        return { state: 'paid' };
    return { state: 'failed', code, desc: String(data.ResultDesc ?? '') };
}
