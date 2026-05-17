import mqtt from "mqtt";

const room =
  new URLSearchParams(window.location.search).get("room") ||
  Math.random().toString(16).substring(2, 10);

export const mqttTopic = `inside-cruors/${room}`;
export const mqttClientId = `player-${Math.random().toString(16).substring(2, 10)}`;

export const mqttService = mqtt.connect("wss://mqtt.feira-de-jogos.dev.br", {
  clientId: mqttClientId,
});

mqttService.on("connect", () => {
  console.log(`[MQTT] Conectado ao broker! ClientId: ${mqttClientId}`);
  console.log(`[MQTT] Sala: ${room} | Tópico: ${mqttTopic}`);
});

mqttService.on("error", (err) => {
  console.error(`[MQTT] Erro de conexão: ${err.message}`);
});

mqttService.on("close", () => {
  console.warn(`[MQTT] Conexão encerrada.`);
});

mqttService.on("reconnect", () => {
  console.log(`[MQTT] Reconectando...`);
});
