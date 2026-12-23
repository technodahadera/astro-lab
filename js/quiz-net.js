/* חיבור MQTT מעל WSS לחידון החי. בלי חשבון ובלי שרת משלנו. */
(function () {
  const BROKERS = [
    { id: "hivemq", url: "wss://broker.hivemq.com:8884/mqtt" },
    { id: "emqx", url: "wss://broker.emqx.io:8084/mqtt" }
  ];

  function topic(pin, leaf) {
    return "technoda/astro-lab/m11/" + String(pin) + "/" + leaf;
  }

  function parse(payload) {
    try {
      return JSON.parse(String(payload));
    } catch (e) {
      return null;
    }
  }

  function brokerById(id) {
    return BROKERS.find((b) => b.id === id) || null;
  }

  function connectOnce(url, clientId) {
    return new Promise((resolve, reject) => {
      if (typeof mqtt === "undefined") {
        reject(new Error("ספריית MQTT לא נטענה"));
        return;
      }
      const client = mqtt.connect(url, {
        clientId: clientId,
        clean: true,
        reconnectPeriod: 1500,
        connectTimeout: 8000,
        protocolVersion: 4,
        keepalive: 20,
        resubscribe: true
      });
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        client.end(true);
        reject(new Error("timeout " + url));
      }, 7000);
      client.on("connect", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(client);
      });
      client.on("error", (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        client.end(true);
        reject(err || new Error("mqtt error"));
      });
    });
  }

  async function connect(clientId, preferredId) {
    if (preferredId) {
      const broker = brokerById(preferredId);
      if (!broker) throw new Error("ערוץ לא מוכר");
      const client = await connectOnce(broker.url, clientId + "-" + broker.id);
      return { client: client, broker: broker.url, brokerId: broker.id };
    }
    let lastError = null;
    for (let i = 0; i < BROKERS.length; i++) {
      try {
        const client = await connectOnce(BROKERS[i].url, clientId + "-" + BROKERS[i].id);
        return { client: client, broker: BROKERS[i].url, brokerId: BROKERS[i].id };
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError || new Error("לא ניתן להתחבר לשרת המשחק");
  }

  async function connectAll(clientId) {
    const connected = [];
    await Promise.all(BROKERS.map(async (broker) => {
      try {
        const client = await connectOnce(broker.url, clientId + "-" + broker.id);
        connected.push({ client: client, broker: broker.url, brokerId: broker.id });
      } catch (e) {}
    }));
    if (!connected.length) throw new Error("לא ניתן להתחבר לשרת המשחק");
    return connected;
  }

  function publish(client, pin, leaf, data, retain) {
    if (!client || !client.connected) return;
    client.publish(topic(pin, leaf), JSON.stringify(data), {
      qos: 0,
      retain: !!retain
    });
  }

  function listen(client, handler) {
    client.on("message", (got, payload) => {
      const data = parse(payload);
      if (data) handler(got, data);
    });
  }

  function subscribe(client, pin, leaf) {
    client.subscribe(topic(pin, leaf));
  }

  window.QuizNet = {
    BROKERS: BROKERS,
    topic: topic,
    connect: connect,
    connectAll: connectAll,
    publish: publish,
    subscribe: subscribe,
    listen: listen,
    parse: parse
  };
})();
