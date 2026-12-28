/**
 * Integration point for the school bulk SMS gateway.
 *
 * Contract for the future gateway adapter:
 *   sendParentSmsBroadcast({ scope, recipients, reportTerm })
 *   recipients: [{ phone, message }]
 *
 * Keep provider credentials in backend environment variables. Replace this
 * prototype response with the authenticated backend API call when its gateway
 * endpoint and request contract are available.
 */
export const sendParentSmsBroadcast = async ({ recipients = [] }) => ({
  status: 'gateway-not-configured',
  recipientCount: recipients.length,
  sentCount: 0,
  message: 'The bulk SMS gateway is not connected yet. This broadcast is prepared, but no messages were sent.'
});
