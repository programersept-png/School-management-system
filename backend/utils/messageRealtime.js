const clients = new Map();

const getClientKey = ({ id, model }) => `${model}:${String(id)}`;

const addClient = (identity, response) => {
  const key = getClientKey(identity);
  const connected = clients.get(key) || new Set();
  connected.add(response);
  clients.set(key, connected);
  return () => {
    connected.delete(response);
    if (!connected.size) clients.delete(key);
  };
};

const publishToAccount = (identity, event, payload) => {
  if (!identity?.id || !identity?.model) return;
  const connected = clients.get(getClientKey(identity));
  if (!connected) return;
  const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  connected.forEach((response) => {
    if (response.destroyed || response.writableEnded) {
      connected.delete(response);
      return;
    }
    response.write(frame);
  });
};

module.exports = { addClient, publishToAccount };
