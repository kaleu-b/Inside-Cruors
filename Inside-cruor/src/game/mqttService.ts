import mqtt from "mqtt";

export const mqttClientId = `player-${Math.random().toString(16).substring(2, 10)}`;

export const mqttService = mqtt.connect("wss://mqtt.feira-de-jogos.dev.br", {
  clientId: mqttClientId,
});

mqttService.on("connect", () => {
  console.log(`[MQTT] Conectado! ClientId: ${mqttClientId}`);
});

mqttService.on("error", (err) => {
  console.error(`[MQTT] Erro: ${err.message}`);
});

mqttService.on("close", () => {
  console.warn(`[MQTT] Conexão encerrada.`);
});

mqttService.on("reconnect", () => {
  console.log(`[MQTT] Reconectando...`);
});

// Tópicos
export const TOPIC_LOBBY = "inside-cruors/lobby";
export const topicRoom = (room: string) => `inside-cruors/${room}/lobby`;
export const topicGame = (room: string) => `inside-cruors/${room}/game`;
