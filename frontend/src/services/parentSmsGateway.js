import api from './api';

const createBroadcastId = () => {
  if (typeof window !== 'undefined' && typeof window.crypto?.randomUUID === 'function') return window.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
};

const uncertainBroadcastIds = new Map();

export const sendParentSmsBroadcast = async ({ scope, recipients = [], reportTerm }) => {
  const request = { scope, reportTerm, recipients };
  const fingerprint = JSON.stringify(request);
  const broadcastId = uncertainBroadcastIds.get(fingerprint) || createBroadcastId();
  try {
    const { data } = await api.post('/parent-sms/broadcast', {
      broadcastId,
      ...request
    }, { timeout: 120000 });
    uncertainBroadcastIds.delete(fingerprint);
    return data;
  } catch (error) {
    const retryWithSameId = !error.response || ['error', 'gateway_error'].includes(error.response.data?.code);
    if (retryWithSameId) uncertainBroadcastIds.set(fingerprint, broadcastId);
    else uncertainBroadcastIds.delete(fingerprint);
    throw error;
  }
};
