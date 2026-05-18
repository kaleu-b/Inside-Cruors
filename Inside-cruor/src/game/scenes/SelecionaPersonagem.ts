import { Scene } from "phaser";
import { mqttService, mqttClientId, topicRoom, TOPIC_LOBBY } from "../mqttService";

type Personagem = "mago" | "professor" | null;

interface RoomState {
  players: Record<string, { personagem: Personagem; pronto: boolean }>;
}

export class SelecionaPersonagem extends Scene {
  private room!: string;
  private isHost!: boolean;
  private myChoice: Personagem = null;
  private myReady = false;

  private roomState: RoomState = { players: {} };

  private magoBtn!: Phaser.GameObjects.Container;
  private profBtn!: Phaser.GameObjects.Container;
  private readyBtn!: Phaser.GameObjects.Container;
  private readyBtnBg!: Phaser.GameObjects.Rectangle;
  private statusText!: Phaser.GameObjects.Text;
  private waitText!: Phaser.GameObjects.Text;

  private heartbeatTimer: any = null;
  private heartbeatCount = 0; // usado pelo host para saber quantos estão na sala

  constructor() {
    super("SelecionaPersonagem");
  }

  init(data: { room: string; isHost: boolean }) {
    this.room = data.room;
    this.isHost = data.isHost;
    this.myChoice = null;
    this.myReady = false;
    this.roomState = { players: {} };
  }

  create() {
    const W = this.scale.width;
    const H = this.scale.height;
    const topic = topicRoom(this.room);

    // ── fundo ────────────────────────────────────────────────────────────────
    this.add.rectangle(0, 0, W, H, 0x0a0a1a).setOrigin(0, 0);
    const dots = this.add.graphics();
    dots.fillStyle(0x1a1a3a, 1);
    for (let x = 0; x < W; x += 32)
      for (let y = 0; y < H; y += 32)
        dots.fillRect(x, y, 2, 2);

    // ── títulos ───────────────────────────────────────────────────────────────
    this.add.text(W / 2, 40, "ESCOLHA SEU PERSONAGEM", {
      fontSize: "28px",
      color: "#e8d5a3",
      fontFamily: "monospace",
      stroke: "#7b5a2a",
      strokeThickness: 3,
    }).setOrigin(0.5);

    this.add.text(W / 2, 80, `Sala: ${this.room}`, {
      fontSize: "13px",
      color: "#666",
      fontFamily: "monospace",
    }).setOrigin(0.5);

    // ── cards de personagem ───────────────────────────────────────────────────
    this.magoBtn = this.criarCard(W / 2 - 180, H / 2 - 40, "mago", "MAGO", "aluno", 130);
    this.profBtn = this.criarCard(W / 2 + 180, H / 2 - 40, "professor", "PROFESSOR", "professor", 130);

    // ── botão pronto ──────────────────────────────────────────────────────────
    this.readyBtnBg = this.add.rectangle(W / 2, H - 100, 260, 50, 0x333)
      .setStrokeStyle(1, 0x555);

    const readyLabel = this.add.text(W / 2, H - 100, "PRONTO", {
      fontSize: "18px",
      color: "#555",
      fontFamily: "monospace",
    }).setOrigin(0.5);

    this.readyBtn = this.add.container(0, 0, [this.readyBtnBg, readyLabel]);

    // ── status / espera ───────────────────────────────────────────────────────
    this.statusText = this.add.text(W / 2, H - 50, "Escolha seu personagem", {
      fontSize: "12px",
      color: "#888",
      fontFamily: "monospace",
    }).setOrigin(0.5);

    this.waitText = this.add.text(W / 2, H / 2 + 140, "", {
      fontSize: "13px",
      color: "#aaa",
      fontFamily: "monospace",
    }).setOrigin(0.5);

    // ── MQTT ──────────────────────────────────────────────────────────────────
    const subscribe = () => {
      mqttService.subscribe(topic, () => {
        console.log(`[MQTT] Inscrito em ${topic}`);
      });
      // Anuncia presença
      this.publicarEstado();
    };

    if (mqttService.connected) subscribe();
    else mqttService.once("connect", subscribe);

    // Heartbeat periódico de presença
    this.heartbeatTimer = this.time.addEvent({
      delay: 1500,
      loop: true,
      callback: () => this.publicarEstado(),
    });

    // Se é host, continua anunciando a sala no lobby com contagem atualizada
    if (this.isHost) {
      this.time.addEvent({
        delay: 2000,
        loop: true,
        callback: () => {
          const count = Object.keys(this.roomState.players).length;
          mqttService.publish(TOPIC_LOBBY, JSON.stringify({
            type: "room-heartbeat",
            room: this.room,
            host: mqttClientId,
            players: count,
          }));
        },
      });
    }

    const messageHandler = (topic_: string, message: Buffer) => {
      if (topic_ !== topic) return;
      let data: any;
      try { data = JSON.parse(message.toString()); } catch { return; }

      if (data.type === "player-state") {
        // Atualiza estado da sala
        this.roomState.players[data.id] = {
          personagem: data.personagem,
          pronto: data.pronto,
        };
        this.atualizarUI();

        // Verifica se todos estão prontos e pode iniciar
        this.verificarInicio();
      }
    };

    mqttService.on("message", messageHandler);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      mqttService.off("message", messageHandler);
      mqttService.unsubscribe(topic);
      if (this.heartbeatTimer) this.heartbeatTimer.remove();
    });
  }

  private criarCard(cx: number, cy: number, tipo: Personagem, label: string, texture: string, frame: number) {
    const W = 240;
    const H = 280;

    const bg = this.add.rectangle(cx, cy, W, H, 0x111122)
      .setStrokeStyle(2, 0x334);

    const title = this.add.text(cx, cy - H / 2 + 20, label, {
      fontSize: "16px",
      color: "#e8d5a3",
      fontFamily: "monospace",
    }).setOrigin(0.5);

    // Preview do sprite
    const preview = this.add.sprite(cx, cy - 10, texture, frame)
      .setScale(1.5);

    // Indicadores de quem escolheu
    const indicator = this.add.text(cx, cy + H / 2 - 30, "", {
      fontSize: "11px",
      color: "#7fcc7f",
      fontFamily: "monospace",
    }).setOrigin(0.5);

    // Overlay de bloqueio
    const lockOverlay = this.add.rectangle(cx, cy, W, H, 0x000000, 0.6)
      .setVisible(false);
    const lockText = this.add.text(cx, cy, "OCUPADO", {
      fontSize: "18px",
      color: "#c44",
      fontFamily: "monospace",
    }).setOrigin(0.5).setVisible(false);

    // Hitbox invisível para clique
    const hitbox = this.add.rectangle(cx, cy, W, H, 0xffffff, 0)
      .setInteractive({ useHandCursor: true });

    hitbox.on("pointerdown", () => this.selecionarPersonagem(tipo!));
    hitbox.on("pointerover", () => { if (!lockOverlay.visible) bg.setStrokeStyle(2, 0x8888ff); });
    hitbox.on("pointerout", () => { if (!lockOverlay.visible) bg.setStrokeStyle(2, 0x334); });

    const container = this.add.container(0, 0, [bg, title, preview, indicator, lockOverlay, lockText, hitbox]);

    // Guarda refs para atualização de estado
    (container as any)._bg = bg;
    (container as any)._indicator = indicator;
    (container as any)._lockOverlay = lockOverlay;
    (container as any)._lockText = lockText;
    (container as any)._hitbox = hitbox;
    (container as any)._tipo = tipo;

    return container;
  }

  private selecionarPersonagem(tipo: Personagem) {
    if (this.myReady) return; // não pode mudar depois de pronto

    // Verifica se o outro jogador já escolheu este personagem
    const outroPegou = Object.entries(this.roomState.players).some(
      ([id, p]) => id !== mqttClientId && p.personagem === tipo
    );
    if (outroPegou) {
      this.statusText.setText("Este personagem já foi escolhido!").setColor("#c44");
      return;
    }

    this.myChoice = tipo;
    this.atualizarUI();
    this.publicarEstado();

    // Ativa botão pronto
    this.readyBtnBg.setFillStyle(0x2a5a2a).setStrokeStyle(1, 0x4a9a4a);
    (this.readyBtn.list[1] as Phaser.GameObjects.Text).setColor("#7fcc7f");
    this.readyBtnBg.setInteractive({ useHandCursor: true });
    this.readyBtnBg.on("pointerdown", () => this.marcarPronto());
    this.readyBtnBg.on("pointerover", () => this.readyBtnBg.setFillStyle(0x3a7a3a));
    this.readyBtnBg.on("pointerout", () => this.readyBtnBg.setFillStyle(0x2a5a2a));

    this.statusText.setText(`Personagem escolhido: ${tipo}. Clique em PRONTO!`).setColor("#aaa");
  }

  private marcarPronto() {
    if (!this.myChoice) return;
    this.myReady = true;
    this.publicarEstado();
    this.statusText.setText("Aguardando outros jogadores...").setColor("#aaa");
    this.readyBtnBg.setFillStyle(0x1a4a1a).disableInteractive();
    (this.readyBtn.list[1] as Phaser.GameObjects.Text).setColor("#4a8a4a");
  }

  private publicarEstado() {
    if (!mqttService.connected) return;
    mqttService.publish(topicRoom(this.room), JSON.stringify({
      type: "player-state",
      id: mqttClientId,
      personagem: this.myChoice,
      pronto: this.myReady,
    }));
  }

  private atualizarUI() {
    const W = this.scale.width;
    const players = Object.entries(this.roomState.players);

    // Atualiza cada card
    [this.magoBtn, this.profBtn].forEach((card) => {
      const tipo = (card as any)._tipo as Personagem;
      const indicator = (card as any)._indicator as Phaser.GameObjects.Text;
      const lockOverlay = (card as any)._lockOverlay as Phaser.GameObjects.Rectangle;
      const lockText = (card as any)._lockText as Phaser.GameObjects.Text;
      const bg = (card as any)._bg as Phaser.GameObjects.Rectangle;
      const hitbox = (card as any)._hitbox as Phaser.GameObjects.Rectangle;

      // Quem escolheu este personagem
      const escolheram = players.filter(([, p]) => p.personagem === tipo);
      const eu = escolheram.find(([id]) => id === mqttClientId);
      const outro = escolheram.find(([id]) => id !== mqttClientId);

      // Bloqueado pelo outro jogador
      const bloqueado = !!outro;
      lockOverlay.setVisible(bloqueado);
      lockText.setVisible(bloqueado);

      // Selecionado por mim
      if (eu) {
        bg.setStrokeStyle(3, 0xffdd44);
        indicator.setText("✓ Você").setColor("#ffdd44");
      } else if (bloqueado) {
        bg.setStrokeStyle(2, 0xaa2222);
        indicator.setText("✗ Ocupado").setColor("#c44");
      } else {
        bg.setStrokeStyle(2, 0x334);
        indicator.setText("");
      }
    });

    // Lista de status dos jogadores
    const linhas = players.map(([id, p]) => {
      const quem = id === mqttClientId ? "Você" : "Oponente";
      const char = p.personagem ?? "---";
      const ready = p.pronto ? "✓ PRONTO" : "...";
      return `${quem}: ${char}  ${ready}`;
    });
    this.waitText.setText(linhas.join("\n"));
  }

  private verificarInicio() {
    const players = Object.entries(this.roomState.players);
    if (players.length < 2) return;

    const todosPersonagens = players.every(([, p]) => p.personagem !== null);
    const todosProntos = players.every(([, p]) => p.pronto);
    const semConflito = new Set(players.map(([, p]) => p.personagem)).size === players.length;

    if (todosPersonagens && todosProntos && semConflito) {
      // Descobre qual personagem este jogador usa
      const meuEstado = this.roomState.players[mqttClientId];
      const personagemEscolhido = meuEstado?.personagem ?? "mago";

      this.statusText.setText("Iniciando partida...").setColor("#7fcc7f");

      this.cameras.main.fadeOut(600, 0, 0, 0);
      this.cameras.main.once("camerafadeoutcomplete", () => {
        this.scene.start("Inicial", {
          room: this.room,
          personagem: personagemEscolhido,
          allPlayers: Object.fromEntries(
            Object.entries(this.roomState.players).map(([id, p]) => [id, p.personagem])
          ),
        });
      });
    }
  }
}
