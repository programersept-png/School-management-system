// Load the backend-local environment when this module is imported directly
// (for example, by a worker or test entry point outside server.js).
require('dotenv').config({ path: require('node:path').resolve(__dirname, '../.env') });

const GATEWAY_BASE_URL = (process.env.SCHOOLHUB_GATEWAY_BASE_URL || 'https://gateway.schoolhub.rw/api/v1').replace(/\/+$/, '');
const GATEWAY_API_KEY = (process.env.SCHOOLHUB_GATEWAY_API_KEY || process.env.SCHOOLHUB_TEWAY_API_KEY || '').trim();
const GATEWAY_SENDER = process.env.SCHOOLHUB_GATEWAY_SENDER || '';
const MAX_RECIPIENTS_PER_REQUEST = 500;
const MAX_RECIPIENTS_PER_BROADCAST = 1500;
const MAX_MESSAGE_LENGTH = 1530;
const REQUEST_TIMEOUT_MS = 15000;
const WORKER_COUNT = 3;

const normalizeRwandanPhone = (value) => {
  const compact = String(value || '').trim().replace(/[^\d+]/g, '');
  if (/^07\d{8}$/.test(compact)) return `+250${compact.slice(1)}`;
  if (/^2507\d{8}$/.test(compact)) return `+${compact}`;
  if (/^\+2507\d{8}$/.test(compact)) return compact;
  return null;
};

const createGatewayError = (message, status = 502, code = 'gateway_error') => {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
};

const postMessage = async ({ recipients, message, idempotencyKey }) => {
  const body = { to: recipients, message };
  if (GATEWAY_SENDER) body.sender = GATEWAY_SENDER;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(`${GATEWAY_BASE_URL}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${GATEWAY_API_KEY}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey
        },
        body: JSON.stringify(body),
        signal: controller.signal
      });
      let result = null;
      try {
        result = await response.json();
      } catch {
        result = null;
      }

      if (!response.ok) {
        const providerError = result?.error || {};
        throw createGatewayError(
          typeof providerError.message === 'string' ? providerError.message : 'The SMS gateway rejected this request.',
          response.status,
          typeof providerError.code === 'string' ? providerError.code : 'gateway_error'
        );
      }
      if (!result || typeof result.id !== 'string' || typeof result.status !== 'string') {
        throw createGatewayError('The SMS gateway returned an unexpected response.');
      }

      return {
        id: result.id,
        status: result.status,
        recipients: Number.isInteger(result.recipients) ? result.recipients : recipients.length
      };
    } catch (error) {
      const networkCode = typeof error.cause?.code === 'string' ? error.cause.code : '';
      const canRetryConnect = attempt === 0 && networkCode === 'UND_ERR_CONNECT_TIMEOUT';
      if (canRetryConnect) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        continue;
      }
      if (error.name === 'AbortError') {
        throw createGatewayError('The SMS gateway request timed out. Retry the same broadcast to use its idempotency key.');
      }
      if (Number.isInteger(error.status)) throw error;
      throw createGatewayError(`Could not reach the SchoolHub SMS gateway${networkCode ? ` (${networkCode})` : ''}.`);
    } finally {
      clearTimeout(timeout);
    }
  }

  throw createGatewayError('Could not reach the SchoolHub SMS gateway.');
};

const sendParentSmsBroadcast = async ({ recipients, broadcastId }) => {
  if (!GATEWAY_API_KEY) {
    throw createGatewayError('The SchoolHub SMS gateway key is not configured on the server.', 503, 'gateway_not_configured');
  }
  if (!Array.isArray(recipients) || recipients.length < 1 || recipients.length > MAX_RECIPIENTS_PER_BROADCAST) {
    throw createGatewayError(`Choose between 1 and ${MAX_RECIPIENTS_PER_BROADCAST} parent phone numbers.`, 400, 'invalid_recipients');
  }
  if (typeof broadcastId !== 'string' || !/^[a-f0-9-]{36}$/i.test(broadcastId)) {
    throw createGatewayError('Create a valid broadcast request before sending.', 400, 'invalid_broadcast_id');
  }

  const normalizedRecipients = [];
  const usedPhones = new Set();
  for (const recipient of recipients) {
    const phone = normalizeRwandanPhone(recipient?.phone);
    const message = typeof recipient?.message === 'string' ? recipient.message.trim() : '';
    if (!phone) throw createGatewayError('All recipients must have a valid Rwandan mobile number.', 400, 'invalid_phone');
    if (usedPhones.has(phone)) throw createGatewayError('A phone number appears more than once in this broadcast.', 400, 'duplicate_phone');
    if (!message || Array.from(message).length > MAX_MESSAGE_LENGTH) {
      throw createGatewayError(`Each message must contain 1 to ${MAX_MESSAGE_LENGTH} characters.`, 400, 'invalid_message');
    }
    usedPhones.add(phone);
    normalizedRecipients.push({ phone, message });
  }

  const recipientsByMessage = new Map();
  normalizedRecipients.forEach(({ phone, message }) => {
    const phones = recipientsByMessage.get(message) || [];
    phones.push(phone);
    recipientsByMessage.set(message, phones);
  });

  const requests = [];
  recipientsByMessage.forEach((phones, message) => {
    for (let offset = 0; offset < phones.length; offset += MAX_RECIPIENTS_PER_REQUEST) {
      requests.push({ message, recipients: phones.slice(offset, offset + MAX_RECIPIENTS_PER_REQUEST) });
    }
  });

  const results = new Array(requests.length);
  let nextRequestIndex = 0;
  let stopAfterError = false;
  let stopReason = '';
  const stopCodes = new Set(['invalid_key', 'not_enough_credits', 'not_allowed', 'too_many_requests', 'paused', 'error', 'gateway_error', 'idempotency_conflict']);

  const runWorker = async () => {
    while (!stopAfterError) {
      const requestIndex = nextRequestIndex;
      nextRequestIndex += 1;
      if (requestIndex >= requests.length) return;
      const request = requests[requestIndex];
      try {
        const result = await postMessage({
          ...request,
          idempotencyKey: `${broadcastId}-${requestIndex}`
        });
        results[requestIndex] = { ok: true, recipients: result.recipients, phones: request.recipients };
      } catch (error) {
        results[requestIndex] = { ok: false, recipients: request.recipients.length, code: error.code, message: error.message };
        if (stopCodes.has(error.code)) {
          stopReason = error.message;
          stopAfterError = true;
        }
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(WORKER_COUNT, requests.length) }, runWorker));

  const acceptedCount = results.reduce((total, result) => total + (result?.ok ? result.recipients : 0), 0);
  const recipientCount = normalizedRecipients.length;
  const failures = results.filter((result) => result && !result.ok);
  const unattemptedCount = results.reduce((total, result, index) => (
    total + (!result && index >= nextRequestIndex ? requests[index].recipients.length : 0)
  ), 0);
  const failureCodes = [...new Set(failures.map((result) => result.code))];
  const failureMessages = [...new Set(failures.map((result) => result.message).filter(Boolean))];
  if (stopReason && !failureMessages.includes(stopReason)) failureMessages.push(stopReason);

  const status = acceptedCount === recipientCount ? 'queued' : acceptedCount > 0 ? 'partial' : 'error';
  const message = status === 'queued'
    ? `The gateway queued ${acceptedCount} SMS message${acceptedCount === 1 ? '' : 's'}. Delivery status may update later.`
    : `The gateway accepted ${acceptedCount} of ${recipientCount} SMS messages.${unattemptedCount ? ` ${unattemptedCount} recipient${unattemptedCount === 1 ? '' : 's'} were not attempted.` : ''}${failureCodes.length ? ` ${failureCodes.slice(0, 3).join(', ')}.` : ''}${failureMessages.length ? ` ${failureMessages.slice(0, 2).join(' ')}` : ''}`;

  return {
    status,
    message,
    recipientCount,
    acceptedCount,
    acceptedPhones: results.filter((result) => result?.ok).flatMap((result) => result.phones),
    unattemptedCount,
    gatewayMessageCount: results.filter((result) => result?.ok).length
  };
};

module.exports = { normalizeRwandanPhone, sendParentSmsBroadcast };
