import { Scene } from "phaser";
import { mqttService, mqttClientId, TOPIC_LOBBY, topicRoom } from "../mqttService";

interface RoomInfo {
  id: string;
  host: string;
  players: number; // 1 ou 2
  lastSeen: number;
}

export class Lobby extends Scene {
  private rooms: Map<string, RoomInfo> = new Map();
  private roomItems: Phaser.GameObjects.Container[] = [];
  private roomListContainer!: Phaser.GameObjects.Container;
  private statusText!: Phaser.GameObjects.Text;
  private inputText: string = "";
  private inputDisplay!: Phaser.GameObjects.Text;
  private inputCursor!: Phaser.GameObjects.Text;
  private cursorVisible = true;
  private myRoom: string | null = null;
  private heartbeatTimer: any = null;

  constructor() {
    super("Lobby");
  }

  create() {
    const W = this.scale.width;
    const H = this.scale.height;

    // ── fundo ────────────────────────────────────────────────────────────────
    this.add.rectangle(0, 0, W, H, 0x0a0a1a).setOrigin(0, 0);

    // grade de pontos decorativa
    const dots = this.add.graphics();
    dots.fillStyle(0x1a1a3a, 1);
    for (let x = 0; x < W; x += 32)
      for (let y = 0; y < H; y += 32)
        dots.fillRect(x, y, 2, 2);

    // ── título ───────────────────────────────────────────────────────────────
    this.add.text(W / 2, 48, "INSIDE CRUORS", {
      fontSize: "36px",
      color: "#e8d5a3",
      fontFamily: "monospace",
      stroke: "#7b5a2a",
      strokeThickness: 4,
    }).setOrigin(0.5);

    this.add.text(W / 2, 88, "Selecione ou crie uma sala", {
      fontSize: "14px",
      color: "#888",
      fontFamily: "monospace",
    }).setOrigin(0.5);

    // ── painel esquerdo: lista de salas ──────────────────────────────────────
    const panelX = 40;
    const panelY = 120;
    const panelW = 560;
    const panelH = 560;

    this.add.rectangle(panelX, panelY, panelW, panelH, 0x111122, 0.9)
      .setOrigin(0, 0)
      .setStrokeStyle(1, 0x334);

    this.add.text(panelX + 16, panelY + 12, "SALAS DISPONÍVEIS", {
      fontSize: "12px",
      color: "#e8d5a3",
      fontFamily: "monospace",
    });

    // cabeçalho da tabela
    this.add.text(panelX + 16, panelY + 36, "SALA", { fontSize: "11px", color: "#666", fontFamily: "monospace" });
    this.add.text(panelX + 260, panelY + 36, "JOGADORES", { fontSize: "11px", color: "#666", fontFamily: "monospace" });
    this.add.text(panelX + 400, panelY + 36, "ENTRAR", { fontSize: "11px", color: "#666", fontFamily: "monospace" });

    this.add.rectangle(panelX, panelY + 55, panelW, 1, 0x334).setOrigin(0, 0);

    this.roomListContainer = this.add.container(panelX, panelY + 60);

    // ── painel direito: criar sala ───────────────────────────────────────────
    const rightX = 620;
    const rightY = 120;
    const rightW = 360;

    this.add.rectangle(rightX, rightY, rightW, 260, 0x111122, 0.9)
      .setOrigin(0, 0)
      .setStrokeStyle(1, 0x334);

    this.add.text(rightX + 16, rightY + 12, "CRIAR NOVA SALA", {
      fontSize: "12px",
      color: "#e8d5a3",
      fontFamily: "monospace",
    });

    this.add.text(rightX + 16, rightY + 50, "Nome da sala:", {
      fontSize: "12px",
      color: "#aaa",
      fontFamily: "monospace",
    });

    // caixa de input
    const inputBox = this.add.rectangle(rightX + 16, rightY + 72, rightW - 32, 36, 0x1a1a2e)
      .setOrigin(0, 0)
      .setStrokeStyle(1, 0x556);

    this.inputDisplay = this.add.text(rightX + 24, rightY + 82, "", {
      fontSize: "14px",
      color: "#fff",
      fontFamily: "monospace",
    });

    this.inputCursor = this.add.text(rightX + 24, rightY + 82, "|", {
      fontSize: "14px",
      color: "#e8d5a3",
      fontFamily: "monospace",
    });

    // piscar cursor
    this.time.addEvent({
      delay: 500,
      loop: true,
      callback: () => {
        this.cursorVisible = !this.cursorVisible;
        this.inputCursor.setVisible(this.cursorVisible);
      },
    });

    // captura teclado
    this.input.keyboard!.on("keydown", (event: KeyboardEvent) => {
      if (event.key === "Backspace") {
        this.inputText = this.inputText.slice(0, -1);
      } else if (event.key === "Enter") {
        this.criarSala();
      } else if (event.key.length === 1 && this.inputText.length < 20) {
        this.inputText += event.key;
      }
      this.inputDisplay.setText(this.inputText);
      this.inputCursor.setX(rightX + 24 + this.inputDisplay.width + 2);
    });

    // botão criar
    const btnCriar = this.add.rectangle(rightX + 16, rightY + 130, rightW - 32, 40, 0x2a5a2a)
      .setOrigin(0, 0)
      .setStrokeStyle(1, 0x4a9a4a)
      .setInteractive({ useHandCursor: true });

    this.add.text(rightX + rightW / 2, rightY + 150, "CRIAR SALA", {
      fontSize: "14px",
      color: "#7fcc7f",
      fontFamily: "monospace",
    }).setOrigin(0.5);

    btnCriar.on("pointerdown", () => this.criarSala());
    btnCriar.on("pointerover", () => btnCriar.setFillStyle(0x3a7a3a));
    btnCriar.on("pointerout", () => btnCriar.setFillStyle(0x2a5a2a));

    // ── status bar ───────────────────────────────────────────────────────────
    this.statusText = this.add.text(W / 2, H - 24, "Conectando ao broker MQTT...", {
      fontSize: "11px",
      color: "#666",
      fontFamily: "monospace",
    }).setOrigin(0.5);

    // ── MQTT ─────────────────────────────────────────────────────────────────
    const onConnect = () => {
      this.statusText.setText(`Conectado  •  ID: ${mqttClientId}`).setColor("#4a4");

      // Subscreve ao lobby global para ouvir heartbeats de salas
      mqttService.subscribe(TOPIC_LOBBY);
    };

    if (mqttService.connected) {
      onConnect();
    } else {
      mqttService.once("connect", onConnect);
    }

    const messageHandler = (topic: string, message: Buffer) => {
      if (topic !== TOPIC_LOBBY) return;
      let data: any;
      try { data = JSON.parse(message.toString()); } catch { return; }

      if (data.type === "room-heartbeat") {
        this.rooms.set(data.room, {
          id: data.room,
          host: data.host,
          players: data.players,
          lastSeen: Date.now(),
        });
        this.renderRoomList();
      }
    };

    mqttService.on("message", messageHandler);

    // Remove salas inativas (sem heartbeat por 6s)
    this.time.addEvent({
      delay: 3000,
      loop: true,
      callback: () => {
        const now = Date.now();
        let changed = false;
        this.rooms.forEach((r, k) => {
          if (now - r.lastSeen > 6000) { this.rooms.delete(k); changed = true; }
        });
        if (changed) this.renderRoomList();
      },
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      mqttService.off("message", messageHandler);
      mqttService.unsubscribe(TOPIC_LOBBY);
      if (this.heartbeatTimer) this.heartbeatTimer.remove();
    });
  }

  private criarSala() {
    const nome = this.inputText.trim().replace(/[^a-zA-Z0-9_\-]/g, "") || "";
    if (!nome) {
      this.statusText.setText("Digite um nome para a sala!").setColor("#c44");
      return;
    }

    const roomId = nome.toLowerCase();
    this.entrarNaSala(roomId, true);
  }

  private entrarNaSala(roomId: string, isHost = false) {
    // Para o heartbeat se estava criando
    if (this.heartbeatTimer) this.heartbeatTimer.remove();
    this.myRoom = roomId;

    // Se é host, emite heartbeat imediato para anunciar a sala
    if (isHost) {
      this.publicarHeartbeat(roomId, 1);
      this.heartbeatTimer = this.time.addEvent({
        delay: 2000,
        loop: true,
        callback: () => this.publicarHeartbeat(roomId, 1),
      });
    }

    this.cameras.main.fadeOut(400, 0, 0, 0);
    this.cameras.main.once("camerafadeoutcomplete", () => {
      this.scene.start("SelecionaPersonagem", { room: roomId, isHost });
    });
  }

  private publicarHeartbeat(roomId: string, players: number) {
    if (!mqttService.connected) return;
    mqttService.publish(TOPIC_LOBBY, JSON.stringify({
      type: "room-heartbeat",
      room: roomId,
      host: mqttClientId,
      players,
    }));
  }

  private renderRoomList() {
    // Limpa lista anterior
    this.roomListContainer.removeAll(true);

    const list = Array.from(this.rooms.values());

    if (list.length === 0) {
      this.roomListContainer.add(
        this.add.text(16, 8, "Nenhuma sala disponível no momento.", {
          fontSize: "12px",
          color: "#555",
          fontFamily: "monospace",
        })
      );
      return;
    }

    list.forEach((room, i) => {
      const y = i * 48;
      const rowBg = this.add.rectangle(0, y, 560, 44, i % 2 === 0 ? 0x0d0d22 : 0x111128)
        .setOrigin(0, 0);

      const nameText = this.add.text(16, y + 14, room.id, {
        fontSize: "13px",
        color: "#ccc",
        fontFamily: "monospace",
      });

      const playersColor = room.players >= 2 ? "#c44" : "#7fcc7f";
      const playersText = this.add.text(260, y + 14, `${room.players}/2`, {
        fontSize: "13px",
        color: playersColor,
        fontFamily: "monospace",
      });

      if (room.players < 2) {
        const btn = this.add.rectangle(400, y + 8, 100, 28, 0x1a3a5a)
          .setOrigin(0, 0)
          .setStrokeStyle(1, 0x3a6a9a)
          .setInteractive({ useHandCursor: true });

        const btnText = this.add.text(450, y + 22, "ENTRAR", {
          fontSize: "11px",
          color: "#7ab",
          fontFamily: "monospace",
        }).setOrigin(0.5);

        btn.on("pointerdown", () => this.entrarNaSala(room.id, false));
        btn.on("pointerover", () => btn.setFillStyle(0x2a4a7a));
        btn.on("pointerout", () => btn.setFillStyle(0x1a3a5a));

        this.roomListContainer.add([rowBg, nameText, playersText, btn, btnText]);
      } else {
        const cheia = this.add.text(400, y + 14, "CHEIA", {
          fontSize: "11px",
          color: "#554",
          fontFamily: "monospace",
        });
        this.roomListContainer.add([rowBg, nameText, playersText, cheia]);
      }
    });
  }
}
